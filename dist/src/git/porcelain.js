import { sha256 } from "../utils/hash.js";
export function parseWorktreePorcelain(buffer) {
    const tokens = buffer.toString("utf8").split("\0");
    const records = [];
    let current;
    const commit = () => {
        if (!current?.path)
            return;
        records.push(current);
        current = undefined;
    };
    for (const token of tokens) {
        if (!token)
            continue;
        if (token.startsWith("worktree ")) {
            commit();
            current = {
                path: token.slice("worktree ".length),
                bare: false,
                detached: false,
                locked: false,
                prunable: false,
            };
            continue;
        }
        if (!current)
            continue;
        if (token.startsWith("HEAD "))
            current.head = token.slice(5);
        else if (token.startsWith("branch "))
            current.branchRef = token.slice(7);
        else if (token === "bare")
            current.bare = true;
        else if (token === "detached")
            current.detached = true;
        else if (token === "locked")
            current.locked = true;
        else if (token.startsWith("locked ")) {
            current.locked = true;
            current.lockReason = token.slice(7);
        }
        else if (token === "prunable")
            current.prunable = true;
        else if (token.startsWith("prunable ")) {
            current.prunable = true;
            current.pruneReason = token.slice(9);
        }
    }
    commit();
    return records.map((record, index) => ({
        path: record.path ?? "",
        head: record.head ?? "",
        branchRef: record.branchRef,
        branch: record.branchRef?.replace(/^refs\/heads\//, ""),
        detached: record.detached || (!record.branchRef && !record.bare),
        bare: record.bare,
        locked: record.locked,
        lockReason: record.lockReason,
        prunable: record.prunable,
        pruneReason: record.pruneReason,
        isMain: index === 0,
    }));
}
export function parseStatusPorcelain(buffer) {
    const tokens = buffer.toString("utf8").split("\0");
    const entries = [];
    let staged = 0;
    let modified = 0;
    let untracked = 0;
    let conflicted = 0;
    for (let index = 0; index < tokens.length; index += 1) {
        const token = tokens[index];
        if (!token || token.length < 3)
            continue;
        const x = token[0] ?? " ";
        const y = token[1] ?? " ";
        const filePath = token.slice(3);
        if (x === "?" && y === "?") {
            untracked += 1;
            entries.push({ index: x, worktree: y, path: filePath, kind: "untracked" });
            continue;
        }
        if (x === "!" && y === "!") {
            entries.push({ index: x, worktree: y, path: filePath, kind: "ignored" });
            continue;
        }
        const conflict = isConflict(x, y);
        if (conflict)
            conflicted += 1;
        if (x !== " " && x !== "?")
            staged += 1;
        if (y !== " ")
            modified += 1;
        let originalPath;
        if (x === "R" || x === "C") {
            originalPath = tokens[index + 1] || undefined;
            index += 1;
        }
        entries.push({
            index: x,
            worktree: y,
            path: filePath,
            originalPath,
            kind: "changed",
        });
    }
    return {
        staged,
        modified,
        untracked,
        conflicted,
        isDirty: staged + modified + untracked + conflicted > 0,
        entries,
        fingerprint: sha256(buffer),
    };
}
function isConflict(x, y) {
    return ["DD", "AU", "UD", "UA", "DU", "AA", "UU"].includes(`${x}${y}`);
}
//# sourceMappingURL=porcelain.js.map