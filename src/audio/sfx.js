/* Sound effects generated from the runtime's event list. Tonal ones are tuned to the track's key. */
import { SR, TAU, stereo, addPan, addStereo, Biquad } from './dsp.js';
import { rng } from '../util.js';

function whoosh(dur, r, up = true) {
  const n = Math.round(SR * (dur + 0.15)), L = new Float32Array(n), R = new Float32Array(n);
  const bl = new Biquad('bp', 500, 1.1), br = new Biquad('bp', 500, 1.1);
  for (let i = 0; i < n; i++) {
    const p = Math.min(1, i / (dur * SR));
    const shape = Math.sin(Math.PI * Math.min(1, p)) ** 1.6;
    const fc = up ? 300 * Math.pow(14, p) : 4000 * Math.pow(1 / 10, p);
    if (i % 48 === 0) { bl.set('bp', fc, 1.1); br.set('bp', fc * 1.1, 1.1); }
    const pan = p * 2 - 1;
    const x = (r() * 2 - 1) * shape;
    L[i] = bl.run(x) * (1 - pan * 0.6) * 1.6;
    R[i] = br.run(x) * (1 + pan * 0.6) * 1.6;
  }
  return [L, R];
}
function click(r, vel = 1) {
  const n = Math.round(SR * 0.05), out = new Float32Array(n);
  const bp = new Biquad('bp', 2600, 2.5);
  for (let i = 0; i < n; i++) { const t = i / SR; out[i] = (bp.run(r() * 2 - 1) * Math.exp(-t / 0.004) * 2.2 + Math.sin(TAU * 1700 * t) * Math.exp(-t / 0.008) * 0.4) * vel; }
  return out;
}
function keyTap(r, vel = 1) {
  const n = Math.round(SR * 0.06), out = new Float32Array(n);
  const bp = new Biquad('bp', 1800 + r() * 900, 1.8);
  for (let i = 0; i < n; i++) { const t = i / SR; out[i] = (bp.run(r() * 2 - 1) * Math.exp(-t / 0.005) * 1.8 + Math.sin(TAU * 140 * t) * Math.exp(-t / 0.01) * 0.25) * vel; }
  return out;
}
function enter(r) {
  const n = Math.round(SR * 0.12), out = new Float32Array(n);
  const lp = new Biquad('lp', 1400, 1);
  for (let i = 0; i < n; i++) { const t = i / SR; out[i] = (lp.run(r() * 2 - 1) * Math.exp(-t / 0.012) * 1.4 + Math.sin(TAU * 95 * t) * Math.exp(-t / 0.03) * 0.6); }
  return out;
}
function pop(freq, vel = 1) {
  const n = Math.round(SR * 0.18), out = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) { const t = i / SR; ph += TAU * freq * (1 + 0.5 * Math.exp(-t / 0.012)) / SR; out[i] = Math.sin(ph) * Math.exp(-t / 0.05) * Math.min(1, t / 0.001) * vel; }
  return out;
}
function hit(r, freq, soft = false) {
  const n = Math.round(SR * 0.6), L = new Float32Array(n), R = new Float32Array(n);
  let p1 = 0, p2 = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    p1 += TAU * freq / SR; p2 += TAU * freq * 2.01 / SR;
    const v = (Math.sin(p1) + 0.4 * Math.sin(p2)) * Math.exp(-t / (soft ? 0.12 : 0.22)) * Math.min(1, t / 0.002);
    const nz = (r() * 2 - 1) * Math.exp(-t / 0.01) * 0.3;
    L[i] = (v + nz) * (soft ? 0.5 : 0.8); R[i] = (v * 0.96 + nz) * (soft ? 0.5 : 0.8);
  }
  return [L, R];
}
function flashFx(r) {
  const n = Math.round(SR * 0.35), L = new Float32Array(n), R = new Float32Array(n);
  const hp = new Biquad('hp', 2500), hp2 = new Biquad('hp', 2600);
  for (let i = 0; i < n; i++) { const t = i / SR; const e = Math.exp(-t / 0.07); L[i] = hp.run(r() * 2 - 1) * e * 1.2; R[i] = hp2.run(r() * 2 - 1) * e * 1.2; }
  return [L, R];
}

/** Digital glitch: short bit-crushed bursts with a pitch stutter. */
function glitchFx(r) {
  const n = Math.round(SR * 0.3), L = new Float32Array(n), R = new Float32Array(n);
  let hold = 0, v = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR, seg = Math.floor(t / 0.045), on = seg % 3 !== 2;
    if (i % 24 === 0) hold = (r() * 2 - 1) * 0.8 + Math.sign(Math.sin(2 * Math.PI * (180 + seg * 90) * t)) * 0.5;
    v = on ? Math.round(hold * 6) / 6 : 0;
    const e = Math.exp(-t / 0.14);
    L[i] = v * e * 0.55; R[i] = (seg % 2 ? v : -v) * e * 0.55;
  }
  return [L, R];
}

const NOTE = (pc, oct) => 440 * Math.pow(2, (pc + 12 * oct - 57) / 12);
const PCS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11, 'C#': 1, 'D#': 3, 'F#': 6, 'G#': 8, 'A#': 10 };

/** Render all SFX events into one stereo stem. */
export function renderSfx(events, duration, { key = 'C major', seed = 3 } = {}) {
  const bus = stereo(duration);
  const r = rng(seed * 131 + 5);
  const root = PCS[key.split(' ')[0]] ?? 0;
  const minor = /minor/.test(key);
  const triad = [0, minor ? 3 : 4, 7, 12];
  let popIdx = 0;
  let lastType = -1;
  for (const e of events) {
    if (e.t < 0 || e.t > duration) continue;
    switch (e.type) {
      case 'whoosh': { const [l, rr] = whoosh(Math.max(0.25, e.dur || 0.4), r, e.kind !== 'fade'); addStereo(bus, l, rr, e.t, e.kind === 'fade' ? 0.18 : 0.3); break; }
      case 'zoom': { const [l, rr] = whoosh(0.6, r, true); addStereo(bus, l, rr, e.t, 0.16); break; }
      case 'flash': { const [l, rr] = flashFx(r); addStereo(bus, l, rr, e.t, 0.35); break; }
      case 'glitch': { const [l, rr] = glitchFx(r); addStereo(bus, l, rr, e.t, 0.3); break; }
      case 'type': { if (e.t - lastType < 0.045) break; lastType = e.t; addPan(bus, keyTap(r, 0.5 + r() * 0.3), e.t, (r() - 0.5) * 0.3, 0.32); break; }
      case 'enter': addPan(bus, enter(r), e.t, 0, 0.5); break;
      case 'click': addPan(bus, click(r, 1), e.t, 0.1, 0.55); break;
      case 'pop': { const f = NOTE(root + triad[popIdx++ % triad.length], 1); addPan(bus, pop(f, 1), e.t, (popIdx % 2 ? -0.2 : 0.2), 0.32); break; }
      case 'text': break;
      case 'count': {
        const steps = Math.max(4, Math.round((e.dur || 1) / 0.05));
        for (let k = 0; k < steps; k++) { const t = e.t + (e.dur || 1) * Math.pow(k / steps, 0.55); addPan(bus, click(r, 0.35), t, 0, 0.25); }
        break;
      }
      case 'hit': { const [l, rr] = hit(r, NOTE(root, 1), !!e.soft); addStereo(bus, l, rr, e.t, e.soft ? 0.25 : 0.4); break; }
      case 'impact': { const [l, rr] = hit(r, NOTE(root, 0), false); addStereo(bus, l, rr, e.t, 0.35); break; }
      default: break;
    }
  }
  return bus;
}
