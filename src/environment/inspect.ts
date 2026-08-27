import path from "node:path";
import type { EnvironmentPlan, EnvironmentSnapshot, EnvironmentState } from "../core/types.js";
import { exists } from "../utils/fs.js";

export async function inspectEnvironment(root: string, plan: EnvironmentPlan): Promise<EnvironmentSnapshot> {
  const presentRoots: string[] = [];
  for (const cacheRoot of plan.cacheRoots) {
    if (await exists(path.join(root, cacheRoot))) presentRoots.push(cacheRoot);
  }

  let state: EnvironmentState;
  if (plan.cacheRoots.length === 0) state = "ready";
  else if (plan.requiredRoots.length > 0 && plan.requiredRoots.every((required) => presentRoots.includes(required))) state = "ready";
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
