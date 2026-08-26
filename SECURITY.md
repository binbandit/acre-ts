# Security

Acre operates on local source code and can remove worktree directories and local branches. Treat safety defects as security-sensitive data-loss defects.

Please report vulnerabilities privately to the repository owner rather than opening a public issue containing exploit details.

## Trust boundaries

- Acre does not execute repository-controlled hooks or configuration commands.
- Git and GitHub CLI are invoked directly with argv arrays, never through an implicit shell.
- Repository URLs are redacted before display or persistence.
- Runtime state and directive files are created with private permissions where the platform supports them.
- Destructive mutations are revalidated under an ownership-tokened repository lock.
- The shell wrapper accepts only the versioned `cd` and `resume-after-cd` directive actions.

Acre cannot protect against a malicious Git executable, compromised user account, hostile filesystem, or concurrent tools that deliberately mutate the same repository outside Git's own guarantees.
