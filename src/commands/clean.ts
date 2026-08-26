import type { CommandContext } from "../core/context.js";
import type { CleanOptions, ComparisonBase, Repository, WorkingTreeStatus, WorktreeRecord } from "../core/types.js";
import { ExitCode, fail } from "../core/errors.js";
import { requireRepository } from "../core/scope.js";
import {
  deleteBranchIfMatches,
  fetchExactRemoteBranch,
  isAncestor,
  localBranch,
  resolveCommit,
  resolveComparisonBase,
} from "../git/refs.js";
import { detectOperation, readIgnoredSnapshot, readWorkingTreeStatus } from "../git/status.js";
import { removeWorktree } from "../git/worktrees.js";
import { discoverRepository } from "../git/repository.js";
import { liveSessionsInside } from "../state/live-sessions.js";
import { removeWorktreeMetadata } from "../state/metadata.js";
import { acquireRepositoryLock } from "../state/lock.js";
import { confirm } from "../ui/prompt.js";
import { delayedProgress } from "../ui/progress.js";
import { displayName, plural } from "../utils/format.js";
import { isInside } from "../utils/paths.js";
import { escapeMarkup } from "../ui/markup.js";

interface CleanCandidate {
  readonly worktree: WorktreeRecord;
  readonly status: WorkingTreeStatus;
  readonly ignoredCount: number;
  readonly ignoredFingerprint: string;
}

interface CleanSkip {
  readonly worktree: WorktreeRecord;
  readonly reason: string;
}

interface CleanPlan {
  readonly repository: Repository;
  readonly base: ComparisonBase;
  readonly candidates: readonly CleanCandidate[];
  readonly skipped: readonly CleanSkip[];
}

interface CleanFailure {
  readonly candidate: CleanCandidate;
  readonly reason: string;
}

interface CleanPartial {
  readonly candidate: CleanCandidate;
  readonly reason: string;
}

export async function commandClean(context: CommandContext, options: CleanOptions): Promise<number> {
  if (context.outputMode === "json" && !options.dryRun && !options.yes) {
    fail("ACRE_JSON_CONFIRMATION_REQUIRED", "Use --dry-run or --yes with clean --json.", ExitCode.refused);
  }

  const repository = await requireRepository(context);
  let base = await resolveComparisonBase(repository);
  if (!base) fail("ACRE_BASE_NOT_FOUND", "A comparison base could not be resolved.", ExitCode.notFound);

  if (options.fresh) base = await refreshComparisonBase(context, repository, base);

  const progress = delayedProgress(context.renderer, "<bold>Inspecting worktrees</bold>");
  const plan = await buildCleanPlan(context, repository, base);
  progress.complete();

  if (plan.candidates.length === 0) {
    renderNothingToClean(context, plan, options);
    return 0;
  }

  if (context.outputMode === "json" && options.dryRun) {
    context.renderer.json({
      ok: true,
      dry_run: true,
      base: base.displayName,
      candidates: plan.candidates.map(serializeCandidate),
      skipped: serializeSkips(plan.skipped),
    });
    return 0;
  }

  if (context.outputMode !== "json") renderCleanPlan(context, plan, options.verbose);
  if (options.dryRun) return 0;

  if (!options.yes) {
    if (!context.interactive) fail("ACRE_CONFIRMATION_REQUIRED", "Confirmation is required.", ExitCode.refused);
    const approved = await confirm(
      context.renderer,
      `<bold>Remove ${plural(plan.candidates.length, "worktree")} and ${plural(plan.candidates.length, "local branch")}?</bold> `,
      false,
    );
    if (!approved) {
      context.renderer.success("<bold>Nothing was removed.</bold>");
      return 0;
    }
  }

  return applyCleanPlan(context, plan);
}

async function refreshComparisonBase(
  context: CommandContext,
  repository: Repository,
  base: ComparisonBase,
): Promise<ComparisonBase> {
  if (!base.remote || !base.remoteBranch) {
    fail(
      "ACRE_FRESH_UNAVAILABLE",
      `Acre cannot refresh ${base.displayName} without an exact upstream branch.`,
      ExitCode.usage,
      { base: base.displayName },
    );
  }
  const remoteRef = `${base.remote}/${base.remoteBranch}`;
  const progress = delayedProgress(context.renderer, `<bold>Fetching <blue>${escapeMarkup(remoteRef)}</blue></bold>`);
  const fetched = await fetchExactRemoteBranch(repository, base.remote, base.remoteBranch);
  progress.complete();
  if (!fetched.ok) {
    fail("ACRE_FETCH_FAILED", `Could not fetch ${base.displayName}.`, ExitCode.network, { stderr: fetched.stderr });
  }
  const oid = await resolveCommit(repository, remoteRef);
  if (!oid) fail("ACRE_BASE_NOT_FOUND", "The refreshed comparison base could not be resolved.", ExitCode.notFound);
  return { ...base, oid };
}

async function buildCleanPlan(
  context: CommandContext,
  repository: Repository,
  base: ComparisonBase,
): Promise<CleanPlan> {
  const inspected = await Promise.all(
    repository.worktrees.map((worktree) => inspectCleanCandidate(context, repository, base, worktree)),
  );
  const candidates: CleanCandidate[] = [];
  const skipped: CleanSkip[] = [];
  for (const result of inspected) {
    if ("candidate" in result) candidates.push(result.candidate);
    else skipped.push(result.skip);
  }
  return { repository, base, candidates, skipped };
}

async function inspectCleanCandidate(
  context: CommandContext,
  repository: Repository,
  base: ComparisonBase,
  worktree: WorktreeRecord,
): Promise<{ candidate: CleanCandidate } | { skip: CleanSkip }> {
  const skip = (reason: string): { skip: CleanSkip } => ({ skip: { worktree, reason } });
  if (worktree.isMain) return skip("main worktree");
  if (worktree.health !== "healthy") return skip(worktree.health);
  if (worktree.locked) return skip("locked");
  if (worktree.detached || !worktree.branch) return skip("detached");
  if (isInside(worktree.path, context.cwd)) return skip("current worktree");

  const [sessions, operation, status] = await Promise.all([
    liveSessionsInside(worktree.path, context.shellBridge.sessionId),
    detectOperation(worktree.path),
    readWorkingTreeStatus(worktree.path),
  ]);
  if (sessions.length > 0) return skip("used by another shell");
  if (operation) return skip(`${operation} in progress`);
  if (!status) return skip("status unavailable");
  if (status.isDirty) return skip("contains changes");

  const [merged, ignored] = await Promise.all([
    isAncestor(repository, worktree.head, base.oid),
    readIgnoredSnapshot(worktree.path),
  ]);
  if (merged !== true) return skip(merged === false ? "not fully merged" : "merge state unknown");
  if (!ignored) return skip("ignored contents could not be verified");

  return {
    candidate: {
      worktree,
      status,
      ignoredCount: ignored.count,
      ignoredFingerprint: ignored.fingerprint,
    },
  };
}

async function applyCleanPlan(context: CommandContext, plan: CleanPlan): Promise<number> {
  const lock = await acquireRepositoryLock(plan.repository.id, "acre clean");
  const completed: CleanCandidate[] = [];
  const partial: CleanPartial[] = [];
  const failed: CleanFailure[] = [];

  try {
    let repository = await rediscover(plan.repository);
    for (const candidate of plan.candidates) {
      const current = repository.worktrees.find((worktree) => worktree.path === candidate.worktree.path);
      if (!current || current.head !== candidate.worktree.head || current.branch !== candidate.worktree.branch) {
        failed.push({ candidate, reason: "changed after confirmation" });
        continue;
      }

      const [status, operation, merged, sessions, ignored] = await Promise.all([
        readWorkingTreeStatus(current.path),
        detectOperation(current.path),
        isAncestor(repository, current.head, plan.base.oid),
        liveSessionsInside(current.path, context.shellBridge.sessionId),
        readIgnoredSnapshot(current.path),
      ]);
      const safe =
        status?.fingerprint === candidate.status.fingerprint &&
        status.isDirty === false &&
        !operation &&
        merged === true &&
        sessions.length === 0 &&
        !current.locked &&
        ignored?.fingerprint === candidate.ignoredFingerprint;
      if (!safe) {
        failed.push({ candidate, reason: "no longer safe to remove" });
        continue;
      }

      const progress = delayedProgress(
        context.renderer,
        `<bold>Removing <blue>${escapeMarkup(displayName(current))}</blue></bold>`,
      );
      const worktreeResult = await removeWorktree(repository, current.path, candidate.ignoredCount > 0);
      progress.complete();
      if (!worktreeResult.ok) {
        failed.push({ candidate, reason: worktreeResult.stderr || "Git could not remove the worktree" });
        continue;
      }
      await removeWorktreeMetadata(repository.id, current).catch(() => undefined);

      const branch = current.branch ? await localBranch(repository, current.branch) : undefined;
      if (!branch || branch.oid !== current.head) {
        partial.push({ candidate, reason: "worktree removed; branch changed and was kept" });
        repository = await rediscover(repository);
        continue;
      }

      const branchResult = await deleteBranchIfMatches(repository, current.branch ?? "", current.head);
      if (!branchResult.ok) {
        partial.push({
          candidate,
          reason: `worktree removed; branch kept${branchResult.stderr ? `: ${branchResult.stderr}` : ""}`,
        });
      } else {
        completed.push(candidate);
      }
      repository = await rediscover(repository);
    }
  } finally {
    await lock.release();
  }

  renderCleanResult(context, completed, partial, failed);
  return partial.length > 0 || failed.length > 0 ? ExitCode.git : 0;
}

async function rediscover(repository: Repository): Promise<Repository> {
  return (await discoverRepository(repository.effectiveDirectory, { required: true, remember: true })) ?? repository;
}

function renderNothingToClean(context: CommandContext, plan: CleanPlan, options: CleanOptions): void {
  if (context.outputMode === "json") {
    context.renderer.json({
      ok: true,
      dry_run: options.dryRun,
      base: plan.base.displayName,
      candidates: [],
      skipped: serializeSkips(plan.skipped),
    });
    return;
  }
  context.renderer.success(`<bold>Nothing is ready to clean</bold>

Acre found no clean linked worktree whose branch is fully contained in <blue>${escapeMarkup(plan.base.displayName)}</blue>.${options.verbose ? renderSkipped(plan.skipped) : ""}`);
}

function renderCleanPlan(context: CommandContext, plan: CleanPlan, verbose: boolean): void {
  const rows = plan.candidates.map((candidate) => {
    const ignored = candidate.ignoredCount
      ? ` · <yellow>${plural(candidate.ignoredCount, "ignored item")}</yellow>`
      : "";
    return `  <blue>${escapeMarkup(displayName(candidate.worktree))}</blue>\n    clean · fully merged into <blue>${escapeMarkup(plan.base.displayName)}</blue>${ignored}`;
  }).join("\n\n");
  context.renderer.success(`<bold>Safe to remove</bold>

${rows}

Will remove:
  ${plural(plan.candidates.length, "worktree")}
  ${plural(plan.candidates.length, "local branch")}

Every branch tip is fully contained in <blue>${escapeMarkup(plan.base.displayName)}</blue>.${verbose ? renderSkipped(plan.skipped) : ""}`);
}

function renderCleanResult(
  context: CommandContext,
  completed: readonly CleanCandidate[],
  partial: readonly CleanPartial[],
  failed: readonly CleanFailure[],
): void {
  const worktreesRemoved = completed.length + partial.length;
  if (context.outputMode === "json") {
    context.renderer.json({
      ok: partial.length === 0 && failed.length === 0,
      removed: completed.map(serializeCandidate),
      worktree_removed_branch_kept: partial.map((item) => ({
        ...serializeCandidate(item.candidate),
        reason: item.reason,
      })),
      not_removed: failed.map((item) => ({
        ...serializeCandidate(item.candidate),
        reason: item.reason,
      })),
    }, partial.length > 0 || failed.length > 0);
    return;
  }

  if (partial.length === 0 && failed.length === 0) {
    context.renderer.success(
      `<bold><green>Removed ${plural(completed.length, "worktree")} and ${plural(completed.length, "local branch")}</green></bold>`,
    );
    return;
  }

  const sections = [
    "<bold>Clean completed with exceptions</bold>",
    "",
    `<green>Removed</green>  ${plural(worktreesRemoved, "worktree")}`,
    `<green>Deleted</green>  ${plural(completed.length, "local branch")}`,
  ];
  if (partial.length > 0) {
    sections.push(
      "",
      `<bold><yellow>Kept ${plural(partial.length, "branch", "branches")}</yellow></bold>`,
      ...partial.map((item) =>
        `  <blue>${escapeMarkup(displayName(item.candidate.worktree))}</blue>  <dim>${escapeMarkup(item.reason)}</dim>`,
      ),
    );
  }
  if (failed.length > 0) {
    sections.push(
      "",
      `<bold><yellow>Did not remove ${plural(failed.length, "worktree")}</yellow></bold>`,
      ...failed.map((item) =>
        `  <blue>${escapeMarkup(displayName(item.candidate.worktree))}</blue>  <dim>${escapeMarkup(item.reason)}</dim>`,
      ),
    );
  }
  context.renderer.success(sections.join("\n"));
}

function renderSkipped(skipped: readonly CleanSkip[]): string {
  if (skipped.length === 0) return "";
  return `\n\n<bold>Not included</bold>\n${skipped.map((item) =>
    `  <blue>${escapeMarkup(displayName(item.worktree))}</blue>  <dim>${escapeMarkup(item.reason)}</dim>`,
  ).join("\n")}`;
}

function serializeCandidate(candidate: CleanCandidate): Record<string, unknown> {
  return {
    path: candidate.worktree.path,
    branch: candidate.worktree.branch,
    head: candidate.worktree.head,
    ignored_items: candidate.ignoredCount,
  };
}

function serializeSkips(skipped: readonly CleanSkip[]): unknown[] {
  return skipped.map((item) => ({
    path: item.worktree.path,
    branch: item.worktree.branch ?? null,
    reason: item.reason,
  }));
}
