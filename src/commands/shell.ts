import type { CommandContext } from "../core/context.js";
import type { SupportedShell } from "../core/types.js";
import { generateCompletion, generateShellInit } from "../shell/generator.js";

export function commandShellInit(context: CommandContext, shell: SupportedShell): number {
  const output = generateShellInit(shell);
  context.renderer.raw(output.endsWith("\n") ? output : `${output}\n`);
  return 0;
}

export function commandCompletion(context: CommandContext, shell: SupportedShell): number {
  const output = generateCompletion(shell);
  context.renderer.raw(output.endsWith("\n") ? output : `${output}\n`);
  return 0;
}
