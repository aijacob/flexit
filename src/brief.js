/* The brief: what the video is for, where it plays, how it looks and sounds, and what copy to write.
   One question list serves the interactive CLI, `flexit brief --json` for agents, and brief.json. */
import path from 'node:path';
import readline from 'node:readline';
import { STYLES, TONES, CAPTION_STYLES } from './timeline.js';
import { MOODS } from './audio/music.js';
import { writeJSON, readJSON, exists, log, c, FlexitError } from './util.js';

export const PLATFORMS = {
  reels: { label: 'Instagram Reels', format: 'vertical', kit: 'instagram' },
  tiktok: { label: 'TikTok', format: 'vertical', kit: 'tiktok' },
  shorts: { label: 'YouTube Shorts', format: 'vertical', kit: 'youtubeShorts' },
  youtube: { label: 'YouTube video', format: 'landscape', kit: 'youtube' },
  x: { label: 'X', format: 'landscape', kit: 'x' },
  linkedin: { label: 'LinkedIn feed', format: 'portrait', kit: 'linkedin' },
  'instagram-feed': { label: 'Instagram feed post', format: 'portrait', kit: 'instagram' },
  facebook: { label: 'Facebook feed', format: 'portrait', kit: 'facebook' },
  threads: { label: 'Threads', format: 'portrait', kit: 'threads' },
  bluesky: { label: 'Bluesky', format: 'landscape', kit: 'bluesky' },
  producthunt: { label: 'Product Hunt', format: 'landscape', kit: 'producthunt' },
  showhn: { label: 'Hacker News (Show HN)', format: 'landscape', kit: 'showhn' },
  reddit: { label: 'Reddit', format: 'landscape', kit: 'reddit' },
  readme: { label: 'GitHub README', format: 'landscape', kit: null },
  website: { label: 'Website hero', format: 'landscape', kit: null },
  square: { label: 'Square, works in any feed', format: 'square', kit: null },
};

export const PURPOSES = {
  launch: { label: 'Product launch', tone: 'default', length: 30 },
  feature: { label: 'New feature or update', tone: 'default', length: 20 },
  ad: { label: 'Paid ad', tone: 'chaotic', length: 15 },
  demo: { label: 'Demo or how-to', tone: 'app-store', length: 45 },
  investor: { label: 'Investor update or pitch', tone: 'polished', length: 45 },
  hiring: { label: 'Hiring', tone: 'chill', length: 30 },
  event: { label: 'Event or announcement', tone: 'cinematic', length: 20 },
  teaser: { label: 'Teaser, coming soon', tone: 'cinematic', length: 15 },
};

const VOICES = {
  'female-us': { label: 'Female, warm American (Heart, best quality)', voice: 'af_heart' },
  'female-bright': { label: 'Female, bright American (Bella)', voice: 'af_bella' },
  'female-uk': { label: 'Female, British (Emma)', voice: 'bf_emma' },
  'male-us': { label: 'Male, American (Michael)', voice: 'am_michael' },
  'male-deep': { label: 'Male, deeper American (Fenrir)', voice: 'am_fenrir' },
  'male-uk': { label: 'Male, British (George)', voice: 'bm_george' },
  none: { label: 'No voiceover, music only', voice: null },
};

/** Ordered by importance. An agent asks the first four, then the rest only if it cannot infer them. */
export const QUESTIONS = [
  { key: 'purpose', header: 'Purpose', question: 'What is this video for?', multi: false, options: Object.entries(PURPOSES).map(([v, p]) => ({ value: v, label: p.label })) },
  { key: 'platforms', header: 'Platforms', question: 'Where will it be posted? This picks the aspect ratios (9:16, 16:9, 4:5, 1:1).', multi: true, options: Object.entries(PLATFORMS).map(([v, p]) => ({ value: v, label: `${p.label} (${{ vertical: '9:16', landscape: '16:9', portrait: '4:5', square: '1:1' }[p.format]})` })) },
  { key: 'style', header: 'Style', question: 'Which design style?', multi: false, options: Object.entries(STYLES).map(([v, s]) => ({ value: v, label: v[0].toUpperCase() + v.slice(1), description: s.label })) },
  { key: 'subtitles', header: 'Subtitles', question: 'Burned-in subtitles? (most feeds autoplay muted)', multi: false, options: [...Object.entries(CAPTION_STYLES).map(([v, d]) => ({ value: v, label: v[0].toUpperCase() + v.slice(1), description: d })), { value: 'off', label: 'No subtitles' }] },
  { key: 'postCaptions', header: 'Post copy', question: 'Write the post captions too, tuned for each platform (hooks, hashtags, keywords, link placement)?', multi: false, options: [{ value: 'yes', label: 'Yes, for every platform' }, { value: 'no', label: 'No, just the video' }] },
  { key: 'stock', header: 'Stock', question: 'Stock footage (Pexels, Pixabay) where it helps set a scene?', multi: false, options: [{ value: 'ask', label: 'Ask me before adding any clip', description: 'you see numbered previews and pick' }, { value: 'never', label: 'No stock footage', description: 'only my product, screenshots and own footage' }] },
  { key: 'voice', header: 'Voice', question: 'Voiceover?', multi: false, options: Object.entries(VOICES).map(([v, x]) => ({ value: v, label: x.label })) },
  { key: 'audience', header: 'Audience', question: 'Who is it for?', multi: false, options: ['developers', 'consumers', 'business buyers', 'creators', 'investors', 'students and parents', 'job seekers'].map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1) })) },
  { key: 'length', header: 'Length', question: 'How long?', multi: false, options: [15, 30, 45, 60].map((n) => ({ value: n, label: `About ${n} seconds` })) },
  { key: 'cta', header: 'Call to action', question: 'What should viewers do at the end?', multi: false, options: [['install', 'Install or run a command'], ['visit', 'Visit the website'], ['signup', 'Sign up or join the waitlist'], ['buy', 'Buy or book'], ['star', 'Star the repo'], ['follow', 'Follow for more']].map(([value, label]) => ({ value, label })) },
  { key: 'tone', header: 'Tone', question: 'Tone (how it moves and sounds)?', multi: false, options: Object.keys(TONES).map((v) => ({ value: v, label: v })) },
  { key: 'music', header: 'Music', question: 'Music mood?', multi: false, options: [...Object.keys(MOODS).map((v) => ({ value: v, label: v })), { value: 'none', label: 'No music' }] },
];

/** Turn answers into brief.json. Unanswered keys get sensible defaults derived from the answered ones. */
export function resolveBrief(ans = {}) {
  const purpose = PURPOSES[ans.purpose] ? ans.purpose : 'launch';
  const P = PURPOSES[purpose];
  let platforms = Array.isArray(ans.platforms) ? ans.platforms : String(ans.platforms || '').split(',').map((s) => s.trim()).filter(Boolean);
  platforms = platforms.filter((p) => PLATFORMS[p]);
  if (!platforms.length) platforms = ['x', 'reels', 'linkedin', 'readme'];
  const order = ['vertical', 'landscape', 'portrait', 'square'];
  const formats = [...new Set(platforms.map((p) => PLATFORMS[p].format))].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const vertical = formats.includes('vertical');
  const subStyle = ans.subtitles === 'off' ? null : CAPTION_STYLES[ans.subtitles] ? ans.subtitles : vertical ? 'box' : 'pop';
  const v = VOICES[ans.voice] || (/^[ab][fm]_/.test(ans.voice || '') ? { voice: ans.voice } : VOICES['female-us']);
  const style = STYLES[ans.style] ? ans.style : 'studio';
  const brief = {
    purpose,
    audience: ans.audience || null,
    platforms,
    formats,
    style,
    tone: TONES[ans.tone] ? ans.tone : P.tone,
    length: +ans.length || P.length,
    cta: ans.cta || (purpose === 'hiring' ? 'visit' : 'install'),
    subtitles: { enabled: !!subStyle, style: subStyle || 'pop' },
    postCaptions: ans.postCaptions !== 'no' && ans.postCaptions !== false,
    stock: ans.stock === 'never' ? 'never' : 'ask',
    kitPlatforms: [...new Set(platforms.map((p) => PLATFORMS[p].kit).filter(Boolean))],
    voice: { enabled: !!v.voice, voice: v.voice },
    music: ans.music === 'none' ? { enabled: false } : { mood: MOODS[ans.music] ? ans.music : null },
    notes: ans.notes || null,
  };
  if (!brief.music.mood) delete brief.music.mood;
  return brief;
}

export function describeBrief(b) {
  const fmt = { vertical: '9:16', landscape: '16:9', portrait: '4:5', square: '1:1' };
  return [
    `${PURPOSES[b.purpose].label}${b.audience ? ` for ${b.audience}` : ''}, about ${b.length}s`,
    `Formats: ${b.formats.map((f) => `${f} ${fmt[f]}`).join(', ')} (for ${b.platforms.map((p) => PLATFORMS[p].label).join(', ')})`,
    `Style: ${b.style}, tone: ${b.tone}${b.music.enabled === false ? ', no music' : b.music.mood ? `, ${b.music.mood} music` : ''}`,
    `Voice: ${b.voice.enabled ? b.voice.voice : 'none'}; subtitles: ${b.subtitles.enabled ? b.subtitles.style : 'off'}`,
    `Stock footage: ${b.stock === 'never' ? 'none' : 'only clips you approve'}`,
    `Post captions: ${b.postCaptions ? b.kitPlatforms.join(', ') || 'none needed' : 'no'}; call to action: ${b.cta}`,
  ];
}

/** Line reader that also works with piped input (readline/promises drops lines that arrive early). */
function lineReader() {
  const rl = readline.createInterface({ input: process.stdin, terminal: false });
  const queue = [], waiters = [];
  let closed = false;
  rl.on('line', (l) => { if (waiters.length) { if (!process.stdin.isTTY) process.stdout.write(l + '\n'); waiters.shift()(l); } else queue.push(l); });
  rl.on('close', () => { closed = true; while (waiters.length) waiters.shift()(''); });
  return {
    question(prompt) {
      process.stdout.write(prompt);
      if (queue.length) { const l = queue.shift(); if (!process.stdin.isTTY) process.stdout.write(l + '\n'); return Promise.resolve(l); }
      if (closed) { process.stdout.write('\n'); return Promise.resolve(''); }
      return new Promise((r) => waiters.push(r));
    },
    close: () => rl.close(),
  };
}

async function ask(rl, q, def) {
  console.log(`\n${c.bold(q.question)}${q.multi ? c.dim(' (numbers separated by commas)') : ''}`);
  q.options.forEach((o, i) => console.log(`  ${c.orange(String(i + 1).padStart(2))}  ${o.label}${o.description ? c.dim(`  ${o.description}`) : ''}`));
  const line = (await rl.question(`  ${c.dim(`[${def ?? 'enter to skip'}]`)} › `)).trim();
  if (!line) return def;
  const picks = line.split(/[,\s]+/).map((x) => q.options[+x - 1]?.value ?? x).filter((x) => x !== '');
  return q.multi ? picks : picks[0];
}

/** Interactive in a terminal; with `set` (key=value pairs) or answers it writes without asking. */
export async function runBrief(dir, { set = {}, interactive = process.stdin.isTTY, quick = false } = {}) {
  const file = path.join(dir, 'brief.json');
  const prev = exists(file) ? readJSON(file) : {};
  const answers = { ...(prev.answers || {}), ...set };
  if (interactive && !Object.keys(set).length) {
    const rl = lineReader();
    console.log(c.bold('\nFlexIt brief') + c.dim('  (press enter to keep a default)'));
    const qs = quick ? QUESTIONS.slice(0, 5) : QUESTIONS;
    for (const q of qs) {
      const def = answers[q.key] ?? (q.key === 'platforms' ? undefined : undefined);
      answers[q.key] = await ask(rl, q, Array.isArray(def) ? def.join(',') : def);
    }
    const notes = (await rl.question(`\n${c.bold('Anything else?')} ${c.dim('(a line you want said, a feature to focus on, what to avoid)')}\n  › `)).trim();
    if (notes) answers.notes = notes;
    rl.close();
  }
  for (const [k, v] of Object.entries(answers)) if (typeof v === 'string' && k === 'platforms') answers[k] = v.split(',').map((s) => s.trim());
  const brief = { ...resolveBrief(answers), answers, updatedAt: new Date().toISOString() };
  writeJSON(file, brief);
  console.log('');
  for (const l of describeBrief(brief)) log.info(l);
  log.ok(`${path.relative(process.cwd(), file)} saved`);
  return brief;
}

export function parseSet(pairs = []) {
  const out = {};
  for (const p of pairs) {
    const i = p.indexOf('=');
    if (i < 1) throw new FlexitError(`Expected key=value, got "${p}"`);
    const k = p.slice(0, i), v = p.slice(i + 1);
    if (!QUESTIONS.some((q) => q.key === k) && k !== 'notes') throw new FlexitError(`Unknown brief field "${k}" (${QUESTIONS.map((q) => q.key).join(', ')}, notes)`);
    out[k] = k === 'platforms' ? v.split(',').map((s) => s.trim()) : v;
  }
  return out;
}
