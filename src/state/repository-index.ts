import type { KnownRepository, Repository } from "../core/types.js";
import { readJsonFile, writeJsonFileAtomic } from "../utils/fs.js";
import { nowIso } from "../utils/time.js";
import { repositoryIndexPath } from "./paths.js";

interface RepositoryIndexFile {
  readonly schemaVersion: 1;
  readonly repositories: readonly KnownRepository[];
}

export async function loadKnownRepositories(env: NodeJS.ProcessEnv = process.env): Promise<KnownRepository[]> {
  const loaded = await readJsonFile<RepositoryIndexFile>(repositoryIndexPath(env));
  if (!loaded || loaded.schemaVersion !== 1 || !Array.isArray(loaded.repositories)) return [];
  return loaded.repositories.filter(isKnownRepository);
}

export async function rememberRepository(
  repository: Repository,
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  const current = await loadKnownRepositories(env);
  const main = repository.worktrees.find((worktree) => worktree.isMain && !worktree.bare);
  const entry: KnownRepository = {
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
  } satisfies RepositoryIndexFile);
}


function isKnownRepository(value: unknown): value is KnownRepository {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return typeof record.id === "string" && typeof record.name === "string" && typeof record.commonDir === "string";
}
