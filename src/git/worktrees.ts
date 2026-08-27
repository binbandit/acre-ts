import { stat } from "node:fs/promises";
import path from "node:path";
import type { GitWorktree } from "../core/types.js";
import { runGit } from "./runner.js";

export async function listWorktrees(cwd: string): Promise<readonly GitWorktree[]> {
  const result = await runGit(["worktree", "list", "--porcelain", "-z"], { cwd });
  return parseWorktreePorcelain(result.stdout);
}

// -z porcelain: NUL-separated "key value" fields, with a blank one between worktrees.
export function parseWorktreePorcelain(buffer: Buffer): readonly GitWorktree[] {
  const fields = buffer.toString("utf8").split("\0");
  const rows: GitWorktree[] = [];
  let current: MutableWorktree | undefined;

  // Records are only complete when the next one starts, or the input ends.
  const finish = (): void => {
    if (!current?.path) return;
    rows.push({
      path: current.path,
      head: current.head ?? "",
      ...(current.branchRef ? { branchRef: current.branchRef } : {}),
      ...(current.branch ? { branch: current.branch } : {}),
      detached: current.detached,
      bare: current.bare,
      locked: current.locked,
      ...(current.lockReason ? { lockReason: current.lockReason } : {}),
      prunable: current.prunable,
      ...(current.pruneReason ? { pruneReason: current.pruneReason } : {}),
      // git always lists the main worktree first.
      isMain: rows.length === 0,
      exists: current.exists,
    });
    current = undefined;
  };

  for (const raw of fields) {
    // The record separator is a newline that ends up glued to the front of the next field.
    const field = raw.replace(/^\n+/, "");
    if (!field) continue;
    const [key, ...parts] = field.split(" ");
    const value = parts.join(" ");
    if (key === "worktree") {
      finish();
      current = { path: value, detached: false, bare: false, locked: false, prunable: false, exists: true };
      continue;
    }
    // A field before any "worktree" line has nothing to attach to.
    if (!current) continue;
    if (key === "HEAD") current.head = value;
    else if (key === "branch") {
      current.branchRef = value;
      current.branch = value.replace(/^refs\/heads\//, "");
    } else if (key === "detached") current.detached = true;
    else if (key === "bare") current.bare = true;
    else if (key === "locked") { current.locked = true; current.lockReason = value || undefined; }
    else if (key === "prunable") { current.prunable = true; current.pruneReason = value || undefined; }
  }
  finish();
  return rows;
}

interface MutableWorktree {
  path: string;
  head?: string;
  branchRef?: string;
  branch?: string;
  detached: boolean;
  bare: boolean;
  locked: boolean;
  lockReason?: string;
  prunable: boolean;
  pruneReason?: string;
  exists: boolean;
}

// git happily lists worktrees whose directories have been deleted, so check the disk ourselves.
export async function withExistence(worktrees: readonly GitWorktree[]): Promise<readonly GitWorktree[]> {
  return Promise.all(worktrees.map(async (worktree) => ({
    ...worktree,
    exists: await stat(worktree.path).then((info) => info.isDirectory()).catch(() => false),
  })));
}

// Longest path first, so a worktree nested inside another one wins over its parent.
export function findCurrentWorktree(worktrees: readonly GitWorktree[], cwd: string): GitWorktree | undefined {
  const absolute = path.resolve(cwd);
  return [...worktrees]
    .sort((a, b) => b.path.length - a.path.length)
    .find((worktree) => {
      const relative = path.relative(path.resolve(worktree.path), absolute);
      return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
    });
}
