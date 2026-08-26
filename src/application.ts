import type { ParsedCli, ParsedCommand } from "./core/types.js";
import { ExitCode, fail } from "./core/errors.js";
import { createContext } from "./core/context.js";
import { commandOverview } from "./commands/overview.js";
import { commandSetup } from "./commands/setup.js";
import { commandNew } from "./commands/new.js";
import { commandGo } from "./commands/go.js";
import { commandBack } from "./commands/back.js";
import { commandShow } from "./commands/show.js";
import { commandPath } from "./commands/path.js";
import { commandIn } from "./commands/in.js";
import { commandRemove } from "./commands/remove.js";
import { commandClean } from "./commands/clean.js";
import { commandReview } from "./commands/review.js";
import { commandDoctor } from "./commands/doctor.js";
import { commandCompletion, commandShellInit } from "./commands/shell.js";
import { commandVersion } from "./commands/version.js";
import { commandComplete, commandResume, commandSessionId } from "./commands/private.js";
import { renderHelp } from "./ui/help.js";
import { touchShellSession } from "./state/shell-state.js";

export async function runApplication(parsed: ParsedCli): Promise<number> {
  validateGlobalOptions(parsed);
  const context = createContext(parsed.global);
  const command = parsed.command;
  if (context.shellBridge.active && context.shellBridge.sessionId) {
    await touchShellSession(context.shellBridge.sessionId, context.cwd, context.env).catch(() => undefined);
  }
  switch (command.name) {
    case "overview": return commandOverview(context);
    case "setup": return commandSetup(context, command.options);
    case "new": return commandNew(context, command.options);
    case "go": return commandGo(context, command.options);
    case "back": return commandBack(context);
    case "show": return commandShow(context, command.options);
    case "path": return commandPath(context, command.options);
    case "in": return commandIn(context, command.options);
    case "remove": return commandRemove(context, command.options);
    case "clean": return commandClean(context, command.options);
    case "review": return commandReview(context, command.options);
    case "doctor": return commandDoctor(context, command.options);
    case "shell-init": return commandShellInit(context, command.shell);
    case "completion": return commandCompletion(context, command.shell);
    case "version": return commandVersion(context, command.short);
    case "help":
      renderHelp(context.renderer, command.command);
      return 0;
    case "__session-id": return commandSessionId(context);
    case "__resume": return commandResume(context, command.token);
    case "__complete": return commandComplete(context, command.kind);
  }
}

function validateGlobalOptions(parsed: ParsedCli): void {
  const { global, command } = parsed;

  if (global.all && !supportsAllRepositories(command)) {
    fail(
      "ACRE_UNSUPPORTED_COMBINATION",
      `--all is not supported by ${commandLabel(command)}.`,
      ExitCode.usage,
      { option: "--all", command: commandLabel(command) },
    );
  }

  if (global.directory && !supportsDirectory(command)) {
    fail(
      "ACRE_UNSUPPORTED_COMBINATION",
      `--directory is not supported by ${commandLabel(command)}.`,
      ExitCode.usage,
      { option: "--directory", command: commandLabel(command) },
    );
  }

  if (global.json && (command.name === "shell-init" || command.name === "completion" || command.name === "help")) {
    fail(
      "ACRE_UNSUPPORTED_COMBINATION",
      `${commandLabel(command)} writes a raw text interface and does not support --json.`,
      ExitCode.usage,
      { option: "--json", command: commandLabel(command) },
    );
  }
}

function supportsAllRepositories(command: ParsedCommand): boolean {
  return command.name === "overview"
    || command.name === "go"
    || command.name === "show"
    || command.name === "path"
    || command.name === "doctor";
}

function supportsDirectory(command: ParsedCommand): boolean {
  return command.name === "overview"
    || command.name === "new"
    || command.name === "go"
    || command.name === "show"
    || command.name === "path"
    || command.name === "in"
    || command.name === "remove"
    || command.name === "clean"
    || command.name === "review"
    || command.name === "doctor";
}

function commandLabel(command: ParsedCommand): string {
  if (command.name === "shell-init") return "shell init";
  return command.name.startsWith("__") ? "this internal command" : command.name;
}
