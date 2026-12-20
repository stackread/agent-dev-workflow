// Fixtures for the tests of session-facts.sh, update.sh and check.mjs: temporary git
// repositories with an isolated git configuration. This file is not a test and not shipped.

import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SCRIPTS_DIR = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = resolve(SCRIPTS_DIR, '..');

// Creates a temporary folder with an empty global git config. Returns { dir, env, cleanup }.
export function sandbox() {
  const dir = mkdtempSync(join(tmpdir(), 'adw-test-'));
  const gitConfig = join(dir, 'gitconfig');
  writeFileSync(gitConfig, '');
  const env = {
    ...process.env,
    GIT_CONFIG_GLOBAL: gitConfig,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Test',
    GIT_AUTHOR_EMAIL: 'test@example.invalid',
    GIT_COMMITTER_NAME: 'Test',
    GIT_COMMITTER_EMAIL: 'test@example.invalid',
  };
  return { dir, env, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

// Runs a command. Returns { status, stdout, stderr }. Throws when check is true and it fails.
export function run(command, args, { cwd, env, check = true } = {}) {
  const result = spawnSync(command, args, { cwd, env, encoding: 'utf8' });
  if (check && result.status !== 0) {
    throw new Error(
      `${command} ${args.join(' ')} failed (${result.status}):\n${result.stdout}\n${result.stderr}`,
    );
  }
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

export function git(cwd, env, ...args) {
  return run('git', args, { cwd, env }).stdout.trim();
}

// Writes the files of an object { "<path>": "<content>" } under a folder.
export function writeFiles(root, files) {
  for (const [path, content] of Object.entries(files)) {
    const file = join(root, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
}

// Creates a git repository with one commit on main.
export function initRepo(dir, env, files) {
  mkdirSync(dir, { recursive: true });
  git(dir, env, 'init', '--quiet', '--initial-branch=main');
  writeFiles(dir, files);
  git(dir, env, 'add', '--all');
  git(dir, env, 'commit', '--quiet', '-m', 'Initial commit');
}

// Commits all changes of a repository.
export function commitAll(dir, env, message = 'Commit') {
  git(dir, env, 'add', '--all');
  git(dir, env, 'commit', '--quiet', '--allow-empty', '-m', message);
}

// Writes an executable script "gh" into a folder and returns a PATH with the folder first.
export function fakeGh(binDir, script) {
  mkdirSync(binDir, { recursive: true });
  const file = join(binDir, 'gh');
  writeFileSync(file, `#!/bin/sh\n${script}\n`);
  chmodSync(file, 0o755);
  return `${binDir}:${process.env.PATH}`;
}

// Creates a package repository with the tags v1.0.0 and v1.1.0. The scripts are the real
// scripts of this repository. Version 1.1.0 removes old.md and adds new.md.
export function packageRepo(dir, env) {
  initRepo(dir, env, {
    '.claude/skills/demo/SKILL.md': '---\nname: demo\ndescription: A demo skill.\n---\n',
    '.claude/skills/demo/old.md': 'Old file.\n',
    '.claude/workflow/config.md': '# Workflow config of the package\n',
    'scripts/check.sh': '#!/usr/bin/env bash\necho package check\n',
    '.github/workflows/release.yml': 'name: Release 1.0.0\n',
    VERSION: '1.0.0\n',
    'CHANGELOG.md': '# Changelog\n\n## Unreleased\n\n## 1.0.0 - 2026-12-01\n\n- First version.\n',
  });
  for (const script of ['update.sh', 'session-facts.sh', 'check.mjs']) {
    copyFileSync(join(SCRIPTS_DIR, script), join(dir, 'scripts', script));
  }
  git(dir, env, 'add', '--all');
  git(dir, env, 'commit', '--quiet', '-m', 'Version 1.0.0');
  git(dir, env, 'tag', 'v1.0.0');

  rmSync(join(dir, '.claude/skills/demo/old.md'));
  // The update.sh of v1.1.0 differs: update.sh of v1.0.0 runs it.
  writeFiles(dir, {
    'scripts/update.sh': `${readFileSync(join(SCRIPTS_DIR, 'update.sh'), 'utf8')}# 1.1.0\n`,
  });
  writeFiles(dir, {
    '.claude/skills/demo/new.md': 'New file.\n',
    '.github/workflows/release.yml': 'name: Release 1.1.0\n',
    VERSION: '1.1.0\n',
    'CHANGELOG.md':
      '# Changelog\n\n## Unreleased\n\n## 1.1.0 - 2026-12-10\n\n- Second version.\n\n## 1.0.0 - 2026-12-01\n\n- First version.\n',
  });
  git(dir, env, 'add', '--all');
  git(dir, env, 'commit', '--quiet', '-m', 'Version 1.1.0');
  git(dir, env, 'tag', 'v1.1.0');
}
