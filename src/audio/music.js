/* Original, royalty-free music written to the video's own beat grid.
   Every bar, drop and stop lands on the scene cuts, because the cuts come from the same grid. */
import { SR, TAU, mtof, stereo, addPan, addStereo, Biquad, SVF, Saw, adsr, reverb, softClip, normalizePeak, mixInto } from './dsp.js';
import { rng } from '../util.js';

export const MOODS = {
  uplifting: { scale: 'major', prog: [0, 4, 5, 3], drums: 'house', bass: 'pump8', lead: 'pluck16', pad: 'supersaw', pump: 0.45, riser: true, stop: true, keys: [0, 2, 5, 7, 9] },
  corporate: { scale: 'major', prog: [0, 5, 3, 4], drums: 'pop', bass: 'root', lead: 'pluck8', keysInst: 'epiano', pad: 'soft', pump: 0.22, riser: true, stop: false, keys: [0, 2, 5, 7] },
  chill: { scale: 'major', prog: [1, 4, 0, 5], sevenths: true, drums: 'lofi', bass: 'roots', keysInst: 'epiano', pad: 'sine', swing: 0.58, pump: 0, riser: false, stop: false, vinyl: true, keys: [2, 5, 7, 10] },
  cinematic: { scale: 'minor', prog: [0, 5, 2, 6], drums: 'epic', bass: 'ostinato', pad: 'strings', pump: 0, riser: true, impact: true, stop: true, keys: [9, 2, 4, 0] },
  energetic: { scale: 'minor', prog: [0, 5, 6, 4], drums: 'drive', bass: 'offbeat', lead: 'pluck16', pad: 'supersaw', stabs: true, pump: 0.55, riser: true, stop: true, impact: true, keys: [9, 4, 2, 7] },
  minimal: { scale: 'major', prog: [0, 3, 5, 4], sevenths: true, drums: 'tick', bass: null, keysInst: 'marimba', pad: 'sine', pump: 0, riser: false, stop: false, keys: [0, 5, 7] },
};

const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10] };
const PC = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };

function parseKey(key, mood, r) {
  if (key) {
    const m = String(key).trim().match(/^([A-G][#b]?)\s*(major|minor|maj|min|m)?$/i);
    if (m) {
      const pc = PC[m[1][0].toUpperCase() + (m[1][1] || '')];
      const mode = m[2] ? (/^m(in(or)?)?$/i.test(m[2]) && !/maj/i.test(m[2]) ? 'minor' : 'major') : mood.scale;
      return { pc, scale: mode };
    }
  }
  const pcs = mood.keys;
  return { pc: pcs[Math.floor(r() * pcs.length)], scale: mood.scale };
}

function chordNotes(degree, key, sevenths) {
  const sc = SCALES[key.scale];
  const idx = sevenths ? [0, 2, 4, 6] : [0, 2, 4];
  const notes = idx.map((k) => {
    const d = degree + k;
    return 48 + key.pc + sc[d % 7] + 12 * Math.floor(d / 7);
  });
  // voice-lead into a comfortable register around E4
  return notes.map((n) => { while (n < 55) n += 12; while (n > 71) n -= 12; return n; }).sort((a, b) => a - b);
}

// ---------- instruments (each returns a mono Float32Array) ----------
function kick(vel = 1, tight = false) {
  const n = Math.round(SR * 0.5), out = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const f = 44 + 110 * Math.exp(-t / (tight ? 0.022 : 0.03));
    ph += TAU * f / SR;
    const amp = Math.min(1, t / 0.0015) * Math.exp(-t / (tight ? 0.2 : 0.3));
    out[i] = Math.tanh(1.6 * Math.sin(ph) * amp) * vel;
  }
  // click transient
  for (let i = 0; i < 120; i++) out[i] += Math.sin(i * 0.9) * 0.25 * Math.exp(-i / 25) * vel;
  return out;
}
function clap(r, vel = 1) {
  const n = Math.round(SR * 0.35), out = new Float32Array(n);
  const bp = new Biquad('bp', 1250, 0.9), hp = new Biquad('hp', 600);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let env = 0;
    for (const o of [0, 0.011, 0.022]) if (t >= o) env = Math.max(env, Math.exp(-(t - o) / 0.006));
    env = Math.max(env, t > 0.022 ? 0.55 * Math.exp(-(t - 0.022) / 0.13) : 0);
    out[i] = hp.run(bp.run((r() * 2 - 1) * env)) * 2.2 * vel;
  }
  return out;
}
function snare(r, vel = 1) {
  const n = Math.round(SR * 0.3), out = new Float32Array(n);
  const hp = new Biquad('hp', 900);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    ph += TAU * (185 + 40 * Math.exp(-t / 0.01)) / SR;
    out[i] = (hp.run(r() * 2 - 1) * Math.exp(-t / 0.11) * 0.8 + Math.sin(ph) * Math.exp(-t / 0.05) * 0.6) * vel;
  }
  return out;
}
function hat(r, vel = 1, open = false) {
  const n = Math.round(SR * (open ? 0.4 : 0.09)), out = new Float32Array(n);
  const h1 = new Biquad('hp', 7200, 0.8), h2 = new Biquad('hp', 7200, 0.8), pk = new Biquad('peak', 10000, 1.2, 4);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    out[i] = pk.run(h2.run(h1.run(r() * 2 - 1))) * Math.exp(-t / (open ? 0.17 : 0.028)) * vel;
  }
  return out;
}
function shaker(r, vel = 1) {
  const n = Math.round(SR * 0.09), out = new Float32Array(n);
  const bp = new Biquad('bp', 6500, 1.4);
  for (let i = 0; i < n; i++) { const t = i / SR; out[i] = bp.run(r() * 2 - 1) * Math.min(1, t / 0.008) * Math.exp(-t / 0.03) * vel * 1.6; }
  return out;
}
function tom(vel = 1, f0 = 95) {
  const n = Math.round(SR * 0.9), out = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) { const t = i / SR; ph += TAU * (f0 * (0.65 + 0.35 * Math.exp(-t / 0.08))) / SR; out[i] = Math.tanh(1.4 * Math.sin(ph)) * Math.exp(-t / 0.32) * vel; }
  return out;
}
function tick(r, vel = 1) {
  const n = Math.round(SR * 0.04), out = new Float32Array(n);
  const bp = new Biquad('bp', 3200, 3);
  for (let i = 0; i < n; i++) { const t = i / SR; out[i] = bp.run(r() * 2 - 1) * Math.exp(-t / 0.006) * vel * 3; }
  return out;
}
function bassNote(midi, dur, vel = 1, tone = 'saw') {
  const n = Math.round(SR * (dur + 0.06)), out = new Float32Array(n);
  const f = mtof(midi);
  const s1 = new Saw(f), s2 = new Saw(f * 1.004, 0.3);
  const svf = new SVF(0.15);
  let sub = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    sub += TAU * f / SR;
    const osc = tone === 'sine' ? Math.sin(sub) * 0.9 + Math.sin(sub * 2) * 0.12 : (s1.next() + s2.next()) * 0.4 + Math.sin(sub) * 0.55;
    const cut = tone === 'sine' ? 600 : 220 + 1300 * Math.exp(-t / 0.09);
    out[i] = svf.lowpass(osc, cut) * adsr(t, dur, 0.004, 0.1, 0.8, 0.05) * vel;
  }
  return out;
}
function padNote(midi, dur, r, { voices = 6, detune = 0.16, cutoff = 2000, attack = 0.25, release = 0.6, kind = 'saw' } = {}) {
  const n = Math.round(SR * (dur + release)), L = new Float32Array(n), R = new Float32Array(n);
  const f = mtof(midi);
  if (kind === 'sine') {
    let ph = r() * TAU;
    for (let i = 0; i < n; i++) {
      const t = i / SR; ph += TAU * f / SR;
      const v = (Math.sin(ph) + 0.18 * Math.sin(ph * 2) + 0.06 * Math.sin(ph * 3)) * adsr(t, dur, attack, 0.3, 0.85, release);
      const w = 0.5 + 0.12 * Math.sin(t * 2.1 + midi);
      L[i] = v * w; R[i] = v * (1 - w);
    }
    return [L, R];
  }
  const osc = Array.from({ length: voices }, (_, k) => new Saw(f * Math.pow(2, ((k / (voices - 1)) - 0.5) * 2 * detune / 12), r()));
  const fl = new SVF(0.1), fr = new SVF(0.1);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let l = 0, rr = 0;
    for (let k = 0; k < voices; k++) { const v = osc[k].next(); if (k % 2) l += v; else rr += v; }
    const env = adsr(t, dur, attack, 0.4, 0.8, release);
    const cut = cutoff * (0.85 + 0.15 * Math.sin(t * 0.9 + midi));
    L[i] = fl.lowpass(l / voices * 2, cut) * env;
    R[i] = fr.lowpass(rr / voices * 2, cut) * env;
  }
  return [L, R];
}
function pluckNote(midi, dur, bright = 1, vel = 1) {
  const n = Math.round(SR * (dur + 0.35)), out = new Float32Array(n);
  const f = mtof(midi);
  const s1 = new Saw(f), s2 = new Saw(f * 1.006, 0.5);
  const svf = new SVF(0.25);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const cut = 350 + bright * 4200 * Math.exp(-t / 0.07);
    out[i] = svf.lowpass((s1.next() + s2.next()) * 0.5, cut) * Math.exp(-t / 0.22) * Math.min(1, t / 0.002) * (t > dur ? Math.max(0, 1 - (t - dur) / 0.3) : 1) * vel;
  }
  return out;
}
function epiano(midi, dur, vel = 1) {
  const n = Math.round(SR * (dur + 0.8)), L = new Float32Array(n), R = new Float32Array(n);
  const f = mtof(midi);
  let pc = 0, pm = 0, pt = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    pm += TAU * f / SR; pt += TAU * f * 14 / SR; pc += TAU * f / SR;
    const idx = 1.6 * Math.exp(-t / 0.35) + 0.25;
    const v = Math.sin(pc + idx * Math.sin(pm)) + 0.12 * Math.sin(pt) * Math.exp(-t / 0.015);
    const env = Math.exp(-t / 1.4) * Math.min(1, t / 0.003) * (t > dur ? Math.max(0, 1 - (t - dur) / 0.7) : 1) * vel;
    const trem = 0.5 + 0.18 * Math.sin(t * TAU * 4.2);
    L[i] = v * env * trem; R[i] = v * env * (1 - trem);
  }
  return [L, R];
}
function marimba(midi, vel = 1) {
  const n = Math.round(SR * 0.8), out = new Float32Array(n);
  const f = mtof(midi);
  let p1 = 0, p2 = 0;
  for (let i = 0; i < n; i++) { const t = i / SR; p1 += TAU * f / SR; p2 += TAU * f * 4 / SR; out[i] = (Math.sin(p1) * Math.exp(-t / 0.28) + 0.35 * Math.sin(p2) * Math.exp(-t / 0.04)) * Math.min(1, t / 0.002) * vel; }
  return out;
}
function riser(dur, r) {
  const n = Math.round(SR * dur), L = new Float32Array(n), R = new Float32Array(n);
  const bpL = new Biquad('bp', 400, 2), bpR = new Biquad('bp', 400, 2);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const p = i / n;
    const fc = 300 * Math.pow(22, p);
    if (i % 64 === 0) { bpL.set('bp', fc, 1.6); bpR.set('bp', fc * 1.08, 1.6); }
    ph += TAU * (220 * Math.pow(2, p * 1.5)) / SR;
    const g = Math.pow(p, 2.2);
    L[i] = (bpL.run(r() * 2 - 1) * 1.8 + Math.sin(ph) * 0.12) * g;
    R[i] = (bpR.run(r() * 2 - 1) * 1.8 + Math.sin(ph * 1.003) * 0.12) * g;
  }
  return [L, R];
}
function impact(r, big = true) {
  const n = Math.round(SR * (big ? 2.2 : 1.2)), out = new Float32Array(n);
  const lp = new Biquad('lp', 2400);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    ph += TAU * (32 + 40 * Math.exp(-t / 0.15)) / SR;
    out[i] = Math.tanh(1.3 * Math.sin(ph)) * Math.exp(-t / (big ? 0.7 : 0.4)) * 0.9 + lp.run(r() * 2 - 1) * Math.exp(-t / 0.08) * 0.5;
  }
  return out;
}
function crash(r) {
  const n = Math.round(SR * 2), L = new Float32Array(n), R = new Float32Array(n);
  const hl = new Biquad('hp', 4500), hr = new Biquad('hp', 4700);
  for (let i = 0; i < n; i++) { const t = i / SR; const e = Math.exp(-t / 0.6) * Math.min(1, t / 0.002); L[i] = hl.run(r() * 2 - 1) * e; R[i] = hr.run(r() * 2 - 1) * e; }
  return [L, R];
}

/**
 * Render a full track.
 * opts: { duration, bpm, mood, key, seed, dropAt, outroAt }
 * Returns { bus: [L, R], key: 'A minor', bpm, beats }
 */
export function renderMusic({ duration, bpm, mood: moodName = 'uplifting', key, seed = 7, dropAt = 0, outroAt = null }) {
  const mood = MOODS[moodName] || MOODS.uplifting;
  const r = rng(seed * 9973 + 11);
  const K = parseKey(key, mood, r);
  const beat = 60 / bpm;
  const totalBeats = Math.ceil(duration / beat) + 1;
  const dropB = Math.max(0, Math.round(dropAt / beat));
  const outroB = outroAt != null ? Math.round(outroAt / beat) : totalBeats + 8;
  const swing = mood.swing || 0.5;
  const sw = (b, sub) => { // time of 16th `sub` within beat b, with swing on the off-8th
    const s8 = sub / 2;
    const frac = Number.isInteger(s8) ? s8 * 0.5 : 0.5 * Math.floor(s8) + (swing - 0.5) + 0.25;
    return (b + (sub % 2 === 0 && sub === 2 ? swing : frac)) * beat;
  };
  const at16 = (b, k) => (b + k / 4) * beat + (k === 2 ? (swing - 0.5) * beat : 0);
  void sw;

  const drums = stereo(duration + 3), bass = stereo(duration + 3), music = stereo(duration + 3), fx = stereo(duration + 3), send = stereo(duration + 3);
  const kicks = [];
  const section = (b) => (b >= outroB ? 'outro' : b >= dropB ? 'full' : 'intro');
  const inStop = (b) => mood.stop && b >= outroB - 1 && b < outroB;

  // ---- chords per bar ----
  const bars = Math.ceil(totalBeats / 4);
  for (let bar = 0; bar < bars; bar++) {
    const b0 = bar * 4;
    if (b0 >= outroB) break;
    const deg = mood.prog[bar % mood.prog.length];
    const ch = chordNotes(deg, K, mood.sevenths);
    const endB = Math.min(b0 + 4, outroB - (mood.stop ? 1 : 0));
    const len = Math.max(0.5, endB - b0) * beat;
    // pad
    if (mood.pad) {
      const intro = section(b0) === 'intro';
      const opts = mood.pad === 'strings' ? { cutoff: intro ? 900 : 1500, attack: 0.6, release: 0.9, detune: 0.12 }
        : mood.pad === 'sine' ? { kind: 'sine', attack: 0.4, release: 0.8 }
          : mood.pad === 'soft' ? { cutoff: intro ? 900 : 1400, attack: 0.3, release: 0.6, voices: 4, detune: 0.1 }
            : { cutoff: intro ? 1000 : 2300, attack: 0.18, release: 0.5 };
      for (const nt of ch) {
        const [l, rr] = padNote(nt, len, r, opts);
        const g = (mood.pad === 'sine' ? 0.16 : 0.11) * (intro ? 0.75 : 1);
        addStereo(music, l, rr, b0 * beat, g); addStereo(send, l, rr, b0 * beat, g * 0.6);
      }
      if (mood.pad === 'strings') { const [l, rr] = padNote(ch[0] - 12, len, r, opts); addStereo(music, l, rr, b0 * beat, 0.09); }
    }
    // keys
    if (mood.keysInst === 'epiano') {
      const hits = moodName === 'chill' ? [[0, 3.2]] : [[0, 1.4], [1.5, 0.9], [2.5, 1.4]];
      for (const [o, d] of hits) {
        const b = b0 + o;
        if (b >= outroB - (mood.stop ? 1 : 0)) continue;
        for (const nt of ch) { const [l, rr] = epiano(nt, d * beat, 0.7); addStereo(music, l, rr, b * beat, 0.07); addStereo(send, l, rr, b * beat, 0.04); }
      }
    }
    if (mood.keysInst === 'marimba') {
      const pat = [0, 1, 2, 1.5, 3];
      pat.forEach((o, i) => { const b = b0 + o; if (b >= outroB) return; addPan(music, marimba(ch[i % ch.length] + 12, 0.7), b * beat, i % 2 ? 0.3 : -0.3, 0.16); });
    }
    // bass
    if (mood.bass) {
      const root = 36 + K.pc + SCALES[K.scale][deg % 7] + (deg >= 7 ? 12 : 0);
      const rt = root > 47 ? root - 12 : root;
      const pats = {
        pump8: [[0, 0.45], [0.5, 0.45], [1, 0.45], [1.5, 0.45], [2, 0.45], [2.5, 0.45], [3, 0.45], [3.5, 0.45]],
        root: [[0, 0.9], [1.5, 0.4], [2, 0.9], [3, 0.4], [3.5, 0.4]],
        roots: [[0, 2.4], [2.5, 1.3]],
        ostinato: [[0, 0.3], [0.5, 0.3], [1, 0.3], [1.5, 0.3], [2, 0.3], [2.5, 0.3], [3, 0.3], [3.5, 0.3]],
        offbeat: [[0.5, 0.4], [1.5, 0.4], [2.5, 0.4], [3.5, 0.4]],
      }[mood.bass];
      for (const [o, d] of pats) {
        const b = b0 + o;
        if (section(Math.floor(b)) !== 'full' || inStop(Math.floor(b))) continue;
        const oct = mood.bass === 'ostinato' && (o * 2) % 4 === 3 ? 12 : 0;
        addPan(bass, bassNote(rt + oct, d * beat, 0.9, mood.bass === 'roots' ? 'sine' : 'saw'), b * beat, 0, 0.42);
      }
    }
    // lead arp
    if (mood.lead) {
      const step = mood.lead === 'pluck16' ? 0.25 : 0.5;
      const tones = [...ch, ch[0] + 12, ch[1] + 12];
      const order = [0, 2, 4, 2, 1, 3, 4, 3, 0, 2, 4, 5, 3, 2, 1, 2];
      const gate = [1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 1];
      for (let k = 0; k < 4 / step; k++) {
        const b = b0 + k * step;
        const sec = section(Math.floor(b));
        if (sec === 'outro' || inStop(Math.floor(b))) continue;
        if (step === 0.25 && !gate[k % 16]) continue;
        const bright = sec === 'intro' ? 0.25 : 0.9;
        const nt = tones[order[k % order.length] % tones.length] + 12;
        const sig = pluckNote(nt, step * beat * 0.9, bright, 0.8);
        const pan = (k % 2 ? 0.35 : -0.35);
        addPan(music, sig, at16(b0, k * step * 4), pan, 0.075);
        addPan(send, sig, at16(b0, k * step * 4), pan, 0.06);
      }
    }
    // stabs
    if (mood.stabs) {
      for (const o of [0.5, 1.5, 2.5, 3.5]) {
        const b = b0 + o;
        if (section(Math.floor(b)) !== 'full' || inStop(Math.floor(b))) continue;
        for (const nt of ch) { const [l, rr] = padNote(nt + 12, 0.16 * beat * 2, r, { cutoff: 3200, attack: 0.004, release: 0.12, voices: 4, detune: 0.2 }); addStereo(music, l, rr, b * beat, 0.05); addStereo(send, l, rr, b * beat, 0.05); }
      }
    }
  }

  // ---- drums ----
  for (let b = 0; b < Math.min(totalBeats, outroB); b++) {
    const sec = section(b);
    if (inStop(b)) continue;
    const inBar = b % 4;
    const T = (k) => at16(b, k);
    const full = sec === 'full';
    switch (mood.drums) {
      case 'house':
        if (full) { addPan(drums, kick(0.95), T(0), 0, 0.85); kicks.push(T(0)); }
        if (full && (inBar === 1 || inBar === 3)) { const s = clap(r, 0.9); addPan(drums, s, T(0), 0.05, 0.42); addPan(send, s, T(0), 0, 0.2); }
        addPan(drums, hat(r, full ? 0.9 : 0.5), T(2), 0.25, 0.2);
        if (full) { addPan(drums, shaker(r, 0.6), T(1), -0.3, 0.12); addPan(drums, shaker(r, 0.5), T(3), -0.3, 0.1); }
        if (full && inBar === 3) addPan(drums, hat(r, 0.6, true), T(2), 0.3, 0.12);
        break;
      case 'pop':
        if (full && (inBar === 0 || inBar === 2)) { addPan(drums, kick(0.85, true), T(0), 0, 0.75); kicks.push(T(0)); }
        if (full && (inBar === 1 || inBar === 3)) { const s = clap(r, 0.8); addPan(drums, s, T(0), 0, 0.3); addPan(send, s, T(0), 0, 0.2); }
        for (let k = 0; k < 4; k++) addPan(drums, shaker(r, k % 2 ? 0.9 : 0.5), T(k), -0.25, full ? 0.11 : 0.07);
        break;
      case 'lofi':
        if (full && inBar === 0) { addPan(drums, kick(0.8), T(0), 0, 0.7); kicks.push(T(0)); }
        if (full && inBar === 2) { addPan(drums, kick(0.65), T(2), 0, 0.6); }
        if (full && (inBar === 1 || inBar === 3)) { const s = snare(r, 0.7); addPan(drums, s, T(0), 0.05, 0.32); addPan(send, s, T(0), 0, 0.15); }
        addPan(drums, hat(r, 0.6), T(0), 0.2, 0.12); addPan(drums, hat(r, 0.4), T(2), 0.2, 0.1);
        break;
      case 'epic':
        if (full && inBar === 0) { addPan(drums, tom(1, 70), T(0), 0, 0.8); addPan(send, tom(1, 70), T(0), 0, 0.4); kicks.push(T(0)); }
        if (full && inBar === 2) { addPan(drums, tom(0.8, 95), T(2), -0.2, 0.55); addPan(drums, tom(0.7, 110), T(3), 0.2, 0.45); }
        if (full && inBar === 3) { const s = snare(r, 0.9); addPan(drums, s, T(0), 0, 0.3); addPan(send, s, T(0), 0, 0.35); }
        addPan(drums, tick(r, 0.6), T(0), 0.3, full ? 0.15 : 0.08); addPan(drums, tick(r, 0.4), T(2), -0.3, full ? 0.1 : 0.05);
        break;
      case 'drive':
        if (full) { addPan(drums, kick(1), T(0), 0, 0.9); kicks.push(T(0)); }
        if (full && (inBar === 1 || inBar === 3)) { const s = clap(r, 1); addPan(drums, s, T(0), 0, 0.45); addPan(send, s, T(0), 0, 0.18); }
        for (let k = 0; k < 4; k++) addPan(drums, hat(r, k === 2 ? 1 : 0.55), T(k), 0.25, full ? 0.16 : 0.1);
        if (full) addPan(drums, hat(r, 0.7, true), T(2), -0.25, 0.1);
        break;
      case 'tick':
        addPan(drums, tick(r, inBar === 0 ? 0.8 : 0.5), T(0), 0.2, 0.12);
        break;
    }
  }

  // ---- riser into the drop, impact on it ----
  const dropT = dropB * beat;
  if (dropB > 0 && mood.riser) {
    const len = Math.min(dropT, 4 * beat);
    const [l, rr] = riser(len, r);
    addStereo(fx, l, rr, dropT - len, 0.22);
    if (['house', 'drive', 'pop'].includes(mood.drums)) {
      const steps = Math.round(len / (beat / 4));
      for (let k = 0; k < steps; k++) { const v = 0.25 + 0.75 * (k / steps); addPan(drums, snare(r, v), dropT - len + k * beat / 4, 0, 0.16 * v); }
    }
  }
  if (dropB > 0 && (mood.impact || mood.riser)) {
    addPan(fx, impact(r, !!mood.impact), dropT, 0, mood.impact ? 0.4 : 0.22);
    const [cl, cr] = crash(r); addStereo(fx, cl, cr, dropT, 0.08); addStereo(send, cl, cr, dropT, 0.05);
  }

  // ---- outro: one final hit and a held chord ----
  if (outroAt != null && outroB < totalBeats) {
    const outT = outroB * beat;
    const ch = chordNotes(mood.prog[0], K, mood.sevenths);
    const hold = Math.max(0.5, duration - outT);
    for (const nt of ch) {
      const [l, rr] = padNote(nt, hold * 0.75, r, { cutoff: 1800, attack: 0.02, release: hold * 0.4, kind: mood.pad === 'sine' ? 'sine' : 'saw' });
      addStereo(music, l, rr, outT, 0.12); addStereo(send, l, rr, outT, 0.12);
      if (mood.keysInst === 'epiano') { const [a, b2] = epiano(nt, hold * 0.6, 0.8); addStereo(music, a, b2, outT, 0.08); }
      else addPan(music, pluckNote(nt + 12, 0.3, 0.8, 0.9), outT, 0, 0.08);
    }
    addPan(bass, bassNote(36 + K.pc - (K.pc > 11 ? 12 : 0), Math.min(hold, 1.6), 1, 'sine'), outT, 0, 0.45);
    if (mood.drums !== 'tick') { addPan(drums, mood.drums === 'epic' ? tom(1, 65) : kick(1), outT, 0, 0.8); }
    addPan(fx, impact(r, true), outT, 0, 0.3);
    addPan(send, impact(r, true), outT, 0, 0.15);
  }

  // ---- sidechain pump on bass + music ----
  if (mood.pump > 0 && kicks.length) {
    const pumpG = new Float32Array(bass[0].length).fill(1);
    for (const kt of kicks) {
      const s = Math.round(kt * SR);
      for (let i = 0; i < Math.round(SR * beat); i++) {
        const j = s + i; if (j >= pumpG.length) break;
        const t = i / SR;
        const g = 1 - mood.pump * (t < 0.004 ? t / 0.004 : Math.exp(-(t - 0.004) / (beat * 0.32)));
        pumpG[j] = Math.min(pumpG[j], g);
      }
    }
    for (const bus of [bass, music]) for (const ch of bus) for (let i = 0; i < ch.length; i++) ch[i] *= pumpG[i];
  }

  // ---- vinyl crackle for lofi ----
  if (mood.vinyl) {
    const hp = new Biquad('hp', 1800);
    for (let i = 0; i < music[0].length; i++) { const crack = r() < 0.0006 ? (r() * 2 - 1) * 0.5 : 0; const v = hp.run(crack + (r() * 2 - 1) * 0.006); music[0][i] += v; music[1][i] += v; }
  }

  // ---- master ----
  const wet = reverb(send, { room: mood.drums === 'epic' ? 0.88 : 0.8, damp: 0.3 });
  const out = stereo(duration);
  mixInto(out, drums, 1);
  mixInto(out, bass, 1);
  mixInto(out, music, 1);
  mixInto(out, fx, 1);
  mixInto(out, wet, 0.9);
  // gentle low-end tidy and air
  const eq = [[new Biquad('hp', 28), new Biquad('highshelf', 9000, 0.7, 1.5)], [new Biquad('hp', 28), new Biquad('highshelf', 9000, 0.7, 1.5)]];
  for (let c = 0; c < 2; c++) for (let i = 0; i < out[c].length; i++) out[c][i] = eq[c][1].run(eq[c][0].run(out[c][i]));
  softClip(out, 1.15);
  // fades: 20ms in, last 0.6s out
  const n = out[0].length, fin = Math.round(0.02 * SR), fout = Math.min(Math.round(0.6 * SR), n);
  for (let i = 0; i < fin; i++) { out[0][i] *= i / fin; out[1][i] *= i / fin; }
  for (let i = 0; i < fout; i++) { const g = Math.cos((i / fout) * Math.PI / 2); out[0][n - fout + i] *= g; out[1][n - fout + i] *= g; }
  normalizePeak(out, 0.8);
  const keyName = Object.keys(PC).find((k) => PC[k] === K.pc && k.length <= 2 && !k.includes('b')) + ' ' + K.scale;
  return { bus: out, key: keyName, bpm, kicks };
}
