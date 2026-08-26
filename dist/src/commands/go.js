import { ExitCode, fail } from "../core/errors.js";
import { resolveScope } from "../core/scope.js";
import { navigateOrExplain, preserveRelativeLocation } from "../core/navigation.js";
import { requireNavigableWorktree, requireSingleSelector, resolveSelector } from "../git/worktrees.js";
import { readWorkingTreeStatus } from "../git/status.js";
import { pickOne } from "../ui/picker.js";
import { changeSummary, displayName } from "../utils/format.js";
import { displayPath } from "../utils/paths.js";
import { escapeMarkup } from "../ui/markup.js";
export async function commandGo(context, options) {
    const repositories = await resolveScope(context, context.global.all);
    let repository;
    let worktree;
    if (!options.selector) {
        if (!context.interactive || context.outputMode === "json") {
            fail("ACRE_SELECTOR_REQUIRED", "A worktree is required.", ExitCode.usage);
        }
        const candidates = repositories.flatMap((repo) => repo.worktrees.map((item) => ({ repository: repo, worktree: item })));
        const rows = await Promise.all(candidates.map(async (candidate) => {
            const status = candidate.worktree.health === "healthy" && !candidate.worktree.bare
                ? await readWorkingTreeStatus(candidate.worktree.path)
                : undefined;
            const prefix = context.global.all ? `${candidate.repository.name}:` : "";
            return {
                value: candidate,
                primary: `${prefix}${displayName(candidate.worktree)}`,
                secondary: status ? changeSummary(status) : candidate.worktree.health,
                current: candidate.repository.currentWorktree?.path === candidate.worktree.path,
            };
        }));
        const picked = await pickOne(context.renderer, "Go to a worktree", "go", rows);
        if (picked.kind === "cancelled")
            return 0;
        if (picked.kind === "interrupted")
            fail("ACRE_INTERRUPTED", "Nothing was changed.", ExitCode.interrupted);
        ({ repository, worktree } = picked.value);
    }
    else {
        const match = requireSingleSelector(await resolveSelector(repositories, options.selector, context.global.all), options.selector);
        repository = match.repository;
        worktree = match.worktree;
    }
    await requireNavigableWorktree(repository, worktree);
    const navigationTarget = await preserveRelativeLocation(repository, worktree, context.cwd);
    const result = await navigateOrExplain(context, navigationTarget);
    if (context.outputMode === "json") {
        context.renderer.json({
            ok: true,
            repository: repository.name,
            worktree: {
                path: worktree.path,
                branch: worktree.branch ?? null,
                head: worktree.head,
                detached: worktree.detached,
            },
            target_path: navigationTarget.path,
            navigated: false,
            already_here: result.alreadyHere,
            relative_directory_missing: navigationTarget.relativeMissing,
        });
        return 0;
    }
    if (result.alreadyHere) {
        context.renderer.success(`<bold>Already here</bold>
<green>→</green> <bold><blue>${escapeMarkup(navigationTarget.display)}</blue></bold>`);
    }
    else if (result.navigated) {
        context.renderer.success(`<green>→</green> <bold><blue>${escapeMarkup(navigationTarget.display)}</blue></bold>`);
    }
    else {
        context.renderer.success(`<bold>${escapeMarkup(displayName(worktree))}</bold>
<dim>${escapeMarkup(displayPath(navigationTarget.path))}</dim>

Acre cannot move this shell without shell integration.

Run:
  <blue>cd ${escapeMarkup(shellQuote(navigationTarget.path))}</blue>

Install navigation with <blue>acre setup</blue>.`);
    }
    if (navigationTarget.relativeMissing) {
        context.renderer.warning(`<yellow>Previous subdirectory is unavailable in this worktree.</yellow>
Opened the worktree root instead.`);
    }
    return 0;
}
function shellQuote(value) {
    if (/^[A-Za-z0-9_./:@+-]+$/.test(value))
        return value;
    return `'${value.replaceAll("'", `'\\''`)}'`;
}
//# sourceMappingURL=go.js.map