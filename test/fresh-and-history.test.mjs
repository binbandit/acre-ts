import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { acre, acreJson, fixture, git, parseDirective, readState } from "./helpers.mjs";

test("new --fresh updates the exact remote-tracking base before branch creation", async () => {
  const fx = await fixture("fresh");
  const other = path.join(fx.root, "other");
  git(["clone", fx.remote, other], fx.root);
  git(["config", "user.email", "other@example.test"], other);
  git(["config", "user.name", "Other"], other);
  await writeFile(path.join(other, "remote-update.txt"), "new base\n");
  git(["add", "remote-update.txt"], other);
  git(["commit", "-m", "advance main"], other);
  git(["push", "origin", "main"], other);
  const remoteOid = git(["rev-parse", "HEAD"], other).stdout.trim();

  const created = acreJson(["new", "feature/fresh", "--fresh", "--stay"], { cwd: fx.repo, env: fx.env }).value;
  assert.equal(git(["rev-parse", "HEAD"], created.path).stdout.trim(), remoteOid);
});

test("previous-location navigation transfers the shell lease", async () => {
  const fx = await fixture("history");
  const session = "history-session";
  const directives = path.join(fx.root, "directives");
  await mkdir(directives);
  const envFor = (file) => ({ ...fx.env, ACRE_SHELL_SESSION_ID: session, ACRE_SHELL_PID: String(process.pid), ACRE_DIRECTIVE_FILE: file });

  const firstFile = path.join(directives, "first");
  await writeFile(firstFile, "");
  const first = acre(["new", "feature/one"], { cwd: fx.repo, env: envFor(firstFile) });
  assert.equal(first.status, 0, first.stderr);
  const one = parseDirective(await readFile(firstFile)).path;

  const secondFile = path.join(directives, "second");
  await writeFile(secondFile, "");
  const second = acre(["new", "feature/two"], { cwd: one, env: envFor(secondFile) });
  assert.equal(second.status, 0, second.stderr);
  const two = parseDirective(await readFile(secondFile)).path;

  const backFile = path.join(directives, "back");
  await writeFile(backFile, "");
  const back = acre(["-"], { cwd: two, env: envFor(backFile) });
  assert.equal(back.status, 0, back.stderr);
  assert.equal(parseDirective(await readFile(backFile)).path, one);
  const state = await readState(fx.acreRoot);
  const leases = state.leases.filter((lease) => lease.sessionId === session);
  assert.equal(leases.length, 1);
  const leasedWorkspace = state.workspaces.find((workspace) => workspace.id === leases[0].workspaceId);
  assert.equal(leasedWorkspace.path, one);
});
