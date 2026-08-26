import path from "node:path";
import { mkdir } from "node:fs/promises";
import { ExitCode, fail } from "../core/errors.js";
import { requireRepository } from "../core/scope.js";
import { defaultWorktreePath } from "../core/layout.js";
import { navigateOrExplain, preserveRelativeLocation } from "../core/navigation.js";
import { fetchExactRemoteBranch, localBranch, remoteBranchMatches, resolveCommit, resolveComparisonBase, resolveExplicitBase, validateBranchName, deleteBranchIfMatches, } from "../git/refs.js";
import { createWorktreeExistingBranch, createWorktreeNewBranch, createWorktreeTrackingBranch, } from "../git/worktrees.js";
import { discoverRepository } from "../git/repository.js";
import { acquireRepositoryLock } from "../state/lock.js";
import { writeWorktreeMetadata } from "../state/metadata.js";
import { lexists, nearestExistingParent, isWritableDirectory, removeIfExists } from "../utils/fs.js";
import { canonical, displayPath, isInside } from "../utils/paths.js";
import { nowIso } from "../utils/time.js";
import { delayedProgress } from "../ui/progress.js";
import { escapeMarkup } from "../ui/markup.js";
export async function commandNew(context, options) {
    let repository = await requireRepository(context);
    if (!(await validateBranchName(repository, options.branch))) {
        fail("ACRE_INVALID_BRANCH", `${options.branch} is not a valid Git branch name.`, ExitCode.usage, { branch: options.branch });
    }
    const checkedOut = repository.worktrees.find((worktree) => worktree.branch === options.branch);
    if (checkedOut) {
        fail("ACRE_BRANCH_CHECKED_OUT", `${options.branch} already has a worktree.`, ExitCode.conflict, {
            branch: options.branch,
            path: checkedOut.path,
            hint: `acre go ${options.branch}`,
        });
    }
    const plan = await resolvePlan(repository, options, context);
    const destination = await canonical(options.path ?? defaultWorktreePath(repository, options.branch));
    await validateDestination(repository, destination);
    const lock = await acquireRepositoryLock(repository.id, `acre new ${options.branch}`);
    let createdPath = false;
    try {
        repository = (await discoverRepository(repository.effectiveDirectory, { required: true, remember: true })) ?? repository;
        const concurrent = repository.worktrees.find((worktree) => worktree.branch === options.branch);
        if (concurrent) {
            fail("ACRE_CHANGED_CONCURRENTLY", "The branch was checked out while Acre was preparing the worktree.", ExitCode.conflict, {
                branch: options.branch,
                path: concurrent.path,
            });
        }
        if (plan.mode === "opened" && plan.expectedBranchOid) {
            const currentBranch = await localBranch(repository, options.branch);
            if (!currentBranch || currentBranch.oid !== plan.expectedBranchOid) {
                fail("ACRE_CHANGED_CONCURRENTLY", "The branch changed while Acre was preparing the worktree.", ExitCode.conflict, { branch: options.branch });
            }
        }
        if (await lexists(destination)) {
            fail("ACRE_PATH_EXISTS", `The destination already exists: ${destination}`, ExitCode.conflict, { path: destination });
        }
        const parent = path.dirname(destination);
        await mkdir(parent, { recursive: true, mode: 0o700 });
        const progress = delayedProgress(context.renderer, plan.mode === "opened"
            ? `<bold>Opening <blue>${escapeMarkup(options.branch)}</blue></bold>`
            : `<bold>Creating <blue>${escapeMarkup(options.branch)}</blue></bold>`);
        const result = plan.mode === "opened"
            ? await createWorktreeExistingBranch(repository, destination, options.branch)
            : plan.mode === "tracking"
                ? await createWorktreeTrackingBranch(repository, destination, options.branch, plan.remoteRef ?? "")
                : await createWorktreeNewBranch(repository, destination, options.branch, plan.base?.oid ?? "");
        progress.complete();
        if (!result.ok) {
            await rollbackFailedCreation(repository, plan, destination);
            fail("ACRE_GIT_FAILED", "Git could not create the worktree.", ExitCode.git, {
                stderr: result.stderr,
                path: destination,
                branch: options.branch,
            });
        }
        createdPath = true;
        const refreshed = await discoverRepository(destination, { required: true, remember: true });
        if (!refreshed) {
            fail("ACRE_PARTIAL_CREATION", "Git created the directory, but Acre could not verify the worktree.", ExitCode.git, {
                path: destination,
            });
        }
        repository = refreshed;
        const worktree = repository.worktrees.find((candidate) => candidate.path === destination || candidate.branch === options.branch);
        if (!worktree) {
            fail("ACRE_PARTIAL_CREATION", "Git created the worktree, but its registration could not be found.", ExitCode.git, {
                path: destination,
            });
        }
        let metadataWarning;
        try {
            await writeWorktreeMetadata(repository.id, worktree, {
                schemaVersion: 1,
                worktreePath: worktree.path,
                branch: worktree.branch,
                createdAt: nowIso(),
                createdFrom: plan.base ? { displayName: plan.base.displayName, oid: plan.base.oid } : undefined,
            });
        }
        catch (error) {
            metadataWarning = error instanceof Error ? error.message : String(error);
        }
        const navigationTarget = await preserveRelativeLocation(repository, worktree, context.cwd);
        const shouldNavigate = !options.stay && context.outputMode !== "json";
        const navigation = shouldNavigate
            ? await navigateOrExplain(context, navigationTarget)
            : { navigated: false, alreadyHere: false, target: navigationTarget };
        if (context.outputMode === "json") {
            context.renderer.json({
                ok: true,
                mode: plan.mode,
                branch: options.branch,
                path: worktree.path,
                target_path: navigationTarget.path,
                base: plan.base ? { name: plan.base.displayName, oid: plan.base.oid } : null,
                upstream: plan.mode === "tracking" ? plan.remoteRef : null,
                navigated: false,
                relative_directory_missing: navigationTarget.relativeMissing,
                metadata_warning: metadataWarning ?? null,
            });
            return 0;
        }
        renderNewSuccess(context, plan, worktree, navigationTarget.path, navigationTarget.display, navigation.navigated, options.stay);
        if (navigationTarget.relativeMissing) {
            context.renderer.warning(`<yellow>The previous subdirectory does not exist in this worktree.</yellow>
Opened the worktree root instead.`);
        }
        if (metadataWarning) {
            context.renderer.warning(`<bold><yellow>Worktree created, but Acre metadata could not be saved</yellow></bold>

  <dim>${escapeMarkup(metadataWarning)}</dim>

Git remains authoritative; the worktree is usable.`);
        }
        return 0;
    }
    catch (error) {
        if (!createdPath && await lexists(destination)) {
            // Only remove an empty, unregistered destination left by Acre/Git.
            const latest = await discoverRepository(repository.effectiveDirectory, { required: false, remember: false });
            const registered = latest?.worktrees.some((worktree) => worktree.path === destination);
            if (!registered)
                await removeIfExists(destination).catch(() => undefined);
        }
        throw error;
    }
    finally {
        await lock.release();
    }
}
async function resolvePlan(repository, options, context) {
    const existing = await localBranch(repository, options.branch);
    if (existing) {
        if (options.from) {
            fail("ACRE_EXISTING_BRANCH_FROM_CONFLICT", "--from cannot be used when reopening an existing local branch.", ExitCode.usage, {
                branch: options.branch,
            });
        }
        if (options.fresh) {
            fail("ACRE_EXISTING_BRANCH_FRESH_CONFLICT", "--fresh cannot be used when reopening an existing local branch.", ExitCode.usage, {
                branch: options.branch,
            });
        }
        return { mode: "opened", branch: options.branch, expectedBranchOid: existing.oid };
    }
    let base;
    let mode = "created";
    let remoteRef;
    if (options.from) {
        base = await resolveExplicitBase(repository, options.from, repository.currentWorktree);
        if (!base) {
            fail("ACRE_BASE_NOT_FOUND", `The base ${options.from} does not exist.`, ExitCode.notFound, { base: options.from });
        }
    }
    else {
        const remoteMatches = await remoteBranchMatches(repository, options.branch);
        if (remoteMatches.length > 1) {
            fail("ACRE_REMOTE_BRANCH_AMBIGUOUS", `${options.branch} exists on more than one remote.`, ExitCode.conflict, {
                branch: options.branch,
                matches: remoteMatches.map((match) => match.fullName),
            });
        }
        if (remoteMatches.length === 1 && remoteMatches[0]) {
            const match = remoteMatches[0];
            mode = "tracking";
            remoteRef = match.fullName;
            base = {
                displayName: match.fullName,
                resolutionName: match.fullName,
                oid: match.oid,
                remote: match.remote,
                remoteBranch: match.branch,
            };
        }
        else {
            base = await resolveComparisonBase(repository);
            if (!base) {
                fail("ACRE_BASE_NOT_FOUND", "A default comparison base could not be resolved.", ExitCode.notFound, {
                    branch: options.branch,
                });
            }
        }
    }
    if (options.fresh) {
        if (!base.remote || !base.remoteBranch) {
            fail("ACRE_FRESH_UNAVAILABLE", `Acre cannot refresh ${base.displayName} without an exact upstream branch.`, ExitCode.usage, {
                base: base.displayName,
            });
        }
        const progress = delayedProgress(context.renderer, `<bold>Fetching <blue>${escapeMarkup(`${base.remote}/${base.remoteBranch}`)}</blue></bold>`);
        const fetch = await fetchExactRemoteBranch(repository, base.remote, base.remoteBranch);
        progress.complete();
        if (!fetch.ok) {
            fail("ACRE_FETCH_FAILED", `Could not fetch ${base.remote}/${base.remoteBranch}.`, ExitCode.network, {
                stderr: fetch.stderr,
            });
        }
        const oid = await resolveCommit(repository, `${base.remote}/${base.remoteBranch}`);
        if (!oid)
            fail("ACRE_BASE_NOT_FOUND", "The fetched base could not be resolved.", ExitCode.notFound);
        base = { ...base, oid };
    }
    return { mode, branch: options.branch, base, remoteRef };
}
async function validateDestination(repository, destination) {
    const containing = repository.worktrees.find((worktree) => !worktree.bare && worktree.path !== destination && isInside(worktree.path, destination));
    if (containing) {
        fail("ACRE_PATH_INSIDE_WORKTREE", "A worktree cannot be created inside another worktree.", ExitCode.conflict, { path: destination, containing_worktree: containing.path });
    }
    const registered = repository.worktrees.find((worktree) => worktree.path === destination);
    if (registered) {
        fail("ACRE_PATH_EXISTS", `Git already has a worktree registered at ${destination}.`, ExitCode.conflict, {
            path: destination,
            branch: registered.branch,
        });
    }
    if (await lexists(destination)) {
        fail("ACRE_PATH_EXISTS", `The destination already exists: ${destination}`, ExitCode.conflict, { path: destination });
    }
    const parent = await nearestExistingParent(destination);
    if (!parent || !(await isWritableDirectory(parent))) {
        fail("ACRE_DIRECTORY_UNWRITABLE", `Acre cannot create a worktree under ${parent ?? destination}.`, ExitCode.environment, {
            path: parent ?? destination,
        });
    }
}
async function rollbackFailedCreation(repository, plan, destination) {
    const latest = await discoverRepository(repository.effectiveDirectory, { required: false, remember: false });
    if (latest?.worktrees.some((worktree) => worktree.path === destination))
        return;
    if (plan.mode === "opened")
        return;
    const branch = await localBranch(repository, plan.branch);
    if (branch && plan.base && branch.oid === plan.base.oid) {
        await deleteBranchIfMatches(repository, plan.branch, branch.oid).catch(() => undefined);
    }
    await removeIfExists(destination).catch(() => undefined);
}
function renderNewSuccess(context, plan, worktree, targetPath, navigationDisplay, navigated, stayed) {
    const branch = escapeMarkup(plan.branch);
    const action = plan.mode === "opened"
        ? `<bold><green>Opened existing branch</green></bold> <blue>${branch}</blue>`
        : plan.mode === "tracking"
            ? `<bold><green>Created tracking worktree</green></bold> <blue>${branch}</blue> from <blue>${escapeMarkup(plan.remoteRef ?? "")}</blue>`
            : `<bold><green>Created</green></bold> <blue>${branch}</blue> from <blue>${escapeMarkup(plan.base?.displayName ?? "")}</blue>`;
    if (navigated) {
        context.renderer.success(`${action}
<green>→</green> <bold><blue>${escapeMarkup(navigationDisplay)}</blue></bold>`);
        return;
    }
    if (stayed) {
        context.renderer.success(`${action}
  <dim>${escapeMarkup(displayPath(worktree.path))}</dim>`);
        return;
    }
    context.renderer.success(`${action}
  <dim>${escapeMarkup(displayPath(worktree.path))}</dim>

Acre cannot move this shell without shell integration.

Run:
  <blue>cd ${escapeMarkup(shellQuote(targetPath))}</blue>

Install navigation with <blue>acre setup</blue>.`);
}
function shellQuote(value) {
    if (/^[A-Za-z0-9_./:@+-]+$/.test(value))
        return value;
    return `'${value.replaceAll("'", `'\\''`)}'`;
}
//# sourceMappingURL=new.js.map