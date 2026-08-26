import type { ComparisonBase, Repository, WorktreeDetails, WorktreeRecord } from "../core/types.js";
export declare function inspectWorktreeSummary(repository: Repository, worktree: WorktreeRecord, comparisonBase?: ComparisonBase): Promise<WorktreeDetails>;
export declare function inspectWorktree(repository: Repository, worktree: WorktreeRecord, includeIgnored?: boolean): Promise<WorktreeDetails>;
//# sourceMappingURL=details.d.ts.map