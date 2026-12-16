import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { normalise } from '../src/timeline.js';
import { get, approve, stockStatus, stockPolicy, contactSheet } from '../src/stock.js';
import { resolveBrief } from '../src/brief.js';
import { ffmpegBin } from '../src/util.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'flexit-stock-'));
const base = path.join(tmp, 'flexit');
const stockDir = path.join(base, 'stock');
fs.mkdirSync(stockDir, { recursive: true });
fs.writeFileSync(path.join(stockDir, 'city.mp4'), 'x');
fs.writeFileSync(path.join(stockDir, 'mine.mp4'), 'x');
const credits = { 'city.mp4': { provider: 'pexels', id: '123', credit: 'Someone on Pexels', url: 'https://www.pexels.com/video/123/', license: 'Pexels License' }, 'mine.mp4': { provider: 'local', credit: 'Own footage', license: 'owned' } };
fs.writeFileSync(path.join(stockDir, 'credits.json'), JSON.stringify(credits));
const item = { type: 'video', page: 'https://www.pexels.com/video/9/', author: 'A', preview: 'https://images.pexels.com/videos/9/p.jpeg', files: [{ link: 'https://videos.pexels.com/video-files/9/a.mp4', width: 1920, height: 1080 }] };

test('brief: stock defaults to ask, can be turned off', () => {
  assert.equal(resolveBrief({}).stock, 'ask');
  assert.equal(resolveBrief({ stock: 'never' }).stock, 'never');
  assert.equal(resolveBrief({ stock: 'yes' }).stock, 'ask');
});

test('stock get will not download without a yes', async () => {
  const stdinTTY = process.stdin.isTTY;
  process.stdin.isTTY = false;
  try {
    await assert.rejects(get('pexels:9', { dir: stockDir, item }), /needs a yes/);
    assert.equal(fs.existsSync(path.join(stockDir, 'pexels-9.mp4')), false);
  } finally { process.stdin.isTTY = stdinTTY; }
});

test('stock get refuses when the brief says no stock', async () => {
  fs.writeFileSync(path.join(base, 'brief.json'), JSON.stringify({ stock: 'never' }));
  try {
    assert.equal(stockPolicy(stockDir), 'never');
    await assert.rejects(get('pexels:9', { dir: stockDir, item, approved: true }), /no stock footage/);
  } finally { fs.rmSync(path.join(base, 'brief.json')); }
});

test('render refuses stock clips nobody approved', async () => {
  const tlj = { scenes: [{ type: 'footage', src: 'stock/city.mp4', text: 'x' }] };
  let r = normalise(tlj, { base });
  assert.ok(r.errors.some((e) => /never approved/.test(e)), r.errors.join('\n'));
  // own footage needs no approval
  assert.deepEqual(normalise({ scenes: [{ type: 'footage', src: 'stock/mine.mp4', text: 'x' }] }, { base }).errors, []);
  const stdinTTY = process.stdin.isTTY;
  process.stdin.isTTY = false;
  try { await assert.rejects(approve([path.join(stockDir, 'city.mp4')]), /needs a yes/); } finally { process.stdin.isTTY = stdinTTY; }
  assert.equal(await approve([path.join(stockDir, 'city.mp4')], { yes: true }), 1);
  assert.equal(stockStatus(path.join(stockDir, 'city.mp4')).approved, true);
  r = normalise(tlj, { base });
  assert.deepEqual(r.errors, []);
  r = normalise(tlj, { base, brief: { stock: 'never' } });
  assert.ok(r.errors.some((e) => /brief says no stock/.test(e)));
});

test('approved flag cannot swallow a file name', () => {
  const r = spawnSync(process.execPath, ['bin/flexit.js', 'stock', 'approve', '--approved', path.join(stockDir, 'mine.mp4')], { encoding: 'utf8' });
  assert.match(r.stdout + r.stderr, /not a downloaded stock file/);
});

test('contact sheet shows numbered previews', async (t) => {
  const prev = path.join(stockDir, '.previews');
  fs.mkdirSync(prev, { recursive: true });
  const jpg = spawnSync(ffmpegBin(), ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x33aa66:s=320x180', '-frames:v', '1', path.join(prev, 'pexels-1.jpg')]);
  if (jpg.status !== 0) { t.skip('ffmpeg not available'); return; }
  fs.copyFileSync(path.join(prev, 'pexels-1.jpg'), path.join(prev, 'pexels-2.jpg'));
  const items = [1, 2].map((n) => ({ id: `pexels:${n}`, width: 1920, height: 1080, duration: 8, author: `Author <${n}>`, preview: `https://images.pexels.com/videos/${n}/p.jpeg` }));
  const out = path.join(stockDir, 'sheet.jpg');
  try { await contactSheet(items, out); } catch (e) { if (/browser/i.test(e.message)) { t.skip('no browser'); return; } throw e; }
  assert.ok(fs.statSync(out).size > 5000);
});
