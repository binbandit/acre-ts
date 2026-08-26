import { ExitCode, fail } from "./errors.js";
import { discoverRepository, loadRepositoryFromKnownPath } from "../git/repository.js";
import { loadKnownRepositories } from "../state/repository-index.js";
import { isDirectory } from "../utils/fs.js";
export async function requireRepository(context) {
    const directory = context.global.directory ?? context.cwd;
    const repository = await discoverRepository(directory, { required: true, remember: true });
    if (!repository)
        fail("ACRE_NOT_REPOSITORY", "Not inside a Git repository.", ExitCode.environment);
    return repository;
}
export async function tryRepository(context) {
    const directory = context.global.directory ?? context.cwd;
    return discoverRepository(directory, { required: false, remember: true });
}
export async function loadKnownRepositoryScope() {
    const known = await loadKnownRepositories();
    const repositories = [];
    for (const entry of known) {
        const candidate = entry.mainPath && (await isDirectory(entry.mainPath)) ? entry.mainPath : entry.commonDir;
        const repository = await loadRepositoryFromKnownPath(candidate).catch(() => undefined);
        if (repository && !repositories.some((current) => current.id === repository.id))
            repositories.push(repository);
    }
    return repositories;
}
export async function resolveScope(context, all) {
    if (all) {
        const repositories = await loadKnownRepositoryScope();
        return repositories;
    }
    return [await requireRepository(context)];
}
//# sourceMappingURL=scope.js.map