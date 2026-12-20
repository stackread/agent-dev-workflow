# agent-dev-workflow

Skills and scripts for a development workflow with AI agents: grill the developer, write a spec
and tickets as GitHub issues, build each ticket in its own session away from keyboard, review,
merge and release.

The package is for Claude Code (cloud sessions and the desktop app) and GitHub. A repository that
uses it holds a read-only copy of the skills and the scripts. The facts of that repository are in
one file, `.claude/workflow/config.md`.

The version of the package is in [`VERSION`](VERSION). The changes are in
[`CHANGELOG.md`](CHANGELOG.md). The working rules for agents in this repository are in
[`AGENTS.md`](AGENTS.md). Run `scripts/check.sh` before each commit in this repository.

## Skills

The skills are in [`.claude/skills/`](.claude/skills). The model starts a skill when its
description matches the request. The developer starts the skills `release`, `sweep` and `retro`
with a command: they have `disable-model-invocation: true`.

The rules that the skills need in each repository are in
[`develop/rules.md`](.claude/skills/develop/rules.md). They cover the replies to the developer,
the branch names, the merges, the commits, the issues and PRs, and the findings. The `AGENTS.md`
of a repository adds only its own rules.

| Skill | Use | Who starts it |
| --- | --- | --- |
| [`develop`](.claude/skills/develop/SKILL.md) | The workflow for each change: spec and tickets, one session for each ticket, review of the spec PR, merge. It also holds the fast lane, the finding fix, the coordinator and the resume. | The model, on each request for a change. |
| [`grilling`](.claude/skills/grilling/SKILL.md) | Asks the developer in rounds about the open decisions, until both have the same understanding. | The model, from `develop` and `feature-design`, or on "grill me". |
| [`feature-design`](.claude/skills/feature-design/SKILL.md) | The design phase of a change of UI class K1, K2 or K3: research, plan, grilling, prototype, review, ADR. | The model, from step 2 of `develop`. |
| [`write-docs`](.claude/skills/write-docs/SKILL.md) | Writes and reviews documentation for end users or developers. | The model, on a docs request and from step 8 of `develop`. |
| [`review`](.claude/skills/review/SKILL.md) | Sub-agents review a diff against the spec and the standards, or a merge commit for lost changes. | The model, from steps 9 and 14 of `develop`, or on request. |
| [`release`](.claude/skills/release/SKILL.md) | Prepares and merges a version release. A workflow creates the tag and the GitHub release. | The developer: `/release`. |
| [`sweep`](.claude/skills/sweep/SKILL.md) | Reports the sessions, branches and issues that the workflow leaves behind. Acts only after a yes. | The developer: `/sweep`. Step 1 of `develop` shows its short report. |
| [`retro`](.claude/skills/retro/SKILL.md) | Collects the gaps of a finished spec and files each gap of the workflow as a finding in the package repository. | The developer: `/retro <spec>`. |

## Configuration

Each repository that uses the package writes `.claude/workflow/config.md`. The skills read the
facts of the repository there, not from a literal path. The file holds only facts, no rules.
`update.sh` never writes it. Use the file of this repository as the example:
[`.claude/workflow/config.md`](.claude/workflow/config.md).

| Section | Facts |
| --- | --- |
| Repository | The GitHub repository, its branch and commit author, and the package repository. |
| Check command | The check command and where it runs. |
| Labels | The labels of the workflow on GitHub. |
| Standards | The standards and the catalogs that the skills load. |
| Surfaces of the end user | The surfaces of the end user and the tools for a prototype. |
| Generated files | The files that only the version release builds and commits. |
| Release | The release command, the tag workflow and the release branch. |
| Docs | The homes of the docs, the changelog and the workflow version. |

The keys of each section are in the config of this repository.

Keep each section and each key. Write "none" for a key that the repository does not have. The
copy check does not check the config. In this repository, the check `workflow` of
`scripts/check.sh` checks the sections and the lines "Owner/repo", "Package repository" and
"Check command".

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
4. On the first install, create each label of the section "Labels" of the config on GitHub. The
   command is in the recipe "Create a label" of
   [`develop/recipes.md`](.claude/skills/develop/recipes.md#labels).
5. Add `node .claude/workflow/scripts/check.mjs` to the check command of the repository.
6. Read the changelog entries that the script prints. Write them into the PR of the update. For a
   MAJOR version, write the migration steps into the PR.

The script writes these files:

| File | Content |
| --- | --- |
| `.claude/skills/<skill>/` | The skills of the package. |
| `.claude/workflow/scripts/` | `session-facts.sh`, `update.sh`, `check.mjs` and `frontier.mjs`, each one that the tag has. |
| `.claude/workflow/VERSION` | The version of the package, `X.Y.Z`. |
| `.claude/workflow/checksums` | The SHA-256 checksum of each copied file. |
| `.claude/settings.json` | The `SessionStart` hook, if it is missing. The other settings stay. |
| `.github/workflows/release.yml` | The tag workflow of the skill `release`, only if the repository has no file at this path. |

The repository adapts its copy of `.github/workflows/release.yml`, for example the release body
and the path of the changelog. The script never overwrites this file and does not list it in
`.claude/workflow/checksums`. It prints one line: copied, or present and kept.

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

The package repository itself has no hook. In it, run `bash scripts/session-facts.sh` by hand.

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

`update.sh` copies 4 scripts into `.claude/workflow/scripts/` of a repository that uses the
package: `update.sh`, `session-facts.sh`, `frontier.mjs` and `check.mjs`. The other scripts
are for the package repository only.

| Script | Use |
| --- | --- |
| `scripts/check.sh` | The check command. The CI runs it on each pull request. |
| `scripts/release.mjs` | The release command of the skill `release`. It prepares a version release in the working tree. |
| `scripts/frontier.mjs` | Step 11 of `develop`: decides the next actions of the coordinator for a spec. It finds the root of the repository with git, or takes `--root <dir>`. The header of the script describes the input and the output. |
| `scripts/update.sh` | Install and update of the package in a repository that uses it ([Install and update](#install-and-update)). |
| `scripts/check.mjs` | The copy check of a repository that uses the package ([Copy check](#copy-check)). |
| `scripts/session-facts.sh` | The facts of a session after a resume or a compaction ([Hook for resume](#hook-for-resume)). |

## Licence

The package has the MIT licence: [`LICENSE`](LICENSE). The skills `grilling`, `write-docs` and
`feature-design` adapt parts of the skills of Matt Pocock (`github.com/mattpocock/skills`, MIT
licence). Each adapted file names its source. `LICENSE` holds
the notice and the licence of the original.
