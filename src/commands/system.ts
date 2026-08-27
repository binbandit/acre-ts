import type { CommandContext } from "../core/types.js";
import { discoverRepository } from "../git/repository.js";
import { decode, runGit } from "../git/runner.js";
import { warmRepository } from "../pool/broker.js";
import { gcRepository, repairRepositoryState } from "../pool/maintenance.js";
import { loadConfig } from "../state/config.js";
import { loadRepositoryState } from "../state/repository-state.js";
import { Renderer } from "../ui/renderer.js";

// `acre system warm`: build the pool up front, so the first open of the day is instant too.
export async function commandSystemWarm(context: CommandContext, slots?: string): Promise<number> {
  const config = await loadConfig(context.env);
  const repository = await discoverRepository(context.cwd);
  // A non-numeric --slots falls back to the configured minimum rather than failing the command.
  const count = slots ? Number.parseInt(slots, 10) : config.pool.minSlots;
  const created = await warmRepository(config, repository, Number.isFinite(count) ? Math.max(0, count) : config.pool.minSlots);
  const renderer = new Renderer(context);
  if (context.global.json) renderer.json({ ok: true, created: created.length, slots: created });
  else if (created.length === 0) renderer.line("<green>The warm workspace pool is ready.</green>");
  else {
    renderer.line(`<bold><green>Prepared ${created.length}</green></bold> warm workspace${created.length === 1 ? "" : "s"}`);
    for (const slot of created) renderer.line(`  <dim>${renderer.value(slot.path)}</dim> · ${slot.environment?.state ?? "cold"}`);
  }
  return 0;
}

// Dumps what Acre thinks it owns. The --json form is the whole state file, for debugging.
export async function commandSystemInspect(context: CommandContext): Promise<number> {
  const config = await loadConfig(context.env);
  const repository = await discoverRepository(context.cwd);
  const state = await loadRepositoryState(config, repository);
  const renderer = new Renderer(context);
  if (context.global.json) {
    renderer.json({ ok: true, repository, state });
    return 0;
  }
  renderer.line(`<bold>${renderer.value(repository.name)}</bold>`);
  renderer.line("");
  renderer.line("Active workspaces");
  if (state.workspaces.length === 0) renderer.line("  <dim>none</dim>");
  for (const workspace of state.workspaces) {
    renderer.line(`  <blue>${renderer.value(workspace.target.displayName)}</blue>  ${workspace.ownership} · ${workspace.environment?.state ?? "unknown"}`);
    renderer.line(`    <dim>${renderer.value(workspace.path)}</dim>`);
  }
  renderer.line("");
  renderer.line("Warm slots");
  const slots = state.slots.filter((slot) => slot.status === "idle");
  if (slots.length === 0) renderer.line("  <dim>none</dim>");
  for (const slot of slots) renderer.line(`  ${slot.id}  ${slot.environment?.state ?? "cold"} · ${slot.environment?.fingerprint.slice(0, 8) ?? "no fingerprint"}`);
  renderer.line("");
  renderer.line(`Leases  ${state.leases.length}`);
  for (const lease of state.leases) renderer.line(`  ${lease.id.slice(0, 8)}  ${renderer.value(lease.holder)}`);
  return 0;
}

// Runs every check even when an early one fails, so one command shows the full picture.
export async function commandSystemDoctor(context: CommandContext): Promise<number> {
  const renderer = new Renderer(context);
  const checks: { name: string; ok: boolean; detail: string }[] = [];
  try {
    const version = await runGit(["--version"]);
    checks.push({ name: "Git", ok: true, detail: decode(version) });
  } catch (error) {
    checks.push({ name: "Git", ok: false, detail: error instanceof Error ? error.message : "not available" });
  }
  const config = await loadConfig(context.env);
  checks.push({ name: "Configuration", ok: true, detail: config.root });
  try {
    const repository = await discoverRepository(context.cwd);
    const state = await loadRepositoryState(config, repository);
    const broken = [...state.workspaces, ...state.slots].filter((item) => item.status === "broken");
    checks.push({ name: "Repository", ok: true, detail: repository.topLevel });
    checks.push({ name: "Acre state", ok: broken.length === 0, detail: broken.length ? `${broken.length} broken record(s)` : "consistent" });
    // An empty pool isn't broken, just unprepared, which is worth flagging since it's fixable.
    checks.push({ name: "Warm pool", ok: state.slots.some((slot) => slot.status === "idle"), detail: `${state.slots.filter((slot) => slot.status === "idle").length} idle slot(s)` });
  } catch (error) {
    checks.push({ name: "Repository", ok: false, detail: error instanceof Error ? error.message : "unavailable" });
  }
  if (context.global.json) renderer.json({ ok: checks.every((check) => check.ok), checks });
  else {
    renderer.line("<bold>Acre doctor</bold>");
    renderer.line("");
    for (const check of checks) renderer.line(`${check.ok ? "<green>✓</green>" : "<red>✗</red>"} ${renderer.value(check.name)}  <dim>${renderer.value(check.detail)}</dim>`);
    if (checks.some((check) => !check.ok)) {
      renderer.line("");
      renderer.line("Run <blue>acre system repair</blue> inside the affected repository.");
    }
  }
  // Non-zero on any failed check, so this is usable in a CI or setup script.
  return checks.every((check) => check.ok) ? 0 : 3;
}

export async function commandSystemRepair(context: CommandContext): Promise<number> {
  const config = await loadConfig(context.env);
  const repository = await discoverRepository(context.cwd);
  const report = await repairRepositoryState(config, repository);
  const renderer = new Renderer(context);
  if (context.global.json) renderer.json({ ok: true, ...report });
  else {
    renderer.line("<bold><green>Reconciled Acre state</green></bold>");
    renderer.line(`  recovered slots       ${report.addedSlots}`);
    renderer.line(`  recovered workspaces  ${report.addedWorkspaces}`);
    renderer.line(`  removed stale records ${report.removedBrokenRecords}`);
  }
  return 0;
}

// `acre system gc`: drop spare slots that are surplus or stale. Never touches active workspaces.
export async function commandSystemGc(context: CommandContext): Promise<number> {
  const config = await loadConfig(context.env);
  const repository = await discoverRepository(context.cwd);
  const report = await gcRepository(config, repository);
  const renderer = new Renderer(context);
  if (context.global.json) renderer.json({ ok: true, removed: report.removed, skipped: report.skipped });
  else {
    renderer.line(`<bold><green>Removed ${report.removed.length}</green></bold> idle workspace${report.removed.length === 1 ? "" : "s"}`);
    for (const skipped of report.skipped) renderer.line(`  <yellow>kept ${skipped.slot.id}</yellow> · ${renderer.value(skipped.reason)}`);
  }
  return 0;
}
