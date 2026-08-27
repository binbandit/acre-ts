# Work trial guide

This build is intended to be used, not only read. The safest useful trial is one real repository and one disposable branch.

## Install from source

```bash
corepack enable
pnpm install
pnpm build
pnpm link --global
acre setup
exec "$SHELL" -l
```

`acre setup` adds a marked, replaceable shell block and creates `~/.acre/config.json`.

## First ten minutes

From the primary checkout of a repository:

```bash
acre system doctor
acre system warm
acre new acre/trial
```

Acre should enter the new workspace. When the environment is already compatible, the result identifies the reused generation. When it is cold, run the repository's normal install or build command yourself:

```bash
pnpm install
```

Make and commit a harmless change, or leave the branch clean. Then:

```bash
acre done
```

A clean workspace returns to the pool. The branch and commits remain. Reopen it:

```bash
acre acre/trial
```

The stable active path should be the same and the environment should be reused.

## Existing work

```bash
acre existing-local-branch
acre origin/existing-remote-branch
acre pr:123
```

An unknown target never creates a branch. Branch creation only happens through `acre new`.

## Things worth deliberately testing

- Start from a directory several levels inside a monorepo; Acre should preserve that relative directory when opening another workspace.
- Modify `.env.local`; `acre done` should refuse to recycle the workspace.
- Add an ignored file outside the approved cache roots; `acre done` should retain the workspace.
- Open a worktree created by raw Git, an IDE, or another manager; Acre should navigate to it but never claim or remove it.
- Open the same branch from a second shell; leases should prevent premature recycling.
- Change the lockfile on another branch; Acre should not attach an incompatible `node_modules` generation.

## Inspection and recovery

```bash
acre system inspect
acre system doctor
acre system repair
```

`repair` reconciles Acre's metadata with Git and the filesystem. It does not discard dirty work.

## Uninstall the trial

Remove the marked block between:

```text
# >>> acre >>>
# <<< acre <<<
```

from the shell configuration, unlink the package, and optionally remove Acre-owned runtime data:

```bash
pnpm unlink --global @binbandit/acre
rm -rf ~/.acre
```

Only remove `~/.acre` after confirming there is no retained Acre workspace containing work you still need. `acre system inspect` shows those workspaces.

## Feedback that changes the product

The most useful feedback is concrete:

- the exact command you expected to type;
- an output that felt noisy, vague, or misleading;
- whether cold versus warm behaviour was obvious;
- a workspace Acre refused to return and whether the reason was useful;
- a case where the environment fingerprint was too strict or too loose;
- whether `open / new / done` became muscle memory;
- whether the warm pool saved enough time or disk to matter.
