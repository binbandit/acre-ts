import type { AheadBehind, ComparisonBase, Repository, WorktreeRecord } from "../core/types.js";
import { decodeUtf8, runGit } from "./runner.js";

export interface BranchInfo {
  readonly name: string;
  readonly oid: string;
  readonly upstream?: string;
}

export interface RemoteBranchMatch {
  readonly remote: string;
  readonly branch: string;
  readonly fullName: string;
  readonly oid: string;
}

export async function validateBranchName(repository: Repository, branch: string): Promise<boolean> {
  const result = await runGit(repository.effectiveDirectory, ["check-ref-format", "--branch", branch], {
    optionalLocks: true,
    timeoutMs: 5_000,
  });
  return result.status === 0;
}

export async function resolveCommit(repository: Repository, ref: string): Promise<string | undefined> {
  const result = await runGit(
    repository.effectiveDirectory,
    ["rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`],
    { optionalLocks: true, timeoutMs: 10_000 },
  );
  if (result.status !== 0) return undefined;
  const oid = decodeUtf8(result.stdout).trim();
  return /^[0-9a-f]{40,64}$/i.test(oid) ? oid : undefined;
}

export async function headOid(worktreePath: string): Promise<string | undefined> {
  const result = await runGit(worktreePath, ["rev-parse", "--verify", "HEAD"], {
    optionalLocks: true,
    timeoutMs: 10_000,
  });
  if (result.status !== 0) return undefined;
  return decodeUtf8(result.stdout).trim() || undefined;
}

export async function localBranch(repository: Repository, branch: string): Promise<BranchInfo | undefined> {
  const result = await runGit(
    repository.effectiveDirectory,
    [
      "for-each-ref",
      "--format=%(refname:short)%00%(objectname)%00%(upstream:short)%00",
      `refs/heads/${branch}`,
    ],
    { optionalLocks: true, timeoutMs: 10_000 },
  );
  if (result.status !== 0 || result.stdout.length === 0) return undefined;
  const fields = decodeUtf8(result.stdout).replace(/\r?\n$/, "").split("\0");
  if (!fields[0] || fields[0] !== branch || !fields[1]) return undefined;
  return { name: fields[0], oid: fields[1], upstream: fields[2] || undefined };
}

export async function listLocalBranches(repository: Repository): Promise<BranchInfo[]> {
  const result = await runGit(
    repository.effectiveDirectory,
    ["for-each-ref", "--format=%(refname:short)%00%(objectname)%00%(upstream:short)%00", "refs/heads"],
    { optionalLocks: true, timeoutMs: 10_000 },
  );
  if (result.status !== 0) return [];
  return decodeUtf8(result.stdout)
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const fields = line.split("\0");
      return { name: fields[0] ?? "", oid: fields[1] ?? "", upstream: fields[2] || undefined };
    })
    .filter((branch) => branch.name && branch.oid);
}

export async function remoteBranchMatches(
  repository: Repository,
  branch: string,
): Promise<RemoteBranchMatch[]> {
  const result = await runGit(
    repository.effectiveDirectory,
    ["for-each-ref", "--format=%(refname:short)%00%(objectname)%00", "refs/remotes"],
    { optionalLocks: true, timeoutMs: 10_000 },
  );
  if (result.status !== 0) return [];
  const matches: RemoteBranchMatch[] = [];
  for (const line of decodeUtf8(result.stdout).split(/\r?\n/).filter(Boolean)) {
    const [shortName, oid] = line.split("\0");
    if (!shortName || !oid || shortName.endsWith("/HEAD")) continue;
    const slash = shortName.indexOf("/");
    if (slash < 1) continue;
    const remote = shortName.slice(0, slash);
    const remoteBranch = shortName.slice(slash + 1);
    if (remoteBranch !== branch) continue;
    matches.push({ remote, branch: remoteBranch, fullName: shortName, oid });
  }
  return matches;
}

export async function resolveComparisonBase(repository: Repository): Promise<ComparisonBase | undefined> {
  const configured = await configValue(repository, "acre.base");
  if (configured) {
    const oid = await resolveCommit(repository, configured);
    if (oid) return comparisonFromRef(repository, configured, oid);
  }

  if (repository.primaryRemote) {
    const symbolic = await symbolicRemoteHead(repository, repository.primaryRemote);
    if (symbolic) {
      const oid = await resolveCommit(repository, symbolic);
      if (oid) return comparisonFromRef(repository, symbolic, oid);
    }
  }

  const configuredDefault = await configValue(repository, "init.defaultBranch");
  const candidates = [configuredDefault, "main", "master", "trunk"].filter((value): value is string => Boolean(value));
  for (const candidate of candidates) {
    const branch = await localBranch(repository, candidate);
    if (!branch) continue;
    if (branch.upstream) {
      const upstreamOid = await resolveCommit(repository, branch.upstream);
      if (upstreamOid) return comparisonFromRef(repository, branch.upstream, upstreamOid);
    }
    return comparisonFromRef(repository, branch.name, branch.oid);
  }

  const locals = await listLocalBranches(repository);
  if (locals.length === 1 && locals[0]) {
    const branch = locals[0];
    if (branch.upstream) {
      const upstreamOid = await resolveCommit(repository, branch.upstream);
      if (upstreamOid) return comparisonFromRef(repository, branch.upstream, upstreamOid);
    }
    return comparisonFromRef(repository, branch.name, branch.oid);
  }
  return undefined;
}

export async function resolveExplicitBase(
  repository: Repository,
  value: string,
  currentWorktree?: WorktreeRecord,
): Promise<ComparisonBase | undefined> {
  if (value === ".") {
    if (!currentWorktree) return undefined;
    const oid = await headOid(currentWorktree.path);
    if (!oid) return undefined;
    return { displayName: currentWorktree.branch ?? `HEAD @ ${oid.slice(0, 8)}`, resolutionName: oid, oid };
  }

  const oid = await resolveCommit(repository, value);
  if (!oid) return undefined;
  return comparisonFromRef(repository, value, oid);
}

export async function fetchExactRemoteBranch(
  repository: Repository,
  remote: string,
  branch: string,
): Promise<{ ok: boolean; stderr: string }> {
  const result = await runGit(
    repository.effectiveDirectory,
    ["fetch", "--no-tags", remote, `refs/heads/${branch}:refs/remotes/${remote}/${branch}`],
    { stdin: "inherit", timeoutMs: 120_000 },
  );
  return { ok: result.status === 0, stderr: decodeUtf8(result.stderr).trim() };
}

export async function aheadBehind(
  repository: Repository,
  baseOid: string,
  headOidValue: string,
): Promise<AheadBehind | undefined> {
  const result = await runGit(
    repository.effectiveDirectory,
    ["rev-list", "--left-right", "--count", `${baseOid}...${headOidValue}`],
    { optionalLocks: true, timeoutMs: 20_000 },
  );
  if (result.status !== 0) return undefined;
  const [behindText, aheadText] = decodeUtf8(result.stdout).trim().split(/\s+/);
  const behind = Number.parseInt(behindText ?? "", 10);
  const ahead = Number.parseInt(aheadText ?? "", 10);
  if (!Number.isFinite(ahead) || !Number.isFinite(behind)) return undefined;
  return { ahead, behind };
}

export async function isAncestor(repository: Repository, ancestor: string, descendant: string): Promise<boolean | undefined> {
  const result = await runGit(repository.effectiveDirectory, ["merge-base", "--is-ancestor", ancestor, descendant], {
    optionalLocks: true,
    timeoutMs: 20_000,
  });
  if (result.status === 0) return true;
  if (result.status === 1) return false;
  return undefined;
}

export async function latestCommit(
  worktreePath: string,
): Promise<{ oid: string; shortOid: string; subject: string; authoredAt: string } | undefined> {
  const result = await runGit(
    worktreePath,
    ["show", "-s", "--format=%H%x00%h%x00%s%x00%aI", "HEAD"],
    { optionalLocks: true, timeoutMs: 10_000 },
  );
  if (result.status !== 0) return undefined;
  const [oid, shortOid, subject, authoredAt] = decodeUtf8(result.stdout).replace(/\r?\n$/, "").split("\0");
  if (!oid || !shortOid) return undefined;
  return { oid, shortOid, subject: subject ?? "", authoredAt: authoredAt ?? "" };
}

export async function currentBranch(worktreePath: string): Promise<string | undefined> {
  const result = await runGit(worktreePath, ["symbolic-ref", "--quiet", "--short", "HEAD"], {
    optionalLocks: true,
    timeoutMs: 5_000,
  });
  if (result.status !== 0) return undefined;
  return decodeUtf8(result.stdout).trim() || undefined;
}

export async function deleteBranchIfMatches(
  repository: Repository,
  branch: string,
  expectedOid: string,
): Promise<{ ok: boolean; stderr: string }> {
  const result = await runGit(
    repository.effectiveDirectory,
    ["update-ref", "-d", `refs/heads/${branch}`, expectedOid],
    { timeoutMs: 20_000 },
  );
  return { ok: result.status === 0, stderr: decodeUtf8(result.stderr).trim() };
}

async function comparisonFromRef(repository: Repository, displayName: string, oid: string): Promise<ComparisonBase> {
  const remote = parseRemoteRef(repository, displayName);
  if (remote) {
    return {
      displayName,
      resolutionName: displayName,
      oid,
      remote: remote.remote,
      remoteBranch: remote.branch,
    };
  }

  const local = await localBranch(repository, displayName);
  if (local?.upstream) {
    const upstreamRemote = parseRemoteRef(repository, local.upstream);
    return {
      displayName,
      resolutionName: displayName,
      oid,
      remote: upstreamRemote?.remote,
      remoteBranch: upstreamRemote?.branch,
    };
  }

  return { displayName, resolutionName: displayName, oid };
}

function parseRemoteRef(repository: Repository, value: string): { remote: string; branch: string } | undefined {
  const remotes = new Set([repository.primaryRemote].filter((item): item is string => Boolean(item)));
  const slash = value.indexOf("/");
  if (slash < 1) return undefined;
  const remote = value.slice(0, slash);
  if (remotes.size > 0 && !remotes.has(remote)) {
    // A non-primary remote can still be valid; rely on conventional remote/ref shape.
  }
  return { remote, branch: value.slice(slash + 1) };
}

async function symbolicRemoteHead(repository: Repository, remote: string): Promise<string | undefined> {
  const result = await runGit(
    repository.effectiveDirectory,
    ["symbolic-ref", "--quiet", "--short", `refs/remotes/${remote}/HEAD`],
    { optionalLocks: true, timeoutMs: 5_000 },
  );
  if (result.status !== 0) return undefined;
  return decodeUtf8(result.stdout).trim() || undefined;
}

async function configValue(repository: Repository, key: string): Promise<string | undefined> {
  const result = await runGit(repository.effectiveDirectory, ["config", "--get", key], {
    optionalLocks: true,
    timeoutMs: 5_000,
  });
  if (result.status !== 0) return undefined;
  return decodeUtf8(result.stdout).trim() || undefined;
}

