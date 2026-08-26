import { constants } from "node:fs";
import {
  access,
  chmod,
  mkdir,
  open,
  readFile,
  rename,
  rm,
  stat,
} from "node:fs/promises";
import path from "node:path";
import { randomToken } from "./hash.js";

export async function exists(target: string): Promise<boolean> {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

export async function lexists(target: string): Promise<boolean> {
  try {
    await import("node:fs/promises").then(({ lstat }) => lstat(target));
    return true;
  } catch {
    return false;
  }
}

export async function isDirectory(target: string): Promise<boolean> {
  try {
    return (await stat(target)).isDirectory();
  } catch {
    return false;
  }
}

export async function isAccessibleDirectory(target: string): Promise<boolean> {
  try {
    const info = await stat(target);
    if (!info.isDirectory()) return false;
    await access(target, constants.R_OK | constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export async function isWritableDirectory(target: string): Promise<boolean> {
  try {
    const info = await stat(target);
    if (!info.isDirectory()) return false;
    await access(target, constants.W_OK | constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export async function ensurePrivateDirectory(target: string): Promise<void> {
  await mkdir(target, { recursive: true, mode: 0o700 });
  if (process.platform !== "win32") await chmod(target, 0o700).catch(() => undefined);
}

export async function writeFileAtomic(
  target: string,
  data: string | Buffer,
  mode = 0o600,
): Promise<void> {
  const parent = path.dirname(target);
  await ensurePrivateDirectory(parent);
  const temporary = path.join(parent, `.${path.basename(target)}.${process.pid}.${randomToken(4)}.tmp`);
  const handle = await open(temporary, "wx", mode);
  try {
    await handle.writeFile(data);
    await handle.sync();
  } finally {
    await handle.close();
  }

  try {
    await replaceFile(temporary, target);
    if (process.platform !== "win32") await chmod(target, mode).catch(() => undefined);
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => undefined);
    throw error;
  }
}

async function replaceFile(source: string, target: string): Promise<void> {
  try {
    await rename(source, target);
    return;
  } catch (error) {
    if (process.platform !== "win32" || !(await lexists(target))) throw error;
  }

  const backup = `${target}.${process.pid}.${randomToken(4)}.backup`;
  await rename(target, backup);
  try {
    await rename(source, target);
    await rm(backup, { force: true });
  } catch (error) {
    if (!(await lexists(target))) await rename(backup, target).catch(() => undefined);
    throw error;
  }
}

export async function readJsonFile<T>(target: string): Promise<T | undefined> {
  try {
    const content = await readFile(target, "utf8");
    return JSON.parse(content) as T;
  } catch {
    return undefined;
  }
}

export async function writeJsonFileAtomic(target: string, value: unknown): Promise<void> {
  await writeFileAtomic(target, `${JSON.stringify(value, null, 2)}\n`);
}

export async function removeIfExists(target: string): Promise<void> {
  await rm(target, { recursive: true, force: true });
}

export async function nearestExistingParent(target: string): Promise<string | undefined> {
  let current = path.resolve(target);
  for (;;) {
    if (await exists(current)) return current;
    const parent = path.dirname(current);
    if (parent === current) return undefined;
    current = parent;
  }
}

export async function readUtf8(target: string): Promise<string | undefined> {
  try {
    return await readFile(target, "utf8");
  } catch {
    return undefined;
  }
}

