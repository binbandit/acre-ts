# Security

Please report vulnerabilities privately to the repository owner rather than opening a public issue.

High-impact areas include:

- path traversal through configuration or branch-derived paths;
- seed-file disclosure to cross-repository pull requests;
- command or shell injection;
- unsafe worktree return or branch mutation;
- lease identity bypass;
- lock ownership errors;
- symlink traversal during cache or seed copying.

Acre does not execute repository code automatically. `.acre.json` is data-only and configured paths are restricted to the repository.
