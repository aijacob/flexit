import fs from 'node:fs';

/**
 * Build caption cues from placed voiceover clips.
 * clips: { sceneId: { words:[{text,start,end}] } }, scenes carry voAt (global seconds).
 * Cues stay short (about 32 characters) so they fit two lines on vertical and one on landscape.
 */
export function buildCues(tl, clips, { maxChars = 32, minDur = 0.8 } = {}) {
  const cues = [];
  for (const s of tl.scenes) {
    const c = clips[s.id];
    if (!c) continue;
    const ws = c.words.map((w) => ({ text: w.text, start: +(s.voAt + w.start).toFixed(3), end: +(s.voAt + w.end).toFixed(3) }));
    let cur = [];
    const flush = () => { if (cur.length) cues.push({ scene: s.id, words: cur, start: cur[0].start, end: cur[cur.length - 1].end }); cur = []; };
    ws.forEach((w, i) => {
      const len = cur.reduce((a, x) => a + x.text.length + 1, 0) + w.text.length;
      if (cur.length && len > maxChars) flush();
      cur.push(w);
      const next = ws[i + 1];
      const strong = /[.!?]$/.test(w.text);
      const soft = /[,;:—]$/.test(w.text) && cur.reduce((a, x) => a + x.text.length + 1, 0) > maxChars * 0.45;
      if (strong || soft || !next) flush();
    });
  }
  // merge cues that would flash by (one or two words, or under 0.9s) into a neighbour from the same line
  const len = (q) => q.words.reduce((a, w) => a + w.text.length + 1, 0);
  for (let i = 0; i < cues.length; i++) {
    const q = cues[i];
    const short = q.words.length <= 2 || q.end - q.start < 0.9;
    if (!short) continue;
    const next = cues[i + 1], prev = cues[i - 1];
    if (next && next.scene === q.scene && len(q) + len(next) <= maxChars + 10) { next.words = [...q.words, ...next.words]; next.start = q.start; cues.splice(i, 1); i--; }
    else if (prev && prev.scene === q.scene && len(q) + len(prev) <= maxChars + 10) { prev.words = [...prev.words, ...q.words]; prev.end = q.end; cues.splice(i, 1); i--; }
  }
  // timing hygiene: minimum duration, no overlaps, short hold after the last word
  cues.sort((a, b) => a.start - b.start);
  cues.forEach((q) => { q.start = Math.max(0, q.start - 0.05); });
  cues.forEach((q, i) => {
    const next = cues[i + 1];
    const limit = next ? next.start - 0.02 : tl.duration;
    q.end = Math.min(limit, Math.max(q.end + 0.25, q.start + minDur));
  });
  return cues;
}

// Words a line should not end on: the eye expects the next word on the same line.
const BIND = new Set('a an the of to and or but in on at by for with from into onto as is are was be my your our their its this that these those than if so not no'.split(' '));

/** Split one cue's text into at most two balanced lines that never end on a bind word. */
export function wrapLines(text, maxLine = 42) {
  if (text.length <= maxLine) return [text];
  const w = text.split(' ');
  let best = null;
  for (let i = 1; i < w.length; i++) {
    const a = w.slice(0, i).join(' '), b = w.slice(i).join(' ');
    if (a.length > maxLine || b.length > maxLine) continue;
    const last = w[i - 1].toLowerCase().replace(/[^a-z']/g, '');
    const score = Math.abs(a.length - b.length) + (BIND.has(last) ? 40 : 0) + (/[,.;:!?]$/.test(w[i - 1]) ? -12 : 0) + (b.length < a.length ? 0 : 3);
    if (!best || score < best.score) best = { score, lines: [a, b] };
  }
  return best ? best.lines : [text];
}

/**
 * Subtitle-file cues cut for reading (the files people upload to YouTube or LinkedIn):
 * up to two lines of 42 characters, at least 1 s on screen, never held past 7 s, broken at sentence
 * and clause ends where possible. Burned-in captions keep the short social cues from buildCues.
 */
export function readingCues(tl, clips, { maxLine = 42, minDur = 1.0, maxDur = 7 } = {}) {
  const words = [];
  for (const s of tl.scenes) { const c = clips[s.id]; if (c) for (const w of c.words) words.push({ text: w.text, start: s.voAt + w.start, end: s.voAt + w.end }); }
  const cues = [];
  let cur = [];
  const chars = (ws) => ws.reduce((a, x) => a + x.text.length + 1, 0) - 1;
  const flush = () => { if (cur.length) cues.push({ words: cur, start: cur[0].start, end: cur[cur.length - 1].end }); cur = []; };
  words.forEach((w, i) => {
    const next = words[i + 1];
    if (cur.length && (chars([...cur, w]) > maxLine * 2 || w.end - cur[0].start > maxDur || w.start - cur[cur.length - 1].end > 1.2)) flush();
    cur.push(w);
    const n = chars(cur);
    if (!next || /[.!?]$/.test(w.text) && n > maxLine * 0.5 || /[,;:]$/.test(w.text) && n > maxLine * 1.2) flush();
  });
  flush();
  cues.forEach((q, i) => {
    const next = cues[i + 1];
    const limit = next ? next.start - 0.04 : tl.duration;
    q.start = Math.max(0, q.start - 0.05);
    q.end = Math.min(limit, Math.min(q.start + maxDur, Math.max(q.end + 0.3, q.start + minDur)));
    q.lines = wrapLines(q.words.map((x) => x.text).join(' '), maxLine);
  });
  return cues;
}

const two = (n) => String(n).padStart(2, '0');
function stamp(sec, sep) {
  const ms = Math.max(0, Math.round(sec * 1000));
  return `${two(Math.floor(ms / 3600000))}:${two(Math.floor(ms / 60000) % 60)}:${two(Math.floor(ms / 1000) % 60)}${sep}${String(ms % 1000).padStart(3, '0')}`;
}
const cueText = (q) => (q.lines ? q.lines.join('\n') : q.words.map((w) => w.text).join(' '));

export function writeSrt(file, cues) {
  fs.writeFileSync(file, cues.map((q, i) => `${i + 1}\n${stamp(q.start, ',')} --> ${stamp(q.end, ',')}\n${cueText(q)}\n`).join('\n'));
}
export function writeVtt(file, cues) {
  fs.writeFileSync(file, 'WEBVTT\n\n' + cues.map((q) => `${stamp(q.start, '.')} --> ${stamp(q.end, '.')}\n${cueText(q)}\n`).join('\n'));
}

/** Per-scene word list in scene-local time, normalised for matching (used to sync cards to the words). */
export function sceneWords(tl, clips) {
  const out = {};
  for (const s of tl.scenes) {
    const c = clips[s.id];
    if (!c) continue;
    const lead = s.voAt - s.start;
    out[s.id] = c.words.map((w) => ({ text: w.text, norm: w.text.toLowerCase().replace(/[^a-z0-9]/g, ''), start: +(lead + w.start).toFixed(3) }));
  }
  return out;
}
