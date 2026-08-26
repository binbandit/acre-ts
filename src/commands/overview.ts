import type { CommandContext } from "../core/context.js";
import type { Repository, WorktreeDetails } from "../core/types.js";
import { requireRepository, loadKnownRepositoryScope } from "../core/scope.js";
import { inspectWorktreeSummary } from "../git/details.js";
import { resolveComparisonBase } from "../git/refs.js";
import { readWorktreeMetadata } from "../state/metadata.js";
import { changeSummary, displayName, plural } from "../utils/format.js";
import { escapeMarkup } from "../ui/markup.js";

interface OverviewRow {
  readonly details: WorktreeDetails;
  readonly identity: string;
  readonly review: boolean;
  readonly current: boolean;
}

export async function commandOverview(context: CommandContext): Promise<number> {
  if (context.global.all) {
    const repositories = await loadKnownRepositoryScope();
    if (repositories.length === 0) {
      if (context.outputMode === "json") {
        context.renderer.json({ ok: true, repositories: [] });
      } else {
        context.renderer.success(`<bold>No known repositories</bold>

Run Acre inside a Git repository first. Acre will add it to the global index automatically.`);
      }
      return 0;
    }

    const views = await Promise.all(repositories.map((repository) => buildRepositoryOverview(repository)));
    if (context.outputMode === "json") {
      context.renderer.json({
        ok: true,
        repositories: views.map(toJson),
      });
      return 0;
    }

    const blocks = views.map((view) => renderRepositoryBlock(view, false));
    const count = views.reduce((sum, view) => sum + view.rows.length, 0);
    context.renderer.success(`${blocks.join("\n\n")}

<bold><cyan>${plural(count, "worktree")}</cyan></bold> across <bold>${plural(views.length, "repository", "repositories")}</bold>`);
    return 0;
  }

  const repository = await requireRepository(context);
  const view = await buildRepositoryOverview(repository);
  if (context.outputMode === "json") {
    context.renderer.json({ ok: true, repository: toJson(view) });
  } else {
    context.renderer.success(renderRepositoryBlock(view, true));
  }
  return 0;
}

interface RepositoryOverview {
  readonly repository: Repository;
  readonly comparisonName?: string;
  readonly rows: readonly OverviewRow[];
  readonly cleanable: number;
}

async function buildRepositoryOverview(repository: Repository): Promise<RepositoryOverview> {
  const comparison = await resolveComparisonBase(repository);
  const rows = await Promise.all(repository.worktrees.map(async (worktree): Promise<OverviewRow> => {
    const [details, metadata] = await Promise.all([
      inspectWorktreeSummary(repository, worktree, comparison),
      readWorktreeMetadata(repository.id, worktree),
    ]);
    const identity = metadata?.review
      ? `PR #${metadata.review.number} · ${metadata.review.title}`
      : displayName(worktree);
    return {
      details,
      identity,
      review: Boolean(metadata?.review),
      current: repository.currentWorktree?.path === worktree.path,
    };
  }));

  const ordered = [...rows].sort((left, right) => {
    if (left.current !== right.current) return left.current ? -1 : 1;
    if (left.details.worktree.isMain !== right.details.worktree.isMain) return left.details.worktree.isMain ? -1 : 1;
    return left.identity.localeCompare(right.identity);
  });
  const cleanable = ordered.filter((row) =>
    !row.details.worktree.isMain &&
    row.details.worktree.health === "healthy" &&
    row.details.status?.isDirty === false &&
    row.details.merged === true,
  ).length;
  return { repository, comparisonName: comparison?.displayName, rows: ordered, cleanable };
}

function renderRepositoryBlock(view: RepositoryOverview, includeSummary: boolean): string {
  const comparison = view.comparisonName ? `\n<dim>compared with ${escapeMarkup(view.comparisonName)}</dim>` : "";
  if (view.rows.length === 0) {
    return `<bold>${escapeMarkup(view.repository.name)}</bold>${comparison}\n\n  No worktrees.`;
  }

  const identityWidth = Math.min(42, Math.max(...view.rows.map((row) => row.identity.length), 12));
  const rows = view.rows.map((row) => renderRow(row, identityWidth)).join("\n");
  const summary = includeSummary
    ? `\n\n<bold>${plural(view.rows.length, "worktree")}</bold>${view.cleanable ? ` · <green>${plural(view.cleanable, "ready worktree")} to clean</green>` : ""}`
    : "";
  return `<bold>${escapeMarkup(view.repository.name)}</bold>${comparison}\n\n${rows}${summary}`;
}

function renderRow(row: OverviewRow, width: number): string {
  const here = row.current ? "<green>here</green>" : "    ";
  const identityTag = row.review ? "magenta" : "blue";
  const identity = padMarkup(`<${identityTag}>${escapeMarkup(row.identity)}</${identityTag}>`, row.identity.length, width);
  const details = row.details;
  let state = "clean";
  if (details.worktree.health !== "healthy") state = details.worktree.health;
  else if (details.status) state = changeSummary(details.status);
  const relation = details.worktree.isMain
    ? ""
    : details.merged === true
    ? "<green>merged</green>"
    : details.aheadBehind
      ? relationText(details.aheadBehind.ahead, details.aheadBehind.behind)
      : "";
  return `  ${here}  ${identity}  ${padPlain(state, 14)}${relation ? `  ${relation}` : ""}`;
}

function relationText(ahead: number, behind: number): string {
  const parts: string[] = [];
  if (ahead) parts.push(`${ahead} ahead`);
  if (behind) parts.push(`${behind} behind`);
  return parts.length ? `<dim>${parts.join(" · ")}</dim>` : "";
}

function padPlain(value: string, width: number): string {
  return value + " ".repeat(Math.max(0, width - value.length));
}

function padMarkup(markup: string, visibleLength: number, width: number): string {
  return markup + " ".repeat(Math.max(0, width - visibleLength));
}

function toJson(view: RepositoryOverview): unknown {
  return {
    id: view.repository.id,
    name: view.repository.name,
    common_dir: view.repository.commonDir,
    comparison_base: view.comparisonName ?? null,
    cleanable: view.cleanable,
    worktrees: view.rows.map((row) => ({
      path: row.details.worktree.path,
      branch: row.details.worktree.branch ?? null,
      head: row.details.worktree.head,
      detached: row.details.worktree.detached,
      main: row.details.worktree.isMain,
      current: row.current,
      health: row.details.worktree.health,
      identity: row.identity,
      status: row.details.status ?? null,
      ahead_behind: row.details.aheadBehind ?? null,
      merged: row.details.merged ?? null,
    })),
  };
}
