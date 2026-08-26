import type { AheadBehind, ComparisonBase, Repository, WorktreeRecord } from "../core/types.js";
export interface BranchInfo {
    readonly name: string;
    readonly oid: string;
    readonly upstream?: string;
}
export interface RemoteBranchMatch {
    readonly remote: string;
    readonly branch: string;
    readonly fullName: string;
    readonly oid: string;
}
export declare function validateBranchName(repository: Repository, branch: string): Promise<boolean>;
export declare function resolveCommit(repository: Repository, ref: string): Promise<string | undefined>;
export declare function headOid(worktreePath: string): Promise<string | undefined>;
export declare function localBranch(repository: Repository, branch: string): Promise<BranchInfo | undefined>;
export declare function listLocalBranches(repository: Repository): Promise<BranchInfo[]>;
export declare function remoteBranchMatches(repository: Repository, branch: string): Promise<RemoteBranchMatch[]>;
export declare function resolveComparisonBase(repository: Repository): Promise<ComparisonBase | undefined>;
export declare function resolveExplicitBase(repository: Repository, value: string, currentWorktree?: WorktreeRecord): Promise<ComparisonBase | undefined>;
export declare function fetchExactRemoteBranch(repository: Repository, remote: string, branch: string): Promise<{
    ok: boolean;
    stderr: string;
}>;
export declare function aheadBehind(repository: Repository, baseOid: string, headOidValue: string): Promise<AheadBehind | undefined>;
export declare function isAncestor(repository: Repository, ancestor: string, descendant: string): Promise<boolean | undefined>;
export declare function latestCommit(worktreePath: string): Promise<{
    oid: string;
    shortOid: string;
    subject: string;
    authoredAt: string;
} | undefined>;
export declare function currentBranch(worktreePath: string): Promise<string | undefined>;
export declare function deleteBranchIfMatches(repository: Repository, branch: string, expectedOid: string): Promise<{
    ok: boolean;
    stderr: string;
}>;
//# sourceMappingURL=refs.d.ts.map