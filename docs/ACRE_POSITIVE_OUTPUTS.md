# Acre Positive Output Gallery

Every success, no-op, prompt, warning, and delayed-progress variant from `ACRE_OUTPUT_CATALOG.yaml` is shown here with its stable message ID. The pseudo-HTML tags are presentation instructions; they are not printed literally.

`template` in the YAML remains the original plain copy. `styled_template` adds only presentation intent. JSON, raw paths, generated shell/completion source, and child-process output are unstyled.

# `acre` overview outputs

## `overview.local`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold>{repository_name}</bold>
{comparison_line}

{rows_block}

{summary_line}{warnings_block}
```

**Representative render**

```text
<bold>commsee</bold>
compared with <blue>origin/main</blue>

  here  <blue>feature/refunds</blue>       2 changes       3 ahead
        main                          clean
        <blue>renovate/typescript</blue>      clean            merged

3 worktrees · 1 ready to clean
```

## `overview.global`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
{repository_blocks}

{global_summary}{warnings_block}
```

**Representative render**

```text
<bold>commsee</bold>
  here  <blue>feature/refunds</blue>       2 changes       3 ahead
        main                          clean

<bold>sage</bold>
        <blue>rust-rewrite</blue>          4 changes       8 ahead

8 worktrees across 3 repositories
```

## `overview.no_known_repositories`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold>No known repositories</bold>

Run Acre inside a Git repository first. Acre will add it to the global index automatically.
```

## `overview.bare_empty`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold>{repository_name}</bold>

  bare repository

No linked worktrees.
```

**Representative render**

```text
<bold>commsee</bold>

  bare repository

No linked worktrees.
```

# `setup` output variants

## `setup.confirm_install`

**Kind:** `prompt` · **stream:** `tty` · **exit:** `0`

**Canonical styled template**

```text
<bold>Acre setup</bold>

Shell
  <blue>{shell}</blue> detected

Acre will add this managed block to:

  <dim>{startup_file}</dim>

{managed_block}

<bold>Install it? [Y/n]</bold> 
```

**Representative render**

```text
<bold>Acre setup</bold>

Shell
  <blue>zsh</blue> detected

Acre will add this managed block to:

  <dim>/Users/brayden/.zshrc</dim>

# >>> acre >>>
eval "$(acre shell init zsh)"
# <<< acre <<<

<bold>Install it? [Y/n]</bold> 
```

## `setup.confirm_update`

**Kind:** `prompt` · **stream:** `tty` · **exit:** `0`

**Canonical styled template**

```text
<bold>Acre setup</bold>

An older Acre block exists in:

  <dim>{startup_file}</dim>

<bold>Update it? [Y/n]</bold> 
```

**Representative render**

```text
<bold>Acre setup</bold>

An older Acre block exists in:

  <dim>/Users/brayden/.zshrc</dim>

<bold>Update it? [Y/n]</bold> 
```

## `setup.installed`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><green>Installed Acre</green></bold> for <blue>{shell}</blue>

  <green>✓</green> shell navigation
  <green>✓</green> command completions

Run `<blue>{reload_command}</blue>` to activate it in this shell.
```

**Representative render**

```text
<bold><green>Installed Acre</green></bold> for <blue>zsh</blue>

  <green>✓</green> shell navigation
  <green>✓</green> command completions

Run `<blue>exec zsh</blue>` to activate it in this shell.
```

## `setup.updated`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><green>Updated Acre</green></bold> for <blue>{shell}</blue>

Run `<blue>{reload_command}</blue>` to reload this shell.
```

**Representative render**

```text
<bold><green>Updated Acre</green></bold> for <blue>zsh</blue>

Run `<blue>exec zsh</blue>` to reload this shell.
```

## `setup.already_installed`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><green>Acre is already set up</green></bold> for <blue>{shell}</blue>

  <dim>{startup_file}</dim>
```

**Representative render**

```text
<bold><green>Acre is already set up</green></bold> for <blue>zsh</blue>

  <dim>/Users/brayden/.zshrc</dim>
```

## `setup.cancelled`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold>Setup cancelled</bold>

Nothing was changed.
```

# `new` output variants

## `new.created_entered`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><green>Created</green></bold> <blue>{branch}</blue> from <blue>{base}</blue>
<green>→</green> <bold><blue>{navigation_display}</blue></bold>
```

**Representative render**

```text
<bold><green>Created</green></bold> <blue>feature/refunds</blue> from <blue>origin/main</blue>
<green>→</green> <bold><blue>feature/refunds/apps/web/domains/payments</blue></bold>
```

## `new.created_stayed`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><green>Created</green></bold> <blue>{branch}</blue> from <blue>{base}</blue>
  <dim>{path}</dim>
```

**Representative render**

```text
<bold><green>Created</green></bold> <blue>feature/refunds</blue> from <blue>origin/main</blue>
  <dim>/Users/brayden/.acre/github.com/acme/commsee/feature-refunds</dim>
```

## `new.created_manual_cd`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><green>Created</green></bold> <blue>{branch}</blue> from <blue>{base}</blue>
  <dim>{path}</dim>

<yellow>Acre cannot move this shell without shell integration.</yellow>

Run:
  <blue>cd {quoted_path}</blue>

Install navigation with `<blue>acre setup</blue>`.
```

**Representative render**

```text
<bold><green>Created</green></bold> <blue>feature/refunds</blue> from <blue>origin/main</blue>
  <dim>/Users/brayden/.acre/github.com/acme/commsee/feature-refunds</dim>

<yellow>Acre cannot move this shell without shell integration.</yellow>

Run:
  <blue>cd '/Users/brayden/.acre/github.com/acme/commsee/feature-refunds'</blue>

Install navigation with `<blue>acre setup</blue>`.
```

## `new.opened_entered`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><green>Opened</green></bold> existing branch <blue>{branch}</blue>
<green>→</green> <bold><blue>{navigation_display}</blue></bold>
```

**Representative render**

```text
<bold><green>Opened</green></bold> existing branch <blue>feature/refunds</blue>
<green>→</green> <bold><blue>feature/refunds/apps/web/domains/payments</blue></bold>
```

## `new.opened_stayed`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><green>Opened</green></bold> existing branch <blue>{branch}</blue>
  <dim>{path}</dim>
```

**Representative render**

```text
<bold><green>Opened</green></bold> existing branch <blue>feature/refunds</blue>
  <dim>/Users/brayden/.acre/github.com/acme/commsee/feature-refunds</dim>
```

## `new.opened_manual_cd`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><green>Opened</green></bold> existing branch <blue>{branch}</blue>
  <dim>{path}</dim>

<yellow>Acre cannot move this shell without shell integration.</yellow>

Run:
  <blue>cd {quoted_path}</blue>

Install navigation with `<blue>acre setup</blue>`.
```

**Representative render**

```text
<bold><green>Opened</green></bold> existing branch <blue>feature/refunds</blue>
  <dim>/Users/brayden/.acre/github.com/acme/commsee/feature-refunds</dim>

<yellow>Acre cannot move this shell without shell integration.</yellow>

Run:
  <blue>cd '/Users/brayden/.acre/github.com/acme/commsee/feature-refunds'</blue>

Install navigation with `<blue>acre setup</blue>`.
```

## `new.tracking_entered`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><green>Created</green></bold> <blue>{branch}</blue> tracking <blue>{upstream}</blue>
<green>→</green> <bold><blue>{navigation_display}</blue></bold>
```

**Representative render**

```text
<bold><green>Created</green></bold> <blue>feature/refunds</blue> tracking <blue>origin/feature/refunds</blue>
<green>→</green> <bold><blue>feature/refunds/apps/web/domains/payments</blue></bold>
```

## `new.tracking_stayed`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><green>Created</green></bold> <blue>{branch}</blue> tracking <blue>{upstream}</blue>
  <dim>{path}</dim>
```

**Representative render**

```text
<bold><green>Created</green></bold> <blue>feature/refunds</blue> tracking <blue>origin/feature/refunds</blue>
  <dim>/Users/brayden/.acre/github.com/acme/commsee/feature-refunds</dim>
```

## `new.tracking_manual_cd`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><green>Created</green></bold> <blue>{branch}</blue> tracking <blue>{upstream}</blue>
  <dim>{path}</dim>

<yellow>Acre cannot move this shell without shell integration.</yellow>

Run:
  <blue>cd {quoted_path}</blue>

Install navigation with `<blue>acre setup</blue>`.
```

**Representative render**

```text
<bold><green>Created</green></bold> <blue>feature/refunds</blue> tracking <blue>origin/feature/refunds</blue>
  <dim>/Users/brayden/.acre/github.com/acme/commsee/feature-refunds</dim>

<yellow>Acre cannot move this shell without shell integration.</yellow>

Run:
  <blue>cd '/Users/brayden/.acre/github.com/acme/commsee/feature-refunds'</blue>

Install navigation with `<blue>acre setup</blue>`.
```

## `new.relative_directory_missing`

**Kind:** `warning` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><yellow>The previous subdirectory does not exist in this worktree, so Acre opened its root.</yellow></bold>
```

## `new.metadata_warning`

**Kind:** `warning` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><yellow>The worktree is ready, but Acre could not save optional creation metadata:</yellow></bold>
  {reason}
```

**Representative render**

```text
<bold><yellow>The worktree is ready, but Acre could not save optional creation metadata:</yellow></bold>
  permission denied while writing the optional metadata file
```

## `progress.new.fetching`

**Kind:** `progress` · **stream:** `stderr` · **exit:** `0`

**Canonical styled template**

```text
<dim><blue>Fetching <blue>{base}</blue></blue></dim>
```

**Representative render**

```text
<dim><blue>Fetching <blue>origin/main</blue></blue></dim>
```

## `progress.new.creating`

**Kind:** `progress` · **stream:** `stderr` · **exit:** `0`

**Canonical styled template**

```text
<dim><blue>Creating <blue>{branch}</blue></blue></dim>
```

**Representative render**

```text
<dim><blue>Creating <blue>feature/refunds</blue></blue></dim>
```

## `progress.new.checking_out`

**Kind:** `progress` · **stream:** `stderr` · **exit:** `0`

**Canonical styled template**

```text
<dim><blue>Checking out files</blue></dim>
```

# `go` output variants

## `go.entered`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<green>→</green> <bold><blue>{navigation_display}</blue></bold>
```

**Representative render**

```text
<green>→</green> <bold><blue>feature/refunds/apps/web/domains/payments</blue></bold>
```

## `go.already_here`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><green>Already here</green></bold>
  <dim>{path}</dim>
```

**Representative render**

```text
<bold><green>Already here</green></bold>
  <dim>/Users/brayden/.acre/github.com/acme/commsee/feature-refunds</dim>
```

## `go.relative_directory_missing`

**Kind:** `warning` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><yellow>The matching subdirectory does not exist in <blue>{display_name}</blue>, so Acre opened its root.</yellow></bold>
```

**Representative render**

```text
<bold><yellow>The matching subdirectory does not exist in <blue>feature/refunds</blue>, so Acre opened its root.</yellow></bold>
```

## `go.cancelled`

**Kind:** `success` · **stream:** `none` · **exit:** `0`

```text
<no output>
```

# `back` output variants

## `back.entered`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<green>→</green> <bold><blue>{navigation_display}</blue></bold>
```

**Representative render**

```text
<green>→</green> <bold><blue>feature/refunds/apps/web/domains/payments</blue></bold>
```

# `show` output variants

## `show.attached`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><blue>{branch}</blue></bold>

{identity_rows}

{changes_section}{operation_section}{history_section}{latest_commit_section}{health_section}
```

**Representative render**

```text
<bold><blue>feature/refunds</blue></bold>

  Path          <dim>~/.acre/github.com/acme/commsee/feature-refunds</dim>
  Branch        <blue>feature/refunds</blue>
  Compared with <blue>origin/main</blue>
  Upstream      not published


Changes
  modified     <cyan>1 file</cyan>
  untracked    <cyan>1 file</cyan>

History
  ahead        <cyan>3 commits</cyan>
  behind       0 commits

Latest commit
  <yellow>917d63a</yellow>  Add initial refund service
Health
  <green>healthy</green>

```

## `show.detached`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold>detached at <yellow>{short_oid}</yellow></bold>

{identity_rows}

{changes_section}{operation_section}{history_section}{latest_commit_section}{health_section}
```

**Representative render**

```text
<bold>detached at <yellow>b173f02</yellow></bold>

  Path          <dim>~/.acre/github.com/acme/commsee/feature-refunds</dim>
  Branch        <blue>feature/refunds</blue>
  Compared with <blue>origin/main</blue>
  Upstream      not published


Changes
  modified     <cyan>1 file</cyan>
  untracked    <cyan>1 file</cyan>

History
  ahead        <cyan>3 commits</cyan>
  behind       0 commits

Latest commit
  <yellow>917d63a</yellow>  Add initial refund service
Health
  <green>healthy</green>

```

## `show.review`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><magenta>PR #{number}</magenta> · {title}</bold>

{identity_rows}

{changes_section}{operation_section}{history_section}{latest_commit_section}{health_section}
```

**Representative render**

```text
<bold><magenta>PR #1842</magenta> · Fix checkout race</bold>

  Path          <dim>~/.acre/github.com/acme/commsee/feature-refunds</dim>
  Branch        <blue>feature/refunds</blue>
  Compared with <blue>origin/main</blue>
  Upstream      not published


Changes
  modified     <cyan>1 file</cyan>
  untracked    <cyan>1 file</cyan>

History
  ahead        <cyan>3 commits</cyan>
  behind       0 commits

Latest commit
  <yellow>917d63a</yellow>  Add initial refund service
Health
  <green>healthy</green>

```

## `show.missing`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><yellow>{display_name}</yellow></bold>

  Path       <dim>{path}</dim>
  State      <yellow>missing</yellow>
  Git        still registered

Run `<blue>acre doctor</blue>` to inspect repair or pruning options.
```

**Representative render**

```text
<bold><yellow>feature/refunds</yellow></bold>

  Path       <dim>/Users/brayden/.acre/github.com/acme/commsee/feature-refunds</dim>
  State      <yellow>missing</yellow>
  Git        still registered

Run `<blue>acre doctor</blue>` to inspect repair or pruning options.
```

## `show.status_unavailable`

**Kind:** `warning` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><yellow>Status</yellow></bold>
  unavailable · {reason}
```

**Representative render**

```text
<bold><yellow>Status</yellow></bold>
  unavailable · permission denied while writing the optional metadata file
```

# `path` output variants

## `path.success`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
{absolute_path}

```

**Representative render**

```text
/Users/brayden/.acre/github.com/acme/commsee/feature-refunds

```

# `acre in`

`acre in` has deliberately **no Acre success output**. The child owns stdin, stdout, stderr, and the final exit status. A successful `acre in feature/refunds -- pnpm test` looks exactly like running `pnpm test` in that worktree.

# `remove` output variants

## `remove.dry_run_keep`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold>Would remove worktree</bold>
  <dim>{path}</dim>

Would keep branch
  <blue>{branch}</blue>

Nothing was changed.
```

**Representative render**

```text
<bold>Would remove worktree</bold>
  <dim>/Users/brayden/.acre/github.com/acme/commsee/feature-refunds</dim>

Would keep branch
  <blue>feature/refunds</blue>

Nothing was changed.
```

## `remove.dry_run_delete`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold>Would remove worktree</bold>
  <dim>{path}</dim>

Would delete branch
  <blue>{branch}</blue>

The branch tip is fully contained in <blue>{base}</blue>.
Nothing was changed.
```

**Representative render**

```text
<bold>Would remove worktree</bold>
  <dim>/Users/brayden/.acre/github.com/acme/commsee/feature-refunds</dim>

Would delete branch
  <blue>feature/refunds</blue>

The branch tip is fully contained in <blue>origin/main</blue>.
Nothing was changed.
```

## `remove.confirm_normal`

**Kind:** `prompt` · **stream:** `tty` · **exit:** `0`

**Canonical styled template**

```text
<bold>Remove this worktree?</bold>

  <dim>{path}</dim>

{branch_action_line}

<bold>Continue? [y/N]</bold> 
```

**Representative render**

```text
<bold>Remove this worktree?</bold>

  <dim>/Users/brayden/.acre/github.com/acme/commsee/feature-refunds</dim>

Branch
  keep <blue>feature/refunds</blue>

<bold>Continue? [y/N]</bold> 
```

## `remove.confirm_typed`

**Kind:** `prompt` · **stream:** `tty` · **exit:** `0`

**Canonical styled template**

```text
<bold><red>This will permanently discard</red></bold>

{discard_block}

and remove:
  <dim>{path}</dim>
{branch_delete_block}

<bold>Type `<blue>{branch}</blue>` to continue:</bold> 
```

**Representative render**

```text
<bold><red>This will permanently discard</red></bold>

  1 modified file
  1 untracked file

and remove:
  <dim>/Users/brayden/.acre/github.com/acme/commsee/feature-refunds</dim>

and permanently delete branch:
  <blue>feature/refunds</blue>

<bold>Type `<blue>feature/refunds</blue>` to continue:</bold> 
```

## `remove.removed_kept_branch`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><green>Removed worktree</green></bold>
  <dim>{path}</dim>

<bold>Kept branch</bold>
  <blue>{branch}</blue>
```

**Representative render**

```text
<bold><green>Removed worktree</green></bold>
  <dim>/Users/brayden/.acre/github.com/acme/commsee/feature-refunds</dim>

<bold>Kept branch</bold>
  <blue>feature/refunds</blue>
```

## `remove.removed_deleted_branch`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><green>Removed worktree and branch</green></bold>
  <blue>{branch}</blue>
```

**Representative render**

```text
<bold><green>Removed worktree and branch</green></bold>
  <blue>feature/refunds</blue>
```

## `remove.removed_detached`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><green>Removed detached worktree</green></bold>
  <dim>{path}</dim>
```

**Representative render**

```text
<bold><green>Removed detached worktree</green></bold>
  <dim>/Users/brayden/.acre/github.com/acme/commsee/feature-refunds</dim>
```

## `remove.removed_current`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><green>Returned</green></bold> to <blue>{safe_display}</blue>
<bold><green>Removed</green></bold> worktree <blue>{display_name}</blue>
{branch_result_line}

<green>→</green> <bold><blue>{safe_navigation_display}</blue></bold>
```

**Representative render**

```text
<bold><green>Returned</green></bold> to <blue>main</blue>
<bold><green>Removed</green></bold> worktree <blue>feature/refunds</blue>
Kept branch <blue>feature/refunds</blue>

<green>→</green> <bold><blue>main/apps/web/domains/payments</blue></bold>
```

## `remove.ignored_inventory_note`

**Kind:** `warning` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><yellow>Ignored contents will also be removed:</yellow></bold>
  {ignored_summary}
```

**Representative render**

```text
<bold><yellow>Ignored contents will also be removed:</yellow></bold>
  node_modules/ (1.8 GB), .next/ (264 MB)
```

## `remove.cancelled`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold>Nothing was removed.</bold>
```

# `clean` output variants

## `clean.none`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold>Nothing to clean</bold>

No linked worktree is both clean and fully merged into <blue>{base}</blue>.
```

**Representative render**

```text
<bold>Nothing to clean</bold>

No linked worktree is both clean and fully merged into <blue>origin/main</blue>.
```

## `clean.plan`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><green>Safe to remove</green></bold>

{candidate_block}

<bold>Will remove</bold>
  <cyan>{worktree_count_phrase}</cyan>
  <cyan>{branch_count_phrase}</cyan>

Every listed branch tip is fully contained in <blue>{base}</blue>.{skipped_block}
```

**Representative render**

```text
<bold><green>Safe to remove</green></bold>

  <blue>renovate/typescript</blue>
    clean · fully merged into <blue>origin/main</blue>

  <blue>chore/remove-moment</blue>
    clean · fully merged into <blue>origin/main</blue>

<bold>Will remove</bold>
  <cyan>2 worktrees</cyan>
  <cyan>2 local branches</cyan>

Every listed branch tip is fully contained in <blue>origin/main</blue>.

<dim>Not included: 2 worktrees</dim>
```

## `clean.confirm`

**Kind:** `prompt` · **stream:** `tty` · **exit:** `0`

**Canonical styled template**

```text
<bold>Continue? [y/N]</bold> 
```

## `clean.result`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><green>Removed</green></bold> <cyan>{worktree_count_phrase}</cyan> and <cyan>{branch_count_phrase}</cyan>
```

**Representative render**

```text
<bold><green>Removed</green></bold> <cyan>2 worktrees</cyan> and <cyan>2 local branches</cyan>
```

## `clean.result_with_skips`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><green>Removed</green></bold> <cyan>{worktree_count_phrase}</cyan> and <cyan>{branch_count_phrase}</cyan>

<yellow>Skipped {skipped_count_phrase}</yellow> because their state changed. Run `<blue>acre clean --verbose</blue>` for details.
```

**Representative render**

```text
<bold><green>Removed</green></bold> <cyan>2 worktrees</cyan> and <cyan>2 local branches</cyan>

<yellow>Skipped 1 worktree</yellow> because their state changed. Run `<blue>acre clean --verbose</blue>` for details.
```

## `clean.ignored_inventory_note`

**Kind:** `warning` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><yellow>Ignored contents shown in the plan are deleted with their worktrees.</yellow></bold>
```

## `progress.clean.inspecting`

**Kind:** `progress` · **stream:** `stderr` · **exit:** `0`

**Canonical styled template**

```text
<dim><blue>Inspecting {count_phrase}</blue></dim>
```

**Representative render**

```text
<dim><blue>Inspecting 4 worktrees</blue></dim>
```

## `progress.clean.removing`

**Kind:** `progress` · **stream:** `stderr` · **exit:** `0`

**Canonical styled template**

```text
<dim><blue>Removing <blue>{display_name}</blue></blue></dim>
```

**Representative render**

```text
<dim><blue>Removing <blue>feature/refunds</blue></blue></dim>
```

## `clean.cancelled`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold>Nothing was removed.</bold>
```

# `review` output variants

## `review.created_entered`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><magenta>PR #{number}</magenta></bold>
<bold>{title}</bold>

<bold><green>Created review worktree</green></bold>
<green>→</green> <bold><blue>{navigation_display}</blue></bold>
```

**Representative render**

```text
<bold><magenta>PR #1842</magenta></bold>
<bold>Fix checkout race</bold>

<bold><green>Created review worktree</green></bold>
<green>→</green> <bold><blue>feature/refunds/apps/web/domains/payments</blue></bold>
```

## `review.created_stayed`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><magenta>PR #{number}</magenta></bold>
<bold>{title}</bold>

<bold><green>Created review worktree</green></bold>
  <dim>{path}</dim>
```

**Representative render**

```text
<bold><magenta>PR #1842</magenta></bold>
<bold>Fix checkout race</bold>

<bold><green>Created review worktree</green></bold>
  <dim>/Users/brayden/.acre/github.com/acme/commsee/feature-refunds</dim>
```

## `review.created_manual_cd`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><magenta>PR #{number}</magenta></bold>
<bold>{title}</bold>

<bold><green>Created review worktree</green></bold>
  <dim>{path}</dim>

Run:
  <blue>cd {quoted_path}</blue>

Install navigation with `<blue>acre setup</blue>`.
```

**Representative render**

```text
<bold><magenta>PR #1842</magenta></bold>
<bold>Fix checkout race</bold>

<bold><green>Created review worktree</green></bold>
  <dim>/Users/brayden/.acre/github.com/acme/commsee/feature-refunds</dim>

Run:
  <blue>cd '/Users/brayden/.acre/github.com/acme/commsee/feature-refunds'</blue>

Install navigation with `<blue>acre setup</blue>`.
```

## `review.reused_entered`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><magenta>PR #{number}</magenta></bold> is already checked out
<green>→</green> <bold><blue>{navigation_display}</blue></bold>
```

**Representative render**

```text
<bold><magenta>PR #1842</magenta></bold> is already checked out
<green>→</green> <bold><blue>feature/refunds/apps/web/domains/payments</blue></bold>
```

## `review.head_changed_prompt`

**Kind:** `prompt` · **stream:** `tty` · **exit:** `0`

**Canonical styled template**

```text
<bold><yellow>PR #{number} has new commits</yellow></bold>

  local    <yellow>{local_short_oid}</yellow>
  current  <yellow>{remote_short_oid}</yellow>

<bold>Refresh the clean review worktree? [y/N]</bold> 
```

**Representative render**

```text
<bold><yellow>PR #1842 has new commits</yellow></bold>

  local    <yellow>8e42c71</yellow>
  current  <yellow>b173f02</yellow>

<bold>Refresh the clean review worktree? [y/N]</bold> 
```

## `review.updated_entered`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><green>Updated</green></bold> <magenta>PR #{number}</magenta> to <yellow>{short_oid}</yellow>
<green>→</green> <bold><blue>{navigation_display}</blue></bold>
```

**Representative render**

```text
<bold><green>Updated</green></bold> <magenta>PR #1842</magenta> to <yellow>b173f02</yellow>
<green>→</green> <bold><blue>feature/refunds/apps/web/domains/payments</blue></bold>
```

## `review.closed_note`

**Kind:** `warning` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
PR #<magenta>{number}</magenta> is <yellow>{state}</yellow>; Acre checked out its recorded head for inspection.
```

**Representative render**

```text
PR #<magenta>1842</magenta> is <yellow>merged</yellow>; Acre checked out its recorded head for inspection.
```

## `progress.review.querying`

**Kind:** `progress` · **stream:** `stderr` · **exit:** `0`

**Canonical styled template**

```text
<dim><blue>Loading PR <blue>{selector}</blue></blue></dim>
```

**Representative render**

```text
<dim><blue>Loading PR <blue>1842</blue></blue></dim>
```

## `progress.review.checking_out`

**Kind:** `progress` · **stream:** `stderr` · **exit:** `0`

**Canonical styled template**

```text
<dim><blue>Checking out PR #<magenta>{number}</magenta></blue></dim>
```

**Representative render**

```text
<dim><blue>Checking out PR #<magenta>1842</magenta></blue></dim>
```

## `progress.review.refreshing`

**Kind:** `progress` · **stream:** `stderr` · **exit:** `0`

**Canonical styled template**

```text
<dim><blue>Refreshing PR #<magenta>{number}</magenta></blue></dim>
```

**Representative render**

```text
<dim><blue>Refreshing PR #<magenta>1842</magenta></blue></dim>
```

## `review.reused_stayed`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><magenta>PR #{number}</magenta></bold> is already checked out
  <dim>{path}</dim>
```

**Representative render**

```text
<bold><magenta>PR #1842</magenta></bold> is already checked out
  <dim>/Users/brayden/.acre/github.com/acme/commsee/feature-refunds</dim>
```

## `review.reused_manual_cd`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><magenta>PR #{number}</magenta></bold> is already checked out
  <dim>{path}</dim>

Run:
  <blue>cd {quoted_path}</blue>

Install navigation with `<blue>acre setup</blue>`.
```

**Representative render**

```text
<bold><magenta>PR #1842</magenta></bold> is already checked out
  <dim>/Users/brayden/.acre/github.com/acme/commsee/feature-refunds</dim>

Run:
  <blue>cd '/Users/brayden/.acre/github.com/acme/commsee/feature-refunds'</blue>

Install navigation with `<blue>acre setup</blue>`.
```

## `review.updated_stayed`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><green>Updated</green></bold> <magenta>PR #{number}</magenta> to <yellow>{short_oid}</yellow>
  <dim>{path}</dim>
```

**Representative render**

```text
<bold><green>Updated</green></bold> <magenta>PR #1842</magenta> to <yellow>b173f02</yellow>
  <dim>/Users/brayden/.acre/github.com/acme/commsee/feature-refunds</dim>
```

## `review.updated_manual_cd`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><green>Updated</green></bold> <magenta>PR #{number}</magenta> to <yellow>{short_oid}</yellow>
  <dim>{path}</dim>

Run:
  <blue>cd {quoted_path}</blue>

Install navigation with `<blue>acre setup</blue>`.
```

**Representative render**

```text
<bold><green>Updated</green></bold> <magenta>PR #1842</magenta> to <yellow>b173f02</yellow>
  <dim>/Users/brayden/.acre/github.com/acme/commsee/feature-refunds</dim>

Run:
  <blue>cd '/Users/brayden/.acre/github.com/acme/commsee/feature-refunds'</blue>

Install navigation with `<blue>acre setup</blue>`.
```

## `review.refresh_declined_entered`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
Kept the local review at <yellow>{local_short_oid}</yellow>
<green>→</green> <bold><blue>{navigation_display}</blue></bold>
```

**Representative render**

```text
Kept the local review at <yellow>8e42c71</yellow>
<green>→</green> <bold><blue>feature/refunds/apps/web/domains/payments</blue></bold>
```

## `review.refresh_declined_stayed`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
Kept the local review at <yellow>{local_short_oid}</yellow>
  <dim>{path}</dim>
```

**Representative render**

```text
Kept the local review at <yellow>8e42c71</yellow>
  <dim>/Users/brayden/.acre/github.com/acme/commsee/feature-refunds</dim>
```

# `doctor` output variants

## `doctor.healthy`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><green>Acre is healthy</green></bold>

  Git               <blue>{git_version}</blue>
  shell integration {shell_state}
  repositories      <cyan>{repository_count}</cyan>
  worktrees          <cyan>{worktree_count}</cyan>

No repair is needed.
```

**Representative render**

```text
<bold><green>Acre is healthy</green></bold>

  Git               <blue>2.54.0</blue>
  shell integration active
  repositories      <cyan>3</cyan>
  worktrees          <cyan>8</cyan>

No repair is needed.
```

## `doctor.report`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold>Acre doctor</bold>

{checks_block}

{summary_line}{repair_hint_block}
```

**Representative render**

```text
<bold>Acre doctor</bold>

  <green>✓</green> Git worktree inventory
  <yellow>!</yellow> 1 stale repository-index entry
  <green>✓</green> shell integration

3 worktrees · 1 ready to clean
Run `<blue>acre doctor --repair</blue>` to apply 1 conservative repair.
```

## `doctor.repair_plan`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold>Repair plan</bold>

{actions_block}

Acre will not delete a worktree directory or branch.
```

**Representative render**

```text
<bold>Repair plan</bold>

  <blue>repair</blue> moved worktree <blue>feature/refunds</blue>
  <blue>remove</blue> 1 stale Acre metadata record

Acre will not delete a worktree directory or branch.
```

## `doctor.repair_confirm`

**Kind:** `prompt` · **stream:** `tty` · **exit:** `0`

**Canonical styled template**

```text
<bold>Apply these repairs? [y/N]</bold> 
```

## `doctor.repaired`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold><green>Repair complete</green></bold>

{actions_result_block}

Acre rechecked the repository and found no remaining repairable errors.
```

**Representative render**

```text
<bold><green>Repair complete</green></bold>

  <green>✓</green> repaired <blue>feature/refunds</blue>
  <green>✓</green> removed 1 stale metadata record

Acre rechecked the repository and found no remaining repairable errors.
```

## `doctor.nothing_to_repair`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold>Nothing to repair</bold>

Acre found no conservative repair action to apply.
```

## `progress.doctor.checking`

**Kind:** `progress` · **stream:** `stderr` · **exit:** `0`

**Canonical styled template**

```text
<dim><blue>Checking <blue>{display_name}</blue></blue></dim>
```

**Representative render**

```text
<dim><blue>Checking <blue>feature/refunds</blue></blue></dim>
```

## `progress.doctor.repairing`

**Kind:** `progress` · **stream:** `stderr` · **exit:** `0`

**Canonical styled template**

```text
<dim><blue>Repairing <blue>{display_name}</blue></blue></dim>
```

**Representative render**

```text
<dim><blue>Repairing <blue>feature/refunds</blue></blue></dim>
```

## `doctor.repair_cancelled`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold>Nothing was changed.</bold>
```

# `version` output variants

## `version.short`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
acre {version}

```

**Representative render**

```text
acre 0.1.0

```

## `version.long`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold>acre {version}</bold>
commit   {commit}
built    {built_date}
runtime  {target}
Git      {git_version}
```

**Representative render**

```text
<bold>acre 0.1.0</bold>
commit   1a2b3c4
built    2026-08-26
runtime  aarch64-apple-darwin
Git      2.54.0
```

# Help outputs

## `help.root`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold>Acre — Git worktrees, finished</bold>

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

Run `<blue>acre <command> --help</blue>` for command details.
```

## `help.new`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold>acre new — Create or reopen a branch worktree</bold>

Usage:
  acre new <branch> [options]

Options:
      --from <ref>    Start a new branch from this ref; use `<blue>.</blue>` for current HEAD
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

## `help.go`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold>acre go — Go to another worktree</bold>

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

## `help.back`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold>acre back — Return to the previous Acre location</bold>

Usage:
  acre back
```

## `help.show`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold>acre show — Inspect a worktree</bold>

Usage:
  acre show [worktree] [options]

Options:
      --all           Resolve across known repositories
      --verbose       Include raw OIDs, paths and health details
      --json          Emit structured detail
  -h, --help          Show help
```

## `help.path`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold>acre path — Print a worktree path</bold>

Usage:
  acre path [worktree] [options]

Options:
      --all           Resolve across known repositories
      --json          Emit a JSON envelope instead of the raw path
  -h, --help          Show help
```

## `help.in`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold>acre in — Run a program inside a worktree</bold>

Usage:
  acre in <worktree> -- <program> [args...]

Acre does not invoke a shell implicitly.
```

## `help.remove`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold>acre remove — Remove one linked worktree safely</bold>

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

## `help.clean`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold>acre clean — Remove worktrees fully merged into the base</bold>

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

## `help.review`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold>acre review — Check out a GitHub pull request for review</bold>

Usage:
  acre review <number-or-url> [options]

Options:
      --refresh        Refresh an existing clean review worktree
      --stay           Do not enter the review worktree
      --json           Emit JSON and imply --stay
  -h, --help           Show help
```

## `help.doctor`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold>acre doctor — Diagnose and repair worktree state</bold>

Usage:
  acre doctor [options]

Options:
      --all            Check all known repositories
      --repair         Preview and apply conservative repairs
      --json           Emit structured checks; incompatible with --repair
  -h, --help           Show help
```

## `help.setup`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold>acre setup — Install shell navigation and completions</bold>

Usage:
  acre setup [options]

Options:
      --shell <shell>  bash, zsh, fish or powershell
      --yes            Apply the managed startup-file update without prompting
  -h, --help           Show help
```

## `help.shell_init`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold>acre shell init — Generate shell integration</bold>

Usage:
  acre shell init <bash|zsh|fish|powershell>
```

## `help.completion`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold>acre completion — Generate completion scripts</bold>

Usage:
  acre completion <bash|zsh|fish|powershell>
```

## `help.version`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold>acre version — Show build and runtime information</bold>

Usage:
  acre version [--json]
```

# Shared outputs

## `shared.cancelled_no_changes`

**Kind:** `success` · **stream:** `stdout` · **exit:** `0`

**Canonical styled template**

```text
<bold>Nothing was changed.</bold>
```

# Raw positive contracts

## `acre shell init <shell>`

Success writes only the generated shell source to stdout. There is no heading, colour markup, or install guidance.

## `acre completion <shell>`

Success writes only the generated completion script to stdout.

## `acre --version`

```text
acre 0.1.0
```

## JSON success

Each JSON variant writes exactly one JSON document to stdout and no styled human copy. The command pseudocode defines the payload fields for each action.
