import { readdir } from "node:fs/promises";
import path from "node:path";
import { readJsonFile } from "../utils/fs.js";
import { isInside } from "../utils/paths.js";
import { runtimeRoot } from "./paths.js";
export async function liveSessionsInside(directory, excludeSessionId, env = process.env) {
    const root = path.join(runtimeRoot(env), "shells");
    const names = await readdir(root).catch(() => []);
    const sessions = [];
    for (const name of names) {
        if (!name.endsWith(".json"))
            continue;
        const state = await readJsonFile(path.join(root, name));
        if (!state || state.schemaVersion !== 1 || state.sessionId === excludeSessionId)
            continue;
        if (!state.currentDirectory || !isInside(directory, state.currentDirectory))
            continue;
        if (state.pid && !processAlive(state.pid))
            continue;
        sessions.push(state);
    }
    return sessions;
}
function processAlive(pid) {
    try {
        process.kill(pid, 0);
        return true;
    }
    catch {
        return false;
    }
}
//# sourceMappingURL=live-sessions.js.map