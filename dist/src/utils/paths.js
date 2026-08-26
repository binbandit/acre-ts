import os from "node:os";
import path from "node:path";
import { realpath } from "node:fs/promises";
import { shortHash } from "./hash.js";
export function expandHome(value) {
    if (value === "~")
        return os.homedir();
    if (value.startsWith(`~${path.sep}`) || value.startsWith("~/")) {
        return path.join(os.homedir(), value.slice(2));
    }
    return value;
}
export async function canonical(target) {
    const absolute = path.resolve(expandHome(target));
    try {
        return await realpath(absolute);
    }
    catch {
        const parent = path.dirname(absolute);
        const leaf = path.basename(absolute);
        try {
            return path.join(await realpath(parent), leaf);
        }
        catch {
            return absolute;
        }
    }
}
export function isInside(parent, child) {
    const relative = path.relative(path.resolve(parent), path.resolve(child));
    return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}
export function displayPath(target) {
    const home = os.homedir();
    if (target === home)
        return "~";
    if (isInside(home, target))
        return `~${path.sep}${path.relative(home, target)}`;
    return target;
}
export function branchSlug(branch, existingLeaves = new Set()) {
    const normalized = branch.normalize("NFC");
    let slug = normalized
        .replace(/[\\/]/g, "-")
        .replace(/[\u0000-\u001f<>:"|?*]/g, "-")
        .replace(/-+/g, "-")
        .replace(/^[. -]+|[. -]+$/g, "");
    if (!slug)
        slug = "worktree";
    if ([...slug].length > 80)
        slug = [...slug].slice(0, 80).join("");
    if (process.platform === "win32")
        slug = slug.replace(/[. ]+$/g, "");
    if (existingLeaves.has(slug))
        slug = `${slug}--${shortHash(branch, 6)}`;
    return slug;
}
export function parseHostedRemote(remoteUrl) {
    const sanitized = remoteUrl.trim().replace(/\.git\/?$/, "").replace(/\/$/, "");
    const scp = sanitized.match(/^(?:[^@]+@)?([^:]+):(.+)$/);
    if (scp && !sanitized.includes("://")) {
        const host = scp[1];
        const segments = scp[2]?.split("/").filter(Boolean) ?? [];
        if (host && segments.length >= 2) {
            return {
                host: sanitizeSegment(host),
                owner: segments.slice(0, -1).map(sanitizeSegment).join("/"),
                repo: sanitizeSegment(segments.at(-1) ?? "repo"),
            };
        }
    }
    try {
        const url = new URL(sanitized);
        const segments = url.pathname.split("/").filter(Boolean);
        if (segments.length < 2)
            return undefined;
        return {
            host: sanitizeSegment(url.hostname),
            owner: segments.slice(0, -1).map(sanitizeSegment).join("/"),
            repo: sanitizeSegment(segments.at(-1) ?? "repo"),
        };
    }
    catch {
        return undefined;
    }
}
export function redactRemoteUrl(remoteUrl) {
    try {
        const url = new URL(remoteUrl);
        url.username = "";
        url.password = "";
        return url.toString();
    }
    catch {
        return remoteUrl.replace(/^(https?:\/\/)[^/@]+@/, "$1");
    }
}
function sanitizeSegment(value) {
    return value.replace(/[^A-Za-z0-9._-]/g, "-").replace(/-+/g, "-");
}
//# sourceMappingURL=paths.js.map