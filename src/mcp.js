/*
 * FlexIt as an MCP server over stdio, for agents that call tools instead of running a terminal
 * (OpenCode, Cursor, Claude Desktop and others). One request runs at a time.
 *
 * Deliberately left out: anything that runs a command (`term record`), opens arbitrary web pages
 * (`shoot`) or adds stock footage, because those need a person in the loop. Every project path
 * must sit inside the folder the server was started in.
 */
import path from 'node:path';
import fs from 'node:fs';
import { FlexitError, setQuiet, exists, readJSON, pkgRoot } from './util.js';
import { isInside } from './safety.js';

const PROTOCOL = '2025-06-18';
const dirProp = { dir: { type: 'string', description: 'Project folder (the one holding flexit.config.json), relative to where the server runs. Default "."' } };
const fmtProp = { formats: { type: 'array', items: { type: 'string', enum: ['landscape', 'vertical', 'square', 'portrait'] }, description: 'Formats to render; default: the timeline\'s own list' } };

export const TOOLS = [
  { name: 'flexit_status', description: 'Where a FlexIt project stands (brief, timeline, assets, render, checks, post copy) and the next step.', inputSchema: { type: 'object', properties: dirProp } },
  { name: 'flexit_schema', description: 'Scene types, transitions, design styles, subtitle styles, tones, music moods and formats a timeline can use.', inputSchema: { type: 'object', properties: {} } },
  { name: 'flexit_brief_questions', description: 'The questions to ask the person before building a video, with their options.', inputSchema: { type: 'object', properties: {} } },
  { name: 'flexit_brief_save', description: 'Save the person\'s answers to the brief (purpose, platforms, style, subtitles, postCaptions, voice, stock, length, cta, tone, music).', inputSchema: { type: 'object', properties: { ...dirProp, answers: { type: 'object', description: 'key: value pairs, e.g. {"purpose":"launch","platforms":"reels,x","stock":"never"}' } }, required: ['answers'] } },
  { name: 'flexit_check', description: 'Validate the timeline and run the layout, contrast, safe-zone, reading-time and secret checks without rendering video.', inputSchema: { type: 'object', properties: dirProp } },
  { name: 'flexit_preview', description: 'Render stills of every scene and cut for review. Returns the image paths.', inputSchema: { type: 'object', properties: { ...dirProp, ...fmtProp } } },
  { name: 'flexit_render', description: 'Render the videos, subtitles, README GIF and check report. Slow: tens of seconds per format.', inputSchema: { type: 'object', properties: { ...dirProp, ...fmtProp, draft: { type: 'boolean', description: 'Faster, lower quality render for review' } } } },
  { name: 'flexit_kit', description: 'Lint flexit/kit.json post copy against each platform\'s current rules and write launch-kit.md.', inputSchema: { type: 'object', properties: dirProp } },
];

function projectDir(root, dir) {
  const d = path.resolve(root, dir || '.');
  if (!isInside(root, d)) throw new FlexitError(`${dir} is outside the folder this server was started in`);
  if (!exists(path.join(d, 'flexit.config.json')) && !exists(path.join(d, 'flexit', 'timeline.json'))) throw new FlexitError(`${dir || '.'} is not a FlexIt project`, 'Run `flexit init` there first.');
  return d;
}

async function call(name, args, root) {
  const { loadTimeline, TONES, SCENE_TYPES, TRANSITIONS, FORMATS, STYLES, CAPTION_STYLES } = await import('./timeline.js');
  if (name === 'flexit_schema') {
    const { MOODS } = await import('./audio/music.js');
    return { sceneTypes: SCENE_TYPES, transitions: TRANSITIONS, styles: Object.keys(STYLES), subtitleStyles: CAPTION_STYLES, tones: Object.keys(TONES), moods: Object.keys(MOODS), formats: Object.keys(FORMATS) };
  }
  if (name === 'flexit_brief_questions') { const { QUESTIONS } = await import('./brief.js'); return QUESTIONS; }
  const dir = projectDir(root, args.dir);
  const tl = path.join(dir, 'flexit', 'timeline.json');
  if (name === 'flexit_status') { const { projectStatus } = await import('./status.js'); return projectStatus(dir); }
  if (name === 'flexit_brief_save') {
    const { resolveBrief } = await import('./brief.js');
    const ans = Object.fromEntries(Object.entries(args.answers || {}).map(([k, v]) => [String(k).slice(0, 40), Array.isArray(v) ? v.map(String).join(',') : String(v).slice(0, 400)]));
    const b = resolveBrief(ans);
    fs.mkdirSync(path.join(dir, 'flexit'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'flexit', 'brief.json'), JSON.stringify(b, null, 2));
    return b;
  }
  if (name === 'flexit_check') {
    const { tl: t, errors, warnings } = loadTimeline(tl);
    if (errors.length) return { errors, warnings };
    const { plan } = await import('./render.js');
    const { runChecks } = await import('./checks.js');
    const { launchBrowser } = await import('./browser.js');
    const P = await plan(tl, {});
    const b = await launchBrowser();
    try {
      const r = await runChecks(P, { browser: b });
      return { errors: r.errors, warnings: r.warnings, issues: r.issues.slice(0, 40), scenes: t.scenes.length };
    } finally { await b.close(); }
  }
  if (name === 'flexit_preview') { const { preview } = await import('./render.js'); return { stills: await preview(tl, { formats: args.formats }) }; }
  if (name === 'flexit_render') {
    const { render } = await import('./render.js');
    await render(tl, { formats: args.formats, draft: !!args.draft });
    const rep = readJSON(path.join(dir, 'flexit', 'check-report.json'));
    const man = readJSON(path.join(dir, 'flexit', 'flexit.json'));
    return { outputs: man.outputs, captions: man.captions, check: { errors: rep.errors, warnings: rep.warnings, issues: rep.issues.slice(0, 20) } };
  }
  if (name === 'flexit_kit') {
    const { buildKit } = await import('./kit.js');
    const { loadConfig } = await import('./timeline.js');
    const r = buildKit(path.join(dir, 'flexit'), { config: loadConfig(dir).data });
    return { issues: r.issues, file: path.join(dir, 'flexit', 'launch-kit.md') };
  }
  throw new FlexitError(`Unknown tool ${name}`);
}

export async function serve({ root = process.cwd() } = {}) {
  const rootDir = path.resolve(root);
  // stdout carries the protocol; everything else goes to stderr so a stray log cannot corrupt it
  const write = process.stdout.write.bind(process.stdout);
  process.stdout.write = (chunk, ...rest) => process.stderr.write(chunk, ...rest);
  console.log = (...a) => console.error(...a);
  setQuiet(false);
  const send = (msg) => write(JSON.stringify(msg) + '\n');
  let queue = Promise.resolve();
  let buf = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (d) => {
    buf += d;
    if (buf.length > 4 * 1048576) { buf = ''; return; }
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); continue; }
      queue = queue.then(() => handle(msg)).catch((e) => console.error(e));
    }
  });
  async function handle(msg) {
    const { id, method, params = {} } = msg;
    const reply = (result) => id !== undefined && send({ jsonrpc: '2.0', id, result });
    const fail = (code, message) => id !== undefined && send({ jsonrpc: '2.0', id, error: { code, message } });
    if (method === 'initialize') return reply({ protocolVersion: params.protocolVersion || PROTOCOL, capabilities: { tools: {} }, serverInfo: { name: 'flexit', version: readJSON(path.join(pkgRoot(), 'package.json')).version } });
    if (method === 'ping') return reply({});
    if (method === 'tools/list') return reply({ tools: TOOLS });
    if (method === 'tools/call') {
      if (!TOOLS.some((t) => t.name === params.name)) return fail(-32602, `Unknown tool ${params.name}`);
      try {
        const out = await call(params.name, params.arguments || {}, rootDir);
        return reply({ content: [{ type: 'text', text: JSON.stringify(out, null, 2) }] });
      } catch (e) {
        return reply({ content: [{ type: 'text', text: `${e.message}${e.hint ? `\n${e.hint}` : ''}` }], isError: true });
      }
    }
    if (method?.startsWith('notifications/')) return;
    return fail(-32601, `Method not found: ${method}`);
  }
  await new Promise((r) => process.stdin.on('end', r));
  await queue;
}

/** Ready-to-paste client configs. */
export function clientConfig(kind = 'claude') {
  const cmd = { command: 'npx', args: ['-y', 'flexit-cli', 'mcp'] };
  if (kind === 'opencode') return { $schema: 'https://opencode.ai/config.json', mcp: { flexit: { type: 'local', command: [cmd.command, ...cmd.args], enabled: true } } };
  return { mcpServers: { flexit: cmd } };
}
