import { readFile, readlink, readdir } from "node:fs/promises";
import path from "node:path";
import type { ProcessUse } from "../core/types.js";
import { isInside } from "../utils/paths.js";
import { runProcess } from "../git/runner.js";

export async function findProcessesUsingPath(
  targetPath: string,
  ignoredPids: readonly number[] = [],
): Promise<readonly ProcessUse[]> {
  if (process.platform === "linux") return findLinuxProcesses(targetPath, ignoredPids);
  if (process.platform === "darwin") return findMacProcesses(targetPath, ignoredPids);
  return [];
}

async function findLinuxProcesses(targetPath: string, ignoredPids: readonly number[]): Promise<readonly ProcessUse[]> {
  const ignored = new Set([process.pid, ...ignoredPids]);
  const result: ProcessUse[] = [];
  let entries: string[];
  try { entries = await readdir("/proc"); } catch { return []; }
  for (const entry of entries) {
    if (!/^\d+$/.test(entry)) continue;
    const pid = Number.parseInt(entry, 10);
    if (ignored.has(pid)) continue;
    try {
      const cwd = await readlink(`/proc/${pid}/cwd`);
      if (!isInside(targetPath, cwd)) continue;
      const command = (await readFile(`/proc/${pid}/comm`, "utf8")).trim();
      result.push({ pid, command: command || `pid ${pid}`, cwd });
    } catch {
      // Processes can disappear or be inaccessible between reads.
    }
  }
  return result.sort((a, b) => a.pid - b.pid);
}

async function findMacProcesses(targetPath: string, ignoredPids: readonly number[]): Promise<readonly ProcessUse[]> {
  try {
    const result = await runProcess("lsof", ["-a", "-d", "cwd", "-F", "pcn"], {
      acceptedStatuses: [0, 1],
      timeoutMs: 10_000,
    });
    const ignored = new Set([process.pid, ...ignoredPids]);
    const rows: ProcessUse[] = [];
    let pid: number | undefined;
    let command = "";
    for (const line of result.stdout.toString("utf8").split(/\r?\n/)) {
      if (line.startsWith("p")) pid = Number.parseInt(line.slice(1), 10);
      else if (line.startsWith("c")) command = line.slice(1);
      else if (line.startsWith("n") && pid && !ignored.has(pid)) {
        const cwd = line.slice(1);
        if (isInside(targetPath, cwd)) rows.push({ pid, command: command || `pid ${pid}`, cwd });
      }
    }
    return rows;
  } catch {
    return [];
  }
}
