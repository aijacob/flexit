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

const two = (n) => String(n).padStart(2, '0');
function stamp(sec, sep) {
  const ms = Math.max(0, Math.round(sec * 1000));
  return `${two(Math.floor(ms / 3600000))}:${two(Math.floor(ms / 60000) % 60)}:${two(Math.floor(ms / 1000) % 60)}${sep}${String(ms % 1000).padStart(3, '0')}`;
}
const cueText = (q) => q.words.map((w) => w.text).join(' ');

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
