import os from "node:os";
import path from "node:path";
function home() {
    return os.homedir();
}
export function configRoot(env = process.env) {
    return env.XDG_CONFIG_HOME
        ? path.join(env.XDG_CONFIG_HOME, "acre")
        : path.join(home(), ".config", "acre");
}
export function stateRoot(env = process.env) {
    return env.XDG_STATE_HOME
        ? path.join(env.XDG_STATE_HOME, "acre")
        : path.join(home(), ".local", "state", "acre");
}
export function runtimeRoot(env = process.env) {
    if (env.XDG_RUNTIME_DIR)
        return path.join(env.XDG_RUNTIME_DIR, "acre");
    return path.join(home(), ".cache", "acre", "runtime");
}
export function worktreeRoot(env = process.env) {
    return env.ACRE_WORKTREE_ROOT ? path.resolve(env.ACRE_WORKTREE_ROOT) : path.join(home(), ".acre");
}
export function repositoryIndexPath(env = process.env) {
    return path.join(stateRoot(env), "index.json");
}
export function repositoryStateDirectory(repoId, env = process.env) {
    return path.join(stateRoot(env), "repos", repoId);
}
export function worktreeMetadataPath(repoId, worktreeId, env = process.env) {
    return path.join(repositoryStateDirectory(repoId, env), "worktrees", `${worktreeId}.json`);
}
export function shellStatePath(sessionId, env = process.env) {
    return path.join(runtimeRoot(env), "shells", `${sessionId}.json`);
}
export function operationPath(token, env = process.env) {
    return path.join(runtimeRoot(env), "operations", `${token}.json`);
}
export function lockPath(repoId, env = process.env) {
    return path.join(runtimeRoot(env), "locks", `${repoId}.lock`);
}
//# sourceMappingURL=paths.js.map