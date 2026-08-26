# Acre CLI Product and Behaviour Specification

**Status:** implementation-grade v1 design  
**Purpose:** define every public command, decision branch, edge condition, human output contract, JSON behaviour, shell-navigation protocol, and safety invariant before implementation begins.

> Acre is Git worktrees, finished.

This document is deliberately prescriptive. An implementation in Rust, Go, Zig, TypeScript, Swift, or another language should behave the same way when given the same repository state.

---

## 1. Scope of v1

### Public commands

```text
acre
acre setup
acre new <branch>
acre go [worktree]
acre back
acre show [worktree]
acre path [worktree]
acre in <worktree> -- <program> [args...]
acre remove [worktree]
acre clean
acre review <number-or-url>
acre doctor
acre shell init <shell>
acre completion <shell>
acre version
```

### Global options

```text
-C, --directory <path>   Run as though Acre was started in <path>
--all                    Use all known repositories where supported
--json                   Emit the stable JSON contract; never prompt
--no-color               Disable ANSI colour
--plain                  Use ASCII-only rendering
-h, --help               Show help
-V, --version            Show the short version
```

#### Global-option support

| Command | `-C` | `--all` | `--json` |
|---|:--:|:--:|:--:|
| `acre` | ✓ | ✓ | ✓ |
| `setup` |  |  |  |
| `new` | ✓ |  | ✓ |
| `go` | ✓ | ✓ | ✓, resolves only |
| `back` |  |  | rejected |
| `show` | ✓ | ✓ | ✓ |
| `path` | ✓ | ✓ | ✓ |
| `in` | ✓ | ✓ | rejected |
| `remove` | ✓ |  | ✓, never prompts |
| `clean` | ✓ |  | ✓, requires `--dry-run` or `--yes` |
| `review` | ✓ |  | ✓ |
| `doctor` | ✓ | ✓ | ✓; `--repair` rejected |
| raw script/version commands |  |  | command-specific raw contract |

Unsupported combinations are parser errors, not silently ignored flags.

### Intentionally absent from v1

Acre v1 does **not** include:

- automatic push, pull, merge, rebase, squash, or branch-prefix inference;
- AI-agent launching or detection;
- arbitrary repository hooks;
- port, database, container, process, or dependency management;
- stacked branches;
- branch renaming or worktree moving;
- a persistent daemon;
- a full-screen TUI;
- a plugin system;
- implicit fuzzy matching in non-interactive commands.

These omissions are product decisions, not missing implementation details.

---

## 2. Non-negotiable behavioural rules

1. **Navigation commands never mutate Git.** `go` and `back` do not fetch, pull, push, switch branches, reset files, or calculate remote status before navigating.
2. **Local operations do not contact the network unless the user asks.** Only `new --fresh`, `clean --fresh`, and `review` may use the network.
3. **Acre never pushes automatically.** A local branch remains local until the developer explicitly publishes it with Git or another tool.
4. **Direct selectors are exact.** `acre go auth` never silently selects `feature/auth`. It either finds an exact selector or reports the exact candidates.
5. **Interactive selection is explicit.** Omit a selector to open a picker on supported commands.
6. **The main worktree is never removable through Acre.**
7. **Worktree removal and branch deletion are separate decisions.**
8. **Generic `--force` is not exposed.** Risk-specific flags are used instead: `--discard`, `--delete-branch`, `--discard-branch`, and `--unlock`.
9. **No child-process directory theatre.** Without shell integration, Acre prints a path and a copyable `cd` command. It never claims to have moved the parent shell.
10. **All destructive decisions are revalidated immediately before mutation.** A preview is not treated as a lock on reality.
11. **Unknown safety state fails closed.** Acre does not equate “could not determine” with “safe.”
12. **Git remains authoritative.** Acre metadata enriches the experience but never replaces `git worktree list` or Git refs as source of truth.
13. **Interrupted operations either roll back or report the exact partial state.**
14. **Human and machine output never share a parser.** JSON is generated from typed results, not scraped human text.

---

## 3. Terminology

- **Repository:** the common Git repository shared by the main and linked worktrees.
- **Main worktree:** the worktree created by `git clone` or `git init`. A bare repository has no main working directory.
- **Linked worktree:** any additional worktree registered with the repository.
- **Current worktree:** the registered worktree containing the caller’s current directory.
- **Primary remote:** configured `acre.remote`, otherwise `origin`, otherwise the repository’s sole remote.
- **Comparison base:** configured `acre.base`, otherwise the primary remote’s symbolic HEAD, otherwise a deterministic local fallback.
- **Selector:** an exact branch, worktree path, directory basename, `.`, or review identity.
- **Navigation target:** the exact directory the shell should enter, including preserved repository-relative subdirectory when possible.

---

## 4. Files and state

Acre has no daemon and no proprietary repository registry.

```text
$XDG_CONFIG_HOME/acre/config.toml
$XDG_STATE_HOME/acre/repos/<repo-id>/metadata.json
$XDG_STATE_HOME/acre/repos/<repo-id>/worktrees/<worktree-id>.json
$XDG_STATE_HOME/acre/index.json
$XDG_RUNTIME_DIR/acre/shells/<session-id>.json
$XDG_RUNTIME_DIR/acre/operations/<token>.json
```

Fallbacks when XDG variables are absent:

```text
~/.config/acre/
~/.local/state/acre/
~/.cache/acre/runtime/       # runtime fallback, mode 0700
```

### Authoritative versus disposable state

| State | Authority | Behaviour if missing |
|---|---|---|
| Worktree path, HEAD, branch, lock, prunable state | Git | Required; parsed from Git |
| Local and remote refs | Git | Required |
| Dirty state | Git | Recomputed |
| Known-repository index | Acre cache | Rebuilt as repositories are visited |
| Created-from ref and OID | Acre metadata | `show` omits creation provenance |
| Pull-request metadata | Acre metadata + `gh` refresh | Review worktree still appears as detached |
| Previous location per shell | Acre runtime state | `back` reports no previous location |

### Repository identity

`repo-id` is a hash of:

1. canonical Git common directory; and
2. normalized primary remote URL when present.

The common directory prevents two local clones with the same remote from being merged accidentally. The remote URL helps detect a moved clone and offer metadata reassociation in `doctor`.

### Worktree identity

For a valid worktree, use the canonical absolute Git directory returned inside it. Linked worktrees normally map to a private directory under the common Git directory. Store the stable hash of that path as `worktree-id`.

---

## 5. Shared command pipeline

```mermaid
flowchart TD
    A[Receive argv and environment] --> B[Parse global options and command]
    B --> C{Raw script command?}
    C -- shell init / completion / version --> D[Run command-specific raw output path]
    C -- no --> E[Configure renderer and streams]
    E --> F{JSON requested?}
    F -- yes --> G[Disable prompts, picker, colour and shell navigation]
    F -- no --> H[Detect TTY and shell bridge]
    G --> I{Command requires a repository?}
    H --> I
    I -- no --> J[Run command]
    I -- yes --> K[Discover repository from -C or cwd]
    K --> L{Repository found?}
    L -- no --> M[Return ACRE_NOT_REPOSITORY]
    L -- yes --> N[Load worktrees from Git porcelain]
    N --> O[Validate current worktree and repository health]
    O --> J
    J --> P{Mutation planned?}
    P -- no --> Q[Render result]
    P -- yes --> R[Preview / prompt where required]
    R --> S[Revalidate all safety facts]
    S --> T[Apply mutation]
    T --> U{Complete?}
    U -- yes --> Q
    U -- partial --> V[Render exact partial state and recovery]
```

### Shared repository discovery

1. Choose effective directory: `--directory`, otherwise process current directory.
2. Verify the directory exists and is accessible.
3. Ask Git for the top-level working tree.
4. If that fails, ask whether the directory is a bare repository.
5. Resolve the absolute Git common directory and Git directory.
6. Read `git worktree list --porcelain -z` from the repository.
7. Match the effective directory to a worktree by canonical containment.
8. Update Acre’s disposable known-repository index.
9. Never run `git worktree prune` merely because discovery found a missing entry.

### Shared selector resolution

Resolution order is fixed:

1. `.` means the current worktree.
2. A path-like selector is canonicalized and matched to the containing registered worktree.
3. An exact full local branch name is matched.
4. An exact review selector is matched: `#1842`, `pr:1842`, or the stored review display identity.
5. An exact worktree directory basename is matched only when unique.
6. No match: report `ACRE_WORKTREE_NOT_FOUND` and deterministic suggestions.
7. More than one match: report `ACRE_WORKTREE_AMBIGUOUS`; never pick one.

A selector containing a colon is not automatically treated as `repo:branch` unless `--all` is present. Global selectors are resolved as `<repository-key>:<worktree-selector>`.

### Suggestion rules

Suggestions are display-only and never executable resolution:

1. case-insensitive exact match;
2. branch final-component match;
3. prefix match;
4. substring match;
5. bounded edit distance.

Return at most five, sorted by rule then lexicographically.

---

## 6. Output and error contract

The exact reusable copy templates live in `acre-output-catalog.yaml`.

### Streams

| Output | Stream |
|---|---|
| Human result | stdout |
| Human error | stderr |
| Delayed progress | stderr |
| Picker and prompt | controlling TTY |
| `path` result | stdout only |
| JSON result | stdout only |
| JSON error | stderr only |
| Child process invoked by `acre in` | inherited unchanged |
| Shell navigation directive | private directive file, never stdout |

### Exit statuses

| Exit | Meaning |
|---:|---|
| 0 | Completed successfully, including an intentional picker cancellation |
| 2 | Invalid invocation or argument |
| 3 | Required environment or integration unavailable |
| 4 | Requested repository, worktree, branch, ref, or pull request not found |
| 5 | Ambiguous selector or state conflict |
| 6 | Safety refusal, confirmation unavailable, dirty state, or lock |
| 7 | Broken or in-progress Git state |
| 8 | Network, authentication, external dependency, or provider failure |
| 10 | Partial mutation; recovery guidance emitted |
| 130 | Interrupted by Ctrl+C / termination signal |

`acre in` returns the child program’s exit status instead of this table after the child starts.

Prompt cancellation is a successful refusal of mutation: exit 0 and a command-specific `Nothing was changed/removed` result. Ctrl+C is different and exits 130.

### JSON envelope

Success:

```json
{
  "schema_version": 1,
  "command": "new",
  "result": {},
  "warnings": []
}
```

Failure:

```json
{
  "schema_version": 1,
  "error": {
    "code": "ACRE_WORKTREE_NOT_FOUND",
    "message": "No worktree is named auth.",
    "details": {},
    "hints": []
  }
}
```

JSON mode rules:

- no ANSI;
- no prompts;
- no picker;
- no navigation directive;
- no progress on stdout;
- paths are absolute;
- enum values are lowercase snake case;
- timestamps are RFC 3339 UTC;
- unknown fields may be added only in a future schema version.

### JSON mutation policy

- `new --json` and `review --json` may mutate and return typed results; both imply no navigation.
- `remove --json` may remove a clean worktree while keeping its branch. `--delete-branch` additionally requires `--yes`.
- `remove --discard --json` and `remove --discard-branch --json` are rejected in v1 because typed destructive confirmation cannot be bypassed.
- `clean --json` requires either `--dry-run` or `--yes`.
- `doctor --repair --json` is rejected; plain `doctor --json` is read-only.
- any command that would ordinarily open a picker instead returns `ACRE_SELECTOR_REQUIRED` when JSON lacks a selector.

---

## 7. Shell integration protocol

A child process cannot change its parent shell. Acre therefore uses a narrow directive protocol rather than `eval`-ing arbitrary shell text.

### Shell wrapper responsibilities

1. Create a random per-shell `ACRE_SHELL_SESSION` when the shell starts.
2. Create a mode-0600 temporary directive file for every Acre invocation.
3. Set `ACRE_DIRECTIVE_FILE` to that file.
4. Execute the real Acre binary with unmodified arguments.
5. Parse the NUL-delimited directive only if Acre exits successfully or with the reserved resume status.
6. Accept only known directive versions and actions.
7. Use the shell’s built-in `cd -- <absolute-path>`; never `eval` the path.
8. Delete the directive file.

### Directive format

NUL-delimited fields:

```text
acre-directive-v1\0cd\0<absolute-path>\0
```

Two-phase current-worktree removal:

```text
acre-directive-v1\0resume-after-cd\0<safe-path>\0<operation-token>\0
```

### Two-phase mutation flow

```mermaid
sequenceDiagram
    participant U as User shell
    participant W as Acre shell wrapper
    participant A as Acre binary
    participant G as Git

    U->>W: acre remove .
    W->>A: execute with directive file
    A->>G: inspect and validate target
    A->>U: show destructive plan / prompt
    U->>A: confirm
    A->>A: write expiring operation token
    A->>W: exit reserved RESUME status + directive
    W->>W: cd to safe main-worktree directory
    W->>A: acre __resume <token>
    A->>G: revalidate all facts
    A->>G: remove worktree
    A->>U: render final result
```

The operation token contains target identity, expected path, expected HEAD OID, expected branch, expected dirty summary, requested flags, safe destination, creation time, and a random nonce. It expires after 30 seconds and is consumable once.

### Navigation state

Acre stores one **previous exact directory** per shell session. It behaves like `cd -`, not a browser history stack:

- successful `new` or `go`: previous becomes the caller’s exact directory;
- successful `back`: current and previous are swapped;
- repeated `back`: toggles between the two locations;
- missing previous directory: report it and clear the entry;
- navigation by a non-Acre `cd` is observed by a lightweight shell-directory hook where the shell supports one; otherwise it is refreshed on the next Acre invocation.

The generated shell integration records session PID/start identity, current directory, and a heartbeat. `remove` and `clean` refuse a target known to contain another live Acre-integrated shell. Acre does not claim to detect every unintegrated process or shell; it never kills one.

---

# 8. Command specifications

## 8.1 `acre` — repository overview

### Syntax

```text
acre
acre --all
acre --json
```

### UX contract

- Inside a repository, bare `acre` shows that repository only.
- Outside a repository, bare `acre` errors and tells the user to use `acre --all`.
- `--all` is explicit and uses the disposable known-repository index.
- The overview does not fetch.
- Expensive status reads may run concurrently, but final row order is stable.
- The screen does not continuously jump as data arrives. Render either once, or render a stable skeleton and update fields in place only on a TTY.

### Flow

```mermaid
flowchart TD
    A[acre] --> B{--all?}
    B -- yes --> C[Load known repository index]
    C --> D[Validate each repository concurrently]
    D --> E[Read worktrees and local status]
    E --> F[Group and render global overview]
    B -- no --> G[Discover current repository]
    G --> H{Found?}
    H -- no --> I[Error: use --all or -C]
    H -- yes --> J[Resolve local comparison base]
    J --> K[Read all worktrees]
    K --> L[Read status and comparison concurrently]
    L --> M[Render local overview]
```

### Detailed algorithm

1. Resolve scope.
2. Read `git worktree list --porcelain -z`.
3. Determine the current worktree by path containment.
4. Resolve the local comparison base without network access.
5. For every worktree:
   - classify main, linked, bare, detached, locked, missing, or prunable;
   - if path exists, parse status porcelain v2;
   - read branch/upstream metadata;
   - calculate ahead/behind against comparison base when both commits exist;
   - determine full ancestry merge state;
   - inspect in-progress operations;
   - read optional review metadata.
6. Sort rows:
   - current worktree first;
   - main worktree second when not current;
   - remaining healthy worktrees by most recent commit time descending;
   - missing/broken worktrees last;
   - ties by display name.
7. Render edited status, not raw Git fields.
8. Record repository in global index.

### Row state priority

1. `missing`
2. `broken`
3. `conflicts`
4. `operation in progress`
5. `locked`
6. dirty file count
7. ahead/behind divergence
8. ahead only
9. behind only
10. merged
11. detached
12. clean

### Edge cases

| Condition | Behaviour |
|---|---|
| No linked worktrees | Show main row and `1 worktree` |
| Bare repository with no linked worktrees | Show bare repository and no navigable worktrees |
| Comparison base unavailable | Omit comparison heading and ahead/behind; add one warning |
| Worktree path missing | Keep row, mark `missing`; never prune automatically |
| Worktree locked | Show `locked`; include reason in `show`, not overview unless short |
| Detached worktree | Display short OID or review identity |
| Git status fails for one worktree | Mark only that row `unavailable`; overview still succeeds with warning |
| All repository reads fail under `--all` | Exit 3 after showing unavailable entries |
| Some global repositories are stale | Render accessible repositories and a concise unavailable summary |
| JSON mode | Return complete typed rows; no progressive rendering |

### JSON result shape

```json
{
  "scope": "repository",
  "comparison_base": {"name": "origin/main", "oid": "..."},
  "repositories": [
    {
      "name": "commsee",
      "common_dir": "/abs/repo/.git",
      "worktrees": []
    }
  ]
}
```

### Git backend calls

`discover_repository`, `list_worktrees`, `resolve_comparison_base`, `read_status`, `read_branch_metadata`, `ahead_behind`, `is_ancestor`, `read_latest_commit`, `detect_operation`.

---

## 8.2 `acre setup` — install shell navigation and completions

### Syntax

```text
acre setup
acre setup --shell zsh
acre setup --yes
```

### UX contract

- Setup is idempotent.
- It modifies one known shell startup file only after confirmation.
- It writes a clearly delimited managed block.
- It does not download anything or alter Git configuration.
- In non-interactive mode without `--yes`, it prints instructions and exits 3 without mutation.

### Flow

```mermaid
flowchart TD
    A[acre setup] --> B{--shell supplied?}
    B -- yes --> C[Validate supported shell]
    B -- no --> D[Detect current shell]
    D --> C
    C --> E[Resolve startup file]
    E --> F{Managed block exists?}
    F -- exact current block --> G[Already configured]
    F -- old Acre block --> H[Plan update]
    F -- no --> I[Plan insertion]
    H --> J{Interactive or --yes?}
    I --> J
    J -- no --> K[Print manual instructions; no mutation]
    J -- yes --> L[Prompt unless --yes]
    L --> M[Write atomically with backup]
    M --> N[Generate/install completion path if shell supports it]
    N --> O[Report installed or updated]
```

### Startup files

| Shell | Primary file |
|---|---|
| zsh | `~/.zshrc` |
| bash | existing `~/.bashrc`, otherwise create it |
| fish | `~/.config/fish/config.fish` |
| PowerShell | current-user all-hosts profile resolved by PowerShell |

Managed block:

```sh
# >>> acre >>>
eval "$(acre shell init zsh)"
# <<< acre <<<
```

Fish and PowerShell use native equivalents.

### Edge cases

- unsupported shell;
- `$HOME` unavailable;
- startup path is a directory;
- startup file not writable;
- existing block malformed or duplicated;
- file changed between read and write;
- atomic rename unsupported;
- setup already active in current shell but file missing;
- completion directory unavailable.

On concurrent change, Acre refuses and leaves the original untouched. It does not merge blindly.

### Git backend calls

None.

---

## 8.3 `acre new` — create or reopen a branch worktree

### Syntax

```text
acre new <branch>
acre new <branch> --from <ref>
acre new <branch> --path <path>
acre new <branch> --fresh
acre new <branch> --stay
acre new <branch> --json
```

### UX contract

- The branch name is never inferred or rewritten.
- Default creation starts from the local comparison base, not the current branch.
- `--from .` explicitly means the current worktree’s HEAD.
- Existing local branches are reopened, not reset.
- An exact remote-only branch may be materialized when it exists on exactly one remote.
- `--fresh` updates only the remote-tracking ref required for the chosen base.
- No branch is pushed.
- With shell integration, success enters the new worktree unless `--stay` or `--json` is used.

### Flag semantics

| Flag | Meaning |
|---|---|
| `--from <ref>` | Starting commit for a **new** local branch |
| `--fresh` | Refresh the exact remote-tracking ref needed by the selected starting point |
| `--path <path>` | Override only the destination directory |
| `--stay` | Create/reopen but do not request shell navigation |
| `--json` | Return typed result and imply `--stay` |

If the local branch already exists, `--from` is rejected because honouring it would require resetting an existing branch. `--fresh` is also rejected for an existing local branch because reopening must not imply updating or rebasing it.

### Main flow

```mermaid
flowchart TD
    A[acre new branch] --> B[Discover repository]
    B --> C[Validate branch name]
    C --> D[Read all worktrees]
    D --> E{Branch already checked out?}
    E -- yes --> F[Error with acre go hint]
    E -- no --> G{Local branch exists?}
    G -- yes --> H{--from or --fresh supplied?}
    H -- yes --> HA[Refuse: existing branch is never reset or refreshed]
    H -- no --> HB[Resolve existing branch OID]
    G -- no --> I{--from supplied?}
    I -- yes --> J[Resolve explicit base]
    I -- no --> K[Search exact remote-only branch]
    K --> L{One remote match?}
    L -- yes --> M[Plan tracking branch]
    L -- multiple --> N[Error: remote branch ambiguous]
    L -- none --> O[Resolve default comparison base]
    J --> P{--fresh?}
    O --> P
    M --> P
    P -- yes --> Q[Fetch only required ref]
    P -- no --> R[Resolve final base OID]
    Q --> R
    HB --> S[Derive destination path]
    R --> S
    S --> T[Validate path and parent]
    T --> U{Creation mode}
    U -- existing local --> V[git worktree add existing branch]
    U -- new explicit/default --> W[git worktree add -b branch base_oid]
    U -- remote tracking --> X[git worktree add --track -b branch remote/ref]
    V --> Y{Success?}
    W --> Y
    X --> Y
    Y -- no --> Z[Classify failure; roll back only Acre-created branch]
    Y -- yes --> AA[Write optional metadata]
    AA --> AB[Compute navigation target preserving relative directory]
    AB --> AC{stay/json?}
    AC -- yes --> AD[Render path; do not navigate]
    AC -- no --> AE{Shell bridge available?}
    AE -- yes --> AF[Write cd directive and render entered result]
    AE -- no --> AG[Render path and manual cd]
```

### Base resolution

Without `--from`, use:

1. exact remote-only branch match for the requested branch, when unique;
2. repository `acre.base` config, if valid;
3. symbolic `refs/remotes/<primary-remote>/HEAD`;
4. existing local branch matching `init.defaultBranch`;
5. `main`, then `master`, then `trunk` if present;
6. the sole local branch when exactly one exists;
7. otherwise fail and show available candidate refs.

`--from .` resolves the exact current HEAD OID, even when detached.

`--fresh` requires a resolvable remote branch or a local base with an upstream. It is rejected for a tag, raw commit, detached `--from .`, or local branch with no upstream because Acre cannot truthfully refresh those objects without broad or inferred network behaviour.

### Destination path

Default root:

```text
~/.acre/<host>/<owner>/<repo>/<branch-slug>
```

Repositories without a parseable hosted remote:

```text
~/.acre/local/<repo-name>-<short-repo-id>/<branch-slug>
```

Slug rules:

1. Unicode normalize to NFC.
2. Replace `/` and platform separators with `-`.
3. Replace control and filesystem-invalid characters with `-`.
4. Collapse repeated `-`.
5. Trim trailing dots/spaces on Windows.
6. Limit leaf to 80 display characters.
7. If two branches map to the same path, append `--<6-char-hash>`.
8. The path is not identity and need not be reversible.

`--path` must resolve to an absolute path after expansion. Acre never deletes or empties a pre-existing path to satisfy creation.

### Relative directory preservation

If called from `<current-root>/<relative-dir>`, navigation targets `<new-root>/<relative-dir>` when it exists and is a directory. Otherwise navigate to `<new-root>` and append the `navigation.relative_directory_missing` warning.

### Rollback rules

| Failure point | Rollback |
|---|---|
| Before `git worktree add` | Nothing to roll back |
| Existing branch worktree add fails | No branch mutation; remove empty Acre-created path only |
| New branch add fails before registration | Git normally rolls back branch; verify and delete only if branch still equals expected base OID and is not registered |
| Worktree registered but checkout fails | Preserve registration and path; report partial state; do not delete possible files |
| Metadata write fails | Worktree remains valid; success with warning |
| Shell navigation fails | Worktree remains valid; print manual `cd`; exit 3 only if command contract required navigation |

### Edge cases

- invalid Git branch name;
- existing local branch combined with `--from`;
- existing local branch combined with `--fresh`;
- unborn repository with no commit;
- branch exists locally and is checked out in another worktree;
- exact branch exists on multiple remotes;
- explicit base resolves to a tag or commit;
- explicit base does not resolve to a commit;
- base is a remote-tracking branch whose remote is unavailable under `--fresh`;
- destination path already exists;
- destination path is already registered but missing;
- destination parent is not writable;
- path length exceeds platform limits;
- sparse checkout or worktree-specific config;
- submodules in repository;
- worktree creation interrupted;
- worktree is created but relative target directory is absent;
- no shell integration;
- JSON mode;
- bare repository creation.

### JSON result shape

```json
{
  "action": "created",
  "branch": "feature/refunds",
  "branch_origin": "new",
  "base": {"name": "origin/main", "oid": "..."},
  "path": "/abs/path",
  "navigation_path": "/abs/path/apps/web",
  "navigated": false,
  "tracking": null
}
```

`branch_origin` is `new`, `existing_local`, or `remote_tracking`.

### Git backend calls

`validate_branch_name`, `list_worktrees`, `local_branch`, `remote_branch_matches`, `resolve_comparison_base`, `resolve_commit`, `fetch_exact_ref`, `create_worktree_new_branch`, `create_worktree_existing_branch`, `create_worktree_tracking_branch`, `verify_worktree_registration`, `read_status`.

---

## 8.4 `acre go` — navigate to a worktree

### Syntax

```text
acre go
acre go <worktree>
acre go --all
```

### Explicit correction to the example flow

`acre go feature/refunds` does **not** fetch, pull, push, switch branches, or calculate status before moving. The branch is already checked out in its worktree. `go` only resolves and validates the destination, then asks the shell wrapper to `cd`.

### Flow

```mermaid
flowchart TD
    A[acre go selector?] --> B[Discover local or --all scope]
    B --> C[Read registered worktrees]
    C --> D{Selector present?}
    D -- no --> E{Interactive TTY?}
    E -- no --> F[Error: selector required]
    E -- yes --> G[Open single-action picker]
    G --> H{Cancelled?}
    H -- yes --> I[Exit 0, no persistent output]
    H -- no --> J[Selected exact worktree]
    D -- yes --> K[Resolve exact selector]
    K --> J
    J --> L{Target path exists?}
    L -- no --> M[Error: registered worktree is missing]
    L -- yes --> N[Validate target belongs to expected repository]
    N --> O{Already in same exact directory?}
    O -- yes --> P[Render Already here]
    O -- no --> Q[Preserve current repository-relative subdirectory]
    Q --> R{Shell bridge?}
    R -- yes --> S[Record previous cwd and write cd directive]
    R -- no --> T[Print absolute path and manual cd]
```

### Picker behaviour

- inline/transient, not a full-screen dashboard;
- one action only: select destination;
- shows current worktree, concise dirty state, and branch;
- type filters display rows;
- exact ordering matches overview;
- Enter selects, Esc cancels with exit 0, Ctrl+C exits 130;
- no hidden delete/editor/agent keybindings.

### Edge cases

- no repository and no `--all`;
- selector omitted without TTY;
- current worktree selected;
- path exists but is no longer a valid worktree;
- path missing;
- locked target: navigation is allowed;
- target has conflicts or dirty files: navigation is allowed;
- detached target: navigation is allowed;
- equivalent relative subdirectory missing;
- caller is in repository root;
- caller path uses symlinks;
- global selector ambiguous across repositories;
- no shell integration;
- JSON mode: return target only, never navigate.

### JSON result shape

```json
{
  "worktree": {"path": "/abs/path", "branch": "feature/refunds"},
  "navigation_path": "/abs/path/apps/web",
  "relative_path_preserved": true,
  "navigated": false
}
```

### Git backend calls

`list_worktrees`, `resolve_selector`, `validate_worktree_path`, `show_toplevel`.

---

## 8.5 `acre back` — toggle to the previous Acre location

### Syntax

```text
acre back
```

### UX contract

- Requires shell integration.
- Uses exact per-shell previous directory, not a global MRU list.
- Repeated invocation toggles between two locations.
- Does not require the previous location to be a worktree; it must only still exist as a directory.
- Does not run Git unless the previous location is inside a registered Acre-known repository and metadata needs display.

### Flow

```mermaid
flowchart TD
    A[acre back] --> B{Shell session and directive file present?}
    B -- no --> C[Error: shell integration required]
    B -- yes --> D[Load previous directory for session]
    D --> E{Entry exists?}
    E -- no --> F[No previous Acre location]
    E -- yes --> G{Directory exists and is accessible?}
    G -- no --> H[Clear previous entry and report missing]
    G -- yes --> I[Swap current and previous]
    I --> J[Write cd directive]
    J --> K[Render destination]
```

### Edge cases

- shell state file corrupt: quarantine it and report no previous location;
- previous directory removed;
- previous directory permissions lost;
- session ID collision: reject state file whose owner/mode is unsafe;
- previous path contains newlines or shell metacharacters: safe due to NUL directive and builtin `cd`;
- JSON mode: unsupported because the command’s purpose is shell navigation; return `ACRE_SHELL_REQUIRED`.

### Git backend calls

None required for navigation itself.

---

## 8.6 `acre show` — inspect one worktree

### Syntax

```text
acre show
acre show <worktree>
acre show <worktree> --verbose
acre show <worktree> --json
```

### UX contract

- With no selector, inspect the current worktree.
- `show` never fetches.
- “Created from” is shown only when Acre has exact provenance metadata.
- Otherwise use “Compared with” and avoid pretending to know historical origin.
- Human output includes only actionable facts; verbose adds raw paths, OIDs, lock reason, upstream, and health diagnostics.

### Flow

```mermaid
flowchart TD
    A[acre show selector?] --> B[Discover repository]
    B --> C[Resolve current or exact selector]
    C --> D[Read worktree registration]
    D --> E{Path exists?}
    E -- no --> F[Render missing registration details and repair hint]
    E -- yes --> G[Read branch or detached HEAD]
    G --> H[Read status porcelain v2]
    H --> I[Detect merge/rebase/cherry-pick/conflicts]
    I --> J[Read upstream and comparison base]
    J --> K[Calculate ahead/behind and ancestry]
    K --> L[Read latest commit]
    L --> M[Load optional Acre provenance/review metadata]
    M --> N[Render conditional sections]
```

### Conditional human sections

Header identity:

- attached branch: branch name;
- review worktree: `PR #<number> · <title>`;
- other detached worktree: `detached at <short-oid>`;
- missing worktree: stored branch or path label.

Sections:

1. identity table: Path, Branch/Revision, Created from or Compared with, Upstream, Lock;
2. Changes: staged, modified, untracked, conflicted;
3. Operation: merge/rebase/cherry-pick/revert/bisect when present;
4. History: ahead, behind, merged ancestry;
5. Latest commit;
6. Health warnings.

Rows with zero/unknown values are omitted unless omission would mislead.

### Edge cases

- detached HEAD;
- unborn HEAD;
- no upstream;
- upstream ref gone;
- comparison base missing;
- dirty submodule;
- conflicts;
- merge/rebase/cherry-pick/revert/bisect in progress;
- locked worktree with reason;
- prunable/missing entry;
- status command failure;
- optional metadata stale or mismatched;
- main bare repository.

### JSON result shape

A typed `WorktreeDetail` containing registration, head, status, operation, comparison, upstream, latest commit, health, and optional review/provenance.

### Git backend calls

`list_worktrees`, `read_status`, `current_branch`, `resolve_commit`, `branch_metadata`, `ahead_behind`, `is_ancestor`, `detect_operation`, `latest_commit`, `git_dir`, `common_dir`.

---

## 8.7 `acre path` — print an absolute worktree path

### Syntax

```text
acre path
acre path <worktree>
acre path <worktree> --all
```

### UX contract

- Designed for composition.
- Success emits exactly one absolute path plus one newline.
- No colour, heading, hint, progress, or shell directive.
- With no selector, print the current worktree root.
- Errors use normal stderr and exit codes.

### Flow

```mermaid
flowchart TD
    A[acre path selector?] --> B[Discover scope]
    B --> C[Resolve current or exact selector]
    C --> D{Registered path exists?}
    D -- no --> E[Error: worktree missing]
    D -- yes --> F[Print canonical absolute root]
```

### Edge cases

- selector omitted outside a worktree;
- target path missing;
- target path contains newline: emitted literally; callers should not line-parse hostile filesystem paths on platforms permitting them;
- JSON mode: return envelope instead of raw path; plain `path` remains preferred for shell composition.

### Git backend calls

`list_worktrees`, `resolve_selector`.

---

## 8.8 `acre in` — execute a program inside a worktree

### Syntax

```text
acre in <worktree> -- <program> [args...]
```

### UX contract

- Acre emits no success banner before or after the child.
- The child inherits stdin, stdout, stderr, terminal size, signals, and environment.
- The child’s working directory is the worktree root, not the caller’s relative subdirectory.
- No implicit shell is used. Pipes, expansion, and `&&` require an explicit shell: `acre in x -- sh -c '...'`.
- Once spawned, Acre returns the child exit status.

### Flow

```mermaid
flowchart TD
    A[acre in selector -- argv] --> B{Program present after --?}
    B -- no --> C[Usage error]
    B -- yes --> D[Discover repository]
    D --> E[Resolve exact worktree]
    E --> F{Path healthy?}
    F -- no --> G[Worktree path error]
    F -- yes --> H[Build child environment]
    H --> I[Spawn argv directly with cwd target]
    I --> J{Spawn succeeded?}
    J -- no --> K[Command-not-found or spawn error]
    J -- yes --> L[Forward signals and wait]
    L --> M[Return child exit status]
```

### Added child environment

```text
ACRE=1
ACRE_WORKTREE_PATH=<absolute-path>
ACRE_WORKTREE_BRANCH=<branch-or-empty>
ACRE_REPOSITORY_COMMON_DIR=<absolute-common-dir>
```

Acre does not modify PATH or run environment managers.

### Edge cases

- missing `--` or program;
- program not found;
- permission denied;
- child killed by signal;
- interactive child;
- selector has dirty/conflicted state: allowed;
- target disappears before spawn;
- JSON mode is rejected because child stdout must remain untouched.

### Git backend calls

`list_worktrees`, `resolve_selector`, `current_branch`.

---

## 8.9 `acre remove` — remove one linked worktree safely

### Syntax

```text
acre remove
acre remove <worktree>
acre remove <worktree> --dry-run
acre remove <worktree> --discard
acre remove <worktree> --delete-branch
acre remove <worktree> --discard-branch
acre remove <worktree> --unlock
acre remove <worktree> --yes
```

### Flag semantics

| Flag | Meaning |
|---|---|
| `--dry-run` | Render the exact plan and stop |
| `--discard` | Authorize loss of staged, modified, untracked, and conflicted work after typed confirmation |
| `--delete-branch` | Delete the branch only when ancestry proof succeeds |
| `--discard-branch` | Imply branch deletion and authorize deleting an unmerged branch after typed confirmation |
| `--unlock` | Unlock the Git worktree as part of the confirmed operation |
| `--yes` | Skip only ordinary confirmations; never bypass typed destructive confirmations |

### UX contract

- With no selector, open an interactive picker. It does **not** default to current.
- The main worktree is never a valid target.
- Default removes the worktree and keeps its branch.
- `--delete-branch` deletes the branch only when Acre proves its current tip is fully contained in the comparison base.
- `--discard-branch` allows deletion of an unmerged branch and requires explicit confirmation naming the branch.
- `--discard` allows removal of uncommitted/untracked files and requires explicit file summary confirmation.
- An in-progress Git operation is never discarded by Acre v1.
- A locked worktree requires `--unlock`; the lock reason is shown.
- A worktree known to contain another live Acre-integrated shell is refused; Acre does not kill or evict it.
- Removing the worktree containing the current shell uses the two-phase shell protocol.

### Safe destination for removing the current worktree

Choose the first healthy directory not inside the target:

1. equivalent repository-relative directory in the main worktree;
2. main worktree root;
3. this shell’s previous Acre directory;
4. existing parent directory of the target worktree;
5. user home directory.

If no safe destination exists, refuse. A bare repository therefore remains supported without pretending it has a main working directory.

### Flow

```mermaid
flowchart TD
    A[acre remove selector?] --> B[Discover repository]
    B --> C{Selector present?}
    C -- no --> D{Interactive TTY?}
    D -- no --> E[Error: selector required]
    D -- yes --> F[Picker excluding main]
    C -- yes --> G[Resolve exact selector]
    F --> G
    G --> H{Main worktree?}
    H -- yes --> I[Refuse]
    H -- no --> J{Path exists and registration healthy?}
    J -- no --> K[Report missing/broken; doctor hint]
    J -- yes --> JA{Used by another live Acre shell?}
    JA -- yes --> JB[Refuse without evicting it]
    JA -- no --> L[Read status and operation]
    L --> M{Operation in progress?}
    M -- yes --> N[Refuse]
    M -- no --> O{Locked?}
    O -- yes --> P{--unlock?}
    P -- no --> Q[Refuse with reason]
    P -- yes --> R[Plan unlock]
    O -- no --> S[Continue]
    R --> S
    S --> T{Dirty/untracked/conflicted?}
    T -- yes --> U{--discard?}
    U -- no --> V[Refuse with exact summary]
    U -- yes --> W[Build destructive plan]
    T -- no --> X[Build normal plan]
    W --> Y{Branch deletion requested?}
    X --> Y
    Y -- no --> Z[Keep branch]
    Y -- yes --> AA[Resolve branch, base, expected OIDs]
    AA --> AB{Safe ancestry or --discard-branch?}
    AB -- no --> AC[Refuse branch deletion]
    AB -- yes --> AD[Build branch deletion plan]
    Z --> AE[Render dry-run or confirm]
    AD --> AE
    AE --> AF{--dry-run?}
    AF -- yes --> AG[Exit 0]
    AF -- no --> AH{Confirmation required and available?}
    AH -- no --> AI[Refuse]
    AH -- yes --> AJ[Confirm unless --yes allowed]
    AJ --> AK{Target contains caller shell?}
    AK -- yes --> AL{Shell bridge?}
    AL -- no --> AM[Refuse with move-first instructions]
    AL -- yes --> AN[Create resume token and pre-cd directive]
    AK -- no --> AO[Revalidate all facts]
    AN --> AO
    AO --> AP[Unlock if requested]
    AP --> AQ[git worktree remove, internal --force only if independently authorized]
    AQ --> AR{Worktree removed?}
    AR -- no --> AS[Report unchanged or partial]
    AR -- yes --> AT{Delete branch?}
    AT -- no --> AU[Render kept branch]
    AT -- yes --> AV[Atomically delete expected ref and branch config]
    AV --> AW{Succeeded?}
    AW -- yes --> AX[Render removed and deleted]
    AW -- no --> AY[Partial: worktree removed, branch kept]
```

### Dirty-state policy

Dirty means any of:

- staged change;
- tracked worktree modification;
- untracked file;
- unresolved conflict;
- dirty submodule state.

Ignored files are not considered Git dirtiness, but they still live inside the directory that will be deleted. Before removal Acre performs a bounded, structured ignored-entry inventory and includes an `Ignored contents` line in the plan when any exist. Ignored entries do not block removal by default because dependency/build caches are commonly ignored; Acre must never describe the directory as empty or claim those files are preserved. A future preservation feature must be explicit rather than hidden in `remove`.

If Git refuses removal because of submodules or implementation details, Acre may invoke Git’s internal `--force` only after Acre has independently established the user-authorized safety state.

### Confirmation policy

| Action | Interactive confirmation | `--yes` allowed? |
|---|---|---|
| Remove clean worktree, keep branch | no | yes |
| Remove clean worktree, delete proven-merged branch | one normal confirmation unless `--yes` | yes |
| Discard uncommitted files | type branch name | no bypass in v1 |
| Delete unmerged branch | type branch name | no bypass in v1 |
| Unlock then remove | normal confirmation | yes, if otherwise non-destructive |

If both `--discard` and `--discard-branch` are used, one combined typed confirmation lists both risks.

### Revalidation immediately before mutation

- worktree registration still points to same canonical path;
- target remains non-main;
- current HEAD OID matches preview;
- branch attachment matches preview;
- dirty summary matches preview, or command returns to confirmation;
- operation state remains clear;
- lock state matches requested policy;
- branch OID and comparison-base OID still match;
- current shell has moved when required.

### Edge cases

- current worktree;
- target used by another live Acre-integrated shell;
- main worktree;
- detached worktree;
- review worktree;
- dirty/untracked/conflicted files;
- Git operation in progress;
- locked worktree;
- missing path or prunable registration;
- branch changed between preview and apply;
- worktree becomes dirty after confirmation;
- path replaced by a symlink or different directory;
- submodules;
- filesystem deletion failure;
- worktree removed but branch deletion fails;
- branch ref deleted concurrently;
- metadata cleanup failure;
- no shell integration for current removal;
- non-interactive destructive request;
- cancellation.

### JSON result shape

```json
{
  "worktree_removed": true,
  "path": "/abs/path",
  "branch": "feature/refunds",
  "branch_action": "kept",
  "discarded": {"staged": 0, "modified": 0, "untracked": 0},
  "unlocked": false
}
```

### Git backend calls

`list_worktrees`, `read_status`, `detect_operation`, `resolve_comparison_base`, `is_ancestor`, `lock_state`, `unlock_worktree`, `remove_worktree`, `delete_branch_ref_atomic`, `remove_branch_config`.

---

## 8.10 `acre clean` — remove provably finished linked worktrees

### Syntax

```text
acre clean
acre clean --dry-run
acre clean --yes
acre clean --fresh
acre clean --verbose
```

### UX contract

- `clean` only includes worktrees Acre can prove safe.
- It never includes the main worktree, current worktree, a worktree known to contain another live Acre-integrated shell, dirty worktree, locked worktree, detached worktree, missing worktree, or worktree with an in-progress operation.
- A branch is safe only when its exact tip is an ancestor of the exact comparison-base OID used in the plan.
- Squash-merged PR metadata is not sufficient proof.
- Default behaviour shows a plan and asks once.
- `--dry-run` shows the identical plan but never prompts or mutates.
- `--fresh` fetches only the comparison-base remote ref before planning.

### Flow

```mermaid
flowchart TD
    A[acre clean] --> B[Discover repository]
    B --> C[Resolve comparison base]
    C --> D{--fresh?}
    D -- yes --> E[Fetch exact base ref]
    D -- no --> F[Use local base OID]
    E --> F
    F --> G[Read all worktrees]
    G --> H[Inspect candidates concurrently]
    H --> I[Exclude main/current/missing/locked/detached]
    I --> IA[Exclude worktrees used by live Acre shells]
    IA --> J[Exclude dirty or operation-in-progress]
    J --> K[Test branch-tip ancestry into base]
    K --> L[Build candidate and skipped lists]
    L --> M{Any candidates?}
    M -- no --> N[Nothing to clean]
    M -- yes --> O[Render exact plan]
    O --> P{--dry-run?}
    P -- yes --> Q[Exit 0]
    P -- no --> R{Interactive or --yes?}
    R -- no --> S[Confirmation unavailable]
    R -- yes --> T[Confirm unless --yes]
    T --> U[Process candidates one at a time]
    U --> V[Revalidate candidate]
    V --> W{Still safe?}
    W -- no --> X[Skip with reason]
    W -- yes --> Y[Remove worktree]
    Y --> Z[Delete exact branch ref]
    Z --> AA[Continue]
    AA --> AB[Render complete or partial result]
```

### Candidate proof

For each candidate, all must hold:

1. linked, non-main worktree;
2. not current in caller shell;
3. path exists and validates as the registered worktree;
4. not locked;
5. attached to a local branch;
6. no Git operation in progress;
7. zero staged, modified, untracked, and conflicted files;
8. branch ref exists and equals worktree HEAD;
9. `merge-base --is-ancestor <branch-oid> <base-oid>` succeeds;
10. branch is not the comparison-base branch itself;
11. no live Acre-integrated shell session currently points inside it.

Ignored contents are inventoried and shown in the plan but do not invalidate ancestry/cleanliness proof. They are deleted with the worktree.

### Mutation order

For each candidate:

1. revalidate;
2. remove worktree;
3. atomically delete branch ref using expected old OID;
4. remove branch configuration;
5. remove Acre metadata;
6. continue even if another candidate is skipped or partially fails.

The command exits 10 when any worktree was removed but a branch or later candidate could not be completed.

### Edge cases

- no base;
- base fetch failure;
- base force-pushed between plan and apply;
- candidate becomes dirty;
- branch advances;
- worktree is entered by another shell after plan;
- locked after plan;
- worktree removal succeeds but branch deletion fails;
- squash-merged branch;
- detached review worktree;
- remote-tracking base missing;
- one candidate fails while others remain safe;
- non-interactive without `--yes` or `--dry-run`.

### JSON result shape

```json
{
  "base": {"name": "origin/main", "oid": "...", "fresh": false},
  "removed": [],
  "skipped": [],
  "partial": false
}
```

### Git backend calls

`resolve_comparison_base`, `fetch_exact_ref`, `list_worktrees`, `read_status`, `detect_operation`, `is_ancestor`, `remove_worktree`, `delete_branch_ref_atomic`, `remove_branch_config`.

---

## 8.11 `acre review` — create an isolated GitHub pull-request worktree

### Syntax

```text
acre review <number>
acre review <url>
acre review <number> --stay
acre review <number> --refresh
```

### UX contract

- GitHub support is provided through the installed `gh` CLI.
- Review worktrees are detached by default so they do not claim or collide with the contributor’s branch name.
- Fork pull requests are supported by `gh`.
- The review identity is stored as optional Acre metadata.
- Existing review worktrees are reused.
- Refresh never overwrites dirty review work.
- Refreshing the review that contains the current shell uses the same two-phase shell protocol as current-worktree removal; without shell integration Acre refuses.
- `review` necessarily uses the network unless metadata and objects are already available and a future offline flag is added.

### Flow

```mermaid
flowchart TD
    A[acre review selector] --> B[Discover repository]
    B --> C{gh installed?}
    C -- no --> D[Error with install hint]
    C -- yes --> E[Query PR metadata via gh pr view --json]
    E --> F{Query succeeded?}
    F -- no --> G[Classify auth/not-found/provider failure]
    F -- yes --> H[Derive review path and metadata identity]
    H --> I{Existing review metadata/worktree?}
    I -- no --> J{Destination path free?}
    J -- no --> K[Path conflict error]
    J -- yes --> L[gh pr checkout --detach --worktree path]
    L --> M{Checkout succeeded?}
    M -- no --> N[Classify provider/Git failure]
    M -- yes --> O[Verify detached HEAD equals expected PR head OID]
    O --> P[Write metadata]
    P --> Q[Navigate unless --stay/json]
    I -- yes --> R[Read current review status and HEAD]
    R --> S{Current HEAD equals PR head?}
    S -- yes --> T[Reuse and navigate]
    S -- no --> U{--refresh or interactive approval?}
    U -- no --> V[Show changed-head prompt / leave unchanged]
    U -- yes --> W{Review worktree clean and no operation?}
    W -- no --> X[Refuse refresh; preserve work]
    W -- yes --> WA{Contains current shell?}
    WA -- no --> Y[Remove clean detached review worktree]
    WA -- yes --> WB{Shell bridge available?}
    WB -- no --> WC[Refuse and print move-first instructions]
    WB -- yes --> WD[Create two-phase resume token and move shell safely]
    WD --> Y
    Y --> L
```

### Review path

```text
~/.acre/<host>/<owner>/<repo>/reviews/<number>
```

### Existing-review policy

| State | Behaviour |
|---|---|
| Same head OID | Reuse and navigate |
| New head, clean, `--refresh` | Recreate at new head |
| New head, clean, interactive no flag | Ask whether to refresh |
| New head, dirty | Refuse refresh; show local and remote OIDs |
| PR closed/merged | Allow checkout; show state note |
| Review path exists but not registered/owned | Refuse; never delete it |

### Edge cases

- `gh` absent;
- unauthenticated or insufficient host access;
- selector is not a PR;
- repository remote is not GitHub-compatible;
- enterprise GitHub host;
- fork PR;
- deleted head branch but PR commit remains reachable;
- destination path collision;
- existing review dirty;
- existing review is current shell and refresh requested;
- PR updated during checkout;
- checkout returns a different head OID;
- metadata write failure;
- closed or merged PR;
- shell integration absent;
- JSON mode.

### JSON result shape

```json
{
  "action": "created",
  "pull_request": {
    "number": 1842,
    "title": "Fix checkout race",
    "url": "...",
    "state": "open",
    "base_ref": "main",
    "head_ref": "fix/checkout-race",
    "head_oid": "...",
    "fork": true
  },
  "path": "/abs/path",
  "navigated": false
}
```

### External/backend calls

`gh_pr_view`, `gh_pr_checkout_worktree`, plus normal `list_worktrees`, `read_status`, `detect_operation`, and `resolve_commit` verification.

---

## 8.12 `acre doctor` — diagnose and conservatively repair state

### Syntax

```text
acre doctor
acre doctor --repair
acre doctor --all
acre doctor --all --repair
```

### UX contract

- Without a repository, `doctor` checks the Acre installation and shell integration only.
- Inside a repository, it checks system plus repository/worktrees.
- `--all` checks every known repository.
- `--repair` never deletes a worktree directory or branch.
- Repairs are previewed and confirmed unless `--json`, where repair is disallowed.

### Checks

System:

- Acre state/config/runtime directories and permissions;
- Git executable and supported capabilities;
- shell integration protocol version;
- stale shell runtime files;
- `gh` availability as optional capability.

Repository:

- common directory accessible;
- worktree porcelain parseable;
- registered path exists;
- path’s Git directory links back to expected common directory;
- locked/prunable state;
- duplicate or colliding paths;
- Acre metadata references a real worktree;
- known-repository index path is current;
- creation path root writable;
- stale operation tokens.

### Repairable actions

- run `git worktree repair` for moved worktrees when Acre metadata provides the new path;
- run `git worktree prune --expire now` only after listing **all** prunable registrations it will affect;
- remove orphaned Acre metadata;
- update stale known-repository index entries;
- delete expired Acre runtime/session/operation files owned by the current user;
- regenerate shell integration only through explicit setup guidance, not silently.

### Flow

```mermaid
flowchart TD
    A[acre doctor] --> B[Run system checks]
    B --> C{Repository available or --all?}
    C -- no --> D[Render system report]
    C -- yes --> E[Load repositories]
    E --> F[Run repository/worktree checks]
    F --> G[Classify healthy, warning, error, repairable]
    G --> H{--repair?}
    H -- no --> I[Render report and hints]
    H -- yes --> J[Build exact repair plan]
    J --> K{Any repair actions?}
    K -- no --> L[Nothing to repair]
    K -- yes --> M[Prompt once]
    M --> N[Revalidate]
    N --> O[Apply conservative repairs]
    O --> P[Re-run checks]
    P --> Q[Render repaired / partial report]
```

### Edge cases

- Git too old for a capability;
- corrupt porcelain output from wrapper/alias environment;
- common directory moved;
- linked worktree moved manually;
- linked worktree path missing;
- path exists but is no longer registered;
- locked missing worktree;
- disconnected external drive;
- multiple prunable entries where user requested repair of one;
- concurrent prune/repair;
- permissions prevent repair;
- partial repair.

### JSON result shape

```json
{
  "checks": [],
  "summary": {"ok": 8, "warnings": 1, "errors": 0, "repairable": 1}
}
```

### Git backend calls

`git_version`, capability probes, `list_worktrees`, `show_toplevel`, `git_dir`, `common_dir`, `worktree_prune_preview`, `worktree_prune_apply`, `worktree_repair`.

---

## 8.13 `acre shell init` — emit shell wrapper code

### Syntax

```text
acre shell init bash
acre shell init zsh
acre shell init fish
acre shell init powershell
```

### Flow

```mermaid
flowchart TD
    A[acre shell init shell] --> B[Validate shell enum]
    B --> C{Supported?}
    C -- no --> D[Usage error]
    C -- yes --> E[Render protocol-versioned wrapper]
    E --> F[Write source code only to stdout]
```

### Contract

- stdout is only shell source code;
- stderr is empty on success;
- no repository required;
- generated code contains a protocol version;
- generated code discovers the real binary without recursively calling the wrapper;
- it never evaluates binary-generated shell fragments;
- paths are transferred only through the private NUL directive file;
- unsupported shell exits 2.

### Reference Bash/Zsh wrapper shape

The generated scripts are shell-specific. Bash and Zsh can safely read NUL-delimited fields with `read -d ''`:

```sh
acre() {
  local _acre_bin _acre_file _acre_status _acre_v _acre_action _acre_path _acre_token
  _acre_bin="$(command -v acre)" || return 127
  _acre_file="$(mktemp "${TMPDIR:-/tmp}/acre.XXXXXX")" || return 1
  chmod 600 "$_acre_file" || { rm -f "$_acre_file"; return 1; }

  if [ -z "${ACRE_SHELL_SESSION:-}" ]; then
    ACRE_SHELL_SESSION="$(command "$_acre_bin" __session-id)" || {
      rm -f "$_acre_file"
      return 1
    }
    export ACRE_SHELL_SESSION
  fi

  ACRE_DIRECTIVE_FILE="$_acre_file" command "$_acre_bin" "$@"
  _acre_status=$?

  if [ -s "$_acre_file" ]; then
    exec 9<"$_acre_file"
    IFS= read -r -d '' _acre_v <&9 || _acre_v=""
    IFS= read -r -d '' _acre_action <&9 || _acre_action=""

    if [ "$_acre_v" != "acre-directive-v1" ]; then
      printf '%s\n' 'Acre returned an unsupported shell directive.' >&2
      _acre_status=3
    elif [ "$_acre_action" = "cd" ] && [ "$_acre_status" -eq 0 ]; then
      IFS= read -r -d '' _acre_path <&9 || _acre_path=""
      if [ -n "$_acre_path" ] && [ -d "$_acre_path" ]; then
        builtin cd -- "$_acre_path" || _acre_status=$?
      else
        printf 'Acre navigation target is unavailable: %s\n' "$_acre_path" >&2
        _acre_status=3
      fi
    elif [ "$_acre_action" = "resume-after-cd" ] && [ "$_acre_status" -eq 194 ]; then
      IFS= read -r -d '' _acre_path <&9 || _acre_path=""
      IFS= read -r -d '' _acre_token <&9 || _acre_token=""
      if [ -n "$_acre_path" ] && [ -d "$_acre_path" ]; then
        builtin cd -- "$_acre_path" || _acre_status=$?
        if [ "$_acre_status" -eq 194 ]; then
          command "$_acre_bin" __resume "$_acre_token"
          _acre_status=$?
        fi
      else
        _acre_status=3
      fi
    fi
    exec 9<&-
  fi

  rm -f -- "$_acre_file"
  return "$_acre_status"
}
```

The actual generator must account for Bash/Zsh differences, preserve an existing return status correctly, and install the shell-specific directory-change heartbeat hook. Fish and PowerShell use native byte/file APIs and the same directive semantics. No generated script evaluates text emitted by Acre.

---

## 8.14 `acre completion` — emit completion scripts

### Syntax

```text
acre completion bash
acre completion zsh
acre completion fish
acre completion powershell
```

### Flow

```mermaid
flowchart TD
    A[acre completion shell] --> B[Validate shell enum]
    B --> C{Supported?}
    C -- no --> D[Usage error]
    C -- yes --> E[Generate static command grammar]
    E --> F[Attach dynamic helper calls]
    F --> G[Write completion script only to stdout]
```

### Contract

- stdout is only the completion script;
- no headings or install instructions;
- static command/flag completion plus dynamic exact worktree and branch completion;
- dynamic completion has a strict latency budget and falls back silently to static completion;
- dynamic helper uses machine output, never parses overview text.

---

## 8.15 `acre version` and `acre --version`

### Flow

```mermaid
flowchart TD
    A[version invocation] --> B{Short --version?}
    B -- yes --> C[Print name and semantic version]
    B -- no --> D[Probe Git version]
    D --> E[Print build metadata and Git version]
```

### Contract

`acre --version`:

```text
acre 0.1.0
```

`acre version`:

```text
acre 0.1.0
commit   1a2b3c4
built    2026-08-25
runtime  x86_64-apple-darwin
Git      2.54.0
```

JSON returns semantic version, commit, build date, target, and detected Git version.

---

# 9. Interactive picker contract

Commands using the picker: `go`, `remove`, and potentially `show` when explicitly designed later. In v1, `show` defaults to current rather than a picker.

```text
Go to a worktree

  feature/refund-receipts       2 changes                 here
› hotfix/session-cookie         clean
  feature/checkout-hardening    6 changes              4 ahead
  main                          clean

  type to filter · ↑↓ select · enter go · esc cancel
```

Rules:

- one action per picker invocation;
- no hidden modifier-key actions;
- current row is selectable but produces `Already here`;
- branch names are not truncated until necessary; middle-truncate long names;
- terminal resize redraws without losing filter/selection;
- Esc clears the transient UI and exits 0;
- Ctrl+C clears and exits 130;
- non-TTY never invokes picker;
- accessibility/plain mode uses `>` and textual `current` instead of symbols.

---

# 10. Progress and cancellation

### Delay

Do not display a spinner or step list for operations completing within 250 ms.

After 250 ms, show the current high-level step on stderr:

```text
Creating feature/refunds
  Fetching origin/main
```

Do not print raw Git commands by default.

### Cancellation

- read-only operations: terminate child process group and exit 130;
- fetch before mutation: terminate fetch; no local mutation;
- worktree creation: terminate, then inspect Git registration and path;
- removal: ignore a first interrupt during the smallest irreversible critical section, finish the current safe atomic step, then stop before the next candidate;
- `clean`: completed candidates stay completed; remaining candidates are untouched; exit 130 with summary.

---

# 11. Concurrency and locking

Acre should not invent a daemon, but mutations need process coordination.

Per-repository Acre lock:

```text
$XDG_RUNTIME_DIR/acre/locks/<repo-id>.lock
```

Rules:

- shared/read operations do not require Acre lock;
- `new`, `remove`, `clean`, `review --refresh`, and `doctor --repair` take an exclusive Acre lock;
- lock contains PID, process start identity, command, and timestamp;
- stale lock detection checks process identity, not PID alone;
- timeout is short for interactive use; error identifies the active command;
- the Acre lock does not replace Git’s own locks;
- every fact is still revalidated after lock acquisition because external Git commands may mutate the repository.

---

# 12. Security requirements

- never pass user input through an implicit shell;
- use argv arrays for every Git and `gh` invocation;
- resolve refs to OIDs before commands where an OID is sufficient;
- validate branch names with Git itself;
- canonicalize paths without following an attacker-controlled final symlink during destructive validation;
- compare filesystem identity immediately before removal;
- directive and operation files must be owned by the user and mode 0600;
- never parse localized human Git output when a porcelain/plumbing interface exists;
- set pager off for all child Git commands;
- redact credentials embedded in remote URLs from output and logs;
- trace logging is opt-in and must still redact tokens and credential URLs;
- no repository-controlled executable configuration in v1.

---

# 13. Implementation architecture

Suggested language-neutral interfaces:

```text
GitRunner
RepositoryService
WorktreeService
RefService
StatusService
ComparisonService
SafetyService
NavigationService
ShellBridge
ReviewProvider
MetadataStore
KnownRepositoryIndex
Renderer
PromptService
OperationCoordinator
```

Core data types:

```text
RepositoryContext
WorktreeRecord
WorktreeSelector
HeadState
BranchMetadata
StatusSnapshot
OperationState
ComparisonSnapshot
WorktreeHealth
RemovalPlan
CleanPlan
NavigationDirective
AcreError
```

The CLI layer must not call raw Git directly. All raw commands belong behind the Git backend functions catalogued in `acre-git-backend-catalog.md`.

---

# 14. Acceptance tests by command

Every implementation should have black-box tests for all outcome IDs in `acre-output-catalog.yaml`, plus property/failure tests.

Minimum test families:

- paths with spaces, Unicode, quotes, leading dots, and shell metacharacters;
- branch names with slashes and long components;
- main/master/trunk/custom default branches;
- no remote, one remote, multiple remotes, stale remote HEAD;
- attached, detached, locked, missing, prunable, bare worktrees;
- staged, modified, untracked, conflicted, and submodule states;
- merge/rebase/cherry-pick/revert/bisect in progress;
- branch checked out elsewhere;
- branch changes during preview;
- path replacement race;
- interruption at every mutation step;
- shell integration active/inactive;
- multiple simultaneous shell sessions;
- non-TTY and JSON behaviour;
- provider/auth/network failures for review;
- partial worktree removal/branch deletion;
- corrupt Acre cache and metadata;
- Windows path and executable behaviour;
- detached review refresh.

The output snapshot tests should consume the message catalogue rather than duplicating copy across test files.

---

# 15. One fully expanded example: `acre go feature/refunds`

1. Parse `go` and selector `feature/refunds`.
2. Resolve effective directory from `-C` or current directory.
3. Discover the containing Git working tree.
4. Resolve its common Git directory.
5. Run stable worktree enumeration.
6. Parse every NUL-delimited worktree record.
7. Match exact `refs/heads/feature/refunds`.
8. If no exact branch match, attempt exact unique worktree basename and review identity; never fuzzy-select.
9. If zero matches, return `ACRE_WORKTREE_NOT_FOUND` with suggestions.
10. If multiple matches, return `ACRE_WORKTREE_AMBIGUOUS`.
11. Verify the registered path exists.
12. Verify it is a directory.
13. Ask Git inside the target for its top-level and common directory.
14. Verify the common directory matches the source repository.
15. Calculate the caller’s repository-relative subdirectory.
16. If the same relative directory exists under the target, choose it; otherwise choose target root.
17. If chosen path equals caller’s exact canonical directory, render `Already here` and exit 0.
18. If JSON, return the target and `navigated:false`; do not write a directive.
19. If shell bridge exists:
    - store caller exact directory as previous for this shell session;
    - atomically write the NUL `cd` directive;
    - render `→ feature/refunds/<relative>`;
    - exit 0.
20. Without shell bridge:
    - print target absolute path and copyable `cd` command;
    - exit 3 because the requested navigation could not be completed.
21. At no point run status, fetch, pull, push, checkout, switch, reset, or branch mutation.

---

# 16. Canonical help copy

Root help:

```text
Acre — Git worktrees, finished

Usage:
  acre [options]
  acre <command> [options]

Commands:
  new          Create or reopen a branch worktree
  go           Go to another worktree
  back         Return to the previous Acre location
  show         Inspect a worktree
  path         Print a worktree path
  in           Run a program inside a worktree
  remove       Remove one linked worktree safely
  clean        Remove worktrees fully merged into the base
  review       Check out a GitHub pull request for review
  doctor       Diagnose and repair Acre/Git worktree state
  setup        Install shell navigation and completions
  shell        Generate shell integration
  completion   Generate completion scripts
  version      Show build and runtime information

Options:
  -C, --directory <path>  Run as though started in <path>
      --all               Use all known repositories where supported
      --json              Emit stable JSON; never prompt or navigate
      --no-color          Disable colour
      --plain             Use ASCII-only output
  -h, --help              Show help
  -V, --version           Show the short version

Run `acre <command> --help` for command details.
```

Canonical command-help bodies:

```text
acre new — Create or reopen a branch worktree

Usage:
  acre new <branch> [options]

Options:
      --from <ref>    Start a new branch from this ref; use `.` for current HEAD
      --path <path>   Use a custom worktree path
      --fresh         Refresh the exact remote base before creation
      --stay          Create without entering the worktree
      --json          Emit JSON and imply --stay
  -h, --help          Show help

Examples:
  acre new feature/refunds
  acre new hotfix/payment --from release/2026.08
  acre new experiment --from . --stay
```

```text
acre go — Go to another worktree

Usage:
  acre go [worktree] [options]

Options:
      --all           Select across known repositories
      --json          Resolve only; do not navigate
  -h, --help          Show help

Examples:
  acre go feature/refunds
  acre go
  acre go --all
```

```text
acre back — Return to the previous Acre location

Usage:
  acre back
```

```text
acre show — Inspect a worktree

Usage:
  acre show [worktree] [options]

Options:
      --all           Resolve across known repositories
      --verbose       Include raw OIDs, paths and health details
      --json          Emit structured detail
  -h, --help          Show help
```

```text
acre path — Print a worktree path

Usage:
  acre path [worktree] [options]

Options:
      --all           Resolve across known repositories
      --json          Emit a JSON envelope instead of the raw path
  -h, --help          Show help
```

```text
acre in — Run a program inside a worktree

Usage:
  acre in <worktree> -- <program> [args...]

Acre does not invoke a shell implicitly.
```

```text
acre remove — Remove one linked worktree safely

Usage:
  acre remove [worktree] [options]

Options:
      --dry-run          Show the exact plan without changing anything
      --discard          Authorize discarding local file changes
      --delete-branch    Delete the branch only when fully merged
      --discard-branch   Authorize deleting an unmerged branch
      --unlock           Unlock the worktree as part of removal
      --yes              Skip ordinary confirmation only
  -h, --help             Show help
```

```text
acre clean — Remove worktrees fully merged into the base

Usage:
  acre clean [options]

Options:
      --fresh          Refresh the exact comparison-base ref first
      --dry-run        Show the plan without changing anything
      --yes            Apply the safe plan without prompting
      --verbose        Explain skipped worktrees
      --json           Emit structured results; requires --dry-run or --yes
  -h, --help           Show help
```

```text
acre review — Check out a GitHub pull request for review

Usage:
  acre review <number-or-url> [options]

Options:
      --refresh        Refresh an existing clean review worktree
      --stay           Do not enter the review worktree
      --json           Emit JSON and imply --stay
  -h, --help           Show help
```

```text
acre doctor — Diagnose and repair worktree state

Usage:
  acre doctor [options]

Options:
      --all            Check all known repositories
      --repair         Preview and apply conservative repairs
      --json           Emit structured checks; incompatible with --repair
  -h, --help           Show help
```

```text
acre setup — Install shell navigation and completions

Usage:
  acre setup [options]

Options:
      --shell <shell>  bash, zsh, fish or powershell
      --yes            Apply the managed startup-file update without prompting
  -h, --help           Show help
```

```text
acre shell init — Generate shell integration

Usage:
  acre shell init <bash|zsh|fish|powershell>
```

```text
acre completion — Generate completion scripts

Usage:
  acre completion <bash|zsh|fish|powershell>
```

```text
acre version — Show build and runtime information

Usage:
  acre version [--json]
```

Unknown parser errors use Acre copy rather than a library’s default debug-style output:

```text
Unknown command `gop`

Did you mean:
  go

Run `acre --help`.
```

```text
Unknown option `--fro`

Did you mean:
  --from

Run `acre new --help`.
```

```text
Missing branch name

Usage:
  acre new <branch> [options]
```

# 17. Renderer block grammar

The message catalogue deliberately uses named blocks. Their rendering is fixed:

- suggestion item: two spaces + value;
- match item: two spaces + display name, then indented absolute path on the next line when needed;
- overview row: two-space indent, four-character marker column, name column, status column, comparison column;
- marker values: `here` or empty in normal mode; `*` or empty in plain mode;
- worktree names are middle-truncated only after status fields have retained their minimum width;
- list headings have no trailing colon;
- tables use two-space indentation and aligned value columns, never box drawing;
- section order is stable even when values are absent;
- warning blocks begin with one blank line and contain complete sentences;
- paths are rendered with home-directory contraction only for human display; JSON and `path` remain absolute;
- terminal width below 60 columns switches rows to two-line form instead of crushing columns.

Change summary block:

```text
  {staged_count_phrase}
  {modified_count_phrase}
  {untracked_count_phrase}
  {conflicted_count_phrase}
```

Zero rows are omitted. Overview `N changes` is the unique union of all affected paths, not the sum of category counts.

Clean candidate item:

```text
  {display_name}
    clean · fully merged into {base}
    ignored contents: {ignored_summary}     # only when present
```

Suggestions block:

```text

Closest worktrees:
  {candidate_1}
  {candidate_2}
```

No suggestions means an empty block, including no extra period manipulation beyond the owning template.

# 18. Product decision log

These decisions should not drift accidentally during implementation:

- `new` defaults from the comparison base, not current branch.
- `--from .` is the explicit stacking/current-branch gesture.
- `go` is navigation only.
- `back` toggles one previous exact location per shell.
- `remove` keeps branches by default.
- `clean` deletes only ancestry-proven merged branches.
- squash-merge equivalence is not enough for automatic cleanup.
- no auto-push.
- no auto-pull.
- no auto-fetch except explicit fresh/provider operations.
- no generic force flag.
- no implicit shell execution.
- no automatic pruning during normal discovery.
- no full-screen TUI in v1.
