import type { GitRef } from "../core/types.js";
import { decode, runGit } from "./runner.js";

export async function listRefs(cwd: string): Promise<readonly GitRef[]> {
  // NUL-separated, because refs can contain almost anything else.
  const format = "%(refname)%00%(objectname)%00%(upstream)%00";
  const result = await runGit(["for-each-ref", `--format=${format}`, "refs/heads", "refs/remotes"], { cwd });
  return parseRefs(result.stdout);
}

export function parseRefs(buffer: Buffer): readonly GitRef[] {
  const values = buffer.toString("utf8").split("\0");
  const refs: GitRef[] = [];
  // Three fields per ref, so walk in threes and ignore a ragged tail.
  for (let index = 0; index + 2 < values.length; index += 3) {
    // for-each-ref puts a newline between records, which lands at the front of the next field.
    const fullName = (values[index] ?? "").replace(/^\r?\n+/, "");
    const oid = values[index + 1] ?? "";
    const upstream = (values[index + 2] ?? "").replace(/\r?\n+$/, "");
    if (!fullName || !oid) continue;
    // refs/remotes/origin/HEAD is a pointer, not a branch anyone can check out.
    if (fullName.endsWith("/HEAD")) continue;
    if (fullName.startsWith("refs/heads/")) {
      refs.push({
        fullName,
        shortName: fullName.slice("refs/heads/".length),
        oid,
        kind: "local",
        ...(upstream ? { upstream: upstream.replace(/^refs\/remotes\//, "") } : {}),
      });
    } else if (fullName.startsWith("refs/remotes/")) {
      const short = fullName.slice("refs/remotes/".length);
      // Split remote from branch at the first slash. Branch names can contain more.
      const slash = short.indexOf("/");
      if (slash <= 0) continue;
      refs.push({ fullName, shortName: short.slice(slash + 1), oid, kind: "remote", remote: short.slice(0, slash) });
    }
  }
  return refs;
}

// Ask git rather than guessing at the rules, which are stranger than you'd expect.
export async function validateBranchName(cwd: string, branch: string): Promise<boolean> {
  const result = await runGit(["check-ref-format", "--branch", branch], { cwd, acceptedStatuses: [0, 1, 128] });
  return result.status === 0;
}

// ^{commit} so a tag resolves to what it points at, not the tag object.
export async function resolveOid(cwd: string, ref: string): Promise<string | undefined> {
  const result = await runGit(["rev-parse", "--verify", `${ref}^{commit}`], { cwd, acceptedStatuses: [0, 128] });
  return result.status === 0 ? decode(result) : undefined;
}

// Four escalating guesses, cheapest first, and undefined if none of them land.
export async function defaultBranch(cwd: string, remote = "origin"): Promise<string | undefined> {
  const symbolic = await runGit(["symbolic-ref", "--quiet", "--short", `refs/remotes/${remote}/HEAD`], {
    cwd,
    acceptedStatuses: [0, 1, 128],
  });
  if (symbolic.status === 0) return decode(symbolic).replace(`${remote}/`, "");
  const configured = await runGit(["config", "--get", "init.defaultBranch"], { cwd, acceptedStatuses: [0, 1] });
  if (configured.status === 0) return decode(configured);
  const refs = await listRefs(cwd);
  // Nothing configured, so fall back to the names people actually use.
  for (const candidate of ["main", "master", "trunk", "develop"]) {
    if (refs.some((ref) => ref.kind === "local" && ref.shortName === candidate)) return candidate;
    if (refs.some((ref) => ref.kind === "remote" && ref.remote === remote && ref.shortName === candidate)) return candidate;
  }
  return undefined;
}
