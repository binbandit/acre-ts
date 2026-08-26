import type { ProcessResult } from "../core/types.js";
export interface RunOptions {
    readonly cwd?: string;
    readonly env?: NodeJS.ProcessEnv;
    readonly stdin?: "inherit" | "ignore";
    readonly stdout?: "capture" | "inherit";
    readonly stderr?: "capture" | "inherit";
    readonly timeoutMs?: number;
    readonly optionalLocks?: boolean;
    readonly terminalPrompt?: boolean;
}
export declare function runProcess(executable: string, args: readonly string[], options?: RunOptions): Promise<ProcessResult>;
export declare function runGit(cwd: string, args: readonly string[], options?: Omit<RunOptions, "cwd">): Promise<ProcessResult>;
export declare function runGh(cwd: string, args: readonly string[], options?: Omit<RunOptions, "cwd">): Promise<ProcessResult>;
export declare function decodeUtf8(buffer: Buffer): string;
//# sourceMappingURL=runner.d.ts.map