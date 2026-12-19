import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  CHECK_IN_MINUTES,
  decide,
  environmentOf,
  main,
  parseBlockers,
  parseSpec,
  prOf,
  rootOf,
  slugOf,
  startPromptOf,
} from './frontier.mjs';

// The tests use fixtures only. No test reads the network.
const here = dirname(fileURLToPath(import.meta.url));
const fixtures = join(here, 'fixtures', 'frontier');
const SPEC_BRANCH = 'spec/9-test-spec';
const NOW = new Date('2026-12-19T15:00:00Z');

function hoursAgo(hours) {
  return new Date(NOW.getTime() - hours * 60 * 60 * 1000).toISOString();
}

function ticket(number, { state = 'open', labels = ['ticket', 'ready-for-agent'], blockers = [], reason = null } = {}) {
  const blocked = blockers.length ? blockers.map((n) => `- #${n}`).join('\n') : '- none';
  return {
    number,
    title: `Ticket ${number}`,
    state,
    state_reason: reason ?? (state === 'closed' ? 'completed' : null),
    labels: labels.map((name) => ({ name })),
    body: `## Blocked by\n\n${blocked}\n\n## Start prompt\n\n\`\`\`\nSetze Ticket #${number} um.\nKoordinator-Session: <session-id>.\nTicket-Branch: ticket/${number}-slug. Arbeite auf diesem Branch.\n\`\`\`\n`,
  };
}

function mergedPr(number, ticketNumber) {
  return {
    number,
    html_url: `https://example.invalid/pull/${number}`,
    state: 'closed',
    merged_at: hoursAgo(1),
    head: { ref: `ticket/${ticketNumber}-slug` },
    base: { ref: SPEC_BRANCH },
    body: `Closes #${ticketNumber}`,
  };
}

function world(tickets, pulls = [], extra = {}) {
  return {
    spec: { number: 9, body: `- Spec branch: \`${SPEC_BRANCH}\`\n- Coordinator session: \`session_coord\`\n` },
    tickets,
    issues: {},
    pulls,
    branches: {},
    spec_pr: null,
    ...extra,
  };
}

function kinds(result) {
  return result.actions.map((action) => `${action.action}${action.ticket ? ` #${action.ticket}` : ''}`);
}

const cloud = { environment: 'cloud', now: NOW };
const desktop = { environment: 'desktop', now: NOW };

describe('acceptance criteria of ticket #10', () => {
  test('a ticket with an open blocker gives no start', () => {
    const result = decide(world([ticket(1), ticket(2, { blockers: [1] })]), [
      { ticket: 1, session_id: 's1', status: 'working', last_push_at: hoursAgo(0.5) },
    ], cloud);
    assert.ok(!result.actions.some((action) => action.action === 'start'));
    assert.deepEqual(kinds(result), ['wait']);
    assert.match(result.actions[0].reason, /#2 waits for #1/);
  });

  test('a merged ticket with a session gives archive', () => {
    const result = decide(
      world([ticket(1, { state: 'closed' }), ticket(2, { blockers: [1] })], [mergedPr(20, 1)]),
      [
        { ticket: 1, session_id: 's1', status: 'idle', last_push_at: hoursAgo(1), report: 'merged' },
        { ticket: 2, session_id: 's2', status: 'working', last_push_at: hoursAgo(0.2) },
      ],
      cloud,
    );
    assert.deepEqual(kinds(result), ['archive #1', 'wait']);
    assert.equal(result.actions[0].session_id, 's1');
    assert.match(result.actions[1].reason, /#2 has a session/);
    assert.match(result.actions[0].reason, /PR #20 is merged/);
  });

  test('a local session without a push for 3 hours gives ask_developer', () => {
    const result = decide(world([ticket(1)]), [
      { ticket: 1, session_id: 'local1', status: 'idle', last_push_at: hoursAgo(3) },
    ], desktop);
    assert.deepEqual(kinds(result), ['ask_developer #1']);
    assert.equal(result.actions[0].hours_since_push, 3);
  });

  test('all merged gives open_spec_pr', () => {
    const result = decide(
      world([ticket(1, { state: 'closed' }), ticket(2, { state: 'closed' })], [mergedPr(20, 1), mergedPr(21, 2)]),
      [],
      cloud,
    );
    assert.deepEqual(kinds(result), ['open_spec_pr']);
    assert.equal(result.check_in_minutes, null);
  });
});

describe('decide', () => {
  test('starts a released ticket whose blockers are closed, with the filled-in start prompt', () => {
    const result = decide(world([ticket(1, { state: 'closed' }), ticket(2, { blockers: [1] })], [mergedPr(20, 1)]), [], cloud);
    assert.deepEqual(kinds(result), ['start #2']);
    const [start] = result.actions;
    assert.equal(start.branch, 'ticket/2-slug');
    assert.match(start.prompt, /Koordinator-Session: session_coord\./);
    assert.equal(result.check_in_minutes, CHECK_IN_MINUTES);
  });

  test('reads a blocker outside the spec from "issues"', () => {
    const open = decide(world([ticket(2, { blockers: [7] })], [], { issues: { 7: 'open' } }), [], cloud);
    assert.deepEqual(kinds(open), ['wait']);
    const closed = decide(world([ticket(2, { blockers: [7] })], [], { issues: { 7: 'closed' } }), [], cloud);
    assert.deepEqual(kinds(closed), ['start #2']);
  });

  test('takes an unknown blocker as open', () => {
    assert.deepEqual(kinds(decide(world([ticket(2, { blockers: [7] })]), [], cloud)), ['wait']);
  });

  test('starts no ticket without ready-for-agent or with blocked', () => {
    const result = decide(
      world([ticket(1, { labels: ['ticket'] }), ticket(2, { labels: ['ticket', 'ready-for-agent', 'blocked'] })]),
      [],
      cloud,
    );
    assert.deepEqual(kinds(result), ['wait']);
    assert.match(result.actions[0].reason, /#1 is not released/);
    assert.match(result.actions[0].reason, /#2 waits for the developer/);
  });

  test('starts no second session for a ticket with a session, but a new one after an archived one', () => {
    const running = decide(world([ticket(1)]), [{ ticket: 1, session_id: 's1', status: 'idle' }], cloud);
    assert.deepEqual(kinds(running), ['wait']);
    const archived = decide(world([ticket(1)]), [{ ticket: 1, session_id: 's1', status: 'archived' }], cloud);
    assert.deepEqual(kinds(archived), ['start #1']);
  });

  test('starts no ticket without a start prompt', () => {
    const bare = { ...ticket(1), body: '## Blocked by\n\n- none\n' };
    const result = decide(world([bare]), [], cloud);
    assert.deepEqual(kinds(result), ['wait']);
    assert.match(result.actions[0].reason, /#1 has no section "Start prompt"/);
  });

  test('asks nothing for a cloud session or a session that the developer has the question for', () => {
    const cloudSession = decide(world([ticket(1)]), [
      { ticket: 1, session_id: 's1', status: 'idle', last_push_at: hoursAgo(5) },
    ], cloud);
    assert.deepEqual(kinds(cloudSession), ['wait']);
    const asked = decide(world([ticket(1)]), [
      { ticket: 1, session_id: 'local1', status: 'idle', last_push_at: hoursAgo(5), asked: true },
    ], desktop);
    assert.deepEqual(kinds(asked), ['wait']);
  });

  test('asks for a local session also when the coordinator runs in the cloud', () => {
    const result = decide(world([ticket(1)]), [
      { ticket: 1, session_id: 'local1', status: 'idle', last_push_at: hoursAgo(3), environment: 'desktop' },
    ], cloud);
    assert.deepEqual(kinds(result), ['ask_developer #1']);
  });

  test('gives archive_by_hand for a session of the other environment', () => {
    const result = decide(world([ticket(1, { state: 'closed' }), ticket(2)], [mergedPr(20, 1)]), [
      { ticket: 1, session_id: 'local1', status: 'idle', environment: 'desktop' },
      { ticket: 2, session_id: 's2', status: 'working', last_push_at: hoursAgo(0.1) },
    ], cloud);
    assert.deepEqual(kinds(result), ['archive_by_hand #1', 'wait']);
    assert.match(result.actions[0].reason, /desktop environment/);
  });

  test('gives no archive for a closed ticket without a merged PR', () => {
    const result = decide(world([ticket(1, { state: 'closed' })]), [{ ticket: 1, session_id: 's1', status: 'idle' }], cloud);
    assert.deepEqual(kinds(result), ['wait']);
    assert.match(result.actions[0].reason, /#1 is closed, but no PR/);
  });

  test('archives the session of a ticket closed as not planned', () => {
    const result = decide(
      world([ticket(1, { state: 'closed', reason: 'not_planned' })]),
      [{ ticket: 1, session_id: 's1', status: 'idle' }],
      cloud,
    );
    assert.deepEqual(kinds(result), ['archive #1', 'open_spec_pr']);
  });

  test('asks nothing for a session with a report or a push within 2 hours', () => {
    const result = decide(world([ticket(1), ticket(2)]), [
      { ticket: 1, session_id: 's1', status: 'idle', last_push_at: hoursAgo(5), report: 'blocked' },
      { ticket: 2, session_id: 's2', status: 'working', last_push_at: hoursAgo(1.9) },
    ], desktop);
    assert.deepEqual(kinds(result), ['wait']);
    assert.equal(result.check_in_minutes, null);
  });

  test('takes the last push from git when the session gives none, else the start time', () => {
    const fromGit = decide(world([ticket(1)], [], { branches: { 'ticket/1-slug': hoursAgo(4) } }), [
      { ticket: 1, session_id: 's1', status: 'working', last_push_at: null },
    ], desktop);
    assert.deepEqual(kinds(fromGit), ['ask_developer #1']);
    const fromStart = decide(world([ticket(1)]), [
      { ticket: 1, session_id: 's1', status: 'working', started_at: hoursAgo(2.5) },
    ], desktop);
    assert.deepEqual(kinds(fromStart), ['ask_developer #1']);
    assert.match(fromStart.actions[0].reason, /without a push/);
  });

  test('waits for step 13 when the spec PR is open', () => {
    const result = decide(world([ticket(1, { state: 'closed' })], [mergedPr(20, 1)], { spec_pr: { number: 30 } }), [], cloud);
    assert.deepEqual(kinds(result), ['wait']);
    assert.match(result.actions[0].reason, /spec PR #30 is open/);
  });

  test('schedules a check-in only in the cloud and only while a session runs', () => {
    const sessions = [{ ticket: 1, session_id: 's1', status: 'working', last_push_at: hoursAgo(0.5) }];
    assert.equal(decide(world([ticket(1)]), sessions, cloud).check_in_minutes, CHECK_IN_MINUTES);
    assert.equal(decide(world([ticket(1)]), sessions, desktop).check_in_minutes, null);
    const idle = [{ ...sessions[0], status: 'idle', report: 'blocked' }];
    assert.equal(decide(world([ticket(1)]), idle, cloud).check_in_minutes, null);
  });

  test('ignores a session of a ticket outside the spec', () => {
    const result = decide(world([ticket(1, { state: 'closed' })], [mergedPr(20, 1)]), [
      { ticket: 99, session_id: 'other', status: 'idle', last_push_at: hoursAgo(9) },
    ], cloud);
    assert.deepEqual(kinds(result), ['open_spec_pr']);
  });
});

describe('parsers', () => {
  test('parseBlockers reads "#n" and skips references to other repositories', () => {
    assert.deepEqual(parseBlockers('## Blocked by\n\n- #3\n- #4, #5\n- owner/repo#336\n\n## Out of scope\n\n- #9\n'), [3, 4, 5]);
    assert.deepEqual(parseBlockers('## Blocked by\n\n- none\n'), []);
    assert.deepEqual(parseBlockers('no section'), []);
  });

  test('parseSpec reads the spec branch and the coordinator', () => {
    assert.deepEqual(parseSpec('- Spec branch: `spec/1-a`\n- Coordinator session: `session_x`'), {
      specBranch: 'spec/1-a',
      coordinator: 'session_x',
    });
    assert.deepEqual(parseSpec(null), { specBranch: null, coordinator: null });
  });

  test('slugOf keeps at most 5 words and never "claude"', () => {
    assert.equal(slugOf('Add Claude frontier.mjs for the coordinator now'), 'add-frontier-mjs-for-the');
  });

  test('startPromptOf adds a missing line Ticket-Branch', () => {
    const { prompt, branch } = startPromptOf(
      { number: 11, title: 'Release version 1.0.0', body: '## Start prompt\n\n```\nSetze Ticket #11 um. <session-id>\n```\n' },
      'session_c',
    );
    assert.equal(branch, 'ticket/11-release-version-1-0-0');
    assert.match(prompt, /Setze Ticket #11 um\. session_c/);
    assert.match(prompt, /^Ticket-Branch: ticket\/11-release-version-1-0-0\./m);
  });

  test('prOf prefers a merged PR and matches "Closes #n"', () => {
    const pulls = [
      { number: 1, state: 'closed', merged_at: null, head: { ref: 'ticket/5-a' }, base: { ref: SPEC_BRANCH } },
      { number: 2, state: 'closed', merged_at: 'x', head: { ref: 'other' }, base: { ref: SPEC_BRANCH }, body: 'Closes #5' },
      { number: 3, state: 'closed', merged_at: 'x', head: { ref: 'ticket/5-a' }, base: { ref: 'main' } },
      { number: 4, state: 'closed', merged_at: 'x', head: { ref: 'ticket/50-a' }, base: { ref: SPEC_BRANCH } },
    ];
    assert.equal(prOf({ number: 5 }, pulls, SPEC_BRANCH).number, 2);
  });

  test('environmentOf reads CLAUDE_CODE_REMOTE', () => {
    assert.equal(environmentOf({ CLAUDE_CODE_REMOTE: 'true' }), 'cloud');
    assert.equal(environmentOf({}), 'desktop');
  });
});

describe('command line', () => {
  const fixture = join(fixtures, 'spec-1.json');
  const sessions = readFileSync(join(fixtures, 'sessions-spec-1.json'), 'utf8');

  test('main gives the actions of the fixture of spec #1', () => {
    const result = main(['1', '--fixture', fixture, '--now', '2026-12-19T15:00:00Z'], {
      env: { CLAUDE_CODE_REMOTE: 'true' },
      stdin: sessions,
    });
    assert.equal(result.code, 0, result.stderr);
    const output = JSON.parse(result.stdout);
    assert.deepEqual(kinds(output), ['archive #4', 'ask_developer #5']);
    assert.equal(output.actions[1].action, 'ask_developer');
    assert.equal(output.check_in_minutes, CHECK_IN_MINUTES);
  });

  test('main rejects wrong usage and wrong input', () => {
    assert.equal(main([], {}).code, 2);
    assert.equal(main(['x'], {}).code, 2);
    assert.equal(main(['1', '--fixture'], {}).code, 2);
    assert.equal(main(['1', '--root'], {}).code, 2);
    assert.equal(main(['1', '--fixture', fixture, '--now', 'never'], {}).code, 2);
    assert.equal(main(['1', '--fixture', fixture], { stdin: '{"a":1}' }).code, 1);
  });

  test('the script runs as a process with the fixture', () => {
    const run = spawnSync(process.execPath, [join(here, 'frontier.mjs'), '1', '--fixture', fixture, '--now', '2026-12-19T15:00:00Z'], {
      input: '[]',
      encoding: 'utf8',
      env: { ...process.env, CLAUDE_CODE_REMOTE: 'false' },
    });
    assert.equal(run.status, 0, run.stderr);
    const output = JSON.parse(run.stdout);
    assert.equal(output.environment, 'desktop');
    assert.deepEqual(kinds(output), ['start #5', 'start #10']);
  });
});

// Finding #23: the copy in .claude/workflow/scripts/ of a repository that uses the package.
describe('copy in a repository that uses the package', () => {
  let repo;
  let copy;

  before(() => {
    repo = realpathSync(mkdtempSync(join(tmpdir(), 'frontier-copy-')));
    spawnSync('git', ['init', '--quiet', repo]);
    mkdirSync(join(repo, '.claude/workflow/scripts'), { recursive: true });
    copy = join(repo, '.claude/workflow/scripts/frontier.mjs');
    copyFileSync(join(here, 'frontier.mjs'), copy);
    // A config without the line "- Owner/repo": readWorld stops before the network.
    writeFileSync(join(repo, '.claude/workflow/config.md'), '# Config\n');
  });

  after(() => rmSync(repo, { recursive: true, force: true }));

  function runCopy(script, args, cwd) {
    return spawnSync(process.execPath, [script, ...args], { cwd, input: '[]', encoding: 'utf8' });
  }

  test('rootOf finds the top level of git from a subdirectory, and --root wins', () => {
    assert.equal(rootOf(null, join(repo, '.claude/workflow/scripts')), repo);
    assert.equal(rootOf('../..', join(repo, '.claude/workflow')), repo);
    assert.equal(rootOf('.claude', repo), join(repo, '.claude'));
  });

  test('the copy reads the config of the repository root, not .claude/workflow/.claude/workflow/', () => {
    const run = runCopy(copy, ['1'], join(repo, '.claude/workflow/scripts'));
    assert.equal(run.status, 1);
    assert.equal(run.stderr, 'frontier: .claude/workflow/config.md: no line "- Owner/repo"\n');
  });

  test('the copy reads the config of --root outside a git repository', () => {
    const outside = mkdtempSync(join(tmpdir(), 'frontier-outside-'));
    try {
      const run = runCopy(copy, ['1', '--root', repo], outside);
      assert.equal(run.stderr, 'frontier: .claude/workflow/config.md: no line "- Owner/repo"\n');
      const lost = runCopy(copy, ['1'], outside);
      assert.equal(lost.status, 1);
      assert.match(lost.stderr, /not in a git repository/);
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });

  test('the copy runs through a symlink path', () => {
    const link = `${repo}-link`;
    symlinkSync(repo, link);
    try {
      const script = join(link, '.claude/workflow/scripts/frontier.mjs');
      const fixture = join(fixtures, 'spec-1.json');
      const run = runCopy(script, ['1', '--fixture', fixture, '--now', '2026-12-19T15:00:00Z'], link);
      assert.equal(run.status, 0, run.stderr);
      assert.ok(JSON.parse(run.stdout).actions.length > 0);
    } finally {
      rmSync(link);
    }
  });
});
