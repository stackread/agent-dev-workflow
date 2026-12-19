// Tests of scripts/release.mjs. Run: node --test 'scripts/*.test.mjs'
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { checkVersion } from './check-docs.mjs';
import { compareVersions, main, parseVersion, prepare, ReleaseError, today } from './release.mjs';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'release.mjs');

const CHANGELOG = `# Changelog

Intro text.

## Unreleased

### Added

- A new skill.
  A second line of the entry.

### Changed

- A changed rule.

## 1.1.0 - 2026-12-01

### Added

- An old entry.
`;

function copy(changelog = CHANGELOG, version = '1.1.0\n') {
  const root = mkdtempSync(join(tmpdir(), 'release-test-'));
  writeFileSync(join(root, 'CHANGELOG.md'), changelog);
  writeFileSync(join(root, 'VERSION'), version);
  return root;
}

function files(root) {
  return {
    changelog: readFileSync(join(root, 'CHANGELOG.md'), 'utf8'),
    version: readFileSync(join(root, 'VERSION'), 'utf8'),
    names: readdirSync(root).sort(),
  };
}

test('prepare writes VERSION and the section of the version', () => {
  const root = copy();
  try {
    const section = prepare(root, '1.2.3', '2026-12-19');
    const { changelog, version, names } = files(root);
    assert.equal(version, '1.2.3\n');
    assert.equal(
      changelog,
      `# Changelog

Intro text.

## Unreleased

## 1.2.3 - 2026-12-19

### Added

- A new skill.
  A second line of the entry.

### Changed

- A changed rule.

## 1.1.0 - 2026-12-01

### Added

- An old entry.
`,
    );
    assert.equal(section, '### Added\n\n- A new skill.\n  A second line of the entry.\n\n### Changed\n\n- A changed rule.\n');
    assert.deepEqual(names, ['CHANGELOG.md', 'VERSION']);
    assert.deepEqual(checkVersion(root).errors, []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('prepare works when "Unreleased" is the last section', () => {
  const root = copy('# Changelog\n\n## Unreleased\n\n- One entry.\n', '0.1.0\n');
  try {
    prepare(root, '0.2.0', '2026-12-19');
    assert.equal(files(root).changelog, '# Changelog\n\n## Unreleased\n\n## 0.2.0 - 2026-12-19\n\n- One entry.\n');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

for (const [name, version, message] of [
  ['a version without three parts', '1.2', /not X\.Y\.Z/],
  ['a version with a leading zero', '1.02.0', /not X\.Y\.Z/],
  ['a version with a prefix v', 'v1.2.0', /not X\.Y\.Z/],
  ['the current version', '1.1.0', /not higher than the current version 1\.1\.0/],
  ['a lower version', '1.0.9', /not higher than the current version 1\.1\.0/],
]) {
  test(`prepare fails and changes no file for ${name}`, () => {
    const root = copy();
    try {
      const before = files(root);
      assert.throws(() => prepare(root, version, '2026-12-19'), (error) => {
        assert.ok(error instanceof ReleaseError);
        assert.match(error.message, message);
        return true;
      });
      assert.deepEqual(files(root), before);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}

for (const [name, changelog, date, message] of [
  ['an empty "Unreleased"', '# Changelog\n\n## Unreleased\n\n### Added\n\n## 1.1.0 - 2026-12-01\n\n- Old.\n', '2026-12-19', /has no entry/],
  ['no "Unreleased"', '# Changelog\n\n## 1.1.0 - 2026-12-01\n\n- Old.\n', '2026-12-19', /is missing/],
  ['a date that is not YYYY-MM-DD', CHANGELOG, '19.12.2026', /not YYYY-MM-DD/],
  ['a date that does not exist', CHANGELOG, '2026-02-30', /not a valid date/],
]) {
  test(`prepare fails and changes no file for ${name}`, () => {
    const root = copy(changelog);
    try {
      const before = files(root);
      assert.throws(() => prepare(root, '1.2.0', date), (error) => {
        assert.ok(error instanceof ReleaseError);
        assert.match(error.message, message);
        return true;
      });
      assert.deepEqual(files(root), before);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}

test('prepare fails when VERSION does not hold X.Y.Z', () => {
  const root = copy(CHANGELOG, 'one\n');
  try {
    assert.throws(() => prepare(root, '1.2.0', '2026-12-19'), /VERSION: the version "one"/);
    assert.equal(files(root).changelog, CHANGELOG);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('parseVersion and compareVersions order the versions by number', () => {
  assert.deepEqual(parseVersion('10.0.2'), [10, 0, 2]);
  assert.ok(compareVersions(parseVersion('1.10.0'), parseVersion('1.9.0')) > 0);
  assert.ok(compareVersions(parseVersion('2.0.0'), parseVersion('10.0.0')) < 0);
  assert.equal(compareVersions(parseVersion('1.2.3'), parseVersion('1.2.3')), 0);
});

test('today gives the local date as YYYY-MM-DD', () => {
  assert.equal(today(new Date(2026, 0, 5, 12)), '2026-01-05');
});

function capture() {
  const chunks = [];
  return { write: (text) => chunks.push(text), text: () => chunks.join('') };
}

test('main prints the section and returns 0', () => {
  const root = copy();
  try {
    const out = capture();
    const err = capture();
    assert.equal(main(['1.2.0', '--date', '2026-12-19', '--root', root], out, err), 0);
    assert.match(out.text(), /^### Added\n/);
    assert.equal(err.text(), '');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('main returns 1 on an error and 2 on a usage error', () => {
  const root = copy();
  try {
    const err = capture();
    assert.equal(main(['1.2', '--root', root], capture(), err), 1);
    assert.match(err.text(), /No file changed\./);
    assert.equal(main(['--root', root], capture(), capture()), 2);
    assert.equal(main(['1.2.0', '1.3.0', '--root', root], capture(), capture()), 2);
    assert.equal(main(['1.2.0', '--date'], capture(), capture()), 2);
    assert.equal(main(['1.2.0', '--force'], capture(), capture()), 2);
    assert.equal(files(root).version, '1.1.0\n');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the command line runs the script', () => {
  const root = copy();
  try {
    const ok = spawnSync(process.execPath, [SCRIPT, '1.2.3', '--date', '2026-12-19', '--root', root], {
      encoding: 'utf8',
    });
    assert.equal(ok.status, 0, ok.stderr);
    assert.equal(files(root).version, '1.2.3\n');
    const lower = spawnSync(process.execPath, [SCRIPT, '1.2.3', '--root', root], { encoding: 'utf8' });
    assert.equal(lower.status, 1);
    assert.match(lower.stderr, /not higher than the current version 1\.2\.3/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
