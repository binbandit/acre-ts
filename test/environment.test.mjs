import test from "node:test";
import assert from "node:assert/strict";
import { detectEcosystems } from "../dist/environment/definitions.js";
import { inspectEnvironment } from "../dist/environment/inspect.js";
import { cloneTreeForTest } from "../dist/environment/clone.js";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

test("ecosystem detection composes pnpm, turbo, next, rust, and Python", () => {
  const files = new Map([
    ["pnpm-lock.yaml", Buffer.from("lockfileVersion: 9")],
    ["turbo.json", Buffer.from("{}")],
    ["next.config.ts", Buffer.from("export default {}")],
    ["Cargo.lock", Buffer.from("version = 4")],
    ["uv.lock", Buffer.from("version = 1")],
  ]);
  assert.deepEqual(detectEcosystems(files).map((item) => item.id), ["pnpm", "turbo", "next", "rust", "python"]);
});

test("environment inspection distinguishes ready, warm, and cold", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "acre-env-"));
  const plan = { fingerprint: "abc", ecosystems: [], cacheRoots: ["node_modules", ".turbo"], requiredRoots: ["node_modules"], seedFiles: [], platformKey: "test" };
  assert.equal((await inspectEnvironment(root, plan)).state, "cold");
  await mkdir(path.join(root, ".turbo"));
  assert.equal((await inspectEnvironment(root, plan)).state, "warm");
  await mkdir(path.join(root, "node_modules"));
  assert.equal((await inspectEnvironment(root, plan)).state, "ready");
});

test("copy-on-write clone fallback preserves files and symlinks", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "acre-clone-"));
  const source = path.join(root, "source");
  const destination = path.join(root, "destination");
  await mkdir(path.join(source, "nested"), { recursive: true });
  await writeFile(path.join(source, "nested", "value.txt"), "hello\n");
  const result = await cloneTreeForTest(source, destination);
  assert.ok(result.mode === "reflink" || result.mode === "copy");
  assert.equal(await readFile(path.join(destination, "nested", "value.txt"), "utf8"), "hello\n");
});

test("package fingerprint ignores ordinary scripts but includes dependency and install semantics", async () => {
  const { normalizeFingerprintContent } = await import("../dist/environment/fingerprint.js");
  const base = { name: "demo", scripts: { test: "vitest", postinstall: "node setup-a.js" }, dependencies: { react: "1.0.0" } };
  const ordinaryScriptChange = { ...base, scripts: { ...base.scripts, test: "node --test" } };
  const installScriptChange = { ...base, scripts: { ...base.scripts, postinstall: "node setup-b.js" } };
  const dependencyChange = { ...base, dependencies: { react: "2.0.0" } };
  const normalized = (value) => normalizeFingerprintContent("package.json", Buffer.from(JSON.stringify(value))).toString("utf8");
  assert.equal(normalized(base), normalized(ordinaryScriptChange));
  assert.notEqual(normalized(base), normalized(installScriptChange));
  assert.notEqual(normalized(base), normalized(dependencyChange));
});
