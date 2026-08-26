import type { GlobalOptions, OutputMode } from "./types.js";
import { Renderer } from "../ui/renderer.js";
export interface ShellBridge {
    readonly active: boolean;
    readonly directiveFile?: string;
    readonly sessionId?: string;
}
export interface CommandContext {
    readonly global: GlobalOptions;
    readonly outputMode: OutputMode;
    readonly interactive: boolean;
    readonly cwd: string;
    readonly env: NodeJS.ProcessEnv;
    readonly renderer: Renderer;
    readonly shellBridge: ShellBridge;
}
export declare function createContext(global: GlobalOptions): CommandContext;
//# sourceMappingURL=context.d.ts.map