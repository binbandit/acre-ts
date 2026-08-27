import os from "node:os";
import path from "node:path";
import { readFile, writeFile } from "node:fs/promises";
import type { CommandContext, SupportedShell } from "../core/types.js";
import { loadConfig, saveConfig, DEFAULT_CONFIG } from "../state/config.js";
import { configPath } from "../state/paths.js";
import { ensureDirectory, exists } from "../utils/fs.js";
import { confirm } from "../ui/prompt.js";
import { Renderer } from "../ui/renderer.js";

// Markers so re-running setup replaces our block instead of stacking another copy.
const START = "# >>> acre >>>";
const END = "# <<< acre <<<";

export interface SetupOptions {
  readonly shell?: SupportedShell;
  readonly yes?: boolean;
}

// One-time install: add the shell hook to the user's rc file and write a default config.
export async function commandSetup(context: CommandContext, options: SetupOptions): Promise<number> {
  const renderer = new Renderer(context);
  const shell = options.shell ?? detectShell(context.env);
  const rc = shellConfigPath(shell, context.env);
  const desiredBlock = `${START}\n${shellSnippet(shell)}\n${END}`;
  // A missing rc file is normal. Treat it as empty and we'll create it.
  const current = await readFile(rc, "utf8").catch(() => "");
  const next = installBlock(current, desiredBlock);
  const changed = next !== current;
  let approved = !changed;

  if (changed) {
    // Editing someone's rc file deserves a prompt, unless they said --yes or nobody is there to ask.
    approved = Boolean(options.yes) || !context.interactive
      ? true
      : await confirm(renderer, `${current.includes(START) ? "Update" : "Add"} Acre shell integration in ${rc}?`, true);
    if (approved) {
      await ensureDirectory(path.dirname(rc));
      await writeFile(rc, next, "utf8");
    }
  }

  // Write the defaults out so there's a real file to edit, rather than an invisible one.
  if (!(await exists(configPath(context.env)))) await saveConfig(DEFAULT_CONFIG, context.env);
  const config = await loadConfig(context.env);
  if (context.global.json) {
    renderer.json({
      ok: approved,
      shell,
      shell_file: rc,
      shell_changed: changed && approved,
      acre_config: configPath(context.env),
      root: config.root,
    });
  } else {
    renderer.line("<bold>Acre setup</bold>");
    renderer.line("");
    renderer.line(`  Shell       <blue>${shell}</blue>`);
    renderer.line(`  Config      <dim>${renderer.value(configPath(context.env))}</dim>`);
    renderer.line(`  Workspaces  <dim>${renderer.value(config.root)}</dim>`);
    renderer.line("");
    if (!approved) renderer.line("<yellow>Shell integration was not changed.</yellow>");
    else if (!changed) renderer.line("<green>Shell integration is already current.</green>");
    else renderer.line(`<green>${current.includes(START) ? "Updated" : "Added"} shell integration in ${renderer.value(rc)}.</green>`);
    renderer.line("Restart this shell, then open existing work with <blue>acre</blue> or start new work with <blue>acre new feature/name</blue>.");
  }
  // Declining isn't an error exactly, but nothing was installed, so don't report success.
  return approved ? 0 : 6;
}

// $SHELL is the login shell, not necessarily the running one, but it's the best guess available.
export function detectShell(env: NodeJS.ProcessEnv): SupportedShell {
  if (process.platform === "win32" || env.PSModulePath) return "powershell";
  const name = path.basename(env.SHELL ?? "");
  if (name === "fish") return "fish";
  if (name === "bash") return "bash";
  return "zsh";
}

function shellConfigPath(shell: SupportedShell, env: NodeJS.ProcessEnv): string {
  if (shell === "fish") return path.join(env.XDG_CONFIG_HOME ?? path.join(os.homedir(), ".config"), "fish", "config.fish");
  if (shell === "bash") return path.join(os.homedir(), ".bashrc");
  if (shell === "powershell") return path.join(os.homedir(), "Documents", "PowerShell", "Microsoft.PowerShell_profile.ps1");
  return path.join(os.homedir(), ".zshrc");
}

function shellSnippet(shell: SupportedShell): string {
  if (shell === "fish") return "acre shell init fish | source";
  if (shell === "powershell") return "Invoke-Expression (& acre shell init powershell | Out-String)";
  return `eval "$(acre shell init ${shell})"`;
}

// Replace between the markers if they're there, otherwise append. Everything else is left alone.
function installBlock(current: string, desired: string): string {
  const start = current.indexOf(START);
  const end = current.indexOf(END, start + START.length);
  if (start >= 0 && end >= 0) {
    const after = end + END.length;
    return `${current.slice(0, start)}${desired}${current.slice(after)}`;
  }
  // Don't glue our block onto the end of someone's last line.
  const separator = current.length === 0 || current.endsWith("\n") ? "" : "\n";
  return `${current}${separator}${desired}\n`;
}
