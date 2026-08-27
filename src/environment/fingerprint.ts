import os from "node:os";
import type { AcreConfig, EnvironmentPlan, RepoConfig, Repository } from "../core/types.js";
import { sha256 } from "../utils/hash.js";
import { readFilesAtRef } from "../git/content.js";
import { ALL_FINGERPRINT_FILES, detectEcosystems } from "./definitions.js";

// Works out what this repo needs, and a fingerprint that changes when any of it does.
export async function buildEnvironmentPlan(
  repository: Repository,
  ref: string,
  config: AcreConfig,
  repoConfig: RepoConfig,
): Promise<EnvironmentPlan> {
  // Read at a ref rather than from disk, so we can plan for a commit nobody has checked out.
  const files = await readFilesAtRef(repository.topLevel, ref, ALL_FINGERPRINT_FILES);
  const ecosystems = detectEcosystems(files);
  const overrides = repoConfig.environment ?? {};
  // Global config and the repo's own .acre.json both get a say, and both can exclude.
  const excluded = new Set([...(config.environment.excludedRoots ?? []), ...(overrides.excludedRoots ?? [])]);
  const cacheRoots = unique([
    ...ecosystems.flatMap((item) => item.cacheRoots),
    ...config.environment.cacheRoots,
    ...(overrides.cacheRoots ?? []),
  ]).filter((root) => !excluded.has(root));
  const requiredRoots = unique([
    ...ecosystems.flatMap((item) => item.requiredRoots),
    ...config.environment.requiredRoots,
    ...(overrides.requiredRoots ?? []),
  // A required root that isn't also a cache root could never be satisfied, so drop it.
  ]).filter((root) => cacheRoots.includes(root));
  const seedFiles = unique([
    ...ecosystems.flatMap((item) => item.seedFiles),
    ...config.environment.seedFiles,
    ...(overrides.seedFiles ?? []),
  ]).filter((file) => !excluded.has(file));

  // Sorted, because Map order follows the request and we need this stable across runs.
  const fileHashes = [...files.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([file, content]) => [file, sha256(normalizeFingerprintContent(file, content))] as const);
  // Major versions only. A node patch bump shouldn't throw away every warm slot on the machine.
  const platformKey = [process.platform, process.arch, os.release().split(".")[0], process.versions.node.split(".")[0]].join(":");
  // The roots are in here too, so changing config invalidates caches just like editing a lockfile.
  const fingerprint = sha256(JSON.stringify({
    platformKey,
    ecosystems: ecosystems.map((item) => item.id),
    files: fileHashes,
    cacheRoots,
    requiredRoots,
  }));

  return { fingerprint, ecosystems, cacheRoots, requiredRoots, seedFiles, platformKey };
}


// package.json churns constantly on fields that don't affect what gets installed. Hash only what does.
export function normalizeFingerprintContent(file: string, content: Buffer): Buffer {
  if (file !== "package.json") return content;
  try {
    const parsed = JSON.parse(content.toString("utf8")) as Record<string, unknown>;
    const scripts = isRecord(parsed.scripts) ? parsed.scripts : undefined;
    // Only the scripts that run during install. Changing your test script shouldn't invalidate node_modules.
    const installScripts = scripts ? pick(scripts, ["preinstall", "install", "postinstall", "prepare"]) : undefined;
    const relevant = {
      packageManager: parsed.packageManager,
      engines: parsed.engines,
      volta: parsed.volta,
      workspaces: parsed.workspaces,
      dependencies: parsed.dependencies,
      devDependencies: parsed.devDependencies,
      optionalDependencies: parsed.optionalDependencies,
      peerDependencies: parsed.peerDependencies,
      peerDependenciesMeta: parsed.peerDependenciesMeta,
      overrides: parsed.overrides,
      resolutions: parsed.resolutions,
      pnpm: parsed.pnpm,
      scripts: installScripts,
    };
    return Buffer.from(stableStringify(relevant));
  } catch {
    // Unparseable package.json, so fall back to hashing it whole.
    return content;
  }
}

// Key order in JSON.stringify follows insertion, so sort it or reordering a file looks like a change.
function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (isRecord(value)) {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function pick(source: Record<string, unknown>, keys: readonly string[]): Record<string, unknown> | undefined {
  const entries = keys.filter((key) => source[key] !== undefined).map((key) => [key, source[key]] as const);
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

// Normalises "./x" and "x/" to the same thing before deduping, since these come from config.
function unique(values: readonly string[]): string[] {
  return [...new Set(values.map((value) => value.replace(/^\.\//, "").replace(/\/$/, "")).filter(Boolean))];
}
