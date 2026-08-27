import { spawn } from "node:child_process";
import type { ProcessResult } from "../core/types.js";
import { AcreError, ExitCode } from "../core/errors.js";

export interface RunOptions {
  readonly cwd?: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly stdin?: string | Buffer;
  readonly timeoutMs?: number;
  // Non-zero exits that mean something rather than failing. git uses 1 for "no match" all over.
  readonly acceptedStatuses?: readonly number[];
}

// Every subprocess goes through here, so failures come back as AcreError with the stderr attached.
export async function runProcess(
  executable: string,
  args: readonly string[],
  options: RunOptions = {},
): Promise<ProcessResult> {
  const started = performance.now();
  return new Promise<ProcessResult>((resolve, reject) => {
    const child = spawn(executable, [...args], {
      cwd: options.cwd,
      env: options.env ?? process.env,
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    let signal: NodeJS.Signals | undefined;
    let timer: NodeJS.Timeout | undefined;

    if (options.timeoutMs) {
      // SIGTERM first, then SIGKILL a second later if it's still there.
      timer = setTimeout(() => {
        signal = "SIGTERM";
        child.kill("SIGTERM");
        setTimeout(() => child.kill("SIGKILL"), 1_000).unref();
      }, options.timeoutMs);
      // unref so a pending timer can't hold the process open after the work is done.
      timer.unref();
    }

    child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => stderr.push(chunk));
    child.on("error", (error) => {
      if (timer) clearTimeout(timer);
      reject(new AcreError(
        "ACRE_PROCESS_START_FAILED",
        `Could not start ${executable}.`,
        ExitCode.environment,
        { executable, args, cwd: options.cwd },
        error,
      ));
    });
    child.on("close", (status, closeSignal) => {
      if (timer) clearTimeout(timer);
      const result: ProcessResult = {
        argv: [executable, ...args],
        ...(options.cwd ? { cwd: options.cwd } : {}),
        // null status means it died on a signal, which is a failure as far as callers care.
        status: status ?? 1,
        stdout: Buffer.concat(stdout),
        stderr: Buffer.concat(stderr),
        ...(closeSignal ?? signal ? { signal: (closeSignal ?? signal) as NodeJS.Signals } : {}),
        durationMs: performance.now() - started,
      };
      // Only 0 by default. Anything else is an error unless the caller said otherwise.
      const accepted = options.acceptedStatuses ?? [0];
      if (accepted.includes(result.status)) {
        resolve(result);
        return;
      }
      reject(processFailure(result));
    });

    // Always close stdin, or a child that reads it waits forever.
    if (options.stdin !== undefined) child.stdin.end(options.stdin);
    else child.stdin.end();
  });
}

export async function runGit(args: readonly string[], options: RunOptions = {}): Promise<ProcessResult> {
  return runProcess("git", args, options);
}

// For handing the terminal to a child (an editor, a shell). No capture, no error wrapping.
export async function runPassthrough(
  executable: string,
  args: readonly string[],
  cwd: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    const child = spawn(executable, [...args], { cwd, env, stdio: "inherit", windowsHide: false });
    child.on("error", reject);
    child.on("close", (status, signal) => {
      // Ctrl-C in the child isn't our failure, so report it the way a shell would.
      if (signal === "SIGINT") resolve(130);
      else resolve(status ?? 1);
    });
  });
}

export function decode(result: ProcessResult): string {
  return result.stdout.toString("utf8").trim();
}

// git's stderr is usually better than anything we'd write, so lead with it when there is any.
function processFailure(result: ProcessResult): AcreError {
  const stderr = result.stderr.toString("utf8").trim();
  const message = stderr || `${result.argv[0]} exited with status ${result.status}.`;
  return new AcreError(
    result.argv[0] === "git" ? "ACRE_GIT_FAILED" : "ACRE_PROCESS_FAILED",
    message,
    result.argv[0] === "git" ? ExitCode.git : ExitCode.environment,
    { argv: result.argv, cwd: result.cwd, status: result.status, stderr },
  );
}
