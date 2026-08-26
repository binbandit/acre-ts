export interface RendererOptions {
    readonly json: boolean;
    readonly noColor: boolean;
    readonly plain: boolean;
    readonly stdoutIsTty: boolean;
    readonly stderrIsTty: boolean;
}
export declare class Renderer {
    #private;
    constructor(options: RendererOptions);
    success(markup: string): void;
    warning(markup: string): void;
    error(markup: string): void;
    progress(markup: string): void;
    prompt(markup: string): string;
    json(value: unknown, error?: boolean): void;
    raw(value: string | Buffer, error?: boolean): void;
    format(markup: string, stream?: "stdout" | "stderr"): string;
}
//# sourceMappingURL=renderer.d.ts.map