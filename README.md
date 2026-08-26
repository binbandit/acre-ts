# Acre

> **Git worktrees, finished.**

Acre is a worktree-first CLI for developers who want parallel branches without directory hunting, stash juggling, or unsafe cleanup.

It is deliberately not an agent orchestrator, terminal multiplexer, Git replacement, or environment framework. It creates, finds, explains, navigates, reviews, and safely removes Git worktrees.

```console
$ acre

commsee
compared with origin/main

  here  feature/refund-receipts       2 changes       3 ahead
        hotfix/session-cookie         clean
        main                          clean
        renovate/typescript           clean            merged

4 worktrees · 1 ready to clean

$ acre go hotfix/session-cookie
→ hotfix/session-cookie/apps/web/domains/payments

$ acre back
→ feature/refund-receipts/apps/web/domains/payments
```

## Product rules

Acre has a few deliberately strict rules:

- Branch names are used exactly as supplied. Acre never invents `feature/`, `fix/`, or another prefix.
- `new` does not push. Network access happens only when explicitly requested with `--fresh` or through `review`.
- `go` and `back` only navigate. They never fetch, pull, push, reset, switch, or stash.
- Worktree removal and branch deletion are separate decisions.
- Destructive operations are planned, confirmed, locked, and revalidated immediately before mutation.
- Existing worktrees created by Git, an IDE, or another tool are first-class; no adoption ceremony is required.
- Git remains authoritative. Acre's state is disposable metadata, navigation history, and recovery coordination.

## Requirements

- Node.js 22 or newer
- Git 2.36 or newer
- pnpm 11 for development
- TypeScript 7.0.2 (pinned by the project)
- GitHub CLI (`gh`) only for `acre review`

## Install from source

```bash
corepack enable
pnpm install
pnpm build
pnpm link --global
acre setup
```

`acre setup` adds one managed block to the detected shell startup file. Bash, Zsh, Fish, and PowerShell are supported.

Without shell integration, Acre stays honest: it prints the target path and a copyable `cd` command instead of pretending a child process can move its parent shell.

## Daily commands

```text
acre                                      Show the current repository
acre --all                                Show known repositories
acre new <branch>                         Create a worktree from the comparison base
acre new <branch> --from <ref>            Create from an explicit ref
acre new <branch> --from .                Create from the current worktree HEAD
acre new <branch> --fresh                 Fetch the exact remote base first
acre new <branch> --stay                  Create without navigating
acre go [worktree]                        Navigate, or choose interactively
acre back                                 Return to the previous exact directory
acre show [worktree]                      Inspect status and history
acre path [worktree]                      Print only an absolute path
acre in <worktree> -- <program> [args...] Run directly inside a worktree
acre remove [worktree]                    Remove a worktree and keep its branch
acre remove --delete-branch               Delete only when merge containment is proven
acre remove --discard                     Explicitly discard uncommitted work
acre clean                                Remove worktrees proven fully merged
acre review <number-or-url>               Create a detached PR review worktree
acre doctor [--repair]                    Diagnose and conservatively repair
```

Run `acre help <command>` for command-specific help.

## Creation semantics

The default comparison base is resolved in this order:

1. `git config acre.base`
2. the primary remote's symbolic default branch
3. a conventional local default branch, preferring its upstream
4. the only local branch, if exactly one exists

This usually yields `origin/main`. To branch from current work, say so explicitly:

```bash
acre new feature/refund-ui --from .
```

If a same-named remote branch exists on exactly one remote, Acre creates a local tracking branch. Existing local branches are reopened without reset or rebase.

## Navigation UX

Acre preserves the directory relative to the current worktree:

```text
~/code/app/apps/web/domains/payments
        ↓ acre go feature/refunds
~/.acre/.../feature-refunds/apps/web/domains/payments
```

If the equivalent directory does not exist in the target, Acre opens the worktree root and says why. Navigation history is stored per shell, so two terminals do not overwrite each other's `acre back` destination.

## Safety model

Acre refuses cleanup when it cannot prove safety. It checks:

- dirty, staged, untracked, conflicted, and ignored content
- in-progress Git operations
- Git worktree locks
- other Acre-integrated shells using the worktree
- branch-tip containment in the comparison base
- worktree and branch identity again after confirmation
- exact status fingerprints again under a repository lock

There is intentionally no universal `--force`. Each risk has a narrow override:

```text
--discard         Allow removal of dirty/untracked work
--unlock          Remove a Git worktree lock first
--delete-branch   Delete only when containment is proven
--discard-branch  Explicitly discard unique branch history
```

Removing the worktree containing the current shell uses a two-phase handoff: the shell moves to a verified safe destination, then Acre resumes and revalidates the pending removal.

## Machine interfaces

Most commands support `--json`. Successful JSON is the only content written to stdout; failed JSON is the only content written to stderr.

```bash
acre new agent/refactor-auth --json
acre show feature/refunds --json
acre clean --dry-run --json
```

Raw commands remain intentionally unwrapped:

- `acre path` prints one path
- `acre in` preserves child stdout, stderr, and exit status
- `acre shell init` prints shell source
- `acre completion` prints completion source

## Output presentation

Human copy is authored with a tiny semantic markup language such as:

```text
<bold><green>Created</green></bold> <blue>feature/refunds</blue>
```

The renderer converts those tags to ANSI only for a terminal, strips them for redirected output, and converts decorative symbols when `--plain` is used. User-controlled values are escaped before rendering.

## State locations

Acre follows XDG locations where available:

```text
~/.acre/                              Managed worktree layout
$XDG_STATE_HOME/acre/                 Repository index and metadata
$XDG_RUNTIME_DIR/acre/                Locks, shell sessions, pending handoffs
```

All state writes are atomic. Repository mutation locks contain an ownership token, PID, command, and start time. A process releases only the lock it created.

## Development

```bash
corepack enable
pnpm install
pnpm typecheck
pnpm test
pnpm check
```

The project is written in strict TypeScript 7 and has zero runtime npm dependencies. Git and GitHub CLI processes are always invoked with argv arrays; Acre never assembles commands for an implicit shell.

The test suite covers parsing, NUL-delimited Git porcelain, semantic rendering, path layout, exclusive locks, complete worktree lifecycle, shell navigation, strict-shell handoffs, cleanup proof, ignored content, lock overrides, stale registration repair, setup idempotency, machine output, and provider-backed PR review.

## Design and implementation references

The detailed product work that preceded the implementation is retained under [`docs/`](docs/README.md):

- complete command flow specification
- pseudocode for every command and variant
- Git primitive catalogue
- positive output gallery
- JSON and raw-output contracts
- semantic rendering markup

[`docs/IMPLEMENTATION_STATUS.md`](docs/IMPLEMENTATION_STATUS.md) maps those contracts to the TypeScript source and tests.

[`VALIDATION.md`](VALIDATION.md) records the exact checks run for this generated release and the platform/compiler limitations of the build container.

## License

MIT
