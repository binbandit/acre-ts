# Validation

## Automated coverage

The repository currently runs real-Git tests covering:

- NUL-delimited worktree parsing;
- reference parsing with empty upstream fields;
- porcelain-v2 staged, unstaged, rename, and untracked state;
- ecosystem composition;
- ready/warm/cold environment inspection;
- reflink/copy fallback;
- warm/create/done/reopen lifecycle;
- incompatible lockfile generations;
- exact `--fresh` remote-base fetch;
- remote-only tracking branches;
- unknown-target non-creation;
- external-worktree non-ownership;
- primary-worktree refusal;
- dirty and unknown ignored retention;
- modified seed-file retention;
- trusted seed scrubbing before fork PR reuse;
- fork PR secret withholding;
- machine lease acquire/release;
- per-shell previous-location lease transfer;
- two-phase current-workspace return;
- state reconstruction after `state.json` loss;
- idempotent managed shell setup;
- Bash syntax validation;
- configuration traversal rejection;
- command passthrough exit status;
- reduced root help surface.

## Local validation environment

```text
Linux container
Node.js 22.16.0
Git from the container image
TypeScript compiler 5.8.3 available globally
Commander 13.1.0 available as an offline-compatible local test dependency
```

The final project manifest pins TypeScript 7.0.2 and Commander 15.0.0. This environment could not reach the npm registry, so the exact pinned packages could not be installed locally. Commander 15 is ESM-only and requires Node.js 22.12 or later; the code is ESM and tested on Node 22.16. The Commander API used is compatible with the locally available v13, but an exact v15 install should be part of the first run in a networked development environment.

## TypeScript trial latency

Repeated warm Linux-container samples after the final safety and result-contract pass measured approximately:

```text
acre --version                  36–85 ms p50
open already-active workspace  78–166 ms p50
raw git worktree list          1.1–1.3 ms p50
```

The range reflects noisy shared-container scheduling rather than claimed deterministic latency. A representative quiet run measured 38 ms for `--version`, 93 ms for active-workspace open, and 1.2 ms for raw Git worktree listing.

These numbers are not the Rust product target. They are included so the trial does not hide the Node runtime cost. The purpose of this implementation is workflow, safety, environment-reuse, and UX feedback before porting the engine.

## Platform validation still required

The code has platform paths for macOS, Linux, and Windows, but this container could execute only Linux. Before relying on Acre broadly, run:

- APFS clone and shell integration tests on macOS;
- Btrfs/XFS reflink and `/proc` process tests on Linux;
- PowerShell, path, junction, and COPYFILE behaviour on Windows/Dev Drive;
- large monorepo benchmarks with real dependency trees;
- concurrent editor/agent leases;
- submodule and sparse-checkout repositories.
