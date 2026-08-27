import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { access, readFile } from "node:fs/promises";
import { acreJson, fixture, git, readState } from "./helpers.mjs";

test("warm, create, return, and reopen reuse a ready environment", async () => {
  const fx = await fixture("lifecycle");
  const options = { cwd: fx.repo, env: fx.env };
  const warm = acreJson(["system", "warm", "--slots", "1"], options).value;
  assert.equal(warm.created, 1);

  const created = acreJson(["new", "feature/refunds", "--stay"], options).value;
  assert.equal(created.ok, true);
  assert.equal(created.action, "materialized");
  assert.equal(created.navigated, false);
  assert.equal(created.branch, "feature/refunds");
  assert.equal(created.base_ref, "origin/main");
  assert.equal(created.workspace_path, created.path);
  assert.equal(created.environment.state, "ready");
  await access(path.join(created.path, "node_modules", "demo", "index.js"));
  assert.equal(await readFile(path.join(created.path, ".env.local"), "utf8"), "TOKEN=trusted-only\n");
  assert.equal(git(["branch", "--show-current"], created.path).stdout.trim(), "feature/refunds");

  const done = acreJson(["done", "feature/refunds"], options).value;
  assert.equal(done.pooled, true);
  assert.equal(done.external, false);

  const acquired = acreJson(["acquire", "feature/refunds", "--holder", "test:lifecycle"], options).value;
  assert.equal(acquired.reused, true);
  assert.equal(acquired.environment.state, "ready");
  assert.equal(git(["branch", "--show-current"], acquired.path).stdout.trim(), "feature/refunds");

  const released = acreJson(["release", "--lease-id", acquired.lease_id], options).value;
  assert.equal(released.pooled, true);
  const state = await readState(fx.acreRoot);
  assert.equal(state.workspaces.length, 0);
  assert.ok(state.slots.some((slot) => slot.environment?.state === "ready"));
});

test("a dependency fingerprint change does not inherit an incompatible node_modules", async () => {
  const fx = await fixture("fingerprints");
  const options = { cwd: fx.repo, env: fx.env };
  git(["switch", "-c", "feature/new-lock"], fx.repo);
  await import("node:fs/promises").then(({ writeFile }) => writeFile(path.join(fx.repo, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\nsettings:\n  autoInstallPeers: false\n"));
  git(["add", "pnpm-lock.yaml"], fx.repo);
  git(["commit", "-m", "change dependency generation"], fx.repo);
  git(["switch", "main"], fx.repo);

  const result = acreJson(["acquire", "feature/new-lock", "--holder", "test:fingerprint"], options).value;
  assert.equal(result.environment.state, "cold");
  await assert.rejects(access(path.join(result.path, "node_modules")));
  await acreJson(["release", "--lease-id", result.lease_id, "--keep-active"], options);
});

test("releasing the final machine lease retains dirty work and returns the full assessment", async () => {
  const fx = await fixture("release-assessment");
  const options = { cwd: fx.repo, env: fx.env };
  const acquired = acreJson(["acquire", "feature/dirty-machine", "--new", "--holder", "agent:test"], options).value;
  await import("node:fs/promises").then(({ writeFile }) => writeFile(path.join(acquired.path, "agent-output.txt"), "important\n"));
  const released = acreJson(["release", "--lease-id", acquired.lease_id], options).value;
  assert.equal(released.retained, true);
  assert.equal(released.pooled, false);
  assert.equal(released.assessment.status.untracked, 1);
  await access(acquired.path);
});

test("separate machine acquisitions receive separate lease identities", async () => {
  const fx = await fixture("lease-identities");
  const options = { cwd: fx.repo, env: fx.env };
  const first = acreJson(["acquire", "main", "--holder", "automation:shared"], options).value;
  const second = acreJson(["acquire", "main", "--holder", "automation:shared"], options).value;
  assert.notEqual(first.lease_id, second.lease_id);
  await acreJson(["release", "--lease-id", first.lease_id, "--keep-active"], options);
  await acreJson(["release", "--lease-id", second.lease_id, "--keep-active"], options);
});

test("branch-derived active paths remain stable across slug collisions and pool returns", async () => {
  const fx = await fixture("stable-paths");
  const options = { cwd: fx.repo, env: fx.env };
  const first = acreJson(["new", "feature/a/b", "--stay"], options).value;
  acreJson(["done", "feature/a/b"], options);
  const second = acreJson(["new", "feature/a-b", "--stay"], options).value;
  assert.notEqual(first.path, second.path);
  acreJson(["done", "feature/a-b"], options);
  const firstAgain = acreJson(["feature/a/b"], options).value;
  const secondAgain = acreJson(["feature/a-b"], options).value;
  assert.equal(firstAgain.path, first.path);
  assert.equal(secondAgain.path, second.path);
});
