import path from "node:path";
import type { AcreConfig, RepoConfig, Repository } from "../core/types.js";
import { AcreError, ExitCode } from "../core/errors.js";
import { configPath, defaultAcreRoot } from "./paths.js";
import { readJson, writeJson } from "../utils/fs.js";

// Doubles as the fallback for any field a stored config leaves out, so nothing here is a placeholder.
export const DEFAULT_CONFIG: AcreConfig = {
  schemaVersion: 1,
  root: defaultAcreRoot(),
  pool: {
    // What we top back up to after handing one out.
    minSlots: 1,
    // Ceiling. Past this we start evicting the least recently used spare.
    maxSlots: 4,
    // Off means slots only ever appear when you ask for them by hand.
    replenish: true,
    // An untouched spare gets reaped after this.
    idleRetentionDays: 30,
  },
  environment: {
    // The expensive directories we clone into a new workspace. node_modules and friends.
    cacheRoots: [],
    // The subset that has to actually be there before we call a workspace "ready".
    requiredRoots: [],
    // Gitignored, never committed, and nothing boots without them.
    seedFiles: [".env", ".env.local"],
    // Subtracted from cacheRoots, however they got in there.
    excludedRoots: [],
  },
  safety: {
    // Look for anything still running in there before reclaiming it.
    detectProcesses: true,
    // New gitignored files we didn't put there would be lost, so refuse.
    blockUnknownIgnoredFiles: true,
  },
};

export async function loadConfig(env: NodeJS.ProcessEnv = process.env): Promise<AcreConfig> {
  // readJson swallows missing and corrupt alike. Better than making someone repair JSON by hand.
  const stored = await readJson<Partial<AcreConfig>>(configPath(env));
  // Section by section, so setting pool.maxSlots doesn't silently drop the default minSlots.
  const config: AcreConfig = !stored ? DEFAULT_CONFIG : {
    // Stamped, not carried over. Only one version so far, so there's nothing to migrate from.
    schemaVersion: 1,
    root: typeof stored.root === "string" ? stored.root : DEFAULT_CONFIG.root,
    pool: { ...DEFAULT_CONFIG.pool, ...(isObject(stored.pool) ? stored.pool : {}) },
    environment: { ...DEFAULT_CONFIG.environment, ...(isObject(stored.environment) ? stored.environment : {}) },
    safety: { ...DEFAULT_CONFIG.safety, ...(isObject(stored.safety) ? stored.safety : {}) },
  };
  // After the merge, not before. The defaults are known good; what a human typed isn't.
  validateAcreConfig(config);
  return config;
}

// Validate on the way out too, so we never write a file we'd refuse to read back.
export async function saveConfig(config: AcreConfig, env: NodeJS.ProcessEnv = process.env): Promise<void> {
  validateAcreConfig(config);
  await writeJson(configPath(env), config);
}

// Committed, per-repo overrides. A missing file just means this repo has no opinions.
export async function loadRepoConfig(repository: Repository): Promise<RepoConfig> {
  const config = (await readJson<RepoConfig>(path.join(repository.topLevel, ".acre.json"))) ?? {};
  validateEnvironmentPaths(config.environment, ".acre.json");
  return config;
}

export function validateAcreConfig(config: AcreConfig): void {
  if (config.schemaVersion !== 1) invalid("schemaVersion must be 1.");
  if (typeof config.root !== "string" || !config.root.trim()) invalid("root must be a non-empty path.");
  if (!Number.isInteger(config.pool.minSlots) || config.pool.minSlots < 0) invalid("pool.minSlots must be a non-negative integer.");
  if (!Number.isInteger(config.pool.maxSlots) || config.pool.maxSlots < 1) invalid("pool.maxSlots must be a positive integer.");
  // Fine individually, nonsense together.
  if (config.pool.minSlots > config.pool.maxSlots) invalid("pool.minSlots cannot exceed pool.maxSlots.");
  if (!Number.isFinite(config.pool.idleRetentionDays) || config.pool.idleRetentionDays < 0) invalid("pool.idleRetentionDays must be non-negative.");
  if (typeof config.pool.replenish !== "boolean") invalid("pool.replenish must be a boolean.");
  if (typeof config.safety.detectProcesses !== "boolean") invalid("safety.detectProcesses must be a boolean.");
  if (typeof config.safety.blockUnknownIgnoredFiles !== "boolean") invalid("safety.blockUnknownIgnoredFiles must be a boolean.");
  validateEnvironmentPaths(config.environment, "Acre configuration");
}

// These get joined onto a workspace root and handed to rm, so this is the checkpoint.
function validateEnvironmentPaths(environment: RepoConfig["environment"] | AcreConfig["environment"] | undefined, source: string): void {
  if (!environment) return;
  // Walk the object, so a new environment field can't skip validation by being forgotten here.
  for (const [key, values] of Object.entries(environment)) {
    if (!Array.isArray(values) || values.some((value) => typeof value !== "string")) {
      invalid(`${source} environment.${key} must be an array of relative paths.`);
    }
    for (const value of values as readonly string[]) validateRelative(value, `${source} environment.${key}`);
  }
}

function validateRelative(value: string, source: string): void {
  if (!value || value.includes("\0") || path.isAbsolute(value)) invalid(`${source} contains an unsafe path: ${value}`);
  // "..\\..\\etc" strolls past a check that only knows about forward slashes.
  const normalized = value.replaceAll("\\", "/");
  // Exact "..", not startsWith. "..config" is an ordinary directory name.
  if (normalized.split("/").some((part) => part === "..")) invalid(`${source} may not escape the repository: ${value}`);
}

// Arrays are typeof "object" too, and spreading one into a section gives you {0:..., 1:...}.
function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

// Always usage, never a crash. This is a "your config is wrong" problem.
function invalid(message: string): never {
  throw new AcreError("ACRE_CONFIG_INVALID", message, ExitCode.usage);
}
