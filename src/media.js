import fs from 'node:fs';

/** Read pixel dimensions from PNG, JPEG, WebP, GIF or SVG headers. */
export function imageSize(file) {
  const b = fs.readFileSync(file);
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b.length > 10 && b.toString('ascii', 0, 3) === 'GIF') return { w: b.readUInt16LE(6), h: b.readUInt16LE(8) };
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
      i += 2 + b.readUInt16BE(i + 2);
    }
  }
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    const t = b.toString('ascii', 12, 16);
    if (t === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
    if (t === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
    if (t === 'VP8L') { const n = b.readUInt32LE(21); return { w: (n & 0x3fff) + 1, h: ((n >> 14) & 0x3fff) + 1 }; }
  }
  const s = b.toString('utf8', 0, Math.min(b.length, 4000));
  if (/<svg/i.test(s)) {
    const vb = s.match(/viewBox=["']\s*[-\d.]+[ ,]+[-\d.]+[ ,]+([\d.]+)[ ,]+([\d.]+)/i);
    const w = s.match(/\swidth=["']([\d.]+)/i), h = s.match(/\sheight=["']([\d.]+)/i);
    if (w && h) return { w: +w[1], h: +h[1] };
    if (vb) return { w: +vb[1], h: +vb[2] };
    return { w: 512, h: 512 };
  }
  return null;
}

// ---------- ANSI → styled spans ----------
const BASE16 = ['#3B3A45', '#FF6B6B', '#8BE38B', '#FFD166', '#6CB6FF', '#D29BFF', '#5CE1E6', '#E7E5EE',
  '#6E6C7A', '#FF8A8A', '#A8F0A8', '#FFE08A', '#9CCBFF', '#E2BCFF', '#8DF0F2', '#FFFFFF'];
function c256(n) {
  if (n < 16) return BASE16[n];
  if (n >= 232) { const v = 8 + (n - 232) * 10; return `rgb(${v},${v},${v})`; }
  n -= 16;
  const r = Math.floor(n / 36), g = Math.floor((n % 36) / 6), bl = n % 6;
  const k = (x) => (x ? x * 40 + 55 : 0);
  return `rgb(${k(r)},${k(g)},${k(bl)})`;
}

/** Turn raw terminal output into lines of styled spans. Handles SGR colors, \r overwrites and cursor-up spinners roughly. */
export function ansiToLines(text) {
  const lines = [[]];
  let st = {};
  let col = 0;
  const cur = () => lines[lines.length - 1];
  const push = (t) => {
    if (!t) return;
    const line = cur();
    // overwrite semantics after \r: drop characters from col onward
    if (col < lineLen(line)) truncate(line, col);
    const last = line[line.length - 1];
    if (last && sameStyle(last, st)) last.text += t; else line.push({ text: t, ...st });
    col += t.length;
  };
  const re = /\x1b\[([0-9;?]*)([A-Za-z])|\x1b\][^\x07]*(?:\x07|\x1b\\)|(\r\n|\n|\r)|([^\x1b\r\n]+)/g;
  let m;
  while ((m = re.exec(text))) {
    if (m[4]) push(m[4].replace(/\t/g, '  '));
    else if (m[3]) { if (m[3] === '\r') col = 0; else { lines.push([]); col = 0; } }
    else if (m[2] === 'm') st = sgr(m[1], st);
    else if (m[2] === 'K') truncate(cur(), col);
    else if (m[2] === 'A') { const n = +m[1] || 1; for (let i = 0; i < n && lines.length > 1; i++) lines.pop(); col = 0; }
    else if (m[2] === 'G') col = Math.max(0, (+m[1] || 1) - 1);
  }
  while (lines.length > 1 && lineLen(lines[lines.length - 1]) === 0) lines.pop();
  return lines.map((spans) => spans.filter((s) => s.text.length));
}
function lineLen(line) { return line.reduce((a, s) => a + s.text.length, 0); }
function truncate(line, col) {
  let n = 0;
  for (let i = 0; i < line.length; i++) {
    if (n + line[i].text.length > col) { line[i].text = line[i].text.slice(0, col - n); line.length = i + 1; return; }
    n += line[i].text.length;
  }
}
function sameStyle(a, b) { return a.fg === b.fg && a.bg === b.bg && !!a.bold === !!b.bold && !!a.dim === !!b.dim && !!a.italic === !!b.italic && !!a.underline === !!b.underline; }
function sgr(params, st) {
  const p = (params || '0').split(';').map((x) => +x || 0);
  const s = { ...st };
  for (let i = 0; i < p.length; i++) {
    const n = p[i];
    if (n === 0) { for (const k of Object.keys(s)) delete s[k]; }
    else if (n === 1) s.bold = true; else if (n === 2) s.dim = true; else if (n === 3) s.italic = true; else if (n === 4) s.underline = true;
    else if (n === 22) { delete s.bold; delete s.dim; } else if (n === 23) delete s.italic; else if (n === 24) delete s.underline;
    else if (n >= 30 && n <= 37) s.fg = BASE16[n - 30]; else if (n >= 90 && n <= 97) s.fg = BASE16[n - 82];
    else if (n >= 40 && n <= 47) s.bg = BASE16[n - 40]; else if (n >= 100 && n <= 107) s.bg = BASE16[n - 92];
    else if (n === 39) delete s.fg; else if (n === 49) delete s.bg;
    else if ((n === 38 || n === 48) && p[i + 1] === 5) { s[n === 38 ? 'fg' : 'bg'] = c256(p[i + 2]); i += 2; }
    else if ((n === 38 || n === 48) && p[i + 1] === 2) { s[n === 38 ? 'fg' : 'bg'] = `rgb(${p[i + 2]},${p[i + 3]},${p[i + 4]})`; i += 4; }
  }
  return s;
}

/** Convert a recorded cast ({ events: [[t, text], ...] }) into timed lines. */
export function castToLines(cast, maxLines = 400) {
  const events = cast.events || [];
  let acc = '';
  const firstSeen = [];
  for (const [t, chunk] of events) {
    acc += chunk;
    const n = ansiToLines(acc).length;
    while (firstSeen.length < n) firstSeen.push(t);
  }
  const lines = ansiToLines(acc).slice(0, maxLines);
  return lines.map((spans, i) => ({ t: +(firstSeen[i] ?? 0).toFixed(3), spans }));
}
