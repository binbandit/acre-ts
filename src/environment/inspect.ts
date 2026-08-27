import path from "node:path";
import type { EnvironmentPlan, EnvironmentSnapshot, EnvironmentState } from "../core/types.js";
import { exists } from "../utils/fs.js";

// Just looks at what's on disk. The plan says what should be there, this says what is.
export async function inspectEnvironment(root: string, plan: EnvironmentPlan): Promise<EnvironmentSnapshot> {
  const presentRoots: string[] = [];
  for (const cacheRoot of plan.cacheRoots) {
    if (await exists(path.join(root, cacheRoot))) presentRoots.push(cacheRoot);
  }

  let state: EnvironmentState;
  // Nothing to install, so there's nothing to wait for.
  if (plan.cacheRoots.length === 0) state = "ready";
  // Ready needs every required root. Anything less is warm at best.
  else if (plan.requiredRoots.length > 0 && plan.requiredRoots.every((required) => presentRoots.includes(required))) state = "ready";
  // Some caches are here, so an install will be quicker than starting from nothing.
  else if (presentRoots.length > 0) state = "warm";
  else state = "cold";

  return {
    fingerprint: plan.fingerprint,
    state,
    cacheRoots: plan.cacheRoots,
    requiredRoots: plan.requiredRoots,
    presentRoots,
    cloneMode: "none",
  };
}
