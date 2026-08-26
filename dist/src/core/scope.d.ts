import type { CommandContext } from "./context.js";
import type { Repository } from "./types.js";
export declare function requireRepository(context: CommandContext): Promise<Repository>;
export declare function tryRepository(context: CommandContext): Promise<Repository | undefined>;
export declare function loadKnownRepositoryScope(): Promise<Repository[]>;
export declare function resolveScope(context: CommandContext, all: boolean): Promise<Repository[]>;
//# sourceMappingURL=scope.d.ts.map