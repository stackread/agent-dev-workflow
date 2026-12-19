#!/usr/bin/env node
// The release command of this repository (key "Release command" of .claude/workflow/config.md).
// It prepares a version release in the working tree. It does not commit, push or tag. The skill
// release (.claude/skills/release/SKILL.md) runs it on the branch release/<version>.
//
// Usage: node scripts/release.mjs <version> [--date YYYY-MM-DD] [--root <dir>]
//
// Steps:
//   1. It reads VERSION and the section "## Unreleased" of CHANGELOG.md.
//   2. It writes the section "## <version> - <date>" with the lines of "Unreleased", under an
//      empty "## Unreleased".
//   3. It writes <version> into VERSION.
//   4. It prints the new section without its heading, for the text of the release PR.
//
// It stops with an error and changes no file when the version is not X.Y.Z, when the version is
// not higher than the version in VERSION, when the date is not valid, or when "Unreleased" has no
// entry. Exit code 0: the release is prepared. 1: an error, no file changed. 2: a usage error.
// This script uses no npm dependency.

import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const VERSION_FILE = 'VERSION';
export const CHANGELOG_FILE = 'CHANGELOG.md';
export const UNRELEASED = '## Unreleased';

const VERSION_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// An error that stops the release before it changes a file.
export class ReleaseError extends Error {}

// Returns [X, Y, Z] of a version "X.Y.Z", or throws a ReleaseError.
export function parseVersion(text, where = 'The version') {
  const match = VERSION_PATTERN.exec(text);
  if (!match) throw new ReleaseError(`${where} "${text}" is not X.Y.Z, for example 1.2.0.`);
  return match.slice(1, 4).map(Number);
}

// Returns a negative number, 0 or a positive number when a is lower, equal or higher than b.
export function compareVersions(a, b) {
  for (let k = 0; k < 3; k += 1) {
    if (a[k] !== b[k]) return a[k] - b[k];
  }
  return 0;
}

// Returns today in the local time zone as YYYY-MM-DD.
export function today(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function checkDate(date) {
  if (!DATE_PATTERN.test(date)) throw new ReleaseError(`The date "${date}" is not YYYY-MM-DD.`);
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw new ReleaseError(`The date "${date}" is not a valid date.`);
  }
}

// Removes the blank lines at the start and at the end of a list of lines.
function trimBlank(lines) {
  let start = 0;
  let end = lines.length;
  while (start < end && lines[start].trim() === '') start += 1;
  while (end > start && lines[end - 1].trim() === '') end -= 1;
  return lines.slice(start, end);
}

// Splits a changelog into the lines before "## Unreleased", the lines of "Unreleased" without
// the heading, and the lines from the next section of level 2 on.
export function splitChangelog(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const start = lines.findIndex((line) => line.trim() === UNRELEASED);
  if (start === -1) {
    throw new ReleaseError(`${CHANGELOG_FILE}: the heading "${UNRELEASED}" is missing.`);
  }
  let end = lines.findIndex((line, k) => k > start && line.startsWith('## '));
  if (end === -1) end = lines.length;
  return { head: lines.slice(0, start), unreleased: lines.slice(start + 1, end), rest: lines.slice(end) };
}

// Returns the new text of the changelog and the body of the new section (without the heading).
export function releaseChangelog(text, version, date) {
  const { head, unreleased, rest } = splitChangelog(text);
  const body = trimBlank(unreleased);
  if (!body.some((line) => /^\s*- \S/.test(line))) {
    throw new ReleaseError(`${CHANGELOG_FILE}: "${UNRELEASED}" has no entry.`);
  }
  const tail = trimBlank(rest);
  const lines = [
    ...head,
    UNRELEASED,
    '',
    `## ${version} - ${date}`,
    '',
    ...body,
    ...(tail.length > 0 ? ['', ...tail] : []),
  ];
  return { changelog: `${lines.join('\n')}\n`, section: `${body.join('\n')}\n` };
}

// Writes each file through a temporary file and a rename. An error before the first rename
// changes no file.
function writeAll(files) {
  const temporary = [];
  try {
    for (const [path, text] of files) {
      const tmp = `${path}.release-tmp`;
      writeFileSync(tmp, text, 'utf8');
      temporary.push([tmp, path]);
    }
  } catch (error) {
    for (const [tmp] of temporary) rmSync(tmp, { force: true });
    throw error;
  }
  for (const [tmp, path] of temporary) renameSync(tmp, path);
}

// Prepares the release in root. Returns the body of the new section. Throws a ReleaseError and
// changes no file on an error.
export function prepare(root, version, date = today()) {
  const next = parseVersion(version);
  checkDate(date);
  const versionPath = join(root, VERSION_FILE);
  const changelogPath = join(root, CHANGELOG_FILE);
  if (!existsSync(versionPath)) throw new ReleaseError(`${VERSION_FILE}: missing.`);
  if (!existsSync(changelogPath)) throw new ReleaseError(`${CHANGELOG_FILE}: missing.`);
  const current = readFileSync(versionPath, 'utf8').trim();
  const currentParts = parseVersion(current, `${VERSION_FILE}: the version`);
  if (compareVersions(next, currentParts) <= 0) {
    throw new ReleaseError(`The version ${version} is not higher than the current version ${current}.`);
  }
  const { changelog, section } = releaseChangelog(readFileSync(changelogPath, 'utf8'), version, date);
  // All checks passed. From here on, the script writes.
  writeAll([
    [changelogPath, changelog],
    [versionPath, `${version}\n`],
  ]);
  return section;
}

const USAGE = 'Usage: node scripts/release.mjs <version> [--date YYYY-MM-DD] [--root <dir>]';

export function main(argv, out = process.stdout, err = process.stderr) {
  let root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  let date = today();
  const positional = [];
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--date' || argv[i] === '--root') {
      if (argv[i + 1] === undefined) {
        err.write(`release.mjs: ${argv[i]} needs a value.\n${USAGE}\n`);
        return 2;
      }
      if (argv[i] === '--date') date = argv[i + 1];
      else root = resolve(argv[i + 1]);
      i += 1;
    } else if (argv[i].startsWith('-')) {
      err.write(`release.mjs: unknown option "${argv[i]}".\n${USAGE}\n`);
      return 2;
    } else {
      positional.push(argv[i]);
    }
  }
  if (positional.length !== 1) {
    err.write(`release.mjs: give exactly one version.\n${USAGE}\n`);
    return 2;
  }
  try {
    out.write(prepare(root, positional[0], date));
    return 0;
  } catch (error) {
    if (error instanceof ReleaseError) {
      err.write(`release.mjs: ${error.message} No file changed.\n`);
    } else {
      err.write(`release.mjs: ${error.message}. Check the files with git status and git diff.\n`);
    }
    return 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
