import { readJsonFile, writeJsonFileAtomic } from "../utils/fs.js";
import { nowIso } from "../utils/time.js";
import { repositoryIndexPath } from "./paths.js";
export async function loadKnownRepositories(env = process.env) {
    const loaded = await readJsonFile(repositoryIndexPath(env));
    if (!loaded || loaded.schemaVersion !== 1 || !Array.isArray(loaded.repositories))
        return [];
    return loaded.repositories.filter(isKnownRepository);
}
export async function rememberRepository(repository, env = process.env) {
    const current = await loadKnownRepositories(env);
    const main = repository.worktrees.find((worktree) => worktree.isMain && !worktree.bare);
    const entry = {
        id: repository.id,
        name: repository.name,
        commonDir: repository.commonDir,
        mainPath: main?.path,
        remoteUrl: repository.primaryRemoteUrl,
        lastSeenAt: nowIso(),
    };
    const next = [entry, ...current.filter((item) => item.id !== entry.id)]
        .sort((left, right) => right.lastSeenAt.localeCompare(left.lastSeenAt))
        .slice(0, 500);
    await writeJsonFileAtomic(repositoryIndexPath(env), {
        schemaVersion: 1,
        repositories: next,
    });
}
function isKnownRepository(value) {
    if (!value || typeof value !== "object")
        return false;
    const record = value;
    return typeof record.id === "string" && typeof record.name === "string" && typeof record.commonDir === "string";
}
//# sourceMappingURL=repository-index.js.map