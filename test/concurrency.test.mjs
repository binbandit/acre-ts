import test from "node:test";
import assert from "node:assert/strict";
import { fixture, acreJson } from "./helpers.mjs";
import { discoverRepository } from "../dist/git/repository.js";
import { resolveNewTarget } from "../dist/core/target.js";
import { materializeWorkspace } from "../dist/pool/broker.js";
import { loadConfig } from "../dist/state/config.js";

test("a stale concurrent new target cannot silently turn into open", async () => {
  const fx = await fixture("concurrent-new");
  const config = await loadConfig(fx.env);
  const repository = await discoverRepository(fx.repo);
  const staleTarget = await resolveNewTarget(repository, { branch: "feature/concurrent", fresh: false });
  acreJson(["new", "feature/concurrent", "--stay"], { cwd: fx.repo, env: fx.env });
  await assert.rejects(
    materializeWorkspace(config, repository, staleTarget, { noReplenish: true }),
    (error) => error?.code === "ACRE_BRANCH_EXISTS",
  );
});
