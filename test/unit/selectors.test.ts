import test from "node:test";
import assert from "node:assert/strict";
import type { Repository, WorktreeRecord } from "../../src/core/types.js";
import { resolveSelector } from "../../src/git/worktrees.js";

const mainWorktree: WorktreeRecord = {
  path: "/work/acme",
  head: "a".repeat(40),
  branchRef: "refs/heads/main",
  branch: "main",
  detached: false,
  bare: false,
  locked: false,
  prunable: false,
  isMain: true,
  health: "healthy",
};

const repository: Repository = {
  effectiveDirectory: mainWorktree.path,
  topLevel: mainWorktree.path,
  gitDir: "/work/acme/.git",
  commonDir: "/work/acme/.git",
  isBare: false,
  id: "acme-id",
  name: "acme",
  currentWorktree: mainWorktree,
  worktrees: [mainWorktree],
};

test("global selectors use a repository prefix only when that repository exists", async () => {
  const scoped = await resolveSelector([repository], "acme:main", true);
  assert.equal(scoped.matches.length, 1);
  assert.equal(scoped.matches[0]?.repository.name, "acme");

  const unknown = await resolveSelector([repository], "unknown:main", true);
  assert.equal(unknown.matches.length, 0);
});

test("Windows absolute paths are not mistaken for repository prefixes", async () => {
  const result = await resolveSelector([repository], "C:\\work\\acme", true);
  assert.equal(result.matches.length, 0);
});
