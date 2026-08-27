import { lstat, readFile, readdir, readlink } from "node:fs/promises";
import path from "node:path";
import type { SeedFileSnapshot } from "../core/types.js";
import { sha256 } from "../utils/hash.js";

// Hashed at handover, so `acre done` can tell an edited .env from the copy we put there.
export async function snapshotSeedFiles(root: string, files: readonly string[]): Promise<readonly SeedFileSnapshot[]> {
  const snapshots: SeedFileSnapshot[] = [];
  for (const relative of files) {
    const hash = await seedPathHash(path.join(root, relative));
    if (hash) snapshots.push({ path: relative, hash });
  }
  return snapshots;
}

// Missing counts as changed: the hash won't match, and losing the file matters just as much.
export async function changedSeedFiles(root: string, baseline: readonly SeedFileSnapshot[]): Promise<readonly string[]> {
  const changed: string[] = [];
  for (const snapshot of baseline) {
    const current = await seedPathHash(path.join(root, snapshot.path));
    if (current !== snapshot.hash) changed.push(snapshot.path);
  }
  return changed;
}

// Hashes the shape as well as the contents, so a file becoming a symlink registers as a change.
async function seedPathHash(target: string): Promise<string | undefined> {
  try {
    const info = await lstat(target);
    // The link target, not what it points at. Following it would hash the wrong thing entirely.
    if (info.isSymbolicLink()) return sha256(`symlink\0${await readlink(target)}`);
    // Mode is in the hash: a .env that turned world-readable is worth noticing.
    if (info.isFile()) return sha256(Buffer.concat([Buffer.from(`file\0${info.mode}\0`), await readFile(target)]));
    if (!info.isDirectory()) return sha256(`other\0${info.mode}`);
    const pieces: Buffer[] = [Buffer.from(`directory\0${info.mode}\0`)];
    // Sorted, because readdir order is filesystem-dependent and the hash has to be stable.
    for (const entry of (await readdir(target)).sort()) {
      const child = await seedPathHash(path.join(target, entry));
      pieces.push(Buffer.from(`${entry}\0${child ?? "missing"}\0`));
    }
    return sha256(Buffer.concat(pieces));
  } catch {
    // Unreadable or missing. Callers treat undefined as "no baseline" or "it's gone".
    return undefined;
  }
}
