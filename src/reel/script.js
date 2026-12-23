/* A reel's script: what is said, scene by scene, checked before anything is made and approved by a
   person. The approval is tied to the exact spoken words, so changing a line asks again. */
import { hash, words } from '../util.js';
import { SLOP } from '../kit.js';
import { GOALS, hookById } from './hooks.js';

export const SCENE_ID = /^[a-z0-9][a-z0-9-]{0,40}$/;
const plain = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();

/** Seconds a script runs in tight pacing, measured on Kokoro at its default speed. */
export function estimateSeconds(script) {
  const sc = script.scenes || [];
  return sc.reduce((a, s) => a + words(s.vo).length, 0) / 3.4 + sc.length * 0.3;
}

/** The part of the script a person approves: every spoken line, in order. */
export const scriptHash = (script) => hash('script1', (script.scenes || []).map((s) => [s.id, String(s.vo || '').trim()]));

const SLOW_START = /^(hi|hey|hello|welcome|good (morning|evening)|today|in this (video|reel)|so,? today|let me tell|did you know|my name is|i'?m going to)\b/i;
const BAIT = /\b(like and (subscribe|follow)|smash (that|the)|double tap|don'?t forget to (like|follow|subscribe))\b/i;
/** Figures a viewer would take as fact. Counting things in the reel ("three checks") is not a claim. */
const CLAIM = /\d[\d,.]*\s?%|\b\d[\d,.]*\s?(percent|million|billion|thousand|k|x)\b|\b(percent|million|billion)\b|\b(twice|double|triple|half|\w+ times)\s+(as|the|more|less|faster|longer)\b|\b\d+ (out of|in) \d+\b|\b(studies|research|data) (show|say|prove)/i;
const MONEY = /[$€£]\s?\d|\b\d[\d,]*\s?(aed|usd|dollars|dirhams|euros|pounds)\b/i;
const ASKS = { follow: /\bfollow\b/i, comment: /\bcomment\b/i, save: /\bsave (this|it|for)\b/i, share: /\b(send (this|it) to|share (this|it))\b/i, visit: /\b(link in (my )?bio|visit)\b/i, book: /\b(book (a|your)|message (me|us)|dm (me|us))\b/i };

/** Everything wrong or weak about a script. Errors block approval. */
export function lintScript(script) {
  const out = [];
  const add = (level, scene, msg, fix) => out.push({ level, scene, msg, fix });
  const sc = Array.isArray(script.scenes) ? script.scenes : [];
  if (!script.topic) add('error', null, 'no "topic"');
  if (!GOALS[script.goal]) add('error', null, `"goal" must be one of ${Object.keys(GOALS).join(', ')}`);
  if (script.hook?.formula && !hookById(script.hook.formula)) add('error', null, `unknown hook formula "${script.hook.formula}"`, 'run `flexit reel hooks`');
  if (sc.length < 3) { add('error', null, `a reel needs at least 3 scenes; this has ${sc.length}`); if (!sc.length) return out; }
  if (sc.length > 14) add('error', null, `${sc.length} scenes; keep it to 14 or fewer`);
  const ids = new Set();
  for (const s of sc) {
    if (!SCENE_ID.test(s.id || '')) add('error', s.id, `scene id "${s.id}" must be lowercase letters, numbers and dashes`);
    if (ids.has(s.id)) add('error', s.id, `scene id "${s.id}" is used twice`);
    ids.add(s.id);
    const vo = String(s.vo || '').trim(), n = words(vo).length;
    if (!vo) { add('error', s.id, 'no spoken line ("vo")'); continue; }
    if (n > 40) add('error', s.id, `${n} words in one scene`, 'split it in two');
    else if (n > 24) add('warn', s.id, `${n} words in one scene; the picture will sit still`, 'split it, or cut words');
    for (const sen of vo.split(/(?<=[.!?])\s+/)) if (words(sen).length > 18) add('warn', s.id, `a ${words(sen).length}-word sentence is hard to follow by ear`, 'cut it in two');
    if (!String(s.show || '').trim()) add('warn', s.id, 'nothing in "show": say what the viewer sees');
    else if (plain(s.show) === plain(vo)) add('warn', s.id, '"show" repeats the spoken line; the picture should add something');
    if ((CLAIM.test(vo) || MONEY.test(vo)) && !String(s.source || '').trim()) add('error', s.id, `"${(vo.match(CLAIM) || vo.match(MONEY))[0]}" is a claim with no "source"`, 'add where the figure comes from (your own numbers count: say which), or drop it');
    for (const re of SLOP) if (re.test(vo)) add('warn', s.id, `"${vo.match(re)[0]}" sounds like an ad`);
    if (BAIT.test(vo)) add('warn', s.id, 'asking for likes costs reach; ask for one useful action');
    if (/—/.test(vo)) add('warn', s.id, 'has an em dash; the voice reads a full stop or comma better');
  }
  const first = String(sc[0].vo || ''), opening = first.split(/(?<=[.!?])\s+/)[0] || '';
  if (SLOW_START.test(first)) add('error', sc[0].id, `opens with "${first.match(SLOW_START)[0]}"; the first words decide if people stay`, 'start on the problem or the result');
  const hw = words(opening).length;
  if (hw > 16) add('error', sc[0].id, `the first sentence is ${hw} words (about ${(hw / 3.4).toFixed(1)}s)`, 'get it under 12');
  else if (hw > 12) add('warn', sc[0].id, `the first sentence is ${hw} words; under 12 lands faster`);
  const kw = script.keywords || [];
  if (!kw.length) add('warn', null, 'no "keywords": the phrase people would search for this');
  else {
    // search on Instagram and TikTok reads speech and on-screen text; roughly the first 3 seconds
    const early = plain(`${words(sc.map((s) => s.vo).join(' ')).slice(0, 14).join(' ')} ${sc[0].show || ''}`);
    if (!kw.some((k) => plain(k).split(' ').every((w) => early.includes(w.replace(/s$/, ''))))) add('warn', sc[0].id, `none of the keywords (${kw.join(', ')}) is said or shown at the start`, 'work one into the first line, or put it on screen');
  }
  const last = String(sc[sc.length - 1].vo || '');
  const asked = Object.entries(ASKS).filter(([, re]) => re.test(last)).map(([k]) => k);
  if (GOALS[script.goal] && !asked.includes(script.goal)) add('warn', sc[sc.length - 1].id, `the goal is "${script.goal}" but the last line does not ask for it`);
  if (asked.length > 1) add('warn', sc[sc.length - 1].id, `asks for ${asked.length} things (${asked.join(', ')}); one gets done`);
  const sec = estimateSeconds(script), want = +script.length || 35;
  if (sec > 90) add('error', null, `runs about ${sec.toFixed(0)}s; reels in this mode stop at 90s`);
  else if (sec > want * 1.25) add('warn', null, `runs about ${sec.toFixed(0)}s, over the ${want}s planned`, 'cut a scene, not the pauses');
  else if (sec < 10) add('warn', null, `runs about ${sec.toFixed(0)}s; there may not be enough here`);
  return out;
}

/** The script as a person reads it before saying yes. */
export function scriptMarkdown(script, issues = lintScript(script)) {
  const sec = estimateSeconds(script);
  const h = hookById(script.hook?.formula);
  const L = [`# ${script.topic || 'Untitled reel'}`, '', `About ${sec.toFixed(0)} seconds. Goal: ${GOALS[script.goal] || script.goal || 'not set'}.${script.audience ? ` For ${script.audience}.` : ''}${h ? ` Hook: ${h.id}.` : ''}`, ''];
  for (const [i, s] of (script.scenes || []).entries()) {
    L.push(`**${i + 1}. ${s.id}**`, '', `> ${s.vo || ''}`, '');
    if (s.show) L.push(`On screen: ${s.show}`, '');
    if (s.source) L.push(`Source: ${s.source}`, '');
  }
  if (script.hook?.options?.length) L.push('## Other openings', '', ...script.hook.options.map((o) => `- ${o}`), '');
  if (issues.length) L.push('## Worth fixing', '', ...issues.map((i) => `- ${i.level === 'error' ? '**Must fix**' : 'Consider'}${i.scene ? ` (${i.scene})` : ''}: ${i.msg}${i.fix ? `. ${i.fix[0].toUpperCase()}${i.fix.slice(1)}` : ''}`), '');
  return L.join('\n');
}
