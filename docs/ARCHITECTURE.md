# Acre architecture

## Product boundary

Acre owns reusable local workspace infrastructure. Git owns branches, commits, remotes, and history.

Acre may:

- create or move linked worktrees it owns;
- bind and detach branch refs;
- copy approved cache roots and trusted local seed paths;
- record leases and shell navigation state;
- refuse unsafe return;
- reconstruct its metadata from Git registrations.

Acre never:

- commits, merges, rebases, pushes, or deletes branches as a user workflow;
- runs repository-controlled setup commands;
- removes or moves an external worktree;
- treats an environment as compatible without an exact fingerprint;
- recycles unknown local state.

## Layers

```text
Commander CLI
  ↓
thin command handlers
  ↓
target resolver / workspace broker / return assessor
  ↓
Git functions · environment functions · state functions
  ↓
child processes and filesystem
```

Dependencies point downward. `src/git` knows nothing about the pool. `src/environment` knows nothing about Commander. Commands orchestrate services and render results.

## Repository identity

Repository identity is the SHA-256-derived stable ID of:

1. primary remote URL when present;
2. common Git directory otherwise.

The display name is derived from a hosted remote or the primary worktree basename. State paths include the stable ID, so entering a linked worktree with a different directory name does not create a second repository state tree.

## Target resolution

`acre <target>` never creates an unknown branch.

Resolution order:

1. PR shorthand or GitHub PR URL;
2. exact registered worktree branch or path;
3. exact local branch;
4. explicit remote-qualified branch;
5. exactly one remote branch with that short name;
6. error with suggestions.

`acre new` has a separate resolver which validates that no local branch already exists and resolves an explicit/default base.

## Slot lifecycle

```text
missing
  → create detached Git worktree
  → seed compatible caches from trusted source
  → idle

idle
  → select exact fingerprint / cold / LRU slot
  → move to stable active path
  → bind target
  → seed trusted local files
  → snapshot ignored and seed state
  → active

active
  → assess status, operations, ignored data, seed changes, leases, processes
  → detach branch
  → move to slot path
  → scrub seed files
  → idle
```

If an active workspace cannot be proven safe, it remains active. The default failure mode is retained user data, not reclaimed disk.

## Environment generation

The environment fingerprint is a hash of:

- content hashes of known lock/config/toolchain files at the target commit;
- detected ecosystem IDs;
- resolved cache and required roots;
- platform, architecture, OS major, and Node major.

A slot is compatible only when the complete fingerprint matches.

Environment state:

- `ready`: every required root exists, or the generation defines no reusable roots at all;
- `warm`: at least one optional cache root exists while the generation has no complete required environment;
- `cold`: reusable roots are defined but none currently exist;
- `unknown`: reserved for recovered/uninspectable state.

## Copy-on-write

`seedEnvironment` attempts a whole-directory native clone first. It only reports `reflink` when the platform command requires block cloning (`cp -cR` or `cp --reflink=always`). The recursive fallback tries `COPYFILE_FICLONE_FORCE` per file and records `copy` if any file required a normal copy.

## Seed file trust boundary

Seed files are separate from cache roots.

- They are copied only for trusted targets.
- They are not retained in idle slots.
- A content hash snapshot is captured after activation.
- Modified seeded paths prevent return.
- Cross-repository pull requests are untrusted.

Directories and symlinks are supported. Configured paths are validated as repository-relative before any filesystem operation.

## Leases

A lease contains:

```text
id
workspaceId
holder
optional pid
optional shell session id
timestamps
```

Shell navigation uses one lease per shell session and transfers it between Acre workspaces. Machine leases persist until explicit release; leases with a PID are discarded when the PID is verifiably dead.

Process detection is additional evidence, not a substitute for leases:

- Linux: `/proc/<pid>/cwd`;
- macOS: `lsof` cwd records;
- Windows: leases only in this TypeScript trial.

## Current-workspace return

A child process cannot move its parent shell. `acre done` therefore uses a versioned two-phase protocol:

1. inspect and fingerprint the current workspace;
2. persist a pending operation token;
3. write `resume-after-cd` to a private directive file;
4. exit with code 194;
5. shell wrapper changes directory;
6. wrapper invokes `acre __resume <token>`;
7. Acre revalidates HEAD and status fingerprint;
8. return only if unchanged.

## Crash recovery

Every repository mutation is performed under an owner-tokened lock.

State writes are atomic. When state is missing or incomplete, loading state discovers Git worktrees beneath Acre's own `workspaces/` and `slots/` roots and reconstructs conservative records. Unknown recovered active workspaces have an empty ignored baseline, causing unknown ignored data to block return rather than be discarded.

## Performance shape

The TypeScript trial uses:

- lazy command-module imports;
- one combined `rev-parse` for repository paths;
- one worktree porcelain command;
- one Git config snapshot rather than separate remote queries;
- no network on normal open;
- no status or ahead/behind work for navigation;
- detached background replenishment only after a successful foreground operation.

The final Rust port should retain these subprocess budgets rather than translating the TypeScript code mechanically.
