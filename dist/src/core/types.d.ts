export type OutputMode = "human" | "json" | "raw";
export type SupportedShell = "bash" | "zsh" | "fish" | "powershell";
export interface GlobalOptions {
    readonly directory?: string;
    readonly all: boolean;
    readonly json: boolean;
    readonly noColor: boolean;
    readonly plain: boolean;
}
export interface SetupOptions {
    readonly shell?: SupportedShell;
    readonly yes: boolean;
}
export interface NewOptions {
    readonly branch: string;
    readonly from?: string;
    readonly path?: string;
    readonly fresh: boolean;
    readonly stay: boolean;
}
export interface GoOptions {
    readonly selector?: string;
}
export interface ShowOptions {
    readonly selector?: string;
    readonly verbose: boolean;
}
export interface PathOptions {
    readonly selector?: string;
}
export interface InOptions {
    readonly selector: string;
    readonly argv: readonly string[];
}
export interface RemoveOptions {
    readonly selector?: string;
    readonly dryRun: boolean;
    readonly yes: boolean;
    readonly discard: boolean;
    readonly deleteBranch: boolean;
    readonly discardBranch: boolean;
    readonly unlock: boolean;
}
export interface CleanOptions {
    readonly dryRun: boolean;
    readonly yes: boolean;
    readonly fresh: boolean;
    readonly verbose: boolean;
}
export interface ReviewOptions {
    readonly selector: string;
    readonly refresh: boolean;
    readonly stay: boolean;
}
export interface DoctorOptions {
    readonly repair: boolean;
    readonly yes: boolean;
}
export type ParsedCommand = {
    readonly name: "overview";
} | {
    readonly name: "setup";
    readonly options: SetupOptions;
} | {
    readonly name: "new";
    readonly options: NewOptions;
} | {
    readonly name: "go";
    readonly options: GoOptions;
} | {
    readonly name: "back";
} | {
    readonly name: "show";
    readonly options: ShowOptions;
} | {
    readonly name: "path";
    readonly options: PathOptions;
} | {
    readonly name: "in";
    readonly options: InOptions;
} | {
    readonly name: "remove";
    readonly options: RemoveOptions;
} | {
    readonly name: "clean";
    readonly options: CleanOptions;
} | {
    readonly name: "review";
    readonly options: ReviewOptions;
} | {
    readonly name: "doctor";
    readonly options: DoctorOptions;
} | {
    readonly name: "shell-init";
    readonly shell: SupportedShell;
} | {
    readonly name: "completion";
    readonly shell: SupportedShell;
} | {
    readonly name: "version";
    readonly short: boolean;
} | {
    readonly name: "help";
    readonly command?: string;
} | {
    readonly name: "__session-id";
} | {
    readonly name: "__resume";
    readonly token: string;
} | {
    readonly name: "__complete";
    readonly kind: string;
    readonly words: readonly string[];
};
export interface ParsedCli {
    readonly global: GlobalOptions;
    readonly command: ParsedCommand;
}
export interface ProcessResult {
    readonly argv: readonly string[];
    readonly cwd?: string;
    readonly status: number;
    readonly stdout: Buffer;
    readonly stderr: Buffer;
    readonly signal?: NodeJS.Signals;
    readonly durationMs: number;
}
export type WorktreeHealth = "healthy" | "missing" | "prunable" | "inaccessible" | "broken";
export interface WorktreeRecord {
    readonly path: string;
    readonly head: string;
    readonly branchRef?: string;
    readonly branch?: string;
    readonly detached: boolean;
    readonly bare: boolean;
    readonly locked: boolean;
    readonly lockReason?: string;
    readonly prunable: boolean;
    readonly pruneReason?: string;
    readonly isMain: boolean;
    readonly health: WorktreeHealth;
}
export interface Repository {
    readonly effectiveDirectory: string;
    readonly topLevel?: string;
    readonly gitDir: string;
    readonly commonDir: string;
    readonly isBare: boolean;
    readonly id: string;
    readonly name: string;
    readonly currentWorktree?: WorktreeRecord;
    readonly worktrees: readonly WorktreeRecord[];
    readonly primaryRemote?: string;
    readonly primaryRemoteUrl?: string;
}
export interface WorkingTreeStatus {
    readonly staged: number;
    readonly modified: number;
    readonly untracked: number;
    readonly conflicted: number;
    readonly isDirty: boolean;
    readonly entries: readonly StatusEntry[];
    readonly fingerprint: string;
}
export interface StatusEntry {
    readonly index: string;
    readonly worktree: string;
    readonly path: string;
    readonly originalPath?: string;
    readonly kind: "changed" | "untracked" | "ignored";
}
export interface AheadBehind {
    readonly ahead: number;
    readonly behind: number;
}
export interface ComparisonBase {
    readonly displayName: string;
    readonly resolutionName: string;
    readonly oid: string;
    readonly remote?: string;
    readonly remoteBranch?: string;
}
export interface WorktreeDetails {
    readonly worktree: WorktreeRecord;
    readonly status?: WorkingTreeStatus;
    readonly comparisonBase?: ComparisonBase;
    readonly aheadBehind?: AheadBehind;
    readonly merged?: boolean;
    readonly upstream?: string;
    readonly latestCommit?: {
        readonly oid: string;
        readonly shortOid: string;
        readonly subject: string;
        readonly authoredAt: string;
    };
    readonly operation?: string;
    readonly ignoredEntries?: readonly string[];
}
export interface ReviewMetadata {
    readonly number: number;
    readonly title: string;
    readonly author: string;
    readonly state: string;
    readonly baseRefName: string;
    readonly headRefName: string;
    readonly headOid: string;
    readonly url: string;
    readonly repository: string;
}
export interface WorktreeMetadata {
    readonly schemaVersion: 1;
    readonly worktreePath: string;
    readonly branch?: string;
    readonly createdAt: string;
    readonly createdFrom?: {
        readonly displayName: string;
        readonly oid: string;
    };
    readonly review?: ReviewMetadata;
}
export interface KnownRepository {
    readonly id: string;
    readonly name: string;
    readonly commonDir: string;
    readonly mainPath?: string;
    readonly remoteUrl?: string;
    readonly lastSeenAt: string;
}
export interface ShellSessionState {
    readonly schemaVersion: 1;
    readonly sessionId: string;
    readonly currentDirectory?: string;
    readonly previousDirectory?: string;
    readonly updatedAt: string;
    readonly pid?: number;
}
export interface PendingRemovalOperation {
    readonly schemaVersion: 1;
    readonly kind: "remove-current";
    readonly token: string;
    readonly repositoryCommonDir: string;
    readonly targetPath: string;
    readonly targetHead: string;
    readonly targetBranch?: string;
    readonly targetStatusFingerprint: string;
    readonly targetIgnoredFingerprint: string;
    readonly safeDestination: string;
    readonly safeDisplay: string;
    readonly discard: boolean;
    readonly deleteBranch: boolean;
    readonly discardBranch: boolean;
    readonly unlock: boolean;
    readonly createdAt: string;
}
export interface PendingReviewRefreshOperation {
    readonly schemaVersion: 1;
    readonly kind: "review-refresh";
    readonly token: string;
    readonly repositoryCommonDir: string;
    readonly targetPath: string;
    readonly targetHead: string;
    readonly safeDestination: string;
    readonly safeDisplay: string;
    readonly selector: string;
    readonly review: ReviewMetadata;
    readonly createdAt: string;
}
export type PendingOperation = PendingRemovalOperation | PendingReviewRefreshOperation;
//# sourceMappingURL=types.d.ts.map