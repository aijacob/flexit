/* Exact word times. The script is already known, so nothing is transcribed: a small speech model
   scores every 20 ms of the clip against the alphabet, and the known letters are laid over those
   scores in order (CTC forced alignment). Runs on this machine; the audio is never uploaded.
   English only. Anything it cannot place confidently falls back to the estimate in voice.js. */
import path from 'node:path';
import { log, beforeExit, loadModel, words as splitWords } from '../util.js';
import { fetchModel, modelsDir } from '../models.js';

export const ALIGN_MODEL = 'Xenova/wav2vec2-base-960h';
/** The model's alphabet: blank is <pad> (0), "|" is the gap between words. */
const VOCAB = Object.fromEntries('<pad> <s> </s> <unk> | E T A O N I H S R D L U M W C F G Y P B V K \' X J Q Z'.split(' ').map((ch, i) => [ch, i]));
const BLANK = 0, GAP = VOCAB['|'];
const RATE = 16000;
/** Mean log-probability per letter below which the words and the audio do not match. */
const MIN_SCORE = -2.6;

const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const TENS = 'zero ten twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');

function under1000(n) {
  const out = [];
  if (n >= 100) { out.push(ONES[Math.floor(n / 100)], 'hundred'); n %= 100; }
  if (n >= 20) { out.push(TENS[Math.floor(n / 10)]); n %= 10; if (n) out.push(ONES[n]); } else if (n || !out.length) out.push(ONES[n]);
  return out;
}
export function numberWords(n) {
  n = Math.floor(Math.abs(Number(n)));
  if (!Number.isFinite(n) || n > 999999999) return [];
  if (n < 1000) return under1000(n);
  // years read as pairs: 2026 is "twenty twenty six"
  if (n >= 1100 && n < 2100 && n % 1000 >= 10) return [...under1000(Math.floor(n / 100)), ...(n % 100 ? (n % 100 < 10 ? ['oh', ONES[n % 100]] : under1000(n % 100)) : ['hundred'])];
  const out = [];
  for (const [size, name] of [[1e6, 'million'], [1e3, 'thousand']]) if (n >= size) { out.push(...under1000(Math.floor(n / size)), name); n %= size; }
  return n ? [...out, ...under1000(n)] : out;
}

/** What a written token sounds like, as plain letters: "$19" -> "nineteen dollars", "40%" -> "forty percent". */
export function spell(token) {
  let s = String(token).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'").replace(/(\d),(?=\d{3})/g, '$1');
  s = s.replace(/([$£€])\s?(\d+)(?:\.(\d+))?/g, (_, c, a, b) => `${a} ${{ $: 'dollars', '£': 'pounds', '€': 'euros' }[c]}${b ? ` ${+b}` : ''}`)
    .replace(/(\d)%/g, '$1 percent').replace(/(\d)x\b/gi, '$1 x').replace(/&/g, ' and ').replace(/\+/g, ' plus ')
    .replace(/(\d+)\.(\d+)/g, (_, a, b) => `${a} point ${[...b].join(' ')}`)
    .replace(/\d+/g, (d) => ` ${numberWords(d).join(' ')} `);
  return s.toUpperCase().replace(/[^A-Z' ]+/g, ' ').trim().replace(/\s+/g, ' ');
}

/**
 * Best path of `labels` through log-probabilities. logp is a flat T x V array.
 * Returns the first and last frame of every label, or null when the clip is too short for the text.
 */
export function viterbi(logp, T, V, labels) {
  const S = labels.length * 2 + 1; // blank, label, blank, label, ... blank
  const lab = (s) => (s % 2 ? labels[(s - 1) / 2] : BLANK);
  if (T < labels.length) return null;
  let prev = new Float64Array(S).fill(-Infinity), cur = new Float64Array(S);
  const back = new Uint8Array(T * S);
  prev[0] = logp[BLANK]; prev[1] = logp[lab(1)];
  for (let t = 1; t < T; t++) {
    const row = t * V;
    for (let s = 0; s < S; s++) {
      let best = prev[s], step = 0;
      if (s > 0 && prev[s - 1] > best) { best = prev[s - 1]; step = 1; }
      // skip the blank between two different labels
      if (s > 1 && s % 2 && lab(s) !== lab(s - 2) && prev[s - 2] > best) { best = prev[s - 2]; step = 2; }
      cur[s] = best + logp[row + lab(s)];
      back[t * S + s] = step;
    }
    [prev, cur] = [cur, prev];
  }
  let s = prev[S - 1] >= prev[S - 2] ? S - 1 : S - 2;
  if (!Number.isFinite(prev[s])) return null;
  const spans = labels.map(() => ({ a: -1, b: -1 }));
  for (let t = T - 1; t >= 0; t--) {
    if (s % 2) { const k = (s - 1) / 2; if (spans[k].b < 0) spans[k].b = t; spans[k].a = t; }
    s -= back[t * S + s];
  }
  if (spans.some((x) => x.a < 0)) return null;
  let sum = 0;
  spans.forEach((x, k) => { let m = -Infinity; for (let t = x.a; t <= x.b; t++) m = Math.max(m, logp[t * V + labels[k]]); sum += m; });
  return { spans, score: sum / labels.length };
}

/** Fill in words the model has no letters for, sharing the time between their neighbours. */
function fillGaps(times, total) {
  for (let i = 0; i < times.length; i++) {
    if (times[i]) continue;
    let j = i; while (j < times.length && !times[j]) j++;
    const a = i ? times[i - 1].end : 0, b = j < times.length ? times[j].start : total;
    const w = Math.max(0, b - a) / (j - i);
    for (let k = i; k < j; k++) times[k] = { start: a + w * (k - i), end: a + w * (k - i + 1) };
    i = j;
  }
  return times;
}

/**
 * Word times from model scores. `pairs` are { written, spoken } from voice.js.
 * Returns [{ text, start, end }] or null when the words do not match the audio.
 */
export function alignScores(pairs, logp, T, V, dur) {
  const labels = [], owner = [];
  pairs.forEach((p, i) => {
    const letters = splitWords(p.spoken).map(spell).filter(Boolean).join(' ');
    if (!letters) return;
    if (labels.length) { labels.push(GAP); owner.push(-1); }
    for (const ch of letters) { labels.push(ch === ' ' ? GAP : VOCAB[ch]); owner.push(ch === ' ' ? -1 : i); }
  });
  if (!labels.length) return null;
  const v = viterbi(logp, T, V, labels);
  if (!v || v.score < MIN_SCORE) return null;
  const sec = dur / T;
  const times = pairs.map(() => null);
  v.spans.forEach((sp, k) => {
    const i = owner[k]; if (i < 0) return;
    const a = sp.a * sec, b = (sp.b + 1) * sec;
    if (!times[i]) times[i] = { start: a, end: b }; else times[i].end = b;
  });
  fillGaps(times, dur);
  // CTC marks a letter where it is recognised, a touch after it starts; shift back one frame.
  let last = 0;
  return pairs.map((p, i) => {
    const start = Math.max(last, times[i].start - sec), end = Math.max(start + 0.04, Math.min(dur, times[i].end + sec));
    last = start + 0.02;
    return { text: p.written, start: +start.toFixed(3), end: +end.toFixed(3) };
  }).map((w, i, all) => ({ ...w, end: i + 1 < all.length ? Math.min(w.end, Math.max(w.start + 0.02, all[i + 1].start)) : w.end }));
}

/** Linear resample with a short average, enough for a model that only hears up to 8 kHz. */
function to16k(samples, rate) {
  const k = rate / RATE, n = Math.floor(samples.length / k), out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * k), b = Math.min(samples.length, Math.max(a + 1, Math.floor((i + 1) * k)));
    let s = 0; for (let j = a; j < b; j++) s += samples[j];
    out[i] = s / (b - a);
  }
  let mean = 0; for (const v of out) mean += v; mean /= n || 1;
  let sd = 0; for (const v of out) sd += (v - mean) ** 2; sd = Math.sqrt(sd / (n || 1)) + 1e-7;
  for (let i = 0; i < n; i++) out[i] = (out[i] - mean) / sd;
  return out;
}

let engine; // undefined: not tried, null: unavailable
async function loadEngine() {
  if (engine !== undefined) return engine;
  try {
    const tf = await import('@huggingface/transformers');
    tf.env.cacheDir = modelsDir();
    log.info('loading the word-timing model (first run downloads ~95 MB, then it is cached)');
    await fetchModel(ALIGN_MODEL, ['onnx/model_quantized.onnx'], { host: tf.env.remoteHost });
    const model = await loadModel(() => tf.AutoModelForCTC.from_pretrained(ALIGN_MODEL, { dtype: 'q8', device: 'cpu' }));
    engine = { tf, model };
    beforeExit(() => model.dispose());
  } catch (e) {
    log.warn(`exact word timing is unavailable (${String(e.message).split('\n')[0].slice(0, 120)}); captions use estimated times`);
    engine = null;
  }
  return engine;
}

/** False once the model has failed to load, so callers know an estimate is worth redoing later. */
export const alignReady = () => engine !== null;

/** Exact word times for one voiced line, or null when it cannot be done here. */
export async function alignWords(pairs, samples, rate) {
  const e = await loadEngine();
  if (!e) return null;
  const audio = to16k(samples, rate);
  const { logits } = await e.model({ input_values: new e.tf.Tensor('float32', audio, [1, audio.length]) });
  const [, T, V] = logits.dims, d = logits.data;
  const logp = new Float32Array(T * V);
  for (let t = 0; t < T; t++) {
    let m = -Infinity; for (let v = 0; v < V; v++) m = Math.max(m, d[t * V + v]);
    let z = 0; for (let v = 0; v < V; v++) z += Math.exp(d[t * V + v] - m);
    const lz = m + Math.log(z); for (let v = 0; v < V; v++) logp[t * V + v] = d[t * V + v] - lz;
  }
  return alignScores(pairs, logp, T, V, samples.length / rate);
}
