import path from "node:path";
import type { CommandContext } from "./context.js";
import type { Repository, WorktreeRecord } from "./types.js";
import { isDirectory } from "../utils/fs.js";
import { canonical, isInside } from "../utils/paths.js";
import { relativeNavigationDisplay } from "../utils/format.js";
import { recordNavigation } from "../state/shell-state.js";
import { writeCdDirective } from "../shell/directives.js";

export interface NavigationTarget {
  readonly path: string;
  readonly display: string;
  readonly relativeMissing: boolean;
}

export async function preserveRelativeLocation(
  repository: Repository,
  target: WorktreeRecord,
  sourceDirectory: string,
): Promise<NavigationTarget> {
  const source = repository.worktrees.find((worktree) => !worktree.bare && isInside(worktree.path, sourceDirectory));
  if (!source) return { path: target.path, display: relativeNavigationDisplay(target, target.path), relativeMissing: false };
  const relative = path.relative(source.path, sourceDirectory);
  if (!relative) return { path: target.path, display: relativeNavigationDisplay(target, target.path), relativeMissing: false };
  const candidate = path.join(target.path, relative);
  if (await isDirectory(candidate)) {
    return { path: candidate, display: relativeNavigationDisplay(target, candidate), relativeMissing: false };
  }
  return { path: target.path, display: relativeNavigationDisplay(target, target.path), relativeMissing: true };
}

export interface NavigationResult {
  readonly navigated: boolean;
  readonly alreadyHere: boolean;
  readonly target: NavigationTarget;
}

export async function navigateOrExplain(
  context: CommandContext,
  target: NavigationTarget,
): Promise<NavigationResult> {
  const current = await canonical(context.cwd);
  const destination = await canonical(target.path);
  if (current === destination) return { navigated: false, alreadyHere: true, target };

  if (context.outputMode === "json" || !context.shellBridge.active) {
    return { navigated: false, alreadyHere: false, target: { ...target, path: destination } };
  }

  const sessionId = context.shellBridge.sessionId;
  const directiveFile = context.shellBridge.directiveFile;
  if (!sessionId || !directiveFile) return { navigated: false, alreadyHere: false, target };

  await recordNavigation(sessionId, current, destination);
  await writeCdDirective(directiveFile, destination);
  return { navigated: true, alreadyHere: false, target: { ...target, path: destination } };
}
