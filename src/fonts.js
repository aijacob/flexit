import fs from 'node:fs';
import path from 'node:path';
import { moduleDir, mkdirp, hash, exists, log, fsUrl } from './util.js';

/** Fonts bundled through Fontsource, plus how each looks best as a display face. */
const BUNDLED = {
  'Inter': { pkg: '@fontsource/inter', slug: 'inter', weights: [400, 500, 600, 700, 800, 900], display: { weight: 800, track: '-0.04em', lh: '1.0' } },
  'Space Grotesk': { pkg: '@fontsource/space-grotesk', slug: 'space-grotesk', weights: [400, 500, 600, 700], display: { weight: 700, track: '-0.035em', lh: '1.0' } },
  'JetBrains Mono': { pkg: '@fontsource/jetbrains-mono', slug: 'jetbrains-mono', weights: [400, 500, 600, 700, 800], display: { weight: 700, track: '-0.02em', lh: '1.05' } },
  'Instrument Serif': { pkg: '@fontsource/instrument-serif', slug: 'instrument-serif', weights: [400], display: { weight: 400, track: '-0.015em', lh: '1.0', scale: 1.3 } },
  'Bebas Neue': { pkg: '@fontsource/bebas-neue', slug: 'bebas-neue', weights: [400], display: { weight: 400, track: '0.005em', lh: '0.92', scale: 1.15 } },
  'Archivo Black': { pkg: '@fontsource/archivo-black', slug: 'archivo-black', weights: [400], display: { weight: 400, track: '-0.03em', lh: '0.98' } },
};

function faceCSS(family, weight, url, style = 'normal') {
  return `@font-face{font-family:"${family}";font-style:${style};font-weight:${weight};font-display:block;src:url("${url}") format("${url.endsWith('.woff2') ? 'woff2' : url.endsWith('.woff') ? 'woff' : url.endsWith('.otf') ? 'opentype' : 'truetype'}");}`;
}

/** Download a Google Font into the cache (woff2 files) and return its CSS. */
async function googleFont(family, cacheDir) {
  const key = hash('gf', family);
  const dir = mkdirp(path.join(cacheDir, 'fonts', key));
  const cssFile = path.join(dir, 'font.css');
  if (exists(cssFile)) return fs.readFileSync(cssFile, 'utf8');
  const q = encodeURIComponent(family).replace(/%20/g, '+');
  const url = `https://fonts.googleapis.com/css2?family=${q}:ital,wght@0,100..900&display=block`;
  const fallbackUrl = `https://fonts.googleapis.com/css2?family=${q}:wght@400;700&display=block`;
  const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
  let res = await fetch(url, { headers: { 'User-Agent': ua } });
  if (!res.ok) res = await fetch(fallbackUrl, { headers: { 'User-Agent': ua } });
  if (!res.ok) throw new Error(`Google Fonts has no "${family}" (${res.status})`);
  let css = await res.text();
  // Keep latin subsets only and localise the files.
  const blocks = css.split('/*').filter((b) => /latin \*\//.test(b) && !/latin-ext/.test(b.slice(0, 20)));
  const keep = blocks.length ? blocks.map((b) => '/*' + b).join('') : css;
  let out = keep;
  const urls = [...keep.matchAll(/url\((https:[^)]+)\)/g)].map((m) => m[1]);
  for (const u of new Set(urls)) {
    if (!/^https:\/\/fonts\.gstatic\.com\//.test(u)) throw new Error(`unexpected font host in Google Fonts CSS: ${u}`);
    const f = path.join(dir, hash(u) + '.woff2');
    if (!exists(f)) {
      const r = await fetch(u);
      if (!r.ok) throw new Error(`font download failed ${u}`);
      fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
    }
    out = out.split(u).join(fsUrl(f));
  }
  out = out.replace(/font-display:\s*\w+/g, 'font-display: block');
  fs.writeFileSync(cssFile, out);
  return out;
}

/**
 * Resolve brand fonts into @font-face CSS.
 * A font spec can be a family name ("Inter"), or { family, src } with a local file,
 * or { family, google: true } to fetch from Google Fonts.
 */
export async function resolveFonts(brandFonts, { base, cacheDir }) {
  const css = [];
  const out = {};
  for (const role of ['display', 'body', 'mono']) {
    let spec = brandFonts[role];
    if (typeof spec === 'string') spec = { family: spec };
    spec = { ...spec };
    const fam = spec.family;
    const bundled = BUNDLED[fam];
    if (spec.src) {
      const srcs = Array.isArray(spec.src) ? spec.src : [{ weight: spec.weight || 400, src: spec.src }];
      for (const s of srcs) css.push(faceCSS(fam, s.weight || 400, fsUrl(path.resolve(base, s.src)), s.style));
    } else if (bundled && !spec.google) {
      const dir = moduleDir(bundled.pkg);
      if (dir) for (const w of bundled.weights) css.push(faceCSS(fam, w, fsUrl(path.join(dir, 'files', `${bundled.slug}-latin-${w}-normal.woff2`))));
    } else {
      try { css.push(await googleFont(fam, cacheDir)); }
      catch (e) { log.warn(`Font "${fam}" could not be loaded (${e.message}); using Inter instead.`); spec.family = 'Inter'; }
    }
    const meta = BUNDLED[spec.family]?.display || {};
    out[role] = { family: spec.family, weight: spec.weight || (role === 'display' ? meta.weight || 700 : 400), track: spec.track || meta.track, lh: spec.lh || meta.lh, scale: spec.scale || (role === 'display' ? meta.scale || 1 : 1) };
  }
  // Inter is always available as the fallback and for captions.
  if (!Object.values(out).some((f) => f.family === 'Inter')) {
    const dir = moduleDir(BUNDLED.Inter.pkg);
    if (dir) for (const w of BUNDLED.Inter.weights) css.push(faceCSS('Inter', w, fsUrl(path.join(dir, 'files', `inter-latin-${w}-normal.woff2`))));
  }
  return { css: css.join('\n'), fonts: out };
}

export const BUNDLED_FONTS = Object.keys(BUNDLED);
