import type { EcosystemDefinition } from "../core/types.js";

// Read in one cat-file batch, so this list is the whole cost of detection. Keep it tight.
export const ALL_FINGERPRINT_FILES = [
  "package.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  ".yarnrc.yml",
  "package-lock.json",
  "npm-shrinkwrap.json",
  "bun.lock",
  "bun.lockb",
  "turbo.json",
  "next.config.js",
  "next.config.mjs",
  "next.config.ts",
  ".nvmrc",
  ".node-version",
  ".tool-versions",
  "mise.toml",
  "Cargo.toml",
  "Cargo.lock",
  "rust-toolchain",
  "rust-toolchain.toml",
  "pyproject.toml",
  ".python-version",
  "uv.lock",
  "poetry.lock",
  "requirements.txt",
  "go.mod",
  "go.sum",
] as const;

// fingerprintFiles decide when a cache goes stale, cacheRoots are what we clone, and requiredRoots
// are the ones that have to exist before the workspace counts as ready.
const PNPM: EcosystemDefinition = {
  id: "pnpm",
  label: "pnpm",
  fingerprintFiles: ["package.json", "pnpm-lock.yaml", ".nvmrc", ".node-version", ".tool-versions", "mise.toml"],
  cacheRoots: ["node_modules"],
  requiredRoots: ["node_modules"],
  seedFiles: [".env", ".env.local"],
};

const YARN: EcosystemDefinition = {
  id: "yarn",
  label: "Yarn",
  fingerprintFiles: ["package.json", "yarn.lock", ".nvmrc", ".node-version", ".yarnrc.yml"],
  cacheRoots: ["node_modules", ".yarn/cache", ".yarn/unplugged"],
  requiredRoots: ["node_modules"],
  seedFiles: [".env", ".env.local"],
};

const NPM: EcosystemDefinition = {
  id: "npm",
  label: "npm",
  fingerprintFiles: ["package.json", "package-lock.json", "npm-shrinkwrap.json", ".nvmrc", ".node-version"],
  cacheRoots: ["node_modules"],
  requiredRoots: ["node_modules"],
  seedFiles: [".env", ".env.local"],
};

const BUN: EcosystemDefinition = {
  id: "bun",
  label: "Bun",
  fingerprintFiles: ["package.json", "bun.lock", "bun.lockb"],
  cacheRoots: ["node_modules"],
  requiredRoots: ["node_modules"],
  seedFiles: [".env", ".env.local"],
};

// No requiredRoots: a missing .turbo just means a cold build, not a broken workspace.
const TURBO: EcosystemDefinition = {
  id: "turbo",
  label: "Turborepo",
  fingerprintFiles: ["turbo.json", "package.json"],
  cacheRoots: [".turbo"],
  requiredRoots: [],
  seedFiles: [],
};

const NEXT: EcosystemDefinition = {
  id: "next",
  label: "Next.js",
  fingerprintFiles: ["package.json", "next.config.js", "next.config.mjs", "next.config.ts"],
  cacheRoots: [".next/cache"],
  requiredRoots: [],
  seedFiles: [],
};

const RUST: EcosystemDefinition = {
  id: "rust",
  label: "Rust",
  fingerprintFiles: ["Cargo.toml", "Cargo.lock", "rust-toolchain", "rust-toolchain.toml"],
  cacheRoots: ["target"],
  requiredRoots: [],
  seedFiles: [".env", ".env.local"],
};

const PYTHON: EcosystemDefinition = {
  id: "python",
  label: "Python",
  fingerprintFiles: ["pyproject.toml", "uv.lock", "poetry.lock", "requirements.txt", ".python-version"],
  // Only .venv is required. The others are pure caches that rebuild themselves.
  cacheRoots: [".venv", ".pytest_cache", ".mypy_cache", ".ruff_cache"],
  requiredRoots: [".venv"],
  seedFiles: [".env", ".env.local"],
};

// Go caches live in GOMODCACHE, outside the repo, so there's nothing here worth cloning.
const GO: EcosystemDefinition = {
  id: "go",
  label: "Go",
  fingerprintFiles: ["go.mod", "go.sum"],
  cacheRoots: [],
  requiredRoots: [],
  seedFiles: [".env", ".env.local"],
};

// Detected from the tree, not configured. Several can apply at once to one repo.
export function detectEcosystems(files: ReadonlyMap<string, Buffer>): readonly EcosystemDefinition[] {
  const result: EcosystemDefinition[] = [];
  const packageJson = files.get("package.json")?.toString("utf8") ?? "";

  // Node package managers are mutually exclusive, so first match wins and npm is the fallback.
  if (files.has("pnpm-lock.yaml") || packageJson.includes('"packageManager": "pnpm')) result.push(PNPM);
  else if (files.has("yarn.lock") || packageJson.includes('"packageManager": "yarn')) result.push(YARN);
  else if (files.has("bun.lock") || files.has("bun.lockb") || packageJson.includes('"packageManager": "bun')) result.push(BUN);
  else if (files.has("package-lock.json") || files.has("npm-shrinkwrap.json") || files.has("package.json")) result.push(NPM);

  // These stack on top of whichever package manager was picked above.
  if (files.has("turbo.json") || packageJson.includes('"turbo"')) result.push(TURBO);
  if (["next.config.js", "next.config.mjs", "next.config.ts"].some((file) => files.has(file)) || packageJson.includes('"next"')) result.push(NEXT);
  if (files.has("Cargo.toml") || files.has("Cargo.lock")) result.push(RUST);
  if (files.has("pyproject.toml") || files.has("uv.lock") || files.has("poetry.lock") || files.has("requirements.txt")) result.push(PYTHON);
  if (files.has("go.mod")) result.push(GO);

  return result;
}
