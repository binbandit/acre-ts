import type { ProcessResult } from "../core/types.js";
import { runGit } from "./runner.js";

export async function readFilesAtRef(
  cwd: string,
  ref: string,
  files: readonly string[],
): Promise<ReadonlyMap<string, Buffer>> {
  if (files.length === 0) return new Map();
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
    if (header.endsWith(" missing")) continue;
    const parts = header.split(" ");
    const size = Number.parseInt(parts.at(-1) ?? "0", 10);
    if (!Number.isFinite(size) || size < 0) continue;
    values.set(file, output.subarray(offset, offset + size));
    offset += size + 1;
  }
  return values;
}
