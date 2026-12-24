import fs from 'node:fs';
import path from 'node:path';
import { loadTimeline, resolveTiming, FORMATS, PACING, loadConfig } from './timeline.js';
import { prepare, pageHtml } from './compose.js';
import { launchBrowser, openPage, frameJpeg } from './browser.js';
import { voiceScenes } from './audio/voice.js';
import { renderMusic } from './audio/music.js';
import { renderSfx } from './audio/sfx.js';
import { mixdown, loadMusicFile } from './audio/mix.js';
import { writeWav } from './audio/wav.js';
import { buildCues, readingCues, translatedClips, writeSrt, writeVtt, sceneWords } from './captions.js';
import { runChecks, readingNeed } from './checks.js';
import { writeCredits } from './kit.js';
import { ffmpeg, ffmpegPipe, mkdirp, log, FlexitError, cpuCount, cacheRoot, writeJSON, readJSON, exists, c, probe } from './util.js';

/** Load a timeline and resolve voice, timing and captions. Shared by render, preview and check. */
export async function plan(file, opts = {}) {
  const { tl, errors, warnings } = loadTimeline(file, opts);
  for (const w of warnings) log.warn(w);
  if (errors.length) throw new FlexitError(`Timeline has ${errors.length} problem${errors.length > 1 ? 's' : ''}:\n  - ${errors.join('\n  - ')}`);
  const outDir = mkdirp(path.resolve(opts.out || tl.base));
  const workDir = mkdirp(path.join(outDir, 'work'));
  const cacheDir = cacheRoot();
  const cfg = loadConfig(tl.base).data;
  let voice = { clips: {} };
  if (tl.audio.voice.enabled && tl.scenes.some((s) => s.vo)) voice = await voiceScenes(tl, cacheDir, { ...(cfg.pronounce || {}), ...(tl.pronounce || {}) });
  const durations = Object.fromEntries(Object.entries(voice.clips).map(([k, v]) => [k, v.dur]));
  const notes = resolveTiming(tl, durations);
  for (const n of notes) log.info(n);
  const termTitle = cfg.terminalTitle || (tl.brand.name ? tl.brand.name.toLowerCase().replace(/\s+/g, '-') : 'zsh');
  let cues, voWords, prep, extra, capClips = {};
  const build = async () => {
    // a scene can switch its burned-in captions off ("captions": false) when its own text is the caption
    const quiet = new Set(tl.scenes.filter((s) => s.captions === false || (s.captions !== true && (s.type === 'slam' || (s.type === 'title' && s.sync)) && !tl.captions.lines)).map((s) => s.id));
    // translated captions replace the spoken words on screen; the voice stays as it is
    capClips = tl.captions.lines ? translatedClips(voice.clips, tl.captions.lines) : voice.clips;
    cues = tl.captions.enabled ? buildCues(tl, capClips).filter((q) => !quiet.has(q.scene)) : [];
    voWords = sceneWords(tl, voice.clips);
    prep = await prepare(tl, { workDir, cacheDir });
    extra = { cues, voWords, termTitle };
  };
  await build();
  // Autofit: give any scene whose text cannot be read in time the extra beats it needs.
  if (opts.autofit !== false) {
    const browser = await launchBrowser();
    try {
      for (let pass = 0; pass < 3; pass++) {
        const fmt = tl.formats[0];
        const { page, context } = await openPage(browser, pageHtml(tl, prep, extra, fmt), { w: FORMATS[fmt].w, h: FORMATS[fmt].h, scale: 0.25 });
        const R = await page.evaluate(() => window.FX.readables);
        await context.close();
        const need = {};
        for (const r of R) {
          if (r.caption) continue;
          // text that leaves before its scene ends is timed by the voice; a longer scene would not hold it
          const sc = tl.scenes.find((x) => x.id === r.scene);
          if (r.spoken && r.end < sc.start + sc.dur - 0.5) continue;
          const deficit = readingNeed(r) - (r.end - r.start);
          if (deficit > 0.02) need[r.scene] = Math.max(need[r.scene] || 0, deficit);
        }
        if (!Object.keys(need).length) break;
        for (const [id, d] of Object.entries(need)) {
          const s = tl.scenes.find((x) => x.id === id);
          const { grid } = PACING[tl.pacing];
          const add = Math.ceil(d / tl.beat / grid) * grid;
          s.beats = s.beats + add; s.duration = undefined;
          log.info(`scene ${id}: +${add} beat${add === 1 ? '' : 's'} so its text can be read`);
        }
        resolveTiming(tl, durations);
        await build();
      }
    } finally { await browser.close(); }
  }
  return { tl, voice, capClips, cues, voWords, prep, outDir, workDir, cacheDir, cfg, extra };
}

function dropAndOutro(tl) {
  const drop = tl.scenes.find((s) => s.drop) || (tl.duration > 8 && tl.scenes[1]) || null;
  const last = tl.scenes[tl.scenes.length - 1];
  const outro = last.type === 'outro' || tl.scenes.length > 2 ? last : null;
  return { dropAt: drop ? drop.start : 0, outroAt: outro ? outro.start : null };
}

function posterTime(tl, events) {
  const p = tl.poster;
  const pick = (s, at) => s.start + Math.min(s.dur - 0.3, at != null ? (at <= 1 ? at * s.dur : at) : s.dur * 0.82);
  if (p && p.scene) { const s = tl.scenes.find((x) => x.id === p.scene); if (s) return pick(s, p.at); }
  if (typeof p === 'number') return p;
  const s = tl.scenes.find((x) => x.poster) || tl.scenes[0];
  void events;
  return pick(s);
}

/** Capture one format to an mp4 (video only), frame 0 replaced by the poster frame. */
async function captureFormat(browser, html, fmt, tl, { workDir, workers, posterT, draft }) {
  const f = FORMATS[fmt];
  const scale = draft ? 0.5 : 1;
  const total = tl.frames;
  const n = Math.max(1, Math.min(workers, Math.ceil(total / 30)));
  const per = Math.ceil(total / n);
  const segs = [];
  const t0 = Date.now();
  let done = 0;
  const tick = () => { done++; if (done % 30 === 0 || done === total) process.stdout.isTTY && process.stdout.write(`\r  ${c.dim(`${fmt}: ${done}/${total} frames`)}   `); };
  const jobs = Array.from({ length: n }, async (_, k) => {
    const a = k * per, b = Math.min(total, a + per);
    if (a >= b) return;
    const seg = path.join(workDir, `seg-${fmt}-${k}.mp4`);
    segs[k] = seg;
    const { page, context, cdp } = await openPage(browser, html, { w: f.w, h: f.h, scale });
    const enc = ffmpegPipe(['-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(tl.fps), '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', draft ? '26' : '18', '-pix_fmt', 'yuv420p', '-g', String(tl.fps * 2), '-r', String(tl.fps), seg]);
    for (let i = a; i < b; i++) {
      const t = i === 0 ? posterT : i / tl.fps;
      await page.evaluate((tt) => window.FX.seek(tt), t);
      await enc.write(await frameJpeg(cdp, draft ? 80 : 93));
      tick();
    }
    await enc.end();
    await context.close();
  });
  await Promise.all(jobs);
  if (process.stdout.isTTY) process.stdout.write('\r');
  const list = path.join(workDir, `segs-${fmt}.txt`);
  fs.writeFileSync(list, segs.filter(Boolean).map((s) => `file '${s.replace(/'/g, "'\\''")}'`).join('\n'));
  const video = path.join(workDir, `video-${fmt}.mp4`);
  await ffmpeg(['-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', video]);
  for (const s of segs) if (s) fs.unlinkSync(s);
  log.info(`${fmt}: ${total} frames in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  return video;
}

async function stillJpeg(browser, html, fmt, t, file) {
  const f = FORMATS[fmt];
  const { page, context } = await openPage(browser, html, { w: f.w, h: f.h });
  await page.evaluate((tt) => window.FX.seek(tt), t);
  await page.screenshot({ path: file, type: 'jpeg', quality: 92 });
  await context.close();
}

export async function readmeGif(src, outDir, { maxBytes = 8 * 1024 * 1024 } = {}) {
  const gif = path.join(outDir, 'readme.gif');
  // Grain and dither noise are what make GIFs huge: smooth them out first, then shrink until it fits.
  const tries = [[800, 12, 128], [720, 12, 128], [640, 10, 96], [560, 10, 96], [480, 8, 64], [400, 8, 48]];
  for (const [w, fps, colors] of tries) {
    await ffmpeg(['-y', '-i', src, '-vf', `fps=${fps},scale=${w}:-2:flags=lanczos,hqdn3d=6:6:8:8,split[a][b];[a]palettegen=max_colors=${colors}:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle`, '-loop', '0', gif]);
    if (fs.statSync(gif).size <= maxBytes) return { file: gif, width: w, fps };
  }
  return { file: gif, width: 400, fps: 8 };
}

export async function render(file, opts = {}) {
  const T0 = Date.now();
  const P = await plan(file, opts);
  const { tl, voice, cues, prep, outDir, workDir, extra } = P;
  log.step(`${c.bold(tl.brand.name)}: ${tl.scenes.length} scenes, ${tl.duration.toFixed(2)}s at ${tl.audio.music.bpm} bpm, ${tl.formats.join(' + ')}${tl.draft ? c.yellow(' (draft)') : ''}`);

  const browser = await launchBrowser();
  try {
    // 1. events from the composition (same for every format)
    const html0 = pageHtml(tl, prep, extra, tl.formats[0]);
    const probePage = await openPage(browser, html0, { w: FORMATS[tl.formats[0]].w, h: FORMATS[tl.formats[0]].h });
    const events = await probePage.page.evaluate(() => window.FX.events);
    await probePage.context.close();

    // 2. audio
    log.step('Audio: score, sound design, mix');
    const { dropAt, outroAt } = dropAndOutro(tl);
    let music = null, key = tl.audio.music.key || 'C major';
    if (tl.audio.music.enabled) {
      if (tl.audio.music.source === 'file') music = await loadMusicFile(path.resolve(tl.base, tl.audio.music.file), tl.duration, workDir, tl.audio.music.offset);
      else { const m = renderMusic({ duration: tl.duration, bpm: tl.audio.music.bpm, mood: tl.audio.music.mood, key: tl.audio.music.key, seed: tl.audio.music.seed, dropAt, outroAt }); music = m.bus; key = m.key; log.info(`score: ${tl.audio.music.mood}, ${m.key}, ${tl.audio.music.bpm} bpm, drop at ${dropAt.toFixed(2)}s`); }
    }
    const sfx = tl.audio.sfx ? renderSfx(events, tl.duration, { key, seed: tl.audio.music.seed }) : null;
    if (opts.stems) {
      if (music) writeWav(path.join(workDir, 'stem-music.wav'), music);
      if (sfx) writeWav(path.join(workDir, 'stem-sfx.wav'), sfx);
    }
    const vo = tl.scenes.filter((s) => voice.clips[s.id]).map((s) => ({ file: voice.clips[s.id].file, at: s.voAt }));
    const mix = await mixdown({ duration: tl.duration, music, sfx, vo, workDir, lufs: tl.audio.lufs });

    // 3. captions files
    if (tl.captions.enabled && Object.keys(voice.clips).length) { const rc = readingCues(tl, P.capClips), tag = tl.captions.lines ? `.${tl.captions.lang}` : ''; writeSrt(path.join(outDir, `captions${tag}.srt`), rc); writeVtt(path.join(outDir, `captions${tag}.vtt`), rc); }

    // 4. video per format
    const workers = opts.workers || Math.max(2, Math.min(6, cpuCount() - 1));
    const posterT = posterTime(tl, events);
    const outputs = {};
    for (const fmt of tl.formats) {
      log.step(`Rendering ${fmt} ${FORMATS[fmt].w}×${FORMATS[fmt].h} (${FORMATS[fmt].label})`);
      const html = pageHtml(tl, prep, extra, fmt);
      const video = await captureFormat(browser, html, fmt, tl, { workDir, workers, posterT, draft: tl.draft });
      const outFile = path.join(outDir, `${String(opts.name || 'flexit').replace(/[^\w.-]+/g, '-').replace(/^\.+/, '') || 'flexit'}-${fmt}.mp4`);
      const a = ['-y', '-i', video, '-i', mix.file, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-af', 'apad', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-t', (tl.frames / tl.fps).toFixed(4), '-movflags', '+faststart'];
      if (cues.length && opts.softSubs !== false) { /* soft subs only for mkv/mov; mp4 keeps burned captions + sidecar files */ }
      await ffmpeg([...a, outFile]);
      fs.unlinkSync(video);
      const poster = path.join(outDir, `poster-${fmt}.jpg`);
      await stillJpeg(browser, html, fmt, posterT, poster);
      outputs[fmt] = { video: outFile, poster };
      log.ok(`${path.relative(process.cwd(), outFile)}`);
    }

    // 5. README loop
    let gif = null;
    if (opts.gif !== false) {
      const src = outputs.landscape?.video || outputs[tl.formats[0]].video;
      gif = await readmeGif(src, outDir);
      const mp4 = path.join(outDir, 'readme.mp4');
      await ffmpeg(['-y', '-i', src, '-an', '-vf', 'scale=1280:-2', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '24', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', mp4]);
      log.ok(`readme.gif (${gif.width}px, ${(fs.statSync(gif.file).size / 1048576).toFixed(1)} MB) and readme.mp4`);
    }

    // 6. manifest, credits, checks
    const manifest = {
      generator: 'flexit', version: 1, title: tl.brand.name, duration: tl.duration, fps: tl.fps, bpm: tl.audio.music.bpm, key,
      voice: voice.provider ? { provider: voice.provider, voice: voice.voice } : null,
      music: tl.audio.music.enabled ? (tl.audio.music.source === 'file' ? { file: tl.audio.music.file, credit: tl.audio.music.credit } : { generated: true, mood: tl.audio.music.mood }) : null,
      scenes: tl.scenes.map((s) => ({ id: s.id, type: s.type, start: s.start, dur: s.dur, vo: s.vo || null, chapter: s.chapter || null, title: [s.heading, s.title, s.text].find((x) => typeof x === 'string' && x.trim())?.replace(/[*_=]/g, '').split('\n')[0].slice(0, 60) || null })),
      outputs: Object.fromEntries(Object.entries(outputs).map(([k, v]) => [k, { video: path.basename(v.video), poster: path.basename(v.poster) }])),
      captions: cues.length ? { srt: `captions${tl.captions.lines ? `.${tl.captions.lang}` : ''}.srt`, vtt: `captions${tl.captions.lines ? `.${tl.captions.lang}` : ''}.vtt`, cues: cues.length, ...(tl.captions.lines ? { language: tl.captions.lang } : {}) } : null,
      readme: gif ? { gif: 'readme.gif', mp4: 'readme.mp4' } : null,
    };
    writeJSON(path.join(outDir, 'flexit.json'), manifest);
    writeCredits(outDir, tl, manifest);
    log.step('Checks');
    const report = await runChecks(P, { browser, outputs, gif, events });
    log[report.errors ? 'err' : 'ok'](`${report.errors} error${report.errors === 1 ? '' : 's'}, ${report.warnings} warning${report.warnings === 1 ? '' : 's'} → check-report.md`);
    log.ok(`Done in ${((Date.now() - T0) / 1000).toFixed(0)}s → ${path.relative(process.cwd(), outDir) || '.'}`);
    return { outputs, report, manifest };
  } finally {
    await browser.close();
  }
}

/** Stills for review: every scene at its settled point plus every transition midpoint. */
export async function preview(file, opts = {}) {
  return stills(await plan(file, { ...opts, voice: opts.voice }), opts);
}

/** Stills from a resolved plan. moments: three points inside each scene, to judge how it builds. */
export async function stills(P, opts = {}) {
  const { tl, prep, outDir, extra } = P;
  const dir = mkdirp(path.join(outDir, 'preview'));
  const browser = await launchBrowser();
  const files = [];
  try {
    const fmts = opts.formats ? tl.formats : tl.formats;
    for (const fmt of fmts) {
      const html = pageHtml(tl, prep, extra, fmt);
      const f = FORMATS[fmt];
      const { page, context } = await openPage(browser, html, { w: f.w, h: f.h, scale: 0.5 });
      const times = [];
      if (opts.at != null) times.push({ t: +opts.at, name: `t${(+opts.at).toFixed(2)}` });
      else {
        const sc = await page.evaluate(() => window.FX.scenes);
        sc.forEach((s, i) => {
          if (i > 0 && s.tin) times.push({ t: s.start, name: `${String(i).padStart(2, '0')}x${String(i + 1).padStart(2, '0')}-cut` });
          if (opts.moments) [0.12, 0.4, 0.68].forEach((p, k) => times.push({ t: s.start + s.dur * p, name: `${String(i + 1).padStart(2, '0')}-${s.id}-${k + 1}` }));
          times.push({ t: s.start + s.dur - (s.tout || 0) / 2 - 0.2, name: `${String(i + 1).padStart(2, '0')}-${s.id}` });
        });
      }
      for (const { t, name } of times) {
        await page.evaluate((tt) => window.FX.seek(tt), t);
        const fp = path.join(dir, `${fmt}-${name}.jpg`);
        await page.screenshot({ path: fp, type: 'jpeg', quality: 85 });
        files.push(fp);
      }
      if (fmt === 'vertical' && opts.at == null) {
        // safe-zone overlay on the busiest settled still
        await page.evaluate(() => { const o = document.createElement('div'); o.style.cssText = 'position:absolute;inset:0;z-index:999;pointer-events:none'; o.innerHTML = '<div style="position:absolute;left:0;right:0;top:0;height:13%;background:rgba(255,0,80,.35)"></div><div style="position:absolute;left:0;right:0;bottom:0;height:20%;background:rgba(255,0,80,.35)"></div><div style="position:absolute;right:0;width:140px;top:50%;bottom:20%;background:rgba(255,0,80,.35)"></div>'; document.getElementById('stage').appendChild(o); });
        const sc = await page.evaluate(() => window.FX.scenes);
        const mid = sc[Math.min(1, sc.length - 1)];
        await page.evaluate((tt) => window.FX.seek(tt), mid.start + mid.dur * 0.7);
        const fp = path.join(dir, 'vertical-safezones.jpg');
        await page.screenshot({ path: fp, type: 'jpeg', quality: 85 });
        files.push(fp);
      }
      await context.close();
    }
    // contact sheet per format
    for (const fmt of fmts) {
      const mine = files.filter((f) => path.basename(f).startsWith(fmt + '-') && !f.includes('safezones'));
      if (mine.length < 2) continue;
      const cols = { vertical: 6, portrait: 5, square: 4 }[fmt] || 4;
      const sheet = path.join(dir, `sheet-${fmt}.jpg`);
      const w = { vertical: 270, portrait: 320, square: 400 }[fmt] || 480;
      await ffmpeg(['-y', ...mine.flatMap((m) => ['-i', m]), '-filter_complex', `${mine.map((_, i) => `[${i}:v]scale=${w}:-2,pad=iw+8:ih+8:4:4:color=0x222222[v${i}]`).join(';')};${mine.map((_, i) => `[v${i}]`).join('')}xstack=inputs=${mine.length}:layout=${mine.map((_, i) => `${i % cols === 0 ? '0' : Array.from({ length: i % cols }, (_, k) => `w${k}`).join('+')}_${Math.floor(i / cols) === 0 ? '0' : Array.from({ length: Math.floor(i / cols) }, (_, k) => `h${k * cols}`).join('+')}`).join('|')}:fill=0x111111`, '-frames:v', '1', '-q:v', '3', sheet]);
      files.push(sheet);
    }
  } finally { await browser.close(); }
  log.ok(`${files.length} stills → ${path.relative(process.cwd(), dir)}`);
  return files;
}

export { exists, probe };

/**
 * A 1280x720 YouTube thumbnail: the hook in huge type in the brand's fonts and colors, beside a
 * product screenshot when one is given. Built as a one-scene timeline so it shares every rule
 * (fonts, contrast, safe area) with the video, then scaled down to the size YouTube asks for.
 */
export async function thumbnail(file, { text, image, frame = 'browser', out } = {}) {
  const src = readJSON(file);
  const base = path.dirname(path.resolve(file));
  const first = (src.scenes || []).find((s) => s.type === 'title' && s.text);
  const hook = String(text || first?.text || src.brand?.tagline || '').trim();
  if (!hook) throw new FlexitError('A thumbnail needs words', 'Pass --text "three to five words", the hook a viewer should read at a glance.');
  if (hook.split(/\s+/).length > 7) log.warn('thumbnails read best with five words or fewer');
  const scene = image ? { type: 'screen', id: 'thumb', heading: hook, headingSize: 1.75, image, frame, beats: 8 } : { type: 'title', id: 'thumb', text: hook, size: 2.1, lines: 3, align: 'left', beats: 8 };
  const dest = path.resolve(out || path.join(base, 'thumbnail.jpg'));
  await oneFrame(file, scene, 'landscape', '1280:720', dest);
  const kb = fs.statSync(dest).size / 1024;
  if (kb > 2048) log.warn(`thumbnail is ${kb.toFixed(0)} KB; YouTube allows 2 MB`);
  return dest;
}

/** Render one scene, settled, to a still in the video's own look. Returns the text boxes in it. */
async function oneFrame(file, scene, fmt, size, dest) {
  const src = readJSON(file), base = path.dirname(path.resolve(file)), F = FORMATS[fmt];
  const tmp = path.join(base, '.still.json');
  writeJSON(tmp, { ...src, formats: [fmt], poster: undefined, look: { ...(src.look || {}), watermark: false }, captions: { enabled: false }, audio: { voice: { enabled: false }, music: { enabled: false } }, scenes: [scene] });
  const browser = await launchBrowser();
  try {
    const P = await plan(tmp, { formats: [fmt] });
    const html = pageHtml(P.tl, P.prep, P.extra, fmt);
    const { page, context } = await openPage(browser, html, { w: F.w, h: F.h, scale: 1 });
    const sc = await page.evaluate(() => window.FX.scenes);
    const at = sc[0].start + sc[0].dur * 0.85;
    await page.evaluate((tt) => window.FX.seek(tt), at);
    const boxes = await page.evaluate((tt) => window.FX.measure(tt), at);
    const png = path.join(P.outDir, 'work', 'thumb-full.png');
    await page.screenshot({ path: png, type: 'png' });
    await context.close();
    await ffmpeg(['-y', '-i', png, '-vf', `scale=${size}:flags=lanczos`, '-q:v', '2', dest]);
    return boxes;
  } finally {
    await browser.close();
    fs.rmSync(tmp, { force: true });
  }
}

/** The middle 3:4 of a 9:16 cover is what the Instagram profile grid shows. */
export const GRID = { top: 240, bottom: 1680 };

/**
 * A 1080x1920 reel cover: the hook in large type, kept inside the part the profile grid shows.
 * spec (cover.json): { "text", "image" } or { "scene": { a whole timeline scene } }.
 * Also writes cover-grid.jpg, the cover as the grid crops it.
 */
export async function cover(file, { spec, hook, out } = {}) {
  const text = String(spec?.text || hook || '').trim();
  if (!text && !spec?.scene) throw new FlexitError('A cover needs words', 'Add "text" to cover.json.');
  const scene = spec?.scene ? { ...spec.scene, id: 'cover', beats: 8, vo: undefined, sync: undefined }
    : { type: 'title', id: 'cover', text, size: 1.75, lines: 6, align: 'left', beats: 8, ...(spec?.image ? { bg: { image: spec.image, dim: spec.dim ?? 0.62 } } : {}) };
  const boxes = await oneFrame(file, scene, 'vertical', '1080:1920', path.resolve(out));
  const warnings = [];
  for (const b of boxes) if (b.visible && (b.y < GRID.top || b.y + b.h > GRID.bottom)) warnings.push(`"${b.text.slice(0, 40)}" is cut off in the profile grid`);
  const n = text.split(/\s+/).filter(Boolean).length;
  if (!spec?.scene && n > 9) warnings.push(`${n} words; under 7 reads at grid size. Set shorter "text" in cover.json`);
  await ffmpeg(['-y', '-i', path.resolve(out), '-vf', `crop=1080:${GRID.bottom - GRID.top}:0:${GRID.top}`, '-q:v', '3', path.resolve(out).replace(/\.jpg$/, '-grid.jpg')]);
  return { file: path.resolve(out), warnings };
}
