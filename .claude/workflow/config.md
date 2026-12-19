# Workflow config

The facts of this repository for the skills of the package `agent-dev-workflow`. A skill reads a
fact here, not from a literal path. This file holds only facts, no rules. A repository that uses
the package changes only this file (R2-Q2 of spec #1).

## Repository

- Owner/repo: `b0r1sp/agent-dev-workflow`
- Default branch: `main`
- Commit author: `b0r1sp <b0r1sp@users.noreply.github.com>`
- Package repository: `b0r1sp/agent-dev-workflow`

## Check command

- Check command: `scripts/check.sh`. The CI runs the same command on each pull request.
- Check command on the spec branch (step 12): `scripts/check.sh`
- Hosts that the check command needs in a local session: none
- Parts of the check command: none (one part)

## Labels

| Label | Color | Meaning |
| --- | --- | --- |
| `spec` | `5319e7` | A spec issue. |
| `ticket` | `0e8a16` | A ticket issue, sub-issue of a spec. |
| `ready-for-agent` | `fbca04` | A released ticket. |
| `blocked` | `d93f0b` | A ticket that waits for the developer. |
| `finding` | `c5def5` | A finding beside the main work. |
| `idea` | `d4c5f9` | A placeholder spec: an idea without a grilling. |

## Standards

- Design standard: none
- Language standard: none. Developer text follows the ASD-STE100 rules in `AGENTS.md`.
- UI checker: none

## Surfaces of the end user

- none. The readers of the package are developers and agents. Each change is class K0.

## Generated files

- none. A spec branch does not commit a generated file of this list. The version release (skill
  `release`) builds and commits them (R3-Q6 of spec #1).

## Release

- Release command: `node scripts/release.mjs <version>`. It writes `VERSION` and moves
  "Unreleased" of the changelog into `## <version> - <date>`. It prints the new section.
- Tag workflow: `.github/workflows/release.yml`. On the merge of `release/<version>` into the
  default branch, it creates the tag `v<version>` and the GitHub release.
- Release branch: `release/<version>`

## Docs

- End-user docs: `README.md`
- Developer docs: `AGENTS.md`, `.claude/skills/`, this file
- Changelog: `CHANGELOG.md`, section "Unreleased"
- Workflow version: `VERSION`
- Diagram of the workflow: none
- ADR folder: none. The decisions are in the spec issues.
- Run folder of `feature-design`: none
