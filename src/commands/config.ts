import { spawn } from "node:child_process";
import path from "node:path";
import type { AcreConfig, CommandContext, RepoConfig } from "../core/types.js";
import { ExitCode, fail } from "../core/errors.js";
import { DEFAULT_CONFIG, loadConfig, saveConfig, validateAcreConfig } from "../state/config.js";
import { configPath } from "../state/paths.js";
import { writeJson } from "../utils/fs.js";
import { Renderer } from "../ui/renderer.js";
import { discoverRepository } from "../git/repository.js";

export async function commandConfigShow(context: CommandContext): Promise<number> {
  const config = await loadConfig(context.env);
  const renderer = new Renderer(context);
  if (context.global.json) renderer.json(config);
  else renderer.raw(`${JSON.stringify(config, null, 2)}\n`);
  return 0;
}

export async function commandConfigPath(context: CommandContext): Promise<number> {
  new Renderer(context).raw(`${configPath(context.env)}\n`);
  return 0;
}

// Refuses to clobber by default. --force is how you say you meant it.
export async function commandConfigInit(context: CommandContext, force = false): Promise<number> {
  const { exists } = await import("../utils/fs.js");
  const target = configPath(context.env);
  if (!force && await exists(target)) fail("ACRE_CONFIG_EXISTS", "Acre configuration already exists.", ExitCode.conflict, { path: target });
  await saveConfig(DEFAULT_CONFIG, context.env);
  new Renderer(context).line(`<green>Created</green> <dim>${target}</dim>`);
  return 0;
}

// Clone, mutate, validate, then save. A rejected value never reaches the file.
export async function commandConfigSet(context: CommandContext, key: string, rawValue: string): Promise<number> {
  const config = structuredClone(await loadConfig(context.env)) as Mutable<AcreConfig>;
  const value = parseValue(rawValue);
  setPath(config as unknown as Record<string, unknown>, key, value);
  validateAcreConfig(config);
  await saveConfig(config, context.env);
  const renderer = new Renderer(context);
  renderer.line(`<green>Set</green> <blue>${renderer.value(key)}</blue> = ${renderer.value(JSON.stringify(value))}`);
  return 0;
}

// Write the current config back first, so an editor opening a missing file gets something to work with.
export async function commandConfigEdit(context: CommandContext): Promise<number> {
  const target = configPath(context.env);
  const editor = context.env.VISUAL ?? context.env.EDITOR;
  if (!editor) fail("ACRE_EDITOR_NOT_CONFIGURED", "Set $VISUAL or $EDITOR before using acre config edit.", ExitCode.environment);
  await saveConfig(await loadConfig(context.env), context.env);
  return new Promise<number>((resolve, reject) => {
    const [program, ...args] = splitCommand(editor);
    const child = spawn(program!, [...args, target], { stdio: "inherit" });
    child.on("error", reject);
    child.on("close", (status) => resolve(status ?? 1));
  });
}

export async function commandRepoConfigInit(context: CommandContext, force = false): Promise<number> {
  const repository = await discoverRepository(context.cwd);
  const target = path.join(repository.topLevel, ".acre.json");
  const { exists } = await import("../utils/fs.js");
  if (!force && await exists(target)) fail("ACRE_REPO_CONFIG_EXISTS", ".acre.json already exists.", ExitCode.conflict, { path: target });
  const config: RepoConfig = { environment: { cacheRoots: [], requiredRoots: [], seedFiles: [".env", ".env.local"], excludedRoots: [] } };
  await writeJson(target, config);
  new Renderer(context).line(`<green>Created</green> <dim>${rendererValue(context, target)}</dim>`);
  return 0;
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] extends object ? Mutable<T[K]> : T[K] };

// Try JSON so numbers, booleans and arrays work. Anything else is taken as a plain string.
function parseValue(value: string): unknown {
  try { return JSON.parse(value); } catch { return value; }
}

// Walks a dotted key. Only ever writes over keys that already exist, so typos fail loudly.
function setPath(object: Record<string, unknown>, dotted: string, value: unknown): void {
  const parts = dotted.split(".").filter(Boolean);
  if (parts.length === 0) fail("ACRE_CONFIG_KEY_REQUIRED", "Provide a configuration key.", ExitCode.usage);
  let current = object;
  for (const part of parts.slice(0, -1)) {
    const next = current[part];
    if (!next || typeof next !== "object" || Array.isArray(next)) fail("ACRE_CONFIG_KEY_UNKNOWN", `Unknown configuration key: ${dotted}`, ExitCode.usage);
    current = next as Record<string, unknown>;
  }
  const leaf = parts.at(-1)!;
  // Otherwise a typo would quietly add a field nothing reads, and look like it worked.
  if (!(leaf in current)) fail("ACRE_CONFIG_KEY_UNKNOWN", `Unknown configuration key: ${dotted}`, ExitCode.usage);
  current[leaf] = value;
}


// $EDITOR can carry flags, and can be quoted. Not a real shell parse, just enough for that.
function splitCommand(value: string): string[] {
  return value.match(/(?:[^\s"]+|"[^"]*")+/g)?.map((item) => item.replace(/^"|"$/g, "")) ?? [value];
}

function rendererValue(context: CommandContext, value: string): string {
  return new Renderer(context).value(value);
}
