# agent-dev-workflow

Skills and scripts for a development workflow with AI agents: grill the developer, write a spec
and tickets as GitHub issues, build each ticket in its own session away from keyboard, review,
merge and release.

State: bootstrap (version 0.1.0). The skills in `.claude/skills/` are a seed copy from
`b0r1sp/beancount-plugin`. Version 1.0.0 is the first version for use in other repositories.

Run `scripts/check.sh` before each commit.

The working rules for agents are in [`AGENTS.md`](AGENTS.md). The changes are in
[`CHANGELOG.md`](CHANGELOG.md). The licence is in [`LICENSE`](LICENSE).

## Install and update

A repository that uses the package holds a read-only copy of it. `scripts/update.sh` writes the
copy. Install and update are the same command. An update is a fast-lane change of that repository.

The script needs `git`, `node` and `sha256sum` or `shasum`. It stops without a change when the
repository has uncommitted changes in `.claude/skills` or `.claude/workflow` (other than
`config.md`). `--force` copies anyway.

1. Clone the package, or use the copy of an earlier install.
2. In the repository that uses the package, run the script with the tag of the version:

   ```
   bash <package>/scripts/update.sh v1.0.0
   ```

   After the first install, run `bash .claude/workflow/scripts/update.sh v1.1.0` for an update.
   Without `--target <dir>`, the script writes into the git repository of the working directory.
   `--from <git URL or folder>` names a different package repository.
3. On the first install, write `.claude/workflow/config.md` with the facts of the repository. Use
   the sections of [`.claude/workflow/config.md`](.claude/workflow/config.md) of the package.
4. Add `node .claude/workflow/scripts/check.mjs` to the check command of the repository.
5. Read the changelog entries that the script prints. Write them into the PR of the update. For a
   MAJOR version, write the migration steps into the PR.

The script writes these files:

| File | Content |
| --- | --- |
| `.claude/skills/<skill>/` | The skills of the package. |
| `.claude/workflow/scripts/` | `session-facts.sh`, `update.sh`, `check.mjs` and `frontier.mjs`, each one that the tag has. |
| `.claude/workflow/VERSION` | The version of the package, `X.Y.Z`. |
| `.claude/workflow/checksums` | The SHA-256 checksum of each copied file. |
| `.claude/settings.json` | The `SessionStart` hook, if it is missing. The other settings stay. |

The script never writes `.claude/workflow/config.md`. It removes a file of the old copy that the
new version does not have, unless the repository changed the file. It names each copied file
that the repository changed, and each file of the repository that the copy replaces. It
overwrites both. When the `update.sh` of the tag differs from the running script, the running
script starts the `update.sh` of the tag.

## Copy check

`node .claude/workflow/scripts/check.mjs` fails when a copied file is missing or differs from its
checksum in `.claude/workflow/checksums`. It names each such file. It also fails when the file
`checksums` is missing or has no entries. It does not find a new file in a copied folder.

A repository changes only `.claude/workflow/config.md`. Give a gap of the package to the package,
not to the copy. Run `update.sh` again to restore the copy.

## Hook for resume

After a resume or a compaction, `session-facts.sh` prints the facts of the session: the branch,
the commits ahead of and behind `origin/main` and the spec branch, uncommitted and unpushed work,
the state of the ticket, the spec and their PRs, and the workflow version. The section "Resume"
of the skill [`develop`](.claude/skills/develop/SKILL.md#resume) maps each fact to an action.

The script prints nothing on a branch that is not `spec/*`, `ticket/*`, `finding/*` or
`release/*`. It ends in less than 5 s and always exits 0. A fact that it cannot get becomes a
line "fact not available: <reason>". It reads "Owner/repo" from `.claude/workflow/config.md` and
needs `gh` for the facts of GitHub.

`update.sh` writes this hook into `.claude/settings.json`:

```json
{
  "hooks": {
    "SessionStart": [
      {
        "matcher": "resume|compact",
        "hooks": [
          {
            "type": "command",
            "command": "bash \"$CLAUDE_PROJECT_DIR\"/.claude/workflow/scripts/session-facts.sh",
            "timeout": 5
          }
        ]
      }
    ]
  }
}
```

This repository has no hook before version 1.0.0. Run `bash scripts/session-facts.sh` by hand.

## Make a release

Only the developer starts a version release. The skill
[`release`](.claude/skills/release/SKILL.md) has the steps.

1. Type `/release` or `/release 1.2.0` in a session. The model does not start the skill by itself.
2. Confirm the version that the agent proposes.
3. Read the release PR from `release/<version>` and approve it in the session.
4. The agent merges the PR. The workflow
   [`.github/workflows/release.yml`](.github/workflows/release.yml) creates the tag
   `v<version>` and the GitHub release. The agent gives you the URL.

The release command and the tag workflow are in the section "Release" of
[`.claude/workflow/config.md`](.claude/workflow/config.md).

## Scripts

| Script | Use |
| --- | --- |
| `scripts/check.sh` | The check command. The CI runs it on each pull request. |
| `scripts/release.mjs` | The release command of the skill `release`. It prepares a version release in the working tree. |
| `scripts/frontier.mjs` | Step 11 of `develop`: decides the next actions of the coordinator for a spec. The header of the script describes the input and the output. |
| `scripts/update.sh` | Install and update of the package in a repository that uses it ([Install and update](#install-and-update)). |
| `scripts/check.mjs` | The copy check of a repository that uses the package ([Copy check](#copy-check)). |
| `scripts/session-facts.sh` | The facts of a session after a resume or a compaction ([Hook for resume](#hook-for-resume)). |
