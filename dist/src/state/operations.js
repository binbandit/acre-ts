import { readJsonFile, removeIfExists, writeJsonFileAtomic } from "../utils/fs.js";
import { operationPath } from "./paths.js";
export async function writePendingOperation(operation, env = process.env) {
    await writeJsonFileAtomic(operationPath(operation.token, env), operation);
}
export async function readPendingOperation(token, env = process.env) {
    const operation = await readJsonFile(operationPath(token, env));
    if (!operation || operation.schemaVersion !== 1 || operation.token !== token) {
        return undefined;
    }
    return operation;
}
export async function removePendingOperation(token, env = process.env) {
    await removeIfExists(operationPath(token, env));
}
//# sourceMappingURL=operations.js.map