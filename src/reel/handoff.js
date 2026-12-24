/*
 * Hand finished reels to primetime (github.com/aijacob/primetime), which schedules and posts them.
 * Writes two files and posts nothing: primetime.csv for `primetime import`, and primetime.json, the
 * arguments for its schedule_batch tool. Both leave every post waiting for approval in primetime.
 */
import fs from 'node:fs';
import path from 'node:path';
import { FlexitError, readJSON, writeJSON, exists } from '../util.js';
import { platformsOf, lintKit, firstSeconds } from '../kit.js';
import { fullText } from '../playbooks.js';
import { openReel, reelHash, reelsRoot } from './project.js';

/** kit.json platform -> primetime platform, its post format, and which render suits it. */
const TARGETS = {
  instagram: { platform: 'instagram', format: 'reel', files: ['vertical'] },
  facebook: { platform: 'facebook', format: 'reel', files: ['vertical', 'portrait'] },
  tiktok: { platform: 'tiktok', format: 'video', files: ['vertical'] },
  youtubeShorts: { platform: 'youtube', format: 'short', files: ['vertical'] },
  linkedin: { platform: 'linkedin', format: 'video', files: ['portrait', 'square', 'vertical'] },
  threads: { platform: 'threads', format: 'video', files: ['vertical', 'portrait'] },
  x: { platform: 'x', format: 'video', files: ['landscape', 'square', 'portrait', 'vertical'] },
};
const COLS = ['date', 'time', 'platforms', 'text', 'media', 'title', 'first_comment', 'format', 'campaign'];
export const csvCell = (v) => { const s = String(v ?? ''); return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

/** Dates for the nth reel, or nothing, which lets primetime pick the best open slot. */
export function slotFor(i, { start, times = ['19:30'] } = {}) {
  if (!start) return { date: '', time: '' };
  const m = String(start).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const d = m && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (!d || d.toISOString().slice(0, 10) !== start) throw new FlexitError(`"${start}" is not a date`, 'Use YYYY-MM-DD.');
  for (const t of times) if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) throw new FlexitError(`"${t}" is not a time`, 'Use 24-hour HH:MM, for example 19:30.');
  d.setUTCDate(d.getUTCDate() + Math.floor(i / times.length));
  return { date: d.toISOString().slice(0, 10), time: times[i % times.length] };
}

/** One row per platform, because each has its own copy. Throws when a reel is not ready to post. */
export function reelPosts(name, { slot = { date: '', time: '' }, cut, cwd } = {}) {
  const reel = openReel(name, cwd), other = cut && cut !== 'main' ? cut : null;
  const hash = reelHash(reel, other); // also says so when there is no such version
  const all = exists(reel.state) ? readJSON(reel.state) : null, st = other ? all?.cuts?.[other] : all;
  if (!st?.rendered || st.draft) throw new FlexitError(`${name}${other ? ` (${other})` : ''} is not rendered yet`, `Run \`flexit reel render ${name}\`.`);
  if (st.rendered !== hash) throw new FlexitError(`${name} changed since it was rendered`, `Run \`flexit reel render ${name}\` again.`);
  if (st.errors) throw new FlexitError(`${name} has ${st.errors} check error${st.errors > 1 ? 's' : ''}`, 'Fix what check-report.md lists and render again.');
  const kitFile = path.join(reel.dir, 'kit.json');
  if (!exists(kitFile)) throw new FlexitError(`${name} has no post copy`, `Write ${path.relative(process.cwd(), kitFile)} (\`flexit kit --example\` shows the shape).`);
  const kit = readJSON(kitFile), cfg = reel.config;
  const bad = lintKit(kit, { allow: [cfg.url, cfg.handle, cfg.email, cfg.install, ...(cfg.allow || [])].filter(Boolean), firstSeconds: firstSeconds(reel.dir) }).filter((i) => i.level === 'error');
  if (bad.length) throw new FlexitError(`${name}: fix the post copy first\n  - ${bad.map((b) => b.msg).join('\n  - ')}`);
  const manifest = readJSON(path.join(reel.dir, ...(other ? ['cuts', other] : []), 'flexit.json'));
  const posts = [], skipped = [];
  for (const [key, e] of Object.entries(platformsOf(kit))) {
    const t = TARGETS[key];
    const fmt = t?.files.find((f) => st.files[f]);
    if (!fmt) { skipped.push(key); continue; }
    posts.push({
      name, key, platform: t.platform, format: t.format, media: path.join(reel.dir, st.files[fmt]), ...slot,
      text: key === 'youtubeShorts' ? [e.description || e.text, (e.hashtags || []).map((h) => (h.startsWith('#') ? h : `#${h}`)).join(' ')].filter(Boolean).join('\n\n') : fullText(e),
      title: e.title || '', first_comment: e.firstComment || e.reply || '', campaign: reel.data.series || cfg.reel?.series || '',
      alt: kit.alt || '', // OpenAI's terms ask for the AI voice to be disclosed; the others leave it to you
      ai: manifest.voice?.provider === 'openai',
    });
  }
  return { reel, posts, skipped, cut: other };
}

export function exportReels(names, { start, times, aiLabel = false, cut, cwd } = {}) {
  if (!names.length) throw new FlexitError('No reels to export', '`flexit reel list` shows where each one stands.');
  const { dir } = reelsRoot(cwd);
  const all = names.map((n, i) => reelPosts(n, { slot: slotFor(i, { start, times }), cut, cwd }));
  const posts = all.flatMap((x) => x.posts);
  if (!posts.length) throw new FlexitError('None of these reels has copy for a platform primetime can post video to', `Add one of: ${Object.keys(TARGETS).join(', ')}.`);
  const csv = path.join(dir, 'primetime.csv'), json = path.join(dir, 'primetime.json');
  fs.writeFileSync(csv, [COLS.join(','), ...posts.map((p) => [p.date, p.time, p.platform, p.text, p.media, p.title, p.first_comment, p.format, p.campaign].map(csvCell).join(','))].join('\n') + '\n');
  writeJSON(json, { posts: posts.map((p) => ({
    text: p.text, platforms: [p.platform], media: [p.media], ...(p.alt ? { alt_texts: [p.alt] } : {}), format: p.format, when: p.date ? `${p.date} ${p.time}` : 'queue', approval: 'required',
    ...(p.campaign ? { campaign: p.campaign } : {}),
    options: { ...(p.title ? { title: p.title } : {}), ...(p.first_comment ? { first_comment: p.first_comment } : {}), ...(p.ai || aiLabel ? { is_aigc: true } : {}) },
  })) });
  for (const x of all) { const st = readJSON(x.reel.state), exported = new Date().toISOString(); writeJSON(x.reel.state, x.cut ? { ...st, cuts: { ...st.cuts, [x.cut]: { ...st.cuts[x.cut], exported } } } : { ...st, exported }); }
  return { csv, json, posts, skipped: all.flatMap((x) => x.skipped.map((k) => `${x.reel.name}: ${k}`)), ai: aiLabel || posts.some((p) => p.ai) };
}
