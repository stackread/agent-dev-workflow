#!/usr/bin/env bash
# The check command of the package agent-dev-workflow. The CI runs the same command.
#
# Checks:
#   1. skills:  each .claude/skills/*/SKILL.md has "name" (the folder name) and "description"
#               (at most 1,024 characters).
#   2. links:   each relative link in a Markdown file resolves to a file or a folder.
#   3. scripts: "bash -n" for each scripts/*.sh, and "node --test 'scripts/*.test.mjs'" when a
#               *.test.mjs exists.
#   4. version: VERSION holds X.Y.Z, and CHANGELOG.md has a section for it.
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

if ! node "$root/scripts/check-docs.mjs" --root "$root" version; then
  failed=1
fi

if [ "$failed" -eq 0 ]; then
  echo "All checks passed."
  exit 0
fi
echo "Some checks failed. Read the lines \"error:\" above."
exit 1
