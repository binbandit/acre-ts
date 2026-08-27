import type { AcreConfig, PendingDoneOperation } from "../core/types.js";
import { operationPath } from "./paths.js";
import { readJson, remove, writeJson } from "../utils/fs.js";

export async function savePendingDone(config: AcreConfig, operation: PendingDoneOperation): Promise<void> {
  await writeJson(operationPath(config, operation.token), operation);
}

export async function readPendingDone(config: AcreConfig, token: string): Promise<PendingDoneOperation | undefined> {
  const operation = await readJson<PendingDoneOperation>(operationPath(config, token));
  return operation?.kind === "done" ? operation : undefined;
}

export async function removePendingOperation(config: AcreConfig, token: string): Promise<void> {
  await remove(operationPath(config, token));
}
