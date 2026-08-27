export type {
  AcreConfig,
  EnvironmentPlan,
  EnvironmentSnapshot,
  MaterializedWorkspace,
  Repository,
  ResolvedTarget,
  WorkspaceLease,
  WorkspaceRecord,
  WorkspaceSlot,
} from "./core/types.js";

export { discoverRepository } from "./git/repository.js";
export { resolveExistingTarget, resolveNewTarget } from "./core/target.js";
export {
  assessWorkspaceForReturn,
  leaseWorkspaceByPath,
  materializeWorkspace,
  releaseWorkspaceLease,
  returnWorkspace,
  warmRepository,
} from "./pool/broker.js";
export { loadConfig, loadRepoConfig } from "./state/config.js";
