import type { CommandContext } from "./context.js";
import type { Repository, WorktreeRecord } from "./types.js";
export interface NavigationTarget {
    readonly path: string;
    readonly display: string;
    readonly relativeMissing: boolean;
}
export declare function preserveRelativeLocation(repository: Repository, target: WorktreeRecord, sourceDirectory: string): Promise<NavigationTarget>;
export interface NavigationResult {
    readonly navigated: boolean;
    readonly alreadyHere: boolean;
    readonly target: NavigationTarget;
}
export declare function navigateOrExplain(context: CommandContext, target: NavigationTarget): Promise<NavigationResult>;
//# sourceMappingURL=navigation.d.ts.map