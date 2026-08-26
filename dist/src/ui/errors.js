import { escapeMarkup } from "./markup.js";
export function renderError(renderer, error, json) {
    if (json) {
        renderer.json({
            ok: false,
            error: {
                code: error.code,
                message: error.message,
                details: error.details,
            },
        }, true);
        return;
    }
    renderer.error(formatError(error));
}
function formatError(error) {
    const details = error.details;
    switch (error.code) {
        case "ACRE_NOT_REPOSITORY":
            return `<bold><red>Not inside a Git repository</red></bold>

Run Acre from a worktree, use <blue>acre -C &lt;path&gt;</blue>, or use <blue>acre --all</blue> for the global overview.`;
        case "ACRE_DIRECTORY_MISSING":
            return `<bold><red>Cannot use ${value(details.path)}</red></bold>

The directory does not exist.`;
        case "ACRE_DIRECTORY_UNREADABLE":
            return `<bold><red>Cannot use ${value(details.path)}</red></bold>

Acre does not have permission to read this directory.`;
        case "ACRE_SELECTOR_REQUIRED":
            return `<bold><red>A worktree is required</red></bold>

Pass an exact branch or path. Interactive selection is unavailable because this command is not attached to a terminal.`;
        case "ACRE_WORKTREE_NOT_FOUND": {
            const suggestions = Array.isArray(details.suggestions) ? details.suggestions.map(String) : [];
            const block = suggestions.length
                ? `\n\nClosest worktrees:\n${suggestions.map((item) => `  <blue>${escapeMarkup(item)}</blue>`).join("\n")}`
                : "";
            return `<bold><red>No worktree is named ${value(details.selector)}</red></bold>${block}`;
        }
        case "ACRE_WORKTREE_AMBIGUOUS": {
            const matches = Array.isArray(details.matches) ? details.matches.map(String) : [];
            return `<bold><red>${value(details.selector)} matches more than one worktree</red></bold>

${matches.map((item) => `  <blue>${escapeMarkup(item)}</blue>`).join("\n")}

Use an exact branch name or absolute path.`;
        }
        case "ACRE_WORKTREE_MISSING":
            return `<bold><red>This worktree is registered with Git, but its directory is missing</red></bold>

  <dim>${value(details.path)}</dim>

Nothing was changed.
Run <blue>acre doctor</blue> to inspect the registration.`;
        case "ACRE_WORKTREE_BROKEN":
            return `<bold><red>This is not a healthy worktree</red></bold>

  <dim>${value(details.path)}</dim>

Nothing was changed.
Run <blue>acre doctor</blue> for repair options.`;
        case "ACRE_OPERATION_BUSY":
            return `<bold><yellow>Another Acre operation is changing this repository</yellow></bold>

  ${value(details.command)}
  <dim>pid ${value(details.pid)} · started ${value(details.startedAt)}</dim>

Try again after it finishes.`;
        case "ACRE_DIRTY_WORKTREE":
            return `<bold><red>${value(details.name)} has work that only exists here</red></bold>

${list(details.changes)}

Nothing was removed.
Review it with <blue>acre show ${value(details.name)}</blue>, or explicitly use <blue>--discard</blue>.`;
        case "ACRE_WORKTREE_LOCKED":
            return `<bold><red>${value(details.name)} is locked</red></bold>

${value(details.reason)}

Nothing was changed.
Use <blue>--unlock</blue> only when the lock is no longer needed.`;
        case "ACRE_OPERATION_IN_PROGRESS":
            return `<bold><red>${value(details.name)} has a ${value(details.operation)} in progress</red></bold>

Finish or abort it with Git before removing the worktree.
Nothing was changed.`;
        case "ACRE_MAIN_WORKTREE":
            return `<bold><red>Acre will not remove the main worktree</red></bold>

  <dim>${value(details.path)}</dim>

Remove linked worktrees instead.`;
        case "ACRE_SHELL_REQUIRED":
            return `<bold><red>Shell integration is required</red></bold>

${escapeMarkup(error.message)}

Install it with <blue>acre setup</blue>.`;
        case "ACRE_GH_MISSING":
            return `<bold><red>GitHub CLI is required for pull-request reviews</red></bold>

Install <blue>gh</blue>, authenticate it, then run this command again.`;
        case "ACRE_GH_AUTH":
            return `<bold><red>GitHub CLI is not authenticated</red></bold>

${escapeMarkup(error.message)}

Run <blue>gh auth login</blue> and try again.`;
        case "ACRE_INTERRUPTED":
            return `<bold><yellow>Interrupted</yellow></bold>

${escapeMarkup(error.message)}`;
        default:
            return `<bold><red>${escapeMarkup(error.message)}</red></bold>${genericDetails(details)}`;
    }
}
function value(input) {
    if (input === undefined || input === null)
        return "";
    return escapeMarkup(String(input));
}
function list(input) {
    if (!Array.isArray(input))
        return "";
    return input.map((item) => `  ${escapeMarkup(String(item))}`).join("\n");
}
function genericDetails(details) {
    const stderr = typeof details.stderr === "string" ? details.stderr : undefined;
    if (!stderr)
        return "";
    return `\n\n  ${escapeMarkup(stderr).replaceAll("\n", "\n  ")}\n\nNothing else was changed.`;
}
//# sourceMappingURL=errors.js.map