import os from "node:os";
import path from "node:path";
import { stat } from "node:fs/promises";
import { ExitCode, fail } from "../core/errors.js";
import { confirm } from "../ui/prompt.js";
import { managedSetupBlock } from "../shell/generator.js";
import { readUtf8, writeFileAtomic } from "../utils/fs.js";
import { displayPath } from "../utils/paths.js";
const startMarker = "# >>> acre >>>";
const endMarker = "# <<< acre <<<";
export async function commandSetup(context, options) {
    const shell = options.shell ?? detectShell(context.env);
    if (!shell)
        fail("ACRE_UNSUPPORTED_SHELL", "Acre could not detect a supported shell.", ExitCode.environment);
    const startupFile = startupPath(shell);
    const block = managedSetupBlock(shell);
    const info = await stat(startupFile).catch(() => undefined);
    if (info?.isDirectory()) {
        fail("ACRE_SETUP_PATH_DIRECTORY", `${startupFile} is a directory.`, ExitCode.environment, { path: startupFile });
    }
    const original = (await readUtf8(startupFile)) ?? "";
    const ranges = managedRanges(original);
    if (ranges.length > 1) {
        fail("ACRE_SETUP_DUPLICATE", "More than one Acre setup block exists.", ExitCode.conflict, { path: startupFile });
    }
    if (hasMalformedMarkers(original, ranges)) {
        fail("ACRE_SETUP_MALFORMED", "The existing Acre setup block is malformed.", ExitCode.conflict, { path: startupFile });
    }
    if (ranges.length === 1) {
        const range = ranges[0];
        const existing = original.slice(range.start, range.end);
        if (normalizeNewlines(existing).trim() === normalizeNewlines(block).trim()) {
            if (context.outputMode === "json") {
                context.renderer.json({
                    ok: true,
                    changed: false,
                    action: "unchanged",
                    installed: false,
                    already_installed: true,
                    shell,
                    startup_file: startupFile,
                    reload_command: reloadCommand(shell, startupFile),
                });
            }
            else {
                context.renderer.success(`<bold>Acre is already set up for <blue>${shell}</blue></bold>\n\n  <dim>${displayPath(startupFile)}</dim>`);
            }
            return 0;
        }
    }
    if (!context.interactive && !options.yes) {
        if (context.outputMode === "json") {
            fail("ACRE_CONFIRMATION_REQUIRED", "Use --yes to update the shell startup file non-interactively.", ExitCode.refused, { shell, startup_file: startupFile });
        }
        context.renderer.error(`<bold><yellow>Acre setup needs confirmation</yellow></bold>

Add this block to <dim>${displayPath(startupFile)}</dim>:

${escapeBlock(block)}

Run <blue>acre setup --shell ${shell} --yes</blue> to install it automatically.`);
        return ExitCode.environment;
    }
    const promptText = ranges.length === 1 ? "Update the Acre setup block? " : "Install Acre shell navigation and completions? ";
    if (!options.yes && !(await confirm(context.renderer, `<bold>${promptText}</bold>`, true))) {
        context.renderer.success(`<bold>Nothing was changed.</bold>`);
        return 0;
    }
    const latest = (await readUtf8(startupFile)) ?? "";
    if (latest !== original) {
        fail("ACRE_SETUP_CHANGED", "The shell startup file changed while Acre was preparing the update.", ExitCode.conflict, {
            path: startupFile,
        });
    }
    const next = replaceOrAppend(original, block, ranges[0]);
    const existingMode = info?.isFile() ? info.mode & 0o777 : 0o600;
    await writeFileAtomic(startupFile, next, existingMode);
    const action = ranges.length === 1 ? "updated" : "installed";
    const reload = reloadCommand(shell, startupFile);
    if (context.outputMode === "json") {
        context.renderer.json({
            ok: true,
            changed: true,
            action,
            installed: action === "installed",
            already_installed: false,
            shell,
            startup_file: startupFile,
            reload_command: reload,
        });
    }
    else {
        const verb = action === "updated" ? "Updated" : "Installed";
        context.renderer.success(`<bold><green>${verb} Acre for ${shell}</green></bold>

  shell navigation
  command completions

Run <blue>${reload}</blue> to activate it in this shell.`);
    }
    return 0;
}
function detectShell(env) {
    const candidate = path.basename(env.SHELL ?? env.ComSpec ?? "").toLowerCase().replace(/\.exe$/, "");
    if (candidate === "bash" || candidate === "zsh" || candidate === "fish")
        return candidate;
    if (candidate === "pwsh" || candidate === "powershell")
        return "powershell";
    return undefined;
}
function startupPath(shell) {
    const home = os.homedir();
    switch (shell) {
        case "zsh": return path.join(home, ".zshrc");
        case "bash": return path.join(home, ".bashrc");
        case "fish": return path.join(home, ".config", "fish", "config.fish");
        case "powershell":
            return process.platform === "win32"
                ? path.join(home, "Documents", "PowerShell", "Microsoft.PowerShell_profile.ps1")
                : path.join(home, ".config", "powershell", "Microsoft.PowerShell_profile.ps1");
    }
}
function managedRanges(content) {
    const ranges = [];
    let cursor = 0;
    for (;;) {
        const start = content.indexOf(startMarker, cursor);
        if (start < 0)
            break;
        const endMarkerIndex = content.indexOf(endMarker, start + startMarker.length);
        if (endMarkerIndex < 0)
            break;
        const end = endMarkerIndex + endMarker.length;
        ranges.push({ start, end });
        cursor = end;
    }
    return ranges;
}
function hasMalformedMarkers(content, ranges) {
    const starts = content.split(startMarker).length - 1;
    const ends = content.split(endMarker).length - 1;
    return starts !== ends || starts !== ranges.length;
}
function replaceOrAppend(content, block, range) {
    if (range) {
        return `${content.slice(0, range.start)}${block}${content.slice(range.end)}`.replace(/\n{3,}/g, "\n\n");
    }
    const separator = content.length === 0 ? "" : content.endsWith("\n") ? "\n" : "\n\n";
    return `${content}${separator}${block}\n`;
}
function reloadCommand(shell, startupFile) {
    if (shell === "powershell")
        return `. ${displayPath(startupFile)}`;
    if (shell === "fish")
        return `source ${displayPath(startupFile)}`;
    return `exec ${shell}`;
}
function normalizeNewlines(value) {
    return value.replace(/\r\n/g, "\n");
}
function escapeBlock(value) {
    return value.split("\n").map((line) => `  ${line.replaceAll("<", "&lt;").replaceAll(">", "&gt;")}`).join("\n");
}
//# sourceMappingURL=setup.js.map