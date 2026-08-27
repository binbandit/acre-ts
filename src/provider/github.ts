import type { PullRequestTarget, Repository } from "../core/types.js";
import { ExitCode, fail } from "../core/errors.js";
import { parseHostedRemote } from "../utils/paths.js";
import { runProcess } from "../git/runner.js";
import { fetchRef } from "../git/operations.js";
import { resolveOid } from "../git/refs.js";

interface GhPullRequest {
  readonly number: number;
  readonly title: string;
  readonly author?: { readonly login?: string; readonly name?: string };
  readonly url: string;
  readonly baseRefName: string;
  readonly headRefName: string;
  readonly headRefOid: string;
  readonly isCrossRepository?: boolean;
  readonly headRepository?: { readonly nameWithOwner?: string };
}

export function parsePullRequestSelector(selector: string): number | undefined {
  const shorthand = selector.match(/^pr:(\d+)$/i);
  if (shorthand) return Number.parseInt(shorthand[1] ?? "", 10);
  const url = selector.match(/\/pull\/(\d+)(?:\/|$)/i);
  if (url) return Number.parseInt(url[1] ?? "", 10);
  return undefined;
}

export async function resolvePullRequest(repository: Repository, selector: string): Promise<PullRequestTarget> {
  const hosted = repository.remoteUrl ? parseHostedRemote(repository.remoteUrl) : undefined;
  if (!hosted || !hosted.host.toLowerCase().includes("github")) {
    fail("ACRE_PR_PROVIDER_UNSUPPORTED", "Pull request targets currently require a GitHub remote.", ExitCode.environment, {
      remoteUrl: repository.remoteUrl,
    });
  }
  const repoSlug = `${hosted.owner}/${hosted.repo}`;
  const result = await runProcess("gh", [
    "pr",
    "view",
    selector,
    "--repo",
    repoSlug,
    "--json",
    "number,title,author,url,baseRefName,headRefName,headRefOid,isCrossRepository,headRepository",
  ], { cwd: repository.topLevel, timeoutMs: 60_000 });
  let parsed: GhPullRequest;
  try {
    parsed = JSON.parse(result.stdout.toString("utf8")) as GhPullRequest;
  } catch (error) {
    fail("ACRE_PR_INVALID_RESPONSE", "GitHub returned an unreadable pull request response.", ExitCode.network, {}, error);
  }
  return {
    number: parsed.number,
    title: parsed.title,
    author: parsed.author?.login ?? parsed.author?.name ?? "unknown",
    url: parsed.url,
    baseRefName: parsed.baseRefName,
    headRefName: parsed.headRefName,
    headOid: parsed.headRefOid,
    repository: parsed.headRepository?.nameWithOwner ?? repoSlug,
    crossRepository: Boolean(parsed.isCrossRepository),
  };
}

export async function ensurePullRequestObject(repository: Repository, pullRequest: PullRequestTarget): Promise<string> {
  if (await resolveOid(repository.topLevel, pullRequest.headOid)) return pullRequest.headOid;
  if (!repository.remote) {
    fail("ACRE_PR_FETCH_UNAVAILABLE", "Acre could not fetch this pull request because the repository has no remote.", ExitCode.network);
  }
  const destination = `refs/acre/pull/${pullRequest.number}`;
  await fetchRef(repository, repository.remote, `refs/pull/${pullRequest.number}/head`, destination);
  return (await resolveOid(repository.topLevel, destination)) ?? pullRequest.headOid;
}
