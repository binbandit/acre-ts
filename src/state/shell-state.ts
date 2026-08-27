import type { AcreConfig, ShellSessionState } from "../core/types.js";
import { shellStatePath } from "./paths.js";
import { randomId } from "../utils/hash.js";
import { readJson, writeJson } from "../utils/fs.js";
import { nowIso } from "../utils/time.js";

// Acre can't see a shell's cwd or its cd history, so the hook tells us and we write it down.
// Random rather than the pid, because pids get recycled.
export function newShellSessionId(): string {
  return randomId(16);
}

export async function readShellState(config: AcreConfig, id: string): Promise<ShellSessionState | undefined> {
  return readJson<ShellSessionState>(shellStatePath(config, id));
}

// Remembers the hop so `acre open -` can undo it, and `acre done` has somewhere safe to land.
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
    // Where we last saw this shell beats the `from` we were handed, since it may have wandered since.
    // But if that's where we're already heading, keep `from`, or `acre open -` becomes a no-op.
    previousDirectory: current?.currentDirectory && current.currentDirectory !== to
      ? current.currentDirectory
      : from,
    // Overwriting a known pid with undefined would lose the liveness check.
    ...(pid ? { pid } : {}),
    updatedAt: nowIso(),
  };
  await writeJson(shellStatePath(config, id), state);
}

// A check-in with no movement, so carry previousDirectory across rather than wiping it.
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
