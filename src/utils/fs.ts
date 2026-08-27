import { constants } from "node:fs";
import { access, chmod, lstat, mkdir, open, readFile, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { randomId } from "./hash.js";

// lstat, not stat: a broken symlink still counts as something in the way.
export async function exists(target: string): Promise<boolean> {
  try { await lstat(target); return true; } catch { return false; }
}

export async function isDirectory(target: string): Promise<boolean> {
  try { return (await stat(target)).isDirectory(); } catch { return false; }
}

// Existing isn't enough. We need to be able to enter it and list it.
export async function isAccessibleDirectory(target: string): Promise<boolean> {
  try {
    if (!(await stat(target)).isDirectory()) return false;
    await access(target, constants.R_OK | constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

// 0o700 throughout, because everything Acre writes is per-user state.
export async function ensureDirectory(target: string, mode = 0o700): Promise<void> {
  await mkdir(target, { recursive: true, mode });
  // mkdir's mode is masked by umask, so re-apply it explicitly.
  if (process.platform !== "win32") await chmod(target, mode).catch(() => undefined);
}

// Write beside the target and rename, so a crash can't leave a half-written state file.
export async function writeFileAtomic(target: string, data: string | Buffer, mode = 0o600): Promise<void> {
  const parent = path.dirname(target);
  await ensureDirectory(parent);
  // pid and a random suffix, so two processes writing the same target don't fight over the temp.
  const temporary = path.join(parent, `.${path.basename(target)}.${process.pid}.${randomId(4)}.tmp`);
  // wx fails if the temp somehow exists, rather than quietly reusing someone else's.
  const handle = await open(temporary, "wx", mode);
  try {
    await handle.writeFile(data);
    // fsync before the rename, or the rename can land before the bytes do.
    await handle.sync();
  } finally {
    await handle.close();
  }
  try {
    await rename(temporary, target);
  } catch (error) {
    // Windows won't rename over an existing file, so remove and retry there.
    if (process.platform !== "win32") throw error;
    await rm(target, { force: true });
    await rename(temporary, target);
  }
  // open()'s mode is umask-masked too.
  if (process.platform !== "win32") await chmod(target, mode).catch(() => undefined);
}

// Undefined covers missing and corrupt alike. Callers decide what absent means.
export async function readJson<T>(target: string): Promise<T | undefined> {
  try { return JSON.parse(await readFile(target, "utf8")) as T; } catch { return undefined; }
}

export async function writeJson(target: string, value: unknown): Promise<void> {
  await writeFileAtomic(target, `${JSON.stringify(value, null, 2)}\n`);
}

export async function readText(target: string): Promise<string | undefined> {
  try { return await readFile(target, "utf8"); } catch { return undefined; }
}

// force, so removing something that was never there isn't an error.
export async function remove(target: string): Promise<void> {
  await rm(target, { recursive: true, force: true });
}
