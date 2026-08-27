import process from "node:process";
import type { CommandContext, GlobalOptions } from "./types.js";

export function createContext(global: GlobalOptions): CommandContext {
  const sessionId = process.env.ACRE_SHELL_SESSION_ID;
  const directiveFile = process.env.ACRE_DIRECTIVE_FILE;
  const pidValue = Number.parseInt(process.env.ACRE_SHELL_PID ?? "", 10);

  return {
    cwd: global.directory ? global.directory : process.cwd(),
    env: process.env,
    interactive: !global.json && Boolean(process.stdin.isTTY && process.stdout.isTTY),
    outputMode: global.json ? "json" : "human",
    global,
    shell: {
      active: Boolean(sessionId && directiveFile),
      ...(directiveFile ? { directiveFile } : {}),
      ...(sessionId ? { sessionId } : {}),
      ...(Number.isFinite(pidValue) ? { pid: pidValue } : {}),
    },
  };
}
