import { lstat, readFile, readdir, readlink } from "node:fs/promises";
import path from "node:path";
import type { SeedFileSnapshot } from "../core/types.js";
import { sha256 } from "../utils/hash.js";

export async function snapshotSeedFiles(root: string, files: readonly string[]): Promise<readonly SeedFileSnapshot[]> {
  const snapshots: SeedFileSnapshot[] = [];
  for (const relative of files) {
    const hash = await seedPathHash(path.join(root, relative));
    if (hash) snapshots.push({ path: relative, hash });
  }
  return snapshots;
}

export async function changedSeedFiles(root: string, baseline: readonly SeedFileSnapshot[]): Promise<readonly string[]> {
  const changed: string[] = [];
  for (const snapshot of baseline) {
    const current = await seedPathHash(path.join(root, snapshot.path));
    if (current !== snapshot.hash) changed.push(snapshot.path);
  }
  return changed;
}

async function seedPathHash(target: string): Promise<string | undefined> {
  try {
    const info = await lstat(target);
    if (info.isSymbolicLink()) return sha256(`symlink\0${await readlink(target)}`);
    if (info.isFile()) return sha256(Buffer.concat([Buffer.from(`file\0${info.mode}\0`), await readFile(target)]));
    if (!info.isDirectory()) return sha256(`other\0${info.mode}`);
    const pieces: Buffer[] = [Buffer.from(`directory\0${info.mode}\0`)];
    for (const entry of (await readdir(target)).sort()) {
      const child = await seedPathHash(path.join(target, entry));
      pieces.push(Buffer.from(`${entry}\0${child ?? "missing"}\0`));
    }
    return sha256(Buffer.concat(pieces));
  } catch {
    return undefined;
  }
}
