/*
 * Reusing a video you already have: cut it down to another aspect ratio, add a score that ducks
 * under the speech, or transcribe it on your machine and add subtitles in a social style.
 * Inputs go through mediaInput, so only plain media files are opened (no playlists or scripts).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { loadModel, FlexitError, mediaInput, requireFfmpeg, log } from './util.js';
import { fetchModel, modelsDir } from './models.js';
import { FORMATS } from './timeline.js';
import { renderMusic, MOODS } from './audio/music.js';
import { mixdown } from './audio/mix.js';
import { readingCues, writeSrt, writeVtt, wrapLines } from './captions.js';

const PLATFORM_MAX = { reels: 180, shorts: 180, tiktok: 600, x: 140 };
const IMG = /\.(png|jpe?g|webp)$/i;
const MOOD_BPM = { uplifting: 118, corporate: 104, chill: 88, cinematic: 96, energetic: 132, minimal: 100 };

function outName(video, suffix, out) {
  if (out) return path.resolve(out);
  const p = path.parse(path.resolve(video));
  return path.join(p.dir, `${p.name}-${suffix}.mp4`);
}

function run(args, cwd) {
  const r = spawnSync(requireFfmpeg(), ['-hide_banner', '-loglevel', 'error', ...args], { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new FlexitError(`ffmpeg failed: ${(r.stderr || '').trim().split('\n').slice(-3).join(' ')}`);
}

const ENCODE = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'];

/** 16:9 into 9:16, 1:1 or 4:5. blur fits the whole frame over a blurred copy; crop fills the frame. */
export async function cutdown(video, { to = 'vertical', mode = 'blur', x = 0.5, logo, out } = {}) {
  const F = FORMATS[to];
  if (!F) throw new FlexitError(`Unknown format "${to}"`, `Use one of ${Object.keys(FORMATS).join(', ')}.`);
  if (!['blur', 'crop', 'fit'].includes(mode)) throw new FlexitError('mode is blur, crop or fit');
  const { info, args } = await mediaInput(path.resolve(video), 'video');
  const W = F.w, H = F.h, px = Math.min(1, Math.max(0, Number(x)));
  let graph;
  if (mode === 'crop') graph = `[0:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}:(iw-${W})*${px}:(ih-${H})/2,setsar=1[v]`;
  else if (mode === 'fit') graph = `[0:v]scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1[v]`;
  else graph = `[0:v]split[a][b];[a]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},gblur=sigma=${Math.round(W / 24)},eq=brightness=-0.12:saturation=0.9[bg];[b]scale=${W}:${H}:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1[v]`;
  const inputs = [...args];
  if (logo) {
    const lp = path.resolve(logo);
    if (!IMG.test(lp) || !fs.existsSync(lp)) throw new FlexitError('--logo must be a PNG, JPG or WebP file');
    inputs.push('-protocol_whitelist', 'file', '-f', 'image2', '-i', lp);
    const top = Math.round(H * (to === 'vertical' ? 0.09 : 0.05)), side = Math.round(W * 0.06);
    graph = graph.replace(/\[v\]$/, '[base]') + `;[1:v]scale=${Math.round(W * 0.14)}:-1[lg];[base][lg]overlay=W-w-${side}:${top}[v]`;
  }
  const dest = outName(video, to, out);
  run([...inputs, '-filter_complex', graph, '-map', '[v]', ...(info.hasAudio ? ['-map', '0:a:0', '-c:a', 'aac', '-b:a', '160k'] : ['-an']), ...ENCODE, '-y', dest]);
  if (info.duration > PLATFORM_MAX.reels && to === 'vertical') log.warn(`${info.duration.toFixed(0)}s is over the 3 minute cap for Reels and Shorts (TikTok allows 10)`);
  if (mode !== 'crop' && to === 'vertical') log.info('the whole frame is kept, so text in it shrinks; add subtitles with `flexit captions` so the words stay readable');
  return dest;
}

/** Add an original score under a video's own sound, ducked whenever someone speaks, mixed to -14 LUFS. */
export async function addMusic(video, { mood = 'chill', bpm, key, seed = 7, out } = {}) {
  if (!MOODS[mood]) throw new FlexitError(`Unknown mood "${mood}"`, `Moods: ${Object.keys(MOODS).join(', ')}`);
  const { info, args } = await mediaInput(path.resolve(video), 'video');
  if (!info.duration) throw new FlexitError('Could not read the video length');
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'flexit-music-'));
  try {
    const vo = [];
    if (info.hasAudio) {
      const own = path.join(work, 'own.wav');
      run([...args, '-map', '0:a:0', '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le', '-y', own]);
      vo.push({ file: own, at: 0 });
    }
    const m = renderMusic({ duration: info.duration, bpm: bpm ? +bpm : MOOD_BPM[mood] || 100, mood, key, seed: +seed, outroAt: Math.max(0, info.duration - 3) });
    const mix = await mixdown({ duration: info.duration, music: m.bus, vo, workDir: work });
    const dest = outName(video, 'music', out);
    run([...args, '-i', mix.file, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', '-y', dest]);
    log.info(`score: ${mood}, ${m.key}, ${m.bpm} bpm${vo.length ? ', ducked under the original sound' : ''}`);
    return dest;
  } finally { fs.rmSync(work, { recursive: true, force: true }); }
}

/** Transcribe on this machine with Whisper (word timings). Nothing is uploaded. */
export async function transcribe(video, { model = 'onnx-community/whisper-base_timestamped', language = 'en', kind = 'video' } = {}) {
  if (!/^[\w.-]{1,80}\/[\w.-]{1,120}$/.test(model)) throw new FlexitError(`"${model}" is not a model name`, 'Use a Hugging Face model id like onnx-community/whisper-base_timestamped.');
  if (!/^[a-z]{2,3}$/.test(language)) throw new FlexitError(`"${language}" is not a language code`, 'Use a two-letter code such as en, ar or hi.');
  const { args } = await mediaInput(path.resolve(video), kind);
  const r = spawnSync(requireFfmpeg(), ['-hide_banner', '-loglevel', 'error', ...args, '-map', '0:a:0', '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'], { maxBuffer: 1024 * 1024 * 1024 });
  if (r.status !== 0 || !r.stdout?.length) throw new FlexitError('There is no sound here to transcribe');
  const buf = r.stdout;
  const audio = new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length - (buf.length % 4)));
  let tf;
  try { tf = await import('@huggingface/transformers'); } catch { throw new FlexitError('Transcription needs the local voice engine', 'Install it with `npm install kokoro-js` (it brings the speech models along).'); }
  tf.env.cacheDir = modelsDir();
  log.info(`transcribing ${(audio.length / 16000).toFixed(0)}s on this machine (${model.split('/').pop()})`);
  await fetchModel(model, ['onnx/encoder_model_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx'], { host: tf.env.remoteHost });
  const asr = await loadModel(() => tf.pipeline('automatic-speech-recognition', model, { dtype: 'q8' }));
  let res;
  try { res = await asr(audio, { return_timestamps: 'word', chunk_length_s: 30, stride_length_s: 5, language }); } finally { await asr.dispose(); }
  return (res.chunks || []).map((w) => ({ text: w.text.trim(), start: w.timestamp[0], end: w.timestamp[1] ?? w.timestamp[0] + 0.3 })).filter((w) => w.text);
}

/** The same for a sound file, such as a person reading a script. */
export const transcribeAudio = (file, opts = {}) => transcribe(file, { ...opts, kind: 'audio' });

/** Replace mis-heard words, e.g. {"Flex it": "FlexIt"} (a project's pronounce map, reversed). */
export function fixWords(words, map = {}) {
  const pairs = Object.entries(map).filter(([a, b]) => a && b).flatMap(([heard, real]) => {
    const seq = heard.toLowerCase().split(/\s+/);
    return seq.length > 1 ? [[seq, real], [[seq.join('')], real]] : [[seq, real]];
  });
  const out = [];
  for (let i = 0; i < words.length; i++) {
    let hit = null;
    for (const [seq, real] of pairs) {
      const ok = seq.every((s, k) => words[i + k] && words[i + k].text.toLowerCase().replace(/[^a-z0-9']/g, '') === s.replace(/[^a-z0-9']/g, ''));
      if (ok) { hit = [seq.length, real]; break; }
    }
    if (hit) {
      const last = words[i + hit[0] - 1];
      const tail = last.text.match(/[.,!?;:]+$/)?.[0] || '';
      out.push({ text: hit[1] + tail, start: words[i].start, end: last.end });
      i += hit[0] - 1;
    } else out.push(words[i]);
  }
  return out;
}

const ass = (hex, alpha = 0) => { const h = hex.replace('#', ''); return `&H${alpha.toString(16).padStart(2, '0').toUpperCase()}${h.slice(4, 6)}${h.slice(2, 4)}${h.slice(0, 2)}`.toUpperCase(); };
const assTime = (t) => { const cs = Math.max(0, Math.round(t * 100)); return `${Math.floor(cs / 360000)}:${String(Math.floor(cs / 6000) % 60).padStart(2, '0')}:${String(Math.floor(cs / 100) % 60).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`; };
const assEsc = (s) => String(s).replace(/\\/g, '＼').replace(/[{}]/g, (m) => (m === '{' ? '（' : '）')).replace(/\n/g, ' ');

/** Short social cues (about 28 characters, two lines at most on vertical) for burning in. */
function socialCues(words, maxChars) {
  const cues = [];
  let cur = [];
  const len = (ws) => ws.reduce((a, w) => a + w.text.length + 1, 0);
  const flush = () => { if (cur.length) cues.push({ words: cur, start: cur[0].start, end: cur[cur.length - 1].end }); cur = []; };
  words.forEach((w, i) => {
    if (cur.length && (len(cur) + w.text.length > maxChars || w.start - cur[cur.length - 1].end > 0.8)) flush();
    cur.push(w);
    if (/[.!?]$/.test(w.text) || i === words.length - 1) flush();
  });
  cues.forEach((q, i) => { const nx = cues[i + 1]; q.end = Math.min(nx ? nx.start - 0.02 : q.end + 0.6, Math.max(q.end + 0.15, q.start + 0.7)); });
  return cues;
}

export const BURN_STYLES = ['box', 'clean', 'loud', 'karaoke'];

export function buildAss(words, { W, H, style = 'box', accent = '#FFD400', font = 'Arial' }) {
  font = String(font || 'Arial').replace(/[^\w -]/g, '').slice(0, 40) || 'Arial';
  if (!/^#[0-9a-f]{6}$/i.test(accent || '')) accent = '#FFD400';
  const vertical = H > W;
  const size = Math.round((vertical ? 0.052 : 0.06) * Math.min(W, H) * (vertical ? 1.35 : 1));
  const marginV = Math.round(H * (vertical ? 0.30 : 0.08));
  const st = {
    box: { bold: 1, border: 3, outline: Math.round(size * 0.28), shadow: 0, primary: ass('#FFFFFF'), back: ass('#000000', 0x50), outCol: ass('#000000', 0x50) },
    clean: { bold: 0, border: 1, outline: Math.max(2, Math.round(size * 0.06)), shadow: Math.round(size * 0.05), primary: ass('#FFFFFF'), back: ass('#000000', 0x80), outCol: ass('#000000', 0x30) },
    loud: { bold: 1, border: 1, outline: Math.round(size * 0.12), shadow: 0, primary: ass('#FFFFFF'), back: ass('#000000'), outCol: ass('#000000') },
    karaoke: { bold: 1, border: 1, outline: Math.round(size * 0.1), shadow: 0, primary: ass(accent), secondary: ass('#FFFFFF'), back: ass('#000000'), outCol: ass('#000000') },
  }[style];
  if (!st) throw new FlexitError(`Unknown caption style "${style}"`, `Styles: ${BURN_STYLES.join(', ')}`);
  const head = ['[Script Info]', 'ScriptType: v4.00+', `PlayResX: ${W}`, `PlayResY: ${H}`, 'WrapStyle: 0', 'ScaledBorderAndShadow: yes', '', '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Cap,${font},${style === 'loud' ? Math.round(size * 1.15) : size},${st.primary},${st.secondary || st.primary},${st.outCol},${st.back},${st.bold ? -1 : 0},0,0,0,100,100,0,0,${st.border},${st.outline},${st.shadow},2,${Math.round(W * 0.1)},${Math.round(W * 0.1)},${marginV},1`,
    '', '[Events]', 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text'];
  const cues = socialCues(words, vertical ? 28 : 42);
  const lines = cues.map((q) => {
    let text;
    if (style === 'karaoke') text = q.words.map((w, i) => { const nx = q.words[i + 1]; const d = Math.max(1, Math.round(((nx ? nx.start : w.end) - w.start) * 100)); return `{\\kf${d}}${assEsc(w.text)}`; }).join(' ');
    else {
      const raw = q.words.map((w) => w.text).join(' ');
      text = wrapLines(style === 'loud' ? raw.toUpperCase() : raw, vertical ? 18 : 42).map(assEsc).join('\\N');
    }
    return `Dialogue: 0,${assTime(q.start)},${assTime(q.end)},Cap,,0,0,0,,${text}`;
  });
  return head.concat(lines).join('\n') + '\n';
}

/** Subtitle files (reading style) and, with burn, a copy with social captions burned in. */
export async function captionVideo(video, { style = 'box', burn = true, accent, replace = {}, model, language, font, out } = {}) {
  const src = path.resolve(video);
  const { info, args } = await mediaInput(src, 'video');
  const words = fixWords(await transcribe(src, { model, language }), replace);
  if (!words.length) throw new FlexitError('No speech found to caption');
  const p = path.parse(src);
  const dur = info.duration || words[words.length - 1].end + 1;
  const rc = readingCues({ scenes: [{ id: 'v', voAt: 0 }], duration: dur }, { v: { words } });
  const srt = path.join(p.dir, `${p.name}.srt`), vtt = path.join(p.dir, `${p.name}.vtt`);
  writeSrt(srt, rc); writeVtt(vtt, rc);
  const files = { srt, vtt, words: words.length };
  if (burn) {
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'flexit-cap-'));
    try {
      fs.writeFileSync(path.join(work, 'captions.ass'), buildAss(words, { W: info.width, H: info.height, style, accent, font }));
      const dest = outName(video, 'captions', out);
      // run inside the work folder so the filter only ever sees the plain name "captions.ass"
      run([...args, '-vf', 'ass=captions.ass', ...ENCODE, '-c:a', 'copy', '-y', dest], work);
      files.video = dest;
    } finally { fs.rmSync(work, { recursive: true, force: true }); }
  }
  return files;
}

