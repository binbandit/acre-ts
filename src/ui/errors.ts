import type { CommandContext } from "../core/types.js";
import { AcreError, isAcreError } from "../core/errors.js";
import { Renderer } from "./renderer.js";

export function renderFailure(context: CommandContext, error: unknown): number {
  const renderer = new Renderer(context);
  const acreError = isAcreError(error)
    ? error
    : new AcreError("ACRE_INTERNAL", error instanceof Error ? error.message : "Acre failed unexpectedly.", 1, {}, error);

  if (context.global.json) {
    renderer.json({
      ok: false,
      error: {
        code: acreError.code,
        message: acreError.message,
        details: acreError.details,
      },
    });
  } else {
    renderer.error(`<bold><red>${renderer.value(acreError.message)}</red></bold>`);
    renderDetails(renderer, acreError);
    if (context.global.verbose && acreError.causeValue instanceof Error) {
      renderer.error("");
      renderer.error(`<dim>${renderer.value(acreError.causeValue.stack ?? acreError.causeValue.message)}</dim>`);
    }
  }
  return acreError.exitCode;
}

function renderDetails(renderer: Renderer, error: AcreError): void {
  const suggestions = error.details.suggestions;
  if (Array.isArray(suggestions) && suggestions.length > 0) {
    renderer.error("");
    renderer.error("Closest matches:");
    for (const suggestion of suggestions) renderer.error(`  <blue>${renderer.value(String(suggestion))}</blue>`);
  }
  const matches = error.details.matches;
  if (Array.isArray(matches) && matches.length > 0) {
    renderer.error("");
    for (const match of matches) renderer.error(`  <blue>${renderer.value(String(match))}</blue>`);
  }
  if (error.code === "ACRE_TARGET_NOT_FOUND") {
    const selector = String(error.details.selector ?? "branch");
    renderer.error("");
    renderer.error("Start a new branch:");
    renderer.error(`  <blue>acre new ${renderer.value(selector)}</blue>`);
  }
  if (error.code === "ACRE_BRANCH_EXISTS") {
    const branch = String(error.details.branch ?? "branch");
    renderer.error("");
    renderer.error("Open it:");
    renderer.error(`  <blue>acre ${renderer.value(branch)}</blue>`);
  }
}
