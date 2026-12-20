#!/usr/bin/env node
// Checks 1 (skills), 2 (links), 4 (version) and 5 (workflow) of scripts/check.sh. The header of
// check.sh describes them. This script uses no npm dependency.
//
// Usage: node scripts/check-docs.mjs [--root <dir>] [skills] [links] [version] [workflow]
// Without a check name, it runs all checks. For each check, it prints the problems and one line
// "-- <check>: pass|FAIL". It exits 1 when one check fails.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MAX_DESCRIPTION = 1024;

// Skills that only the developer invokes (R3-Q3 of spec #1). When the folder exists, its SKILL.md
// must have "disable-model-invocation: true".
export const DEVELOPER_ONLY_SKILLS = ['release', 'sweep', 'retro'];

// Check 5 (workflow): the core part of develop/SKILL.md ends at this marker. Claude Code attaches
// only the first 5,000 tokens of a skill again after a compaction. The check counts 4 characters
// for each token.
export const CORE_MARKER = '<!-- end of core';
export const MAX_CORE_CHARACTERS = 5000 * 4;
export const CORE_STEPS = [
  ...Array.from({ length: 14 }, (_, k) => String(k + 1)),
  'F1',
  'F2',
  'F3',
  'F4',
];
// The only file of the skills with "gh api" commands.
export const RECIPES_FILE = '.claude/skills/develop/recipes.md';
export const CONFIG_FILE = '.claude/workflow/config.md';
export const CONFIG_SECTIONS = [
  'Repository',
  'Check command',
  'Labels',
  'Standards',
  'Surfaces of the end user',
  'Generated files',
  'Docs',
];
// Files of develop and the text that each must hold.
export const REQUIRED_TEXT = [
  ['.claude/skills/develop/templates/pr.md', '## Findings'],
  ['.claude/skills/develop/templates/spec-pr.md', '## Findings'],
  ['.claude/skills/develop/templates/spec.md', '## Touches'],
  ['.claude/skills/develop/templates/spec.md', 'Workflow version:'],
  ['.claude/skills/develop/templates/finding.md', '## Proposed fix'],
  ['.claude/skills/develop/rules.md', '`finding/<n>-<slug>`'],
  ['.claude/skills/develop/rules.md', 'ASD-STE100'],
  ['.claude/skills/develop/rules.md', '"Commit author"'],
  ['AGENTS.md', '.claude/workflow/config.md'],
  ['AGENTS.md', '.claude/skills/develop/rules.md'],
];
// Paths of the package repository that a repository that uses the package does not have at the
// same place. A skill names the config key instead (ticket #34).
export const PACKAGE_ONLY_PATHS = [
  ['`VERSION`', 'the config key "Workflow version"'],
  ['`CHANGELOG.md`', 'the config key "Changelog" or "Package repository"'],
];
// A skill takes these rules from develop/rules.md, not from AGENTS.md (finding #33). A line of a
// skill that names AGENTS.md and matches this pattern points to AGENTS.md for one of them.
const RULE_WORDS = '(branch names|branches, commits|commit rules|reply style|ASD-STE100)';
export const AGENTS_RULE_POINTER = new RegExp(
  [
    '\\b(rules|style|replies) (of|in) (the )?`?AGENTS\\.md',
    `\\b${RULE_WORDS}[^.]*\`?AGENTS\\.md`,
    `AGENTS\\.md\`?[^.]*\\b${RULE_WORDS}`,
  ].join('|'),
  'i',
);

const SKIP_DIRS = new Set(['.git', 'node_modules']);

// Returns the files under dir. Without allFiles, it returns only the Markdown files.
function walk(dir, root, out, allFiles = false) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, root, out, allFiles);
    else if (entry.isFile() && (allFiles || entry.name.endsWith('.md'))) out.push(full);
  }
  return out;
}

function rel(root, file) {
  return relative(root, file).split(sep).join('/');
}

// Reads the frontmatter between the first two lines "---". Returns null when there is none.
// Supports "key: value", values that continue on indented lines, quoted values and block values
// ("key: >" or "key: |").
export function parseFrontmatter(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  if (lines[0].trim() !== '---') return null;
  const end = lines.findIndex((line, k) => k > 0 && line.trim() === '---');
  if (end === -1) return null;
  const data = {};
  let i = 1;
  while (i < end) {
    const match = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(lines[i]);
    i += 1;
    if (!match) continue;
    const head = match[2].trim();
    const block = [];
    while (i < end && (/^\s+\S/.test(lines[i]) || lines[i].trim() === '')) {
      block.push(lines[i].trim());
      i += 1;
    }
    let value;
    if (/^[>|][+-]?$/.test(head)) {
      value = head.startsWith('>') ? block.filter(Boolean).join(' ') : block.join('\n').trim();
    } else {
      // A plain or quoted value. Its indented continuation lines fold into one line.
      value = [head, ...block].filter(Boolean).join(' ');
      if (/^(['"])[\s\S]*\1$/.test(value)) value = value.slice(1, -1);
    }
    data[match[1]] = value;
  }
  return data;
}

// Check 1: each .claude/skills/<folder>/SKILL.md has "name" equal to the folder name and a
// "description" of at most 1,024 characters.
export function checkSkills(root) {
  const errors = [];
  const warnings = [];
  const skillsDir = join(root, '.claude', 'skills');
  if (!existsSync(skillsDir)) return { errors, warnings };
  for (const entry of readdirSync(skillsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const file = join(skillsDir, entry.name, 'SKILL.md');
    const name = rel(root, file);
    if (!existsSync(file)) {
      errors.push(`${name}: missing`);
      continue;
    }
    const data = parseFrontmatter(readFileSync(file, 'utf8'));
    if (!data) {
      errors.push(`${name}: no frontmatter`);
      continue;
    }
    if (!data.name) errors.push(`${name}: no "name"`);
    else if (data.name !== entry.name) {
      errors.push(`${name}: "name" is "${data.name}", the folder is "${entry.name}"`);
    }
    if (DEVELOPER_ONLY_SKILLS.includes(entry.name) && data['disable-model-invocation'] !== 'true') {
      errors.push(`${name}: no "disable-model-invocation: true" (only the developer invokes it)`);
    }
    if (!data.description) errors.push(`${name}: no "description"`);
    else if (data.description.length > MAX_DESCRIPTION) {
      errors.push(
        `${name}: "description" has ${data.description.length} characters, the limit is ${MAX_DESCRIPTION}`,
      );
    }
  }
  return { errors, warnings };
}

// Returns the relative link targets of a Markdown text with their line numbers. It ignores
// fenced code blocks, inline code, URLs with a scheme, links to an anchor of the same file and
// placeholders of templates ("<page>"). Limits: it reads links in indented code blocks and in
// HTML comments, and a target with parentheses ends at the first ")".
export function findLinks(text) {
  const links = [];
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let fence = null;
  lines.forEach((raw, index) => {
    const fenceMatch = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(raw);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      if (fence === null) {
        fence = marker;
        return;
      }
      // A closing fence uses the same character, is at least as long and has no info string.
      if (marker[0] === fence[0] && marker.length >= fence.length && fenceMatch[2].trim() === '') {
        fence = null;
        return;
      }
    }
    if (fence !== null) return;
    const line = raw.replace(/(`+)[^`]*?\1/g, '');
    const targets = [];
    for (const m of line.matchAll(/\]\(\s*(<[^>]*>|[^)\s]+)(?:\s+["'(][^)]*)?\)/g)) {
      targets.push(m[1]);
    }
    const ref = /^\s{0,3}\[[^\]]+\]:\s*(<[^>]*>|\S+)/.exec(line);
    if (ref) targets.push(ref[1]);
    for (let target of targets) {
      if (target.startsWith('<') && target.endsWith('>')) target = target.slice(1, -1);
      if (target === '' || target.startsWith('#')) continue;
      // A placeholder of a template, for example "reference/<page>.md".
      if (/<[^>]*>/.test(target)) continue;
      if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(target)) continue;
      const path = target.split('#')[0].split('?')[0];
      if (path === '') continue;
      links.push({ target: path, line: index + 1 });
    }
  });
  return links;
}

// Check 2: each relative link in a Markdown file resolves to a file or a folder.
export function checkLinks(root) {
  const errors = [];
  const warnings = [];
  for (const file of walk(root, root, [])) {
    const name = rel(root, file);
    for (const { target, line } of findLinks(readFileSync(file, 'utf8'))) {
      let decoded = target;
      try {
        decoded = decodeURIComponent(target);
      } catch {
        // Keep the target as it is.
      }
      const resolved = decoded.startsWith('/')
        ? join(root, decoded)
        : resolve(dirname(file), decoded);
      if (existsSync(resolved)) continue;
      errors.push(`${name}:${line}: link target "${target}" does not exist`);
    }
  }
  return { errors, warnings };
}

// Check 4: VERSION holds X.Y.Z, and CHANGELOG.md has a section "## X.Y.Z".
export function checkVersion(root) {
  const errors = [];
  const versionFile = join(root, 'VERSION');
  if (!existsSync(versionFile)) return { errors: ['VERSION: missing'], warnings: [] };
  const version = readFileSync(versionFile, 'utf8').trim();
  if (!/^\d+\.\d+\.\d+$/.test(version)) {
    errors.push(`VERSION: "${version}" is not X.Y.Z`);
    return { errors, warnings: [] };
  }
  const changelogFile = join(root, 'CHANGELOG.md');
  if (!existsSync(changelogFile)) {
    errors.push('CHANGELOG.md: missing');
    return { errors, warnings: [] };
  }
  const escaped = version.replace(/\./g, '\\.');
  const section = new RegExp(`^##\\s+\\[?${escaped}\\]?(\\s|$)`, 'm');
  if (!section.test(readFileSync(changelogFile, 'utf8'))) {
    errors.push(`CHANGELOG.md: no section "## ${version}"`);
  }
  return { errors, warnings: [] };
}

// Returns the core part of a SKILL.md: the text before the core marker, or null without a marker.
export function corePart(text) {
  const index = text.indexOf(CORE_MARKER);
  return index === -1 ? null : text.slice(0, index);
}

// Returns the steps of a core part that have no heading "### <step>." or no "**Gate:**" before
// the next heading of level 2 or 3.
export function stepsWithoutGate(core, steps = CORE_STEPS) {
  const missing = [];
  const lines = core.replace(/\r\n/g, '\n').split('\n');
  for (const step of steps) {
    const start = lines.findIndex((line) => line.startsWith(`### ${step}. `));
    if (start === -1) {
      missing.push(`${step} (no heading "### ${step}.")`);
      continue;
    }
    let end = lines.findIndex((line, k) => k > start && /^#{2,3} /.test(line));
    if (end === -1) end = lines.length;
    if (!lines.slice(start, end).some((line) => line.startsWith('**Gate:**'))) {
      missing.push(`${step} (no "**Gate:**")`);
    }
  }
  return missing;
}

// Check 5: the rules of the workflow that a check can test. The core part of develop/SKILL.md
// holds all steps with their gates in 5,000 tokens. Only recipes.md has "gh api" commands. The
// Markdown files of the skills name no path of PACKAGE_ONLY_PATHS and match no AGENTS_RULE_POINTER.
// The config and the templates have their sections. develop/rules.md has the replies, the finding
// branch and the commit author. AGENTS.md names the config and develop/rules.md.
export function checkWorkflow(root) {
  const errors = [];
  const skillFile = join(root, '.claude', 'skills', 'develop', 'SKILL.md');
  if (!existsSync(skillFile)) {
    errors.push('.claude/skills/develop/SKILL.md: missing');
  } else {
    const core = corePart(readFileSync(skillFile, 'utf8'));
    if (core === null) {
      errors.push(`.claude/skills/develop/SKILL.md: no core marker "${CORE_MARKER}"`);
    } else {
      if (core.length > MAX_CORE_CHARACTERS) {
        errors.push(
          `.claude/skills/develop/SKILL.md: the core part has ${core.length} characters, the limit is ${MAX_CORE_CHARACTERS} (5,000 tokens)`,
        );
      }
      for (const step of stepsWithoutGate(core)) {
        errors.push(`.claude/skills/develop/SKILL.md: core part, step ${step}`);
      }
    }
  }

  const skillsDir = join(root, '.claude', 'skills');
  if (existsSync(skillsDir)) {
    for (const file of walk(skillsDir, root, [], true)) {
      const name = rel(root, file);
      if (name === RECIPES_FILE) continue;
      readFileSync(file, 'utf8')
        .split('\n')
        .forEach((line, index, lines) => {
          if (/\bgh api\b/.test(line)) {
            errors.push(`${name}:${index + 1}: "gh api" outside ${RECIPES_FILE}`);
          }
          if (!name.endsWith('.md')) return;
          for (const [path, instead] of PACKAGE_ONLY_PATHS) {
            if (line.includes(path)) {
              errors.push(`${name}:${index + 1}: names ${path} as a path. Name ${instead} instead.`);
            }
          }
          // A pointer can wrap to the next line. Report it on its first line only.
          const next = lines[index + 1] ?? '';
          const wrapped = AGENTS_RULE_POINTER.test(`${line} ${next}`) && !AGENTS_RULE_POINTER.test(next);
          if (AGENTS_RULE_POINTER.test(line) || wrapped) {
            errors.push(
              `${name}:${index + 1}: points to AGENTS.md for a rule of .claude/skills/develop/rules.md`,
            );
          }
        });
    }
  }

  const configFile = join(root, CONFIG_FILE);
  if (!existsSync(configFile)) {
    errors.push(`${CONFIG_FILE}: missing`);
  } else {
    const config = readFileSync(configFile, 'utf8');
    for (const section of CONFIG_SECTIONS) {
      if (!new RegExp(`^## ${section}\\s*$`, 'm').test(config)) {
        errors.push(`${CONFIG_FILE}: no section "## ${section}"`);
      }
    }
    if (!/^- Owner\/repo: `[^`/]+\/[^`/]+`/m.test(config)) {
      errors.push(`${CONFIG_FILE}: no line "- Owner/repo: \`<owner>/<repo>\`"`);
    }
    if (!/^- Package repository: `[^`/]+\/[^`/]+`/m.test(config)) {
      errors.push(`${CONFIG_FILE}: no line "- Package repository: \`<owner>/<repo>\`"`);
    }
    if (!/^- Check command: `[^`]+`/m.test(config)) {
      errors.push(`${CONFIG_FILE}: no line "- Check command: \`<command>\`"`);
    }
  }

  for (const [path, text] of REQUIRED_TEXT) {
    const file = join(root, path);
    if (!existsSync(file)) errors.push(`${path}: missing`);
    else if (!readFileSync(file, 'utf8').includes(text)) errors.push(`${path}: no "${text}"`);
  }
  return { errors, warnings: [] };
}

export const CHECKS = {
  skills: checkSkills,
  links: checkLinks,
  version: checkVersion,
  workflow: checkWorkflow,
};

export function run(root, names, log = console.log) {
  let failed = false;
  for (const name of names) {
    let result;
    try {
      result = CHECKS[name](root);
    } catch (error) {
      result = { errors: [`the check stopped: ${error.message}`], warnings: [] };
    }
    const { errors, warnings } = result;
    for (const warning of warnings) log(`   warning: ${warning}`);
    for (const error of errors) log(`   error: ${error}`);
    log(`-- ${name}: ${errors.length === 0 ? 'pass' : 'FAIL'}`);
    if (errors.length > 0) failed = true;
  }
  return failed ? 1 : 0;
}

function main(argv) {
  let root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const names = [];
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--root') {
      i += 1;
      if (argv[i] === undefined) {
        console.error('--root needs a folder');
        return 2;
      }
      root = resolve(argv[i]);
    } else if (argv[i] in CHECKS) {
      names.push(argv[i]);
    } else {
      console.error(`Unknown argument "${argv[i]}". Checks: ${Object.keys(CHECKS).join(', ')}.`);
      return 2;
    }
  }
  if (!existsSync(root) || !statSync(root).isDirectory()) {
    console.error(`Root "${root}" is not a folder`);
    return 2;
  }
  return run(root, names.length > 0 ? names : Object.keys(CHECKS));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
