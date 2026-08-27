import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomId } from "../utils/hash.js";
import { ensureDirectory } from "../utils/fs.js";
import { nowIso } from "../utils/time.js";
import { ExitCode, fail } from "../core/errors.js";

interface LockOwner {
  readonly token: string;
  readonly pid: number;
  readonly createdAt: string;
}

export interface RepositoryLock {
  readonly token: string;
  release(): Promise<void>;
}

export async function acquireLock(lockPath: string, timeoutMs = 8_000): Promise<RepositoryLock> {
  await ensureDirectory(path.dirname(lockPath));
  const token = randomId();
  const deadline = Date.now() + timeoutMs;

  while (Date.now() <= deadline) {
    try {
      await mkdir(lockPath, { mode: 0o700 });
      const owner: LockOwner = { token, pid: process.pid, createdAt: nowIso() };
      await writeFile(path.join(lockPath, "owner.json"), `${JSON.stringify(owner)}\n`, { mode: 0o600 });
      return {
        token,
        release: async () => {
          const current = await readOwner(lockPath);
          if (current?.token === token) await rm(lockPath, { recursive: true, force: true });
        },
      };
    } catch (error) {
      const owner = await readOwner(lockPath);
      if (owner && !isPidAlive(owner.pid)) {
        await rm(lockPath, { recursive: true, force: true }).catch(() => undefined);
        continue;
      }
      if (!owner && await lockIsClearlyAbandoned(lockPath)) {
        await rm(lockPath, { recursive: true, force: true }).catch(() => undefined);
        continue;
      }
      await sleep(50);
    }
  }

  fail(
    "ACRE_REPOSITORY_BUSY",
    "Another Acre operation is already changing this repository.",
    ExitCode.conflict,
    { lockPath },
  );
}

async function readOwner(lockPath: string): Promise<LockOwner | undefined> {
  try {
    return JSON.parse(await readFile(path.join(lockPath, "owner.json"), "utf8")) as LockOwner;
  } catch {
    return undefined;
  }
}

export function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return code === "EPERM";
  }
}

async function lockIsClearlyAbandoned(lockPath: string): Promise<boolean> {
  try {
    const info = await stat(lockPath);
    return Date.now() - info.mtimeMs > 5_000;
  } catch {
    return true;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
