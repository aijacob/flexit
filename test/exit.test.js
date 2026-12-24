import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { mixdown } from '../src/audio/mix.js';
import { readWav } from '../src/audio/wav.js';
import { SR } from '../src/audio/dsp.js';
import { ffmpegBin } from '../src/util.js';

const mod = new URL('../src/exit.js', import.meta.url).href;
const run = (code, platform) => spawnSync(process.execPath, ['--input-type=module', '-e',
  `import { quit } from ${JSON.stringify(mod)}; console.log('x'.repeat(300000) + 'END'); quit(${code}, { platform: '${platform}' });`], { encoding: 'utf8' });

test('the exit code and all output survive leaving the process', () => {
  for (const platform of process.platform === 'win32' ? ['win32'] : ['linux', 'darwin']) {
    for (const code of [0, 1, 2]) {
      const r = run(code, platform);
      assert.equal(r.status, code, `${platform} exit ${code}: ${r.stderr}`);
      if (platform === 'darwin') assert.ok(r.stdout.endsWith('END\n'), 'output is not cut off');
    }
  }
});

test('the final mix is 48 kHz stereo on every ffmpeg build', async (t) => {
  if (!ffmpegBin()) { t.skip('no ffmpeg'); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flexit-mix-'));
  const music = [0, 1].map((k) => Float32Array.from({ length: SR * 5 }, (_, i) => 0.3 * Math.sin(i * 0.03 * (k + 1))));
  const w = readWav((await mixdown({ duration: 4, music, workDir: dir })).file);
  assert.equal(w.channels.length, 2);
  assert.equal(w.rate, SR);
  fs.rmSync(dir, { recursive: true, force: true });
});
