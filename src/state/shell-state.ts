import type { AcreConfig, ShellSessionState } from "../core/types.js";
import { shellStatePath } from "./paths.js";
import { randomId } from "../utils/hash.js";
import { readJson, writeJson } from "../utils/fs.js";
import { nowIso } from "../utils/time.js";

export function newShellSessionId(): string {
  return randomId(16);
}

export async function readShellState(config: AcreConfig, id: string): Promise<ShellSessionState | undefined> {
  return readJson<ShellSessionState>(shellStatePath(config, id));
}

export async function recordNavigation(
  config: AcreConfig,
  id: string,
  from: string,
  to: string,
  pid?: number,
): Promise<void> {
  const current = await readShellState(config, id);
  const state: ShellSessionState = {
    schemaVersion: 1,
    id,
    currentDirectory: to,
    previousDirectory: current?.currentDirectory && current.currentDirectory !== to
      ? current.currentDirectory
      : from,
    ...(pid ? { pid } : {}),
    updatedAt: nowIso(),
  };
  await writeJson(shellStatePath(config, id), state);
}

export async function touchShellState(
  config: AcreConfig,
  id: string,
  cwd: string,
  pid?: number,
): Promise<void> {
  const current = await readShellState(config, id);
  await writeJson(shellStatePath(config, id), {
    schemaVersion: 1,
    id,
    ...(current?.previousDirectory ? { previousDirectory: current.previousDirectory } : {}),
    currentDirectory: cwd,
    ...(pid ? { pid } : current?.pid ? { pid: current.pid } : {}),
    updatedAt: nowIso(),
  } satisfies ShellSessionState);
}
