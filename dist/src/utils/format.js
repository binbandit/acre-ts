import path from "node:path";
export function plural(count, singular, pluralForm = `${singular}s`) {
    return `${count} ${count === 1 ? singular : pluralForm}`;
}
export function changeSummary(status) {
    const total = status.staged + status.modified + status.untracked + status.conflicted;
    if (total === 0)
        return "clean";
    return plural(total, "change");
}
export function detailedChangeSummary(status) {
    const lines = [];
    if (status.staged)
        lines.push(plural(status.staged, "staged change"));
    if (status.modified)
        lines.push(plural(status.modified, "modified file"));
    if (status.untracked)
        lines.push(plural(status.untracked, "untracked file"));
    if (status.conflicted)
        lines.push(plural(status.conflicted, "conflicted file"));
    return lines;
}
export function displayName(worktree) {
    if (worktree.branch)
        return worktree.branch;
    if (worktree.bare)
        return "bare repository";
    return `detached @ ${worktree.head.slice(0, 8)}`;
}
export function relativeNavigationDisplay(worktree, target) {
    const relative = path.relative(worktree.path, target);
    return relative ? `${displayName(worktree)}/${relative}` : displayName(worktree);
}
export function formatBytes(bytes) {
    const units = ["B", "KB", "MB", "GB", "TB"];
    let value = bytes;
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) {
        value /= 1024;
        unit += 1;
    }
    const precision = value >= 10 || unit === 0 ? 0 : 1;
    return `${value.toFixed(precision)} ${units[unit]}`;
}
//# sourceMappingURL=format.js.map