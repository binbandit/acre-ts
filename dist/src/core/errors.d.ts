export declare const ExitCode: {
    readonly success: 0;
    readonly internal: 1;
    readonly usage: 2;
    readonly environment: 3;
    readonly notFound: 4;
    readonly conflict: 5;
    readonly refused: 6;
    readonly git: 7;
    readonly network: 8;
    readonly interrupted: 130;
    readonly resume: 194;
};
export type ExitCodeValue = (typeof ExitCode)[keyof typeof ExitCode];
export interface ErrorDetails {
    readonly [key: string]: unknown;
}
export declare class AcreError extends Error {
    readonly code: string;
    readonly exitCode: ExitCodeValue;
    readonly details: ErrorDetails;
    readonly causeValue?: unknown;
    constructor(code: string, message: string, exitCode: ExitCodeValue, details?: ErrorDetails, causeValue?: unknown);
}
export declare function fail(code: string, message: string, exitCode: ExitCodeValue, details?: ErrorDetails, causeValue?: unknown): never;
export declare function isAcreError(value: unknown): value is AcreError;
//# sourceMappingURL=errors.d.ts.map