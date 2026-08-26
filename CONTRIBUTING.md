# Contributing

Acre values restraint, deterministic behaviour, and readable code over feature count.

Before adding a feature, establish that it:

1. belongs to worktree lifecycle rather than a neighbouring product category;
2. behaves deterministically without hidden semantic inference;
3. remains safe when interrupted or run concurrently;
4. has a quiet success path and an actionable failure path;
5. adds fewer concepts than the friction it removes.

## Development

```bash
corepack enable
pnpm install
pnpm check
```

Keep command handlers readable from top to bottom. Prefer small named functions, Node built-ins, argv process invocation, and explicit data types. Avoid framework-style abstractions until at least two concrete call sites need them.

Any Git mutation needs an integration test using a disposable real repository. Any shell protocol change needs a strict-shell test. Any JSON shape change is a public API change and must be reflected in the machine-output documentation.
