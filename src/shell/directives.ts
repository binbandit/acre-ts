import { writeFile } from "node:fs/promises";
import type { CommandContext } from "../core/types.js";
import { ExitCode, fail } from "../core/errors.js";

// First field of every directive. The shell wrapper checks it before acting on anything.
const VERSION = "acre-directive-v1";

// Acre can't cd its parent shell, so it writes here and the shell function does it after we exit.
export async function writeCdDirective(context: CommandContext, targetPath: string): Promise<void> {
  const file = context.shell.directiveFile;
  if (!file) fail("ACRE_SHELL_INTEGRATION_REQUIRED", "Acre shell integration is not active.", ExitCode.environment);
  // NUL-separated, because paths can contain almost anything else. Trailing "" gives a final NUL.
  await writeFile(file, Buffer.from([VERSION, "cd", targetPath, ""].join("\0"), "utf8"), { mode: 0o600 });
}

// Same channel, but tells the shell to cd and then call back so we can finish the job.
export async function writeResumeDirective(
  context: CommandContext,
  safeDestination: string,
  token: string,
): Promise<void> {
  const file = context.shell.directiveFile;
  if (!file) fail("ACRE_SHELL_INTEGRATION_REQUIRED", "Acre shell integration is not active.", ExitCode.environment);
  await writeFile(file, Buffer.from([VERSION, "resume-after-cd", safeDestination, token, ""].join("\0"), "utf8"), { mode: 0o600 });
}
