import type { CommandContext } from "../core/context.js";
import type { PathOptions, Repository, WorktreeRecord } from "../core/types.js";
import { ExitCode, fail } from "../core/errors.js";
import { resolveScope } from "../core/scope.js";
import { requireNavigableWorktree, requireSingleSelector, resolveSelector } from "../git/worktrees.js";
import { canonical } from "../utils/paths.js";

export async function commandPath(context: CommandContext, options: PathOptions): Promise<number> {
  const repositories = await resolveScope(context, context.global.all);
  let repository: Repository;
  let worktree: WorktreeRecord;

  if (!options.selector) {
    const currents = repositories.flatMap((repo) => repo.currentWorktree ? [{ repository: repo, worktree: repo.currentWorktree }] : []);
    if (currents.length !== 1 || !currents[0]) fail("ACRE_SELECTOR_REQUIRED", "A worktree is required.", ExitCode.usage);
    ({ repository, worktree } = currents[0]);
  } else {
    const match = requireSingleSelector(
      await resolveSelector(repositories, options.selector, context.global.all),
      options.selector,
    );
    repository = match.repository;
    worktree = match.worktree;
  }

  await requireNavigableWorktree(repository, worktree);
  const absolute = await canonical(worktree.path);
  if (context.outputMode === "json") {
    context.renderer.json({
      ok: true,
      path: absolute,
      worktree: { branch: worktree.branch ?? null, head: worktree.head, detached: worktree.detached },
    });
  } else {
    context.renderer.raw(`${absolute}\n`);
  }
  return 0;
}
