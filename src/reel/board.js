/*
 * One local page with every reel on it: the video, the words, the other openings, the translations,
 * where it stands and how it did. It is a plain file with no scripts from anywhere else. It cannot
 * change anything; ticking reels writes the approve command for you to run.
 */
import fs from 'node:fs';
import path from 'node:path';
import { FlexitError, readJSON, exists } from '../util.js';
import { reelsRoot, reelNames, openReel, reelStatus, reelCuts, languageApproval } from './project.js';
import { estimateSeconds } from './script.js';
import { GOALS } from './hooks.js';
import { readLanguage, languageName } from './languages.js';
import { compareCuts, readResults, learn, GOAL_METRIC } from './results.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const url = (p) => esc(p.split('/').map(encodeURIComponent).join('/'));
const code = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');
const pct = (x) => `${(x * 100).toFixed(x < 0.01 ? 2 : 1)}%`;
const GROUPS = [['yes', 'Needs your yes', ['approval']], ['work', 'Being made', ['script', 'scenes', 'captions', 'voice', 'render', 'checks', 'post copy']], ['done', 'Ready to post', ['ready']], ['sent', 'Handed over', ['exported']]];

export const verdictText = (v) => (v.verdict === 'early' ? 'too few views to tell yet' : v.verdict === 'clear' ? `"${v.best}" is ahead by more than chance` : 'too close to call');

function card(name, cwd) {
  const reel = openReel(name, cwd), st = reelStatus(name, cwd), s = reel.data;
  const state = exists(reel.state) ? readJSON(reel.state) : {};
  const cuts = [{ id: 'main', label: 'Main', st: state }, ...reelCuts(reel).map((x) => ({ ...x, label: x.kind === 'variant' ? `Opening ${x.id}` : languageName(x.id), st: state.cuts?.[x.id] || {} }))];
  const vids = cuts.map((x) => ({ ...x, file: x.st.files?.vertical || Object.values(x.st.files || {})[0] })).filter((x) => x.file && exists(path.join(reel.dir, x.file)));
  const cover = exists(path.join(reel.dir, 'cover.jpg')) ? `${name}/cover.jpg` : null;
  const group = GROUPS.find((g) => g[2].includes(st.stage))?.[0] || 'work';
  const canApprove = st.stage === 'approval';
  const media = vids.length
    ? `<div class="media"><video controls playsinline preload="none"${cover ? ` poster="${url(cover)}"` : ''} src="${url(`${name}/${vids[0].file}`)}"></video>${vids.length > 1 ? `<div class="tabs" role="group" aria-label="Versions">${vids.map((v, i) => `<button type="button" data-src="${url(`${name}/${v.file}`)}" aria-pressed="${!i}">${esc(v.label)}</button>`).join('')}</div>` : ''}</div>`
    : `<div class="media"><div class="none">No video yet</div></div>`;
  const lines = (s.scenes || []).map((x) => `<li>${esc(x.vo)}${x.source ? `<small>Source: ${esc(x.source)}</small>` : ''}</li>`).join('');
  const variants = (s.variants || []).length ? `<h4>Other openings</h4><ul class="alt">${s.variants.map((v) => `<li><b>${esc(v.id)}</b>${esc(v.vo)}</li>`).join('')}</ul>` : '';
  const langs = cuts.filter((x) => x.kind === 'language').map((x) => {
    const rows = readLanguage(reel, x.id).lines || [];
    return `<details${languageApproval(reel, x.id).ok ? '' : ' open'}><summary>${esc(x.label)} captions${languageApproval(reel, x.id).ok ? '' : ' <em>waiting for your yes</em>'}</summary><ol class="script" dir="auto" lang="${esc(x.id)}">${rows.map((l) => `<li>${esc(l.text) || '<i>not translated yet</i>'}</li>`).join('')}</ol></details>`;
  }).join('');
  const posts = readResults(reel), m = GOAL_METRIC[s.goal];
  const results = posts.length ? `<h4>Results</h4><table><thead><tr><th>Version</th><th>Platform</th><th>Views</th><th>${esc(m)}</th><th>Rate</th></tr></thead><tbody>${posts.map((p) => `<tr><td>${esc(p.cut)}</td><td>${esc(p.platform)}</td><td>${p.views.toLocaleString('en')}</td><td>${p[m] ?? ''}</td><td>${p[m] != null ? pct(p[m] / p.views) : ''}</td></tr>`).join('')}</tbody></table>${compareCuts(reel).map((v) => `<p class="note">${esc(v.platform)}: ${esc(verdictText(v))}.</p>`).join('')}` : '';
  return { group, html: `<article class="reel" data-group="${group}">
${media}
<div class="body">
<header><h3>${esc(s.topic || name)}</h3><p class="meta">${esc(name)}, about ${Math.round(state.seconds || estimateSeconds(s))}s, ${esc((GOALS[s.goal] || '').toLowerCase())}</p></header>
<p class="next"><b>${esc(st.stage[0].toUpperCase() + st.stage.slice(1))}</b> ${code(st.next)}</p>
${canApprove ? `<label class="pick"><input type="checkbox" value="${esc(name)}"> Yes to these words</label>` : ''}
${lines ? `<details${canApprove ? ' open' : ''}><summary>Script</summary><ol class="script">${lines}</ol>${variants}</details>` : ''}
${langs}${results}
</div></article>` };
}

export function writeBoard({ cwd } = {}) {
  const { dir, config } = reelsRoot(cwd), names = reelNames(cwd);
  if (!names.length) throw new FlexitError('No reels to show yet', 'Start one with `flexit reel new "<topic>"`.');
  const cards = names.map((n) => card(n, cwd));
  const count = (g) => cards.filter((x) => x.group === g).length;
  const L = learn(names.map((n) => openReel(n, cwd)));
  const learned = L.groups.length ? `<section class="learn"><h2>What has worked</h2><ul>${L.groups.map((g) => `<li><b>${esc(g.label)}</b> ${g.enough ? `${g.lift >= 1 ? '' : 'only '}${g.lift.toFixed(1)} times the usual rate, over ${g.reels} reels` : `${g.reels} reel${g.reels > 1 ? 's' : ''} so far, too few to say`}</li>`).join('')}</ul></section>` : '';
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; media-src 'self' file:; style-src 'unsafe-inline'; script-src 'unsafe-inline'"><title>${esc(config.name || 'Your')} reels</title><style>
:root{--bg:#f6f6f4;--card:#fff;--ink:#17181a;--soft:#5d6168;--line:#dddeda;--hot:#17181a;--on:#fff;--tint:#ecece8}
@media (prefers-color-scheme:dark){:root{--bg:#121314;--card:#1b1d1f;--ink:#f0f0ee;--soft:#a3a7ad;--line:#303336;--hot:#f0f0ee;--on:#121314;--tint:#26292c}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;padding-bottom:96px}
main{max-width:1120px;margin:0 auto;padding:40px 24px}h1{font-size:30px;line-height:1.15;letter-spacing:-.02em;margin:0 0 20px}h2{font-size:18px;margin:0 0 8px}h3{font-size:20px;line-height:1.25;letter-spacing:-.01em;margin:0;text-wrap:balance}h4{font-size:14px;margin:20px 0 6px}
button{font:inherit;color:inherit;background:none;border:1px solid var(--line);border-radius:6px;padding:7px 13px;min-height:40px;cursor:pointer}button[aria-pressed=true]{background:var(--hot);color:var(--on);border-color:var(--hot)}button:focus-visible,summary:focus-visible,input:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
.filters,.tabs{display:flex;flex-wrap:wrap;gap:8px}.filters{margin-bottom:28px}.tabs{margin-top:10px}.tabs button{padding:4px 10px;font-size:14px}
.list{display:grid;gap:16px}.reel{display:grid;grid-template-columns:240px minmax(0,1fr);gap:28px;background:var(--card);border:1px solid var(--line);border-radius:10px;padding:20px}.reel[hidden]{display:none}
video,.none{display:block;width:100%;aspect-ratio:9/16;border-radius:6px;background:var(--tint);object-fit:contain}.none{display:grid;place-items:center;color:var(--soft);font-size:14px}
.meta,.note,small{color:var(--soft);font-size:14px}.meta{margin:4px 0 0}.note{margin:8px 0 0}small{display:block}.next{margin:14px 0;overflow-wrap:anywhere}code{font:13px/1.5 ui-monospace,Consolas,monospace;background:var(--tint);padding:2px 5px;border-radius:4px}
details{border-top:1px solid var(--line);padding:10px 0}summary{cursor:pointer;font-weight:600;min-height:28px}summary em{font-weight:400;font-style:normal;color:var(--soft)}.script{padding-inline-start:24px;margin:8px 0;max-width:62ch}.script li{padding:3px 0}.alt{list-style:none;padding:0;margin:0}.alt li{padding:3px 0}.alt b{display:inline-block;min-width:28px}
.pick{display:inline-flex;align-items:center;gap:10px;font-weight:600;min-height:44px;cursor:pointer}.pick input{width:20px;height:20px;accent-color:var(--ink)}
table{border-collapse:collapse;font-size:14px;font-variant-numeric:tabular-nums}th,td{text-align:start;padding:5px 18px 5px 0;border-bottom:1px solid var(--line)}th{font-weight:600;color:var(--soft)}
.learn{margin:36px 0 0}.learn ul{padding-left:20px;margin:0}
.bar{position:fixed;inset:auto 0 0 0;background:var(--hot);color:var(--on);padding:14px 24px;display:flex;gap:16px;align-items:center;justify-content:center;flex-wrap:wrap}.bar[hidden]{display:none}.bar code{background:none;overflow-wrap:anywhere}.bar button{border-color:currentColor}
@media (max-width:720px){main{padding:28px 16px}.reel{grid-template-columns:minmax(0,1fr);padding:16px;gap:18px}.media{max-width:260px}.none{aspect-ratio:auto;padding:28px}}
</style></head><body><main><h1>${esc(config.name || 'Your')} reels</h1>
<div class="filters" role="group" aria-label="Show"><button type="button" data-f="" aria-pressed="true">All ${cards.length}</button>${GROUPS.filter((g) => count(g[0])).map((g) => `<button type="button" data-f="${g[0]}" aria-pressed="false">${g[1]} ${count(g[0])}</button>`).join('')}</div>
<div class="list">${GROUPS.flatMap((g) => cards.filter((x) => x.group === g[0]).map((x) => x.html)).join('\n')}</div>${learned}</main>
<div class="bar" hidden><code></code><button type="button">Copy</button></div>
<script>
const $=(q,e=document)=>[...e.querySelectorAll(q)];
$('.filters button').forEach(b=>b.onclick=()=>{$('.filters button').forEach(x=>x.setAttribute('aria-pressed',x===b));$('.reel').forEach(r=>r.hidden=!!b.dataset.f&&r.dataset.group!==b.dataset.f)});
$('.tabs button').forEach(b=>b.onclick=()=>{const m=b.closest('.media'),v=m.querySelector('video');$('button',m).forEach(x=>x.setAttribute('aria-pressed',x===b));v.src=b.dataset.src;v.play().catch(()=>{})});
const bar=document.querySelector('.bar'),out=bar.querySelector('code'),copy=bar.querySelector('button');
$('.pick input').forEach(i=>i.onchange=()=>{const n=$('.pick input:checked').map(x=>x.value);bar.hidden=!n.length;out.textContent='flexit reel approve '+n.join(' ');copy.textContent='Copy'});
copy.onclick=async()=>{try{await navigator.clipboard.writeText(out.textContent);copy.textContent='Copied'}catch{const r=document.createRange();r.selectNodeContents(out);const s=getSelection();s.removeAllRanges();s.addRange(r);copy.textContent='Selected, press Ctrl+C'}};
</script></body></html>\n`;
  const file = path.join(dir, 'board.html');
  fs.writeFileSync(file, html);
  return { file, reels: names.length, waiting: count('yes') };
}
