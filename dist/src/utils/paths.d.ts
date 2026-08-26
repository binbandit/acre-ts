export declare function expandHome(value: string): string;
export declare function canonical(target: string): Promise<string>;
export declare function isInside(parent: string, child: string): boolean;
export declare function displayPath(target: string): string;
export declare function branchSlug(branch: string, existingLeaves?: ReadonlySet<string>): string;
export interface HostedRemote {
    readonly host: string;
    readonly owner: string;
    readonly repo: string;
}
export declare function parseHostedRemote(remoteUrl: string): HostedRemote | undefined;
export declare function redactRemoteUrl(remoteUrl: string): string;
//# sourceMappingURL=paths.d.ts.map