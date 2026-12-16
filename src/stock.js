/* Stock footage and photos from Pexels or Pixabay, downloaded with their credit recorded. */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { FlexitError, mkdirp, readJSON, writeJSON, exists, log, c, fsUrl } from './util.js';
import { redact } from './redact.js';

/*
 * Stock clips never land in a video without a person saying yes to that clip.
 * `stock get` shows the clip and asks; without a terminal it needs --approved, which the
 * skill only passes after the user picked the clip from a contact sheet. The approval is
 * written to credits.json, and renders refuse stock files that have none.
 */
export const STOCK_PROVIDERS = ['pexels', 'pixabay'];

const KEYS = { pexels: 'PEXELS_API_KEY', pixabay: 'PIXABAY_API_KEY' };

function key(provider) {
  const k = process.env[KEYS[provider]];
  if (!k) throw new FlexitError(`${KEYS[provider]} is not set.`, provider === 'pexels' ? 'Get a free key at https://www.pexels.com/api/ and set PEXELS_API_KEY.' : 'Get a free key at https://pixabay.com/api/docs/ and set PIXABAY_API_KEY.');
  return k;
}

export function defaultProvider() {
  if (process.env.PEXELS_API_KEY) return 'pexels';
  if (process.env.PIXABAY_API_KEY) return 'pixabay';
  return 'pexels';
}

function best(files, want) {
  // smallest file that still covers the frame, preferring <= 1920 on the long side
  const sorted = files.filter((f) => f.link || f.url).sort((a, b) => (a.width || 0) - (b.width || 0));
  return sorted.find((f) => Math.max(f.width, f.height) >= want) || sorted[sorted.length - 1];
}

/** Search. Returns normalised results: { id, type, provider, duration, width, height, preview, page, author, authorUrl, files } */
export async function search(query, { type = 'video', provider = defaultProvider(), orientation, limit = 8, minDuration = 0 } = {}) {
  const k = key(provider);
  let items = [];
  if (provider === 'pexels') {
    const base = type === 'video' ? 'https://api.pexels.com/videos/search' : 'https://api.pexels.com/v1/search';
    const u = new URL(base);
    u.searchParams.set('query', query); u.searchParams.set('per_page', String(Math.min(40, limit * 2)));
    if (orientation) u.searchParams.set('orientation', orientation === 'vertical' ? 'portrait' : orientation);
    const res = await fetch(u, { headers: { Authorization: k } });
    if (!res.ok) throw new FlexitError(`Pexels error ${res.status}: ${redact((await res.text()).slice(0, 160))}`);
    const j = await res.json();
    items = type === 'video'
      ? (j.videos || []).map((v) => ({ id: `pexels:${v.id}`, type, provider, duration: v.duration, width: v.width, height: v.height, preview: v.image, page: v.url, author: v.user?.name, authorUrl: v.user?.url, files: (v.video_files || []).filter((f) => f.file_type === 'video/mp4').map((f) => ({ link: f.link, width: f.width, height: f.height })) }))
      : (j.photos || []).map((p) => ({ id: `pexels:${p.id}`, type, provider, width: p.width, height: p.height, preview: p.src?.medium, page: p.url, author: p.photographer, authorUrl: p.photographer_url, alt: p.alt, files: [{ link: p.src?.large2x, width: 1880, height: Math.round(1880 * p.height / p.width) }, { link: p.src?.original, width: p.width, height: p.height }] }));
  } else {
    const u = new URL(type === 'video' ? 'https://pixabay.com/api/videos/' : 'https://pixabay.com/api/');
    u.searchParams.set('key', k); u.searchParams.set('q', query); u.searchParams.set('per_page', String(Math.max(3, Math.min(50, limit * 2)))); u.searchParams.set('safesearch', 'true');
    if (type !== 'video') u.searchParams.set('image_type', 'photo');
    if (orientation && type !== 'video') u.searchParams.set('orientation', orientation === 'portrait' || orientation === 'vertical' ? 'vertical' : 'horizontal');
    const res = await fetch(u);
    if (!res.ok) throw new FlexitError(`Pixabay error ${res.status}: ${redact((await res.text()).slice(0, 160))}`);
    const j = await res.json();
    items = (j.hits || []).map((h) => type === 'video'
      ? { id: `pixabay:${h.id}`, type, provider, duration: h.duration, width: h.videos?.large?.width || h.videos?.medium?.width, height: h.videos?.large?.height || h.videos?.medium?.height, preview: h.videos?.medium?.thumbnail || h.videos?.tiny?.thumbnail, page: h.pageURL, author: h.user, authorUrl: `https://pixabay.com/users/${h.user}-${h.user_id}/`, files: Object.values(h.videos || {}).filter((f) => f.url).map((f) => ({ link: f.url, width: f.width, height: f.height })) }
      : { id: `pixabay:${h.id}`, type, provider, width: h.imageWidth, height: h.imageHeight, preview: h.webformatURL, page: h.pageURL, author: h.user, authorUrl: `https://pixabay.com/users/${h.user}-${h.user_id}/`, files: [{ link: h.largeImageURL, width: 1280, height: Math.round(1280 * h.imageHeight / h.imageWidth) }] });
  }
  if (orientation && type === 'video') items = items.filter((i) => (orientation === 'landscape' ? i.width >= i.height : orientation === 'square' ? true : i.height > i.width));
  if (minDuration) items = items.filter((i) => !i.duration || i.duration >= minDuration);
  return items.slice(0, limit);
}

const STOCK_HOSTS = ['pexels.com', 'pixabay.com', 'vimeo.com', 'vimeocdn.com'];
const MAX_BYTES = 400 * 1024 * 1024;

/** Only HTTPS downloads from the stock providers' own hosts, only media, at most 400 MB. */
export function stockUrlOk(u) {
  try {
    const url = new URL(u);
    return url.protocol === 'https:' && STOCK_HOSTS.some((h) => url.hostname === h || url.hostname.endsWith('.' + h));
  } catch { return false; }
}

async function download(url, file, { maxBytes = MAX_BYTES, kinds = /^(video|image)\//, quiet = false } = {}) {
  if (!stockUrlOk(url)) throw new FlexitError(`refusing to download from ${url}: stock files must come over HTTPS from Pexels or Pixabay`);
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new FlexitError(`download failed (${res.status}) ${url}`);
  if (!stockUrlOk(res.url)) throw new FlexitError(`download was redirected off the stock provider (${new URL(res.url).hostname})`);
  const type = res.headers.get('content-type') || '';
  if (!kinds.test(type) && !/octet-stream/.test(type)) throw new FlexitError(`refusing to save ${type || 'unknown'} content: stock downloads must be video or image files`);
  const len = +res.headers.get('content-length') || 0;
  if (len > maxBytes) throw new FlexitError(`file is ${Math.round(len / 1048576)} MB; the limit is ${Math.round(maxBytes / 1048576)} MB`);
  const chunks = [];
  let n = 0;
  for await (const ch of res.body) { n += ch.length; if (n > maxBytes) throw new FlexitError(`download exceeded ${Math.round(maxBytes / 1048576)} MB; stopped`); chunks.push(ch); }
  const tmp = file + '.part';
  fs.writeFileSync(tmp, Buffer.concat(chunks));
  fs.renameSync(tmp, file);
}

const safeName = (s) => String(s).replace(/[^\w.-]+/g, '-').replace(/^\.+/, '').slice(0, 80) || 'clip';

/** What the brief allows: 'ask' (default, ask before every clip) or 'never'. The brief sits next to the stock folder. */
export function stockPolicy(dir) {
  const bf = path.join(path.dirname(path.resolve(dir)), 'brief.json');
  try { return exists(bf) && readJSON(bf).stock === 'never' ? 'never' : 'ask'; } catch { return 'ask'; }
}

/** Is this file a downloaded stock clip, and was it approved? null for your own files. */
export function stockStatus(file) {
  const cf = path.join(path.dirname(file), 'credits.json');
  if (!exists(cf)) return null;
  let all;
  try { all = readJSON(cf); } catch { return null; }
  const e = all[path.basename(file)];
  if (!e || !STOCK_PROVIDERS.includes(e.provider)) return null;
  return { ...e, approved: !!(e.approved && e.approved.at) };
}

/** Yes/no in a terminal. Returns null when there is no terminal to ask in. */
export async function confirm(question, { input = process.stdin, output = process.stdout } = {}) {
  if (!input.isTTY) return null;
  const rl = readline.createInterface({ input, output });
  const answer = await new Promise((r) => rl.question(question, r));
  rl.close();
  return /^\s*y(es)?\s*$/i.test(answer);
}

function describe(id, it) {
  const bits = [it.type === 'video' ? 'video' : 'photo', it.width && it.height ? `${it.width}×${it.height}` : null, it.duration ? `${it.duration}s` : null].filter(Boolean).join(', ');
  console.log(`\n${c.bold(id)}  ${c.dim(bits)}`);
  console.log(`  by ${it.author || 'unknown'}, ${it.page || ''}`);
  if (it.preview) console.log(`  preview ${it.preview}`);
  console.log(`  ${c.dim(it.license || '')}`);
}

function recordCredit(dir, file, credit) {
  const cf = path.join(dir, 'credits.json');
  const all = exists(cf) ? readJSON(cf) : {};
  all[file] = credit;
  writeJSON(cf, all);
}

/** Download one item by id ("pexels:123") into dir, returning the relative path to use in the timeline. */
export async function get(id, { dir, as, type, quality = 1920, item, approved = false } = {}) {
  const [provider, num] = String(id).split(':');
  if (!KEYS[provider] || !num) throw new FlexitError(`Stock id must look like pexels:12345 or pixabay:12345 (got ${id})`);
  let it = item;
  if (!it) {
    const k = key(provider);
    if (provider === 'pexels') {
      const isVideo = type !== 'photo';
      const res = await fetch(isVideo ? `https://api.pexels.com/videos/videos/${num}` : `https://api.pexels.com/v1/photos/${num}`, { headers: { Authorization: k } });
      if (!res.ok) throw new FlexitError(`Pexels error ${res.status}`);
      const v = await res.json();
      it = isVideo
        ? { type: 'video', page: v.url, preview: v.image, duration: v.duration, width: v.width, height: v.height, author: v.user?.name, authorUrl: v.user?.url, files: (v.video_files || []).filter((f) => f.file_type === 'video/mp4').map((f) => ({ link: f.link, width: f.width, height: f.height })) }
        : { type: 'photo', page: v.url, preview: v.src?.medium, width: v.width, height: v.height, author: v.photographer, authorUrl: v.photographer_url, files: [{ link: v.src?.large2x, width: 1880, height: 1880 }] };
    } else {
      const isVideo = type !== 'photo';
      const res = await fetch(`https://pixabay.com/api/${isVideo ? 'videos/' : ''}?key=${encodeURIComponent(k)}&id=${num}`);
      if (!res.ok) throw new FlexitError(`Pixabay error ${res.status}`);
      const h = (await res.json()).hits?.[0];
      if (!h) throw new FlexitError(`Pixabay has no item ${num}`);
      it = isVideo
        ? { type: 'video', page: h.pageURL, preview: h.videos?.medium?.thumbnail, duration: h.duration, author: h.user, files: Object.values(h.videos || {}).filter((f) => f.url).map((f) => ({ link: f.url, width: f.width, height: f.height })) }
        : { type: 'photo', page: h.pageURL, preview: h.webformatURL, author: h.user, files: [{ link: h.largeImageURL, width: 1280, height: 1280 }] };
    }
  }
  const f = best(it.files, quality);
  if (!f) throw new FlexitError(`No downloadable file for ${id}`);
  if (stockPolicy(dir) === 'never') throw new FlexitError('The brief says no stock footage for this video.', 'Change it with `flexit brief --set stock=ask` if that was a mistake.');
  const license = provider === 'pexels' ? 'Pexels License' : 'Pixabay Content License';
  describe(id, { ...it, license });
  let how = approved ? 'flag' : null;
  if (!how) {
    const ok = await confirm('  Add this clip to the video? [y/N] ');
    if (ok === null) throw new FlexitError('Stock footage needs a yes from you before it is added.', 'Look at the preview above. If you want it, run the same command with --approved.');
    if (!ok) { log.info('Skipped. Nothing was downloaded.'); return null; }
    how = 'prompt';
  }
  mkdirp(dir);
  const ext = it.type === 'video' ? '.mp4' : (f.link.match(/\.(jpe?g|png|webp)(\?|$)/i)?.[1] ? '.' + f.link.match(/\.(jpe?g|png|webp)(\?|$)/i)[1] : '.jpg');
  if (!/^\d+$/.test(num)) throw new FlexitError(`Stock id must look like pexels:12345 (got ${id})`);
  const name = (as ? safeName(as) : `${provider}-${num}`) + (as && path.extname(as) ? '' : ext);
  const file = path.join(dir, name);
  log.info(`downloading ${f.width}×${f.height} from ${provider}`);
  await download(f.link, file);
  const site = provider === 'pexels' ? 'Pexels' : 'Pixabay';
  recordCredit(dir, name, { provider, id: num, credit: `${it.author || 'Unknown'} on ${site}`, url: it.page, authorUrl: it.authorUrl || null, license, approved: { at: new Date().toISOString(), how } });
  log.ok(`${path.relative(process.cwd(), file)} ${c.dim(`(credit: ${it.author} on ${site})`)}`);
  return file;
}

/** Register a local clip or image (your own footage) with a credit line. */
export function add(src, { dir, as, credit }) {
  if (!exists(src)) throw new FlexitError(`File not found: ${src}`);
  mkdirp(dir);
  const name = safeName(as || path.basename(src));
  const dest = path.join(dir, name);
  if (path.resolve(src) !== path.resolve(dest)) fs.copyFileSync(src, dest);
  recordCredit(dir, name, { provider: 'local', credit: credit || 'Own footage', url: null, license: 'owned' });
  log.ok(`${path.relative(process.cwd(), dest)}`);
  return dest;
}

/** Approve stock files already in the folder (asks per file in a terminal; `yes` is for a user who already said yes elsewhere). */
export async function approve(files, { yes = false } = {}) {
  let n = 0;
  for (const file of files) {
    const st = stockStatus(path.resolve(file));
    if (!st) { log.warn(`${file}: not a downloaded stock file (your own footage needs no approval)`); continue; }
    if (st.approved) { log.info(`${file}: already approved`); continue; }
    describe(`${st.provider}:${st.id}`, { type: /\.mp4$/i.test(file) ? 'video' : 'photo', author: st.credit, page: st.url, license: st.license });
    let how = yes ? 'flag' : null;
    if (!how) {
      const ok = await confirm('  Use this clip? [y/N] ');
      if (ok === null) throw new FlexitError('Approving stock needs a yes from you.', 'Run it in a terminal, or pass --approved once you have said yes.');
      if (!ok) continue;
      how = 'prompt';
    }
    const cf = path.join(path.dirname(path.resolve(file)), 'credits.json');
    const all = readJSON(cf);
    all[path.basename(file)].approved = { at: new Date().toISOString(), how };
    writeJSON(cf, all);
    log.ok(`${file} approved`);
    n++;
  }
  return n;
}

/**
 * Contact sheet of search results: numbered thumbnails with id, length and author, as one JPEG,
 * so a person can pick clips by looking at them. Thumbnails come only from the stock hosts.
 */
export async function contactSheet(items, out) {
  const tmp = mkdirp(path.join(path.dirname(path.resolve(out)), '.previews'));
  const tiles = [];
  for (const [i, it] of items.entries()) {
    if (!it.preview || !stockUrlOk(it.preview)) continue;
    const f = path.join(tmp, `${safeName(it.id)}.jpg`);
    try { if (!exists(f)) await download(it.preview, f, { maxBytes: 8 * 1048576, kinds: /^image\// }); tiles.push({ n: i + 1, it, f: path.resolve(f) }); }
    catch (e) { log.warn(`no preview for ${it.id}: ${e.message}`); }
  }
  if (!tiles.length) throw new FlexitError('No previews to show.');
  const { launchBrowser, openPage } = await import('./browser.js');
  const { nonce } = await import('./safety.js');
  const esc = (x) => String(x ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  const n = nonce();
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    body{margin:0;background:#141414;color:#ececec;font:400 15px/1.35 system-ui,sans-serif;padding:24px}
    .g{display:grid;grid-template-columns:repeat(3,1fr);gap:24px 16px}
    figure{margin:0}
    .t{position:relative;aspect-ratio:16/9;border-radius:8px;overflow:hidden;background:#222}
    img{width:100%;height:100%;object-fit:cover;display:block}
    b{position:absolute;left:8px;top:8px;min-width:28px;height:28px;border-radius:6px;background:#ececec;color:#141414;display:grid;place-items:center;font-weight:600}
    figcaption{margin-top:8px;color:#a8a8a8}
    figcaption span{color:#ececec}
  </style></head><body><div class="g">${tiles.map((t) => `<figure><div class="t"><img src="${fsUrl(t.f)}"><b>${t.n}</b></div><figcaption><span>${esc(t.it.id)}</span>${t.it.duration ? ` · ${t.it.duration}s` : ''} · ${esc(t.it.width)}×${esc(t.it.height)}<br>${esc(t.it.author)}</figcaption></figure>`).join('')}</div>
  <script nonce="${n}">Promise.all([...document.images].map((i)=>i.decode().catch(()=>{}))).then(()=>{window.FX_READY=true})</script></body></html>`;
  const browser = await launchBrowser();
  try {
    const rows = Math.ceil(tiles.length / 3);
    const { page, context } = await openPage(browser, { html, nonce: n, allow: { files: new Set(tiles.map((t) => t.f)), dirs: [] } }, { w: 1200, h: 48 + rows * 296 });
    await page.screenshot({ path: out, type: 'jpeg', quality: 88, fullPage: true });
    await context.close();
  } finally { await browser.close(); }
  return out;
}
