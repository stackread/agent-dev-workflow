# agent-dev-workflow

Skills and scripts for a development workflow with AI agents: grill the developer, write a spec
and tickets as GitHub issues, build each ticket in its own session away from keyboard, review,
merge and release.

State: bootstrap (version 0.1.0). The skills in `.claude/skills/` are a seed copy from
`b0r1sp/beancount-plugin`. Version 1.0.0 is the first version for use in other repositories.

Run `scripts/check.sh` before each commit.

The working rules for agents are in [`AGENTS.md`](AGENTS.md). The changes are in
[`CHANGELOG.md`](CHANGELOG.md). The licence is in [`LICENSE`](LICENSE).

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
