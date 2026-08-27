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

// Turns whatever the user typed into something concrete. Ordered most specific to most guessed,
// and every branch either returns a target or fails with suggestions.
export async function resolveExistingTarget(
  repository: Repository,
  state: RepositoryState,
  options: ResolveExistingOptions,
): Promise<ResolvedTarget> {
  const typed = parseTypedSelector(options.selector);
  const selector = typed.value;
  // Only sniff for a PR when the selector wasn't explicitly typed as something else.
  const prNumber = typed.kind === "auto" ? parsePullRequestSelector(selector) : undefined;
  if (prNumber !== undefined) {
    // Already open, so reuse it rather than paying for a gh round trip to learn the same thing.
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
      // This one flag is what keeps fork code away from your .env and out of the warm pool.
      trust: pullRequest.crossRepository ? "untrusted" : "trusted",
      pullRequest: { ...pullRequest, headOid: oid },
    };
  }

  // An existing checkout wins over a branch of the same name. It's where the user's work already is.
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
  // Local branches next. "remote:" is how you say you meant the remote one instead.
  const local = typed.kind === "remote"
    ? undefined
    : refs.find((ref) => ref.kind === "local" && ref.shortName === selector);
  if (local) {
    return { kind: "local-branch", displayName: local.shortName, oid: local.oid, trust: "trusted", localBranch: local.shortName };
  }

  // A fully qualified "origin/main" is unambiguous, so it skips the search below entirely.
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
  // The same branch on two remotes. Guessing would be worse than asking.
  if (remoteMatches.length > 1) {
    fail(
      "ACRE_TARGET_AMBIGUOUS",
      `${selector} exists on more than one remote.`,
      ExitCode.conflict,
      { matches: remoteMatches.map((ref) => `${ref.remote}/${ref.shortName}`) },
    );
  }

  // Nothing matched, so gather everything nameable and offer the closest few.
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

// "branch:foo" disambiguates when a branch, a remote and a directory all share a name.
function parseTypedSelector(selector: string): TypedSelector {
  // /s so a selector containing a newline still parses. Branch names are permissive.
  const match = selector.match(/^(branch|remote|worktree):(.*)$/s);
  if (!match) return { kind: "auto", value: selector };
  const kind = match[1] as TypedSelector["kind"];
  const value = match[2] ?? "";
  if (!value) fail("ACRE_TARGET_INVALID", `${kind}: requires a value.`, ExitCode.usage, { selector });
  return { kind, value };
}

// `acre new`. Validate the name, refuse to clobber, then work out what to branch from.
export async function resolveNewTarget(repository: Repository, options: ResolveNewOptions): Promise<ResolvedTarget> {
  if (!(await validateBranchName(repository.topLevel, options.branch))) {
    fail("ACRE_INVALID_BRANCH", `${options.branch} is not a valid Git branch name.`, ExitCode.usage, { branch: options.branch });
  }
  const refs = await listRefs(repository.topLevel);
  if (repository.worktrees.some((worktree) => worktree.branch === options.branch) || refs.some((ref) => ref.kind === "local" && ref.shortName === options.branch)) {
    fail("ACRE_BRANCH_EXISTS", `${options.branch} already exists.`, ExitCode.conflict, { branch: options.branch });
  }

  // --from wins, then "." for wherever you are, then the remote's default branch, then local, then HEAD.
  let baseRef: string;
  // Explicitly branch from here, rather than from the default branch.
  if (options.from === ".") {
    baseRef = repository.currentWorktree?.head ?? "HEAD";
  } else if (options.from) {
    baseRef = options.from;
  } else if (repository.defaultBranch) {
    const remoteCandidate = repository.remote ? `${repository.remote}/${repository.defaultBranch}` : undefined;
    baseRef = remoteCandidate && refs.some((ref) => ref.kind === "remote" && `${ref.remote}/${ref.shortName}` === remoteCandidate)
      // Prefer origin/main over local main: the remote is likely to be the more current of the two.
      ? remoteCandidate
      : repository.defaultBranch;
  } else {
    baseRef = "HEAD";
  }

  // --fresh means fetch first, so we branch from what the remote has now rather than the last fetch.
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

// Suggestions for a typo'd selector. Five is enough to be useful without becoming a wall of text.
function closest(needle: string, candidates: readonly string[]): readonly string[] {
  const lower = needle.toLowerCase();
  return candidates
    .map((candidate) => ({ candidate, score: similarity(lower, candidate.toLowerCase()) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.candidate.localeCompare(b.candidate))
    .slice(0, 5)
    .map((item) => item.candidate);
}

// Substring beats scattered letters, and shorter beats longer, so the tightest match sorts first.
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
