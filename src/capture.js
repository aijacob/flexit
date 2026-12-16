/* Record real material: terminal runs and page screenshots (with click targets for flow scenes). */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { launchBrowser } from './browser.js';
import { redact } from './redact.js';
import { mkdirp, writeJSON, log, FlexitError, exists } from './util.js';

/** Run a command and record its output with timing. Secrets and home paths are redacted before saving. */
export function recordTerminal(cmd, { out, cwd = process.cwd(), timeout = 60, cols = 80, allow = [] } = {}) {
  return new Promise((resolve, reject) => {
    const command = cmd.join(' ');
    const env = { ...process.env, FORCE_COLOR: '1', CLICOLOR_FORCE: '1', COLUMNS: String(cols), TERM: 'xterm-256color', NO_UPDATE_NOTIFIER: '1', npm_config_update_notifier: 'false' };
    const p = spawn(command, { cwd, env, shell: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const t0 = process.hrtime.bigint();
    const events = [];
    const onData = (d) => events.push([Number(process.hrtime.bigint() - t0) / 1e9, d.toString('utf8')]);
    p.stdout.on('data', onData);
    p.stderr.on('data', onData);
    const timer = setTimeout(() => { p.kill(); log.warn(`stopped after ${timeout}s`); }, timeout * 1000);
    p.on('error', reject);
    p.on('close', (code) => {
      clearTimeout(timer);
      const clean = events.map(([t, s]) => [+t.toFixed(3), redact(s, { allow })]);
      const cast = { version: 1, command: redact(command, { allow }), cols, exitCode: code, recordedAt: new Date().toISOString(), events: clean };
      if (out) { mkdirp(path.dirname(path.resolve(out))); writeJSON(out, cast); }
      resolve(cast);
    });
  });
}

const COOKIE_WORDS = /^(accept( all)?|agree|i agree|allow all|got it|ok(ay)?|continue|close|dismiss|reject all|only necessary|accept cookies)$/i;

async function dismissOverlays(page) {
  try {
    const buttons = await page.$$('button, [role=button], a');
    for (const b of buttons.slice(0, 300)) {
      const t = ((await b.innerText().catch(() => '')) || '').trim();
      if (t && t.length < 30 && COOKIE_WORDS.test(t) && (await b.isVisible().catch(() => false))) { await b.click({ timeout: 800 }).catch(() => {}); await page.waitForTimeout(250); break; }
    }
  } catch { /* best effort */ }
}

async function settle(page) {
  await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
  await page.evaluate(() => document.fonts?.ready).catch(() => {});
  await page.waitForTimeout(400);
}

/**
 * Screenshot a URL or local HTML file.
 * steps: [{ action: click|type|hover|press|scroll|wait|goto, selector, text, key, url, ms, label }]
 * With steps, saves step-N.png before each action plus the final state, and writes flow.json with
 * normalised target boxes ready to paste into a `flow` scene.
 */
export async function shoot(target, { out = 'shots', viewport = '1440x900', mobile = false, full = false, steps = null, dark = false, scrollAll = true } = {}) {
  const [w, h] = mobile ? [390, 844] : viewport.split('x').map(Number);
  const url = /^https?:\/\//.test(target) ? target : /^[\w-]+(\.[\w-]+)+/.test(target) && !exists(target) ? `https://${target}` : pathToFileURL(path.resolve(target)).href;
  mkdirp(out);
  const browser = await launchBrowser();
  const files = [];
  try {
    const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, colorScheme: dark ? 'dark' : 'light', isMobile: mobile, hasTouch: mobile });
    const page = await context.newPage();
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await settle(page);
    await dismissOverlays(page);
    if (!steps) {
      const f1 = path.join(out, 'shot.png');
      await page.screenshot({ path: f1 });
      files.push(f1);
      if (full) {
        if (scrollAll) {
          const H = await page.evaluate(() => document.documentElement.scrollHeight);
          for (let y = 0; y < H; y += Math.round(h * 0.8)) { await page.evaluate((yy) => window.scrollTo(0, yy), y); await page.waitForTimeout(160); }
          await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(300);
        }
        const f2 = path.join(out, 'shot-full.png');
        await page.screenshot({ path: f2, fullPage: true });
        files.push(f2);
      }
      const meta = await page.evaluate(() => ({ title: document.title, description: document.querySelector('meta[name=description]')?.content || '', ogTitle: document.querySelector('meta[property="og:title"]')?.content || '', ogImage: document.querySelector('meta[property="og:image"]')?.content || '', h1: [...document.querySelectorAll('h1')].map((x) => x.innerText.trim()).slice(0, 3), h2: [...document.querySelectorAll('h2')].map((x) => x.innerText.trim()).slice(0, 12), buttons: [...document.querySelectorAll('a,button')].map((x) => x.innerText.trim()).filter((t) => t && t.length < 40).slice(0, 20) }));
      writeJSON(path.join(out, 'page.json'), { url: url.startsWith('file:') ? path.relative(process.cwd(), path.resolve(target)) : url, viewport: { w, h }, ...meta });
    } else {
      const flow = [];
      for (let i = 0; i < steps.length; i++) {
        const st = steps[i];
        let target = null;
        if (st.selector) {
          const el = page.locator(st.selector).first();
          await el.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {});
          const b = await el.boundingBox();
          if (!b) throw new FlexitError(`step ${i + 1}: selector not found or hidden: ${st.selector}`);
          target = { x: +(b.x / w).toFixed(4), y: +(b.y / h).toFixed(4), w: +(b.width / w).toFixed(4), h: +(b.height / h).toFixed(4) };
        }
        const img = path.join(out, `step-${i + 1}.png`);
        await page.screenshot({ path: img });
        files.push(img);
        flow.push({ image: path.basename(img), action: st.action === 'fill' ? 'type' : st.action, target, text: st.text, label: st.label });
        if (st.action === 'click') await page.locator(st.selector).first().click();
        else if (st.action === 'type' || st.action === 'fill') { await page.locator(st.selector).first().click(); await page.locator(st.selector).first().fill(st.text || ''); }
        else if (st.action === 'hover') await page.locator(st.selector).first().hover();
        else if (st.action === 'press') await page.keyboard.press(st.key || 'Enter');
        else if (st.action === 'scroll') await page.mouse.wheel(0, st.by || h * 0.8);
        else if (st.action === 'goto') await page.goto(st.url);
        else if (st.action === 'wait') await page.waitForTimeout(st.ms || 800);
        await settle(page);
      }
      const last = path.join(out, `step-${steps.length + 1}.png`);
      await page.screenshot({ path: last });
      files.push(last);
      flow.push({ image: path.basename(last), action: 'none' });
      writeJSON(path.join(out, 'flow.json'), { viewport: { w, h }, steps: flow });
    }
    await context.close();
  } finally { await browser.close(); }
  log.ok(`${files.length} screenshot${files.length > 1 ? 's' : ''} → ${path.relative(process.cwd(), out) || '.'}`);
  return files;
}

export function readSteps(file) {
  if (!file) return null;
  if (!exists(file)) throw new FlexitError(`steps file not found: ${file}`);
  const j = JSON.parse(fs.readFileSync(file, 'utf8'));
  return Array.isArray(j) ? j : j.steps;
}
