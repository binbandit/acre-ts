import type { StatusEntry, WorkingTreeStatus } from "../core/types.js";
import { sha256 } from "../utils/hash.js";
import { runGit } from "./runner.js";

export async function readStatus(cwd: string): Promise<WorkingTreeStatus> {
  const result = await runGit(["status", "--porcelain=v2", "-z", "--untracked-files=all"], { cwd });
  return parseStatus(result.stdout);
}

// porcelain=v2 -z. Fixed field positions per record type, and NUL between records.
export function parseStatus(buffer: Buffer): WorkingTreeStatus {
  const fields = buffer.toString("utf8").split("\0").filter(Boolean);
  const entries: StatusEntry[] = [];
  let staged = 0;
  let modified = 0;
  let untracked = 0;
  let conflicted = 0;

  for (let index = 0; index < fields.length; index += 1) {
    const row = fields[index] ?? "";
    // Untracked entries are just a marker and a path.
    if (row.startsWith("? ")) {
      untracked += 1;
      entries.push({ path: row.slice(2), index: "?", worktree: "?", kind: "untracked" });
      continue;
    }
    if (row.startsWith("1 ") || row.startsWith("2 ") || row.startsWith("u ")) {
      const parts = row.split(" ");
      const xy = parts[1] ?? "..";
      const isRename = row.startsWith("2 ");
      // Where the path starts depends on the record type: ordinary, rename, or unmerged.
      const pathIndex = row.startsWith("1 ") ? 8 : row.startsWith("2 ") ? 9 : 10;
      // Re-join, because paths can contain spaces and we split on them.
      const filePath = parts.slice(pathIndex).join(" ");
      // A rename spends a second record on the path it came from.
      const originalPath = isRename ? fields[index + 1] : undefined;
      if (isRename) index += 1;
      // "." means unchanged in that column.
      if (xy[0] && xy[0] !== ".") staged += 1;
      if (xy[1] && xy[1] !== ".") modified += 1;
      if (row.startsWith("u ") || xy.includes("U")) conflicted += 1;
      entries.push({
        path: filePath,
        ...(originalPath ? { originalPath } : {}),
        index: xy[0] ?? ".",
        worktree: xy[1] ?? ".",
        kind: "changed",
      });
    }
  }

  // Hashes what changed, not the contents, so it's cheap and still moves when the tree does.
  const fingerprint = sha256(entries.map((entry) => `${entry.index}${entry.worktree}\0${entry.path}\0${entry.originalPath ?? ""}`).join("\n"));
  return { staged, modified, untracked, conflicted, entries, dirty: entries.length > 0, fingerprint };
}

// A half-finished merge or rebase means the workspace isn't safe to reclaim.
export async function inProgressOperation(cwd: string): Promise<string | undefined> {
  const result = await runGit(["rev-parse", "--git-path", "MERGE_HEAD", "--git-path", "rebase-merge", "--git-path", "rebase-apply", "--git-path", "CHERRY_PICK_HEAD", "--git-path", "REVERT_HEAD"], { cwd });
  const paths = result.stdout.toString("utf8").trim().split(/\r?\n/);
  // Positional, matching the --git-path arguments above. Rebase has two possible directories.
  const names = ["merge", "rebase", "rebase", "cherry-pick", "revert"];
  const { exists } = await import("../utils/fs.js");
  for (let index = 0; index < paths.length; index += 1) {
    const candidate = paths[index];
    if (candidate && await exists(candidate)) return names[index];
  }
  return undefined;
}

// --directory collapses a whole ignored tree to one entry, so node_modules is one line not 40,000.
export async function listIgnored(cwd: string, excludedRoots: readonly string[]): Promise<readonly string[]> {
  const result = await runGit(["ls-files", "--others", "--ignored", "--exclude-standard", "--directory", "--no-empty-directory", "-z"], { cwd });
  const roots = excludedRoots.map(normalizeRoot);
  return result.stdout.toString("utf8").split("\0").filter(Boolean)
    // Drop anything under a cache root: those are ours, and expected to be there.
    .filter((entry) => !roots.some((root) => entry === root || entry.startsWith(`${root}/`)))
    .sort();
}

function normalizeRoot(value: string): string {
  return value.replace(/^\.\//, "").replace(/\/$/, "");
}
