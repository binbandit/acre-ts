import path from "node:path";
import { stat } from "node:fs/promises";
import { sha256 } from "../utils/hash.js";
import { exists } from "../utils/fs.js";
import { parseStatusPorcelain } from "./porcelain.js";
import { decodeUtf8, runGit } from "./runner.js";
export async function readWorkingTreeStatus(worktreePath) {
    const result = await runGit(worktreePath, ["status", "--porcelain=v1", "-z", "--untracked-files=all"], { optionalLocks: true, timeoutMs: 30_000 });
    if (result.status !== 0)
        return undefined;
    return parseStatusPorcelain(result.stdout);
}
export async function detectOperation(worktreePath) {
    const result = await runGit(worktreePath, ["rev-parse", "--path-format=absolute", "--git-dir"], { optionalLocks: true, timeoutMs: 5_000 });
    if (result.status !== 0)
        return undefined;
    const gitDirectory = decodeUtf8(result.stdout).trim();
    const probes = [
        ["MERGE_HEAD", "merge"],
        ["CHERRY_PICK_HEAD", "cherry-pick"],
        ["REVERT_HEAD", "revert"],
        ["BISECT_LOG", "bisect"],
        ["rebase-merge", "rebase"],
        ["rebase-apply", "rebase"],
    ];
    for (const [relativePath, label] of probes) {
        if (await exists(path.join(gitDirectory, relativePath)))
            return label;
    }
    return undefined;
}
export async function readIgnoredSnapshot(worktreePath) {
    const result = await runGit(worktreePath, ["ls-files", "-z", "--others", "--ignored", "--exclude-standard", "--directory"], { optionalLocks: true, timeoutMs: 30_000 });
    if (result.status !== 0)
        return undefined;
    const entries = decodeUtf8(result.stdout).split("\0").filter(Boolean);
    return { entries, count: entries.length, fingerprint: sha256(result.stdout) };
}
export async function ignoredEntries(worktreePath, limit = 200) {
    const result = await runGit(worktreePath, ["ls-files", "-z", "--others", "--ignored", "--exclude-standard"], { optionalLocks: true, timeoutMs: 30_000 });
    if (result.status !== 0)
        return [];
    return decodeUtf8(result.stdout).split("\0").filter(Boolean).slice(0, limit);
}
export async function summarizeIgnoredEntries(worktreePath, entries) {
    const topLevel = new Map();
    for (const entry of entries) {
        const first = entry.split(/[\\/]/)[0];
        if (first)
            topLevel.set(first, path.join(worktreePath, first));
    }
    const result = [];
    for (const [display, absolute] of [...topLevel.entries()].slice(0, 10)) {
        try {
            const info = await stat(absolute);
            result.push({ path: info.isDirectory() ? `${display}/` : display, bytes: info.isFile() ? info.size : undefined });
        }
        catch {
            result.push({ path: display });
        }
    }
    return result;
}
//# sourceMappingURL=status.js.map