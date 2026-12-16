import fs from 'node:fs';
import path from 'node:path';
import { FlexitError, FS_ORIGIN, log } from './util.js';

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

/**
 * Open a render page. `html` is served at FS_ORIGIN/index.html; local files are served from /__fs/<abs path>.
 * Nothing else is reachable: every other request is aborted, so a composition can never call out.
 */
export async function openPage(browser, html, { w, h, scale = 1 }) {
  const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: scale, colorScheme: 'dark', reducedMotion: 'no-preference' });
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== FS_ORIGIN) return route.abort();
    if (url.pathname === '/index.html') return route.fulfill({ status: 200, contentType: 'text/html', body: html });
    if (url.pathname.startsWith('/__fs/')) {
      const file = decodeURIComponent(url.pathname.slice(6));
      try {
        const body = await fs.promises.readFile(file);
        return route.fulfill({ status: 200, contentType: MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', body, headers: { 'access-control-allow-origin': '*' } });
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
