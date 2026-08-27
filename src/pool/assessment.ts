import type { AcreConfig, DoneAssessment, Repository, RepositoryState, WorkspaceRecord } from "../core/types.js";
import { inProgressOperation, listIgnored, readStatus } from "../git/status.js";
import { findProcessesUsingPath } from "./processes.js";
import { changedSeedFiles } from "../environment/seed-files.js";

// The caller's own hold on the workspace shouldn't count against it, so it names itself here.
export interface AssessOptions {
  readonly allowedSessionId?: string;
  readonly allowedLeaseId?: string;
  readonly ignoredPids?: readonly number[];
}

// Decides whether a workspace is safe to take back. Collects every reason it isn't, not just the first.
export async function assessWorkspace(
  repository: Repository,
  state: RepositoryState,
  workspace: WorkspaceRecord,
  config: AcreConfig,
  options: AssessOptions = {},
): Promise<DoneAssessment> {
  const status = await readStatus(workspace.path);
  const operation = await inProgressOperation(workspace.path);
  // node_modules is ignored and enormous and ours, so it doesn't count as the user's work.
  const excludedRoots = workspace.environment?.cacheRoots ?? [];
  const ignored = await listIgnored(workspace.path, excludedRoots);
  const baseline = new Set(workspace.baselineIgnored);
  // Ignored files that appeared since we handed it over. Nothing else will preserve those.
  const newIgnored = ignored.filter((entry) => !baseline.has(entry));
  const changedSeeds = await changedSeedFiles(workspace.path, workspace.baselineSeedFiles ?? []);
  const leases = state.leases.filter((lease) => {
    if (lease.workspaceId !== workspace.id) return false;
    if (options.allowedLeaseId && lease.id === options.allowedLeaseId) return false;
    if (options.allowedSessionId && lease.sessionId === options.allowedSessionId) return false;
    return true;
  });
  const processes = config.safety.detectProcesses
    ? await findProcessesUsingPath(workspace.path, options.ignoredPids ?? [])
    : [];
  // A locked worktree is someone deliberately saying "leave this alone".
  const registered = repository.worktrees.find((worktree) => worktree.path === workspace.path);
  const reasons: string[] = [];
  if (registered?.locked) reasons.push(registered.lockReason ? `worktree is locked: ${registered.lockReason}` : "worktree is locked");
  if (status.dirty) reasons.push("working tree contains tracked or untracked changes");
  if (operation) reasons.push(`a ${operation} operation is in progress`);
  if (config.safety.blockUnknownIgnoredFiles && newIgnored.length > 0) reasons.push("new ignored files exist outside Acre cache roots");
  if (changedSeeds.length > 0) reasons.push("seeded local files changed after the workspace was opened");
  if (leases.length > 0) reasons.push("another client still holds this workspace");
  if (processes.length > 0) reasons.push("another process is still using this workspace");
  // Safe means nothing objected. reasons is the list we print when it isn't.
  return { workspace, status, ...(operation ? { operation } : {}), newIgnored, changedSeedFiles: changedSeeds, leases, processes, safe: reasons.length === 0, reasons };
}
