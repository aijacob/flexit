import fs from 'node:fs';
import path from 'node:path';
import QRCode from 'qrcode';
import { fsUrl, hash, mkdirp, exists, ffmpeg, mediaInput, pkgRoot, readJSON, log } from './util.js';
import { imageSize, castToLines, ansiToLines } from './media.js';
import { resolveFonts, captionFont } from './fonts.js';
import { FORMATS } from './timeline.js';
import { redact } from './redact.js';
import { sanitizeMarkup, nonce as makeNonce } from './safety.js';

const fromFsUrl = (u) => { try { return path.resolve(decodeURIComponent(String(u).replace(/^\/__fs\//, ''))); } catch { return null; } };

const IMG = /\.(png|jpe?g|webp|gif|svg)$/i;
const VID = /\.(mp4|webm|mov|m4v|mkv)$/i;

function perFormat(v) { return v && typeof v === 'object' && !Array.isArray(v) && (v.landscape || v.vertical || v.square) ? Object.values(v) : [v]; }

/** Everything the page needs that does not change between formats. */
export async function prepare(tl, { workDir, cacheDir }) {
  const base = tl.base;
  const assets = {}, images = {}, term = {}, footage = {}, html = {};
  const addImg = (p) => {
    if (!p || typeof p !== 'string' || assets[p]) return;
    const abs = path.resolve(base, p);
    if (!exists(abs)) return;
    assets[p] = fsUrl(abs);
    const sz = imageSize(abs);
    if (sz) images[assets[p]] = sz;
  };
  const footageIds = new Set();
  for (const s of tl.scenes) {
    for (const v of perFormat(s.image)) addImg(v);
    for (const st of s.steps || []) for (const v of perFormat(st.image)) addImg(v);
    if (s.logo) addImg(s.logo);
    if (s.type === 'reveal') { addImg(s.before); addImg(s.after); }
    if (s.type === 'footage') for (const v of perFormat(s.src)) footageIds.add(typeof v === 'object' ? v.id : v);
    if (s.bg && typeof s.bg === 'object') for (const v of perFormat(s.bg.footage || s.bg.image)) footageIds.add(v);
    if (s.type === 'terminal') term[s.id] = terminalData(s, base);
    if (s.type === 'html') {
      const read = (v) => (v && /\.(html?|css)$/i.test(v) && exists(path.resolve(base, v)) ? fs.readFileSync(path.resolve(base, v), 'utf8') : v || '');
      html[s.id] = { html: sanitizeMarkup(read(s.html)), css: read(s.css).replace(/@import[^;]*;?/gi, '').replace(/expression\s*\(/gi, '') };
      for (const m of html[s.id].html.matchAll(/<img[^>]+src=["']([^"']+)["']/g)) addImg(m[1]);
    }
  }
  if (tl.brand.logo && !tl.brand.logo.startsWith('<')) addImg(tl.brand.logo);
  for (const id of footageIds) if (id) footage[id] = await prepFootage(id, base, workDir, tl);

  let logoSvg = null;
  const logo = tl.scenes.find((s) => s.type === 'outro')?.logo || tl.brand.logo;
  if (logo && logo.startsWith('<svg')) logoSvg = logo;
  else if (logo && /\.svg$/i.test(logo) && exists(path.resolve(base, logo))) logoSvg = fs.readFileSync(path.resolve(base, logo), 'utf8').replace(/<\?xml[^>]*>/, '');
  if (logoSvg) logoSvg = sanitizeMarkup(logoSvg).replace(/<\s*foreignObject[\s\S]*?<\s*\/\s*foreignObject\s*>/gi, '');
  let qrSvg = null;
  const qrScene = tl.scenes.find((s) => s.qr);
  const qrTarget = qrScene && (typeof qrScene.qr === 'string' ? qrScene.qr : tl.brand.url);
  if (qrTarget) qrSvg = await QRCode.toString(/^https?:/.test(qrTarget) ? qrTarget : `https://${qrTarget}`, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#0B0B0E', light: '#FFFFFF' } });

  const resolved = await resolveFonts(tl.brand.fonts, { base, cacheDir });
  const capFont = tl.captions.lines ? captionFont(Object.values(tl.captions.lines).join(' '), tl.captions.font, base) : null;
  const fonts = resolved.fonts, fontCss = capFont ? `${resolved.css}\n${capFont.css}` : resolved.css;
  // The only files the render page may load: declared assets, fonts, and generated footage frames.
  const allow = { files: new Set(), dirs: [] };
  for (const u of Object.values(assets)) { const f = fromFsUrl(u); if (f) allow.files.add(f); }
  for (const m of fontCss.matchAll(/\/__fs\/[^"')\s]+/g)) { const f = fromFsUrl(m[0]); if (f) allow.files.add(f); }
  for (const fo of Object.values(footage)) {
    if (!fo) continue;
    if (fo.kind === 'image') { const f = fromFsUrl(fo.src); if (f) allow.files.add(f); }
    else { const f = fromFsUrl(fo.pattern.replace('%05d.jpg', 'x')); if (f) allow.dirs.push(path.dirname(f)); }
  }
  return { assets, images, term, footage, html, logoSvg, qrSvg, fontCss, fonts, capFont, allow };
}

function terminalData(s, base) {
  const list = s.commands || [{ command: s.command, cast: s.cast, output: s.output, lines: s.lines, highlight: s.highlight }];
  return list.map((c) => {
    let lines = [];
    if (c.cast) {
      const cast = readJSON(path.resolve(base, c.cast));
      lines = castToLines(cast);
      c.command = c.command || cast.command;
    } else if (c.output != null) {
      lines = ansiToLines(redact(c.output)).map((spans) => ({ t: 0, spans }));
    } else if (Array.isArray(c.lines)) {
      lines = c.lines.map((l) => (typeof l === 'string' ? { t: 0, spans: ansiToLines(redact(l))[0] || [] } : { t: l.t || 0, spans: ansiToLines(redact(l.text))[0] || [] }));
    }
    if (lines.every((l) => !l.t)) lines = lines.map((l, i) => ({ ...l, t: i * 0.08 }));
    return { command: redact(c.command || ''), lines, highlight: c.highlight || [] };
  });
}

/** Extract footage frames once (Chromium never has to decode video, so H.264 sources work everywhere). */
async function prepFootage(id, base, workDir, tl) {
  const abs = path.resolve(base, id);
  if (!exists(abs)) { log.warn(`footage not found: ${id}`); return null; }
  if (IMG.test(abs)) return { kind: 'image', src: fsUrl(abs) };
  if (!VID.test(abs)) return null;
  const need = Math.max(...tl.scenes.filter((s) => JSON.stringify([s.src, s.bg]).includes(id)).map((s) => (s.dur || 6) * (s.speed || 1) + (s.from || s.bg?.from || 0)), 4) + 0.5;
  const { info, args: input } = await mediaInput(abs, 'video');
  const fps = tl.fps;
  const dir = mkdirp(path.join(workDir, 'footage', hash(abs, fs.statSync(abs).mtimeMs, need, fps, tl.draft)));
  const done = path.join(dir, '.done');
  if (!exists(done)) {
    const portrait = (info.height || 1) > (info.width || 1);
    const short = tl.draft ? 540 : 1080;
    const scale = portrait ? `scale=${short}:-2` : `scale=-2:${short}`;
    const from = 0;
    await ffmpeg(['-y', '-ss', String(from), '-t', String(Math.min(need, info.duration || need)), ...input, '-vf', `fps=${fps},${scale}`, '-q:v', tl.draft ? '6' : '3', path.join(dir, '%05d.jpg')]);
    fs.writeFileSync(done, '');
  }
  const count = fs.readdirSync(dir).filter((f) => f.endsWith('.jpg')).length;
  return { kind: 'video', fps, count, pattern: fsUrl(path.join(dir, 'x')).replace(/x$/, '%05d.jpg') };
}

/** Build the page HTML for one format. */
export function pageHtml(tl, prep, extra, fmtName) {
  const f = FORMATS[fmtName];
  const runtimeDir = path.join(pkgRoot(), 'src', 'runtime');
  const css = fs.readFileSync(path.join(runtimeDir, 'runtime.css'), 'utf8');
  const js = fs.readFileSync(path.join(runtimeDir, 'runtime.js'), 'utf8');
  const timeline = {
    tone: tl.tone, pacing: tl.pacing, fps: tl.fps, beat: tl.beat, duration: tl.duration, brand: tl.brand, look: tl.look,
    scenes: tl.scenes.map((s) => ({ ...s, vo: undefined })),
  };
  const data = {
    format: { name: fmtName, w: f.w, h: f.h },
    timeline,
    fonts: prep.fonts,
    assets: prep.assets,
    images: prep.images,
    term: prep.term,
    termTitle: extra.termTitle,
    footage: prep.footage,
    html: prep.html,
    logoSvg: prep.logoSvg,
    qrSvg: prep.qrSvg,
    cues: extra.cues || [],
    captions: { ...tl.captions, lines: undefined, ...(prep.capFont ? { translated: true, family: prep.capFont.family, rtl: prep.capFont.rtl } : {}) },
    voWords: extra.voWords || {},
  };
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  const n = makeNonce();
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${prep.fontCss}\n${css}</style></head><body><script nonce="${n}">window.FX_DATA=${json};</script><script nonce="${n}">${js}</script></body></html>`;
  return { html, allow: prep.allow, nonce: n };
}
