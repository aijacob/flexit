/*
 * Brand profiles: save a project's look and voice once, reuse it in every new video.
 * A profile is a folder holding brand.json plus copies of its logo and font files, kept in
 * the user's config folder. `use` copies the files into the project (flexit/brand/) so a
 * render never reads outside its own project folder.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FlexitError, readJSON, writeJSON, exists, mkdirp, log, c } from './util.js';
import { isInside } from './safety.js';

/** The keys a brand carries. Name, URL, tagline and install line stay with each project. */
export const BRAND_KEYS = ['colors', 'fonts', 'logo', 'voice', 'pronounce', 'look', 'music', 'allow', 'captions', 'reel'];
const FILE_EXT = /\.(svg|png|jpe?g|webp|woff2?|ttf|otf)$/i;
const MAX_FILE = 10 * 1048576;

export function brandsDir() {
  if (process.env.FLEXIT_BRANDS_DIR) return path.resolve(process.env.FLEXIT_BRANDS_DIR);
  const base = process.platform === 'win32' ? process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming') : process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  return path.join(base, 'flexit', 'brands');
}

export function safeBrandName(name) {
  const n = String(name || '').trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{0,40}$/.test(n)) throw new FlexitError(`"${name}" is not a usable brand name`, 'Use lowercase letters, numbers and dashes, for example "old-port".');
  return n;
}

function configOf(dir) {
  const file = path.join(dir, 'flexit.config.json');
  if (!exists(file)) throw new FlexitError(`No flexit.config.json in ${dir}`, 'Run `flexit init` first.');
  return { file, data: readJSON(file) };
}

/** Every file a brand refers to: [getter, setter] pairs so paths can be rewritten. */
function brandFiles(b) {
  const refs = [];
  if (b.logo && !/^</.test(b.logo)) refs.push([() => b.logo, (v) => { b.logo = v; }]);
  for (const role of Object.keys(b.fonts || {})) {
    const spec = b.fonts[role];
    if (!spec || typeof spec !== 'object' || !spec.src) continue;
    if (Array.isArray(spec.src)) spec.src.forEach((s) => refs.push([() => s.src, (v) => { s.src = v; }]));
    else refs.push([() => spec.src, (v) => { spec.src = v; }]);
  }
  return refs;
}

function copyChecked(from, toDir, root) {
  if (/^[a-z]+:/i.test(from)) throw new FlexitError(`${from}: brand files must be local files`);
  const abs = path.resolve(root, from);
  if (!isInside(root, abs)) throw new FlexitError(`${from} is outside the project folder`);
  if (!exists(abs)) throw new FlexitError(`${from} does not exist`);
  if (!FILE_EXT.test(abs)) throw new FlexitError(`${from}: brand files must be an image (svg, png, jpg, webp) or a font (woff, woff2, ttf, otf)`);
  if (fs.statSync(abs).size > MAX_FILE) throw new FlexitError(`${from} is over 10 MB`);
  mkdirp(toDir);
  const name = path.basename(abs).replace(/[^\w.-]+/g, '-');
  fs.copyFileSync(abs, path.join(toDir, name));
  return name;
}

export function saveBrand(name, projectDir = process.cwd()) {
  const n = safeBrandName(name);
  const { file, data } = configOf(projectDir);
  const root = path.dirname(file);
  const b = JSON.parse(JSON.stringify(Object.fromEntries(BRAND_KEYS.filter((k) => data[k] != null).map((k) => [k, data[k]]))));
  if (!Object.keys(b).length) throw new FlexitError('This project has no brand settings to save yet', 'Set colors, fonts or a logo in flexit.config.json first.');
  const dir = path.join(brandsDir(), n);
  const assets = path.join(dir, 'assets');
  fs.rmSync(assets, { recursive: true, force: true });
  for (const [get, set] of brandFiles(b)) set('assets/' + copyChecked(get(), assets, root));
  b.savedFrom = data.name || path.basename(root);
  b.savedAt = new Date().toISOString();
  writeJSON(path.join(dir, 'brand.json'), b);
  return { name: n, dir, keys: Object.keys(b).filter((k) => BRAND_KEYS.includes(k)) };
}

export function listBrands() {
  const d = brandsDir();
  if (!exists(d)) return [];
  return fs.readdirSync(d).filter((n) => exists(path.join(d, n, 'brand.json'))).map((n) => {
    const b = readJSON(path.join(d, n, 'brand.json'));
    return { name: n, from: b.savedFrom || null, accent: b.colors?.accent || null, voice: b.voice?.voice || null, logo: !!b.logo };
  });
}

export function readBrand(name) {
  const n = safeBrandName(name);
  const f = path.join(brandsDir(), n, 'brand.json');
  if (!exists(f)) throw new FlexitError(`No brand called "${n}"`, `Saved brands: ${listBrands().map((b) => b.name).join(', ') || 'none yet (run `flexit brand save <name>` in a project)'}`);
  return { name: n, dir: path.dirname(f), data: readJSON(f) };
}

/** Apply a saved brand to a project: brand keys are replaced, project keys (name, url, ...) are kept. */
export function useBrand(name, projectDir = process.cwd()) {
  const { name: n, dir, data } = readBrand(name);
  const { file, data: cfg } = configOf(projectDir);
  const root = path.dirname(file);
  const b = JSON.parse(JSON.stringify(data));
  delete b.savedFrom; delete b.savedAt;
  const dest = path.join(root, 'flexit', 'brand');
  for (const [get, set] of brandFiles(b)) {
    const src = path.resolve(dir, get());
    if (!isInside(dir, src) || !exists(src) || !FILE_EXT.test(src)) throw new FlexitError(`brand "${n}" refers to a missing or unsafe file: ${get()}`);
    mkdirp(dest);
    const out = path.join(dest, path.basename(src));
    fs.copyFileSync(src, out);
    set(path.relative(root, out).split(path.sep).join('/'));
  }
  for (const k of BRAND_KEYS) if (b[k] != null) cfg[k] = b[k];
  cfg.brandProfile = n;
  writeJSON(file, cfg);
  return { name: n, file };
}

export function printBrands() {
  const all = listBrands();
  if (!all.length) { log.info(`No saved brands yet. In a project, run ${c.bold('flexit brand save <name>')}. They live in ${brandsDir()}`); return; }
  for (const b of all) console.log(`${c.bold(b.name.padEnd(18))} ${c.dim([b.accent && `accent ${b.accent}`, b.voice && `voice ${b.voice}`, b.logo && 'logo', b.from && `from ${b.from}`].filter(Boolean).join(' · '))}`);
}
