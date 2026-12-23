/*
 * Reel mode: many short videos from one project. Each reel is a folder in flexit/reels/<name>/ and is
 * an ordinary FlexIt project inside, so preview, check, voice and kit work on it as they are.
 *
 *   script.json        what is said, scene by scene (a person approves these words)
 *   approval.json      which exact words were approved, and when
 *   scenes/<id>.json   how one scene looks; one file per scene, so several agents can build at once
 *   cover.json         optional: words, image or a whole scene for the cover
 *   timeline.json      put together from the files above; never edited by hand
 *   state.json         what was last rendered, to know when a reel is out of date
 */
import fs from 'node:fs';
import path from 'node:path';
import { FlexitError, readJSON, writeJSON, exists, mkdirp, hash, log, c, words } from '../util.js';
import { loadConfig, FORMATS, FORMAT_ALIASES, SCENE_TYPES } from '../timeline.js';
import { confirm } from '../stock.js';
import { lintScript, scriptHash, scriptMarkdown, estimateSeconds, SCENE_ID } from './script.js';
import { GOALS, suggestHooks, hookById } from './hooks.js';

const NAME = /^[a-z0-9][a-z0-9-]{0,60}$/;
const read = (f) => (exists(f) ? readJSON(f) : null);

/** Where this project's reels live: beside flexit.config.json, whichever folder the command runs in. */
export function reelsRoot(cwd = process.cwd()) {
  const cfg = loadConfig(cwd);
  const root = cfg.file ? path.dirname(cfg.file) : path.resolve(cwd);
  return { root, dir: path.join(root, 'flexit', 'reels'), config: cfg.data };
}

export function reelName(topic) {
  const n = String(topic || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').split('-').slice(0, 7).join('-').slice(0, 50).replace(/-+$/, '');
  if (!n) throw new FlexitError(`"${topic}" has no letters to name a folder with`, 'Pass --name my-reel.');
  return n;
}

export function reelPaths(name, cwd) {
  if (!NAME.test(String(name || ''))) throw new FlexitError(`"${name}" is not a reel name`, 'Use lowercase letters, numbers and dashes. `flexit reel list` shows them.');
  const R = reelsRoot(cwd), dir = path.join(R.dir, name);
  return { ...R, name, dir, script: path.join(dir, 'script.json'), approval: path.join(dir, 'approval.json'), scenes: path.join(dir, 'scenes'), cover: path.join(dir, 'cover.json'), timeline: path.join(dir, 'timeline.json'), state: path.join(dir, 'state.json') };
}

export function openReel(name, cwd) {
  const p = reelPaths(name, cwd);
  if (!exists(p.script)) throw new FlexitError(`No reel called "${name}"`, `Start one with \`flexit reel new "<topic>"\`.${reelNames(cwd).length ? ` Here now: ${reelNames(cwd).join(', ')}` : ''}`);
  return { ...p, data: readJSON(p.script) };
}

export function reelNames(cwd) {
  const { dir } = reelsRoot(cwd);
  if (!exists(dir)) return [];
  return fs.readdirSync(dir).filter((n) => NAME.test(n) && exists(path.join(dir, n, 'script.json'))).sort();
}

export function newReel(topic, { goal = 'follow', length, name, series, audience, cwd } = {}) {
  if (!String(topic || '').trim()) throw new FlexitError('Usage: flexit reel new "<topic>" [--goal comment] [--length 35]');
  if (!GOALS[goal]) throw new FlexitError(`Unknown goal "${goal}"`, `Goals: ${Object.keys(GOALS).join(', ')}`);
  const p = reelPaths(name || reelName(topic), cwd);
  if (exists(p.script)) throw new FlexitError(`A reel called "${p.name}" already exists`, 'Pass --name to call this one something else.');
  // steer away from the openings the latest reels used
  const used = reelNames(cwd).map((n) => openReel(n, cwd)).map((r) => ({ f: r.data.hook?.formula, t: fs.statSync(r.script).mtimeMs })).sort((a, b) => b.t - a.t).slice(0, 5).map((x) => x.f).filter(Boolean);
  const hooks = suggestHooks({ goal, count: 6, avoid: used });
  writeJSON(p.script, { topic: String(topic).trim(), goal, audience: audience || '', length: +length || p.config.reel?.length || 35, ...(series ? { series } : {}), keywords: [], hook: { formula: '', options: [] }, scenes: [] });
  mkdirp(p.scenes);
  const gi = path.join(p.root, '.gitignore'), line = 'flexit/reels/*/work/';
  if (exists(gi) && !fs.readFileSync(gi, 'utf8').includes(line)) fs.appendFileSync(gi, `\n${line}\n`);
  return { ...p, hooks };
}

// ---------- approval ----------
export function approvalOf(reel) {
  const a = read(reel.approval);
  if (!a) return { ok: false, why: 'not approved yet' };
  if (a.hash !== scriptHash(reel.data)) return { ok: false, why: 'the spoken words changed after it was approved' };
  return { ok: true, at: a.at };
}

/** Show the script and record a person's yes. Nothing can be rendered without it. */
export async function approveReel(name, { yes = false, cwd } = {}) {
  const reel = openReel(name, cwd);
  const issues = lintScript(reel.data), errors = issues.filter((i) => i.level === 'error');
  fs.writeFileSync(path.join(reel.dir, 'script.md'), scriptMarkdown(reel.data, issues));
  if (errors.length) throw new FlexitError(`${name}: fix ${errors.length} thing${errors.length > 1 ? 's' : ''} before approving\n  - ${errors.map((e) => `${e.scene ? `${e.scene}: ` : ''}${e.msg}${e.fix ? ` (${e.fix})` : ''}`).join('\n  - ')}`);
  if (approvalOf(reel).ok) { log.info(`${name}: already approved`); return true; }
  console.log(`\n${c.bold(reel.data.topic)} ${c.dim(`about ${estimateSeconds(reel.data).toFixed(0)}s, ${GOALS[reel.data.goal].toLowerCase()}`)}`);
  for (const s of reel.data.scenes) console.log(`  ${s.vo}`);
  for (const i of issues) log.warn(`${i.scene ? `${i.scene}: ` : ''}${i.msg}`);
  let how = yes ? 'flag' : null;
  if (!how) {
    const ok = await confirm('  Make this reel with these words? [y/N] ');
    if (ok === null) throw new FlexitError('Approving a script needs a yes from you.', 'Run it in a terminal, or pass --approved once you have said yes to this script.');
    if (!ok) return false;
    how = 'prompt';
  }
  writeJSON(reel.approval, { hash: scriptHash(reel.data), at: new Date().toISOString(), how });
  log.ok(`${name}: script approved`);
  return true;
}

// ---------- putting a reel together ----------
/** The words a viewer should see when a scene has no design yet. */
function placeholder(s, i, n) {
  if (i === n - 1) return { type: 'outro' };
  const first = String(s.vo).split(/(?<=[.!?])\s+/)[0];
  const ws = words(first);
  if (i === 0 && ws.length <= 9) return { type: 'title', sync: true, text: first };
  return { type: 'title', sync: true, text: ws.length > 12 ? ws.slice(0, 12).join(' ') : first };
}

/** Look settings shared by every reel in the project ("reel" in flexit.config.json). */
export function reelLook(config = {}) {
  const r = config.reel || {};
  let formats = r.formats || ['vertical'];
  if (typeof formats === 'string') formats = formats.split(',');
  formats = formats.map((f) => FORMAT_ALIASES[String(f).trim().toLowerCase()] || String(f).trim()).filter((f) => FORMATS[f]);
  return {
    formats: formats.length ? formats : ['vertical'], tone: r.tone || config.tone || 'default',
    look: { transition: 'cut', ...(r.style ? { style: r.style } : {}), ...(r.look || {}) },
    captions: { style: r.captions || config.captions?.style || 'box' },
    voice: { enabled: true, ...(r.voice || {}) }, music: { ...(r.music || {}) },
  };
}

/** script.json + scenes/*.json -> the timeline. Returns { timeline, missing, problems }. */
export function assemble(reel) {
  const { data: script, config } = reel;
  const L = reelLook(config), problems = [], missing = [];
  const sc = script.scenes || [];
  const ids = new Set(sc.map((s) => s.id));
  if (exists(reel.scenes)) for (const f of fs.readdirSync(reel.scenes)) if (f.endsWith('.json') && !ids.has(f.slice(0, -5))) problems.push(`scenes/${f} matches no scene in the script`);
  const scenes = sc.map((s, i) => {
    if (!SCENE_ID.test(s.id || '')) { problems.push(`scene id "${s.id}" is not usable`); return null; }
    const f = path.join(reel.scenes, `${s.id}.json`);
    let d = null;
    if (exists(f)) { try { d = readJSON(f); } catch (e) { problems.push(e.message); } }
    if (!d) { missing.push(s.id); d = placeholder(s, i, sc.length); }
    if (d.vo != null && d.vo !== s.vo) problems.push(`scenes/${s.id}.json changes the spoken line; edit script.json and approve it again`);
    if (d.type && !SCENE_TYPES.includes(d.type)) problems.push(`scenes/${s.id}.json: unknown type "${d.type}" (${SCENE_TYPES.join(', ')})`);
    return { ...d, id: s.id, vo: s.vo };
  }).filter(Boolean);
  const timeline = {
    $comment: 'Built by `flexit reel`. Edit script.json and scenes/*.json instead.',
    title: script.topic, tone: L.tone, pacing: 'tight', formats: L.formats, look: L.look,
    // each reel gets its own variation of the score; the mood stays with the brand
    audio: { voice: L.voice, music: { seed: parseInt(hash(reel.name).slice(0, 4), 16), ...L.music } },
    captions: L.captions, poster: { scene: scenes[0]?.id }, scenes,
  };
  return { timeline, missing, problems };
}

export function buildReel(reel) {
  const r = assemble(reel);
  if (r.problems.length) throw new FlexitError(`${reel.name}: ${r.problems.join('\n  - ')}`);
  const text = JSON.stringify(r.timeline, null, 2) + '\n';
  if (!exists(reel.timeline) || fs.readFileSync(reel.timeline, 'utf8') !== text) fs.writeFileSync(reel.timeline, text);
  return r;
}

/** Changes when anything that affects the picture or sound does. */
export function reelHash(reel) {
  const files = [];
  const walk = (o) => { if (typeof o === 'string') { const f = path.resolve(reel.dir, o); if (/\.[a-z0-9]{2,5}$/i.test(o) && exists(f) && fs.statSync(f).isFile()) files.push([o, fs.statSync(f).size, Math.round(fs.statSync(f).mtimeMs)]); } else if (o && typeof o === 'object') Object.values(o).forEach(walk); };
  const { timeline } = assemble(reel); walk(timeline.scenes);
  const cover = read(reel.cover); walk(cover);
  const { colors, fonts, logo, voice, pronounce, look, music, captions, url, handle, install, tagline, name } = reel.config;
  return hash(timeline, cover || {}, { colors, fonts, logo, voice, pronounce, look, music, captions, url, handle, install, tagline, name }, files);
}

// ---------- where each reel stands ----------
export function reelStatus(name, cwd) {
  const reel = openReel(name, cwd);
  const issues = lintScript(reel.data), errors = issues.filter((i) => i.level === 'error').length;
  const row = { name, topic: reel.data.topic, series: reel.data.series || null, goal: reel.data.goal, seconds: +estimateSeconds(reel.data).toFixed(0), scenes: reel.data.scenes?.length || 0 };
  const at = (stage, next) => ({ ...row, stage, next });
  if (!row.scenes) return at('script', 'write script.json');
  if (errors) return at('script', `fix the script (\`flexit reel script ${name}\`)`);
  const ap = approvalOf(reel);
  if (!ap.ok) return at('approval', `${ap.why}: read script.md, then \`flexit reel approve ${name}\``);
  const { missing, problems } = assemble(reel);
  if (problems.length) return at('scenes', problems[0]);
  if (missing.length) return at('scenes', `design ${missing.length === 1 ? `scene ${missing[0]}` : `${missing.length} scenes (${missing.join(', ')})`}: \`flexit reel tasks ${name}\``);
  const st = read(reel.state);
  if (!st?.rendered || st.draft) return at('render', `\`flexit reel render ${name}\``);
  if (st.rendered !== reelHash(reel)) return at('render', `changed since it was rendered: \`flexit reel render ${name}\``);
  if (st.errors) return at('checks', `fix ${st.errors} error${st.errors > 1 ? 's' : ''} in check-report.md, then render again`);
  if (!exists(path.join(reel.dir, 'kit.json'))) return at('post copy', 'write kit.json (`flexit kit --guide instagram,tiktok`), then `flexit kit flexit/reels/' + name + '`');
  if (!st.exported) return at('ready', `\`flexit reel export ${name}\``);
  return at('exported', 'import flexit/reels/primetime.csv in primetime');
}

// ---------- work packets for scene builders ----------
/** One packet per scene: the words with their exact times, what to show, and where to write it. */
export async function sceneTasks(name, { scene, cwd } = {}) {
  const reel = openReel(name, cwd);
  const ap = approvalOf(reel);
  if (!ap.ok) throw new FlexitError(`${name}: ${ap.why}`, `Run \`flexit reel approve ${name}\` before designing scenes, so nobody builds to words that change.`);
  buildReel(reel);
  const { plan } = await import('../render.js');
  const P = await plan(reel.timeline, { out: path.join(reel.dir, 'work', 'tasks'), autofit: false });
  const all = reel.data.scenes, rel = (f) => path.relative(process.cwd(), f).split(path.sep).join('/');
  const packets = all.map((s, i) => {
    const t = P.tl.scenes.find((x) => x.id === s.id);
    return {
      reel: name, scene: s.id, position: `${i + 1} of ${all.length}`, write: rel(path.join(reel.scenes, `${s.id}.json`)), done: exists(path.join(reel.scenes, `${s.id}.json`)),
      seconds: t.dur, vo: s.vo, words: (P.voWords[s.id] || []).map((w) => [w.text, w.start]), show: s.show || '', source: s.source || undefined,
      before: i ? all[i - 1].show || all[i - 1].vo : null, after: i < all.length - 1 ? all[i + 1].show || all[i + 1].vo : null,
      goal: i === all.length - 1 ? GOALS[reel.data.goal] : undefined,
      check: `flexit reel check ${name} --scene ${s.id}`,
    };
  });
  if (scene && !packets.some((x) => x.scene === scene)) throw new FlexitError(`${name} has no scene "${scene}"`, `Scenes: ${all.map((s) => s.id).join(', ')}`);
  const hook = hookById(reel.data.hook?.formula);
  return {
    reel: name, topic: reel.data.topic, audience: reel.data.audience || null, seconds: P.tl.duration, look: { style: P.tl.look.style, colors: P.tl.brand.colors, captions: P.tl.captions.style, formats: P.tl.formats }, hook: hook?.id || null,
    rules: ['Write only your own scene file: a timeline scene without "id" or "vo" (those come from the script).', 'Land things on the words: use a synced scene type, "sync": true, or data-say="word" in an html scene.', 'Add to what is said instead of repeating it. No invented numbers, people, messages or logos.', 'Run the check, open the sheet it names, fix every error, look again.'],
    scenes: scene ? packets.filter((x) => x.scene === scene) : packets,
  };
}

/** Check one scene on its own. Each run has its own folder, so builders never collide. */
export async function checkScene(name, id, { cwd } = {}) {
  const reel = openReel(name, cwd);
  const { timeline, problems } = assemble(reel);
  if (problems.length) throw new FlexitError(problems.join('\n  - '));
  const i = timeline.scenes.findIndex((s) => s.id === id);
  if (i < 0) throw new FlexitError(`${name} has no scene "${id}"`, `Scenes: ${timeline.scenes.map((s) => s.id).join(', ')}`);
  const tmp = path.join(reel.dir, `.scene-${id}.json`), out = path.join(reel.dir, 'work', `scene-${id}`);
  fs.rmSync(path.join(out, 'preview'), { recursive: true, force: true });
  writeJSON(tmp, { ...timeline, poster: undefined, scenes: [timeline.scenes[i]] });
  try { return { ...(await inspect(tmp, out, { moments: true })), designed: exists(path.join(reel.scenes, `${id}.json`)) }; } finally { fs.rmSync(tmp, { force: true }); }
}

async function inspect(file, out, opts) {
  const { plan, stills } = await import('../render.js');
  const { runChecks } = await import('../checks.js');
  const { launchBrowser } = await import('../browser.js');
  const P = await plan(file, { out });
  const files = await stills(P, opts);
  const browser = await launchBrowser();
  try { return { report: await runChecks(P, { browser }), sheets: files.filter((f) => path.basename(f).startsWith('sheet-')), seconds: P.tl.duration }; } finally { await browser.close(); }
}

/** Preview and check a whole reel without rendering video. */
export async function checkReel(name, { cwd } = {}) {
  const reel = openReel(name, cwd);
  const { missing } = buildReel(reel);
  return { ...(await inspect(reel.timeline, reel.dir, {})), missing };
}

// ---------- rendering ----------
export async function renderReel(name, { draft = false, workers, cwd } = {}) {
  const reel = openReel(name, cwd);
  const ap = approvalOf(reel);
  if (!ap.ok) throw new FlexitError(`${name}: ${ap.why}`, `Read script.md, then run \`flexit reel approve ${name}\`.`);
  const { missing } = buildReel(reel);
  if (missing.length && !draft) throw new FlexitError(`${name}: ${missing.length} scene${missing.length > 1 ? 's have' : ' has'} no design yet (${missing.join(', ')})`, `\`flexit reel tasks ${name}\` prints what each one needs. \`--draft\` renders with plain text in their place.`);
  const { render, cover } = await import('../render.js');
  const before = reelHash(reel);
  const r = await render(reel.timeline, { name: draft ? `${name}-draft` : name, draft, workers, gif: false });
  const cov = await cover(reel.timeline, { spec: read(reel.cover), hook: coverWords(reel.data), out: path.join(reel.dir, 'cover.jpg') });
  for (const w of cov.warnings) log.warn(`cover: ${w}`);
  writeJSON(reel.state, { rendered: before, draft, at: new Date().toISOString(), seconds: r.manifest.duration, errors: r.report.errors, warnings: r.report.warnings, files: Object.fromEntries(Object.entries(r.outputs).map(([k, v]) => [k, path.basename(v.video)])), cover: 'cover.jpg' });
  return { name, seconds: r.manifest.duration, errors: r.report.errors, warnings: r.report.warnings, outputs: r.outputs, cover: cov.file };
}

/** The first sentence of the hook, without its full stop: what the cover says unless cover.json differs. */
export const coverWords = (script) => { const s = String(script.scenes?.[0]?.vo || script.topic).split(/(?<=[.!?])\s+/)[0]; return s.replace(/\.$/, ''); };

/** Render every reel that is waiting, one after another. One failure does not stop the rest. */
export async function renderBatch(names, { draft, workers, cwd } = {}) {
  const done = [];
  for (const [i, n] of names.entries()) {
    log.step(`${c.bold(n)} ${c.dim(`(${i + 1} of ${names.length})`)}`);
    const t = Date.now();
    try { done.push({ ...(await renderReel(n, { draft, workers, cwd })), took: (Date.now() - t) / 1000 }); }
    catch (e) { const msg = e.message.replace(`${n}: `, ''); log.err(`${n}: ${msg}${e.hint ? ` ${c.dim(e.hint)}` : ''}`); done.push({ name: n, failed: msg.split('\n')[0], took: (Date.now() - t) / 1000 }); }
  }
  return done;
}
