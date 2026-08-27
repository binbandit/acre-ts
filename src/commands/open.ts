import type { CommandContext, GitRef, ResolvedTarget } from "../core/types.js";
import { ExitCode, fail } from "../core/errors.js";
import { resolveExistingTarget } from "../core/target.js";
import { discoverRepository } from "../git/repository.js";
import { listRefs } from "../git/refs.js";
import { runPassthrough } from "../git/runner.js";
import { loadConfig } from "../state/config.js";
import { loadRepositoryState } from "../state/repository-state.js";
import { leaseWorkspaceByPath, materializeWorkspace, releaseShellSessionLease, releaseWorkspaceLease } from "../pool/broker.js";
import { navigateToMaterialized, navigateDirect } from "../shell/navigation.js";
import { readShellState } from "../state/shell-state.js";
import { exists } from "../utils/fs.js";
import { pick, type PickerRow } from "../ui/picker.js";
import { Renderer } from "../ui/renderer.js";

// The default command. `acre <selector>` lands here, as does a bare `acre` with the picker.
export async function commandOpen(
  context: CommandContext,
  selector: string | undefined,
  childArgv: readonly string[],
): Promise<number> {
  const config = await loadConfig(context.env);
  // The go-back shortcut. Nothing here materialises anything, it just moves the shell.
  if (selector === "-") {
    if (childArgv.length > 0) fail("ACRE_INVALID_PREVIOUS_COMMAND", "Acre cannot run a command through the previous-location shortcut.", ExitCode.usage);
    if (!context.shell.sessionId) fail("ACRE_NO_SHELL_HISTORY", "This shell has no Acre navigation history.", ExitCode.notFound);
    const shell = await readShellState(config, context.shell.sessionId);
    const previous = shell?.previousDirectory;
    // The place we came from may have been reclaimed since, so check before promising to go there.
    if (!previous || !(await exists(previous))) fail("ACRE_NO_PREVIOUS_LOCATION", "The previous Acre location is no longer available.", ExitCode.notFound);
    try {
      const currentRepository = await discoverRepository(context.cwd);
      await releaseShellSessionLease(config, currentRepository, context.shell.sessionId);
    } catch {
      // Navigation history remains useful even when the current directory is no longer a repository.
    }
    try {
      const previousRepository = await discoverRepository(previous);
      await leaseWorkspaceByPath(config, previousRepository, previous, {
        holder: `shell:${context.shell.sessionId}`,
        ...(context.shell.pid ? { pid: context.shell.pid } : {}),
        sessionId: context.shell.sessionId,
      });
    } catch {
      // External and ordinary directories do not require Acre ownership.
    }
    await navigateDirect(context, config, previous, previous);
    return 0;
  }

  const repository = await discoverRepository(context.cwd);
  // Read once for the picker. materializeWorkspace re-reads under its own lock.
  let state = await loadRepositoryState(config, repository);
  let targetSelector = selector;
  // No selector, so offer the picker. Non-interactive callers get told to be specific instead.
  if (!targetSelector) {
    if (!context.interactive) fail("ACRE_TARGET_REQUIRED", "Specify a branch, remote branch, or pull request target.", ExitCode.usage);
    const rows = await pickerRows(repository, state);
    const result = await pick(new Renderer(context), repository.name, rows);
    if (result.kind === "interrupted") return 130;
    if (result.kind === "cancelled") return 0;
    targetSelector = result.value;
  }

  const target = await resolveExistingTarget(repository, state, { selector: targetSelector });
  // A shell moving in holds by session, so it can be released when the shell leaves. A `--` command
  // holds by pid instead, and drops it the moment the child exits.
  const shellLease = childArgv.length === 0 && context.shell.active && context.shell.sessionId
    ? { holder: `shell:${context.shell.sessionId}`, pid: context.shell.pid, sessionId: context.shell.sessionId }
    : childArgv.length > 0
      ? { holder: `command:${process.pid}`, pid: process.pid }
      : undefined;
  const materialized = await materializeWorkspace(config, repository, target, { ...(shellLease ? { lease: shellLease } : {}) });

  if (childArgv.length > 0) {
    const [executable, ...args] = childArgv;
    if (!executable) fail("ACRE_COMMAND_REQUIRED", "Provide a command after --.", ExitCode.usage);
    try {
      return await runPassthrough(executable, args, materialized.path, context.env);
    } finally {
      // Release even if the child failed, or a crashed command would pin the workspace forever.
      if (materialized.lease) await releaseWorkspaceLease(config, materialized.repository, materialized.lease.id).catch(() => undefined);
    }
  }

  await navigateToMaterialized(context, config, materialized);
  return 0;
}

// Existing worktrees first, then local branches, then remotes. Roughly closest-to-hand first.
async function pickerRows(
  repository: Awaited<ReturnType<typeof discoverRepository>>,
  state: Awaited<ReturnType<typeof loadRepositoryState>>,
): Promise<readonly PickerRow<string>[]> {
  const rows: PickerRow<string>[] = [];
  const usedBranches = new Set<string>();
  for (const worktree of repository.worktrees) {
    const label = worktree.branch ?? state.workspaces.find((workspace) => workspace.path === worktree.path)?.target.displayName ?? `detached ${worktree.head.slice(0, 8)}`;
    // Track these so the branch doesn't appear a second time in the refs below.
    if (worktree.branch) usedBranches.add(worktree.branch);
    rows.push({
      label,
      detail: worktree.path === repository.currentWorktree?.path ? "here · worktree" : "worktree",
      searchable: `${label} ${worktree.path}`,
      value: worktree.branch ?? worktree.path,
    });
  }
  const refs = await listRefs(repository.topLevel);
  for (const ref of refs.filter((item) => item.kind === "local" && !usedBranches.has(item.shortName))) {
    rows.push(refRow(ref, ref.shortName, "local branch"));
  }
  const localNames = new Set(refs.filter((item) => item.kind === "local").map((item) => item.shortName));
  // Capped, because a long-lived repo can have tens of thousands of remote branches.
  for (const ref of refs.filter((item) => item.kind === "remote" && !localNames.has(item.shortName)).slice(0, 1_000)) {
    rows.push(refRow(ref, ref.shortName, `${ref.remote} · remote branch`, `${ref.remote}/${ref.shortName}`));
  }
  return rows;
}

function refRow(ref: GitRef, label: string, detail: string, value = label): PickerRow<string> {
  return { label, detail, searchable: `${label} ${ref.fullName}`, value };
}
