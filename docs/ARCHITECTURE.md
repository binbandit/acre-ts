# Acre Architecture

Acre is intentionally a small layered CLI rather than a framework.

```text
argv
  ↓
strict parser
  ↓
command service
  ↓
plan + safety checks
  ↓
repository lock + revalidation
  ↓
Git/provider process adapters
  ↓
typed result
  ↓
human / JSON / raw / shell-directive renderer
```

## Source layout

```text
src/commands/   One service per public command
src/core/       Parsing, command context, layout, scope, navigation, domain types
src/git/        Git/GitHub process adapters and porcelain parsers
src/shell/      Versioned private navigation protocol and generated shell wrappers
src/state/      Atomic metadata, repository index, locks, sessions, pending operations
src/ui/         Semantic markup, rendering, errors, prompts, picker, delayed progress
src/utils/      Focused filesystem, path, time, hashing, and formatting helpers
```

## Process boundary

Acre never invokes Git through an implicit shell. Every operation is an executable plus an argv array. Read-only Git commands use `GIT_OPTIONAL_LOCKS=0`; provider lookups disable terminal authentication prompts where appropriate.

Human-facing copy is not parsed from Git output. Stable machine formats are used where available:

- `git worktree list --porcelain -z`
- `git status --porcelain=v1 -z`
- NUL-delimited `for-each-ref`/`show` formats
- JSON from `gh pr view`

## Mutation boundary

Commands inspect first and build a typed plan. Before mutation they acquire a repository-scoped lock and rediscover/revalidate:

- worktree registration, path, branch, and HEAD
- working-tree and ignored-content fingerprints
- branch OID
- operation state
- lock state
- live shell presence
- merge containment where applicable

This prevents a confirmation made against stale facts from authorising a different operation.

## Shell navigation

A child process cannot change its parent shell. Shell integration therefore installs a small wrapper around the same `acre` command.

Acre writes a private NUL-delimited file:

```text
acre-directive-v1\0cd\0<absolute-path>\0
```

For removal/refresh of the current worktree it writes:

```text
acre-directive-v1\0resume-after-cd\0<safe-path>\0<token>\0
```

The wrapper validates the version, action, and path, performs `cd`, then resumes the pending operation. The wrapper captures non-zero internal statuses safely even when Bash/Zsh `errexit` is enabled.

## Runtime state

Git is the source of truth. Acre stores only:

- a rebuildable index of previously visited repositories
- optional metadata for review labels and creation history
- per-shell previous/current locations
- short-lived pending operation records
- repository mutation locks

Deleting Acre state does not delete branches or worktrees.

## Rendering

Commands author semantic markup, not ANSI codes. `Renderer` selects one of four contracts:

- human terminal: ANSI colour and attributes
- redirected human output: clean text
- `--plain`: text plus ASCII symbol replacements
- JSON/raw: no markup at all

User-controlled values pass through `escapeMarkup` before interpolation.
