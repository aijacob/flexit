/* Start to finish on a made-up reel in a temporary folder: a flawed recording is cut to the script,
   then the reel, its second opening and its Arabic captions are rendered and checked. Slow, so it is
   not part of `npm test`; CI runs it on every system. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

// FLEXIT_ROOT points at an installed copy, so CI tests what npm delivers instead of this checkout
const app = path.resolve(process.env.FLEXIT_ROOT || '.'), from = (f) => import(pathToFileURL(path.join(app, 'src', f)).href);
const { speakLine } = await from('audio/voice.js'), { readWav, writeWav } = await from('audio/wav.js'), { cacheRoot, closeAll, exists, probe } = await from('util.js');

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'flexit-e2e-')));
const dir = path.join(root, 'flexit', 'reels', 'test-reel');
const write = (f, d) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(d)); };
const flexit = (...args) => { const r = spawnSync(process.execPath, [path.join(app, 'bin', 'flexit.js'), 'reel', ...args], { cwd: root, encoding: 'utf8', maxBuffer: 1e8 }); process.stdout.write(r.stdout + r.stderr); assert.equal(r.status, 0, `flexit reel ${args.join(' ')} ended with ${r.status} ${r.signal || ''}`); return r.stdout + r.stderr; };

write(path.join(root, 'flexit.config.json'), { name: 'Old Port', url: 'oldport.ae' });
write(path.join(dir, 'script.json'), {
  topic: 'Test reel', goal: 'save', length: 10, keywords: ['first line'], hook: { formula: 'not-the-reason' },
  variants: [{ id: 'b', vo: 'Short first lines win.', show: 'Three words' }],
  scenes: [{ id: 'hook', vo: 'Your first line is too long.', show: 'A long line' }, { id: 'steps', vo: 'Name the problem. Then show the way out.', show: 'Two checks' }, { id: 'end', vo: 'Save this for later.', show: 'The name' }],
});
for (const [k, s] of Object.entries({ hook: { type: 'title', sync: true, text: 'Your first line is too long.' }, 'hook.b': { type: 'slam', parts: ['Short', 'first lines', 'win.'] }, steps: { type: 'checklist', items: ['Name the problem', 'Show the way out'] }, end: { type: 'outro', cta: 'Save this' } })) write(path.join(dir, 'scenes', `${k}.json`), s);
const arabic = { hook: 'سطرك الأول طويل جدا.', steps: 'اذكر المشكلة. ثم أظهر المخرج.', end: 'احفظ هذا من Old Port لوقت لاحق.' };

// a reading with a false start, spoken by a voice the reel itself does not use
const R = 48000, parts = [new Float32Array(R)];
for (const line of ['Name the problem. Then', 'Your first line is too long.', 'Name the problem. Then show the way out.', 'Save this for later.', 'Short first lines win.']) parts.push(readWav((await speakLine(line, { provider: 'kokoro', voice: 'am_michael', quality: 'high', speed: 0.95 }, cacheRoot())).file).channels[0], new Float32Array(R * 0.7));
await closeAll();
const all = new Float32Array(parts.reduce((a, p) => a + p.length, 0)); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
writeWav(path.join(root, 'take.wav'), [all, all], R);

flexit('script', 'test-reel');
flexit('captions', 'test-reel', '--lang', 'ar');
const f = path.join(dir, 'captions', 'ar.json'), d = JSON.parse(fs.readFileSync(f, 'utf8'));
d.lines.forEach((l) => { l.text = arabic[l.id]; }); write(f, d);
flexit('approve', 'test-reel', '--approved');
flexit('voice', 'test-reel', 'take.wav');
flexit('render', 'test-reel');
const st = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
for (const [id, x] of [['main', st], ['b', st.cuts.b], ['ar', st.cuts.ar]]) {
  const video = path.join(dir, x.files.vertical), info = await probe(video);
  assert.equal(x.errors, 0, `${id}: ${x.errors} check errors`);
  assert.ok(info.hasAudio && info.hasVideo && info.height === 1920 && Math.abs(info.duration - x.seconds) < 0.3, `${id}: ${info.duration}s, ${info.width}x${info.height}`);
  console.log(`${id}: ${x.seconds.toFixed(1)}s, ${x.errors} errors, ${x.warnings} warnings`);
  const report = JSON.parse(fs.readFileSync(path.join(path.dirname(video), 'check-report.json'), 'utf8'));
  for (const i of report.issues) if (i.level === 'warn') console.log(`  ${i.code}: ${i.msg}`);
  assert.ok(!report.issues.some((i) => i.code === 'true-peak' || i.code === 'loudness'), `${id}: sound level`);
}
assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'flexit.json'), 'utf8')).voice.provider, 'recording');
assert.match(fs.readFileSync(path.join(dir, 'cuts', 'ar', 'captions.ar.srt'), 'utf8'), /المشكلة/);
assert.ok(!fs.readdirSync(dir).some((n) => n.startsWith('.cut-')), 'temporary timelines are cleaned up');
assert.match(flexit('list'), /post copy/);
flexit('board');
assert.ok(exists(path.join(root, 'flexit', 'reels', 'board.html')));
if (process.env.KEEP) console.log(root); else fs.rmSync(root, { recursive: true, force: true });
console.log('all versions rendered');
