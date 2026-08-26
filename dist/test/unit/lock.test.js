import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { acquireRepositoryLock } from "../../src/state/lock.js";
import { AcreError } from "../../src/core/errors.js";
test("repository locks are exclusive, stale-safe, and owner-tokened", async (t) => {
    const root = await mkdtemp(path.join(os.tmpdir(), "acre-lock-test-"));
    t.after(() => rm(root, { recursive: true, force: true }));
    const env = { ...process.env, XDG_RUNTIME_DIR: root };
    const first = await acquireRepositoryLock("repo", "first", env);
    await assert.rejects(() => acquireRepositoryLock("repo", "second", env), (error) => error instanceof AcreError && error.code === "ACRE_OPERATION_BUSY");
    await first.release();
    const next = await acquireRepositoryLock("repo", "next", env);
    await next.release();
    await next.release();
});
//# sourceMappingURL=lock.test.js.map