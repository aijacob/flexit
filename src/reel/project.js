/*
 * Reel mode: many short videos from one project. Each reel is a folder in flexit/reels/<name>/ and is
 * an ordinary FlexIt project inside, so preview, check, voice and kit work on it as they are.
 *
 *   script.json        what is said, scene by scene (a person approves these words)
 *   approval.json      which exact words were approved, and when
 *   scenes/<id>.json   how one scene looks; one file per scene, so several agents can build at once
 *   scenes/<id>.<v>.json   the first scene again, for hook variant <v>
 *   captions/<lang>.json   the captions in another language
 *   voice/             your own reading of the script, cut into lines
 *   cover.json         optional: words, image or a whole scene for the cover
 *   timeline.json      put together from the files above; never edited by hand
 *   state.json         what was last rendered, to know when a reel is out of date
 *   cuts/<v or lang>/  the other versions: one per hook variant, one per caption language
 */
import fs from 'node:fs';
import path from 'node:path';
import { FlexitError, readJSON, writeJSON, exists, mkdirp, hash, log, c, words } from '../util.js';
import { loadConfig, FORMATS, FORMAT_ALIASES, SCENE_TYPES } from '../timeline.js';
import { confirm } from '../stock.js';
import { lintScript, scriptHash, scriptMarkdown, estimateSeconds, withVariant, SCENE_ID } from './script.js';
import { GOALS, suggestHooks, hookById } from './hooks.js';
import { readVoice, voiceGaps, lineKey } from './voice.js';
import { languagesOf, lintLanguage, languageHash, languageCaptions, languageName } from './languages.js';
import { learn } from './results.js';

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

/** Openings for the next reel: not the ones just used, leaning towards what has worked here. */
export function nextHooks({ goal, count = 6, avoid = [], cwd } = {}) {
  const all = reelNames(cwd).map((n) => openReel(n, cwd));
  const used = all.map((r) => ({ f: r.data.hook?.formula, t: fs.statSync(r.script).mtimeMs })).sort((a, b) => b.t - a.t).slice(0, 5).map((x) => x.f).filter(Boolean);
  return suggestHooks({ goal, count, avoid: [...used, ...avoid], favour: learn(all).favour });
}

export function newReel(topic, { goal = 'follow', length, name, series, audience, keywords, avoid = [], cwd } = {}) {
  if (!String(topic || '').trim()) throw new FlexitError('Usage: flexit reel new "<topic>" [--goal comment] [--length 35]');
  if (!GOALS[goal]) throw new FlexitError(`Unknown goal "${goal}"`, `Goals: ${Object.keys(GOALS).join(', ')}`);
  const p = reelPaths(name || reelName(topic), cwd);
  if (exists(p.script)) throw new FlexitError(`A reel called "${p.name}" already exists`, 'Pass --name to call this one something else.');
  const hooks = nextHooks({ goal, avoid, cwd });
  writeJSON(p.script, { topic: String(topic).trim(), goal, audience: audience || '', length: +length || p.config.reel?.length || 35, ...(series ? { series } : {}), keywords: keywords || [], hook: { formula: '', options: [] }, scenes: [] });
  mkdirp(p.scenes);
  const gi = path.join(p.root, '.gitignore'), line = 'flexit/reels/*/work/';
  if (exists(gi) && !fs.readFileSync(gi, 'utf8').includes(line)) fs.appendFileSync(gi, `\n${line}\n`);
  return { ...p, hooks };
}

/** Many reels from one list: a CSV or JSON of { topic, goal, audience, length, name, series }, or a text file with a topic per line. */
export async function planReels(file, { goal, series, cwd } = {}) {
  if (!exists(file)) throw new FlexitError(`No file at ${file}`, 'A text file with one topic per line is enough.');
  const text = fs.readFileSync(file, 'utf8');
  let rows;
  if (/\.json$/i.test(file)) { const j = readJSON(file); rows = (Array.isArray(j) ? j : j.reels || []).map((r) => (typeof r === 'string' ? { topic: r } : r)); }
  else if (/\.csv$/i.test(file)) rows = (await import('./results.js')).parseCsv(text);
  else rows = text.split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim()).filter((l) => l && !l.startsWith('#')).map((topic) => ({ topic }));
  rows = rows.filter((r) => r && String(r.topic || '').trim());
  if (!rows.length) throw new FlexitError('No topics in that file', 'A CSV needs a "topic" column.');
  if (rows.length > 60) throw new FlexitError(`${rows.length} topics; plan up to 60 at a time`);
  // every row is checked before the first folder is made
  for (const [i, r] of rows.entries()) if ((r.goal || goal) && !GOALS[r.goal || goal]) throw new FlexitError(`topic ${i + 1}: unknown goal "${r.goal || goal}"`, `Goals: ${Object.keys(GOALS).join(', ')}`);
  const made = [], skipped = [], given = [];
  for (const r of rows) {
    const name = r.name || reelName(r.topic);
    if (exists(reelPaths(name, cwd).script)) { skipped.push(name); continue; }
    const keywords = typeof r.keywords === 'string' ? r.keywords.split(/[;|]/).map((k) => k.trim()).filter(Boolean) : r.keywords;
    const x = newReel(r.topic, { goal: r.goal || goal, length: r.length, name, series: r.series || series, audience: r.audience, keywords, avoid: given.slice(-18), cwd });
    // each reel gets its own three openings to try, so a month of them does not start the same way
    const hooks = x.hooks.slice(0, 3); given.push(...hooks.map((h) => h.id));
    const d = readJSON(x.script); writeJSON(x.script, { ...d, hook: { ...d.hook, try: hooks.map((h) => h.id) } });
    made.push({ name, topic: d.topic, goal: d.goal, hooks });
  }
  return { made, skipped };
}

// ---------- approval ----------
export function approvalOf(reel) {
  const a = read(reel.approval);
  if (!a) return { ok: false, why: 'not approved yet' };
  if (a.hash !== scriptHash(reel.data)) return { ok: false, why: 'the spoken words changed after it was approved' };
  return { ok: true, at: a.at };
}

/** The same for one set of translated captions. */
export function languageApproval(reel, lang) {
  const a = read(reel.approval)?.languages?.[lang];
  if (!a) return { ok: false, why: `the ${languageName(lang)} captions are not approved yet` };
  if (a.hash !== languageHash(reel, lang)) return { ok: false, why: `the ${languageName(lang)} captions changed after they were approved` };
  return { ok: true, at: a.at };
}

/** Show the words and record a person's yes: the script, its other openings, and finished translations. */
export async function approveReel(name, { yes = false, cwd } = {}) {
  const reel = openReel(name, cwd);
  const issues = lintScript(reel.data), errors = issues.filter((i) => i.level === 'error');
  fs.writeFileSync(path.join(reel.dir, 'script.md'), scriptMarkdown(reel.data, issues));
  if (errors.length) throw new FlexitError(`${name}: fix ${errors.length} thing${errors.length > 1 ? 's' : ''} before approving\n  - ${errors.map((e) => `${e.scene ? `${e.scene}: ` : ''}${e.msg}${e.fix ? ` (${e.fix})` : ''}`).join('\n  - ')}`);
  const script = !approvalOf(reel).ok, langs = [];
  for (const l of languagesOf(reel)) {
    if (languageApproval(reel, l).ok) continue;
    const bad = lintLanguage(reel, l).filter((i) => i.level === 'error');
    if (bad.length) log.warn(`${name}: the ${languageName(l)} captions are not finished (${bad.length} to fix), so they are not part of this`);
    else langs.push(l);
  }
  if (!script && !langs.length) { log.info(`${name}: already approved`); return true; }
  if (script) {
    console.log(`\n${c.bold(reel.data.topic)} ${c.dim(`about ${estimateSeconds(reel.data).toFixed(0)}s, ${GOALS[reel.data.goal].toLowerCase()}`)}`);
    for (const s of reel.data.scenes) console.log(`  ${s.vo}`);
    for (const v of reel.data.variants || []) console.log(`  ${c.dim(`or it opens with (${v.id}):`)} ${v.vo}`);
    for (const i of issues) log.warn(`${i.scene ? `${i.scene}: ` : ''}${i.msg}`);
  }
  for (const l of langs) {
    console.log(`\n${c.bold(`${languageName(l)} captions`)}`);
    for (const [id, text] of Object.entries(languageCaptions(reel, l).lines)) console.log(`  ${text}  ${c.dim(reel.data.scenes.find((s) => s.id === id).vo)}`);
  }
  let how = yes ? 'flag' : null;
  if (!how) {
    const ok = await confirm(`  ${script ? 'Make this reel with these words' : 'Use these captions'}? [y/N] `);
    if (ok === null) throw new FlexitError('Approving a script needs a yes from you.', 'Run it in a terminal, or pass --approved once you have said yes to this script.');
    if (!ok) return false;
    how = 'prompt';
  }
  const at = new Date().toISOString(), old = read(reel.approval) || {};
  const languages = { ...(old.languages || {}), ...Object.fromEntries(langs.map((l) => [l, { hash: languageHash(reel, l), at, how }])) };
  writeJSON(reel.approval, { ...(script ? { hash: scriptHash(reel.data), at, how } : { hash: old.hash, at: old.at, how: old.how }), ...(Object.keys(languages).length ? { languages } : {}) });
  log.ok(`${name}: ${[script ? 'script' : null, ...langs.map((l) => `${languageName(l)} captions`)].filter(Boolean).join(' and ')} approved`);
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

/** The reel's other versions: { id, kind: 'variant' | 'language', label }. */
export function reelCuts(reel) {
  return [
    ...(reel.data.variants || []).map((v) => ({ id: v.id, kind: 'variant', label: `opening ${v.id}` })),
    ...languagesOf(reel).map((l) => ({ id: l, kind: 'language', label: `${languageName(l)} captions` })),
  ];
}
function cutOf(reel, id) {
  if (!id || id === 'main') return null;
  const all = reelCuts(reel), cut = all.find((x) => x.id === id);
  if (!cut) throw new FlexitError(`${reel.name} has no version "${id}"`, `Versions: ${['main', ...all.map((x) => x.id)].join(', ')}`);
  return cut;
}

/** script.json + scenes/*.json -> the timeline of one version. Returns { timeline, missing, problems }. */
export function assemble(reel, id) {
  const { config } = reel, cut = cutOf(reel, id), variant = cut?.kind === 'variant' ? cut.id : null;
  const script = withVariant(reel.data, variant);
  const L = reelLook(config), problems = [], missing = [], voice = readVoice(reel.dir);
  const sc = script.scenes || [];
  const ids = new Set([...sc.map((s) => s.id), ...(reel.data.variants || []).map((v) => lineKey(sc[0]?.id, v.id))]);
  if (exists(reel.scenes)) for (const f of fs.readdirSync(reel.scenes)) if (f.endsWith('.json') && !ids.has(f.slice(0, -5))) problems.push(`scenes/${f} matches no scene in the script`);
  const scenes = sc.map((s, i) => {
    if (!SCENE_ID.test(s.id || '')) { problems.push(`scene id "${s.id}" is not usable`); return null; }
    const key = i === 0 ? lineKey(s.id, variant) : s.id, f = path.join(reel.scenes, `${key}.json`);
    let d = null;
    if (exists(f)) { try { d = readJSON(f); } catch (e) { problems.push(e.message); } }
    if (!d) { missing.push(key); d = placeholder(s, i, sc.length); }
    if (d.vo != null && d.vo !== s.vo) problems.push(`scenes/${key}.json changes the spoken line; edit script.json and approve it again`);
    if (d.type && !SCENE_TYPES.includes(d.type)) problems.push(`scenes/${key}.json: unknown type "${d.type}" (${SCENE_TYPES.join(', ')})`);
    const own = voice?.lines[key];
    return { ...d, id: s.id, vo: s.vo, ...(own?.vo === s.vo ? { voFile: own.file } : {}) };
  }).filter(Boolean);
  const timeline = {
    $comment: 'Built by `flexit reel`. Edit script.json and scenes/*.json instead.',
    title: script.topic, tone: L.tone, pacing: 'tight', formats: L.formats, look: L.look,
    // each reel gets its own variation of the score; the mood stays with the brand
    audio: { voice: L.voice, music: { seed: parseInt(hash(reel.name).slice(0, 4), 16), ...L.music } },
    captions: { ...L.captions, ...(cut?.kind === 'language' ? languageCaptions(reel, cut.id) : {}) }, poster: { scene: scenes[0]?.id }, scenes,
  };
  return { timeline, missing, problems };
}

/** Write a version's timeline and return its path. The main one is timeline.json; others are temporary. */
export function buildReel(reel, id) {
  const r = assemble(reel, id);
  if (r.problems.length) throw new FlexitError(`${reel.name}: ${r.problems.join('\n  - ')}`);
  const file = cutOf(reel, id) ? path.join(reel.dir, `.cut-${id}.json`) : reel.timeline;
  const text = JSON.stringify(r.timeline, null, 2) + '\n';
  if (!exists(file) || fs.readFileSync(file, 'utf8') !== text) fs.writeFileSync(file, text);
  return { ...r, file };
}

/** Changes when anything that affects the picture or sound does. */
export function reelHash(reel, id) {
  const files = [];
  const walk = (o) => { if (typeof o === 'string') { const f = [reel.dir, reel.root, path.join(reel.root, 'flexit')].map((d) => path.resolve(d, o)).find(exists) || ''; if (/\.[a-z0-9]{2,5}$/i.test(o) && f && fs.statSync(f).isFile()) files.push([o, fs.statSync(f).size, Math.round(fs.statSync(f).mtimeMs)]); } else if (o && typeof o === 'object') Object.values(o).forEach(walk); };
  const { timeline } = assemble(reel, id); walk(timeline.scenes);
  const cover = coverSpec(reel, id); walk(cover);
  const { colors, fonts, logo, voice, pronounce, look, music, captions, url, handle, install, tagline, name } = reel.config;
  for (const f of [logo, fonts, captions?.font, music?.file]) walk(f);
  return hash(timeline, cover || {}, { colors, fonts, logo, voice, pronounce, look, music, captions, url, handle, install, tagline, name }, files);
}

/** A variant opens with other words, so it takes only the picture from cover.json unless it has its own. */
function coverSpec(reel, id) {
  const main = read(reel.cover), cut = cutOf(reel, id);
  if (cut?.kind !== 'variant') return main;
  return read(path.join(reel.dir, `cover.${id}.json`)) || (main?.image ? { image: main.image, dim: main.dim } : null);
}

// ---------- where each reel stands ----------
/** Versions that need rendering: never rendered, only as a draft, or changed since. */
export function staleCuts(reel) {
  const st = read(reel.state) || {};
  const stale = (x, id) => !x?.rendered || x.draft || x.rendered !== reelHash(reel, id);
  return ['main', ...reelCuts(reel).map((x) => x.id)].filter((id) => stale(id === 'main' ? st : st.cuts?.[id], id));
}

export function reelStatus(name, cwd) {
  const reel = openReel(name, cwd);
  const issues = lintScript(reel.data), errors = issues.filter((i) => i.level === 'error').length;
  const row = { name, topic: reel.data.topic, series: reel.data.series || null, goal: reel.data.goal, seconds: +estimateSeconds(reel.data).toFixed(0), scenes: reel.data.scenes?.length || 0 };
  const at = (stage, next) => ({ ...row, stage, next });
  if (!row.scenes) return at('script', 'write script.json');
  if (errors) return at('script', `fix the script (\`flexit reel script ${name}\`)`);
  const ap = approvalOf(reel);
  if (!ap.ok) return at('approval', `${ap.why}: read script.md, then \`flexit reel approve ${name}\``);
  const { missing: base, problems } = assemble(reel);
  if (problems.length) return at('scenes', problems[0]);
  const cuts = reelCuts(reel), missing = [...new Set([...base, ...cuts.flatMap((x) => assemble(reel, x.id).missing)])];
  if (cuts.length) row.versions = ['main', ...cuts.map((x) => x.id)];
  if (missing.length) return at('scenes', `design ${missing.length === 1 ? `scene ${missing[0]}` : `${missing.length} scenes (${missing.join(', ')})`}: \`flexit reel tasks ${name}\``);
  for (const l of languagesOf(reel)) {
    const bad = lintLanguage(reel, l).filter((i) => i.level === 'error');
    if (bad.length) return at('captions', `${languageName(l)}: ${bad.length} line${bad.length > 1 ? 's' : ''} to finish in captions/${l}.json`);
    const la = languageApproval(reel, l);
    if (!la.ok) return at('approval', `${la.why}: \`flexit reel approve ${name}\``);
  }
  const gaps = voiceGaps(reel);
  if (gaps.length) return at('voice', `your recording does not have ${gaps.join(', ')}: \`flexit reel voice ${name}\``);
  const st = read(reel.state), stale = staleCuts(reel);
  if (stale.length) return at('render', `${st?.rendered && !st.draft ? `${stale.join(', ')} changed or not rendered yet: ` : ''}\`flexit reel render ${name}\``);
  for (const [id, x] of [['main', st], ...cuts.map((k) => [k.id, st.cuts[k.id]])]) if (x.errors) return at('checks', `fix ${x.errors} error${x.errors > 1 ? 's' : ''} in ${id === 'main' ? '' : `cuts/${id}/`}check-report.md, then render again`);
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
  const { plan } = await import('../render.js');
  const all = reel.data.scenes, rel = (f) => path.relative(process.cwd(), f).split(path.sep).join('/');
  const packets = [], variants = (reel.data.variants || []).map((v) => v.id);
  let P;
  for (const v of [null, ...variants]) {
    const { file } = buildReel(reel, v);
    let Q;
    try { Q = await plan(file, { out: path.join(reel.dir, 'work', v ? `tasks-${v}` : 'tasks'), autofit: false }); } finally { if (v) fs.rmSync(file, { force: true }); }
    P ??= Q;
    const list = withVariant(reel.data, v).scenes;
    // a variant differs only in its first scene
    list.slice(0, v ? 1 : undefined).forEach((s, i) => {
      const t = Q.tl.scenes.find((x) => x.id === s.id), key = i === 0 ? lineKey(s.id, v) : s.id, out = path.join(reel.scenes, `${key}.json`);
      packets.push({
        reel: name, scene: key, position: v ? `opening ${v}, instead of ${s.id}` : `${i + 1} of ${all.length}`, write: rel(out), done: exists(out),
        seconds: t.dur, vo: s.vo, words: (Q.voWords[s.id] || []).map((w) => [w.text, w.start]), show: s.show || '', source: s.source || undefined,
        before: i ? all[i - 1].show || all[i - 1].vo : null, after: i < all.length - 1 ? all[i + 1].show || all[i + 1].vo : null,
        goal: i === all.length - 1 ? GOALS[reel.data.goal] : undefined,
        check: `flexit reel check ${name} --scene ${key}`,
      });
    });
  }
  if (scene && !packets.some((x) => x.scene === scene)) throw new FlexitError(`${name} has no scene "${scene}"`, `Scenes: ${packets.map((x) => x.scene).join(', ')}`);
  const hook = hookById(reel.data.hook?.formula);
  return {
    reel: name, topic: reel.data.topic, audience: reel.data.audience || null, seconds: P.tl.duration, look: { style: P.tl.look.style, colors: P.tl.brand.colors, captions: P.tl.captions.style, formats: P.tl.formats }, hook: hook?.id || null,
    rules: ['Write only your own scene file: a timeline scene without "id" or "vo" (those come from the script).', 'Land things on the words: use a synced scene type, "sync": true, or data-say="word" in an html scene.', 'Add to what is said instead of repeating it. No invented numbers, people, messages or logos.', 'Run the check, open the sheet it names, fix every error, look again.'],
    scenes: scene ? packets.filter((x) => x.scene === scene) : packets,
  };
}

/** Check one scene on its own ("hook.b" is the first scene of variant b). Each run has its own folder, so builders never collide. */
export async function checkScene(name, id, { cwd } = {}) {
  const reel = openReel(name, cwd);
  const v = (reel.data.variants || []).find((x) => id === lineKey(reel.data.scenes?.[0]?.id, x.id))?.id;
  const { timeline, problems } = assemble(reel, v);
  if (problems.length) throw new FlexitError(problems.join('\n  - '));
  const i = v ? 0 : timeline.scenes.findIndex((s) => s.id === id);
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

/** Preview and check a whole reel, or one other version of it, without rendering video. */
export async function checkReel(name, { cut, cwd } = {}) {
  const reel = openReel(name, cwd), other = cutOf(reel, cut);
  const { missing, file } = buildReel(reel, cut);
  try { return { ...(await inspect(file, other ? mkdirp(path.join(reel.dir, 'cuts', cut)) : reel.dir, {})), missing }; } finally { if (other) fs.rmSync(file, { force: true }); }
}

// ---------- rendering ----------
/** Render what is out of date: the reel, its other openings and its other languages. `only` picks one. */
export async function renderReel(name, { draft = false, only, workers, cwd } = {}) {
  const reel = openReel(name, cwd);
  const ap = approvalOf(reel);
  if (!ap.ok) throw new FlexitError(`${name}: ${ap.why}`, `Read script.md, then run \`flexit reel approve ${name}\`.`);
  const gaps = voiceGaps(reel);
  if (gaps.length && !draft) throw new FlexitError(`${name}: your recording does not have ${gaps.join(', ')}`, `Read ${gaps.length > 1 ? 'those lines' : 'that line'} again (\`flexit reel voice ${name}\`), or go back to the generated voice with --clear.`);
  if (only) cutOf(reel, only);
  const cuts = reelCuts(reel), stale = staleCuts(reel), all = ['main', ...cuts.map((x) => x.id)];
  const ids = only ? [only] : draft ? ['main'] : stale.length ? stale : all;
  // everything that would stop a version is found before the first one takes its minutes
  for (const id of ids) {
    const { missing } = assemble(reel, id), cut = cutOf(reel, id);
    if (missing.length && !draft) throw new FlexitError(`${name}: ${missing.length} scene${missing.length > 1 ? 's have' : ' has'} no design yet (${missing.join(', ')})`, `\`flexit reel tasks ${name}\` prints what each one needs. \`--draft\` renders with plain text in their place.`);
    if (cut?.kind !== 'language') continue;
    const bad = lintLanguage(reel, id).filter((i) => i.level === 'error'), la = languageApproval(reel, id);
    if (bad.length) throw new FlexitError(`${name}: ${languageName(id)} captions: ${bad[0].scene}: ${bad[0].msg}`, `Finish captions/${id}.json, or delete it.`);
    if (!la.ok) throw new FlexitError(`${name}: ${la.why}`, `Run \`flexit reel approve ${name}\`.`);
  }
  const { render, cover } = await import('../render.js');
  const done = [];
  for (const id of ids) {
    const cut = cutOf(reel, id), { file } = buildReel(reel, id), before = reelHash(reel, id);
    if (cut) log.step(`${name}: ${cut.label}`);
    const out = cut ? path.join(reel.dir, 'cuts', id) : reel.dir;
    try {
      const r = await render(file, { name: [name, cut ? id : null, draft ? 'draft' : null].filter(Boolean).join('-'), out, draft, workers, gif: false });
      let cov = null;
      if (cut?.kind !== 'language') {
        cov = await cover(file, { spec: coverSpec(reel, id), hook: coverWords(withVariant(reel.data, cut?.id)), out: path.join(out, 'cover.jpg') });
        for (const w of cov.warnings) log.warn(`cover: ${w}`);
      }
      const rel = (f) => path.relative(reel.dir, f).split(path.sep).join('/');
      const row = { rendered: before, draft, at: new Date().toISOString(), seconds: r.manifest.duration, errors: r.report.errors, warnings: r.report.warnings, files: Object.fromEntries(Object.entries(r.outputs).map(([k, v]) => [k, rel(v.video)])), ...(cov ? { cover: rel(cov.file) } : {}) };
      const st = read(reel.state) || {};
      writeJSON(reel.state, cut ? { ...st, cuts: { ...(st.cuts || {}), [id]: row } } : { ...row, ...(st.cuts ? { cuts: st.cuts } : {}) });
      done.push({ id, seconds: r.manifest.duration, errors: r.report.errors, warnings: r.report.warnings, outputs: r.outputs, cover: cov?.file });
    } finally { if (cut) fs.rmSync(file, { force: true }); }
  }
  const sum = (k) => done.reduce((a, x) => a + x[k], 0), main = done.find((x) => x.id === 'main') || done[0];
  return { name, seconds: main.seconds, errors: sum('errors'), warnings: sum('warnings'), outputs: main.outputs, cover: main.cover, versions: done };
}

/** The first sentence of the hook, without its full stop: what the cover says unless cover.json differs. */
export const coverWords = (script) => { const s = String(script.scenes?.[0]?.vo || script.topic).split(/(?<=[.!?])\s+/)[0]; return s.replace(/\.$/, ''); };

/** Render every reel that is waiting, one after another. One failure does not stop the rest. */
export async function renderBatch(names, { draft, only, workers, cwd } = {}) {
  const done = [];
  for (const [i, n] of names.entries()) {
    log.step(`${c.bold(n)} ${c.dim(`(${i + 1} of ${names.length})`)}`);
    const t = Date.now();
    try { done.push({ ...(await renderReel(n, { draft, only, workers, cwd })), took: (Date.now() - t) / 1000 }); }
    catch (e) { const msg = e.message.replace(`${n}: `, ''); log.err(`${n}: ${msg}${e.hint ? ` ${c.dim(e.hint)}` : ''}`); done.push({ name: n, failed: msg.split('\n')[0], took: (Date.now() - t) / 1000 }); }
  }
  return done;
}
