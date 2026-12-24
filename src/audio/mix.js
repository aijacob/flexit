/* Final mix: voice on top, music ducked under every line, SFX tucked in, then loudness to platform spec. */
import path from 'node:path';
import fs from 'node:fs';
import { readWav, writeWav, rms, db, gain } from './wav.js';
import { SR, stereo, Biquad } from './dsp.js';
import { ffmpeg, log, mediaInput } from '../util.js';

function fitLen(ch, n) { if (ch.length === n) return ch; const o = new Float32Array(n); o.set(ch.subarray(0, Math.min(n, ch.length))); return o; }

function busRms(bus) { return Math.max(1e-9, (rms(bus[0]) + rms(bus[1])) / 2); }

/** Load an external music file, loop or trim it to length, fade the tail. */
export async function loadMusicFile(file, duration, workDir, offset = 0) {
  const out = path.join(workDir, 'music-file.wav');
  const { args: input } = await mediaInput(file, 'audio');
  await ffmpeg(['-y', '-ss', String(offset), '-stream_loop', '-1', ...input, '-t', String(duration), '-af', `afade=t=out:st=${Math.max(0, duration - 1.2)}:d=1.2`, '-ar', String(SR), '-ac', '2', out]);
  const w = readWav(out);
  return w.channels.length === 1 ? [w.channels[0], w.channels[0]] : w.channels;
}

/**
 * Mix stems. vo: [{ file, at }] clips placed in seconds.
 * Returns path of the loudness-normalised 48 kHz stereo WAV and measured stats.
 */
export async function mixdown({ duration, music, sfx, vo = [], workDir, lufs = -14, duckDb = -11 }) {
  const n = Math.ceil(duration * SR);
  const out = stereo(duration);
  // --- voice stem ---
  const voice = new Float32Array(n);
  for (const c of vo) {
    const w = readWav(c.file);
    const s = w.channels[0];
    const off = Math.round(c.at * SR);
    for (let i = 0; i < s.length && off + i < n; i++) if (off + i >= 0) voice[off + i] += s[i];
  }
  const hasVo = vo.length > 0;
  // --- duck envelope from voice energy (look-ahead so the dip lands before the first word) ---
  const duck = new Float32Array(n).fill(1);
  if (hasVo) {
    const win = Math.round(0.02 * SR);
    const look = Math.round(0.12 * SR);
    const tgt = gain(duckDb);
    let g = 1;
    const att = Math.exp(-1 / (0.08 * SR)), rel = Math.exp(-1 / (0.45 * SR));
    const env = new Float32Array(n);
    let acc = 0;
    for (let i = 0; i < n; i++) { acc += voice[i] * voice[i]; if (i >= win) acc -= voice[i - win] * voice[i - win]; env[i] = Math.sqrt(Math.max(0, acc) / win); }
    let pk = 0; for (const v of env) pk = Math.max(pk, v);
    const thr = pk * 0.05;
    // hold the dip through short gaps between words
    const hold = Math.round(0.35 * SR);
    let lastOn = -1e9;
    for (let i = 0; i < n; i++) {
      const j = Math.min(n - 1, i + look);
      if (env[j] > thr) lastOn = i;
      const want = i - lastOn < hold ? tgt : 1;
      g = want < g ? want + (g - want) * att : want + (g - want) * rel;
      duck[i] = g;
    }
  }
  // --- levels: voice ~ -17 dBFS RMS, music ~ -21, sfx relative ---
  if (music) {
    const m = [fitLen(music[0], n), fitLen(music[1], n)];
    const mg = gain(-21) / busRms(m) * (hasVo ? 1 : gain(2));
    // carve a little room for the voice in the music's presence band
    const eqL = new Biquad('peak', 2800, 0.9, hasVo ? -3 : 0), eqR = new Biquad('peak', 2800, 0.9, hasVo ? -3 : 0);
    for (let i = 0; i < n; i++) { out[0][i] += eqL.run(m[0][i]) * mg * duck[i]; out[1][i] += eqR.run(m[1][i]) * mg * duck[i]; }
  }
  if (sfx) {
    const s = [fitLen(sfx[0], n), fitLen(sfx[1], n)];
    let pk = 0; for (const ch of s) for (const v of ch) pk = Math.max(pk, Math.abs(v));
    const sg = pk > 0 ? gain(-13) / pk : 0;
    for (let i = 0; i < n; i++) { const d = 0.55 + 0.45 * duck[i]; out[0][i] += s[0][i] * sg * d; out[1][i] += s[1][i] * sg * d; }
  }
  if (hasVo) {
    let sq = 0, cnt = 0;
    for (let i = 0; i < n; i++) if (Math.abs(voice[i]) > 1e-4) { sq += voice[i] * voice[i]; cnt++; }
    const vr = Math.sqrt(sq / Math.max(1, cnt));
    const vg = gain(-17) / Math.max(1e-6, vr);
    for (let i = 0; i < n; i++) { out[0][i] += voice[i] * vg; out[1][i] += voice[i] * vg; }
  }
  const pre = path.join(workDir, 'mix-pre.wav');
  writeWav(pre, out, SR);
  // --- two-pass EBU R128 loudness normalisation, then a limiter that only catches the odd peak AAC would push over ---
  const target = `I=${lufs}:TP=-1.5:LRA=11`;
  const meas = await ffmpeg(['-i', pre, '-af', `aformat=channel_layouts=stereo,loudnorm=${target}:print_format=json`, '-f', 'null', '-']);
  const j = JSON.parse(meas.slice(meas.lastIndexOf('{'), meas.lastIndexOf('}') + 1));
  const final = path.join(workDir, 'mix.wav');
  // the layout is stated because ffmpeg 6.0, the build npm installs on a Mac, stops here without it
  await ffmpeg(['-y', '-i', pre, '-af', `aformat=channel_layouts=stereo,loudnorm=${target}:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true,alimiter=limit=0.8:attack=5:release=50:level=false,aresample=${SR},aformat=sample_fmts=s16:sample_rates=${SR}:channel_layouts=stereo`, '-ar', String(SR), '-ac', '2', '-c:a', 'pcm_s16le', final]);
  log.info(`mix: input ${(+j.input_i).toFixed(1)} LUFS → target ${lufs} LUFS${hasVo ? `, music ducked ${duckDb} dB under voice` : ''}`);
  try { fs.unlinkSync(pre); } catch { /* keep going */ }
  return { file: final };
}

export { db };
