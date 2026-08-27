import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { access, mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { acre, fixture, parseDirective, readState, CLI } from "./helpers.mjs";

test("current-workspace done uses a two-phase shell handoff and revalidates", async () => {
  const fx = await fixture("shell-done");
  const session = "shell-test-session";
  const firstDirective = path.join(await mkdtemp(path.join(os.tmpdir(), "acre-directive-")), "open");
  await writeFile(firstDirective, "");
  const shellEnv = { ...fx.env, ACRE_SHELL_SESSION_ID: session, ACRE_SHELL_PID: String(process.pid), ACRE_DIRECTIVE_FILE: firstDirective };
  const opened = acre(["new", "feature/shell"], { cwd: fx.repo, env: shellEnv });
  assert.equal(opened.status, 0, opened.stderr);
  const openDirective = parseDirective(await readFile(firstDirective));
  assert.equal(openDirective.action, "cd");
  const workspace = openDirective.path;
  await access(workspace);

  const doneDirectiveFile = path.join(path.dirname(firstDirective), "done");
  await writeFile(doneDirectiveFile, "");
  const doneEnv = { ...shellEnv, ACRE_DIRECTIVE_FILE: doneDirectiveFile };
  const done = acre(["done"], { cwd: workspace, env: doneEnv });
  assert.equal(done.status, 194, done.stderr);
  const doneDirective = parseDirective(await readFile(doneDirectiveFile));
  assert.equal(doneDirective.action, "resume-after-cd");
  assert.ok(doneDirective.token);
  assert.equal(doneDirective.path, fx.repo);

  const resumeDirectiveFile = path.join(path.dirname(firstDirective), "resume");
  await writeFile(resumeDirectiveFile, "");
  const resumeEnv = { ...shellEnv, ACRE_DIRECTIVE_FILE: resumeDirectiveFile };
  const resumed = acre(["__resume", doneDirective.token], { cwd: doneDirective.path, env: resumeEnv });
  assert.equal(resumed.status, 0, resumed.stderr);
  await assert.rejects(access(workspace));
  const state = await readState(fx.acreRoot);
  assert.equal(state.workspaces.length, 0);
  assert.equal(state.slots.length, 1);
});

test("generated Bash integration performs the full new and done shell lifecycle", async () => {
  const fx = await fixture("bash-lifecycle");
  const generated = acre(["shell", "init", "bash"], { cwd: fx.repo, env: fx.env });
  assert.equal(generated.status, 0, generated.stderr);
  const integration = path.join(fx.root, "acre-integration.bash");
  await writeFile(integration, generated.stdout);
  const script = `
set -euo pipefail
export ACRE_EXECUTABLE=${JSON.stringify(path.resolve(CLI))}
export ACRE_CONFIG=${JSON.stringify(fx.configPath)}
source ${JSON.stringify(integration)}
cd ${JSON.stringify(fx.repo)}
acre new feature/bash-e2e >/tmp/acre-bash-new.out
[ "$(git branch --show-current)" = "feature/bash-e2e" ]
[ -f .env.local ]
acre done >/tmp/acre-bash-done.out
[ "$PWD" = ${JSON.stringify(fx.repo)} ]
[ "$(git branch --show-current)" = "main" ]
`;
  const result = spawnSync("bash", ["-c", script], { encoding: "utf8", env: fx.env });
  assert.equal(result.status, 0, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`);
});
