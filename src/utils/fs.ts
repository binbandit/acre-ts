import { constants } from "node:fs";
import { access, chmod, lstat, mkdir, open, readFile, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { randomId } from "./hash.js";

export async function exists(target: string): Promise<boolean> {
  try { await lstat(target); return true; } catch { return false; }
}

export async function isDirectory(target: string): Promise<boolean> {
  try { return (await stat(target)).isDirectory(); } catch { return false; }
}

export async function isAccessibleDirectory(target: string): Promise<boolean> {
  try {
    if (!(await stat(target)).isDirectory()) return false;
    await access(target, constants.R_OK | constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export async function ensureDirectory(target: string, mode = 0o700): Promise<void> {
  await mkdir(target, { recursive: true, mode });
  if (process.platform !== "win32") await chmod(target, mode).catch(() => undefined);
}

export async function writeFileAtomic(target: string, data: string | Buffer, mode = 0o600): Promise<void> {
  const parent = path.dirname(target);
  await ensureDirectory(parent);
  const temporary = path.join(parent, `.${path.basename(target)}.${process.pid}.${randomId(4)}.tmp`);
  const handle = await open(temporary, "wx", mode);
  try {
    await handle.writeFile(data);
    await handle.sync();
  } finally {
    await handle.close();
  }
  try {
    await rename(temporary, target);
  } catch (error) {
    if (process.platform !== "win32") throw error;
    await rm(target, { force: true });
    await rename(temporary, target);
  }
  if (process.platform !== "win32") await chmod(target, mode).catch(() => undefined);
}

export async function readJson<T>(target: string): Promise<T | undefined> {
  try { return JSON.parse(await readFile(target, "utf8")) as T; } catch { return undefined; }
}

export async function writeJson(target: string, value: unknown): Promise<void> {
  await writeFileAtomic(target, `${JSON.stringify(value, null, 2)}\n`);
}

export async function readText(target: string): Promise<string | undefined> {
  try { return await readFile(target, "utf8"); } catch { return undefined; }
}

export async function remove(target: string): Promise<void> {
  await rm(target, { recursive: true, force: true });
}
