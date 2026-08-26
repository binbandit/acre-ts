import type { WorktreeMetadata, WorktreeRecord } from "../core/types.js";
export declare function worktreeId(worktree: Pick<WorktreeRecord, "path">): string;
export declare function readWorktreeMetadata(repoId: string, worktree: Pick<WorktreeRecord, "path">, env?: NodeJS.ProcessEnv): Promise<WorktreeMetadata | undefined>;
export declare function writeWorktreeMetadata(repoId: string, worktree: Pick<WorktreeRecord, "path">, metadata: WorktreeMetadata, env?: NodeJS.ProcessEnv): Promise<void>;
export declare function removeWorktreeMetadata(repoId: string, worktree: Pick<WorktreeRecord, "path">, env?: NodeJS.ProcessEnv): Promise<void>;
//# sourceMappingURL=metadata.d.ts.map