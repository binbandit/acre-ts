import type { CommandContext } from "../core/types.js";
import { resolveNewTarget } from "../core/target.js";
import { discoverRepository } from "../git/repository.js";
import { loadConfig } from "../state/config.js";
import { materializeWorkspace } from "../pool/broker.js";
import { materializedPayload, navigateToMaterialized, renderMaterializedSummary } from "../shell/navigation.js";

export interface NewCommandOptions {
  readonly from?: string;
  readonly fresh?: boolean;
  readonly stay?: boolean;
}

// `acre new <branch>`: create the branch and a workspace for it, then move the shell there.
export async function commandNew(context: CommandContext, branch: string, options: NewCommandOptions): Promise<number> {
  const config = await loadConfig(context.env);
  const repository = await discoverRepository(context.cwd);
  const target = await resolveNewTarget(repository, {
    branch,
    ...(options.from ? { from: options.from } : {}),
    fresh: Boolean(options.fresh),
  });
  // Only take a lease if the shell is actually moving in. --stay means we're just building it.
  const lease = !options.stay && context.shell.active && context.shell.sessionId
    ? { holder: `shell:${context.shell.sessionId}`, pid: context.shell.pid, sessionId: context.shell.sessionId }
    : undefined;
  const result = await materializeWorkspace(config, repository, target, { ...(lease ? { lease } : {}) });
  if (options.stay) {
    // Imported lazily, since the common path navigates instead and never needs it.
    const { Renderer } = await import("../ui/renderer.js");
    const renderer = new Renderer(context);
    if (context.global.json) renderer.json(materializedPayload(result, result.path, false));
    else renderMaterializedSummary(renderer, result, result.path, false);
    return 0;
  }
  await navigateToMaterialized(context, config, result);
  return 0;
}
