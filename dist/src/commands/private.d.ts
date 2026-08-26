import type { CommandContext } from "../core/context.js";
export declare function commandSessionId(context: CommandContext): number;
export declare function commandComplete(context: CommandContext, kind: string): Promise<number>;
export declare function commandResume(context: CommandContext, token: string): Promise<number>;
//# sourceMappingURL=private.d.ts.map