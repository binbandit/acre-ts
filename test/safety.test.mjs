import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { access, writeFile, rm } from "node:fs/promises";
import { acre, acreJson, fixture, git, readState } from "./helpers.mjs";

test("dirty work and new unknown ignored files are retained without mutation", async () => {
  const fx = await fixture("safety");
  const options = { cwd: fx.repo, env: fx.env };
  const created = acreJson(["new", "feature/safety", "--stay"], options).value;
  await writeFile(path.join(created.path, "tracked.txt"), "untracked work\n");
  const dirty = acre(["--json", "done", "feature/safety"], options);
  assert.equal(dirty.status, 6);
  assert.equal(JSON.parse(dirty.stdout).retained, true);
  await access(created.path);

  await rm(path.join(created.path, "tracked.txt"));
  await writeFile(path.join(created.path, "local.db"), "ignored but unique\n");
  const ignored = acre(["--json", "done", "feature/safety"], options);
  assert.equal(ignored.status, 6);
  const payload = JSON.parse(ignored.stdout);
  assert.deepEqual(payload.assessment.newIgnored, ["local.db"]);
  await access(created.path);
});

test("Acre never claims or removes an external worktree", async () => {
  const fx = await fixture("external");
  const external = path.join(fx.root, "external-worktree");
  git(["worktree", "add", "-b", "feature/external", external, "main"], fx.repo);
  const opened = acreJson(["feature/external"], { cwd: fx.repo, env: fx.env }).value;
  assert.equal(opened.ownership, "external");
  const done = acreJson(["done", "feature/external"], { cwd: fx.repo, env: fx.env }).value;
  assert.equal(done.external, true);
  await access(external);
  assert.equal(git(["branch", "--show-current"], external).stdout.trim(), "feature/external");
});

test("the primary worktree is explicitly non-disposable", async () => {
  const fx = await fixture("primary");
  const result = acre(["--json", "done"], { cwd: fx.repo, env: fx.env });
  assert.equal(result.status, 6);
  assert.equal(JSON.parse(result.stdout).error.code, "ACRE_PRIMARY_WORKTREE");
});


test("modified seeded local files are never erased during return", async () => {
  const fx = await fixture("seed-safety");
  const options = { cwd: fx.repo, env: fx.env };
  const created = acreJson(["new", "feature/local-config", "--stay"], options).value;
  await writeFile(path.join(created.path, ".env.local"), "TOKEN=changed-in-workspace\n");
  const result = acre(["--json", "done", "feature/local-config"], options);
  assert.equal(result.status, 6);
  const payload = JSON.parse(result.stdout);
  assert.deepEqual(payload.assessment.changedSeedFiles, [".env.local"]);
  assert.equal(await import("node:fs/promises").then(({ readFile }) => readFile(path.join(created.path, ".env.local"), "utf8")), "TOKEN=changed-in-workspace\n");
});

test("deleting a seeded local file is treated as a local change", async () => {
  const fx = await fixture("seed-delete");
  const options = { cwd: fx.repo, env: fx.env };
  const created = acreJson(["new", "feature/delete-local-config", "--stay"], options).value;
  await rm(path.join(created.path, ".env.local"));
  const result = acre(["--json", "done", "feature/delete-local-config"], options);
  assert.equal(result.status, 6);
  assert.deepEqual(JSON.parse(result.stdout).assessment.changedSeedFiles, [".env.local"]);
});

test("tracked files that share a seed-file name are never scrubbed from pool slots", async () => {
  const fx = await fixture("tracked-seed-name");
  const options = { cwd: fx.repo, env: fx.env };
  await writeFile(path.join(fx.repo, ".env"), "TRACKED=yes\n");
  git(["add", ".env"], fx.repo);
  git(["commit", "-m", "track env fixture"], fx.repo);
  git(["push", "origin", "main"], fx.repo);

  const created = acreJson(["new", "feature/tracked-env", "--stay"], options).value;
  assert.equal(await import("node:fs/promises").then(({ readFile }) => readFile(path.join(created.path, ".env"), "utf8")), "TRACKED=yes\n");
  const done = acreJson(["done", "feature/tracked-env"], options).value;
  assert.equal(done.pooled, true);
  const reopened = acreJson(["feature/tracked-env"], options).value;
  assert.equal(await import("node:fs/promises").then(({ readFile }) => readFile(path.join(reopened.path, ".env"), "utf8")), "TRACKED=yes\n");
});
