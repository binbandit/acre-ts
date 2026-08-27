import os from "node:os";
import path from "node:path";
import { realpath } from "node:fs/promises";
import { shortHash } from "./hash.js";

// Only a leading ~ that's a whole segment. "~snapshots" is a real directory name.
export function expandHome(value: string): string {
  if (value === "~") return os.homedir();
  if (value.startsWith("~/") || value.startsWith(`~${path.sep}`)) {
    return path.join(os.homedir(), value.slice(2));
  }
  return value;
}

// For printing only. Never feed the result back in as a path.
export function displayPath(value: string): string {
  const home = os.homedir();
  const absolute = path.resolve(value);
  if (absolute === home) return "~";
  if (isInside(home, absolute)) return `~${path.sep}${path.relative(home, absolute)}`;
  return absolute;
}

// realpath resolves symlinks, which matters because we compare these paths for equality.
export async function canonical(value: string): Promise<string> {
  const absolute = path.resolve(expandHome(value));
  try {
    return await realpath(absolute);
  } catch {
    try {
      // Target doesn't exist yet, so resolve the parent and re-attach the name.
      return path.join(await realpath(path.dirname(absolute)), path.basename(absolute));
    } catch {
      // Neither exists. The absolute form is the best we can do.
      return absolute;
    }
  }
}

// Empty relative means they're the same path, which counts as inside.
export function isInside(parent: string, child: string): boolean {
  const relative = path.relative(path.resolve(parent), path.resolve(child));
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

// Branch names allow far more than filesystems do, so everything gets sanitised through here.
export function branchSlug(branch: string): string {
  let slug = branch
    // Normalise first, or the same name composed two ways produces two different directories.
    .normalize("NFC")
    .replace(/[\\/]/g, "-")
    .replace(/[\u0000-\u001f<>:"|?*]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[. -]+|[. -]+$/g, "");
  // A branch of nothing but separators sanitises down to empty.
  if (!slug) slug = "workspace";
  // Truncate with a hash, so two long branches sharing a prefix don't collide.
  if ([...slug].length > 72) slug = `${[...slug].slice(0, 62).join("")}--${shortHash(branch, 8)}`;
  // Windows silently drops trailing dots and spaces, which breaks round-tripping the path.
  if (process.platform === "win32") slug = slug.replace(/[. ]+$/g, "");
  return slug;
}

export function repositorySlug(name: string, id: string): string {
  const safe = branchSlug(name).slice(0, 48) || "repository";
  return `${safe}-${id.slice(0, 8)}`;
}

export interface HostedRemote {
  readonly host: string;
  readonly owner: string;
  readonly repo: string;
}

// Best-effort. Undefined just means we can't offer provider features for this remote.
export function parseHostedRemote(remoteUrl: string): HostedRemote | undefined {
  // Strip .git and trailing slashes, so both spellings of a remote parse the same.
  const sanitized = remoteUrl.trim().replace(/\.git\/?$/, "").replace(/\/$/, "");
  const scp = sanitized.match(/^(?:[^@]+@)?([^:]+):(.+)$/);
  // git@host:owner/repo has no scheme, so URL() won't take it. Match that shape by hand.
  if (scp && !sanitized.includes("://")) {
    const host = scp[1];
    const parts = (scp[2] ?? "").split("/").filter(Boolean);
    if (host && parts.length >= 2) {
      // Owner can be nested (GitLab groups), so it's everything but the last segment.
      return { host, owner: parts.slice(0, -1).join("/"), repo: parts.at(-1) ?? "repo" };
    }
  }

  try {
    const url = new URL(sanitized);
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts.length < 2) return undefined;
    return { host: url.hostname, owner: parts.slice(0, -1).join("/"), repo: parts.at(-1) ?? "repo" };
  } catch {
    return undefined;
  }
}
