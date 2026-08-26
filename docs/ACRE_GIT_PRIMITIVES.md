# Acre Git Backend Function Catalogue

**Purpose:** provide the complete grouped set of Git and GitHub CLI operations needed by the Acre v1 behaviour specification. These are language-neutral function contracts, not shell scripts.

The implementation should invoke programs with argv arrays. Command examples below use shell notation only for readability.

---

## 1. Runner rules

Every Git invocation should use:

```text
git -C <repository-or-worktree-path> <args...>
```

Runner environment:

```text
GIT_PAGER=cat
PAGER=cat
LC_ALL=C                 # only for classifying unavoidable human stderr
GIT_OPTIONAL_LOCKS=0     # read-only probes only
```

For interactive network commands, preserve Git credential prompting. For JSON or non-TTY network commands, set `GIT_TERMINAL_PROMPT=0` and return an authentication error rather than hanging.

Never use shell interpolation. Never parse coloured or paged output. Prefer NUL-delimited porcelain or explicit format fields.

A command result type should retain:

```text
argv
cwd
exit_status
stdout_bytes
stderr_bytes
termination_signal
duration
```

Do not include raw argv in user-facing traces until credentials and credential-bearing remote URLs are redacted.

---

# 2. Capability and executable functions

## `git_version() -> GitVersion`

```bash
git --version
```

Parse the trailing semantic-ish version conservatively. Feature support should be capability-probed where practical rather than inferred only from version.

## `probe_worktree_porcelain_z(repo) -> bool`

```bash
git -C <repo> worktree list --porcelain -z
```

Exit 0 and parseable output means supported.

## `probe_worktree_repair(repo) -> bool`

```bash
git -C <repo> worktree repair --help
```

Prefer an argv/help capability probe that does not mutate. Account for Git help attempting to open a man viewer; an alternative is version-gating plus integration tests.

## `gh_version() -> Optional<Version>`

```bash
gh --version
```

## `gh_auth_status(host?) -> AuthState`

```bash
gh auth status [--hostname <host>]
```

Do not parse this for normal review flow if `gh pr view --json` already gives a precise success/failure. Use only in `doctor`.

---

# 3. Repository discovery functions

## `is_inside_work_tree(path) -> bool`

```bash
git -C <path> rev-parse --is-inside-work-tree
```

Expected stdout: `true` or `false` plus newline.

## `is_bare_repository(path) -> bool`

```bash
git -C <path> rev-parse --is-bare-repository
```

## `show_toplevel(path) -> AbsolutePath`

```bash
git -C <path> rev-parse --path-format=absolute --show-toplevel
```

Failure means no working tree or invalid repository.

## `git_dir(path) -> AbsolutePath`

```bash
git -C <path> rev-parse --path-format=absolute --git-dir
```

## `common_dir(path) -> AbsolutePath`

```bash
git -C <path> rev-parse --path-format=absolute --git-common-dir
```

## `show_prefix(path) -> RelativePath`

```bash
git -C <path> rev-parse --show-prefix
```

This is useful for preserving repository-relative subdirectories. Prefer filesystem-safe relative path calculation from canonical top-level where possible; Git’s output is the semantic fallback.

## `resolve_git_dir(path_to_dot_git_or_dir) -> AbsolutePath`

```bash
git rev-parse --resolve-git-dir <path>
```

Git may return a relative path here even when other `rev-parse` path options support absolute output. Resolve a relative result against the command working directory, then canonicalize it. Useful for health validation of linked worktree `.git` files.

---

# 4. Configuration and remote functions

## `config_get(repo, key) -> Optional<bytes>`

```bash
git -C <repo> config --null --get <key>
```

Exit 1 means absent. Do not trim arbitrary byte content except the terminating NUL.

## `config_get_all(repo, key) -> list<bytes>`

```bash
git -C <repo> config --null --get-all <key>
```

## `list_remotes(repo) -> list<string>`

```bash
git -C <repo> remote
```

Remote names cannot contain newline under Git ref naming constraints; line parsing is acceptable here.

## `remote_urls(repo, remote) -> list<string>`

```bash
git -C <repo> remote get-url --all <remote>
```

Redact userinfo credentials before display.

## `remote_head(repo, remote) -> Optional<RefName>`

```bash
git -C <repo> symbolic-ref --quiet --short refs/remotes/<remote>/HEAD
```

Expected example: `origin/main`.

## `branch_upstream(repo, branch) -> Optional<UpstreamMetadata>`

```bash
git -C <repo> for-each-ref \
  --format='%(refname)%00%(objectname)%00%(upstream)%00%(upstream:remotename)%00%(upstream:remoteref)%00%(upstream:track)%00' \
  refs/heads/<branch>
```

Parse one newline-terminated record containing NUL fields. Ref names cannot contain NUL or newline.

## `primary_remote(repo) -> Optional<string>`

No single Git command defines Acre’s policy. Implement:

1. `config_get("acre.remote")`;
2. `origin` if present in `list_remotes`;
3. sole remote if exactly one;
4. otherwise none.

---

# 5. Worktree enumeration and health

## `list_worktrees(repo, expire=None) -> list<WorktreeRecord>`

```bash
git -C <repo> worktree list --porcelain -z [--expire <time>]
```

Record grammar:

```text
worktree <path>\0
HEAD <oid>\0
branch <full-ref>\0      # attached only
bare\0                   # bare main only
detached\0               # detached only
locked [reason]\0        # optional
prunable [reason]\0      # optional
\0                       # record terminator
```

Never parse default `git worktree list` columns.

## `validate_worktree_path(record) -> WorktreeHealth`

For an existing path:

```bash
git -C <record.path> rev-parse --path-format=absolute --show-toplevel
git -C <record.path> rev-parse --path-format=absolute --git-common-dir
git -C <record.path> rev-parse --path-format=absolute --git-dir
```

Validate:

- top-level equals registered canonical path;
- common directory equals repository common directory;
- Git directory identity matches expected linked/main role;
- final path has not been replaced by a symlink or different filesystem object between plan and mutation.

## `worktree_lock(repo, path, reason?)`

```bash
git -C <repo> worktree lock [--reason <reason>] <path>
```

## `worktree_unlock(repo, path)`

```bash
git -C <repo> worktree unlock <path>
```

## `worktree_prune_preview(repo) -> list<PrunableRecord>`

Use worktree porcelain with `--expire now` as the structured source:

```bash
git -C <repo> worktree list --porcelain -z --expire now
```

Optional diagnostic text for the human repair plan:

```bash
git -C <repo> worktree prune --dry-run --verbose --expire now
```

Do not make the human text the authority.

## `worktree_prune_apply(repo)`

```bash
git -C <repo> worktree prune --verbose --expire now
```

This affects all currently prunable, unlocked registrations. Therefore `doctor --repair` must preview and revalidate the full set immediately before calling it.

## `worktree_repair(repo, paths)`

```bash
git -C <repo> worktree repair <absolute-path>...
```

With no paths, repairs links after moving the main repository where possible:

```bash
git -C <repo> worktree repair
```

---

# 6. Ref validation and resolution

## `validate_branch_name(repo, branch) -> bool`

```bash
git -C <repo> check-ref-format --branch <branch>
```

Use Git’s own validation. Do not duplicate it with a regex.

## `resolve_commit(repo, revision) -> Optional<Oid>`

```bash
git -C <repo> rev-parse --verify --quiet --end-of-options '<revision>^{commit}'
```

Construct the peeling suffix as one argv value. Exit 1 means not resolvable; other nonzero is an error.

## `local_branch(repo, branch) -> Optional<BranchRecord>`

```bash
git -C <repo> for-each-ref \
  --format='%(refname)%00%(objectname)%00%(upstream)%00%(upstream:remotename)%00%(upstream:remoteref)%00' \
  refs/heads/<branch>
```

Zero records means absent; one record means present.

## `local_branch_oid(repo, branch) -> Optional<Oid>`

```bash
git -C <repo> rev-parse --verify --quiet --end-of-options refs/heads/<branch>^{commit}
```

## `list_local_branches(repo) -> list<BranchRecord>`

```bash
git -C <repo> for-each-ref \
  --format='%(refname)%00%(refname:short)%00%(objectname)%00%(upstream)%00' \
  refs/heads/
```

## `remote_branch_matches(repo, branch) -> list<RemoteBranchRecord>`

```bash
git -C <repo> for-each-ref \
  --format='%(refname)%00%(refname:short)%00%(objectname)%00%(symref)%00' \
  refs/remotes/
```

Filter records whose short ref is `<remote>/<branch>`. Exclude symbolic remote HEAD records where `%(symref)` is non-empty.

## `current_branch(worktree) -> Optional<string>`

```bash
git -C <worktree> symbolic-ref --quiet --short HEAD
```

Exit 1 means detached, not an error.

## `head_oid(worktree) -> Optional<Oid>`

```bash
git -C <worktree> rev-parse --verify --quiet HEAD^{commit}
```

An unborn branch produces no OID.

## `ref_exists(repo, full_ref) -> bool`

```bash
git -C <repo> show-ref --verify --quiet <full-ref>
```

Use only with internally constructed full refs.

---

# 7. Comparison-base resolution

## `resolve_comparison_base(repo) -> ResolvedRef`

Policy implementation; individual Git calls:

1. `config_get(repo, "acre.base")`, then `resolve_commit`;
2. `primary_remote`, then `remote_head`, then `resolve_commit`;
3. `config_get(repo, "init.defaultBranch")`, then local branch lookup;
4. local branches `main`, `master`, `trunk` in that order;
5. sole local branch;
6. fail with candidate branch list.

Return both display name and immutable OID. Never carry only a mutable ref into a destructive plan.

## `resolve_explicit_base(repo, value, current_worktree) -> ResolvedRef`

- `.`: `head_oid(current_worktree)` and display current branch or short OID;
- otherwise `resolve_commit(value)`;
- retain user spelling for display after verification.

---

# 8. Status and operation functions

## `read_status(worktree) -> StatusSnapshot`

```bash
git -C <worktree> status \
  --porcelain=v2 \
  -z \
  --branch \
  --untracked-files=all
```

Parse NUL records:

- `# branch.oid`;
- `# branch.head`;
- `# branch.upstream`;
- `# branch.ab +A -B`;
- `1` ordinary changed entry;
- `2` renamed/copied entry plus second path field;
- `u` unmerged entry;
- `?` untracked;
- `!` ignored, normally absent because ignored files were not requested.

Derive unique-file counts:

```text
staged       index status != '.'
modified     worktree status != '.'
untracked    '?' records
conflicted   'u' records or unmerged XY state
changed      union of staged, modified, untracked, conflicted paths
```

A path can contribute to staged and modified but only once to changed.

## `detect_operation(worktree) -> OperationState`

Use paths resolved through Git rather than hard-coding `.git` layout:

```bash
git -C <worktree> rev-parse --git-path MERGE_HEAD
git -C <worktree> rev-parse --git-path CHERRY_PICK_HEAD
git -C <worktree> rev-parse --git-path REVERT_HEAD
git -C <worktree> rev-parse --git-path BISECT_LOG
git -C <worktree> rev-parse --git-path rebase-merge
git -C <worktree> rev-parse --git-path rebase-apply
```

Then inspect filesystem existence safely. Priority:

1. rebase;
2. merge;
3. cherry-pick;
4. revert;
5. bisect.

Conflicts are a status property and may accompany these operations.

## `latest_commit(worktree) -> Optional<CommitSummary>`

```bash
git -C <worktree> log -1 --format='%H%x00%h%x00%s%x00%aI%x00%an%x00'
```

## `ignored_entries(worktree, limit) -> IgnoredInventory`

Use a bounded structured listing before destructive plans:

```bash
git -C <worktree> ls-files \
  --others \
  --ignored \
  --exclude-standard \
  --directory \
  -z
```

Parse NUL paths and stop collecting display entries after the configured limit while continuing only as needed to know truncation. Treat this as removal inventory, not Git dirtiness. Large dependency directories should appear as directory entries where Git can collapse them.

## `diff_name_status` (diagnostics only)

```bash
git -C <worktree> diff --name-status -z
git -C <worktree> diff --cached --name-status -z
```

Status porcelain is the normal authority; these are useful for typed destructive confirmation detail.

---

# 9. History and safety functions

## `ahead_behind(repo, base_oid, head_oid) -> {behind, ahead}`

```bash
git -C <repo> rev-list --left-right --count <base-oid>...<head-oid>
```

With base on the left and head on the right:

- first count = commits only on base = `behind`;
- second count = commits only on head = `ahead`.

## `is_ancestor(repo, ancestor_oid, descendant_oid) -> TriState`

```bash
git -C <repo> merge-base --is-ancestor <ancestor-oid> <descendant-oid>
```

- 0 = true;
- 1 = false;
- any other status = error/unknown, never false.

For safe cleanup, call with branch tip as ancestor and base tip as descendant.

## `merge_base(repo, a_oid, b_oid) -> list<Oid>`

```bash
git -C <repo> merge-base --all <a-oid> <b-oid>
```

Useful for display and future features; not required for ancestry-safe cleanup.

## `patch_equivalent_commits` (display/diagnostic only)

```bash
git -C <repo> rev-list --cherry-pick --right-only --no-merges <base-oid>...<branch-oid>
```

Do **not** use this as automatic cleanup proof in v1. Patch equivalence and squash merge inference are informative, not equivalent to preserving branch topology or all work.

---

# 10. Worktree creation functions

All destination paths are absolute, prevalidated, and absent.

## `create_worktree_existing_branch(repo, path, branch)`

Preconditions:

- valid local branch;
- not checked out in another worktree;
- path absent.

```bash
git -C <repo> worktree add --quiet <absolute-path> <branch>
```

Use the validated short/full branch spelling, not `refs/heads/<branch>`: passing the full ref can be treated as a detached commit-ish by Git.

## `create_worktree_new_branch(repo, path, branch, base_oid)`

```bash
git -C <repo> worktree add --quiet -b <branch> <absolute-path> <base-oid>
```

`base_oid` eliminates ambiguous or option-like user ref syntax.

## `create_worktree_tracking_branch(repo, path, branch, remote_short_ref)`

```bash
git -C <repo> worktree add --quiet --track -b <branch> <absolute-path> <remote>/<branch>
```

Pre-resolve and verify the exact remote-tracking ref and OID. If Git’s tracking setup semantics vary, an alternative is:

1. create from exact remote-tracking OID;
2. `git branch --set-upstream-to=<remote>/<branch> <branch>`.

## `verify_worktree_registration(repo, path, expected_branch?, expected_oid)`

Re-run:

```bash
git -C <repo> worktree list --porcelain -z
git -C <path> rev-parse --verify HEAD^{commit}
git -C <path> symbolic-ref --quiet --short HEAD
```

Do this after creation and after interrupted creation.

## `set_branch_upstream(repo, branch, upstream)`

```bash
git -C <repo> branch --set-upstream-to=<upstream> <branch>
```

No push occurs.

---

# 11. Network fetch functions

## `fetch_exact_remote_branch(repo, remote, branch)`

```bash
git -C <repo> fetch \
  --no-tags \
  <remote> \
  +refs/heads/<branch>:refs/remotes/<remote>/<branch>
```

Properties:

- updates one remote-tracking branch;
- allows legitimate remote force-push update through leading `+`;
- does not prune unrelated refs;
- does not fetch tags;
- does not merge, rebase, or update a local branch.

## `fetch_upstream_for_local_branch(repo, branch_metadata)`

Use the upstream remote name and remote ref reported by `for-each-ref`:

```bash
git -C <repo> fetch \
  --no-tags \
  <remote-name> \
  +<upstream-remoteref>:<upstream-local-tracking-ref>
```

Do not derive the remote ref by string splitting when Git supplies it.

---

# 12. Removal and branch deletion functions

## `remove_worktree(repo, path, force_internal)`

Normal:

```bash
git -C <repo> worktree remove <absolute-path>
```

After Acre independently validates user-authorized discard or clean submodule state:

```bash
git -C <repo> worktree remove --force <absolute-path>
```

Acre never maps a generic public `--force` directly to this flag.

## `delete_branch_ref_atomic(repo, branch, expected_oid)`

```bash
git -C <repo> update-ref -d refs/heads/<branch> <expected-oid>
```

The expected old OID makes deletion atomic against concurrent branch movement. Exit failure means branch changed or disappeared; report partial state rather than retrying destructively.

## `remove_branch_config(repo, branch)`

```bash
git -C <repo> config --remove-section branch.<branch>
```

Exit 5/1 for a missing section is benign. Invoke only after ref deletion. Ensure branch input has already passed Git branch validation; still pass as one argv.

## `branch_delete_porcelain_fallback`

Avoid `git branch -D` as the primary deletion primitive because it cannot atomically require an expected old OID. It may be used only as a carefully tested compatibility fallback after revalidation, with the safety limitation documented.

---

# 13. GitHub pull-request provider functions

## `gh_pr_view(repo, selector) -> PullRequestMetadata`

```bash
gh pr view <selector> \
  --json number,title,url,state,isDraft,baseRefName,baseRefOid,headRefName,headRefOid,headRepository,headRepositoryOwner,isCrossRepository
```

Run with cwd at the repository or pass explicit `-R <host/owner/repo>` when Acre has resolved it.

Classify failures:

- executable absent;
- authentication/host access;
- PR not found;
- selector invalid;
- network/provider error.

Prefer `gh` exit/error structure where available; otherwise classify stable known cases under `LC_ALL=C` and retain a generic provider error fallback.

## `gh_pr_checkout_worktree(repo, selector, path)`

```bash
gh pr checkout <selector> --detach --worktree <absolute-path>
```

For an explicit repository:

```bash
gh pr checkout <selector> --detach --worktree <absolute-path> -R <host/owner/repo>
```

Capture output. Acre renders its own result and verifies:

```bash
git -C <path> rev-parse --verify HEAD^{commit}
git -C <path> symbolic-ref --quiet HEAD   # must be detached / exit 1
```

## `gh_repo_identity(repo)` (optional)

```bash
gh repo view --json nameWithOwner,url
```

Use remote URL parsing first when reliable; `gh` can resolve enterprise identities where needed.

---

# 14. Candidate and suggestion functions

These are not raw Git mutations but rely on backend reads.

## `available_ref_candidates(repo)`

Combine:

```bash
git -C <repo> for-each-ref --format='%(refname)%00%(refname:short)%00%(objectname)%00' refs/heads/ refs/remotes/ refs/tags/
```

Filter remote symbolic HEAD refs and redact noise. This powers base-not-found suggestions.

## `worktree_selector_candidates(repo)`

Derived entirely from parsed `list_worktrees` plus Acre review metadata. Never invoke `git branch` human output.

---

# 15. Function-to-command matrix

| Backend function | acre | new | go | back | show | path | in | remove | clean | review | doctor |
|---|:--:|:--:|:--:|:--:|:--:|:--:|:--:|:--:|:--:|:--:|:--:|
| discover repository | ✓ | ✓ | ✓ |  | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | optional |
| list worktrees | ✓ | ✓ | ✓ |  | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| resolve comparison base | ✓ | ✓ |  |  | ✓ |  |  | optional | ✓ |  | ✓ |
| read status | ✓ | postcheck |  |  | ✓ |  |  | ✓ | ✓ | ✓ | ✓ |
| detect operation | ✓ |  |  |  | ✓ |  |  | ✓ | ✓ | ✓ | ✓ |
| ahead/behind | ✓ |  |  |  | ✓ |  |  |  | optional |  | optional |
| is ancestor | ✓ |  |  |  | ✓ |  |  | branch delete | ✓ |  | optional |
| create worktree |  | ✓ |  |  |  |  |  |  |  | via gh |  |
| fetch exact ref |  | `--fresh` |  |  |  |  |  |  | `--fresh` | provider |  |
| remove worktree |  | rollback only |  |  |  |  |  | ✓ | ✓ | refresh |  |
| atomic branch delete |  | rollback only |  |  |  |  |  | optional | ✓ |  |  |
| prune/repair |  |  |  |  |  |  |  |  |  |  | ✓ |

---

# 16. Raw Git commands inventory

This is the deduplicated command inventory the implementation may need:

```text
git --version
git -C P rev-parse --is-inside-work-tree
git -C P rev-parse --is-bare-repository
git -C P rev-parse --path-format=absolute --show-toplevel
git -C P rev-parse --path-format=absolute --git-dir
git -C P rev-parse --path-format=absolute --git-common-dir
git -C P rev-parse --show-prefix
git rev-parse --resolve-git-dir P
git -C R config --null --get KEY
git -C R config --null --get-all KEY
git -C R config --remove-section SECTION
git -C R remote
git -C R remote get-url --all REMOTE
git -C R symbolic-ref --quiet --short refs/remotes/REMOTE/HEAD
git -C W symbolic-ref --quiet --short HEAD
git -C R worktree list --porcelain -z
git -C R worktree list --porcelain -z --expire now
git -C R worktree add --quiet PATH BRANCH
git -C R worktree add --quiet -b BRANCH PATH BASE_OID
git -C R worktree add --quiet --track -b BRANCH PATH REMOTE/BRANCH
git -C R worktree remove PATH
git -C R worktree remove --force PATH
git -C R worktree lock --reason REASON PATH
git -C R worktree unlock PATH
git -C R worktree prune --dry-run --verbose --expire now
git -C R worktree prune --verbose --expire now
git -C R worktree repair [PATH...]
git -C R check-ref-format --branch BRANCH
git -C R rev-parse --verify --quiet --end-of-options REV^{commit}
git -C R show-ref --verify --quiet FULL_REF
git -C R for-each-ref --format=FORMAT PREFIX...
git -C W status --porcelain=v2 -z --branch --untracked-files=all
git -C W ls-files --others --ignored --exclude-standard --directory -z
git -C W rev-parse --git-path NAME
git -C W log -1 --format=FORMAT
git -C W diff --name-status -z
git -C W diff --cached --name-status -z
git -C R rev-list --left-right --count BASE...HEAD
git -C R rev-list --cherry-pick --right-only --no-merges BASE...HEAD
git -C R merge-base --is-ancestor A B
git -C R merge-base --all A B
git -C R fetch --no-tags REMOTE +SRC:DST
git -C R branch --set-upstream-to=UPSTREAM BRANCH
git -C R update-ref -d refs/heads/BRANCH EXPECTED_OID
gh --version
gh auth status [--hostname HOST]
gh pr view SELECTOR --json FIELDS
gh pr checkout SELECTOR --detach --worktree PATH [-R REPO]
gh repo view --json nameWithOwner,url
```

No `git pull`, `git push`, `git switch`, `git checkout`, `git reset --hard`, `git clean -fd`, or `git stash` is required by Acre v1.

Active Acre-shell detection is not a Git command. It comes from the shell-session heartbeat store and is consulted before `remove` and `clean`. It is explicitly best-effort for integrated shells and never authorizes process termination.
