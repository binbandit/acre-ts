import type { Repository, ReviewMetadata } from "../core/types.js";
import { decodeUtf8, runGh, runProcess } from "./runner.js";

export async function ghVersion(): Promise<string | undefined> {
  try {
    const result = await runProcess("gh", ["--version"], { timeoutMs: 5_000 });
    if (result.status !== 0) return undefined;
    return decodeUtf8(result.stdout).split(/\r?\n/)[0]?.trim();
  } catch {
    return undefined;
  }
}

export async function ghAuthStatus(repository: Repository): Promise<{ ok: boolean; reason?: string }> {
  try {
    const args = ["auth", "status"];
    const host = repository.primaryRemoteUrl ? hostFromRemote(repository.primaryRemoteUrl) : undefined;
    if (host) args.push("--hostname", host);
    const result = await runGh(repository.effectiveDirectory, args, { timeoutMs: 15_000, terminalPrompt: false });
    return { ok: result.status === 0, reason: result.status === 0 ? undefined : decodeUtf8(result.stderr).trim() };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }
}

export async function viewPullRequest(
  repository: Repository,
  selector: string,
): Promise<{ ok: true; value: ReviewMetadata } | { ok: false; reason: string }> {
  const result = await runGh(
    repository.effectiveDirectory,
    [
      "pr",
      "view",
      selector,
      "--json",
      "number,title,author,state,baseRefName,headRefName,headRefOid,url,headRepository",
    ],
    { timeoutMs: 30_000, terminalPrompt: false },
  ).catch((error: unknown) => undefined);

  if (!result) return { ok: false, reason: "The GitHub CLI could not be started." };
  if (result.status !== 0) return { ok: false, reason: decodeUtf8(result.stderr).trim() || "Pull request query failed." };

  try {
    const raw = JSON.parse(decodeUtf8(result.stdout)) as Record<string, unknown>;
    const author = raw.author as Record<string, unknown> | undefined;
    const headRepository = raw.headRepository as Record<string, unknown> | undefined;
    return {
      ok: true,
      value: {
        number: Number(raw.number),
        title: String(raw.title ?? ""),
        author: String(author?.login ?? author?.name ?? "unknown"),
        state: String(raw.state ?? "OPEN"),
        baseRefName: String(raw.baseRefName ?? ""),
        headRefName: String(raw.headRefName ?? ""),
        headOid: String(raw.headRefOid ?? ""),
        url: String(raw.url ?? ""),
        repository: String(headRepository?.nameWithOwner ?? ""),
      },
    };
  } catch (error) {
    return { ok: false, reason: `Could not parse GitHub CLI output: ${error instanceof Error ? error.message : String(error)}` };
  }
}

function hostFromRemote(remote: string): string | undefined {
  const scp = remote.match(/^(?:[^@]+@)?([^:]+):/);
  if (scp?.[1] && !remote.includes("://")) return scp[1];
  try {
    return new URL(remote).hostname;
  } catch {
    return undefined;
  }
}

export async function checkoutPullRequestWorktree(
  repository: Repository,
  selector: string,
  destination: string,
): Promise<{ ok: boolean; stderr: string }> {
  const result = await runGh(
    repository.effectiveDirectory,
    ["pr", "checkout", selector, "--detach", "--worktree", destination],
    { stdin: "inherit", timeoutMs: 180_000 },
  ).catch((error: unknown) => undefined);
  if (!result) return { ok: false, stderr: "The GitHub CLI could not be started." };
  return {
    ok: result.status === 0,
    stderr: decodeUtf8(result.stderr).trim() || decodeUtf8(result.stdout).trim(),
  };
}
