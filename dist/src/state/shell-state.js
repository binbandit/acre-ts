import { readJsonFile, writeJsonFileAtomic } from "../utils/fs.js";
import { nowIso } from "../utils/time.js";
import { shellStatePath } from "./paths.js";
export async function readShellState(sessionId, env = process.env) {
    const state = await readJsonFile(shellStatePath(sessionId, env));
    if (!state || state.schemaVersion !== 1 || state.sessionId !== sessionId)
        return undefined;
    return state;
}
export async function touchShellSession(sessionId, currentDirectory, env = process.env) {
    const existing = await readShellState(sessionId, env);
    await writeJsonFileAtomic(shellStatePath(sessionId, env), {
        schemaVersion: 1,
        sessionId,
        currentDirectory,
        previousDirectory: existing?.previousDirectory,
        updatedAt: nowIso(),
        pid: parseShellPid(env.ACRE_SHELL_PID) ?? process.pid,
    });
}
export async function recordNavigation(sessionId, from, to, env = process.env) {
    await writeJsonFileAtomic(shellStatePath(sessionId, env), {
        schemaVersion: 1,
        sessionId,
        currentDirectory: to,
        previousDirectory: from,
        updatedAt: nowIso(),
        pid: parseShellPid(env.ACRE_SHELL_PID) ?? process.pid,
    });
}
export async function swapNavigation(sessionId, current, previous, env = process.env) {
    await writeJsonFileAtomic(shellStatePath(sessionId, env), {
        schemaVersion: 1,
        sessionId,
        currentDirectory: previous,
        previousDirectory: current,
        updatedAt: nowIso(),
        pid: parseShellPid(env.ACRE_SHELL_PID) ?? process.pid,
    });
}
function parseShellPid(value) {
    if (!value)
        return undefined;
    const parsed = Number.parseInt(value, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}
//# sourceMappingURL=shell-state.js.map