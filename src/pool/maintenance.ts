import path from "node:path";
import type { AcreConfig, Repository, RepositoryState, WorkspaceRecord, WorkspaceSlot } from "../core/types.js";
import { pruneWorktrees, repairWorktrees, removeWorktree } from "../git/operations.js";
import { discoverRepository } from "../git/repository.js";
import { readStatus } from "../git/status.js";
import { acquireLock } from "../state/lock.js";
import { activeRoot, repositoryLockPath, slotsRoot } from "../state/paths.js";
import { loadRepositoryState, saveRepositoryState } from "../state/repository-state.js";
import { randomId } from "../utils/hash.js";
import { isInside } from "../utils/paths.js";
import { ageMs, nowIso } from "../utils/time.js";

export interface RepairReport {
  readonly addedSlots: number;
  readonly addedWorkspaces: number;
  readonly removedBrokenRecords: number;
  readonly state: RepositoryState;
}

export interface GcReport {
  readonly removed: readonly WorkspaceSlot[];
  readonly skipped: readonly { readonly slot: WorkspaceSlot; readonly reason: string }[];
  readonly state: RepositoryState;
}

// `acre system repair`: throws away our record and rebuilds it from what git actually has.
export async function repairRepositoryState(config: AcreConfig, repositoryInput: Repository): Promise<RepairReport> {
  const lock = await acquireLock(repositoryLockPath(config, repositoryInput));
  try {
    // Let git tidy its own records first, so what we read next is already consistent.
    await pruneWorktrees(repositoryInput).catch(() => undefined);
    await repairWorktrees(repositoryInput).catch(() => undefined);
    // Re-discover after the prune, since the worktree list we were handed is now out of date.
    const repository = await discoverRepository(repositoryInput.topLevel);
    let state = await loadRepositoryState(config, repository);
    const registered = new Set(repository.worktrees.map((worktree) => path.resolve(worktree.path)));
    const oldCount = state.slots.length + state.workspaces.length;
    state = {
      ...state,
      // Drop anything git no longer knows about. Unlike reconcileState, repair really does delete.
      slots: state.slots.filter((slot) => registered.has(path.resolve(slot.path))),
      workspaces: state.workspaces.filter((workspace) => registered.has(path.resolve(workspace.path))),
    };
    let addedSlots = 0;
    let addedWorkspaces = 0;

    // Then the other direction: adopt anything under our roots that we have no record of.
    for (const worktree of repository.worktrees) {
      if (isInside(slotsRoot(config, repository), worktree.path)
        && !state.slots.some((slot) => path.resolve(slot.path) === path.resolve(worktree.path))) {
        const timestamp = nowIso();
        state = {
          ...state,
          slots: [...state.slots, {
            id: path.basename(worktree.path) || randomId(6),
            path: worktree.path,
            status: "idle",
            createdAt: timestamp,
            lastUsedAt: timestamp,
          }],
        };
        addedSlots += 1;
      }
      if (isInside(activeRoot(config, repository), worktree.path)
        && !state.workspaces.some((workspace) => path.resolve(workspace.path) === path.resolve(worktree.path))) {
        const timestamp = nowIso();
        const workspace: WorkspaceRecord = {
          id: `recovered-${randomId(8)}`,
          repositoryId: repository.id,
          path: worktree.path,
          ownership: "acre",
          status: "active",
          target: {
            kind: worktree.branch ? "local-branch" : "worktree",
            displayName: worktree.branch ?? `detached-${worktree.head.slice(0, 8)}`,
            oid: worktree.head,
            ...(worktree.branch ? { localBranch: worktree.branch } : {}),
          },
          trust: "trusted",
          baselineIgnored: [],
          seededPaths: [],
          baselineSeedFiles: [],
          activatedAt: timestamp,
          lastUsedAt: timestamp,
        };
        state = { ...state, workspaces: [...state.workspaces, workspace] };
        addedWorkspaces += 1;
      }
    }
    const newCount = state.slots.length + state.workspaces.length;
    const removedBrokenRecords = Math.max(0, oldCount - newCount);
    await saveRepositoryState(config, repository, state);
    return { addedSlots, addedWorkspaces, removedBrokenRecords, state };
  } finally {
    await lock.release();
  }
}

// `acre system gc`: removes spare slots that are surplus to the pool size or simply too old.
export async function gcRepository(config: AcreConfig, repositoryInput: Repository): Promise<GcReport> {
  const lock = await acquireLock(repositoryLockPath(config, repositoryInput));
  try {
    const repository = await discoverRepository(repositoryInput.topLevel);
    let state = await loadRepositoryState(config, repository);
    const idle = [...state.slots.filter((slot) => slot.status === "idle")]
      .sort((a, b) => b.lastUsedAt.localeCompare(a.lastUsedAt));
    // Most recently used survive up to maxSlots. Everything past that is a candidate.
    const retained = new Set(idle.slice(0, config.pool.maxSlots).map((slot) => slot.id));
    const retentionMs = config.pool.idleRetentionDays * 24 * 60 * 60_000;
    // Age applies even to retained slots: a spare nobody has touched in a month is just disk.
    const candidates = idle.filter((slot) => !retained.has(slot.id) || ageMs(slot.lastUsedAt) > retentionMs);
    const removed: WorkspaceSlot[] = [];
    const skipped: { slot: WorkspaceSlot; reason: string }[] = [];

    for (const slot of candidates) {
      try {
        const status = await readStatus(slot.path);
        // A spare shouldn't have changes in it. If it does, something is wrong and we leave it alone.
        if (status.dirty) { skipped.push({ slot, reason: "slot is dirty" }); continue; }
        await removeWorktree(repository, slot.path, false);
        removed.push(slot);
      } catch (error) {
        // One slot refusing to go shouldn't stop the rest, so record it and move on.
        skipped.push({ slot, reason: error instanceof Error ? error.message : "removal failed" });
      }
    }
    const removedIds = new Set(removed.map((slot) => slot.id));
    state = { ...state, slots: state.slots.filter((slot) => !removedIds.has(slot.id)) };
    await saveRepositoryState(config, repository, state);
    return { removed, skipped, state };
  } finally {
    await lock.release();
  }
}
