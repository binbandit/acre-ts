import type { Renderer } from "./renderer.js";
export interface ProgressHandle {
    complete(): void;
}
export declare function delayedProgress(renderer: Renderer, markup: string, delayMs?: number): ProgressHandle;
//# sourceMappingURL=progress.d.ts.map