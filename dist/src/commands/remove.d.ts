import type { CommandContext } from "../core/context.js";
import type { ComparisonBase, RemoveOptions, Repository, WorkingTreeStatus, WorktreeRecord } from "../core/types.js";
interface BranchDeletePlan {
    readonly branch: string;
    readonly expectedOid: string;
    readonly base?: ComparisonBase;
    readonly force: boolean;
}
export interface RemovalPlan {
    readonly repository: Repository;
    readonly target: WorktreeRecord;
    readonly status: WorkingTreeStatus;
    readonly ignored: readonly string[];
    readonly ignoredFingerprint: string;
    readonly branchDelete?: BranchDeletePlan;
    readonly unlock: boolean;
    readonly discard: boolean;
    readonly currentContains: boolean;
    readonly safeDestination?: string;
    readonly safeDisplay?: string;
    readonly requiresTypedConfirmation: boolean;
    readonly requiresNormalConfirmation: boolean;
}
export declare function commandRemove(context: CommandContext, options: RemoveOptions): Promise<number>;
export declare function buildRemovalPlan(context: CommandContext, repository: Repository, target: WorktreeRecord, options: RemoveOptions): Promise<RemovalPlan>;
export declare function applyRemovalPlan(context: CommandContext, plan: RemovalPlan): Promise<number>;
export {};
//# sourceMappingURL=remove.d.ts.map