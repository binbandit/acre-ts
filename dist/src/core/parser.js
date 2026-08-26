import { ExitCode, fail } from "./errors.js";
const commands = new Set([
    "setup",
    "new",
    "go",
    "back",
    "show",
    "path",
    "in",
    "remove",
    "rm",
    "clean",
    "review",
    "doctor",
    "shell",
    "completion",
    "version",
    "help",
    "__session-id",
    "__resume",
    "__complete",
]);
function takeValue(args, index, option) {
    const current = args[index];
    const equals = current?.indexOf("=") ?? -1;
    if (equals >= 0) {
        const value = current?.slice(equals + 1) ?? "";
        if (!value)
            fail("ACRE_MISSING_ARGUMENT", `A value is required for ${option}.`, ExitCode.usage, { option });
        return [value, index + 1];
    }
    const value = args[index + 1];
    if (!value || value === "--") {
        fail("ACRE_MISSING_ARGUMENT", `A value is required for ${option}.`, ExitCode.usage, { option });
    }
    return [value, index + 2];
}
function parseShell(value) {
    const normalized = value.toLowerCase();
    if (normalized === "pwsh" || normalized === "powershell")
        return "powershell";
    if (normalized === "bash" || normalized === "zsh" || normalized === "fish")
        return normalized;
    fail("ACRE_UNSUPPORTED_SHELL", `Unsupported shell: ${value}`, ExitCode.usage, { shell: value });
}
function parseGlobalAt(args, index, global) {
    const arg = args[index];
    if (arg === "--all") {
        global.all = true;
        return index + 1;
    }
    if (arg === "--json") {
        global.json = true;
        return index + 1;
    }
    if (arg === "--no-color") {
        global.noColor = true;
        return index + 1;
    }
    if (arg === "--plain") {
        global.plain = true;
        return index + 1;
    }
    if (arg === "-C" || arg === "--directory" || arg?.startsWith("--directory=")) {
        const [value, next] = takeValue(args, index, "--directory");
        global.directory = value;
        return next;
    }
    return undefined;
}
function parseBooleanFlag(arg, expected) {
    return arg === expected;
}
function unknownOption(option) {
    fail("ACRE_UNKNOWN_OPTION", `Unknown option: ${option}`, ExitCode.usage, { option });
}
function unexpectedArgument(argument) {
    fail("ACRE_UNEXPECTED_ARGUMENT", `Unexpected argument: ${argument}`, ExitCode.usage, { argument });
}
export function parseArgv(argv) {
    const global = {
        all: false,
        json: false,
        noColor: false,
        plain: false,
    };
    if (argv.length === 0)
        return { global, command: { name: "overview" } };
    let index = 0;
    let commandName;
    const leadingPositionals = [];
    while (index < argv.length) {
        const arg = argv[index];
        if (arg === "--")
            break;
        if (arg === "--help" || arg === "-h") {
            return { global, command: { name: "help" } };
        }
        if (arg === "--version" || arg === "-V") {
            return { global, command: { name: "version", short: !global.json } };
        }
        const next = parseGlobalAt(argv, index, global);
        if (next !== undefined) {
            index = next;
            continue;
        }
        if (arg && commands.has(arg)) {
            commandName = arg;
            index += 1;
            break;
        }
        if (arg?.startsWith("-"))
            unknownOption(arg);
        if (arg)
            leadingPositionals.push(arg);
        index += 1;
        break;
    }
    if (!commandName) {
        if (leadingPositionals.length > 0) {
            fail("ACRE_UNKNOWN_COMMAND", `Unknown command: ${leadingPositionals[0]}`, ExitCode.usage, {
                command: leadingPositionals[0],
            });
        }
        while (index < argv.length) {
            const arg = argv[index];
            if (arg === "--help" || arg === "-h")
                return { global, command: { name: "help" } };
            const next = parseGlobalAt(argv, index, global);
            if (next !== undefined) {
                index = next;
                continue;
            }
            if (arg?.startsWith("-"))
                unknownOption(arg);
            unexpectedArgument(arg ?? "");
        }
        return { global, command: { name: "overview" } };
    }
    const rest = argv.slice(index);
    const command = parseCommand(commandName, rest, global);
    return {
        global: {
            directory: global.directory,
            all: global.all,
            json: global.json,
            noColor: global.noColor,
            plain: global.plain,
        },
        command,
    };
}
function parseCommand(commandName, args, global) {
    if (commandName === "rm")
        commandName = "remove";
    if (args.includes("--help") || args.includes("-h")) {
        return { name: "help", command: commandName === "shell" ? "shell init" : commandName };
    }
    switch (commandName) {
        case "setup": {
            const options = { yes: false };
            let i = 0;
            while (i < args.length) {
                const globalNext = parseGlobalAt(args, i, global);
                if (globalNext !== undefined) {
                    i = globalNext;
                    continue;
                }
                const arg = args[i] ?? "";
                if (arg === "--yes" || arg === "-y") {
                    options.yes = true;
                    i += 1;
                }
                else if (arg === "--shell" || arg.startsWith("--shell=")) {
                    const [value, next] = takeValue(args, i, "--shell");
                    options.shell = parseShell(value);
                    i = next;
                }
                else if (arg.startsWith("-"))
                    unknownOption(arg);
                else
                    unexpectedArgument(arg);
            }
            return { name: "setup", options: options };
        }
        case "new": {
            const values = [];
            const options = { fresh: false, stay: false };
            let i = 0;
            while (i < args.length) {
                const globalNext = parseGlobalAt(args, i, global);
                if (globalNext !== undefined) {
                    i = globalNext;
                    continue;
                }
                const arg = args[i] ?? "";
                if (arg === "--fresh") {
                    options.fresh = true;
                    i += 1;
                }
                else if (arg === "--stay") {
                    options.stay = true;
                    i += 1;
                }
                else if (arg === "--from" || arg.startsWith("--from=")) {
                    const [value, next] = takeValue(args, i, "--from");
                    options.from = value;
                    i = next;
                }
                else if (arg === "--path" || arg.startsWith("--path=")) {
                    const [value, next] = takeValue(args, i, "--path");
                    options.path = value;
                    i = next;
                }
                else if (arg.startsWith("-"))
                    unknownOption(arg);
                else {
                    values.push(arg);
                    i += 1;
                }
            }
            if (values.length === 0)
                fail("ACRE_MISSING_ARGUMENT", "A branch is required.", ExitCode.usage, { argument: "branch" });
            if (values.length > 1)
                unexpectedArgument(values[1] ?? "");
            if (global.json)
                options.stay = true;
            return {
                name: "new",
                options: { branch: values[0] ?? "", ...options },
            };
        }
        case "go": {
            const values = [];
            let i = 0;
            while (i < args.length) {
                const globalNext = parseGlobalAt(args, i, global);
                if (globalNext !== undefined) {
                    i = globalNext;
                    continue;
                }
                const arg = args[i] ?? "";
                if (arg.startsWith("-"))
                    unknownOption(arg);
                values.push(arg);
                i += 1;
            }
            if (values.length > 1)
                unexpectedArgument(values[1] ?? "");
            return { name: "go", options: { selector: values[0] } };
        }
        case "back": {
            if (global.json)
                fail("ACRE_UNSUPPORTED_COMBINATION", "back does not support --json.", ExitCode.usage);
            for (let i = 0; i < args.length;) {
                const globalNext = parseGlobalAt(args, i, global);
                if (globalNext !== undefined) {
                    i = globalNext;
                    continue;
                }
                const arg = args[i] ?? "";
                if (arg.startsWith("-"))
                    unknownOption(arg);
                unexpectedArgument(arg);
            }
            return { name: "back" };
        }
        case "show": {
            const values = [];
            let verbose = false;
            let i = 0;
            while (i < args.length) {
                const globalNext = parseGlobalAt(args, i, global);
                if (globalNext !== undefined) {
                    i = globalNext;
                    continue;
                }
                const arg = args[i] ?? "";
                if (arg === "--verbose" || arg === "-v") {
                    verbose = true;
                    i += 1;
                }
                else if (arg.startsWith("-"))
                    unknownOption(arg);
                else {
                    values.push(arg);
                    i += 1;
                }
            }
            if (values.length > 1)
                unexpectedArgument(values[1] ?? "");
            return { name: "show", options: { selector: values[0], verbose } };
        }
        case "path": {
            const values = [];
            let i = 0;
            while (i < args.length) {
                const globalNext = parseGlobalAt(args, i, global);
                if (globalNext !== undefined) {
                    i = globalNext;
                    continue;
                }
                const arg = args[i] ?? "";
                if (arg.startsWith("-"))
                    unknownOption(arg);
                values.push(arg);
                i += 1;
            }
            if (values.length > 1)
                unexpectedArgument(values[1] ?? "");
            return { name: "path", options: { selector: values[0] } };
        }
        case "in": {
            if (global.json)
                fail("ACRE_UNSUPPORTED_COMBINATION", "in does not support --json.", ExitCode.usage);
            const separator = args.indexOf("--");
            if (separator < 0)
                fail("ACRE_PROGRAM_REQUIRED", "Use `--` before the program to run.", ExitCode.usage);
            const before = args.slice(0, separator);
            const after = args.slice(separator + 1);
            const values = [];
            let i = 0;
            while (i < before.length) {
                const globalNext = parseGlobalAt(before, i, global);
                if (globalNext !== undefined) {
                    i = globalNext;
                    continue;
                }
                const arg = before[i] ?? "";
                if (arg.startsWith("-"))
                    unknownOption(arg);
                values.push(arg);
                i += 1;
            }
            if (values.length !== 1) {
                if (values.length === 0)
                    fail("ACRE_MISSING_ARGUMENT", "A worktree is required.", ExitCode.usage);
                unexpectedArgument(values[1] ?? "");
            }
            if (after.length === 0)
                fail("ACRE_PROGRAM_REQUIRED", "A program is required after `--`.", ExitCode.usage);
            return { name: "in", options: { selector: values[0] ?? "", argv: after } };
        }
        case "remove": {
            const values = [];
            const options = {
                dryRun: false,
                yes: false,
                discard: false,
                deleteBranch: false,
                discardBranch: false,
                unlock: false,
            };
            let i = 0;
            while (i < args.length) {
                const globalNext = parseGlobalAt(args, i, global);
                if (globalNext !== undefined) {
                    i = globalNext;
                    continue;
                }
                const arg = args[i] ?? "";
                if (parseBooleanFlag(arg, "--dry-run") || arg === "-n")
                    options.dryRun = true;
                else if (arg === "--yes" || arg === "-y")
                    options.yes = true;
                else if (arg === "--discard")
                    options.discard = true;
                else if (arg === "--delete-branch")
                    options.deleteBranch = true;
                else if (arg === "--discard-branch")
                    options.discardBranch = true;
                else if (arg === "--unlock")
                    options.unlock = true;
                else if (arg.startsWith("-"))
                    unknownOption(arg);
                else
                    values.push(arg);
                i += 1;
            }
            if (values.length > 1)
                unexpectedArgument(values[1] ?? "");
            if (options.deleteBranch && options.discardBranch) {
                fail("ACRE_CONFLICTING_OPTIONS", "Use either --delete-branch or --discard-branch, not both.", ExitCode.usage);
            }
            return { name: "remove", options: { selector: values[0], ...options } };
        }
        case "clean": {
            const options = {
                dryRun: false,
                yes: false,
                fresh: false,
                verbose: false,
            };
            let i = 0;
            while (i < args.length) {
                const globalNext = parseGlobalAt(args, i, global);
                if (globalNext !== undefined) {
                    i = globalNext;
                    continue;
                }
                const arg = args[i] ?? "";
                if (arg === "--dry-run" || arg === "-n")
                    options.dryRun = true;
                else if (arg === "--yes" || arg === "-y")
                    options.yes = true;
                else if (arg === "--fresh")
                    options.fresh = true;
                else if (arg === "--verbose" || arg === "-v")
                    options.verbose = true;
                else if (arg.startsWith("-"))
                    unknownOption(arg);
                else
                    unexpectedArgument(arg);
                i += 1;
            }
            return { name: "clean", options };
        }
        case "review": {
            const values = [];
            const options = { refresh: false, stay: false };
            let i = 0;
            while (i < args.length) {
                const globalNext = parseGlobalAt(args, i, global);
                if (globalNext !== undefined) {
                    i = globalNext;
                    continue;
                }
                const arg = args[i] ?? "";
                if (arg === "--refresh")
                    options.refresh = true;
                else if (arg === "--stay")
                    options.stay = true;
                else if (arg.startsWith("-"))
                    unknownOption(arg);
                else
                    values.push(arg);
                i += 1;
            }
            if (values.length === 0)
                fail("ACRE_MISSING_ARGUMENT", "A pull request number or URL is required.", ExitCode.usage);
            if (values.length > 1)
                unexpectedArgument(values[1] ?? "");
            if (global.json)
                options.stay = true;
            return { name: "review", options: { selector: values[0] ?? "", ...options } };
        }
        case "doctor": {
            const options = { repair: false, yes: false };
            let i = 0;
            while (i < args.length) {
                const globalNext = parseGlobalAt(args, i, global);
                if (globalNext !== undefined) {
                    i = globalNext;
                    continue;
                }
                const arg = args[i] ?? "";
                if (arg === "--repair")
                    options.repair = true;
                else if (arg === "--yes" || arg === "-y")
                    options.yes = true;
                else if (arg.startsWith("-"))
                    unknownOption(arg);
                else
                    unexpectedArgument(arg);
                i += 1;
            }
            return { name: "doctor", options };
        }
        case "shell": {
            if (args[0] !== "init") {
                fail("ACRE_UNKNOWN_SUBCOMMAND", "Use `acre shell init <shell>`.", ExitCode.usage);
            }
            if (!args[1])
                fail("ACRE_MISSING_ARGUMENT", "A shell is required.", ExitCode.usage);
            if (args.length > 2)
                unexpectedArgument(args[2] ?? "");
            return { name: "shell-init", shell: parseShell(args[1]) };
        }
        case "completion": {
            if (!args[0])
                fail("ACRE_MISSING_ARGUMENT", "A shell is required.", ExitCode.usage);
            if (args.length > 1)
                unexpectedArgument(args[1] ?? "");
            return { name: "completion", shell: parseShell(args[0]) };
        }
        case "version": {
            for (let i = 0; i < args.length;) {
                const globalNext = parseGlobalAt(args, i, global);
                if (globalNext !== undefined) {
                    i = globalNext;
                    continue;
                }
                unexpectedArgument(args[i] ?? "");
            }
            return { name: "version", short: false };
        }
        case "help":
            return { name: "help", command: args[0] };
        case "__session-id":
            return { name: "__session-id" };
        case "__resume":
            if (!args[0])
                fail("ACRE_MISSING_ARGUMENT", "An operation token is required.", ExitCode.usage);
            return { name: "__resume", token: args[0] };
        case "__complete":
            if (!args[0])
                return { name: "__complete", kind: "commands", words: [] };
            return { name: "__complete", kind: args[0], words: args.slice(1) };
        default:
            fail("ACRE_UNKNOWN_COMMAND", `Unknown command: ${commandName}`, ExitCode.usage, { command: commandName });
    }
}
//# sourceMappingURL=parser.js.map