import test from "node:test";
import assert from "node:assert/strict";
import { branchSlug, isInside, parseHostedRemote } from "../../src/utils/paths.js";
test("branch slugs are deterministic and collision-safe", () => {
    assert.equal(branchSlug("feature/refunds"), "feature-refunds");
    assert.equal(branchSlug("feature/refunds", new Set(["feature-refunds"])), "feature-refunds--190b79");
    assert.equal(branchSlug("////"), "worktree");
});
test("repository containment does not confuse sibling prefixes", () => {
    assert.equal(isInside("/repo", "/repo/src"), true);
    assert.equal(isInside("/repo", "/repository"), false);
});
test("hosted remote parsing supports HTTPS and SCP syntax", () => {
    assert.deepEqual(parseHostedRemote("https://github.com/acme/platform.git"), {
        host: "github.com",
        owner: "acme",
        repo: "platform",
    });
    assert.deepEqual(parseHostedRemote("git@github.example.com:bank/web/platform.git"), {
        host: "github.example.com",
        owner: "bank/web",
        repo: "platform",
    });
});
//# sourceMappingURL=paths.test.js.map