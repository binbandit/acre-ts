import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomId } from "../utils/hash.js";
import { ensureDirectory } from "../utils/fs.js";
import { nowIso } from "../utils/time.js";
import { ExitCode, fail } from "../core/errors.js";

// Written inside the lock so another process can ask who has it and whether they're alive.
interface LockOwner {
  // Proves on release that the lock we're deleting is still the one we took.
  readonly token: string;
  readonly pid: number;
  readonly createdAt: string;
}

// Just a token and a release(). Wrap it in try/finally and do nothing else with it.
export interface RepositoryLock {
  readonly token: string;
  release(): Promise<void>;
}

// One writer per repository. A directory rather than a file, because mkdir is the atomic part.
export async function acquireLock(lockPath: string, timeoutMs = 8_000): Promise<RepositoryLock> {
  // The parent isn't part of the race.
  await ensureDirectory(path.dirname(lockPath));
  const token = randomId();
  // Absolute deadline, not a retry count, so a slow filesystem doesn't shorten the timeout.
  const deadline = Date.now() + timeoutMs;

  while (Date.now() <= deadline) {
    try {
      // The race is this line. We create it or we throw, with no half-made state in between.
      await mkdir(lockPath, { mode: 0o700 });
      const owner: LockOwner = { token, pid: process.pid, createdAt: nowIso() };
      // We already hold it. Until this lands the directory sits empty - see lockIsClearlyAbandoned().
      await writeFile(path.join(lockPath, "owner.json"), `${JSON.stringify(owner)}\n`, { mode: 0o600 });
      return {
        token,
        // If a reaper decided we were dead, the directory we'd delete belongs to someone else now.
        release: async () => {
          const current = await readOwner(lockPath);
          if (current?.token === token) await rm(lockPath, { recursive: true, force: true });
        },
      };
    } catch (error) {
      // mkdir threw, so someone beat us to it. Are they still around?
      const owner = await readOwner(lockPath);
      // Clear it and go round again rather than taking it directly. Let mkdir settle who wins.
      if (owner && !isPidAlive(owner.pid)) {
        await rm(lockPath, { recursive: true, force: true }).catch(() => undefined);
        continue;
      }
      // Either someone is between mkdir and writeFile right now, or a crash left this behind.
      if (!owner && await lockIsClearlyAbandoned(lockPath)) {
        await rm(lockPath, { recursive: true, force: true }).catch(() => undefined);
        continue;
      }
      // Alive and holding. Wait and ask again.
      await sleep(50);
    }
  }

  // Out of time with a live holder throughout. A conflict, not a fault.
  fail(
    "ACRE_REPOSITORY_BUSY",
    "Another Acre operation is already changing this repository.",
    ExitCode.conflict,
    { lockPath },
  );
}

// Missing, half-written and corrupt all mean the same thing here: no usable owner.
async function readOwner(lockPath: string): Promise<LockOwner | undefined> {
  try {
    return JSON.parse(await readFile(path.join(lockPath, "owner.json"), "utf8")) as LockOwner;
  } catch {
    return undefined;
  }
}

// Signal 0 is never delivered. It just makes the kernel run its existence check.
export function isPidAlive(pid: number): boolean {
  // 0 and negatives mean something special to kill(2).
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    // Exists, but belongs to another user. Alive as far as we care, so the lock stays theirs.
    return code === "EPERM";
  }
}

// The mkdir-to-writeFile gap is milliseconds. Five seconds means nobody is coming back.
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
