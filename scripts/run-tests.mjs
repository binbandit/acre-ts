import { readdir } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import process from "node:process";

const scope = process.argv[2];
const root = scope ? path.join("dist", "test", scope) : path.join("dist", "test");
const files = await findTests(root);

if (files.length === 0) {
  console.error(`No compiled tests found under ${root}.`);
  process.exit(1);
}

const result = spawnSync(process.execPath, ["--test", ...files], {
  stdio: "inherit",
  env: process.env,
});
process.exit(result.status ?? 1);

async function findTests(directory) {
  const entries = await readdir(directory, { withFileTypes: true }).catch(() => []);
  const files = [];
  for (const entry of entries) {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await findTests(target));
    else if (entry.isFile() && entry.name.endsWith(".test.js")) files.push(target);
  }
  return files.sort((left, right) => left.localeCompare(right));
}
