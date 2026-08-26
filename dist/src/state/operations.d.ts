import type { PendingOperation } from "../core/types.js";
export declare function writePendingOperation(operation: PendingOperation, env?: NodeJS.ProcessEnv): Promise<void>;
export declare function readPendingOperation(token: string, env?: NodeJS.ProcessEnv): Promise<PendingOperation | undefined>;
export declare function removePendingOperation(token: string, env?: NodeJS.ProcessEnv): Promise<void>;
//# sourceMappingURL=operations.d.ts.map