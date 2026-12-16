import path from 'node:path';
import fs from 'node:fs';
import { readJSON, FlexitError, words, exists } from './util.js';

export const FORMATS = {
  landscape: { w: 1920, h: 1080, label: '16:9', platforms: 'X, LinkedIn, YouTube, Product Hunt' },
  vertical: { w: 1080, h: 1920, label: '9:16', platforms: 'Reels, TikTok, Shorts, Stories' },
  square: { w: 1080, h: 1080, label: '1:1', platforms: 'LinkedIn feed, Instagram feed, X' },
};

export const SCENE_TYPES = ['title', 'terminal', 'screen', 'flow', 'features', 'stat', 'code', 'footage', 'quote', 'outro', 'html'];
export const TRANSITIONS = ['cut', 'fade', 'push', 'wipe', 'zoom', 'flash', 'rise'];

/** Tone presets: defaults for look, motion, music and captions. Freeform tone text still flows to the agent. */
export const TONES = {
  default: { mood: 'uplifting', bpm: 118, display: 'Space Grotesk', body: 'Inter', transition: 'push', bg: 'aura', grain: 0.05, caption: 'pop', voice: 'am_michael', speed: 1.05 },
  polished: { mood: 'corporate', bpm: 104, display: 'Instrument Serif', body: 'Inter', transition: 'fade', bg: 'solid', grain: 0.03, caption: 'clean', voice: 'af_heart', speed: 1.0 },
  'yc-parody': { mood: 'corporate', bpm: 110, display: 'Inter', body: 'Inter', transition: 'cut', bg: 'solid', grain: 0.02, caption: 'clean', voice: 'am_adam', speed: 0.98 },
  chaotic: { mood: 'energetic', bpm: 132, display: 'Archivo Black', body: 'Inter', transition: 'flash', bg: 'grid', grain: 0.09, caption: 'loud', voice: 'am_puck', speed: 1.15 },
  deadpan: { mood: 'minimal', bpm: 92, display: 'Inter', body: 'Inter', transition: 'fade', bg: 'solid', grain: 0.02, caption: 'clean', voice: 'bm_george', speed: 0.95 },
  cinematic: { mood: 'cinematic', bpm: 96, display: 'Bebas Neue', body: 'Inter', transition: 'zoom', bg: 'spot', grain: 0.07, caption: 'clean', voice: 'am_onyx', speed: 0.95 },
  'app-store': { mood: 'corporate', bpm: 112, display: 'Inter', body: 'Inter', transition: 'push', bg: 'solid', grain: 0.0, caption: 'pop', voice: 'af_bella', speed: 1.05 },
  chill: { mood: 'chill', bpm: 88, display: 'Space Grotesk', body: 'Inter', transition: 'fade', bg: 'aura', grain: 0.05, caption: 'clean', voice: 'af_heart', speed: 1.0 },
};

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

/** Load, validate and normalise a timeline. Returns { tl, errors, warnings }. */
export function loadTimeline(file, overrides = {}) {
  if (!exists(file)) throw new FlexitError(`Timeline not found: ${file}`, 'Run `flexit init` to create one.');
  const raw = readJSON(file);
  const base = path.dirname(path.resolve(file));
  const cfg = loadConfig(base);
  return normalise(raw, { base, config: cfg.data, configFile: cfg.file, ...overrides });
}

export function normalise(raw, { base, config = {}, configFile = null, formats, voice, music, captions, draft } = {}) {
  const errors = [], warnings = [];
  const tl = structuredClone(raw);
  tl.base = base;
  tl.configFile = configFile;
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
    display: tone.display, body: tone.body, mono: 'JetBrains Mono',
    ...(config.fonts || {}), ...(brand.fonts || {}),
  };
  for (const k of ['logo', 'url', 'handle', 'tagline', 'install']) brand[k] = brand[k] ?? config[k] ?? null;
  tl.brand = brand;

  // Formats
  let fmts = formats || tl.formats || config.formats || ['landscape', 'vertical', 'square'];
  if (typeof fmts === 'string') fmts = fmts.split(',').map((s) => s.trim());
  fmts = fmts.map((f) => ({ '16:9': 'landscape', '9:16': 'vertical', '1:1': 'square' }[f] || f));
  for (const f of fmts) if (!FORMATS[f]) errors.push(`unknown format "${f}" (landscape, vertical, square)`);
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
    style: tl.captions?.style || config.captions?.style || tone.caption,
  };
  tl.look = { bg: tone.bg, grain: tone.grain, transition: tone.transition, ...(config.look || {}), ...(tl.look || {}) };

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
    if (s.beats == null && s.duration == null) s.beats = 4;
    for (const key of ['image', 'src', 'cast', 'logo', 'html', 'css']) {
      if (typeof s[key] === 'string' && /\.(png|jpe?g|webp|gif|svg|mp4|webm|mov|json|cast|html|css)$/i.test(s[key])) {
        const p = path.resolve(base, s[key]);
        if (!exists(p)) errors.push(`scene ${s.id}: file not found ${s[key]}`);
      }
    }
    if (s.type === 'flow') {
      if (!Array.isArray(s.steps) || !s.steps.length) errors.push(`scene ${s.id}: flow needs "steps"`);
      else s.steps.forEach((st, j) => { if (st.image && !exists(path.resolve(base, st.image))) errors.push(`scene ${s.id} step ${j + 1}: file not found ${st.image}`); });
    }
    if (s.type === 'stat' && s.value == null) errors.push(`scene ${s.id}: stat needs "value"`);
    if (s.type === 'features' && !Array.isArray(s.items)) errors.push(`scene ${s.id}: features needs "items"`);
    if (s.vo && words(s.vo).length > 40) warnings.push(`scene ${s.id}: voiceover line is ${words(s.vo).length} words; keep lines short (under 25 words)`);
  });
  if (tl.brand.logo && !/^</.test(tl.brand.logo) && !exists(path.resolve(base, tl.brand.logo))) errors.push(`brand logo not found: ${tl.brand.logo}`);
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
  const VO_LEAD = 0.25, VO_TAIL = 0.45;
  for (const s of tl.scenes) {
    let dur = s.duration != null ? s.duration : s.beats * beat;
    let beats = Math.max(1, Math.round(dur / beat));
    const need = voDur[s.id] ? VO_LEAD + voDur[s.id] + VO_TAIL : 0;
    if (need > beats * beat) {
      const nb = Math.ceil(need / beat);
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
  tl.frames = Math.round(tl.duration * tl.fps);
  tl.beat = beat;
  return notes;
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
  const parts = [s.kicker, s.text, s.sub, s.title, s.heading, s.label, s.cta, s.caption, s.quote, s.author, s.value, s.unit];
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
