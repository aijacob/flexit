import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);

const useColor = (process.stdout.isTTY || !!process.env.FORCE_COLOR) && !process.env.NO_COLOR;
const paint = (code) => (s) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : String(s));
export const c = {
  dim: paint('2'),
  bold: paint('1'),
  red: paint('31'),
  green: paint('32'),
  yellow: paint('33'),
  cyan: paint('36'),
  orange: paint('38;5;208'),
};

let quiet = false;
export function setQuiet(v) { quiet = v; }
export const log = {
  step: (msg) => { if (!quiet) console.log(`${c.orange('▸')} ${msg}`); },
  info: (msg) => { if (!quiet) console.log(`  ${c.dim(msg)}`); },
  ok: (msg) => { if (!quiet) console.log(`${c.green('✓')} ${msg}`); },
  warn: (msg) => console.warn(`${c.yellow('!')} ${msg}`),
  err: (msg) => console.error(`${c.red('✗')} ${msg}`),
};

export class FlexitError extends Error {
  constructor(msg, hint) { super(msg); this.hint = hint; }
}

export function hash(...parts) {
  const h = createHash('sha256');
  for (const p of parts) h.update(typeof p === 'string' ? p : JSON.stringify(p) ?? 'undefined');
  return h.digest('hex').slice(0, 16);
}

export function mkdirp(dir) { fs.mkdirSync(dir, { recursive: true }); return dir; }
export function readJSON(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { throw new FlexitError(`Could not read ${file}: ${e.message}`); }
}
export function writeJSON(file, data) {
  mkdirp(path.dirname(file));
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
}
export function exists(p) { try { fs.accessSync(p); return true; } catch { return false; } }

/** Deterministic PRNG (mulberry32). */
export function rng(seed = 1) {
  let a = typeof seed === 'string' ? parseInt(hash(seed).slice(0, 8), 16) : seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function which(bin) {
  const cmd = process.platform === 'win32' ? 'where' : 'which';
  const r = spawnSync(cmd, [bin], { encoding: 'utf8' });
  if (r.status === 0) return r.stdout.split(/\r?\n/)[0].trim();
  return null;
}

let ffmpegPath;
export function ffmpegBin() {
  if (ffmpegPath !== undefined) return ffmpegPath;
  if (process.env.FLEXIT_FFMPEG) return (ffmpegPath = process.env.FLEXIT_FFMPEG);
  const sys = which('ffmpeg');
  if (sys) return (ffmpegPath = sys);
  try {
    const p = require('ffmpeg-static');
    if (p && exists(p)) return (ffmpegPath = p);
  } catch { /* optional */ }
  return (ffmpegPath = null);
}

let build;
/** The options this ffmpeg was built with, to know which optional parts it has. */
export function ffmpegBuild() {
  if (build === undefined) build = ffmpegBin() ? spawnSync(ffmpegBin(), ['-hide_banner', '-version'], { encoding: 'utf8' }).stdout || '' : '';
  return build;
}

export function requireFfmpeg() {
  const bin = ffmpegBin();
  if (!bin) throw new FlexitError('ffmpeg was not found.', 'Install ffmpeg (winget install ffmpeg / brew install ffmpeg / apt install ffmpeg) or reinstall flexit-cli so its bundled ffmpeg-static downloads.');
  return bin;
}

/** Run ffmpeg with args; resolves with stderr text. */
export function ffmpeg(args, { input } = {}) {
  const bin = requireFfmpeg();
  return new Promise((resolve, reject) => {
    const p = spawn(bin, ['-hide_banner', '-nostdin', ...args], { stdio: [input ? 'pipe' : 'ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => { err += d; if (err.length > 2e6) err = err.slice(-1e6); });
    p.on('error', reject);
    p.on('close', (code) => code === 0 ? resolve(err) : reject(new FlexitError(`ffmpeg failed (${code}): ${err.split('\n').slice(-6).join('\n')}`)));
    if (input) { p.stdin.end(input); }
  });
}

/** Spawn ffmpeg reading frames from stdin. Returns { write, end, done }. */
export function ffmpegPipe(args) {
  const bin = requireFfmpeg();
  const p = spawn(bin, ['-hide_banner', '-nostdin', '-y', ...args], { stdio: ['pipe', 'ignore', 'pipe'] });
  let err = '';
  p.stderr.on('data', (d) => { err += d; if (err.length > 2e6) err = err.slice(-1e6); });
  const done = new Promise((resolve, reject) => {
    p.on('error', reject);
    p.on('close', (code) => code === 0 ? resolve(err) : reject(new FlexitError(`ffmpeg failed (${code}): ${err.split('\n').slice(-6).join('\n')}`)));
  });
  p.stdin.on('error', () => {});
  return {
    write: (buf) => new Promise((res) => { if (!p.stdin.write(buf)) p.stdin.once('drain', res); else res(); }),
    end: () => { p.stdin.end(); return done; },
    done,
  };
}

/*
 * User media (footage, music) is opened only as a real media container: playlists (HLS) and
 * concat scripts can make ffmpeg read other files or hosts, so they are refused, the demuxer is
 * pinned to what was detected, and only the local file protocol is allowed.
 */
const MEDIA_LIST = { video: ['mp4', 'webm', 'mov', 'm4v', 'mkv'], audio: ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'oga', 'opus', 'flac'] };
export const MEDIA_EXT = Object.fromEntries(Object.entries(MEDIA_LIST).map(([k, v]) => [k, new RegExp(`\\.(${v.join('|')})$`, 'i')]));
const DEMUXERS = { 'mov,mp4,m4a,3gp,3g2,mj2': 'mov', 'matroska,webm': 'matroska', mp3: 'mp3', wav: 'wav', ogg: 'ogg', flac: 'flac', aac: 'aac' };

export async function mediaInput(file, kind) {
  if (!MEDIA_EXT[kind].test(file)) throw new FlexitError(`${path.basename(file)}: ${kind} must be ${MEDIA_LIST[kind].join(', ')}`);
  const info = await probe(file, { safe: true });
  const demuxer = DEMUXERS[info.format];
  if (!demuxer) throw new FlexitError(`${path.basename(file)} is not a plain ${kind} file (detected "${info.format || 'unknown'}")`, 'Playlists and ffmpeg scripts are not accepted; export a normal media file.');
  return { info, args: ['-protocol_whitelist', 'file', '-f', demuxer, '-i', file] };
}

/** Probe media via ffmpeg -i (no ffprobe needed). */
export async function probe(file, { safe = false } = {}) {
  const bin = requireFfmpeg();
  const r = spawnSync(bin, ['-hide_banner', ...(safe ? ['-protocol_whitelist', 'file'] : []), '-i', file], { encoding: 'utf8', timeout: 60000 });
  const s = r.stderr || '';
  const out = { duration: null, width: null, height: null, fps: null, format: (s.match(/Input #0, (.+?), from /) || [])[1] || null, hasAudio: /Audio:/.test(s), hasVideo: /Video:/.test(s), raw: s };
  const d = s.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (d) out.duration = +d[1] * 3600 + +d[2] * 60 + +d[3];
  const v = s.match(/Video:.*?(\d{2,5})x(\d{2,5})/);
  if (v) { out.width = +v[1]; out.height = +v[2]; }
  const f = s.match(/(\d+(?:\.\d+)?) fps/);
  if (f) out.fps = +f[1];
  return out;
}

/**
 * Load a speech model, trying again when the file is briefly locked. On Windows the antivirus holds a
 * file it has never seen while it scans it, so the first load right after a download can be refused.
 * A large model can take most of a minute to scan, so the waits grow to `maxWait` and add up to about
 * a minute before giving up.
 */
export async function loadModel(load, { tries = 10, wait = 1500, maxWait = 10000 } = {}) {
  for (let i = 1; ; i++) {
    try { return await load(); } catch (e) {
      if (i >= tries || !/system error number (5|13|32|33)\b|EACCES|EBUSY|EPERM|being used by another process/i.test(String(e?.message || e))) throw e;
      if (i === 1) log.info('the model file is locked, probably by an antivirus scan; trying again for up to a minute');
      await new Promise((r) => setTimeout(r, Math.min(wait * i, maxWait)));
    }
  }
}

const closers = [];
/** Something to close before the process ends, such as a loaded speech model. */
export const beforeExit = (fn) => { closers.push(fn); };
export async function closeAll() { for (const fn of closers.splice(0)) try { await fn(); } catch { /* it is ending anyway */ } }

export function cpuCount() { return os.cpus()?.length || 2; }

export function fmtTime(s) {
  const ms = Math.round(s * 1000);
  const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, sec = Math.floor(ms / 1000) % 60, r = ms % 1000;
  return { h, m, sec, r };
}

export function words(text) { return String(text || '').trim().split(/\s+/).filter(Boolean); }

export function relTo(base, p) { return path.isAbsolute(p) ? p : path.resolve(base, p); }

export function pkgRoot() { return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); }

export function moduleDir(mod) {
  try { return path.dirname(require.resolve(`${mod}/package.json`)); } catch { return null; }
}

/** URL under which the render page can load any local file (served by a Playwright route, never a server). */
export const FS_ORIGIN = 'http://flexit.local';
export function fsUrl(abs) { return `/__fs/${encodeURIComponent(path.resolve(abs))}`; }

export function cacheRoot() {
  const base = process.env.FLEXIT_CACHE || (process.platform === 'win32' ? path.join(process.env.LOCALAPPDATA || os.homedir(), 'flexit', 'cache') : path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'), 'flexit'));
  return mkdirp(base);
}
