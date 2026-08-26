import { randomUUID } from "node:crypto";
import type { CommandContext } from "../core/context.js";
import type { PendingRemovalOperation, PendingReviewRefreshOperation, RemoveOptions } from "../core/types.js";
import { ExitCode, fail } from "../core/errors.js";
import { tryRepository, loadKnownRepositoryScope } from "../core/scope.js";
import { discoverRepository } from "../git/repository.js";
import { readPendingOperation, removePendingOperation } from "../state/operations.js";
import { buildRemovalPlan, applyRemovalPlan } from "./remove.js";
import { applyReviewRefresh } from "./review.js";

export function commandSessionId(context: CommandContext): number {
  context.renderer.raw(`${randomUUID()}\n`);
  return 0;
}

export async function commandComplete(
  context: CommandContext,
  kind: string,
): Promise<number> {
  if (kind === "commands") {
    context.renderer.raw("setup\nnew\ngo\nback\nshow\npath\nin\nremove\nclean\nreview\ndoctor\nshell\ncompletion\nversion\nhelp\n");
    return 0;
  }

  const local = await tryRepository(context);
  const repositories = local ? [local] : await loadKnownRepositoryScope();
  const values = new Set<string>();
  for (const repository of repositories) {
    for (const worktree of repository.worktrees) {
      if (worktree.branch) values.add(worktree.branch);
      values.add(worktree.path);
    }
  }
  context.renderer.raw(`${[...values].sort((a, b) => a.localeCompare(b)).join("\n")}${values.size ? "\n" : ""}`);
  return 0;
}

export async function commandResume(context: CommandContext, token: string): Promise<number> {
  const operation = await readPendingOperation(token);
  if (!operation) fail("ACRE_OPERATION_NOT_FOUND", "The pending Acre operation no longer exists.", ExitCode.notFound, { token });

  if (operation.kind === "remove-current") {
    const result = await resumeRemoval(context, operation);
    if (result === 0) await removePendingOperation(token);
    return result;
  }

  const result = await resumeReviewRefresh(context, operation);
  if (result === 0) await removePendingOperation(token);
  return result;
}

async function resumeRemoval(context: CommandContext, operation: PendingRemovalOperation): Promise<number> {
  const repository = await discoverRepository(operation.safeDestination, { required: true, remember: true });
  if (!repository || repository.commonDir !== operation.repositoryCommonDir) {
    fail("ACRE_OPERATION_CHANGED", "The safe destination no longer belongs to the expected repository.", ExitCode.conflict);
  }
  const target = repository.worktrees.find((worktree) => worktree.path === operation.targetPath);
  if (!target || target.head !== operation.targetHead || target.branch !== operation.targetBranch) {
    fail("ACRE_OPERATION_CHANGED", "The worktree changed before removal could resume.", ExitCode.conflict, { path: operation.targetPath });
  }
  const options: RemoveOptions = {
    selector: operation.targetPath,
    dryRun: false,
    yes: true,
    discard: operation.discard,
    deleteBranch: operation.deleteBranch,
    discardBranch: operation.discardBranch,
    unlock: operation.unlock,
  };
  const built = await buildRemovalPlan(context, repository, target, options);
  if (
    built.status.fingerprint !== operation.targetStatusFingerprint ||
    built.ignoredFingerprint !== operation.targetIgnoredFingerprint
  ) {
    fail("ACRE_OPERATION_CHANGED", "The worktree contents changed before removal could resume.", ExitCode.conflict, { path: operation.targetPath });
  }
  const plan = {
    ...built,
    currentContains: true,
    safeDestination: operation.safeDestination,
    safeDisplay: operation.safeDisplay,
  };
  return applyRemovalPlan(context, plan);
}

async function resumeReviewRefresh(
  context: CommandContext,
  operation: PendingReviewRefreshOperation,
): Promise<number> {
  const repository = await discoverRepository(operation.safeDestination, { required: true, remember: true });
  if (!repository || repository.commonDir !== operation.repositoryCommonDir) {
    fail("ACRE_OPERATION_CHANGED", "The safe destination no longer belongs to the expected repository.", ExitCode.conflict);
  }
  const target = repository.worktrees.find((worktree) => worktree.path === operation.targetPath);
  if (!target || target.head !== operation.targetHead) {
    fail("ACRE_OPERATION_CHANGED", "The review worktree changed before refresh could resume.", ExitCode.conflict, { path: operation.targetPath });
  }
  return applyReviewRefresh(context, repository, target, operation.selector, operation.review, false);
}
