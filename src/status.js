/*
 * Where a FlexIt project stands, and what to do next. Agents read this when they pick a project
 * back up in a new session, so the answer is the same whoever asks: brief, timeline, assets,
 * render, checks, post copy, in that order.
 */
import fs from 'node:fs';
import path from 'node:path';
import { exists, readJSON, c } from './util.js';
import { loadTimeline, fileRefs } from './timeline.js';

const mtime = (f) => (exists(f) ? fs.statSync(f).mtimeMs : 0);

export function projectStatus(root = process.cwd()) {
  const dir = path.join(root, 'flexit');
  const tlFile = path.join(dir, 'timeline.json');
  const steps = [];
  const add = (key, done, detail, next) => steps.push({ key, done: !!done, detail, next: done ? null : next });

  add('config', exists(path.join(root, 'flexit.config.json')), 'flexit.config.json', 'run `flexit init`');
  const brief = exists(path.join(dir, 'brief.json')) ? readJSON(path.join(dir, 'brief.json')) : null;
  add('brief', brief, brief ? `${brief.purpose || 'video'} for ${(brief.platforms || []).join(', ') || 'unspecified platforms'}` : 'not answered', 'run `flexit brief` (what it is for, where it goes, style, subtitles, stock)');

  let tl = null, errors = [];
  if (exists(tlFile)) { try { ({ tl, errors } = loadTimeline(tlFile)); } catch (e) { errors = [e.message]; } }
  add('timeline', tl && !errors.length, tl ? `${tl.scenes.length} scenes${errors.length ? `, ${errors.length} problem(s): ${errors[0]}` : ''}` : 'no flexit/timeline.json', errors.length ? 'fix the timeline problems (`flexit check` lists them)' : 'write flexit/timeline.json from the story');

  if (tl) {
    const missing = [];
    for (const s of tl.scenes) for (const [label, p] of fileRefs(s)) if (!exists(path.resolve(dir, p))) missing.push(`${s.id}: ${label || 'file'} ${p}`);
    add('assets', !missing.length, missing.length ? `${missing.length} missing, e.g. ${missing[0]}` : 'every screenshot, recording and clip is in place', 'record or shoot the missing assets (`flexit term record`, `flexit shoot`)');
  }

  const manifestF = path.join(dir, 'flexit.json');
  const manifest = exists(manifestF) ? readJSON(manifestF) : null;
  const stale = manifest && mtime(tlFile) > mtime(manifestF);
  add('render', manifest && !stale, manifest ? `${Object.keys(manifest.outputs || {}).join(', ')}${stale ? ' (older than the timeline)' : ''}` : 'not rendered', stale ? 'render again: the timeline changed (`flexit render`)' : 'run `flexit preview`, review the stills, then `flexit render`');

  const rep = exists(path.join(dir, 'check-report.json')) ? readJSON(path.join(dir, 'check-report.json')) : null;
  add('checks', rep && rep.errors === 0, rep ? `${rep.errors} errors, ${rep.warnings} warnings` : 'no report yet', rep ? 'fix the errors in flexit/check-report.md and render again' : 'checks run with every render');

  const wantsKit = brief ? brief.postCaptions !== false : true;
  if (wantsKit) add('post copy', exists(path.join(dir, 'launch-kit.md')) && mtime(path.join(dir, 'launch-kit.md')) >= mtime(path.join(dir, 'kit.json')), exists(path.join(dir, 'kit.json')) ? 'kit.json written' : 'no kit.json', 'write flexit/kit.json, then run `flexit kit`');

  const next = steps.find((s) => !s.done);
  return { root, phase: next ? next.key : 'done', next: next ? next.next : 'ready to post: open flexit/launch-kit.md', steps };
}

export function printStatus(st) {
  for (const s of st.steps) console.log(`${s.done ? c.green('✓') : c.yellow('·')} ${s.key.padEnd(10)} ${c.dim(s.detail)}`);
  console.log(`\n${c.bold('Next:')} ${st.next}`);
}
