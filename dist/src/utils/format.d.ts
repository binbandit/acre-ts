import type { WorkingTreeStatus, WorktreeRecord } from "../core/types.js";
export declare function plural(count: number, singular: string, pluralForm?: string): string;
export declare function changeSummary(status: WorkingTreeStatus): string;
export declare function detailedChangeSummary(status: WorkingTreeStatus): string[];
export declare function displayName(worktree: WorktreeRecord): string;
export declare function relativeNavigationDisplay(worktree: WorktreeRecord, target: string): string;
export declare function formatBytes(bytes: number): string;
//# sourceMappingURL=format.d.ts.map