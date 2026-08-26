export const ExitCode = {
    success: 0,
    internal: 1,
    usage: 2,
    environment: 3,
    notFound: 4,
    conflict: 5,
    refused: 6,
    git: 7,
    network: 8,
    interrupted: 130,
    resume: 194,
};
export class AcreError extends Error {
    code;
    exitCode;
    details;
    causeValue;
    constructor(code, message, exitCode, details = {}, causeValue) {
        super(message);
        this.name = "AcreError";
        this.code = code;
        this.exitCode = exitCode;
        this.details = details;
        this.causeValue = causeValue;
    }
}
export function fail(code, message, exitCode, details = {}, causeValue) {
    throw new AcreError(code, message, exitCode, details, causeValue);
}
export function isAcreError(value) {
    return value instanceof AcreError;
}
//# sourceMappingURL=errors.js.map