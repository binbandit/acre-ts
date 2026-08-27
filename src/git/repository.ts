import path from "node:path";
import { readFile } from "node:fs/promises";
import type { Repository } from "../core/types.js";
import { ExitCode, fail } from "../core/errors.js";
import { shortHash } from "../utils/hash.js";
import { parseHostedRemote } from "../utils/paths.js";
import { runGit } from "./runner.js";
import { findCurrentWorktree, listWorktrees, withExistence } from "./worktrees.js";

export async function discoverRepository(cwd: string): Promise<Repository> {
  const result = await runGit([
    "rev-parse",
    "--path-format=absolute",
    "--show-toplevel",
    "--git-dir",
    "--git-common-dir",
    "--is-inside-work-tree",
  ], { cwd, acceptedStatuses: [0, 128] });
  if (result.status !== 0) {
    fail("ACRE_NOT_IN_REPOSITORY", "This directory is not inside a Git worktree.", ExitCode.environment, { cwd });
  }
  const lines = result.stdout.toString("utf8").trim().split(/\r?\n/);
  const [topLevel, gitDir, commonDir, inside] = lines;
  if (!topLevel || !gitDir || !commonDir || inside !== "true") {
    fail("ACRE_NOT_IN_REPOSITORY", "Acre needs a non-bare Git working tree.", ExitCode.environment, { cwd, lines });
  }

  const worktrees = await withExistence(await listWorktrees(topLevel));
  const gitConfig = await readRepositoryConfig(topLevel);
  const remoteNames = [...gitConfig.remoteUrls.keys()];
  const remote = remoteNames.includes("origin") ? "origin" : remoteNames[0];
  const remoteUrl = remote ? gitConfig.remoteUrls.get(remote) : undefined;
  const hosted = remoteUrl ? parseHostedRemote(remoteUrl) : undefined;
  const name = hosted?.repo ?? path.basename(worktrees[0]?.path ?? topLevel);
  const identity = remoteUrl ?? commonDir;
  const remoteHead = remote ? await readRemoteHead(commonDir, remote) : undefined;
  const defaultBranch = remoteHead
    ?? gitConfig.defaultBranch
    ?? worktrees.find((worktree) => worktree.isMain)?.branch;

  return {
    id: shortHash(identity, 16),
    name,
    topLevel,
    gitDir,
    commonDir,
    ...(remote ? { remote } : {}),
    ...(remoteUrl ? { remoteUrl } : {}),
    ...(defaultBranch ? { defaultBranch } : {}),
    currentWorktree: findCurrentWorktree(worktrees, cwd),
    worktrees,
  };
}

export async function discoverRepositoryFromCommonDir(commonDir: string): Promise<Repository> {
  const result = await runGit(["worktree", "list", "--porcelain", "-z"], { cwd: commonDir, acceptedStatuses: [0, 128] });
  if (result.status !== 0) {
    fail("ACRE_REPOSITORY_UNAVAILABLE", "The repository is no longer available.", ExitCode.environment, { commonDir });
  }
  const first = result.stdout.toString("utf8").split("\0").find((field) => field.startsWith("worktree "));
  if (!first) fail("ACRE_REPOSITORY_UNAVAILABLE", "The repository has no usable worktree.", ExitCode.environment, { commonDir });
  return discoverRepository(first.slice("worktree ".length));
}

interface RepositoryConfigSnapshot {
  readonly remoteUrls: ReadonlyMap<string, string>;
  readonly defaultBranch?: string;
}

async function readRepositoryConfig(cwd: string): Promise<RepositoryConfigSnapshot> {
  const result = await runGit([
    "config",
    "--null",
    "--get-regexp",
    "^(remote\\..*\\.url|init\\.defaultBranch)$",
  ], { cwd, acceptedStatuses: [0, 1] });
  const remoteUrls = new Map<string, string>();
  let configuredDefault: string | undefined;
  for (const record of result.stdout.toString("utf8").split("\0")) {
    if (!record) continue;
    const newline = record.indexOf("\n");
    if (newline < 0) continue;
    const key = record.slice(0, newline);
    const value = record.slice(newline + 1);
    const remote = key.match(/^remote\.(.+)\.url$/)?.[1];
    if (remote) remoteUrls.set(remote, value);
    else if (key === "init.defaultBranch") configuredDefault = value;
  }
  return { remoteUrls, ...(configuredDefault ? { defaultBranch: configuredDefault } : {}) };
}

async function readRemoteHead(commonDir: string, remote: string): Promise<string | undefined> {
  try {
    const content = await readFile(path.join(commonDir, "refs", "remotes", remote, "HEAD"), "utf8");
    const match = content.trim().match(new RegExp(`^ref: refs/remotes/${escapeRegExp(remote)}/(.+)$`));
    return match?.[1];
  } catch {
    return undefined;
  }
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
