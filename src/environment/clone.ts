import { constants } from "node:fs";
import { chmod, copyFile, lstat, mkdir, readdir, readlink, stat, symlink, utimes } from "node:fs/promises";
import path from "node:path";
import type { EnvironmentPlan, EnvironmentSnapshot, TrustLevel } from "../core/types.js";
import { ensureDirectory, exists, remove } from "../utils/fs.js";
import { runGit, runProcess } from "../git/runner.js";
import { inspectEnvironment } from "./inspect.js";

export interface SeedResult {
  readonly snapshot: EnvironmentSnapshot;
  readonly seededFiles: readonly string[];
}

// Fills a fresh workspace from a warm one: caches cloned, then gitignored config files copied.
export async function seedEnvironment(
  sourceRoot: string,
  destinationRoot: string,
  plan: EnvironmentPlan,
  trust: TrustLevel,
  seedSourceRoot = sourceRoot,
): Promise<SeedResult> {
  let clonedFiles = 0;
  let clonedBytes = 0;
  let cloneMode: "reflink" | "copy" | "none" = "none";

  for (const cacheRoot of plan.cacheRoots) {
    const source = path.join(sourceRoot, cacheRoot);
    const destination = path.join(destinationRoot, cacheRoot);
    if (!(await exists(source))) continue;
    // Clear first. Cloning onto a partial tree would blend two installs together.
    await remove(destination);
    await ensureDirectory(path.dirname(destination));
    const result = await cloneTree(source, destination);
    clonedFiles += result.files;
    clonedBytes += result.bytes;
    // One slow root makes the whole thing a copy, since that's what the user will feel.
    if (result.mode === "copy") cloneMode = "copy";
    else if (cloneMode === "none") cloneMode = "reflink";
  }

  const seededFiles: string[] = [];
  // Never seed an untrusted workspace. A cross-repo PR must not be handed your .env.
  if (trust === "trusted") {
    for (const relative of plan.seedFiles) {
      const source = path.join(seedSourceRoot, relative);
      const destination = path.join(destinationRoot, relative);
      // Skip anything already present, so we never overwrite a file the user put there themselves.
      if (!(await exists(source)) || await exists(destination) || !(await isIgnoredSeed(seedSourceRoot, relative))) continue;
      await ensureDirectory(path.dirname(destination));
      if (await tryCopySeedPath(source, destination)) seededFiles.push(relative);
    }
  }

  const inspected = await inspectEnvironment(destinationRoot, plan);
  return {
    snapshot: {
      ...inspected,
      source: sourceRoot,
      clonedFiles,
      clonedBytes,
      cloneMode,
    },
    seededFiles,
  };
}

// The config half of seedEnvironment, for a workspace whose caches are already in place.
export async function seedFilesOnly(
  sourceRoot: string,
  destinationRoot: string,
  files: readonly string[],
  trust: TrustLevel,
): Promise<readonly string[]> {
  if (trust !== "trusted") return [];
  const seeded: string[] = [];
  for (const relative of files) {
    const source = path.join(sourceRoot, relative);
    const destination = path.join(destinationRoot, relative);
    if (!(await exists(source)) || await exists(destination) || !(await isIgnoredSeed(sourceRoot, relative))) continue;
    await ensureDirectory(path.dirname(destination));
    if (await tryCopySeedPath(source, destination)) seeded.push(relative);
  }
  return seeded;
}

export async function clearCacheRoots(root: string, cacheRoots: readonly string[]): Promise<void> {
  for (const relative of cacheRoots) await remove(path.join(root, relative));
}

export async function clearSeedFiles(root: string, files: readonly string[]): Promise<void> {
  for (const relative of files) await remove(path.join(root, relative));
}



// Only copy files git ignores. If it's tracked, git will put it there and it isn't a secret.
async function isIgnoredSeed(sourceRoot: string, relative: string): Promise<boolean> {
  try {
    const result = await runGit(["check-ignore", "--quiet", "--", relative], {
      cwd: sourceRoot,
      acceptedStatuses: [0, 1, 128],
      timeoutMs: 10_000,
    });
    return result.status === 0;
  } catch {
    return false;
  }
}


// A seed file failing to copy shouldn't sink the whole workspace, so clean up and carry on.
async function tryCopySeedPath(source: string, destination: string): Promise<boolean> {
  try {
    await copySeedPath(source, destination);
    return true;
  } catch {
    await remove(destination).catch(() => undefined);
    return false;
  }
}

async function copySeedPath(source: string, destination: string): Promise<void> {
  const info = await lstat(source);
  if (info.isDirectory()) {
    await cloneTree(source, destination);
    return;
  }
  if (info.isSymbolicLink()) {
    await copySymlink(source, destination);
    return;
  }
  await copyFile(source, destination);
  if (process.platform !== "win32") await chmod(destination, info.mode).catch(() => undefined);
}

interface CloneResult {
  readonly mode: "reflink" | "copy";
  readonly files: number;
  readonly bytes: number;
}

// Platform tool first, since one cp does the whole tree in-kernel. Otherwise walk it ourselves.
async function cloneTree(source: string, destination: string): Promise<CloneResult> {
  const native = await cloneWithPlatformTool(source, destination);
  if (native) return native;
  const counters = { files: 0, bytes: 0, copied: false };
  await cloneRecursively(source, destination, counters);
  return { mode: counters.copied ? "copy" : "reflink", files: counters.files, bytes: counters.bytes };
}

// -c on macOS and --reflink=always on Linux both fail outright rather than silently deep-copying.
async function cloneWithPlatformTool(source: string, destination: string): Promise<CloneResult | undefined> {
  try {
    if (process.platform === "darwin") {
      await runProcess("/bin/cp", ["-cR", source, destination], { timeoutMs: 30 * 60_000 });
      return { mode: "reflink", files: 0, bytes: 0 };
    }
    if (process.platform === "linux") {
      await runProcess("cp", ["-a", "--reflink=always", source, destination], { timeoutMs: 30 * 60_000 });
      return { mode: "reflink", files: 0, bytes: 0 };
    }
  } catch {
    // Might have written part of the tree before failing, so clear it before the fallback runs.
    await remove(destination);
  }
  return undefined;
}

async function cloneRecursively(
  source: string,
  destination: string,
  counters: { files: number; bytes: number; copied: boolean },
): Promise<void> {
  const info = await lstat(source);
  if (info.isSymbolicLink()) {
    await copySymlink(source, destination);
    return;
  }
  if (info.isDirectory()) {
    await mkdir(destination, { recursive: true, mode: info.mode });
    for (const entry of await readdir(source)) {
      await cloneRecursively(path.join(source, entry), path.join(destination, entry), counters);
    }
    if (process.platform !== "win32") await chmod(destination, info.mode).catch(() => undefined);
    await utimes(destination, info.atime, info.mtime).catch(() => undefined);
    return;
  }
  if (!info.isFile()) return;
  try {
    // FICLONE_FORCE fails rather than falling back, so we can tell reflink from copy.
    await copyFile(source, destination, constants.COPYFILE_FICLONE_FORCE);
  } catch {
    // Filesystem won't reflink, so the whole clone gets reported as a copy.
    counters.copied = true;
    await copyFile(source, destination);
  }
  if (process.platform !== "win32") await chmod(destination, info.mode).catch(() => undefined);
  // Build tools compare mtimes, so a clone with fresh timestamps would trigger needless rebuilds.
  await utimes(destination, info.atime, info.mtime).catch(() => undefined);
  counters.files += 1;
  counters.bytes += info.size;
}


// Recreate the link rather than following it, or a cache full of links becomes a cache full of copies.
async function copySymlink(source: string, destination: string): Promise<void> {
  const target = await readlink(source);
  if (process.platform !== "win32") {
    await symlink(target, destination);
    return;
  }
  const followed = await stat(source).catch(() => undefined);
  // Windows needs the link type up front, and junctions are the one kind that doesn't need admin.
  await symlink(target, destination, followed?.isDirectory() ? "junction" : "file");
}

/** Test seam for validating the cross-platform clone implementation. */
export async function cloneTreeForTest(source: string, destination: string): Promise<{ readonly mode: "reflink" | "copy"; readonly files: number; readonly bytes: number }> {
  return cloneTree(source, destination);
}
