import os from "node:os";
import path from "node:path";
import { realpath } from "node:fs/promises";
import { shortHash } from "./hash.js";

export function expandHome(value: string): string {
  if (value === "~") return os.homedir();
  if (value.startsWith("~/") || value.startsWith(`~${path.sep}`)) {
    return path.join(os.homedir(), value.slice(2));
  }
  return value;
}

export function displayPath(value: string): string {
  const home = os.homedir();
  const absolute = path.resolve(value);
  if (absolute === home) return "~";
  if (isInside(home, absolute)) return `~${path.sep}${path.relative(home, absolute)}`;
  return absolute;
}

export async function canonical(value: string): Promise<string> {
  const absolute = path.resolve(expandHome(value));
  try {
    return await realpath(absolute);
  } catch {
    try {
      return path.join(await realpath(path.dirname(absolute)), path.basename(absolute));
    } catch {
      return absolute;
    }
  }
}

export function isInside(parent: string, child: string): boolean {
  const relative = path.relative(path.resolve(parent), path.resolve(child));
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

export function branchSlug(branch: string): string {
  let slug = branch
    .normalize("NFC")
    .replace(/[\\/]/g, "-")
    .replace(/[\u0000-\u001f<>:"|?*]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[. -]+|[. -]+$/g, "");
  if (!slug) slug = "workspace";
  if ([...slug].length > 72) slug = `${[...slug].slice(0, 62).join("")}--${shortHash(branch, 8)}`;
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

export function parseHostedRemote(remoteUrl: string): HostedRemote | undefined {
  const sanitized = remoteUrl.trim().replace(/\.git\/?$/, "").replace(/\/$/, "");
  const scp = sanitized.match(/^(?:[^@]+@)?([^:]+):(.+)$/);
  if (scp && !sanitized.includes("://")) {
    const host = scp[1];
    const parts = (scp[2] ?? "").split("/").filter(Boolean);
    if (host && parts.length >= 2) {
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
