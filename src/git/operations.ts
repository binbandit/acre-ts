import path from "node:path";
import { ExitCode, fail } from "../core/errors.js";
import type { Repository, ResolvedTarget, StoredTarget } from "../core/types.js";
import { ensureDirectory, exists, remove } from "../utils/fs.js";
import { decode, runGit } from "./runner.js";

// Detached on purpose. Slots hold no branch until someone claims one.
export async function createDetachedWorktree(repository: Repository, targetPath: string, ref: string): Promise<void> {
  await ensureDirectory(path.dirname(targetPath));
  if (await exists(targetPath)) {
    fail("ACRE_PATH_EXISTS", `The workspace path already exists: ${targetPath}`, ExitCode.conflict, { targetPath });
  }
  await runGit(["worktree", "add", "--detach", targetPath, ref], { cwd: repository.topLevel, timeoutMs: 120_000 });
}

export async function moveWorktree(repository: Repository, from: string, to: string): Promise<void> {
  await ensureDirectory(path.dirname(to));
  if (await exists(to)) {
    fail("ACRE_PATH_EXISTS", `The workspace path already exists: ${to}`, ExitCode.conflict, { from, to });
  }
  // git refuses to move a worktree it considers locked or unclean, so fall back to moving it ourselves.
  try {
    await runGit(["worktree", "move", from, to], { cwd: repository.topLevel, timeoutMs: 120_000 });
  } catch (error) {
    // Nothing at the source means the failure was real, not just git being cautious.
    if (!(await exists(from))) throw error;
    await import("node:fs/promises").then(({ rename }) => rename(from, to));
    // Fix up the .git pointers we just invalidated by renaming behind git's back.
    await runGit(["worktree", "repair", to], { cwd: repository.topLevel, timeoutMs: 120_000 });
  }
}

// Points a freshly claimed workspace at whatever the user actually asked for.
export async function bindTarget(repository: Repository, workspacePath: string, target: ResolvedTarget): Promise<void> {
  if (target.kind === "new-branch") {
    if (!target.localBranch) throw new Error("new branch target is incomplete");
    await runGit(["switch", "--create", target.localBranch, target.oid], { cwd: workspacePath, timeoutMs: 120_000 });
    await verifyBoundHead(workspacePath, target);
    return;
  }
  if (target.kind === "local-branch") {
    if (!target.localBranch) throw new Error("local branch target is incomplete");
    await runGit(["switch", target.localBranch], { cwd: workspacePath, timeoutMs: 120_000 });
    await verifyBoundHead(workspacePath, target);
    return;
  }
  if (target.kind === "remote-branch") {
    if (!target.localBranch || !target.remoteBranch) throw new Error("remote branch target is incomplete");
    await runGit(["switch", "--create", target.localBranch, target.oid], { cwd: workspacePath, timeoutMs: 120_000 });
    await runGit(["branch", "--set-upstream-to", target.remoteBranch, target.localBranch], { cwd: workspacePath, timeoutMs: 120_000 });
    await verifyBoundHead(workspacePath, target);
    return;
  }
  // PRs stay detached: the head is a commit we fetched, not a branch we own.
  if (target.kind === "pull-request") {
    await runGit(["switch", "--detach", target.oid], { cwd: workspacePath, timeoutMs: 120_000 });
    await verifyBoundHead(workspacePath, target);
    return;
  }
  throw new Error(`cannot bind target kind ${target.kind}`);
}

// Someone can push between resolving the target and checking it out. Better to stop than to lie.
async function verifyBoundHead(workspacePath: string, target: ResolvedTarget): Promise<void> {
  const actual = decode(await runGit(["rev-parse", "HEAD"], { cwd: workspacePath, timeoutMs: 30_000 }));
  if (actual === target.oid) return;
  fail(
    "ACRE_TARGET_MOVED",
    `${target.displayName} changed while Acre was opening it. Acre left the target untouched; run the command again.`,
    ExitCode.conflict,
    { target: target.displayName, expectedOid: target.oid, actualOid: actual },
  );
}


export async function restoreStoredTarget(workspacePath: string, target: StoredTarget): Promise<void> {
  if (target.localBranch) {
    await runGit(["switch", target.localBranch], { cwd: workspacePath, timeoutMs: 120_000 });
    return;
  }
  await runGit(["switch", "--detach", target.oid], { cwd: workspacePath, timeoutMs: 120_000 });
}

export async function detachWorkspace(workspacePath: string): Promise<void> {
  await runGit(["switch", "--detach"], { cwd: workspacePath, timeoutMs: 120_000 });
}

// Wipe it back to a known commit before it goes into the pool. reset first, then detach the branch.
export async function resetWorkspace(workspacePath: string, oid: string): Promise<void> {
  await runGit(["reset", "--hard", oid], { cwd: workspacePath, timeoutMs: 120_000 });
  await runGit(["switch", "--detach", oid], { cwd: workspacePath, timeoutMs: 120_000 });
}

export async function removeWorktree(repository: Repository, targetPath: string, force = false): Promise<void> {
  await runGit(["worktree", "remove", ...(force ? ["--force"] : []), targetPath], { cwd: repository.topLevel, timeoutMs: 120_000 });
}

export async function pruneWorktrees(repository: Repository): Promise<void> {
  await runGit(["worktree", "prune"], { cwd: repository.topLevel, timeoutMs: 120_000 });
}

export async function repairWorktrees(repository: Repository): Promise<void> {
  await runGit(["worktree", "repair"], { cwd: repository.topLevel, timeoutMs: 120_000 });
}

export async function unlockWorktree(repository: Repository, targetPath: string): Promise<void> {
  await runGit(["worktree", "unlock", targetPath], { cwd: repository.topLevel, timeoutMs: 120_000 });
}

export async function fetchRef(repository: Repository, remote: string, source: string, destination?: string): Promise<void> {
  const refspec = destination ? `+${source}:${destination}` : source;
  await runGit(["fetch", "--no-tags", remote, refspec], { cwd: repository.topLevel, timeoutMs: 180_000 });
}

export async function deletePathIfUnregistered(targetPath: string): Promise<void> {
  await remove(targetPath);
}

// update-ref with an expected oid, so we can't delete a branch someone committed to meanwhile.
export async function deleteBranchIfExpected(repository: Repository, branch: string, expectedOid: string): Promise<boolean> {
  const result = await runGit(["update-ref", "-d", `refs/heads/${branch}`, expectedOid], {
    cwd: repository.topLevel,
    timeoutMs: 120_000,
    // A non-zero exit means the branch moved or vanished, which the caller treats as "leave it alone".
    acceptedStatuses: [0, 1, 128],
  });
  return result.status === 0;
}
