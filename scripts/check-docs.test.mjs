import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, test } from 'node:test';

import {
  CONFIG_FILE,
  CONFIG_SECTIONS,
  CORE_MARKER,
  CORE_STEPS,
  MAX_CORE_CHARACTERS,
  RECIPES_FILE,
  checkLinks,
  checkSkills,
  checkVersion,
  checkWorkflow,
  corePart,
  stepsWithoutGate,
  findLinks,
  parseFrontmatter,
  run,
} from './check-docs.mjs';

let root;

function write(path, text) {
  const full = join(root, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, text);
}

function skill(name, frontmatter) {
  write(`.claude/skills/${name}/SKILL.md`, `---\n${frontmatter}\n---\n\n# ${name}\n`);
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'check-docs-'));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('parseFrontmatter', () => {
  test('reads plain, quoted and folded values', () => {
    const data = parseFrontmatter('---\nname: a\ndescription: "b c"\nother: >\n  d\n  e\n---\n');
    assert.deepEqual(data, { name: 'a', description: 'b c', other: 'd e' });
  });

  test('folds a plain value that continues on indented lines', () => {
    const data = parseFrontmatter('---\nname: a\ndescription: first line\n  second line\n---\n');
    assert.equal(data.description, 'first line second line');
    const next = parseFrontmatter('---\ndescription:\n  only line\n---\n');
    assert.equal(next.description, 'only line');
  });

  test('accepts a closing line "---" with a trailing space', () => {
    assert.deepEqual(parseFrontmatter('---\nname: a\n--- \n'), { name: 'a' });
  });

  test('returns null without frontmatter', () => {
    assert.equal(parseFrontmatter('# Title\n'), null);
  });
});

describe('check 1: skills', () => {
  test('passes for a valid skill', () => {
    skill('alpha', 'name: alpha\ndescription: Does alpha.');
    assert.deepEqual(checkSkills(root).errors, []);
  });

  test('fails for a SKILL.md without description and names the file', () => {
    skill('alpha', 'name: alpha');
    const { errors } = checkSkills(root);
    assert.equal(errors.length, 1);
    assert.match(errors[0], /^\.claude\/skills\/alpha\/SKILL\.md: no "description"$/);
  });

  test('fails when the name is not the folder name', () => {
    skill('alpha', 'name: beta\ndescription: Does alpha.');
    assert.match(checkSkills(root).errors[0], /"name" is "beta", the folder is "alpha"/);
  });

  test('fails for a long description on continuation lines', () => {
    skill('alpha', `name: alpha\ndescription: short\n  ${'x'.repeat(1025)}`);
    assert.match(checkSkills(root).errors[0], /the limit is 1024/);
  });

  test('fails for a description longer than 1,024 characters', () => {
    skill('alpha', `name: alpha\ndescription: ${'x'.repeat(1025)}`);
    assert.match(checkSkills(root).errors[0], /1025 characters, the limit is 1024/);
  });

  test('fails for a long description of develop', () => {
    skill('develop', `name: develop\ndescription: ${'x'.repeat(1025)}`);
    assert.match(checkSkills(root).errors[0], /develop\/SKILL\.md: "description" has 1025/);
  });

  test('fails for a skill of the developer without "disable-model-invocation: true"', () => {
    skill('retro', 'name: retro\ndescription: Files gaps.');
    skill('sweep', 'name: sweep\ndescription: Reports.\ndisable-model-invocation: true');
    assert.deepEqual(checkSkills(root).errors, [
      '.claude/skills/retro/SKILL.md: no "disable-model-invocation: true" (only the developer invokes it)',
    ]);
  });

  test('fails for a skill folder without SKILL.md', () => {
    mkdirSync(join(root, '.claude/skills/alpha'), { recursive: true });
    assert.deepEqual(checkSkills(root).errors, ['.claude/skills/alpha/SKILL.md: missing']);
  });
});

describe('findLinks', () => {
  test('ignores URLs, anchors, code and placeholders', () => {
    const text = [
      '[a](a.md) [b](https://example.com) [c](#top) `[d](d.md)` [e](<p>.md)',
      '```',
      '[f](f.md)',
      '```',
      '[g]: g.md',
      '[h](h.md#part "Title")',
    ].join('\n');
    assert.deepEqual(findLinks(text), [
      { target: 'a.md', line: 1 },
      { target: 'g.md', line: 5 },
      { target: 'h.md', line: 6 },
    ]);
  });
});

describe('findLinks fences', () => {
  test('a longer fence closes only on a fence of the same length or longer', () => {
    const text = ['````md', '```', '[inner](inner.md)', '```', '````', '[out](out.md)'].join('\n');
    assert.deepEqual(findLinks(text), [{ target: 'out.md', line: 6 }]);
  });
});

describe('check 2: links', () => {
  test('passes for links to a file and a folder', () => {
    write('README.md', '[x](docs/x.md) [d](docs)\n');
    write('docs/x.md', '[back](../README.md)\n');
    assert.deepEqual(checkLinks(root), { errors: [], warnings: [] });
  });

  test('fails for a link to a missing file and names the file and the line', () => {
    write('README.md', '# Title\n\nSee [missing](missing.md).\n');
    const { errors } = checkLinks(root);
    assert.deepEqual(errors, ['README.md:3: link target "missing.md" does not exist']);
  });

  test('fails for a missing path of beancount-plugin in a skill', () => {
    write('.claude/skills/a/SKILL.md', '[s](../../../dev/language-standard.md)\n');
    const { errors, warnings } = checkLinks(root);
    assert.deepEqual(warnings, []);
    assert.deepEqual(errors, [
      '.claude/skills/a/SKILL.md:1: link target "../../../dev/language-standard.md" does not exist',
    ]);
  });

  test('fails for a missing path of beancount-plugin outside the skills', () => {
    write('README.md', '[s](dev/language-standard.md)\n');
    const { errors, warnings } = checkLinks(root);
    assert.deepEqual(warnings, []);
    assert.deepEqual(errors, ['README.md:1: link target "dev/language-standard.md" does not exist']);
  });
});

describe('check 4: version', () => {
  test('passes for X.Y.Z with a changelog section', () => {
    write('VERSION', '1.2.3\n');
    write('CHANGELOG.md', '# Changelog\n\n## 1.2.3 - 2026-12-19\n');
    assert.deepEqual(checkVersion(root).errors, []);
  });

  test('fails for a VERSION of 1.0', () => {
    write('VERSION', '1.0\n');
    write('CHANGELOG.md', '## 1.0\n');
    assert.deepEqual(checkVersion(root).errors, ['VERSION: "1.0" is not X.Y.Z']);
  });

  test('fails without a changelog section for the version', () => {
    write('VERSION', '1.2.3\n');
    write('CHANGELOG.md', '## 1.2.30\n');
    assert.deepEqual(checkVersion(root).errors, ['CHANGELOG.md: no section "## 1.2.3"']);
  });
});

function step(id, gate = true) {
  return `### ${id}. Step ${id}\n\nText.\n\n${gate ? '**Gate:** done.\n\n' : ''}`;
}

function validWorkflow() {
  const steps = CORE_STEPS.map((id) => step(id)).join('');
  write('.claude/skills/develop/SKILL.md', `---\nname: develop\n---\n\n${steps}${CORE_MARKER} -->\n\n## Rest\n`);
  write('.claude/skills/develop/recipes.md', '`gh api repos/OWNER/REPO/issues/<n>`\n');
  write(
    '.claude/workflow/config.md',
    [
      ...CONFIG_SECTIONS.map((section) => `## ${section}\n`),
      '- Owner/repo: `a/b`',
      '- Package repository: `p/q`',
      '- Check command: `scripts/check.sh`',
      '',
    ].join('\n'),
  );
  write('.claude/skills/develop/templates/pr.md', '## Findings\n');
  write('.claude/skills/develop/templates/spec-pr.md', '## Findings\n');
  write('.claude/skills/develop/templates/spec.md', 'Workflow version: x\n\n## Touches\n');
  write('.claude/skills/develop/templates/finding.md', '## Proposed fix\n');
  write(
    '.claude/skills/develop/rules.md',
    'Replies: ASD-STE100. Branch `finding/<n>-<slug>`. Author: config key "Commit author".\n',
  );
  write('AGENTS.md', 'Facts: `.claude/workflow/config.md`. Rules: `.claude/skills/develop/rules.md`.\n');
}

describe('check 5: workflow', () => {
  test('passes for a valid workflow', () => {
    validWorkflow();
    assert.deepEqual(checkWorkflow(root).errors, []);
  });

  test('fails when the core part is longer than 5,000 tokens', () => {
    validWorkflow();
    const long = `---\nname: develop\n---\n\n${'x'.repeat(MAX_CORE_CHARACTERS)}\n${CORE_STEPS.map((id) => step(id)).join('')}${CORE_MARKER} -->\n`;
    write('.claude/skills/develop/SKILL.md', long);
    assert.match(checkWorkflow(root).errors[0], /the core part has \d+ characters, the limit is 20000/);
  });

  test('fails without the core marker', () => {
    validWorkflow();
    write('.claude/skills/develop/SKILL.md', step('1'));
    assert.match(checkWorkflow(root).errors[0], /no core marker/);
  });

  test('fails for a step without a gate and for a step after the marker', () => {
    validWorkflow();
    const steps = CORE_STEPS.filter((id) => id !== '14')
      .map((id) => step(id, id !== '7'))
      .join('');
    write('.claude/skills/develop/SKILL.md', `${steps}${CORE_MARKER} -->\n${step('14')}`);
    assert.deepEqual(stepsWithoutGate(corePart(readFileSync(join(root, '.claude/skills/develop/SKILL.md'), 'utf8'))), [
      '7 (no "**Gate:**")',
      '14 (no heading "### 14.")',
    ]);
  });

  test('fails for "gh api" outside recipes.md', () => {
    validWorkflow();
    write('.claude/skills/write-docs/end-user.md', '# Page\n\nRun `gh api search/issues`.\n');
    assert.deepEqual(checkWorkflow(root).errors, [
      `.claude/skills/write-docs/end-user.md:3: "gh api" outside ${RECIPES_FILE}`,
    ]);
  });

  test('fails for "gh api" in a script under the skills', () => {
    validWorkflow();
    write('.claude/skills/develop/tool.sh', '#!/bin/sh\ngh api repos/a/b\n');
    assert.deepEqual(checkWorkflow(root).errors, [
      `.claude/skills/develop/tool.sh:2: "gh api" outside ${RECIPES_FILE}`,
    ]);
  });

  test('fails for a config without a section and a template without "Findings"', () => {
    validWorkflow();
    write('.claude/workflow/config.md', '## Repository\n\n- Owner/repo: `a/b`\n- Check command: `c`\n');
    write('.claude/skills/develop/templates/pr.md', '## Assumptions\n');
    const { errors } = checkWorkflow(root);
    assert.ok(errors.includes(`${CONFIG_FILE}: no section "## Labels"`));
    assert.ok(errors.includes('.claude/skills/develop/templates/pr.md: no "## Findings"'));
  });

  test('fails for a config without the package repository', () => {
    validWorkflow();
    write('.claude/workflow/config.md', [
      ...CONFIG_SECTIONS.map((section) => `## ${section}\n`),
      '- Owner/repo: `a/b`',
      '- Check command: `c`',
      '',
    ].join('\n'));
    assert.deepEqual(checkWorkflow(root).errors, [
      `${CONFIG_FILE}: no line "- Package repository: \`<owner>/<repo>\`"`,
    ]);
  });

  test('fails without the config', () => {
    validWorkflow();
    rmSync(join(root, CONFIG_FILE));
    assert.deepEqual(checkWorkflow(root).errors, [`${CONFIG_FILE}: missing`]);
  });

  test('fails for a skill that names `VERSION` or `CHANGELOG.md` as a path', () => {
    validWorkflow();
    write(
      '.claude/skills/develop/spec.md',
      '# Spec\n\nWrite the content of `VERSION` into the spec.\nRead `CHANGELOG.md`.\n',
    );
    assert.deepEqual(checkWorkflow(root).errors, [
      '.claude/skills/develop/spec.md:3: names `VERSION` as a path. Name the config key "Workflow version" instead.',
      '.claude/skills/develop/spec.md:4: names `CHANGELOG.md` as a path. Name the config key "Changelog" or "Package repository" instead.',
    ]);
  });

  test('passes for `.claude/workflow/VERSION` and the config key', () => {
    validWorkflow();
    write(
      '.claude/skills/develop/spec.md',
      'The copy has `.claude/workflow/VERSION`. Read the config key "Workflow version".\n',
    );
    assert.deepEqual(checkWorkflow(root).errors, []);
  });

  test('fails for a skill that points to AGENTS.md for the replies, branch names or commits', () => {
    validWorkflow();
    write(
      '.claude/skills/grilling/SKILL.md',
      [
        '# Grilling',
        'Reply with the rules of `AGENTS.md`.',
        'Write the round in the style of `AGENTS.md`.',
        'Branch names never contain "claude" (`AGENTS.md`).',
        'Commit with the commit rules of `AGENTS.md`.',
        '- `AGENTS.md`, with the rules for branches, commits, issues and PRs;',
        '',
      ].join('\n'),
    );
    assert.deepEqual(
      checkWorkflow(root).errors.map((error) => error.split(':').slice(0, 2).join(':')),
      [2, 3, 4, 5, 6].map((line) => `.claude/skills/grilling/SKILL.md:${line}`),
    );
  });

  test('fails for a pointer to AGENTS.md that wraps to the next line', () => {
    validWorkflow();
    write(
      '.claude/skills/sweep/SKILL.md',
      '# Sweep\nReply to the developer in the language of the message, with the rules of\n`AGENTS.md`.\n',
    );
    assert.deepEqual(checkWorkflow(root).errors, [
      '.claude/skills/sweep/SKILL.md:2: points to AGENTS.md for a rule of .claude/skills/develop/rules.md',
    ]);
  });

  test('passes for a skill that names AGENTS.md for the rules of the repository', () => {
    validWorkflow();
    write(
      '.claude/skills/develop/afk.md',
      'Read `rules.md` and the `AGENTS.md` of the repository.\nThe review reads `AGENTS.md`: the rules of the repository itself.\n',
    );
    assert.deepEqual(checkWorkflow(root).errors, []);
  });

  test('fails without develop/rules.md', () => {
    validWorkflow();
    rmSync(join(root, '.claude/skills/develop/rules.md'));
    assert.ok(checkWorkflow(root).errors.includes('.claude/skills/develop/rules.md: missing'));
  });
});

describe('run', () => {
  test('prints one line for each check and returns 1 on a failure', () => {
    write('VERSION', '1.0\n');
    const lines = [];
    const code = run(root, ['skills', 'version'], (line) => lines.push(line));
    assert.equal(code, 1);
    assert.ok(lines.includes('-- skills: pass'));
    assert.ok(lines.includes('-- version: FAIL'));
  });
});
