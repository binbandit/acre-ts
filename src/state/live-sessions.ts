import { readdir } from "node:fs/promises";
import path from "node:path";
import type { ShellSessionState } from "../core/types.js";
import { readJsonFile } from "../utils/fs.js";
import { isInside } from "../utils/paths.js";
import { runtimeRoot } from "./paths.js";

export async function liveSessionsInside(
  directory: string,
  excludeSessionId?: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<ShellSessionState[]> {
  const root = path.join(runtimeRoot(env), "shells");
  const names = await readdir(root).catch(() => [] as string[]);
  const sessions: ShellSessionState[] = [];
  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    const state = await readJsonFile<ShellSessionState>(path.join(root, name));
    if (!state || state.schemaVersion !== 1 || state.sessionId === excludeSessionId) continue;
    if (!state.currentDirectory || !isInside(directory, state.currentDirectory)) continue;
    if (state.pid && !processAlive(state.pid)) continue;
    sessions.push(state);
  }
  return sessions;
}

function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
