import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { normalise, resolveTiming } from '../src/timeline.js';
import { ansiToLines, castToLines, imageSize } from '../src/media.js';
import { scan, redact } from '../src/redact.js';
import { buildCues } from '../src/captions.js';
import { lintKit } from '../src/kit.js';
import { renderMusic } from '../src/audio/music.js';
import { renderSfx } from '../src/audio/sfx.js';
import { writeWav, readWav } from '../src/audio/wav.js';
import { estimateWordTimes, spokenWords } from '../src/audio/voice.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'flexit-test-'));

test('timeline: defaults, validation and beat snapping', () => {
  const { tl, errors } = normalise({ scenes: [{ type: 'title', text: 'Hi', beats: 4 }, { type: 'outro', duration: 2.2 }] }, { base: tmp });
  assert.deepEqual(errors, []);
  assert.deepEqual(tl.formats, ['landscape', 'vertical', 'square']);
  resolveTiming(tl, {});
  const beat = 60 / tl.audio.music.bpm;
  assert.equal(tl.scenes[1].start, +(4 * beat).toFixed(4));
  assert.equal(tl.scenes[1].beats, Math.round(2.2 / beat));
  const bad = normalise({ scenes: [{ type: 'nope' }] }, { base: tmp });
  assert.match(bad.errors[0], /unknown type/);
});

test('timeline: scenes stretch to fit their voiceover', () => {
  const { tl } = normalise({ scenes: [{ id: 'a', type: 'title', text: 'x', beats: 2, vo: 'a long line' }] }, { base: tmp });
  const notes = resolveTiming(tl, { a: 3 });
  assert.ok(tl.scenes[0].dur >= 3.7);
  assert.match(notes[0], /stretched/);
});

test('ansi: colours, carriage returns and erase', () => {
  const lines = ansiToLines('\x1b[32mok\x1b[0m done\nloading 10%\rloading 100%\x1b[K\n');
  assert.equal(lines.length, 2);
  assert.equal(lines[0][0].text, 'ok');
  assert.ok(lines[0][0].fg);
  assert.equal(lines[1].map((s) => s.text).join(''), 'loading 100%');
  const timed = castToLines({ events: [[0.1, 'a\n'], [0.5, 'b\n']] });
  assert.deepEqual(timed.map((l) => l.t), [0.1, 0.5]);
});

test('redaction: secrets and personal data', () => {
  const fakeToken = ['gh', 'p_'].join('') + 'x'.repeat(36); // built at runtime so secret scanners don't flag the test
  const t = `key ${fakeToken} mail jane@company.com path /Users/jane/x`;
  const hits = scan(t);
  assert.ok(hits.some((h) => h.kind === 'secret'));
  assert.ok(hits.some((h) => h.label === 'email address'));
  const r = redact(t);
  assert.ok(!r.includes(fakeToken));
  assert.doesNotMatch(r, /jane@company/);
  assert.match(r, /\/Users\/you/);
  assert.equal(scan('write to hi@acme.dev', { allow: ['hi@acme.dev'] }).length, 0);
});

test('captions: short fragments merge, cues never overlap', () => {
  const { tl } = normalise({ scenes: [{ id: 'a', type: 'title', text: 'x', beats: 8, vo: 'FlexIt. Now flex it today.' }] }, { base: tmp });
  resolveTiming(tl, { a: 2 });
  const words = ['FlexIt.', 'Now', 'flex', 'it', 'today.'].map((w, i) => ({ text: w, start: i * 0.35, end: i * 0.35 + 0.3 }));
  const cues = buildCues(tl, { a: { words } });
  assert.equal(cues.length, 1);
  assert.equal(cues[0].words.length, 5);
  for (let i = 1; i < cues.length; i++) assert.ok(cues[i].start >= cues[i - 1].end);
});

test('word timing: phrases align to pauses', () => {
  const sr = 48000;
  const s = new Float32Array(sr * 2);
  const tone = (a, b) => { for (let i = a * sr; i < b * sr; i++) s[i] = Math.sin(i * 0.05) * 0.5; };
  tone(0, 0.6); tone(1.0, 1.9);
  const w = estimateWordTimes(spokenWords('Hello there. Second part here.'), s, sr);
  assert.ok(w[1].end <= 0.7);
  assert.ok(w[2].start >= 0.9);
});

test('voice: catches lines that echo once pronounced', async () => {
  const { spokenRepeats } = await import('../src/audio/voice.js');
  assert.deepEqual(spokenRepeats('FlexIt. Now flex it.', { FlexIt: 'Flex it' }), ['flex it']);
  assert.deepEqual(spokenRepeats('FlexIt. Free, open source, one command away.', { FlexIt: 'Flex it' }), []);
});

test('kit: platform limits and generic copy', () => {
  const issues = lintKit({ x: 'x'.repeat(300), producthunt: { tagline: 'We are excited to share our seamless tool for everyone today' }, showhn: { title: 'My tool', text: 'hi' } });
  assert.ok(issues.some((i) => /X: 300\/280/.test(i.msg)));
  assert.ok(issues.some((i) => /must start with "Show HN/.test(i.msg)));
  assert.ok(issues.some((i) => /excited to share/.test(i.msg)));
  const ok = lintKit({ x: { text: 'Short and clear.', reply: 'https://example.com/' + 'a'.repeat(400) } });
  assert.ok(!ok.some((i) => i.key === 'x' && i.level === 'error'));
});

test('playbooks: hashtag caps, link placement, keywords', () => {
  const ig = lintKit({ keywords: ['launch video'], instagram: { text: 'My new tool https://x.dev', hashtags: ['#a', '#b', '#c', '#d', '#e', '#fyp'] } }, { firstSeconds: 'You shipped it' });
  assert.ok(ig.some((i) => i.level === 'error' && /6 hashtags/.test(i.msg)));
  assert.ok(ig.some((i) => /#fyp/.test(i.msg)));
  assert.ok(ig.some((i) => /link in bio/.test(i.msg)));
  assert.ok(ig.some((i) => /search phrase "launch video"/.test(i.msg)));
  assert.ok(ig.some((i) => /first 3 seconds/.test(i.msg)));
  const li = lintKit({ linkedin: 'Read more at https://x.dev' });
  assert.ok(li.some((i) => /firstComment/.test(i.msg)));
  const xx = lintKit({ x: 'New thing https://x.dev' });
  assert.ok(xx.some((i) => /reply/.test(i.msg)));
  const th = lintKit({ threads: 'one #two #three' });
  assert.ok(th.some((i) => i.level === 'error' && /Threads/.test(i.msg)));
});

test('brief: platforms pick formats and defaults', async () => {
  const { resolveBrief } = await import('../src/brief.js');
  const b = resolveBrief({ purpose: 'ad', platforms: ['reels', 'youtube', 'linkedin'], style: 'kinetic' });
  assert.deepEqual(b.formats, ['vertical', 'landscape', 'portrait']);
  assert.equal(b.subtitles.style, 'box');
  assert.equal(b.tone, 'chaotic');
  assert.deepEqual(b.kitPlatforms, ['instagram', 'youtube', 'linkedin']);
  assert.equal(b.voice.voice, 'af_heart');
  assert.equal(resolveBrief({ voice: 'male-deep' }).voice.voice, 'am_fenrir');
  const { VOICE_GRADES, RECOMMENDED_VOICES } = await import('../src/audio/voice.js');
  for (const [v] of RECOMMENDED_VOICES) assert.match(VOICE_GRADES[v], /^[ABC]/);
  const n = resolveBrief({ platforms: 'x', subtitles: 'off', voice: 'none' });
  assert.equal(n.subtitles.enabled, false);
  assert.equal(n.voice.enabled, false);
  const { normalise } = await import('../src/timeline.js');
  const { tl, errors } = normalise({ scenes: [{ type: 'title', text: 'x' }] }, { base: tmp, brief: b });
  assert.deepEqual(errors, []);
  assert.deepEqual(tl.formats, ['vertical', 'landscape', 'portrait']);
  assert.equal(tl.look.style, 'kinetic');
  assert.equal(tl.captions.style, 'box');
  assert.equal(tl.brand.fonts.display, 'Archivo Black');
});

test('audio: score and sfx are deterministic and the right length', () => {
  const a = renderMusic({ duration: 6, bpm: 120, mood: 'energetic', dropAt: 2, outroAt: 5, seed: 3 });
  const b = renderMusic({ duration: 6, bpm: 120, mood: 'energetic', dropAt: 2, outroAt: 5, seed: 3 });
  assert.equal(a.bus[0].length, 6 * 48000);
  assert.equal(a.bus[0][12345], b.bus[0][12345]);
  let peak = 0; for (const v of a.bus[0]) peak = Math.max(peak, Math.abs(v));
  assert.ok(peak <= 0.81 && peak > 0.3);
  const fx = renderSfx([{ type: 'whoosh', t: 1, dur: 0.4 }, { type: 'pop', t: 2 }, { type: 'type', t: 3 }], 6, { key: a.key });
  assert.equal(fx[0].length, 6 * 48000);
  const f = path.join(tmp, 'x.wav');
  writeWav(f, a.bus);
  const back = readWav(f);
  assert.equal(back.channels.length, 2);
  assert.ok(Math.abs(back.duration - 6) < 0.001);
});

test('media: reads image sizes from headers', () => {
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452000002800000016808020000', 'hex');
  const f = path.join(tmp, 'a.png');
  fs.writeFileSync(f, Buffer.concat([png, Buffer.alloc(20)]));
  assert.deepEqual(imageSize(f), { w: 640, h: 360 });
});
