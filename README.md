# agent-dev-workflow

Skills and scripts for a development workflow with AI agents: grill the developer, write a spec
and tickets as GitHub issues, build each ticket in its own session away from keyboard, review,
merge and release.

State: bootstrap (version 0.1.0). The skills in `.claude/skills/` are a seed copy from
`b0r1sp/beancount-plugin`. Version 1.0.0 is the first version for use in other repositories.

Run `scripts/check.sh` before each commit.

## Make a release

Only the developer starts a version release. The skill
[`release`](.claude/skills/release/SKILL.md) has the steps.

1. Ask for a release in a session, for example "make a release" or "release 1.2.0".
2. Confirm the version that the agent proposes.
3. Read the release PR from `release/<version>` and approve it in the session.
4. The agent merges the PR. The workflow
   [`.github/workflows/release.yml`](.github/workflows/release.yml) creates the tag
   `v<version>` and the GitHub release. The agent gives you the URL.

The release command `node scripts/release.mjs <version>` writes `VERSION` and moves "Unreleased"
of `CHANGELOG.md` into `## <version> - <date>`. It changes no file on an error.

The working rules for agents are in [`AGENTS.md`](AGENTS.md). The changes are in
[`CHANGELOG.md`](CHANGELOG.md). The licence is in [`LICENSE`](LICENSE).
