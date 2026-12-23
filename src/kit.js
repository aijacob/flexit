/* Launch kit: post copy for each platform, checked against what works there now, plus credits. */
import fs from 'node:fs';
import path from 'node:path';
import { readJSON, exists, FlexitError, log, c } from './util.js';
import { scan } from './redact.js';
import { PLAYBOOKS, ALIASES, RESEARCHED, entry, fullText, lintPlatform } from './playbooks.js';

export const SLOP = [/excited to (share|announce)/i, /game[- ]?changer/i, /revolutioni[sz]e/i, /\bstreamline/i, /\bunlock\b/i, /supercharge/i, /\belevate\b/i, /\bseamless(ly)?\b/i, /\bdelve\b/i, /\bleverage\b/i, /cutting[- ]edge/i, /in today's (fast-paced|digital)/i, /\bempower/i, /\bharness the power/i, /🚀/u];
const URL_RE = /https?:\/\/\S+/g;
const xLen = (s) => s.replace(URL_RE, 'x'.repeat(23)).length; // X counts every link as 23 characters

/** Normalise kit.json: aliases, strings or objects. Returns { [platform]: entry }. */
export function platformsOf(kit) {
  const out = {};
  for (const [k, v] of Object.entries(kit)) {
    const key = ALIASES[k] || k;
    if (PLAYBOOKS[key]) out[key] = entry(v);
  }
  if (out.showhn && kit.showhn?.title) out.showhn.title = kit.showhn.title;
  if (out.reddit && kit.reddit?.body) out.reddit.text = kit.reddit.body;
  return out;
}

/** All checks: platform rules, generic launch phrases, em dashes, secrets, and the brief's platforms. */
export function lintKit(kit, { allow = [], keywords, firstSeconds, wanted = [] } = {}) {
  const out = [];
  const P = platformsOf(kit);
  const kws = keywords || kit.keywords || [];
  for (const [key, e] of Object.entries(P)) {
    const pb = PLAYBOOKS[key];
    const text = [e.title, e.text, e.description, e.tagline, e.reply, e.firstComment].filter(Boolean).join('\n');
    if (key === 'x' && xLen(fullText(e)) > 280) out.push({ level: 'error', key, msg: `X: ${xLen(fullText(e))}/280 characters (links count as 23)` });
    out.push(...lintPlatform(key, e, { keywords: kws, firstSeconds }).filter((i) => !(key === 'x' && /characters$/.test(i.msg) && /\/280/.test(i.msg))));
    for (const re of SLOP) if (re.test(text)) out.push({ level: 'warn', key, msg: `${pb.label}: "${text.match(re)[0]}" reads as generic launch copy` });
    if (/—/.test(text)) out.push({ level: 'warn', key, msg: `${pb.label}: has an em dash; on social copy it reads as machine-written` });
    for (const h of scan(text, { allow })) out.push({ level: h.kind === 'secret' ? 'error' : 'warn', key, msg: `${pb.label}: contains ${h.label}: ${h.value}` });
  }
  if (kit.alt && [...kit.alt].length > 1000) out.push({ level: 'error', key: 'alt', msg: `Alt text is ${[...kit.alt].length}/1000 characters` });
  if (!kit.alt) out.push({ level: 'warn', key: 'alt', msg: 'no alt text: add "alt", a scene-by-scene description of the video' });
  for (const w of wanted) if (!P[w]) out.push({ level: 'warn', key: w, msg: `the brief lists ${PLAYBOOKS[w]?.label || w} but kit.json has no copy for it` });
  if (!Object.keys(P).length) out.push({ level: 'error', key: 'kit', msg: 'kit.json has no platform copy' });
  return out;
}

function pickFile(manifest, key) {
  const outs = manifest?.outputs || {};
  const want = PLAYBOOKS[key]?.file || [];
  const f = want.find((x) => outs[x]);
  return f ? { fmt: f, ...outs[f], preferred: f === want[0] } : null;
}

/** Text spoken or shown in the first 3 seconds, for keyword checks. */
export function firstSeconds(dir) {
  const m = exists(path.join(dir, 'flexit.json')) ? readJSON(path.join(dir, 'flexit.json')) : null;
  const tl = exists(path.join(dir, 'timeline.json')) ? readJSON(path.join(dir, 'timeline.json')) : null;
  if (!tl) return null;
  const starts = m ? Object.fromEntries(m.scenes.map((s) => [s.id, s.start])) : {};
  let t = 0;
  const parts = [];
  for (const s of tl.scenes || []) {
    const st = starts[s.id] ?? t;
    if (st < 3) parts.push(s.vo, s.kicker, s.text, s.sub, s.heading, s.title);
    t += (s.duration || (s.beats || 4) * 0.5);
  }
  return parts.filter(Boolean).join(' ').replace(/[*_=]/g, '');
}

/** Validate kit.json and write launch-kit.md + share-copy.txt. */
export function buildKit(dir, { config = {} } = {}) {
  const file = path.join(dir, 'kit.json');
  if (!exists(file)) throw new FlexitError(`No kit.json in ${dir}`, 'Write kit.json with your posts (see `flexit kit --example`, and `flexit kit --guide` for what works on each platform).');
  const kit = readJSON(file);
  const manifest = exists(path.join(dir, 'flexit.json')) ? readJSON(path.join(dir, 'flexit.json')) : null;
  const brief = exists(path.join(dir, 'brief.json')) ? readJSON(path.join(dir, 'brief.json')) : null;
  const allow = [config.url, config.handle, config.email, config.install, ...(config.allow || [])].filter(Boolean);
  const issues = lintKit(kit, { allow, firstSeconds: firstSeconds(dir), wanted: brief?.postCaptions ? brief.kitPlatforms : [] });
  const P = platformsOf(kit);
  const creditText = exists(path.join(dir, 'credits.txt')) ? fs.readFileSync(path.join(dir, 'credits.txt'), 'utf8').trim() : '';
  const md = ['# Launch kit', '', `_Platform rules researched ${RESEARCHED}. Platforms change often; re-check before a big launch._`, ''];
  if (kit.keywords?.length) md.push(`**Search keywords:** ${kit.keywords.join(', ')}`, '');
  if (manifest) {
    md.push('## Files', '');
    for (const [fmt, o] of Object.entries(manifest.outputs || {})) md.push(`- **${fmt}**: \`${o.video}\` (cover \`${o.poster}\`)`);
    if (manifest.captions) md.push('- **Subtitles**: `captions.srt` / `captions.vtt` (also burned in)');
    if (manifest.readme) md.push('- **README**: `readme.gif` / `readme.mp4`');
    md.push('');
  }
  const order = [...(brief?.kitPlatforms || []), ...Object.keys(PLAYBOOKS)].filter((k, i, a) => a.indexOf(k) === i);
  for (const key of order) {
    const e = P[key];
    if (!e) continue;
    const pb = PLAYBOOKS[key];
    md.push(`## ${pb.label}`, '');
    const f = pickFile(manifest, key);
    if (f) md.push(`Upload \`${f.video}\`${f.preferred ? '' : ` (best is ${pb.file[0]}; render it with --formats ${pb.file[0]})`}, cover \`${f.poster}\`.`, '');
    if (e.title) md.push('**Title**', '', '```text', e.title, '```', '');
    if (e.tagline) md.push('**Tagline**', '', '```text', e.tagline, '```', '');
    const body = key === 'showhn' ? [kit.showhn.url, e.text].filter(Boolean).join('\n\n') : fullText(e);
    if (body) md.push(`**${e.title ? 'Description' : 'Post'}**`, '', '```text', body, '```', '');
    if (e.description && e.text) md.push('**Description**', '', '```text', e.description, '```', '');
    if (e.reply) md.push('**First reply**', '', '```text', e.reply, '```', '');
    if (e.firstComment) md.push('**First comment**', '', '```text', e.firstComment, '```', '');
    if (e.topic) md.push(`**Topic tag:** ${e.topic}`, '');
    if (key === 'youtube' && manifest) {
      const ch = chapters(manifest);
      if (ch.list.length) md.push('**Chapters** (paste at the end of the description)', '', '```text', ch.list.join('\n'), '```', '');
      else md.push(`_No chapters: ${ch.reason}._`, '');
    }
    if ((key === 'youtube' || key === 'youtubeShorts') && exists(path.join(dir, 'thumbnail.jpg'))) md.push('Thumbnail: `thumbnail.jpg` (1280×720).', '');
    if (pb.checklist?.length) { md.push('Checklist:'); for (const x of pb.checklist) md.push(`- [ ] ${x}`); md.push(''); }
  }
  if (kit.alt) md.push('## Alt text', '', '```text', kit.alt, '```', '');
  if (creditText) md.push('## Credits', '', '```text', creditText, '```', '');
  if (issues.length) { md.push('## Copy check', ''); for (const i of issues) md.push(`- ${i.level === 'error' ? '**error**' : i.level}: ${i.msg}`); md.push(''); }
  fs.writeFileSync(path.join(dir, 'launch-kit.md'), md.join('\n'));
  const share = P.x ? fullText(P.x) : Object.values(P)[0] ? fullText(Object.values(P)[0]) : '';
  if (share) fs.writeFileSync(path.join(dir, 'share-copy.txt'), share.trim() + '\n');
  for (const i of issues) (i.level === 'error' ? log.err : i.level === 'warn' ? log.warn : log.info)(i.msg);
  log.ok(`launch-kit.md and share-copy.txt written ${issues.length ? c.dim(`(${issues.length} note${issues.length > 1 ? 's' : ''})`) : ''}`);
  return { issues, errors: issues.filter((i) => i.level === 'error').length };
}

/**
 * YouTube chapters from the render manifest. YouTube only shows chapters when the first starts at
 * 0:00, there are at least three, and each runs ten seconds or more, so short videos get none.
 * Scenes with a "chapter" field start chapters; otherwise headed scenes are grouped until each is long enough.
 */
export function chapters(manifest) {
  const sc = manifest?.scenes || [];
  if (!sc.length || (manifest.duration || 0) < 30) return { list: [], reason: 'YouTube needs a video of 30 seconds or more with three chapters of 10 seconds each' };
  const explicit = sc.some((s) => s.chapter);
  const marks = [];
  for (const s of sc) {
    const name = explicit ? s.chapter : s.title;
    if (!name) continue;
    if (!marks.length) { marks.push({ t: 0, name }); continue; }
    if (explicit || s.start - marks[marks.length - 1].t >= 10) marks.push({ t: s.start, name });
  }
  if (marks.length) marks[0].t = 0;
  while (marks.length > 1 && manifest.duration - marks[marks.length - 1].t < 10) marks.pop();
  const ok = marks.length >= 3 && marks.every((m, i) => (marks[i + 1]?.t ?? manifest.duration) - m.t >= 10);
  const ts = (t) => { const s = Math.floor(t); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  return ok ? { list: marks.map((m) => `${ts(m.t)} ${m.name}`) } : { list: [], reason: 'not enough scenes of 10 seconds or more for three chapters; add "chapter" to the scenes that start one' };
}

/** Writing guide for the platforms in the brief (or all), printed for an agent or a person. */
export function guide(keys) {
  const list = (keys?.length ? keys : Object.keys(PLAYBOOKS)).map((k) => ALIASES[k] || k).filter((k) => PLAYBOOKS[k]);
  const lines = [`Post copy guide (researched ${RESEARCHED})`, ''];
  for (const k of list) {
    const pb = PLAYBOOKS[k];
    const lim = Object.entries(pb.limits).map(([a, b]) => `${a} ${b}`).join(', ');
    lines.push(`${pb.label} [kit key: ${k}]  limits: ${lim}; hashtags: ${pb.hashtags.ideal.join('-')} (max ${pb.hashtags.max}); link: ${{ reply: 'in the first reply', comment: 'in the first comment', bio: 'in bio only', description: 'in the description', ok: 'fine in the post' }[pb.link]}`);
    for (const w of pb.write) lines.push(`  - ${w}`);
    lines.push('');
  }
  return lines.join('\n');
}

/** Gather every credit the video needs: music, stock, voice, fonts. */
export function credits(tl, manifest) {
  const lines = [];
  const m = tl.audio.music;
  if (m.enabled) lines.push(m.source === 'file' ? `Music: ${m.credit || path.basename(m.file)}` : `Music: original score generated by FlexIt (${m.mood}, ${m.bpm} bpm). Free to use, no attribution required.`);
  const v = manifest.voice;
  if (v) {
    if (v.provider === 'kokoro') lines.push(`Voice: Kokoro-82M text-to-speech (Apache-2.0), voice ${v.voice}. AI-generated voice.`);
    if (v.provider === 'elevenlabs') lines.push('Voice: ElevenLabs text-to-speech. AI-generated voice.');
    if (v.provider === 'openai') lines.push('Voice: OpenAI text-to-speech. AI-generated voice (OpenAI requires telling viewers the voice is AI-generated).');
    if (v.provider === 'recording') lines.push('Voice: recorded by the maker.');
    if (v.provider === 'system') lines.push('Voice: operating system text-to-speech.');
  }
  const stockFiles = new Set();
  for (const s of tl.scenes) {
    const refs = JSON.stringify([s.src, s.bg, s.image]).match(/"([^"]+\.(?:mp4|webm|mov|jpe?g|png|webp))"/gi) || [];
    for (const r of refs) stockFiles.add(r.replace(/"/g, ''));
  }
  const creditFiles = new Set([...stockFiles].map((f) => path.join(path.dirname(path.resolve(tl.base, f)), 'credits.json')));
  for (const cf of creditFiles) {
    if (!exists(cf)) continue;
    const list = readJSON(cf);
    for (const [file, cr] of Object.entries(list)) {
      if (![...stockFiles].some((f) => path.resolve(tl.base, f) === path.resolve(path.dirname(cf), file))) continue;
      lines.push(`Footage: ${cr.credit}${cr.url ? ` (${cr.url})` : ''}`);
    }
  }
  const f = tl.brand.fonts;
  lines.push(`Type: ${[...new Set([f.display?.family || f.display, f.body?.family || f.body, f.mono?.family || f.mono])].join(', ')} (SIL Open Font License).`);
  lines.push('Made with FlexIt: github.com/aijacob/flexit');
  return lines;
}
export function writeCredits(outDir, tl, manifest) {
  fs.writeFileSync(path.join(outDir, 'credits.txt'), credits(tl, manifest).join('\n') + '\n');
}

export const EXAMPLE_KIT = {
  keywords: ['launch video generator', 'product demo video'],
  x: { text: 'One plain line on what it does.\n\nA second line on why it matters.', reply: 'Try it: https://github.com/you/your-tool' },
  linkedin: { text: 'The problem in one line.\n\nWhat you built and how it works, in two short paragraphs.\n\nWhat would you use it for?', firstComment: 'https://github.com/you/your-tool', hashtags: ['#opensource'] },
  instagram: { text: 'Launch video generator that writes the voiceover for you\n\nOne line on what happens in the video. Send this to someone shipping this week. Link in bio.', hashtags: ['#indiehackers', '#buildinpublic', '#devtools'] },
  tiktok: { text: 'launch video generator for developers. Which project would you run it on?', hashtags: ['#buildinpublic', '#devtools'] },
  youtubeShorts: { title: 'Launch video generator in 1 command', description: 'Launch video generator: turns a repo into a video with voiceover and subtitles.\nhttps://github.com/you/your-tool', hashtags: ['#devtools'] },
  threads: { text: 'Short, first-person version of the post.', topic: 'Indie Hackers' },
  bluesky: 'Short version with the link https://github.com/you/your-tool',
  showhn: { title: 'Show HN: YourTool, one plain line on what it does', url: 'https://github.com/you/your-tool', text: 'Why you built it, how it works, what is rough. Plain text.' },
  reddit: { title: 'I built YourTool to fix a specific annoyance', body: 'Context, what it does, link, ask for feedback.', subreddits: ['r/SideProject'] },
  producthunt: { tagline: 'Under 60 characters, says what it does', description: 'Under 260 characters.' },
  alt: 'A 20-second launch video. It opens on the line "You built it", types a command in a terminal, shows three features appearing one by one, and ends on the install command.',
};
