import type { CommandContext, SupportedShell } from "../core/types.js";
import { generateCompletion, generateShellIntegration } from "../shell/generator.js";
import { Renderer } from "../ui/renderer.js";

// Prints the integration for the user's shell to eval. raw() because a trailing newline would
// end up inside whatever they piped it into.
export async function commandShellInit(context: CommandContext, shell: SupportedShell): Promise<number> {
  new Renderer(context).raw(generateShellIntegration(shell));
  return 0;
}

// The completion script on its own, for anyone wiring it up by hand instead of via setup.
export async function commandCompletion(context: CommandContext, shell: SupportedShell): Promise<number> {
  new Renderer(context).raw(`${generateCompletion(shell)}\n`);
  return 0;
}
