/*
 * Captions in other languages: captions/<lang>.json holds one translated line per spoken line. The
 * voice stays as it is; the video is rendered once more with these words as its captions. Each file
 * remembers the line it translates, so a script change shows which translations are out of date.
 */
import fs from 'node:fs';
import path from 'node:path';
import { FlexitError, readJSON, writeJSON, exists, mkdirp, hash } from '../util.js';
import { scriptOf } from '../fonts.js';

export const LANG = /^[a-z]{2,3}(-[a-z0-9]{2,8})?$/;
const EXPECT = { ar: 'arabic', fa: 'arabic', ur: 'arabic', hi: 'devanagari', mr: 'devanagari', ne: 'devanagari', ru: 'cyrillic', uk: 'cyrillic', bg: 'cyrillic', el: 'greek', vi: 'vietnamese' };
/** The language's own name, or its code when this machine does not know it. */
export const languageName = (code) => { try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) || code; } catch { return code; } };

const file = (reel, lang) => path.join(reel.dir, 'captions', `${lang}.json`);
export function languagesOf(reel) {
  const d = path.join(reel.dir, 'captions');
  return exists(d) ? fs.readdirSync(d).filter((f) => f.endsWith('.json') && LANG.test(f.slice(0, -5))).map((f) => f.slice(0, -5)).sort() : [];
}
export const readLanguage = (reel, lang) => { const f = file(reel, lang); if (!exists(f)) throw new FlexitError(`${reel.name} has no ${lang} captions`, `Start them with \`flexit reel captions ${reel.name} --lang ${lang}\`.`); return readJSON(f); };

/** Create the file to fill in, or bring it up to date with the script. Finished lines are kept. */
export function startLanguage(reel, lang) {
  if (!LANG.test(lang || '')) throw new FlexitError(`"${lang || ''}" is not a language code`, 'Use one such as ar, hi, ur, fr or es.');
  if ((reel.data.variants || []).some((v) => v.id === lang)) throw new FlexitError(`"${lang}" is already the name of a hook variant in this reel`, 'Rename the variant in script.json.');
  mkdirp(path.join(reel.dir, 'captions'));
  const f = file(reel, lang), old = exists(f) ? readJSON(f) : { lines: [] };
  const lines = (reel.data.scenes || []).map((s) => { const o = (old.lines || []).find((x) => x.id === s.id); return { id: s.id, says: s.vo, text: o && o.says === s.vo ? o.text || '' : '' }; });
  writeJSON(f, { language: lang, lines });
  return { file: f, todo: lines.filter((l) => !l.text.trim()).length, lines };
}

/** What stops a set of translated captions being used. */
export function lintLanguage(reel, lang) {
  const out = [], add = (level, scene, msg, fix) => out.push({ level, scene, msg, fix });
  let d;
  try { d = readLanguage(reel, lang); } catch (e) { return [{ level: 'error', scene: null, msg: e.message.split('\n')[0] }]; }
  const lines = Array.isArray(d.lines) ? d.lines : [];
  for (const s of reel.data.scenes || []) {
    const l = lines.find((x) => x.id === s.id), text = String(l?.text || '').trim();
    if (!text) { add('error', s.id, `no ${languageName(lang)} line yet`); continue; }
    if (l.says !== s.vo) { add('error', s.id, 'the spoken line changed after this was translated', `run \`flexit reel captions ${reel.name} --lang ${lang}\``); continue; }
    if (text === s.vo && !lang.startsWith('en')) add('error', s.id, 'still in the original language');
    const script = scriptOf(text), want = EXPECT[lang.split('-')[0]];
    if (!script && reel.config.captions?.font) { /* their own font covers it */ } else if (!script) add('error', s.id, 'uses letters FlexIt has no caption font for', 'set captions "font" in flexit.config.json to a font file');
    else if (want && script !== want) add('error', s.id, `is not written in ${languageName(lang)}`);
    if (text.length > String(s.vo).length * 1.6 + 12) add('warn', s.id, `is much longer than what is said (${text.length} characters for ${s.vo.length})`, 'shorten it, or it will flash by');
  }
  for (const l of lines) if (!(reel.data.scenes || []).some((s) => s.id === l.id)) add('warn', l.id, 'matches no scene any more');
  return out;
}

export const languageHash = (reel, lang) => hash('lang1', readLanguage(reel, lang).lines?.map((l) => [l.id, l.says, String(l.text || '').trim()]));
/** Caption settings for the timeline. */
export const languageCaptions = (reel, lang) => ({ lang, lines: Object.fromEntries(readLanguage(reel, lang).lines.filter((l) => reel.data.scenes.some((s) => s.id === l.id)).map((l) => [l.id, String(l.text || '').trim()])) });
