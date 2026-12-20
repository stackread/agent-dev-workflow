// Tests of scripts/update.sh with a temporary package repository and a temporary target.

import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { after, before, describe, test } from 'node:test';
import { join } from 'node:path';

import {
  SCRIPTS_DIR,
  commitAll,
  initRepo,
  packageRepo,
  run,
  sandbox,
} from './test-fixtures.mjs';

const SCRIPT = join(SCRIPTS_DIR, 'update.sh');
const MY_CONFIG = '# Workflow config of the target\n';

describe('update.sh', () => {
  let box;
  let pkg;
  let target;

  before(() => {
    box = sandbox();
    pkg = join(box.dir, 'package');
    packageRepo(pkg, box.env);
    target = join(box.dir, 'target');
    // The target has its own SKILL.md in the folder of a skill of the package.
    initRepo(target, box.env, {
      '.claude/workflow/config.md': MY_CONFIG,
      '.claude/skills/demo/SKILL.md': 'Own skill.\n',
    });
  });

  after(() => box.cleanup());

  function update(tag, ...flags) {
    return run('bash', [SCRIPT, '--from', pkg, '--target', target, ...flags, tag], {
      env: box.env,
      check: false,
    });
  }

  const read = (path) => readFileSync(join(target, path), 'utf8');

  test('rejects a tag that is not vX.Y.Z and writes nothing', () => {
    const result = update('1.0.0');
    assert.equal(result.status, 1);
    assert.match(result.stderr, /vX\.Y\.Z/);
    assert.ok(!existsSync(join(target, '.claude/workflow/VERSION')));
  });

  test('fails on a tag that does not exist', () => {
    const result = update('v9.9.9');
    assert.equal(result.status, 1);
    assert.match(result.stderr, /cannot clone the tag v9\.9\.9/);
  });

  test('writes the copy, the version, the checksums and the hook; keeps config.md', () => {
    const result = update('v1.0.0');
    assert.equal(result.status, 0, result.stderr);
    assert.equal(read('.claude/skills/demo/old.md'), 'Old file.\n');
    assert.ok(existsSync(join(target, '.claude/skills/demo/SKILL.md')));
    for (const script of ['update.sh', 'session-facts.sh', 'check.mjs']) {
      assert.ok(existsSync(join(target, '.claude/workflow/scripts', script)), script);
    }
    assert.ok(statSync(join(target, '.claude/workflow/scripts/session-facts.sh')).mode & 0o100);
    assert.ok(!existsSync(join(target, '.claude/workflow/scripts/check.sh')));
    assert.equal(read('.claude/workflow/VERSION'), '1.0.0\n');
    assert.equal(read('.claude/workflow/config.md'), MY_CONFIG);

    const checksums = read('.claude/workflow/checksums');
    assert.match(checksums, /^[0-9a-f]{64} {2}\.claude\/skills\/demo\/old\.md$/m);
    assert.match(checksums, /^[0-9a-f]{64} {2}\.claude\/workflow\/scripts\/check\.mjs$/m);
    assert.match(checksums, /^[0-9a-f]{64} {2}\.claude\/workflow\/VERSION$/m);
    assert.doesNotMatch(checksums, /config\.md/);

    // The tag workflow: copied, because the target has none, and not in the checksums.
    assert.equal(read('.github/workflows/release.yml'), 'name: Release 1.0.0\n');
    assert.doesNotMatch(checksums, /release\.yml/);
    assert.match(result.stdout, /^- \.github\/workflows\/release\.yml: copied\. Adapt it/m);

    const settings = JSON.parse(read('.claude/settings.json'));
    assert.deepEqual(settings.hooks.SessionStart, [
      {
        matcher: 'resume|compact',
        hooks: [
          {
            type: 'command',
            command: 'bash "$CLAUDE_PROJECT_DIR"/.claude/workflow/scripts/session-facts.sh',
            timeout: 5,
          },
        ],
      },
    ]);
    assert.match(result.stdout, /^Changelog entry of 1\.0\.0:$/m);
    assert.match(result.stdout, /^- First version\.$/m);
    assert.match(
      result.stdout,
      /^- overwritten, a file of the repository that was not in the old copy: \.claude\/skills\/demo\/SKILL\.md$/m,
    );
    commitAll(target, box.env, 'Install 1.0.0');
  });

  test('updates to a new version: removes old files, prints the new changelog entries', () => {
    const settings = JSON.parse(read('.claude/settings.json'));
    settings.permissions = { allow: ['Bash(ls:*)'] };
    writeFileSync(join(target, '.claude/settings.json'), JSON.stringify(settings));

    const result = update('v1.1.0');
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /the update\.sh of v1\.1\.0 differs from this script\. It runs now\./);
    assert.match(read('.claude/workflow/scripts/update.sh'), /# 1\.1\.0\n$/);
    assert.ok(!existsSync(join(target, '.claude/skills/demo/old.md')));
    assert.equal(read('.claude/skills/demo/new.md'), 'New file.\n');
    assert.equal(read('.claude/workflow/VERSION'), '1.1.0\n');
    assert.equal(read('.claude/workflow/config.md'), MY_CONFIG);
    assert.match(result.stdout, /^- removed, not in v1\.1\.0: \.claude\/skills\/demo\/old\.md$/m);
    assert.match(result.stdout, /^Changelog entries after 1\.0\.0 up to 1\.1\.0:$/m);
    assert.match(result.stdout, /^- Second version\.$/m);
    assert.doesNotMatch(result.stdout, /First version/);

    const after = JSON.parse(read('.claude/settings.json'));
    assert.equal(after.hooks.SessionStart.length, 1);
    assert.deepEqual(after.permissions, { allow: ['Bash(ls:*)'] });
    assert.match(result.stdout, /the SessionStart hook for session-facts\.sh is present/);

    // The tag workflow of v1.1.0 differs, but the copy of v1.0.0 stays.
    assert.equal(read('.github/workflows/release.yml'), 'name: Release 1.0.0\n');
    assert.doesNotMatch(read('.claude/workflow/checksums'), /release\.yml/);
    assert.match(result.stdout, /^- \.github\/workflows\/release\.yml: present and kept$/m);
    commitAll(target, box.env, 'Update 1.1.0');
  });

  test('keeps the own tag workflow of a target', () => {
    const own = join(box.dir, 'own-workflow');
    const ownWorkflow = 'name: Own release\n';
    initRepo(own, box.env, { '.github/workflows/release.yml': ownWorkflow });
    const result = run('bash', [SCRIPT, '--from', pkg, '--target', own, 'v1.1.0'], {
      env: box.env,
      check: false,
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(readFileSync(join(own, '.github/workflows/release.yml'), 'utf8'), ownWorkflow);
    assert.doesNotMatch(readFileSync(join(own, '.claude/workflow/checksums'), 'utf8'), /release\.yml/);
    assert.match(result.stdout, /^- \.github\/workflows\/release\.yml: present and kept$/m);
  });

  test('names a committed change of a copied file, and restores it', () => {
    writeFileSync(join(target, '.claude/skills/demo/new.md'), 'Changed here.\n');
    commitAll(target, box.env, 'Change a copied file');
    const result = update('v1.1.0');
    assert.equal(result.status, 0, result.stderr);
    assert.match(
      result.stdout,
      /^- overwritten, the repository had changed it: \.claude\/skills\/demo\/new\.md$/m,
    );
    assert.equal(read('.claude/skills/demo/new.md'), 'New file.\n');
    commitAll(target, box.env, 'Restore');
  });

  test('stops on an uncommitted change in the copy, and copies with --force', () => {
    writeFileSync(join(target, '.claude/skills/demo/new.md'), 'Not committed.\n');
    const stopped = update('v1.1.0');
    assert.equal(stopped.status, 1);
    assert.match(stopped.stderr, /uncommitted changes/);
    assert.equal(read('.claude/skills/demo/new.md'), 'Not committed.\n');

    const forced = update('v1.1.0', '--force');
    assert.equal(forced.status, 0, forced.stderr);
    assert.equal(read('.claude/skills/demo/new.md'), 'New file.\n');
  });

  test('ignores an uncommitted change of config.md', () => {
    writeFileSync(join(target, '.claude/workflow/config.md'), `${MY_CONFIG}More.\n`);
    const result = update('v1.1.0');
    assert.equal(result.status, 0, result.stderr);
    assert.equal(read('.claude/workflow/config.md'), `${MY_CONFIG}More.\n`);
  });
});
