import type { CommandContext } from "../core/types.js";
import { resolveExistingTarget, resolveNewTarget } from "../core/target.js";
import { discoverRepository, discoverRepositoryFromCommonDir } from "../git/repository.js";
import { materializeWorkspace, releaseWorkspaceLease, returnWorkspace } from "../pool/broker.js";
import { loadConfig } from "../state/config.js";
import { loadRepositoryIndex } from "../state/repository-index.js";
import { loadRepositoryState } from "../state/repository-state.js";
import { Renderer } from "../ui/renderer.js";
import { ExitCode, fail } from "../core/errors.js";

// The scripting interface. Callers name themselves and get a lease id back to release later.
export interface AcquireOptions {
  readonly holder: string;
  readonly pid?: string;
  readonly new?: boolean;
  readonly from?: string;
  readonly fresh?: boolean;
}

// `acre acquire`: like open, but prints the path and takes a lease instead of moving a shell.
export async function commandAcquire(context: CommandContext, selector: string, options: AcquireOptions): Promise<number> {
  const config = await loadConfig(context.env);
  const repository = await discoverRepository(context.cwd);
  const state = await loadRepositoryState(config, repository);
  const target = options.new
    ? await resolveNewTarget(repository, { branch: selector, ...(options.from ? { from: options.from } : {}), fresh: Boolean(options.fresh) })
    : await resolveExistingTarget(repository, state, { selector });
  // Optional. With it, a dead caller's lease gets cleaned up automatically on the next reconcile.
  const pid = options.pid ? Number.parseInt(options.pid, 10) : undefined;
  const result = await materializeWorkspace(config, repository, target, {
    lease: { holder: options.holder, ...(Number.isFinite(pid) ? { pid } : {}) },
  });
  const renderer = new Renderer(context);
  const payload = {
    ok: true,
    path: result.path,
    branch: result.target.localBranch ?? null,
    target: result.target.displayName,
    target_kind: result.target.kind,
    lease_id: result.lease?.id ?? null,
    ownership: result.workspace.ownership,
    environment: result.workspace.environment ?? null,
    reused: result.reused,
    elapsed_ms: Math.round(result.elapsedMs),
  };
  if (context.global.json) renderer.json(payload);
  else {
    // The path alone on stdout, so `cd "$(acre acquire ...)"` works. Everything else goes to stderr.
    renderer.raw(`${result.path}\n`);
    renderer.error(`<dim>lease ${renderer.value(result.lease?.id ?? "none")} · ${renderer.value(result.workspace.environment?.state ?? "unknown")}</dim>`);
  }
  return 0;
}

export interface ReleaseOptions {
  readonly keepActive?: boolean;
}

// A lease id says nothing about which repo it came from, so walk everything we've ever seen.
export async function commandRelease(context: CommandContext, leaseId: string, options: ReleaseOptions): Promise<number> {
  const config = await loadConfig(context.env);
  const index = await loadRepositoryIndex(config);
  for (const known of index) {
    try {
      const repository = await discoverRepositoryFromCommonDir(known.commonDir);
      const state = await loadRepositoryState(config, repository);
      // Not this one. Keep looking.
      if (!state.leases.some((lease) => lease.id === leaseId)) continue;
      const released = await releaseWorkspaceLease(config, repository, leaseId);
      const remaining = released.state.leases.filter((lease) => lease.workspaceId === released.workspace.id);
      let retained = true;
      let pooled = false;
      let assessment: Awaited<ReturnType<typeof returnWorkspace>>["assessment"] | undefined;
      // Last holder out returns the workspace. Other leases still open means someone is using it.
      if (!options.keepActive && remaining.length === 0) {
        const result = await returnWorkspace(config, repository, released.workspace.id, { ignoredPids: [process.pid] });
        retained = !result.returned;
        pooled = result.pooled;
        assessment = result.assessment;
      }
      const renderer = new Renderer(context);
      const payload = {
        ok: true,
        lease_id: leaseId,
        workspace: released.workspace.target.displayName,
        retained,
        pooled,
        ...(assessment && retained ? { assessment } : {}),
      };
      if (context.global.json) renderer.json(payload);
      else {
        renderer.line(`<bold><green>Released</green></bold> <blue>${renderer.value(released.workspace.target.displayName)}</blue>`);
        if (!retained) {
          renderer.line(pooled ? "<dim>Warm workspace returned to the pool</dim>" : "<dim>Workspace directory removed</dim>");
        } else if (options.keepActive || remaining.length > 0) {
          renderer.line(remaining.length > 0
            ? `<dim>Workspace remains active · ${remaining.length} other lease${remaining.length === 1 ? "" : "s"}</dim>`
            : "<dim>Workspace remains active by request</dim>");
        } else {
          renderer.line("<dim>Workspace remains active because Acre could not prove it safe to recycle</dim>");
          for (const reason of assessment?.reasons ?? []) renderer.line(`  <yellow>•</yellow> ${renderer.value(reason)}`);
        }
      }
      return 0;
    } catch (error) {
      // A repo in the index that's since been deleted shouldn't stop us searching the rest.
      if (error instanceof Error && error.message.includes("no longer available")) continue;
      throw error;
    }
  }
  fail("ACRE_LEASE_NOT_FOUND", "That Acre lease was not found.", ExitCode.notFound, { leaseId });
}
