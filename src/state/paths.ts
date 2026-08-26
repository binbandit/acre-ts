import os from "node:os";
import path from "node:path";

function home(): string {
  return os.homedir();
}

export function configRoot(env: NodeJS.ProcessEnv = process.env): string {
  return env.XDG_CONFIG_HOME
    ? path.join(env.XDG_CONFIG_HOME, "acre")
    : path.join(home(), ".config", "acre");
}

export function stateRoot(env: NodeJS.ProcessEnv = process.env): string {
  return env.XDG_STATE_HOME
    ? path.join(env.XDG_STATE_HOME, "acre")
    : path.join(home(), ".local", "state", "acre");
}

export function runtimeRoot(env: NodeJS.ProcessEnv = process.env): string {
  if (env.XDG_RUNTIME_DIR) return path.join(env.XDG_RUNTIME_DIR, "acre");
  return path.join(home(), ".cache", "acre", "runtime");
}

export function worktreeRoot(env: NodeJS.ProcessEnv = process.env): string {
  return env.ACRE_WORKTREE_ROOT ? path.resolve(env.ACRE_WORKTREE_ROOT) : path.join(home(), ".acre");
}

export function repositoryIndexPath(env: NodeJS.ProcessEnv = process.env): string {
  return path.join(stateRoot(env), "index.json");
}

export function repositoryStateDirectory(repoId: string, env: NodeJS.ProcessEnv = process.env): string {
  return path.join(stateRoot(env), "repos", repoId);
}

export function worktreeMetadataPath(
  repoId: string,
  worktreeId: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  return path.join(repositoryStateDirectory(repoId, env), "worktrees", `${worktreeId}.json`);
}

export function shellStatePath(sessionId: string, env: NodeJS.ProcessEnv = process.env): string {
  return path.join(runtimeRoot(env), "shells", `${sessionId}.json`);
}

export function operationPath(token: string, env: NodeJS.ProcessEnv = process.env): string {
  return path.join(runtimeRoot(env), "operations", `${token}.json`);
}

export function lockPath(repoId: string, env: NodeJS.ProcessEnv = process.env): string {
  return path.join(runtimeRoot(env), "locks", `${repoId}.lock`);
}
