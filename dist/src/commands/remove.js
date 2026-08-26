import path from "node:path";
import { ExitCode, fail } from "../core/errors.js";
import { requireRepository } from "../core/scope.js";
import { deleteBranchIfMatches, isAncestor, localBranch, resolveComparisonBase } from "../git/refs.js";
import { detectOperation, readIgnoredSnapshot, readWorkingTreeStatus, summarizeIgnoredEntries } from "../git/status.js";
import { lockWorktree, removeWorktree, requireNavigableWorktree, requireSingleSelector, resolveSelector, unlockWorktree, } from "../git/worktrees.js";
import { discoverRepository } from "../git/repository.js";
import { acquireRepositoryLock } from "../state/lock.js";
import { liveSessionsInside } from "../state/live-sessions.js";
import { removeWorktreeMetadata } from "../state/metadata.js";
import { readShellState } from "../state/shell-state.js";
import { removePendingOperation, writePendingOperation } from "../state/operations.js";
import { writeResumeDirective } from "../shell/directives.js";
import { confirm, typeToConfirm } from "../ui/prompt.js";
import { pickOne } from "../ui/picker.js";
import { detailedChangeSummary, displayName, formatBytes, relativeNavigationDisplay } from "../utils/format.js";
import { isAccessibleDirectory } from "../utils/fs.js";
import { canonical, displayPath, isInside } from "../utils/paths.js";
import { randomToken } from "../utils/hash.js";
import { nowIso } from "../utils/time.js";
import { escapeMarkup } from "../ui/markup.js";
export async function commandRemove(context, options) {
    const repository = await requireRepository(context);
    let target;
    if (!options.selector) {
        if (!context.interactive || context.outputMode === "json") {
            fail("ACRE_SELECTOR_REQUIRED", "A worktree is required.", ExitCode.usage);
        }
        const candidates = repository.worktrees.filter((worktree) => !worktree.isMain);
        const rows = await Promise.all(candidates.map(async (worktree) => {
            const status = worktree.health === "healthy" && !worktree.bare
                ? await readWorkingTreeStatus(worktree.path)
                : undefined;
            return {
                value: worktree,
                primary: displayName(worktree),
                secondary: status?.isDirty ? detailedChangeSummary(status).join(", ") : worktree.health,
                current: repository.currentWorktree?.path === worktree.path,
            };
        }));
        const picked = await pickOne(context.renderer, "Remove a worktree", "remove", rows);
        if (picked.kind === "cancelled")
            return 0;
        if (picked.kind === "interrupted")
            fail("ACRE_INTERRUPTED", "Nothing was changed.", ExitCode.interrupted);
        target = picked.value;
    }
    else {
        target = requireSingleSelector(await resolveSelector([repository], options.selector, false), options.selector).worktree;
    }
    const plan = await buildRemovalPlan(context, repository, target, options);
    if (options.dryRun) {
        await renderDryRun(context, plan);
        return 0;
    }
    const authorized = await authorizeRemoval(context, plan, options);
    if (!authorized) {
        context.renderer.success(`<bold>Nothing was removed.</bold>`);
        return 0;
    }
    if (plan.currentContains) {
        if (!context.shellBridge.active || !context.shellBridge.directiveFile) {
            fail("ACRE_SHELL_REQUIRED", "Move to another directory before removing the worktree containing this shell.", ExitCode.environment, { path: plan.target.path });
        }
        if (!plan.safeDestination || !plan.safeDisplay) {
            fail("ACRE_NO_SAFE_DESTINATION", "Acre could not find a safe directory for this shell.", ExitCode.environment);
        }
        const token = randomToken();
        const operation = {
            schemaVersion: 1,
            kind: "remove-current",
            token,
            repositoryCommonDir: repository.commonDir,
            targetPath: plan.target.path,
            targetHead: plan.target.head,
            targetBranch: plan.target.branch,
            targetStatusFingerprint: plan.status.fingerprint,
            targetIgnoredFingerprint: plan.ignoredFingerprint,
            safeDestination: plan.safeDestination,
            safeDisplay: plan.safeDisplay,
            discard: plan.discard,
            deleteBranch: Boolean(plan.branchDelete),
            discardBranch: Boolean(plan.branchDelete?.force),
            unlock: plan.unlock,
            createdAt: nowIso(),
        };
        await writePendingOperation(operation);
        try {
            await writeResumeDirective(context.shellBridge.directiveFile, plan.safeDestination, token);
        }
        catch (error) {
            await removePendingOperation(token).catch(() => undefined);
            throw error;
        }
        return ExitCode.resume;
    }
    return applyRemovalPlan(context, plan);
}
export async function buildRemovalPlan(context, repository, target, options) {
    if (target.isMain) {
        fail("ACRE_MAIN_WORKTREE", "Acre will not remove the main worktree.", ExitCode.refused, { path: target.path });
    }
    await requireNavigableWorktree(repository, target);
    const sessions = await liveSessionsInside(target.path, context.shellBridge.sessionId);
    if (sessions.length > 0) {
        fail("ACRE_WORKTREE_IN_USE", `${displayName(target)} is being used by another shell.`, ExitCode.refused, {
            name: displayName(target),
            sessions: sessions.map((state) => ({ session: state.sessionId, path: state.currentDirectory, pid: state.pid })),
        });
    }
    const operation = await detectOperation(target.path);
    if (operation) {
        fail("ACRE_OPERATION_IN_PROGRESS", `${displayName(target)} has a ${operation} in progress.`, ExitCode.git, {
            name: displayName(target),
            operation,
        });
    }
    if (target.locked && !options.unlock) {
        fail("ACRE_WORKTREE_LOCKED", `${displayName(target)} is locked.`, ExitCode.refused, {
            name: displayName(target),
            reason: target.lockReason ?? "No reason was recorded.",
        });
    }
    const status = await readWorkingTreeStatus(target.path);
    if (!status) {
        fail("ACRE_STATUS_UNAVAILABLE", `Acre could not verify the state of ${displayName(target)}.`, ExitCode.git, {
            name: displayName(target),
        });
    }
    if (status.isDirty && !options.discard) {
        fail("ACRE_DIRTY_WORKTREE", `${displayName(target)} has work that only exists here.`, ExitCode.refused, {
            name: displayName(target),
            changes: detailedChangeSummary(status),
        });
    }
    const ignoredSnapshot = await readIgnoredSnapshot(target.path);
    if (!ignoredSnapshot) {
        fail("ACRE_STATUS_UNAVAILABLE", `Acre could not verify ignored contents in ${displayName(target)}.`, ExitCode.git, {
            name: displayName(target),
        });
    }
    const deleteBranchRequested = options.deleteBranch || options.discardBranch;
    if (deleteBranchRequested && !target.branch) {
        fail("ACRE_BRANCH_UNAVAILABLE", "This detached worktree has no local branch to delete.", ExitCode.usage, {
            path: target.path,
        });
    }
    let branchDelete;
    if (deleteBranchRequested && target.branch) {
        const latest = await localBranch(repository, target.branch);
        if (!latest || latest.oid !== target.head) {
            fail("ACRE_BRANCH_CHANGED", `The branch ${target.branch} changed while Acre was inspecting it.`, ExitCode.conflict, {
                branch: target.branch,
            });
        }
        const base = await resolveComparisonBase(repository);
        const merged = base ? await isAncestor(repository, target.head, base.oid) : undefined;
        if (merged !== true && !options.discardBranch) {
            fail("ACRE_BRANCH_DELETE_UNSAFE", `Acre cannot prove that ${target.branch} is contained in the comparison base.`, ExitCode.refused, {
                branch: target.branch,
                base: base?.displayName,
            });
        }
        branchDelete = {
            branch: target.branch,
            expectedOid: target.head,
            base,
            force: options.discardBranch && merged !== true,
        };
    }
    const currentContains = isInside(target.path, context.cwd);
    const destination = currentContains ? await selectSafeDestination(context, repository, target) : undefined;
    if (currentContains && !destination) {
        fail("ACRE_NO_SAFE_DESTINATION", "Acre could not find another healthy worktree for this shell.", ExitCode.environment, {
            path: target.path,
        });
    }
    const requiresTypedConfirmation = status.isDirty || Boolean(branchDelete?.force);
    const requiresNormalConfirmation = !requiresTypedConfirmation && (Boolean(branchDelete) ||
        (target.locked && options.unlock) ||
        ignoredSnapshot.count > 0);
    return {
        repository,
        target,
        status,
        ignored: ignoredSnapshot.entries,
        ignoredFingerprint: ignoredSnapshot.fingerprint,
        branchDelete,
        unlock: target.locked && options.unlock,
        discard: status.isDirty,
        currentContains,
        safeDestination: destination?.path,
        safeDisplay: destination?.display,
        requiresTypedConfirmation,
        requiresNormalConfirmation,
    };
}
export async function applyRemovalPlan(context, plan) {
    const lock = await acquireRepositoryLock(plan.repository.id, `acre remove ${displayName(plan.target)}`);
    try {
        const repository = (await discoverRepository(plan.repository.effectiveDirectory, { required: true, remember: true })) ?? plan.repository;
        const target = repository.worktrees.find((worktree) => worktree.path === plan.target.path);
        if (!target || target.head !== plan.target.head || target.branch !== plan.target.branch) {
            fail("ACRE_CHANGED_CONCURRENTLY", "The worktree changed while Acre was preparing its removal.", ExitCode.conflict, {
                path: plan.target.path,
            });
        }
        const operation = await detectOperation(target.path);
        if (operation) {
            fail("ACRE_OPERATION_IN_PROGRESS", `${displayName(target)} now has a ${operation} in progress.`, ExitCode.git, {
                name: displayName(target),
                operation,
            });
        }
        const [status, ignoredSnapshot] = await Promise.all([
            readWorkingTreeStatus(target.path),
            readIgnoredSnapshot(target.path),
        ]);
        if (!status ||
            status.fingerprint !== plan.status.fingerprint ||
            !ignoredSnapshot ||
            ignoredSnapshot.fingerprint !== plan.ignoredFingerprint) {
            fail("ACRE_CHANGED_CONCURRENTLY", "The worktree contents changed after confirmation.", ExitCode.conflict, {
                path: target.path,
            });
        }
        if (plan.branchDelete && target.branch) {
            const branch = await localBranch(repository, target.branch);
            if (!branch || branch.oid !== plan.branchDelete.expectedOid) {
                fail("ACRE_CHANGED_CONCURRENTLY", "The branch changed after confirmation.", ExitCode.conflict, {
                    branch: target.branch,
                });
            }
        }
        if (plan.unlock) {
            const unlocked = await unlockWorktree(repository, target.path);
            if (!unlocked.ok)
                fail("ACRE_GIT_FAILED", "Git could not unlock the worktree.", ExitCode.git, { stderr: unlocked.stderr });
        }
        const removed = await removeWorktree(repository, target.path, plan.discard || plan.ignored.length > 0);
        if (!removed.ok) {
            if (plan.unlock) {
                await lockWorktree(repository, target.path, plan.target.lockReason).catch(() => undefined);
            }
            fail("ACRE_GIT_FAILED", "Git could not remove the worktree.", ExitCode.git, {
                stderr: removed.stderr,
                path: target.path,
            });
        }
        await removeWorktreeMetadata(repository.id, target).catch(() => undefined);
        if (plan.branchDelete) {
            const deleted = await deleteBranchIfMatches(repository, plan.branchDelete.branch, plan.branchDelete.expectedOid);
            if (!deleted.ok) {
                if (context.outputMode === "json") {
                    context.renderer.json({
                        ok: false,
                        partial: true,
                        removed_worktree: true,
                        deleted_branch: false,
                        path: target.path,
                        branch: plan.branchDelete.branch,
                        error: deleted.stderr,
                    }, true);
                }
                else {
                    context.renderer.error(`<bold><yellow>Removed the worktree, but kept the branch</yellow></bold>

  <blue>${escapeMarkup(plan.branchDelete.branch)}</blue>

Git could not delete it:
  <dim>${escapeMarkup(deleted.stderr)}</dim>`);
                }
                return ExitCode.git;
            }
        }
        renderRemovalResult(context, plan);
        return 0;
    }
    finally {
        await lock.release();
    }
}
async function renderDryRun(context, plan) {
    if (context.outputMode === "json") {
        context.renderer.json({
            ok: true,
            dry_run: true,
            worktree: { path: plan.target.path, branch: plan.target.branch ?? null, head: plan.target.head },
            discard_changes: plan.discard,
            unlock: plan.unlock,
            branch_action: plan.branchDelete
                ? { action: "delete", branch: plan.branchDelete.branch, force: plan.branchDelete.force, base: plan.branchDelete.base?.displayName ?? null }
                : { action: "keep" },
            ignored_entries: plan.ignored,
        });
        return;
    }
    const branchBlock = plan.branchDelete
        ? `Would delete branch\n  <blue>${escapeMarkup(plan.branchDelete.branch)}</blue>${plan.branchDelete.base ? `\n\nThe branch tip is fully contained in <blue>${escapeMarkup(plan.branchDelete.base.displayName)}</blue>.` : ""}`
        : plan.target.branch
            ? `Would keep branch\n  <blue>${escapeMarkup(plan.target.branch)}</blue>`
            : "No branch is attached.";
    context.renderer.success(`<bold>Would remove worktree</bold>
  <dim>${escapeMarkup(displayPath(plan.target.path))}</dim>

${branchBlock}

Nothing was changed.`);
    await renderIgnoredNote(context, plan);
}
async function authorizeRemoval(context, plan, options) {
    if (context.outputMode === "json") {
        if (plan.requiresTypedConfirmation) {
            fail("ACRE_JSON_CONFIRMATION_REQUIRED", "Destructive removal requires typed interactive confirmation.", ExitCode.refused);
        }
        if (plan.requiresNormalConfirmation && !options.yes) {
            fail("ACRE_CONFIRMATION_REQUIRED", "Use --yes for this non-interactive removal.", ExitCode.refused);
        }
        return true;
    }
    renderIgnoredNote(context, plan);
    if (plan.requiresTypedConfirmation) {
        if (!context.interactive)
            fail("ACRE_CONFIRMATION_REQUIRED", "Confirmation is required.", ExitCode.refused);
        const risks = detailedChangeSummary(plan.status).map((line) => `  ${line}`);
        if (plan.branchDelete?.force)
            risks.push(`  branch ${plan.branchDelete.branch} is not proven merged`);
        const expected = plan.target.branch ?? displayName(plan.target);
        const question = `<bold><red>This will permanently discard</red></bold>

${risks.join("\n")}

and remove:
  <dim>${escapeMarkup(displayPath(plan.target.path))}</dim>${plan.branchDelete ? `\n\nand permanently delete branch:\n  <blue>${escapeMarkup(plan.branchDelete.branch)}</blue>` : ""}

<bold>Type <blue>${escapeMarkup(expected)}</blue> to continue:</bold> `;
        const confirmed = await typeToConfirm(context.renderer, question, expected);
        if (!confirmed)
            return false;
        return true;
    }
    if (plan.requiresNormalConfirmation && !options.yes) {
        if (!context.interactive)
            fail("ACRE_CONFIRMATION_REQUIRED", "Confirmation is required.", ExitCode.refused);
        const branchAction = plan.branchDelete
            ? `\n\nBranch\n  delete <blue>${escapeMarkup(plan.branchDelete.branch)}</blue>`
            : plan.target.branch
                ? `\n\nBranch\n  keep <blue>${escapeMarkup(plan.target.branch)}</blue>`
                : "";
        return confirm(context.renderer, `<bold>Remove this worktree?</bold>\n\n  <dim>${escapeMarkup(displayPath(plan.target.path))}</dim>${branchAction}\n\n<bold>Continue?</bold> `, false);
    }
    return true;
}
function renderRemovalResult(context, plan) {
    if (context.outputMode === "json") {
        context.renderer.json({
            ok: true,
            removed_worktree: true,
            path: plan.target.path,
            branch: plan.target.branch ?? null,
            branch_action: plan.branchDelete ? "deleted" : plan.target.branch ? "kept" : "none",
            discarded_changes: plan.discard,
        });
        return;
    }
    if (plan.currentContains && plan.safeDisplay) {
        const branchLine = plan.branchDelete
            ? `Deleted branch <blue>${escapeMarkup(plan.branchDelete.branch)}</blue>`
            : plan.target.branch
                ? `Kept branch <blue>${escapeMarkup(plan.target.branch)}</blue>`
                : "";
        context.renderer.success(`<bold><green>Returned</green></bold> to <blue>${escapeMarkup(plan.safeDisplay)}</blue>
<bold><green>Removed</green></bold> worktree <blue>${escapeMarkup(displayName(plan.target))}</blue>${branchLine ? `\n${branchLine}` : ""}

<green>→</green> <bold><blue>${escapeMarkup(plan.safeDisplay)}</blue></bold>`);
    }
    else if (plan.branchDelete) {
        context.renderer.success(`<bold><green>Removed worktree and branch</green></bold>
  <blue>${escapeMarkup(plan.branchDelete.branch)}</blue>`);
    }
    else if (plan.target.branch) {
        context.renderer.success(`<bold><green>Removed worktree</green></bold>
  <dim>${escapeMarkup(displayPath(plan.target.path))}</dim>

<bold>Kept branch</bold>
  <blue>${escapeMarkup(plan.target.branch)}</blue>`);
    }
    else {
        context.renderer.success(`<bold><green>Removed detached worktree</green></bold>
  <dim>${escapeMarkup(displayPath(plan.target.path))}</dim>`);
    }
}
async function renderIgnoredNote(context, plan) {
    if (plan.ignored.length === 0 || context.outputMode === "json")
        return;
    const summaries = await summarizeIgnoredEntries(plan.target.path, plan.ignored);
    const text = summaries
        .map((entry) => `${entry.path}${entry.bytes !== undefined ? ` (${formatBytes(entry.bytes)})` : ""}`)
        .join(", ");
    context.renderer.warning(`<bold><yellow>Ignored contents will also be removed:</yellow></bold>
  ${escapeMarkup(text || `${plan.ignored.length} ignored entries`)}`);
}
async function selectSafeDestination(context, repository, target) {
    if (context.shellBridge.sessionId) {
        const state = await readShellState(context.shellBridge.sessionId);
        if (state?.previousDirectory && !isInside(target.path, state.previousDirectory) && await isAccessibleDirectory(state.previousDirectory)) {
            return { path: await canonical(state.previousDirectory), display: displayPath(state.previousDirectory) };
        }
    }
    const relative = path.relative(target.path, context.cwd);
    const candidates = [
        ...repository.worktrees.filter((worktree) => worktree.isMain && !worktree.bare),
        ...repository.worktrees.filter((worktree) => !worktree.isMain && worktree.path !== target.path && !worktree.bare),
    ];
    for (const candidate of candidates) {
        if (candidate.health !== "healthy")
            continue;
        const equivalent = relative && !relative.startsWith("..") ? path.join(candidate.path, relative) : candidate.path;
        const destination = await isAccessibleDirectory(equivalent) ? equivalent : candidate.path;
        if (await isAccessibleDirectory(destination)) {
            return { path: await canonical(destination), display: relativeNavigationDisplay(candidate, destination) };
        }
    }
    return undefined;
}
//# sourceMappingURL=remove.js.map