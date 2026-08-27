import { mkdtemp, mkdir, writeFile, readFile, realpath } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

export const CLI = path.resolve("dist/cli.js");

export async function fixture(name = "repo") {
  // realpath, because git reports worktree paths resolved and macOS puts tmpdir behind
  // a /var -> /private/var symlink. Without this the fixture and the tool disagree.
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), "acre-test-")));
  const home = path.join(root, "home");
  const remote = path.join(root, "remote.git");
  const repo = path.join(root, name);
  await mkdir(home, { recursive: true });
  git(["init", "--bare", "--initial-branch=main", remote], root);
  git(["clone", remote, repo], root);
  git(["config", "user.email", "acre@example.test"], repo);
  git(["config", "user.name", "Acre Tests"], repo);

  await writeFile(path.join(repo, "package.json"), `${JSON.stringify({ name, private: true, packageManager: "pnpm@10.0.0" }, null, 2)}\n`);
  await writeFile(path.join(repo, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n");
  await writeFile(path.join(repo, ".gitignore"), "node_modules\n.turbo\n.env.local\n*.db\n");
  await mkdir(path.join(repo, "node_modules", "demo"), { recursive: true });
  await mkdir(path.join(repo, ".turbo"), { recursive: true });
  await writeFile(path.join(repo, "node_modules", "demo", "index.js"), "export default 'warm';\n");
  await writeFile(path.join(repo, ".turbo", "cache"), "warm\n");
  await writeFile(path.join(repo, ".env.local"), "TOKEN=trusted-only\n");
  git(["add", ".gitignore", "package.json", "pnpm-lock.yaml"], repo);
  git(["commit", "-m", "initial"], repo);
  git(["push", "-u", "origin", "main"], repo);
  git(["remote", "set-head", "origin", "main"], repo);

  const acreRoot = path.join(home, ".acre");
  await mkdir(acreRoot, { recursive: true });
  const config = {
    schemaVersion: 1,
    root: acreRoot,
    pool: { minSlots: 1, maxSlots: 4, replenish: false, idleRetentionDays: 30 },
    environment: { cacheRoots: [], requiredRoots: [], seedFiles: [".env", ".env.local"], excludedRoots: [] },
    safety: { detectProcesses: false, blockUnknownIgnoredFiles: true },
  };
  const configPath = path.join(acreRoot, "config.json");
  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);
  const env = {
    ...process.env,
    HOME: home,
    USERPROFILE: home,
    ACRE_CONFIG: configPath,
    NO_COLOR: "1",
  };
  return { root, home, remote, repo, acreRoot, configPath, env };
}

export function git(args, cwd, options = {}) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8", env: options.env ?? process.env });
  if (result.status !== 0 && !options.allowFailure) {
    throw new Error(`git ${args.join(" ")} failed (${result.status})\n${result.stderr}`);
  }
  return result;
}

export function acre(args, options) {
  const result = spawnSync(process.execPath, [CLI, ...args], {
    cwd: options.cwd,
    env: options.env,
    encoding: "utf8",
  });
  return result;
}

export function acreJson(args, options, expectedStatus = 0) {
  const result = acre(["--json", ...args], options);
  if (result.status !== expectedStatus) {
    throw new Error(`acre ${args.join(" ")} failed (${result.status})\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`);
  }
  return { result, value: JSON.parse(result.stdout) };
}

export async function stateFiles(acreRoot) {
  const { readdir } = await import("node:fs/promises");
  const repositories = path.join(acreRoot, "repositories");
  const names = await readdir(repositories);
  return names.map((name) => path.join(repositories, name, "state.json"));
}

export async function readState(acreRoot) {
  const [file] = await stateFiles(acreRoot);
  if (!file) throw new Error("Acre state was not created");
  return JSON.parse(await readFile(file, "utf8"));
}

export function parseDirective(buffer) {
  const fields = buffer.toString("utf8").split("\0").filter(Boolean);
  return { version: fields[0], action: fields[1], path: fields[2], token: fields[3] };
}
