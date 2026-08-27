import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { access, chmod, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { acre, acreJson, fixture, git, readState, stateFiles } from "./helpers.mjs";

test("trusted seed files are scrubbed before an idle slot is reused for an untrusted PR", async () => {
  const fx = await fixture("secret-scrub");
  const options = { cwd: fx.repo, env: fx.env };
  const trusted = acreJson(["new", "feature/trusted", "--stay"], options).value;
  assert.equal(await readFile(path.join(trusted.path, ".env.local"), "utf8"), "TOKEN=trusted-only\n");
  acreJson(["done", "feature/trusted"], options);
  const stateAfterDone = await readState(fx.acreRoot);
  const slot = stateAfterDone.slots.find((item) => item.status === "idle");
  await assert.rejects(readFile(path.join(slot.path, ".env.local"), "utf8"));

  const bin = path.join(fx.root, "bin");
  await mkdir(bin);
  const oid = git(["rev-parse", "HEAD"], fx.repo).stdout.trim();
  const gh = path.join(bin, "gh");
  await writeFile(gh, `#!/bin/sh\nprintf '%s\\n' '${JSON.stringify({
    number: 19,
    title: "Untrusted change",
    author: { login: "fork" },
    url: "https://github.com/acme/secret-scrub/pull/19",
    baseRefName: "main",
    headRefName: "fork/change",
    headRefOid: oid,
    isCrossRepository: true,
    headRepository: { nameWithOwner: "fork/secret-scrub" },
  })}'\n`);
  await chmod(gh, 0o755);
  git(["remote", "set-url", "origin", "https://github.com/acme/secret-scrub.git"], fx.repo);
  const opened = acreJson(["pr:19"], { cwd: fx.repo, env: { ...fx.env, PATH: `${bin}:${fx.env.PATH}` } }).value;
  await assert.rejects(readFile(path.join(opened.path, ".env.local"), "utf8"));
});

test("state loading recovers Acre worktrees after the state file is lost", async () => {
  const fx = await fixture("recovery");
  const options = { cwd: fx.repo, env: fx.env };
  const created = acreJson(["new", "feature/recovery", "--stay"], options).value;
  const [stateFile] = await stateFiles(fx.acreRoot);
  await rm(stateFile);
  const inspect = acreJson(["system", "inspect"], options).value;
  assert.equal(inspect.state.workspaces.length, 1);
  assert.equal(inspect.state.workspaces[0].path, created.path);
  assert.match(inspect.state.workspaces[0].id, /^recovered-/);
});

test("setup is idempotent and upgrades its managed shell block", async () => {
  const fx = await fixture("setup");
  const rc = path.join(fx.home, ".zshrc");
  await writeFile(rc, "export KEEP_ME=yes\n# >>> acre >>>\nold integration\n# <<< acre <<<\n");
  const first = acre(["setup", "--shell", "zsh", "--yes"], { cwd: fx.repo, env: fx.env });
  assert.equal(first.status, 0, first.stderr);
  const once = await readFile(rc, "utf8");
  assert.match(once, /export KEEP_ME=yes/);
  assert.match(once, /acre shell init zsh/);
  assert.doesNotMatch(once, /old integration/);
  const second = acre(["setup", "--shell", "zsh", "--yes"], { cwd: fx.repo, env: fx.env });
  assert.equal(second.status, 0, second.stderr);
  const twice = await readFile(rc, "utf8");
  assert.equal(twice, once);
  assert.equal((twice.match(/# >>> acre >>>/g) ?? []).length, 1);
});

test("generated Bash integration is syntactically valid", async () => {
  const fx = await fixture("bash-syntax");
  const generated = acre(["shell", "init", "bash"], { cwd: fx.repo, env: fx.env });
  assert.equal(generated.status, 0, generated.stderr);
  const file = path.join(fx.root, "acre.bash");
  await writeFile(file, generated.stdout);
  const checked = spawnSync("bash", ["-n", file], { encoding: "utf8" });
  assert.equal(checked.status, 0, checked.stderr);
});

test("configuration rejects paths that escape the repository", async () => {
  const fx = await fixture("unsafe-config");
  const result = acre(["--json", "config", "set", "environment.cacheRoots", '["../../secrets"]'], { cwd: fx.repo, env: fx.env });
  assert.equal(result.status, 2);
  assert.equal(JSON.parse(result.stdout).error.code, "ACRE_CONFIG_INVALID");
});

test("untrusted PR caches are destroyed rather than returned to the trusted pool", async () => {
  const fx = await fixture("untrusted-cache-disposal");
  const options = { cwd: fx.repo, env: fx.env };
  acreJson(["system", "warm", "--slots", "1"], options);

  const bin = path.join(fx.root, "bin-untrusted-cache");
  await mkdir(bin);
  const oid = git(["rev-parse", "HEAD"], fx.repo).stdout.trim();
  const gh = path.join(bin, "gh");
  await writeFile(gh, `#!/bin/sh\nprintf '%s\\n' '${JSON.stringify({
    number: 29,
    title: "Untrusted cache mutation",
    author: { login: "fork" },
    url: "https://github.com/acme/untrusted-cache-disposal/pull/29",
    baseRefName: "main",
    headRefName: "fork/cache",
    headRefOid: oid,
    isCrossRepository: true,
    headRepository: { nameWithOwner: "fork/untrusted-cache-disposal" },
  })}'\n`);
  await chmod(gh, 0o755);
  git(["remote", "set-url", "origin", "https://github.com/acme/untrusted-cache-disposal.git"], fx.repo);
  const env = { ...fx.env, PATH: `${bin}:${fx.env.PATH}` };
  const opened = acreJson(["pr:29"], { cwd: fx.repo, env }).value;
  await writeFile(path.join(opened.path, "node_modules", "untrusted-marker"), "do not reuse\n");
  const done = acreJson(["done", opened.path], { cwd: fx.repo, env }).value;
  assert.equal(done.pooled, false);
  await assert.rejects(access(opened.path));

  const trusted = acreJson(["new", "feature/after-untrusted", "--stay"], options).value;
  await assert.rejects(access(path.join(trusted.path, "node_modules", "untrusted-marker")));
});
