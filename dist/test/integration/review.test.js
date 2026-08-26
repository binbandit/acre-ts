import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import { createGitFixture, makeExecutable } from "../helpers/fixture.js";
test("review creates and reuses a detached PR worktree through the provider boundary", { skip: process.platform === "win32" }, async (t) => {
    const fixture = await createGitFixture();
    t.after(() => fixture.cleanup());
    fixture.git(["checkout", "-b", "pr-head"], fixture.repo);
    await writeFile(path.join(fixture.repo, "pr.txt"), "pull request\n", "utf8");
    fixture.git(["add", "pr.txt"], fixture.repo);
    fixture.git(["commit", "-m", "PR change"], fixture.repo);
    const oid = fixture.git(["rev-parse", "HEAD"], fixture.repo);
    fixture.git(["checkout", "main"], fixture.repo);
    const bin = path.join(fixture.root, "bin");
    await mkdir(bin, { recursive: true });
    const metadataFile = path.join(fixture.root, "pr.json");
    await writeFile(metadataFile, JSON.stringify({
        number: 42,
        title: "Fix checkout race",
        author: { login: "alex" },
        state: "OPEN",
        baseRefName: "main",
        headRefName: "pr-head",
        headRefOid: oid,
        url: "https://github.example/acme/repo/pull/42",
        headRepository: { nameWithOwner: "acme/repo" },
    }), "utf8");
    const gh = path.join(bin, "gh");
    await makeExecutable(gh, [
        "#!/usr/bin/env bash",
        "set -euo pipefail",
        'case "${1:-}" in',
        "  --version)",
        "    echo 'gh version 99.0.0 (fake)'",
        "    ;;",
        "  auth)",
        "    exit 0",
        "    ;;",
        "  pr)",
        '    case "${2:-}" in',
        "      view)",
        '        cat "$ACRE_FAKE_PR_JSON"',
        "        ;;",
        "      checkout)",
        "        destination=''",
        "        while (($#)); do",
        '          if [[ "$1" == "--worktree" ]]; then destination="$2"; shift 2; continue; fi',
        "          shift",
        "        done",
        '        git worktree add --detach "$destination" "$ACRE_FAKE_PR_OID" >/dev/null',
        "        ;;",
        "      *) exit 2 ;;",
        "    esac",
        "    ;;",
        "  *) exit 2 ;;",
        "esac",
        "",
    ].join("\n"));
    const providerEnv = {
        PATH: `${bin}${path.delimiter}${fixture.env.PATH ?? ""}`,
        ACRE_FAKE_PR_OID: oid,
        ACRE_FAKE_PR_JSON: metadataFile,
    };
    const created = fixture.runAcre(["review", "42", "--stay", "--json"], fixture.repo, providerEnv);
    assert.equal(created.status, 0, `${created.stdout}\n${created.stderr}`);
    const result = JSON.parse(created.stdout);
    assert.equal(result.mode, "created");
    assert.equal(result.review.number, 42);
    assert.equal(result.head, oid);
    const reused = fixture.runAcre(["review", "42", "--stay", "--json"], fixture.repo, providerEnv);
    assert.equal(reused.status, 0, reused.stderr);
    assert.equal(JSON.parse(reused.stdout).mode, "reused");
    const overview = fixture.runAcre(["--plain"], fixture.repo, providerEnv);
    assert.match(overview.stdout, /PR #42 - Fix checkout race/);
});
//# sourceMappingURL=review.test.js.map