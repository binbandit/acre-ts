import type { AcreConfig, CommandContext, Repository, RepositoryState, WorkspaceRecord } from "../core/types.js";
import { ExitCode, fail } from "../core/errors.js";
import { discoverRepository } from "../git/repository.js";
import { loadConfig } from "../state/config.js";
import { loadRepositoryState } from "../state/repository-state.js";

// The three things nearly every command opens with, in the order they depend on each other.
export async function commandEnvironment(context: CommandContext): Promise<{
  readonly config: AcreConfig;
  readonly repository: Repository;
  readonly state: RepositoryState;
}> {
  const config = await loadConfig(context.env);
  const repository = await discoverRepository(context.cwd);
  const state = await loadRepositoryState(config, repository);
  return { config, repository, state };
}

// Which Acre workspace, if any, the user is standing in right now.
export function currentWorkspace(repository: Repository, state: RepositoryState): WorkspaceRecord | undefined {
  const currentPath = repository.currentWorktree?.path;
  return currentPath ? state.workspaces.find((workspace) => workspace.path === currentPath) : undefined;
}

// Two different failures, because "you're in the main worktree" needs a different answer to
// "this directory isn't ours".
export function requireCurrentWorkspace(repository: Repository, state: RepositoryState): WorkspaceRecord {
  const workspace = currentWorkspace(repository, state);
  if (workspace) return workspace;
  if (repository.currentWorktree?.isMain) {
    fail("ACRE_PRIMARY_WORKTREE", "The repository's primary worktree cannot be returned to Acre.", ExitCode.refused);
  }
  fail("ACRE_WORKSPACE_NOT_MANAGED", "The current worktree is not managed by Acre.", ExitCode.notFound);
}
