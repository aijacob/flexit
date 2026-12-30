import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = fs.readFileSync(path.join(root, 'src/cli.js'), 'utf8');
const docs = ['skills/flexit/SKILL.md', ...fs.readdirSync(path.join(root, 'skills/flexit/references')).map((f) => `skills/flexit/references/${f}`), 'README.md'];

// Every command the skill tells an agent to run must exist, or the agent hits an error mid-run.
test('skill and README only reference real commands and flags', () => {
  const commands = new Set([...cli.matchAll(/case '([a-z]+)':/g)].map((m) => m[1]));
  const subs = { term: ['record'], stock: ['search', 'get', 'approve', 'add'], brand: ['save', 'use', 'list', 'show'], skill: ['install'], reel: ['hooks', 'new', 'script', 'approve', 'tasks', 'check', 'render', 'export', 'list', 'plan', 'voice', 'captions', 'board', 'results'] };
  const problems = [];
  for (const d of docs) {
    const text = fs.readFileSync(path.join(root, d), 'utf8');
    for (const m of text.matchAll(/`?flexit ([a-z]+)((?: [^`\n|]*)?)/g)) {
      const [, cmd, rest] = m;
      if (!commands.has(cmd)) { problems.push(`${d}: unknown command "flexit ${cmd}"`); continue; }
      const sub = rest.trim().split(/\s+/)[0];
      if (subs[cmd] && sub && !sub.startsWith('-') && !subs[cmd].includes(sub)) problems.push(`${d}: unknown "flexit ${cmd} ${sub}"`);
      for (const f of rest.matchAll(/--([a-z][a-z-]*)/g)) {
        const flag = f[1];
        const base = flag.replace(/^no-/, '');
        const handled = new RegExp(`a\\.${base}\\b|a\\['${base}'\\]`).test(cli);
        if (!handled) problems.push(`${d}: flag --${flag} on "flexit ${cmd}" is not handled by the CLI`);
      }
    }
  }
  assert.deepEqual(problems, []);
});

test('skill stays lean and every reference it names exists', () => {
  const skill = fs.readFileSync(path.join(root, 'skills/flexit/SKILL.md'), 'utf8');
  assert.ok(skill.split('\n').length < 300, 'SKILL.md should stay under 300 lines; move detail into references/');
  for (const m of skill.matchAll(/references\/([a-z-]+\.md)/g)) assert.ok(fs.existsSync(path.join(root, 'skills/flexit/references', m[1])), `missing references/${m[1]}`);
  assert.ok(!/—/.test(skill), 'no em dashes in the skill');
});

test('the plugin carries the same version as the package, so installed copies see updates', () => {
  const read = (f) => JSON.parse(fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
  const { version } = read('package.json');
  assert.equal(read('.claude-plugin/plugin.json').version, version);
  assert.equal(read('.claude-plugin/marketplace.json').plugins[0].version, version);
});
