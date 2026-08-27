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

export async function materializeWorkspace(
  config: AcreConfig,
  repositoryInput: Repository,
  target: ResolvedTarget,
  options: MaterializeOptions = {},
): Promise<MaterializeResult> {
  const started = performance.now();
  const lock = await acquireLock(repositoryLockPath(config, repositoryInput));
  let repository = repositoryInput;
  let shouldReplenish = false;
  try {
    repository = await discoverRepository(repositoryInput.topLevel);
    const repoConfig = await loadRepoConfig(repository);
    let state = await loadRepositoryState(config, repository);

    if (target.existingWorktree) {
      let workspace = findWorkspaceByPath(state, target.existingWorktree.path);
      if (!workspace) {
        workspace = externalWorkspace(repository, target, target.existingWorktree.path);
        state = { ...state, workspaces: [...state.workspaces, workspace] };
      }
      let lease: WorkspaceLease | undefined;
      if (options.lease) {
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
    const active = findWorkspaceForTarget(state, storedTarget);
    if (active && await exists(active.path)) {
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
    const selected = await selectSlot(config, repository, state, plan, target.oid);
    state = selected.state;
    let slot = selected.slot;
    const matchingEnvironment = slot.environment?.fingerprint === plan.fingerprint;

    if (!matchingEnvironment) {
      await clearCacheRoots(slot.path, unique([...(slot.environment?.cacheRoots ?? []), ...plan.cacheRoots]));
      await resetWorkspace(slot.path, target.oid);
    }

    const chosenPath = await chooseActivePath(config, repository, target, state);
    state = chosenPath.state;
    const activePath = chosenPath.path;
    const idlePath = slot.path;
    await moveWorktree(repository, idlePath, activePath);
    let seededPaths: readonly string[] = [];

    try {
      await bindTarget(repository, activePath, target);

      const trustedSeedSource = repository.worktrees[0]?.path ?? repository.topLevel;
      let environment: EnvironmentSnapshot;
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
            environment = await inspectEnvironment(activePath, plan);
          }
        } else {
          seededPaths = await seedFilesOnly(trustedSeedSource, activePath, plan.seedFiles, target.trust);
          environment = await inspectEnvironment(activePath, plan);
        }
      }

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
      if (await exists(activePath)) {
        await detachWorkspace(activePath).catch(() => undefined);
        await clearSeedFiles(activePath, seededPaths).catch(() => undefined);
        if (!(await exists(idlePath))) await moveWorktree(repository, activePath, idlePath).catch(() => undefined);
      }
      if ((target.kind === "new-branch" || target.kind === "remote-branch") && target.localBranch) {
        await deleteBranchIfExpected(repository, target.localBranch, target.oid).catch(() => false);
      }
      throw error;
    }
  } finally {
    await lock.release();
    if (shouldReplenish) launchReplenish(repository.commonDir);
  }
}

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

    if (workspace.ownership === "external") {
      state = { ...state, workspaces: state.workspaces.filter((item) => item.id !== workspace.id), leases: state.leases.filter((lease) => lease.workspaceId !== workspace.id) };
      await saveRepositoryState(config, repository, state);
      const assessment = await assessWorkspace(repository, state, workspace, config, options);
      return { assessment, returned: false, pooled: false, external: true, path: workspace.path };
    }

    const assessment = await assessWorkspace(repository, state, workspace, config, options);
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
    let keep = workspace.trust === "trusted"
      && (idleSlots.length < config.pool.maxSlots || (!matchingIdle && environment.state !== "cold"));

    if (keep && idleSlots.length >= config.pool.maxSlots) {
      const victim = [...idleSlots].sort((a, b) => a.lastUsedAt.localeCompare(b.lastUsedAt))[0];
      if (victim) {
        try {
          await removeWorktree(repository, victim.path, false);
          state = { ...state, slots: state.slots.filter((slot) => slot.id !== victim.id) };
          await saveRepositoryState(config, repository, state);
        } catch {
          keep = false;
        }
      }
    }

    const slot = state.slots.find((item) => item.id === workspace.slotId);
    if (!slot) keep = false;
    let finalPath: string | undefined;
    try {
      await detachWorkspace(workspace.path);
      if (keep && slot) {
        finalPath = path.join(slotsRoot(config, repository), slot.id);
        if (await exists(finalPath)) await remove(finalPath);
        await moveWorktree(repository, workspace.path, finalPath);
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

async function selectSlot(
  config: AcreConfig,
  repository: Repository,
  state: RepositoryState,
  plan: EnvironmentPlan,
  oid: string,
): Promise<{ state: RepositoryState; slot: WorkspaceSlot }> {
  const healthyIdle = state.slots.filter((slot) => slot.status === "idle" && repository.worktrees.some((worktree) => worktree.path === slot.path && worktree.exists));
  const matching = healthyIdle
    .filter((slot) => slot.environment?.fingerprint === plan.fingerprint)
    .sort((a, b) => b.lastUsedAt.localeCompare(a.lastUsedAt))[0];
  if (matching) return { state, slot: matching };
  const empty = healthyIdle.find((slot) => !slot.environment || slot.environment.state === "cold");
  if (empty) return { state, slot: empty };
  if (healthyIdle.length > 0) {
    return { state, slot: [...healthyIdle].sort((a, b) => a.lastUsedAt.localeCompare(b.lastUsedAt))[0]! };
  }
  return createSlot(config, repository, state, oid, plan);
}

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
    try { environment = (await seedEnvironment(source, slotPath, plan, "untrusted")).snapshot; } catch { /* cold is valid */ }
  }
  const timestamp = nowIso();
  const slot: WorkspaceSlot = { id, path: slotPath, status: "idle", environment, createdAt: timestamp, lastUsedAt: timestamp };
  return { state: { ...state, slots: [...state.slots, slot] }, slot };
}

async function findEnvironmentSource(
  repository: Repository,
  state: RepositoryState,
  plan: EnvironmentPlan,
  excludedPath: string,
  config: AcreConfig,
): Promise<string | undefined> {
  const candidates = [
    ...state.workspaces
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
  if (primaryPlan.fingerprint !== plan.fingerprint) return undefined;
  const snapshot = await inspectEnvironment(primary, primaryPlan);
  return snapshot.presentRoots.length > 0 ? primary : undefined;
}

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
  if (remembered && !(await exists(remembered))) return { path: remembered, state };

  const name = target.localBranch
    ?? (target.pullRequest ? `pr-${target.pullRequest.number}` : target.displayName);
  const base = path.join(root, branchSlug(name));
  const reserved = new Set(Object.entries(state.targetPaths)
    .filter(([storedKey]) => storedKey !== key)
    .map(([, storedPath]) => path.resolve(storedPath)));
  const chosen = !(await exists(base)) && !reserved.has(path.resolve(base))
    ? base
    : `${base}--${shortTargetHash(key)}`;
  return {
    path: chosen,
    state: { ...state, targetPaths: { ...state.targetPaths, [key]: chosen } },
  };
}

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

function launchReplenish(commonDir: string): void {
  const executable = process.argv[1];
  if (!executable) return;
  const child = spawn(process.execPath, [executable, "__replenish", commonDir], {
    detached: true,
    stdio: "ignore",
    env: { ...process.env, ACRE_BACKGROUND: "1" },
  });
  child.unref();
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values)];
}
