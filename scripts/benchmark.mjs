import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = await mkdtemp(path.join(os.tmpdir(), "acre-bench-"));
const home = path.join(root, "home");
const remote = path.join(root, "remote.git");
const repo = path.join(root, "repo");
await mkdir(home);
run("git", ["init", "--bare", "--initial-branch=main", remote], root);
run("git", ["clone", remote, repo], root);
run("git", ["config", "user.email", "bench@example.test"], repo);
run("git", ["config", "user.name", "Acre Bench"], repo);
await writeFile(path.join(repo, "README.md"), "bench\n");
run("git", ["add", "README.md"], repo);
run("git", ["commit", "-m", "initial"], repo);
run("git", ["push", "-u", "origin", "main"], repo);
const config = path.join(home, "config.json");
await writeFile(config, JSON.stringify({
  schemaVersion: 1,
  root: path.join(home, ".acre"),
  pool: { minSlots: 0, maxSlots: 2, replenish: false, idleRetentionDays: 30 },
  environment: { cacheRoots: [], requiredRoots: [], seedFiles: [], excludedRoots: [] },
  safety: { detectProcesses: false, blockUnknownIgnoredFiles: true },
}));
const cli = path.resolve("dist/cli.js");
const env = { ...process.env, HOME: home, ACRE_CONFIG: config, NO_COLOR: "1" };
run(process.execPath, [cli, "--json", "new", "feature/bench", "--stay"], repo, env);
for (let index = 0; index < 5; index += 1) {
  timed(process.execPath, [cli, "--version"], repo, env);
  timed(process.execPath, [cli, "--json", "feature/bench"], repo, env);
}
const version = samples(() => timed(process.execPath, [cli, "--version"], repo, env));
const active = samples(() => timed(process.execPath, [cli, "--json", "feature/bench"], repo, env));
const raw = samples(() => timed("git", ["worktree", "list", "--porcelain", "-z"], repo, env));
console.log(JSON.stringify({
  platform: `${process.platform}-${process.arch}`,
  node: process.version,
  version_ms_p50: median(version),
  active_open_ms_p50: median(active),
  raw_git_worktree_list_ms_p50: median(raw),
}, null, 2));

function samples(operation, count = 25) { return Array.from({ length: count }, operation); }
function median(values) { const sorted = [...values].sort((a, b) => a - b); return sorted[Math.floor(sorted.length / 2)]; }
function timed(executable, args, cwd, environment) { const start = performance.now(); run(executable, args, cwd, environment); return performance.now() - start; }
function run(executable, args, cwd, environment = process.env) {
  const result = spawnSync(executable, args, { cwd, env: environment, stdio: "ignore" });
  if (result.status !== 0) throw new Error(`${executable} ${args.join(" ")} failed with ${result.status}`);
}
