import path from "node:path";
import { ExitCode, fail } from "../core/errors.js";
import type { Repository, WorktreeRecord } from "../core/types.js";
import { isAccessibleDirectory, isDirectory } from "../utils/fs.js";
import { shortHash } from "../utils/hash.js";
import { canonical, isInside, parseHostedRemote, redactRemoteUrl } from "../utils/paths.js";
import { rememberRepository } from "../state/repository-index.js";
import { decodeUtf8, runGit } from "./runner.js";
import { parseWorktreePorcelain } from "./porcelain.js";

export interface DiscoverOptions {
  readonly required?: boolean;
  readonly remember?: boolean;
}

export async function discoverRepository(
  directory: string,
  options: DiscoverOptions = { required: true, remember: true },
): Promise<Repository | undefined> {
  const effectiveDirectory = await canonical(directory);
  if (!(await isDirectory(effectiveDirectory))) {
    if (options.required !== false) {
      fail("ACRE_DIRECTORY_MISSING", `Cannot use ${effectiveDirectory}: the directory does not exist.`, ExitCode.environment, {
        path: effectiveDirectory,
      });
    }
    return undefined;
  }
  if (!(await isAccessibleDirectory(effectiveDirectory))) {
    if (options.required !== false) {
      fail("ACRE_DIRECTORY_UNREADABLE", `Cannot read ${effectiveDirectory}.`, ExitCode.environment, { path: effectiveDirectory });
    }
    return undefined;
  }

  const insideResult = await runGit(effectiveDirectory, ["rev-parse", "--is-inside-work-tree"], {
    optionalLocks: true,
    timeoutMs: 10_000,
  }).catch(() => undefined);
  const inside = insideResult?.status === 0 && decodeUtf8(insideResult.stdout).trim() === "true";

  const bareResult = inside
    ? undefined
    : await runGit(effectiveDirectory, ["rev-parse", "--is-bare-repository"], {
        optionalLocks: true,
        timeoutMs: 10_000,
      }).catch(() => undefined);
  const isBare = bareResult?.status === 0 && decodeUtf8(bareResult.stdout).trim() === "true";

  if (!inside && !isBare) {
    if (options.required !== false) {
      fail("ACRE_NOT_REPOSITORY", "Not inside a Git repository.", ExitCode.environment, { path: effectiveDirectory });
    }
    return undefined;
  }

  const topLevel = inside ? await requiredPath(effectiveDirectory, ["rev-parse", "--path-format=absolute", "--show-toplevel"]) : undefined;
  const gitDir = await requiredPath(effectiveDirectory, ["rev-parse", "--path-format=absolute", "--git-dir"]);
  const commonDir = await requiredPath(effectiveDirectory, ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
  const rawWorktrees = await runGit(effectiveDirectory, ["worktree", "list", "--porcelain", "-z"], {
    optionalLocks: true,
    timeoutMs: 15_000,
  });
  if (rawWorktrees.status !== 0) {
    fail("ACRE_GIT_FAILED", "Git could not list worktrees.", ExitCode.git, { stderr: decodeUtf8(rawWorktrees.stderr).trim() });
  }

  const parsed = parseWorktreePorcelain(rawWorktrees.stdout);
  const worktrees: WorktreeRecord[] = [];
  for (const record of parsed) {
    let health: WorktreeRecord["health"] = "healthy";
    if (record.prunable) health = "prunable";
    else if (!record.bare && !(await isDirectory(record.path))) health = "missing";
    else if (!record.bare && !(await isAccessibleDirectory(record.path))) health = "inaccessible";
    worktrees.push({ ...record, health });
  }

  const remotes = await listRemotes(effectiveDirectory);
  const configuredRemote = await configValue(effectiveDirectory, "acre.remote");
  const primaryRemote = configuredRemote && remotes.includes(configuredRemote)
    ? configuredRemote
    : remotes.includes("origin")
      ? "origin"
      : remotes.length === 1
        ? remotes[0]
        : undefined;
  const primaryRemoteUrl = primaryRemote ? await remoteUrl(effectiveDirectory, primaryRemote) : undefined;
  const hosted = primaryRemoteUrl ? parseHostedRemote(primaryRemoteUrl) : undefined;
  const name = hosted?.repo || (topLevel ? path.basename(topLevel) : path.basename(commonDir).replace(/\.git$/, ""));
  const id = shortHash(`${commonDir}\0${primaryRemoteUrl ?? ""}`, 24);
  const currentWorktree = worktrees.find((worktree) => !worktree.bare && isInside(worktree.path, effectiveDirectory));

  const repository: Repository = {
    effectiveDirectory,
    topLevel,
    gitDir,
    commonDir,
    isBare,
    id,
    name,
    currentWorktree,
    worktrees,
    primaryRemote,
    primaryRemoteUrl: primaryRemoteUrl ? redactRemoteUrl(primaryRemoteUrl) : undefined,
  };

  if (options.remember !== false) await rememberRepository(repository).catch(() => undefined);
  return repository;
}

export async function loadRepositoryFromKnownPath(pathValue: string): Promise<Repository | undefined> {
  return discoverRepository(pathValue, { required: false, remember: false });
}

async function requiredPath(cwd: string, args: readonly string[]): Promise<string> {
  const result = await runGit(cwd, args, { optionalLocks: true, timeoutMs: 10_000 });
  if (result.status !== 0) {
    fail("ACRE_GIT_FAILED", "Git could not inspect this repository.", ExitCode.git, {
      stderr: decodeUtf8(result.stderr).trim(),
    });
  }
  return path.resolve(cwd, decodeUtf8(result.stdout).trim());
}

async function configValue(cwd: string, key: string): Promise<string | undefined> {
  const result = await runGit(cwd, ["config", "--get", key], { optionalLocks: true, timeoutMs: 5_000 });
  if (result.status !== 0) return undefined;
  return decodeUtf8(result.stdout).trim() || undefined;
}

async function listRemotes(cwd: string): Promise<string[]> {
  const result = await runGit(cwd, ["remote"], { optionalLocks: true, timeoutMs: 5_000 });
  if (result.status !== 0) return [];
  return decodeUtf8(result.stdout).split(/\r?\n/).map((value) => value.trim()).filter(Boolean);
}

async function remoteUrl(cwd: string, remote: string): Promise<string | undefined> {
  const result = await runGit(cwd, ["remote", "get-url", remote], { optionalLocks: true, timeoutMs: 5_000 });
  if (result.status !== 0) return undefined;
  return decodeUtf8(result.stdout).trim() || undefined;
}
