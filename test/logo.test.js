import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { normalise } from '../src/timeline.js';
import { prepare, pageHtml } from '../src/compose.js';
import { launchBrowser, openPage } from '../src/browser.js';

test('an SVG logo is drawn at a readable size, whether or not it says how big it is', async () => {
  const base = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'flexit-logo-'));
  const svg = (attrs) => `<svg xmlns="http://www.w3.org/2000/svg" ${attrs}><rect width="100%" height="100%" fill="#F2B33D"/></svg>`;
  const shapes = { square: 'viewBox="0 0 10 10"', wide: 'viewBox="0 0 400 40"', sized: 'width="200" height="100" viewBox="0 0 20 10"', percent: 'width="100%" height="100%" viewBox="0 0 30 10"' };
  const browser = await launchBrowser();
  try {
    for (const [name, attrs] of Object.entries(shapes)) {
      fs.writeFileSync(path.join(base, `${name}.svg`), svg(attrs));
      const { tl, errors } = normalise({ formats: ['vertical'], brand: { name: 'Old Port', logo: `${name}.svg` }, scenes: [{ id: 'e', type: 'outro', beats: 4 }] }, { base });
      assert.deepEqual(errors, []);
      Object.assign(tl, { duration: 3, beat: 0.5 }); Object.assign(tl.scenes[0], { start: 0, dur: 3 });
      const prep = await prepare(tl, { workDir: path.join(base, 'work'), cacheDir: path.join(base, 'cache') });
      const { page, context } = await openPage(browser, pageHtml(tl, prep, {}, 'vertical'), { w: 1080, h: 1920, scale: 0.25 });
      await page.evaluate(() => window.FX.seek(2));
      const b = await page.evaluate(() => { const r = document.querySelector('.logo svg').getBoundingClientRect(); return { w: r.width, h: r.height }; });
      const want = { square: 1, wide: 10, sized: 2, percent: 3 }[name];
      assert.ok(b.w > 60 && b.h > 30 && b.w <= 1080, `${name}: ${b.w}x${b.h}`);
      assert.ok(Math.abs(b.w / b.h - want) < 0.1, `${name}: ${b.w}x${b.h}`);
      await context.close();
    }
  } finally { await browser.close(); fs.rmSync(base, { recursive: true, force: true }); }
});
