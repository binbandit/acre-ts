import type { Repository } from "../core/types.js";
export interface DiscoverOptions {
    readonly required?: boolean;
    readonly remember?: boolean;
}
export declare function discoverRepository(directory: string, options?: DiscoverOptions): Promise<Repository | undefined>;
export declare function loadRepositoryFromKnownPath(pathValue: string): Promise<Repository | undefined>;
//# sourceMappingURL=repository.d.ts.map