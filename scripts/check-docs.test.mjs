import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, test } from 'node:test';

import {
  checkLinks,
  checkSkills,
  checkVersion,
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

  test('warns for a long description of a seed skill', () => {
    skill('develop', `name: develop\ndescription: ${'x'.repeat(1025)}`);
    const { errors, warnings } = checkSkills(root);
    assert.deepEqual(errors, []);
    assert.match(warnings[0], /until ticket #3/);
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

  test('warns for a missing seed path of beancount-plugin', () => {
    write('.claude/skills/a/SKILL.md', '[s](../../../dev/language-standard.md)\n');
    const { errors, warnings } = checkLinks(root);
    assert.deepEqual(errors, []);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /^\.claude\/skills\/a\/SKILL\.md:1: .*until ticket #11/);
  });

  test('fails for a missing seed path outside the skills', () => {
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
