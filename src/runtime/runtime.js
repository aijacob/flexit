/* FlexIt runtime. Draws the whole video as a pure function of time.
   Node loads this page once per format and calls FX.seek(t) for every frame. */
(async () => {
  'use strict';
  const D = window.FX_DATA;
  // Fonts must be ready before any text is measured or fitted.
  try {
    await Promise.all(Object.values(D.fonts).flatMap((f) => [400, 500, 600, 700, 800, 900].map((w) => document.fonts.load(`${w} 64px "${f.family}"`))));
    await document.fonts.ready;
  } catch (e) { /* fall back to whatever loaded */ }
  const F = D.format;
  const W = F.w, H = F.h;
  const U = Math.min(W, H) / 100;
  const TL = D.timeline;
  const B = TL.brand;

  // ---------- math ----------
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const prog = (t, a, b) => (b <= a ? (t >= b ? 1 : 0) : clamp((t - a) / (b - a)));
  const E = {
    lin: (t) => t,
    outQuart: (t) => 1 - Math.pow(1 - t, 4),
    outExpo: (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
    outCubic: (t) => 1 - Math.pow(1 - t, 3),
    inCubic: (t) => t * t * t,
    inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    inOutQuint: (t) => (t < 0.5 ? 16 * t ** 5 : 1 - Math.pow(-2 * t + 2, 5) / 2),
    outBack: (t) => { const c1 = 1.55, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
    spring: (t) => (t >= 1 ? 1 : 1 - Math.exp(-6.5 * t) * Math.cos(9 * t)),
  };
  function rng(seed) {
    let a = seed >>> 0;
    return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function strSeed(s) { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

  // ---------- dom ----------
  function el(tag, cls, parent, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  /** Most design tools export an SVG with a viewBox and no size; without one it would draw at zero. */
  function sizeSvg(host, maxH, maxW) {
    const v = host.querySelector('svg'), b = v && v.viewBox && v.viewBox.baseVal;
    if (!b || !b.width || !b.height) return;
    const own = v.getAttribute('width');
    if (own && !/%/.test(own) && parseFloat(own)) return;
    const h = Math.min(maxH, (maxW * b.height) / b.width);
    v.style.height = h + 'px'; v.style.width = (h * b.width) / b.height + 'px';
  }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /** Split text into animatable words. *word* = accent, _word_ = accent2, ==word== = marker. */
  function kinetic(container, text) {
    const out = [];
    const tokens = String(text).split(/(\s+|\n)/);
    let mode = null;
    for (const tok of tokens) {
      if (tok === '\n') { el('br', null, container); continue; }
      if (/^\s+$/.test(tok)) { container.appendChild(document.createTextNode(' ')); continue; }
      if (!tok) continue;
      let w = tok, cls = mode;
      const open = w.match(/^(\*|_|==)/);
      if (open && !mode) { mode = { '*': 'accent', '_': 'accent2', '==': 'mark' }[open[1]]; cls = mode; w = w.slice(open[1].length); }
      const close = w.match(/(\*|_|==)([.,!?:;)]*)$/);
      let closeNow = false;
      if (close && mode) { w = w.slice(0, close.index) + close[2]; closeNow = true; }
      const outer = el('span', 'w', container);
      const inner = el('span', 'wi' + (cls ? ' ' + cls : ''), outer, w);
      out.push(inner);
      if (closeNow) mode = null;
    }
    return out;
  }

  /** Shrink font until the element fits its width and maxLines. Deterministic: fonts are loaded first. */
  function fit(node, { max, min, lines = 3, width }) {
    if (node.classList.contains('display') || node.classList.contains('wordmark')) { max *= DSCALE; min *= DSCALE; }
    let size = max;
    node.style.fontSize = size + 'px';
    const w = width || node.parentElement.clientWidth;
    node.style.maxWidth = w + 'px';
    for (let i = 0; i < 40; i++) {
      const lh = parseFloat(getComputedStyle(node).lineHeight) || size * 1.1;
      const tooTall = node.scrollHeight > lh * (lines + 0.35) + 2;
      const tooWide = node.scrollWidth > w + 1;
      if (!tooTall && !tooWide) break;
      size = Math.max(min, size * 0.94);
      node.style.fontSize = size + 'px';
      if (size === min) break;
    }
    return size;
  }

  function animWords(spans, t, start, { stagger = 0.055, dur = 0.55, style = 'rise' } = {}) {
    spans.forEach((s, i) => {
      const p = prog(t, start + i * stagger, start + i * stagger + dur);
      if (style === 'rise') {
        const e = E.outExpo(p);
        s.style.transform = `translateY(${(1 - e) * 105}%)`;
        s.style.opacity = p > 0 ? 1 : 0;
      } else if (style === 'fade') {
        s.style.opacity = E.outCubic(p);
        s.style.transform = `translateY(${(1 - E.outCubic(p)) * 0.25}em)`;
      } else if (style === 'pop') {
        const e = E.outBack(p);
        s.style.transform = `scale(${0.6 + 0.4 * e})`;
        s.style.opacity = clamp(p * 3);
      } else if (style === 'blur') {
        s.style.opacity = E.outCubic(p);
        s.style.filter = `blur(${(1 - E.outCubic(p)) * 12}px)`;
      }
    });
    return start + Math.max(0, spans.length - 1) * stagger + dur;
  }

  function fadeUp(node, t, start, dur = 0.5, dist = 3) {
    const p = E.outExpo(prog(t, start, start + dur));
    node.style.opacity = p;
    node.style.transform = `translateY(${(1 - p) * dist * U}px)`;
    return start + dur;
  }

  // ---------- stage ----------
  const root = document.documentElement;
  const css = (k, v) => root.style.setProperty(k, v);
  const c = B.colors;
  function lum(hex) {
    const h = hex.replace('#', '');
    const n = h.length === 3 ? h.split('').map((x) => x + x).join('') : h.slice(0, 6);
    const rgb = [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  }
  const light = lum(c.bg) > 0.45;
  css('--W', W + 'px'); css('--H', H + 'px'); css('--u', U + 'px');
  css('--bg', c.bg); css('--fg', c.fg); css('--accent', c.accent); css('--accent2', c.accent2); css('--muted', c.muted); css('--surface', c.surface);
  const la = lum(c.accent); css('--on-accent', (la + 0.05) / 0.0535 >= 1.05 / (la + 0.05) ? '#0B0B0E' : '#FFFFFF');
  css('--term-bg', c.term || (light ? '#15141A' : '#0F0E14')); css('--term-fg', '#ECE9F2');
  css('--shadow-a', light ? '0.18' : '0.55');
  css('--vig', light ? '0.10' : '0.42');
  css('--cap-hi', c.caption || (lum(c.accent) > 0.12 ? c.accent : c.accent2));
  const fonts = D.fonts;
  const DSCALE = fonts.display.scale || 1;
  css('--display-scale', DSCALE);
  css('--display', `"${fonts.display.family}"`); css('--body', `"${fonts.body.family}"`); css('--mono', `"${fonts.mono.family}"`);
  css('--display-weight', fonts.display.weight || 700);
  css('--display-track', fonts.display.track || '-0.03em');
  css('--display-lh', fonts.display.lh || '1.02');

  // Safe areas per format. Vertical keeps text inside the band platforms leave clear.
  const capOn = D.captions.enabled && D.captions.burn && D.cues.length > 0;
  const SAFE = {
    landscape: { x: 0.065 * W, top: 0.09 * H, bottom: 0.09 * H, capTop: 0.80 * H, capH: 0.13 * H, capSize: 4.6 * U, capW: 0.8 * W },
    square: { x: 0.07 * W, top: 0.08 * H, bottom: 0.08 * H, capTop: 0.785 * H, capH: 0.145 * H, capSize: 4.8 * U, capW: 0.86 * W },
    vertical: { x: 0.135 * W, top: 0.135 * H, bottom: 0.20 * H, capTop: 0.655 * H, capH: 0.12 * H, capSize: 5.6 * U, capW: 0.72 * W },
    portrait: { x: 0.075 * W, top: 0.075 * H, bottom: 0.08 * H, capTop: 0.79 * H, capH: 0.13 * H, capSize: 5 * U, capW: 0.84 * W },
  }[F.name];
  if (D.captions.style === 'single') { SAFE.capSize *= 1.7; }
  const contentBottom = capOn ? H - SAFE.capTop + (F.name === 'vertical' ? 0.015 * H : 0.01 * H) : SAFE.bottom;
  css('--safe-x', SAFE.x + 'px'); css('--safe-top', SAFE.top + 'px'); css('--content-bottom', contentBottom + 'px');
  css('--cap-top', SAFE.capTop + 'px'); css('--cap-h', SAFE.capH + 'px'); css('--cap-size', SAFE.capSize + 'px'); css('--cap-w', SAFE.capW + 'px');
  const CONTENT = { x: SAFE.x, y: SAFE.top, w: W - 2 * SAFE.x, h: H - SAFE.top - contentBottom };

  const STYLE = TL.look.style || 'studio';
  const stage = el('div', `fmt-${F.name} tone-${TL.tone} style-${STYLE} pace-${TL.pacing || 'normal'}`, document.body);
  stage.id = 'stage';
  if (light) stage.classList.add('light');
  const bgLayer = el('div', 'layer', stage);
  const sceneLayer = el('div', 'layer', stage);
  const wipe = el('div', null, stage); wipe.id = 'wipe';
  const flash = el('div', null, stage); flash.id = 'flash';
  // overlays for the newer transitions: a light leak, a checkerboard of tiles, glitch bands
  const leak = el('div', null, stage); leak.id = 'leak';
  const checker = el('div', null, stage); checker.id = 'checker';
  const CK = { cols: F.w >= F.h ? 12 : 7 }; CK.rows = Math.ceil(CK.cols * F.h / F.w); CK.cells = [];
  checker.style.gridTemplateColumns = `repeat(${CK.cols}, 1fr)`; checker.style.gridTemplateRows = `repeat(${CK.rows}, 1fr)`;
  for (let r = 0; r < CK.rows; r++) for (let c = 0; c < CK.cols; c++) CK.cells.push({ n: el('i', null, checker), d: (r + c) / (CK.rows + CK.cols - 2) });
  const glitchBands = el('div', null, stage); glitchBands.id = 'glitch';
  const GB = Array.from({ length: 7 }, () => el('i', null, glitchBands));
  // pixelate: an SVG filter whose tile size is set per frame
  const svgNS = 'http://www.w3.org/2000/svg';
  const fx = document.createElementNS(svgNS, 'svg'); fx.setAttribute('width', '0'); fx.setAttribute('height', '0'); fx.style.position = 'absolute';
  fx.innerHTML = '<filter id="fx-pixel" x="0" y="0" width="1" height="1"><feFlood x="0" y="0" width="1" height="1"/><feComposite width="2" height="2"/><feTile result="t"/><feComposite in="SourceGraphic" in2="t" operator="in"/><feMorphology operator="dilate" radius="1"/></filter>';
  stage.appendChild(fx);
  const PX = { flood: fx.querySelector('feFlood'), comp: fx.querySelectorAll('feComposite')[0], morph: fx.querySelector('feMorphology') };
  const setPixel = (size) => { const z = Math.max(2, Math.round(size)); const h = Math.floor(z / 2); PX.flood.setAttribute('x', h - 1); PX.flood.setAttribute('y', h - 1); PX.flood.setAttribute('width', 2); PX.flood.setAttribute('height', 2); PX.comp.setAttribute('width', z); PX.comp.setAttribute('height', z); PX.morph.setAttribute('radius', h); };
  const vignette = el('div', null, stage); vignette.id = 'vignette';
  const capLayer = el('div', `cap-${D.captions.translated && D.captions.style === 'single' ? 'clean' : D.captions.style}`, stage); capLayer.id = 'captions';
  if (D.captions.translated) { capLayer.classList.add('translated'); capLayer.dir = D.captions.rtl ? 'rtl' : 'ltr'; capLayer.style.setProperty('--cap-font', `"${D.captions.family}"`); }
  const grainCanvas = el('canvas', null, stage); grainCanvas.id = 'grain';
  if (TL.look.scanlines) { const sl = el('div', null, stage); sl.id = 'scanlines'; }

  // ---------- corner watermark (look.watermark): the brand mark in a safe corner, off on the outro ----------
  let wmark = null;
  if (TL.look.watermark) {
    const wm = TL.look.watermark === true ? {} : TL.look.watermark;
    TL.look.watermark = wm;
    wmark = el('div', 'watermark', stage);
    const pos = wm.position || 'top-right';
    wmark.style[pos.includes('top') ? 'top' : 'bottom'] = (pos.includes('top') ? SAFE.top * 0.6 : (capOn ? H - SAFE.capTop + 1.5 * U : SAFE.bottom * 0.7)) + 'px';
    wmark.style[pos.includes('left') ? 'left' : 'right'] = SAFE.x + 'px';
    if (D.logoSvg) { wmark.innerHTML = D.logoSvg; sizeSvg(wmark, 3.6 * U, 24 * U); }
    else if (B.logo) img(D.assets[B.logo] || B.logo, wmark);
    else wmark.textContent = B.name || '';
    if (!D.logoSvg && !B.logo) wmark.classList.add('text');
  }

  // transition windows (seconds), centred on each cut
  const TW = { glitch: 0.34, 'rgb-split': 0.42, 'zoom-blur': 0.5, 'light-leak': 0.8, 'clock-wipe': 0.62, pixelate: 0.56, checkerboard: 0.8, flip: 0.6 };
  const twin = (s) => (s.transition === 'cut' ? 0 : s.transition === 'flash' ? 0.2 : TW[s.transition] || Math.min(0.6, Math.max(0.36, TL.beat * 0.75)));
  // A scene that slides or fades in starts its entrances slightly before the cut (see below).
  // In tight pacing hard cuts get a lead too, so no cut lands on an empty frame.
  const leadFor = (s) => { const w = TL.scenes[0] === s ? 0 : twin(s); return w > 0 ? Math.min(0.2, w / 2) : TL.pacing === 'tight' ? 0.14 : 0; };

  // ---------- registry ----------
  const events = [];
  const readables = [];
  const pending = new Set();
  let curScene = null;
  const ctx = {
    U, W, H, F, E, clamp, lerp, prog, el, kinetic, fit, animWords, fadeUp, CONTENT, light,
    event(type, at, opts = {}) { events.push({ type, t: +(curScene.start + at).toFixed(4), scene: curScene.id, ...opts }); },
    // spoken: the voice says these words as they appear, so they need less time than text read alone
    readable(node, a, b, text, { spoken = false } = {}) { readables.push({ node, scene: curScene.id, start: curScene.start + a, end: curScene.start + b, text: text ?? node.textContent, spoken: (spoken || TL.pacing === 'tight') && isSpoken(text ?? node.textContent) }); },
    asset: (p) => (p ? D.assets[p] || p : null),
    pick: (v) => (v && typeof v === 'object' && !Array.isArray(v) && (v.landscape || v.vertical || v.square) ? v[F.name] || v.landscape || v.square || v.vertical : v),
    // spoken words in the scene's own clock, which runs ahead by its lead-in
    vo: (id) => { const l = leadFor(curScene); return (D.voWords[id] || []).map((w) => ({ ...w, start: w.start + l })); },
    syncAt,
    track: (p) => pending.add(p),
  };

  /** True when the voice says most of these words in this scene. */
  function isSpoken(text) {
    const vw = new Set(ctx.vo(curScene.id).map((w) => w.norm));
    const ws = String(text).toLowerCase().split(/\s+/).map((w) => w.replace(/[^a-z0-9]/g, '')).filter(Boolean);
    return vw.size > 0 && ws.length > 0 && ws.filter((w) => vw.has(w)).length >= ws.length * 0.6;
  }

  /**
   * When each phrase is spoken: phrases are matched to the voiceover in order, so a repeated word
   * finds its own turn. Phrases the voice never says are spaced evenly between their neighbours.
   */
  function syncAt(phrases, { from = 0.1, to, early = 0.06 } = {}) {
    const vw = ctx.vo(curScene.id), end = to ?? curScene.dur * 0.7;
    const norm = (x) => String(x).toLowerCase().replace(/[^a-z0-9]/g, '');
    let k = 0;
    const at = phrases.map((p) => {
      const keys = String(p).split(/\s+/).map(norm).filter(Boolean);
      if (!keys.length) return null;
      // the whole phrase first, then its first long word
      for (let i = k; i + keys.length <= vw.length; i++) if (keys.every((q, j) => vw[i + j].norm === q)) { k = i + keys.length; return Math.max(0, vw[i].start - early); }
      const key = keys.find((q) => q.length > 3) || keys[0];
      for (let i = k; i < vw.length; i++) if (vw[i].norm === key || (key.length > 4 && vw[i].norm.startsWith(key.slice(0, -1)))) { k = i + 1; return Math.max(0, vw[i].start - early); }
      return null;
    });
    for (let i = 0; i < at.length; i++) {
      if (at[i] != null) continue;
      let j = i; while (j < at.length && at[j] == null) j++;
      const a = i ? at[i - 1] : from, b = j < at.length ? at[j] : Math.max(a + 0.3 * (j - i), end);
      const skip = i ? 1 : 0; // the slot at `a` belongs to the phrase before the gap
      for (let q = i; q < j; q++) at[q] = a + ((b - a) * (q - i + skip)) / (j - i + skip);
      i = j;
    }
    for (let i = 1; i < at.length; i++) at[i] = Math.max(at[i], at[i - 1]);
    return at;
  }

  // ---------- backgrounds ----------
  function buildBg(kind, host) {
    host.innerHTML = '';
    const base = el('div', 'layer', host); base.style.background = 'var(--bg)';
    const r = rng(strSeed(kind));
    // 'aura' is a lit studio backdrop: one soft key light from above in the background's own
    // neutral, and the floor falling into shadow. No coloured washes; colour belongs to the content.
    if (kind === 'aura') {
      const key = el('div', 'layer', host);
      const floor = el('div', 'layer', host);
      floor.style.background = `linear-gradient(180deg, transparent 55%, color-mix(in srgb, #000 ${light ? 5 : 22}%, transparent) 100%)`;
      return (t) => {
        const x = 50 + Math.sin(t * 0.11) * 7, y = -6 + Math.cos(t * 0.09) * 3;
        key.style.background = `radial-gradient(ellipse 75% 70% at ${x}% ${y}%, color-mix(in srgb, ${light ? '#fff' : 'var(--fg)'} ${light ? 55 : 8}%, transparent), transparent 72%)`;
      };
    }
    if (kind === 'grid') {
      const g = el('div', 'layer', host);
      const step = 6 * U;
      g.style.backgroundImage = `linear-gradient(color-mix(in srgb, var(--fg) 7%, transparent) 1px, transparent 1px), linear-gradient(90deg, color-mix(in srgb, var(--fg) 7%, transparent) 1px, transparent 1px)`;
      g.style.backgroundSize = `${step}px ${step}px`;
      g.style.maskImage = 'radial-gradient(ellipse 75% 70% at 50% 50%, #000 30%, transparent 100%)';
      return (t) => {
        g.style.backgroundPosition = `${(t * 0.6 * U) % step}px ${(t * 1.2 * U) % step}px`;
      };
    }
    if (kind === 'spot') {
      const s = el('div', 'layer', host);
      return (t) => {
        s.style.background = `radial-gradient(ellipse 55% 75% at ${50 + Math.sin(t * 0.12) * 4}% -8%, color-mix(in srgb, var(--fg) ${light ? 6 : 13}%, transparent), transparent 72%)`;
      };
    }
    void r;
    return () => {};
  }
  const bgUpdate = buildBg(TL.look.bg, bgLayer);

  // ---------- media helpers ----------
  function img(src, parent, cls) {
    const i = el('img', cls, parent);
    i.src = src;
    i.decoding = 'sync';
    pending.add(i.decode().catch(() => {}));
    return i;
  }

  /** Frame-sequence player for footage (pre-extracted JPEG frames; Chromium never decodes video). */
  function footage(spec, parent) {
    const m = el('div', 'media', parent);
    const info = D.footage[spec.id || spec];
    if (!info) return { node: m, update: () => {} };
    if (info.kind === 'image') {
      const i = img(info.src, m);
      return { node: m, update: (lt, dur) => { const p = lt / dur; i.style.transform = `translate(-50%,-50%) scale(${1.06 + 0.06 * p}) translate(${(p - 0.5) * -1.5}%, 0)`; } };
    }
    const i = el('img', null, m);
    let last = -1;
    return {
      node: m,
      update: (lt, dur) => {
        const rate = spec.speed || 1;
        const idx = Math.max(0, Math.floor((lt * rate + (spec.from || 0)) * info.fps)) % info.count;
        if (idx !== last) {
          last = idx;
          i.src = info.pattern.replace('%05d', String(idx + 1).padStart(5, '0'));
          pending.add(i.decode().catch(() => {}));
        }
        const p = lt / dur;
        i.style.transform = `translate(-50%,-50%) scale(${1.03 + 0.04 * p})`;
      },
    };
  }

  // ---------- scene builders ----------
  const S = {};

  S.title = (s, host) => {
    const box = el('div', 'content ' + (s.align === 'left' ? 'left' : 'center'), host);
    let kick, kickT;
    if (s.kicker) {
      kick = el('div', 'kicker', box); el('span', 'dot', kick); kickT = el('span', null, kick, s.kicker);
      // one line if it can be: shrink a little before letting it wrap
      kick.style.whiteSpace = 'nowrap';
      let ks = parseFloat(getComputedStyle(kick).fontSize);
      for (let i = 0; i < 12 && kick.scrollWidth > CONTENT.w + 1 && ks > 2.6 * U; i++) { ks *= 0.95; kick.style.fontSize = ks + 'px'; }
      if (kick.scrollWidth > CONTENT.w + 1) kick.style.whiteSpace = 'normal';
    }
    const title = el('div', 'display t-title', box);
    const spans = kinetic(title, s.text || '');
    const big = (F.name === 'vertical' ? 12.5 : F.name === 'square' || F.name === 'portrait' ? 11 : 10.5) * (STYLE === 'kinetic' ? 1.35 : 1);
    const explicit = String(s.text || '').split('\n').length;
    fit(title, { max: (s.size || 1) * big * U, min: 4.5 * U, lines: s.lines || (explicit > 1 ? explicit : F.name === 'vertical' ? 4 : 3), width: CONTENT.w * (s.align === 'left' ? 0.92 : TL.pacing === 'tight' ? 0.97 : 1) });
    let sub;
    if (s.sub) { sub = el('div', 'body t-sub', box); kinetic(sub, s.sub); }
    // sync: every word lands as it is spoken
    const wordAt = s.sync ? ctx.syncAt(spans.map((x) => x.textContent), { from: 0.02 }) : null;
    if (wordAt) wordAt[0] = Math.min(wordAt[0], 0.02);
    const textEnd = wordAt ? wordAt[wordAt.length - 1] + 0.3 : 0.12 + (spans.length - 1) * 0.06 + 0.55;
    ctx.readable(title, wordAt ? Math.min(textEnd, s.dur * 0.6) : textEnd, s.dur, s.text);
    if (sub) ctx.readable(sub, textEnd + 0.15 + 0.45, s.dur, s.sub);
    if (kick) ctx.readable(kick, 0.4, s.dur, s.kicker);
    ctx.event('text', 0.12);
    return (lt) => {
      if (kick) fadeUp(kick, lt, 0, 0.5, 2);
      if (wordAt) spans.forEach((sp, i) => animWords([sp], lt, wordAt[i], { dur: 0.3, style: s.style || 'rise' }));
      else animWords(spans, lt, 0.12, { stagger: 0.06, style: s.style || 'rise' });
      if (sub) fadeUp(sub, lt, textEnd + 0.15, 0.6, 2.5);
      box.style.transform = `scale(${1 + 0.025 * E.outCubic(lt / s.dur)})`;
    };
  };

  S.features = (s, host) => {
    const box = el('div', 'content left', host);
    box.style.justifyContent = 'center';
    let head;
    if (s.title) {
      head = el('div', 'display feat-title', box);
      kinetic(head, s.title);
      fit(head, { max: (F.name === 'vertical' ? 7.6 : 6.2) * U, min: 3.6 * U, lines: 2, width: CONTENT.w });
    }
    const items = s.items || [];
    const grid = el('div', 'feats', box);
    const cols = F.name === 'landscape' ? Math.min(items.length, items.length === 4 ? 2 : 3) : 1;
    grid.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
    const nodes = items.map((it, i) => {
      const card = el('div', 'card feat', grid);
      el('div', 'bar', card);
      el('div', 'num', card, String(i + 1).padStart(2, '0'));
      const txt = el('div', 'txt', card);
      el('div', 'lab', txt, it.label);
      if (it.detail) el('div', 'body det', txt, it.detail);
      return card;
    });
    // When the voiceover names an item, the card lands on that word.
    const vw = ctx.vo(s.id);
    const n = items.length;
    const t0 = head ? 0.55 : 0.2;
    const span = Math.max(0.4, s.dur - t0 - 1.2);
    const at = items.map((it, i) => {
      const key = (it.say || it.label || '').toLowerCase().replace(/[^a-z0-9 ]/g, '').split(' ').filter((w) => w.length > 2)[0];
      const hit = key && vw.find((w) => w.norm.startsWith(key) && w.start >= t0);
      return hit ? Math.max(t0, hit.start - 0.1) : t0 + (span * i) / Math.max(1, n);
    });
    for (let i = 1; i < at.length; i++) at[i] = Math.max(at[i], at[i - 1] + 0.25);
    at.forEach((a, i) => { ctx.event('pop', a, { i }); ctx.readable(nodes[i], a + 0.5, s.dur, items[i].label + ' ' + (items[i].detail || '')); });
    if (head) ctx.readable(head, 0.5, s.dur, s.title);
    const headSpans = head ? [...head.querySelectorAll('.wi')] : [];
    return (lt) => {
      if (head) animWords(headSpans, lt, 0, { stagger: 0.05 });
      nodes.forEach((nd, i) => {
        const p = prog(lt, at[i], at[i] + 0.55);
        const e = E.outExpo(p);
        nd.style.opacity = clamp(p * 2.5);
        nd.style.transform = cols > 1 ? `translateY(${(1 - e) * 5 * U}px) scale(${0.96 + 0.04 * e})` : `translateX(${(1 - e) * 6 * U}px)`;
        const latest = i === at.filter((a) => a <= lt).length - 1;
        nd.querySelector('.bar').style.opacity = latest ? 1 : 0;
        nd.style.borderColor = latest ? 'color-mix(in srgb, var(--accent) 45%, transparent)' : '';
      });
    };
  };

  S.stat = (s, host) => {
    const box = el('div', 'content center', host);
    const val = el('div', 'stat-val', box);
    const num = el('span', null, val);
    if (s.unit) el('span', 'unit', val, s.unit);
    const lab = typeof s.label === 'string' ? el('div', 'body stat-lab', box, s.label) : null;
    const src = s.source ? el('div', 'stat-src', box, s.source) : null;
    const target = Number(s.value);
    const from = Number(s.from || 0);
    const dec = String(s.value).includes('.') ? String(s.value).split('.')[1].length : 0;
    const fmt = (v) => (s.prefix || '') + v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    num.textContent = fmt(target);
    fit(val, { max: (F.name === 'landscape' ? 22 : F.name === 'vertical' && TL.pacing === 'tight' ? 34 : 20) * U, min: 8 * U, lines: 1, width: CONTENT.w });
    const countEnd = Math.min(1.4, s.dur * 0.45);
    ctx.event('count', 0.1, { dur: countEnd - 0.1 });
    ctx.event('hit', countEnd);
    ctx.readable(val, countEnd, s.dur, fmt(target) + (s.unit || ''));
    if (lab) ctx.readable(lab, countEnd + 0.5, s.dur, s.label);
    return (lt) => {
      const p = E.outExpo(prog(lt, 0.1, countEnd));
      num.textContent = fmt(from + (target - from) * p);
      val.style.transform = `scale(${0.96 + 0.04 * E.outExpo(prog(lt, 0, 0.8))})`;
      val.style.opacity = clamp(lt / 0.15);
      if (lab) fadeUp(lab, lt, countEnd, 0.5);
      if (src) fadeUp(src, lt, countEnd + 0.3, 0.5);
    };
  };

  S.quote = (s, host) => {
    const box = el('div', 'content ' + (s.align === 'center' ? 'center' : 'left'), host);
    el('div', 'q-mark', box, '“');
    const q = el('div', 'display q-text', box);
    const spans = kinetic(q, s.quote || s.text || '');
    fit(q, { max: (F.name === 'vertical' ? 7 : 6.4) * U, min: 3.4 * U, lines: F.name === 'vertical' ? 7 : 4, width: CONTENT.w });
    const by = s.author ? el('div', 'q-by', box, '— ' + s.author) : null;
    const end = animWords(spans, 0, 0.1, { stagger: 0.035 }) ;
    const textEnd = 0.1 + (spans.length - 1) * 0.035 + 0.55;
    void end;
    ctx.readable(q, textEnd, s.dur, s.quote || s.text);
    if (by) ctx.readable(by, textEnd + 0.6, s.dur, s.author);
    return (lt) => { animWords(spans, lt, 0.1, { stagger: 0.035, style: 'fade' }); if (by) fadeUp(by, lt, textEnd + 0.1, 0.5); };
  };

  function heading(s, box, opts = {}) {
    if (!s.heading) return null;
    const h = el('div', 'display', box);
    h.style.fontSize = (opts.size || 6) * U + 'px';
    kinetic(h, s.heading);
    const explicit = String(s.heading).split('\n').length;
    fit(h, { max: (opts.size || 6) * U, min: 3.2 * U, lines: explicit > 1 ? Math.max(explicit, 1) : opts.lines || 3, width: opts.width || CONTENT.w });
    if (s.sub) { const sb = el('div', 'body', box, s.sub); sb.style.fontSize = (opts.subSize || 2.6) * U + 'px'; sb.style.marginTop = 1.6 * U + 'px'; h._sub = sb; }
    return h;
  }

  /** Split layout: heading beside (landscape) or above (vertical/square) a visual. */
  function split(host, s) {
    const box = el('div', 'content', host);
    const land = F.name === 'landscape' && s.heading;
    box.style.flexDirection = land ? 'row' : 'column';
    box.style.alignItems = land ? 'center' : 'stretch';
    box.style.justifyContent = 'center';
    box.style.gap = (land ? 5 : 3.2) * U + 'px';
    const left = el('div', null, box);
    const right = el('div', null, box);
    right.style.position = 'relative';
    // min-width 0: a long terminal line clips inside its window instead of pushing the row past the safe area
    if (land) { left.style.flex = '0 0 36%'; right.style.flex = '1'; right.style.minWidth = '0'; left.style.minWidth = '0'; }
    if (!s.heading) left.style.display = 'none';
    const h = heading(s, left, { size: (land ? 7.2 : F.name === 'vertical' ? 7.6 : 6.4) * (s.headingSize || 1), width: land ? CONTENT.w * 0.36 : CONTENT.w, lines: land ? 4 : 2, subSize: land ? 2.5 : F.name === 'vertical' ? 3.2 : 2.5 });
    return { box, left, right, h, land };
  }

  function headingAnim(h, lt, start = 0) {
    if (!h) return;
    animWords([...h.querySelectorAll('.wi')], lt, start, { stagger: 0.05 });
    if (h._sub) fadeUp(h._sub, lt, start + 0.45, 0.5);
  }

  S.terminal = (s, host) => {
    const L = split(host, s);
    const win = el('div', 'window term', L.right);
    const bar = el('div', 'bar', win); el('i', null, bar); el('i', null, bar); el('i', null, bar);
    el('div', 'wt', bar, s.windowTitle || D.termTitle || 'zsh');
    const screen = el('div', 'screen', win);
    const rowsBox = el('div', 'rows', screen);
    const fs = (s.fontSize || (F.name === 'landscape' ? (L.land ? 2.3 : 2.5) : F.name === 'vertical' ? 3.2 : 2.6)) * U;
    win.style.fontSize = fs + 'px';
    const rowH = fs * 1.45;
    // Short output gets a window that fits it; long output scrolls inside the default height.
    const needRows = (D.term[s.id] || []).reduce((a, c) => a + 1 + c.lines.length, 0) + (F.name === 'landscape' ? 1 : 2);
    const visRows = s.rows || Math.max(5, Math.min(needRows, F.name === 'vertical' ? 13 : F.name === 'square' ? 11 : L.land ? 13 : 12));
    const screenH = visRows * rowH;
    screen.style.height = screenH + 4.4 * U + 'px';
    if (F.name !== 'landscape' || !L.land) win.classList.add('wrap');
    if (L.h) ctx.readable(L.h, 0.6, s.dur, s.heading);

    // Commands: [{command, lines:[{t, spans}], highlight}]
    const cmds = (D.term[s.id] || []).map((c) => ({ ...c }));
    const r = rng(strSeed(s.id));
    let t = s.typeAt ?? 0.35;
    const rows = [];
    const cps = s.typeSpeed || 26;
    // Hold at the end long enough to read the line that matters (highlighted, else the last one).
    const lastCmd = cmds[cmds.length - 1];
    const keyLines = lastCmd ? (lastCmd.highlight?.length ? lastCmd.highlight.map((h) => (typeof h === 'number' ? lastCmd.lines[h < 0 ? lastCmd.lines.length + h : h] : lastCmd.lines.find((l) => l.spans.map((x) => x.text).join('').includes(h)))).filter(Boolean) : lastCmd.lines.slice(-1)) : [];
    const keyWords = keyLines.reduce((a, l) => a + l.spans.map((x) => x.text).join('').trim().split(/\s+/).filter(Boolean).length, 0);
    const hold = clamp(0.3 * keyWords + 0.5, 1.0, 3.2);
    const total = Math.max(s.dur * 0.45, s.dur - hold - 0.55); // 0.2 settle + up to 0.35 for the outgoing transition
    const plans = cmds.map((cmd, ci) => {
      const typeStart = t;
      const chars = [...cmd.command];
      const times = [];
      let tt = typeStart;
      chars.forEach(() => { tt += (1 / cps) * (0.6 + r() * 0.8); times.push(tt); });
      const typeEnd = tt;
      const enterAt = typeEnd + 0.18;
      const outStart = enterAt + 0.12;
      const lastT = cmd.lines.length ? cmd.lines[cmd.lines.length - 1].t || 0 : 0;
      const budget = ci === cmds.length - 1 ? Math.max(0.3, total - outStart) : Math.max(0.3, (total - outStart) / (cmds.length - ci) * 0.8);
      const scale = lastT > 0 ? Math.min(1, budget / lastT) : 1;
      const lineAt = cmd.lines.map((ln, i) => outStart + (lastT > 0 ? (ln.t || 0) * scale : (budget * i) / Math.max(1, cmd.lines.length)));
      t = (lineAt[lineAt.length - 1] ?? outStart) + 0.35;
      // events
      times.forEach((tm, i) => { if (i % 2 === 0) ctx.event('type', tm); });
      ctx.event('enter', enterAt);
      // rows
      const pr = el('div', 'row', rowsBox);
      el('span', 'prompt', pr, (s.prompt || '$') + ' ');
      const cmdSpan = el('span', 'cmd', pr);
      const cur = el('span', 'cursor', pr);
      rows.push({ node: pr, at: typeStart - 0.01 });
      const outRows = cmd.lines.map((ln, i) => {
        const row = el('div', 'row', rowsBox);
        for (const sp of ln.spans) {
          const e2 = el('span', null, row, sp.text);
          if (sp.fg) e2.style.color = sp.fg;
          if (sp.bg) e2.style.background = sp.bg;
          if (sp.bold) e2.style.fontWeight = 700;
          if (sp.dim) e2.style.opacity = 0.6;
          if (sp.italic) e2.style.fontStyle = 'italic';
          if (sp.underline) e2.style.textDecoration = 'underline';
        }
        if (!ln.spans.length) row.innerHTML = '&nbsp;';
        rows.push({ node: row, at: lineAt[i] });
        return row;
      });
      const hl = (cmd.highlight || []).map((h) => (typeof h === 'number' ? outRows[h < 0 ? outRows.length + h : h] : outRows.find((rw) => rw.textContent.includes(h)))).filter(Boolean);
      const settled = (lineAt[lineAt.length - 1] ?? enterAt) + 0.2;
      ctx.readable(pr, typeEnd + 0.1, s.dur, (s.prompt || '$') + ' ' + cmd.command);
      return { chars, times, cmdSpan, cur, typeStart, typeEnd, enterAt, hl, settled, outRows, lineAt };
    });
    const last = plans[plans.length - 1];
    if (last) {
      const keyRows = last.hl.length ? last.hl : last.outRows.slice(-1);
      keyRows.forEach((rw) => ctx.readable(rw, last.settled, s.dur, rw.textContent));
      last.hl.forEach(() => ctx.event('hit', last.settled + 0.1, { soft: true }));
    }
    return (lt) => {
      headingAnim(L.h, lt, 0);
      win.style.opacity = clamp(lt / 0.25);
      win.style.transform = `translateY(${(1 - E.outExpo(prog(lt, 0, 0.6))) * 4 * U}px)`;
      let visible = 0;
      rows.forEach((rw) => { const on = lt >= rw.at; rw.node.style.display = on ? '' : 'none'; if (on) visible++; });
      plans.forEach((p, pi) => {
        const n = p.times.filter((tm) => tm <= lt).length;
        p.cmdSpan.textContent = p.chars.slice(0, n).join('');
        const isActive = lt >= p.typeStart && (pi === plans.length - 1 ? true : lt < plans[pi + 1].typeStart);
        const blinkOn = lt < p.typeEnd || Math.floor(lt * 2.2) % 2 === 0;
        p.cur.style.visibility = isActive && lt < p.enterAt && blinkOn ? 'visible' : 'hidden';
        p.hl.forEach((rw) => rw.classList.toggle('hl', lt >= p.settled + 0.1));
      });
      // Scroll so the newest row stays in view (rows can wrap, so measure them).
      let lastRow = null;
      for (const rw of rows) if (lt >= rw.at) lastRow = rw.node;
      const bottom = lastRow ? lastRow.offsetTop + lastRow.offsetHeight : 0;
      rowsBox.style.transform = `translateY(${-Math.max(0, bottom - screenH)}px)`;
      void visible;
    };
  };

  function frameFor(kind, parent, url) {
    if (kind === 'phone') {
      const ph = el('div', 'phone', parent);
      el('div', 'island', ph);
      const glass = el('div', 'glass', ph);
      return { outer: ph, inner: glass };
    }
    if (kind === 'browser') {
      const win = el('div', 'window', parent);
      win.style.background = '#fff';
      const bar = el('div', 'bar', win); el('i', null, bar); el('i', null, bar); el('i', null, bar);
      bar.style.background = '#ECEAE6'; bar.style.borderBottomColor = 'rgba(0,0,0,.08)';
      const u = el('div', 'url', bar, url || B.url || '');
      u.style.background = '#FFFFFF'; u.style.color = '#55524C'; u.style.boxShadow = 'inset 0 0 0 1px rgba(0,0,0,.08)';
      const glass = el('div', null, win);
      glass.style.position = 'relative'; glass.style.overflow = 'hidden';
      return { outer: win, inner: glass, barH: 4.4 * U };
    }
    const plain = el('div', 'window', parent);
    plain.style.background = 'transparent';
    return { outer: plain, inner: plain };
  }

  /** Lay out a framed screenshot inside the right-hand area, sized to the image aspect. */
  function placeFrame(fr, kind, area, aspect) {
    const barH = fr.barH || 0;
    const pad = kind === 'phone' ? 2.8 * U : 0;
    let w = area.w, h = (w - pad) / aspect + barH + pad;
    if (h > area.h) { h = area.h; w = (h - barH - pad) * aspect + pad; }
    fr.outer.style.width = w + 'px';
    fr.inner.style.height = (h - barH - pad) + 'px';
    return { w, h };
  }

  function areaOf(L, s) {
    const land = L.land;
    const headH = s.heading ? (land ? 0 : (F.name === 'vertical' ? 20 : 15) * U) : 0;
    return { w: land ? CONTENT.w * 0.6 : CONTENT.w, h: CONTENT.h - headH - (s.heading && !land ? 3.2 * U : 0) };
  }

  S.screen = (s, host) => {
    const L = split(host, s);
    const kind = s.frame || 'browser';
    const fr = frameFor(kind, L.right, s.url);
    L.right.style.display = 'flex'; L.right.style.justifyContent = 'center';
    const src = ctx.asset(ctx.pick(s.image));
    const meta = D.images[src] || { w: 1440, h: 900 };
    const area = areaOf(L, s);
    const aspect = kind === 'phone' ? Math.min(meta.w / meta.h, 0.5) : Math.max(meta.w / meta.h, 1.25);
    const dims = placeFrame(fr, kind, area, aspect);
    const view = el('div', null, fr.inner);
    view.style.position = 'absolute'; view.style.left = 0; view.style.top = 0; view.style.width = '100%'; view.style.transformOrigin = '0 0';
    const im = img(src, view);
    im.style.cssText = 'display:block;width:100%;height:auto';
    const viewW = dims.w - (kind === 'phone' ? 2.8 * U : 0);
    const viewH = parseFloat(fr.inner.style.height);
    const imgH = viewW * (meta.h / meta.w);
    const focus = s.focus || null; // normalized rect in image space
    const scroll = s.scroll != null ? s.scroll : 0;
    let ring;
    if (s.highlight) { ring = el('div', 'ring', view); }
    if (L.h) ctx.readable(L.h, 0.6, s.dur, s.heading);
    if (focus) ctx.event('zoom', s.dur * 0.25);
    // Optional scripted cursor: [{x, y, click?, at?}] in image space (0..1); it glides between points.
    const path = (s.cursor || []).map((c, i, a) => ({ x: c.x, y: c.y, click: !!c.click, at: c.at ?? 0.5 + ((s.dur - 1.2) * (i + 1)) / (a.length + 1) }));
    let cur, rip;
    if (path.length) {
      cur = el('div', 'cursor-arrow', view); cur.innerHTML = CURSOR_SVG;
      rip = el('div', 'ripple', view);
      path.forEach((c) => { if (c.click) ctx.event('click', c.at + 0.38); });
    }
    return (lt) => {
      headingAnim(L.h, lt);
      const a = E.outExpo(prog(lt, 0, 0.7));
      fr.outer.style.opacity = clamp(lt / 0.2);
      fr.outer.style.transform = `translateY(${(1 - a) * 5 * U}px) scale(${0.97 + 0.03 * a})`;
      const p = E.inOutCubic(prog(lt, s.dur * 0.22, s.dur * 0.78));
      let sc = 1, tx = 0, ty = -scroll * Math.max(0, imgH - viewH) * p;
      if (focus) {
        const target = Math.min(viewW / (focus.w * viewW), viewH / (focus.h * imgH)) * 0.86;
        sc = lerp(1, Math.max(1, target), p);
        const cx = (focus.x + focus.w / 2) * viewW, cy = (focus.y + focus.h / 2) * imgH;
        tx = lerp(0, viewW / 2 - cx * sc, p);
        ty = lerp(0, viewH / 2 - cy * sc, p);
        tx = Math.min(0, Math.max(viewW - viewW * sc, tx));
        ty = Math.min(0, Math.max(viewH - imgH * sc, ty));
      }
      view.style.transform = `translate(${tx}px, ${ty}px) scale(${sc})`;
      if (cur) {
        let px = 0.6, py = 0.95, last = null;
        path.forEach((c, i) => { const prev = i ? path[i - 1] : { x: 0.6, y: 0.95 }; const m = E.inOutCubic(prog(lt, c.at - 0.05, c.at + 0.35)); if (lt >= c.at - 0.05) { px = lerp(prev.x, c.x, m); py = lerp(prev.y, c.y, m); last = c; } });
        cur.style.left = px * viewW + 'px'; cur.style.top = py * imgH + 'px';
        cur.style.opacity = clamp((lt - 0.35) / 0.2);
        const ct = last && last.click ? last.at + 0.38 : -9;
        const press = prog(lt, ct - 0.06, ct) - prog(lt, ct, ct + 0.12);
        cur.style.transform = `scale(${(1 - 0.18 * clamp(press)) / sc})`;
        const rp = prog(lt, ct, ct + 0.5);
        rip.style.display = rp > 0 && rp < 1 ? '' : 'none';
        const rs = (2 + 7 * E.outCubic(rp)) * U / sc;
        rip.style.width = rip.style.height = rs + 'px'; rip.style.left = px * viewW - rs / 2 + 'px'; rip.style.top = py * imgH - rs / 2 + 'px'; rip.style.opacity = 1 - rp;
      }
      if (ring) {
        const hlr = s.highlight;
        ring.style.left = hlr.x * viewW + 'px'; ring.style.top = hlr.y * imgH + 'px';
        ring.style.width = hlr.w * viewW + 'px'; ring.style.height = hlr.h * imgH + 'px';
        ring.style.opacity = E.outCubic(prog(lt, s.dur * 0.5, s.dur * 0.5 + 0.4));
      }
      void im;
    };
  };

  // ---- lower third: a name and role (or any short tag) at the bottom of the content area ----
  function lowerThird(s, host) {
    const spec = typeof s.label === 'string' ? { name: s.label } : s.label;
    const box = el('div', 'lower-third', host);
    box.style.left = CONTENT.x + 'px';
    box.style.bottom = (capOn ? H - SAFE.capTop + 1.2 * U : SAFE.bottom) + 'px';
    el('div', 'lt-bar', box);
    const txt = el('div', 'lt-txt', box);
    const nm = el('div', 'lt-name', txt, spec.name);
    const rl = spec.role ? el('div', 'lt-role', txt, spec.role) : null;
    const at = spec.at ?? 0.5, out = Math.max(at + 1.6, s.dur - 0.45);
    ctx.readable(nm, at + 0.4, out, spec.name);
    if (rl) ctx.readable(rl, at + 0.55, out, spec.role);
    return (lt) => {
      const a = E.outExpo(prog(lt, at, at + 0.5)), b = E.inCubic(prog(lt, out, out + 0.3));
      box.style.opacity = clamp(a * 1.4) * (1 - b);
      box.style.transform = `translateX(${(1 - a) * -3 * U}px)`;
      box.querySelector('.lt-bar').style.transform = `scaleY(${a})`;
    };
  }

  // ---- chart: a line or bars drawn as the narration reaches them; one highlighted point in the accent ----
  S.chart = (s, host) => {
    const L = split(host, s);
    const area = areaOf(L, s);
    const data = (s.data || []).map((d, i) => (typeof d === 'number' ? { label: String(i + 1), value: d } : { label: String(d.label ?? i + 1), value: Number(d.value) }));
    const n = data.length;
    const kind = s.kind || (n > 12 ? 'line' : 'bar');
    let hi = typeof s.highlight === 'number' ? s.highlight : data.findIndex((d) => s.highlight != null && d.label.toLowerCase() === String(s.highlight).toLowerCase());
    if (hi < 0 || hi >= n) hi = n - 1;
    const vals = data.map((d) => d.value);
    const lo = Math.min(0, ...vals), top = Math.max(...vals) || 1;
    const fmtV = (v) => (s.prefix || '') + Number(v).toLocaleString('en-US', { maximumFractionDigits: s.decimals ?? (Math.abs(v) < 10 ? 1 : 0) }) + (s.unit || '');
    const w = area.w, h = Math.min(area.h * 0.9, w * (F.name === 'landscape' ? 0.62 : F.name === 'vertical' ? 1.2 : 0.9));
    const wrap = el('div', 'chart', L.right); wrap.style.width = w + 'px'; wrap.style.height = h + 'px';
    const padB = (F.name === 'vertical' ? 5 : 4.2) * U, padT = (F.name === 'vertical' ? 9 : 6.4) * U, plotH = h - padB - padT;
    const y = (v) => padT + plotH * (1 - (v - lo) / (top - lo || 1));
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('width', w); svg.setAttribute('height', h); svg.setAttribute('viewBox', `0 0 ${w} ${h}`); wrap.appendChild(svg);
    const mk = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); svg.appendChild(e); return e; };
    for (let g = 1; g <= 3; g++) mk('line', { x1: 0, x2: w, y1: padT + (plotH * g) / 3, y2: padT + (plotH * g) / 3, class: g === 3 ? 'base' : 'grid' });
    const xs = data.map((_, i) => (kind === 'bar' ? (w * (i + 0.5)) / n : n === 1 ? w / 2 : (w * i) / (n - 1)));
    // When the narration says the highlighted label or its value, the highlight lands on that word.
    const vw = ctx.vo(s.id);
    const key = (s.say || data[hi].label).toLowerCase().replace(/[^a-z0-9 ]/g, '').split(' ').filter((x) => x.length > 1)[0];
    const hitW = key && vw.find((x) => x.norm.startsWith(key));
    const drawEnd = Math.min(s.dur * 0.6, Math.max(1.2, s.dur * 0.45));
    const hlAt = hitW ? Math.max(0.6, hitW.start - 0.1) : drawEnd + 0.1;
    let bars = [], path, dot, len = 0;
    if (kind === 'bar') {
      const bw = (w / n) * 0.66;
      bars = data.map((d, i) => mk('rect', { x: xs[i] - bw / 2, width: bw, y: y(Math.max(0, d.value)), height: Math.abs(y(d.value) - y(0)), rx: Math.min(0.6 * U, bw / 6), class: 'bar' }));
    } else {
      const pts = data.map((d, i) => `${xs[i].toFixed(1)},${y(d.value).toFixed(1)}`);
      mk('path', { d: `M${pts.join(' L')} L${w},${y(lo)} L0,${y(lo)} Z`, class: 'area' });
      path = mk('path', { d: 'M' + pts.join(' L'), class: 'line' });
      len = path.getTotalLength();
      path.style.strokeDasharray = len; path.style.strokeDashoffset = len;
      dot = mk('circle', { cx: xs[hi], cy: y(data[hi].value), r: 1.1 * U, class: 'dot' });
    }
    // labels as HTML so the layout checks can read them
    const showAll = kind === 'bar' && n <= (F.name === 'landscape' ? 10 : 6);
    const xl = data.map((d, i) => { if (!showAll && i !== 0 && i !== n - 1 && i !== hi) return null; const t = el('div', 'chart-x' + (i === hi ? ' hi' : ''), wrap, d.label); t.style.left = xs[i] + 'px'; t.style.top = h - padB + 1 * U + 'px'; return t; });
    const call = el('div', 'chart-call', wrap, fmtV(data[hi].value));
    call.style.left = xs[hi] + 'px'; call.style.top = y(Math.max(data[hi].value, 0)) - 1.6 * U + 'px';
    if (xs[hi] > w * 0.82) call.classList.add('right'); else if (xs[hi] < w * 0.18) call.classList.add('left');
    const src = s.source ? el('div', 'chart-src', wrap, s.source) : null;
    if (L.h) ctx.readable(L.h, 0.6, s.dur, s.heading);
    ctx.readable(call, hlAt + 0.4, s.dur, call.textContent);
    if (src) ctx.readable(src, 0.8, s.dur, s.source);
    ctx.event('pop', hlAt);
    return (lt) => {
      headingAnim(L.h, lt);
      wrap.style.opacity = clamp(lt / 0.25);
      const dp = E.inOutCubic(prog(lt, 0.3, drawEnd));
      if (kind === 'bar') bars.forEach((b, i) => { const q = E.outExpo(prog(dp, i / (n + 2), (i + 3) / (n + 2))); b.style.transform = `scaleY(${q})`; b.style.transformOrigin = `0 ${y(0)}px`; b.classList.toggle('hi', i === hi && lt >= hlAt); });
      else { path.style.strokeDashoffset = len * (1 - dp); const on = lt >= hlAt; dot.style.opacity = on ? 1 : 0; dot.setAttribute('r', (1.1 + 0.5 * (1 - E.outCubic(prog(lt, hlAt, hlAt + 0.4)))) * U); }
      xl.forEach((t) => t && (t.style.opacity = clamp((dp - 0.2) * 2)));
      call.style.opacity = E.outCubic(prog(lt, hlAt, hlAt + 0.35));
      call.style.transform = `translate(-50%, ${(-100 + 30 * (1 - E.outCubic(prog(lt, hlAt, hlAt + 0.4))))}%)`;
      if (src) src.style.opacity = clamp((lt - 0.8) / 0.4);
    };
  };

  const CURSOR_SVG = '<svg viewBox="0 0 32 32" width="100%" height="100%"><path d="M6 3 L6 25 L11.5 19.8 L15.4 28.6 L19.2 26.9 L15.4 18.3 L23 18.3 Z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg>';

  S.flow = (s, host) => {
    const L = split(host, s);
    const kind = s.frame || 'browser';
    const fr = frameFor(kind, L.right, s.url);
    L.right.style.display = 'flex'; L.right.style.justifyContent = 'center';
    const steps = s.steps || [];
    const first = ctx.asset(ctx.pick(steps[0].image));
    const meta = D.images[first] || { w: 1440, h: 900 };
    const area = areaOf(L, s);
    const aspect = kind === 'phone' ? Math.min(meta.w / meta.h, 0.5) : Math.max(meta.w / meta.h, 1.25);
    const dims = placeFrame(fr, kind, area, aspect);
    const viewW = dims.w - (kind === 'phone' ? 2.8 * U : 0);
    const viewH = parseFloat(fr.inner.style.height);
    const imgH = viewW * (meta.h / meta.w);
    const view = el('div', null, fr.inner);
    view.style.position = 'absolute'; view.style.inset = '0'; view.style.transformOrigin = '0 0';
    const layers = steps.map((st) => { const box = el('div', 'layer', view); box.style.height = imgH + 'px'; const im = img(ctx.asset(ctx.pick(st.image)), box); im.style.cssText = 'display:block;width:100%;height:auto'; return box; });
    const cursor = el('div', 'cursor-arrow', view); cursor.innerHTML = CURSOR_SVG;
    const ripple = el('div', 'ripple', view);
    const typed = el('div', 'typed', view);
    if (L.h) ctx.readable(L.h, 0.6, s.dur, s.heading);
    // timing: each step gets an equal share unless it says otherwise
    const t0 = 0.5, avail = s.dur - t0 - 0.6;
    const share = avail / steps.length;
    const plan = steps.map((st, i) => {
      const start = t0 + i * share;
      const tg = st.target || { x: 0.5, y: 0.5, w: 0, h: 0 };
      const cx = (tg.x + tg.w / 2) * viewW, cy = (tg.y + tg.h / 2) * imgH;
      const moveEnd = start + Math.min(0.75, share * 0.45);
      const clickAt = moveEnd + 0.08;
      if (st.action === 'click' || st.action === 'type') ctx.event('click', clickAt);
      let typeTimes = [];
      if (st.action === 'type' && st.text) {
        let tt = clickAt + 0.2;
        typeTimes = [...st.text].map(() => (tt += 0.055));
        typeTimes.forEach((tm, k) => { if (k % 2 === 0) ctx.event('type', tm); });
      }
      const swapAt = st.action === 'type' ? (typeTimes[typeTimes.length - 1] || clickAt) + 0.35 : clickAt + 0.28;
      return { start, cx, cy, moveEnd, clickAt, typeTimes, swapAt, tg, st };
    });
    return (lt) => {
      headingAnim(L.h, lt);
      const a = E.outExpo(prog(lt, 0, 0.7));
      fr.outer.style.opacity = clamp(lt / 0.2);
      fr.outer.style.transform = `translateY(${(1 - a) * 5 * U}px)`;
      // which screenshot is showing
      let shown = 0;
      plan.forEach((p, i) => { if (i > 0 && lt >= plan[i - 1].swapAt) shown = i; });
      layers.forEach((ly, i) => {
        const fadeIn = i === 0 ? 1 : E.outCubic(prog(lt, plan[i - 1].swapAt, plan[i - 1].swapAt + 0.22));
        ly.style.opacity = i <= shown ? fadeIn : 0;
      });
      // cursor path
      let cx = viewW * 0.62, cy = imgH * 0.9;
      let cur = null;
      for (let i = 0; i < plan.length; i++) {
        const p = plan[i];
        const prev = i === 0 ? { cx: viewW * 0.62, cy: Math.min(imgH, viewH) * 0.92 } : plan[i - 1];
        if (lt >= p.start) {
          const m = E.inOutCubic(prog(lt, p.start, p.moveEnd));
          cx = lerp(prev.cx, p.cx, m); cy = lerp(prev.cy, p.cy, m);
          cur = p;
        }
      }
      // gentle camera follow toward the cursor
      const zoom = s.zoom ?? 1.18;
      const zp = E.inOutCubic(prog(lt, 0.4, 1.4));
      const sc = lerp(1, zoom, zp);
      let tx = viewW / 2 - cx * sc, ty = viewH / 2 - cy * sc;
      tx = Math.min(0, Math.max(viewW - viewW * sc, tx));
      ty = Math.min(0, Math.max(viewH - imgH * sc, ty));
      view.style.transform = `translate(${lerp(0, tx, zp)}px, ${lerp(0, ty, zp)}px) scale(${sc})`;
      cursor.style.left = cx + 'px'; cursor.style.top = cy + 'px';
      cursor.style.opacity = clamp((lt - 0.3) / 0.2);
      if (cur) {
        const press = prog(lt, cur.clickAt - 0.06, cur.clickAt) - prog(lt, cur.clickAt, cur.clickAt + 0.12);
        cursor.style.transform = `scale(${(1 - 0.18 * clamp(press)) / sc})`;
        const rp = prog(lt, cur.clickAt, cur.clickAt + 0.5);
        const showR = (cur.st.action === 'click' || cur.st.action === 'type') && rp > 0 && rp < 1;
        const rs = (2 + 7 * E.outCubic(rp)) * U / sc;
        ripple.style.display = showR ? '' : 'none';
        ripple.style.width = ripple.style.height = rs + 'px';
        ripple.style.left = cx - rs / 2 + 'px'; ripple.style.top = cy - rs / 2 + 'px';
        ripple.style.opacity = 1 - rp;
        if (cur.st.action === 'type' && lt < cur.swapAt) {
          const n = cur.typeTimes.filter((tm) => tm <= lt).length;
          typed.style.display = '';
          typed.style.left = cur.tg.x * viewW + 0.8 * U + 'px'; typed.style.top = cur.tg.y * imgH + 'px';
          typed.style.width = cur.tg.w * viewW + 'px'; typed.style.height = cur.tg.h * imgH + 'px';
          typed.style.fontSize = cur.tg.h * imgH * 0.45 + 'px';
          typed.style.color = cur.st.color || '#111';
          typed.textContent = cur.st.text.slice(0, n);
        } else typed.style.display = 'none';
      }
    };
  };

  function highlightCode(line, lang) {
    const rules = [
      [/^(\s*#.*|\s*\/\/.*)$/, 'tk-c'],
    ];
    if (rules[0][0].test(line)) return `<span class="tk-c">${esc(line)}</span>`;
    const re = /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`[^`]*`)|(\/\/.*|#(?![\w{]).*$)|\b(\d+(?:\.\d+)?)\b|\b(const|let|var|function|return|import|from|export|default|if|else|for|while|await|async|new|class|extends|true|false|null|undefined|def|in|of|uses|with|run|on|jobs|steps|name)\b|([A-Za-z_][\w-]*)(?=\s*:)|([A-Za-z_]\w*)(?=\()/gm;
    let out = '', last = 0, m;
    while ((m = re.exec(line))) {
      out += esc(line.slice(last, m.index));
      const cls = m[1] ? 'tk-s' : m[2] ? 'tk-c' : m[3] ? 'tk-n' : m[4] ? 'tk-k' : m[5] ? 'tk-key' : 'tk-f';
      out += `<span class="${cls}">${esc(m[0])}</span>`;
      last = m.index + m[0].length;
    }
    void lang;
    return out + esc(line.slice(last));
  }

  S.code = (s, host) => {
    const L = split(host, s);
    const win = el('div', 'window code', L.right);
    const bar = el('div', 'bar', win); el('i', null, bar); el('i', null, bar); el('i', null, bar);
    if (s.filename) el('div', 'tab', bar, s.filename);
    const src = el('div', 'src', win);
    const lines = String(s.code || '').replace(/\t/g, '  ').split('\n');
    const fs = (s.fontSize || (F.name === 'vertical' ? 3.6 : L.land ? 3.1 : 3)) * U;
    win.style.fontSize = fs + 'px';
    const hl = new Set((s.highlight || []).map((n) => n - 1));
    const rowsN = lines.map((ln, i) => { const r = el('div', 'ln', src); el('span', 'n', r, String(i + 1)); const c2 = el('span', null, r); c2.innerHTML = highlightCode(ln, s.lang) || '&nbsp;'; return r; });
    // shrink if too long
    const maxW = L.land ? CONTENT.w * 0.6 : CONTENT.w;
    win.style.maxWidth = maxW + 'px';
    win.style.minWidth = Math.min(maxW, (L.land ? 0.5 : 0.8) * CONTENT.w) + 'px';
    let size = fs;
    for (let i = 0; i < 20 && (src.scrollWidth > maxW + 2); i++) { size *= 0.93; win.style.fontSize = size + 'px'; }
    const per = Math.min(0.12, (s.dur * 0.45) / Math.max(1, lines.length));
    const at = lines.map((_, i) => 0.35 + i * per);
    at.forEach((a, i) => { if (lines[i].trim() && i % 2 === 0) ctx.event('type', a); });
    const settled = (at[at.length - 1] || 0.35) + 0.3;
    if (L.h) ctx.readable(L.h, 0.6, s.dur, s.heading);
    rowsN.forEach((r, i) => { if (hl.has(i)) ctx.readable(r, settled + 0.2, s.dur, lines[i]); });
    return (lt) => {
      headingAnim(L.h, lt);
      win.style.opacity = clamp(lt / 0.25);
      win.style.transform = `translateY(${(1 - E.outExpo(prog(lt, 0, 0.6))) * 4 * U}px)`;
      rowsN.forEach((r, i) => { const p = prog(lt, at[i], at[i] + 0.25); r.style.opacity = E.outCubic(p); r.style.transform = `translateX(${(1 - E.outCubic(p)) * 1.2 * U}px)`; r.classList.toggle('hl', hl.has(i) && lt > settled); });
    };
  };

  S.footage = (s, host) => {
    const srcId = ctx.pick(s.src);
    const pl = footage({ id: typeof srcId === 'object' ? srcId.id : srcId, from: s.from, speed: s.speed }, host);
    const scrim = el('div', 'scrim', pl.node);
    const side = s.textAt || (F.name === 'landscape' ? 'left' : 'bottom');
    scrim.style.background = side === 'left'
      ? `linear-gradient(90deg, color-mix(in srgb, var(--bg) ${s.dim ?? 82}%, transparent) 0%, color-mix(in srgb, var(--bg) 35%, transparent) 55%, transparent 80%)`
      : `linear-gradient(0deg, color-mix(in srgb, var(--bg) ${s.dim ?? 88}%, transparent) 0%, color-mix(in srgb, var(--bg) 55%, transparent) 45%, color-mix(in srgb, var(--bg) 10%, transparent) 75%)`;
    const box = el('div', 'content left', host);
    box.style.justifyContent = side === 'left' ? 'center' : 'flex-end';
    let spans = [], title, sub;
    if (s.text) {
      title = el('div', 'display t-title', box);
      spans = kinetic(title, s.text);
      fit(title, { max: (F.name === 'vertical' ? 10.5 : 8.8) * U, min: 4 * U, lines: F.name === 'vertical' ? 4 : 3, width: side === 'left' ? CONTENT.w * 0.62 : CONTENT.w });
    }
    if (s.sub) { sub = el('div', 'body t-sub', box, s.sub); sub.style.color = 'var(--fg)'; sub.style.opacity = 0.86; }
    const textEnd = 0.3 + Math.max(0, spans.length - 1) * 0.06 + 0.55;
    if (title) ctx.readable(title, textEnd, s.dur, s.text);
    if (sub) ctx.readable(sub, textEnd + 0.6, s.dur, s.sub);
    return (lt) => {
      pl.update(lt, s.dur);
      animWords(spans, lt, 0.3, { stagger: 0.06 });
      if (sub) fadeUp(sub, lt, textEnd + 0.1, 0.55);
    };
  };

  S.outro = (s, host) => {
    const box = el('div', 'content center', host);
    const logoSrc = s.logo || B.logo;
    let mark;
    if (logoSrc) {
      mark = el('div', 'logo', box);
      if (D.logoSvg) { mark.innerHTML = D.logoSvg; sizeSvg(mark, 14 * U, 50 * U); } else img(ctx.asset(logoSrc), mark);
      if (s.text) { const wm = el('div', 'wordmark', box, s.text); wm.style.fontSize = 7 * U + 'px'; wm.style.marginTop = 2.4 * U + 'px'; mark._wm = wm; }
    } else {
      mark = el('div', 'wordmark', box);
      kinetic(mark, s.text || B.name);
      fit(mark, { max: (F.name === 'vertical' ? 14 : 13) * U, min: 6 * U, lines: 2, width: CONTENT.w });
    }
    const sub = (s.sub || B.tagline) ? el('div', 'body t-sub', box, s.sub || B.tagline) : null;
    const ctaText = s.cta ?? B.install ?? B.url;
    const cta = ctaText ? el('div', 'cta' + (s.ctaStyle === 'ghost' ? ' ghost' : ''), box, ctaText) : null;
    if (cta) {
      const maxW = CONTENT.w * 0.96;
      let fsz = 3 * U * (F.name === 'vertical' ? (TL.pacing === 'tight' ? 1.7 : 1.15) : 1);
      cta.style.fontSize = fsz + 'px';
      for (let i = 0; i < 20 && cta.scrollWidth > maxW; i++) { fsz *= 0.93; cta.style.fontSize = fsz + 'px'; }
    }
    const handle = (s.handle ?? B.handle) ? el('div', 'handle', box, s.handle ?? B.handle) : null;
    let qr;
    if ((s.qr ?? false) && D.qrSvg) { qr = el('div', 'qr', box); qr.innerHTML = D.qrSvg; }
    ctx.event('impact', 0.0);
    ctx.readable(mark, 0.7, s.dur, mark.textContent || B.name);
    if (sub) ctx.readable(sub, 1.0, s.dur, sub.textContent);
    if (cta) ctx.readable(cta, 1.25, s.dur, ctaText);
    if (handle) ctx.readable(handle, 1.5, s.dur, handle.textContent);
    const mSpans = mark.classList.contains('wordmark') ? [...mark.querySelectorAll('.wi')] : [];
    return (lt) => {
      const p = E.outExpo(prog(lt, 0, 0.9));
      void p;
      if (mSpans.length) animWords(mSpans, lt, 0.05, { stagger: 0.07, style: 'rise' });
      else { mark.style.opacity = clamp(lt / 0.2); mark.style.transform = `scale(${0.94 + 0.06 * E.outExpo(prog(lt, 0, 0.8))})`; if (mark._wm) fadeUp(mark._wm, lt, 0.25, 0.6); }
      if (sub) fadeUp(sub, lt, 0.45, 0.6);
      if (cta) { const q = E.outExpo(prog(lt, 0.7, 1.3)); cta.style.opacity = clamp(prog(lt, 0.7, 0.9)); cta.style.transform = `translateY(${(1 - q) * 2 * U}px)`; }
      if (handle) fadeUp(handle, lt, 1.0, 0.5);
      if (qr) fadeUp(qr, lt, 1.1, 0.5);
      box.style.transform = `scale(${1 + 0.015 * (lt / s.dur)})`;
    };
  };

  // ---------- explainer scenes: they land on the words the voice is saying ----------
  /** Scale a whole scene (its --k) to fill the content area: as large as fits with `single` lines unbroken. */
  function fitScene(box, inner, single = [], grow = 1.6) {
    const oneLine = (n) => n.scrollHeight <= parseFloat(getComputedStyle(n).fontSize) * 1.7;
    let k = grow;
    for (let i = 0; i < 50; i++) {
      inner.style.setProperty('--k', k);
      const room = CONTENT.h * (k > 1 ? 0.9 : 1);
      if (inner.scrollHeight <= room + 1 && inner.scrollWidth <= CONTENT.w + 1 && (k <= 1 || single.every(oneLine))) break;
      k *= 0.96;
    }
  }
  const MARK = {
    no: '<svg viewBox="0 0 24 24"><path d="M6 6 L18 18 M18 6 L6 18" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="square"/></svg>',
    yes: '<svg viewBox="0 0 24 24"><path d="M4.5 12.5 L10 18 L19.5 6.5" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="square"/></svg>',
  };

  /** One phrase at a time, filling the frame, cut on the voice. */
  S.slam = (s, host) => {
    const box = el('div', 'content center', host);
    const at = ctx.syncAt(s.parts, { from: 0, early: 0.05 });
    at[0] = Math.min(at[0], 0.05);
    const big = (F.name === 'vertical' ? 19 : 17) * (s.size || 1);
    const nodes = s.parts.map((p, i) => {
      const n = el('div', 'display slam', box);
      kinetic(n, p);
      fit(n, { max: big * U, min: 6 * U, lines: F.name === 'landscape' ? 2 : 4, width: CONTENT.w });
      const end = i + 1 < at.length ? at[i + 1] : s.dur;
      ctx.readable(n, at[i] + 0.04, end, p.replace(/[*_=]/g, ''), { spoken: true });
      if (i) ctx.event('pop', at[i], { i });
      return { n, a: at[i], b: end };
    });
    return (lt) => nodes.forEach(({ n, a, b }, i) => {
      const on = lt >= a && (lt < b || i === nodes.length - 1);
      n.style.display = on ? '' : 'none';
      if (!on) return;
      const p = E.outExpo(prog(lt, a, a + 0.28));
      n.style.transform = `scale(${1.14 - 0.14 * p + 0.03 * prog(lt, a, Math.max(b, a + 0.5))})`;
    });
  };

  /** What people believe, crossed out, then what is true. */
  S.strike = (s, host) => {
    const box = el('div', 'content left strike', host);
    const wrong = el('div', 'display st-wrong', box), wSpans = kinetic(wrong, s.wrong);
    const right = el('div', 'display st-right', box), rSpans = kinetic(right, s.right);
    const top = F.name === 'vertical' ? 10.5 : 8.6;
    fit(wrong, { max: top * U, min: 4.4 * U, lines: 3, width: CONTENT.w });
    fit(right, { max: top * 1.18 * U, min: 5 * U, lines: 4, width: CONTENT.w });
    const [a, b] = ctx.syncAt([s.wrong, s.right], { from: 0.05, to: s.dur * 0.55 });
    const wAt = Math.min(a, 0.02);
    // say: the word the true line lands on, when the line itself is not spoken
    const rAt = Math.max(wAt + 0.72, s.say ? ctx.syncAt([s.say])[0] : b), cut = rAt - 0.3;
    const bars = [...wrong.querySelectorAll('.w')].map((w) => { w.style.overflow = 'visible'; return el('i', 'st-bar', w); });
    const cutDur = 0.3;
    ctx.event('whoosh', cut, { dur: 0.3 });
    ctx.event('hit', rAt, { soft: true });
    ctx.readable(wrong, wAt + 0.35, s.dur, s.wrong, { spoken: true });
    ctx.readable(right, rAt + 0.35, s.dur, s.right, { spoken: true });
    return (lt) => {
      animWords(wSpans, lt, wAt, { stagger: 0.02, dur: 0.25, style: 'fade' });
      const n = bars.length;
      bars.forEach((x, i) => { x.style.transform = `scaleX(${prog(lt, cut + (cutDur * i) / n, cut + (cutDur * (i + 1)) / n)})`; });
      wrong.style.color = lt >= cut + cutDur / 2 ? 'var(--muted)' : '';
      animWords(rSpans, lt, rAt, { stagger: 0.045, dur: 0.4 });
    };
  };

  /** Two sides, the first dimming as the second lands. Stacked on tall formats. */
  S.compare = (s, host) => {
    const box = el('div', 'content left', host);
    const inner = el('div', 'cmp-wrap', box);
    const head = s.heading ? el('div', 'display cmp-head', inner) : null;
    const hSpans = head ? kinetic(head, s.heading) : [];
    const grid = el('div', 'cmp' + (F.name === 'landscape' || F.name === 'square' ? ' wide' : ''), inner);
    const sides = [s.left, s.right].map((v, k) => {
      const card = el('div', 'cmp-side ' + (k ? 'is-right' : 'is-left'), grid);
      const title = el('div', 'cmp-title', card, v.title);
      const items = (v.items || []).map((t) => { const r = el('div', 'cmp-item', card); const m = el('i', 'cmp-mark', r); if (s.neutral) m.classList.add('dot'); else m.innerHTML = MARK[k ? 'yes' : 'no']; el('span', null, r, t); return r; });
      return { card, title, items, v };
    });
    if (head) fit(head, { max: (F.name === 'vertical' ? 9.4 : 6.8) * U, min: 4 * U, lines: 2, width: CONTENT.w });
    fitScene(box, inner, sides.flatMap((x) => [x.title, ...x.items.map((n) => n.lastChild)]));
    const flat = sides.flatMap((x) => [x.v.title, ...(x.v.items || [])]);
    const at = ctx.syncAt(flat, { from: head ? 0.3 : 0.05 });
    let k = 0;
    sides.forEach((x) => { x.at = at[k++]; x.itemAt = x.items.map(() => at[k++]); });
    if (!head) sides[0].at = Math.min(sides[0].at, 0.02);
    if (head) ctx.readable(head, 0.4, s.dur, s.heading);
    sides.forEach((x, i) => {
      ctx.event('pop', x.at, { i });
      ctx.readable(x.title, x.at + 0.3, s.dur, x.v.title, { spoken: true });
      x.items.forEach((n, j) => ctx.readable(n, x.itemAt[j] + 0.3, s.dur, x.v.items[j], { spoken: true }));
    });
    return (lt) => {
      if (head) animWords(hSpans, lt, 0, { stagger: 0.04, dur: 0.4 });
      sides.forEach((x, i) => {
        const p = E.outExpo(prog(lt, x.at, x.at + 0.45));
        x.card.style.opacity = clamp(p * 2);
        x.card.style.transform = `translateY(${(1 - p) * 5 * U}px)`;
        x.items.forEach((n, j) => { const q = E.outExpo(prog(lt, x.itemAt[j], x.itemAt[j] + 0.35)); n.style.opacity = clamp(q * 2); n.style.transform = `translateX(${(1 - q) * -2.5 * U}px)`; });
        if (!i && !s.neutral) x.card.classList.toggle('dim', lt >= sides[1].at + 0.15);
      });
    };
  };

  /** Connected steps: the line runs to each step as the voice reaches it. */
  S.path = (s, host) => {
    const box = el('div', 'content left', host);
    const inner = el('div', 'path-wrap', box);
    const head = s.title ? el('div', 'display cmp-head', inner) : null;
    const hSpans = head ? kinetic(head, s.title) : [];
    const list = el('div', 'path' + (F.name === 'landscape' ? ' wide' : ''), inner);
    const rail = el('i', 'path-rail', list), run = el('i', 'path-run', list);
    const rows = s.items.map((it, i) => {
      const r = el('div', 'path-row', list);
      const dot = el('div', 'path-dot', r); el('b', null, dot, String(i + 1));
      const txt = el('div', 'path-txt', r);
      el('div', 'path-lab', txt, it.label);
      if (it.detail) el('div', 'body path-det', txt, it.detail);
      return { r, dot, txt };
    });
    if (head) fit(head, { max: (F.name === 'vertical' ? 9.4 : 6.8) * U, min: 4 * U, lines: 2, width: CONTENT.w });
    fitScene(box, inner, rows.map((x) => x.txt.firstChild));
    const at = ctx.syncAt(s.items.map((it) => it.say || it.label), { from: head ? 0.4 : 0.1 });
    if (!head) at[0] = Math.min(at[0], 0.02);
    const wide = F.name === 'landscape';
    const lr = list.getBoundingClientRect();
    const mid = rows.map((x) => { const d = x.dot.getBoundingClientRect(); return wide ? d.left + d.width / 2 - lr.left : d.top + d.height / 2 - lr.top; });
    const cross = (() => { const d = rows[0].dot.getBoundingClientRect(); return wide ? d.top + d.height / 2 - lr.top : d.left + d.width / 2 - lr.left; })();
    for (const x of [rail, run]) { x.style[wide ? 'left' : 'top'] = mid[0] + 'px'; x.style[wide ? 'top' : 'left'] = cross + 'px'; x.style[wide ? 'width' : 'height'] = mid[mid.length - 1] - mid[0] + 'px'; }
    if (head) ctx.readable(head, 0.4, s.dur, s.title);
    rows.forEach((x, i) => { ctx.event('pop', at[i], { i }); ctx.readable(x.txt, at[i] + 0.3, s.dur, s.items[i].label + (s.items[i].detail ? ' ' + s.items[i].detail : ''), { spoken: !s.items[i].detail }); });
    const total = mid[mid.length - 1] - mid[0] || 1;
    return (lt) => {
      if (head) animWords(hSpans, lt, 0, { stagger: 0.04, dur: 0.4 });
      let reach = 0;
      for (let i = 1; i < at.length; i++) reach += ((mid[i] - mid[i - 1]) / total) * E.inOutCubic(prog(lt, at[i] - 0.3, at[i] + 0.05));
      rail.style.opacity = clamp(lt / 0.3);
      run.style.transform = wide ? `scaleX(${reach})` : `scaleY(${reach})`;
      const now = at.filter((a) => a <= lt).length - 1;
      rows.forEach((x, i) => {
        const p = E.outExpo(prog(lt, at[i], at[i] + 0.4));
        x.txt.style.opacity = clamp(p * 2) * (i === now ? 1 : 0.72);
        x.txt.style.transform = wide ? `translateY(${(1 - p) * 2.5 * U}px)` : `translateX(${(1 - p) * 3 * U}px)`;
        x.dot.classList.toggle('on', lt >= at[i]);
        x.dot.style.transform = `scale(${lt >= at[i] ? 1 + 0.16 * (1 - E.outCubic(prog(lt, at[i], at[i] + 0.35))) : 0.82})`;
      });
    };
  };

  /** A message thread. Illustrative only: never a real person's messages. */
  /* Two states of one thing: the first picture, wiped over by the second on the word. */
  S.reveal = (s, host) => {
    const box = el('div', 'content reveal', host);
    const head = s.heading ? el('div', 'display cmp-head', box) : null;
    const hSpans = head ? kinetic(head, s.heading) : [];
    if (head) fit(head, { max: (F.name === 'vertical' ? 9 : 6) * U, min: 4 * U, lines: 2, width: CONTENT.w });
    const srcs = [ctx.asset(ctx.pick(s.before)), ctx.asset(ctx.pick(s.after))];
    const meta = D.images[srcs[1]] || D.images[srcs[0]] || { w: 1200, h: 900 };
    const room = CONTENT.h - (head ? head.offsetHeight + 4.4 * U : 0);
    const ar = clamp(meta.w / meta.h, 0.62, 2.1);
    const w = Math.min(CONTENT.w, room * ar), h = Math.min(room, w / ar);
    const card = el('div', 'rv-card', box); card.style.width = w + 'px'; card.style.height = h + 'px';
    const im = srcs.map((src, k) => { const c = el('div', 'rv-pic', card); const i = img(src, c); i.style.objectFit = s.fit || 'cover'; i.style.objectPosition = i.style.transformOrigin = s.position || '50% 50%'; if (!k) c.style.zIndex = 1; else c.style.zIndex = 2; return c; });
    const line = el('i', 'rv-line', card);
    const labels = [s.beforeLabel ?? 'Before', s.afterLabel ?? 'After'];
    const tags = labels.map((t, k) => (t ? el('div', 'rv-tag ' + (k ? 'is-after' : 'is-before'), card, t) : null));
    const say = s.say ? ctx.syncAt([s.say])[0] : isSpoken(labels[1]) ? ctx.syncAt([labels[1]])[0] : s.dur * 0.42;
    const at = Math.max(0.5, Math.min(say, s.dur - 1)), dur = 0.75;
    if (head) ctx.readable(head, 0.4, s.dur, s.heading);
    if (tags[0]) ctx.readable(tags[0], 0.2, at + 0.2, labels[0], { spoken: true });
    if (tags[1]) ctx.readable(tags[1], at + dur * 0.8, s.dur, labels[1], { spoken: true });
    ctx.event('whoosh', at, { dur });
    ctx.event('hit', at + dur, { soft: true });
    return (lt) => {
      if (head) animWords(hSpans, lt, 0, { stagger: 0.04, dur: 0.4 });
      const a = E.outExpo(prog(lt, 0, 0.5)), p = E.inOutCubic(prog(lt, at, at + dur));
      card.style.transform = `translateY(${(1 - a) * 4 * U}px)`;
      // a slow push keeps still pictures alive
      const z = 1 + 0.035 * prog(lt, 0, s.dur);
      for (const c of im) c.firstChild.style.transform = `scale(${z})`;
      im[1].style.clipPath = `inset(0 ${(1 - p) * 100}% 0 0)`;
      line.style.left = p * 100 + '%'; line.style.opacity = p > 0 && p < 1 ? 1 : 0;
      if (tags[0]) { tags[0].style.opacity = clamp(prog(lt, 0.1, 0.3)) * (1 - prog(lt, at + 0.05, at + 0.25)); }
      if (tags[1]) { const q = E.outExpo(prog(lt, at + dur * 0.7, at + dur * 0.7 + 0.35)); tags[1].style.opacity = clamp(q * 2); tags[1].style.transform = `translateY(${(1 - q) * 2 * U}px)`; }
    };
  };

  /* One picture, looked at part by part: the view moves to each point as it is named and the rest dims. */
  S.spotlight = (s, host) => {
    const box = el('div', 'content reveal', host);
    const src = ctx.asset(ctx.pick(s.image)), meta = D.images[src] || { w: 1200, h: 900 };
    const labH = (F.name === 'landscape' ? 9 : 13) * U;
    const maxH = Math.min(CONTENT.h - labH, F.name === 'landscape' ? CONTENT.w / 1.9 : CONTENT.w * 1.12);
    const base = Math.min(CONTENT.w / meta.w, maxH / meta.h);
    // the frame hugs the picture, unless that would make a very thin or very flat one
    const cw = Math.max(meta.w * base, CONTENT.w * 0.7), ch = Math.max(meta.h * base, maxH * 0.45);
    const card = el('div', 'rv-card', box); card.style.width = cw + 'px'; card.style.height = ch + 'px';
    const view = el('div', 'sp-view', card), im = img(src, view);
    im.style.width = meta.w * base + 'px'; im.style.height = meta.h * base + 'px';
    const iw = meta.w * base, ih = meta.h * base;
    const hole = el('div', 'sp-hole', view);
    const labs = el('div', 'sp-labs', box); labs.style.height = labH + 'px'; labs.style.width = cw + 'px';
    const rows = s.points.map((p, i) => { const r = el('div', 'sp-lab', labs); if (s.points.length > 1) el('b', null, r, String(i + 1)); el('span', null, r, p.label); fit(r, { max: (F.name === 'landscape' ? 5 : 6.6) * U, min: 3.4 * U, lines: 2, width: cw }); return r; });
    const at = ctx.syncAt(s.points.map((p) => p.say || p.label), { from: 0.35 });
    at[0] = Math.max(0.3, at[0]);
    for (let i = 1; i < at.length; i++) at[i] = Math.max(at[i], at[i - 1] + 0.5);
    const still = { sc: 1, tx: (cw - iw) / 2, ty: (ch - ih) / 2 };
    const shots = s.points.map((p) => {
      const sc = clamp(Math.min((cw * 0.78) / (p.w * iw), (ch * 0.7) / (p.h * ih)), 1, s.zoom || 3.2);
      const lim = (off, size, frame) => (size * sc <= frame ? (frame - size * sc) / 2 : Math.min(0, Math.max(frame - size * sc, off)));
      return { sc, tx: lim(cw / 2 - (p.x + p.w / 2) * iw * sc, iw, cw), ty: lim(ch / 2 - (p.y + p.h / 2) * ih * sc, ih, ch) };
    });
    at.forEach((t, i) => { ctx.event('zoom', t); ctx.readable(rows[i], t + 0.25, i + 1 < at.length ? at[i + 1] : s.dur, s.points[i].label, { spoken: true }); });
    return (lt) => {
      let cur = { ...still }, box4 = { x: 0, y: 0, w: 1, h: 1 };
      at.forEach((t, i) => {
        const p = E.inOutCubic(prog(lt, t - 0.12, t + 0.42)), q = s.points[i];
        if (p <= 0) return;
        for (const k of ['sc', 'tx', 'ty']) cur[k] = lerp(cur[k], shots[i][k], p);
        for (const k of ['x', 'y', 'w', 'h']) box4[k] = lerp(box4[k], q[k], p);
      });
      view.style.transform = `translate(${cur.tx}px, ${cur.ty}px) scale(${cur.sc})`;
      const pad = (1.2 * U) / cur.sc;
      hole.style.left = box4.x * iw - pad + 'px'; hole.style.top = box4.y * ih - pad + 'px';
      hole.style.width = box4.w * iw + 2 * pad + 'px'; hole.style.height = box4.h * ih + 2 * pad + 'px';
      hole.style.borderRadius = (1.6 * U) / cur.sc + 'px'; hole.style.borderWidth = (0.55 * U) / cur.sc + 'px';
      hole.style.opacity = prog(lt, at[0] - 0.05, at[0] + 0.3);
      rows.forEach((r, i) => {
        const inn = E.outExpo(prog(lt, at[i], at[i] + 0.35)), out = i + 1 < at.length ? prog(lt, at[i + 1] - 0.08, at[i + 1]) : 0;
        r.style.opacity = clamp(inn * 2) * (1 - out); r.style.transform = `translateY(${(1 - inn) * 2.5 * U}px)`;
      });
    };
  };

  /* A list that is worked through: each line lands and is ticked (or crossed) as it is said. */
  S.checklist = (s, host) => {
    const box = el('div', 'content left', host), inner = el('div', 'path-wrap', box);
    const head = s.title ? el('div', 'display cmp-head', inner) : null, hSpans = head ? kinetic(head, s.title) : [];
    const list = el('div', 'ck', inner);
    const items = s.items.map((it) => (typeof it === 'string' ? { label: it } : it));
    const rows = items.map((it) => {
      const r = el('div', 'ck-row' + (it.no ? ' is-no' : ''), list), m = el('i', 'ck-box', r); m.innerHTML = MARK[it.no ? 'no' : 'yes'];
      const pathEl = m.querySelector('path'); pathEl.setAttribute('pathLength', '1'); pathEl.style.strokeDasharray = '1';
      return { r, m, pathEl, txt: el('span', 'ck-lab', r, it.label) };
    });
    if (head) fit(head, { max: (F.name === 'vertical' ? 9.4 : 6.8) * U, min: 4 * U, lines: 2, width: CONTENT.w });
    fitScene(box, inner, rows.map((x) => x.txt));
    const at = ctx.syncAt(items.map((it) => it.say || it.label), { from: head ? 0.4 : 0.1 });
    if (head) ctx.readable(head, 0.4, s.dur, s.title);
    rows.forEach((x, i) => { ctx.event('pop', at[i] + 0.12, { i }); ctx.readable(x.txt, 0.35, s.dur, items[i].label, { spoken: true }); });
    return (lt) => {
      if (head) animWords(hSpans, lt, 0, { stagger: 0.04, dur: 0.4 });
      rows.forEach((x, i) => {
        // the whole list is there from the start, quiet, so the viewer sees how much is coming
        const inn = E.outExpo(prog(lt, 0.03 * i - 0.08, 0.03 * i + 0.32)), p = prog(lt, at[i], at[i] + 0.28), on = lt >= at[i];
        x.r.style.opacity = clamp(inn * 2); x.r.style.transform = `translateX(${(1 - inn) * 3 * U}px)`;
        x.r.classList.toggle('on', on);
        x.pathEl.style.strokeDashoffset = 1 - E.outCubic(p); x.pathEl.style.opacity = on ? 1 : 0;
        x.m.style.transform = `scale(${on ? 1 + 0.18 * (1 - E.outCubic(prog(lt, at[i], at[i] + 0.35))) : 1})`;
      });
    };
  };

  /* A countdown: the places are empty until each one is named, last place first unless "up": true. */
  S.rank = (s, host) => {
    const box = el('div', 'content left', host), inner = el('div', 'path-wrap', box);
    const head = s.title ? el('div', 'display cmp-head', inner) : null, hSpans = head ? kinetic(head, s.title) : [];
    const list = el('div', 'rk', inner), n = s.items.length;
    const place = (i) => (s.up ? i + 1 : n - i);
    const rows = s.items.map((it, i) => {
      const r = el('div', 'rk-row' + (place(i) === 1 ? ' is-top' : ''), list); r.style.order = place(i);
      el('b', 'rk-n', r, String(place(i)));
      const t = el('div', 'rk-txt', r); const lab = el('div', 'path-lab', t, it.label); if (it.detail) el('div', 'body path-det', t, it.detail);
      return { r, t, lab };
    });
    if (head) fit(head, { max: (F.name === 'vertical' ? 9.4 : 6.8) * U, min: 4 * U, lines: 2, width: CONTENT.w });
    fitScene(box, inner, rows.map((x) => x.lab));
    const at = ctx.syncAt(s.items.map((it) => it.say || it.label), { from: head ? 0.4 : 0.1 });
    if (head) ctx.readable(head, 0.4, s.dur, s.title);
    rows.forEach((x, i) => { ctx.event(place(i) === 1 ? 'hit' : 'pop', at[i], { i, soft: true }); ctx.readable(x.t, at[i] + 0.25, s.dur, s.items[i].label + (s.items[i].detail ? ' ' + s.items[i].detail : ''), { spoken: !s.items[i].detail }); });
    return (lt) => {
      if (head) animWords(hSpans, lt, 0, { stagger: 0.04, dur: 0.4 });
      const now = at.filter((a) => a <= lt).length - 1;
      rows.forEach((x, i) => {
        const inn = E.outExpo(prog(lt, 0.03 * place(i) - 0.11, 0.03 * place(i) + 0.29)), p = E.outExpo(prog(lt, at[i], at[i] + 0.4));
        x.r.style.opacity = clamp(inn * 2); x.r.classList.toggle('on', lt >= at[i]); x.r.classList.toggle('now', i === now);
        x.t.style.opacity = clamp(p * 2); x.t.style.transform = `translateX(${(1 - p) * 3 * U}px)`;
      });
    };
  };

  S.chat = (s, host) => {
    const box = el('div', 'content left', host);
    const inner = el('div', 'chat', box);
    if (s.title) el('div', 'body chat-title', inner, s.title);
    const rows = s.messages.map((m) => {
      const r = el('div', 'chat-row ' + (m.from === 'me' ? 'me' : 'them'), inner);
      const b = el('div', 'bubble', r); const t = el('span', null, b, m.text);
      const dots = el('div', 'dots', r); for (let i = 0; i < 3; i++) el('i', null, dots);
      return { r, b, t, dots };
    });
    fitScene(box, inner, [], 1.35);
    const at = ctx.syncAt(s.messages.map((m) => m.say || m.text), { from: 0.05 });
    at[0] = Math.min(at[0], 0.02);
    for (let i = 1; i < at.length; i++) at[i] = Math.max(at[i], at[i - 1] + 0.35);
    rows.forEach((x, i) => { ctx.event('pop', at[i], { i }); ctx.readable(x.b, at[i] + 0.25, s.dur, s.messages[i].text, { spoken: true }); });
    return (lt) => rows.forEach((x, i) => {
      const p = E.outBack(prog(lt, at[i], at[i] + 0.3)), typing = i > 0 && lt >= at[i] - 0.45 && lt < at[i];
      x.b.style.visibility = lt >= at[i] ? 'visible' : 'hidden';
      x.b.style.transform = `scale(${0.8 + 0.2 * p})`;
      x.dots.style.display = typing ? '' : 'none';
      if (typing) [...x.dots.children].forEach((d, j) => { d.style.opacity = 0.35 + 0.65 * Math.max(0, Math.sin(lt * 11 - j * 0.9)); });
    });
  };

  /** Custom HTML scene. Elements animate with data-in="rise|fade|pop|blur|left|right|scale|draw" data-at="0.4" data-dur="0.6". */
  S.html = (s, host) => {
    if (s.css) { const st = el('style', null, document.head); st.textContent = D.html[s.id]?.css || ''; }
    const box = el('div', 'content ' + (s.align || 'center'), host);
    box.innerHTML = D.html[s.id]?.html || '';
    box.querySelectorAll('img[src]').forEach((im) => { const a = ctx.asset(im.getAttribute('src')); if (a) im.src = a; pending.add(im.decode().catch(() => {})); });
    const spoken = ctx.vo(s.id);
    // each cue stands alone (page order is not speaking order); "you#2" is the second "you"
    const sayAt = [...box.querySelectorAll('[data-in][data-say]')].map((n) => {
      const [phrase, nth] = n.dataset.say.split('#');
      const keys = phrase.toLowerCase().split(/\s+/).map((w) => w.replace(/[^a-z0-9]/g, '')).filter(Boolean);
      const hits = keys.length ? spoken.filter((_, i) => keys.every((q, j) => spoken[i + j]?.norm === q)) : [];
      const hit = hits[Math.max(0, (+nth || 1) - 1)];
      return hit ? Math.max(0, hit.start - 0.06) : null;
    });
    const anims = [...box.querySelectorAll('[data-in]')].map((n) => {
      // data-say="word" enters on that spoken word; data-at is the time when the voice never says it
      const heard = n.dataset.say ? sayAt.shift() : null;
      const kind = n.dataset.in, at = heard ?? (+n.dataset.at || 0), dur = +n.dataset.dur || (heard != null ? 0.35 : 0.6);
      if (n.dataset.words != null) { const text = n.textContent; n.textContent = ''; n._spans = kinetic(n, text); }
      if (n.dataset.sfx) ctx.event(n.dataset.sfx, at);
      if (n.dataset.readable != null) ctx.readable(n, at + dur, s.dur, n.textContent);
      return { n, kind, at, dur };
    });
    box.querySelectorAll('[data-fit]').forEach((n) => fit(n, { max: (+n.dataset.fit || 10) * U, min: 3 * U, lines: +n.dataset.lines || 3 }));
    return (lt) => {
      for (const a of anims) {
        if (a.n._spans) { animWords(a.n._spans, lt, a.at, { style: a.kind === 'fade' ? 'fade' : 'rise' }); continue; }
        const p = prog(lt, a.at, a.at + a.dur), e = E.outExpo(p);
        const n = a.n;
        n.style.opacity = a.kind === 'draw' ? 1 : clamp(p * 2);
        if (a.kind === 'rise') n.style.transform = `translateY(${(1 - e) * 4 * U}px)`;
        else if (a.kind === 'left') n.style.transform = `translateX(${(1 - e) * -6 * U}px)`;
        else if (a.kind === 'right') n.style.transform = `translateX(${(1 - e) * 6 * U}px)`;
        else if (a.kind === 'pop' || a.kind === 'scale') n.style.transform = `scale(${0.7 + 0.3 * E.outBack(p)})`;
        else if (a.kind === 'blur') n.style.filter = `blur(${(1 - e) * 14}px)`;
        else if (a.kind === 'draw') n.style.clipPath = `inset(0 ${(1 - e) * 100}% 0 0)`;
      }
    };
  };

  // ---------- build scenes ----------
  const scenes = TL.scenes.map((s) => {
    const node = el('div', 'scene', sceneLayer);
    node.dataset.id = s.id;
    const sbg = el('div', 'scene-bg', node);
    const cam = el('div', 'cam', node);
    curScene = s;
    let bgUpd = null;
    if (s.bg && typeof s.bg === 'object' && (s.bg.footage || s.bg.image)) {
      const pl = footage({ id: ctx.pick(s.bg.footage || s.bg.image), from: s.bg.from }, sbg);
      const scrim = el('div', 'scrim', pl.node);
      scrim.style.background = `color-mix(in srgb, var(--bg) ${Math.round((s.bg.dim ?? 0.72) * 100)}%, transparent)`;
      bgUpd = pl.update;
    } else if (s.bg && typeof s.bg === 'string' && s.bg !== TL.look.bg) {
      bgUpd = buildBg(s.bg, sbg);
    }
    // Kinetic style: text scenes alternate onto a solid accent field with inverted colours.
    const flipIdx = TL.scenes.indexOf(s);
    if (TL.look.flip && flipIdx % 2 === 1 && ['title', 'stat', 'quote', 'outro', 'features'].includes(s.type) && !s.bg) {
      const onA = (la + 0.05) / 0.0535 >= 1.05 / (la + 0.05) ? '#0B0B0E' : '#FFFFFF';
      sbg.style.background = c.accent;
      node.style.setProperty('--fg', onA);
      node.style.setProperty('--muted', `color-mix(in srgb, ${onA} 78%, ${c.accent})`);
      const bgOk = (Math.max(lum(c.bg), la) + 0.05) / (Math.min(lum(c.bg), la) + 0.05) >= 3;
      node.style.setProperty('--accent', bgOk ? c.bg : onA);
      node.style.setProperty('--surface', `color-mix(in srgb, ${onA} 10%, ${c.accent})`);
      node.style.setProperty('--on-accent', c.accent);
      node.classList.add('inv');
    }
    const build = S[s.type] || S.title;
    const upd0 = build(s, cam);
    // on a stat, a plain label is the line under the number, not a name tag
    const lab = s.label && s.type !== 'outro' && !(s.type === 'stat' && typeof s.label === 'string') ? lowerThird(s, node) : null;
    const upd = lab ? (lt) => { upd0(lt); lab(lt); } : upd0;
    node.style.display = 'none';
    return { s, node, cam, upd, bgUpd };
  });
  curScene = null;

  scenes.forEach((sc, i) => { if (i > 0) { const w = twin(sc.s); sc.tin = w; scenes[i - 1].tout = w; sc.tkind = sc.s.transition; if (w > 0) events.push({ type: sc.s.transition === 'flash' ? 'flash' : sc.s.transition === 'glitch' ? 'glitch' : 'whoosh', t: sc.s.start - w / 2, scene: sc.s.id, dur: w, kind: sc.s.transition }); } });
  scenes.forEach((sc) => { sc.tin = sc.tin || 0; sc.tout = sc.tout || 0; });
  // A scene that slides or fades in starts its entrances a few frames before the cut, so it
  // arrives with its content already moving instead of as an empty frame. Text leading the
  // voice by ~6 frames is normal editing; sounds tied to on-screen actions move with it.
  scenes.forEach((sc) => { sc.lead = leadFor(sc.s); });
  const leadOf = (id) => scenes.find((x) => x.s.id === id)?.lead || 0;
  const MUSIC_TIED = new Set(['impact', 'whoosh', 'flash', 'glitch']);
  events.forEach((e) => { if (!MUSIC_TIED.has(e.type)) e.t = +Math.max(0, e.t - leadOf(e.scene)).toFixed(4); });
  readables.forEach((r) => { const l = leadOf(r.scene); r.start -= l; r.end -= l; });
  // Readability windows exclude the outgoing transition
  readables.forEach((r) => { const sc = scenes.find((x) => x.s.id === r.scene); r.end = Math.min(r.end, sc.s.start + sc.s.dur - sc.tout / 2); });

  // ---- newer transitions. p runs 0..1 across the window; the cut sits at p = 0.5 ----
  const jit = (t, k) => { const f = Math.floor(Math.round(t * TL.fps) / 2); const x = Math.sin(f * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x) - 0.5; };
  const rgbSplit = (a) => (a > 0.05 ? `drop-shadow(${a * U}px 0 0 rgba(255,40,80,.75)) drop-shadow(${-a * U}px 0 0 rgba(40,220,255,.75))` : '');
  function inFx(k, p, t) {
    const q = prog(p, 0.5, 1), bell = 1 - Math.abs(p - 0.5) * 2;
    if (k === 'glitch') return { op: p >= 0.5 ? 1 : 0, tf: `translateX(${jit(t, 1) * 6 * U * bell}px) skewX(${jit(t, 2) * 8 * bell}deg)`, filter: rgbSplit(bell * 1.4) };
    if (k === 'rgb-split') return { op: E.inOutCubic(prog(p, 0.3, 0.8)), filter: rgbSplit(bell * 1.6), tf: `scale(${1.02 - 0.02 * E.outCubic(q)})` };
    if (k === 'zoom-blur') return { op: E.outCubic(prog(p, 0.4, 0.75)), tf: `scale(${1.25 - 0.25 * E.outExpo(q)})`, filter: `blur(${(1 - E.outCubic(q)) * 14}px)` };
    if (k === 'light-leak') return { op: E.inOutCubic(prog(p, 0.5, 0.72)) };
    if (k === 'clock-wipe') { const deg = E.inOutCubic(p) * 360.5; return { mask: `conic-gradient(from 0deg at 50% 50%, #000 ${deg}deg, transparent ${deg}deg)` }; }
    if (k === 'pixelate') return { op: p >= 0.5 ? 1 : 0, filter: bell > 0.02 ? 'url(#fx-pixel)' : '' };
    if (k === 'checkerboard') return { op: p >= 0.5 ? 1 : 0 };
    if (k === 'flip') return { op: p >= 0.5 ? 1 : 0, tf: `perspective(${200 * U}px) rotateY(${(1 - E.outCubic(q)) * -90}deg)` };
    return {};
  }
  function outFx(k, p, t) {
    const q = prog(p, 0, 0.5), bell = 1 - Math.abs(p - 0.5) * 2;
    if (k === 'glitch') return { op: p < 0.5 ? 1 : 0, tf: `translateX(${jit(t, 3) * 6 * U * bell}px) skewX(${jit(t, 4) * 8 * bell}deg)`, filter: rgbSplit(bell * 1.4) };
    if (k === 'rgb-split') return { filter: rgbSplit(bell * 1.6) };
    if (k === 'zoom-blur') return { op: 1 - E.inCubic(prog(p, 0.25, 0.6)), tf: `scale(${1 + 0.5 * E.inCubic(q)})`, filter: `blur(${E.inCubic(q) * 16}px)` };
    if (k === 'light-leak') return { op: 1 - E.inOutCubic(prog(p, 0.28, 0.5)) };
    if (k === 'clock-wipe') { const deg = E.inOutCubic(p) * 360.5; return { mask: `conic-gradient(from 0deg at 50% 50%, transparent ${deg}deg, #000 ${deg}deg)` }; }
    if (k === 'pixelate') return { op: p < 0.5 ? 1 : 0, filter: bell > 0.02 ? 'url(#fx-pixel)' : '' };
    if (k === 'checkerboard') return { op: p < 0.5 ? 1 : 0 };
    if (k === 'flip') return { op: p < 0.5 ? 1 : 0, tf: `perspective(${200 * U}px) rotateY(${E.inCubic(q) * 90}deg)` };
    return {};
  }

  function applyTransition(sc, t) {
    const st = sc.s.start, en = st + sc.s.dur;
    let op = 1, tf = '', clip = '', filter = '', mask = '';
    const T = {};
    // incoming
    if (sc.tin > 0 && t < st + sc.tin / 2) {
      const p = prog(t, st - sc.tin / 2, st + sc.tin / 2);
      const k = sc.tkind;
      if (k === 'fade') { op = E.inOutCubic(prog(p, 0.5, 1)); }
      else if (k === 'push') { tf = `translateX(${(1 - E.inOutQuint(p)) * 100}%)`; }
      else if (k === 'rise') { tf = `translateY(${(1 - E.inOutQuint(p)) * 100}%)`; }
      else if (k === 'zoom') { const q = prog(p, 0.45, 1); op = E.outCubic(q); tf = `scale(${0.88 + 0.12 * E.outCubic(q)})`; filter = `blur(${(1 - q) * 10}px)`; }
      else if (k === 'wipe') { op = p >= 0.5 ? 1 : 0; }
      else if (k === 'flash') { op = p >= 0.5 ? 1 : 0; tf = p >= 0.5 ? `scale(${1.06 - 0.06 * E.outCubic(prog(t, st, st + 0.3))})` : ''; }
      else Object.assign(T, inFx(k, p, t));
      ({ op, tf, clip, filter } = { op: T.op ?? op, tf: T.tf ?? tf, clip: T.clip ?? clip, filter: T.filter ?? filter });
    }
    // outgoing
    if (sc.tout > 0 && t > en - sc.tout / 2) {
      const nxt = scenes[scenes.indexOf(sc) + 1];
      const p = prog(t, en - sc.tout / 2, en + sc.tout / 2);
      const k = nxt.tkind;
      if (k === 'fade') { op = 1 - E.inOutCubic(prog(p, 0, 0.5)); }
      else if (k === 'push') { tf = `translateX(${-E.inOutQuint(p) * 100}%)`; }
      else if (k === 'rise') { tf = `translateY(${-E.inOutQuint(p) * 22}%) scale(${1 - 0.06 * p})`; op = 1 - 0.6 * p; }
      else if (k === 'zoom') { const q = prog(p, 0, 0.55); op = 1 - E.inCubic(q); tf = `scale(${1 + 0.35 * E.inCubic(q)})`; filter = `blur(${q * 8}px)`; }
      else if (k === 'wipe') { op = p < 0.5 ? 1 : 0; }
      else if (k === 'flash') { op = p < 0.5 ? 1 : 0; }
      else { const O = outFx(k, p, t); op = O.op ?? op; tf = O.tf ?? tf; filter = O.filter ?? filter; if (O.mask) T.mask = O.mask; }
    }
    mask = T.mask || '';
    sc.node.style.webkitMaskImage = sc.node.style.maskImage = mask;
    sc.node.style.opacity = op;
    sc.node.style.transform = tf;
    sc.node.style.clipPath = clip;
    sc.node.style.filter = filter;
  }

  function globalFx(t) {
    let fl = 0, wx = -101;
    for (const sc of scenes) {
      if (!sc.tin) continue;
      const st = sc.s.start;
      if (sc.tkind === 'flash') fl = Math.max(fl, 1 - Math.abs(t - st) / 0.12);
      if (sc.tkind === 'wipe' && Math.abs(t - st) < sc.tin / 2) { const p = prog(t, st - sc.tin / 2, st + sc.tin / 2); wx = lerp(-101, 101, E.inOutCubic(p)); }
    }
    flash.style.opacity = clamp(fl) * 0.85;
    wipe.style.transform = `translateX(${wx}%)`;
    // light leak, checkerboard, glitch bands and pixel size for whichever cut is active
    let lk = 0, lx = 0, ck = -1, gb = 0, px = 0;
    for (const sc of scenes) {
      if (!sc.tin || Math.abs(t - sc.s.start) >= sc.tin / 2) continue;
      const p = prog(t, sc.s.start - sc.tin / 2, sc.s.start + sc.tin / 2), bell = 1 - Math.abs(p - 0.5) * 2;
      if (sc.tkind === 'light-leak') { lk = E.inOutCubic(bell); lx = p; }
      if (sc.tkind === 'checkerboard') ck = p;
      if (sc.tkind === 'glitch') gb = bell;
      if (sc.tkind === 'pixelate') px = Math.max(px, E.inOutCubic(bell));
    }
    leak.style.opacity = lk;
    if (lk > 0) leak.style.backgroundPosition = `${lerp(100, 0, lx)}% 50%, ${lerp(0, 100, lx)}% 50%`;
    checker.style.display = ck >= 0 ? 'grid' : 'none';
    if (ck >= 0) for (const c of CK.cells) { const a = ck < 0.5 ? E.outCubic(prog(ck * 2, c.d * 0.55, c.d * 0.55 + 0.45)) : 1 - E.inCubic(prog((ck - 0.5) * 2, c.d * 0.55, c.d * 0.55 + 0.45)); c.n.style.transform = `scale(${a})`; }
    glitchBands.style.display = gb > 0.05 ? 'block' : 'none';
    if (gb > 0.05) GB.forEach((b, i) => { b.style.top = `${(jit(t, 10 + i) + 0.5) * 100}%`; b.style.height = `${(0.6 + Math.abs(jit(t, 20 + i)) * 4) * U}px`; b.style.transform = `translateX(${jit(t, 30 + i) * 30}%)`; b.style.opacity = gb * (0.4 + Math.abs(jit(t, 40 + i))); });
    if (px > 0) setPixel(2 + px * 3.2 * U);
  }

  // ---------- captions ----------
  const cues = D.cues;
  let capBox = null, capKey = null, capWords = [];
  function captions(t) {
    if (!capOn) return;
    const cue = cues.find((q) => t >= q.start && t < q.end);
    const key = cue ? cue.start : null;
    if (key !== capKey) {
      capLayer.innerHTML = '';
      capKey = key;
      capWords = [];
      if (cue) {
        capBox = el('div', 'cap', capLayer);
        // one run of text, so a name in Latin letters keeps its order inside a right-to-left line
        if (D.captions.translated) el('span', null, capBox, cue.words.map((w) => w.text).join(' ').replace(/([A-Za-z0-9&.'-]{1,14}) (?=[A-Za-z0-9])/g, D.captions.rtl ? '$1\u00a0' : '$1 '));
        else cue.words.forEach((w) => { capWords.push(el('span', 'cw', capBox, D.captions.style === 'single' && !D.captions.translated ? w.text.replace(/[,.;:]+$/, '') : w.text)); });
      }
    }
    if (!cue) return;
    const under = scenes.find((sc) => t >= sc.s.start && t < sc.s.start + sc.s.dur);
    capLayer.classList.toggle('inv', !!under && under.node.classList.contains('inv'));
    const style = D.captions.translated && D.captions.style === 'single' ? 'clean' : D.captions.style;
    const p = prog(t, cue.start, cue.start + 0.12);
    capBox.style.opacity = E.outCubic(p);
    if (style !== 'single') capBox.style.transform = `translateY(${(1 - E.outCubic(p)) * 0.8 * U}px) scale(${0.97 + 0.03 * E.outCubic(p)})`;
    // the spoken words are in another language, so no single word is lit
    if (D.captions.translated) return;
    let active = -1;
    cue.words.forEach((w, i) => {
      const on = t >= w.start && t < (cue.words[i + 1] ? cue.words[i + 1].start : cue.end);
      if (on) active = i;
      capWords[i].classList.toggle('on', on);
      capWords[i].classList.toggle('said', t >= w.start);
    });
    if (style === 'single') {
      // one word at a time; hold the last word until the cue ends
      const idx = active >= 0 ? active : cue.words.findLastIndex((w) => t >= w.start);
      capWords.forEach((cw, i) => { cw.style.display = i === idx ? '' : 'none'; });
      const w = cue.words[Math.max(0, idx)];
      const q = E.outBack(prog(t, w.start, w.start + 0.14));
      capBox.style.transform = `scale(${0.8 + 0.2 * q})`;
    } else if (style === 'box') {
      capWords.forEach((cw, i) => { cw.style.transform = i === active ? `scale(${1 + 0.06 * E.outBack(prog(t, cue.words[i].start, cue.words[i].start + 0.12))})` : ''; });
    }
  }
  // register caption readables for checks
  if (capOn) cues.forEach((q) => readables.push({ caption: true, start: q.start, end: q.end, text: q.words.map((w) => w.text).join(' '), scene: null }));

  // ---------- grain ----------
  const gAmt = TL.look.grain || 0;
  const gctx = grainCanvas.getContext('2d');
  const GW = Math.ceil(W / 3), GH = Math.ceil(H / 3);
  grainCanvas.width = GW; grainCanvas.height = GH;
  grainCanvas.style.width = W + 'px'; grainCanvas.style.height = H + 'px';
  grainCanvas.style.opacity = gAmt ? Math.min(1, gAmt * 4) : 0;
  const gimg = gAmt ? gctx.createImageData(GW, GH) : null;
  function grain(frame) {
    if (!gAmt) return;
    const r = rng(frame * 7919 + 17);
    const d = gimg.data;
    for (let i = 0; i < d.length; i += 4) { const v = (r() * 255) | 0; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
    gctx.putImageData(gimg, 0, 0);
  }

  // ---------- seek ----------
  async function seek(t) {
    bgUpdate(t);
    for (const sc of scenes) {
      const st = sc.s.start, en = st + sc.s.dur;
      const vis = t >= st - sc.tin / 2 && t < en + sc.tout / 2;
      sc.node.style.display = vis ? '' : 'none';
      if (!vis) continue;
      const lt = t - st;
      if (sc.bgUpd) sc.bgUpd(lt, sc.s.dur);
      sc.upd(Math.max(0, lt + sc.lead));
      applyTransition(sc, t);
    }
    globalFx(t);
    if (wmark) {
      const now = scenes.find((sc) => t >= sc.s.start && t < sc.s.start + sc.s.dur);
      const hide = !now || now.s.type === 'outro' || now.s.watermark === false;
      wmark.style.opacity = hide ? 0 : (TL.look.watermark.opacity ?? 0.85) * clamp((t - 0.6) / 0.4);
    }
    captions(t);
    grain(Math.floor(Math.round(t * TL.fps) / 2));
    if (pending.size) { const ps = [...pending]; pending.clear(); await Promise.all(ps); }
  }

  /** Data for quality checks: readable text with boxes at a given time. */
  function measure(t) {
    const out = [];
    readables.forEach((r, i) => {
      if (t < r.start || t > r.end) return;
      const node = r.caption ? capLayer.querySelector('.cap') : r.node;
      if (!node) return;
      let b = node.getBoundingClientRect();
      try {
        const rg = document.createRange(); rg.selectNodeContents(node); const tb = rg.getBoundingClientRect();
        // tight horizontally (text extent), but never taller than the element's own line boxes
        if (tb.width > 0 && tb.height > 0) { const top = Math.max(tb.top, b.top), bot = Math.min(tb.bottom, b.bottom); b = { left: tb.left, right: tb.right, width: tb.width, top, bottom: bot, height: Math.max(1, bot - top) }; }
      } catch (e) { /* keep box */ }
      // visible fraction after clipping by overflow-hidden ancestors (scrolled-off terminal rows are not on screen)
      let cx0 = b.left, cy0 = b.top, cx1 = b.right, cy1 = b.bottom;
      for (let a = node.parentElement; a && a !== document.body; a = a.parentElement) {
        const st = getComputedStyle(a);
        if (st.overflow === 'hidden' || st.overflowY === 'hidden' || st.overflowX === 'hidden') { const ab = a.getBoundingClientRect(); cx0 = Math.max(cx0, ab.left); cy0 = Math.max(cy0, ab.top); cx1 = Math.min(cx1, ab.right); cy1 = Math.min(cy1, ab.bottom); }
      }
      const visFrac = Math.max(0, cx1 - cx0) * Math.max(0, cy1 - cy0) / Math.max(1, b.width * b.height);
      const cs = getComputedStyle(node);
      const colors = new Set();
      let minFs = Infinity, minW = 400;
      // Text sitting on its own solid fill (a subtitle word box, a CTA pill) is judged against that fill, not the scene.
      const solidBg = (n) => { for (let e = n; e && e !== node.parentElement; e = e.parentElement) { const m = getComputedStyle(e).backgroundColor.match(/rgba?\(([^)]+)\)/); if (m) { const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); if ((p[3] ?? 1) > 0.9) return getComputedStyle(e).backgroundColor; } } return null; };
      const walk = (n) => { if ([...n.childNodes].some((k) => k.nodeType === 3 && k.textContent.trim())) { const st = getComputedStyle(n); const sb = solidBg(n); colors.add(sb ? `${st.color}|${sb}` : st.color); const fz = parseFloat(st.fontSize); if (fz < minFs) { minFs = fz; minW = +st.fontWeight || 400; } } for (const k of n.children) walk(k); };
      walk(node);
      out.push({ i, scene: r.scene, caption: !!r.caption, text: r.text, x: b.left, y: b.top, w: b.width, h: b.height, overflowX: node.scrollWidth > node.clientWidth + 2 && cs.overflow !== 'visible', fontSize: Number.isFinite(minFs) ? minFs : parseFloat(cs.fontSize), weight: Number.isFinite(minFs) ? minW : +cs.fontWeight || 400, color: cs.color, colors: [...colors], visible: cs.visibility !== 'hidden' && +cs.opacity > 0.05 && visFrac > 0.5 });
    });
    return out;
  }
  function hideText(ids, on) {
    ids.forEach((i) => { const r = readables[i]; const node = r.caption ? capLayer.querySelector('.cap') : r.node; if (!node) return; node.style.color = on ? 'transparent' : ''; node.querySelectorAll('*').forEach((k) => { if (on) { k.dataset.fxc = k.style.color; k.dataset.fxb = k.style.background; if (r.caption) k.style.background = 'transparent'; k.style.color = 'transparent'; k.style.textShadow = 'none'; k.style.webkitTextStroke = '0'; } else { k.style.color = k.dataset.fxc || ''; if (r.caption) k.style.background = k.dataset.fxb || ''; k.style.textShadow = ''; k.style.webkitTextStroke = ''; } }); if (on) { node.style.textShadow = 'none'; node.style.webkitTextStroke = '0'; } else { node.style.textShadow = ''; node.style.webkitTextStroke = ''; } });
  }

  window.FX = {
    seek,
    measure,
    hideText,
    events: events.sort((a, b) => a.t - b.t),
    readables: readables.map((r, i) => ({ i, scene: r.scene, caption: !!r.caption, spoken: !!r.spoken, start: +r.start.toFixed(3), end: +r.end.toFixed(3), text: r.text })),
    scenes: scenes.map((sc) => ({ id: sc.s.id, start: sc.s.start, dur: sc.s.dur, tin: sc.tin, tout: sc.tout })),
    safe: { ...SAFE, contentBottom, W, H, name: F.name },
    text: () => document.getElementById('stage').innerText,
  };
  window.FX_READY = true;
})();
