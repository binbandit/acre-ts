import type { Repository, WorktreeRecord } from "../core/types.js";
export interface SelectorMatch {
    readonly repository: Repository;
    readonly worktree: WorktreeRecord;
}
export interface SelectorResolution {
    readonly matches: readonly SelectorMatch[];
    readonly suggestions: readonly string[];
}
export declare function resolveSelector(repositories: readonly Repository[], selector: string, allScope?: boolean): Promise<SelectorResolution>;
export declare function requireSingleSelector(resolution: SelectorResolution, selector: string): SelectorMatch;
export declare function requireNavigableWorktree(repository: Repository, worktree: WorktreeRecord): Promise<void>;
export declare function createWorktreeExistingBranch(repository: Repository, destination: string, branch: string): Promise<{
    ok: boolean;
    stderr: string;
}>;
export declare function createWorktreeNewBranch(repository: Repository, destination: string, branch: string, baseOid: string): Promise<{
    ok: boolean;
    stderr: string;
}>;
export declare function createWorktreeTrackingBranch(repository: Repository, destination: string, branch: string, remoteRef: string): Promise<{
    ok: boolean;
    stderr: string;
}>;
export declare function createDetachedWorktree(repository: Repository, destination: string, oid: string): Promise<{
    ok: boolean;
    stderr: string;
}>;
export declare function removeWorktree(repository: Repository, worktreePath: string, force: boolean): Promise<{
    ok: boolean;
    stderr: string;
}>;
export declare function lockWorktree(repository: Repository, worktreePath: string, reason?: string): Promise<{
    ok: boolean;
    stderr: string;
}>;
export declare function unlockWorktree(repository: Repository, worktreePath: string): Promise<{
    ok: boolean;
    stderr: string;
}>;
export declare function pruneWorktrees(repository: Repository, dryRun: boolean): Promise<{
    ok: boolean;
    output: string;
}>;
export declare function repairWorktrees(repository: Repository, paths: readonly string[]): Promise<{
    ok: boolean;
    output: string;
}>;
//# sourceMappingURL=worktrees.d.ts.map