import { open, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { ExitCode, fail } from "../core/errors.js";
import { ensurePrivateDirectory } from "../utils/fs.js";
import { randomToken } from "../utils/hash.js";
import { nowIso } from "../utils/time.js";
import { lockPath } from "./paths.js";
export async function acquireRepositoryLock(repoId, command, env = process.env) {
    const target = lockPath(repoId, env);
    await ensurePrivateDirectory(path.dirname(target));
    for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
            const handle = await open(target, "wx", 0o600);
            const record = {
                schemaVersion: 1,
                pid: process.pid,
                token: randomToken(),
                command,
                startedAt: nowIso(),
            };
            try {
                await handle.writeFile(`${JSON.stringify(record)}\n`);
                await handle.sync();
            }
            finally {
                await handle.close();
            }
            let released = false;
            return {
                async release() {
                    if (released)
                        return;
                    released = true;
                    const current = await readLock(target);
                    if (current?.token === record.token)
                        await rm(target, { force: true });
                },
            };
        }
        catch (error) {
            if (!isAlreadyExists(error)) {
                fail("ACRE_LOCK_FAILED", "Acre could not create its repository lock.", ExitCode.environment, { path: target }, error);
            }
            const current = await readLock(target);
            if (current && processAlive(current.pid)) {
                fail("ACRE_OPERATION_BUSY", "Another Acre operation is changing this repository.", ExitCode.conflict, { ...current }, error);
            }
            await rm(target, { force: true }).catch(() => undefined);
        }
    }
    fail("ACRE_OPERATION_BUSY", "Could not acquire the Acre repository lock.", ExitCode.conflict);
}
async function readLock(target) {
    try {
        const value = JSON.parse(await readFile(target, "utf8"));
        if (value.schemaVersion !== 1 ||
            typeof value.pid !== "number" ||
            typeof value.token !== "string" ||
            typeof value.command !== "string" ||
            typeof value.startedAt !== "string") {
            return undefined;
        }
        return value;
    }
    catch {
        return undefined;
    }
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
function isAlreadyExists(error) {
    return typeof error === "object"
        && error !== null
        && "code" in error
        && error.code === "EEXIST";
}
//# sourceMappingURL=lock.js.map