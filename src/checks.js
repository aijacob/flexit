/* Quality gates. Nothing here relies on someone eyeballing stills: every rule is measured. */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { FORMATS, sceneText } from './timeline.js';
import { pageHtml } from './compose.js';
import { openPage } from './browser.js';
import { decodePng } from './png.js';
import { scan } from './redact.js';
import { ffmpeg, requireFfmpeg, words, writeJSON } from './util.js';
import { spokenRepeats } from './audio/voice.js';

/** Seconds a piece of text must stay up. Text the voice says as it lands only has to be recognised. */
export function readingNeed(r) {
  const n = words(r.text).length;
  return r.spoken ? Math.max(0.3, 0.1 * n + 0.1) : Math.max(0.7, 0.3 * n + 0.2);
}
const LIMITS = {
  gif: 10 * 1024 * 1024,
  x: { bytes: 512 * 1024 * 1024, sec: 140 },
  linkedin: { bytes: 5 * 1024 ** 3, sec: 600 },
  tiktok: { bytes: 287 * 1024 * 1024, sec: 600 },
  discordFree: 10 * 1024 * 1024,
};

function parseRgb(s) {
  const m = String(s).match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
  return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 };
}
const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
const lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

function overlap(a, b) {
  const x = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const y = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return x * y;
}
const contains = (a, b) => b.x >= a.x - 1 && b.y >= a.y - 1 && b.x + b.w <= a.x + a.w + 1 && b.y + b.h <= a.y + a.h + 1;

export async function runChecks(P, { browser, outputs = {}, gif = null } = {}) {
  const { tl, prep, extra, outDir, voice, cues, cfg } = P;
  const issues = [];
  const add = (level, code, msg, more = {}) => issues.push({ level, code, msg, ...more });

  // ---------- reading time (format independent) ----------
  let readables = [];
  for (const [fi, fmt] of tl.formats.entries()) {
    const f = FORMATS[fmt];
    const html = pageHtml(tl, prep, extra, fmt);
    const { page, context } = await openPage(browser, html, { w: f.w, h: f.h, scale: 0.5 });
    const R = await page.evaluate(() => window.FX.readables);
    const scenes = await page.evaluate(() => window.FX.scenes);
    if (fi === 0) {
      readables = R;
      for (const r of R) {
        if (r.caption) continue;
        const n = words(r.text).length;
        const need = readingNeed(r);
        const have = r.end - r.start;
        if (have + 0.02 < need) {
          const sc = tl.scenes.find((s) => s.id === r.scene);
          const beats = Math.ceil((need - have) / tl.beat);
          add('error', 'reading-time', `"${r.text.slice(0, 60)}" is readable for ${have.toFixed(2)}s but needs ${need.toFixed(2)}s (${n} words)`, { scene: r.scene, fix: `give scene "${sc?.id}" ${beats} more beat${beats > 1 ? 's' : ''}, or cut words` });
        }
      }
      const dom = await page.evaluate(() => { const all = []; for (const s of window.FX.scenes) all.push(s.id); return document.getElementById('stage').innerText; });
      P._domText = dom;
    }
    // ---------- layout per format ----------
    const safe = await page.evaluate(() => window.FX.safe);
    const samples = [];
    for (const s of scenes) samples.push({ t: s.start + s.dur - (s.tout || 0) / 2 - 0.12, scene: s.id });
    for (const q of cues) samples.push({ t: (q.start + q.end) / 2, cue: true });
    const seen = new Set();
    for (const smp of samples) {
      await page.evaluate((t) => window.FX.seek(t), smp.t);
      const boxes = (await page.evaluate((t) => window.FX.measure(t), smp.t)).filter((b) => b.visible && b.w > 0 && b.h > 0);
      for (const b of boxes) {
        const key = `${fmt}:${b.i}`;
        const where = b.caption ? 'caption' : `scene "${b.scene}"`;
        const label = `"${b.text.slice(0, 48)}${b.text.length > 48 ? '…' : ''}"`;
        if (!seen.has(key)) {
          seen.add(key);
          if (b.x < -1 || b.y < -1 || b.x + b.w > f.w + 1 || b.y + b.h > f.h + 1) add('error', 'off-frame', `${label} runs off the ${fmt} frame`, { format: fmt, scene: b.scene, fix: 'shorten the text or lower its size' });
          else if (fmt === 'vertical' && !b.caption && (b.y < f.h * 0.13 - 1 || b.y + b.h > f.h * 0.80 + 1)) add('error', 'safe-zone', `${label} sits under the Reels/TikTok interface (${Math.round(b.y / f.h * 100)}%–${Math.round((b.y + b.h) / f.h * 100)}% of the height; keep 13%–80%)`, { format: fmt, scene: b.scene });
          else if (fmt === 'vertical' && b.y + b.h > f.h * 0.5 && b.x + b.w > f.w - 140) add('error', 'safe-zone', `${label} reaches under the like/comment buttons (right 140px of the lower half)`, { format: fmt, scene: b.scene });
          else if (fmt !== 'vertical' && (b.x < f.w * 0.035 || b.x + b.w > f.w * 0.965 || b.y < f.h * 0.035 || b.y + b.h > f.h * 0.965)) add('warn', 'title-safe', `${label} is inside the outer 3.5% margin on ${fmt}`, { format: fmt, scene: b.scene });
          if (b.overflowX) add('error', 'overflow', `${label} overflows its box on ${fmt}`, { format: fmt, scene: b.scene });
          const minPx = fmt === 'vertical' ? 26 : 22;
          if (b.fontSize < minPx && !b.caption) add('warn', 'small-text', `${label} is ${Math.round(b.fontSize)}px on ${fmt}; under ${minPx}px is hard to read on a phone`, { format: fmt, scene: b.scene });
          // contrast: screenshot the box with its text hidden, compare against every text colour in it
          try {
            await page.evaluate((ids) => window.FX.hideText(ids, true), [b.i]);
            const clip = { x: Math.max(0, b.x), y: Math.max(0, b.y), width: Math.max(1, Math.min(b.w, f.w - Math.max(0, b.x))), height: Math.max(1, Math.min(b.h, f.h - Math.max(0, b.y))) };
            const png = await page.screenshot({ clip, type: 'png' });
            await page.evaluate((ids) => window.FX.hideText(ids, false), [b.i]);
            const { px } = decodePng(png);
            const L = [];
            for (let k = 0; k < px.length; k += 16) L.push(lum(px[k], px[k + 1], px[k + 2]));
            L.sort((x, y) => x - y);
            const p10 = L[Math.floor(L.length * 0.1)], p50 = L[Math.floor(L.length * 0.5)], p90 = L[Math.floor(L.length * 0.9)];
            const large = b.fontSize >= 24 || (b.fontSize >= 18.66 && b.weight >= 700);
            const need = large ? 3 : 4.5;
            for (const entry of b.colors.length ? b.colors : [b.color]) {
              const [col, solid] = entry.split('|');
              const c = parseRgb(col);
              if (!c || c.a < 0.2) continue;
              const lt = lum(c.r, c.g, c.b);
              if (solid) {
                const s = parseRgb(solid);
                const r = ratio(lt, lum(s.r, s.g, s.b));
                if (r < need) add('error', 'contrast', `${label} contrast ${r.toFixed(2)}:1 against its own ${solid} fill on ${fmt} (needs ${need}:1)`, { format: fmt, scene: b.scene, fix: 'pick an accent colour that contrasts with the text on it' });
                continue;
              }
              const med = ratio(lt, p50);
              const worst = Math.min(ratio(lt, p10), ratio(lt, p90));
              if (med < need) add('error', 'contrast', `${label} contrast ${med.toFixed(2)}:1 on ${fmt} (needs ${need}:1) for colour ${col}`, { format: fmt, scene: b.scene, fix: 'darken the background behind it, add a scrim, or change the text colour' });
              else if (worst < need * 0.8) add('warn', 'contrast', `${label} drops to ${worst.toFixed(2)}:1 over the busiest part of its background on ${fmt}`, { format: fmt, scene: b.scene });
            }
          } catch (e) { add('warn', 'contrast', `could not measure contrast for ${label}: ${e.message}`, { format: fmt }); }
        }
      }
      // collisions at this instant
      for (let a = 0; a < boxes.length; a++) for (let z = a + 1; z < boxes.length; z++) {
        const A = boxes[a], Z = boxes[z];
        if (contains(A, Z) || contains(Z, A)) continue;
        const ov = overlap(A, Z);
        const small = Math.min(A.w * A.h, Z.w * Z.h);
        if (ov > small * 0.08) {
          const k = `col:${fmt}:${A.i}:${Z.i}`;
          if (seen.has(k)) continue; seen.add(k);
          add(A.caption || Z.caption ? 'error' : 'warn', 'collision', `"${A.text.slice(0, 30)}" overlaps "${Z.text.slice(0, 30)}" on ${fmt}${A.caption || Z.caption ? ' (subtitle covers content)' : ''}`, { format: fmt, scene: A.scene || Z.scene });
        }
      }
    }
    void safe;
    await context.close();
  }

  // ---------- captions ----------
  for (const q of cues) {
    const text = q.words.map((w) => w.text).join(' ');
    const d = q.end - q.start;
    const tight = tl.pacing === 'tight'; // reel captions are glanced at while the words are heard
    if (d < (tight ? 0.45 : 0.7)) add('warn', 'caption-time', `subtitle "${text}" shows for only ${d.toFixed(2)}s`);
    if (text.length / d > (tight ? 27 : 22)) add('warn', 'caption-speed', `subtitle "${text}" reads at ${(text.length / d).toFixed(0)} chars/sec (aim for under ${tight ? 25 : 20})`);
  }
  if (tl.audio.voice.enabled && tl.scenes.some((s) => s.vo) && tl.captions.enabled === false) add('warn', 'captions-off', 'voiceover is on but subtitles are off; most feeds autoplay muted');

  // ---------- secrets and personal data ----------
  const allow = [tl.brand.url, tl.brand.handle, tl.brand.install, cfg.email, ...(cfg.allow || [])].filter(Boolean);
  const texts = [
    ...tl.scenes.map((s) => [s.id, sceneText(s) + '\n' + (s.vo || '')]),
    ...Object.entries(prep.term).map(([id, cmds]) => [id, cmds.map((c) => c.command + '\n' + c.lines.map((l) => l.spans.map((x) => x.text).join('')).join('\n')).join('\n')]),
    ['dom', P._domText || ''],
  ];
  // Text inside screenshots and images is only visible to OCR.
  const imageFiles = Object.values(prep.assets || {}).map((u) => { try { return decodeURIComponent(String(u).replace(/^\/__fs\//, '')); } catch { return null; } }).filter((f) => f && /\.(png|jpe?g|webp)$/i.test(f));
  if (imageFiles.length) {
    const ocr = ocrImages(imageFiles);
    if (ocr) for (const [f, t] of ocr) texts.push([`image ${path.basename(f)}`, t]);
    else add('info', 'ocr', `${imageFiles.length} screenshot${imageFiles.length > 1 ? 's were' : ' was'} not scanned for secrets or personal data (install tesseract to enable it)`);
  }
  const seenHit = new Set();
  for (const [id, t] of texts) for (const h of scan(t, { allow })) {
    const k = h.label + h.value; if (seenHit.has(k)) continue; seenHit.add(k);
    add(h.kind === 'secret' ? 'error' : 'warn', h.kind, `${h.label} in ${id === 'dom' ? 'the rendered frames' : id.startsWith('image ') ? id : `scene "${id}"`}: ${h.kind === 'secret' ? h.value.slice(0, 6) + '…' : h.value}`, { scene: id, fix: h.kind === 'secret' ? 'remove it and re-record; rotate the key if it was real' : 'swap in a placeholder unless it is yours to show (add it to "allow" in flexit.config.json)' });
  }

  // ---------- rendered files ----------
  const bin = requireFfmpeg();
  for (const [fmt, o] of Object.entries(outputs)) {
    const r = spawnSync(bin, ['-hide_banner', '-loglevel', 'error', '-i', o.video, '-map', '0:v:0', '-c', 'copy', '-f', 'framecrc', '-'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const frames = (r.stdout || '').split('\n').filter((l) => /^\s*0,/.test(l)).length;
    if (Math.abs(frames - tl.frames) > 1) add('error', 'frames', `${fmt}: ${frames} frames, expected ${tl.frames}`, { format: fmt });
    const size = fs.statSync(o.video).size;
    if (size > LIMITS.x.bytes) add('error', 'size', `${fmt} is ${(size / 1048576).toFixed(0)} MB, over X's 512 MB limit`, { format: fmt });
    if (size > LIMITS.discordFree) add('info', 'size', `${fmt} is ${(size / 1048576).toFixed(1)} MB; Discord free accounts cap uploads at 10 MB`, { format: fmt });
    if (tl.duration > LIMITS.x.sec) add('warn', 'length', `${tl.duration.toFixed(0)}s is over X's 140s limit`, { format: fmt });
    for (const q of videoQc(o.video, { duration: tl.duration, sound: tl.audio.voice.enabled || tl.audio.music.enabled })) add(q.level, q.kind, `${fmt}: ${q.msg}`, { format: fmt, fix: q.fix });
  }
  const anyVideo = Object.values(outputs)[0]?.video;
  if (anyVideo) {
    const err = await ffmpeg(['-i', anyVideo, '-map', '0:a:0', '-af', 'ebur128=peak=true', '-f', 'null', '-']);
    const I = +(err.match(/I:\s+(-?[\d.]+) LUFS/g)?.pop()?.match(/-?[\d.]+/)?.[0] ?? NaN);
    const TP = +(err.match(/Peak:\s+(-?[\d.]+) dBFS/g)?.pop()?.match(/-?[\d.]+/)?.[0] ?? NaN);
    P._loudness = { I, TP };
    if (Number.isFinite(I) && Math.abs(I - tl.audio.lufs) > 1.5) add('warn', 'loudness', `integrated loudness ${I} LUFS, target ${tl.audio.lufs}`);
    if (Number.isFinite(TP) && TP > -0.9) add('warn', 'true-peak', `true peak ${TP} dBFS; keep under -1 dBFS so platforms do not clip it`);
  }
  if (gif && fs.statSync(gif.file).size > LIMITS.gif) add('error', 'gif-size', `readme.gif is ${(fs.statSync(gif.file).size / 1048576).toFixed(1)} MB; GitHub will not render images over 10 MB`);

  // ---------- voice ----------
  // ---------- spoken repeats (brand names that sound like a phrase in the same line) ----------
  const pron = { ...(cfg.pronounce || {}), ...(tl.pronounce || {}) };
  // a translation is often longer than the words it covers; nobody reads faster because of it
  if (tl.captions.lines && tl.captions.enabled) for (const s of tl.scenes) {
    const line = String(tl.captions.lines[s.id] || '').trim(), clip = P.voice?.clips?.[s.id];
    if (s.vo && !line) { add('error', 'caption-missing', `scene "${s.id}" has no ${tl.captions.lang} caption`, { scene: s.id }); continue; }
    const cps = clip ? line.length / Math.max(0.5, clip.dur) : 0;
    if (cps > 22) add('warn', 'caption-speed', `the ${tl.captions.lang} caption in scene "${s.id}" runs at ${cps.toFixed(0)} characters a second; over 20 is hard to read`, { scene: s.id, fix: 'shorten the translation' });
  }
  for (const s of tl.scenes) if (s.vo && tl.audio.voice.enabled) for (const r of spokenRepeats(s.vo, pron)) add('warn', 'vo-repeat', `voiceover in scene "${s.id}" says "${r}" twice once pronounced: "${s.vo}"`, { scene: s.id, fix: 'reword the line so the name and the phrase do not echo' });
  if (voice?.provider === 'system') add('warn', 'voice', 'voiceover used the operating system voice; install kokoro-js or set ELEVENLABS_API_KEY for a natural voice');

  const errors = issues.filter((i) => i.level === 'error').length;
  const warnings = issues.filter((i) => i.level === 'warn').length;
  const report = { errors, warnings, loudness: P._loudness || null, duration: tl.duration, formats: tl.formats, issues };
  writeJSON(path.join(outDir, 'check-report.json'), report);
  fs.writeFileSync(path.join(outDir, 'check-report.md'), toMarkdown(report, tl));
  return report;
}

/**
 * Checks on the encoded file itself, the way a viewer meets it: a picture that holds still too long,
 * black gaps between scenes (media that never loaded), and a missing or silent soundtrack.
 * Thresholds are set so film grain and slow background drift do not count as movement.
 */
export function videoQc(file, { duration = 0, sound = true, maxStill = 3.2 } = {}) {
  const out = [];
  const r = spawnSync(requireFfmpeg(), ['-hide_banner', '-i', file, '-vf', `freezedetect=n=0.003:d=${maxStill},blackdetect=d=0.4:pix_th=0.06`, '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 300000 });
  const err = r.stderr || '';
  const starts = [...err.matchAll(/freeze_start: ([\d.]+)/g)].map((m) => +m[1]);
  const durs = [...err.matchAll(/freeze_duration: ([\d.]+)/g)].map((m) => +m[1]);
  starts.forEach((st, i) => {
    const d = durs[i] ?? Math.max(0, duration - st);
    if (st > duration - 1.2) return; // the last frame of a video always holds
    out.push({ level: 'warn', kind: 'still', msg: `nothing on screen moves for ${d.toFixed(1)}s from ${st.toFixed(1)}s`, fix: 'cut the scene shorter, or give it a slow push, a highlight or the next line sooner' });
  });
  for (const m of err.matchAll(/black_start:([\d.]+) black_end:([\d.]+)/g)) {
    const a = +m[1], b = +m[2];
    if (a < 0.05 || b > duration - 0.1) continue; // fade from or to black at the very ends is a choice
    out.push({ level: 'error', kind: 'black', msg: `black for ${(b - a).toFixed(2)}s at ${a.toFixed(2)}s`, fix: 'usually media that did not load or a gap between scenes; check that scene' });
  }
  const hasAudio = /Stream #\d+:\d+.*Audio:/.test(err);
  const maxV = +(err.match(/max_volume: (-?[\d.]+) dB/)?.[1] ?? NaN);
  if (sound && !hasAudio) out.push({ level: 'error', kind: 'silent', msg: 'the video has no audio track', fix: 'render again; the mix step failed' });
  else if (sound && Number.isFinite(maxV) && maxV < -50) out.push({ level: 'error', kind: 'silent', msg: `the soundtrack is silent (peak ${maxV} dB)`, fix: 'check the voiceover and music settings' });
  return out;
}

function toMarkdown(r, tl) {
  const lines = [`# FlexIt check report`, '', `**${tl.brand.name}**, ${tl.duration.toFixed(2)}s, ${tl.formats.join(', ')}`, ''];
  lines.push(r.errors ? `**${r.errors} error(s)** must be fixed before posting.` : 'No errors. Safe to post.');
  if (r.loudness) lines.push('', `Loudness: ${r.loudness.I} LUFS integrated, ${r.loudness.TP} dBFS true peak.`);
  for (const level of ['error', 'warn', 'info']) {
    const list = r.issues.filter((i) => i.level === level);
    if (!list.length) continue;
    lines.push('', `## ${{ error: 'Errors', warn: 'Warnings', info: 'Notes' }[level]}`, '');
    for (const i of list) lines.push(`- **${i.code}**${i.format ? ` (${i.format})` : ''}: ${i.msg}${i.fix ? `. Fix: ${i.fix}` : ''}`);
  }
  return lines.join('\n') + '\n';
}

/** OCR the screenshots and images a video shows, so secrets or personal data inside pixels are caught too. */
export function ocrImages(files) {
  const which = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['tesseract'], { encoding: 'utf8' });
  if (which.status !== 0) return null;
  const out = [];
  for (const f of files) {
    const r = spawnSync('tesseract', [f, 'stdout', '--psm', '3'], { encoding: 'utf8', timeout: 60000, maxBuffer: 8 * 1024 * 1024 });
    if (r.status === 0 && r.stdout) out.push([f, r.stdout]);
  }
  return out;
}
