export interface RepositoryLock {
    release(): Promise<void>;
}
export declare function acquireRepositoryLock(repoId: string, command: string, env?: NodeJS.ProcessEnv): Promise<RepositoryLock>;
//# sourceMappingURL=lock.d.ts.map