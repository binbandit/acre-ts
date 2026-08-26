import type { ShellSessionState } from "../core/types.js";
import { readJsonFile, writeJsonFileAtomic } from "../utils/fs.js";
import { nowIso } from "../utils/time.js";
import { shellStatePath } from "./paths.js";

export async function readShellState(
  sessionId: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<ShellSessionState | undefined> {
  const state = await readJsonFile<ShellSessionState>(shellStatePath(sessionId, env));
  if (!state || state.schemaVersion !== 1 || state.sessionId !== sessionId) return undefined;
  return state;
}


export async function touchShellSession(
  sessionId: string,
  currentDirectory: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  const existing = await readShellState(sessionId, env);
  await writeJsonFileAtomic(shellStatePath(sessionId, env), {
    schemaVersion: 1,
    sessionId,
    currentDirectory,
    previousDirectory: existing?.previousDirectory,
    updatedAt: nowIso(),
    pid: parseShellPid(env.ACRE_SHELL_PID) ?? process.pid,
  } satisfies ShellSessionState);
}

export async function recordNavigation(
  sessionId: string,
  from: string,
  to: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  await writeJsonFileAtomic(shellStatePath(sessionId, env), {
    schemaVersion: 1,
    sessionId,
    currentDirectory: to,
    previousDirectory: from,
    updatedAt: nowIso(),
    pid: parseShellPid(env.ACRE_SHELL_PID) ?? process.pid,
  } satisfies ShellSessionState);
}

export async function swapNavigation(
  sessionId: string,
  current: string,
  previous: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  await writeJsonFileAtomic(shellStatePath(sessionId, env), {
    schemaVersion: 1,
    sessionId,
    currentDirectory: previous,
    previousDirectory: current,
    updatedAt: nowIso(),
    pid: parseShellPid(env.ACRE_SHELL_PID) ?? process.pid,
  } satisfies ShellSessionState);
}


function parseShellPid(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}
