import type { CommandContext } from "../core/types.js";
import { discoverRepository, discoverRepositoryFromCommonDir } from "../git/repository.js";
import { listRefs } from "../git/refs.js";
import { warmRepository } from "../pool/broker.js";
import { loadConfig } from "../state/config.js";
import { newShellSessionId } from "../state/shell-state.js";
import { commandResumeDone } from "./done.js";
import { Renderer } from "../ui/renderer.js";

// Called once by the shell hook at startup. Just prints an id for the shell to hold onto.
export async function commandSessionId(context: CommandContext): Promise<number> {
  new Renderer(context).raw(`${newShellSessionId()}\n`);
  return 0;
}

export async function commandResume(context: CommandContext, token: string): Promise<number> {
  return commandResumeDone(context, token);
}

// The background refill, spawned detached after a slot gets consumed.
export async function commandReplenish(context: CommandContext, commonDir: string): Promise<number> {
  try {
    const config = await loadConfig(context.env);
    const repository = await discoverRepositoryFromCommonDir(commonDir);
    await warmRepository(config, repository, config.pool.minSlots);
    return 0;
  } catch (error) {
    // Nobody is watching a detached process, so swallow the failure rather than log to a dead terminal.
    if (context.env.ACRE_BACKGROUND) return 0;
    throw error;
  }
}

// Feeds shell completion. Speed matters more than completeness, since it runs on every Tab.
export async function commandComplete(context: CommandContext, token = ""): Promise<number> {
  // The handful of things that aren't branch names.
  const staticValues = ["new", "done", "setup", "-", "pr:"];
  const values = new Set(staticValues);
  try {
    const repository = await discoverRepository(context.cwd);
    for (const worktree of repository.worktrees) if (worktree.branch) values.add(worktree.branch);
    // Remote branches get their remote prefix, so the value is directly usable as a selector.
    for (const ref of await listRefs(repository.topLevel)) {
      values.add(ref.kind === "remote" ? `${ref.remote}/${ref.shortName}` : ref.shortName);
    }
  } catch {
    // Static completions still work outside a repository.
  }
  const lower = token.toLowerCase();
  const renderer = new Renderer(context);
  renderer.raw(`${[...values].filter((value) => !token || value.toLowerCase().startsWith(lower)).sort().join("\n")}\n`);
  return 0;
}
