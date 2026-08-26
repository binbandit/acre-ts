# Validation

This repository was validated in a clean Linux container on 26 August 2026.

## Environment

- Node.js 22.16.0
- Git 2.47.3
- Bash 5.x
- local compiler available in the container: TypeScript 5.8.3
- project compiler pin: TypeScript 7.0.2
- project package-manager pin: pnpm 11.0.0

The container could not reach the npm registry, so it could not install the pinned TypeScript 7 and pnpm packages during this run. The project and CI workflow install those exact versions from `package.json`; local strict compilation used the preinstalled compiler instead. This is a validation limitation, not a claim that TypeScript 7 was executed here.

## Checks completed

- strict `tsc --noEmit`
- clean JavaScript/declaration/source-map build
- executable bit applied to `dist/src/cli.js`
- 29 unit and integration tests, all passing
- complete human and JSON lifecycle against disposable Git repositories
- branch deletion proof and atomic ref deletion
- ignored/untracked content safety
- stale worktree registration diagnosis and repair
- merge-contained bulk cleanup
- fake-provider end-to-end pull-request review
- global multi-repository index and selector resolution
- per-shell navigation history
- current-worktree two-phase removal handoff
- repository lock ownership tokens
- semantic markup rendering and escaping
- NUL-delimited Git porcelain parsing
- Bash integration syntax and runtime flow
- npm package creation
- installation of the packed tarball into an empty prefix
- installed `acre --version`, `acre version`, and `acre help` smoke tests

## Platform coverage

The implementation generates Bash, Zsh, Fish, and PowerShell integration. Bash was executed end to end in this container. Zsh, Fish, PowerShell, macOS, and Windows were not available for runtime execution here; the CI matrix is configured for Ubuntu, macOS, and Windows.
