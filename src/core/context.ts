import process from "node:process";
import type { CommandContext, GlobalOptions } from "./types.js";

// Everything a command needs to know about the world, resolved once at startup.
export function createContext(global: GlobalOptions): CommandContext {
  // The shell hook sets these. Their absence is how we know integration isn't installed.
  const sessionId = process.env.ACRE_SHELL_SESSION_ID;
  const directiveFile = process.env.ACRE_DIRECTIVE_FILE;
  const pidValue = Number.parseInt(process.env.ACRE_SHELL_PID ?? "", 10);

  return {
    // --directory lets a command act on a repo you aren't standing in.
    cwd: global.directory ? global.directory : process.cwd(),
    env: process.env,
    // --json forces non-interactive: nothing may prompt while output is being parsed.
    interactive: !global.json && Boolean(process.stdin.isTTY && process.stdout.isTTY),
    outputMode: global.json ? "json" : "human",
    global,
    shell: {
      // Both or neither. A session id with nowhere to write directives is no use.
      active: Boolean(sessionId && directiveFile),
      ...(directiveFile ? { directiveFile } : {}),
      ...(sessionId ? { sessionId } : {}),
      ...(Number.isFinite(pidValue) ? { pid: pidValue } : {}),
    },
  };
}
