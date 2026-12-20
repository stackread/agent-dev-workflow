#!/usr/bin/env bash
# The check command of the package agent-dev-workflow. The CI runs the same command.
#
# Checks:
#   1. skills:  each .claude/skills/*/SKILL.md has "name" (the folder name) and "description"
#               (at most 1,024 characters). The skills release, sweep and retro have
#               "disable-model-invocation: true".
#   2. links:   each relative link in a Markdown file resolves to a file or a folder.
#   3. scripts: "bash -n" for each scripts/*.sh, and "node --test 'scripts/*.test.mjs'" when a
#               *.test.mjs exists.
#   4. version: VERSION holds X.Y.Z, and CHANGELOG.md has a section for it.
#   5. workflow: the core part of .claude/skills/develop/SKILL.md (before the marker
#               "<!-- end of core") has at most 20,000 characters (5,000 tokens) and holds the
#               steps 1 to 14 and F1 to F4, each with "**Gate:**". Only develop/recipes.md has
#               "gh api" commands. No Markdown file of the skills names `VERSION` or
#               `CHANGELOG.md` as a path. No Markdown file of the skills points to AGENTS.md
#               for the replies, the branch names or the commit rules. .claude/workflow/config.md has its sections and the
#               lines "Owner/repo", "Package repository" and "Check command". The templates
#               have "Findings", "Touches" and "Workflow version". develop/rules.md has the
#               replies, the branch finding/<n>-<slug> and the commit author. AGENTS.md names
#               the config and develop/rules.md.
#
# Usage: scripts/check.sh
# It prints one line "-- <check>: pass|FAIL" for each check and exits 1 when one check fails.

set -u

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
failed=0

if ! node "$root/scripts/check-docs.mjs" --root "$root" skills links; then
  failed=1
fi

scripts_ok=1
for file in "$root"/scripts/*.sh; do
  [ -e "$file" ] || continue
  if ! bash -n "$file"; then
    echo "   error: ${file#"$root"/}: bash -n failed"
    scripts_ok=0
  fi
done
if compgen -G "$root/scripts/*.test.mjs" > /dev/null; then
  # Node 22 takes a glob, not a folder: "node --test scripts/" does not find the tests.
  if ! output="$(cd "$root" && node --test 'scripts/*.test.mjs' 2>&1)"; then
    echo "$output" | sed 's/^/   /'
    echo "   error: node --test scripts/*.test.mjs failed"
    scripts_ok=0
  fi
fi
if [ "$scripts_ok" -eq 1 ]; then
  echo "-- scripts: pass"
else
  echo "-- scripts: FAIL"
  failed=1
fi

if ! node "$root/scripts/check-docs.mjs" --root "$root" version workflow; then
  failed=1
fi

if [ "$failed" -eq 0 ]; then
  echo "All checks passed."
  exit 0
fi
echo "Some checks failed. Read the lines \"error:\" above."
exit 1
