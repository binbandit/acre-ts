# Rust port guide

The TypeScript code is organised so the Rust port can replace layers without redesigning behaviour.

## Recommended crate layout

```text
acre-cli          Commander replacement, rendering, shell directives
acre-core         types, errors, target model
acre-git          process runner, porcelain parsers, Git operations
acre-env          ecosystem definitions, fingerprints, clone policies
acre-pool         broker, return assessment, process checks
acre-state        JSON schema, atomic writes, locks, leases, recovery
```

## Direct module mapping

| TypeScript | Rust destination |
|---|---|
| `core/types.ts` | domain structs/enums with serde |
| `core/target.ts` | target resolver service |
| `git/runner.ts` | `std::process::Command` wrapper |
| `git/worktrees.ts` | NUL-safe parser |
| `git/refs.ts` | ref parser and exact ref operations |
| `environment/definitions.ts` | static ecosystem table |
| `environment/fingerprint.ts` | SHA-256 plan builder |
| `environment/clone.ts` | platform modules (`clonefile`, `ioctl`, Windows clone) |
| `pool/broker.ts` | workspace broker service |
| `pool/assessment.ts` | immutable return assessment |
| `state/repository-state.ts` | atomic serde JSON store and reconciliation |
| `shell/directives.ts` | byte-exact v1 protocol |
| `commands/*.ts` | thin CLI adapters |

## Port order

1. Copy output fixtures and integration tests unchanged.
2. Port process runner and porcelain parsers.
3. Port state paths, JSON schema, locks, and leases.
4. Port environment planning and inspection.
5. Port clone implementation with real platform syscalls.
6. Port broker materialise/return state machine.
7. Port shell directive protocol byte-for-byte.
8. Replace Commander surface last.

## Behaviour that must not drift

- unknown open targets never create branches;
- `new` never opens an existing branch;
- remote ambiguity fails closed;
- no implicit fetch/push;
- no repository command execution;
- cross-repo PRs never receive seed files;
- seed files do not persist in idle slots;
- modified seed files block return;
- branches are never deleted by `done`;
- external worktrees are never mutated;
- current-workspace return revalidates after shell movement;
- live lock owners are never evicted on age alone;
- JSON errors and exit classes remain stable.

## Performance targets for Rust

```text
acre --version                    < 8 ms p50
active workspace navigation       < 15 ms p50
picker first paint                < 25 ms p50
local target resolution           < 25 ms p50
matching warm bind                < 300 ms p50
100k-file matching warm bind      < 750 ms p50
machine acquire from warm pool    < 250 ms p50
```

Do not replace Git with libgit2 initially. The product relies on Git's worktree and ref safety semantics. Reduce subprocesses by combining reads and caching immutable results, not by reimplementing Git.
