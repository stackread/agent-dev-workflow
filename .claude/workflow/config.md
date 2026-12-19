# Workflow config

The facts of this repository for the skills of the package `agent-dev-workflow`. A skill reads a
fact here, not from a literal path. This file holds only facts, no rules. A repository that uses
the package changes only this file (R2-Q2 of spec #1).

## Repository

- Owner/repo: `b0r1sp/agent-dev-workflow`
- Default branch: `main`
- Commit author: `b0r1sp <b0r1sp@users.noreply.github.com>`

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

## Standards

The skills `grilling`, `feature-design` and `write-docs` read these keys. A value "none" means:
skip the step that needs it, and use the default that the skill names.

- Design standard: none
- Language standard: none. Developer text follows the ASD-STE100 rules in `AGENTS.md`.
- Developer text rules: `AGENTS.md`, section "Replies to the developer" (ASD-STE100). This is the
  default when the config names no language standard.
- UI checker: none
- Pattern catalog: none
- Reference catalog: none
- Research folder: none

## Surfaces of the end user

- none. The readers of the package are developers and agents. Each change is class K0.

The skill `feature-design` reads these keys for a prototype (step 6).

- UI source: none
- Demo data: none
- Dev server: none
- Screenshot tool: none

## Generated files

- none. A spec branch does not commit a generated file of this list. The version release (skill
  `release`) builds and commits them (R3-Q6 of spec #1).

## Docs

The skill `write-docs` reads these keys.

- End-user docs: `README.md`
- End-user docs folder: none. The end-user docs are only `README.md`.
- Docs site navigation: none
- Developer docs: `AGENTS.md`, `.claude/skills/`, this file
- Entry for developers: `AGENTS.md`
- Changelog: `CHANGELOG.md`, section "Unreleased"
- Changelog fragments: none. A ticket writes its entry into the changelog, section "Unreleased".
- Format of the changelog fragments: none
- Docs check: `scripts/check.sh`, checks "skills" and "links"
- Workflow version: `VERSION`
- Diagram of the workflow: none
- ADR folder: none. The decisions are in the spec issues.
- Run folder of `feature-design`: none
