import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { normalise, TRANSITIONS, SCENE_TYPES } from '../src/timeline.js';
import { wrapLines, readingCues } from '../src/captions.js';
import { chapters } from '../src/kit.js';
import { videoQc } from '../src/checks.js';
import { buildAss, fixWords, cutdown } from '../src/repurpose.js';
import { ffmpegBin } from '../src/util.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'flexit-tk-'));
const proj = path.join(tmp, 'proj');
const base = path.join(proj, 'flexit');
fs.mkdirSync(base, { recursive: true });
fs.writeFileSync(path.join(proj, 'flexit.config.json'), JSON.stringify({ name: 'Demo', colors: { bg: '#101010', fg: '#f5f5f5', accent: '#ff5b1f' }, voice: { voice: 'af_heart' } }));
const ff = (args) => spawnSync(ffmpegBin(), ['-v', 'error', '-y', ...args]);
const cli = (args, cwd, env = {}) => spawnSync(process.execPath, [path.resolve('bin/flexit.js'), ...args], { cwd, encoding: 'utf8', env: { ...process.env, ...env } });

test('new transitions and scene types are registered', () => {
  for (const t of ['glitch', 'rgb-split', 'zoom-blur', 'light-leak', 'clock-wipe', 'pixelate', 'checkerboard', 'flip']) assert.ok(TRANSITIONS.includes(t), t);
  assert.ok(SCENE_TYPES.includes('chart'));
});

test('chart, cursor and label validation', () => {
  const ok = normalise({ scenes: [{ type: 'chart', data: [1, 2, 3], kind: 'bar', label: { name: 'A', role: 'B' } }] }, { base });
  assert.deepEqual(ok.errors, []);
  const bad = (s) => normalise({ scenes: [s] }, { base }).errors.length > 0;
  assert.ok(bad({ type: 'chart', data: [1] }));
  assert.ok(bad({ type: 'chart', data: [1, 'x'] }));
  assert.ok(bad({ type: 'chart', data: [1, 2], kind: 'pie' }));
  assert.ok(bad({ type: 'title', text: 'x', cursor: [{ x: 2, y: 0 }] }));
  assert.ok(bad({ type: 'title', text: 'x', label: 5 }));
});

test('reading-style subtitle cues', () => {
  const lines = wrapLines('Point it at a repo and you get a launch video with a voiceover and music');
  assert.equal(lines.length, 2);
  assert.ok(lines.every((l) => l.length <= 42));
  assert.ok(!/\b(a|the|of|and|to)$/i.test(lines[0]), `ends on a bind word: ${lines[0]}`);
  const words = Array.from({ length: 60 }, (_, i) => ({ text: i % 9 === 8 ? 'word.' : 'word', start: i * 0.3, end: i * 0.3 + 0.25 }));
  const cues = readingCues({ scenes: [{ id: 'a', voAt: 0 }], duration: 20 }, { a: { words } });
  for (const q of cues) {
    assert.ok(q.end - q.start >= 0.99 && q.end - q.start <= 7.01, `duration ${q.end - q.start}`);
    assert.ok(q.lines.length <= 2 && q.lines.every((l) => l.length <= 42));
  }
});

test('YouTube chapters only when YouTube would show them', () => {
  assert.equal(chapters({ duration: 29, scenes: [{ start: 0, title: 'a' }] }).list.length, 0);
  const m = { duration: 65, scenes: [{ start: 0, title: 'Intro' }, { start: 4, title: 'Hook' }, { start: 15, title: 'Demo' }, { start: 33, title: 'Numbers' }, { start: 58, title: 'End' }] };
  assert.deepEqual(chapters(m).list, ['0:00 Intro', '0:15 Demo', '0:33 Numbers']);
});

test('render QC finds stills, black gaps and missing sound', (t) => {
  const f = path.join(tmp, 'bad.mp4');
  const r = ff(['-f', 'lavfi', '-i', 'testsrc2=s=160x120:d=2', '-f', 'lavfi', '-i', 'color=black:s=160x120:d=1', '-f', 'lavfi', '-i', 'color=gray:s=160x120:d=4', '-f', 'lavfi', '-i', 'testsrc2=s=160x120:d=2', '-filter_complex', '[0][1][2][3]concat=n=4:v=1[v]', '-map', '[v]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', f]);
  if (r.status !== 0) { t.skip('ffmpeg unavailable'); return; }
  const kinds = videoQc(f, { duration: 9 }).map((q) => q.kind);
  assert.ok(kinds.includes('still') && kinds.includes('black') && kinds.includes('silent'), kinds.join(','));
});

test('cutdown to vertical keeps the size and refuses playlists', async (t) => {
  const f = path.join(tmp, 'wide.mp4');
  if (ff(['-f', 'lavfi', '-i', 'testsrc2=s=640x360:d=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', f]).status !== 0) { t.skip('ffmpeg unavailable'); return; }
  const out = await cutdown(f, { to: 'square', mode: 'crop', out: path.join(tmp, 'sq.mp4') });
  const info = spawnSync(ffmpegBin(), ['-hide_banner', '-i', out], { encoding: 'utf8' }).stderr;
  assert.match(info, /1080x1080/);
  fs.writeFileSync(path.join(tmp, 'list.mp4'), '#EXTM3U\n#EXTINF:1,\n' + f + '\n');
  await assert.rejects(cutdown(path.join(tmp, 'list.mp4'), { to: 'vertical' }), /not a plain video/);
});

test('burned captions escape text and pick names back up', () => {
  const words = [{ text: 'Flex', start: 0, end: 0.3 }, { text: 'it', start: 0.3, end: 0.5 }, { text: '{\\pos(0,0)}hack', start: 0.6, end: 1 }];
  const fixed = fixWords(words, { 'Flex it': 'FlexIt' });
  assert.equal(fixed[0].text, 'FlexIt');
  const doc = buildAss(fixed, { W: 1080, H: 1920, style: 'karaoke', font: 'Ari,al\nStyle: Evil' });
  const events = doc.split('[Events]')[1];
  assert.doesNotMatch(events, /\\pos/);
  assert.match(doc, /Style: Cap,Arial Style Evil,|Style: Cap,ArialStyle Evil,|Style: Cap,Arial/);
  assert.equal((doc.match(/^Style:/gm) || []).length, 1);
});

test('brand profiles save and apply, and refuse unsafe names', () => {
  const brands = path.join(tmp, 'brands');
  let r = cli(['brand', 'save', 'demo'], proj, { FLEXIT_BRANDS_DIR: brands });
  assert.equal(r.status, 0, r.stderr);
  const other = path.join(tmp, 'other');
  fs.mkdirSync(other);
  fs.writeFileSync(path.join(other, 'flexit.config.json'), JSON.stringify({ name: 'Other', colors: { accent: '#000000' } }));
  r = cli(['brand', 'use', 'demo'], other, { FLEXIT_BRANDS_DIR: brands });
  assert.equal(r.status, 0, r.stderr);
  const cfg = JSON.parse(fs.readFileSync(path.join(other, 'flexit.config.json'), 'utf8'));
  assert.equal(cfg.name, 'Other');
  assert.equal(cfg.colors.accent, '#ff5b1f');
  assert.notEqual(cli(['brand', 'save', '../x'], proj, { FLEXIT_BRANDS_DIR: brands }).status, 0);
});

test('status names the next step', () => {
  const r = cli(['status', '--json'], proj);
  const st = JSON.parse(r.stdout);
  assert.equal(st.phase, 'brief');
  assert.match(st.next, /flexit brief/);
});

test('MCP server: tools listed, stays inside its folder, stdout is protocol only', () => {
  const msgs = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'flexit_status', arguments: { dir: '.' } } },
    { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'flexit_status', arguments: { dir: '..' } } },
    { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'term_record', arguments: {} } },
  ];
  const r = spawnSync(process.execPath, [path.resolve('bin/flexit.js'), 'mcp'], { cwd: proj, input: msgs.map((m) => JSON.stringify(m)).join('\n') + '\n', encoding: 'utf8' });
  const out = r.stdout.trim().split('\n').map((l) => JSON.parse(l));
  const by = Object.fromEntries(out.map((m) => [m.id, m]));
  assert.ok(by[2].result.tools.length >= 8);
  assert.ok(!by[2].result.tools.some((t) => /term|shoot|stock/.test(t.name)));
  assert.match(by[3].result.content[0].text, /"phase"/);
  assert.equal(by[4].result.isError, true);
  assert.equal(by[5].error.code, -32602);
});

test('skill install does not overwrite without --force', () => {
  const dir = path.join(tmp, 'agent');
  fs.mkdirSync(dir);
  assert.equal(cli(['skill', 'install', '--agent', 'codex', '--project'], dir).status, 0);
  assert.ok(fs.existsSync(path.join(dir, '.codex', 'skills', 'flexit', 'SKILL.md')));
  assert.notEqual(cli(['skill', 'install', '--agent', 'codex', '--project'], dir).status, 0);
  assert.equal(cli(['skill', 'install', '--agent', 'codex', '--project', '--force'], dir).status, 0);
});
