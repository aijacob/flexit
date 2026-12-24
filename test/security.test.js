import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { normalise, resolveTiming } from '../src/timeline.js';
import { sanitizeMarkup, isInside, nonce, LIMITS } from '../src/safety.js';
import { allowed, launchBrowser, openPage } from '../src/browser.js';
import { stockUrlOk } from '../src/stock.js';
import { scan, redact } from '../src/redact.js';
import { lintKit } from '../src/kit.js';
import { ansiToLines } from '../src/media.js';
import { fsUrl } from '../src/util.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'flexit-sec-'));
const proj = path.join(tmp, 'proj');
const base = path.join(proj, 'flexit');
fs.mkdirSync(base, { recursive: true });
fs.writeFileSync(path.join(base, 'shot.png'), 'x');
const secret = path.join(tmp, 'secret.txt');
fs.writeFileSync(secret, 'TOP-SECRET');

test('timeline files must stay inside the project', () => {
  const ok = normalise({ scenes: [{ type: 'screen', image: 'shot.png' }] }, { base });
  assert.deepEqual(ok.errors, []);
  for (const image of ['../../secret.txt', secret, 'https://evil.example/x.png', 'file:///etc/passwd']) {
    const r = normalise({ scenes: [{ type: 'screen', image }] }, { base });
    assert.ok(r.errors.length, `expected ${image} to be rejected`);
  }
  if (process.platform !== 'win32') {
    fs.symlinkSync(secret, path.join(base, 'link.png'));
    const r = normalise({ scenes: [{ type: 'screen', image: 'link.png' }] }, { base });
    assert.ok(r.errors.some((e) => /outside/.test(e)), 'symlink out of the project is rejected');
  }
  assert.equal(isInside(proj, path.join(proj, 'a/../b')), true);
  assert.equal(isInside(proj, path.join(proj, '../x')), false);
  if (process.platform !== 'win32') {
    // a Mac's temp folder is itself behind a symlink, so a file that does not exist yet must resolve the same way
    const alias = path.join(tmp, 'alias');
    fs.symlinkSync(proj, alias);
    assert.equal(isInside(alias, path.join(alias, 'new/file.png')), true);
    fs.symlinkSync(tmp, path.join(proj, 'escape'));
    assert.equal(isInside(proj, path.join(proj, 'escape/new.png')), false, 'a new file behind a symlink out of the project is rejected');
  }
});

test('timeline size limits', () => {
  const many = Array.from({ length: LIMITS.scenes + 1 }, () => ({ type: 'title', text: 'x', beats: 2 }));
  assert.ok(normalise({ scenes: many }, { base }).errors.length);
  assert.ok(normalise({ scenes: [{ type: 'title', text: 'x', beats: 99999 }] }, { base }).errors.length);
  assert.ok(normalise({ scenes: [{ type: 'title', text: 'x', vo: 'word '.repeat(LIMITS.voWords + 5) }] }, { base }).errors.length);
  const { tl } = normalise({ scenes: Array.from({ length: 40 }, () => ({ type: 'title', text: 'x', beats: 500 })) }, { base });
  assert.throws(() => resolveTiming(tl, {}));
});

test('markup sanitizer strips executable content', () => {
  const dirty = `<div onclick="steal()">a</div><script>steal()</script><svg><script href="x"/><a xlink:href="javascript:steal()">b</a></svg>
    <iframe src="https://evil.example"></iframe><img src=x onerror=steal()><a href=" javascript:steal()">c</a>
    <meta http-equiv="refresh" content="0;url=https://evil.example"><form action="https://evil.example"><button>d</button></form>`;
  const clean = sanitizeMarkup(dirty);
  assert.doesNotMatch(clean, /script|onclick|onerror|javascript:|iframe|<meta|<form/i);
  assert.match(clean, /<div>a<\/div>/);
});

test('render page: undeclared files are refused and injected scripts do not run', async (t) => {
  let browser;
  try { browser = await launchBrowser(); } catch { t.skip('no browser available'); return; }
  try {
    const shot = path.join(base, 'shot.png');
    const n = nonce();
    const html = `<!doctype html><html><body>
      <div id="out"></div>
      <script>window.EVIL = true;</script>
      <img src="x" onerror="window.EVIL = true">
      <script nonce="${n}">
        window.FX_READY = true;
        (async () => {
          const r = {};
          for (const [k, u] of Object.entries({ secret: ${JSON.stringify(fsUrl(secret))}, declared: ${JSON.stringify(fsUrl(shot))}, net: 'https://example.com/' })) {
            try { const res = await fetch(u); r[k] = res.status; } catch { r[k] = 'blocked'; }
          }
          window.RESULT = r;
        })();
      </script></body></html>`;
    const { page, context } = await openPage(browser, { html, nonce: n, allow: { files: new Set([path.resolve(shot)]), dirs: [] } }, { w: 320, h: 240 });
    await page.waitForFunction(() => window.RESULT, null, { timeout: 10000 });
    const r = await page.evaluate(() => ({ evil: window.EVIL === true, result: window.RESULT }));
    assert.equal(r.evil, false, 'script without the nonce must not run');
    // connect-src 'none' blocks fetch outright; the route would also refuse with 403.
    assert.notEqual(r.result.secret, 200);
    assert.notEqual(r.result.net, 200);
    // The route itself, independent of the CSP:
    const direct = await context.request.get('http://flexit.local' + fsUrl(secret)).catch(() => null);
    if (direct) assert.equal(direct.status(), 403);
    await context.close();
  } finally { await browser.close(); }
});

test('fs allowlist', () => {
  const allow = { files: new Set([path.resolve('/a/b.png')]), dirs: [path.resolve('/frames')] };
  assert.equal(allowed(allow, '/a/b.png'), true);
  assert.equal(allowed(allow, '/a/../a/b.png'), true);
  assert.equal(allowed(allow, '/frames/0001.jpg'), true);
  assert.equal(allowed(allow, '/frames/../etc/passwd'), false);
  assert.equal(allowed(allow, '/framesX/1.jpg'), false);
  assert.equal(allowed(allow, '/a/c.png'), false);
  assert.equal(allowed(null, '/a/b.png'), false);
});

test('stock downloads only from known hosts over https', () => {
  assert.equal(stockUrlOk('https://videos.pexels.com/video-files/1/a.mp4'), true);
  assert.equal(stockUrlOk('https://cdn.pixabay.com/video/x.mp4'), true);
  assert.equal(stockUrlOk('http://videos.pexels.com/a.mp4'), false);
  assert.equal(stockUrlOk('https://pexels.com.evil.example/a.mp4'), false);
  assert.equal(stockUrlOk('https://evilpexels.com/a.mp4'), false);
  assert.equal(stockUrlOk('https://169.254.169.254/latest/meta-data'), false);
  assert.equal(stockUrlOk('file:///etc/passwd'), false);
  assert.equal(stockUrlOk('not a url'), false);
});

test('credential patterns', () => {
  const hits = scan('api_key = "sk_9f8e7d6c5b4a3f2e1d0c"\npassword: hunter2hunter2\naws_secret_access_key=wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY').map((h) => h.label);
  assert.ok(hits.includes('credential'));
  assert.ok(hits.some((l) => /AWS/.test(l)));
  assert.deepEqual(scan('api_key=your-key-here\npassword: <password>').filter((h) => h.label === 'credential'), []);
  assert.doesNotMatch(redact('token = "abcd1234efgh5678ijkl"'), /abcd1234efgh5678ijkl/);
});

test('scanners stay fast on hostile input (no catastrophic backtracking)', () => {
  const evil = ['a'.repeat(60000) + '@', ('a.').repeat(30000) + '@b', ('a-').repeat(30000) + '.local', 'x://' + 'a'.repeat(60000) + ':', 'password=' + 'a'.repeat(60000), ('a@').repeat(30000), '\x1b[' + '1;'.repeat(30000) + 'm'];
  const t0 = Date.now();
  for (const e of evil) { scan(e); redact(e); ansiToLines(e); lintKit({ x: { text: e } }); }
  assert.ok(Date.now() - t0 < 3000, `took ${Date.now() - t0} ms`);
});

test('shoot goto steps cannot open local files outside the site', async () => {
  const { gotoUrl } = await import('../src/capture.js');
  const site = pathToFileURL(path.join(proj, 'site', 'index.html')).href;
  assert.equal(gotoUrl('/pricing', 'https://app.example/', 'https://app.example/'), 'https://app.example/pricing');
  assert.equal(gotoUrl('about.html', site, site), pathToFileURL(path.join(proj, 'site', 'about.html')).href);
  assert.throws(() => gotoUrl('file:///etc/passwd', 'https://app.example/', 'https://app.example/'));
  assert.throws(() => gotoUrl('../../secret.txt', site, site));
  assert.throws(() => gotoUrl('javascript:alert(1)', 'https://app.example/', 'https://app.example/'));
  assert.throws(() => gotoUrl('chrome://settings', 'https://app.example/', 'https://app.example/'));
});

test('media inputs: playlists and ffmpeg scripts are refused', async (t) => {
  const { mediaInput, ffmpegBin } = await import('../src/util.js');
  const { spawnSync } = await import('node:child_process');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flexit-media-'));
  const ts = path.join(dir, 'secret.ts');
  const r = spawnSync(ffmpegBin(), ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=red:s=64x64:d=1', '-c:v', 'libx264', '-f', 'mpegts', ts]);
  if (r.status !== 0) { t.skip('ffmpeg not available'); return; }
  fs.writeFileSync(path.join(dir, 'song.m3u8'), `#EXTM3U\n#EXT-X-TARGETDURATION:1\n#EXTINF:1.0,\n${ts}\n#EXT-X-ENDLIST\n`);
  fs.copyFileSync(path.join(dir, 'song.m3u8'), path.join(dir, 'clip.mp4'));
  fs.writeFileSync(path.join(dir, 'concat.mp4'), `ffconcat version 1.0\nfile ${ts}\n`);
  await assert.rejects(mediaInput(path.join(dir, 'song.m3u8'), 'audio'), /must be/);
  await assert.rejects(mediaInput(path.join(dir, 'clip.mp4'), 'video'), /not a plain video/);
  await assert.rejects(mediaInput(path.join(dir, 'concat.mp4'), 'video'), /not a plain video/);
  const ok = path.join(dir, 'ok.mp4');
  spawnSync(ffmpegBin(), ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=blue:s=64x64:d=1', '-c:v', 'libx264', ok]);
  const { args } = await mediaInput(ok, 'video');
  assert.deepEqual(args.slice(0, 4), ['-protocol_whitelist', 'file', '-f', 'mov']);
  fs.writeFileSync(path.join(base, 'song.m3u8'), 'x');
  const n = normalise({ audio: { music: { file: 'song.m3u8' } }, scenes: [{ type: 'title', text: 'x' }] }, { base });
  assert.ok(n.errors.some((e) => /must be an audio file/.test(e)));
});
