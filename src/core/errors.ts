// Distinct codes so scripts and the shell wrapper can branch on the kind of failure.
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
  // The conventional 128 + SIGINT.
  interrupted: 130,
  // Not a failure. It tells the shell wrapper to cd first, then run `acre __resume`.
  resume: 194,
} as const;

export type ExitCodeValue = (typeof ExitCode)[keyof typeof ExitCode];

// Carries a stable code and an exit status, so the UI can render it and the CLI can exit on it.
export class AcreError extends Error {
  public constructor(
    public readonly code: string,
    message: string,
    public readonly exitCode: ExitCodeValue,
    // Structured context for --json, which keeps the message itself plain English.
    public readonly details: Readonly<Record<string, unknown>> = {},
    // Not `cause`: Error already owns that name, and we want this in the JSON payload.
    public readonly causeValue?: unknown,
  ) {
    super(message);
    this.name = "AcreError";
  }
}

// Returns never, so call sites can use it in expression position and TS still narrows.
export function fail(
  code: string,
  message: string,
  exitCode: ExitCodeValue,
  details: Readonly<Record<string, unknown>> = {},
  causeValue?: unknown,
): never {
  throw new AcreError(code, message, exitCode, details, causeValue);
}

export function isAcreError(value: unknown): value is AcreError {
  return value instanceof AcreError;
}
