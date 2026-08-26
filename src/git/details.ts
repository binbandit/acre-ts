import type { ComparisonBase, Repository, WorktreeDetails, WorktreeRecord } from "../core/types.js";
import { aheadBehind, isAncestor, latestCommit, localBranch, resolveComparisonBase } from "./refs.js";
import { detectOperation, ignoredEntries, readWorkingTreeStatus } from "./status.js";

export async function inspectWorktreeSummary(
  repository: Repository,
  worktree: WorktreeRecord,
  comparisonBase?: ComparisonBase,
): Promise<WorktreeDetails> {
  if (worktree.health !== "healthy" || worktree.bare) return { worktree };
  const base = comparisonBase ?? await resolveComparisonBase(repository);
  const [status, relation, merged] = await Promise.all([
    readWorkingTreeStatus(worktree.path),
    base && worktree.head ? aheadBehind(repository, base.oid, worktree.head) : Promise.resolve(undefined),
    base && worktree.head ? isAncestor(repository, worktree.head, base.oid) : Promise.resolve(undefined),
  ]);
  return {
    worktree,
    status,
    comparisonBase: base,
    aheadBehind: relation,
    merged,
  };
}

export async function inspectWorktree(
  repository: Repository,
  worktree: WorktreeRecord,
  includeIgnored = false,
): Promise<WorktreeDetails> {
  if (worktree.health !== "healthy" || worktree.bare) return { worktree };

  const [status, comparisonBase, commit, operation, ignored] = await Promise.all([
    readWorkingTreeStatus(worktree.path),
    resolveComparisonBase(repository),
    latestCommit(worktree.path),
    detectOperation(worktree.path),
    includeIgnored ? ignoredEntries(worktree.path) : Promise.resolve(undefined),
  ]);
  const [relation, merged, branch] = await Promise.all([
    comparisonBase && worktree.head
      ? aheadBehind(repository, comparisonBase.oid, worktree.head)
      : Promise.resolve(undefined),
    comparisonBase && worktree.head
      ? isAncestor(repository, worktree.head, comparisonBase.oid)
      : Promise.resolve(undefined),
    worktree.branch ? localBranch(repository, worktree.branch) : Promise.resolve(undefined),
  ]);

  return {
    worktree,
    status,
    comparisonBase,
    aheadBehind: relation,
    merged,
    upstream: branch?.upstream,
    latestCommit: commit,
    operation,
    ignoredEntries: ignored,
  };
}
