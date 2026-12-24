/* Voiceover: local Kokoro by default, ElevenLabs or OpenAI with a key, the OS voice as a last resort.
   Every clip is cleaned up, trimmed and given word timings for subtitles. */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { ffmpeg, ffmpegBuild, hash, mkdirp, exists, log, FlexitError, beforeExit, loadModel, mediaInput, words as splitWords } from '../util.js';
import { fetchModel, modelsDir } from '../models.js';
import { readWav } from './wav.js';
import { redact } from '../redact.js';
import { alignWords, alignReady } from './align.js';

// Provider error bodies can echo part of the key or account details; never print them raw.
const apiError = async (name, res) => new FlexitError(`${name} error ${res.status}: ${redact((await res.text()).slice(0, 200))}`);

export const PROVIDERS = ['kokoro', 'elevenlabs', 'openai', 'system'];
const KOKORO_MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';
/** Kokoro's own grades (hexgrad/Kokoro-82M VOICES.md). Only A to C voices are offered by default. */
export const VOICE_GRADES = { af_heart: 'A', af_bella: 'A-', af_nicole: 'B-', bf_emma: 'B-', af_aoede: 'C+', af_kore: 'C+', af_sarah: 'C+', am_fenrir: 'C+', am_michael: 'C+', am_puck: 'C+', af_alloy: 'C', af_nova: 'C', bf_isabella: 'C', bm_fable: 'C', bm_george: 'C', af_sky: 'C-', bm_lewis: 'D+', af_jessica: 'D', af_river: 'D', am_echo: 'D', am_eric: 'D', am_liam: 'D', am_onyx: 'D', bf_alice: 'D', bf_lily: 'D', bm_daniel: 'D', am_santa: 'D-', am_adam: 'F+' };
export const RECOMMENDED_VOICES = [
  ['af_heart', 'Female, warm American (best)'], ['af_bella', 'Female, bright American'], ['af_nicole', 'Female, soft American'], ['bf_emma', 'Female, British'],
  ['am_michael', 'Male, American'], ['am_fenrir', 'Male, American, deeper'], ['am_puck', 'Male, American, energetic'], ['bm_george', 'Male, British'],
];
const KOKORO_VOICES = ['af_heart', 'af_alloy', 'af_aoede', 'af_bella', 'af_jessica', 'af_kore', 'af_nicole', 'af_nova', 'af_river', 'af_sarah', 'af_sky', 'am_adam', 'am_echo', 'am_eric', 'am_fenrir', 'am_liam', 'am_michael', 'am_onyx', 'am_puck', 'am_santa', 'bf_emma', 'bf_isabella', 'bm_george', 'bm_lewis', 'bf_alice', 'bf_lily', 'bm_daniel', 'bm_fable'];

async function hasKokoro() { try { await import('kokoro-js'); return true; } catch { return false; } }

export async function pickProvider(pref) {
  if (pref && pref !== 'auto') return pref;
  if (await hasKokoro()) return 'kokoro';
  if (process.env.ELEVENLABS_API_KEY) return 'elevenlabs';
  if (process.env.OPENAI_API_KEY) return 'openai';
  return 'system';
}

/** Spoken form of each written word, from the pronunciation map (keeps captions in the written form). */
export function spokenWords(text, pronounce = {}) {
  const map = Object.fromEntries(Object.entries(pronounce).map(([k, v]) => [k.toLowerCase(), v]));
  return splitWords(text).map((w) => {
    const m = w.match(/^([("'“]*)(.*?)([)"'”.,!?:;]*)$/);
    const core = m ? m[2] : w;
    const hit = map[core.toLowerCase()];
    return { written: w, spoken: hit ? `${m[1]}${hit}${m[3]}` : w };
  });
}

const kokoroModels = {};
async function kokoroTTS(text, { voice, speed, quality }, out) {
  const dtype = quality === 'fast' ? 'q8' : 'fp32';
  let kokoro = kokoroModels[dtype];
  if (!kokoro) {
    const { KokoroTTS } = await import('kokoro-js');
    let env;
    try { ({ env } = await import('@huggingface/transformers')); env.cacheDir = modelsDir(); } catch { /* default cache */ }
    log.info(`loading Kokoro voice model, ${dtype === 'fp32' ? 'full quality' : 'fast'} (first run downloads ${dtype === 'fp32' ? '~310' : '~90'} MB, then it is cached)`);
    if (env) await fetchModel(KOKORO_MODEL, [`onnx/model${dtype === 'q8' ? '_quantized' : ''}.onnx`], { host: env.remoteHost });
    kokoro = kokoroModels[dtype] = await loadModel(() => KokoroTTS.from_pretrained(KOKORO_MODEL, { dtype, device: 'cpu' }));
    beforeExit(() => kokoroModels[dtype].model.dispose());
  }
  const v = KOKORO_VOICES.includes(voice) ? voice : 'af_heart';
  const audio = await kokoro.generate(text, { voice: v, speed: speed || 1 });
  await audio.save(out);
}

async function elevenTTS(text, { voice, speed, model }, out) {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) throw new FlexitError('ELEVENLABS_API_KEY is not set.');
  const id = voice || 'JBFqnCBsd6RMkjVDRZzb';
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new FlexitError(`"${id}" is not an ElevenLabs voice id`);
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(id)}/with-timestamps?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'xi-api-key': key, 'content-type': 'application/json' },
    body: JSON.stringify({ text, model_id: model || 'eleven_multilingual_v2', voice_settings: { stability: 0.45, similarity_boost: 0.8, style: 0.25, speed: Math.min(1.2, Math.max(0.7, speed || 1)) } }),
  });
  if (!res.ok) throw await apiError('ElevenLabs', res);
  const j = await res.json();
  const mp3 = out.replace(/\.wav$/, '.mp3');
  fs.writeFileSync(mp3, Buffer.from(j.audio_base64, 'base64'));
  await ffmpeg(['-y', '-i', mp3, out]);
  return j.alignment || null;
}

/** ffmpeg's own resampler when the build has no soxr, which is common on Windows. */
export const resampleTo48k = (build) => (/--enable-libsoxr\b/.test(build) ? 'aresample=48000:resampler=soxr:precision=28' : 'aresample=48000:filter_size=64:phase_shift=10:cutoff=0.97');

async function openaiTTS(text, { voice, speed, model, instructions }, out) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new FlexitError('OPENAI_API_KEY is not set.');
  const body = { model: model || 'gpt-4o-mini-tts', voice: voice || 'ash', input: text, response_format: 'wav', speed: speed || 1 };
  if (instructions) body.instructions = instructions;
  const res = await fetch('https://api.openai.com/v1/audio/speech', { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw await apiError('OpenAI TTS', res);
  fs.writeFileSync(out, Buffer.from(await res.arrayBuffer()));
}

async function systemTTS(text, { speed }, out) {
  // private temp folder: a predictable name in a shared temp dir could be pre-created as a symlink
  const tdir = fs.mkdtempSync(path.join(os.tmpdir(), 'flexit-'));
  const tmp = path.join(tdir, 'line.txt');
  fs.writeFileSync(tmp, text, { mode: 0o600 });
  try { await systemSpeak(tmp, speed, out); } finally { fs.rmSync(tdir, { recursive: true, force: true }); }
}

async function systemSpeak(tmp, speed, out) {
  if (process.platform === 'win32') {
    const rate = Math.max(-10, Math.min(10, Math.round(((Number(speed) || 1) - 1) * 10)));
    // Paths travel as environment variables: PowerShell treats curly quotes as quotes too, so escaping is not enough.
    const ps = `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.Rate = ${rate}; $s.SetOutputToWaveFile($env:FLEXIT_OUT); $s.Speak([IO.File]::ReadAllText($env:FLEXIT_IN)); $s.Dispose()`;
    const r = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8', env: { ...process.env, FLEXIT_OUT: out, FLEXIT_IN: tmp } });
    if (r.status !== 0) throw new FlexitError(`Windows speech failed: ${r.stderr}`);
  } else if (process.platform === 'darwin') {
    const aiff = out.replace(/\.wav$/, '.aiff');
    const r = spawnSync('say', ['-r', String(Math.round(180 * (Number(speed) || 1))), '-o', aiff, '-f', tmp]);
    if (r.status !== 0) throw new FlexitError('macOS `say` failed');
    await ffmpeg(['-y', '-i', aiff, out]);
  } else {
    const bin = ['espeak-ng', 'espeak'].find((b) => spawnSync('which', [b]).status === 0);
    if (!bin) throw new FlexitError('No voice engine found.', 'Install kokoro-js (npm i -g kokoro-js is not enough: reinstall flexit-cli), or set ELEVENLABS_API_KEY / OPENAI_API_KEY, or install espeak-ng.');
    const r = spawnSync(bin, ['-s', String(Math.round(165 * (Number(speed) || 1))), '-w', out, '-f', tmp]);
    if (r.status !== 0) throw new FlexitError(`${bin} failed`);
  }
}

// ---------- word timing ----------
function syllables(w) {
  const s = w.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!s) return 0.5;
  if (/^\d+$/.test(s)) return Math.max(1, s.length * 1.1);
  if (/^[A-Z]{2,5}$/.test(w.replace(/[^A-Za-z]/g, ''))) return s.length * 0.9;
  const groups = s.replace(/e$/, '').match(/[aeiouy]+/g);
  return Math.max(1, groups ? groups.length : 1);
}

/** Speech regions from the clip's energy: [{start, end}] separated by pauses ≥ 90 ms. */
function speechRegions(samples, rate) {
  const hop = Math.round(rate * 0.01);
  const env = [];
  let peak = 0;
  for (let i = 0; i + hop <= samples.length; i += hop) {
    let s = 0; for (let j = i; j < i + hop; j++) s += samples[j] * samples[j];
    const v = Math.sqrt(s / hop); env.push(v); peak = Math.max(peak, v);
  }
  const thr = peak * 0.06;
  const regions = [];
  let cur = null, silent = 0;
  env.forEach((v, k) => {
    const t = k * 0.01;
    if (v > thr) { if (!cur) cur = { start: t, end: t }; cur.end = t + 0.01; silent = 0; }
    else if (cur) { silent++; if (silent >= 9) { regions.push(cur); cur = null; silent = 0; } }
  });
  if (cur) regions.push(cur);
  return regions;
}

/** Estimate per-word timings by aligning punctuation phrases with detected pauses. */
export function estimateWordTimes(pairs, samples, rate) {
  const regions = speechRegions(samples, rate);
  const total = samples.length / rate;
  if (!regions.length) regions.push({ start: 0, end: total });
  // phrases split after punctuation
  const phrases = [[]];
  pairs.forEach((p, i) => { phrases[phrases.length - 1].push(i); if (/[,.!?;:—]$/.test(p.written) && i < pairs.length - 1) phrases.push([]); });
  // merge regions down to phrases count using the biggest gaps
  let spans;
  if (regions.length >= phrases.length && phrases.length > 1) {
    const gaps = regions.slice(1).map((r, i) => ({ i, g: r.start - regions[i].end })).sort((a, b) => b.g - a.g).slice(0, phrases.length - 1).map((x) => x.i).sort((a, b) => a - b);
    spans = []; let s = 0;
    for (const gi of gaps) { spans.push({ start: regions[s].start, end: regions[gi].end }); s = gi + 1; }
    spans.push({ start: regions[s].start, end: regions[regions.length - 1].end });
  } else {
    spans = [{ start: regions[0].start, end: regions[regions.length - 1].end }];
    if (phrases.length > 1) { const all = phrases.flat(); phrases.length = 0; phrases.push(all); }
  }
  // Sanity check: if a phrase would be spoken far faster or slower than the rest, the pause match was wrong.
  if (spans.length > 1) {
    const w = phrases.map((ph) => ph.reduce((a, i) => a + splitWords(pairs[i].spoken).reduce((x, ww) => x + syllables(ww), 0) + 0.35, 0));
    const rate = spans.map((sp, k) => (sp.end - sp.start) / w[k]);
    const avg = (spans[spans.length - 1].end - spans[0].start) / w.reduce((a, b) => a + b, 0);
    if (rate.some((r) => r < avg / 2.2 || r > avg * 2.2)) {
      spans = [{ start: spans[0].start, end: spans[spans.length - 1].end }];
      const all = phrases.flat(); phrases.length = 0; phrases.push(all);
    }
  }
  const out = new Array(pairs.length);
  phrases.forEach((ph, k) => {
    const sp = spans[k];
    const weights = ph.map((i) => splitWords(pairs[i].spoken).reduce((a, w) => a + syllables(w), 0) + 0.35);
    const sum = weights.reduce((a, b) => a + b, 0);
    let t = sp.start;
    ph.forEach((i, j) => { const d = (sp.end - sp.start) * (weights[j] / sum); out[i] = { text: pairs[i].written, start: +t.toFixed(3), end: +(t + d).toFixed(3) }; t += d; });
  });
  return out;
}

function alignFromChars(pairs, alignment, offset) {
  const chars = alignment.characters, st = alignment.character_start_times_seconds, en = alignment.character_end_times_seconds;
  const out = [];
  let ci = 0;
  for (const p of pairs) {
    const target = p.spoken;
    while (ci < chars.length && /\s/.test(chars[ci])) ci++;
    const a = ci;
    ci = Math.min(chars.length, ci + target.length);
    const b = Math.max(a, ci - 1);
    out.push({ text: p.written, start: +Math.max(0, (st[a] ?? 0) - offset).toFixed(3), end: +Math.max(0, (en[b] ?? 0) - offset).toFixed(3) });
  }
  return out;
}

/**
 * Synthesize one line. Returns { file, dur, words:[{text,start,end}] } with times relative to the clip.
 * The clip is resampled to 48 kHz mono, high-passed, gently compressed and trimmed of edge silence.
 * With provider "recording", opts.file is a person's own reading of the line instead of a generated one.
 */
export async function speakLine(text, opts, cacheDir) {
  const provider = opts.provider;
  const pairs = spokenWords(text, opts.pronounce || {});
  const spoken = pairs.map((p) => p.spoken).join(' ');
  const voice = opts.voice || (provider === 'kokoro' ? opts.toneVoice : null);
  const exact = opts.timing !== 'estimate';
  const recorded = provider === 'recording';
  const key = recorded ? hash('rec1', fs.readFileSync(opts.file).toString('base64'), exact ? 'exact' : 'estimate', spoken) : hash('vo5', provider, voice, opts.speed, opts.model, opts.instructions, opts.quality || 'high', exact ? 'exact' : 'estimate', spoken);
  const dir = mkdirp(path.join(cacheDir, 'voice'));
  const final = path.join(dir, `${key}.wav`);
  const meta = path.join(dir, `${key}.json`);
  if (exists(final) && exists(meta)) return { file: final, ...JSON.parse(fs.readFileSync(meta, 'utf8')) };
  // per-process temp names so parallel renders sharing the cache never collide
  const tag = `${process.pid}-${Math.random().toString(36).slice(2, 8)}`;
  const raw = path.join(dir, `${key}.${tag}.raw.wav`);
  const tmpFinal = path.join(dir, `${key}.${tag}.wav`);
  let alignment = null;
  if (provider === 'kokoro') await kokoroTTS(spoken, { voice, speed: opts.speed, quality: opts.quality }, raw);
  else if (provider === 'elevenlabs') alignment = await elevenTTS(spoken, { ...opts, voice }, raw);
  else if (provider === 'openai') await openaiTTS(spoken, { ...opts, voice }, raw);
  else if (provider === 'system') await systemTTS(spoken, opts, raw);
  else if (recorded) { const { args } = await mediaInput(opts.file, 'audio'); await ffmpeg(['-y', ...args, '-map', '0:a:0', '-ac', '1', '-c:a', 'pcm_s16le', raw]); }
  else throw new FlexitError(`Unknown voice provider "${provider}" (${PROVIDERS.join(', ')})`);
  // measure leading silence before trimming so provider alignment can be shifted
  const pre = readWav(raw);
  const lead = (() => { const ch = pre.channels[0]; let pk = 0; for (const v of ch) pk = Math.max(pk, Math.abs(v)); const thr = pk * 0.02; for (let i = 0; i < ch.length; i++) if (Math.abs(ch[i]) > thr) return Math.max(0, i / pre.rate - 0.03); return 0; })();
  await ffmpeg(['-y', '-i', raw, '-af', [
    `atrim=start=${lead.toFixed(3)}`, 'asetpts=PTS-STARTPTS',
    'areverse', 'silenceremove=start_periods=1:start_threshold=-48dB:start_silence=0.05', 'areverse',
    // a room's hum is taken down on recordings (afftdn)
    // clean, broadcast-style but light: high-quality resample, low cut, tame sibilance, gentle levelling
    resampleTo48k(ffmpegBuild()), 'highpass=f=70', ...(recorded ? ['afftdn=nr=10:nf=-45'] : []), 'deesser=i=0.35:m=0.5:f=0.5', 'acompressor=threshold=-24dB:ratio=2:attack=10:release=140:makeup=1.6:knee=4',
  ].join(','), '-ar', '48000', '-ac', '1', '-c:a', 'pcm_s16le', tmpFinal]);
  let clip = readWav(tmpFinal);
  // The provider's own timings if it sends them, else the script aligned to the audio, else an estimate.
  const aligned = !alignment && exact ? await alignWords(pairs, clip.channels[0], clip.rate) : null;
  let wordsT = alignment ? alignFromChars(pairs, alignment, lead) : aligned || estimateWordTimes(pairs, clip.channels[0], clip.rate);
  // breaths and room noise around a recorded line: keep a touch either side of the words themselves
  if (recorded && aligned) {
    const a = Math.max(0, aligned[0].start - 0.08), b = Math.min(clip.duration, aligned[aligned.length - 1].end + 0.18);
    if (a > 0.05 || b < clip.duration - 0.05) {
      const cut = path.join(dir, `${key}.${tag}.cut.wav`);
      await ffmpeg(['-y', '-i', tmpFinal, '-af', `atrim=start=${a.toFixed(3)}:end=${b.toFixed(3)},asetpts=PTS-STARTPTS,afade=t=in:d=0.015,areverse,afade=t=in:d=0.04,areverse`, '-ar', '48000', '-ac', '1', '-c:a', 'pcm_s16le', cut]);
      fs.renameSync(cut, tmpFinal);
      clip = readWav(tmpFinal);
      wordsT = aligned.map((w) => ({ ...w, start: +Math.max(0, w.start - a).toFixed(3), end: +Math.min(b - a, w.end - a).toFixed(3) }));
    }
  }
  const info = { dur: +clip.duration.toFixed(3), words: wordsT, timing: alignment || aligned ? 'exact' : 'estimate', provider, voice };
  // An estimate made because the timing model was missing is not cached, so the next run tries again.
  if (exact && info.timing === 'estimate' && !alignReady()) { fs.renameSync(tmpFinal, final); try { fs.unlinkSync(raw); } catch { /* fine */ } return { file: final, ...info }; }
  fs.renameSync(tmpFinal, final);
  fs.writeFileSync(meta + `.${tag}`, JSON.stringify(info));
  fs.renameSync(meta + `.${tag}`, meta);
  try { fs.unlinkSync(raw); } catch { /* fine */ }
  return { file: final, ...info };
}

/** Phrases a line repeats once pronunciations are applied, e.g. "FlexIt. Now flex it." heard as "flex it ... flex it". */
export function spokenRepeats(text, pronounce = {}) {
  const clean = (list) => list.map((w) => w.toLowerCase().replace(/[^a-z0-9']/g, '')).filter(Boolean);
  const ws = clean(spokenWords(text, pronounce).flatMap((p) => splitWords(p.spoken)));
  // a repeat that is there in writing is the writer's choice ("don't open with X, open with Y")
  const written = clean(splitWords(text)), byChoice = new Set(written.map((w, i) => w + ' ' + written[i + 1]).filter((b, i, all) => all.indexOf(b) !== i));
  const seen = new Map(), out = new Set();
  for (let i = 0; i + 1 < ws.length; i++) {
    const bg = ws[i] + ' ' + ws[i + 1];
    if (seen.has(bg) && i - seen.get(bg) >= 2 && !byChoice.has(bg)) out.add(bg);
    else if (!seen.has(bg)) seen.set(bg, i);
  }
  return [...out];
}

/** Voice every scene that has a `vo` line. Returns { [sceneId]: clip }. */
export async function voiceScenes(tl, cacheDir, pronounce = {}) {
  const v = tl.audio.voice;
  const lines = tl.scenes.filter((s) => s.vo), own = lines.filter((s) => s.voFile);
  const provider = own.length === lines.length && own.length ? 'recording' : await pickProvider(v.provider);
  const opts = { provider, voice: v.voice, speed: v.speed, model: v.model, instructions: v.instructions, toneVoice: v.toneVoice, quality: v.quality, timing: v.timing, pronounce };
  const chosen = v.voice || v.toneVoice;
  if (provider === 'kokoro' && VOICE_GRADES[chosen] && /^[DF]/.test(VOICE_GRADES[chosen])) log.warn(`Kokoro grades "${chosen}" ${VOICE_GRADES[chosen]}; af_heart (A) or af_bella (A-) will sound far better. See \`flexit voices\`.`);
  const out = {};
  log.step(`Voiceover: ${lines.length} line${lines.length === 1 ? '' : 's'} with ${provider === 'recording' ? 'your own recording' : provider}${provider === 'kokoro' ? ` (${v.voice || v.toneVoice})` : v.voice ? ` (${v.voice})` : ''}`);
  for (const s of lines) {
    const rep = spokenRepeats(s.vo, pronounce);
    if (rep.length) log.warn(`scene ${s.id}: the voiceover says "${rep[0]}" twice once pronounced ("${s.vo}"). Reword it.`);
    out[s.id] = await speakLine(s.vo, s.voFile ? { ...opts, provider: 'recording', voice: null, file: path.resolve(tl.base, s.voFile) } : opts, cacheDir);
    if (s.voFile && out[s.id].timing !== 'exact' && opts.timing !== 'estimate') log.warn(`${s.id}: could not match the recording to the words; its captions use estimated times. Check it says exactly "${s.vo}"`);
    log.info(`${s.id}: ${out[s.id].dur.toFixed(2)}s  "${s.vo}"`);
  }
  return { clips: out, provider, voice: v.voice || (provider === 'kokoro' ? v.toneVoice : null) };
}
