/* Stock footage and photos from Pexels or Pixabay, downloaded with their credit recorded. */
import fs from 'node:fs';
import path from 'node:path';
import { FlexitError, mkdirp, readJSON, writeJSON, exists, log, c } from './util.js';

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
    if (!res.ok) throw new FlexitError(`Pexels error ${res.status}: ${(await res.text()).slice(0, 160)}`);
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
    if (!res.ok) throw new FlexitError(`Pixabay error ${res.status}: ${(await res.text()).slice(0, 160)}`);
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

async function download(url, file) {
  if (!stockUrlOk(url)) throw new FlexitError(`refusing to download from ${url}: stock files must come over HTTPS from Pexels or Pixabay`);
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new FlexitError(`download failed (${res.status}) ${url}`);
  if (!stockUrlOk(res.url)) throw new FlexitError(`download was redirected off the stock provider (${new URL(res.url).hostname})`);
  const type = res.headers.get('content-type') || '';
  if (!/^(video|image)\//.test(type) && !/octet-stream/.test(type)) throw new FlexitError(`refusing to save ${type || 'unknown'} content: stock downloads must be video or image files`);
  const len = +res.headers.get('content-length') || 0;
  if (len > MAX_BYTES) throw new FlexitError(`file is ${Math.round(len / 1048576)} MB; the limit is 400 MB`);
  const chunks = [];
  let n = 0;
  for await (const ch of res.body) { n += ch.length; if (n > MAX_BYTES) throw new FlexitError('download exceeded 400 MB; stopped'); chunks.push(ch); }
  const tmp = file + '.part';
  fs.writeFileSync(tmp, Buffer.concat(chunks));
  fs.renameSync(tmp, file);
}

const safeName = (s) => String(s).replace(/[^\w.-]+/g, '-').replace(/^\.+/, '').slice(0, 80) || 'clip';

function recordCredit(dir, file, credit) {
  const cf = path.join(dir, 'credits.json');
  const all = exists(cf) ? readJSON(cf) : {};
  all[file] = credit;
  writeJSON(cf, all);
}

/** Download one item by id ("pexels:123") into dir, returning the relative path to use in the timeline. */
export async function get(id, { dir, as, type, quality = 1920, item } = {}) {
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
        ? { type: 'video', page: v.url, author: v.user?.name, authorUrl: v.user?.url, files: (v.video_files || []).filter((f) => f.file_type === 'video/mp4').map((f) => ({ link: f.link, width: f.width, height: f.height })) }
        : { type: 'photo', page: v.url, author: v.photographer, authorUrl: v.photographer_url, files: [{ link: v.src?.large2x, width: 1880, height: 1880 }] };
    } else {
      const isVideo = type !== 'photo';
      const res = await fetch(`https://pixabay.com/api/${isVideo ? 'videos/' : ''}?key=${encodeURIComponent(k)}&id=${num}`);
      if (!res.ok) throw new FlexitError(`Pixabay error ${res.status}`);
      const h = (await res.json()).hits?.[0];
      if (!h) throw new FlexitError(`Pixabay has no item ${num}`);
      it = isVideo
        ? { type: 'video', page: h.pageURL, author: h.user, files: Object.values(h.videos || {}).filter((f) => f.url).map((f) => ({ link: f.url, width: f.width, height: f.height })) }
        : { type: 'photo', page: h.pageURL, author: h.user, files: [{ link: h.largeImageURL, width: 1280, height: 1280 }] };
    }
  }
  const f = best(it.files, quality);
  if (!f) throw new FlexitError(`No downloadable file for ${id}`);
  mkdirp(dir);
  const ext = it.type === 'video' ? '.mp4' : (f.link.match(/\.(jpe?g|png|webp)(\?|$)/i)?.[1] ? '.' + f.link.match(/\.(jpe?g|png|webp)(\?|$)/i)[1] : '.jpg');
  if (!/^\d+$/.test(num)) throw new FlexitError(`Stock id must look like pexels:12345 (got ${id})`);
  const name = (as ? safeName(as) : `${provider}-${num}`) + (as && path.extname(as) ? '' : ext);
  const file = path.join(dir, name);
  log.info(`downloading ${f.width}×${f.height} from ${provider}`);
  await download(f.link, file);
  const site = provider === 'pexels' ? 'Pexels' : 'Pixabay';
  recordCredit(dir, name, { provider, id: num, credit: `${it.author || 'Unknown'} on ${site}`, url: it.page, authorUrl: it.authorUrl || null, license: provider === 'pexels' ? 'Pexels License' : 'Pixabay Content License' });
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
