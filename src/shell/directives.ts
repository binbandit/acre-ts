import { writeFile } from "node:fs/promises";
import type { CommandContext } from "../core/types.js";
import { ExitCode, fail } from "../core/errors.js";

const VERSION = "acre-directive-v1";

export async function writeCdDirective(context: CommandContext, targetPath: string): Promise<void> {
  const file = context.shell.directiveFile;
  if (!file) fail("ACRE_SHELL_INTEGRATION_REQUIRED", "Acre shell integration is not active.", ExitCode.environment);
  await writeFile(file, Buffer.from([VERSION, "cd", targetPath, ""].join("\0"), "utf8"), { mode: 0o600 });
}

export async function writeResumeDirective(
  context: CommandContext,
  safeDestination: string,
  token: string,
): Promise<void> {
  const file = context.shell.directiveFile;
  if (!file) fail("ACRE_SHELL_INTEGRATION_REQUIRED", "Acre shell integration is not active.", ExitCode.environment);
  await writeFile(file, Buffer.from([VERSION, "resume-after-cd", safeDestination, token, ""].join("\0"), "utf8"), { mode: 0o600 });
}
