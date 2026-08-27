import type { AcreConfig, KnownRepository, Repository } from "../core/types.js";
import { repositoryIndexPath } from "./paths.js";
import { readJson, writeJson } from "../utils/fs.js";
import { nowIso } from "../utils/time.js";

interface RepositoryIndex {
  readonly schemaVersion: 1;
  readonly repositories: readonly KnownRepository[];
}

export async function rememberRepository(config: AcreConfig, repository: Repository): Promise<void> {
  const current = await loadRepositoryIndex(config);
  const record: KnownRepository = {
    id: repository.id,
    name: repository.name,
    commonDir: repository.commonDir,
    topLevel: repository.topLevel,
    ...(repository.remoteUrl ? { remoteUrl: repository.remoteUrl } : {}),
    lastSeenAt: nowIso(),
  };
  const repositories = [record, ...current.filter((item) => item.id !== repository.id)]
    .sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt));
  await writeJson(repositoryIndexPath(config), { schemaVersion: 1, repositories });
}

export async function loadRepositoryIndex(config: AcreConfig): Promise<readonly KnownRepository[]> {
  const stored = await readJson<RepositoryIndex>(repositoryIndexPath(config));
  return stored?.schemaVersion === 1 ? stored.repositories : [];
}
