import path from "node:path";
import type { AcreConfig, CommandContext, MaterializedWorkspace, Repository } from "../core/types.js";
import { ExitCode, fail } from "../core/errors.js";
import { isDirectory } from "../utils/fs.js";
import { displayPath, isInside } from "../utils/paths.js";
import { recordNavigation } from "../state/shell-state.js";
import { writeCdDirective } from "./directives.js";
import { Renderer } from "../ui/renderer.js";

// Land in the same subdirectory you were standing in, not the workspace root. Keeps the jump seamless.
export async function navigationDestination(
  context: CommandContext,
  repository: Repository,
  targetRoot: string,
): Promise<string> {
  const current = repository.currentWorktree;
  // Not inside a worktree, so there's no relative position worth preserving.
  if (!current || !isInside(current.path, context.cwd)) return targetRoot;
  const relative = path.relative(current.path, context.cwd);
  if (!relative) return targetRoot;
  const candidate = path.join(targetRoot, relative);
  // The subdirectory may not exist on this branch, so fall back to the root.
  return await isDirectory(candidate) ? candidate : targetRoot;
}

export async function navigateToMaterialized(
  context: CommandContext,
  config: AcreConfig,
  result: MaterializedWorkspace,
): Promise<string> {
  const destination = await navigationDestination(context, result.repository, result.path);
  const renderer = new Renderer(context);
  if (context.global.json) {
    renderer.json(materializedPayload(result, destination, true));
    return destination;
  }
  renderMaterializedSummary(renderer, result, destination, true);

  // No shell integration, so we can't move them. Print the cd they'd have to run themselves.
  if (!context.shell.active || !context.shell.sessionId) {
    if (!context.global.json) {
      renderer.line("");
      renderer.line("Move this shell:");
      renderer.line(`  <blue>cd ${renderer.value(shellQuote(destination))}</blue>`);
      renderer.line("");
      renderer.line("Enable direct navigation with <blue>acre setup</blue>.");
    }
    return destination;
  }

  await recordNavigation(config, context.shell.sessionId, context.cwd, destination, context.shell.pid);
  await writeCdDirective(context, destination);
  return destination;
}

// For jumps with no workspace behind them, like `acre open -`. Integration is mandatory here.
export async function navigateDirect(
  context: CommandContext,
  config: AcreConfig,
  destination: string,
  label: string,
): Promise<void> {
  const renderer = new Renderer(context);
  if (!context.shell.active || !context.shell.sessionId) {
    fail(
      "ACRE_SHELL_INTEGRATION_REQUIRED",
      "Acre cannot move this shell until shell integration is installed.",
      ExitCode.environment,
      { destination, hint: "acre setup" },
    );
  }
  await recordNavigation(config, context.shell.sessionId, context.cwd, destination, context.shell.pid);
  renderer.line(`<green>→</green> <bold><blue>${renderer.value(label)}</blue></bold>`);
  // Don't repeat the path when it says the same thing as the label we already printed.
  const relative = path.basename(destination) === label ? "" : displayPath(destination);
  if (relative) renderer.line(`<dim>${renderer.value(relative)}</dim>`);
  await writeCdDirective(context, destination);
}

// The --json shape. Snake case throughout, because this is consumed by scripts, not TypeScript.
export function materializedPayload(
  result: MaterializedWorkspace,
  destination: string,
  navigated: boolean,
): Record<string, unknown> {
  return {
    ok: true,
    action: result.created ? "materialized" : "opened",
    path: destination,
    workspace_path: result.path,
    branch: result.target.localBranch ?? null,
    target: result.target.displayName,
    target_kind: result.target.kind,
    ownership: result.workspace.ownership,
    navigated,
    reused: result.reused,
    elapsed_ms: Math.round(result.elapsedMs),
    base_ref: result.target.baseRef ?? null,
    environment: result.workspace.environment ?? null,
  };
}

export function renderMaterializedSummary(
  renderer: Renderer,
  result: MaterializedWorkspace,
  destination: string,
  navigated: boolean,
): void {
  if (result.target.kind === "new-branch") {
    renderer.line(`<bold><green>Created</green></bold> <blue>${renderer.value(result.target.displayName)}</blue>`);
    if (result.target.baseRef) renderer.line(`<dim>from ${renderer.value(result.target.baseRef)}</dim>`);
    renderer.line("");
  } else if (result.target.kind === "remote-branch" && result.target.remoteBranch) {
    renderer.line(`<dim>Tracking</dim> <blue>${renderer.value(result.target.remoteBranch)}</blue>`);
  } else if (result.target.kind === "pull-request" && result.target.pullRequest) {
    renderer.line(`<dim>Opening PR #${result.target.pullRequest.number}</dim>`);
  }
  if (navigated) {
    renderer.line(`<green>→</green> <bold><blue>${renderer.value(result.target.displayName)}</blue></bold>`);
  } else {
    renderer.line(`<bold>${renderer.value(environmentLabel(
      result.workspace.environment?.state ?? "unknown",
      result.workspace.environment?.fingerprint ?? "unknown",
      result.reused,
    ))}</bold>`);
    renderer.line(`<dim>${renderer.value(displayPath(result.path))}</dim>`);
  }
  const environment = result.workspace.environment;
  if (navigated) {
    const detail = [
      path.relative(result.path, destination) || undefined,
      environment ? environmentLabel(environment.state, environment.fingerprint, result.reused) : undefined,
      `${Math.max(1, Math.round(result.elapsedMs))} ms`,
    ].filter(Boolean).join(" · ");
    if (detail) renderer.line(`<dim>${renderer.value(detail)}</dim>`);
  } else {
    renderer.line(`<dim>${Math.max(1, Math.round(result.elapsedMs))} ms</dim>`);
  }
  // Say it out loud. Someone opening a fork PR should know why their .env isn't there.
  if (result.target.trust === "untrusted") renderer.line("<yellow>Fork secrets withheld · no repository code was run</yellow>");
  // Nothing to reuse, so tell them the install is on them this time and will be reused next time.
  if (environment?.state === "cold") {
    renderer.line("");
    renderer.line("<yellow>No compatible prepared environment exists yet.</yellow>");
    renderer.line("<dim>Run the project’s normal install or build command. Acre will retain the clean result for matching branches.</dim>");
  }
}

// Six phrasings rather than assembling one from parts, so each reads like a sentence someone wrote.
function environmentLabel(state: string, fingerprint: string, reused: boolean): string {
  const generation = fingerprint.slice(0, 8);
  if (reused && state === "ready") return `workspace ready · reused environment ${generation}`;
  if (state === "ready") return `workspace ready · environment ${generation}`;
  if (reused && state === "warm") return `workspace warm · reused environment ${generation}`;
  if (state === "warm") return `workspace warm · environment ${generation}`;
  if (state === "cold") return `code ready · environment ${generation} cold`;
  return `environment ${generation} unknown`;
}

// Only ever printed for a human to copy. Nothing here gets executed by us.
function shellQuote(value: string): string {
  if (process.platform === "win32") return `\"${value.replaceAll('"', '\\"')}\"`;
  return `'${value.replaceAll("'", "'\\''")}'`;
}
