import type { Repository, ReviewMetadata } from "../core/types.js";
export declare function ghVersion(): Promise<string | undefined>;
export declare function ghAuthStatus(repository: Repository): Promise<{
    ok: boolean;
    reason?: string;
}>;
export declare function viewPullRequest(repository: Repository, selector: string): Promise<{
    ok: true;
    value: ReviewMetadata;
} | {
    ok: false;
    reason: string;
}>;
export declare function checkoutPullRequestWorktree(repository: Repository, selector: string, destination: string): Promise<{
    ok: boolean;
    stderr: string;
}>;
//# sourceMappingURL=provider.d.ts.map