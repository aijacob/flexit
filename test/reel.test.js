import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { normalise, resolveTiming, SCENE_TYPES } from '../src/timeline.js';
import { phrases, buildCues } from '../src/captions.js';
import { spell, numberWords, viterbi, alignScores } from '../src/audio/align.js';
import { spokenWords, spokenRepeats, resampleTo48k } from '../src/audio/voice.js';
import { readingNeed } from '../src/checks.js';
import { HOOKS, HOOK_GROUPS, GOALS, suggestHooks } from '../src/reel/hooks.js';
import { lintScript, scriptHash, estimateSeconds } from '../src/reel/script.js';
import { reelName, newReel, openReel, assemble, buildReel, approvalOf, reelStatus, reelHash, coverWords, reelPaths } from '../src/reel/project.js';
import { slotFor, csvCell, reelPosts, exportReels } from '../src/reel/handoff.js';
import { TOOLS } from '../src/mcp.js';

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'flexit-reel-')));
const proj = path.join(tmp, 'proj');
fs.mkdirSync(proj);
const write = (f, d) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof d === 'string' ? d : JSON.stringify(d)); };
write(path.join(proj, 'flexit.config.json'), { name: 'Old Port', reel: { style: 'kinetic', captions: 'karaoke', series: 'Say it better' } });
write(path.join(proj, '.gitignore'), 'node_modules/\n');
const cli = (args) => spawnSync(process.execPath, [path.resolve('bin/flexit.js'), ...args], { cwd: proj, encoding: 'utf8' });
const good = () => ({
  topic: 'Why people scroll past you', goal: 'save', length: 15, keywords: ['first line'], hook: { formula: 'not-the-reason', options: [] },
  scenes: [
    { id: 'hook', vo: 'Your first line is why people leave.', show: 'The line, large' },
    { id: 'fix', vo: 'Name the problem. Then show the way out.', show: 'Two connected steps' },
    { id: 'end', vo: 'Save this for your next post.', show: 'Name and prompt' },
  ],
});

test('hook library: complete, unique, and varied when suggesting', () => {
  assert.ok(HOOKS.length >= 36);
  assert.equal(new Set(HOOKS.map((h) => h.id)).size, HOOKS.length);
  for (const h of HOOKS) {
    assert.ok(HOOK_GROUPS[h.group] && h.pattern.includes('{') && h.example && h.needs, h.id);
    assert.ok(!/—/.test(h.pattern + h.example + h.needs), h.id);
    assert.ok(h.goals.length && h.goals.every((g) => GOALS[g]), h.id);
  }
  for (const goal of Object.keys(GOALS)) assert.ok(suggestHooks({ goal, count: 3 }).length === 3, goal);
  const six = suggestHooks({ goal: 'save', count: 6 });
  assert.equal(new Set(six.map((h) => h.group)).size, 6);
  assert.ok(!suggestHooks({ goal: 'save', count: 6, avoid: [six[0].id] }).some((h) => h.id === six[0].id));
});

test('script checks: a good script passes, weak ones say why', () => {
  assert.deepEqual(lintScript(good()).filter((i) => i.level === 'error'), []);
  const has = (s, re, level = 'error') => assert.ok(lintScript(s).some((i) => i.level === level && re.test(i.msg)), `${re} not in ${JSON.stringify(lintScript(s))}`);
  const edit = (f) => { const s = good(); f(s); return s; };
  has(edit((s) => { s.scenes[0].vo = 'Hi guys, a quick tip.'; }), /opens with/);
  has(edit((s) => { s.scenes[1].vo = '73% of people leave.'; }), /no "source"/);
  has(edit((s) => { s.scenes[1].vo = 'It costs AED 500 every month.'.replace('AED 500', '500 AED'); }), /no "source"/);
  assert.ok(!lintScript(edit((s) => { s.scenes[1].vo = '73% of people leave.'; s.scenes[1].source = 'our own site, November'; })).some((i) => /source/.test(i.msg)));
  assert.ok(!lintScript(edit((s) => { s.scenes[1].vo = 'Here are three checks for your page.'; })).some((i) => /source/.test(i.msg)), 'counting is not a claim');
  has(edit((s) => { s.scenes[1].id = '../x'; }), /lowercase letters/);
  has(edit((s) => { s.scenes[1].id = 'hook'; }), /used twice/);
  has(edit((s) => { s.goal = 'fame'; }), /"goal" must be/);
  has(edit((s) => { s.scenes[2].vo = 'Follow me and comment below.'; }), /asks for 2 things/, 'warn');
  has({ topic: 'x', goal: 'save', scenes: [] }, /at least 3 scenes/);
  assert.ok(estimateSeconds(good()) > 5 && estimateSeconds(good()) < 12);
});

test('approval: tied to the exact words, and never given by accident', () => {
  const r = newReel('Why people scroll past you', { goal: 'save', cwd: proj });
  assert.equal(r.name, 'why-people-scroll-past-you');
  assert.match(fs.readFileSync(path.join(proj, '.gitignore'), 'utf8'), /flexit\/reels\/\*\/work\//);
  assert.throws(() => newReel('Why people scroll past you', { cwd: proj }), /already exists/);
  write(r.script, good());
  let out = cli(['reel', 'approve', r.name]); // no terminal, no flag
  assert.notEqual(out.status, 0);
  assert.match(out.stderr, /needs a yes from you/);
  assert.equal(approvalOf(openReel(r.name, proj)).ok, false);
  out = cli(['reel', 'render', r.name]);
  assert.equal(out.status, 2);
  assert.match(out.stderr, /not approved yet/);
  assert.equal(cli(['reel', 'approve', r.name, '--approved']).status, 0);
  assert.equal(approvalOf(openReel(r.name, proj)).ok, true);
  const s = good(); s.scenes[1].show = 'A different picture';
  assert.equal(scriptHash(s), scriptHash(good()), 'the picture can change without asking again');
  s.scenes[1].vo = 'Name the price.'; write(r.script, s);
  assert.match(approvalOf(openReel(r.name, proj)).why, /changed after/);
  write(r.script, good());
  // agents on MCP get no way to approve or render reels
  assert.ok(!TOOLS.some((t) => /reel|approve/.test(t.name)));
});

test('assembling: scenes come from their own files and cannot change the words', () => {
  const reel = openReel('why-people-scroll-past-you', proj);
  let a = assemble(reel);
  assert.deepEqual(a.missing, ['hook', 'fix', 'end']);
  assert.equal(a.timeline.pacing, 'tight');
  assert.equal(a.timeline.look.style, 'kinetic');
  assert.equal(a.timeline.captions.style, 'karaoke');
  write(path.join(reel.scenes, 'fix.json'), { type: 'path', items: [{ label: 'Problem' }, { label: 'Way out' }], id: 'other', vo: undefined });
  a = assemble(reel);
  assert.equal(a.timeline.scenes[1].id, 'fix');
  assert.equal(a.timeline.scenes[1].vo, 'Name the problem. Then show the way out.');
  assert.deepEqual(a.missing, ['hook', 'end']);
  assert.equal(reelStatus(reel.name, proj).stage, 'scenes');
  const { errors } = normalise(a.timeline, { base: reel.dir, config: reel.config, configFile: path.join(proj, 'flexit.config.json') });
  assert.deepEqual(errors, []);
  write(path.join(reel.scenes, 'fix.json'), { type: 'path', vo: 'Buy now.', items: [{ label: 'a' }, { label: 'b' }] });
  assert.match(assemble(reel).problems[0], /changes the spoken line/);
  write(path.join(reel.scenes, 'fix.json'), { type: 'title', text: 'x' });
  write(path.join(reel.scenes, 'typo.json'), { type: 'title', text: 'x' });
  assert.throws(() => buildReel(reel), /matches no scene/);
  fs.rmSync(path.join(reel.scenes, 'typo.json'));
  for (const id of ['hook', 'end']) write(path.join(reel.scenes, `${id}.json`), { type: 'title', text: id });
  buildReel(reel);
  assert.equal(reelStatus(reel.name, proj).stage, 'render');
  const h = reelHash(reel);
  write(path.join(reel.scenes, 'end.json'), { type: 'title', text: 'changed' });
  assert.notEqual(reelHash(reel), h, 'a changed scene marks the render out of date');
});

test('reel names stay inside the reels folder', () => {
  assert.equal(reelName("What's wrong with café menus?"), 'whats-wrong-with-cafe-menus');
  for (const bad of ['../x', 'a/b', '', 'A', '.hidden']) assert.throws(() => reelPaths(bad, proj), /not a reel name/);
  assert.throws(() => reelName('???'), /no letters/);
  assert.equal(coverWords(good()), 'Your first line is why people leave');
});

test('explainer scenes are validated', () => {
  for (const t of ['slam', 'strike', 'compare', 'path', 'chat']) assert.ok(SCENE_TYPES.includes(t));
  const errs = (s) => normalise({ scenes: [s] }, { base: tmp }).errors;
  assert.deepEqual(errs({ type: 'slam', parts: ['One', 'two'] }), []);
  assert.deepEqual(errs({ type: 'compare', left: { title: 'a', items: ['b'] }, right: { title: 'c' } }), []);
  for (const bad of [{ type: 'slam' }, { type: 'slam', parts: [''] }, { type: 'strike', wrong: 'x' }, { type: 'compare', left: { title: 'a' } }, { type: 'path', items: [{ label: 'one' }] }, { type: 'chat', messages: [{ from: 'client', text: 'x' }] }]) assert.equal(errs(bad).length, 1, JSON.stringify(bad));
  assert.match(errs({ type: 'title', text: 'x' }).concat(normalise({ pacing: 'fast', scenes: [{ type: 'title', text: 'x' }] }, { base: tmp }).errors)[0], /unknown pacing/);
});

test('tight pacing trims the dead air and stays on the half beat', () => {
  const len = (pacing) => { const { tl } = normalise({ pacing, scenes: ['a', 'b', 'c'].map((id) => ({ id, type: 'title', text: id, vo: 'some words here' })) }, { base: tmp }); resolveTiming(tl, { a: 1.6, b: 1.6, c: 1.6 }); return tl; };
  const tight = len('tight'), normal = len(undefined);
  assert.ok(tight.duration < normal.duration - 0.9, `${tight.duration} vs ${normal.duration}`);
  for (const s of tight.scenes) { const half = s.start / (tight.beat / 2); assert.ok(Math.abs(half - Math.round(half)) < 0.01); assert.ok(s.dur >= 1.6 + 0.24 - 0.001); }
});

test('caption phrases: whole sentences, balanced, nothing left alone', () => {
  const ws = (t) => t.split(' ').map((text, i) => ({ text, start: i * 0.3, end: i * 0.3 + 0.25 }));
  const say = (t) => phrases(ws(t)).map((g) => g.map((w) => w.text).join(' '));
  assert.deepEqual(say("So don't open with who you are. Open with what they are losing."), ["So don't open with who you are.", 'Open with what they are losing.']);
  const long = say('Most of the people who visit your website never make it to the second paragraph of the page.');
  assert.ok(long.length >= 3 && long.every((l) => l.length <= 32), long.join(' | '));
  for (const l of long.slice(0, -1)) assert.ok(!/ (the|of|to|your)$/.test(l), l);
  assert.ok(long.every((l) => l.includes(' ')));
  assert.equal(say('Three seconds. That is all.').length, 2);
  const { tl } = normalise({ pacing: 'tight', scenes: [{ id: 'a', type: 'title', text: 'x', vo: 'x', beats: 20 }] }, { base: tmp });
  resolveTiming(tl, { a: 4 });
  const cues = buildCues(tl, { a: { words: ws("So don't open with who you are. Open with what they are losing.") } });
  for (let i = 1; i < cues.length; i++) assert.ok(cues[i].start >= cues[i - 1].end);
});

test('word timing: numbers are spelled the way they are said', () => {
  assert.equal(spell('$19'), 'NINETEEN DOLLARS');
  assert.equal(spell('40%.'), 'FORTY PERCENT');
  assert.equal(spell('café'), 'CAFE');
  assert.equal(spell('—'), '');
  assert.equal(numberWords(2026).join(' '), 'twenty twenty six');
  assert.equal(numberWords(2005).join(' '), 'two thousand five');
  assert.equal(numberWords(12345).join(' '), 'twelve thousand three hundred forty five');
});

test('word timing: letters are placed where the scores say, and a mismatch is refused', () => {
  // a pretend model: "HI" spoken in frames 10-13, "YOU" in frames 30-35, blank elsewhere
  const V = 32, T = 50, idx = { '|': 4, H: 11, I: 10, Y: 22, O: 8, U: 16 };
  const logp = new Float32Array(T * V).fill(-12);
  const at = { 10: 'H', 11: 'H', 12: 'I', 13: 'I', 20: '|', 30: 'Y', 31: 'Y', 32: 'O', 33: 'O', 34: 'U', 35: 'U' };
  for (let t = 0; t < T; t++) logp[t * V + (at[t] ? idx[at[t]] : 0)] = -0.01;
  const w = alignScores(spokenWords('Hi, you!'), logp, T, V, 1); // 20 ms a frame
  assert.deepEqual(w.map((x) => x.text), ['Hi,', 'you!']);
  assert.ok(Math.abs(w[0].start - 0.18) < 0.03 && Math.abs(w[1].start - 0.58) < 0.03, JSON.stringify(w));
  assert.ok(w[0].end <= w[1].start);
  assert.equal(alignScores(spokenWords('Bread and jam'), logp, T, V, 1), null);
  assert.equal(viterbi(logp, 2, V, [1, 2, 3]), null, 'too short for the text');
  // a word with no letters shares the time around it instead of breaking the line
  const gap = alignScores([{ written: 'Hi', spoken: 'Hi' }, { written: '…', spoken: '…' }, { written: 'you', spoken: 'you' }], logp, T, V, 1);
  assert.equal(gap.length, 3);
  assert.ok(gap[1].start >= gap[0].start && gap[1].start <= gap[2].start);
});

test('voice: works on ffmpeg builds without soxr', () => {
  assert.match(resampleTo48k('configuration: --enable-gpl --enable-libsoxr --enable-libx264'), /soxr/);
  assert.doesNotMatch(resampleTo48k('configuration: --enable-gpl --enable-libx264'), /soxr/);
  assert.doesNotMatch(resampleTo48k(''), /soxr/);
});

test('spoken text needs less reading time, and written repeats are a choice', () => {
  assert.ok(readingNeed({ text: 'three short words', spoken: true }) < readingNeed({ text: 'three short words' }) / 2);
  assert.deepEqual(spokenRepeats("Don't open with a logo. Open with a problem.", {}), []);
  assert.ok(spokenRepeats('FlexIt. Now flex it.', { FlexIt: 'Flex it' }).length > 0);
});

test('handing over: slots, CSV, and only finished reels', () => {
  assert.deepEqual([0, 1, 2].map((i) => Object.values(slotFor(i, { start: '2026-12-31', times: ['09:00', '19:30'] })).join(' ')), ['2026-12-31 09:00', '2026-12-31 19:30', '2027-01-01 09:00']);
  assert.deepEqual(slotFor(4), { date: '', time: '' });
  assert.throws(() => slotFor(0, { start: '2026-02-31' }), /not a date/);
  assert.throws(() => slotFor(0, { start: '2027-01-01', times: ['7pm'] }), /not a time/);
  assert.equal(csvCell('a, "b"\nc'), '"a, ""b""\nc"');
  const name = 'why-people-scroll-past-you', reel = openReel(name, proj);
  assert.throws(() => reelPosts(name, { cwd: proj }), /not rendered yet/);
  write(reel.state, { rendered: reelHash(reel), errors: 0, files: { vertical: 'v.mp4' } });
  assert.equal(reelStatus(name, proj).stage, 'post copy');
  assert.throws(() => reelPosts(name, { cwd: proj }), /no post copy/);
  write(path.join(reel.dir, 'flexit.json'), { scenes: [], voice: { provider: 'openai' } });
  write(path.join(reel.dir, 'kit.json'), { keywords: ['first line'], instagram: { text: 'First line, "fixed"', hashtags: ['#copywriting'] }, youtubeShorts: { title: 'A better first line', description: 'How.' }, reddit: { title: 'x', body: 'y' }, alt: 'z' });
  const r = exportReels([name], { start: '2027-01-04', cwd: proj });
  assert.deepEqual(r.posts.map((p) => [p.platform, p.format]), [['instagram', 'reel'], ['youtube', 'short']]);
  assert.deepEqual(r.skipped, [`${name}: reddit`]);
  const j = JSON.parse(fs.readFileSync(r.json, 'utf8')).posts;
  assert.ok(j.every((p) => p.approval === 'required' && p.options.is_aigc && p.when === '2027-01-04 19:30' && p.campaign === 'Say it better'));
  assert.match(fs.readFileSync(r.csv, 'utf8'), /"First line, ""fixed""\n\n#copywriting"/);
  write(reel.state, { rendered: reelHash(reel), errors: 2, files: { vertical: 'v.mp4' } });
  assert.throws(() => reelPosts(name, { cwd: proj }), /2 check errors/);
  write(path.join(reel.scenes, 'end.json'), { type: 'title', text: 'again' });
  assert.throws(() => reelPosts(name, { cwd: proj }), /changed since/);
});
