import test from "node:test";
import assert from "node:assert/strict";
import { parseWorktreePorcelain } from "../dist/git/worktrees.js";
import { parseRefs } from "../dist/git/refs.js";
import { parseStatus } from "../dist/git/status.js";

const oid = "0123456789012345678901234567890123456789";

test("worktree porcelain parser preserves spaces and safety flags", () => {
  const input = Buffer.from([
    "worktree /tmp/repo with space", `HEAD ${oid}`, "branch refs/heads/main", "",
    "worktree /tmp/feature", `HEAD ${oid}`, "detached", "locked editor owns it", "prunable stale metadata", "",
  ].join("\0"));
  const rows = parseWorktreePorcelain(input);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].path, "/tmp/repo with space");
  assert.equal(rows[0].branch, "main");
  assert.equal(rows[0].isMain, true);
  assert.equal(rows[1].detached, true);
  assert.equal(rows[1].locked, true);
  assert.equal(rows[1].lockReason, "editor owns it");
  assert.equal(rows[1].prunable, true);
});

test("reference parser distinguishes local and remote names", () => {
  const input = Buffer.from([
    "refs/heads/feature/refunds", oid, "refs/remotes/origin/feature/refunds",
    "refs/remotes/origin/feature/refunds", oid, "",
    "refs/remotes/origin/HEAD", oid, "",
    "",
  ].join("\0"));
  const rows = parseRefs(input);
  assert.deepEqual(rows.map((row) => [row.kind, row.remote, row.shortName]), [
    ["local", undefined, "feature/refunds"],
    ["remote", "origin", "feature/refunds"],
  ]);
  assert.equal(rows[0].upstream, "origin/feature/refunds");
});

test("status parser retains staged, unstaged, untracked, and rename state", () => {
  const ordinary = `1 MM N... 100644 100644 100644 ${oid} ${oid} src/file.ts`;
  const rename = `2 R. N... 100644 100644 100644 ${oid} ${oid} R100 src/new.ts`;
  const input = Buffer.from([ordinary, rename, "src/old.ts", "? notes.txt", ""].join("\0"));
  const status = parseStatus(input);
  assert.equal(status.staged, 2);
  assert.equal(status.modified, 1);
  assert.equal(status.untracked, 1);
  assert.equal(status.dirty, true);
  assert.equal(status.entries[1].originalPath, "src/old.ts");
});
