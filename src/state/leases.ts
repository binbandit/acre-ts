import type { RepositoryState, WorkspaceLease } from "../core/types.js";
import { randomId } from "../utils/hash.js";
import { nowIso } from "../utils/time.js";
import { ExitCode, fail } from "../core/errors.js";

export interface AcquireLeaseInput {
  readonly workspaceId: string;
  readonly holder: string;
  readonly pid?: number;
  readonly sessionId?: string;
}

export function acquireLease(state: RepositoryState, input: AcquireLeaseInput): { state: RepositoryState; lease: WorkspaceLease } {
  const existing = input.sessionId
    ? state.leases.find((lease) =>
        lease.workspaceId === input.workspaceId
          && lease.holder === input.holder
          && lease.sessionId === input.sessionId,
      )
    : undefined;
  const timestamp = nowIso();
  if (existing) {
    const refreshed: WorkspaceLease = { ...existing, ...(input.pid ? { pid: input.pid } : {}), updatedAt: timestamp };
    return {
      state: { ...state, leases: state.leases.map((lease) => lease.id === existing.id ? refreshed : lease) },
      lease: refreshed,
    };
  }
  const lease: WorkspaceLease = {
    id: randomId(16),
    workspaceId: input.workspaceId,
    holder: input.holder,
    ...(input.pid ? { pid: input.pid } : {}),
    ...(input.sessionId ? { sessionId: input.sessionId } : {}),
    acquiredAt: timestamp,
    updatedAt: timestamp,
  };
  return { state: { ...state, leases: [...state.leases, lease] }, lease };
}

export function releaseLease(state: RepositoryState, leaseId: string): { state: RepositoryState; lease: WorkspaceLease } {
  const lease = state.leases.find((item) => item.id === leaseId);
  if (!lease) fail("ACRE_LEASE_NOT_FOUND", "That Acre lease no longer exists.", ExitCode.notFound, { leaseId });
  return { state: { ...state, leases: state.leases.filter((item) => item.id !== leaseId) }, lease };
}

export function releaseSessionLease(state: RepositoryState, sessionId: string, workspaceId?: string): RepositoryState {
  return {
    ...state,
    leases: state.leases.filter((lease) =>
      lease.sessionId !== sessionId || (workspaceId !== undefined && lease.workspaceId !== workspaceId),
    ),
  };
}
