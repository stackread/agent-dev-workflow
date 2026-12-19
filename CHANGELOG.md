# Changelog

The changes of the package `agent-dev-workflow`, for each version. The newest version is first.
The versions follow semver: MAJOR needs a migration of a running spec, MINOR applies from the next
phase, PATCH needs no action.

## Unreleased

### Added

- The check command `scripts/check.sh` and the CI.
- `develop`: the core part with all steps and gates in the first 5,000 tokens of `SKILL.md`, and
  a check of its size. One trigger for each case in the description: new request, ticket
  session, coordinator, resume.
- `develop`: the fast lane for a K0 or K1 change in one session, and the finding fix on
  `finding/<n>-<slug>`.
- `develop`: the finding triage, `templates/finding.md`, and the section "Findings" in the PR
  templates.
- `develop`: the section "Touches" in the spec template and the comparison with the open specs
  at steps 1 and 5.
- `develop`: the guard at step 14, the broadcast "landed", the merge of the spec tip before a
  ticket PR, work-in-progress pushes, the deletion of the prototype branch, and the line
  "Workflow version" with the rules for PATCH, MINOR and MAJOR.
- `develop/recipes.md` with all `gh api` commands, and `.claude/workflow/config.md` with the
  facts of the repository.
- The check `workflow` of `scripts/check.sh`.
- The skill `review`: in the mode "diff", one sub-agent checks the spec and one checks the
  standards. In the mode "lost changes", one sub-agent compares a merge commit with both parents.
  Each finding has an axis, `file:line`, a rule and "must" or "should". A "must" finding blocks
  the merge.

### Changed

- `develop` reads the facts of the repository from the config, not from paths of
  `b0r1sp/beancount-plugin`. A handed-over spec gets its ticket sessions from the fresh
  coordinator.
- The description of `develop` has at most 1,024 characters. The seed exception for it is gone.
- `develop` step 9 and the guard of step 14 start the skill `review`. `afk.md` and
  `coordinate.md` do not repeat its instruction. `write-docs/review.md` is the docs list of the
  standards sub-agent of `review`.

## 0.1.0 - 2026-12-19

### Added

- Seed: a copy of the skills `develop`, `feature-design` and `write-docs` of
  `b0r1sp/beancount-plugin` (commit 4e89738). The package builds itself with it until 1.0.0.
- `AGENTS.md`, `CLAUDE.md`, `LICENSE` (MIT, with the notice for the adapted skills of Matt Pocock).
