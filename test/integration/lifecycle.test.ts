import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { writeFile, mkdir } from "node:fs/promises";
import { createGitFixture } from "../helpers/fixture.js";

test("complete human and JSON worktree lifecycle", async (t) => {
  const fixture = await createGitFixture();
  t.after(() => fixture.cleanup());
  const deep = path.join(fixture.repo, "src", "deep");

  const initial = fixture.runAcre(["--plain"], deep);
  assert.equal(initial.status, 0, initial.stderr);
  assert.match(initial.stdout, /repo/);
  assert.match(initial.stdout, /origin\/main/);
  assert.match(initial.stdout, /here\s+main/);

  const created = fixture.runAcre(["new", "feature/refunds", "--stay", "--json"], deep);
  assert.equal(created.status, 0, created.stderr);
  const creation = JSON.parse(created.stdout) as Record<string, unknown>;
  assert.equal(creation.ok, true);
  assert.equal(creation.branch, "feature/refunds");
  assert.equal((creation.base as Record<string, unknown>).name, "origin/main");
  assert.equal(creation.navigated, false);
  const worktreePath = String(creation.path);

  const pathResult = fixture.runAcre(["path", "feature/refunds"], fixture.repo);
  assert.equal(pathResult.status, 0, pathResult.stderr);
  assert.equal(pathResult.stdout.trim(), worktreePath);
  assert.equal(pathResult.stderr, "");

  const show = fixture.runAcre(["show", "feature/refunds", "--plain"], fixture.repo);
  assert.equal(show.status, 0, show.stderr);
  assert.match(show.stdout, /feature\/refunds/);
  assert.match(show.stdout, /Base\s+origin\/main/);
  assert.match(show.stdout, /not published/);

  const inside = fixture.runAcre(["in", "feature/refunds", "--", "git", "branch", "--show-current"], fixture.repo);
  assert.equal(inside.status, 0, inside.stderr);
  assert.equal(inside.stdout.trim(), "feature/refunds");

  const noShell = fixture.runAcre(["go", "feature/refunds", "--plain"], deep);
  assert.equal(noShell.status, 0, noShell.stderr);
  assert.match(noShell.stdout, /Acre cannot move this shell/);
  assert.match(noShell.stdout, /cd /);
  assert.match(noShell.stdout, /feature-refunds\/src\/deep/);

  await writeFile(path.join(worktreePath, "src", "deep", "file.txt"), "changed\n", "utf8");
  const refused = fixture.runAcre(["remove", "feature/refunds", "--yes", "--json"], fixture.repo);
  assert.equal(refused.status, 6);
  const refusedError = JSON.parse(refused.stderr) as { error: { code: string } };
  assert.equal(refusedError.error.code, "ACRE_DIRTY_WORKTREE");

  fixture.git(["checkout", "--", "src/deep/file.txt"], worktreePath);
  const dryRun = fixture.runAcre(["remove", "feature/refunds", "--dry-run", "--json"], fixture.repo);
  assert.equal(dryRun.status, 0, dryRun.stderr);
  const plan = JSON.parse(dryRun.stdout) as Record<string, unknown>;
  assert.equal(plan.dry_run, true);
  assert.equal((plan.branch_action as Record<string, unknown>).action, "keep");

  const removed = fixture.runAcre(["remove", "feature/refunds", "--yes", "--json"], fixture.repo);
  assert.equal(removed.status, 0, removed.stderr);
  assert.equal((JSON.parse(removed.stdout) as Record<string, unknown>).branch_action, "kept");
  assert.equal(fixture.git(["show-ref", "--verify", "refs/heads/feature/refunds"], fixture.repo).length > 0, true);

  const reopened = fixture.runAcre(["new", "feature/refunds", "--stay", "--json"], fixture.repo);
  assert.equal(reopened.status, 0, reopened.stderr);
  assert.equal((JSON.parse(reopened.stdout) as Record<string, unknown>).mode, "opened");

  await mkdir(path.join(fixture.root, "external"), { recursive: true });
  await import("node:fs/promises").then(({ rmdir }) => rmdir(path.join(fixture.root, "external")));
  fixture.git(["worktree", "add", "-b", "external", path.join(fixture.root, "external"), "main"], fixture.repo);
  const overview = fixture.runAcre(["--plain"], fixture.repo);
  assert.equal(overview.status, 0, overview.stderr);
  assert.match(overview.stdout, /external/);
});
