import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { createGitFixture } from "../helpers/fixture.js";

test("branch deletion remains separate and requires proof", async (t) => {
  const fixture = await createGitFixture();
  t.after(() => fixture.cleanup());

  const safe = fixture.runAcre(["new", "safe-delete", "--stay", "--json"], fixture.repo);
  assert.equal(safe.status, 0, safe.stderr);
  const deleted = fixture.runAcre(["remove", "safe-delete", "--delete-branch", "--yes", "--json"], fixture.repo);
  assert.equal(deleted.status, 0, deleted.stderr);
  assert.equal((JSON.parse(deleted.stdout) as Record<string, unknown>).branch_action, "deleted");
  assert.equal(fixture.git(["branch", "--list", "safe-delete"], fixture.repo), "");

  const unique = fixture.runAcre(["new", "unique-delete", "--stay", "--json"], fixture.repo);
  const uniquePath = String((JSON.parse(unique.stdout) as Record<string, unknown>).path);
  await writeFile(path.join(uniquePath, "unique.txt"), "unique\n", "utf8");
  fixture.git(["add", "unique.txt"], uniquePath);
  fixture.git(["commit", "-m", "Unique commit"], uniquePath);

  const refused = fixture.runAcre(["remove", "unique-delete", "--delete-branch", "--yes", "--json"], fixture.repo);
  assert.equal(refused.status, 6);
  assert.equal((JSON.parse(refused.stderr) as { error: { code: string } }).error.code, "ACRE_BRANCH_DELETE_UNSAFE");

  const typed = fixture.runAcre(["remove", "unique-delete", "--discard-branch", "--yes", "--json"], fixture.repo);
  assert.equal(typed.status, 6);
  assert.equal((JSON.parse(typed.stderr) as { error: { code: string } }).error.code, "ACRE_JSON_CONFIRMATION_REQUIRED");
});

test("locked and ignored worktrees require narrow explicit overrides", async (t) => {
  const fixture = await createGitFixture();
  t.after(() => fixture.cleanup());

  await writeFile(path.join(fixture.repo, ".gitignore"), "cache/\n", "utf8");
  fixture.git(["add", ".gitignore"], fixture.repo);
  fixture.git(["commit", "-m", "Ignore cache"], fixture.repo);
  fixture.git(["push", "origin", "main"], fixture.repo);

  const created = fixture.runAcre(["new", "locked-topic", "--stay", "--json"], fixture.repo);
  assert.equal(created.status, 0, created.stderr);
  const worktreePath = String((JSON.parse(created.stdout) as Record<string, unknown>).path);
  await mkdir(path.join(worktreePath, "cache"), { recursive: true });
  await writeFile(path.join(worktreePath, "cache", "state.bin"), "cache\n", "utf8");
  fixture.git(["worktree", "lock", "--reason", "integration test", worktreePath], fixture.repo);

  const locked = fixture.runAcre(["remove", "locked-topic", "--yes", "--json"], fixture.repo);
  assert.equal(locked.status, 6);
  assert.equal((JSON.parse(locked.stderr) as { error: { code: string } }).error.code, "ACRE_WORKTREE_LOCKED");

  const needsYes = fixture.runAcre(["remove", "locked-topic", "--unlock", "--json"], fixture.repo);
  assert.equal(needsYes.status, 6);
  assert.equal((JSON.parse(needsYes.stderr) as { error: { code: string } }).error.code, "ACRE_CONFIRMATION_REQUIRED");

  const removed = fixture.runAcre(["remove", "locked-topic", "--unlock", "--yes", "--json"], fixture.repo);
  assert.equal(removed.status, 0, removed.stderr);
  assert.equal(existsSync(worktreePath), false);
});

test("stale registrations fail closed and doctor can prune them", async (t) => {
  const fixture = await createGitFixture();
  t.after(() => fixture.cleanup());
  const created = fixture.runAcre(["new", "stale-topic", "--stay", "--json"], fixture.repo);
  const worktreePath = String((JSON.parse(created.stdout) as Record<string, unknown>).path);
  await rm(worktreePath, { recursive: true, force: true });

  const go = fixture.runAcre(["go", "stale-topic", "--json"], fixture.repo);
  assert.equal(go.status, 7);
  assert.equal((JSON.parse(go.stderr) as { error: { code: string } }).error.code, "ACRE_WORKTREE_MISSING");

  const doctor = fixture.runAcre(["doctor", "--repair", "--yes", "--json"], fixture.repo);
  assert.equal(doctor.status, 0, doctor.stderr);
  const report = JSON.parse(doctor.stdout) as { completed: string[] };
  assert.ok(report.completed.some((item) => item.includes("Prune stale registrations")));

  const listing = fixture.git(["worktree", "list", "--porcelain"], fixture.repo);
  assert.doesNotMatch(listing, /stale-topic/);
});

test("unsupported global combinations fail before touching Git", async (t) => {
  const fixture = await createGitFixture();
  t.after(() => fixture.cleanup());

  const result = fixture.runAcre(["--all", "new", "topic", "--json"], fixture.repo);
  assert.equal(result.status, 2);
  const error = JSON.parse(result.stderr) as { error: { code: string } };
  assert.equal(error.error.code, "ACRE_UNSUPPORTED_COMBINATION");
  assert.equal(fixture.git(["branch", "--list", "topic"], fixture.repo), "");
});
