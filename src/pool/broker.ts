import path from "node:path";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import type {
  AcreConfig,
  DoneAssessment,
  EnvironmentPlan,
  EnvironmentSnapshot,
  MaterializedWorkspace,
  Repository,
  RepositoryState,
  ResolvedTarget,
  WorkspaceLease,
  WorkspaceRecord,
  WorkspaceSlot,
} from "../core/types.js";
import { ExitCode, fail } from "../core/errors.js";
import { storeTarget } from "../core/target.js";
import { buildEnvironmentPlan } from "../environment/fingerprint.js";
import { clearCacheRoots, clearSeedFiles, seedEnvironment, seedFilesOnly } from "../environment/clone.js";
import { inspectEnvironment } from "../environment/inspect.js";
import { snapshotSeedFiles } from "../environment/seed-files.js";
import { bindTarget, createDetachedWorktree, deleteBranchIfExpected, detachWorkspace, moveWorktree, removeWorktree, resetWorkspace, restoreStoredTarget } from "../git/operations.js";
import { discoverRepository } from "../git/repository.js";
import { listIgnored } from "../git/status.js";
import { acquireLock } from "../state/lock.js";
import { loadRepoConfig } from "../state/config.js";
import { activeRoot, repositoryLockPath, slotsRoot } from "../state/paths.js";
import { acquireLease, releaseLease, releaseSessionLease } from "../state/leases.js";
import {
  findWorkspaceByPath,
  findWorkspaceForTarget,
  loadRepositoryState,
  saveRepositoryState,
} from "../state/repository-state.js";
import { rememberRepository } from "../state/repository-index.js";
import { exists, ensureDirectory, remove } from "../utils/fs.js";
import { randomId } from "../utils/hash.js";
import { branchSlug } from "../utils/paths.js";
import { nowIso } from "../utils/time.js";
import { assessWorkspace, type AssessOptions } from "./assessment.js";

export interface MaterializeOptions {
  readonly lease?: {
    readonly holder: string;
    readonly pid?: number;
    readonly sessionId?: string;
  };
  readonly noReplenish?: boolean;
}

export interface MaterializeResult extends MaterializedWorkspace {
  readonly lease?: WorkspaceLease;
}

export interface ReturnOptions extends AssessOptions {
  readonly removeLeaseId?: string;
}

export interface ReturnResult {
  readonly assessment: DoneAssessment;
  readonly returned: boolean;
  readonly pooled: boolean;
  readonly external: boolean;
  readonly path?: string;
}

// The main event: turn a resolved target into a directory you can work in, reusing a warm slot
// where possible. Everything after the lock runs against freshly re-read state.
export async function materializeWorkspace(
  config: AcreConfig,
  repositoryInput: Repository,
  target: ResolvedTarget,
  options: MaterializeOptions = {},
): Promise<MaterializeResult> {
  const started = performance.now();
  // Re-discover under the lock. What the caller handed us could be minutes stale.
  const lock = await acquireLock(repositoryLockPath(config, repositoryInput));
  let repository = repositoryInput;
  let shouldReplenish = false;
  try {
    repository = await discoverRepository(repositoryInput.topLevel);
    const repoConfig = await loadRepoConfig(repository);
    let state = await loadRepositoryState(config, repository);

    // The user pointed at a worktree that already exists, so there's nothing to build. Track and lease it.
    if (target.existingWorktree) {
      let workspace = findWorkspaceByPath(state, target.existingWorktree.path);
      if (!workspace) {
        // Not one of ours, so record it as external. We'll never move or delete it.
        workspace = externalWorkspace(repository, target, target.existingWorktree.path);
        state = { ...state, workspaces: [...state.workspaces, workspace] };
      }
      let lease: WorkspaceLease | undefined;
      if (options.lease) {
        // One workspace per shell. Moving in means dropping the hold on wherever you came from.
        if (options.lease.sessionId) state = releaseSessionLease(state, options.lease.sessionId);
        const acquired = acquireLease(state, { workspaceId: workspace.id, ...options.lease });
        state = acquired.state;
        lease = acquired.lease;
      }
      await saveRepositoryState(config, repository, state);
      await rememberRepository(config, repository);
      return {
        repository,
        target,
        workspace,
        path: workspace.path,
        created: false,
        reused: true,
        elapsedMs: performance.now() - started,
        ...(lease ? { lease } : {}),
      };
    }

    const storedTarget = storeTarget(target);
    // Already open somewhere? Hand back the same directory rather than making a second one.
    const active = findWorkspaceForTarget(state, storedTarget);
    if (active && await exists(active.path)) {
      // `acre new` on a branch that already exists is a mistake worth surfacing, not silently reusing.
      if (target.kind === "new-branch") {
        fail(
          "ACRE_BRANCH_EXISTS",
          `${target.displayName} already exists.`,
          ExitCode.conflict,
          { branch: target.displayName, path: active.path },
        );
      }
      let lease: WorkspaceLease | undefined;
      if (options.lease) {
        if (options.lease.sessionId) state = releaseSessionLease(state, options.lease.sessionId);
        const acquired = acquireLease(state, { workspaceId: active.id, ...options.lease });
        state = acquired.state;
        lease = acquired.lease;
      }
      await saveRepositoryState(config, repository, state);
      return {
        repository,
        target,
        workspace: active,
        path: active.path,
        created: false,
        reused: true,
        elapsedMs: performance.now() - started,
        ...(lease ? { lease } : {}),
      };
    }

    const plan = await buildEnvironmentPlan(repository, target.oid, config, repoConfig);
    // This is the whole point of the pool: a slot whose caches already match costs almost nothing.
    const selected = await selectSlot(config, repository, state, plan, target.oid);
    state = selected.state;
    let slot = selected.slot;
    const matchingEnvironment = slot.environment?.fingerprint === plan.fingerprint;

    // Wrong fingerprint, so the caches are stale. Clear them rather than let a bad install linger.
    if (!matchingEnvironment) {
      await clearCacheRoots(slot.path, unique([...(slot.environment?.cacheRoots ?? []), ...plan.cacheRoots]));
      await resetWorkspace(slot.path, target.oid);
    }

    const chosenPath = await chooseActivePath(config, repository, target, state);
    state = chosenPath.state;
    const activePath = chosenPath.path;
    const idlePath = slot.path;
    // The slot becomes the workspace by moving. No copying, so the caches come along for free.
    await moveWorktree(repository, idlePath, activePath);
    let seededPaths: readonly string[] = [];

    try {
      await bindTarget(repository, activePath, target);

      // Seeds come from the primary worktree, never from a pooled slot that a PR may have touched.
      const trustedSeedSource = repository.worktrees[0]?.path ?? repository.topLevel;
      let environment: EnvironmentSnapshot;
      // Caches already match, so nothing to clone. Just record what's there and copy the config files.
      if (matchingEnvironment) {
        environment = { ...(await inspectEnvironment(activePath, plan)), source: idlePath, cloneMode: "reuse" };
        seededPaths = await seedFilesOnly(trustedSeedSource, activePath, plan.seedFiles, target.trust);
      } else {
        const source = await findEnvironmentSource(repository, state, plan, activePath, config);
        if (source) {
          try {
            const seeded = await seedEnvironment(source, activePath, plan, target.trust, trustedSeedSource);
            environment = seeded.snapshot;
            seededPaths = seeded.seededFiles;
          } catch {
            // Seeding is an optimisation. A cold workspace still works, it just installs from scratch.
            environment = await inspectEnvironment(activePath, plan);
          }
        } else {
          seededPaths = await seedFilesOnly(trustedSeedSource, activePath, plan.seedFiles, target.trust);
          environment = await inspectEnvironment(activePath, plan);
        }
      }

      // Snapshot what's here now, so `acre done` can tell our files from anything the user adds.
      const baselineIgnored = await listIgnored(activePath, environment.cacheRoots);
      const baselineSeedFiles = await snapshotSeedFiles(activePath, seededPaths);
      const timestamp = nowIso();
      const workspace: WorkspaceRecord = {
        id: randomId(12),
        repositoryId: repository.id,
        path: activePath,
        ownership: "acre",
        status: "active",
        slotId: slot.id,
        target: storedTarget,
        trust: target.trust,
        environment,
        baselineIgnored,
        seededPaths,
        baselineSeedFiles,
        activatedAt: timestamp,
        lastUsedAt: timestamp,
      };
      slot = { ...slot, path: activePath, status: "active", environment, lastUsedAt: timestamp };
      state = {
        ...state,
        slots: state.slots.map((item) => item.id === slot.id ? slot : item),
        workspaces: [...state.workspaces.filter((item) => item.id !== workspace.id && item.path !== activePath), workspace],
      };

      let lease: WorkspaceLease | undefined;
      if (options.lease) {
        if (options.lease.sessionId) state = releaseSessionLease(state, options.lease.sessionId);
        const acquired = acquireLease(state, { workspaceId: workspace.id, ...options.lease });
        state = acquired.state;
        lease = acquired.lease;
      }
      await saveRepositoryState(config, repository, state);
      await rememberRepository(config, repository).catch(() => undefined);
      // We just consumed a spare. Flag it, but don't spawn the refill until the lock is released.
      shouldReplenish = config.pool.replenish && !options.noReplenish
        && state.slots.filter((item) => item.status === "idle").length < config.pool.minSlots;

      return {
        repository,
        target,
        workspace,
        path: activePath,
        created: true,
        reused: matchingEnvironment,
        elapsedMs: performance.now() - started,
        ...(lease ? { lease } : {}),
      };
    } catch (error) {
      // Everything past the move has to be undone by hand, or we strand a half-built workspace.
      if (await exists(activePath)) {
        await detachWorkspace(activePath).catch(() => undefined);
        await clearSeedFiles(activePath, seededPaths).catch(() => undefined);
        if (!(await exists(idlePath))) await moveWorktree(repository, activePath, idlePath).catch(() => undefined);
      }
      // We created that branch a moment ago, so remove it - but only if it still points where we left it.
      if ((target.kind === "new-branch" || target.kind === "remote-branch") && target.localBranch) {
        await deleteBranchIfExpected(repository, target.localBranch, target.oid).catch(() => false);
      }
      throw error;
    }
  } finally {
    await lock.release();
    // After the release, so the child isn't waiting on a lock we still hold.
    if (shouldReplenish) launchReplenish(repository.commonDir);
  }
}

// Builds spare slots up front, so the next `acre open` doesn't have to install anything.
export async function warmRepository(
  config: AcreConfig,
  repositoryInput: Repository,
  requestedSlots = config.pool.minSlots,
): Promise<readonly WorkspaceSlot[]> {
  const lock = await acquireLock(repositoryLockPath(config, repositoryInput));
  try {
    const repository = await discoverRepository(repositoryInput.topLevel);
    const repoConfig = await loadRepoConfig(repository);
    let state = await loadRepositoryState(config, repository);
    // Warm against the default branch: it's what most new work will branch from.
    const baseRef = repository.remote && repository.defaultBranch
      ? `${repository.remote}/${repository.defaultBranch}`
      : repository.defaultBranch ?? "HEAD";
    const { resolveOid } = await import("../git/refs.js");
    const oid = await resolveOid(repository.topLevel, baseRef) ?? repository.currentWorktree?.head ?? "HEAD";
    const plan = await buildEnvironmentPlan(repository, oid, config, repoConfig);
    const created: WorkspaceSlot[] = [];

    while (state.slots.filter((slot) => slot.status === "idle").length < requestedSlots) {
      const result = await createSlot(config, repository, state, oid, plan);
      state = result.state;
      created.push(result.slot);
    }
    await saveRepositoryState(config, repository, state);
    await rememberRepository(config, repository);
    return created;
  } finally {
    await lock.release();
  }
}

// Read-only preview of what `acre done` would decide, without taking the lock or changing anything.
export async function assessWorkspaceForReturn(
  config: AcreConfig,
  repositoryInput: Repository,
  workspaceId: string,
  options: AssessOptions = {},
): Promise<DoneAssessment> {
  const repository = await discoverRepository(repositoryInput.topLevel);
  const state = await loadRepositoryState(config, repository);
  const workspace = state.workspaces.find((item) => item.id === workspaceId);
  if (!workspace) fail("ACRE_WORKSPACE_NOT_FOUND", "That Acre workspace no longer exists.", ExitCode.notFound, { workspaceId });
  return assessWorkspace(repository, state, workspace, config, options);
}

// The other half of materialize: hand a workspace back, and keep it as a warm spare if it's clean.
export async function returnWorkspace(
  config: AcreConfig,
  repositoryInput: Repository,
  workspaceId: string,
  options: ReturnOptions = {},
): Promise<ReturnResult> {
  const lock = await acquireLock(repositoryLockPath(config, repositoryInput));
  try {
    const repository = await discoverRepository(repositoryInput.topLevel);
    const repoConfig = await loadRepoConfig(repository);
    let state = await loadRepositoryState(config, repository);
    const workspace = state.workspaces.find((item) => item.id === workspaceId);
    if (!workspace) fail("ACRE_WORKSPACE_NOT_FOUND", "That Acre workspace no longer exists.", ExitCode.notFound, { workspaceId });

    if (options.removeLeaseId) {
      const released = releaseLease(state, options.removeLeaseId);
      state = released.state;
    }
    if (options.allowedSessionId) state = releaseSessionLease(state, options.allowedSessionId, workspace.id);

    // Someone else's worktree. Forget we were tracking it, but never touch the directory itself.
    if (workspace.ownership === "external") {
      state = { ...state, workspaces: state.workspaces.filter((item) => item.id !== workspace.id), leases: state.leases.filter((lease) => lease.workspaceId !== workspace.id) };
      await saveRepositoryState(config, repository, state);
      const assessment = await assessWorkspace(repository, state, workspace, config, options);
      return { assessment, returned: false, pooled: false, external: true, path: workspace.path };
    }

    const assessment = await assessWorkspace(repository, state, workspace, config, options);
    // Refuse rather than destroy. The reasons go back to the caller to show the user.
    if (!assessment.safe) {
      await saveRepositoryState(config, repository, state);
      return { assessment, returned: false, pooled: false, external: false, path: workspace.path };
    }

    const registered = repository.worktrees.find((item) => item.path === workspace.path);
    if (!registered) fail("ACRE_WORKTREE_MISSING", "Git no longer knows about this Acre workspace.", ExitCode.conflict, { path: workspace.path });
    const plan = await buildEnvironmentPlan(repository, registered.head, config, repoConfig);
    const environment = await inspectEnvironment(workspace.path, plan);

    const idleSlots = state.slots.filter((slot) => slot.status === "idle");
    const matchingIdle = idleSlots.find((slot) => slot.environment?.fingerprint === environment.fingerprint);
    // Pool it if it's trusted and either there's room, or it brings an environment we don't already have.
    let keep = workspace.trust === "trusted"
      && (idleSlots.length < config.pool.maxSlots || (!matchingIdle && environment.state !== "cold"));

    if (keep && idleSlots.length >= config.pool.maxSlots) {
      // Full, but this one is worth keeping, so evict the least recently used spare to make room.
      const victim = [...idleSlots].sort((a, b) => a.lastUsedAt.localeCompare(b.lastUsedAt))[0];
      if (victim) {
        try {
          await removeWorktree(repository, victim.path, false);
          state = { ...state, slots: state.slots.filter((slot) => slot.id !== victim.id) };
          await saveRepositoryState(config, repository, state);
        } catch {
          // Couldn't evict, so don't pool this one either. Better a smaller pool than a broken one.
          keep = false;
        }
      }
    }

    const slot = state.slots.find((item) => item.id === workspace.slotId);
    if (!slot) keep = false;
    let finalPath: string | undefined;
    try {
      // Let go of the branch first, or the slot sits there holding a ref nobody can delete.
      await detachWorkspace(workspace.path);
      if (keep && slot) {
        finalPath = path.join(slotsRoot(config, repository), slot.id);
        if (await exists(finalPath)) await remove(finalPath);
        await moveWorktree(repository, workspace.path, finalPath);
        // Strip the .env files before it goes back in the pool. The next claimant may not be trusted.
        await clearSeedFiles(finalPath, workspace.seededPaths ?? []);
        const returnedSlot: WorkspaceSlot = {
          ...slot,
          path: finalPath,
          status: "idle",
          environment: { ...environment, source: finalPath, cloneMode: "reuse" },
          lastUsedAt: nowIso(),
        };
        state = { ...state, slots: state.slots.map((item) => item.id === returnedSlot.id ? returnedSlot : item) };
      } else {
        await removeWorktree(repository, workspace.path, false);
        state = { ...state, slots: state.slots.filter((item) => item.id !== workspace.slotId) };
      }

      state = {
        ...state,
        workspaces: state.workspaces.filter((item) => item.id !== workspace.id),
        leases: state.leases.filter((lease) => lease.workspaceId !== workspace.id),
      };
      await saveRepositoryState(config, repository, state);
      return { assessment, returned: true, pooled: keep, external: false, ...(finalPath ? { path: finalPath } : {}) };
    } catch (error) {
      // Failed partway through the handback, so put the workspace back the way we found it.
      await restoreWorkspaceAfterFailedReturn(
        repository,
        workspace,
        repository.worktrees[0]?.path ?? repository.topLevel,
        finalPath,
      ).catch(() => undefined);
      throw error;
    }
  } finally {
    await lock.release();
  }
}

export async function leaseWorkspaceByPath(
  config: AcreConfig,
  repositoryInput: Repository,
  workspacePath: string,
  holder: { readonly holder: string; readonly pid?: number; readonly sessionId?: string },
): Promise<WorkspaceLease | undefined> {
  const lock = await acquireLock(repositoryLockPath(config, repositoryInput));
  try {
    const repository = await discoverRepository(repositoryInput.topLevel);
    let state = await loadRepositoryState(config, repository);
    const workspace = findWorkspaceByPath(state, workspacePath);
    if (!workspace) return undefined;
    if (holder.sessionId) state = releaseSessionLease(state, holder.sessionId);
    const acquired = acquireLease(state, { workspaceId: workspace.id, ...holder });
    await saveRepositoryState(config, repository, acquired.state);
    return acquired.lease;
  } finally {
    await lock.release();
  }
}


export async function releaseShellSessionLease(
  config: AcreConfig,
  repositoryInput: Repository,
  sessionId: string,
): Promise<void> {
  const lock = await acquireLock(repositoryLockPath(config, repositoryInput));
  try {
    const repository = await discoverRepository(repositoryInput.topLevel);
    const state = await loadRepositoryState(config, repository);
    const updated = releaseSessionLease(state, sessionId);
    if (updated.leases.length !== state.leases.length) await saveRepositoryState(config, repository, updated);
  } finally {
    await lock.release();
  }
}

export async function releaseWorkspaceLease(
  config: AcreConfig,
  repositoryInput: Repository,
  leaseId: string,
): Promise<{ lease: WorkspaceLease; state: RepositoryState; workspace: WorkspaceRecord }> {
  const lock = await acquireLock(repositoryLockPath(config, repositoryInput));
  try {
    const repository = await discoverRepository(repositoryInput.topLevel);
    let state = await loadRepositoryState(config, repository);
    const released = releaseLease(state, leaseId);
    state = released.state;
    const workspace = state.workspaces.find((item) => item.id === released.lease.workspaceId);
    if (!workspace) fail("ACRE_WORKSPACE_NOT_FOUND", "The leased workspace no longer exists.", ExitCode.notFound, { leaseId });
    await saveRepositoryState(config, repository, state);
    return { lease: released.lease, state, workspace };
  } finally {
    await lock.release();
  }
}

// Best-effort undo. Recreate the worktree if it's gone, put the target back, restore the seeds.
async function restoreWorkspaceAfterFailedReturn(
  repository: Repository,
  workspace: WorkspaceRecord,
  seedSource: string,
  movedPath?: string,
): Promise<void> {
  if (movedPath && await exists(movedPath) && !(await exists(workspace.path))) {
    await moveWorktree(repository, movedPath, workspace.path);
  }
  if (!(await exists(workspace.path))) {
    await createDetachedWorktree(repository, workspace.path, workspace.target.oid);
  }
  await restoreStoredTarget(workspace.path, workspace.target);
  await seedFilesOnly(seedSource, workspace.path, workspace.seededPaths ?? [], workspace.trust);
}

// Four preferences in order: matching caches, an empty slot, the coldest reusable one, or a new one.
async function selectSlot(
  config: AcreConfig,
  repository: Repository,
  state: RepositoryState,
  plan: EnvironmentPlan,
  oid: string,
): Promise<{ state: RepositoryState; slot: WorkspaceSlot }> {
  // Idle in our records isn't enough. git has to agree the directory is really there.
  const healthyIdle = state.slots.filter((slot) => slot.status === "idle" && repository.worktrees.some((worktree) => worktree.path === slot.path && worktree.exists));
  const matching = healthyIdle
    .filter((slot) => slot.environment?.fingerprint === plan.fingerprint)
    .sort((a, b) => b.lastUsedAt.localeCompare(a.lastUsedAt))[0];
  if (matching) return { state, slot: matching };
  // Nothing installed, so taking it destroys nothing. Better than wiping a warm slot.
  const empty = healthyIdle.find((slot) => !slot.environment || slot.environment.state === "cold");
  if (empty) return { state, slot: empty };
  if (healthyIdle.length > 0) {
    // All warm but none matching, so sacrifice the one nobody has used in the longest.
    return { state, slot: [...healthyIdle].sort((a, b) => a.lastUsedAt.localeCompare(b.lastUsedAt))[0]! };
  }
  return createSlot(config, repository, state, oid, plan);
}

// A slot is just a detached worktree, seeded from any warm environment we can find.
async function createSlot(
  config: AcreConfig,
  repository: Repository,
  state: RepositoryState,
  oid: string,
  plan: EnvironmentPlan,
): Promise<{ state: RepositoryState; slot: WorkspaceSlot }> {
  await ensureDirectory(slotsRoot(config, repository));
  const id = randomId(6);
  const slotPath = path.join(slotsRoot(config, repository), id);
  await createDetachedWorktree(repository, slotPath, oid);
  let environment = await inspectEnvironment(slotPath, plan);
  const source = await findEnvironmentSource(repository, state, plan, slotPath, config);
  if (source) {
    // Seeded as untrusted, because a slot has no owner yet and must not carry anyone's .env.
    try { environment = (await seedEnvironment(source, slotPath, plan, "untrusted")).snapshot; } catch { /* cold is valid */ }
  }
  const timestamp = nowIso();
  const slot: WorkspaceSlot = { id, path: slotPath, status: "idle", environment, createdAt: timestamp, lastUsedAt: timestamp };
  return { state: { ...state, slots: [...state.slots, slot] }, slot };
}

// Somewhere with the same fingerprint we can clone caches from, cheapest and safest first.
async function findEnvironmentSource(
  repository: Repository,
  state: RepositoryState,
  plan: EnvironmentPlan,
  excludedPath: string,
  config: AcreConfig,
): Promise<string | undefined> {
  const candidates = [
    ...state.workspaces
      // Never clone from an untrusted workspace: a PR could have written anything into node_modules.
      .filter((item) => item.trust === "trusted" && item.environment?.fingerprint === plan.fingerprint)
      .map((item) => item.path),
    ...state.slots.filter((item) => item.environment?.fingerprint === plan.fingerprint).map((item) => item.path),
  ];
  for (const candidate of candidates) {
    if (candidate !== excludedPath && await exists(candidate)) return candidate;
  }
  const primary = repository.worktrees[0]?.path ?? repository.topLevel;
  if (primary === excludedPath || !(await exists(primary))) return undefined;
  const repoConfig = await loadRepoConfig(repository);
  const primaryOid = repository.worktrees[0]?.head ?? "HEAD";
  const primaryPlan = await buildEnvironmentPlan(repository, primaryOid, config, repoConfig);
  // The main checkout is a last resort, and only when it's on a matching set of lockfiles.
  if (primaryPlan.fingerprint !== plan.fingerprint) return undefined;
  const snapshot = await inspectEnvironment(primary, primaryPlan);
  // Nothing installed there either, so cloning it would just copy empty directories.
  return snapshot.presentRoots.length > 0 ? primary : undefined;
}

// Same branch, same directory, run after run. Muscle memory and shell history both depend on it.
async function chooseActivePath(
  config: AcreConfig,
  repository: Repository,
  target: ResolvedTarget,
  state: RepositoryState,
): Promise<{ readonly path: string; readonly state: RepositoryState }> {
  const root = activeRoot(config, repository);
  await ensureDirectory(root);
  const key = targetPathKey(target);
  const remembered = state.targetPaths[key];
  // Only reuse the remembered path when it's free. Something already there means it's been taken.
  if (remembered && !(await exists(remembered))) return { path: remembered, state };

  const name = target.localBranch
    ?? (target.pullRequest ? `pr-${target.pullRequest.number}` : target.displayName);
  const base = path.join(root, branchSlug(name));
  // Paths promised to other targets, even if nothing is sitting in them right now.
  const reserved = new Set(Object.entries(state.targetPaths)
    .filter(([storedKey]) => storedKey !== key)
    .map(([, storedPath]) => path.resolve(storedPath)));
  // Taken, so disambiguate with a short hash of the key rather than a counter that could shift.
  const chosen = !(await exists(base)) && !reserved.has(path.resolve(base))
    ? base
    : `${base}--${shortTargetHash(key)}`;
  return {
    path: chosen,
    state: { ...state, targetPaths: { ...state.targetPaths, [key]: chosen } },
  };
}

// Stable across pushes: a branch keys on its name, a PR on its number, and only a bare commit on its oid.
function targetPathKey(target: ResolvedTarget): string {
  if (target.localBranch) return `branch:${target.localBranch}`;
  if (target.pullRequest) return `pr:${target.pullRequest.repository}:${target.pullRequest.number}`;
  return `oid:${target.oid}`;
}

function shortTargetHash(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 6);
}

function externalWorkspace(repository: Repository, target: ResolvedTarget, targetPath: string): WorkspaceRecord {
  const timestamp = nowIso();
  return {
    id: `external-${randomId(8)}`,
    repositoryId: repository.id,
    path: targetPath,
    ownership: "external",
    status: "active",
    target: storeTarget(target),
    trust: target.trust,
    baselineIgnored: [],
    baselineSeedFiles: [],
    activatedAt: timestamp,
    lastUsedAt: timestamp,
  };
}

// Detached and unref'd, so the command returns immediately and the refill outlives us.
function launchReplenish(commonDir: string): void {
  const executable = process.argv[1];
  if (!executable) return;
  const child = spawn(process.execPath, [executable, "__replenish", commonDir], {
    detached: true,
    stdio: "ignore",
    // Lets the child know not to print or prompt at a terminal it doesn't own.
    env: { ...process.env, ACRE_BACKGROUND: "1" },
  });
  child.unref();
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values)];
}
