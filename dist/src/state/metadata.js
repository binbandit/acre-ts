import { readJsonFile, writeJsonFileAtomic, removeIfExists } from "../utils/fs.js";
import { shortHash } from "../utils/hash.js";
import { worktreeMetadataPath } from "./paths.js";
export function worktreeId(worktree) {
    return shortHash(worktree.path, 24);
}
export async function readWorktreeMetadata(repoId, worktree, env = process.env) {
    const metadata = await readJsonFile(worktreeMetadataPath(repoId, worktreeId(worktree), env));
    if (!metadata || metadata.schemaVersion !== 1 || metadata.worktreePath !== worktree.path)
        return undefined;
    return metadata;
}
export async function writeWorktreeMetadata(repoId, worktree, metadata, env = process.env) {
    await writeJsonFileAtomic(worktreeMetadataPath(repoId, worktreeId(worktree), env), metadata);
}
export async function removeWorktreeMetadata(repoId, worktree, env = process.env) {
    await removeIfExists(worktreeMetadataPath(repoId, worktreeId(worktree), env));
}
//# sourceMappingURL=metadata.js.map