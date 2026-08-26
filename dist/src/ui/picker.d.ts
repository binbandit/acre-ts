import type { Renderer } from "./renderer.js";
export interface PickerRow<T> {
    readonly value: T;
    readonly primary: string;
    readonly secondary?: string;
    readonly current?: boolean;
}
export type PickerResult<T> = {
    readonly kind: "selected";
    readonly value: T;
} | {
    readonly kind: "cancelled";
} | {
    readonly kind: "interrupted";
};
export declare function pickOne<T>(renderer: Renderer, title: string, action: string, rows: readonly PickerRow<T>[]): Promise<PickerResult<T>>;
//# sourceMappingURL=picker.d.ts.map