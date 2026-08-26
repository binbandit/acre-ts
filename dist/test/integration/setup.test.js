import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { readFile, writeFile } from "node:fs/promises";
import { createGitFixture } from "../helpers/fixture.js";
test("setup safely installs one managed shell block and is idempotent", async (t) => {
    const fixture = await createGitFixture();
    t.after(() => fixture.cleanup());
    const bashrc = path.join(fixture.home, ".bashrc");
    await writeFile(bashrc, "# existing configuration\n", "utf8");
    const first = fixture.runAcre(["setup", "--shell", "bash", "--yes", "--json"], fixture.home);
    assert.equal(first.status, 0, first.stderr);
    const firstJson = JSON.parse(first.stdout);
    assert.equal(firstJson.installed, true);
    assert.equal(firstJson.action, "installed");
    assert.equal(firstJson.shell, "bash");
    const contents = await readFile(bashrc, "utf8");
    assert.match(contents, /# existing configuration/);
    assert.equal((contents.match(/# >>> acre >>>/g) ?? []).length, 1);
    assert.match(contents, /eval "\$\(acre shell init bash\)"/);
    const second = fixture.runAcre(["setup", "--shell", "bash", "--yes", "--json"], fixture.home);
    assert.equal(second.status, 0, second.stderr);
    assert.equal(JSON.parse(second.stdout).already_installed, true);
    const after = await readFile(bashrc, "utf8");
    assert.equal((after.match(/# >>> acre >>>/g) ?? []).length, 1);
});
//# sourceMappingURL=setup.test.js.map