# Changelog

The changes of the package `agent-dev-workflow`, for each version. The newest version is first.
The versions follow semver: MAJOR needs a migration of a running spec, MINOR applies from the next
phase, PATCH needs no action.

## Unreleased

## 1.1.0 - 2026-12-20

### Added

- `develop/rules.md`: the rules that the skills need in each repository (replies, branch names,
  merges, commits, issues and PRs, findings). Each skill points there, not to `AGENTS.md`. The
  check `workflow` fails when a skill points to `AGENTS.md` for the replies, the branch names or
  the commit rules. Migration: remove these rules from the `AGENTS.md` of the repository, or keep
  them identical. See [`develop/rules.md`](.claude/skills/develop/rules.md). (#34, #33)
- `scripts/update.sh` copies `.github/workflows/release.yml` of the tag when the repository has
  no file at that path. It never overwrites the file and does not list it in the checksums.
  Adapt the copy to the repository (release body, changelog). (#34, #32)

### Changed

- `develop`: `SKILL.md` and `coordinate.md` name `scripts/frontier.mjs` (package) and
  `.claude/workflow/scripts/frontier.mjs` (repository that uses the package) without a relative
  link. The link broke the link check of a repository that uses the package. (#34)
- The skills name the file of the config key "Workflow version" instead of `VERSION`, and the
  changelog of the package repository instead of `CHANGELOG.md`. The check `workflow` fails
  when a skill names one of them again. (#34)
- The package moved to `stackread/agent-dev-workflow`. The config and the default of `--from` of
  `scripts/update.sh` name the new owner. (#34)

## 1.0.0 - 2026-12-19

### Added

- The check command `scripts/check.sh` and the CI. (#2)
- `develop`: the core part with all steps and gates in the first 5,000 tokens of `SKILL.md`, and
  a check of its size. One trigger for each case in the description: new request, ticket
  session, coordinator, resume. (#3)
- `develop`: the fast lane for a K0 or K1 change in one session, and the finding fix on
  `finding/<n>-<slug>`. (#3)
- `develop`: the finding triage, `templates/finding.md`, and the section "Findings" in the PR
  templates. (#3)
- `develop`: the section "Touches" in the spec template and the comparison with the open specs
  at steps 1 and 5. (#3)
- `develop`: the guard at step 14, the broadcast "landed", the merge of the spec tip before a
  ticket PR, work-in-progress pushes, the deletion of the prototype branch, and the line
  "Workflow version" with the rules for PATCH, MINOR and MAJOR. (#3)
- `develop/recipes.md` with all `gh api` commands, and `.claude/workflow/config.md` with the
  facts of the repository. (#3)
- The check `workflow` of `scripts/check.sh`. (#3)
- `scripts/update.sh vX.Y.Z`: copies the skills and the scripts of the package at a tag into a
  repository, with `.claude/workflow/VERSION`, `.claude/workflow/checksums` and the
  `SessionStart` hook. It keeps `.claude/workflow/config.md` and prints the changelog entries
  between the old and the new version. (#9)
- `scripts/check.mjs`: the copy check. It fails when a copied file differs from its checksum. (#9)
- `scripts/session-facts.sh`: the facts of a session after a resume or a compaction, for the
  `SessionStart` hook with the matcher `resume|compact`. (#9)
- `develop`: the section "Resume" maps each fact of `session-facts.sh` to an action. (#9)
- The skill `grilling`: one skill with the roots for K0, for a docs-only change and for a design,
  with the source and the licence of the original by Matt Pocock. It replaces
  `develop/grilling.md` and `feature-design/grilling.md`. (#4)
- `write-docs/developer-text.md`: the ASD-STE100 rules, the default when the config names no
  language standard. (#4)
- New keys in `.claude/workflow/config.md` for `feature-design` and `write-docs`: pattern
  catalog, reference catalog, research folder, UI source, demo data, dev server, screenshot tool,
  end-user docs folder, docs site navigation, entry for developers, changelog fragments and their
  format, docs check. (#4)
- `scripts/frontier.mjs`: decides the next actions of step 11 for a spec (`start`, `archive`,
  `archive_by_hand`, `ask_developer`, `open_spec_pr`, `wait`). The coordinator gives it the
  states of the sessions as JSON and executes the actions. (#10)
- `scripts/frontier.mjs` also runs as the copy `.claude/workflow/scripts/frontier.mjs` in a
  repository that uses the package. It finds the root of the repository with
  `git rev-parse --show-toplevel` in the working directory, or takes `--root <dir>`. (#23)
- The skill `sweep`: a report of the sessions, branches and issues that the workflow leaves
  behind, in seven sections. It acts only after a yes of the developer for each section. Only the
  developer starts it. `develop` step 1 shows its short report. Its commands are in
  `develop/recipes.md`, section "Sweep". (#7)
- The label `idea` for a placeholder spec in `.claude/workflow/config.md`. (#7)
- The skill `retro`. It collects the gaps of a finished spec. It sorts each gap into a gap of the
  workflow or a gap of the repository. After a yes of the developer, it files each workflow gap
  as a `finding` issue in the package repository. Only the developer invokes it. (#8)
- `.claude/workflow/config.md`: the key "Package repository". `develop/recipes.md`: the recipes
  "Read the body of a PR", "List the PRs into a branch" and "List the PRs of a branch". (#8)
- `scripts/check.sh`: the skills `release`, `sweep` and `retro` must have
  `disable-model-invocation: true`, and the config must have the line "Package repository". (#8)
- The skill `release` for a version release. Only the developer starts it. (#6)
- The tag workflow `.github/workflows/release.yml`: it creates the tag `v<version>` and the
  GitHub release on the merge of a branch `release/<version>`. (#6)
- The release command `scripts/release.mjs`, the section "Release" of the config, and the
  recipes of the section "Releases" in `develop/recipes.md`. (#6)
- The skill `review`: in the mode "diff", one sub-agent checks the spec and one checks the
  standards. In the mode "lost changes", one sub-agent compares a merge commit with both parents.
  Each finding has an axis, `file:line`, a rule and "must" or "should". A "must" finding blocks
  the merge. (#5)
- `README.md`: the skills and who starts them, the scripts, the configuration, the licence and
  the notice for Matt Pocock. (#11)

### Changed

- `develop` reads the facts of the repository from the config, not from paths of
  `b0r1sp/beancount-plugin`. A handed-over spec gets its ticket sessions from the fresh
  coordinator. (#3)
- The description of `develop` has at most 1,024 characters. The seed exception for it is gone. (#3)
- `develop` step 9 and the guard of step 14 start the skill `review`. `afk.md` and
  `coordinate.md` do not repeat its instruction. `write-docs/review.md` is the docs list of the
  standards sub-agent of `review`. (#5)
- `feature-design` and `write-docs` read the paths of the standards, the catalogs, the UI, the
  docs and the changelog from the config. When the config names no language standard, the
  ASD-STE100 rules of `write-docs/developer-text.md` are the default. (#4)
- `develop/coordinate.md` step 11 runs `scripts/frontier.mjs` and executes its actions, instead
  of the checks by hand. (#10)

### Removed

- The state "bootstrap" and its section in `AGENTS.md`. The package builds itself with its own
  skills in `.claude/skills/`. (#11)
- The seed exceptions of `scripts/check-docs.mjs`. A link to a missing file in a skill fails the
  check `links`, also for a path of `b0r1sp/beancount-plugin`. (#11)

## 0.1.0 - 2026-12-19

### Added

- Seed: a copy of the skills `develop`, `feature-design` and `write-docs` of
  `b0r1sp/beancount-plugin` (commit 4e89738). The package builds itself with it until 1.0.0.
- `AGENTS.md`, `CLAUDE.md`, `LICENSE` (MIT, with the notice for the adapted skills of Matt Pocock).
