// Tests of scripts/check.mjs: the unit functions, and the path update.sh -> change -> check.

import assert from 'node:assert/strict';
import { rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { after, before, describe, test } from 'node:test';
import { join } from 'node:path';

import { checkCopy, checksum, parseChecksums } from './check.mjs';
import {
  SCRIPTS_DIR,
  commitAll,
  initRepo,
  packageRepo,
  run,
  sandbox,
  writeFiles,
} from './test-fixtures.mjs';

const HASH = 'a'.repeat(64);

describe('parseChecksums', () => {
  test('reads the lines of sha256sum and ignores comments', () => {
    const { entries, errors } = parseChecksums(`# comment\n\n${HASH}  a/b.md\n${HASH} *c d.md\n`);
    assert.deepEqual(entries, [
      { hash: HASH, path: 'a/b.md' },
      { hash: HASH, path: 'c d.md' },
    ]);
    assert.deepEqual(errors, []);
  });

  test('reports a line in a different format', () => {
    const { errors } = parseChecksums('xyz a.md\n');
    assert.equal(errors.length, 1);
    assert.match(errors[0], /:1: not/);
  });
});

describe('checkCopy', () => {
  let box;
  before(() => {
    box = sandbox();
  });
  after(() => box.cleanup());

  test('fails without a checksums file', () => {
    const { errors } = checkCopy(box.dir);
    assert.equal(errors.length, 1);
    assert.match(errors[0], /checksums: missing/);
  });

  test('fails on a checksums file without entries', () => {
    writeFiles(box.dir, { '.claude/workflow/checksums': '# only a comment\n' });
    const { errors } = checkCopy(box.dir);
    assert.equal(errors.length, 1);
    assert.match(errors[0], /no checksums/);
  });

  test('fails on a missing file and on a different file, and names each file', () => {
    writeFiles(box.dir, { 'same.md': 'same\n', 'changed.md': 'changed\n' });
    const same = checksum(join(box.dir, 'same.md'));
    writeFiles(box.dir, {
      '.claude/workflow/checksums': `${same}  same.md\n${HASH}  changed.md\n${HASH}  gone.md\n`,
    });
    const { errors } = checkCopy(box.dir);
    assert.equal(errors.length, 2);
    assert.match(errors[0], /^changed\.md: differs from its checksum/);
    assert.match(errors[1], /^gone\.md: missing/);
  });
});

describe('check.mjs after update.sh', () => {
  let box;
  let target;
  let pkg;

  before(() => {
    box = sandbox();
    pkg = join(box.dir, 'package');
    packageRepo(pkg, box.env);
    target = join(box.dir, 'target');
    initRepo(target, box.env, { 'README.md': 'Target\n' });
  });
  after(() => box.cleanup());

  // --force: the restore after a change that is not committed.
  const update = (...flags) =>
    run(
      'bash',
      [join(SCRIPTS_DIR, 'update.sh'), '--from', pkg, '--target', target, ...flags, 'v1.1.0'],
      { env: box.env },
    );
  // The copied check.mjs finds the root from its own place.
  const check = (dir = target) =>
    run('node', [join(dir, '.claude/workflow/scripts/check.mjs')], {
      cwd: box.dir,
      env: box.env,
      check: false,
    });

  test('passes after update.sh', () => {
    update();
    commitAll(target, box.env, 'Install');
    const result = check();
    assert.equal(result.status, 0, result.stdout);
    assert.match(result.stdout, /^-- copy: pass$/m);
  });

  test('runs also through a symlink to the repository', () => {
    const link = join(box.dir, 'link');
    symlinkSync(target, link);
    writeFileSync(join(target, '.claude/skills/demo/new.md'), 'changed\n');
    try {
      const result = check(link);
      assert.equal(result.status, 1, result.stdout);
      assert.match(result.stdout, /^-- copy: FAIL$/m);
    } finally {
      writeFileSync(join(target, '.claude/skills/demo/new.md'), 'New file.\n');
    }
  });

  test('fails after a change of a copied file and names the file', () => {
    writeFileSync(join(target, '.claude/skills/demo/SKILL.md'), 'changed\n');
    const result = check();
    assert.equal(result.status, 1);
    assert.match(result.stdout, /error: \.claude\/skills\/demo\/SKILL\.md: differs from its checksum/);
    assert.match(result.stdout, /^-- copy: FAIL$/m);
  });

  test('passes again after update.sh restores the copy', () => {
    update('--force');
    assert.equal(check().status, 0);
  });

  test('ignores a change of config.md', () => {
    writeFiles(target, { '.claude/workflow/config.md': '# My config\n' });
    assert.equal(check().status, 0);
    rmSync(join(target, '.claude/workflow/config.md'));
  });
});
