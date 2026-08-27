import os from "node:os";
import path from "node:path";
import { realpathSync } from "node:fs";
import type { AcreConfig, Repository } from "../core/types.js";
import { expandHome, repositorySlug } from "../utils/paths.js";

export function defaultAcreRoot(): string {
  return path.join(os.homedir(), ".acre");
}

// expandHome because this comes from a hand-edited config, where "~/dev/.acre" is fair game.
export function acreRoot(config?: Pick<AcreConfig, "root">): string {
  const absolute = path.resolve(expandHome(config?.root ?? defaultAcreRoot()));
  // git reports worktree paths with symlinks resolved, and we compare the two for equality,
  // so the root has to be resolved the same way or every workspace looks broken.
  try { return realpathSync.native(absolute); } catch { return absolute; }
}

// Chicken and egg: we can't use acreRoot() here, because acreRoot() reads the config.
export function configPath(env: NodeJS.ProcessEnv = process.env): string {
  return env.ACRE_CONFIG
    ? path.resolve(expandHome(env.ACRE_CONFIG))
    : path.join(defaultAcreRoot(), "config.json");
}

// Every repo we've seen, so we can find one without standing in it.
export function repositoryIndexPath(config: AcreConfig): string {
  return path.join(acreRoot(config), "repositories.json");
}

// The slug is so you can eyeball the directory; the id suffix keeps two repos called "api" apart.
export function repositoryRoot(config: AcreConfig, repository: Pick<Repository, "id" | "name">): string {
  return path.join(acreRoot(config), "repositories", repositorySlug(repository.name, repository.id));
}

// The whole repo's bookkeeping in one file, small enough that a single lock around it is enough.
export function repositoryStatePath(config: AcreConfig, repository: Pick<Repository, "id" | "name">): string {
  return path.join(repositoryRoot(config, repository), "state.json");
}

// A directory, not a file. See lock.ts.
export function repositoryLockPath(config: AcreConfig, repository: Pick<Repository, "id" | "name">): string {
  return path.join(repositoryRoot(config, repository), "lock");
}

// Checked out and being worked in.
export function activeRoot(config: AcreConfig, repository: Pick<Repository, "id" | "name">): string {
  return path.join(repositoryRoot(config, repository), "workspaces");
}

// Warm spares: cloned, dependencies installed, waiting to be claimed.
export function slotsRoot(config: AcreConfig, repository: Pick<Repository, "id" | "name">): string {
  return path.join(repositoryRoot(config, repository), "slots");
}

// Work parked mid-flight for a second process to finish. See operations.ts.
export function operationsRoot(config: AcreConfig): string {
  return path.join(acreRoot(config), "operations");
}

// The token becomes the filename, and it arrives as a command-line argument.
export function operationPath(config: AcreConfig, token: string): string {
  return path.join(operationsRoot(config), `${token}.json`);
}

export function shellsRoot(config: AcreConfig): string {
  return path.join(acreRoot(config), "shells");
}

// One file per shell, keyed by the id the shell hook generated at startup.
export function shellStatePath(config: AcreConfig, id: string): string {
  return path.join(shellsRoot(config), `${id}.json`);
}
