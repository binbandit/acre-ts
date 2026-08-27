import type { ProcessResult } from "../core/types.js";
import { runGit } from "./runner.js";

// Reads files straight out of a commit, so we can fingerprint lockfiles without a checkout.
export async function readFilesAtRef(
  cwd: string,
  ref: string,
  files: readonly string[],
): Promise<ReadonlyMap<string, Buffer>> {
  if (files.length === 0) return new Map();
  // One cat-file --batch process for every file, rather than one process each.
  const input = `${files.map((file) => `${ref}:${file}`).join("\n")}\n`;
  const result = await runGit(["cat-file", "--batch"], { cwd, stdin: input });
  return parseBatch(result, files);
}

function parseBatch(result: ProcessResult, files: readonly string[]): ReadonlyMap<string, Buffer> {
  const output = result.stdout;
  const values = new Map<string, Buffer>();
  let offset = 0;

  for (const file of files) {
    const newline = output.indexOf(0x0a, offset);
    if (newline < 0) break;
    const header = output.subarray(offset, newline).toString("utf8");
    offset = newline + 1;
    // Not every repo has every lockfile. Missing is normal, and just means no entry.
    if (header.endsWith(" missing")) continue;
    const parts = header.split(" ");
    const size = Number.parseInt(parts.at(-1) ?? "0", 10);
    if (!Number.isFinite(size) || size < 0) continue;
    values.set(file, output.subarray(offset, offset + size));
    // +1 for the newline git writes after each object's contents.
    offset += size + 1;
  }
  return values;
}
