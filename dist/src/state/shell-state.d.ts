import type { ShellSessionState } from "../core/types.js";
export declare function readShellState(sessionId: string, env?: NodeJS.ProcessEnv): Promise<ShellSessionState | undefined>;
export declare function touchShellSession(sessionId: string, currentDirectory: string, env?: NodeJS.ProcessEnv): Promise<void>;
export declare function recordNavigation(sessionId: string, from: string, to: string, env?: NodeJS.ProcessEnv): Promise<void>;
export declare function swapNavigation(sessionId: string, current: string, previous: string, env?: NodeJS.ProcessEnv): Promise<void>;
//# sourceMappingURL=shell-state.d.ts.map