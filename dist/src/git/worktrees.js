import path from "node:path";
import { ExitCode, fail } from "../core/errors.js";
import { canonical, expandHome, isInside } from "../utils/paths.js";
import { isAccessibleDirectory, isDirectory } from "../utils/fs.js";
import { readWorktreeMetadata } from "../state/metadata.js";
import { decodeUtf8, runGit } from "./runner.js";
export async function resolveSelector(repositories, selector, allScope = false) {
    let scope = repositories;
    let worktreeSelector = selector;
    if (allScope && isRepositoryScopedSelector(selector)) {
        const colon = selector.indexOf(":");
        const repoSelector = selector.slice(0, colon);
        const matchingRepositories = repositories.filter((repo) => repo.name === repoSelector || repo.id === repoSelector || repo.id.startsWith(repoSelector));
        if (matchingRepositories.length > 0) {
            scope = matchingRepositories;
            worktreeSelector = selector.slice(colon + 1);
        }
    }
    if (worktreeSelector === ".") {
        return {
            matches: scope.flatMap((repository) => repository.currentWorktree ? [{ repository, worktree: repository.currentWorktree }] : []),
            suggestions: [],
        };
    }
    const pathMatches = await resolvePathSelector(scope, worktreeSelector);
    if (pathMatches.length > 0)
        return { matches: pathMatches, suggestions: [] };
    const branchMatches = scope.flatMap((repository) => repository.worktrees
        .filter((worktree) => worktree.branch === worktreeSelector)
        .map((worktree) => ({ repository, worktree })));
    if (branchMatches.length > 0)
        return { matches: branchMatches, suggestions: [] };
    const reviewNumber = parseReviewSelector(worktreeSelector);
    if (reviewNumber !== undefined) {
        const reviewMatches = [];
        for (const repository of scope) {
            for (const worktree of repository.worktrees) {
                const metadata = await readWorktreeMetadata(repository.id, worktree);
                if (metadata?.review?.number === reviewNumber)
                    reviewMatches.push({ repository, worktree });
            }
        }
        if (reviewMatches.length > 0)
            return { matches: reviewMatches, suggestions: [] };
    }
    const basenameMatches = scope.flatMap((repository) => repository.worktrees
        .filter((worktree) => path.basename(worktree.path) === worktreeSelector)
        .map((worktree) => ({ repository, worktree })));
    if (basenameMatches.length > 0)
        return { matches: basenameMatches, suggestions: [] };
    const candidates = scope.flatMap((repository) => repository.worktrees.map((worktree) => worktree.branch ?? path.basename(worktree.path)));
    const needle = worktreeSelector.toLowerCase();
    const suggestions = candidates
        .filter((candidate) => candidate.toLowerCase().includes(needle) || fuzzySubsequence(needle, candidate.toLowerCase()))
        .sort((left, right) => left.localeCompare(right))
        .slice(0, 5);
    return { matches: [], suggestions };
}
export function requireSingleSelector(resolution, selector) {
    if (resolution.matches.length === 1 && resolution.matches[0])
        return resolution.matches[0];
    if (resolution.matches.length === 0) {
        fail("ACRE_WORKTREE_NOT_FOUND", `No worktree is named ${selector}.`, ExitCode.notFound, {
            selector,
            suggestions: resolution.suggestions,
        });
    }
    fail("ACRE_WORKTREE_AMBIGUOUS", `${selector} matches more than one worktree.`, ExitCode.conflict, {
        selector,
        matches: resolution.matches.map((match) => `${match.repository.name}:${match.worktree.branch ?? match.worktree.path}`),
    });
}
export async function requireNavigableWorktree(repository, worktree) {
    if (worktree.health === "missing" || worktree.health === "prunable") {
        fail("ACRE_WORKTREE_MISSING", `${worktree.branch ?? worktree.path} is registered with Git, but its directory is missing.`, ExitCode.git, {
            path: worktree.path,
        });
    }
    if (!(await isDirectory(worktree.path)) || !(await isAccessibleDirectory(worktree.path))) {
        fail("ACRE_WORKTREE_BROKEN", `${worktree.branch ?? worktree.path} is not an accessible worktree.`, ExitCode.git, {
            path: worktree.path,
        });
    }
    const common = await runGit(worktree.path, ["rev-parse", "--path-format=absolute", "--git-common-dir"], {
        optionalLocks: true,
        timeoutMs: 10_000,
    });
    if (common.status !== 0) {
        fail("ACRE_WORKTREE_BROKEN", `${worktree.path} is not a healthy worktree.`, ExitCode.git, {
            path: worktree.path,
            stderr: decodeUtf8(common.stderr).trim(),
        });
    }
    const resolved = await canonical(decodeUtf8(common.stdout).trim());
    const expected = await canonical(repository.commonDir);
    if (resolved !== expected) {
        fail("ACRE_WORKTREE_BROKEN", `${worktree.path} belongs to a different Git repository.`, ExitCode.git, {
            path: worktree.path,
            expected,
            actual: resolved,
        });
    }
}
export async function createWorktreeExistingBranch(repository, destination, branch) {
    const result = await runGit(repository.effectiveDirectory, ["worktree", "add", destination, branch], {
        stdin: "inherit",
        timeoutMs: 120_000,
    });
    return { ok: result.status === 0, stderr: decodeUtf8(result.stderr).trim() };
}
export async function createWorktreeNewBranch(repository, destination, branch, baseOid) {
    const result = await runGit(repository.effectiveDirectory, ["worktree", "add", "-b", branch, destination, baseOid], {
        stdin: "inherit",
        timeoutMs: 120_000,
    });
    return { ok: result.status === 0, stderr: decodeUtf8(result.stderr).trim() };
}
export async function createWorktreeTrackingBranch(repository, destination, branch, remoteRef) {
    const result = await runGit(repository.effectiveDirectory, ["worktree", "add", "--track", "-b", branch, destination, remoteRef], { stdin: "inherit", timeoutMs: 120_000 });
    return { ok: result.status === 0, stderr: decodeUtf8(result.stderr).trim() };
}
export async function createDetachedWorktree(repository, destination, oid) {
    const result = await runGit(repository.effectiveDirectory, ["worktree", "add", "--detach", destination, oid], {
        stdin: "inherit",
        timeoutMs: 120_000,
    });
    return { ok: result.status === 0, stderr: decodeUtf8(result.stderr).trim() };
}
export async function removeWorktree(repository, worktreePath, force) {
    const args = ["worktree", "remove"];
    if (force)
        args.push("--force");
    args.push(worktreePath);
    const result = await runGit(repository.effectiveDirectory, args, { timeoutMs: 120_000 });
    return { ok: result.status === 0, stderr: decodeUtf8(result.stderr).trim() };
}
export async function lockWorktree(repository, worktreePath, reason) {
    const args = ["worktree", "lock"];
    if (reason)
        args.push("--reason", reason);
    args.push(worktreePath);
    const result = await runGit(repository.effectiveDirectory, args, { timeoutMs: 20_000 });
    return { ok: result.status === 0, stderr: decodeUtf8(result.stderr).trim() };
}
export async function unlockWorktree(repository, worktreePath) {
    const result = await runGit(repository.effectiveDirectory, ["worktree", "unlock", worktreePath], { timeoutMs: 20_000 });
    return { ok: result.status === 0, stderr: decodeUtf8(result.stderr).trim() };
}
export async function pruneWorktrees(repository, dryRun) {
    const args = ["worktree", "prune", "--verbose"];
    if (dryRun)
        args.push("--dry-run");
    const result = await runGit(repository.effectiveDirectory, args, { timeoutMs: 30_000 });
    return {
        ok: result.status === 0,
        output: `${decodeUtf8(result.stdout)}${decodeUtf8(result.stderr)}`.trim(),
    };
}
export async function repairWorktrees(repository, paths) {
    const result = await runGit(repository.effectiveDirectory, ["worktree", "repair", ...paths], { timeoutMs: 60_000 });
    return {
        ok: result.status === 0,
        output: `${decodeUtf8(result.stdout)}${decodeUtf8(result.stderr)}`.trim(),
    };
}
async function resolvePathSelector(repositories, selector) {
    const pathLike = path.isAbsolute(selector) || selector.startsWith("./") || selector.startsWith("../") || selector.startsWith("~/");
    if (!pathLike)
        return [];
    const target = await canonical(expandHome(selector));
    return repositories.flatMap((repository) => repository.worktrees
        .filter((worktree) => isInside(worktree.path, target))
        .map((worktree) => ({ repository, worktree })));
}
function isRepositoryScopedSelector(selector) {
    if (!selector.includes(":"))
        return false;
    if (path.isAbsolute(selector) || path.win32.isAbsolute(selector))
        return false;
    return !selector.startsWith("./") && !selector.startsWith("../") && !selector.startsWith("~/");
}
function parseReviewSelector(selector) {
    const match = selector.match(/^(?:#|pr:)?(\d+)$/i);
    if (!match?.[1])
        return undefined;
    return Number.parseInt(match[1], 10);
}
function fuzzySubsequence(needle, haystack) {
    let index = 0;
    for (const character of haystack) {
        if (character === needle[index])
            index += 1;
        if (index === needle.length)
            return true;
    }
    return needle.length > 0 && index === needle.length;
}
//# sourceMappingURL=worktrees.js.map