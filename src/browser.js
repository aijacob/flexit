import fs from 'node:fs';
import path from 'node:path';
import { FlexitError, FS_ORIGIN, log } from './util.js';
import { renderCsp } from './safety.js';

const MIME = { '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.html': 'text/html' };

async function loadPlaywright() {
  for (const mod of ['playwright', 'playwright-core']) {
    try { const m = await import(mod); return m.chromium || m.default?.chromium; } catch { /* next */ }
  }
  throw new FlexitError('Playwright is not installed.', 'Reinstall flexit-cli, then run `npx playwright install chromium`.');
}

/** Launch Chromium. Falls back to installed Chrome or Edge, so Windows works with zero downloads. */
export async function launchBrowser() {
  const chromium = await loadPlaywright();
  const args = ['--force-color-profile=srgb', '--font-render-hinting=none', '--hide-scrollbars', '--disable-lcd-text', '--mute-audio', '--disable-gpu-vsync', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'];
  const tries = [{}, { channel: 'chrome' }, { channel: 'msedge' }];
  let last;
  for (const t of tries) {
    try { return await chromium.launch({ headless: true, args, ...t }); }
    catch (e) { last = e; }
  }
  throw new FlexitError(`Could not start a browser: ${last?.message?.split('\n')[0]}`, 'Run `npx playwright install chromium`, or install Google Chrome or Microsoft Edge.');
}

/** Is this absolute path one the composition declared (an exact file, or inside a generated folder)? */
export function allowed(allow, file) {
  if (!allow) return false;
  const f = path.resolve(file);
  if (allow.files.has(f)) return true;
  return allow.dirs.some((d) => f.startsWith(d + path.sep));
}

/**
 * Open a render page. The page is served at FS_ORIGIN/index.html with a strict Content Security Policy;
 * local files are served from /__fs/<abs path>, but only files the composition declared up front
 * (its assets, fonts and footage frames). Every other request is refused, so a composition can
 * neither read other files on disk nor reach the network.
 */
export async function openPage(browser, page_, { w, h, scale = 1 }) {
  const doc = typeof page_ === 'string' ? { html: page_, allow: { files: new Set(), dirs: [] }, nonce: null } : page_;
  const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: scale, colorScheme: 'dark', reducedMotion: 'no-preference', acceptDownloads: false, javaScriptEnabled: true, serviceWorkers: 'block' });
  await context.route('**/*', async (route) => {
    let url;
    try { url = new URL(route.request().url()); } catch { return route.abort(); }
    if (url.origin !== FS_ORIGIN || route.request().method() !== 'GET') return route.abort();
    if (url.pathname === '/index.html') {
      const headers = doc.nonce ? { 'content-security-policy': renderCsp(doc.nonce, FS_ORIGIN) } : {};
      return route.fulfill({ status: 200, contentType: 'text/html', body: doc.html, headers });
    }
    if (url.pathname.startsWith('/__fs/')) {
      let file;
      try { file = path.resolve(decodeURIComponent(url.pathname.slice(6))); } catch { return route.fulfill({ status: 400, body: 'bad path' }); }
      if (!allowed(doc.allow, file)) return route.fulfill({ status: 403, body: 'not allowed' });
      try {
        const body = await fs.promises.readFile(file);
        return route.fulfill({ status: 200, contentType: MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', body });
      } catch { return route.fulfill({ status: 404, body: 'not found' }); }
    }
    return route.fulfill({ status: 404, body: 'not found' });
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`${FS_ORIGIN}/index.html`, { waitUntil: 'load' });
  try { await page.waitForFunction(() => window.FX_READY === true, null, { timeout: 60000 }); }
  catch { throw new FlexitError(`The composition did not start: ${errors.slice(0, 3).join(' | ') || 'timeout'}`); }
  if (errors.length) log.warn(`page reported: ${errors.slice(0, 3).join(' | ')}`);
  const cdp = await context.newCDPSession(page);
  return { page, context, cdp, errors };
}

export async function frameJpeg(cdp, quality = 92) {
  const r = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality, optimizeForSpeed: true, captureBeyondViewport: false });
  return Buffer.from(r.data, 'base64');
}
