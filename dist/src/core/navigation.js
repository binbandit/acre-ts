import path from "node:path";
import { isDirectory } from "../utils/fs.js";
import { canonical, isInside } from "../utils/paths.js";
import { relativeNavigationDisplay } from "../utils/format.js";
import { recordNavigation } from "../state/shell-state.js";
import { writeCdDirective } from "../shell/directives.js";
export async function preserveRelativeLocation(repository, target, sourceDirectory) {
    const source = repository.worktrees.find((worktree) => !worktree.bare && isInside(worktree.path, sourceDirectory));
    if (!source)
        return { path: target.path, display: relativeNavigationDisplay(target, target.path), relativeMissing: false };
    const relative = path.relative(source.path, sourceDirectory);
    if (!relative)
        return { path: target.path, display: relativeNavigationDisplay(target, target.path), relativeMissing: false };
    const candidate = path.join(target.path, relative);
    if (await isDirectory(candidate)) {
        return { path: candidate, display: relativeNavigationDisplay(target, candidate), relativeMissing: false };
    }
    return { path: target.path, display: relativeNavigationDisplay(target, target.path), relativeMissing: true };
}
export async function navigateOrExplain(context, target) {
    const current = await canonical(context.cwd);
    const destination = await canonical(target.path);
    if (current === destination)
        return { navigated: false, alreadyHere: true, target };
    if (context.outputMode === "json" || !context.shellBridge.active) {
        return { navigated: false, alreadyHere: false, target: { ...target, path: destination } };
    }
    const sessionId = context.shellBridge.sessionId;
    const directiveFile = context.shellBridge.directiveFile;
    if (!sessionId || !directiveFile)
        return { navigated: false, alreadyHere: false, target };
    await recordNavigation(sessionId, current, destination);
    await writeCdDirective(directiveFile, destination);
    return { navigated: true, alreadyHere: false, target: { ...target, path: destination } };
}
//# sourceMappingURL=navigation.js.map