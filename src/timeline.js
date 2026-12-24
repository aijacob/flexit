import path from 'node:path';
import fs from 'node:fs';
import { readJSON, FlexitError, words, exists, MEDIA_EXT } from './util.js';
import { scriptOf } from './fonts.js';
import { isInside, projectRoot, LIMITS } from './safety.js';
import { stockStatus } from './stock.js';

export const FORMATS = {
  landscape: { w: 1920, h: 1080, label: '16:9', platforms: 'X, LinkedIn, YouTube, Product Hunt' },
  vertical: { w: 1080, h: 1920, label: '9:16', platforms: 'Reels, TikTok, Shorts, Stories' },
  square: { w: 1080, h: 1080, label: '1:1', platforms: 'LinkedIn feed, Instagram feed, X' },
  portrait: { w: 1080, h: 1350, label: '4:5', platforms: 'Instagram feed, LinkedIn feed, Facebook feed' },
};
export const FORMAT_ALIASES = { '16:9': 'landscape', '9:16': 'vertical', '1:1': 'square', '4:5': 'portrait', reels: 'vertical', tiktok: 'vertical', shorts: 'vertical', stories: 'vertical', youtube: 'landscape', feed: 'portrait' };

/** Design styles: how the video looks. Independent of tone (how it moves and sounds). */
export const STYLES = {
  studio: { bg: 'aura', grain: 0.03, caption: 'pop', label: 'Dark, studio-lit, polished product film' },
  minimal: { bg: 'solid', grain: 0, caption: 'clean', transition: 'fade', display: 'Inter', label: 'Quiet, lots of space, thin lines, no effects' },
  editorial: { bg: 'solid', grain: 0.03, caption: 'clean', transition: 'fade', display: 'Instrument Serif', label: 'Magazine serif headlines, rules, left-aligned' },
  kinetic: { bg: 'solid', grain: 0, caption: 'box', transition: 'cut', display: 'Archivo Black', flip: true, label: 'Huge type that fills the frame, color-block scene flips' },
  brutal: { bg: 'grid', grain: 0, caption: 'box', transition: 'cut', display: 'Archivo Black', label: 'Neo-brutalist: thick borders, hard shadows, flat color' },
  terminal: { bg: 'solid', grain: 0.04, caption: 'karaoke', transition: 'cut', display: 'JetBrains Mono', body: 'JetBrains Mono', scanlines: true, label: 'Retro CRT: mono type, scanlines, phosphor glow' },
};
export const CAPTION_STYLES = { box: 'Spoken word in a solid accent box (CapCut style)', karaoke: 'Words light up as they are said', single: 'One big word at a time', pop: 'Dark pill, spoken word in accent', clean: 'Plain white with shadow', loud: 'Heavy uppercase with outline' };

export const SCENE_TYPES = ['title', 'terminal', 'screen', 'flow', 'features', 'stat', 'chart', 'code', 'footage', 'quote', 'slam', 'strike', 'compare', 'path', 'chat', 'reveal', 'spotlight', 'checklist', 'rank', 'outro', 'html'];
export const TRANSITIONS = ['cut', 'fade', 'push', 'wipe', 'zoom', 'flash', 'rise', 'glitch', 'rgb-split', 'zoom-blur', 'light-leak', 'clock-wipe', 'pixelate', 'checkerboard', 'flip'];

/** Tone presets: defaults for look, motion, music and captions. Freeform tone text still flows to the agent. */
export const TONES = {
  default: { mood: 'uplifting', bpm: 118, display: 'Space Grotesk', body: 'Inter', transition: 'push', bg: 'aura', grain: 0.03, caption: 'pop', voice: 'af_heart', speed: 1.08 },
  polished: { mood: 'corporate', bpm: 104, display: 'Instrument Serif', body: 'Inter', transition: 'fade', bg: 'solid', grain: 0.03, caption: 'clean', voice: 'af_heart', speed: 1.0 },
  'yc-parody': { mood: 'corporate', bpm: 110, display: 'Inter', body: 'Inter', transition: 'cut', bg: 'solid', grain: 0.02, caption: 'clean', voice: 'af_heart', speed: 0.98 },
  chaotic: { mood: 'energetic', bpm: 132, display: 'Archivo Black', body: 'Inter', transition: 'flash', bg: 'grid', grain: 0.09, caption: 'loud', voice: 'af_heart', speed: 1.12 },
  deadpan: { mood: 'minimal', bpm: 92, display: 'Inter', body: 'Inter', transition: 'fade', bg: 'solid', grain: 0.02, caption: 'clean', voice: 'af_heart', speed: 0.95 },
  cinematic: { mood: 'cinematic', bpm: 96, display: 'Bebas Neue', body: 'Inter', transition: 'zoom', bg: 'spot', grain: 0.05, caption: 'clean', voice: 'af_heart', speed: 0.98 },
  'app-store': { mood: 'corporate', bpm: 112, display: 'Inter', body: 'Inter', transition: 'push', bg: 'solid', grain: 0.0, caption: 'pop', voice: 'af_heart', speed: 1.08 },
  chill: { mood: 'chill', bpm: 88, display: 'Space Grotesk', body: 'Inter', transition: 'fade', bg: 'aura', grain: 0.03, caption: 'clean', voice: 'af_heart', speed: 1.0 },
};

/** Seconds before and after each spoken line, and how much of a beat cuts snap to. */
export const PACING = { normal: { lead: 0.25, tail: 0.45, grid: 1 }, tight: { lead: 0.08, tail: 0.16, grid: 0.5 } };

export const DEFAULT_COLORS = { bg: '#0C0B10', fg: '#F6F3EC', accent: '#FF5B1F', accent2: '#B8F35A', muted: '#9A96A6', surface: '#17151D' };

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

export function loadConfig(dir) {
  for (const name of ['flexit.config.json', '.flexit.json']) {
    let d = path.resolve(dir);
    for (let i = 0; i < 6; i++) {
      const f = path.join(d, name);
      if (exists(f)) return { file: f, data: readJSON(f) };
      const up = path.dirname(d); if (up === d) break; d = up;
    }
  }
  return { file: null, data: {} };
}

/**
 * Files named in flexit.config.json, as seen from this timeline. They are written relative to the
 * project or its flexit/ folder, and a reel's timeline sits two folders deeper than either.
 */
export function configFor(config, configFile, base) {
  if (!configFile) return config;
  const root = path.dirname(configFile), out = structuredClone(config);
  const fix = (ref) => {
    if (typeof ref !== 'string' || !ref || ref.startsWith('<') || path.isAbsolute(ref) || /^[a-z][a-z0-9+.-]*:/i.test(ref) || exists(path.resolve(base, ref))) return ref;
    const hit = [root, path.join(root, 'flexit')].map((d) => path.resolve(d, ref)).find(exists);
    return hit ? path.relative(base, hit).split(path.sep).join('/') : ref;
  };
  const font = (f) => { if (f && typeof f === 'object') { if (Array.isArray(f.src)) f.src.forEach((x) => { x.src = fix(x.src); }); else if (f.src) f.src = fix(f.src); } };
  for (const at of [out, out.brand]) if (at && typeof at === 'object') { if (at.logo) at.logo = fix(at.logo); Object.values(at.fonts || {}).forEach(font); }
  if (out.music?.file) out.music.file = fix(out.music.file);
  font(out.captions?.font);
  return out;
}

/** Load, validate and normalise a timeline. Returns { tl, errors, warnings }. */
export function loadTimeline(file, overrides = {}) {
  if (!exists(file)) throw new FlexitError(`Timeline not found: ${file}`, 'Run `flexit init` to create one.');
  const raw = readJSON(file);
  const base = path.dirname(path.resolve(file));
  const cfg = loadConfig(base);
  const briefFile = path.join(base, 'brief.json');
  const brief = exists(briefFile) ? readJSON(briefFile) : null;
  return normalise(raw, { base, config: cfg.data, configFile: cfg.file, brief, ...overrides });
}

export function normalise(raw, { base, config = {}, configFile = null, brief = null, formats, voice, music, captions, draft } = {}) {
  const errors = [], warnings = [];
  config = configFor(config, configFile, base);
  const tl = structuredClone(raw);
  tl.base = base;
  tl.configFile = configFile;
  // The brief (answers about this video) fills anything the timeline leaves unset.
  const B = brief || {};
  tl.brief = brief;
  // Every file a timeline names must exist and stay inside the project (no ../, absolute paths or symlinks out).
  const root = projectRoot(base, configFile);
  tl.root = root;
  const checkFile = (label, ref) => {
    if (typeof ref !== 'string' || !ref || ref.startsWith('<')) return;
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(ref)) { errors.push(`${label}: "${ref}" must be a local file, not a URL`); return; }
    const p = path.resolve(base, ref);
    if (!exists(p)) { errors.push(`${label}: file not found ${ref}`); return; }
    if (!isInside(root, p)) { errors.push(`${label}: ${ref} is outside the project folder (${root}); copy it into the project first`); return; }
    const st = stockStatus(p);
    if (st && B.stock === 'never') errors.push(`${label}: ${ref} is stock footage, and the brief says no stock footage`);
    else if (st && !st.approved) errors.push(`${label}: stock clip ${ref} was never approved. Show it to the person; if they want it, run \`flexit stock approve ${path.relative(process.cwd(), p)}\``);
  };
  if (!tl.tone && B.tone) tl.tone = B.tone;
  if (!tl.formats && B.formats) tl.formats = B.formats;
  tl.look = { ...(B.style ? { style: B.style } : {}), ...(tl.look || {}) };
  if (B.subtitles) tl.captions = { enabled: B.subtitles.enabled, style: B.subtitles.style, ...(tl.captions || {}) };
  if (B.voice) tl.audio = { ...(tl.audio || {}), voice: { enabled: B.voice.enabled, ...(B.voice.voice ? { voice: B.voice.voice } : {}), ...((tl.audio || {}).voice || {}) } };
  if (B.music) tl.audio = { ...(tl.audio || {}), music: { ...(B.music.enabled === false ? { enabled: false } : {}), ...(B.music.mood ? { mood: B.music.mood } : {}), ...((tl.audio || {}).music || {}) } };
  const styleName = tl.look.style || config.look?.style || config.style || 'studio';
  if (!STYLES[styleName]) errors.push(`unknown style "${styleName}" (${Object.keys(STYLES).join(', ')})`);
  const style = STYLES[styleName] || STYLES.studio;
  const toneName = (tl.tone || config.tone || 'default');
  const tone = TONES[toneName] || TONES.default;
  if (!TONES[toneName]) tl.toneDirection = toneName; // freeform direction kept for the record
  tl.tone = TONES[toneName] ? toneName : 'default';
  tl.fps = tl.fps || 30;
  if (![24, 25, 30, 50, 60].includes(tl.fps)) errors.push(`fps ${tl.fps} is not supported (use 24, 25, 30, 50 or 60)`);

  // Brand
  const brand = { ...(config.brand || {}), ...(tl.brand || {}) };
  brand.name = brand.name || config.name || tl.title || 'Untitled';
  brand.colors = { ...DEFAULT_COLORS, ...(config.colors || {}), ...(brand.colors || {}) };
  for (const [k, v] of Object.entries(brand.colors)) if (!HEX.test(v)) errors.push(`brand color ${k} must be hex (#RRGGBB), got ${v}`);
  brand.fonts = {
    display: style.display || tone.display, body: style.body || tone.body, mono: 'JetBrains Mono',
    ...(config.fonts || {}), ...(brand.fonts || {}),
  };
  // A style that defines its own type wins over brand fonts unless the timeline pins them.
  if (style.display && !tl.brand?.fonts?.display && styleName !== 'studio') brand.fonts.display = style.display;
  if (style.body && !tl.brand?.fonts?.body) brand.fonts.body = style.body;
  for (const k of ['logo', 'url', 'handle', 'tagline', 'install']) brand[k] = brand[k] ?? config[k] ?? null;
  tl.brand = brand;

  // Formats
  let fmts = formats || tl.formats || config.formats || ['landscape', 'vertical', 'square'];
  if (typeof fmts === 'string') fmts = fmts.split(',').map((s) => s.trim());
  fmts = fmts.map((f) => FORMAT_ALIASES[String(f).toLowerCase()] || f);
  for (const f of fmts) if (!FORMATS[f]) errors.push(`unknown format "${f}" (landscape 16:9, vertical 9:16, square 1:1, portrait 4:5)`);
  tl.formats = [...new Set(fmts)];
  tl.draft = !!draft;

  // Audio
  const a = tl.audio || {};
  const vcfg = { ...(config.voice || {}), ...(a.voice || {}) };
  tl.audio = {
    voice: {
      enabled: voice ?? (vcfg.enabled ?? tl.scenes?.some((s) => s.vo)),
      provider: vcfg.provider || 'auto',
      voice: vcfg.voice || null,
      speed: vcfg.speed || tone.speed,
      model: vcfg.model || null,
      instructions: vcfg.instructions || null,
      quality: vcfg.quality || 'high',
      timing: vcfg.timing || 'exact',
      toneVoice: tone.voice,
    },
    music: {
      enabled: music ?? (a.music?.enabled ?? config.music?.enabled ?? true),
      source: a.music?.file || config.music?.file ? 'file' : 'generate',
      file: a.music?.file || config.music?.file || null,
      mood: a.music?.mood || config.music?.mood || tone.mood,
      bpm: a.music?.bpm || config.music?.bpm || tone.bpm,
      key: a.music?.key || config.music?.key || null,
      offset: a.music?.offset || 0,
      seed: a.music?.seed ?? config.music?.seed ?? 7,
      credit: a.music?.credit || config.music?.credit || null,
    },
    sfx: a.sfx ?? config.sfx ?? true,
    lufs: a.lufs ?? config.lufs ?? -14,
  };
  tl.captions = {
    enabled: captions ?? (tl.captions?.enabled ?? config.captions?.enabled ?? true),
    burn: tl.captions?.burn ?? config.captions?.burn ?? true,
    ...(tl.captions?.lines ? { lang: tl.captions.lang, lines: tl.captions.lines, font: tl.captions.font || config.captions?.font || null } : {}),
    style: tl.captions?.style || config.captions?.style || (styleName !== 'studio' ? style.caption : tone.caption),
  };
  if (!CAPTION_STYLES[tl.captions.style]) errors.push(`unknown subtitle style "${tl.captions.style}" (${Object.keys(CAPTION_STYLES).join(', ')})`);
  if (tl.captions.lines) errors.push(...lineErrors(tl.captions, tl.scenes || []));
  if (tl.captions.font && typeof tl.captions.font === 'object') checkFile('caption font', tl.captions.font.src);
  const styleLook = styleName !== 'studio' ? { bg: style.bg, grain: style.grain, ...(style.transition ? { transition: style.transition } : {}) } : {};
  tl.look = { bg: tone.bg, grain: tone.grain, transition: tone.transition, ...styleLook, ...(config.look || {}), ...(tl.look || {}), style: styleName, flip: !!style.flip, scanlines: !!style.scanlines };

  // Pacing: "tight" follows the voice with no dead air (short-form reels); "normal" lets scenes breathe.
  tl.pacing = tl.pacing || 'normal';
  if (!PACING[tl.pacing]) errors.push(`unknown pacing "${tl.pacing}" (${Object.keys(PACING).join(', ')})`);

  // Scenes
  if (!Array.isArray(tl.scenes) || tl.scenes.length === 0) errors.push('timeline needs a non-empty "scenes" array');
  const ids = new Set();
  (tl.scenes || []).forEach((s, i) => {
    s.id = s.id || `s${i + 1}`;
    if (ids.has(s.id)) errors.push(`duplicate scene id "${s.id}"`);
    ids.add(s.id);
    if (!SCENE_TYPES.includes(s.type)) errors.push(`scene ${s.id}: unknown type "${s.type}" (${SCENE_TYPES.join(', ')})`);
    if (s.transition && !TRANSITIONS.includes(s.transition)) errors.push(`scene ${s.id}: unknown transition "${s.transition}"`);
    if (i > 0 && !s.transition) s.transition = tl.look.transition;
    if (i === 0) s.transition = 'cut';
    if (s.beats == null && s.duration == null) s.beats = tl.pacing === 'tight' && s.vo && tl.audio.voice.enabled ? 1 : 4;
    for (const [label, ref] of fileRefs(s)) checkFile(`scene ${s.id}${label}`, ref);
    if (s.type === 'flow' && (!Array.isArray(s.steps) || !s.steps.length)) errors.push(`scene ${s.id}: flow needs "steps"`);
    if (s.beats != null && (!(s.beats > 0) || s.beats > LIMITS.beatsPerScene)) errors.push(`scene ${s.id}: beats must be between 1 and ${LIMITS.beatsPerScene}`);
    if (s.duration != null && (!(s.duration > 0) || s.duration > LIMITS.durationSec)) errors.push(`scene ${s.id}: duration must be between 0 and ${LIMITS.durationSec} seconds`);
    if (s.vo && words(s.vo).length > LIMITS.voWords) errors.push(`scene ${s.id}: voiceover line is over ${LIMITS.voWords} words`);
    if (JSON.stringify(s).length > 200000) errors.push(`scene ${s.id}: scene data is too large`);
    if (Array.isArray(s.steps) && s.steps.length > LIMITS.steps) errors.push(`scene ${s.id}: at most ${LIMITS.steps} steps`);
    if (Array.isArray(s.items) && s.items.length > LIMITS.items) errors.push(`scene ${s.id}: at most ${LIMITS.items} items`);
    if (typeof s.code === 'string' && s.code.split('\n').length > LIMITS.codeLines) errors.push(`scene ${s.id}: code is over ${LIMITS.codeLines} lines`);
    if (s.type === 'stat' && s.value == null) errors.push(`scene ${s.id}: stat needs "value"`);
    if (s.type === 'features' && !Array.isArray(s.items)) errors.push(`scene ${s.id}: features needs "items"`);
    if (s.type === 'chart') {
      const pts = Array.isArray(s.data) ? s.data : [];
      if (pts.length < 2 || pts.length > 120) errors.push(`scene ${s.id}: chart needs "data" with 2 to 120 points`);
      else if (pts.some((d) => !Number.isFinite(Number(typeof d === 'number' ? d : d?.value)))) errors.push(`scene ${s.id}: every chart point needs a numeric value`);
      if (s.kind && !['line', 'bar'].includes(s.kind)) errors.push(`scene ${s.id}: chart kind must be "line" or "bar"`);
    }
    errors.push(...reelSceneErrors(s));
    if (s.voFile != null && !MEDIA_EXT.audio.test(s.voFile)) errors.push(`scene ${s.id}: voFile must be an audio file (mp3, wav, m4a, aac, ogg, opus or flac)`);
    if (s.voFile && !s.vo) errors.push(`scene ${s.id}: voFile needs "vo", the words it says`);
    if (s.cursor != null && (!Array.isArray(s.cursor) || s.cursor.length > 20 || s.cursor.some((c) => !(c.x >= 0 && c.x <= 1 && c.y >= 0 && c.y <= 1)))) errors.push(`scene ${s.id}: cursor is a list of up to 20 points with x and y between 0 and 1`);
    if (s.label != null && !(typeof s.label === 'string' || (s.label && typeof s.label.name === 'string'))) errors.push(`scene ${s.id}: label is text, or {name, role}`);
    if (s.vo && words(s.vo).length > 40) warnings.push(`scene ${s.id}: voiceover line is ${words(s.vo).length} words; keep lines short (under 25 words)`);
  });
  if (tl.brand.logo && !/^</.test(tl.brand.logo)) checkFile('brand logo', tl.brand.logo);
  if (tl.audio.music.file) {
    checkFile('music', tl.audio.music.file);
    if (!MEDIA_EXT.audio.test(tl.audio.music.file)) errors.push(`music: ${tl.audio.music.file} must be an audio file (mp3, wav, m4a, aac, ogg, opus or flac)`);
  }
  for (const role of ['display', 'body', 'mono']) {
    const f = tl.brand.fonts[role];
    const srcs = f && typeof f === 'object' && f.src ? (Array.isArray(f.src) ? f.src.map((x) => x.src) : [f.src]) : [];
    for (const s of srcs) checkFile(`${role} font`, s);
  }
  if ((tl.scenes || []).length > LIMITS.scenes) errors.push(`at most ${LIMITS.scenes} scenes`);
  return { tl, errors, warnings };
}

/**
 * Resolve every scene's start and duration in seconds, snapped to the music beat grid.
 * voDur: { sceneId: seconds } measured voiceover lengths. Scenes stretch to fit their line.
 */
export function resolveTiming(tl, voDur = {}) {
  const beat = 60 / tl.audio.music.bpm;
  const notes = [];
  let t = 0;
  const { lead: VO_LEAD, tail: VO_TAIL, grid } = PACING[tl.pacing] || PACING.normal;
  for (const s of tl.scenes) {
    let dur = s.duration != null ? s.duration : s.beats * beat;
    let beats = Math.max(1, Math.round(dur / beat / grid) * grid);
    const need = voDur[s.id] ? VO_LEAD + voDur[s.id] + VO_TAIL : 0;
    if (need > beats * beat) {
      const nb = Math.ceil(need / beat / grid - 1e-6) * grid;
      notes.push(`scene ${s.id}: stretched ${beats}→${nb} beats to fit its voiceover (${voDur[s.id].toFixed(2)}s)`);
      beats = nb;
    }
    s.beats = beats;
    s.start = +t.toFixed(4);
    s.dur = +(beats * beat).toFixed(4);
    s.voAt = s.start + VO_LEAD;
    t += s.dur;
  }
  tl.duration = +t.toFixed(4);
  if (tl.duration > LIMITS.durationSec) throw new FlexitError(`The video would be ${Math.round(tl.duration)} s long; the limit is ${LIMITS.durationSec} s.`);
  tl.frames = Math.round(tl.duration * tl.fps);
  tl.beat = beat;
  return notes;
}

/** Fields the explainer scenes need (slam, strike, compare, path, chat). */
/** Translated captions must cover scenes that exist, in a script FlexIt has letters for. */
function lineErrors({ lines, lang, font }, scenes) {
  const e = [], ids = new Set(scenes.map((s) => s.id));
  if (typeof lines !== 'object' || Array.isArray(lines)) return ['captions "lines" is an object: scene id to translated line'];
  if (!/^[a-z]{2,3}(-[a-z0-9]{2,8})?$/i.test(lang || '')) e.push('captions "lines" needs "lang", a language code such as ar, hi or es');
  for (const [id, text] of Object.entries(lines)) {
    if (!ids.has(id)) e.push(`captions line "${id}" matches no scene`);
    if (typeof text !== 'string' || text.length > 600) e.push(`captions line "${id}" must be text under 600 characters`);
  }
  if (!font && !scriptOf(Object.values(lines).join(' '))) e.push(`captions in "${lang}" use letters FlexIt has no font for; give one with captions "font": { "family": "...", "src": "fonts/file.ttf" }`);
  return e;
}

function reelSceneErrors(s) {
  const e = [], bad = (m) => e.push(`scene ${s.id}: ${m}`);
  const text = (v) => typeof v === 'string' && v.trim().length > 0;
  if (s.type === 'slam' && !(Array.isArray(s.parts) && s.parts.length && s.parts.length <= LIMITS.items && s.parts.every(text))) bad(`slam needs "parts", 1 to ${LIMITS.items} short phrases`);
  if (s.type === 'strike' && !(text(s.wrong) && text(s.right))) bad('strike needs "wrong" and "right" text');
  if (s.type === 'compare') for (const k of ['left', 'right']) {
    const v = s[k];
    if (!v || !text(v.title) || !Array.isArray(v.items || []) || (v.items || []).length > 4 || !(v.items || []).every(text)) bad(`compare needs "${k}": { "title", "items" } with up to 4 short items`);
  }
  if (s.type === 'path' && !(Array.isArray(s.items) && s.items.length >= 2 && s.items.length <= 5 && s.items.every((it) => it && text(it.label)))) bad('path needs 2 to 5 "items", each with a "label"');
  if (s.type === 'reveal' && !(text(s.before) && text(s.after))) bad('reveal needs "before" and "after" images');
  if (s.type === 'spotlight') {
    if (!s.image) bad('spotlight needs "image"');
    const unit = (v) => typeof v === 'number' && v >= 0 && v <= 1;
    if (!(Array.isArray(s.points) && s.points.length && s.points.length <= 5 && s.points.every((p) => p && text(p.label) && [p.x, p.y, p.w, p.h].every(unit) && p.w > 0.02 && p.h > 0.01 && p.x + p.w <= 1.001 && p.y + p.h <= 1.001))) bad('spotlight needs 1 to 5 "points": { "x", "y", "w", "h", "label" }, positions as fractions of the picture from 0 to 1');
  }
  if (s.type === 'checklist' && !(Array.isArray(s.items) && s.items.length >= 2 && s.items.length <= 6 && s.items.every((it) => text(it) || (it && text(it.label))))) bad('checklist needs 2 to 6 "items", each text or { "label", "say" }');
  if (s.type === 'rank' && !(Array.isArray(s.items) && s.items.length >= 2 && s.items.length <= 5 && s.items.every((it) => it && text(it.label)))) bad('rank needs 2 to 5 "items", each with a "label", in the order they are said');
  if (s.type === 'chat' && !(Array.isArray(s.messages) && s.messages.length && s.messages.length <= 6 && s.messages.every((m) => m && text(m.text) && [undefined, 'me', 'them'].includes(m.from)))) bad('chat needs 1 to 6 "messages": { "from": "me" | "them", "text" }');
  return e;
}

export function exampleTimeline(name = 'My Project') {
  return {
    $schema: 'https://raw.githubusercontent.com/aijacob/flexit/main/schema/timeline.schema.json',
    title: name,
    tone: 'default',
    formats: ['landscape', 'vertical', 'square'],
    audio: { voice: { enabled: true }, music: { mood: 'uplifting' } },
    captions: { enabled: true, style: 'pop' },
    scenes: [
      { id: 'hook', type: 'title', beats: 4, kicker: name, text: 'You built it.', sub: 'Now flex it.', vo: 'You built it. Now flex it.' },
      { id: 'what', type: 'title', beats: 6, text: 'One line that says what it does.', vo: 'Say what it does in one plain sentence.', drop: true },
      { id: 'features', type: 'features', beats: 8, title: 'What you get', items: [{ label: 'First thing' }, { label: 'Second thing' }, { label: 'Third thing' }], vo: 'Name the three things people get.' },
      { id: 'outro', type: 'outro', beats: 6, text: name, sub: 'Try it today', cta: 'npx your-tool', vo: 'Try it today.' },
    ],
  };
}

export function sceneText(s) {
  const lab = s.label && typeof s.label === 'object' ? [s.label.name, s.label.role] : [s.label];
  const parts = [s.kicker, s.text, s.sub, s.title, s.heading, ...lab, s.cta, s.caption, s.quote, s.author, s.value, s.unit, s.source];
  parts.push(s.wrong, s.right && typeof s.right === 'string' ? s.right : null);
  for (const side of [s.left, s.right]) if (side && typeof side === 'object') parts.push(side.title, ...(side.items || []));
  if (Array.isArray(s.parts)) parts.push(...s.parts);
  if (Array.isArray(s.messages)) for (const m of s.messages) parts.push(m.text);
  if (Array.isArray(s.data)) for (const d of s.data) if (d && typeof d === 'object') parts.push(d.label);
  if (Array.isArray(s.items)) for (const it of s.items) parts.push(it.label, it.detail);
  if (Array.isArray(s.lines)) for (const l of s.lines) parts.push(typeof l === 'string' ? l : l.text);
  if (s.code) parts.push(s.code);
  if (s.command) parts.push(s.command);
  return parts.filter((x) => x != null && x !== '').join('\n');
}

export function readMaybe(base, p) {
  if (!p) return null;
  const f = path.resolve(base, p);
  return exists(f) ? fs.readFileSync(f, 'utf8') : null;
}

/** Every local file a scene refers to, as [label, path] pairs (per-format objects included). */
export function fileRefs(s) {
  const out = [];
  const add = (label, v) => {
    if (!v) return;
    if (typeof v === 'string') { if (/\.[a-z0-9]{2,5}$/i.test(v) || v.includes('/')) out.push([label, v]); return; }
    if (typeof v === 'object' && !Array.isArray(v)) { if (v.id) add(label, v.id); for (const k of ['landscape', 'vertical', 'square', 'portrait']) add(`${label} (${k})`, v[k]); }
  };
  add('', s.image); add('', s.src); add('', s.logo); add('', s.cast); add(' voice', s.voFile); add(' before', s.before); add(' after', s.after);
  if (typeof s.html === 'string' && /\.html?$/i.test(s.html)) add('', s.html);
  if (typeof s.css === 'string' && /\.css$/i.test(s.css)) add('', s.css);
  if (s.bg && typeof s.bg === 'object') { add(' background', s.bg.footage); add(' background', s.bg.image); }
  (s.steps || []).forEach((st, j) => add(` step ${j + 1}`, st && st.image));
  (s.commands || []).forEach((c, j) => add(` command ${j + 1}`, c && c.cast));
  return out;
}
