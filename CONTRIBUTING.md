# Contributing

Acre is a safety-sensitive local tool. Keep changes small, explicit, and testable.

```bash
corepack enable
pnpm install
pnpm check
```

Every change to worktree movement, ref mutation, cache reuse, seed handling, leases, or return safety needs a disposable real-Git integration test.

Design rules:

1. Unknown targets never create branches.
2. No generic force flag.
3. No repository-controlled code execution.
4. External worktrees remain external.
5. Retain data under uncertainty.
6. Human output is edited; JSON output is stable.
7. A new daily command requires deleting or clearly displacing an existing concept.
