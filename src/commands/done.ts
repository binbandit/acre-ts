import path from "node:path";
import type { CommandContext, PendingDoneOperation, Repository, WorkspaceRecord } from "../core/types.js";
import { ExitCode, fail } from "../core/errors.js";
import { resolveExistingTarget } from "../core/target.js";
import { discoverRepository, discoverRepositoryFromCommonDir } from "../git/repository.js";
import { readStatus } from "../git/status.js";
import { assessWorkspaceForReturn, releaseShellSessionLease, returnWorkspace } from "../pool/broker.js";
import { loadConfig } from "../state/config.js";
import { readPendingDone, removePendingOperation, savePendingDone } from "../state/operations.js";
import { loadRepositoryState } from "../state/repository-state.js";
import { readShellState } from "../state/shell-state.js";
import { randomId } from "../utils/hash.js";
import { exists, isDirectory } from "../utils/fs.js";
import { displayPath, isInside } from "../utils/paths.js";
import { nowIso } from "../utils/time.js";
import { writeResumeDirective } from "../shell/directives.js";
import { navigateDirect } from "../shell/navigation.js";
import { Renderer } from "../ui/renderer.js";

// `acre done`: hand the current workspace back. The hard part is that we're standing in it,
// so the shell has to move out before we can take the directory away.
export async function commandDone(context: CommandContext, selector?: string): Promise<number> {
  const config = await loadConfig(context.env);
  const repository = await discoverRepository(context.cwd);
  const state = await loadRepositoryState(config, repository);
  const currentPath = repository.currentWorktree?.path;
  let workspace: WorkspaceRecord | undefined;
  let targetPath: string | undefined;

  // Naming a workspace means we aren't in it, which makes this the easy path.
  if (selector) {
    const target = await resolveExistingTarget(repository, state, { selector });
    targetPath = target.existingWorktree?.path
      ?? state.workspaces.find((item) => item.target.localBranch === target.localBranch)?.path;
    workspace = targetPath ? state.workspaces.find((item) => item.path === targetPath) : undefined;
    if (!targetPath) fail("ACRE_WORKSPACE_NOT_ACTIVE", `${selector} does not currently have a workspace.`, ExitCode.notFound, { selector });
  } else {
    targetPath = currentPath;
    workspace = targetPath ? state.workspaces.find((item) => item.path === targetPath) : undefined;
  }

  if (!targetPath) fail("ACRE_WORKSPACE_NOT_FOUND", "Acre could not identify the current worktree.", ExitCode.notFound);
  const registeredTarget = repository.worktrees.find((item) => item.path === targetPath);
  // The primary worktree is the repo itself. Nothing Acre does should ever remove it.
  if (registeredTarget?.isMain) {
    fail(
      "ACRE_PRIMARY_WORKTREE",
      "The repository primary worktree is permanent; Acre only returns workspaces that it created.",
      ExitCode.refused,
      { path: targetPath },
    );
  }
  // Both conditions matter: the right worktree, and the shell actually standing inside it.
  const isCurrent = currentPath === targetPath && isInside(targetPath, context.cwd);
  // Not ours to reclaim. Walk the shell out if it's in there, but leave the directory alone.
  if (!workspace || workspace.ownership === "external") {
    const renderer = new Renderer(context);
    if (context.global.json) {
      renderer.json({ ok: true, action: "done", external: true, retained: true, path: targetPath });
      return 0;
    }
    if (!isCurrent) {
      renderer.line(`<dim>External worktree ${renderer.value(selector ?? targetPath)} was left untouched.</dim>`);
      return 0;
    }
    const destination = await safeDestination(context, config, repository, targetPath);
    if (context.shell.sessionId) await releaseShellSessionLease(config, repository, context.shell.sessionId);
    renderer.line(`<dim>External worktree ${renderer.value(path.basename(targetPath))} was left untouched.</dim>`);
    await navigateDirect(context, config, destination, path.basename(destination));
    return 0;
  }

  // Check before moving the shell, so a refusal doesn't leave the user somewhere they didn't ask to be.
  const assessment = await assessWorkspaceForReturn(config, repository, workspace.id, {
    ...(context.shell.sessionId ? { allowedSessionId: context.shell.sessionId } : {}),
    // Our own pid and the calling shell's don't count as "someone is still using this".
    ignoredPids: [process.pid, ...(context.shell.pid ? [context.shell.pid] : [])],
  });
  if (!assessment.safe) {
    renderUnsafe(context, assessment);
    return ExitCode.refused;
  }

  // Not standing in it, so return it straight away with no shell gymnastics.
  if (!isCurrent) {
    const result = await returnWorkspace(config, repository, workspace.id, {
      ...(context.shell.sessionId ? { allowedSessionId: context.shell.sessionId } : {}),
      ignoredPids: [process.pid, ...(context.shell.pid ? [context.shell.pid] : [])],
    });
    renderDone(context, workspace, result.pooled, result.external);
    return result.returned || result.external ? 0 : ExitCode.refused;
  }

  // Without integration we can't move the shell, and deleting the directory under it would strand them.
  if (!context.shell.active || !context.shell.sessionId) {
    fail(
      "ACRE_SHELL_INTEGRATION_REQUIRED",
      "Acre cannot safely return the workspace containing this shell until shell integration is installed.",
      ExitCode.environment,
      { hint: "acre setup", workspace: workspace.path },
    );
  }
  const destination = await safeDestination(context, config, repository, workspace.path);
  const registered = repository.worktrees.find((item) => item.path === workspace!.path);
  if (!registered) fail("ACRE_WORKTREE_MISSING", "Git no longer knows about this Acre workspace.", ExitCode.conflict);
  // From here on it's a two-phase handoff: park the plan, let the shell cd, then finish on the way back.
  const token = randomId(16);
  const operation: PendingDoneOperation = {
    schemaVersion: 1,
    kind: "done",
    token,
    repositoryCommonDir: repository.commonDir,
    workspaceId: workspace.id,
    expectedHead: registered.head,
    expectedStatusFingerprint: assessment.status.fingerprint,
    safeDestination: destination,
    currentSessionId: context.shell.sessionId,
    createdAt: nowIso(),
  };
  await savePendingDone(config, operation);
  await writeResumeDirective(context, destination, token);
  return ExitCode.resume;
}

// Phase two, called by the shell wrapper once it has moved out of the workspace.
export async function commandResumeDone(context: CommandContext, token: string): Promise<number> {
  const config = await loadConfig(context.env);
  const operation = await readPendingDone(config, token);
  if (!operation) fail("ACRE_OPERATION_NOT_FOUND", "This Acre operation has expired or already completed.", ExitCode.notFound, { token });
  const repository = await discoverRepositoryFromCommonDir(operation.repositoryCommonDir);
  const state = await loadRepositoryState(config, repository);
  const workspace = state.workspaces.find((item) => item.id === operation.workspaceId);
  if (!workspace) fail("ACRE_WORKSPACE_NOT_FOUND", "The workspace disappeared before Acre could finish returning it.", ExitCode.conflict);
  const registered = repository.worktrees.find((item) => item.path === workspace.path);
  const status = await readStatus(workspace.path);
  // The tree changed between the two phases, so the decision we made in phase one no longer holds.
  if (!registered || registered.head !== operation.expectedHead || status.fingerprint !== operation.expectedStatusFingerprint) {
    await removePendingOperation(config, token);
    fail(
      "ACRE_WORKSPACE_CHANGED",
      "The workspace changed while Acre was moving the shell. Acre left it active.",
      ExitCode.conflict,
      { workspace: workspace.path },
    );
  }
  const result = await returnWorkspace(config, repository, workspace.id, {
    ...(operation.currentSessionId ? { allowedSessionId: operation.currentSessionId } : {}),
    ignoredPids: [process.pid, ...(context.shell.pid ? [context.shell.pid] : [])],
  });
  await removePendingOperation(config, token);
  if (!result.returned) {
    renderUnsafe(context, result.assessment);
    return ExitCode.refused;
  }
  renderDone(context, workspace, result.pooled, result.external);
  return 0;
}

// Somewhere to put the shell that isn't the directory we're about to delete.
async function safeDestination(
  context: CommandContext,
  config: Awaited<ReturnType<typeof loadConfig>>,
  repository: Repository,
  leavingPath: string,
): Promise<string> {
  if (context.shell.sessionId) {
    const shell = await readShellState(config, context.shell.sessionId);
    const previous = shell?.previousDirectory;
    // Where they came from, as long as it isn't inside the workspace they're leaving.
    if (previous && !isInside(leavingPath, previous) && await isDirectory(previous)) return previous;
  }
  const primary = repository.worktrees.find((worktree) => worktree.isMain) ?? repository.worktrees[0];
  if (!primary || primary.path === leavingPath || !(await exists(primary.path))) {
    fail("ACRE_NO_SAFE_DESTINATION", "Acre could not find another worktree to move this shell into.", ExitCode.refused);
  }
  // Try to keep them at the same depth in the primary worktree, rather than dropping them at the root.
  const relative = isInside(leavingPath, context.cwd) ? path.relative(leavingPath, context.cwd) : "";
  const candidate = relative ? path.join(primary.path, relative) : primary.path;
  return await isDirectory(candidate) ? candidate : primary.path;
}

// Everything blocking the return, so the user can clear it themselves rather than guess.
function renderUnsafe(context: CommandContext, assessment: Awaited<ReturnType<typeof assessWorkspaceForReturn>>): void {
  const renderer = new Renderer(context);
  if (context.global.json) {
    renderer.json({ ok: false, retained: true, workspace: assessment.workspace, assessment });
    return;
  }
  renderer.line(`<bold><yellow>${renderer.value(assessment.workspace.target.displayName)} is still in use</yellow></bold>`);
  renderer.line("");
  if (assessment.status.staged) renderer.line(`  ${assessment.status.staged} staged`);
  if (assessment.status.modified) renderer.line(`  ${assessment.status.modified} modified`);
  if (assessment.status.untracked) renderer.line(`  ${assessment.status.untracked} untracked`);
  if (assessment.operation) renderer.line(`  ${renderer.value(assessment.operation)} in progress`);
  // Capped at 8. The point is to show the shape of the problem, not to list every file.
  for (const entry of assessment.newIgnored.slice(0, 8)) renderer.line(`  ignored: ${renderer.value(entry)}`);
  for (const entry of assessment.changedSeedFiles.slice(0, 8)) renderer.line(`  changed local file: ${renderer.value(entry)}`);
  for (const lease of assessment.leases) renderer.line(`  held by ${renderer.value(lease.holder)}`);
  for (const processUse of assessment.processes) renderer.line(`  ${renderer.value(processUse.command)} (pid ${processUse.pid})`);
  renderer.line("");
  renderer.line("<dim>Acre left the workspace exactly where it is.</dim>");
}

function renderDone(context: CommandContext, workspace: WorkspaceRecord, pooled: boolean, external: boolean): void {
  const renderer = new Renderer(context);
  if (context.global.json) {
    renderer.json({ ok: true, action: "done", target: workspace.target.displayName, branch: workspace.target.localBranch ?? null, pooled, external });
    return;
  }
  renderer.line(`<bold><green>Finished with</green></bold> <blue>${renderer.value(workspace.target.displayName)}</blue>`);
  renderer.line("");
  if (external) renderer.line("<dim>External worktree left untouched</dim>");
  else {
    renderer.line("<dim>Branch and commits preserved</dim>");
    renderer.line(pooled ? "<dim>Warm workspace returned to the pool</dim>" : "<dim>Workspace directory removed</dim>");
  }
}
