import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { access, chmod, mkdir, writeFile } from "node:fs/promises";
import { acre, acreJson, fixture, git } from "./helpers.mjs";

test("remote-only branches become local tracking branches", async () => {
  const fx = await fixture("remote-target");
  git(["switch", "-c", "alex/refund-fix"], fx.repo);
  await writeFile(path.join(fx.repo, "remote.txt"), "remote work\n");
  git(["add", "remote.txt"], fx.repo);
  git(["commit", "-m", "remote work"], fx.repo);
  git(["push", "-u", "origin", "alex/refund-fix"], fx.repo);
  git(["switch", "main"], fx.repo);
  git(["branch", "-D", "alex/refund-fix"], fx.repo);

  const opened = acreJson(["alex/refund-fix"], { cwd: fx.repo, env: fx.env }).value;
  assert.equal(opened.target_kind, "remote-branch");
  assert.equal(git(["branch", "--show-current"], opened.path).stdout.trim(), "alex/refund-fix");
  assert.equal(git(["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{upstream}"], opened.path).stdout.trim(), "origin/alex/refund-fix");
});

test("unknown targets never create branches implicitly", async () => {
  const fx = await fixture("unknown-target");
  const result = acre(["--json", "feature/refudns"], { cwd: fx.repo, env: fx.env });
  assert.equal(result.status, 4);
  assert.equal(JSON.parse(result.stdout).error.code, "ACRE_TARGET_NOT_FOUND");
  assert.notEqual(git(["show-ref", "--verify", "refs/heads/feature/refudns"], fx.repo, { allowFailure: true }).status, 0);
});

test("fork PRs materialise detached and do not receive seed secrets", async () => {
  const fx = await fixture("pull-request");
  const bin = path.join(fx.root, "bin");
  await mkdir(bin);
  const oid = git(["rev-parse", "HEAD"], fx.repo).stdout.trim();
  const gh = path.join(bin, "gh");
  await writeFile(gh, `#!/bin/sh\nprintf '%s\\n' '${JSON.stringify({
    number: 7,
    title: "Fix checkout race",
    author: { login: "contributor" },
    url: "https://github.com/acme/pull-request/pull/7",
    baseRefName: "main",
    headRefName: "fork/fix",
    headRefOid: oid,
    isCrossRepository: true,
    headRepository: { nameWithOwner: "contributor/fork" },
  })}'\n`);
  await chmod(gh, 0o755);
  const env = { ...fx.env, PATH: `${bin}:${fx.env.PATH}` };
  git(["remote", "set-url", "origin", "https://github.com/acme/pull-request.git"], fx.repo);
  const opened = acreJson(["pr:7"], { cwd: fx.repo, env }).value;
  assert.equal(opened.target_kind, "pull-request");
  assert.equal(opened.branch, null);
  assert.equal(opened.environment.state, "ready");
  await assert.rejects(access(path.join(opened.path, ".env.local")));
  assert.equal(git(["branch", "--show-current"], opened.path).stdout.trim(), "");
});

test("typed branch targets make command-name branches addressable", async () => {
  const fx = await fixture("reserved-target");
  git(["branch", "done"], fx.repo);
  const opened = acreJson(["branch:done"], { cwd: fx.repo, env: fx.env }).value;
  assert.equal(opened.branch, "done");
  assert.equal(git(["branch", "--show-current"], opened.path).stdout.trim(), "done");
});
