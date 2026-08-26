import type { Renderer } from "./renderer.js";

const root = `<bold>Acre</bold> — Git worktrees, finished.

<bold>Usage</bold>
  <blue>acre</blue> [global options]
  <blue>acre &lt;command&gt;</blue> [options]

<bold>Commands</bold>
  <blue>setup</blue>       Install shell navigation and completions
  <blue>new</blue>         Create or reopen a branch worktree
  <blue>go</blue>          Navigate to a worktree
  <blue>back</blue>        Return to the previous shell location
  <blue>show</blue>        Inspect a worktree
  <blue>path</blue>        Print a worktree path
  <blue>in</blue>          Run a program inside a worktree
  <blue>remove</blue>      Remove a linked worktree safely
  <blue>clean</blue>       Remove worktrees proven merged
  <blue>review</blue>      Create an isolated pull-request review worktree
  <blue>doctor</blue>      Diagnose and conservatively repair Acre
  <blue>shell init</blue>  Print shell integration
  <blue>completion</blue>  Print completion scripts
  <blue>version</blue>     Show build and Git information

<bold>Global options</bold>
  <blue>-C, --directory &lt;path&gt;</blue>  Run as if started in path
  <blue>--all</blue>                  Use known repositories where supported
  <blue>--json</blue>                 Emit stable machine output
  <blue>--no-color</blue>             Disable colour
  <blue>--plain</blue>                ASCII-only output
  <blue>-h, --help</blue>             Show help
  <blue>-V, --version</blue>          Show the short version

Run <blue>acre help &lt;command&gt;</blue> for command help.`;

const commandHelp: Record<string, string> = {
  setup: `<bold>acre setup</bold>

Install shell navigation and completions.

<bold>Usage</bold>
  <blue>acre setup</blue> [--shell bash|zsh|fish|powershell] [--yes]`,
  new: `<bold>acre new</bold>

Create a new branch worktree or reopen an existing local branch.

<bold>Usage</bold>
  <blue>acre new &lt;branch&gt;</blue> [--from &lt;ref&gt;] [--path &lt;path&gt;] [--fresh] [--stay]

<bold>Rules</bold>
  The branch name is never inferred or rewritten.
  Existing branches are never reset.
  No branch is pushed automatically.`,
  go: `<bold>acre go</bold>

Navigate to an existing worktree.

<bold>Usage</bold>
  <blue>acre go</blue> [exact-branch-or-path] [--all]

With shell integration Acre changes the parent shell. Otherwise it prints a copyable cd command.`,
  back: `<bold>acre back</bold>

Return to the previous exact directory for this shell.

<bold>Usage</bold>
  <blue>acre back</blue>`,
  show: `<bold>acre show</bold>

Inspect one worktree.

<bold>Usage</bold>
  <blue>acre show</blue> [worktree] [--verbose] [--all]`,
  path: `<bold>acre path</bold>

Print only an absolute worktree path.

<bold>Usage</bold>
  <blue>acre path</blue> [worktree] [--all]`,
  in: `<bold>acre in</bold>

Run a program directly inside a worktree.

<bold>Usage</bold>
  <blue>acre in &lt;worktree&gt; -- &lt;program&gt; [args...]</blue>`,
  remove: `<bold>acre remove</bold>

Remove a linked worktree. Branch deletion is a separate decision.

<bold>Usage</bold>
  <blue>acre remove</blue> [worktree] [--dry-run] [--yes]
                     [--discard] [--delete-branch|--discard-branch] [--unlock]`,
  clean: `<bold>acre clean</bold>

Remove clean linked worktrees whose branch tips are fully contained in the comparison base.

<bold>Usage</bold>
  <blue>acre clean</blue> [--dry-run] [--yes] [--fresh] [--verbose]`,
  review: `<bold>acre review</bold>

Create or reuse an isolated detached worktree for a GitHub pull request.

<bold>Usage</bold>
  <blue>acre review &lt;number-or-url&gt;</blue> [--refresh] [--stay]`,
  doctor: `<bold>acre doctor</bold>

Check Git, shell integration, state files, repository registrations and worktree health.

<bold>Usage</bold>
  <blue>acre doctor</blue> [--all] [--repair] [--yes]`,
  "shell init": `<bold>acre shell init</bold>

Print shell integration only.

<bold>Usage</bold>
  <blue>acre shell init bash|zsh|fish|powershell</blue>`,
  completion: `<bold>acre completion</bold>

Print a completion script only.

<bold>Usage</bold>
  <blue>acre completion bash|zsh|fish|powershell</blue>`,
  version: `<bold>acre version</bold>

Show Acre build information and the detected Git version.`,
};

export function renderHelp(renderer: Renderer, command?: string): void {
  renderer.success(command ? (commandHelp[command] ?? root) : root);
}
