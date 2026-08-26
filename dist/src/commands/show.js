import { ExitCode, fail } from "../core/errors.js";
import { resolveScope } from "../core/scope.js";
import { inspectWorktree } from "../git/details.js";
import { requireSingleSelector, resolveSelector } from "../git/worktrees.js";
import { readWorktreeMetadata } from "../state/metadata.js";
import { displayName, plural } from "../utils/format.js";
import { displayPath } from "../utils/paths.js";
import { escapeMarkup } from "../ui/markup.js";
export async function commandShow(context, options) {
    const repositories = await resolveScope(context, context.global.all);
    let repository;
    let worktree;
    if (!options.selector) {
        const currents = repositories.flatMap((repo) => repo.currentWorktree ? [{ repository: repo, worktree: repo.currentWorktree }] : []);
        if (currents.length !== 1 || !currents[0])
            fail("ACRE_SELECTOR_REQUIRED", "A worktree is required.", ExitCode.usage);
        ({ repository, worktree } = currents[0]);
    }
    else {
        const match = requireSingleSelector(await resolveSelector(repositories, options.selector, context.global.all), options.selector);
        repository = match.repository;
        worktree = match.worktree;
    }
    const [details, metadata] = await Promise.all([
        inspectWorktree(repository, worktree, options.verbose),
        readWorktreeMetadata(repository.id, worktree),
    ]);
    if (context.outputMode === "json") {
        context.renderer.json({
            ok: true,
            repository: { id: repository.id, name: repository.name, common_dir: repository.commonDir },
            worktree: {
                path: worktree.path,
                branch: worktree.branch ?? null,
                head: worktree.head,
                detached: worktree.detached,
                main: worktree.isMain,
                locked: worktree.locked,
                lock_reason: worktree.lockReason ?? null,
                prunable: worktree.prunable,
                health: worktree.health,
            },
            metadata: metadata ?? null,
            status: details.status ?? null,
            comparison_base: details.comparisonBase ?? null,
            ahead_behind: details.aheadBehind ?? null,
            merged: details.merged ?? null,
            upstream: details.upstream ?? null,
            latest_commit: details.latestCommit ?? null,
            operation: details.operation ?? null,
            ignored_entries: options.verbose ? details.ignoredEntries ?? [] : undefined,
        });
        return 0;
    }
    const heading = metadata?.review
        ? `<magenta>PR #${metadata.review.number}</magenta> · ${escapeMarkup(metadata.review.title)}`
        : `<blue>${escapeMarkup(displayName(worktree))}</blue>`;
    const identityRows = [
        `  Path          <dim>${escapeMarkup(displayPath(worktree.path))}</dim>`,
        `  Branch        ${worktree.branch ? `<blue>${escapeMarkup(worktree.branch)}</blue>` : "detached"}`,
        `  HEAD          <dim>${escapeMarkup(worktree.head.slice(0, 12))}</dim>`,
        `  Base          ${details.comparisonBase ? `<blue>${escapeMarkup(details.comparisonBase.displayName)}</blue>` : "unavailable"}`,
        `  Upstream      ${details.upstream ? `<blue>${escapeMarkup(details.upstream)}</blue>` : "not published"}`,
    ];
    if (worktree.locked)
        identityRows.push(`  Lock          <yellow>${escapeMarkup(worktree.lockReason ?? "locked")}</yellow>`);
    if (worktree.health !== "healthy")
        identityRows.push(`  Health        <yellow>${worktree.health}</yellow>`);
    const sections = [`<bold>${heading}</bold>`, "", ...identityRows];
    if (metadata?.review) {
        sections.push("", "<bold>Review</bold>", `  Author        ${escapeMarkup(metadata.review.author)}`, `  State         ${escapeMarkup(metadata.review.state.toLowerCase())}`, `  Base          <blue>${escapeMarkup(metadata.review.baseRefName)}</blue>`, `  Head          <blue>${escapeMarkup(metadata.review.headRefName)}</blue>`, `  URL           <dim>${escapeMarkup(metadata.review.url)}</dim>`);
    }
    if (details.status) {
        sections.push("", "<bold>Changes</bold>", `  staged        ${details.status.staged}`, `  modified      ${details.status.modified}`, `  untracked     ${details.status.untracked}`, `  conflicted    ${details.status.conflicted}`);
    }
    else if (worktree.health === "healthy" && !worktree.bare) {
        sections.push("", "<bold><yellow>Status unavailable</yellow></bold>");
    }
    if (details.aheadBehind) {
        sections.push("", "<bold>History</bold>", `  ahead         ${plural(details.aheadBehind.ahead, "commit")}`, `  behind        ${plural(details.aheadBehind.behind, "commit")}`, `  merged        ${details.merged === true ? "yes" : details.merged === false ? "no" : "unknown"}`);
    }
    if (details.latestCommit) {
        sections.push("", "<bold>Latest commit</bold>", `  <dim>${escapeMarkup(details.latestCommit.shortOid)}</dim>  ${escapeMarkup(details.latestCommit.subject)}`, `  <dim>${escapeMarkup(details.latestCommit.authoredAt)}</dim>`);
    }
    if (details.operation)
        sections.push("", `<bold><yellow>${escapeMarkup(details.operation)} in progress</yellow></bold>`);
    if (options.verbose && details.ignoredEntries?.length) {
        sections.push("", "<bold>Ignored entries</bold>", ...details.ignoredEntries.map((entry) => `  <dim>${escapeMarkup(entry)}</dim>`));
    }
    context.renderer.success(sections.join("\n"));
    return 0;
}
//# sourceMappingURL=show.js.map