import type { AcreConfig, PendingDoneOperation } from "../core/types.js";
import { operationPath } from "./paths.js";
import { readJson, remove, writeJson } from "../utils/fs.js";

// `acre done` has to delete the workspace the shell is standing in, so the shell moves out first
// and the rest of the work is parked here under a token for `acre __resume <token>` to finish.
export async function savePendingDone(config: AcreConfig, operation: PendingDoneOperation): Promise<void> {
  // Written before the shell moves, so a failure in between leaves it finishable, not half-done.
  await writeJson(operationPath(config, operation.token), operation);
}

export async function readPendingDone(config: AcreConfig, token: string): Promise<PendingDoneOperation | undefined> {
  const operation = await readJson<PendingDoneOperation>(operationPath(config, token));
  // Every pending operation shares this directory, and another kind would parse perfectly happily.
  return operation?.kind === "done" ? operation : undefined;
}

// A stale token that still works is worse than one that's already gone.
export async function removePendingOperation(config: AcreConfig, token: string): Promise<void> {
  await remove(operationPath(config, token));
}
