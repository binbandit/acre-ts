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

export async function loadRepositoryState(config: AcreConfig, repository: Repository): Promise<RepositoryState> {
  const stored = await readJson<RepositoryState>(repositoryStatePath(config, repository));
  const initial = !stored || stored.schemaVersion !== 1 || stored.repositoryId !== repository.id
    ? emptyState(repository)
    : reconcileState(stored, repository.worktrees);
  return recoverOwnedWorktrees(config, repository, initial);
}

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

export function reconcileState(state: RepositoryState, worktrees: readonly GitWorktree[]): RepositoryState {
  const registered = new Map(worktrees.map((worktree) => [path.resolve(worktree.path), worktree]));
  const workspaces = state.workspaces.map((workspace): WorkspaceRecord => {
    const worktree = registered.get(path.resolve(workspace.path));
    if (worktree?.exists && !worktree.prunable) return workspace;
    return { ...workspace, status: "broken" };
  });
  const slots = state.slots.map((slot): WorkspaceSlot => {
    const worktree = registered.get(path.resolve(slot.path));
    if (worktree?.exists && !worktree.prunable) return slot;
    return { ...slot, status: "broken" };
  });
  const validWorkspaceIds = new Set(workspaces.filter((item) => item.status !== "broken").map((item) => item.id));
  const leases = state.leases.filter((lease) => {
    if (!validWorkspaceIds.has(lease.workspaceId)) return false;
    if (lease.pid && !isPidAlive(lease.pid)) return false;
    return true;
  });
  return { ...state, targetPaths: state.targetPaths ?? {}, workspaces, slots, leases, updatedAt: nowIso() };
}

export function findWorkspaceByPath(state: RepositoryState, targetPath: string): WorkspaceRecord | undefined {
  const normalized = path.resolve(targetPath);
  return state.workspaces.find((workspace) => path.resolve(workspace.path) === normalized);
}

export function findWorkspaceForTarget(state: RepositoryState, target: StoredTarget): WorkspaceRecord | undefined {
  return state.workspaces.find((workspace) => {
    if (workspace.status === "broken") return false;
    if (target.pullRequest) return workspace.target.pullRequest?.number === target.pullRequest.number
      && workspace.target.pullRequest.repository === target.pullRequest.repository;
    if (target.localBranch) return workspace.target.localBranch === target.localBranch;
    return workspace.target.kind === target.kind && workspace.target.oid === target.oid;
  });
}

export function leasesForWorkspace(state: RepositoryState, workspaceId: string): readonly WorkspaceLease[] {
  return state.leases.filter((lease) => lease.workspaceId === workspaceId);
}

function recoverOwnedWorktrees(
  config: AcreConfig,
  repository: Repository,
  state: RepositoryState,
): RepositoryState {
  const slotPaths = new Set(state.slots.map((slot) => path.resolve(slot.path)));
  const workspacePaths = new Set(state.workspaces.map((workspace) => path.resolve(workspace.path)));
  const recoveredSlots: WorkspaceSlot[] = [];
  const recoveredWorkspaces: WorkspaceRecord[] = [];
  const timestamp = nowIso();

  for (const worktree of repository.worktrees) {
    const resolved = path.resolve(worktree.path);
    if (isInside(slotsRoot(config, repository), resolved) && !slotPaths.has(resolved)) {
      recoveredSlots.push({
        id: path.basename(resolved) || randomId(6),
        path: resolved,
        status: worktree.detached && worktree.exists && !worktree.prunable ? "idle" : "broken",
        createdAt: timestamp,
        lastUsedAt: timestamp,
      });
      continue;
    }
    if (isInside(activeRoot(config, repository), resolved) && !workspacePaths.has(resolved)) {
      recoveredWorkspaces.push({
        id: `recovered-${randomId(8)}`,
        repositoryId: repository.id,
        path: resolved,
        ownership: "acre",
        status: worktree.exists && !worktree.prunable ? "active" : "broken",
        target: {
          kind: worktree.branch ? "local-branch" : "worktree",
          displayName: worktree.branch ?? `detached-${worktree.head.slice(0, 8)}`,
          oid: worktree.head,
          ...(worktree.branch ? { localBranch: worktree.branch } : {}),
        },
        trust: "trusted",
        baselineIgnored: [],
        baselineSeedFiles: [],
        activatedAt: timestamp,
        lastUsedAt: timestamp,
      });
    }
  }

  if (recoveredSlots.length === 0 && recoveredWorkspaces.length === 0) return state;
  return {
    ...state,
    slots: [...state.slots, ...recoveredSlots],
    workspaces: [...state.workspaces, ...recoveredWorkspaces],
    updatedAt: timestamp,
  };
}
