// Tests of scripts/session-facts.sh with temporary git repositories and a fake "gh".

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { join } from 'node:path';

import { SCRIPTS_DIR, fakeGh, git, initRepo, run, sandbox, writeFiles } from './test-fixtures.mjs';

const SCRIPT = join(SCRIPTS_DIR, 'session-facts.sh');

const CONFIG = '# Workflow config\n\n## Repository\n\n- Owner/repo: `acme/widgets`\n';

describe('session-facts.sh', () => {
  let box;
  let work;

  // origin (bare) with main, spec/1-demo-spec (1 commit) and ticket/2-demo-ticket (1 commit).
  before(() => {
    box = sandbox();
    const origin = join(box.dir, 'origin.git');
    git(box.dir, box.env, 'init', '--quiet', '--bare', '--initial-branch=main', origin);
    work = join(box.dir, 'work');
    initRepo(work, box.env, { '.claude/workflow/config.md': CONFIG, VERSION: '1.0.0\n' });
    git(work, box.env, 'remote', 'add', 'origin', origin);
    git(work, box.env, 'push', '--quiet', 'origin', 'main');
    git(work, box.env, 'checkout', '--quiet', '-b', 'spec/1-demo-spec');
    writeFiles(work, { 'spec.txt': 'spec\n' });
    git(work, box.env, 'add', '--all');
    git(work, box.env, 'commit', '--quiet', '-m', 'Spec commit');
    git(work, box.env, 'push', '--quiet', 'origin', 'spec/1-demo-spec');
    git(work, box.env, 'checkout', '--quiet', '-b', 'ticket/2-demo-ticket');
    writeFiles(work, { 'ticket.txt': 'ticket\n' });
    git(work, box.env, 'add', '--all');
    git(work, box.env, 'commit', '--quiet', '-m', 'Ticket commit');
    git(work, box.env, 'push', '--quiet', 'origin', 'ticket/2-demo-ticket');
    git(work, box.env, 'fetch', '--quiet', 'origin');
  });

  after(() => box.cleanup());

  function facts(path, branch) {
    git(work, box.env, 'checkout', '--quiet', branch);
    const started = Date.now();
    const result = run('bash', [SCRIPT, '--root', work], {
      env: { ...box.env, PATH: path },
      check: false,
    });
    return { ...result, seconds: (Date.now() - started) / 1000 };
  }

  test('prints nothing on main', () => {
    const path = fakeGh(join(box.dir, 'bin-fail'), 'exit 1');
    const result = facts(path, 'main');
    assert.equal(result.status, 0);
    assert.equal(result.stdout, '');
  });

  test('prints the branch and the counts on a ticket branch, in less than 5 s', () => {
    const path = fakeGh(join(box.dir, 'bin-fail'), 'exit 1');
    const result = facts(path, 'ticket/2-demo-ticket');
    assert.equal(result.status, 0);
    assert.match(result.stdout, /^- branch: ticket\/2-demo-ticket$/m);
    assert.match(result.stdout, /^- commits against origin\/main: 2 ahead, 0 behind$/m);
    assert.match(result.stdout, /^- commits against origin\/spec\/1-demo-spec: 1 ahead, 0 behind$/m);
    assert.match(result.stdout, /^- uncommitted files: 0$/m);
    assert.match(result.stdout, /^- unpushed commits: 0$/m);
    assert.match(result.stdout, /^- fact not available: ticket #2: gh api failed/m);
    assert.ok(result.seconds < 5, `took ${result.seconds} s`);
  });

  test('prints "fact not available" without network and exits 0', () => {
    const path = fakeGh(join(box.dir, 'bin-fail'), 'exit 1');
    const url = git(work, box.env, 'remote', 'get-url', 'origin');
    git(work, box.env, 'remote', 'set-url', 'origin', join(box.dir, 'no-such-origin.git'));
    try {
      const result = facts(path, 'ticket/2-demo-ticket');
      assert.equal(result.status, 0);
      assert.match(result.stdout, /^- fact not available: git fetch origin failed/m);
      assert.match(result.stdout, /^- fact not available: PR of ticket\/2-demo-ticket/m);
      // The counts use the refs of the last fetch.
      assert.match(result.stdout, /^- commits against origin\/main: 2 ahead, 0 behind$/m);
    } finally {
      git(work, box.env, 'remote', 'set-url', 'origin', url);
    }
  });

  test('prints uncommitted and unpushed work', () => {
    const path = fakeGh(join(box.dir, 'bin-fail'), 'exit 1');
    git(work, box.env, 'checkout', '--quiet', 'ticket/2-demo-ticket');
    writeFiles(work, { 'wip.txt': 'work\n' });
    git(work, box.env, 'add', 'wip.txt');
    git(work, box.env, 'commit', '--quiet', '-m', 'Unpushed');
    writeFiles(work, { 'dirty.txt': 'dirty\n' });
    try {
      const result = facts(path, 'ticket/2-demo-ticket');
      assert.match(result.stdout, /^- uncommitted files: 1$/m);
      assert.match(result.stdout, /^- unpushed commits: 1$/m);
    } finally {
      run('rm', ['-f', join(work, 'dirty.txt')]);
      git(work, box.env, 'reset', '--quiet', '--hard', 'origin/ticket/2-demo-ticket');
    }
  });

  test('prints the ticket, the spec, the PRs and the workflow version from GitHub', () => {
    const path = fakeGh(
      join(box.dir, 'bin-ok'),
      [
        'case "$*" in',
        '  *issues/2\\ *) printf "open\\tticket,ready-for-agent\\t1\\n" ;;',
        '  *issues/1\\ *) printf "open\\t0.9.0\\n" ;;',
        '  *head=acme:ticket/2-demo-ticket*) printf "7\\tclosed\\t2026-12-19T10:00:00Z\\tspec/1-demo-spec\\n" ;;',
        '  *pulls*) ;;',
        '  *) exit 1 ;;',
        'esac',
      ].join('\n'),
    );
    const result = facts(path, 'ticket/2-demo-ticket');
    assert.equal(result.status, 0);
    assert.match(result.stdout, /^- ticket #2: open, labels: ticket,ready-for-agent$/m);
    assert.match(result.stdout, /^- PR of ticket\/2-demo-ticket: #7 merged, base spec\/1-demo-spec$/m);
    assert.match(result.stdout, /^- spec #1: open$/m);
    assert.match(result.stdout, /^- PR of spec\/1-demo-spec: none$/m);
    assert.match(
      result.stdout,
      /^- workflow version: 1\.0\.0 on origin\/main, spec #1 records 0\.9\.0 \(different\)$/m,
    );
    assert.doesNotMatch(result.stdout, /fact not available/);
  });

  test('prints the spec facts when only the call for the ticket fails', () => {
    const path = fakeGh(
      join(box.dir, 'bin-half'),
      [
        'case "$*" in',
        '  *issues/2\\ *) exit 1 ;;',
        '  *issues/1\\ *) printf "open\\t1.0.0\\n" ;;',
        '  *pulls*) ;;',
        '  *) exit 1 ;;',
        'esac',
      ].join('\n'),
    );
    const result = facts(path, 'ticket/2-demo-ticket');
    assert.equal(result.status, 0);
    assert.match(result.stdout, /^- fact not available: ticket #2: gh api failed/m);
    assert.match(result.stdout, /^- spec #1: open$/m);
    assert.match(result.stdout, /^- PR of spec\/1-demo-spec: none$/m);
    assert.match(result.stdout, /^- workflow version: 1\.0\.0 on origin\/main, the same as spec #1$/m);
  });

  test('prints the facts of a spec branch, without counts against a spec branch', () => {
    const path = fakeGh(join(box.dir, 'bin-fail'), 'exit 1');
    const result = facts(path, 'spec/1-demo-spec');
    assert.equal(result.status, 0);
    assert.match(result.stdout, /^- branch: spec\/1-demo-spec$/m);
    assert.match(result.stdout, /^- commits against origin\/main: 1 ahead, 0 behind$/m);
    assert.doesNotMatch(result.stdout, /commits against origin\/spec/);
  });
});
