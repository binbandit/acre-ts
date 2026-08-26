import type { CommandContext } from "../core/context.js";
import type { Repository, ReviewMetadata, ReviewOptions, WorktreeRecord } from "../core/types.js";
export declare function commandReview(context: CommandContext, options: ReviewOptions): Promise<number>;
export declare function applyReviewRefresh(context: CommandContext, repository: Repository, target: WorktreeRecord, selector: string, review: ReviewMetadata, stay: boolean): Promise<number>;
//# sourceMappingURL=review.d.ts.map