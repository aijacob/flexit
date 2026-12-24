import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { isInside } from '../src/safety.js';
import { loadModel } from '../src/util.js';
import { normalise } from '../src/timeline.js';
import { translatedClips, buildCues } from '../src/captions.js';
import { scriptOf, captionFont } from '../src/fonts.js';
import { lintScript, scriptHash, withVariant } from '../src/reel/script.js';
import { openReel, assemble, reelStatus, reelHash, reelCuts, planReels, approvalOf, languageApproval, renderReel, approveReel } from '../src/reel/project.js';
import { linesToRead, matchLines, readings, quietest, voiceGaps, voiceFile } from '../src/reel/voice.js';
import { startLanguage, lintLanguage } from '../src/reel/languages.js';
import { recordResult, importResults, parseCsv, compareCuts, learn, chance } from '../src/reel/results.js';
import { suggestHooks, HOOK_GROUPS } from '../src/reel/hooks.js';
import { reelPosts } from '../src/reel/handoff.js';
import { writeBoard } from '../src/reel/board.js';

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'flexit-studio-')));
const proj = path.join(tmp, 'proj');
const write = (f, d) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof d === 'string' ? d : JSON.stringify(d)); };
write(path.join(proj, 'flexit.config.json'), { name: 'Old Port' });
const cli = (args) => spawnSync(process.execPath, [path.resolve('bin/flexit.js'), ...args], { cwd: proj, encoding: 'utf8' });
const script = (more = {}) => ({
  topic: 'Your first line', goal: 'save', length: 15, keywords: ['first line'], hook: { formula: 'not-the-reason', options: [] },
  scenes: [
    { id: 'hook', vo: 'Your first line is why people leave.', show: 'The line, large' },
    { id: 'fix', vo: 'Name the problem. Then show the way out.', show: 'Two connected steps' },
    { id: 'end', vo: 'Save this for your next post.', show: 'Name and prompt' },
  ], ...more,
});
const B = { id: 'b', formula: 'opposite', vo: 'A good first line is a small one.', show: 'A small line' };
const make = (name, data = script()) => { const dir = path.join(proj, 'flexit', 'reels', name); write(path.join(dir, 'script.json'), data); return openReel(name, proj); };
const said = (text, at = 0, step = 0.4) => text.split(' ').map((w, i) => ({ text: w, start: +(at + i * step).toFixed(2), end: +(at + i * step + 0.3).toFixed(2) }));

test('a file that does not exist yet is judged by the folder it would be in', () => {
  const real = path.join(tmp, 'real'), link = path.join(tmp, 'link');
  fs.mkdirSync(path.join(real, 'a'), { recursive: true });
  fs.symlinkSync(real, link, 'junction');
  assert.equal(isInside(link, path.join(real, 'a', 'new.png')), true);
  assert.equal(isInside(real, path.join(link, 'a', 'new.png')), true);
  assert.equal(isInside(path.join(link, 'a'), path.join(real, 'other', 'new.png')), false);
});

test('variants: checked like an opening of their own, and part of what is approved', () => {
  const errs = (s) => lintScript(s).filter((i) => i.level === 'error').map((i) => `${i.scene}: ${i.msg}`);
  assert.deepEqual(errs(script({ variants: [B] })), []);
  assert.match(errs(script({ variants: [{ id: 'b', vo: 'Hey guys, a tip.' }] })).join(), /hook, variant b: opens with/);
  assert.match(errs(script({ variants: [{ id: 'b', vo: '80% of people leave.' }] })).join(), /no "source"/);
  assert.match(errs(script({ variants: [{ id: 'b', vo: script().scenes[0].vo }] })).join(), /says the same as the main opening/);
  assert.match(errs(script({ variants: [{ id: '../b', vo: 'x' }] })).join(), /needs an "id"/);
  assert.match(errs(script({ variants: [B, B] })).join(), /there twice/);
  assert.equal(scriptHash(script()), scriptHash(script({ variants: [] })), 'reels approved before variants existed stay approved');
  assert.notEqual(scriptHash(script()), scriptHash(script({ variants: [B] })));
  assert.equal(withVariant(script({ variants: [B] }), 'b').scenes[0].vo, B.vo);
  assert.throws(() => withVariant(script(), 'z'), /No variant/);
});

test('variants: each has its own first scene, hash and place in the queue', async () => {
  const r = make('two-openings', script({ variants: [B] }));
  for (const s of ['hook', 'fix', 'end']) write(path.join(r.scenes, `${s}.json`), { type: 'title', text: s });
  assert.deepEqual(assemble(r).missing, []);
  assert.deepEqual(assemble(r, 'b').missing, ['hook.b']);
  assert.equal(assemble(r, 'b').timeline.scenes[0].vo, B.vo);
  assert.throws(() => assemble(r, 'c'), /no version "c"/);
  const before = reelHash(r);
  write(path.join(r.scenes, 'hook.b.json'), { type: 'title', text: 'Small' });
  assert.equal(reelHash(r), before, 'designing a variant does not make the main reel out of date');
  assert.deepEqual(assemble(r, 'b').problems, []);
  assert.equal(assemble(r, 'b').timeline.scenes[0].text, 'Small');
  assert.equal(assemble(r).timeline.scenes[0].text, 'hook');
  await assert.rejects(renderReel('two-openings', { cwd: proj }), /not approved/);
  assert.equal(cli(['reel', 'approve', 'two-openings', '--approved']).status, 0);
  assert.equal(approvalOf(openReel('two-openings', proj)).ok, true);
  write(r.state, { rendered: reelHash(r), errors: 0, files: { vertical: 'v.mp4' } });
  assert.match(reelStatus('two-openings', proj).next, /^b changed or not rendered/);
  assert.throws(() => reelPosts('two-openings', { cwd: proj, cut: 'b' }), /\(b\) is not rendered/);
  write(r.state, { rendered: reelHash(r), errors: 0, files: { vertical: 'v.mp4' }, cuts: { b: { rendered: reelHash(r, 'b'), errors: 0, files: { vertical: 'cuts/b/v.mp4' } } } });
  assert.equal(reelStatus('two-openings', proj).stage, 'post copy');
  write(path.join(r.dir, 'kit.json'), { keywords: ['first line'], instagram: { text: 'First line, fixed', hashtags: ['#copywriting'] } });
  for (const d of [r.dir, path.join(r.dir, 'cuts', 'b')]) write(path.join(d, 'flexit.json'), { scenes: [], voice: { provider: 'kokoro' } });
  assert.match(reelPosts('two-openings', { cwd: proj, cut: 'b' }).posts[0].media.split(path.sep).join('/'), /cuts\/b\/v\.mp4$/);
});

test('languages: every line translated, in the right letters, and approved on their own', async () => {
  const r = make('in-arabic');
  assert.equal(startLanguage(r, 'ar').todo, 3);
  assert.throws(() => startLanguage(r, 'Arabic!'), /not a language code/);
  assert.throws(() => startLanguage(r, '../x'), /not a language code/);
  assert.equal(lintLanguage(r, 'ar').filter((i) => i.level === 'error').length, 3);
  const f = path.join(r.dir, 'captions', 'ar.json'), text = ['سطرك الأول هو سبب المغادرة.', 'اذكر المشكلة. ثم أظهر المخرج.', 'احفظ هذا لمنشورك القادم.'];
  const fill = (t) => { const d = JSON.parse(fs.readFileSync(f, 'utf8')); d.lines.forEach((l, i) => { l.text = t[i]; }); write(f, d); };
  fill(['Your first line', ...text.slice(1)]);
  assert.match(lintLanguage(r, 'ar')[0].msg, /not written in Arabic/);
  fill(text);
  assert.deepEqual(lintLanguage(r, 'ar'), []);
  assert.deepEqual(reelCuts(r).map((x) => [x.id, x.kind]), [['ar', 'language']]);
  await approveReel('in-arabic', { yes: true, cwd: proj });
  assert.equal(languageApproval(openReel('in-arabic', proj), 'ar').ok, true);
  fill([text[0] + ' نعم', ...text.slice(1)]);
  assert.match(languageApproval(openReel('in-arabic', proj), 'ar').why, /changed after/);
  assert.equal(approvalOf(openReel('in-arabic', proj)).ok, true, 'the script itself stays approved');
  // a changed spoken line asks for that line again and keeps the rest
  const s = script(); s.scenes[1].vo = 'Name it. Then fix it.'; const again = make('in-arabic', s);
  assert.match(lintLanguage(again, 'ar').find((i) => i.level === 'error').msg, /changed after this was translated/);
  const next = startLanguage(again, 'ar');
  assert.deepEqual(next.lines.map((l) => !!l.text), [true, false, true]);
  assert.throws(() => startLanguage(make('clash', script({ variants: [{ ...B, id: 'ar' }] })), 'ar'), /already the name of a hook variant/);
});

test('translated captions: right font, right direction, spread over the spoken line', () => {
  assert.equal(scriptOf('Old Port يفتح اليوم'), 'arabic');
  assert.equal(scriptOf('आज शुरू करें'), 'devanagari');
  assert.equal(scriptOf('Où est le café'), 'latin');
  assert.equal(scriptOf('Привет'), 'cyrillic');
  assert.equal(scriptOf('こんにちは'), null);
  const f = captionFont('مرحبا', null, proj);
  assert.equal(f.rtl, true);
  for (const m of f.css.matchAll(/__fs\/([^"]+)"/g)) assert.ok(fs.existsSync(decodeURIComponent(m[1])), m[1]);
  for (const t of ['नमस्ते', 'Привет', 'Γειά', 'Tiếng Việt', 'Čeština']) { const x = captionFont(t, null, proj); assert.equal(x.rtl, false); assert.ok([...x.css.matchAll(/__fs\/([^"]+)"/g)].every((m) => fs.existsSync(decodeURIComponent(m[1]))) && x.css, t); }
  const clips = { a: { dur: 4, words: [{ text: 'One.', start: 0.5, end: 1 }, { text: 'Two.', start: 3, end: 3.5 }] } };
  const t = translatedClips(clips, { a: 'اذكر المشكلة. ثم أظهر المخرج.', gone: 'x' });
  assert.deepEqual(Object.keys(t), ['a']);
  assert.equal(t.a.words[0].start, 0.5);
  assert.ok(Math.abs(t.a.words.at(-1).end - 3.5) < 0.01);
  const cues = buildCues({ pacing: 'tight', duration: 5, scenes: [{ id: 'a', voAt: 0 }] }, t);
  assert.ok(cues.length >= 1 && cues.every((c, i) => !i || c.start >= cues[i - 1].end - 0.001));
  const tl = (captions) => normalise({ scenes: [{ id: 'a', type: 'title', text: 'x', vo: 'hello' }], captions }, { base: proj }).errors.join();
  assert.equal(tl({ lang: 'ar', lines: { a: 'مرحبا' } }), '');
  assert.match(tl({ lang: 'ar', lines: { z: 'مرحبا' } }), /matches no scene/);
  assert.match(tl({ lang: 'ja', lines: { a: 'こんにちは' } }), /no font/);
  assert.match(tl({ lines: { a: 'مرحبا' } }), /needs "lang"/);
});

test('own voice: the last good reading of each line is found, mistakes and all', () => {
  const lines = linesToRead(script({ variants: [B] }));
  assert.deepEqual(lines.map((l) => l.key), ['hook', 'fix', 'end', 'hook.b']);
  const take = [...said('Your first line is why'), ...said('Your first line is why people leave.', 4), ...said('Name the problem. Then show, sorry.', 8), ...said('Name the problem. Then show the way out.', 12), ...said('Save this for your next post', 17), ...said('A good first line is a small one.', 21)];
  const m = matchLines(lines, take);
  const at = (k) => [take[m[k].first].start, take[m[k].last].text];
  assert.deepEqual(at('hook'), [4, 'leave.']);
  assert.deepEqual(at('fix'), [12, 'out.']);
  assert.deepEqual(at('end'), [17, 'post']);
  assert.deepEqual(at('hook.b'), [21, 'one.']);
  // two clean readings: the later one
  const twice = [...said('Save this for your next post.'), ...said('Save this for your next post.', 5)];
  assert.equal(twice[matchLines([lines[2]], twice).end.first].start, 5);
  assert.equal(matchLines([lines[0]], said('something else entirely about boats and weather')).hook, null);
  // figures are matched as they are said
  assert.ok(matchLines([{ key: 'p', vo: 'It costs $19.' }], said('it costs nineteen dollars')).p.match > 0.95);
  assert.deepEqual(readings([], ['A']), []);
  // the cut goes in the quiet part
  const s = new Float32Array(1600).fill(0.5); s.fill(0, 700, 900);
  const q = quietest(s, 1000, 0.2, 1.4, 0.3);
  assert.ok(q >= 0.7 && q <= 0.9, String(q));
});

test('own voice: a changed line asks for a new reading before anything renders', async () => {
  const r = make('my-voice');
  for (const s of r.data.scenes) write(path.join(r.scenes, `${s.id}.json`), { type: 'title', text: s.id });
  assert.deepEqual(voiceGaps(r), [], 'no recording, nothing missing');
  const lines = Object.fromEntries(r.data.scenes.map((s) => { write(path.join(r.dir, 'voice', `${s.id}.wav`), 'x'); return [s.id, { vo: s.vo, file: `voice/${s.id}.wav` }]; }));
  write(voiceFile(r.dir), { lines });
  assert.equal(assemble(r).timeline.scenes[0].voFile, 'voice/hook.wav');
  assert.deepEqual(normalise(assemble(r).timeline, { base: r.dir, configFile: path.join(proj, 'flexit.config.json') }).errors, []);
  const s = script(); s.scenes[2].vo = 'Save this for later.';
  const next = make('my-voice', s);
  assert.deepEqual(voiceGaps(next), ['end']);
  assert.equal(assemble(next).timeline.scenes[2].voFile, undefined, 'the old reading is not used for new words');
  await approveReel('my-voice', { yes: true, cwd: proj });
  assert.equal(reelStatus('my-voice', proj).stage, 'voice');
  await assert.rejects(renderReel('my-voice', { cwd: proj }), /recording does not have end/);
  const e = normalise({ scenes: [{ id: 'a', type: 'title', text: 'x', vo: 'hi', voFile: '../../../secret.wav' }] }, { base: r.dir, configFile: path.join(proj, 'flexit.config.json') }).errors.join();
  assert.match(e, /not found|outside/);
});

test('a logo, font or music file in the project config works from inside a reel', () => {
  const root = path.join(tmp, 'brand'), base = path.join(root, 'flexit', 'reels', 'a'), configFile = path.join(root, 'flexit.config.json');
  for (const f of ['flexit/brand/logo.svg', 'assets/face.ttf', 'flexit/song.mp3']) write(path.join(root, f), 'x');
  fs.mkdirSync(base, { recursive: true });
  const config = { name: 'Old Port', logo: 'brand/logo.svg', fonts: { display: { family: 'Face', src: 'assets/face.ttf' } }, music: { file: 'flexit/song.mp3' }, captions: { font: { family: 'Face', src: 'assets/face.ttf' } } };
  const { tl, errors } = normalise({ scenes: [{ type: 'title', text: 'x' }] }, { base, config, configFile });
  assert.deepEqual(errors, []);
  assert.equal(tl.brand.logo, '../../brand/logo.svg');
  assert.equal(config.logo, 'brand/logo.svg', 'the config itself is not touched');
  assert.ok(normalise({ scenes: [{ type: 'title', text: 'x' }] }, { base, config: { logo: '../../../etc/hosts' }, configFile }).errors.length, 'still nothing from outside the project');
});

test('a model file locked by a scan is tried again; other failures are not', async () => {
  let n = 0;
  assert.equal(await loadModel(async () => { if (++n < 3) throw new Error('Load model from x.onnx failed:system error number 13'); return 'ok'; }, { wait: 1 }), 'ok');
  assert.equal(n, 3);
  n = 0;
  await assert.rejects(loadModel(async () => { n++; throw new Error('404 not found'); }, { wait: 1 }), /404/);
  assert.equal(n, 1);
  await assert.rejects(loadModel(async () => { throw new Error('EBUSY'); }, { wait: 1, tries: 2 }), /EBUSY/);
  n = 0;
  await assert.rejects(loadModel(async () => { n++; throw new Error('EACCES'); }, { wait: 1, maxWait: 1 }), /EACCES/);
  assert.equal(n, 10, 'by default it keeps trying for longer than one antivirus scan');
});

test('new scenes say what they need', () => {
  const errs = (s) => normalise({ scenes: [{ id: 'a', beats: 4, ...s }] }, { base: proj }).errors;
  write(path.join(proj, 'x.png'), 'x');
  assert.deepEqual(errs({ type: 'reveal', before: 'x.png', after: 'x.png' }), []);
  assert.deepEqual(errs({ type: 'spotlight', image: 'x.png', points: [{ x: 0.1, y: 0.1, w: 0.4, h: 0.2, label: 'Here' }] }), []);
  assert.deepEqual(errs({ type: 'checklist', items: ['One', { label: 'Two', no: true }] }), []);
  assert.deepEqual(errs({ type: 'rank', items: [{ label: 'a' }, { label: 'b' }] }), []);
  for (const bad of [{ type: 'reveal', before: 'x.png' }, { type: 'reveal', before: 'x.png', after: 'nope.png' }, { type: 'spotlight', image: 'x.png', points: [{ x: 0.9, y: 0, w: 0.4, h: 0.2, label: 'off' }] }, { type: 'spotlight', points: [] }, { type: 'checklist', items: ['one'] }, { type: 'rank', items: ['a', 'b'] }]) assert.ok(errs(bad).length, JSON.stringify(bad));
});

test('planning: a list becomes reels that open differently, and nothing is made from a bad list', async () => {
  const f = path.join(proj, 'topics.txt');
  write(f, '# January\n1. How to price a logo\n- Why briefs fail\n\nWhat a menu should leave out\n');
  const r = await planReels(f, { goal: 'save', series: 'January', cwd: proj });
  assert.deepEqual(r.made.map((m) => m.topic), ['How to price a logo', 'Why briefs fail', 'What a menu should leave out']);
  assert.equal(new Set(r.made.flatMap((m) => m.hooks.map((h) => h.id))).size, 9);
  assert.equal(openReel(r.made[0].name, proj).data.series, 'January');
  assert.deepEqual((await planReels(f, { cwd: proj })).skipped.length, 3);
  write(path.join(proj, 'bad.csv'), 'topic,goal\n"A, quoted topic",save\nAnother,fame\n');
  await assert.rejects(planReels(path.join(proj, 'bad.csv'), { cwd: proj }), /topic 2: unknown goal/);
  assert.ok(!fs.existsSync(path.join(proj, 'flexit', 'reels', 'a-quoted-topic')));
  assert.deepEqual(parseCsv('\ufeffa,b\r\n"1,""2""",3\r\n'), [{ a: '1,"2"', b: '3' }]);
});

test('results: compared fairly, and small numbers are called small', () => {
  const r = openReel('two-openings', proj);
  assert.throws(() => recordResult(r, { saves: 4 }), /need views/);
  assert.throws(() => recordResult(r, { views: 'lots' }), /not a number/);
  assert.throws(() => recordResult(r, { views: 10 }, { cut: 'z' }), /no version "z"/);
  recordResult(r, { views: '100', saves: 9 }); recordResult(r, { views: 100, saves: 1 }, { cut: 'b' });
  assert.equal(compareCuts(r)[0].verdict, 'early');
  recordResult(r, { views: '10,000', saves: 300 }); recordResult(r, { views: 10000, saves: 290 }, { cut: 'b' });
  assert.equal(compareCuts(r)[0].verdict, 'close');
  recordResult(r, { views: 10000, saves: 500 }, { cut: 'b' });
  assert.deepEqual([compareCuts(r)[0].verdict, compareCuts(r)[0].best], ['clear', 'b']);
  recordResult(r, { views: 10000, saves: 10 }, { cut: 'b', platform: 'tiktok' });
  assert.equal(compareCuts(r).length, 1, 'platforms are not compared with each other');
  assert.ok(chance(50, 1000, 50, 1000) > 0.99 && chance(100, 1000, 50, 1000) < 0.001);
  // a kind of opening is favoured only after three reels, against the usual rate for the same goal
  const fake = (group, n, rate) => Array.from({ length: n }, (_, i) => { const x = make(`${group}-${i}`, script({ hook: { formula: suggestHooks({ group, count: 1 })[0].id } })); recordResult(x, { views: 1000, saves: rate * 1000 }); return x; });
  const two = [...fake('give', 2, 0.09), ...fake('belief', 4, 0.02)];
  assert.deepEqual(learn(two).favour, []);
  const three = [...fake('give', 3, 0.09), ...fake('belief', 4, 0.02)];
  assert.deepEqual(learn(three).favour, ['give']);
  assert.equal(suggestHooks({ goal: 'save', favour: ['give'] })[0].group, 'give');
  assert.equal(new Set(suggestHooks({ goal: 'save', favour: ['give'] }).map((h) => h.group)).size, 6, 'other kinds still get a turn');
  assert.ok(HOOK_GROUPS.give);
  write(path.join(proj, 'in.csv'), 'reel,version,platform,views,saves\ntwo-openings,b,instagram,"12,000",700\nnope,,,5,1\n');
  const im = importResults(path.join(proj, 'in.csv'), (n) => openReel(n, proj));
  assert.deepEqual([im.done, im.skipped.length], [['two-openings'], 1]);
});

test('board: shows every reel and treats their words as text', () => {
  const s = script({ topic: 'A <script>alert(1)</script> topic' }); s.scenes[1].vo = '"><img src=x onerror=alert(1)> Show the way out.';
  make('odd-words', s);
  const b = writeBoard({ cwd: proj }), html = fs.readFileSync(b.file, 'utf8');
  assert.equal(b.reels, fs.readdirSync(path.join(proj, 'flexit', 'reels')).filter((n) => fs.existsSync(path.join(proj, 'flexit', 'reels', n, 'script.json'))).length);
  assert.ok(!html.includes('<script>alert') && !html.includes('<img src=x'));
  assert.match(html, /default-src 'none'/);
  assert.match(html, /What has worked/);
});
