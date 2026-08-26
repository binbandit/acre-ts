import type { CommandContext } from "../core/context.js";
import { ExitCode, fail } from "../core/errors.js";
import { readShellState, swapNavigation } from "../state/shell-state.js";
import { isAccessibleDirectory } from "../utils/fs.js";
import { canonical, displayPath } from "../utils/paths.js";
import { writeCdDirective } from "../shell/directives.js";
import { escapeMarkup } from "../ui/markup.js";

export async function commandBack(context: CommandContext): Promise<number> {
  if (!context.shellBridge.active || !context.shellBridge.sessionId || !context.shellBridge.directiveFile) {
    fail("ACRE_SHELL_REQUIRED", "Acre cannot move this shell without shell integration.", ExitCode.environment);
  }

  const state = await readShellState(context.shellBridge.sessionId);
  if (!state?.previousDirectory) {
    fail("ACRE_NO_PREVIOUS_LOCATION", "This shell has no previous Acre location.", ExitCode.notFound);
  }
  if (!(await isAccessibleDirectory(state.previousDirectory))) {
    fail("ACRE_PREVIOUS_LOCATION_MISSING", "The previous Acre location no longer exists.", ExitCode.notFound, {
      path: state.previousDirectory,
    });
  }

  const current = await canonical(context.cwd);
  const previous = await canonical(state.previousDirectory);
  await swapNavigation(context.shellBridge.sessionId, current, previous);
  await writeCdDirective(context.shellBridge.directiveFile, previous);
  context.renderer.success(`<green>→</green> <bold><blue>${escapeMarkup(displayPath(previous))}</blue></bold>`);
  return 0;
}
