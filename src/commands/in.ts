import type { CommandContext } from "../core/context.js";
import type { InOptions } from "../core/types.js";
import { requireRepository } from "../core/scope.js";
import { requireNavigableWorktree, requireSingleSelector, resolveSelector } from "../git/worktrees.js";
import { runProcess } from "../git/runner.js";
import { ExitCode, fail } from "../core/errors.js";

export async function commandIn(context: CommandContext, options: InOptions): Promise<number> {
  const repository = await requireRepository(context);
  const match = requireSingleSelector(
    await resolveSelector([repository], options.selector, false),
    options.selector,
  );
  await requireNavigableWorktree(repository, match.worktree);

  const [program, ...args] = options.argv;
  if (!program) fail("ACRE_PROGRAM_REQUIRED", "A program is required after `--`.", ExitCode.usage);

  try {
    const result = await runProcess(program, args, {
      cwd: match.worktree.path,
      env: {
        ACRE: "1",
        ACRE_WORKTREE_PATH: match.worktree.path,
        ACRE_WORKTREE_BRANCH: match.worktree.branch ?? "",
        ACRE_REPOSITORY_COMMON_DIR: repository.commonDir,
      },
      stdin: "inherit",
      stdout: "inherit",
      stderr: "inherit",
    });
    return result.status;
  } catch (error) {
    fail(
      "ACRE_PROGRAM_START_FAILED",
      `Could not start ${program}.`,
      ExitCode.environment,
      { program },
      error,
    );
  }
}
