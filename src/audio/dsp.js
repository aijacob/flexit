/* Small, dependency-free DSP toolkit used by the music and SFX generators. */
export const SR = 48000;
export const TAU = Math.PI * 2;
export const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

export function stereo(seconds) {
  const n = Math.ceil(seconds * SR);
  return [new Float32Array(n), new Float32Array(n)];
}

/** Add a mono signal into a stereo bus with equal-power pan (-1..1). */
export function addPan(bus, sig, at, pan = 0, g = 1) {
  const off = Math.round(at * SR);
  const a = (pan + 1) * Math.PI / 4;
  const gl = Math.cos(a) * g * Math.SQRT2, gr = Math.sin(a) * g * Math.SQRT2;
  const [L, R] = bus;
  for (let i = 0; i < sig.length; i++) {
    const j = off + i;
    if (j < 0) continue;
    if (j >= L.length) break;
    L[j] += sig[i] * gl; R[j] += sig[i] * gr;
  }
}
export function addStereo(bus, l, r, at, g = 1) {
  const off = Math.round(at * SR);
  for (let i = 0; i < l.length; i++) {
    const j = off + i;
    if (j < 0) continue;
    if (j >= bus[0].length) break;
    bus[0][j] += l[i] * g; bus[1][j] += r[i] * g;
  }
}

export function noiseGen(r) { return () => r() * 2 - 1; }

/** RBJ biquad. type: lp | hp | bp | peak | lowshelf | highshelf */
export class Biquad {
  constructor(type, freq, q = 0.707, gainDb = 0) { this.z1 = 0; this.z2 = 0; this.set(type, freq, q, gainDb); }
  set(type, freq, q = 0.707, gainDb = 0) {
    const w = TAU * Math.min(freq, SR * 0.45) / SR, cw = Math.cos(w), sw = Math.sin(w), al = sw / (2 * q), A = Math.pow(10, gainDb / 40);
    let b0, b1, b2, a0, a1, a2;
    if (type === 'lp') { b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = b0; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; }
    else if (type === 'hp') { b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = b0; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; }
    else if (type === 'bp') { b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; }
    else if (type === 'peak') { b0 = 1 + al * A; b1 = -2 * cw; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * cw; a2 = 1 - al / A; }
    else if (type === 'lowshelf') { const s = 2 * Math.sqrt(A) * al; b0 = A * ((A + 1) - (A - 1) * cw + s); b1 = 2 * A * ((A - 1) - (A + 1) * cw); b2 = A * ((A + 1) - (A - 1) * cw - s); a0 = (A + 1) + (A - 1) * cw + s; a1 = -2 * ((A - 1) + (A + 1) * cw); a2 = (A + 1) + (A - 1) * cw - s; }
    else { const s = 2 * Math.sqrt(A) * al; b0 = A * ((A + 1) + (A - 1) * cw + s); b1 = -2 * A * ((A - 1) + (A + 1) * cw); b2 = A * ((A + 1) + (A - 1) * cw - s); a0 = (A + 1) - (A - 1) * cw + s; a1 = 2 * ((A - 1) - (A + 1) * cw); a2 = (A + 1) - (A - 1) * cw - s; }
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0;
    return this;
  }
  run(x) { const y = this.b0 * x + this.z1; this.z1 = this.b1 * x - this.a1 * y + this.z2; this.z2 = this.b2 * x - this.a2 * y; return y; }
}

/** Chamberlin-style state-variable lowpass with per-sample cutoff (stable for cutoff < SR/6). */
export class SVF {
  constructor(res = 0.2) { this.lp = 0; this.bp = 0; this.q = 1 - Math.min(0.95, res); }
  lowpass(x, fc) {
    const f = 2 * Math.sin(Math.PI * Math.min(fc, SR / 6.5) / SR);
    // two passes (oversampled) for stability
    for (let k = 0; k < 2; k++) {
      this.lp += f * this.bp;
      const hp = x - this.lp - this.q * 2 * this.bp;
      this.bp += f * hp;
    }
    return this.lp;
  }
}

/** Band-limited saw via PolyBLEP. */
export function polyblep(t, dt) {
  if (t < dt) { t /= dt; return t + t - t * t - 1; }
  if (t > 1 - dt) { t = (t - 1) / dt; return t * t + t + t + 1; }
  return 0;
}
export class Saw {
  constructor(freq, phase = 0) { this.p = phase; this.dt = freq / SR; }
  next() { const v = 2 * this.p - 1 - polyblep(this.p, this.dt); this.p += this.dt; if (this.p >= 1) this.p -= 1; return v; }
}

export function adsr(t, dur, a, d, s, r) {
  const level = (x) => (x < a ? x / a : x < a + d ? 1 - (1 - s) * ((x - a) / d) : s);
  if (t < 0) return 0;
  if (t <= dur) return level(t);
  const rt = t - dur;
  if (rt >= r) return 0;
  return level(dur) * Math.pow(1 - rt / r, 2);
}

/** Freeverb-style stereo reverb, processed in place on a send bus, returns wet buffers. */
export function reverb([inL, inR], { room = 0.82, damp = 0.25, width = 1 } = {}) {
  const scale = SR / 44100;
  const combT = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617].map((x) => Math.round(x * scale));
  const apT = [556, 441, 341, 225].map((x) => Math.round(x * scale));
  const spread = Math.round(23 * scale);
  const mk = (off) => ({
    combs: combT.map((n) => ({ buf: new Float32Array(n + off), i: 0, store: 0 })),
    aps: apT.map((n) => ({ buf: new Float32Array(n + off), i: 0 })),
  });
  const chans = [mk(0), mk(spread)];
  const outL = new Float32Array(inL.length), outR = new Float32Array(inL.length);
  const fb = room, d1 = damp, d2 = 1 - damp;
  for (let s = 0; s < inL.length; s++) {
    const x = (inL[s] + inR[s]) * 0.015;
    for (let c = 0; c < 2; c++) {
      const ch = chans[c];
      let out = 0;
      for (const cb of ch.combs) {
        const y = cb.buf[cb.i];
        cb.store = y * d2 + cb.store * d1;
        cb.buf[cb.i] = x + cb.store * fb;
        if (++cb.i >= cb.buf.length) cb.i = 0;
        out += y;
      }
      for (const ap of ch.aps) {
        const b = ap.buf[ap.i];
        const y = -out + b;
        ap.buf[ap.i] = out + b * 0.5;
        if (++ap.i >= ap.buf.length) ap.i = 0;
        out = y;
      }
      if (c === 0) outL[s] = out; else outR[s] = out;
    }
  }
  const w1 = width / 2 + 0.5, w2 = (1 - width) / 2;
  for (let s = 0; s < outL.length; s++) { const l = outL[s], r = outR[s]; outL[s] = l * w1 + r * w2; outR[s] = r * w1 + l * w2; }
  return [outL, outR];
}

export function softClip(bus, drive = 1) {
  for (const ch of bus) for (let i = 0; i < ch.length; i++) ch[i] = Math.tanh(ch[i] * drive) / Math.tanh(drive);
}

export function normalizePeak(bus, target = 0.89) {
  let m = 0;
  for (const ch of bus) for (let i = 0; i < ch.length; i++) m = Math.max(m, Math.abs(ch[i]));
  if (m > 0) { const g = target / m; for (const ch of bus) for (let i = 0; i < ch.length; i++) ch[i] *= g; }
  return m;
}

export function mixInto(dst, src, g = 1) {
  for (let c = 0; c < 2; c++) for (let i = 0; i < Math.min(dst[c].length, src[c].length); i++) dst[c][i] += src[c][i] * g;
}
