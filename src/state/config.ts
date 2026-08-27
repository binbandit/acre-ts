import path from "node:path";
import type { AcreConfig, RepoConfig, Repository } from "../core/types.js";
import { AcreError, ExitCode } from "../core/errors.js";
import { configPath, defaultAcreRoot } from "./paths.js";
import { readJson, writeJson } from "../utils/fs.js";

export const DEFAULT_CONFIG: AcreConfig = {
  schemaVersion: 1,
  root: defaultAcreRoot(),
  pool: {
    minSlots: 1,
    maxSlots: 4,
    replenish: true,
    idleRetentionDays: 30,
  },
  environment: {
    cacheRoots: [],
    requiredRoots: [],
    seedFiles: [".env", ".env.local"],
    excludedRoots: [],
  },
  safety: {
    detectProcesses: true,
    blockUnknownIgnoredFiles: true,
  },
};

export async function loadConfig(env: NodeJS.ProcessEnv = process.env): Promise<AcreConfig> {
  const stored = await readJson<Partial<AcreConfig>>(configPath(env));
  const config: AcreConfig = !stored ? DEFAULT_CONFIG : {
    schemaVersion: 1,
    root: typeof stored.root === "string" ? stored.root : DEFAULT_CONFIG.root,
    pool: { ...DEFAULT_CONFIG.pool, ...(isObject(stored.pool) ? stored.pool : {}) },
    environment: { ...DEFAULT_CONFIG.environment, ...(isObject(stored.environment) ? stored.environment : {}) },
    safety: { ...DEFAULT_CONFIG.safety, ...(isObject(stored.safety) ? stored.safety : {}) },
  };
  validateAcreConfig(config);
  return config;
}

export async function saveConfig(config: AcreConfig, env: NodeJS.ProcessEnv = process.env): Promise<void> {
  validateAcreConfig(config);
  await writeJson(configPath(env), config);
}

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
  if (config.pool.minSlots > config.pool.maxSlots) invalid("pool.minSlots cannot exceed pool.maxSlots.");
  if (!Number.isFinite(config.pool.idleRetentionDays) || config.pool.idleRetentionDays < 0) invalid("pool.idleRetentionDays must be non-negative.");
  if (typeof config.pool.replenish !== "boolean") invalid("pool.replenish must be a boolean.");
  if (typeof config.safety.detectProcesses !== "boolean") invalid("safety.detectProcesses must be a boolean.");
  if (typeof config.safety.blockUnknownIgnoredFiles !== "boolean") invalid("safety.blockUnknownIgnoredFiles must be a boolean.");
  validateEnvironmentPaths(config.environment, "Acre configuration");
}

function validateEnvironmentPaths(environment: RepoConfig["environment"] | AcreConfig["environment"] | undefined, source: string): void {
  if (!environment) return;
  for (const [key, values] of Object.entries(environment)) {
    if (!Array.isArray(values) || values.some((value) => typeof value !== "string")) {
      invalid(`${source} environment.${key} must be an array of relative paths.`);
    }
    for (const value of values as readonly string[]) validateRelative(value, `${source} environment.${key}`);
  }
}

function validateRelative(value: string, source: string): void {
  if (!value || value.includes("\0") || path.isAbsolute(value)) invalid(`${source} contains an unsafe path: ${value}`);
  const normalized = value.replaceAll("\\", "/");
  if (normalized.split("/").some((part) => part === "..")) invalid(`${source} may not escape the repository: ${value}`);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function invalid(message: string): never {
  throw new AcreError("ACRE_CONFIG_INVALID", message, ExitCode.usage);
}
