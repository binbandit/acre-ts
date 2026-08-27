import type { CommandContext, SupportedShell } from "../core/types.js";
import { generateCompletion, generateShellIntegration } from "../shell/generator.js";
import { Renderer } from "../ui/renderer.js";

export async function commandShellInit(context: CommandContext, shell: SupportedShell): Promise<number> {
  new Renderer(context).raw(generateShellIntegration(shell));
  return 0;
}

export async function commandCompletion(context: CommandContext, shell: SupportedShell): Promise<number> {
  new Renderer(context).raw(`${generateCompletion(shell)}\n`);
  return 0;
}
