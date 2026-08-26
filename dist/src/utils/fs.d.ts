export declare function exists(target: string): Promise<boolean>;
export declare function lexists(target: string): Promise<boolean>;
export declare function isDirectory(target: string): Promise<boolean>;
export declare function isAccessibleDirectory(target: string): Promise<boolean>;
export declare function isWritableDirectory(target: string): Promise<boolean>;
export declare function ensurePrivateDirectory(target: string): Promise<void>;
export declare function writeFileAtomic(target: string, data: string | Buffer, mode?: number): Promise<void>;
export declare function readJsonFile<T>(target: string): Promise<T | undefined>;
export declare function writeJsonFileAtomic(target: string, value: unknown): Promise<void>;
export declare function removeIfExists(target: string): Promise<void>;
export declare function nearestExistingParent(target: string): Promise<string | undefined>;
export declare function readUtf8(target: string): Promise<string | undefined>;
//# sourceMappingURL=fs.d.ts.map