import type { Repository, RepositoryState, ResolvedTarget, StoredTarget } from "./types.js";
import { ExitCode, fail } from "./errors.js";
import { listRefs, resolveOid, validateBranchName } from "../git/refs.js";
import { ensurePullRequestObject, parsePullRequestSelector, resolvePullRequest } from "../provider/github.js";
import { fetchRef } from "../git/operations.js";

export interface ResolveExistingOptions {
  readonly selector: string;
}

export interface ResolveNewOptions {
  readonly branch: string;
  readonly from?: string;
  readonly fresh: boolean;
}

export async function resolveExistingTarget(
  repository: Repository,
  state: RepositoryState,
  options: ResolveExistingOptions,
): Promise<ResolvedTarget> {
  const typed = parseTypedSelector(options.selector);
  const selector = typed.value;
  const prNumber = typed.kind === "auto" ? parsePullRequestSelector(selector) : undefined;
  if (prNumber !== undefined) {
    const existing = state.workspaces.find((workspace) => workspace.status !== "broken" && workspace.target.pullRequest?.number === prNumber);
    if (existing) {
      const worktree = repository.worktrees.find((item) => item.path === existing.path);
      if (worktree) return { ...fromStored(existing.target, existing.trust), kind: "worktree", existingWorktree: worktree };
    }
    const pullRequest = await resolvePullRequest(repository, String(prNumber));
    const oid = await ensurePullRequestObject(repository, pullRequest);
    return {
      kind: "pull-request",
      displayName: `PR #${pullRequest.number} · ${pullRequest.title}`,
      oid,
      trust: pullRequest.crossRepository ? "untrusted" : "trusted",
      pullRequest: { ...pullRequest, headOid: oid },
    };
  }

  const existingWorktree = repository.worktrees.find((worktree) => {
    if (typed.kind === "worktree") return worktree.path === selector;
    if (typed.kind === "remote") return false;
    return worktree.branch === selector || (typed.kind === "auto" && worktree.path === selector);
  });
  if (existingWorktree) {
    const stored = state.workspaces.find((workspace) => workspace.path === existingWorktree.path);
    return {
      kind: "worktree",
      displayName: existingWorktree.branch ?? stored?.target.displayName ?? selector,
      oid: existingWorktree.head,
      trust: stored?.trust ?? "trusted",
      existingWorktree,
      ...(existingWorktree.branch ? { localBranch: existingWorktree.branch } : {}),
      ...(stored?.target.pullRequest ? { pullRequest: stored.target.pullRequest } : {}),
    };
  }

  const refs = await listRefs(repository.topLevel);
  const local = typed.kind === "remote"
    ? undefined
    : refs.find((ref) => ref.kind === "local" && ref.shortName === selector);
  if (local) {
    return { kind: "local-branch", displayName: local.shortName, oid: local.oid, trust: "trusted", localBranch: local.shortName };
  }

  const explicitRemote = refs.find((ref) => ref.kind === "remote" && `${ref.remote}/${ref.shortName}` === selector);
  const remoteMatches = explicitRemote
    ? [explicitRemote]
    : typed.kind === "worktree"
      ? []
      : refs.filter((ref) => ref.kind === "remote" && ref.shortName === selector);
  if (remoteMatches.length === 1) {
    const remote = remoteMatches[0]!;
    return {
      kind: "remote-branch",
      displayName: remote.shortName,
      oid: remote.oid,
      trust: "trusted",
      localBranch: remote.shortName,
      remoteBranch: `${remote.remote}/${remote.shortName}`,
      remote: remote.remote,
    };
  }
  if (remoteMatches.length > 1) {
    fail(
      "ACRE_TARGET_AMBIGUOUS",
      `${selector} exists on more than one remote.`,
      ExitCode.conflict,
      { matches: remoteMatches.map((ref) => `${ref.remote}/${ref.shortName}`) },
    );
  }

  const candidates = unique([
    ...repository.worktrees.map((worktree) => worktree.branch).filter((value): value is string => Boolean(value)),
    ...refs.map((ref) => ref.kind === "remote" ? `${ref.remote}/${ref.shortName}` : ref.shortName),
  ]);
  fail(
    "ACRE_TARGET_NOT_FOUND",
    `No existing work is named ${options.selector}.`,
    ExitCode.notFound,
    { selector: options.selector, suggestions: closest(selector, candidates) },
  );
}

interface TypedSelector {
  readonly kind: "auto" | "branch" | "remote" | "worktree";
  readonly value: string;
}

function parseTypedSelector(selector: string): TypedSelector {
  const match = selector.match(/^(branch|remote|worktree):(.*)$/s);
  if (!match) return { kind: "auto", value: selector };
  const kind = match[1] as TypedSelector["kind"];
  const value = match[2] ?? "";
  if (!value) fail("ACRE_TARGET_INVALID", `${kind}: requires a value.`, ExitCode.usage, { selector });
  return { kind, value };
}

export async function resolveNewTarget(repository: Repository, options: ResolveNewOptions): Promise<ResolvedTarget> {
  if (!(await validateBranchName(repository.topLevel, options.branch))) {
    fail("ACRE_INVALID_BRANCH", `${options.branch} is not a valid Git branch name.`, ExitCode.usage, { branch: options.branch });
  }
  const refs = await listRefs(repository.topLevel);
  if (repository.worktrees.some((worktree) => worktree.branch === options.branch) || refs.some((ref) => ref.kind === "local" && ref.shortName === options.branch)) {
    fail("ACRE_BRANCH_EXISTS", `${options.branch} already exists.`, ExitCode.conflict, { branch: options.branch });
  }

  let baseRef: string;
  if (options.from === ".") {
    baseRef = repository.currentWorktree?.head ?? "HEAD";
  } else if (options.from) {
    baseRef = options.from;
  } else if (repository.defaultBranch) {
    const remoteCandidate = repository.remote ? `${repository.remote}/${repository.defaultBranch}` : undefined;
    baseRef = remoteCandidate && refs.some((ref) => ref.kind === "remote" && `${ref.remote}/${ref.shortName}` === remoteCandidate)
      ? remoteCandidate
      : repository.defaultBranch;
  } else {
    baseRef = "HEAD";
  }

  if (options.fresh && repository.remote && baseRef.startsWith(`${repository.remote}/`)) {
    const branch = baseRef.slice(repository.remote.length + 1);
    await fetchRef(repository, repository.remote, `refs/heads/${branch}`, `refs/remotes/${repository.remote}/${branch}`);
  }

  const oid = await resolveOid(repository.topLevel, baseRef);
  if (!oid) fail("ACRE_BASE_NOT_FOUND", `Acre could not resolve the base ${baseRef}.`, ExitCode.notFound, { baseRef });
  return {
    kind: "new-branch",
    displayName: options.branch,
    oid,
    trust: "trusted",
    localBranch: options.branch,
    baseRef,
  };
}

export function storeTarget(target: ResolvedTarget): StoredTarget {
  return {
    kind: target.kind,
    displayName: target.displayName,
    oid: target.oid,
    ...(target.localBranch ? { localBranch: target.localBranch } : {}),
    ...(target.remoteBranch ? { remoteBranch: target.remoteBranch } : {}),
    ...(target.pullRequest ? { pullRequest: target.pullRequest } : {}),
  };
}

function fromStored(target: StoredTarget, trust: "trusted" | "untrusted"): ResolvedTarget {
  return {
    kind: target.kind,
    displayName: target.displayName,
    oid: target.oid,
    trust,
    ...(target.localBranch ? { localBranch: target.localBranch } : {}),
    ...(target.remoteBranch ? { remoteBranch: target.remoteBranch } : {}),
    ...(target.pullRequest ? { pullRequest: target.pullRequest } : {}),
  };
}

function closest(needle: string, candidates: readonly string[]): readonly string[] {
  const lower = needle.toLowerCase();
  return candidates
    .map((candidate) => ({ candidate, score: similarity(lower, candidate.toLowerCase()) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.candidate.localeCompare(b.candidate))
    .slice(0, 5)
    .map((item) => item.candidate);
}

function similarity(needle: string, candidate: string): number {
  if (candidate.includes(needle)) return 100 - candidate.length;
  let matched = 0;
  for (const character of candidate) {
    if (character === needle[matched]) matched += 1;
    if (matched === needle.length) return 50 - candidate.length;
  }
  return 0;
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values)];
}
