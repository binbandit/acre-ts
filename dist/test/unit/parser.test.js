import test from "node:test";
import assert from "node:assert/strict";
import { parseArgv } from "../../src/core/parser.js";
import { AcreError } from "../../src/core/errors.js";
test("parses the overview and global options", () => {
    assert.deepEqual(parseArgv([]), {
        global: { all: false, json: false, noColor: false, plain: false },
        command: { name: "overview" },
    });
    assert.deepEqual(parseArgv(["--all", "--json"]), {
        global: { all: true, json: true, noColor: false, plain: false },
        command: { name: "overview" },
    });
});
test("parses every new variant without hidden inference", () => {
    assert.deepEqual(parseArgv(["new", "feature/refunds", "--from", ".", "--fresh", "--stay", "--path", "/tmp/refunds"]), {
        global: { directory: undefined, all: false, json: false, noColor: false, plain: false },
        command: {
            name: "new",
            options: {
                branch: "feature/refunds",
                from: ".",
                path: "/tmp/refunds",
                fresh: true,
                stay: true,
            },
        },
    });
    const json = parseArgv(["new", "feature/refunds", "--json"]);
    assert.equal(json.command.name, "new");
    if (json.command.name === "new")
        assert.equal(json.command.options.stay, true);
});
test("requires an argv separator for acre in", () => {
    assert.throws(() => parseArgv(["in", "main", "git", "status"]), (error) => error instanceof AcreError && error.code === "ACRE_PROGRAM_REQUIRED");
    const parsed = parseArgv(["in", "main", "--", "git", "status", "--short"]);
    assert.equal(parsed.command.name, "in");
    if (parsed.command.name === "in")
        assert.deepEqual(parsed.command.options.argv, ["git", "status", "--short"]);
});
test("rejects conflicting branch deletion options", () => {
    assert.throws(() => parseArgv(["remove", "topic", "--delete-branch", "--discard-branch"]), (error) => error instanceof AcreError && error.code === "ACRE_CONFLICTING_OPTIONS");
});
test("allows machine-approved doctor repair", () => {
    const parsed = parseArgv(["doctor", "--repair", "--yes", "--json"]);
    assert.equal(parsed.command.name, "doctor");
    assert.equal(parsed.global.json, true);
    if (parsed.command.name === "doctor")
        assert.deepEqual(parsed.command.options, { repair: true, yes: true });
});
//# sourceMappingURL=parser.test.js.map