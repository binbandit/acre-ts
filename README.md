# Acre

> **Every branch, already ready.**

Acre is a warm workspace runtime for Git. It opens an existing worktree, local branch, remote branch, or pull request in an isolated workspace while reusing a compatible dependency environment and build caches.

It is deliberately **not** a general Git workflow suite. Acre does not merge branches, write commits, push, run repository hooks, or replace your editor or agent harness.

```console
$ acre new feature/refunds

Created feature/refunds
from origin/main

→ feature/refunds
workspace ready · reused environment 52ba538f · 284 ms
```

## What makes it different

A normal worktree manager makes another directory and leaves preparation and cleanup to you. Acre keeps a small pool of detached reusable Git worktrees per repository.

When you open work:

1. Acre fingerprints the target dependency generation from lockfiles and toolchain declarations.
2. It selects a matching warm slot when one exists.
3. It moves that slot to a stable branch-derived path.
4. It binds the requested Git target.
5. It reuses or copy-on-write clones approved cache roots.
6. It copies trusted local seed files only for trusted targets.

When you run `acre done`, Acre preserves the branch and commits, detaches the directory, scrubs local seed files, and returns the environment to the pool—only when safety can be proven.

## Requirements

- Node.js 22.12 or later
- Git 2.31 or later
- pnpm 11
- `gh` only for `pr:<number>` and GitHub pull-request URLs

Commander 15 is ESM-only and requires Node.js 22.12 or later. Acre is an ESM TypeScript 7 project for the same runtime baseline.

## Install for local testing

```bash
corepack enable
pnpm install
pnpm build
pnpm link --global
acre setup
```

For a one-repository trial without linking globally:

```bash
pnpm install
pnpm build
node ./dist/cli.js setup
node ./dist/cli.js new feature/acre-trial --stay
```

Shell integration lets Acre change the parent shell directory and safely finish with the current workspace. `acre setup` maintains a clearly marked block in `.zshrc`, `.bashrc`, Fish config, or the PowerShell profile.

For a deliberate first run at work, follow [the work trial guide](docs/WORK_TRIAL.md).

## The daily interface

```text
acre
acre <target>
acre new <branch>
acre -
acre done
acre <target> -- <program> [args...]
```

### Choose existing work

```console
$ acre

commsee

  here  feature/refund-receipts     worktree
        hotfix/session-cookie       worktree
        release/2026.08             local branch
        alex/checkout-race          origin · remote branch

  Type to search · ↑↓ select · Enter open · Esc leave
```

The picker only opens existing work. It never creates an unknown branch.

### Open an existing target

```bash
acre feature/refunds
acre origin/alex/refund-fix
acre pr:1842
acre https://github.com/acme/commsee/pull/1842
```

Resolution is exact and deterministic:

- existing worktree → navigate without claiming ownership;
- existing Acre workspace → navigate and refresh the shell lease;
- local branch → bind a warm workspace;
- exactly one matching remote branch → create a local tracking branch and bind a warm workspace;
- pull request → bind a detached review workspace;
- unknown target → error with suggestions; nothing is created.

### Start new work

```bash
acre new feature/refunds
acre new hotfix/payment-timeout --from release/2026.08
acre new feature/current-base --from .
acre new feature/latest-main --fresh
```

`new` is the only operation that creates a branch. Branch names remain exactly as entered. Acre never infers `feature/`, `fix/`, or any other prefix.

`--fresh` fetches only the exact selected remote base. Acre never pushes the new branch.

### Return to the previous exact location

```bash
acre -
```

History is per shell and includes the relative directory inside the worktree. Two terminal windows do not overwrite one another's navigation state.

### Run without navigating

```bash
acre feature/refunds -- pnpm test
acre release/2026.08 -- git status --short
```

The child process receives the terminal directly and Acre returns its exit status. The workspace remains active after the command; automation that wants lifecycle ownership should use `acquire` and `release`.

### Finish with a workspace

```bash
acre done
acre done feature/refunds
```

Acre removes no branch and deletes no commit. It returns only Acre-owned workspace infrastructure.

A workspace is retained when any of these are true:

- tracked, staged, untracked, or conflicted work exists;
- a merge, rebase, cherry-pick, or revert is in progress;
- a seeded local file changed;
- a new ignored path exists outside approved cache roots;
- another lease holder is active;
- a detectable process still has its working directory inside the workspace;
- the Git worktree is locked or unavailable.

External worktrees are never moved, reset, removed, or recycled by Acre.

## Environment generations

Acre detects these ecosystems without executing repository code:

| Ecosystem | Fingerprint inputs | Reusable roots |
|---|---|---|
| pnpm | `package.json`, `pnpm-lock.yaml`, Node declarations | `node_modules` |
| Yarn | `package.json`, `yarn.lock`, `.yarnrc.yml` | `node_modules`, `.yarn/cache`, `.yarn/unplugged` |
| npm | `package.json`, lock/shrinkwrap | `node_modules` |
| Bun | `package.json`, `bun.lock*` | `node_modules` |
| Turborepo | `turbo.json`, `package.json` | `.turbo` |
| Next.js | `package.json`, `next.config.*` | `.next/cache` |
| Rust | `Cargo.toml`, `Cargo.lock`, toolchain files | `target` |
| Python | `pyproject.toml`, `uv.lock`, Poetry/requirements | `.venv`, test/type/lint caches |
| Go | `go.mod`, `go.sum` | no repository-local cache by default |

A fingerprint also includes operating system, architecture, OS major version, and Node major version. A slot with a different fingerprint is never treated as compatible.

If no matching warm environment exists, Acre opens the code honestly as `cold`. Run the normal install or build command yourself. When the clean workspace is returned, Acre retains the resulting generation for matching branches.

Acre never runs `pnpm install`, `cargo build`, `uv sync`, or any other repository-controlled command automatically.

## Copy-on-write behaviour

Acre first tries native block cloning:

- macOS: `clonefile` via `/bin/cp -cR` on APFS;
- Linux: `cp --reflink=always` on reflink-capable filesystems;
- Node fallback: `COPYFILE_FICLONE_FORCE` per file;
- unsupported filesystems: an honest ordinary copy.

Whole warm slots are reused rather than copied whenever possible. Copy-on-write matters mainly when a new environment generation must be seeded while another matching workspace remains active.

## Trusted local files and fork safety

Default trusted seed files:

```text
.env
.env.local
```

They are copied only when the source path is Git-ignored, from the trusted primary checkout into a trusted target. Cross-repository pull requests are untrusted:

- no seed files are copied;
- idle slots contain no seed files;
- repository code is never executed;
- approved cache roots may be cloned into the review workspace, but the resulting untrusted environment is destroyed rather than returned to the trusted pool.

When a seeded file changes inside a workspace, `acre done` refuses to recycle it. Acre will not erase a locally modified `.env.local`.

## Machine API

Editors, agents, and automation can share Acre rather than creating independent worktrees.

```bash
acre --json acquire feature/refunds \
  --holder codex:session-218 \
  --pid 48122
```

```json
{
  "ok": true,
  "path": "/Users/me/.acre/repositories/commsee-8c1d192a/workspaces/feature-refunds",
  "branch": "feature/refunds",
  "target": "feature/refunds",
  "target_kind": "local-branch",
  "lease_id": "3b6c...",
  "ownership": "acre",
  "environment": {
    "fingerprint": "52ba538f...",
    "state": "ready",
    "cloneMode": "reuse"
  },
  "reused": true,
  "elapsed_ms": 193
}
```

Release:

```bash
acre --json release --lease-id 3b6c...
```

Releasing the final lease returns the workspace only if it is clean and otherwise safe. Otherwise the lease is released and the workspace remains active with the assessment in the JSON response.

Create through the machine API only when explicit:

```bash
acre --json acquire feature/new-work \
  --new \
  --from origin/main \
  --holder editor:zed
```

See [docs/MACHINE_API.md](docs/MACHINE_API.md).

Environment details and compatibility rules are documented in [docs/ENVIRONMENTS.md](docs/ENVIRONMENTS.md).

## Administration

These are not part of normal daily work:

```bash
acre system warm [--slots 2]
acre system inspect
acre system doctor
acre system repair
acre system gc

acre config show
acre config path
acre config init
acre config set pool.maxSlots 6
acre config edit
acre config repo-init
```

Acre automatically creates a warm slot on first use and replenishes the configured minimum in the background. `system warm` is available for deliberate prewarming or benchmark preparation.

## Configuration

User configuration: `~/.acre/config.json`, or `$ACRE_CONFIG`.

```json
{
  "schemaVersion": 1,
  "root": "~/.acre",
  "pool": {
    "minSlots": 1,
    "maxSlots": 4,
    "replenish": true,
    "idleRetentionDays": 30
  },
  "environment": {
    "cacheRoots": [],
    "requiredRoots": [],
    "seedFiles": [".env", ".env.local"],
    "excludedRoots": []
  },
  "safety": {
    "detectProcesses": true,
    "blockUnknownIgnoredFiles": true
  }
}
```

Repository-local policy lives in `.acre.json` and is data-only:

```json
{
  "environment": {
    "cacheRoots": ["packages/generated"],
    "requiredRoots": [],
    "seedFiles": [".env.local", ".claude"],
    "excludedRoots": ["target"]
  }
}
```

All configured environment paths must remain inside the repository. Absolute paths and `..` traversal are rejected.

## State and recovery

Acre keeps all runtime data under its configured root:

```text
~/.acre/
  config.json
  repositories.json
  repositories/<repo>-<id>/
    state.json
    lock/
    workspaces/
    slots/
  operations/
  shells/
```

Git remains authoritative. If `state.json` is lost, Acre reconstructs records from registered worktrees beneath its own active and slot roots. `acre system repair` also runs Git prune/repair and reconciles missing records.

Acre uses owner-tokened repository locks. A process only removes the lock it acquired, and a live owner is never evicted merely because an operation is slow.

## Codebase guide

The implementation is intentionally direct:

```text
src/cli.ts                  Commander surface and lazy command loading
src/core/                   product types, errors, target resolution
src/git/                    small Git command functions and porcelain parsers
src/environment/            fingerprints, cache policies, COW clone, seed safety
src/pool/                   slot allocation, leases, return assessment, recovery
src/state/                  JSON state, locks, shell history, repository index
src/shell/                  parent-shell directive protocol and integration
src/commands/               thin user and machine command handlers
src/ui/                     semantic markup, renderer, prompts, picker
```

The command handlers contain almost no Git logic. That separation is intentional so a Rust port can preserve behaviour while replacing modules one layer at a time. Read [docs/RUST_PORT_GUIDE.md](docs/RUST_PORT_GUIDE.md).

## Development

```bash
corepack enable
pnpm install
pnpm typecheck
pnpm test
pnpm check
```

Tests create real disposable repositories and cover local/remote/new/PR targets, warm reuse, incompatible generations, trusted and untrusted seed handling, leases, external ownership, dirty state, ignored state, shell handoff, state recovery, configuration safety, and generated Bash syntax.

## Trial feedback that matters

While using Acre at work, note these specifically:

1. Did `acre <target>` resolve what you expected without feeling magical?
2. Did a workspace classified as `ready`, `warm`, or `cold` tell the truth?
3. Which cache roots were missing or incorrectly retained?
4. Did `acre done` retain a workspace you expected to recycle, or recycle one you expected retained?
5. Was the stable active path acceptable to your editor and tooling?
6. Did warm reuse materially change how often you were willing to create worktrees?
7. Which administrative command leaked into daily use?

## Status

This repository is the complete TypeScript trial implementation. It is designed to validate product behaviour and safety before a Rust port. The TypeScript runtime is not expected to meet the final Rust latency budget; the current implementation uses lazy command imports and bounded Git subprocesses to keep it practical for real use.

MIT
