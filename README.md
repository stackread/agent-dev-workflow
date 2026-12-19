# agent-dev-workflow

Skills and scripts for a development workflow with AI agents: grill the developer, write a spec
and tickets as GitHub issues, build each ticket in its own session away from keyboard, review,
merge and release.

State: bootstrap (version 0.1.0). The skills in `.claude/skills/` are a seed copy from
`b0r1sp/beancount-plugin`. Version 1.0.0 is the first version for use in other repositories.

Run `scripts/check.sh` before each commit.

## Scripts

| Script | Use |
| --- | --- |
| `scripts/check.sh` | The check command. The CI runs it on each pull request. |
| `scripts/frontier.mjs` | Step 11 of `develop`: decides the next actions of the coordinator for a spec. The header of the script describes the input and the output. |

The working rules for agents are in [`AGENTS.md`](AGENTS.md). The changes are in
[`CHANGELOG.md`](CHANGELOG.md). The licence is in [`LICENSE`](LICENSE).
