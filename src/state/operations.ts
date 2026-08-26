import type { PendingOperation } from "../core/types.js";
import { readJsonFile, removeIfExists, writeJsonFileAtomic } from "../utils/fs.js";
import { operationPath } from "./paths.js";

export async function writePendingOperation(
  operation: PendingOperation,
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  await writeJsonFileAtomic(operationPath(operation.token, env), operation);
}

export async function readPendingOperation(
  token: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<PendingOperation | undefined> {
  const operation = await readJsonFile<PendingOperation>(operationPath(token, env));
  if (!operation || operation.schemaVersion !== 1 || operation.token !== token) {
    return undefined;
  }
  return operation;
}

export async function removePendingOperation(token: string, env: NodeJS.ProcessEnv = process.env): Promise<void> {
  await removeIfExists(operationPath(token, env));
}
