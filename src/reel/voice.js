/*
 * Your own voice on a reel. You read the script in one take, mistakes and all; this finds each line
 * in the recording, keeps the last clean reading of it, and cuts it into the reel. The recording is
 * transcribed on this machine and never uploaded.
 *
 *   voice/<scene>.wav     each line, cut out
 *   voice/voice.json      which words each cut says, so a changed script asks for a new reading
 */
import fs from 'node:fs';
import path from 'node:path';
import { FlexitError, readJSON, writeJSON, exists, mkdirp, ffmpeg, mediaInput, words, log } from '../util.js';
import { readWav } from '../audio/wav.js';
import { spell } from '../audio/align.js';
import { spokenWords } from '../audio/voice.js';

export const voiceFile = (dir) => path.join(dir, 'voice', 'voice.json');
export const readVoice = (dir) => (exists(voiceFile(dir)) ? readJSON(voiceFile(dir)) : null);
/** Where a line's recording is kept: the scene, and the variant when it is another opening. */
export const lineKey = (scene, variant) => (variant ? `${scene}.${variant}` : scene);

/** Every line that has to be read out: the script, then each other opening. */
export function linesToRead(script) {
  const sc = script.scenes || [];
  return [...sc.map((s) => ({ key: s.id, vo: s.vo })), ...(script.variants || []).map((v) => ({ key: lineKey(sc[0].id, v.id), vo: v.vo }))];
}

/** Words as they sound, one token each, so "$19" in the script meets "nineteen dollars" in the transcript. */
const sounds = (text, pronounce) => spokenWords(text, pronounce).flatMap((p) => words(p.spoken)).flatMap((w) => spell(w).split(' ')).filter((w) => /[A-Z]/.test(w));

function charDist(a, b) {
  if (a === b) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return Math.min(1, (prev[b.length] / Math.max(a.length, b.length)) * 1.4);
}

/** Every stretch of the transcript that reads like `line`: [{ from, to, match }] with `to` inclusive. */
export function readings(line, heard, taken = []) {
  const n = line.length, m = heard.length, free = (i) => !taken.some((t) => i >= t.from && i <= t.to);
  if (!n || !m) return [];
  // cost of matching line[0..i] to a stretch ending at heard[j]; the stretch may start anywhere
  let cost = new Array(m + 1).fill(0), start = Array.from({ length: m + 1 }, (_, j) => j);
  for (let i = 1; i <= n; i++) {
    const c = [i], s = [0];
    for (let j = 1; j <= m; j++) {
      const opts = [[cost[j - 1] + (free(j - 1) ? charDist(line[i - 1], heard[j - 1]) : 1.5), start[j - 1]], [cost[j] + 1, start[j]], [c[j - 1] + 0.8, s[j - 1]]];
      const b = opts.reduce((x, y) => (y[0] < x[0] ? y : x));
      c[j] = b[0]; s[j] = b[1];
    }
    cost = c; start = s;
  }
  const all = [];
  for (let j = 1; j <= m; j++) if (start[j] < j) all.push({ from: start[j], to: j - 1, match: Math.max(0, 1 - cost[j] / n) });
  // the best of every overlapping bunch
  const out = [];
  for (const a of all.sort((x, y) => y.match - x.match || (x.to - x.from) - (y.to - y.from))) if (a.match > 0.4 && !out.some((b) => a.from <= b.to && a.to >= b.from)) out.push(a);
  return out.sort((x, y) => x.from - y.from);
}

/**
 * Match every line to one reading in the transcript. Long lines choose first, so a short line cannot
 * claim words from the middle of one. Of the good readings, the last one wins: people repeat a line
 * because the one before was wrong.
 */
export function matchLines(lines, transcript, pronounce = {}) {
  const heard = [], owner = [];
  transcript.forEach((w, i) => { for (const t of spell(w.text).split(' ')) if (/[A-Z]/.test(t)) { heard.push(t); owner.push(i); } });
  const taken = [], out = {};
  for (const l of lines.map((x) => ({ ...x, say: sounds(x.vo, pronounce) })).sort((a, b) => b.say.length - a.say.length)) {
    const all = readings(l.say, heard, taken), best = Math.max(0, ...all.map((r) => r.match));
    const pick = all.filter((r) => r.match >= best - 0.07).pop();
    if (!pick) { out[l.key] = null; continue; }
    // earlier readings of the same line are used up too, or another line may land on them
    taken.push(...all.filter((r) => r.match >= 0.75), pick);
    const a = owner[pick.from], b = owner[pick.to];
    out[l.key] = { first: a, last: b, match: +pick.match.toFixed(2), takes: all.filter((r) => r.match >= 0.75).length, heard: transcript.slice(a, b + 1).map((w) => w.text).join(' ') };
  }
  return out;
}

/** The quietest moment between two times, nearest to `prefer` when several are as quiet. */
export function quietest(samples, rate, a, b, prefer) {
  const hop = Math.round(rate * 0.01), win = Math.round(rate * 0.06);
  let best = { v: Infinity, t: prefer };
  const list = [];
  for (let t = Math.max(0, a); t <= b; t += hop / rate) {
    const i = Math.round(t * rate) - (win >> 1);
    let s = 0, n = 0; for (let j = Math.max(0, i); j < Math.min(samples.length, i + win); j++) { s += samples[j] * samples[j]; n++; }
    const v = Math.sqrt(s / Math.max(1, n)); list.push({ v, t }); if (v < best.v) best = { v, t };
  }
  const near = list.filter((x) => x.v <= best.v * 1.6 + 1e-4).sort((x, y) => Math.abs(x.t - prefer) - Math.abs(y.t - prefer))[0];
  return near ? near.t : best.t;
}

/** Cut one take into the reel's lines. Returns [{ key, vo, match, heard, seconds }]. */
export async function useRecording(reel, file, { language = 'en', model, transcript } = {}) {
  const src = path.resolve(file);
  if (!exists(src)) throw new FlexitError(`No recording at ${file}`);
  const { info, args } = await mediaInput(src, 'audio');
  if (!info.duration || info.duration > 1200) throw new FlexitError(info.duration ? 'That recording is over 20 minutes' : 'Could not read that recording', 'Record one reading of the script and export it as wav, m4a or mp3.');
  const dir = mkdirp(path.join(reel.dir, 'voice')), full = path.join(mkdirp(path.join(reel.dir, 'work')), 'take.wav');
  await ffmpeg(['-y', ...args, '-map', '0:a:0', '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le', full]);
  const said = transcript || (await (await import('../repurpose.js')).transcribeAudio(full, { language, ...(model ? { model } : {}) }));
  if (!said.length) throw new FlexitError('No speech was heard in that recording');
  const lines = linesToRead(reel.data), found = matchLines(lines, said, reel.config.pronounce || {});
  const { channels: [ch], rate } = readWav(full), total = ch.length / rate;
  const out = [];
  for (const l of lines) {
    const f = found[l.key];
    if (!f) { out.push({ ...l, match: 0 }); continue; }
    const before = said[f.first - 1], after = said[f.last + 1], first = said[f.first], last = said[f.last];
    // transcribed times are loose, so cut in the quiet around the line
    const a = quietest(ch, rate, Math.max(before ? before.end - 0.1 : 0, first.start - 0.6), first.start + 0.08, first.start - 0.12);
    const b = quietest(ch, rate, last.end - 0.08, Math.min(after ? after.start + 0.1 : total, last.end + 0.7, total), last.end + 0.2);
    const wav = path.join(dir, `${l.key}.wav`);
    await ffmpeg(['-y', '-i', full, '-af', `atrim=start=${Math.max(0, a).toFixed(3)}:end=${Math.max(a + 0.2, b).toFixed(3)},asetpts=PTS-STARTPTS`, '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le', wav]);
    out.push({ ...l, match: f.match, heard: f.heard, takes: f.takes, seconds: +(b - a).toFixed(2), file: `voice/${l.key}.wav` });
  }
  fs.rmSync(full, { force: true });
  // add to what is there, so one line can be read again without the rest
  const old = readVoice(reel.dir)?.lines || {}, keep = Object.fromEntries(lines.filter((l) => old[l.key]?.vo === l.vo).map((l) => [l.key, old[l.key]]));
  for (const o of out) if (o.match >= GOOD) keep[o.key] = { vo: o.vo, file: o.file, match: o.match, heard: o.heard };
  writeJSON(voiceFile(reel.dir), { source: path.basename(src), at: new Date().toISOString(), lines: keep });
  return out.map((o) => ({ ...o, kept: o.match < GOOD && !!keep[o.key] }));
}

/** Below this, too many words differ from the script to use the reading. */
export const GOOD = 0.72;

/** Lines the recording does not cover, or covers with words that have since changed. */
export function voiceGaps(reel) {
  const v = readVoice(reel.dir);
  if (!v) return [];
  return linesToRead(reel.data).filter((l) => v.lines[l.key]?.vo !== l.vo || !exists(path.join(reel.dir, v.lines[l.key].file))).map((l) => l.key);
}

export function clearVoice(reel) {
  if (!readVoice(reel.dir)) return false;
  fs.rmSync(path.join(reel.dir, 'voice'), { recursive: true, force: true });
  log.ok(`${reel.name}: back to the generated voice`);
  return true;
}
