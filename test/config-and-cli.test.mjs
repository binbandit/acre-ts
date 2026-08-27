import test from "node:test";
import assert from "node:assert/strict";
import { acre, acreJson, fixture } from "./helpers.mjs";

test("configuration is readable and safely editable by dotted key", async () => {
  const fx = await fixture("config");
  const set = acre(["config", "set", "pool.maxSlots", "2"], { cwd: fx.repo, env: fx.env });
  assert.equal(set.status, 0, set.stderr);
  const shown = acreJson(["config", "show"], { cwd: fx.repo, env: fx.env }).value;
  assert.equal(shown.pool.maxSlots, 2);
});

test("target command passthrough uses the workspace cwd and returns child status", async () => {
  const fx = await fixture("passthrough");
  const result = acre(["main", "--", process.execPath, "-e", "console.log(process.cwd()); process.exit(23)"], { cwd: fx.repo, env: fx.env });
  assert.equal(result.status, 23);
  assert.equal(result.stdout.trim(), fx.repo);
});

test("help presents only the daily surface before administration", async () => {
  const fx = await fixture("help");
  const result = acre(["--help"], { cwd: fx.repo, env: fx.env });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /acre <target>/);
  assert.match(result.stdout, /acre done/);
  assert.doesNotMatch(result.stdout, /acquire <target>/);
  assert.doesNotMatch(result.stdout, /completion <shell>/);
});
