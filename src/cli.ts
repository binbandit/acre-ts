#!/usr/bin/env node

import process from "node:process";
import { Command, CommanderError, Option } from "commander";
import { createContext } from "./core/context.js";
import type { CommandContext, GlobalOptions, SupportedShell } from "./core/types.js";
import { AcreError, ExitCode } from "./core/errors.js";
import { VERSION } from "./core/version.js";
import { renderFailure } from "./ui/errors.js";

interface CommanderGlobalOptions {
  readonly directory?: string;
  readonly json?: boolean;
  readonly color?: boolean;
  readonly plain?: boolean;
  readonly verbose?: boolean;
}

// Every action lazily imports its command module, so a simple `acre` doesn't load the whole program.
const program = new Command();

program
  .name("acre")
  .description("Warm, reusable Git workspaces. Every branch, already ready.")
  .version(VERSION, "-V, --version", "print the Acre version")
  .option("-C, --directory <path>", "run as though Acre was started in this directory")
  .option("--json", "write one stable JSON document")
  .option("--no-color", "disable terminal colours")
  .option("--plain", "use ASCII-only human output")
  .option("--verbose", "include underlying diagnostics")
  // The default command, so `acre my-branch` works with no subcommand at all.
  .argument("[target]", "existing worktree, local branch, remote branch, PR, or '-' for the previous location")
  .argument("[program...]", "program to run in the target after a literal --")
  .action(async (target: string | undefined, commandArgv: string[], _options: unknown, command: Command) => {
    requireCommandSeparator(commandArgv);
    await run(command, async (context) => (await import("./commands/open.js")).commandOpen(context, target, commandArgv));
  });

program
  .command("new")
  .description("create a branch and open it in a warm workspace")
  .argument("<branch>", "literal Git branch name")
  .option("--from <ref>", "base ref; defaults to the repository default branch")
  .option("--fresh", "fetch the selected remote base before creating")
  .option("--stay", "prepare the workspace but keep this shell where it is")
  .action(async (branch: string, options: { from?: string; fresh?: boolean; stay?: boolean }, command: Command) => {
    await run(command, async (context) => (await import("./commands/new.js")).commandNew(context, branch, options));
  });

program
  .command("done")
  .description("finish with a workspace and return Acre-owned infrastructure to the warm pool")
  .argument("[target]", "workspace branch or path; defaults to the current worktree")
  .action(async (target: string | undefined, _options: unknown, command: Command) => {
    await run(command, async (context) => (await import("./commands/done.js")).commandDone(context, target));
  });

program
  .command("setup")
  .description("install shell integration and create the user configuration")
  .addOption(new Option("--shell <shell>", "shell to configure").choices(["bash", "zsh", "fish", "powershell"]))
  .option("-y, --yes", "accept the proposed configuration change")
  .action(async (options: { shell?: SupportedShell; yes?: boolean }, command: Command) => {
    await run(command, async (context) => (await import("./commands/setup.js")).commandSetup(context, options));
  });

const acquire = program
  // Hidden because it's for editors and agents, not people. Still fully supported.
  .command("acquire", { hidden: true })
  .description("acquire a workspace lease for an editor, agent, or automation client")
  .argument("<target>", "existing target, or branch name with --new")
  .requiredOption("--holder <label>", "stable client label, for example codex:session-42")
  .option("--pid <pid>", "client process id")
  .option("--new", "create a new branch rather than opening an existing target")
  .option("--from <ref>", "base ref when --new is used")
  .option("--fresh", "fetch the selected remote base when --new is used")
  .action(async (
    target: string,
    options: { holder: string; pid?: string; new?: boolean; from?: string; fresh?: boolean },
    command: Command,
  ) => {
    await run(command, async (context) => (await import("./commands/acquire.js")).commandAcquire(context, target, options));
  });

const release = program
  .command("release", { hidden: true })
  .description("release a machine workspace lease")
  .requiredOption("--lease-id <id>", "lease identity returned by acre acquire")
  .option("--keep-active", "release the lease without returning an otherwise unused workspace")
  .action(async (options: { leaseId: string; keepActive?: boolean }, command: Command) => {
    await run(command, async (context) => (await import("./commands/acquire.js")).commandRelease(context, options.leaseId, options));
  });

const system = program.command("system").description("inspect and maintain Acre's local workspace runtime");
system
  .command("warm")
  .description("prepare detached warm slots for the current repository")
  .option("--slots <count>", "minimum number of idle slots")
  .action(async (options: { slots?: string }, command: Command) => {
    await run(command, async (context) => (await import("./commands/system.js")).commandSystemWarm(context, options.slots));
  });
system
  .command("inspect")
  .description("show active workspaces, warm slots, environments, and leases")
  .action(async (_options: unknown, command: Command) => {
    await run(command, async (context) => (await import("./commands/system.js")).commandSystemInspect(context));
  });
system
  .command("doctor")
  .description("check Git, configuration, state consistency, and pool health")
  .action(async (_options: unknown, command: Command) => {
    await run(command, async (context) => (await import("./commands/system.js")).commandSystemDoctor(context));
  });
system
  .command("repair")
  .description("reconcile Acre state with Git and the filesystem")
  .action(async (_options: unknown, command: Command) => {
    await run(command, async (context) => (await import("./commands/system.js")).commandSystemRepair(context));
  });
system
  .command("gc")
  .description("remove expired idle slots without touching active work")
  .action(async (_options: unknown, command: Command) => {
    await run(command, async (context) => (await import("./commands/system.js")).commandSystemGc(context));
  });

const config = program.command("config").description("view and edit Acre configuration");
config
  .command("show", { isDefault: true })
  .description("show the effective user configuration")
  .action(async (_options: unknown, command: Command) => {
    await run(command, async (context) => (await import("./commands/config.js")).commandConfigShow(context));
  });
config
  .command("path")
  .description("print the user configuration path")
  .action(async (_options: unknown, command: Command) => {
    await run(command, async (context) => (await import("./commands/config.js")).commandConfigPath(context));
  });
config
  .command("init")
  .description("write a documented user configuration")
  .option("--force", "replace an existing file")
  .action(async (options: { force?: boolean }, command: Command) => {
    await run(command, async (context) => (await import("./commands/config.js")).commandConfigInit(context, Boolean(options.force)));
  });
config
  .command("set")
  .description("set one user configuration value")
  .argument("<key>", "dotted key, for example pool.maxSlots")
  .argument("<value>", "JSON value or plain string")
  .action(async (key: string, value: string, _options: unknown, command: Command) => {
    await run(command, async (context) => (await import("./commands/config.js")).commandConfigSet(context, key, value));
  });
config
  .command("edit")
  .description("open the user configuration in $VISUAL or $EDITOR")
  .action(async (_options: unknown, command: Command) => {
    await run(command, async (context) => (await import("./commands/config.js")).commandConfigEdit(context));
  });
config
  .command("repo-init")
  .description("write a repository-local .acre.json environment policy")
  .option("--force", "replace an existing file")
  .action(async (options: { force?: boolean }, command: Command) => {
    await run(command, async (context) => (await import("./commands/config.js")).commandRepoConfigInit(context, Boolean(options.force)));
  });

const shell = program.command("shell", { hidden: true }).description("generate shell integration");
shell
  .command("init")
  .argument("<shell>")
  .addOption(new Option("--shell-name <ignored>").hideHelp())
  .action(async (shellName: string, _options: unknown, command: Command) => {
    await run(command, async (context) => (await import("./commands/shell.js")).commandShellInit(context, requireShell(shellName)));
  });

const completion = program
  .command("completion", { hidden: true })
  .description("generate completion source")
  .argument("<shell>")
  .action(async (shellName: string, _options: unknown, command: Command) => {
    await run(command, async (context) => (await import("./commands/shell.js")).commandCompletion(context, requireShell(shellName)));
  });

// Double-underscore commands are called by the shell integration, never typed by a user.
program.command("__session-id", { hidden: true }).action(async (_options: unknown, command: Command) => {
  await run(command, async (context) => (await import("./commands/internal.js")).commandSessionId(context));
});
program.command("__resume", { hidden: true }).argument("<token>").action(async (token: string, _options: unknown, command: Command) => {
  await run(command, async (context) => (await import("./commands/internal.js")).commandResume(context, token));
});
program.command("__replenish", { hidden: true }).argument("<common-dir>").action(async (commonDir: string, _options: unknown, command: Command) => {
  await run(command, async (context) => (await import("./commands/internal.js")).commandReplenish(context, commonDir));
});
program.command("__complete", { hidden: true }).argument("[token]").action(async (token: string | undefined, _options: unknown, command: Command) => {
  await run(command, async (context) => (await import("./commands/internal.js")).commandComplete(context, token));
});

program
  // exitOverride so commander throws instead of calling process.exit, which main() handles below.
  .showHelpAfterError("Run 'acre --help' for usage.")
  .showSuggestionAfterError(true)
  .exitOverride();

program.addHelpText(
  "after",
  `\nDaily use:\n  acre                  choose existing work\n  acre <target>         open an existing worktree, branch, remote branch, or PR\n  acre new <branch>     create a branch in a warm workspace\n  acre -                return to the previous exact location\n  acre done             finish with the current workspace\n  acre <target> -- CMD  run a command in an existing target\n\nAcre never runs repository setup scripts automatically and never recycles dirty or unverified work.\n`,
);

// One place where exit codes are decided, and the only place errors are allowed to reach.
async function main(): Promise<void> {
  try {
    await program.parseAsync(process.argv);
  } catch (error) {
    // Commander already printed its own message, including for --help and --version.
    if (error instanceof CommanderError) {
      if (error.exitCode === 0) return;
      process.exitCode = error.exitCode;
      return;
    }
    // Build a context just to render the failure, since parsing may have died before we had one.
    const context = createContext(readGlobalOptions(program));
    process.exitCode = renderFailure(context, error);
  }
}

async function run(command: Command, action: (context: CommandContext) => Promise<number>): Promise<void> {
  const context = createContext(readGlobalOptions(command));
  const code = await action(context);
  process.exitCode = code;
}

// optsWithGlobals so --json works whether it's before or after the subcommand.
function readGlobalOptions(command: Command): GlobalOptions {
  const options = command.optsWithGlobals<CommanderGlobalOptions>();
  return {
    ...(options.directory ? { directory: options.directory } : {}),
    json: Boolean(options.json),
    // commander turns --no-color into color:false, so this reads inverted.
    noColor: options.color === false,
    plain: Boolean(options.plain),
    verbose: Boolean(options.verbose),
  };
}

// Without the -- , `acre branch npm test` would silently treat "npm" as another argument.
function requireCommandSeparator(commandArgv: readonly string[]): void {
  if (commandArgv.length === 0) return;
  if (!process.argv.includes("--")) {
    throw new AcreError(
      "ACRE_COMMAND_SEPARATOR_REQUIRED",
      "Put a literal -- before the command Acre should run in the target.",
      ExitCode.usage,
      { example: `acre ${process.argv[2] ?? "branch"} -- ${commandArgv.join(" ")}` },
    );
  }
}

function requireShell(value: string): SupportedShell {
  if (value === "bash" || value === "zsh" || value === "fish" || value === "powershell") return value;
  throw new AcreError(
    "ACRE_UNSUPPORTED_SHELL",
    `Unsupported shell: ${value}`,
    ExitCode.usage,
    { supported: ["bash", "zsh", "fish", "powershell"] },
  );
}

await main();
