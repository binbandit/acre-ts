# Acre Machine and Raw Output Contracts

This document completes the positive-output surface for variants that deliberately do not use human templates. It does not change the JSON intent in `ACRE_COMMAND_SPEC.md`; it makes every command result concrete.

All JSON examples are unstyled and contain exactly one document followed by a newline. No progress, warning, prompt, shell directive, or human copy is written to stdout in JSON mode.

# Shared JSON error envelope

```json
{
  "ok": false,
  "error": {
    "code": "ACRE_WORKTREE_NOT_FOUND",
    "message": "No worktree is named `refunds`.",
    "details": {
      "selector": "refunds",
      "suggestions": ["feature/refunds"]
    },
    "changed": false,
    "recovery": ["acre go feature/refunds"]
  }
}
```

For a partial mutation:

```json
{
  "ok": false,
  "error": {
    "code": "ACRE_PARTIAL",
    "message": "The worktree was removed, but the branch could not be deleted.",
    "changed": true,
    "partial": {
      "worktree_removed": true,
      "branch_deleted": false,
      "branch": "feature/refunds"
    },
    "recovery": ["git branch -d feature/refunds"]
  }
}
```

# `acre --json`

```json
{
  "ok": true,
  "scope": "repository",
  "comparison_base": {
    "name": "origin/main",
    "oid": "36c7f1b3f92d52fe9ec713ce1677f1a08f934f7d"
  },
  "repositories": [
    {
      "name": "commsee",
      "root": "/Users/brayden/Code/commsee",
      "common_dir": "/Users/brayden/Code/commsee/.git",
      "available": true,
      "worktrees": [
        {
          "path": "/Users/brayden/.acre/github.com/acme/commsee/feature-refunds",
          "main": false,
          "current": true,
          "branch": "feature/refunds",
          "head_oid": "917d63a763dcb273ca79f10f13d888c1ca7aa96e",
          "detached": false,
          "locked": false,
          "health": "healthy",
          "status": {
            "staged": 0,
            "modified": 1,
            "untracked": 1,
            "conflicted": 0,
            "changed_paths": 2
          },
          "operation": null,
          "comparison": {
            "ahead": 3,
            "behind": 0,
            "merged": false
          }
        }
      ]
    }
  ],
  "warnings": []
}
```

`acre --all --json` uses `"scope":"all"` and may include unavailable repository objects:

```json
{
  "name": "old-project",
  "root": "/Volumes/Work/old-project",
  "available": false,
  "reason": "directory_missing"
}
```

# `acre new ... --json`

New branch:

```json
{
  "ok": true,
  "action": "created",
  "branch": "feature/refunds",
  "branch_origin": "new",
  "base": {
    "name": "origin/main",
    "oid": "36c7f1b3f92d52fe9ec713ce1677f1a08f934f7d",
    "fresh": false
  },
  "upstream": null,
  "path": "/Users/brayden/.acre/github.com/acme/commsee/feature-refunds",
  "navigation_path": "/Users/brayden/.acre/github.com/acme/commsee/feature-refunds/apps/web",
  "relative_path_preserved": true,
  "navigated": false,
  "metadata_saved": true
}
```

Existing local branch:

```json
{
  "ok": true,
  "action": "opened",
  "branch": "feature/refunds",
  "branch_origin": "existing_local",
  "base": null,
  "upstream": "origin/feature/refunds",
  "path": "/Users/brayden/.acre/github.com/acme/commsee/feature-refunds",
  "navigation_path": "/Users/brayden/.acre/github.com/acme/commsee/feature-refunds",
  "relative_path_preserved": false,
  "navigated": false,
  "metadata_saved": true
}
```

Remote-only tracking branch:

```json
{
  "ok": true,
  "action": "created",
  "branch": "feature/refunds",
  "branch_origin": "remote_tracking",
  "base": {
    "name": "origin/feature/refunds",
    "oid": "917d63a763dcb273ca79f10f13d888c1ca7aa96e",
    "fresh": true
  },
  "upstream": "origin/feature/refunds",
  "path": "/Users/brayden/.acre/github.com/acme/commsee/feature-refunds",
  "navigation_path": "/Users/brayden/.acre/github.com/acme/commsee/feature-refunds",
  "relative_path_preserved": false,
  "navigated": false,
  "metadata_saved": true
}
```

# `acre go ... --json`

```json
{
  "ok": true,
  "worktree": {
    "path": "/Users/brayden/.acre/github.com/acme/commsee/feature-refunds",
    "branch": "feature/refunds",
    "detached": false,
    "repository_common_dir": "/Users/brayden/Code/commsee/.git"
  },
  "navigation_path": "/Users/brayden/.acre/github.com/acme/commsee/feature-refunds/apps/web",
  "relative_path_preserved": true,
  "already_here": false,
  "navigated": false
}
```

# `acre show ... --json`

```json
{
  "ok": true,
  "worktree": {
    "path": "/Users/brayden/.acre/github.com/acme/commsee/feature-refunds",
    "main": false,
    "health": "healthy",
    "lock": null,
    "head": {
      "kind": "attached",
      "branch": "feature/refunds",
      "oid": "917d63a763dcb273ca79f10f13d888c1ca7aa96e"
    },
    "provenance": {
      "kind": "created_from",
      "name": "origin/main",
      "oid": "36c7f1b3f92d52fe9ec713ce1677f1a08f934f7d"
    },
    "upstream": null,
    "status": {
      "staged": [],
      "modified": ["src/refunds/create-refund.ts"],
      "untracked": ["src/refunds/create-refund.test.ts"],
      "conflicted": [],
      "submodules": []
    },
    "operation": null,
    "comparison": {
      "base": "origin/main",
      "base_oid": "36c7f1b3f92d52fe9ec713ce1677f1a08f934f7d",
      "ahead": 3,
      "behind": 0,
      "merged": false
    },
    "latest_commit": {
      "oid": "917d63a763dcb273ca79f10f13d888c1ca7aa96e",
      "short_oid": "917d63a",
      "subject": "Add initial refund service",
      "committed_at": "2026-08-26T04:22:10Z"
    },
    "review": null,
    "diagnostics": null
  }
}
```

A missing registration remains an inspection success:

```json
{
  "ok": true,
  "worktree": {
    "path": "/Volumes/Work/commsee-refunds",
    "health": "missing",
    "registered": true,
    "head": {
      "kind": "attached",
      "branch": "feature/refunds",
      "oid": "917d63a763dcb273ca79f10f13d888c1ca7aa96e"
    }
  }
}
```

# `acre path ... --json`

```json
{
  "ok": true,
  "path": "/Users/brayden/.acre/github.com/acme/commsee/feature-refunds",
  "worktree": {
    "branch": "feature/refunds",
    "detached": false,
    "repository_common_dir": "/Users/brayden/Code/commsee/.git"
  }
}
```

Without `--json`, the entire success output is exactly:

```text
/Users/brayden/.acre/github.com/acme/commsee/feature-refunds
```

# `acre remove ... --json`

Dry-run:

```json
{
  "ok": true,
  "dry_run": true,
  "plan": {
    "path": "/Users/brayden/.acre/github.com/acme/commsee/feature-refunds",
    "branch": "feature/refunds",
    "worktree_action": "remove",
    "branch_action": "keep",
    "unlock": false,
    "discard": {
      "staged": 0,
      "modified": 0,
      "untracked": 0,
      "conflicted": 0
    },
    "ignored_contents": {
      "present": true,
      "bounded": true,
      "summary": "node_modules/ (1.8 GB)"
    }
  },
  "changed": false
}
```

Applied:

```json
{
  "ok": true,
  "worktree_removed": true,
  "path": "/Users/brayden/.acre/github.com/acme/commsee/feature-refunds",
  "branch": "feature/refunds",
  "branch_action": "kept",
  "discarded": {
    "staged": 0,
    "modified": 0,
    "untracked": 0,
    "conflicted": 0
  },
  "unlocked": false,
  "metadata_cleaned": true
}
```

# `acre clean --json --dry-run`

```json
{
  "ok": true,
  "dry_run": true,
  "base": {
    "name": "origin/main",
    "oid": "36c7f1b3f92d52fe9ec713ce1677f1a08f934f7d",
    "fresh": false
  },
  "candidates": [
    {
      "path": "/Users/brayden/.acre/github.com/acme/commsee/renovate-typescript",
      "branch": "renovate/typescript",
      "branch_oid": "18de037204ef247bd7be28dccbbd44fc1ddce599",
      "proof": "tip_is_ancestor_of_base",
      "ignored_contents": null
    }
  ],
  "skipped": [
    {
      "branch": "feature/refunds",
      "reason": "2 changed paths"
    }
  ],
  "changed": false
}
```

Applied:

```json
{
  "ok": true,
  "base": {
    "name": "origin/main",
    "oid": "36c7f1b3f92d52fe9ec713ce1677f1a08f934f7d",
    "fresh": false
  },
  "removed": [
    {
      "path": "/Users/brayden/.acre/github.com/acme/commsee/renovate-typescript",
      "branch": "renovate/typescript",
      "worktree_removed": true,
      "branch_deleted": true
    }
  ],
  "skipped": [],
  "partial": false
}
```

# `acre review ... --json`

Created:

```json
{
  "ok": true,
  "action": "created",
  "pull_request": {
    "number": 1842,
    "title": "Fix checkout race",
    "url": "https://github.com/acme/commsee/pull/1842",
    "state": "open",
    "base_ref": "main",
    "head_ref": "fix/checkout-race",
    "head_oid": "b173f02adee48b8e07157a55616b5912ccf18642",
    "fork": true
  },
  "path": "/Users/brayden/.acre/github.com/acme/commsee/reviews/1842",
  "navigation_path": "/Users/brayden/.acre/github.com/acme/commsee/reviews/1842",
  "relative_path_preserved": false,
  "navigated": false,
  "metadata_saved": true
}
```

Same head reused uses `"action":"reused"`. A clean local review whose provider head changed but was not refreshed uses:

```json
{
  "ok": true,
  "action": "stale_reused",
  "pull_request": {
    "number": 1842,
    "head_oid": "b173f02adee48b8e07157a55616b5912ccf18642"
  },
  "path": "/Users/brayden/.acre/github.com/acme/commsee/reviews/1842",
  "local_head_oid": "8e42c7160dd599052f084718acc067d3738fbb41",
  "current_head_oid": "b173f02adee48b8e07157a55616b5912ccf18642",
  "refreshed": false,
  "navigated": false
}
```

Successful refresh uses `"action":"updated"`.

# `acre doctor --json`

```json
{
  "ok": true,
  "checks": [
    {
      "id": "git.version",
      "scope": "system",
      "status": "ok",
      "summary": "Git 2.54.0"
    },
    {
      "id": "repository.index_path",
      "scope": "repository",
      "repository": "commsee",
      "status": "warning",
      "summary": "The known-repository index points to an old path.",
      "repairable": true
    }
  ],
  "summary": {
    "ok": 8,
    "warnings": 1,
    "errors": 0,
    "repairable": 1
  }
}
```

`--repair` is incompatible with JSON in v1.

# `acre version --json`

```json
{
  "ok": true,
  "version": "0.1.0",
  "commit": "1a2b3c4",
  "built_date": "2026-08-26",
  "target": "aarch64-apple-darwin",
  "git_version": "2.54.0"
}
```

# Commands without JSON success modes

- `acre setup`: human/setup-file mutation only.
- `acre back`: shell navigation only.
- `acre in`: child owns output.
- `acre shell init`: raw shell source.
- `acre completion`: raw completion source.
- `acre --version`: raw one-line version.
