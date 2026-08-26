import type { WorkingTreeStatus, WorktreeRecord } from "../core/types.js";
export declare function parseWorktreePorcelain(buffer: Buffer): Omit<WorktreeRecord, "health">[];
export declare function parseStatusPorcelain(buffer: Buffer): WorkingTreeStatus;
//# sourceMappingURL=porcelain.d.ts.map