export declare const acreExecutable: string;
export interface CommandResult {
    readonly status: number;
    readonly stdout: string;
    readonly stderr: string;
}
export interface GitFixture {
    readonly root: string;
    readonly home: string;
    readonly runtime: string;
    readonly remote: string;
    readonly repo: string;
    readonly env: NodeJS.ProcessEnv;
    runAcre(args: readonly string[], cwd?: string, extraEnv?: NodeJS.ProcessEnv): CommandResult;
    git(args: readonly string[], cwd?: string): string;
    cleanup(): Promise<void>;
}
export declare function createGitFixture(name?: string): Promise<GitFixture>;
export declare function makeExecutable(file: string, content: string): Promise<void>;
export declare function runChecked(executable: string, args: readonly string[], cwd: string, env?: NodeJS.ProcessEnv): string;
//# sourceMappingURL=fixture.d.ts.map