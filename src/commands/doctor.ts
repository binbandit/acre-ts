import type { CommandContext } from "../core/context.js";
import type { DoctorOptions, Repository } from "../core/types.js";
import { tryRepository, loadKnownRepositoryScope } from "../core/scope.js";
import { runGit, runProcess, decodeUtf8 } from "../git/runner.js";
import { ghVersion } from "../git/provider.js";
import { pruneWorktrees, repairWorktrees } from "../git/worktrees.js";
import { acquireRepositoryLock } from "../state/lock.js";
import { configRoot, runtimeRoot, stateRoot } from "../state/paths.js";
import { ensurePrivateDirectory, isWritableDirectory } from "../utils/fs.js";
import { confirm } from "../ui/prompt.js";
import { ExitCode, fail } from "../core/errors.js";
import { escapeMarkup } from "../ui/markup.js";

interface DoctorCheck {
  readonly id: string;
  readonly level: "ok" | "warning" | "error";
  readonly label: string;
  readonly detail?: string;
  readonly repositoryId?: string;
}

interface RepairAction {
  readonly repository: Repository;
  readonly kind: "prune" | "repair";
  readonly description: string;
  readonly paths: readonly string[];
}

export async function commandDoctor(context: CommandContext, options: DoctorOptions): Promise<number> {
  const checks: DoctorCheck[] = [];
  const repairs: RepairAction[] = [];

  const git = await gitVersion();
  checks.push(git
    ? { id: "git", level: "ok", label: "Git", detail: git }
    : { id: "git", level: "error", label: "Git", detail: "executable not found" });

  const gh = await ghVersion();
  checks.push(gh
    ? { id: "gh", level: "ok", label: "GitHub CLI", detail: gh }
    : { id: "gh", level: "warning", label: "GitHub CLI", detail: "not installed; review is unavailable" });

  for (const [id, label, directory] of [
    ["config", "Config directory", configRoot()],
    ["state", "State directory", stateRoot()],
    ["runtime", "Runtime directory", runtimeRoot()],
  ] as const) {
    try {
      await ensurePrivateDirectory(directory);
      checks.push(await isWritableDirectory(directory)
        ? { id, level: "ok", label, detail: directory }
        : { id, level: "error", label, detail: `${directory} is not writable` });
    } catch (error) {
      checks.push({ id, level: "error", label, detail: error instanceof Error ? error.message : String(error) });
    }
  }

  checks.push(context.shellBridge.active
    ? { id: "shell", level: "ok", label: "Shell integration", detail: "active" }
    : { id: "shell", level: "warning", label: "Shell integration", detail: "not active in this shell" });

  const localRepository = context.global.all ? undefined : await tryRepository(context);
  const repositories = context.global.all
    ? await loadKnownRepositoryScope()
    : localRepository ? [localRepository] : [];

  for (const repository of repositories) {
    const capability = await runGit(repository.effectiveDirectory, ["worktree", "list", "--porcelain", "-z"], {
      optionalLocks: true,
      timeoutMs: 10_000,
    });
    checks.push(capability.status === 0
      ? { id: `worktree-capability:${repository.id}`, level: "ok", label: `${repository.name}: worktree porcelain`, repositoryId: repository.id }
      : { id: `worktree-capability:${repository.id}`, level: "error", label: `${repository.name}: worktree porcelain`, detail: decodeUtf8(capability.stderr).trim(), repositoryId: repository.id });

    const unhealthy = repository.worktrees.filter((worktree) => worktree.health !== "healthy");
    if (unhealthy.length === 0) {
      checks.push({ id: `health:${repository.id}`, level: "ok", label: `${repository.name}: ${repository.worktrees.length} worktrees`, repositoryId: repository.id });
    } else {
      for (const worktree of unhealthy) {
        checks.push({
          id: `worktree:${repository.id}:${worktree.path}`,
          level: worktree.health === "missing" || worktree.health === "prunable" ? "warning" : "error",
          label: `${repository.name}: ${worktree.branch ?? worktree.path}`,
          detail: worktree.health,
          repositoryId: repository.id,
        });
      }
    }

    const prunePreview = await pruneWorktrees(repository, true);
    if (prunePreview.ok && prunePreview.output) {
      repairs.push({ repository, kind: "prune", description: `Prune stale registrations in ${repository.name}`, paths: [] });
    }
    const repairPaths = repository.worktrees
      .filter((worktree) => worktree.health === "broken" && !worktree.bare)
      .map((worktree) => worktree.path);
    if (repairPaths.length > 0) {
      repairs.push({ repository, kind: "repair", description: `Repair ${repairPaths.length} worktree link(s) in ${repository.name}`, paths: repairPaths });
    }
  }

  if (!options.repair) {
    renderDoctorReport(context, checks, repositories.length);
    return checks.some((check) => check.level === "error") ? 7 : 0;
  }

  if (repairs.length === 0) {
    if (context.outputMode === "json") context.renderer.json({ ok: true, checks, repairs: [] });
    else context.renderer.success(`<bold>Nothing needs repair</bold>

Acre found no conservative repair it can apply safely.`);
    return 0;
  }

  if (context.outputMode === "json" && !options.yes) {
    fail(
      "ACRE_CONFIRMATION_REQUIRED",
      "doctor --repair requires --yes when used with --json.",
      ExitCode.refused,
      { repairs: repairs.map(serializeRepair) },
    );
  }

  if (context.outputMode !== "json") context.renderer.success(`<bold>Repair plan</bold>

${repairs.map((repair) => `  <blue>${escapeMarkup(repair.description)}</blue>`).join("\n")}

Acre will not delete a worktree directory or branch.`);
  if (!options.yes) {
    if (!context.interactive || !(await confirm(context.renderer, `<bold>Apply these repairs?</bold> `, false))) {
      context.renderer.success(`<bold>Nothing was changed.</bold>`);
      return 0;
    }
  }

  const completed: string[] = [];
  const failed: string[] = [];
  for (const repair of repairs) {
    const lock = await acquireRepositoryLock(repair.repository.id, "acre doctor --repair");
    try {
      const result = repair.kind === "prune"
        ? await pruneWorktrees(repair.repository, false)
        : await repairWorktrees(repair.repository, repair.paths);
      if (result.ok) completed.push(repair.description);
      else failed.push(`${repair.description}: ${result.output}`);
    } finally {
      await lock.release();
    }
  }

  if (context.outputMode === "json") {
    context.renderer.json({
      ok: failed.length === 0,
      checks,
      repairs: repairs.map(serializeRepair),
      completed,
      failed,
    }, failed.length > 0);
    return failed.length === 0 ? 0 : ExitCode.git;
  }

  if (failed.length === 0) {
    context.renderer.success(`<bold><green>Repaired Acre state</green></bold>

${completed.map((item) => `  ${escapeMarkup(item)}`).join("\n")}`);
    return 0;
  }
  context.renderer.error(`<bold><yellow>Completed ${completed.length} repairs; ${failed.length} failed</yellow></bold>

${failed.map((item) => `  ${escapeMarkup(item)}`).join("\n")}`);
  return ExitCode.git;
}

function renderDoctorReport(context: CommandContext, checks: readonly DoctorCheck[], repositoryCount: number): void {
  if (context.outputMode === "json") {
    context.renderer.json({ ok: !checks.some((check) => check.level === "error"), checks, repository_count: repositoryCount });
    return;
  }
  const healthy = checks.every((check) => check.level === "ok");
  const heading = healthy ? `<bold><green>Acre is healthy</green></bold>` : `<bold>Acre doctor</bold>`;
  const rows = checks.map((check) => {
    const icon = check.level === "ok" ? "<green>✓</green>" : check.level === "warning" ? "<yellow>!</yellow>" : "<red>✗</red>";
    return `  ${icon} ${escapeMarkup(check.label)}${check.detail ? `\n      <dim>${escapeMarkup(check.detail)}</dim>` : ""}`;
  }).join("\n");
  context.renderer.success(`${heading}

${rows}`);
}

function serializeRepair(repair: RepairAction): unknown {
  return { repository: repair.repository.name, kind: repair.kind, description: repair.description, paths: repair.paths };
}

async function gitVersion(): Promise<string | undefined> {
  try {
    const result = await runProcess("git", ["--version"], { timeoutMs: 5_000 });
    return result.status === 0 ? decodeUtf8(result.stdout).trim() : undefined;
  } catch {
    return undefined;
  }
}
