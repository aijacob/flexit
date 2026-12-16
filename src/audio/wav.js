import fs from 'node:fs';

/** Read a PCM (8/16/24/32-bit) or float WAV into Float32Array channels. */
export function readWav(file) {
  const b = fs.readFileSync(file);
  if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WAVE') throw new Error(`${file} is not a WAV file`);
  let off = 12, fmt = null, data = null;
  while (off + 8 <= b.length) {
    const id = b.toString('ascii', off, off + 4);
    let size = b.readUInt32LE(off + 4);
    if (id === 'data' && (size === 0 || size === 0xffffffff || off + 8 + size > b.length)) size = b.length - off - 8;
    if (id === 'fmt ') { fmt = { format: b.readUInt16LE(off + 8), channels: b.readUInt16LE(off + 10), rate: b.readUInt32LE(off + 12), bits: b.readUInt16LE(off + 22) }; if (fmt.format === 0xfffe && size >= 40) fmt.format = b.readUInt16LE(off + 8 + 24); }
    if (id === 'data') { data = b.subarray(off + 8, off + 8 + size); break; }
    off += 8 + size + (size & 1);
  }
  if (!fmt || !data) throw new Error(`${file}: missing fmt or data chunk`);
  const { channels, bits } = fmt;
  const isFloat = fmt.format === 3;
  const bps = bits / 8;
  const n = Math.floor(data.length / (bps * channels));
  const ch = Array.from({ length: channels }, () => new Float32Array(n));
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < channels; c++) {
      const p = (i * channels + c) * bps;
      let v;
      if (isFloat) v = data.readFloatLE(p);
      else if (bits === 16) v = data.readInt16LE(p) / 32768;
      else if (bits === 24) v = data.readIntLE(p, 3) / 8388608;
      else if (bits === 32) v = data.readInt32LE(p) / 2147483648;
      else v = (data[p] - 128) / 128;
      ch[c][i] = v;
    }
  }
  return { rate: fmt.rate, channels: ch, duration: n / fmt.rate };
}

/** Write channels as 32-bit float WAV (keeps headroom for later loudness normalisation). */
export function writeWav(file, channels, rate = 48000, { float = true } = {}) {
  const nc = channels.length, n = channels[0].length;
  const bps = float ? 4 : 2;
  const buf = Buffer.alloc(44 + n * nc * bps);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * nc * bps, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(float ? 3 : 1, 20); buf.writeUInt16LE(nc, 22);
  buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * nc * bps, 28); buf.writeUInt16LE(nc * bps, 32); buf.writeUInt16LE(bps * 8, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * nc * bps, 40);
  let p = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < nc; c++) {
    const v = channels[c][i];
    if (float) { buf.writeFloatLE(Number.isFinite(v) ? v : 0, p); p += 4; }
    else { buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v * 32767))), p); p += 2; }
  }
  fs.writeFileSync(file, buf);
}

export function wavDuration(file) {
  const fd = fs.openSync(file, 'r');
  const head = Buffer.alloc(4096);
  fs.readSync(fd, head, 0, 4096, 0);
  const size = fs.fstatSync(fd).size;
  fs.closeSync(fd);
  let off = 12, fmt;
  while (off + 8 <= head.length) {
    const id = head.toString('ascii', off, off + 4);
    const sz = head.readUInt32LE(off + 4);
    if (id === 'fmt ') fmt = { channels: head.readUInt16LE(off + 10), rate: head.readUInt32LE(off + 12), bits: head.readUInt16LE(off + 22) };
    if (id === 'data') return (size - off - 8) / (fmt.rate * fmt.channels * (fmt.bits / 8));
    off += 8 + sz + (sz & 1);
  }
  return 0;
}

export function rms(arr, from = 0, to = arr.length) {
  let s = 0; for (let i = from; i < to; i++) s += arr[i] * arr[i];
  return Math.sqrt(s / Math.max(1, to - from));
}
export function peak(arr) { let m = 0; for (let i = 0; i < arr.length; i++) { const a = Math.abs(arr[i]); if (a > m) m = a; } return m; }
export const db = (g) => 20 * Math.log10(Math.max(1e-9, g));
export const gain = (d) => Math.pow(10, d / 20);
