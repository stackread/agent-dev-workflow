# Working rules for this repository

This repository is the package `agent-dev-workflow`: skills and scripts for a development workflow
with AI agents (spec, tickets, sessions away from keyboard, review, release). These rules apply
to each agent that works in this repository. The package builds itself with its own skills in
`.claude/skills/`.

## Facts of this repository

- The facts of this repository are in `.claude/workflow/config.md`: owner/repo, check command,
  labels, standards, generated files, commit author. A skill reads a fact there.
- The check command is `scripts/check.sh`. The CI runs the same command on each pull request.

## Rules of the workflow

Follow the rules in `.claude/skills/develop/rules.md`: the replies to the developer (ASD-STE100),
the branch names, the merges, the commits, the issues and PRs, and the findings. The package
ships the file to each repository that uses it.

Write all files of this repository in English, with the style of the replies.

## Shell commands

Each of these rules prevents a permission prompt for the developer.

- Run one command in each shell call. Do not chain commands with `;` or `&&`.
- Pipe only into read-only filters: `grep`, `head`, `tail`, `wc`, `sort`.
- Do not use `cd` in a command. Use paths from the working directory.
- Use no shell variables and no command substitution (`$(…)`, backticks). Write the values out.
- Do not run Python from a heredoc or `-c`. Write the script to a temporary file, then run the file.

## Way of working

- For each change, start the skill `develop` (`.claude/skills/develop/SKILL.md`) before you write
  code. Build only released tickets (label `ready-for-agent`). In the fast lane and in a finding
  fix, build only the issue that the developer approved in the session.
- The only direct push to `main` was the first commit of the package, with the permission of the
  developer.
- The rules for findings come from spec #378 of `b0r1sp/beancount-plugin`.
