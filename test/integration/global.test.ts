import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import { createGitFixture, runChecked } from "../helpers/fixture.js";

test("global scope indexes repositories and resolves explicit repository selectors", async (t) => {
  const fixture = await createGitFixture("alpha");
  t.after(() => fixture.cleanup());

  const remote = path.join(fixture.root, "beta-remote.git");
  const beta = path.join(fixture.root, "beta");
  runChecked("git", ["init", "--bare", "--initial-branch=main", remote], fixture.root, fixture.env);
  runChecked("git", ["init", "--initial-branch=main", beta], fixture.root, fixture.env);
  runChecked("git", ["config", "user.email", "acre-tests@example.com"], beta, fixture.env);
  runChecked("git", ["config", "user.name", "Acre Tests"], beta, fixture.env);
  await mkdir(path.join(beta, "src"), { recursive: true });
  await writeFile(path.join(beta, "README.md"), "# Beta\n", "utf8");
  runChecked("git", ["add", "."], beta, fixture.env);
  runChecked("git", ["commit", "-m", "Initial commit"], beta, fixture.env);
  runChecked("git", ["remote", "add", "origin", remote], beta, fixture.env);
  runChecked("git", ["push", "-u", "origin", "main"], beta, fixture.env);

  assert.equal(fixture.runAcre(["--json"], fixture.repo).status, 0);
  assert.equal(fixture.runAcre(["--json"], beta).status, 0);

  const globalOverview = fixture.runAcre(["--all", "--json"], fixture.home);
  assert.equal(globalOverview.status, 0, globalOverview.stderr);
  const repositories = (JSON.parse(globalOverview.stdout) as { repositories: Array<{ name: string }> }).repositories;
  assert.deepEqual(repositories.map((repository) => repository.name).sort(), ["alpha", "beta"]);

  const betaPath = fixture.runAcre(["path", "--all", "beta:main"], fixture.home);
  assert.equal(betaPath.status, 0, betaPath.stderr);
  assert.equal(betaPath.stdout.trim(), beta);

  const ambiguous = fixture.runAcre(["path", "--all", "main", "--json"], fixture.home);
  assert.equal(ambiguous.status, 5);
  const error = JSON.parse(ambiguous.stderr) as { error: { code: string } };
  assert.equal(error.error.code, "ACRE_WORKTREE_AMBIGUOUS");
});
