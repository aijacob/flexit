/*
 * What happened after posting. Numbers are typed in or imported from a CSV, kept in results.json
 * beside each reel, and read back as plain comparisons. Small samples are called small: nothing here
 * claims a winner until the gap is wider than chance would explain.
 */
import fs from 'node:fs';
import path from 'node:path';
import { FlexitError, readJSON, writeJSON, exists } from '../util.js';
import { HOOK_GROUPS, hookById } from './hooks.js';

export const METRICS = ['views', 'reach', 'likes', 'comments', 'saves', 'shares', 'follows', 'clicks', 'watch'];
/** The number that says a reel did the job it was made for. */
export const GOAL_METRIC = { follow: 'follows', comment: 'comments', save: 'saves', share: 'shares', visit: 'clicks', book: 'clicks' };
const MIN_VIEWS = 300, MIN_REELS = 3;

const file = (reel) => path.join(reel.dir, 'results.json');
export const readResults = (reel) => (exists(file(reel)) ? readJSON(file(reel)).posts || [] : []);

const number = (k, v) => { const n = Number(String(v).replace(/[,\s]/g, '')); if (!Number.isFinite(n) || n < 0) throw new FlexitError(`"${v}" is not a number for ${k}`); return n; };

/** Save the latest numbers for one post. Platform numbers are running totals, so new ones replace old. */
export function recordResult(reel, input, { cut = 'main', platform = 'instagram' } = {}) {
  const nums = Object.fromEntries(METRICS.filter((k) => input[k] != null && input[k] !== '').map((k) => [k, number(k, input[k])]));
  if (!nums.views) throw new FlexitError(`${reel.name}: results need views above zero`, 'For example: --views 2400 --saves 61');
  if (!/^[a-z]{1,20}$/i.test(platform)) throw new FlexitError(`"${platform}" is not a platform name`);
  const known = ['main', ...(reel.data.variants || []).map((v) => v.id)];
  if (!known.includes(cut) && !exists(path.join(reel.dir, 'captions', `${cut}.json`))) throw new FlexitError(`${reel.name} has no version "${cut}"`, `Versions: ${known.join(', ')}`);
  const p = platform.toLowerCase(), posts = readResults(reel).filter((x) => !(x.cut === cut && x.platform === p));
  const row = { cut, platform: p, at: new Date().toISOString(), ...nums };
  writeJSON(file(reel), { posts: [...posts, row] });
  return row;
}

/** Rows of a CSV with quoted cells. */
export function parseCsv(text) {
  const rows = [[]]; let cell = '', q = false;
  const s = String(text).replace(/^\ufeff/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { if (ch === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { rows[rows.length - 1].push(cell); cell = ''; }
    else if (ch === '\n') { rows[rows.length - 1].push(cell.replace(/\r$/, '')); cell = ''; rows.push([]); }
    else cell += ch;
  }
  rows[rows.length - 1].push(cell.replace(/\r$/, ''));
  const [head, ...body] = rows.filter((r) => r.some((x) => x.trim()));
  const keys = (head || []).map((h) => h.trim().toLowerCase());
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] || '').trim()])));
}

export function importResults(csv, open) {
  if (!exists(csv)) throw new FlexitError(`No file at ${csv}`);
  const rows = parseCsv(fs.readFileSync(csv, 'utf8')), done = [], skipped = [];
  if (!rows.length || !('reel' in rows[0]) || !('views' in rows[0])) throw new FlexitError('The CSV needs a header row with at least "reel" and "views"', `Other columns it reads: version, platform, ${METRICS.filter((m) => m !== 'views').join(', ')}.`);
  for (const [i, r] of rows.entries()) {
    try { recordResult(open(r.reel), r, { cut: r.version || r.cut || 'main', platform: r.platform || 'instagram' }); done.push(r.reel); }
    catch (e) { skipped.push(`row ${i + 2}: ${e.message}`); }
  }
  return { done, skipped };
}

/** Chance (0 to 1) of a gap this wide between two rates if they were really the same. */
export function chance(a, na, b, nb) {
  const p = (a + b) / (na + nb), se = Math.sqrt(p * (1 - p) * (1 / na + 1 / nb));
  if (!se) return 1;
  const z = Math.abs(a / na - b / nb) / se, t = 1 / (1 + 0.2316419 * z);
  return Math.min(1, 2 * (Math.exp((-z * z) / 2) / Math.sqrt(2 * Math.PI)) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))));
}

const total = (rows, k) => rows.reduce((a, r) => a + (r[k] || 0), 0);
const median = (xs) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** Openings of one reel side by side, on the thing the reel asks for. Only posts on the same platform are compared. */
export function compareCuts(reel) {
  const metric = GOAL_METRIC[reel.data.goal], ids = ['main', ...(reel.data.variants || []).map((v) => v.id)], out = [];
  const posts = readResults(reel).filter((r) => ids.includes(r.cut) && r[metric] != null);
  for (const platform of new Set(posts.map((r) => r.platform))) {
    const rows = posts.filter((r) => r.platform === platform).map((r) => ({ cut: r.cut, views: r.views, count: r[metric], rate: r[metric] / r.views })).sort((a, b) => b.rate - a.rate);
    if (rows.length < 2) continue;
    const [x, y] = rows, few = rows.some((r) => r.views < MIN_VIEWS), odds = chance(x.count, x.views, y.count, y.views) * (rows.length * (rows.length - 1)) / 2;
    out.push({ platform, metric, rows, verdict: few ? 'early' : odds < 0.05 ? 'clear' : 'close', best: x.cut });
  }
  return out;
}

/** Which kinds of opening have done well across the account, best first. Needs a few reels of each kind. */
export function learn(reels) {
  const by = {};
  for (const r of reels) {
    const metric = GOAL_METRIC[r.data.goal];
    for (const cut of ['main', ...(r.data.variants || []).map((v) => v.id)]) {
      const formula = cut === 'main' ? r.data.hook?.formula : r.data.variants.find((v) => v.id === cut)?.formula, group = hookById(formula)?.group;
      const rows = readResults(r).filter((x) => x.cut === cut && x[metric] != null), views = total(rows, 'views');
      if (!group || views < MIN_VIEWS) continue;
      (by[r.data.goal] ??= []).push({ reel: r.name, cut, group, rate: total(rows, metric) / views });
    }
  }
  // a save rate and a comment rate cannot be averaged, so each is measured against its own goal's middle
  const lift = {};
  for (const list of Object.values(by)) { const mid = median(list.map((x) => x.rate)); if (mid > 0) for (const x of list) (lift[x.group] ??= []).push(x.rate / mid); }
  const groups = Object.entries(lift).map(([group, xs]) => ({ group, label: HOOK_GROUPS[group], reels: xs.length, lift: median(xs), enough: xs.length >= MIN_REELS })).sort((a, b) => b.enough - a.enough || b.lift - a.lift);
  return { groups, favour: groups.filter((g) => g.enough && g.lift > 1.1).map((g) => g.group), counted: Object.values(by).flat().length };
}
