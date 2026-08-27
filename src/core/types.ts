export type SupportedShell = "bash" | "zsh" | "fish" | "powershell";
export type OutputMode = "human" | "json";
// untrusted means a cross-repo PR. That code never gets pooled for reuse.
export type TrustLevel = "trusted" | "untrusted";
export type TargetKind = "worktree" | "local-branch" | "remote-branch" | "pull-request" | "new-branch";
// external is a worktree the user made themselves. Acre tracks it but won't destroy it.
export type WorkspaceOwnership = "acre" | "external";
export type WorkspaceStatus = "active" | "idle" | "retained" | "broken";
// warm/cold is about whether the cache roots are populated. ready means the required ones all are.
export type EnvironmentState = "ready" | "warm" | "cold" | "unknown";

export interface GlobalOptions {
  readonly directory?: string;
  readonly json: boolean;
  readonly noColor: boolean;
  readonly plain: boolean;
  readonly verbose: boolean;
}

export interface CommandContext {
  readonly cwd: string;
  readonly env: NodeJS.ProcessEnv;
  readonly interactive: boolean;
  readonly outputMode: OutputMode;
  readonly global: GlobalOptions;
  readonly shell: ShellBridge;
}

export interface ShellBridge {
  readonly active: boolean;
  readonly directiveFile?: string;
  readonly sessionId?: string;
  readonly pid?: number;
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

export interface Repository {
  readonly id: string;
  readonly name: string;
  readonly topLevel: string;
  readonly gitDir: string;
  readonly commonDir: string;
  readonly remote?: string;
  readonly remoteUrl?: string;
  readonly defaultBranch?: string;
  readonly currentWorktree?: GitWorktree;
  readonly worktrees: readonly GitWorktree[];
}

export interface GitWorktree {
  readonly path: string;
  readonly head: string;
  readonly branch?: string;
  readonly branchRef?: string;
  readonly detached: boolean;
  readonly bare: boolean;
  readonly locked: boolean;
  readonly lockReason?: string;
  // git kept the record, but the directory is gone.
  readonly prunable: boolean;
  readonly pruneReason?: string;
  // git lists the main worktree first, which is the only way we know.
  readonly isMain: boolean;
  // Not from git. We stat the path ourselves, see withExistence.
  readonly exists: boolean;
}

export interface GitRef {
  readonly fullName: string;
  readonly shortName: string;
  readonly oid: string;
  readonly kind: "local" | "remote";
  readonly remote?: string;
  readonly upstream?: string;
}

export interface PullRequestTarget {
  readonly number: number;
  readonly title: string;
  readonly author: string;
  readonly url: string;
  readonly baseRefName: string;
  readonly headRefName: string;
  readonly headOid: string;
  readonly repository: string;
  // A fork. The head is code we didn't write, which is what drives the trust level.
  readonly crossRepository: boolean;
}

// What a selector resolved to, before any workspace exists for it.
export interface ResolvedTarget {
  readonly kind: TargetKind;
  readonly displayName: string;
  readonly oid: string;
  readonly trust: TrustLevel;
  readonly existingWorktree?: GitWorktree;
  readonly localBranch?: string;
  readonly remoteBranch?: string;
  readonly remote?: string;
  readonly baseRef?: string;
  readonly pullRequest?: PullRequestTarget;
}

export interface EcosystemDefinition {
  readonly id: string;
  readonly label: string;
  readonly fingerprintFiles: readonly string[];
  readonly cacheRoots: readonly string[];
  readonly requiredRoots: readonly string[];
  readonly seedFiles: readonly string[];
}

// What this repo needs installed, worked out from the files in the tree.
export interface EnvironmentPlan {
  // Moves when the lockfiles do, which is how we know a pooled slot's caches are still good.
  readonly fingerprint: string;
  readonly ecosystems: readonly EcosystemDefinition[];
  readonly cacheRoots: readonly string[];
  readonly requiredRoots: readonly string[];
  readonly seedFiles: readonly string[];
  // Native modules aren't portable, so a plan from another OS or arch can't be reused.
  readonly platformKey: string;
}

export interface EnvironmentSnapshot {
  readonly fingerprint: string;
  readonly state: EnvironmentState;
  readonly cacheRoots: readonly string[];
  readonly requiredRoots: readonly string[];
  readonly presentRoots: readonly string[];
  readonly source?: string;
  readonly clonedFiles?: number;
  readonly clonedBytes?: number;
  // reflink is the fast path: copy-on-write, so duplicating node_modules costs almost nothing.
  readonly cloneMode?: "reflink" | "copy" | "reuse" | "none";
}

export interface RepositoryState {
  readonly schemaVersion: 1;
  readonly repositoryId: string;
  readonly repositoryCommonDir: string;
  readonly repositoryName: string;
  readonly updatedAt: string;
  // Branch or PR to directory, so the same target keeps the same path between sessions.
  readonly targetPaths: Readonly<Record<string, string>>;
  readonly slots: readonly WorkspaceSlot[];
  readonly workspaces: readonly WorkspaceRecord[];
  readonly leases: readonly WorkspaceLease[];
}

export interface WorkspaceSlot {
  readonly id: string;
  readonly path: string;
  readonly status: WorkspaceStatus;
  readonly environment?: EnvironmentSnapshot;
  readonly createdAt: string;
  readonly lastUsedAt: string;
}

export interface WorkspaceRecord {
  readonly id: string;
  readonly repositoryId: string;
  readonly path: string;
  readonly ownership: WorkspaceOwnership;
  readonly status: WorkspaceStatus;
  readonly slotId?: string;
  readonly target: StoredTarget;
  readonly trust: TrustLevel;
  readonly environment?: EnvironmentSnapshot;
  // Gitignored files present when we handed it over, so we can spot new ones on the way back.
  readonly baselineIgnored: readonly string[];
  readonly seededPaths?: readonly string[];
  // Hashed at handover, so we can tell an edited .env from an untouched copy.
  readonly baselineSeedFiles: readonly SeedFileSnapshot[];
  readonly activatedAt: string;
  readonly lastUsedAt: string;
}

// The part of a ResolvedTarget worth writing to disk.
export interface StoredTarget {
  readonly kind: TargetKind;
  readonly displayName: string;
  readonly oid: string;
  readonly localBranch?: string;
  readonly remoteBranch?: string;
  readonly pullRequest?: PullRequestTarget;
}

export interface SeedFileSnapshot {
  readonly path: string;
  readonly hash: string;
}

export interface WorkspaceLease {
  readonly id: string;
  readonly workspaceId: string;
  readonly holder: string;
  readonly pid?: number;
  readonly sessionId?: string;
  readonly acquiredAt: string;
  readonly updatedAt: string;
}

export interface MaterializedWorkspace {
  readonly repository: Repository;
  readonly target: ResolvedTarget;
  readonly workspace: WorkspaceRecord;
  readonly path: string;
  readonly created: boolean;
  readonly reused: boolean;
  readonly elapsedMs: number;
}

export interface WorkingTreeStatus {
  readonly staged: number;
  readonly modified: number;
  readonly untracked: number;
  readonly conflicted: number;
  readonly entries: readonly StatusEntry[];
  readonly dirty: boolean;
  // Cheap way to notice the tree changed while we were busy doing something else.
  readonly fingerprint: string;
}

export interface StatusEntry {
  readonly path: string;
  readonly originalPath?: string;
  // The two porcelain-v2 status characters: staged, then unstaged.
  readonly index: string;
  readonly worktree: string;
  readonly kind: "changed" | "untracked";
}

export interface ProcessUse {
  readonly pid: number;
  readonly command: string;
  readonly cwd?: string;
}

export interface DoneAssessment {
  readonly workspace: WorkspaceRecord;
  readonly status: WorkingTreeStatus;
  readonly operation?: string;
  readonly newIgnored: readonly string[];
  readonly changedSeedFiles: readonly string[];
  readonly leases: readonly WorkspaceLease[];
  readonly processes: readonly ProcessUse[];
  // The verdict. reasons is what we show the user when it's false.
  readonly safe: boolean;
  readonly reasons: readonly string[];
}

export interface PendingDoneOperation {
  readonly schemaVersion: 1;
  readonly kind: "done";
  readonly token: string;
  readonly repositoryCommonDir: string;
  readonly workspaceId: string;
  // Rechecked on resume. If either moved, something happened while the shell was relocating.
  readonly expectedHead: string;
  readonly expectedStatusFingerprint: string;
  readonly safeDestination: string;
  readonly currentSessionId?: string;
  readonly createdAt: string;
}

export interface KnownRepository {
  readonly id: string;
  readonly name: string;
  readonly commonDir: string;
  readonly topLevel: string;
  readonly remoteUrl?: string;
  readonly lastSeenAt: string;
}

export interface ShellSessionState {
  readonly schemaVersion: 1;
  readonly id: string;
  readonly currentDirectory?: string;
  readonly previousDirectory?: string;
  readonly pid?: number;
  readonly updatedAt: string;
}

export interface AcreConfig {
  readonly schemaVersion: 1;
  readonly root: string;
  readonly pool: {
    readonly minSlots: number;
    readonly maxSlots: number;
    readonly replenish: boolean;
    readonly idleRetentionDays: number;
  };
  readonly environment: {
    readonly cacheRoots: readonly string[];
    readonly requiredRoots: readonly string[];
    readonly seedFiles: readonly string[];
    readonly excludedRoots: readonly string[];
  };
  readonly safety: {
    readonly detectProcesses: boolean;
    readonly blockUnknownIgnoredFiles: boolean;
  };
}

export interface RepoConfig {
  readonly environment?: {
    readonly cacheRoots?: readonly string[];
    readonly requiredRoots?: readonly string[];
    readonly seedFiles?: readonly string[];
    readonly excludedRoots?: readonly string[];
  };
}
