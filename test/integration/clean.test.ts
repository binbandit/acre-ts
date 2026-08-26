import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { existsSync } from "node:fs";
import { createGitFixture } from "../helpers/fixture.js";

test("clean removes only worktrees whose branch tips are proven contained", async (t) => {
  const fixture = await createGitFixture();
  t.after(() => fixture.cleanup());

  const safe = fixture.runAcre(["new", "safe-topic", "--stay", "--json"], fixture.repo);
  assert.equal(safe.status, 0, safe.stderr);
  const safePath = String((JSON.parse(safe.stdout) as Record<string, unknown>).path);

  const unique = fixture.runAcre(["new", "unique-topic", "--stay", "--json"], fixture.repo);
  assert.equal(unique.status, 0, unique.stderr);
  const uniquePath = String((JSON.parse(unique.stdout) as Record<string, unknown>).path);
  await import("node:fs/promises").then(({ writeFile }) => writeFile(path.join(uniquePath, "unique.txt"), "unique\n"));
  fixture.git(["add", "unique.txt"], uniquePath);
  fixture.git(["commit", "-m", "Unique work"], uniquePath);

  const plan = fixture.runAcre(["clean", "--dry-run", "--json"], fixture.repo);
  assert.equal(plan.status, 0, plan.stderr);
  const planJson = JSON.parse(plan.stdout) as { candidates: Array<{ branch: string }>; skipped: Array<{ branch: string }> };
  assert.deepEqual(planJson.candidates.map((candidate) => candidate.branch), ["safe-topic"]);
  assert.ok(planJson.skipped.some((candidate) => candidate.branch === "unique-topic"));

  const cleaned = fixture.runAcre(["clean", "--yes", "--json"], fixture.repo);
  assert.equal(cleaned.status, 0, cleaned.stderr);
  const cleanedJson = JSON.parse(cleaned.stdout) as { removed: Array<{ branch: string }> };
  assert.ok(cleanedJson.removed.some((item) => item.branch === "safe-topic"));
  assert.equal(existsSync(safePath), false);
  assert.equal(existsSync(uniquePath), true);
  const safeRef = fixture.git(["branch", "--list", "safe-topic"], fixture.repo);
  assert.equal(safeRef, "");
});
