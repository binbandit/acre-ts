import type { WorktreeMetadata, WorktreeRecord } from "../core/types.js";
import { readJsonFile, writeJsonFileAtomic, removeIfExists } from "../utils/fs.js";
import { shortHash } from "../utils/hash.js";
import { worktreeMetadataPath } from "./paths.js";

export function worktreeId(worktree: Pick<WorktreeRecord, "path">): string {
  return shortHash(worktree.path, 24);
}

export async function readWorktreeMetadata(
  repoId: string,
  worktree: Pick<WorktreeRecord, "path">,
  env: NodeJS.ProcessEnv = process.env,
): Promise<WorktreeMetadata | undefined> {
  const metadata = await readJsonFile<WorktreeMetadata>(worktreeMetadataPath(repoId, worktreeId(worktree), env));
  if (!metadata || metadata.schemaVersion !== 1 || metadata.worktreePath !== worktree.path) return undefined;
  return metadata;
}

export async function writeWorktreeMetadata(
  repoId: string,
  worktree: Pick<WorktreeRecord, "path">,
  metadata: WorktreeMetadata,
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  await writeJsonFileAtomic(worktreeMetadataPath(repoId, worktreeId(worktree), env), metadata);
}

export async function removeWorktreeMetadata(
  repoId: string,
  worktree: Pick<WorktreeRecord, "path">,
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  await removeIfExists(worktreeMetadataPath(repoId, worktreeId(worktree), env));
}
