import path from "node:path";
import type { Repository } from "./types.js";
import { worktreeRoot } from "../state/paths.js";
import { branchSlug, parseHostedRemote } from "../utils/paths.js";
import { shortHash } from "../utils/hash.js";

export function defaultWorktreePath(repository: Repository, branch: string): string {
  const hosted = repository.primaryRemoteUrl ? parseHostedRemote(repository.primaryRemoteUrl) : undefined;
  const existingLeaves = new Set(repository.worktrees.map((worktree) => path.basename(worktree.path)));
  const leaf = branchSlug(branch, existingLeaves);
  if (hosted) {
    return path.join(worktreeRoot(), hosted.host, ...hosted.owner.split("/"), hosted.repo, leaf);
  }
  return path.join(worktreeRoot(), "local", `${repository.name}-${shortHash(repository.commonDir, 8)}`, leaf);
}

export function reviewWorktreePath(repository: Repository, number: number): string {
  const hosted = repository.primaryRemoteUrl ? parseHostedRemote(repository.primaryRemoteUrl) : undefined;
  if (hosted) {
    return path.join(worktreeRoot(), hosted.host, ...hosted.owner.split("/"), hosted.repo, "reviews", String(number));
  }
  return path.join(worktreeRoot(), "local", `${repository.name}-${shortHash(repository.commonDir, 8)}`, "reviews", String(number));
}
