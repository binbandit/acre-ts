import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { generateCompletion, generateShellInit } from "../../src/shell/generator.js";
test("all shell integrations use the versioned directive protocol", () => {
    for (const shell of ["bash", "zsh", "fish", "powershell"]) {
        const script = generateShellInit(shell);
        assert.match(script, /acre-directive-v1/);
        assert.match(script, /resume-after-cd/);
        assert.doesNotMatch(script, /git (?:pull|push|reset|stash)/);
        assert.ok(generateCompletion(shell).length > 20);
    }
});
test("generated Bash integration is syntactically valid", { skip: process.platform === "win32" }, () => {
    const result = spawnSync("bash", ["-n"], { input: generateShellInit("bash"), encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
});
//# sourceMappingURL=shell.test.js.map