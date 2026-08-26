import type { CommandContext } from "../core/context.js";
import { runProcess, decodeUtf8 } from "../git/runner.js";
import { buildCommit, buildDate, version } from "../version.js";
import { escapeMarkup } from "../ui/markup.js";

export async function commandVersion(context: CommandContext, short: boolean): Promise<number> {
  if (short) {
    context.renderer.raw(`acre ${version}\n`);
    return 0;
  }
  const git = await detectedGitVersion();
  const target = `${process.arch}-${process.platform}`;
  if (context.outputMode === "json") {
    context.renderer.json({
      ok: true,
      name: "acre",
      version,
      commit: buildCommit,
      built: buildDate,
      runtime: target,
      node: process.version,
      git: git ?? null,
    });
  } else {
    context.renderer.success(`<bold>acre ${version}</bold>
commit   <dim>${escapeMarkup(buildCommit)}</dim>
built    <dim>${escapeMarkup(buildDate)}</dim>
runtime  <dim>${escapeMarkup(target)} · Node ${escapeMarkup(process.version)}</dim>
Git      <dim>${escapeMarkup(git ?? "not found")}</dim>`);
  }
  return 0;
}

async function detectedGitVersion(): Promise<string | undefined> {
  try {
    const result = await runProcess("git", ["--version"], { timeoutMs: 5_000 });
    return result.status === 0 ? decodeUtf8(result.stdout).trim().replace(/^git version\s+/, "") : undefined;
  } catch {
    return undefined;
  }
}
