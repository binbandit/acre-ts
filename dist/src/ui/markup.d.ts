export interface MarkupOptions {
    readonly enabled: boolean;
    readonly color: boolean;
    readonly attributes: boolean;
    readonly plain: boolean;
}
export declare function escapeMarkup(value: string): string;
export declare function stripMarkup(input: string): string;
export declare function renderMarkup(input: string, options: MarkupOptions): string;
//# sourceMappingURL=markup.d.ts.map