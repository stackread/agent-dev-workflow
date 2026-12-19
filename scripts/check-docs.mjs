#!/usr/bin/env node
// Checks 1 (skills), 2 (links) and 4 (version) of scripts/check.sh. The header of check.sh
// describes them. This script uses no npm dependency.
//
// Usage: node scripts/check-docs.mjs [--root <dir>] [skills] [links] [version]
// Without a check name, it runs all checks. For each check, it prints the problems and one line
// "-- <check>: pass|FAIL". It exits 1 when one check fails.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MAX_DESCRIPTION = 1024;

// Paths of b0r1sp/beancount-plugin in the seed copy of the skills. A missing link target under
// one of these folders, in a file under SEED_FOLDER, is a warning, not a failure, until ticket
// #11 (release 1.0.0) removes the last of them. Paths are relative to the root of the repository.
export const SEED_FOLDER = '.claude/skills/';
export const SEED_PREFIXES = ['changelog.d/', 'dev/', 'docs/', 'plugin/', 'tests/', 'tools/'];

// Skills of the seed whose "description" is longer than the limit. The length is a warning, not
// a failure, until the named ticket rewrites the description.
export const SEED_LONG_DESCRIPTIONS = { develop: 'ticket #3' };

const SKIP_DIRS = new Set(['.git', 'node_modules']);

function walk(dir, root, out) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, root, out);
    else if (entry.isFile() && entry.name.endsWith('.md')) out.push(full);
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
export function checkSkills(root, seedLongDescriptions = SEED_LONG_DESCRIPTIONS) {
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
    if (!data.description) errors.push(`${name}: no "description"`);
    else if (data.description.length > MAX_DESCRIPTION) {
      const message = `${name}: "description" has ${data.description.length} characters, the limit is ${MAX_DESCRIPTION}`;
      const ticket = Object.hasOwn(seedLongDescriptions, entry.name)
        ? seedLongDescriptions[entry.name]
        : null;
      if (ticket) warnings.push(`${message} (seed, until ${ticket})`);
      else errors.push(message);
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
export function checkLinks(root, seedPrefixes = SEED_PREFIXES) {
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
      const fromRoot = rel(root, resolved);
      const message = `${name}:${line}: link target "${target}" does not exist`;
      const inSeed = name.startsWith(SEED_FOLDER);
      if (inSeed && seedPrefixes.some((prefix) => fromRoot.startsWith(prefix))) {
        warnings.push(`${message} (seed path of beancount-plugin, until ticket #11)`);
      } else {
        errors.push(message);
      }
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

export const CHECKS = { skills: checkSkills, links: checkLinks, version: checkVersion };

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
