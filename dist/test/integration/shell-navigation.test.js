import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { acreExecutable, createGitFixture } from "../helpers/fixture.js";
test("shell navigation preserves relative directories and acre back is per shell", { skip: process.platform === "win32" }, async (t) => {
    const fixture = await createGitFixture();
    t.after(() => fixture.cleanup());
    const created = fixture.runAcre(["new", "feature/navigation", "--stay", "--json"], fixture.repo);
    assert.equal(created.status, 0, created.stderr);
    const worktreePath = String(JSON.parse(created.stdout).path);
    const deep = path.join(fixture.repo, "src", "deep");
    const targetDeep = path.join(worktreePath, "src", "deep");
    const script = path.join(fixture.root, "navigate.sh");
    await writeFile(script, [
        "set -euo pipefail",
        `export ACRE_EXECUTABLE=${quote(acreExecutable)}`,
        `source <(${quote(acreExecutable)} shell init bash)`,
        `cd ${quote(deep)}`,
        "acre go feature/navigation --plain >/dev/null",
        "printf 'first=%s\\n' \"$PWD\"",
        "acre back --plain >/dev/null",
        "printf 'second=%s\\n' \"$PWD\"",
    ].join("\n"), "utf8");
    const result = spawnSync("bash", [script], { env: fixture.env, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, `first=${targetDeep}\nsecond=${deep}\n`);
});
test("removing the current worktree uses the two-phase shell handoff", { skip: process.platform === "win32" }, async (t) => {
    const fixture = await createGitFixture();
    t.after(() => fixture.cleanup());
    const created = fixture.runAcre(["new", "feature/remove-current", "--stay", "--json"], fixture.repo);
    assert.equal(created.status, 0, created.stderr);
    const worktreePath = String(JSON.parse(created.stdout).path);
    const targetDeep = path.join(worktreePath, "src", "deep");
    const mainDeep = path.join(fixture.repo, "src", "deep");
    const script = path.join(fixture.root, "remove-current.sh");
    await writeFile(script, [
        "set -euo pipefail",
        `export ACRE_EXECUTABLE=${quote(acreExecutable)}`,
        `source <(${quote(acreExecutable)} shell init bash)`,
        `cd ${quote(targetDeep)}`,
        "acre remove . --yes --plain >/tmp/acre-remove-current.out",
        "printf 'after=%s\\n' \"$PWD\"",
    ].join("\n"), "utf8");
    const result = spawnSync("bash", [script], { env: fixture.env, encoding: "utf8" });
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
    assert.equal(result.stdout, `after=${mainDeep}\n`);
    assert.equal(existsSync(worktreePath), false);
    assert.match(await import("node:fs/promises").then(({ readFile }) => readFile("/tmp/acre-remove-current.out", "utf8")), /Removed/);
});
function quote(value) {
    return `'${value.replaceAll("'", `'\\''`)}'`;
}
//# sourceMappingURL=shell-navigation.test.js.map