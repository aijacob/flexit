/* Shared guards: what a timeline may point at, and what markup may run in the render page. */
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

/** `p` with symlinks resolved. For a path that does not exist yet, the part that does exist is resolved. */
function real(p) {
  const abs = path.resolve(p);
  try { return fs.realpathSync(abs); } catch { /* not there yet */ }
  const up = path.dirname(abs);
  return up === abs ? abs : path.join(real(up), path.basename(abs));
}

/** True when `p` (after resolving symlinks) is inside `root`. */
export function isInside(root, p) {
  const r = real(root), t = real(p);
  const rel = path.relative(r, t);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/** The folder a project's files must stay inside: where flexit.config.json lives, else the timeline folder's parent. */
export function projectRoot(base, configFile) {
  return configFile ? path.dirname(configFile) : path.dirname(path.resolve(base));
}

/**
 * Strip anything executable from author-supplied markup (custom html scenes, inline SVG logos).
 * The render page's Content Security Policy blocks scripts anyway; this is a second layer.
 */
export function sanitizeMarkup(s) {
  let out = String(s || '');
  out = out.replace(/<\s*(script|iframe|frame|object|embed|applet|link|meta|base|form|portal)\b[\s\S]*?(<\s*\/\s*\1\s*>|\/?>)/gi, '');
  out = out.replace(/<\s*\/\s*(script|iframe|frame|object|embed|applet|form|portal)\s*>/gi, '');
  out = out.replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  out = out.replace(/\s+(srcdoc|formaction|xlink:href|href|src|action)\s*=\s*("\s*(javascript|vbscript|data:text\/html)[^"]*"|'\s*(javascript|vbscript|data:text\/html)[^']*'|(javascript|vbscript):[^\s>]*)/gi, '');
  return out;
}

export function nonce() { return randomBytes(16).toString('base64'); }

/** CSP for the render page: only our two inline scripts run; nothing can fetch, frame or navigate. */
export function renderCsp(n, origin) {
  return [
    "default-src 'none'",
    `script-src 'nonce-${n}'`,
    `style-src ${origin} 'unsafe-inline'`,
    `img-src ${origin} data:`,
    `font-src ${origin}`,
    `media-src ${origin}`,
    "connect-src 'none'",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
}

/** Sanity limits so a hostile or mistaken timeline cannot exhaust memory or disk. */
export const LIMITS = { scenes: 60, beatsPerScene: 512, durationSec: 600, voWords: 120, textChars: 4000, codeLines: 200, steps: 30, items: 12 };
