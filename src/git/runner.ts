import { spawn } from "node:child_process";
import process from "node:process";
import type { ProcessResult } from "../core/types.js";

export interface RunOptions {
  readonly cwd?: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly stdin?: "inherit" | "ignore";
  readonly stdout?: "capture" | "inherit";
  readonly stderr?: "capture" | "inherit";
  readonly timeoutMs?: number;
  readonly optionalLocks?: boolean;
  readonly terminalPrompt?: boolean;
}

export async function runProcess(
  executable: string,
  args: readonly string[],
  options: RunOptions = {},
): Promise<ProcessResult> {
  const started = performance.now();
  const stdoutChunks: Buffer[] = [];
  const stderrChunks: Buffer[] = [];

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    ...options.env,
    GIT_PAGER: "cat",
    PAGER: "cat",
    NO_COLOR: "1",
  };
  if (options.optionalLocks) env.GIT_OPTIONAL_LOCKS = "0";
  if (options.terminalPrompt === false) env.GIT_TERMINAL_PROMPT = "0";

  const child = spawn(executable, [...args], {
    cwd: options.cwd,
    env,
    stdio: [
      options.stdin === "inherit" ? "inherit" : "ignore",
      options.stdout === "inherit" ? "inherit" : "pipe",
      options.stderr === "inherit" ? "inherit" : "pipe",
    ],
    windowsHide: true,
    detached: false,
  });

  child.stdout?.on("data", (chunk: Buffer) => stdoutChunks.push(Buffer.from(chunk)));
  child.stderr?.on("data", (chunk: Buffer) => stderrChunks.push(Buffer.from(chunk)));

  let timedOut = false;
  const timer = options.timeoutMs
    ? setTimeout(() => {
        timedOut = true;
        terminateChild(child.pid);
      }, options.timeoutMs)
    : undefined;
  timer?.unref();

  return new Promise<ProcessResult>((resolve, reject) => {
    child.once("error", (error) => {
      if (timer) clearTimeout(timer);
      reject(error);
    });
    child.once("close", (code, signal) => {
      if (timer) clearTimeout(timer);
      const status = timedOut ? 124 : (code ?? signalExitCode(signal));
      resolve({
        argv: [executable, ...args],
        cwd: options.cwd,
        status,
        stdout: Buffer.concat(stdoutChunks),
        stderr: Buffer.concat(stderrChunks),
        signal: signal ?? undefined,
        durationMs: performance.now() - started,
      });
    });
  });
}

export async function runGit(
  cwd: string,
  args: readonly string[],
  options: Omit<RunOptions, "cwd"> = {},
): Promise<ProcessResult> {
  return runProcess("git", ["-C", cwd, ...args], { ...options, cwd });
}

export async function runGh(
  cwd: string,
  args: readonly string[],
  options: Omit<RunOptions, "cwd"> = {},
): Promise<ProcessResult> {
  return runProcess("gh", args, { ...options, cwd });
}

export function decodeUtf8(buffer: Buffer): string {
  return buffer.toString("utf8");
}


function terminateChild(pid: number | undefined): void {
  if (!pid) return;
  try {
    process.kill(pid, "SIGTERM");
  } catch {
    // Child has already exited.
  }
}

function signalExitCode(signal: NodeJS.Signals | null): number {
  switch (signal) {
    case "SIGINT": return 130;
    case "SIGQUIT": return 131;
    case "SIGKILL": return 137;
    case "SIGTERM": return 143;
    default: return signal ? 128 : 1;
  }
}
