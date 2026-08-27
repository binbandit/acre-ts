import path from "node:path";
import type {
  AcreConfig,
  GitWorktree,
  Repository,
  RepositoryState,
  StoredTarget,
  WorkspaceLease,
  WorkspaceRecord,
  WorkspaceSlot,
} from "../core/types.js";
import { activeRoot, repositoryStatePath, slotsRoot } from "./paths.js";
import { readJson, writeJson } from "../utils/fs.js";
import { nowIso } from "../utils/time.js";
import { isPidAlive } from "./lock.js";
import { isInside } from "../utils/paths.js";
import { randomId } from "../utils/hash.js";

// Read, reconcile against git, then adopt what git knows and we lost. Git wins every disagreement.
export async function loadRepositoryState(config: AcreConfig, repository: Repository): Promise<RepositoryState> {
  const stored = await readJson<RepositoryState>(repositoryStatePath(config, repository));
  // A mismatched repositoryId means this directory belongs to a different repo now. Start over.
  const initial = !stored || stored.schemaVersion !== 1 || stored.repositoryId !== repository.id
    ? emptyState(repository)
    : reconcileState(stored, repository.worktrees);
  return recoverOwnedWorktrees(config, repository, initial);
}

// updatedAt is stamped here so callers can't forget it.
export async function saveRepositoryState(config: AcreConfig, repository: Repository, state: RepositoryState): Promise<void> {
  await writeJson(repositoryStatePath(config, repository), { ...state, updatedAt: nowIso() });
}

export function emptyState(repository: Repository): RepositoryState {
  return {
    schemaVersion: 1,
    repositoryId: repository.id,
    repositoryCommonDir: repository.commonDir,
    repositoryName: repository.name,
    updatedAt: nowIso(),
    targetPaths: {},
    slots: [],
    workspaces: [],
    leases: [],
  };
}

// Someone can `git worktree remove` behind our back between two runs, so square up with git.
export function reconcileState(state: RepositoryState, worktrees: readonly GitWorktree[]): RepositoryState {
  // Resolve both sides: the same worktree gets spelled a dozen different ways.
  const registered = new Map(worktrees.map((worktree) => [path.resolve(worktree.path), worktree]));
  // Broken, not deleted. The user needs to see these, and there may be something worth rescuing.
  const workspaces = state.workspaces.map((workspace): WorkspaceRecord => {
    const worktree = registered.get(path.resolve(workspace.path));
    // prunable means git kept the record but the directory is gone.
    if (worktree?.exists && !worktree.prunable) return workspace;
    return { ...workspace, status: "broken" };
  });
  const slots = state.slots.map((slot): WorkspaceSlot => {
    const worktree = registered.get(path.resolve(slot.path));
    if (worktree?.exists && !worktree.prunable) return slot;
    return { ...slot, status: "broken" };
  });
  const validWorkspaceIds = new Set(workspaces.filter((item) => item.status !== "broken").map((item) => item.id));
  // Stale two ways: the workspace went, or the holder died without releasing.
  const leases = state.leases.filter((lease) => {
    if (!validWorkspaceIds.has(lease.workspaceId)) return false;
    if (lease.pid && !isPidAlive(lease.pid)) return false;
    return true;
  });
  // targetPaths arrived after some state files were written, and both are schemaVersion 1.
  return { ...state, targetPaths: state.targetPaths ?? {}, workspaces, slots, leases, updatedAt: nowIso() };
}

export function findWorkspaceByPath(state: RepositoryState, targetPath: string): WorkspaceRecord | undefined {
  const normalized = path.resolve(targetPath);
  return state.workspaces.find((workspace) => path.resolve(workspace.path) === normalized);
}

// "Have we got this checked out already?" The order of the checks below matters.
export function findWorkspaceForTarget(state: RepositoryState, target: StoredTarget): WorkspaceRecord | undefined {
  return state.workspaces.find((workspace) => {
    // We'd be handing back a path that isn't there.
    if (workspace.status === "broken") return false;
    // By number, not oid: the head moves with every push, but it's the same PR.
    if (target.pullRequest) return workspace.target.pullRequest?.number === target.pullRequest.number
      && workspace.target.pullRequest.repository === target.pullRequest.repository;
    // Below the PR check on purpose - a PR-backed workspace carries a localBranch too.
    if (target.localBranch) return workspace.target.localBranch === target.localBranch;
    // Nothing nameable left, so fall back to the exact commit. Detached checkouts land here.
    return workspace.target.kind === target.kind && workspace.target.oid === target.oid;
  });
}

// "Is anyone still in here?", asked before reclaiming anything.
export function leasesForWorkspace(state: RepositoryState, workspaceId: string): readonly WorkspaceLease[] {
  return state.leases.filter((lease) => lease.workspaceId === workspaceId);
}

// Self-healing. Git knowing about a worktree under our roots that state.json doesn't means we
// created it and crashed before writing the record. Adopt it, or it sits there untracked forever.
function recoverOwnedWorktrees(
  config: AcreConfig,
  repository: Repository,
  state: RepositoryState,
): RepositoryState {
  // What we already know about, so the loop only picks up genuine strays.
  const slotPaths = new Set(state.slots.map((slot) => path.resolve(slot.path)));
  const workspacePaths = new Set(state.workspaces.map((workspace) => path.resolve(workspace.path)));
  const recoveredSlots: WorkspaceSlot[] = [];
  const recoveredWorkspaces: WorkspaceRecord[] = [];
  const timestamp = nowIso();

  // Location tells us the type. Nothing but Acre writes under these two roots.
  for (const worktree of repository.worktrees) {
    const resolved = path.resolve(worktree.path);
    // Only reusable detached: a spare parked on a branch would fight whoever owns that branch.
    if (isInside(slotsRoot(config, repository), resolved) && !slotPaths.has(resolved)) {
      recoveredSlots.push({
        // Slot ids are just their directory names. The fallback is paranoia.
        id: path.basename(resolved) || randomId(6),
        path: resolved,
        status: worktree.detached && worktree.exists && !worktree.prunable ? "idle" : "broken",
        createdAt: timestamp,
        lastUsedAt: timestamp,
      });
      continue;
    }
    // Someone was working here. Rebuild the minimum from git and let them decide what to do.
    if (isInside(activeRoot(config, repository), resolved) && !workspacePaths.has(resolved)) {
      recoveredWorkspaces.push({
        id: `recovered-${randomId(8)}`,
        repositoryId: repository.id,
        path: resolved,
        ownership: "acre",
        status: worktree.exists && !worktree.prunable ? "active" : "broken",
        // Best guess: the branch if it's on one, otherwise a shortened detached head.
        target: {
          kind: worktree.branch ? "local-branch" : "worktree",
          displayName: worktree.branch ?? `detached-${worktree.head.slice(0, 8)}`,
          oid: worktree.head,
          ...(worktree.branch ? { localBranch: worktree.branch } : {}),
        },
        // Defaults to trusted - the real trust level was in the record we just lost.
        trust: "trusted",
        // Empty baselines make the return check see every ignored file as new, so it errs toward refusing.
        baselineIgnored: [],
        baselineSeedFiles: [],
        activatedAt: timestamp,
        lastUsedAt: timestamp,
      });
    }
  }

  // Nothing adopted, so return the same object and let the caller skip a write.
  if (recoveredSlots.length === 0 && recoveredWorkspaces.length === 0) return state;
  return {
    ...state,
    slots: [...state.slots, ...recoveredSlots],
    workspaces: [...state.workspaces, ...recoveredWorkspaces],
    updatedAt: timestamp,
  };
}
