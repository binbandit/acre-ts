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
} as const;

export type ExitCodeValue = (typeof ExitCode)[keyof typeof ExitCode];

export interface ErrorDetails {
  readonly [key: string]: unknown;
}

export class AcreError extends Error {
  public readonly code: string;
  public readonly exitCode: ExitCodeValue;
  public readonly details: ErrorDetails;
  public readonly causeValue?: unknown;

  public constructor(
    code: string,
    message: string,
    exitCode: ExitCodeValue,
    details: ErrorDetails = {},
    causeValue?: unknown,
  ) {
    super(message);
    this.name = "AcreError";
    this.code = code;
    this.exitCode = exitCode;
    this.details = details;
    this.causeValue = causeValue;
  }
}

export function fail(
  code: string,
  message: string,
  exitCode: ExitCodeValue,
  details: ErrorDetails = {},
  causeValue?: unknown,
): never {
  throw new AcreError(code, message, exitCode, details, causeValue);
}

export function isAcreError(value: unknown): value is AcreError {
  return value instanceof AcreError;
}

