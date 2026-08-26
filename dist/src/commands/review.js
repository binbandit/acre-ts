import path from "node:path";
import { mkdir, rmdir } from "node:fs/promises";
import { ExitCode, fail } from "../core/errors.js";
import { requireRepository } from "../core/scope.js";
import { reviewWorktreePath } from "../core/layout.js";
import { navigateOrExplain, preserveRelativeLocation } from "../core/navigation.js";
import { ghAuthStatus, ghVersion, viewPullRequest, checkoutPullRequestWorktree } from "../git/provider.js";
import { detectOperation, readWorkingTreeStatus } from "../git/status.js";
import { createDetachedWorktree, removeWorktree, requireNavigableWorktree } from "../git/worktrees.js";
import { discoverRepository } from "../git/repository.js";
import { acquireRepositoryLock } from "../state/lock.js";
import { readWorktreeMetadata, removeWorktreeMetadata, writeWorktreeMetadata } from "../state/metadata.js";
import { removePendingOperation, writePendingOperation } from "../state/operations.js";
import { writeResumeDirective } from "../shell/directives.js";
import { confirm } from "../ui/prompt.js";
import { delayedProgress } from "../ui/progress.js";
import { lexists, isAccessibleDirectory } from "../utils/fs.js";
import { canonical, displayPath, isInside } from "../utils/paths.js";
import { relativeNavigationDisplay } from "../utils/format.js";
import { randomToken } from "../utils/hash.js";
import { nowIso } from "../utils/time.js";
import { escapeMarkup } from "../ui/markup.js";
export async function commandReview(context, options) {
    let repository = await requireRepository(context);
    if (!(await ghVersion()))
        fail("ACRE_GH_MISSING", "The GitHub CLI is not installed.", ExitCode.network);
    const auth = await ghAuthStatus(repository);
    if (!auth.ok)
        fail("ACRE_GH_AUTH", auth.reason ?? "GitHub authentication failed.", ExitCode.network);
    const queryProgress = delayedProgress(context.renderer, `<bold>Looking up pull request <magenta>${escapeMarkup(options.selector)}</magenta></bold>`);
    const viewed = await viewPullRequest(repository, options.selector);
    queryProgress.complete();
    if (!viewed.ok)
        fail("ACRE_PR_NOT_FOUND", `Could not find pull request ${options.selector}.`, ExitCode.notFound, { stderr: viewed.reason });
    const review = viewed.value;
    const existing = await findReviewWorktree(repository, review.number);
    if (existing) {
        await requireNavigableWorktree(repository, existing.worktree);
        const oldHead = existing.metadata.review?.headOid ?? existing.worktree.head;
        if (oldHead === review.headOid || existing.worktree.head === review.headOid) {
            const metadataWarning = await saveReviewMetadata(repository, existing.worktree, review)
                .then(() => undefined)
                .catch((error) => error instanceof Error ? error.message : String(error));
            return finishReview(context, repository, existing.worktree, review, "reused", options.stay, metadataWarning);
        }
        const status = await readWorkingTreeStatus(existing.worktree.path);
        const operation = await detectOperation(existing.worktree.path);
        if (!status || status.isDirty || operation) {
            fail("ACRE_REVIEW_DIRTY", `PR #${review.number} has local work and cannot be refreshed.`, ExitCode.refused, {
                path: existing.worktree.path,
                changes: status?.entries.map((entry) => entry.path) ?? [],
                operation,
            });
        }
        let refresh = options.refresh;
        if (!refresh) {
            if (context.outputMode === "json" || !context.interactive) {
                fail("ACRE_REVIEW_HEAD_CHANGED", `PR #${review.number} has a newer head. Use --refresh to update it.`, ExitCode.conflict, {
                    old_head: oldHead,
                    new_head: review.headOid,
                });
            }
            refresh = await confirm(context.renderer, `<bold>PR #${review.number} has changed</bold>

  local    <dim>${escapeMarkup(oldHead.slice(0, 8))}</dim>
  current  <dim>${escapeMarkup(review.headOid.slice(0, 8))}</dim>

<bold>Refresh the review worktree?</bold> `, false);
            if (!refresh) {
                return finishReview(context, repository, existing.worktree, existing.metadata.review ?? review, "refresh-declined", options.stay);
            }
        }
        const currentContains = isInside(existing.worktree.path, context.cwd);
        if (currentContains) {
            if (!context.shellBridge.active || !context.shellBridge.directiveFile) {
                fail("ACRE_SHELL_REQUIRED", "Move to another directory before refreshing the review worktree.", ExitCode.environment);
            }
            const safe = await selectSafeReviewDestination(repository, existing.worktree, context.cwd);
            if (!safe)
                fail("ACRE_NO_SAFE_DESTINATION", "Acre could not find a safe directory for this shell.", ExitCode.environment);
            const token = randomToken();
            const operationRecord = {
                schemaVersion: 1,
                kind: "review-refresh",
                token,
                repositoryCommonDir: repository.commonDir,
                targetPath: existing.worktree.path,
                targetHead: existing.worktree.head,
                safeDestination: safe.path,
                safeDisplay: safe.display,
                selector: options.selector,
                review,
                createdAt: nowIso(),
            };
            await writePendingOperation(operationRecord);
            try {
                await writeResumeDirective(context.shellBridge.directiveFile, safe.path, token);
            }
            catch (error) {
                await removePendingOperation(token).catch(() => undefined);
                throw error;
            }
            return ExitCode.resume;
        }
        return applyReviewRefresh(context, repository, existing.worktree, options.selector, review, options.stay);
    }
    const destination = await canonical(reviewWorktreePath(repository, review.number));
    if (await lexists(destination) || repository.worktrees.some((worktree) => worktree.path === destination)) {
        fail("ACRE_PATH_EXISTS", `The review destination already exists: ${destination}`, ExitCode.conflict, { path: destination });
    }
    const lock = await acquireRepositoryLock(repository.id, `acre review ${review.number}`);
    try {
        repository = (await discoverRepository(repository.effectiveDirectory, { required: true, remember: true })) ?? repository;
        if (await lexists(destination) || repository.worktrees.some((worktree) => worktree.path === destination)) {
            fail("ACRE_CHANGED_CONCURRENTLY", "The review destination was created while Acre was preparing it.", ExitCode.conflict, {
                path: destination,
            });
        }
        await mkdir(path.dirname(destination), { recursive: true, mode: 0o700 });
        const progress = delayedProgress(context.renderer, `<bold>Checking out <magenta>PR #${review.number}</magenta></bold>`);
        const checkout = await checkoutPullRequestWorktree(repository, options.selector, destination);
        progress.complete();
        if (!checkout.ok) {
            await rmdir(destination).catch(() => undefined);
            fail("ACRE_GH_CHECKOUT_FAILED", `GitHub CLI could not check out PR #${review.number}.`, ExitCode.network, {
                stderr: checkout.stderr,
            });
        }
        repository = (await discoverRepository(destination, { required: true, remember: true })) ?? repository;
        const worktree = repository.worktrees.find((item) => item.path === destination);
        if (!worktree) {
            fail("ACRE_PARTIAL_CREATION", "The review directory was created, but its worktree registration is unavailable.", ExitCode.git, {
                path: destination,
            });
        }
        const metadataWarning = await saveReviewMetadata(repository, worktree, review)
            .then(() => undefined)
            .catch((error) => error instanceof Error ? error.message : String(error));
        return finishReview(context, repository, worktree, review, "created", options.stay, metadataWarning);
    }
    finally {
        await lock.release();
    }
}
export async function applyReviewRefresh(context, repository, target, selector, review, stay) {
    const lock = await acquireRepositoryLock(repository.id, `acre review ${review.number} --refresh`);
    try {
        repository = (await discoverRepository(repository.effectiveDirectory, { required: true, remember: true })) ?? repository;
        const current = repository.worktrees.find((worktree) => worktree.path === target.path);
        if (!current || current.head !== target.head) {
            fail("ACRE_CHANGED_CONCURRENTLY", "The review worktree changed before it could be refreshed.", ExitCode.conflict, { path: target.path });
        }
        const status = await readWorkingTreeStatus(current.path);
        const operation = await detectOperation(current.path);
        if (!status || status.isDirty || operation) {
            fail("ACRE_REVIEW_DIRTY", `PR #${review.number} is no longer safe to refresh.`, ExitCode.refused, { path: current.path });
        }
        const previousMetadata = await readWorktreeMetadata(repository.id, current);
        const removed = await removeWorktree(repository, current.path, false);
        if (!removed.ok) {
            fail("ACRE_GIT_FAILED", "Git could not remove the previous review worktree.", ExitCode.git, {
                stderr: removed.stderr,
            });
        }
        await removeWorktreeMetadata(repository.id, current).catch(() => undefined);
        const progress = delayedProgress(context.renderer, `<bold>Refreshing <magenta>PR #${review.number}</magenta></bold>`);
        const checkout = await checkoutPullRequestWorktree(repository, selector, current.path);
        progress.complete();
        if (!checkout.ok) {
            const restored = await restorePreviousReview(repository, current, previousMetadata);
            fail(restored.ok ? "ACRE_REVIEW_REFRESH_FAILED_RESTORED" : "ACRE_REVIEW_REFRESH_PARTIAL", restored.ok
                ? `PR #${review.number} could not be refreshed; Acre restored the previous review worktree.`
                : `The previous review worktree was removed, but PR #${review.number} could not be checked out again.`, ExitCode.network, {
                path: current.path,
                stderr: checkout.stderr,
                previous_review_restored: restored.ok,
                restore_error: restored.error,
            });
        }
        repository = (await discoverRepository(current.path, { required: true, remember: true })) ?? repository;
        const refreshed = repository.worktrees.find((worktree) => worktree.path === current.path);
        if (!refreshed) {
            fail("ACRE_PARTIAL_CREATION", "The refreshed review registration could not be found.", ExitCode.git, {
                path: current.path,
            });
        }
        const metadataWarning = await saveReviewMetadata(repository, refreshed, review)
            .then(() => undefined)
            .catch((error) => error instanceof Error ? error.message : String(error));
        return finishReview(context, repository, refreshed, review, "updated", stay, metadataWarning);
    }
    finally {
        await lock.release();
    }
}
async function restorePreviousReview(repository, previous, metadata) {
    let latest = await discoverRepository(repository.effectiveDirectory, { required: false, remember: false });
    const registered = latest?.worktrees.find((worktree) => worktree.path === previous.path);
    if (registered) {
        return { ok: false, error: "A worktree registration remains at the review path." };
    }
    await rmdir(previous.path).catch(() => undefined);
    const restored = await createDetachedWorktree(repository, previous.path, previous.head);
    if (!restored.ok)
        return { ok: false, error: restored.stderr || "Git could not restore the previous commit." };
    latest = await discoverRepository(previous.path, { required: false, remember: true });
    const worktree = latest?.worktrees.find((candidate) => candidate.path === previous.path);
    if (!latest || !worktree)
        return { ok: false, error: "The restored worktree could not be verified." };
    if (metadata)
        await writeWorktreeMetadata(latest.id, worktree, metadata).catch(() => undefined);
    return { ok: true };
}
async function finishReview(context, repository, worktree, review, mode, stay, metadataWarning) {
    const target = await preserveRelativeLocation(repository, worktree, context.cwd);
    const navigation = !stay && context.outputMode !== "json"
        ? await navigateOrExplain(context, target)
        : { navigated: false, alreadyHere: false, target };
    if (context.outputMode === "json") {
        context.renderer.json({
            ok: true,
            mode,
            review,
            path: worktree.path,
            target_path: target.path,
            head: worktree.head,
            navigated: false,
            relative_directory_missing: target.relativeMissing,
            metadata_warning: metadataWarning ?? null,
        });
        return 0;
    }
    const verb = mode === "created" ? "Created review worktree"
        : mode === "updated" ? "Updated review worktree"
            : mode === "refresh-declined" ? "Kept existing review worktree"
                : "Reused review worktree";
    const heading = `<bold><green>${verb}</green></bold>
<bold><magenta>PR #${review.number}</magenta> · ${escapeMarkup(review.title)}</bold>

  Author    ${escapeMarkup(review.author)}
  Base      <blue>${escapeMarkup(review.baseRefName)}</blue>
  Head      <blue>${escapeMarkup(review.headRefName)}</blue>
  Commit    <dim>${escapeMarkup(review.headOid.slice(0, 8))}</dim>`;
    if (navigation.navigated) {
        context.renderer.success(`${heading}

<green>→</green> <bold><blue>${escapeMarkup(target.display)}</blue></bold>`);
    }
    else if (stay) {
        context.renderer.success(`${heading}

  <dim>${escapeMarkup(displayPath(worktree.path))}</dim>`);
    }
    else {
        context.renderer.success(`${heading}

  <dim>${escapeMarkup(displayPath(worktree.path))}</dim>

Acre cannot move this shell without shell integration.

Run:
  <blue>cd ${escapeMarkup(shellQuote(target.path))}</blue>`);
    }
    if (review.state.toUpperCase() !== "OPEN") {
        context.renderer.warning(`<bold><yellow>This pull request is ${escapeMarkup(review.state.toLowerCase())}.</yellow></bold>
The review worktree remains available for inspection.`);
    }
    if (target.relativeMissing) {
        context.renderer.warning(`<yellow>The previous subdirectory does not exist in this review.</yellow>
Opened the worktree root instead.`);
    }
    if (metadataWarning) {
        context.renderer.warning(`<bold><yellow>Review worktree is ready, but Acre metadata could not be saved</yellow></bold>

  <dim>${escapeMarkup(metadataWarning)}</dim>

Git remains authoritative; the worktree is usable.`);
    }
    return 0;
}
async function findReviewWorktree(repository, number) {
    for (const worktree of repository.worktrees) {
        const metadata = await readWorktreeMetadata(repository.id, worktree);
        if (metadata?.review?.number === number) {
            return { worktree, metadata: metadata };
        }
    }
    return undefined;
}
async function saveReviewMetadata(repository, worktree, review) {
    await writeWorktreeMetadata(repository.id, worktree, {
        schemaVersion: 1,
        worktreePath: worktree.path,
        createdAt: nowIso(),
        createdFrom: { displayName: `PR #${review.number}`, oid: review.headOid },
        review,
    });
}
async function selectSafeReviewDestination(repository, target, cwd) {
    const relative = path.relative(target.path, cwd);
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
function shellQuote(value) {
    if (/^[A-Za-z0-9_./:@+-]+$/.test(value))
        return value;
    return `'${value.replaceAll("'", `'\\''`)}'`;
}
//# sourceMappingURL=review.js.map