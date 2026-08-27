import type { RepositoryState, WorkspaceLease } from "../core/types.js";
import { randomId } from "../utils/hash.js";
import { nowIso } from "../utils/time.js";
import { ExitCode, fail } from "../core/errors.js";

// A claim on a workspace. Anything with a live lease doesn't get reclaimed under its owner.
export interface AcquireLeaseInput {
  readonly workspaceId: string;
  // "shell:<session>" or "command:<pid>". Part of the identity we dedupe on, not decoration.
  readonly holder: string;
  // Lets a later reconcile spot a holder that died without releasing.
  readonly pid?: number;
  // Shells only. Without it, every call makes a new lease.
  readonly sessionId?: string;
}

// Idempotent per session: a shell wandering back in shouldn't collect a second lease.
export function acquireLease(state: RepositoryState, input: AcquireLeaseInput): { state: RepositoryState; lease: WorkspaceLease } {
  // No sessionId means no way to tell a repeat caller from a new one, so don't guess.
  const existing = input.sessionId
    ? state.leases.find((lease) =>
        lease.workspaceId === input.workspaceId
          && lease.holder === input.holder
          && lease.sessionId === input.sessionId,
      )
    : undefined;
  const timestamp = nowIso();
  if (existing) {
    // Refresh, not replace: acquiredAt stays put so "held since" doesn't reset on every cd.
    // pid only overwrites when the caller actually handed us one.
    const refreshed: WorkspaceLease = { ...existing, ...(input.pid ? { pid: input.pid } : {}), updatedAt: timestamp };
    return {
      state: { ...state, leases: state.leases.map((lease) => lease.id === existing.id ? refreshed : lease) },
      lease: refreshed,
    };
  }
  // randomId, not a counter: leases outlive the process, and two shells can create one at once.
  const lease: WorkspaceLease = {
    id: randomId(16),
    workspaceId: input.workspaceId,
    holder: input.holder,
    // Spread-if-present rather than undefined, so absent fields stay out of the JSON.
    ...(input.pid ? { pid: input.pid } : {}),
    ...(input.sessionId ? { sessionId: input.sessionId } : {}),
    acquiredAt: timestamp,
    updatedAt: timestamp,
  };
  return { state: { ...state, leases: [...state.leases, lease] }, lease };
}

// Hard failure: someone with an unknown id thinks they're holding something they aren't.
export function releaseLease(state: RepositoryState, leaseId: string): { state: RepositoryState; lease: WorkspaceLease } {
  const lease = state.leases.find((item) => item.id === leaseId);
  if (!lease) fail("ACRE_LEASE_NOT_FOUND", "That Acre lease no longer exists.", ExitCode.notFound, { leaseId });
  return { state: { ...state, leases: state.leases.filter((item) => item.id !== leaseId) }, lease };
}

// Name a workspace to scope it, or leave it off to drop everything the session held.
export function releaseSessionLease(state: RepositoryState, sessionId: string, workspaceId?: string): RepositoryState {
  return {
    ...state,
    // Keep-predicate, so it reads backwards: hang on if it's another session, or another workspace.
    leases: state.leases.filter((lease) =>
      lease.sessionId !== sessionId || (workspaceId !== undefined && lease.workspaceId !== workspaceId),
    ),
  };
}
