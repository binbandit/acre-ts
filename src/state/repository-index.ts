import type { AcreConfig, KnownRepository, Repository } from "../core/types.js";
import { repositoryIndexPath } from "./paths.js";
import { readJson, writeJson } from "../utils/fs.js";
import { nowIso } from "../utils/time.js";

// The real state lives per-repo. This is just so we can find one without standing in it.
interface RepositoryIndex {
  readonly schemaVersion: 1;
  readonly repositories: readonly KnownRepository[];
}

// `acre release <lease-id>` has only a lease id to go on, so it walks this hunting for the owner.
export async function rememberRepository(config: AcreConfig, repository: Repository): Promise<void> {
  const current = await loadRepositoryIndex(config);
  const record: KnownRepository = {
    id: repository.id,
    name: repository.name,
    // Shared by every worktree and survives them being moved, which topLevel doesn't.
    commonDir: repository.commonDir,
    topLevel: repository.topLevel,
    ...(repository.remoteUrl ? { remoteUrl: repository.remoteUrl } : {}),
    lastSeenAt: nowIso(),
  };
  // Newest first, so the file stays in recency order.
  const repositories = [record, ...current.filter((item) => item.id !== repository.id)]
    .sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt));
  await writeJson(repositoryIndexPath(config), { schemaVersion: 1, repositories });
}

export async function loadRepositoryIndex(config: AcreConfig): Promise<readonly KnownRepository[]> {
  const stored = await readJson<RepositoryIndex>(repositoryIndexPath(config));
  // Unknown schema just means an empty list. It's all rediscoverable by walking into a repo.
  return stored?.schemaVersion === 1 ? stored.repositories : [];
}
