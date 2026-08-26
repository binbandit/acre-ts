import process from "node:process";
import type { GlobalOptions, OutputMode } from "./types.js";
import { Renderer } from "../ui/renderer.js";

export interface ShellBridge {
  readonly active: boolean;
  readonly directiveFile?: string;
  readonly sessionId?: string;
}

export interface CommandContext {
  readonly global: GlobalOptions;
  readonly outputMode: OutputMode;
  readonly interactive: boolean;
  readonly cwd: string;
  readonly env: NodeJS.ProcessEnv;
  readonly renderer: Renderer;
  readonly shellBridge: ShellBridge;
}

export function createContext(global: GlobalOptions): CommandContext {
  const outputMode: OutputMode = global.json ? "json" : "human";
  const interactive = !global.json && Boolean(process.stdin.isTTY && process.stdout.isTTY);
  const shellBridge: ShellBridge = {
    active: Boolean(process.env.ACRE_DIRECTIVE_FILE && process.env.ACRE_SHELL_SESSION_ID),
    directiveFile: process.env.ACRE_DIRECTIVE_FILE,
    sessionId: process.env.ACRE_SHELL_SESSION_ID,
  };

  return {
    global,
    outputMode,
    interactive,
    cwd: process.cwd(),
    env: process.env,
    renderer: new Renderer({
      json: global.json,
      noColor: global.noColor,
      plain: global.plain,
      stdoutIsTty: Boolean(process.stdout.isTTY),
      stderrIsTty: Boolean(process.stderr.isTTY),
    }),
    shellBridge,
  };
}
