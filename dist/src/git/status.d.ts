import type { WorkingTreeStatus } from "../core/types.js";
export declare function readWorkingTreeStatus(worktreePath: string): Promise<WorkingTreeStatus | undefined>;
export declare function detectOperation(worktreePath: string): Promise<string | undefined>;
export interface IgnoredSnapshot {
    readonly entries: readonly string[];
    readonly count: number;
    readonly fingerprint: string;
}
export declare function readIgnoredSnapshot(worktreePath: string): Promise<IgnoredSnapshot | undefined>;
export declare function ignoredEntries(worktreePath: string, limit?: number): Promise<string[]>;
export declare function summarizeIgnoredEntries(worktreePath: string, entries: readonly string[]): Promise<{
    path: string;
    bytes?: number;
}[]>;
//# sourceMappingURL=status.d.ts.map