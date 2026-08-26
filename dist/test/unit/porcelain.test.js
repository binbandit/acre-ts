import test from "node:test";
import assert from "node:assert/strict";
import { parseStatusPorcelain, parseWorktreePorcelain } from "../../src/git/porcelain.js";
test("parses NUL-delimited worktree porcelain including safety flags", () => {
    const records = parseWorktreePorcelain(Buffer.from([
        "worktree /repo", "HEAD aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "branch refs/heads/main",
        "worktree /repo-topic", "HEAD bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", "branch refs/heads/topic", "locked agent running",
        "worktree /missing", "HEAD cccccccccccccccccccccccccccccccccccccccc", "detached", "prunable gitdir file points to non-existent location",
        "",
    ].join("\0")));
    assert.equal(records.length, 3);
    assert.equal(records[0]?.isMain, true);
    assert.equal(records[1]?.branch, "topic");
    assert.equal(records[1]?.locked, true);
    assert.equal(records[1]?.lockReason, "agent running");
    assert.equal(records[2]?.detached, true);
    assert.equal(records[2]?.prunable, true);
});
test("parses status counts, conflicts, untracked files, and rename source", () => {
    const status = parseStatusPorcelain(Buffer.from([
        "M  staged.ts",
        " M modified.ts",
        "?? new.ts",
        "UU conflict.ts",
        "R  renamed.ts",
        "old.ts",
        "",
    ].join("\0")));
    assert.equal(status.staged, 3);
    assert.equal(status.modified, 2);
    assert.equal(status.untracked, 1);
    assert.equal(status.conflicted, 1);
    assert.equal(status.isDirty, true);
    assert.equal(status.entries.at(-1)?.originalPath, "old.ts");
});
//# sourceMappingURL=porcelain.test.js.map