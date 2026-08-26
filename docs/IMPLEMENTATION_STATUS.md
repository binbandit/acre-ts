# Specification-to-Code Map

The original design pack remains the behavioural reference. The implementation compiles those decisions directly into typed TypeScript functions rather than loading the YAML catalogue at runtime. This keeps Acre dependency-free, readable, and easy to debug while preserving the same command boundaries and semantic styling.

| Contract | Implementation | Primary tests |
|---|---|---|
| `acre` / `acre --all` | `src/commands/overview.ts` | `lifecycle.test.ts` |
| `acre setup` | `src/commands/setup.ts`, `src/shell/generator.ts` | `setup.test.ts`, `shell.test.ts` |
| `acre new` | `src/commands/new.ts` | `lifecycle.test.ts`, `safety.test.ts` |
| `acre go` | `src/commands/go.ts`, `src/core/navigation.ts` | `lifecycle.test.ts`, `shell-navigation.test.ts` |
| `acre back` | `src/commands/back.ts`, `src/state/shell-state.ts` | `shell-navigation.test.ts` |
| `acre show` | `src/commands/show.ts`, `src/git/details.ts` | `lifecycle.test.ts` |
| `acre path` | `src/commands/path.ts` | `lifecycle.test.ts` |
| `acre in` | `src/commands/in.ts`, `src/git/runner.ts` | `lifecycle.test.ts` |
| `acre remove` | `src/commands/remove.ts`, `src/commands/private.ts` | `lifecycle.test.ts`, `shell-navigation.test.ts`, `safety.test.ts` |
| `acre clean` | `src/commands/clean.ts` | `clean.test.ts` |
| `acre review` | `src/commands/review.ts`, `src/git/provider.ts` | `review.test.ts` |
| `acre doctor` | `src/commands/doctor.ts` | `safety.test.ts` |
| Git primitive catalogue | `src/git/*.ts` | `porcelain.test.ts`, integration suite |
| Exact selector rules | `src/git/worktrees.ts` | parser/lifecycle/safety suites |
| Semantic output tags | `src/ui/markup.ts`, `src/ui/renderer.ts` | `markup.test.ts` |
| JSON/error envelopes | `src/ui/renderer.ts`, `src/ui/errors.ts` | all integration tests |
| Versioned shell protocol | `src/shell/directives.ts`, `src/shell/generator.ts` | `shell.test.ts`, `shell-navigation.test.ts` |
| Lock/revalidation rules | `src/state/lock.ts`, destructive command services | `lock.test.ts`, `clean.test.ts`, `safety.test.ts` |

## Deliberate implementation simplification

`ACRE_OUTPUT_CATALOG.yaml` is not parsed at runtime. Human templates live beside the command result they explain, but they still use the catalogue's pseudo-HTML presentation tags. This avoids a template engine, schema loader, runtime file lookup, and a second source of failure in a local Git tool.

## Implemented public surface

```text
acre
acre setup
acre new <branch>
acre go [worktree]
acre back
acre show [worktree]
acre path [worktree]
acre in <worktree> -- <program> [args...]
acre remove [worktree]
acre clean
acre review <number-or-url>
acre doctor
acre shell init <shell>
acre completion <shell>
acre version
```

Private shell commands (`__session-id`, `__resume`, `__complete`) are intentionally undocumented and versioned only as internal implementation details.
