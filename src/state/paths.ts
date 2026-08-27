import os from "node:os";
import path from "node:path";
import type { AcreConfig, Repository } from "../core/types.js";
import { expandHome, repositorySlug } from "../utils/paths.js";

export function defaultAcreRoot(): string {
  return path.join(os.homedir(), ".acre");
}

export function acreRoot(config?: Pick<AcreConfig, "root">): string {
  return path.resolve(expandHome(config?.root ?? defaultAcreRoot()));
}

export function configPath(env: NodeJS.ProcessEnv = process.env): string {
  return env.ACRE_CONFIG
    ? path.resolve(expandHome(env.ACRE_CONFIG))
    : path.join(defaultAcreRoot(), "config.json");
}

export function repositoryIndexPath(config: AcreConfig): string {
  return path.join(acreRoot(config), "repositories.json");
}

export function repositoryRoot(config: AcreConfig, repository: Pick<Repository, "id" | "name">): string {
  return path.join(acreRoot(config), "repositories", repositorySlug(repository.name, repository.id));
}

export function repositoryStatePath(config: AcreConfig, repository: Pick<Repository, "id" | "name">): string {
  return path.join(repositoryRoot(config, repository), "state.json");
}

export function repositoryLockPath(config: AcreConfig, repository: Pick<Repository, "id" | "name">): string {
  return path.join(repositoryRoot(config, repository), "lock");
}

export function activeRoot(config: AcreConfig, repository: Pick<Repository, "id" | "name">): string {
  return path.join(repositoryRoot(config, repository), "workspaces");
}

export function slotsRoot(config: AcreConfig, repository: Pick<Repository, "id" | "name">): string {
  return path.join(repositoryRoot(config, repository), "slots");
}

export function operationsRoot(config: AcreConfig): string {
  return path.join(acreRoot(config), "operations");
}

export function operationPath(config: AcreConfig, token: string): string {
  return path.join(operationsRoot(config), `${token}.json`);
}

export function shellsRoot(config: AcreConfig): string {
  return path.join(acreRoot(config), "shells");
}

export function shellStatePath(config: AcreConfig, id: string): string {
  return path.join(shellsRoot(config), `${id}.json`);
}
