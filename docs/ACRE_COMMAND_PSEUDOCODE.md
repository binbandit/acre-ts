# Acre Command Pseudocode

**Status:** normative implementation supplement for Acre v1  
**Behaviour source:** `ACRE_COMMAND_SPEC.md`  
**Git calls:** only functions defined in `ACRE_GIT_PRIMITIVES.md`  
**Human copy:** stable IDs in `ACRE_OUTPUT_CATALOG.yaml`

This document expands every public command, supported flag variant, no-op path, interactive branch, JSON branch, shell-integrated branch, interruption point, and product-controlled edge condition into language-neutral pseudocode.

It does not create a second design. Where this document says `emit("new.created_entered", fields)`, that ID is the exact output template from the existing catalogue, now augmented with presentation tags.

---

# 1. Pseudocode conventions

```text
RETURN(value, exit = 0)
FAIL(code, message_id, fields, exit)
EMIT(message_id, fields)
PROMPT(message_id, fields) -> PromptAnswer
JSON_OK(payload) -> stdout, exit 0
JSON_FAIL(error_payload, exit) -> stderr
RAW_STDOUT(bytes) -> stdout only
NO_OUTPUT(exit = 0)
```

`FAIL` always means no further command logic runs. Mutation commands must include a `change_statement` or structured partial-state payload.

```text
TRY operation
CATCH Cancelled          -> exit 130 using error.interrupted
CATCH GitFailure         -> classify; never expose raw stderr as primary copy
CATCH FilesystemFailure  -> classify path/access/partial state
CATCH UnexpectedFailure  -> structured internal error with preserved cause chain
```

A function whose name begins with `git.` maps directly to a function in `ACRE_GIT_PRIMITIVES.md`. Command services do not invoke arbitrary Git commands themselves.

## 1.1 Shared result types

```text
enum OutputMode {
  HUMAN_TTY,
  HUMAN_NON_TTY,
  JSON,
  RAW
}

enum ShellBridgeState {
  ACTIVE(session_id, directive_file, protocol_version),
  INACTIVE,
  INVALID(reason)
}

enum Scope {
  LOCAL_REPOSITORY(repository),
  ALL_KNOWN_REPOSITORIES(repositories)
}

enum WorktreeHead {
  ATTACHED(branch, oid),
  DETACHED(oid),
  UNBORN(optional_branch)
}

enum WorktreeHealth {
  HEALTHY,
  LOCKED(optional_reason),
  MISSING,
  PRUNABLE,
  BROKEN(reason),
  INACCESSIBLE(reason)
}

enum PromptAnswer {
  YES,
  NO,
  CANCELLED,
  TYPED_MATCH,
  TYPED_MISMATCH
}

enum MutationOutcome {
  COMPLETE,
  UNCHANGED,
  PARTIAL(details)
}
```

## 1.2 Stable exit meanings

The numeric values remain those in `ACRE_COMMAND_SPEC.md`:

```text
0    success or deliberate no-op/cancel
2    usage/parser error
3    environment/shell/filesystem prerequisite unavailable
4    requested repository/ref/worktree/PR not found
5    ambiguous, conflicting, busy, or changed concurrently
6    safety policy or confirmation prevented action
7    Git/worktree state invalid or operation failed before safe completion
8    provider/network/authentication failure
10   partial mutation requiring user attention
127  child program not found
128+signal child/signal convention where applicable
130  Acre interrupted before completion
194  private shell-wrapper resume handshake only; never public final status
```

---

# 2. Shared CLI entrypoint

```text
function main(argv, env):
  parse = parse_cli(argv)

  if parse.error:
    return render_parser_error(parse.error)

  if parse.command in [SHELL_INIT, COMPLETION, SHORT_VERSION]:
    return run_raw_command(parse, env)

  context = create_execution_context(parse.global_options, env)

  if parse.global_options.json:
    context.output_mode = JSON
    context.color = false
    context.interactive = false
    context.shell_bridge = INACTIVE
  else:
    context.output_mode = detect_human_output_mode(env)
    context.color = resolve_color_policy(parse.global_options, env)
    context.interactive = controlling_tty_available(env)
    context.shell_bridge = detect_shell_bridge(env)

  validate_global_option_support(parse.command, parse.global_options)

  dispatch parse.command:
    OVERVIEW     -> command_overview(context, parse.options)
    SETUP        -> command_setup(context, parse.options)
    NEW          -> command_new(context, parse.options)
    GO           -> command_go(context, parse.options)
    BACK         -> command_back(context, parse.options)
    SHOW         -> command_show(context, parse.options)
    PATH         -> command_path(context, parse.options)
    IN           -> command_in(context, parse.options)
    REMOVE       -> command_remove(context, parse.options)
    CLEAN        -> command_clean(context, parse.options)
    REVIEW       -> command_review(context, parse.options)
    DOCTOR       -> command_doctor(context, parse.options)
    VERSION      -> command_version(context, parse.options)
    HELP         -> command_help(context, parse.help_target)
```

## 2.1 Parser and flag incompatibilities

```text
function validate_global_option_support(command, global):
  if global.all and command not in [OVERVIEW, GO, SHOW, PATH, DOCTOR]:
    FAIL(ACRE_UNKNOWN_OPTION, error.unknown_option, option="--all", exit=2)

  if global.json and command in [BACK, IN]:
    FAIL(ACRE_UNSUPPORTED_COMBINATION, command_specific_error, exit=2 or 3 per spec)

  if global.directory and command in [SETUP, BACK, SHELL_INIT, COMPLETION, VERSION]:
    FAIL(ACRE_UNKNOWN_OPTION, error.unknown_option, option="-C", exit=2)
```

Command-specific incompatible flags are checked before repository discovery so Acre does not touch Git or the filesystem for an invalid invocation.

---

# 3. Shared repository and worktree routines

## 3.1 Discover one repository

```text
function require_repository(context):
  effective = context.options.directory ?? process_current_directory()

  if not filesystem.exists(effective):
    FAIL(ACRE_DIRECTORY_MISSING, error.directory_missing,
         path=effective, exit=3)

  if not filesystem.is_searchable_directory(effective):
    FAIL(ACRE_DIRECTORY_UNREADABLE, error.directory_unreadable,
         path=effective, exit=3)

  if git.is_inside_work_tree(effective):
    root       = git.show_toplevel(effective)
    git_dir    = git.git_dir(effective)
    common_dir = git.common_dir(effective)
    prefix     = git.show_prefix(effective)
    bare       = false
  else if git.is_bare_repository(effective):
    root       = null
    git_dir    = git.git_dir(effective)
    common_dir = git.common_dir(effective)
    prefix     = null
    bare       = true
  else:
    FAIL(ACRE_NOT_REPOSITORY, error.not_repository, exit=3)

  repository = Repository(
    effective_directory=canonical(effective),
    root=canonical_or_null(root),
    git_dir=canonical(git_dir),
    common_dir=canonical(common_dir),
    bare=bare,
    caller_prefix=prefix
  )

  index.remember(repository)
  return repository
```

## 3.2 Load authoritative worktree inventory

```text
function load_inventory(repository):
  records = git.list_worktrees(repository)

  if records cannot be parsed:
    FAIL(ACRE_GIT_FAILED, error.git_failed,
         summary="Acre could not read Git's worktree inventory",
         git_message=sanitized_cause,
         change_statement="Nothing was changed.", exit=7)

  inventory = []
  for record in records:
    health = git.validate_worktree_path(record)
    inventory.append(normalize_record(record, health))

  return WorktreeInventory(repository, inventory)
```

Normal discovery never calls prune or repair.

## 3.3 Resolve selector exactly

```text
function resolve_selector(scope, inventory_set, selector, allow_current, allow_review):
  if selector == ".":
    if not allow_current:
      return NO_MATCH
    return exact_current_worktree(inventory_set, scope.calling_directory)

  if looks_path_like(selector):
    candidate = canonicalize_without_requiring_existence(selector)
    matches = registered_worktrees_containing_or_equal(candidate)
    return require_zero_or_one(matches)

  matches = exact_full_local_branch_matches(selector)
  if count(matches) == 1: return matches[0]
  if count(matches) > 1: return AMBIGUOUS(matches)

  if allow_review:
    matches = exact_review_identity_matches(selector)
    if count(matches) == 1: return matches[0]
    if count(matches) > 1: return AMBIGUOUS(matches)

  matches = exact_unique_directory_basename_matches(selector)
  if count(matches) == 1: return matches[0]
  if count(matches) > 1: return AMBIGUOUS(matches)

  return NO_MATCH(suggestions_for(selector, inventory_set))
```

```text
function require_selector_result(result, selector):
  switch result:
    MATCH(worktree) -> return worktree
    NO_MATCH(suggestions) ->
      FAIL(ACRE_WORKTREE_NOT_FOUND, error.worktree_not_found,
           selector=selector,
           suggestions_block=render_suggestions(suggestions), exit=4)
    AMBIGUOUS(matches) ->
      FAIL(ACRE_WORKTREE_AMBIGUOUS, error.worktree_ambiguous,
           selector=selector,
           matches_block=render_matches(matches), exit=5)
```

## 3.4 Require a healthy target directory

```text
function require_navigable_worktree(worktree):
  switch worktree.health:
    HEALTHY or LOCKED -> continue
    MISSING or PRUNABLE ->
      FAIL(ACRE_WORKTREE_MISSING, error.worktree_missing,
           display_name=worktree.display_name,
           path=worktree.path, exit=7)
    BROKEN(reason) or INACCESSIBLE(reason) ->
      FAIL(ACRE_WORKTREE_BROKEN, error.worktree_broken,
           display_name=worktree.display_name,
           path=worktree.path,
           reason=reason, exit=7)

  if not filesystem.is_directory(worktree.path):
    FAIL(...error.worktree_missing...)

  actual_common = git.common_dir(worktree.path)
  if canonical(actual_common) != worktree.repository.common_dir:
    FAIL(ACRE_WORKTREE_BROKEN, error.worktree_broken,
         reason="The directory belongs to a different Git repository.", exit=7)
```

## 3.5 Preserve relative location

```text
function calculate_navigation_target(caller_directory, source_worktree, target_worktree):
  if source_worktree exists and caller_directory is inside source_worktree.path:
    relative = lexical_relative_path(source_worktree.path, caller_directory)
    proposed = target_worktree.path / relative

    if filesystem.is_accessible_directory(proposed):
      return NavigationTarget(path=canonical(proposed), preserved=true)

    return NavigationTarget(path=canonical(target_worktree.path),
                            preserved=false,
                            missing_relative=relative)

  return NavigationTarget(path=canonical(target_worktree.path), preserved=false)
```

Symlink resolution must not let a relative path escape the target worktree. Verify the canonical proposed path remains contained in the canonical target root.

## 3.6 Navigate or explain

```text
function finish_navigation(context, source_cwd, target, display, success_ids):
  if canonical(source_cwd) == canonical(target.path):
    if context.output_mode == JSON:
      return JSON_OK(success_ids.json_payload(navigated=false, already_here=true))
    EMIT(success_ids.already_here, path=target.path)
    RETURN(exit=0)

  if context.output_mode == JSON:
    return JSON_OK(success_ids.json_payload(navigated=false,
                                            relative_path_preserved=target.preserved))

  if context.shell_bridge is ACTIVE:
    shell_state.record_previous_atomically(session_id, source_cwd)
    directive.write_cd_atomically(target.path)
    EMIT(success_ids.entered, navigation_display=display)
    if target.missing_relative:
      EMIT(success_ids.relative_missing, ...)
    RETURN(exit=0)

  EMIT(success_ids.manual_cd, path=target.path,
       quoted_path=shell_quote_for_display_only(target.path))
  if target.missing_relative:
    EMIT(success_ids.relative_missing, ...)
  RETURN(exit=success_ids.manual_cd_exit)
```

`manual_cd_exit` is command-specific: `go` uses 3 because requested navigation was not completed; `new` and `review` use 0 because creation/check-out succeeded even though navigation did not.

## 3.7 Repository mutation lock

```text
function with_repository_mutation_lock(repository, command_name, closure):
  lock = runtime.try_create_exclusive_lock(repository.id, current_pid, command_name)
  if lock.busy:
    FAIL(ACRE_OPERATION_BUSY, error.operation_busy,
         command=lock.owner_command,
         pid=lock.owner_pid,
         started_at=lock.started_at, exit=5)

  try:
    return closure()
  finally:
    lock.release_if_owned()
```

A stale lock is only reclaimed after proving the owner process is gone and the lock file is owned by the current user with safe permissions.

## 3.8 Delayed progress

```text
function delayed_progress(message_id, fields, delay=300ms):
  if output_mode != HUMAN_TTY: return NOOP_HANDLE
  timer = start_timer(delay)
  if timer fires before operation completes:
    render_transient_progress(message_id, fields, stderr)
  return handle_that_clears_progress_line_on_completion()
```

Progress is not printed for fast operations and never pollutes JSON/raw output.

---

# 4. `acre` — overview

## 4.1 Supported variants

| Invocation | Scope | Interaction | Positive output |
|---|---|---|---|
| `acre` | current repository | human | `overview.local` or `overview.bare_empty` |
| `acre --json` | current repository | machine | typed JSON result |
| `acre --all` | known repositories | human | `overview.global` or `overview.no_known_repositories` |
| `acre --all --json` | known repositories | machine | typed JSON result |
| `acre -C <path>` | repository at path | human | same as local |

## 4.2 Top-level pseudocode

```text
function command_overview(context, options):
  if options.all:
    return overview_all(context)

  repository = require_repository(context)
  return overview_one(context, repository)
```

## 4.3 Local overview

```text
function overview_one(context, repository):
  inventory = load_inventory(repository)

  if repository.bare and inventory.has_no_linked_worktrees():
    payload = build_bare_empty_payload(repository)
    if context.output_mode == JSON: return JSON_OK(payload)
    EMIT(overview.bare_empty, repository_name=repository.display_name)
    RETURN(exit=0)

  comparison = try_resolve_comparison_base_without_network(repository)
  warning_list = []
  if comparison.unavailable:
    warning_list.append("Comparison base is unavailable; ahead/behind and merged state are omitted.")

  rows = parallel_map_stable(inventory.records, record ->
    inspect_overview_row(record, comparison)
  )

  for row in rows:
    if row.status_read_failed:
      row.state = UNAVAILABLE
      warning_list.append_once("Status was unavailable for one or more worktrees.")

  sorted_rows = stable_sort(rows, overview_sort_key)
  repository_index.remember(repository)

  payload = OverviewPayload(
    scope="repository",
    comparison_base=comparison.optional_value,
    repositories=[RepositoryOverview(repository, sorted_rows)],
    warnings=warning_list
  )

  if context.output_mode == JSON:
    return JSON_OK(payload)

  EMIT(overview.local,
       repository_name=repository.display_name,
       comparison_line=render_comparison_line(comparison),
       rows_block=render_overview_rows(sorted_rows),
       summary_line=render_worktree_summary(sorted_rows),
       warnings_block=render_warning_block(warning_list))
  RETURN(exit=0)
```

## 4.4 Inspect one overview row

```text
function inspect_overview_row(record, comparison):
  row.registration = record.registration
  row.health = record.health

  if record.health in [MISSING, PRUNABLE, BROKEN, INACCESSIBLE]:
    return row_with_health_priority(record)

  status_result   = try git.read_status(record.path)
  operation       = try git.detect_operation(record.path)
  branch_metadata = try read_branch_metadata(record)
  latest_commit   = try git.latest_commit(record.path)
  review_metadata = optional_metadata.read_review(record.id)

  if comparison.available and record.head_oid exists:
    comparison_counts = try git.ahead_behind(repository,
                                             comparison.oid,
                                             record.head_oid)
    merged = try git.is_ancestor(repository,
                                 record.head_oid,
                                 comparison.oid)
  else:
    comparison_counts = UNKNOWN
    merged = UNKNOWN

  return classify_row_using_priority(
    missing,
    broken,
    conflicts,
    operation,
    locked,
    dirty_count,
    divergence,
    ahead,
    behind,
    merged,
    detached,
    clean
  )
```

## 4.5 Global overview

```text
function overview_all(context):
  known = repository_index.load_safely()

  if known.empty:
    payload = OverviewPayload(scope="all", repositories=[], warnings=[])
    if context.output_mode == JSON: return JSON_OK(payload)
    EMIT(overview.no_known_repositories)
    RETURN(exit=0)

  results = parallel_map_stable(known.entries, entry ->
    try validate_indexed_repository(entry)
    then overview_one_as_data(entry.repository)
    catch error -> UnavailableRepository(entry, classified_reason)
  )

  accessible = results.successes
  unavailable = results.failures

  payload = OverviewPayload(scope="all",
                            repositories=accessible,
                            unavailable=unavailable)

  if context.output_mode == JSON:
    if accessible.empty and not unavailable.empty:
      JSON_FAIL(payload_as_error("ACRE_ALL_REPOSITORIES_UNAVAILABLE"), exit=3)
    return JSON_OK(payload)

  EMIT(overview.global,
       repository_blocks=render_repository_blocks(accessible, unavailable),
       global_summary=render_global_summary(accessible, unavailable),
       warnings_block=render_unavailable_summary(unavailable))

  if accessible.empty and not unavailable.empty:
    RETURN(exit=3)
  RETURN(exit=0)
```

## 4.6 Edge-condition matrix

| Condition | Decision |
|---|---|
| Current repository has one main worktree | render one row and `1 worktree` |
| Bare repo, no linked worktrees | `overview.bare_empty` |
| Base unavailable | successful overview, one warning, omit comparison values |
| One path missing | render missing row; never prune |
| One status command fails | row `unavailable`; overall success with warning |
| Locked/dirty/conflicted worktree | display only; overview never refuses |
| Known index corrupt | quarantine/rebuild empty index; `overview.no_known_repositories` plus diagnostic only in doctor |
| Some `--all` paths stale | render healthy repos and concise unavailable summary, exit 0 |
| Every `--all` repo unavailable | render unavailable entries, exit 3 |
| JSON | no progressive output; complete typed rows only |
| Ctrl+C during parallel inspection | cancel outstanding reads; `error.interrupted`, no state changed |

---

# 5. `acre setup`

## 5.1 Supported variants

| Invocation | Behaviour | Positive output |
|---|---|---|
| `acre setup` | detect shell, prompt | installed/updated/already installed/cancelled |
| `acre setup --shell <shell>` | explicit shell, prompt | same |
| `acre setup --yes` | detect and apply without ordinary prompt | installed/updated/already installed |
| `acre setup --shell <shell> --yes` | explicit and non-interactive apply | same |

## 5.2 Pseudocode

```text
function command_setup(context, options):
  reject options.json, options.all, options.directory

  shell = options.shell ?? detect_login_or_current_shell()
  if shell not in [bash, zsh, fish, powershell]:
    FAIL(ACRE_UNSUPPORTED_SHELL, setup.unsupported_shell,
         shell=shell.display_or_unknown, exit=3)

  startup = resolve_startup_file(shell)
  if startup.unresolvable:
    FAIL(ACRE_SETUP_UNAVAILABLE, setup.profile_unavailable,
         reason=startup.reason, exit=3)

  if filesystem.exists(startup.path) and filesystem.is_directory(startup.path):
    FAIL(ACRE_SETUP_UNWRITABLE, setup.unwritable,
         startup_file=startup.path,
         reason="The startup path is a directory.", exit=3)

  current_bytes = filesystem.read_if_exists(startup.path)
  current_hash = sha256(current_bytes)
  scan = scan_managed_acre_blocks(current_bytes, shell)

  if scan.duplicate or scan.malformed:
    FAIL(ACRE_SETUP_CONFLICT, setup.concurrent_change,
         startup_file=startup.path,
         reason="The Acre managed block is duplicated or malformed; edit it manually.", exit=5)

  desired_block = generate_managed_setup_block(shell)

  if scan.exact_current_block:
    EMIT(setup.already_installed,
         shell=shell.name,
         startup_file=startup.path)
    RETURN(exit=0)

  action = scan.old_block ? UPDATE : INSTALL

  if not context.interactive and not options.yes:
    FAIL(ACRE_SHELL_REQUIRED, setup.manual_noninteractive,
         shell=shell.name,
         startup_file=startup.path,
         managed_block=desired_block, exit=3)

  if not options.yes:
    if action == INSTALL:
      answer = PROMPT(setup.confirm_install,
                      shell=shell.name,
                      startup_file=startup.path,
                      managed_block=desired_block)
    else:
      answer = PROMPT(setup.confirm_update,
                      startup_file=startup.path)

    if answer in [NO, CANCELLED]:
      EMIT(setup.cancelled)
      RETURN(exit=0)

  if not parent_directory_writable_or_creatable(startup.path):
    FAIL(ACRE_SETUP_UNWRITABLE, setup.unwritable,
         startup_file=startup.path,
         reason="Acre cannot write this file.", exit=3)

  new_bytes = replace_or_append_managed_block(current_bytes, desired_block)

  // optimistic concurrency check
  latest_bytes = filesystem.read_if_exists(startup.path)
  if sha256(latest_bytes) != current_hash:
    FAIL(ACRE_SETUP_CONCURRENT_CHANGE, setup.concurrent_change,
         startup_file=startup.path, exit=5)

  result = filesystem.atomic_write_preserving_permissions(
    startup.path,
    new_bytes,
    backup=true
  )

  if result.failed:
    FAIL(ACRE_SETUP_UNWRITABLE, setup.unwritable,
         startup_file=startup.path,
         reason=result.reason, exit=3)

  completion_result = install_completion_if_native_path_required(shell)
  if completion_result.failed_after_startup_write:
    // shell block is valid; report exact partial setup, do not roll it back blindly
    FAIL(ACRE_PARTIAL, setup.partial,
         summary="Shell navigation was installed, but completions were not.",
         change_statement=completion_result.recovery, exit=10)

  if action == INSTALL:
    EMIT(setup.installed,
         shell=shell.name,
         reload_command=reload_command(shell))
  else:
    EMIT(setup.updated,
         shell=shell.name,
         reload_command=reload_command(shell))
  RETURN(exit=0)
```

## 5.3 Edge-condition matrix

| Condition | Outcome |
|---|---|
| Exact current managed block exists | `setup.already_installed`, no write |
| Older valid block exists | prompt/update atomically |
| No file exists | create parent/file only after approval |
| Non-TTY without `--yes` | `setup.manual_noninteractive`, no write |
| Unsupported shell | `setup.unsupported_shell` |
| `$HOME`/profile cannot be resolved | manual guidance, exit 3 |
| Startup path is directory/unwritable | `setup.unwritable` |
| Duplicate/malformed Acre blocks | refuse; do not guess merge |
| File changes after preview | `setup.concurrent_change`; original preserved |
| Atomic rename unsupported | use safe platform-specific replace or fail unchanged |
| User answers no | `setup.cancelled`, exit 0 |
| Ctrl+C before write | `error.interrupted`, unchanged |
| Ctrl+C during atomic replace | either old or new whole file; verify and report exact state |

---

# 6. `acre new`

## 6.1 Variant matrix

| Branch state / flags | Creation mode | Positive human IDs |
|---|---|---|
| absent, default base | new local branch | `new.created_*` |
| absent, `--from <ref>` | new local branch | `new.created_*` |
| absent, `--from .` | new local branch at current OID | `new.created_*` |
| absent locally, exact one remote branch | local tracking branch | `new.tracking_*` |
| existing local branch, not checked out | reopen branch | `new.opened_*` |
| any successful mode + shell bridge | enter | `*_entered` |
| any successful mode + `--stay` | remain | `*_stayed` |
| any successful mode + no shell bridge | remain + instructions | `*_manual_cd` |
| any successful mode + `--json` | remain | JSON only |
| matching relative subdirectory missing | root target | success + `new.relative_directory_missing` |
| optional metadata write fails | worktree remains successful | success + `new.metadata_warning` |

`--json` implies `--stay`. `--path` changes only destination. `--fresh` changes only the selected remote-tracking starting ref before creation.

## 6.2 Validate invocation

```text
function validate_new_options(options):
  if missing options.branch:
    FAIL(ACRE_MISSING_ARGUMENT, error.missing_argument,
         argument="branch", usage="acre new <branch> [options]", exit=2)

  if options.json: options.stay = true

  if options.path exists and options.path is empty:
    FAIL(ACRE_INVALID_ARGUMENT, error.missing_argument, argument="path", exit=2)
```

## 6.3 Full pseudocode

```text
function command_new(context, options):
  validate_new_options(options)
  repository = require_repository(context)

  if not git.validate_branch_name(repository, options.branch):
    FAIL(ACRE_INVALID_BRANCH, new.branch_invalid,
         branch=options.branch, exit=2)

  inventory = load_inventory(repository)

  checked_out = inventory.find_exact_attached_branch(options.branch)
  if checked_out exists:
    FAIL(ACRE_BRANCH_CHECKED_OUT, new.branch_checked_out,
         branch=options.branch,
         path=checked_out.path, exit=5)

  local = git.local_branch(repository, options.branch)

  if local exists:
    if options.from exists:
      FAIL(ACRE_EXISTING_BRANCH_FROM_CONFLICT,
           new.existing_branch_from_conflict,
           branch=options.branch, exit=5)
    if options.fresh:
      FAIL(ACRE_EXISTING_BRANCH_FRESH_CONFLICT,
           new.existing_branch_fresh_conflict,
           branch=options.branch, exit=2)

    plan = NewPlan(
      mode=EXISTING_LOCAL,
      branch=options.branch,
      expected_branch_oid=local.oid,
      base_display=null,
      upstream=local.upstream
    )
  else:
    plan = resolve_new_branch_plan(repository, inventory, options)

  destination = resolve_new_destination(repository, options.branch, options.path)
  validate_new_destination(repository, inventory, destination)

  source_cwd = canonical(process_current_directory())
  source_worktree = inventory.containing(source_cwd)

  return with_repository_mutation_lock(repository, "acre new", ->
    apply_new_plan(context, repository, inventory, plan,
                   destination, source_cwd, source_worktree, options)
  )
```

## 6.4 Resolve creation plan

```text
function resolve_new_branch_plan(repository, inventory, options):
  if options.from exists:
    base = resolve_explicit_new_base(repository, options.from, inventory.current)
    mode = NEW_BRANCH
  else:
    remote_matches = git.remote_branch_matches(repository, options.branch)

    if count(remote_matches) == 1:
      match = remote_matches[0]
      base = ResolvedRef(match.full_ref, match.oid,
                         refreshable_remote=(match.remote, match.branch))
      mode = REMOTE_TRACKING
    else if count(remote_matches) > 1:
      FAIL(ACRE_REMOTE_BRANCH_AMBIGUOUS,
           new.remote_branch_ambiguous,
           branch=options.branch,
           matches_block=render_remote_matches(remote_matches), exit=5)
    else:
      base = try git.resolve_comparison_base(repository)
      if base unavailable:
        FAIL(ACRE_NO_DEFAULT_BASE, new.no_default_base,
             branch=options.branch,
             candidates_block=render_ref_candidates(repository), exit=4)
      mode = NEW_BRANCH

  if options.fresh:
    refresh = determine_exact_refresh_target(base)
    if refresh unavailable:
      FAIL(ACRE_FRESH_UNAVAILABLE, new.fresh_unavailable,
           base=base.display_name,
           reason=refresh.reason, exit=2)

    progress = delayed_progress(progress.new.fetching, base=base.display_name)
    fetched = git.fetch_exact_remote_branch(repository,
                                             refresh.remote,
                                             refresh.branch)
    progress.complete()
    if fetched.failed:
      FAIL(ACRE_FETCH_FAILED, new.fetch_failed,
           base=base.display_name,
           reason=fetched.sanitized_reason, exit=8)

    base = re_resolve_exact_ref_after_fetch(base)

  final_oid = git.resolve_commit(repository, base.resolution_name)
  if final_oid missing:
    FAIL(ACRE_BASE_NOT_FOUND, new.base_not_found,
         base=base.display_name,
         suggestions_block=render_ref_suggestions(base), exit=4)

  return NewPlan(mode=mode,
                 branch=options.branch,
                 base=base.with_oid(final_oid),
                 expected_branch_absent=true)
```

## 6.5 Explicit base resolution

```text
function resolve_explicit_new_base(repository, value, current_worktree):
  if value == ".":
    if current_worktree absent:
      FAIL(ACRE_BASE_NOT_FOUND, new.base_not_found,
           base=".", reason="There is no current worktree HEAD.", exit=4)
    oid = git.head_oid(current_worktree.path)
    if oid missing:
      FAIL(ACRE_BASE_NOT_FOUND, new.base_not_found,
           base=".", reason="The current worktree has an unborn HEAD.", exit=4)
    return ResolvedRef(display_name=current_worktree.display_name,
                       oid=oid,
                       refreshable_remote=null)

  resolved = git.resolve_explicit_base(repository, value, current_worktree)
  if resolved missing:
    FAIL(ACRE_BASE_NOT_FOUND, new.base_not_found,
         base=value,
         suggestions_block=render_ref_suggestions(value), exit=4)
  return resolved
```

## 6.6 Destination validation

```text
function resolve_new_destination(repository, branch, explicit_path):
  if explicit_path exists:
    return canonicalize_parent_plus_leaf(explicit_path)
  return acre_layout.path_for(repository, branch)
```

```text
function validate_new_destination(repository, inventory, destination):
  if inventory.registration_at(destination) exists:
    record = inventory.registration_at(destination)
    if record.health in [MISSING, PRUNABLE]:
      FAIL(ACRE_PATH_REGISTERED_MISSING, new.path_registered_missing,
           path=destination, exit=7)
    FAIL(ACRE_PATH_EXISTS, new.path_exists,
         path=destination,
         reason="Git already has a worktree registered at this path.", exit=5)

  if filesystem.lexists(destination):
    FAIL(ACRE_PATH_EXISTS, new.path_exists,
         path=destination,
         reason=describe_existing_path(destination), exit=5)

  parent = nearest_existing_parent(destination)
  if parent missing or not writable/searchable:
    FAIL(ACRE_DIRECTORY_UNWRITABLE, error.directory_unreadable,
         path=parent ?? destination, exit=3)

  if destination escapes allowed root because of symlink/canonicalization:
    FAIL(ACRE_PATH_CONFLICT, new.path_exists,
         path=destination,
         reason="The resolved destination is outside the requested parent.", exit=5)
```

## 6.7 Apply plan transactionally

```text
function apply_new_plan(context, repository, old_inventory, plan,
                        destination, source_cwd, source_worktree, options):
  // Re-read facts while holding the Acre mutation lock.
  current_inventory = load_inventory(repository)

  if current_inventory.branch_checked_out(plan.branch):
    FAIL(...new.branch_checked_out...)

  if filesystem.lexists(destination) or current_inventory.registration_at(destination):
    FAIL(...new.path_exists or new.path_registered_missing...)

  if plan.mode == EXISTING_LOCAL:
    latest = git.local_branch(repository, plan.branch)
    if latest missing or latest.oid != plan.expected_branch_oid:
      FAIL(ACRE_CHANGED_CONCURRENTLY, error.changed_concurrently,
           summary="The branch changed while Acre was preparing the worktree.", exit=5)

  progress = delayed_progress(
    plan.mode == EXISTING_LOCAL ? progress.new.checking_out : progress.new.creating,
    branch=plan.branch
  )

  created_branch = false
  try:
    switch plan.mode:
      EXISTING_LOCAL:
        result = git.create_worktree_existing_branch(repository,
                                                     destination,
                                                     plan.branch)
      NEW_BRANCH:
        result = git.create_worktree_new_branch(repository,
                                                destination,
                                                plan.branch,
                                                plan.base.oid)
        created_branch = result.branch_created_or_detected
      REMOTE_TRACKING:
        result = git.create_worktree_tracking_branch(repository,
                                                     destination,
                                                     plan.branch,
                                                     plan.base.remote_short_ref)
        created_branch = result.branch_created_or_detected
  catch Cancelled:
    progress.complete()
    return rollback_new_after_interruption(...)
  progress.complete()

  if result.failed:
    rollback = rollback_failed_new(repository, destination,
                                   plan.branch, created_branch,
                                   expected_new_oid=plan.base?.oid)
    if rollback.complete:
      FAIL(ACRE_CREATE_FAILED, new.creation_failed_rolled_back,
           branch=plan.branch,
           reason=result.sanitized_reason, exit=7)
    FAIL(ACRE_PARTIAL, new.creation_failed_partial,
         branch=plan.branch,
         path=destination,
         recovery_block=rollback.recovery, exit=10)

  verification = git.verify_worktree_registration(
    repository,
    destination,
    expected_branch=(plan.mode == REMOTE_TRACKING or NEW_BRANCH or EXISTING_LOCAL)
                    ? plan.branch : null,
    expected_oid=plan.mode == EXISTING_LOCAL ? plan.expected_branch_oid : plan.base.oid
  )

  if verification.failed:
    rollback = rollback_failed_new(...)
    if rollback.complete:
      FAIL(...new.creation_failed_rolled_back...)
    FAIL(...new.creation_failed_partial..., exit=10)

  metadata_error = optional_metadata.try_write_creation(
    repository, destination, plan, current_time)

  target_worktree = load_inventory(repository).registration_at(destination)
  navigation = calculate_navigation_target(source_cwd,
                                           source_worktree,
                                           target_worktree)

  payload = NewResult(
    action = plan.mode == EXISTING_LOCAL ? "opened" : "created",
    branch = plan.branch,
    branch_origin = mode_to_origin(plan.mode),
    base = plan.base?.display_name,
    upstream = plan.mode == REMOTE_TRACKING ? plan.base.remote_short_ref : null,
    path = destination,
    navigation_path = navigation.path,
    relative_path_preserved = navigation.preserved,
    navigated = false,
    metadata_saved = metadata_error absent
  )

  if context.output_mode == JSON:
    return JSON_OK(payload)

  ids = select_new_success_ids(plan.mode,
                               stay=options.stay,
                               shell_active=context.shell_bridge is ACTIVE)

  if options.stay:
    EMIT(ids.stayed, fields_from(payload))
  else if context.shell_bridge is ACTIVE:
    shell_state.record_previous_atomically(session_id, source_cwd)
    directive.write_cd_atomically(navigation.path)
    EMIT(ids.entered, fields_from(payload))
  else:
    EMIT(ids.manual_cd, fields_from(payload), quoted_path=quote(destination))

  if navigation.missing_relative:
    EMIT(new.relative_directory_missing)

  if metadata_error exists:
    EMIT(new.metadata_warning, reason=metadata_error.concise_reason)

  RETURN(exit=0)
```

## 6.8 Rollback

```text
function rollback_failed_new(repository, destination, branch,
                             branch_was_created, expected_new_oid):
  actions = []

  if git inventory contains destination:
    remove = git.remove_worktree(repository, destination,
                                 force_internal=true_only_if_no_user_work_possible)
    actions.append(remove)
  else if filesystem path was created by this invocation and contains no verified user work:
    safe_remove_empty_or_known_checkout_artifacts(destination)

  if branch_was_created:
    current_oid = git.local_branch_oid(repository, branch)
    if current_oid == expected_new_oid and branch not checked out anywhere:
      delete = git.delete_branch_ref_atomic(repository, branch, current_oid)
      if delete.success: git.remove_branch_config(repository, branch)
      actions.append(delete)
    else:
      actions.append(PRESERVED_CHANGED_BRANCH)

  return summarize_rollback(actions)
```

Acre never deletes a branch whose OID changed after creation began.

## 6.9 Edge-condition matrix

| Condition | Outcome/message |
|---|---|
| Invalid branch name | `new.branch_invalid` |
| Branch already attached anywhere | `new.branch_checked_out` + `acre go` hint |
| Existing local branch + `--from` | `new.existing_branch_from_conflict` |
| Existing local branch + `--fresh` | `new.existing_branch_fresh_conflict` |
| Exact remote branch on one remote | tracking mode |
| Same remote branch on multiple remotes | `new.remote_branch_ambiguous` |
| No default/explicit base | `new.no_default_base` or `new.base_not_found` |
| `--fresh` on tag/raw OID/detached `.`/no-upstream local | `new.fresh_unavailable` |
| Exact fetch fails | `new.fetch_failed`; no branch/worktree created |
| Destination exists as any filesystem object | `new.path_exists`; never delete it |
| Git registration points to missing destination | `new.path_registered_missing`; doctor hint |
| Parent unwritable | shared directory error |
| Branch/path changes during lock acquisition | changed/busy error, no mutation |
| Git creates branch but checkout fails | rollback branch only if expected OID unchanged |
| Checkout succeeds but verification fails | remove only Acre-created safe artefacts or report partial |
| Metadata write fails | successful worktree + `new.metadata_warning` |
| Relative directory absent | open root + `new.relative_directory_missing` |
| Shell inactive | successful creation + `*_manual_cd`, exit 0 |
| `--stay` | no directive, `*_stayed` |
| `--json` | no prompt/navigation/markup, typed result |
| Interrupted before Git mutation | `error.interrupted`, unchanged |
| Interrupted after partial Git mutation | rollback or `new.creation_failed_partial`, exit 10 |
| No remote | local comparison fallback; never network unless exact refresh possible |
| Unborn repository | fail no base unless explicit valid commit exists |

---
# 7. `acre go`

## 7.1 Variants

| Invocation | Selector source | Navigation | Positive output |
|---|---|---|---|
| `acre go <selector>` | exact CLI selector | shell if active | `go.entered`, `go.already_here`, or `go.manual_cd` |
| `acre go` | interactive picker | shell if active | same; Esc uses `go.cancelled` with no visible bytes |
| `acre go --all` | global picker | shell if active | same |
| `acre go <global-selector> --all` | exact `<repo-key>:<selector>` | shell if active | same |
| `acre go ... --json` | exact resolution only | never | typed JSON |

## 7.2 Pseudocode

```text
function command_go(context, options):
  if options.all:
    scope = load_and_validate_known_repository_scope()
    inventories = load_inventories_for_scope(scope)
  else:
    repository = require_repository(context)
    inventories = [load_inventory(repository)]

  if options.selector absent:
    if context.output_mode == JSON or not context.interactive:
      FAIL(ACRE_SELECTOR_REQUIRED, error.selector_required, exit=2)

    picker = open_transient_worktree_picker(
      rows=overview_ordered_rows(inventories),
      action="go"
    )

    switch picker.result:
      CANCELLED_BY_ESCAPE:
        NO_OUTPUT(exit=0)   // catalogue id go.cancelled is zero bytes
      INTERRUPTED:
        FAIL(ACRE_INTERRUPTED, error.interrupted,
             state_statement="Nothing was changed.", exit=130)
      SELECTED(worktree): target = worktree
  else:
    resolution = resolve_selector(scope, inventories,
                                  options.selector,
                                  allow_current=true,
                                  allow_review=true)
    target = require_selector_result(resolution, options.selector)

  require_navigable_worktree(target)

  source_cwd = canonical(process_current_directory())
  source_worktree = find_containing_worktree(inventories, source_cwd)
  navigation = calculate_navigation_target(source_cwd, source_worktree, target)

  if source_cwd == navigation.path:
    if context.output_mode == JSON:
      return JSON_OK(go_payload(target, navigation,
                                navigated=false,
                                already_here=true))
    EMIT(go.already_here, path=navigation.path)
    RETURN(exit=0)

  if context.output_mode == JSON:
    return JSON_OK(go_payload(target, navigation,
                              navigated=false,
                              already_here=false))

  if context.shell_bridge is ACTIVE:
    shell_state.record_previous_atomically(session_id, source_cwd)
    directive.write_cd_atomically(navigation.path)
    EMIT(go.entered,
         navigation_display=display_navigation_path(target, navigation))
    if navigation.missing_relative:
      EMIT(go.relative_directory_missing,
           display_name=target.display_name)
    RETURN(exit=0)

  EMIT(go.manual_cd,
       display_name=target.display_name,
       path=navigation.path,
       quoted_path=quote_for_current_shell(navigation.path))
  if navigation.missing_relative:
    EMIT(go.relative_directory_missing,
         display_name=target.display_name)
  RETURN(exit=3)
```

## 7.3 Explicit non-actions

The implementation must have a test asserting that `command_go` cannot call any of:

```text
fetch, pull, push, switch, checkout, reset, stash,
read_status, ahead_behind, is_ancestor, branch mutation
```

The picker may display concise state from the inventory/overview cache, but target navigation cannot depend on a fresh status read.

## 7.4 Edge conditions

| Condition | Outcome |
|---|---|
| Outside repo without `--all` | `error.not_repository` |
| Selector missing, no TTY | `error.selector_required` |
| Picker Esc | no output, exit 0 |
| Picker Ctrl+C | `error.interrupted`, exit 130 |
| Exact selector absent | `error.worktree_not_found` with suggestions |
| Exact selector ambiguous | `error.worktree_ambiguous` |
| Target missing/broken/different repo | shared health error |
| Locked/dirty/conflicted/detached target | navigation allowed |
| Same exact destination | `go.already_here`; do not rewrite back history |
| Same worktree, different subdirectory | navigate and record previous exact directory |
| Matching subdirectory missing | target root + warning |
| Caller uses symlink | canonical containment prevents escape; display may retain friendly path |
| Shell bridge invalid protocol | fail exit 3; do not print a false entered result |
| No shell bridge | `go.manual_cd`, exit 3 |
| JSON | resolve/validate only, `navigated:false` |

---

# 8. `acre back`

## 8.1 Variants

`acre back` has one public syntax. Repetition toggles because the current path and stored previous path are atomically swapped.

## 8.2 Pseudocode

```text
function command_back(context, options):
  if options.json or context.shell_bridge is not ACTIVE:
    FAIL(ACRE_SHELL_REQUIRED, back.shell_required, exit=3)

  session_file = shell_state.path_for(context.shell_bridge.session_id)
  state = shell_state.read_and_validate(session_file)

  if state.corrupt:
    shell_state.quarantine(session_file)
    FAIL(ACRE_NO_PREVIOUS_LOCATION, back.no_previous, exit=4)

  if state.owner_or_mode_unsafe:
    FAIL(ACRE_SHELL_STATE_UNSAFE, back.no_previous, exit=4)

  if state.previous_directory absent:
    FAIL(ACRE_NO_PREVIOUS_LOCATION, back.no_previous, exit=4)

  previous = state.previous_directory
  current = canonical(process_current_directory())

  if not filesystem.exists(previous) or
     not filesystem.is_accessible_directory(previous):
    shell_state.clear_previous_atomically(session_file)
    FAIL(ACRE_PREVIOUS_LOCATION_MISSING, back.previous_missing,
         path=previous, exit=4)

  // Swap before returning the directive as one atomic state update.
  shell_state.swap_current_and_previous_atomically(
    session_file,
    current=current,
    previous=previous
  )

  directive.write_cd_atomically(previous)

  display = best_effort_navigation_display(previous)
  // Display lookup may consult cached metadata; failure must not block navigation.
  EMIT(back.entered, navigation_display=display)
  RETURN(exit=0)
```

## 8.3 Edge conditions

| Condition | Outcome |
|---|---|
| No wrapper/directive/session | `back.shell_required` |
| No previous entry | `back.no_previous` |
| Corrupt state | quarantine, then `back.no_previous` |
| Unsafe file ownership/mode | refuse; do not read attacker-controlled path |
| Previous directory removed/inaccessible | clear stale entry, `back.previous_missing` |
| Path has newlines/metacharacters | safe NUL directive + shell builtin `cd` |
| Display metadata unavailable | still navigate; display contracted path |
| Directive write fails after swap | attempt atomic rollback of state; report environment failure |
| Shell `cd` itself fails | wrapper returns failure and must restore previous-state pair when possible |
| Repeated `back` | toggles between exact directories |
| JSON or non-shell call | unsupported by design |

---

# 9. `acre show`

## 9.1 Variants

| Invocation | Target | Detail | Positive output |
|---|---|---|---|
| `acre show` | current worktree | edited | `show.attached`, `show.detached`, `show.review`, or `show.missing` |
| `acre show <selector>` | exact target | edited | same |
| `acre show ... --verbose` | exact/current | raw diagnostics added | same base template with verbose rows |
| `acre show ... --all` | global exact selector | edited | same |
| `acre show ... --json` | exact/current | complete typed detail | JSON only |

## 9.2 Pseudocode

```text
function command_show(context, options):
  scope, inventories = resolve_local_or_all_scope(context, options.all)

  if options.selector absent:
    current = find_current_registered_worktree(inventories,
                                                process_current_directory())
    if current absent:
      FAIL(ACRE_SELECTOR_REQUIRED, error.selector_required, exit=2)
    target = current
  else:
    target = require_selector_result(
      resolve_selector(scope, inventories, options.selector,
                       allow_current=true, allow_review=true),
      options.selector
    )

  if target.health in [MISSING, PRUNABLE]:
    detail = build_missing_detail(target)
    if context.output_mode == JSON: return JSON_OK(detail)
    EMIT(show.missing,
         display_name=target.display_name,
         path=target.path)
    RETURN(exit=0)

  if target.health in [BROKEN, INACCESSIBLE]:
    // Show remains an inspection command: render known facts and a health section.
    detail = build_degraded_detail_from_registration(target)
    if context.output_mode == JSON: return JSON_OK(detail)
    EMIT(select_show_identity_template(target),
         identity_rows=render_known_identity(detail, options.verbose),
         health_section=render_health(detail.health),
         other_sections="")
    RETURN(exit=0)

  head = inspect_head(target)
  status = try git.read_status(target.path)
  operation = try git.detect_operation(target.path)
  upstream = try read_branch_upstream_if_attached(target)
  comparison = try_resolve_comparison_base_without_network(target.repository)
  history = compare_if_possible(target, comparison)
  latest = try git.latest_commit(target.path)
  metadata = optional_metadata.read_and_validate_for(target)

  detail = WorktreeDetail(
    registration=target.registration,
    health=target.health,
    head=head,
    status=status.or_unknown,
    operation=operation.or_unknown,
    upstream=upstream,
    comparison=history,
    latest_commit=latest,
    provenance=metadata.valid_provenance,
    review=metadata.valid_review,
    diagnostics=options.verbose ? collect_verbose_diagnostics(...) : null
  )

  if context.output_mode == JSON:
    return JSON_OK(detail)

  identity_id =
    if detail.review.valid          -> show.review
    else if head is ATTACHED        -> show.attached
    else                            -> show.detached

  EMIT(identity_id,
       header_fields(detail),
       identity_rows=render_identity_rows(detail, options.verbose),
       changes_section=render_changes_section(detail.status),
       operation_section=render_operation_section(detail.operation),
       history_section=render_history_section(detail.comparison),
       latest_commit_section=render_latest(detail.latest_commit),
       health_section=render_health(detail.health))

  if status.failed:
    EMIT(show.status_unavailable, reason=status.concise_reason)
  RETURN(exit=0)
```

## 9.3 Truthfulness rules

```text
if exact Acre creation metadata matches worktree identity and current branch lineage:
  label = "Created from"
else if comparison base available:
  label = "Compared with"
else:
  omit origin/comparison row
```

Never infer historical creation base from merge-base and label it “Created from.”

## 9.4 Edge conditions

| Condition | Representation |
|---|---|
| Attached branch | `show.attached` |
| Review metadata matches detached OID | `show.review` |
| Other detached worktree | `show.detached` |
| Unborn HEAD | revision row omitted/`unborn`; no ahead/behind |
| Missing/prunable registration | `show.missing`, exit 0 |
| No upstream/upstream gone | omit or health note; not fatal |
| No comparison base | omit history comparison with warning only if useful |
| Dirty submodule/conflicts | Changes and Operation sections |
| Merge/rebase/cherry-pick/revert/bisect | explicit Operation section |
| Locked | Lock row/reason, especially verbose |
| Status read fails | known sections + `show.status_unavailable` |
| Metadata stale | ignore metadata and use Git identity; verbose health note |
| Bare main repository | show registration-level facts; no fake worktree status |
| JSON | include unknown/error fields structurally; no human warning line |

---

# 10. `acre path`

## 10.1 Variants

| Invocation | Output |
|---|---|
| `acre path` | raw current worktree root + newline |
| `acre path <selector>` | raw selected worktree root + newline |
| `acre path <selector> --all` | raw globally selected root + newline |
| `acre path ... --json` | `{ "path": ..., "worktree": ... }` |

## 10.2 Pseudocode

```text
function command_path(context, options):
  scope, inventories = resolve_local_or_all_scope(context, options.all)

  if options.selector absent:
    target = find_current_registered_worktree(inventories,
                                               process_current_directory())
    if target absent:
      FAIL(ACRE_SELECTOR_REQUIRED, error.selector_required, exit=2)
  else:
    target = require_selector_result(
      resolve_selector(scope, inventories, options.selector,
                       allow_current=true, allow_review=true),
      options.selector
    )

  require_navigable_worktree(target)
  absolute = canonical(target.path)

  if context.output_mode == JSON:
    return JSON_OK({
      "path": absolute,
      "worktree": worktree_identity_json(target)
    })

  // This is a raw contract: no markup, no contraction, no heading.
  RAW_STDOUT(encode_os_path_losslessly_for_platform(absolute) + newline)
  RETURN(exit=0)
```

## 10.3 Edge conditions

- No selector outside a worktree: selector/current error.
- Missing/broken target: shared health error on stderr.
- Newline in path: emit literal platform path; documentation warns line parsers.
- Non-UTF-8 Unix path: implementation should write OS bytes where language permits; JSON must report an encoding error or documented escaped representation rather than corrupting it.
- Never write progress or shell directives.

---

# 11. `acre in`

## 11.1 Variants

The child program and its exit state are the positive output. Acre prints no success wrapper.

```text
acre in <selector> -- <program> [args...]
acre in <selector> -- sh -c '<shell syntax>'
```

JSON is rejected because Acre must not claim ownership of the child’s stdout.

## 11.2 Pseudocode

```text
function command_in(context, options):
  if context.output_mode == JSON:
    FAIL(ACRE_UNSUPPORTED_COMBINATION, error.unknown_option,
         option="--json", exit=2)

  if options.separator_missing or options.argv.empty:
    FAIL(ACRE_PROGRAM_REQUIRED, in.program_required, exit=2)

  repository = require_repository(context)
  inventory = load_inventory(repository)
  target = require_selector_result(
    resolve_selector(LOCAL_REPOSITORY(repository), [inventory],
                     options.selector,
                     allow_current=true,
                     allow_review=true),
    options.selector
  )
  require_navigable_worktree(target)

  child_env = process_environment_copy()
  child_env["ACRE"] = "1"
  child_env["ACRE_WORKTREE_PATH"] = target.path
  child_env["ACRE_WORKTREE_BRANCH"] = target.branch ?? ""
  child_env["ACRE_REPOSITORY_COMMON_DIR"] = repository.common_dir

  spawn_result = process.spawn_direct_argv(
    program=options.argv[0],
    args=options.argv[1..],
    cwd=target.path,
    env=child_env,
    stdin=INHERIT,
    stdout=INHERIT,
    stderr=INHERIT,
    process_group=appropriate_platform_default
  )

  if spawn_result.not_found:
    FAIL(ACRE_CHILD_NOT_FOUND, in.command_not_found,
         program=options.argv[0], exit=127)

  if spawn_result.permission_or_other_failure:
    FAIL(ACRE_CHILD_SPAWN_FAILED, in.spawn_failed,
         program=options.argv[0],
         reason=spawn_result.concise_reason, exit=3)

  child = spawn_result.child
  forward_relevant_signals_without_interpreting_child_output(child)
  status = child.wait()

  if status.exited:
    RETURN(exit=status.code)
  if status.signaled:
    RETURN(exit=128 + status.signal_number) // platform conventions documented
```

## 11.3 Race handling

Immediately before spawning, recheck `filesystem.is_directory(target.path)`. If it disappears, use shared missing output and do not attempt another selector. Once the child starts, Acre does not supervise or reinterpret its files, status, or output.

## 11.4 Edge conditions

| Condition | Outcome |
|---|---|
| Missing `--`/program | `in.program_required` |
| Program absent from PATH | `in.command_not_found`, 127 |
| Relative executable such as `./tool` | resolved relative to target worktree by OS spawn semantics |
| Permission denied/spawn resource error | `in.spawn_failed` |
| Shell operators passed without explicit shell | passed as literal argv; Acre never evaluates them |
| Dirty/conflicted target | allowed |
| Interactive child | terminal inherited |
| Child exits nonzero | identical exit status; no Acre banner |
| Child signaled | conventional signaled exit |
| Ctrl+C | delivered to child; Acre returns child result |
| Target disappears before spawn | worktree missing error |
| JSON | parser/combination refusal |

---

# 12. `acre remove`

## 12.1 Variant matrix

| Invocation/condition | Planned worktree action | Branch action | Confirmation | Positive output |
|---|---|---|---|---|
| clean target | remove | keep | none | `remove.removed_kept_branch` |
| clean detached | remove | none | none | `remove.removed_detached` |
| `--dry-run` | none | keep | none | `remove.dry_run_keep` |
| `--delete-branch --dry-run` and proven merged | none | delete | none | `remove.dry_run_delete` |
| `--delete-branch`, proven merged | remove | delete | normal unless `--yes` | `remove.removed_deleted_branch` |
| `--discard` and dirty | remove + discard files | keep | typed branch | kept result |
| `--discard-branch` | remove | delete unmerged | typed branch | deleted result |
| locked + `--unlock` | unlock + remove | selected action | normal/typed per risk | normal result |
| current worktree + shell bridge | two-phase move then remove | selected | same | `remove.removed_current` |
| user declines | none | none | no | `remove.cancelled` |
| branch deletion fails after removal | removed | kept accidentally | n/a | `remove.partial_branch_kept` |

`--yes` never bypasses typed confirmation for file or unmerged-history destruction.

## 12.2 Build target

```text
function command_remove(context, options):
  repository = require_repository(context)
  inventory = load_inventory(repository)

  if options.selector absent:
    if not context.interactive or context.output_mode == JSON:
      FAIL(ACRE_SELECTOR_REQUIRED, error.selector_required, exit=2)
    picker = open_transient_worktree_picker(
      rows=inventory.excluding_main(), action="remove")
    if picker.escape: NO_OUTPUT(exit=0)
    if picker.interrupt: FAIL(...error.interrupted..., exit=130)
    target = picker.selected
  else:
    target = require_selector_result(
      resolve_selector(LOCAL_REPOSITORY(repository), [inventory],
                       options.selector,
                       allow_current=true,
                       allow_review=true),
      options.selector)

  plan = build_remove_plan(context, repository, inventory, target, options)

  if options.dry_run:
    render_remove_plan(plan)
    RETURN(exit=0)

  authorize_remove_plan(context, plan, options)

  return with_repository_mutation_lock(repository, "acre remove", ->
    begin_or_apply_remove(context, repository, plan, options)
  )
```

## 12.3 Build removal plan

```text
function build_remove_plan(context, repository, inventory, target, options):
  if target.is_main:
    FAIL(ACRE_MAIN_WORKTREE, remove.main_refusal,
         path=target.path, exit=6)

  require_navigable_worktree(target)

  users = shell_registry.live_sessions_inside(target.path)
  users.remove(context.current_shell_session)
  if not users.empty:
    FAIL(ACRE_WORKTREE_IN_USE, remove.in_use,
         display_name=target.display_name,
         sessions_block=render_sessions(users), exit=6)

  operation = git.detect_operation(target.path)
  if operation.is_in_progress:
    FAIL(ACRE_OPERATION_IN_PROGRESS, remove.operation_in_progress,
         display_name=target.display_name,
         operation=operation.display, exit=7)

  if target.locked and not options.unlock:
    FAIL(ACRE_WORKTREE_LOCKED, remove.locked,
         display_name=target.display_name,
         reason=target.lock_reason ?? "No reason was recorded.", exit=6)

  status = git.read_status(target.path)
  ignored = git.ignored_entries(target.path, bounded_limit)

  if status.is_dirty and not options.discard:
    FAIL(ACRE_DIRTY_WORKTREE, remove.dirty_refusal,
         display_name=target.display_name,
         change_summary=render_change_summary(status), exit=6)

  if options.discard_branch:
    options.delete_branch = true

  branch_plan = KEEP_OR_NONE
  comparison = null

  if options.delete_branch:
    if target.head is DETACHED:
      branch_plan = NONE
    else:
      branch = target.head.branch
      branch_oid = target.head.oid
      comparison = try git.resolve_comparison_base(repository)

      if comparison unavailable and not options.discard_branch:
        FAIL(ACRE_BRANCH_DELETE_UNSAFE, remove.delete_branch_not_safe,
             branch=branch,
             reason="A comparison base could not be resolved.", exit=6)

      merged = comparison available
               ? git.is_ancestor(repository, branch_oid, comparison.oid)
               : UNKNOWN

      if merged != TRUE and not options.discard_branch:
        FAIL(ACRE_BRANCH_DELETE_UNSAFE, remove.delete_branch_not_safe,
             branch=branch,
             reason=render_not_merged_reason(...), exit=6)

      branch_plan = DELETE(
        branch=branch,
        expected_oid=branch_oid,
        base=comparison,
        unmerged_authorized=(merged != TRUE and options.discard_branch)
      )

  current_contains = canonical(process_current_directory()) inside target.path
  safe_destination = current_contains
                     ? select_safe_removal_destination(context, inventory, target)
                     : null

  if current_contains and safe_destination unavailable:
    FAIL(ACRE_NO_SAFE_DESTINATION, remove.current_shell_required,
         path=target.path, exit=3)

  destructive = status.is_dirty or
                branch_plan.unmerged_authorized

  return RemovalPlan(
    target_identity=target.stable_identity,
    expected_path=target.path,
    expected_head=target.head,
    expected_status_fingerprint=status.fingerprint,
    expected_operation=NONE,
    expected_lock=target.lock_state,
    unlock=target.locked and options.unlock,
    discard_files=status.is_dirty,
    ignored_inventory=ignored,
    branch_plan=branch_plan,
    comparison=comparison,
    current_contains=current_contains,
    safe_destination=safe_destination,
    requires_typed_confirmation=destructive,
    requires_normal_confirmation=(branch_plan is DELETE and not destructive)
                                or (target.locked and options.unlock),
    created_at=now
  )
```

## 12.4 Render and authorize

```text
function render_remove_plan(plan):
  if plan.branch_plan is DELETE:
    EMIT(remove.dry_run_delete,
         path=plan.expected_path,
         branch=plan.branch_plan.branch,
         base=plan.branch_plan.base.display_name)
  else:
    EMIT(remove.dry_run_keep,
         path=plan.expected_path,
         branch=plan.expected_head.branch_or_none)

  if plan.ignored_inventory.nonempty:
    EMIT(remove.ignored_inventory_note,
         ignored_summary=plan.ignored_inventory.summary)
```

```text
function authorize_remove_plan(context, plan, options):
  if context.output_mode == JSON:
    if plan.requires_typed_confirmation:
      FAIL(ACRE_JSON_CONFIRMATION_REQUIRED,
           error.json_destructive_confirmation,
           required_flags_and_human_step=..., exit=6)
    if plan.requires_normal_confirmation and not options.yes:
      FAIL(ACRE_CONFIRMATION_REQUIRED,
           error.non_tty_confirmation, exit=6)
    return

  if plan.requires_typed_confirmation:
    if not context.interactive:
      FAIL(ACRE_CONFIRMATION_REQUIRED,
           error.non_tty_confirmation, exit=6)
    answer = PROMPT(remove.confirm_typed,
                    discard_block=render_discard_risks(plan),
                    path=plan.expected_path,
                    branch_delete_block=render_branch_risk(plan),
                    branch=plan.confirmation_name)
    if answer == TYPED_MISMATCH:
      FAIL(ACRE_CONFIRMATION_MISMATCH,
           remove.confirmation_mismatch, exit=6)
    if answer in [NO, CANCELLED]:
      EMIT(remove.cancelled)
      RETURN_EARLY(exit=0)
    return

  if plan.requires_normal_confirmation and not options.yes:
    if not context.interactive:
      FAIL(...error.non_tty_confirmation..., exit=6)
    answer = PROMPT(remove.confirm_normal,
                    path=plan.expected_path,
                    branch_action_line=render_branch_action(plan))
    if answer != YES:
      EMIT(remove.cancelled)
      RETURN_EARLY(exit=0)
```

## 12.5 Current-worktree two-phase protocol

```text
function begin_or_apply_remove(context, repository, plan, options):
  if plan.current_contains:
    if context.shell_bridge is not ACTIVE:
      FAIL(ACRE_SHELL_REQUIRED, remove.current_shell_required,
           path=plan.expected_path,
           safe_path=plan.safe_destination, exit=3)

    token = runtime.write_pending_operation_atomically(
      kind="remove",
      repository_id=repository.id,
      plan=plan,
      invoking_session=context.shell_bridge.session_id,
      expires_at=now + short_timeout,
      owner=current_user,
      mode=0600
    )

    directive.write_resume_after_cd_atomically(
      destination=plan.safe_destination,
      token=token
    )
    RETURN_PRIVATE(exit=194)

  return apply_remove_plan(context, repository, plan, options)
```

The shell wrapper changes directory and calls `acre __resume <token>`. Public final output comes from the resumed process only.

## 12.6 Revalidate and mutate

```text
function apply_remove_plan(context, repository, plan, options):
  current = rehydrate_worktree_by_stable_identity(repository,
                                                  plan.target_identity)

  if current missing or canonical(current.path) != plan.expected_path:
    FAIL(ACRE_CHANGED_SINCE_PREVIEW, remove.changed_since_preview,
         reason="The worktree registration changed.", exit=6)

  if current.is_main:
    FAIL(...remove.main_refusal...)

  if plan.current_contains and process_current_directory() still inside current.path:
    FAIL(ACRE_SHELL_REQUIRED, remove.current_shell_required, exit=3)

  if other_live_shells_inside(current.path):
    FAIL(...remove.in_use...)

  current_operation = git.detect_operation(current.path)
  current_status = git.read_status(current.path)
  current_head = inspect_head(current)

  if current_operation.is_in_progress:
    FAIL(...remove.operation_in_progress...)

  if current_head != plan.expected_head or
     current_status.fingerprint != plan.expected_status_fingerprint or
     current.lock_state != plan.expected_lock:
    FAIL(ACRE_CHANGED_SINCE_PREVIEW, remove.changed_since_preview,
         reason=render_state_delta(plan, current), exit=6)

  if plan.branch_plan is DELETE:
    base_now = git.resolve_commit(repository, plan.branch_plan.base.name)
    branch_now = git.local_branch_oid(repository, plan.branch_plan.branch)
    if base_now != plan.branch_plan.base.oid or
       branch_now != plan.branch_plan.expected_oid:
      FAIL(ACRE_CHANGED_SINCE_PREVIEW, remove.changed_since_preview,
           reason="The branch or comparison base moved.", exit=6)

  if plan.unlock:
    unlock = git.worktree_unlock(repository, current.path)
    if unlock.failed:
      FAIL(ACRE_GIT_FAILED, error.git_failed,
           summary="Acre could not unlock the worktree.",
           change_statement="Nothing was removed.", exit=7)

  remove_result = git.remove_worktree(
    repository,
    current.path,
    force_internal=plan.discard_files or ignored_contents_require_git_force
  )

  if remove_result.failed:
    state = inspect_post_remove_failure(repository, current.path)
    if state.worktree_still_registered_and_path_present:
      FAIL(ACRE_GIT_FAILED, error.git_failed,
           summary="Acre could not remove the worktree.",
           change_statement="Nothing was removed.", exit=7)
    FAIL(ACRE_PARTIAL, error.partial_mutation,
         summary="The worktree was only partially removed.",
         change_statement=state.recovery, exit=10)

  optional_metadata.remove_for(current.id) // warning-only failure

  branch_deleted = false
  if plan.branch_plan is DELETE:
    deletion = git.delete_branch_ref_atomic(
      repository,
      plan.branch_plan.branch,
      plan.branch_plan.expected_oid
    )
    if deletion.success:
      git.remove_branch_config(repository, plan.branch_plan.branch)
      branch_deleted = true
    else:
      EMIT_OR_FAIL_PARTIAL(remove.partial_branch_kept,
                           path=current.path,
                           branch=plan.branch_plan.branch,
                           reason=deletion.concise_reason,
                           exit=10)

  if context.output_mode == JSON:
    return JSON_OK(removal_result_json(plan, branch_deleted))

  if plan.current_contains:
    EMIT(remove.removed_current,
         safe_display=display_destination(plan.safe_destination),
         display_name=current.display_name,
         branch_result_line=render_branch_result(plan, branch_deleted),
         safe_navigation_display=display_destination(plan.safe_destination))
  else if current.head is DETACHED:
    EMIT(remove.removed_detached, path=current.path)
  else if branch_deleted:
    EMIT(remove.removed_deleted_branch,
         branch=plan.branch_plan.branch)
  else:
    EMIT(remove.removed_kept_branch,
         path=current.path,
         branch=current.head.branch)
  RETURN(exit=0)
```

## 12.7 Safe destination selection

```text
function select_safe_removal_destination(context, inventory, target):
  relative = caller_relative_path_inside(target)
  main = inventory.main_worktree_if_healthy

  candidates = []
  if main and relative and accessible_directory(main.path / relative):
    candidates.append(main.path / relative)
  if main and accessible_directory(main.path):
    candidates.append(main.path)
  if shell_state.previous and not inside(shell_state.previous, target.path):
    candidates.append(shell_state.previous)
  parent = nearest_existing_parent(target.path)
  if parent and not inside(parent, target.path):
    candidates.append(parent)
  if home_directory_accessible(): candidates.append(home)

  return first canonical candidate that is outside target and not symlinked into target
```

## 12.8 Edge-condition matrix

| Condition | Outcome |
|---|---|
| No selector and no TTY | selector required |
| Main worktree | `remove.main_refusal` |
| Missing/broken registration | shared health/doctor guidance |
| Another live Acre shell inside | `remove.in_use`; never evict |
| Operation in progress | `remove.operation_in_progress`; v1 never discards it |
| Locked without `--unlock` | `remove.locked` |
| Dirty without `--discard` | `remove.dirty_refusal` |
| Ignored files only | allowed, but plan names ignored contents |
| `--delete-branch` not ancestry-proven | `remove.delete_branch_not_safe` |
| `--discard-branch` | typed confirmation required |
| `--yes` with destructive plan | still typed confirmation; no bypass |
| Current target, no shell bridge | `remove.current_shell_required` |
| No safe destination | refuse before mutation |
| State changes after prompt | `remove.changed_since_preview`, no mutation |
| Path replaced by symlink/different repo | changed/broken refusal |
| Git remove fails unchanged | exit 7, nothing removed |
| Worktree removed, branch deletion fails | `remove.partial_branch_kept`, exit 10 |
| Metadata cleanup fails | Git result remains success; doctor can clean metadata |
| User cancels | `remove.cancelled`, exit 0 |
| JSON normal destructive action | requires explicit allowed flags/`--yes`; never prompts |
| Ctrl+C before mutation | interrupted, unchanged |
| Ctrl+C after worktree removal | inspect and report complete/partial; never generic interrupted only |

---
# 13. `acre clean`

## 13.1 Variants

| Invocation | Network | Mutation | Positive output |
|---|---|---|---|
| `acre clean` | no | after plan + prompt | `clean.none`, `clean.plan`, `clean.result`, cancel |
| `acre clean --dry-run` | no | never | `clean.none` or `clean.plan` |
| `acre clean --yes` | no | yes without ordinary prompt | result |
| `acre clean --fresh` | exact base fetch | after prompt | same |
| `acre clean --verbose` | no | after prompt | plan/result plus skipped detail |
| `acre clean --json --dry-run` | no | never | typed plan |
| `acre clean --json --yes` | no | yes | typed result |

JSON without either `--dry-run` or `--yes` is rejected because JSON never prompts.

## 13.2 Pseudocode

```text
function command_clean(context, options):
  if context.output_mode == JSON and not options.dry_run and not options.yes:
    FAIL(ACRE_JSON_CONFIRMATION_REQUIRED,
         error.json_destructive_confirmation,
         required_flags_and_human_step="Use --dry-run or --yes.", exit=6)

  repository = require_repository(context)
  comparison = try git.resolve_comparison_base(repository)
  if comparison unavailable:
    FAIL(ACRE_BASE_NOT_FOUND, clean.base_missing,
         candidates_block=render_ref_candidates(repository), exit=4)

  if options.fresh:
    refresh = determine_exact_refresh_target(comparison)
    if refresh unavailable:
      FAIL(ACRE_FRESH_UNAVAILABLE, clean.fresh_unavailable,
           base=comparison.display_name,
           reason=refresh.reason, exit=2)

    progress = delayed_progress(progress.new.fetching,
                                base=comparison.display_name)
    fetch = git.fetch_exact_remote_branch(repository,
                                          refresh.remote,
                                          refresh.branch)
    progress.complete()
    if fetch.failed:
      FAIL(ACRE_FETCH_FAILED, clean.fetch_failed,
           base=comparison.display_name,
           reason=fetch.concise_reason, exit=8)

    comparison = re_resolve_exact_ref_after_fetch(comparison)

  inventory = load_inventory(repository)
  current_cwd = canonical(process_current_directory())
  current_worktree = inventory.containing(current_cwd)
  live_shell_paths = shell_registry.live_paths_for_repository(repository.id)

  progress = delayed_progress(progress.clean.inspecting,
                              count_phrase=pluralize_worktrees(inventory.count))
  inspections = parallel_map_stable(inventory.records,
    record -> classify_clean_candidate(record,
                                       comparison,
                                       current_worktree,
                                       live_shell_paths))
  progress.complete()

  candidates = inspections.where(kind == SAFE_CANDIDATE)
  skipped = inspections.where(kind != SAFE_CANDIDATE)

  plan = CleanPlan(
    repository_id=repository.id,
    base_name=comparison.display_name,
    base_oid=comparison.oid,
    fresh=options.fresh,
    candidates=candidates,
    skipped=skipped,
    created_at=now
  )

  if candidates.empty:
    payload = clean_plan_json(plan)
    if context.output_mode == JSON: return JSON_OK(payload)
    EMIT(clean.none, base=comparison.display_name)
    if options.verbose: emit_verbose_skipped(skipped)
    RETURN(exit=0)

  if context.output_mode == JSON:
    if options.dry_run:
      return JSON_OK(clean_plan_json(plan))
  else:
    EMIT(clean.plan,
         candidate_block=render_clean_candidates(candidates),
         worktree_count_phrase=pluralize_worktrees(candidates.count),
         branch_count_phrase=pluralize_branches(candidates.count),
         base=comparison.display_name,
         skipped_block=options.verbose ? render_skipped(skipped) : "")
    if candidates.any_ignored_contents:
      EMIT(clean.ignored_inventory_note)

  if options.dry_run:
    RETURN(exit=0)

  if not options.yes:
    if not context.interactive:
      FAIL(ACRE_CONFIRMATION_REQUIRED,
           clean.confirmation_required,
           hint="Use --yes or --dry-run.", exit=6)
    answer = PROMPT(clean.confirm)
    if answer != YES:
      EMIT(clean.cancelled)
      RETURN(exit=0)

  return with_repository_mutation_lock(repository, "acre clean", ->
    apply_clean_plan(context, repository, plan, options)
  )
```

## 13.3 Candidate classification

```text
function classify_clean_candidate(record, comparison,
                                  current_worktree, live_shell_paths):
  if record.is_main:
    return SKIP("main worktree")
  if record == current_worktree:
    return SKIP("current worktree")
  if record.health != HEALTHY:
    return SKIP(health_reason(record.health))
  if record.locked:
    return SKIP("locked")
  if record.head is not ATTACHED:
    return SKIP("detached")
  if any path in live_shell_paths is inside record.path:
    return SKIP("used by another Acre shell")

  operation = try git.detect_operation(record.path)
  if operation.failed:
    return SKIP("operation state unavailable")
  if operation.is_in_progress:
    return SKIP(operation.display + " in progress")

  status = try git.read_status(record.path)
  if status.failed:
    return SKIP("status unavailable")
  if status.is_dirty:
    return SKIP(render_change_summary(status))

  branch = git.local_branch(record.repository, record.head.branch)
  if branch missing:
    return SKIP("local branch is missing")
  if branch.oid != record.head.oid:
    return SKIP("worktree HEAD and branch ref differ")
  if branch.full_ref == comparison.full_ref:
    return SKIP("comparison-base branch")

  ancestry = git.is_ancestor(record.repository, branch.oid, comparison.oid)
  if ancestry == FALSE:
    return SKIP("branch is not fully merged into " + comparison.display_name)
  if ancestry == UNKNOWN:
    return SKIP("merge state could not be proven")

  ignored = git.ignored_entries(record.path, bounded_limit)

  return SAFE_CANDIDATE(
    worktree_identity=record.stable_identity,
    expected_path=record.path,
    branch=branch.name,
    branch_oid=branch.oid,
    base_oid=comparison.oid,
    status_fingerprint=status.fingerprint,
    ignored_inventory=ignored
  )
```

Squash-merge/provider metadata is never consulted to promote a skipped branch into a safe candidate.

## 13.4 Apply clean plan

```text
function apply_clean_plan(context, repository, plan, options):
  current_base_oid = git.resolve_commit(repository, plan.base_name)
  if current_base_oid != plan.base_oid:
    // Do not fail the whole command blindly; every candidate proof used old base.
    FAIL(ACRE_CHANGED_SINCE_PREVIEW, clean.base_changed,
         base=plan.base_name,
         exit=6)

  removed = []
  skipped = []
  partial = []

  for candidate in plan.candidates in displayed_order:
    progress = delayed_progress(progress.clean.removing,
                                display_name=candidate.branch)

    revalidation = revalidate_clean_candidate(repository,
                                              candidate,
                                              plan.base_oid)
    if revalidation.not_safe:
      progress.complete()
      skipped.append({candidate, reason=revalidation.reason})
      continue

    remove = git.remove_worktree(repository,
                                 candidate.expected_path,
                                 force_internal=ignored_contents_may_require_force)
    if remove.failed:
      progress.complete()
      after = inspect_candidate_after_remove_failure(candidate)
      if after.unchanged:
        skipped.append({candidate, reason=remove.concise_reason})
      else:
        partial.append({candidate, state=after})
      continue

    branch_delete = git.delete_branch_ref_atomic(
      repository,
      candidate.branch,
      candidate.branch_oid)

    if branch_delete.failed:
      progress.complete()
      partial.append({
        candidate,
        state="worktree removed; branch kept",
        reason=branch_delete.concise_reason
      })
      continue

    config_cleanup = git.remove_branch_config(repository, candidate.branch)
    metadata_cleanup = optional_metadata.remove_for(candidate.worktree_identity)
    // These cleanups do not resurrect a removed branch; record warning/doctor item.

    removed.append(candidate)
    progress.complete()

  result = CleanResult(base=plan.base,
                       removed=removed,
                       skipped=skipped,
                       partial=partial)

  if context.output_mode == JSON:
    if not partial.empty:
      JSON_FAIL(result.as_partial_error(), exit=10)
    return JSON_OK(result)

  if not partial.empty:
    FAIL(ACRE_PARTIAL, clean.partial,
         removed_block=render_removed(removed),
         partial_block=render_partial(partial),
         skipped_block=render_skipped(skipped), exit=10)

  if skipped.empty:
    EMIT(clean.result,
         worktree_count_phrase=pluralize_worktrees(removed.count),
         branch_count_phrase=pluralize_branches(removed.count))
  else:
    EMIT(clean.result_with_skips,
         worktree_count_phrase=pluralize_worktrees(removed.count),
         branch_count_phrase=pluralize_branches(removed.count),
         skipped_count_phrase=pluralize_worktrees(skipped.count))
  RETURN(exit=0)
```

## 13.5 Revalidation

```text
function revalidate_clean_candidate(repository, candidate, base_oid):
  inventory = load_inventory(repository)
  current = inventory.by_identity(candidate.worktree_identity)
  if current missing: return NOT_SAFE("registration changed")
  if canonical(current.path) != candidate.expected_path:
    return NOT_SAFE("path changed")
  if current.is_main or current.locked or current.head is not ATTACHED:
    return NOT_SAFE("worktree type changed")
  if live_shell_inside(current.path):
    return NOT_SAFE("a shell entered it")

  status = git.read_status(current.path)
  operation = git.detect_operation(current.path)
  branch_oid = git.local_branch_oid(repository, candidate.branch)

  if status.fingerprint != candidate.status_fingerprint or status.is_dirty:
    return NOT_SAFE("working tree changed")
  if operation.is_in_progress:
    return NOT_SAFE(operation.display + " started")
  if branch_oid != candidate.branch_oid or current.head.oid != branch_oid:
    return NOT_SAFE("branch advanced")
  if git.is_ancestor(repository, branch_oid, base_oid) != TRUE:
    return NOT_SAFE("merge proof changed")

  return SAFE
```

## 13.6 Edge conditions

| Condition | Outcome |
|---|---|
| No comparison base | fail before plan |
| `--fresh` base not refreshable | clean-specific fresh refusal |
| Fetch/auth/network failure | `clean.fetch_failed`; unchanged |
| No candidates | `clean.none` |
| Candidate dirty/locked/current/detached/missing/in-use | skip, optionally explain |
| Squash-merged only | skip; not ancestry-proven |
| Ignored caches | list in plan; still candidate |
| Non-TTY default | confirmation required |
| `--dry-run` | exact plan, no prompt/mutation |
| JSON no `--dry-run/--yes` | reject |
| User declines | `clean.cancelled` |
| Base force-pushed after plan | fail/skip before mutations |
| Candidate becomes dirty/entered/locked/advanced | skip that candidate |
| One removal fails unchanged | skip and continue; result with skips |
| Worktree removed, branch deletion fails | partial, exit 10 |
| Some complete, one partial | report all exact states, exit 10 |
| Ctrl+C between candidates | finish inspecting current candidate state, report completed/remaining; never imply rollback of earlier completed removals |

---

# 14. `acre review`

## 14.1 Variants

| Existing review state | Flags/navigation | Positive output |
|---|---|---|
| no review worktree | enter | `review.created_entered` |
| no review worktree | `--stay`/JSON | `review.created_stayed` / JSON |
| no review, no shell bridge | default | `review.created_manual_cd` |
| same PR head exists | enter/stay/manual | `review.reused_*` |
| new PR head, no `--refresh`, interactive | prompt | decline `review.refresh_declined_*`; approve updated IDs |
| new PR head, `--refresh`, clean | recreate | `review.updated_*` |
| PR closed/merged | any successful checkout | success + `review.closed_note` |

## 14.2 Validate and query

```text
function command_review(context, options):
  if missing options.selector:
    FAIL(ACRE_MISSING_ARGUMENT, error.missing_argument,
         argument="number-or-url", usage="acre review <number-or-url>", exit=2)

  if options.json: options.stay = true

  repository = require_repository(context)

  if git.gh_version() absent:
    FAIL(ACRE_PROVIDER_UNAVAILABLE, review.gh_missing, exit=8)

  auth = git.gh_auth_status(host_from_repository_or_selector(repository,
                                                             options.selector))
  if not auth.usable:
    FAIL(ACRE_PROVIDER_AUTH, review.auth_failed,
         host=auth.host,
         reason=auth.reason, exit=8)

  progress = delayed_progress(progress.review.querying,
                              selector=options.selector)
  pr = git.gh_pr_view(repository, options.selector)
  progress.complete()

  if pr.not_found_or_not_pr:
    FAIL(ACRE_PR_NOT_FOUND, review.not_found,
         selector=options.selector, exit=4)
  if pr.provider_failure:
    FAIL(classify_provider_error(pr), appropriate_review_error, exit=8)

  review_path = acre_layout.review_path(repository, pr.number)
  inventory = load_inventory(repository)
  existing = find_review_worktree(inventory, optional_metadata, pr.number)

  if existing absent:
    return create_review_worktree(context, repository, inventory,
                                  pr, review_path, options,
                                  result_kind=CREATED)

  return handle_existing_review(context, repository, inventory,
                                existing, pr, review_path, options)
```

## 14.3 Create review worktree

```text
function create_review_worktree(context, repository, inventory,
                                pr, review_path, options, result_kind):
  if filesystem.lexists(review_path) and
     inventory.registration_at(review_path) absent:
    FAIL(ACRE_PATH_EXISTS, review.path_exists,
         path=review_path, exit=5)

  source_cwd = canonical(process_current_directory())
  source_worktree = inventory.containing(source_cwd)

  return with_repository_mutation_lock(repository, "acre review", ->
    latest_inventory = load_inventory(repository)
    if latest_inventory.registration_at(review_path) now exists:
      // Another process won; re-enter existing-review flow rather than overwrite.
      return handle_existing_review(...)

    if filesystem.lexists(review_path):
      FAIL(...review.path_exists...)

    progress = delayed_progress(
      result_kind == UPDATED ? progress.review.refreshing
                             : progress.review.checking_out,
      number=pr.number)

    checkout = git.gh_pr_checkout_worktree(repository,
                                           pr.selector_for_checkout,
                                           review_path)
    progress.complete()

    if checkout.failed:
      rollback_review_checkout_if_safe(repository, review_path)
      FAIL(ACRE_REVIEW_CHECKOUT_FAILED, review.checkout_failed,
           number=pr.number,
           reason=checkout.concise_reason, exit=8)

    record = load_inventory(repository).registration_at(review_path)
    if record absent:
      rollback = rollback_review_checkout_if_safe(...)
      FAIL(rollback.complete ? ACRE_REVIEW_CHECKOUT_FAILED : ACRE_PARTIAL,
           rollback.complete ? review.checkout_failed : error.git_failed,
           ..., exit=rollback.complete ? 8 : 10)

    actual_oid = git.head_oid(review_path)
    if actual_oid != pr.head_oid:
      rollback = rollback_review_checkout_if_safe(...)
      FAIL(ACRE_REVIEW_HEAD_MISMATCH, review.checkout_failed,
           number=pr.number,
           reason="The checked-out commit did not match the pull request head.",
           exit=rollback.complete ? 8 : 10)

    metadata_error = optional_metadata.try_write_review(record.id, pr)

    navigation = calculate_navigation_target(source_cwd,
                                             source_worktree,
                                             record)

    payload = review_result_json(result_kind, pr, review_path,
                                 navigation, metadata_error)

    if context.output_mode == JSON:
      return JSON_OK(payload)

    ids = select_review_success_ids(result_kind,
                                    stay=options.stay,
                                    shell_active=context.shell_bridge is ACTIVE)

    if options.stay:
      EMIT(ids.stayed, pr_fields(pr), path=review_path)
    else if context.shell_bridge is ACTIVE:
      shell_state.record_previous_atomically(session_id, source_cwd)
      directive.write_cd_atomically(navigation.path)
      EMIT(ids.entered, pr_fields(pr), navigation_display=display(...))
    else:
      EMIT(ids.manual_cd, pr_fields(pr), path=review_path,
           quoted_path=quote(review_path))

    if pr.state in [CLOSED, MERGED]:
      EMIT(review.closed_note, number=pr.number, state=lowercase(pr.state))

    if metadata_error:
      EMIT(new.metadata_warning, reason=metadata_error.concise_reason)

    RETURN(exit=0)
  )
```

## 14.4 Existing review

```text
function handle_existing_review(context, repository, inventory,
                                existing, pr, review_path, options):
  require_navigable_worktree(existing)
  local_oid = git.head_oid(existing.path)

  if local_oid == pr.head_oid:
    return finish_existing_review_navigation(context, inventory,
                                             existing, pr, options,
                                             result_kind=REUSED)

  status = git.read_status(existing.path)
  operation = git.detect_operation(existing.path)

  if status.is_dirty or operation.is_in_progress:
    FAIL(ACRE_DIRTY_REVIEW_REFRESH, review.dirty_refresh_refusal,
         number=pr.number,
         local_short_oid=short(local_oid),
         remote_short_oid=short(pr.head_oid),
         change_summary=render_change_summary(status),
         operation=operation.display_optional, exit=6)

  should_refresh = options.refresh
  if not options.refresh:
    if context.output_mode == JSON or not context.interactive:
      // JSON cannot prompt and does not imply refresh.
      return JSON_OK(review_result_json(
        action="stale_reused",
        pr=pr,
        path=existing.path,
        local_head_oid=local_oid,
        current_head_oid=pr.head_oid,
        refreshed=false,
        navigated=false
      )) if JSON
      else FAIL(ACRE_CONFIRMATION_REQUIRED,
                error.non_tty_confirmation,
                exit=6)

    answer = PROMPT(review.head_changed_prompt,
                    number=pr.number,
                    local_short_oid=short(local_oid),
                    remote_short_oid=short(pr.head_oid))
    if answer != YES:
      return finish_existing_review_navigation(context, inventory,
                                               existing, pr, options,
                                               result_kind=REFRESH_DECLINED,
                                               local_oid=local_oid)
    should_refresh = true

  if should_refresh:
    if process_current_directory() inside existing.path:
      if context.shell_bridge is not ACTIVE:
        FAIL(ACRE_SHELL_REQUIRED,
             review.refresh_current_shell_required,
             number=pr.number,
             path=existing.path, exit=3)

      safe = select_safe_review_refresh_destination(inventory, existing)
      token = runtime.write_pending_operation_atomically(
        kind="refresh-review",
        expected_existing_identity=existing.stable_identity,
        expected_local_oid=local_oid,
        expected_remote_oid=pr.head_oid,
        pr=pr,
        path=review_path,
        options=options
      )
      directive.write_resume_after_cd_atomically(safe, token)
      RETURN_PRIVATE(exit=194)

    return recreate_clean_review(context, repository, inventory,
                                 existing, pr, review_path, options)
```

## 14.5 Refresh transaction

```text
function recreate_clean_review(context, repository, inventory,
                               existing, pr, review_path, options):
  return with_repository_mutation_lock(repository, "acre review --refresh", ->
    current = rehydrate_worktree_by_identity(existing.stable_identity)
    if current missing or current.path != review_path:
      FAIL(ACRE_CHANGED_SINCE_PREVIEW, error.changed_concurrently,
           summary="The review worktree changed.", exit=5)

    if git.head_oid(current.path) != existing.expected_local_oid or
       git.read_status(current.path).is_dirty or
       git.detect_operation(current.path).is_in_progress:
      FAIL(ACRE_CHANGED_SINCE_PREVIEW,
           review.dirty_refresh_refusal, ..., exit=6)

    remove = git.remove_worktree(repository, review_path,
                                 force_internal=false)
    if remove.failed:
      FAIL(ACRE_GIT_FAILED, review.checkout_failed,
           reason="The existing clean review worktree could not be removed.",
           exit=7)

    // If recreation fails, the old detached OID remains known in the pending
    // operation/metadata and can be recreated; report exact recovery.
    return create_review_worktree(context, repository,
                                  load_inventory(repository),
                                  pr, review_path, options,
                                  result_kind=UPDATED)
  )
```

## 14.6 Finish reuse/navigation

```text
function finish_existing_review_navigation(context, inventory,
                                           existing, pr, options,
                                           result_kind, local_oid=null):
  source_cwd = canonical(process_current_directory())
  source_worktree = inventory.containing(source_cwd)
  navigation = calculate_navigation_target(source_cwd, source_worktree, existing)

  if context.output_mode == JSON:
    return JSON_OK(review_result_json(result_kind, pr, existing.path,
                                      navigation, local_oid))

  ids = select_review_success_ids(result_kind,
                                  stay=options.stay,
                                  shell_active=context.shell_bridge is ACTIVE)
  if options.stay:
    EMIT(ids.stayed, ...)
  else if context.shell_bridge is ACTIVE:
    shell_state.record_previous_atomically(session_id, source_cwd)
    directive.write_cd_atomically(navigation.path)
    EMIT(ids.entered, ...)
  else:
    EMIT(ids.manual_cd, ...)

  if pr.state in [CLOSED, MERGED]:
    EMIT(review.closed_note, number=pr.number, state=lowercase(pr.state))
  RETURN(exit=0)
```

## 14.7 Edge conditions

| Condition | Outcome |
|---|---|
| `gh` absent | `review.gh_missing` |
| auth/host access absent | `review.auth_failed` |
| invalid/not-found PR selector | `review.not_found` |
| non-GitHub remote/unsupported host | provider error with exact host guidance |
| fork PR | allowed through provider metadata/checkout |
| destination exists unregistered | `review.path_exists`; never delete |
| provider checkout fails | rollback safe artefacts; `review.checkout_failed` |
| checked-out OID differs from provider head | rollback/partial failure |
| same head already checked out | `review.reused_*` |
| head changed, clean, user declines | `review.refresh_declined_*`; local review preserved |
| head changed, dirty/operation | `review.dirty_refresh_refusal` |
| `--refresh` and current shell, no bridge | `review.refresh_current_shell_required` |
| refresh removal succeeds, recreation fails | exact partial/recovery; old OID retained in operation record |
| PR updates during checkout | final OID verification fails or re-query policy can retry once explicitly |
| PR closed/merged | allowed + `review.closed_note` |
| metadata write fails | successful checkout + metadata warning |
| JSON | never navigates/prompts; stale existing result is explicit |
| Ctrl+C | rollback if creating; preserve/recover exact state if refreshing |

---
# 15. `acre doctor`

## 15.1 Variants

| Invocation | Scope | Mutation | Positive output |
|---|---|---|---|
| `acre doctor` outside repo | system only | no | `doctor.healthy` or `doctor.report` |
| `acre doctor` inside repo | system + current repo | no | same |
| `acre doctor --all` | system + known repos | no | same |
| `acre doctor --repair` | current/system | conservative repairs | plan, confirm, repaired/nothing/cancelled |
| `acre doctor --all --repair` | all | conservative repairs | same |
| `acre doctor --json` | selected scope | no | typed checks |

`--json --repair` is rejected.

## 15.2 Pseudocode

```text
function command_doctor(context, options):
  if context.output_mode == JSON and options.repair:
    FAIL(ACRE_UNSUPPORTED_COMBINATION, error.unknown_option,
         option="--repair with --json", exit=2)

  system_checks = run_system_doctor_checks(context)

  repositories = []
  if options.all:
    repositories = repository_index.load_safely().validate_all_best_effort()
  else:
    repository = try_discover_repository_without_failure(context)
    if repository exists: repositories = [repository]

  repository_checks = []
  for repository in repositories:
    repository_checks.extend(run_repository_doctor_checks(repository))

  report = DoctorReport(system_checks + repository_checks)

  if not options.repair:
    if context.output_mode == JSON:
      return JSON_OK(report.to_json())

    if report.all_healthy:
      EMIT(doctor.healthy,
           git_version=report.git_version,
           shell_state=report.shell_state,
           repository_count=report.repository_count,
           worktree_count=report.worktree_count)
    else:
      EMIT(doctor.report,
           checks_block=render_doctor_checks(report),
           summary_line=render_doctor_summary(report),
           repair_hint_block=render_repair_hint(report))
    RETURN(exit=report.has_errors ? 7 : 0)

  plan = build_conservative_repair_plan(report)
  if plan.actions.empty:
    EMIT(doctor.nothing_to_repair)
    RETURN(exit=0)

  EMIT(doctor.repair_plan,
       actions_block=render_repair_actions(plan))

  if not options.yes:
    if not context.interactive:
      FAIL(ACRE_CONFIRMATION_REQUIRED,
           error.non_tty_confirmation, exit=6)
    answer = PROMPT(doctor.repair_confirm)
    if answer != YES:
      EMIT(doctor.repair_cancelled)
      RETURN(exit=0)

  result = apply_doctor_repairs(context, plan)

  if result.partial:
    FAIL(ACRE_PARTIAL, doctor.partial,
         completed_block=render_completed(result),
         failed_block=render_failed(result), exit=10)

  EMIT(doctor.repaired,
       actions_result_block=render_completed(result))
  RETURN(exit=0)
```

## 15.3 System checks

```text
function run_system_doctor_checks(context):
  checks = []

  checks += check_executable("git")
  if git exists:
    version = git.git_version()
    checks += check_minimum_git_version(version)
    checks += git.probe_worktree_porcelain_z()
    checks += git.probe_worktree_repair()

  checks += check_acre_config_directory_owner_mode()
  checks += check_acre_state_directory_owner_mode()
  checks += check_runtime_directory_owner_mode()
  checks += check_shell_protocol_version(context)
  checks += find_stale_owned_shell_session_files()
  checks += find_stale_owned_operation_tokens()

  gh = git.gh_version()
  checks += optional_capability_check("GitHub CLI", gh)

  return checks
```

## 15.4 Repository checks

```text
function run_repository_doctor_checks(repository):
  checks = []

  checks += check_common_directory_access(repository.common_dir)

  inventory_result = try load_inventory(repository)
  if inventory_result.failed:
    checks += ERROR("Git worktree inventory is unreadable", nonrepairable_or_hint)
    return checks

  inventory = inventory_result.value
  for record in inventory.records:
    checks += check_registered_path_exists(record)
    checks += check_gitdir_links_to_expected_common_dir(record)
    checks += check_lock_and_prunable_state(record)
    checks += check_path_collision_or_duplicate(record, inventory)
    checks += check_metadata_identity(record)

  checks += check_known_index_path(repository)
  checks += check_creation_root_writable(repository)
  checks += check_pending_operations_for_repository(repository)
  checks += preview_git_prunable_records(repository)

  return checks
```

## 15.5 Build repair plan

```text
function build_conservative_repair_plan(report):
  actions = []

  for finding in report.repairable_findings:
    switch finding.kind:
      MOVED_WORKTREE_WITH_VERIFIED_NEW_PATH:
        actions.append(WORKTREE_REPAIR(
          repository=finding.repository,
          path=finding.new_path,
          expected_common_dir=finding.expected_common_dir))

      PRUNABLE_REGISTRATIONS:
        actions.append(PRUNE_ALL_EXACT_PREVIEW(
          repository=finding.repository,
          expected_records=finding.records))

      ORPHANED_ACRE_METADATA:
        actions.append(REMOVE_METADATA(
          path=finding.metadata_path,
          expected_hash=finding.hash))

      STALE_REPOSITORY_INDEX_ENTRY:
        actions.append(UPDATE_INDEX(
          old=finding.old_path,
          new=finding.verified_new_path,
          expected_hash=finding.index_hash))

      EXPIRED_OWNED_RUNTIME_FILE:
        actions.append(REMOVE_RUNTIME_FILE(
          path=finding.path,
          expected_owner=current_user,
          expected_hash=finding.hash))

      SHELL_SETUP_MISSING:
        // Guidance only; doctor does not modify shell startup files.
        continue

      MISSING_WORKTREE_DIRECTORY_WITH_UNCERTAIN_WORK:
        // Never delete/prune automatically unless exact prune preview is approved.
        continue

  return RepairPlan(actions)
```

## 15.6 Apply repair plan

```text
function apply_doctor_repairs(context, plan):
  results = []

  group actions by repository for mutation locks

  for group in deterministic_order:
    with optional_repository_mutation_lock(group.repository):
      for action in group.actions:
        progress = delayed_progress(progress.doctor.repairing,
                                    display_name=action.display_name)
        revalidation = revalidate_repair_action(action)
        if revalidation.failed:
          results.append(SKIPPED(action, revalidation.reason))
          progress.complete()
          continue

        switch action.kind:
          WORKTREE_REPAIR:
            result = git.worktree_repair(action.repository, [action.path])
          PRUNE_ALL_EXACT_PREVIEW:
            current_preview = git.worktree_prune_preview(action.repository)
            if current_preview != action.expected_records:
              result = FAILED("Prunable registrations changed")
            else:
              result = git.worktree_prune_apply(action.repository)
          REMOVE_METADATA:
            result = filesystem.remove_if_hash_matches(action.path,
                                                       action.expected_hash)
          UPDATE_INDEX:
            result = repository_index.compare_and_swap(...)
          REMOVE_RUNTIME_FILE:
            result = runtime.remove_if_owned_and_hash_matches(...)

        results.append(result)
        progress.complete()

  rerun = rerun_all_affected_checks(plan)
  return DoctorRepairResult(results, rerun)
```

## 15.7 Edge conditions

| Condition | Outcome |
|---|---|
| No repository | system report only |
| Git missing/too old | clear error/check; other system checks continue |
| Porcelain corrupted by wrapper/alias | report unsupported environment; no repair guess |
| Common dir moved | index/metadata reassociation only when verified |
| Linked worktree moved and metadata proves new path | repair action |
| Linked path missing, ownership uncertain | report; no directory deletion |
| Locked missing worktree | report lock/prune facts explicitly |
| External drive disconnected | unavailable, not automatically pruned |
| Multiple prunable entries | plan lists every entry because Git prune scope is repository-wide |
| Repair facts change before apply | skip/fail action, do not broaden scope |
| Permission failure | partial exact report |
| No repairs | `doctor.nothing_to_repair` |
| User declines | `doctor.repair_cancelled` |
| JSON | checks only; no repair |
| Metadata/runtime cleanup only | never claims Git work was repaired unless recheck proves it |

---

# 16. `acre shell init`

## 16.1 Variants

```text
acre shell init bash
acre shell init zsh
acre shell init fish
acre shell init powershell
```

## 16.2 Pseudocode

```text
function command_shell_init_raw(options):
  shell = parse_supported_shell(options.shell)
  if shell invalid:
    RAW_STDERR(render_usage_error_without_markup(...))
    RETURN(exit=2)

  source = shell_generator.generate(
    shell=shell,
    protocol="acre-directive-v1",
    binary_resolution="non-recursive command lookup",
    session_support=true,
    private_directive_file=true,
    resume_support=true,
    heartbeat_support=true
  )

  assert source contains no human heading
  assert source does not eval arbitrary Acre output
  assert source parses NUL fields using shell-safe/native APIs
  RAW_STDOUT(source)
  RETURN(exit=0)
```

## 16.3 Generator obligations

- Use the real Acre executable, not the wrapper function recursively.
- Create directive files mode 0600 and remove them on every path.
- Accept only the exact protocol version and action enum.
- Validate destination exists before builtin directory change.
- Use `builtin cd`/native location command with quoted bytes/path object.
- For `resume-after-cd`, invoke private `__resume` only after successful directory change.
- Preserve the public command’s final exit status.
- Never evaluate source text emitted by a normal Acre command.
- Install/update per-shell heartbeat/session state without adding visible prompt latency.

## 16.4 Edge conditions

Unsupported shell exits 2. Write failure to stdout uses standard process error. There is no repository, colour, progress, JSON, or setup mutation in this command.

---

# 17. `acre completion`

## 17.1 Variants

Same supported shells as shell init.

## 17.2 Pseudocode

```text
function command_completion_raw(options):
  shell = parse_supported_shell(options.shell)
  if shell invalid:
    RAW_STDERR(render_usage_error_without_markup(...))
    RETURN(exit=2)

  script = completion_generator.generate(
    static_grammar=public_cli_schema,
    dynamic_helpers={
      worktree_selectors: "acre __complete worktrees",
      branches: "acre __complete branches",
      repositories: "acre __complete repositories"
    },
    latency_budget_ms=50,
    failure_policy="silently use static completion"
  )

  RAW_STDOUT(script)
  RETURN(exit=0)
```

Dynamic helpers return machine records, never overview text. Completion never fetches or mutates.

---

# 18. `acre version` and `acre --version`

## 18.1 Pseudocode

```text
function command_short_version_raw(build):
  RAW_STDOUT("acre " + build.semantic_version + newline)
  RETURN(exit=0)
```

```text
function command_version(context, options):
  git_version = try git.git_version()
  payload = {
    "version": build.semantic_version,
    "commit": build.commit,
    "built_date": build.date,
    "target": build.target,
    "git_version": git_version.optional_string
  }

  if context.output_mode == JSON:
    return JSON_OK(payload)

  EMIT(version.long,
       version=payload.version,
       commit=payload.commit,
       built_date=payload.built_date,
       target=payload.target,
       git_version=payload.git_version ?? "unavailable")
  RETURN(exit=0)
```

Failure to probe Git does not make `acre version` fail; it prints `unavailable`. `acre --version` never probes Git.

---

# 19. Help and parser variants

## 19.1 Help pseudocode

```text
function command_help(context, target):
  id = {
    ROOT: help.root,
    NEW: help.new,
    GO: help.go,
    BACK: help.back,
    SHOW: help.show,
    PATH: help.path,
    IN: help.in,
    REMOVE: help.remove,
    CLEAN: help.clean,
    REVIEW: help.review,
    DOCTOR: help.doctor,
    SETUP: help.setup,
    SHELL_INIT: help.shell_init,
    COMPLETION: help.completion,
    VERSION: help.version
  }[target]

  EMIT(id)
  RETURN(exit=0)
```

Help may use markup on a TTY, but strips it for non-TTY/`--no-color` according to `ACRE_RENDERING_MARKUP.md`.

## 19.2 Parser failures

```text
function render_parser_error(error):
  switch error.kind:
    UNKNOWN_COMMAND:
      FAIL(ACRE_USAGE, error.unknown_command,
           command=error.token,
           suggestions_block=render_command_suggestions(error.token), exit=2)
    UNKNOWN_OPTION:
      FAIL(ACRE_USAGE, error.unknown_option,
           option=error.token,
           suggestions_block=render_option_suggestions(error), exit=2)
    MISSING_ARGUMENT:
      FAIL(ACRE_USAGE, error.missing_argument,
           argument=error.argument,
           usage=error.command_usage, exit=2)
    CONFLICTING_OPTIONS:
      FAIL(ACRE_USAGE, error.conflicting_options,
           options=error.options,
           reason=error.reason, exit=2)
```

Parser errors happen before repository discovery and never emit library debug formatting.

---

# 20. Private shell and completion commands

These are not user-facing commands, but they are required to implement the public contract and must be tested as strictly as public commands.

## 20.1 `acre __session-id`

```text
function private_session_id(env):
  require directive-capable parent environment or setup invocation context
  id = cryptographically_random_128_bit_urlsafe()
  create runtime shell state file mode 0600 owned by current user
  RAW_STDOUT(id + newline)
  RETURN(exit=0)
```

The ID contains no path, username, PID, or predictable counter.

## 20.2 `acre __resume <token>`

```text
function private_resume(token, context):
  record = runtime.read_operation_token(token)
  validate:
    file owner == current user
    mode safe
    token not expired
    invoking shell session matches
    current directory is outside target when required
    record has not already been consumed

  atomically mark token as consuming

  switch record.kind:
    "remove" ->
      repository = reopen_repository_by_id(record.repository_id)
      result = with_repository_mutation_lock(repository,
                                              "acre remove resume",
                                              -> apply_remove_plan(context,
                                                                   repository,
                                                                   record.plan,
                                                                   record.options))
    "refresh-review" ->
      result = resume_review_refresh(context, record)
    otherwise ->
      FAIL(private protocol error, exit=3)

  atomically mark consumed/remove token according to result
  return public final result
```

Tokens are single-use and compare-and-swap consumed so two shells cannot resume the same mutation.

## 20.3 `acre __complete <kind>`

```text
function private_complete(kind, prefix, context):
  set strict deadline <= 50ms
  never fetch, prompt, colour, progress, or mutate

  switch kind:
    worktrees   -> emit NUL/machine records for exact selectors
    branches    -> emit local branch refs and cheap cached remote refs
    repositories-> emit known repository keys
    commands    -> emit static command names

  on timeout/error:
    emit nothing
    exit 0
```

Completion failures must not print diagnostics into the user’s command line.

---

# 21. Cross-command interruption policy

```text
function handle_interruption(command_state):
  if no mutation started:
    FAIL(ACRE_INTERRUPTED, error.interrupted,
         state_statement="Nothing was changed.", exit=130)

  if mutation has a transactional rollback and rollback succeeds:
    FAIL(ACRE_INTERRUPTED, error.interrupted,
         state_statement="Acre rolled back the incomplete operation.", exit=130)

  inspect authoritative Git/filesystem state
  if operation actually completed:
    render normal success result
  else:
    render command-specific partial result with exact completed and remaining state
    exit 10
```

Acre never emits only “Interrupted” after a destructive step without checking what actually happened.

---

# 22. Cross-command positive-output mapping

| Command | Success/no-op IDs |
|---|---|
| overview | `overview.local`, `overview.global`, `overview.no_known_repositories`, `overview.bare_empty` |
| setup | `setup.installed`, `setup.updated`, `setup.already_installed`, `setup.cancelled` |
| new | `new.created_*`, `new.opened_*`, `new.tracking_*`, `new.relative_directory_missing`, `new.metadata_warning` |
| go | `go.entered`, `go.already_here`, `go.relative_directory_missing`, zero-byte cancel |
| back | `back.entered` |
| show | `show.attached`, `show.detached`, `show.review`, `show.missing`, `show.status_unavailable` |
| path | `path.success` raw |
| in | child output only |
| remove | dry-run IDs, removal result IDs, ignored warning, cancelled |
| clean | none/plan/result/result-with-skips/ignored warning/cancelled |
| review | created/reused/updated/declined variants, closed note, metadata warning |
| doctor | healthy/report/repair plan/repaired/nothing/cancelled |
| version/help | corresponding stable IDs |

Every ID and its style-tagged exact text appears in `ACRE_OUTPUT_CATALOG.yaml`; the rendered gallery appears in `ACRE_POSITIVE_OUTPUTS.md`.

---

# 23. Acceptance rule

For every row in every variant or edge-condition table in this document, the implementation must have at least one of:

1. a unit test of the decision function;
2. an integration test using a temporary Git repository;
3. an end-to-end shell-wrapper test;
4. an output snapshot keyed by the stable message ID;
5. a fault-injection test for interruption/partial mutation.

A command is not complete while a documented branch lacks a deterministic test and output contract.
