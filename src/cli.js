import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { log, c, FlexitError, ffmpegBin, writeJSON, readJSON, exists, setQuiet, pkgRoot, cacheRoot, mkdirp } from './util.js';
import { exampleTimeline, loadTimeline, TONES, SCENE_TYPES, TRANSITIONS, FORMATS } from './timeline.js';
import { MOODS } from './audio/music.js';

const HELP = `
${c.bold('flexit')} ${c.dim('· you shipped it, now flex it')}

${c.bold('Usage')}
  flexit init [dir]                     Start a flexit/ folder with a config and a timeline
  flexit brief                          Answer what the video is for, where it plays, style,
                                        subtitles and post captions (--json lists the questions,
                                        --set key=value ... answers without prompts)
  flexit render [timeline.json]         Render every format, captions, README GIF, checks
  flexit preview [timeline.json]        Stills of every scene and cut (fast, for review)
  flexit check [timeline.json]          Run the quality gates without rendering video
  flexit voice [timeline.json]          Generate the voiceover only and print its timing
  flexit voices [--say "line"]          Sample the best voices so you can pick one by ear
  flexit music [timeline.json]          Write the score alone to music.wav
  flexit term record -o demo.cast -- <command>   Run a command and record its output
  flexit shoot <url|file> [-o dir]      Screenshot a site (or a click-through with --steps)
  flexit stock search <query>           Search Pexels/Pixabay footage (--photo for photos,
                                        --sheet writes numbered previews to pick from)
  flexit stock get <pexels:ID> [--as name]  Show the clip, ask, then download it with its credit
                                        (--approved: the user already said yes to this clip)
  flexit stock approve <file...>        Approve stock files already in the folder
  flexit stock add <file> --credit "..."    Register your own footage
  flexit thumbnail [timeline.json] --text "hook" [--image shot.png]   A 1280x720 YouTube thumbnail

Reuse a video you already have
  flexit cutdown <video> [--to vertical|square|portrait] [--mode blur|crop|fit] [--x 0.5] [--logo mark.png]
  flexit addmusic <video> [--mood chill|corporate|uplifting|cinematic|energetic|minimal]
  flexit captions <video> [--style box|clean|loud|karaoke] [--no-burn]   Transcribe locally, subtitle files + burned captions
  flexit kit [dir]                      Check kit.json post copy and write launch-kit.md
  flexit kit --guide [x,linkedin,...]   What works on each platform now (hooks, hashtags, links)
  flexit brand save <name>              Save this project's colors, fonts, logo and voice as a brand
  flexit brand use <name>               Apply a saved brand to this project
  flexit brand list | show <name>       See saved brands
  flexit status                         Where this project stands and the next step (--json)

Reels: many short videos from one project
  flexit reel hooks [--goal save] [--group belief]   Opening lines that work, with what each needs to be true
  flexit reel new "<topic>" [--goal comment] [--length 35] [--series "name"]   Start a reel
  flexit reel plan <topics.txt|csv|json> [--goal save] [--series "name"]   Start many reels, each with its own openings
  flexit reel script <name>             Check the script and write script.md to read
  flexit reel approve <name...>         Say yes to the words (needed before anything is made)
  flexit reel tasks <name> [--scene id] What each scene needs, with exact word times (--json for agents)
  flexit reel check <name> [--scene id] Stills and checks for a reel, or for one scene on its own
  flexit reel voice <name> [take.m4a]   Use your own voice: read the script in one take, mistakes and all (--clear undoes it)
  flexit reel captions <name> --lang ar Captions in another language, for a second version of the video
  flexit reel render <name...> | --all  Render what changed, with covers, other openings and languages (--only b for one)
  flexit reel export <name...> | --all  Hand finished reels to primetime (--start 2027-01-04 --time 09:00,19:30, --only b for one version)
  flexit reel list                      Where every reel stands and what it needs next
  flexit reel board                     One local page with every reel, its words, versions and results
  flexit reel results [name] [--views 2400 --saves 61 --only b] | --from insights.csv   Record numbers, see what works

For agents
  flexit mcp [--root dir]               Run as an MCP server over stdio (status, brief, check, preview, render, kit)
  flexit mcp --config claude|opencode   Print the client config to paste
  flexit skill install [--agent claude|codex] [--project] [--force]   Install the FlexIt skill for an agent

  flexit doctor                         Check ffmpeg, browser, voice engine and keys
  flexit schema                         Print scene types, tones, moods and transitions

${c.bold('Render options')}
  --formats landscape,vertical,square,portrait   Pick formats (16:9, 9:16, 1:1, 4:5)
  --draft                               Half resolution, fast encode
  --no-voice  --no-music  --no-captions --no-gif
  --out <dir>   --workers <n>   --name <file prefix>   --stems

${c.bold('Keys')} (all optional)
  ELEVENLABS_API_KEY / OPENAI_API_KEY   Cloud voices (Kokoro runs locally without a key)
  PEXELS_API_KEY / PIXABAY_API_KEY      Stock footage search
`;

// Flags that never take a value, so `--draft timeline.json` keeps the file as a positional.
const BOOL = new Set(['project', 'force', 'approved', 'dark', 'draft', 'full', 'mobile', 'quick', 'stems', 'photo', 'fast', 'example', 'guide', 'json', 'list', 'quiet', 'help', 'sheet', 'yes', 'no-burn', 'all', 'ai-label', 'clear']);

function parse(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') { args['--'] = argv.slice(i + 1); break; }
    if (a.startsWith('--no-')) { args[a.slice(5)] = false; continue; }
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split('=');
      if (v != null) args[k] = v;
      else if (!BOOL.has(k) && argv[i + 1] && !argv[i + 1].startsWith('-')) args[k] = argv[++i];
      else args[k] = true;
      continue;
    }
    if (/^-[a-z]$/.test(a)) { const k = { '-o': 'out', '-f': 'formats', '-q': 'quiet', '-h': 'help' }[a] || a.slice(1); if (k === 'quiet' || k === 'help') args[k] = true; else args[k] = argv[++i]; continue; }
    args._.push(a);
  }
  return args;
}

function findTimeline(p) {
  const cands = p ? [p, path.join(p, 'timeline.json')] : ['flexit/timeline.json', 'timeline.json', 'flexit-output/timeline.json'];
  for (const f of cands) if (exists(f) && fs.statSync(f).isFile()) return path.resolve(f);
  throw new FlexitError(p ? `No timeline at ${p}` : 'No timeline.json found here.', 'Run `flexit init` first, or pass the path.');
}

async function doctor() {
  let ok = true;
  const row = (good, name, detail) => { console.log(`${good === true ? c.green('✓') : good === false ? c.red('✗') : c.yellow('!')} ${name.padEnd(14)} ${c.dim(detail)}`); if (good === false) ok = false; };
  row(true, 'node', process.version);
  const ff = ffmpegBin();
  if (ff) { const v = spawnSync(ff, ['-version'], { encoding: 'utf8' }).stdout.split('\n')[0]; row(true, 'ffmpeg', `${v.split(' ').slice(0, 3).join(' ')} (${ff})`); }
  else row(false, 'ffmpeg', 'not found: winget install ffmpeg / brew install ffmpeg / apt install ffmpeg');
  try {
    const { launchBrowser } = await import('./browser.js');
    const b = await launchBrowser();
    row(true, 'browser', `${b.browserType().name()} ${b.version()}`);
    await b.close();
  } catch (e) { row(false, 'browser', `${e.message} ${e.hint || ''}`); }
  try { await import('kokoro-js'); row(true, 'voice', 'Kokoro (local, free). First run downloads the voice (~310 MB) and word-timing (~95 MB) models.'); }
  catch { row(process.env.ELEVENLABS_API_KEY || process.env.OPENAI_API_KEY ? true : null, 'voice', process.env.ELEVENLABS_API_KEY ? 'ElevenLabs key set' : process.env.OPENAI_API_KEY ? 'OpenAI key set' : 'kokoro-js missing; falls back to the OS voice. Reinstall flexit-cli to get it.'); }
  row(process.env.ELEVENLABS_API_KEY ? true : null, 'elevenlabs', process.env.ELEVENLABS_API_KEY ? 'key set' : 'not set (optional)');
  row(process.env.OPENAI_API_KEY ? true : null, 'openai', process.env.OPENAI_API_KEY ? 'key set' : 'not set (optional)');
  row(process.env.PEXELS_API_KEY || process.env.PIXABAY_API_KEY ? true : null, 'stock', process.env.PEXELS_API_KEY ? 'Pexels key set' : process.env.PIXABAY_API_KEY ? 'Pixabay key set' : 'no PEXELS_API_KEY / PIXABAY_API_KEY (optional)');
  row(true, 'cache', cacheRoot());
  return ok;
}

function init(dir = 'flexit') {
  const root = process.cwd();
  const pkg = exists(path.join(root, 'package.json')) ? readJSON(path.join(root, 'package.json')) : {};
  const name = pkg.name ? pkg.name.replace(/^@[^/]+\//, '') : path.basename(root);
  const cfgFile = path.join(root, 'flexit.config.json');
  if (!exists(cfgFile)) {
    writeJSON(cfgFile, {
      name,
      tagline: pkg.description || '',
      url: pkg.homepage ? pkg.homepage.replace(/^https?:\/\//, '').replace(/#.*$/, '') : '',
      install: pkg.bin ? `npx ${pkg.name}` : '',
      handle: '',
      colors: { bg: '#0C0B10', fg: '#F6F3EC', accent: '#FF5B1F', accent2: '#B8F35A', muted: '#9A96A6', surface: '#17151D' },
      fonts: { display: 'Space Grotesk', body: 'Inter', mono: 'JetBrains Mono' },
      voice: { provider: 'auto' },
      pronounce: {},
      allow: [],
    });
    log.ok(`flexit.config.json ${c.dim('(brand: colors, fonts, voice, pronunciations)')}`);
  }
  const tlFile = path.join(root, dir, 'timeline.json');
  if (!exists(tlFile)) { writeJSON(tlFile, exampleTimeline(name)); log.ok(`${path.join(dir, 'timeline.json')} ${c.dim('(edit the scenes, then `flexit preview`)')}`); }
  else log.info(`${tlFile} already exists`);
  const gi = path.join(root, '.gitignore');
  const line = `${dir}/work/`;
  if (exists(gi) && !fs.readFileSync(gi, 'utf8').includes(line)) fs.appendFileSync(gi, `\n${line}\n`);
}

export async function main(argv) {
  const a = parse(argv);
  if (a.quiet) setQuiet(true);
  const cmd = a._[0];
  if (!cmd || a.help || cmd === 'help') { console.log(HELP); return 0; }
  if (cmd === '--version' || cmd === 'version' || a.version) { console.log(readJSON(path.join(pkgRoot(), 'package.json')).version); return 0; }
  const common = { formats: a.formats, voice: a.voice === false ? false : undefined, music: a.music === false ? false : undefined, captions: a.captions === false ? false : undefined, draft: !!a.draft, out: a.out, autofit: a.autofit };

  switch (cmd) {
    case 'init': {
      init(a._[1]);
      if (process.stdin.isTTY && a.brief !== false) {
        const { runBrief } = await import('./brief.js');
        await runBrief(path.resolve(a._[1] || 'flexit'), { quick: true });
      }
      return 0;
    }
    case 'brief': {
      const { runBrief, QUESTIONS, parseSet } = await import('./brief.js');
      if (a.json) { console.log(JSON.stringify(QUESTIONS, null, 2)); return 0; }
      const dir = path.resolve(a.dir || 'flexit');
      const set = parseSet([...(a._.slice(1)), ...(a.set && a.set !== true ? [a.set] : [])].filter((x) => x.includes('=')));
      await runBrief(dir, { set, quick: !!a.quick });
      return 0;
    }
    case 'doctor': return (await doctor()) ? 0 : 1;
    case 'schema': {
      const { STYLES, CAPTION_STYLES } = await import('./timeline.js');
      console.log(JSON.stringify({ sceneTypes: SCENE_TYPES, transitions: TRANSITIONS, styles: Object.fromEntries(Object.entries(STYLES).map(([k, v]) => [k, v.label])), subtitleStyles: CAPTION_STYLES, tones: Object.keys(TONES), moods: Object.keys(MOODS), formats: Object.fromEntries(Object.entries(FORMATS).map(([k, v]) => [k, `${v.w}x${v.h} ${v.label}: ${v.platforms}`])) }, null, 2));
      return 0;
    }
    case 'render': {
      const { render } = await import('./render.js');
      const r = await render(findTimeline(a._[1]), { ...common, workers: a.workers ? +a.workers : undefined, name: a.name, gif: a.gif, stems: !!a.stems });
      return r.report.errors ? 2 : 0;
    }
    case 'preview': {
      const { preview } = await import('./render.js');
      const files = await preview(findTimeline(a._[1]), { ...common, at: a.at });
      if (a.list) for (const f of files) console.log(f);
      return 0;
    }
    case 'check': {
      const { plan } = await import('./render.js');
      const { runChecks } = await import('./checks.js');
      const { launchBrowser } = await import('./browser.js');
      const P = await plan(findTimeline(a._[1]), common);
      const b = await launchBrowser();
      try {
        const rep = await runChecks(P, { browser: b });
        for (const i of rep.issues) (i.level === 'error' ? log.err : i.level === 'warn' ? log.warn : log.info)(`${i.code}${i.format ? ` [${i.format}]` : ''}: ${i.msg}${i.fix ? c.dim(` (fix: ${i.fix})`) : ''}`);
        log[rep.errors ? 'err' : 'ok'](`${rep.errors} errors, ${rep.warnings} warnings`);
        return rep.errors ? 2 : 0;
      } finally { await b.close(); }
    }
    case 'voice': {
      const { plan } = await import('./render.js');
      const P = await plan(findTimeline(a._[1]), common);
      for (const s of P.tl.scenes) console.log(`${s.id.padEnd(12)} ${s.start.toFixed(2).padStart(6)}s +${s.dur.toFixed(2)}s  ${s.vo ? c.dim(s.vo) : ''}`);
      console.log(c.dim(`total ${P.tl.duration.toFixed(2)}s, ${P.cues.length} subtitle cues`));
      return 0;
    }
    case 'voices': {
      const { speakLine, RECOMMENDED_VOICES, VOICE_GRADES, pickProvider } = await import('./audio/voice.js');
      const { ffmpeg, mkdirp, cacheRoot } = await import('./util.js');
      const { loadConfig } = await import('./timeline.js');
      const cfg = loadConfig(process.cwd()).data;
      const line = typeof a.say === 'string' ? a.say : `${cfg.name || 'This'}${cfg.tagline ? `. ${cfg.tagline}` : ' is out today. One command, and you are done.'}`;
      const provider = await pickProvider(a.provider || 'kokoro');
      const out = mkdirp(path.resolve(a.out || 'flexit/voices'));
      const list = typeof a.voices === 'string' ? a.voices.split(',').map((v) => [v, '']) : RECOMMENDED_VOICES;
      for (const [v, label] of list) {
        const clip = await speakLine(line, { provider, voice: v, speed: a.speed ? +a.speed : 1.08, quality: a.fast ? 'fast' : 'high', pronounce: cfg.pronounce || {} }, cacheRoot());
        const f = path.join(out, `${v}.mp3`);
        await ffmpeg(['-y', '-i', clip.file, '-c:a', 'libmp3lame', '-q:a', '3', f]);
        console.log(`${c.bold(v.padEnd(12))} ${(VOICE_GRADES[v] || '').padEnd(3)} ${label.padEnd(34)} ${c.dim(path.relative(process.cwd(), f))}`);
      }
      log.ok(`Listen, then set "voice" in flexit.config.json (or answer the brief). Grades are Kokoro's own.`);
      return 0;
    }
    case 'music': {
      const { plan } = await import('./render.js');
      const { renderMusic } = await import('./audio/music.js');
      const { writeWav } = await import('./audio/wav.js');
      const P = await plan(findTimeline(a._[1]), common);
      const tl = P.tl;
      const drop = tl.scenes.find((s) => s.drop) || tl.scenes[1];
      const m = renderMusic({ duration: tl.duration, bpm: a.bpm ? +a.bpm : tl.audio.music.bpm, mood: a.mood || tl.audio.music.mood, key: a.key || tl.audio.music.key, seed: a.seed ? +a.seed : tl.audio.music.seed, dropAt: drop?.start || 0, outroAt: tl.scenes[tl.scenes.length - 1].start });
      const f = path.join(P.outDir, 'music.wav');
      writeWav(f, m.bus);
      log.ok(`${path.relative(process.cwd(), f)} ${c.dim(`${m.key}, ${tl.audio.music.bpm} bpm, ${tl.duration.toFixed(1)}s`)}`);
      return 0;
    }
    case 'term': {
      if (a._[1] !== 'record' || !a['--']?.length) throw new FlexitError('Usage: flexit term record -o demo.cast -- <command ...>');
      const { recordTerminal } = await import('./capture.js');
      const out = a.out || 'flexit/demo.cast';
      const cast = await recordTerminal(a['--'], { out, timeout: a.timeout ? +a.timeout : 60, cols: a.cols ? +a.cols : 80 });
      log.ok(`${out} ${c.dim(`(${cast.events.length} chunks, exit ${cast.exitCode}, ${(cast.events.at(-1)?.[0] || 0).toFixed(1)}s)`)}`);
      return 0;
    }
    case 'shoot': {
      if (!a._[1]) throw new FlexitError('Usage: flexit shoot <url|file.html> [-o dir] [--viewport 1440x900] [--mobile] [--full] [--steps steps.json]');
      const { shoot, readSteps } = await import('./capture.js');
      await shoot(a._[1], { out: a.out || 'flexit/shots', viewport: a.viewport || '1440x900', mobile: !!a.mobile, full: !!a.full, dark: !!a.dark, steps: readSteps(a.steps) });
      return 0;
    }
    case 'stock': {
      const stock = await import('./stock.js');
      const sub = a._[1];
      const dir = a.dir || 'flexit/stock';
      if (sub === 'search') {
        const q = a._.slice(2).join(' ');
        if (!q) throw new FlexitError('Usage: flexit stock search <query> [--photo] [--orientation landscape|portrait|square] [--provider pexels|pixabay]');
        const res = await stock.search(q, { type: a.photo ? 'photo' : 'video', provider: a.provider || stock.defaultProvider(), orientation: a.orientation, limit: a.limit ? +a.limit : 8, minDuration: a['min-duration'] ? +a['min-duration'] : 0 });
        if (stock.stockPolicy(dir) === 'never') log.warn('the brief says no stock footage for this video; searching only');
        if (a.sheet) {
          const out = typeof a.sheet === 'string' ? a.sheet : path.join(dir, `previews-${q.replace(/[^\w]+/g, '-').slice(0, 40)}.jpg`);
          mkdirp(path.dirname(out));
          await stock.contactSheet(res, out);
          log.ok(`${out} ${c.dim('(numbered previews: show these to the person and ask which, if any, to use)')}`);
        }
        if (a.json) { console.log(JSON.stringify(res, null, 2)); return 0; }
        res.forEach((r, i) => console.log(`${c.dim(String(i + 1).padStart(2))} ${c.bold(r.id.padEnd(18))} ${String(r.width + '×' + r.height).padEnd(11)} ${r.duration ? (r.duration + 's').padEnd(5) : '     '} ${c.dim(`${r.author} · ${r.page}`)}`));
        if (!res.length) log.warn('nothing found; try a broader query');
        return 0;
      }
      if (sub === 'get') { await stock.get(a._[2], { dir, as: a.as, type: a.photo ? 'photo' : 'video', approved: !!a.approved }); return 0; }
      if (sub === 'approve') { if (!a._[2]) throw new FlexitError('Usage: flexit stock approve <file...> [--approved]'); await stock.approve(a._.slice(2), { yes: !!a.approved }); return 0; }
      if (sub === 'add') { stock.add(a._[2], { dir, as: a.as, credit: a.credit }); return 0; }
      throw new FlexitError('Usage: flexit stock search|get|approve|add ...');
    }
    case 'kit': {
      const { buildKit, EXAMPLE_KIT, guide } = await import('./kit.js');
      if (a.example) { console.log(JSON.stringify(EXAMPLE_KIT, null, 2)); return 0; }
      if (a.guide) {
        const bdir = path.resolve(a._[1] || 'flexit');
        const b = exists(path.join(bdir, 'brief.json')) ? readJSON(path.join(bdir, 'brief.json')) : null;
        console.log(guide(typeof a.guide === 'string' ? a.guide.split(',') : b?.kitPlatforms));
        return 0;
      }
      const dir = path.resolve(a._[1] || (exists('flexit') ? 'flexit' : '.'));
      const { loadConfig } = await import('./timeline.js');
      const r = buildKit(dir, { config: loadConfig(dir).data });
      return r.errors ? 2 : 0;
    }
    case 'thumbnail': {
      const { thumbnail } = await import('./render.js');
      const f = await thumbnail(findTimeline(a._[1]), { text: a.text, image: a.image, frame: a.frame, out: a.o || a.out });
      log.ok(`${path.relative(process.cwd(), f) || f} ${c.dim('(1280x720, for YouTube)')}`);
      return 0;
    }
    case 'cutdown': case 'addmusic': case 'captions': {
      const R = await import('./repurpose.js');
      const v = a._[1];
      if (!v) throw new FlexitError(`Usage: flexit ${cmd} <video.mp4>`);
      if (cmd === 'cutdown') { const f = await R.cutdown(v, { to: a.to || 'vertical', mode: a.mode || 'blur', x: a.x ?? 0.5, logo: a.logo, out: a.o || a.out }); log.ok(path.relative(process.cwd(), f) || f); return 0; }
      if (cmd === 'addmusic') { const f = await R.addMusic(v, { mood: a.mood || 'chill', bpm: a.bpm, key: a.key, seed: a.seed ?? 7, out: a.o || a.out }); log.ok(path.relative(process.cwd(), f) || f); return 0; }
      const { loadConfig } = await import('./timeline.js');
      const cfg = loadConfig(path.resolve('.')).data || {};
      // a project's pronounce map, reversed, fixes names the transcriber hears as words ("Flex it" -> "FlexIt")
      const replace = Object.fromEntries(Object.entries(cfg.pronounce || {}).map(([k, v2]) => [String(v2).replace(/[.]+$/, ''), k.replace(/[.]+$/, '')]));
      const r = await R.captionVideo(v, { style: a.style || 'box', burn: a.burn !== false && !a['no-burn'], accent: cfg.colors?.accent, replace, model: a.model, language: a.language || 'en', font: a.font, out: a.o || a.out });
      log.ok(`${path.relative(process.cwd(), r.srt)}, ${path.relative(process.cwd(), r.vtt)}${r.video ? `, ${path.relative(process.cwd(), r.video)}` : ''} ${c.dim(`(${r.words} words)`)}`);
      return 0;
    }
    case 'reel': return reelCommand(a);
    case 'status': {
      const { projectStatus, printStatus } = await import('./status.js');
      const st = projectStatus(path.resolve(a._[1] || '.'));
      if (a.json) console.log(JSON.stringify(st, null, 2)); else printStatus(st);
      return 0;
    }
    case 'mcp': {
      const M = await import('./mcp.js');
      if (a.config) { console.log(JSON.stringify(M.clientConfig(typeof a.config === 'string' ? a.config : 'claude'), null, 2)); return 0; }
      await M.serve({ root: a.root || process.cwd() });
      return 0;
    }
    case 'skill': {
      if ((a._[1] || 'install') !== 'install') throw new FlexitError('Usage: flexit skill install [--agent claude|codex] [--project]');
      const agent = a.agent || 'claude';
      const os = await import('node:os');
      const homes = { claude: path.join(os.homedir(), '.claude', 'skills'), codex: path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'skills') };
      if (!homes[agent]) throw new FlexitError(`Unknown agent "${agent}"`, 'Use claude or codex. For OpenCode and other MCP clients, run `flexit mcp --config opencode`.');
      const base = a.project ? path.resolve(agent === 'claude' ? '.claude/skills' : '.codex/skills') : homes[agent];
      const dest = path.join(base, 'flexit');
      if (exists(dest) && !a.force) throw new FlexitError(`A FlexIt skill is already installed at ${dest}`, 'Pass --force to replace it (any edits you made there are lost).');
      fs.rmSync(dest, { recursive: true, force: true });
      fs.cpSync(path.join(pkgRoot(), 'skills', 'flexit'), dest, { recursive: true });
      log.ok(`FlexIt skill installed for ${agent} in ${dest}`);
      return 0;
    }
    case 'brand': {
      const B = await import('./brands.js');
      const sub = a._[1] || 'list';
      if (sub === 'list') { B.printBrands(); return 0; }
      if (sub === 'show') { const b = B.readBrand(a._[2]); console.log(JSON.stringify(b.data, null, 2)); return 0; }
      if (sub === 'save') { const r = B.saveBrand(a._[2], path.resolve(a.dir || '.')); log.ok(`Saved brand ${c.bold(r.name)} (${r.keys.join(', ')}) ${c.dim(r.dir)}`); return 0; }
      if (sub === 'use') { const r = B.useBrand(a._[2], path.resolve(a.dir || '.')); log.ok(`Applied brand ${c.bold(r.name)} to ${path.relative(process.cwd(), r.file) || r.file}`); return 0; }
      throw new FlexitError('Usage: flexit brand save|use|list|show <name>');
    }
    default:
      throw new FlexitError(`Unknown command "${cmd}".`, 'Run `flexit help`.');
  }
}

const printIssue = (i) => (i.level === 'error' ? log.err : i.level === 'warn' ? log.warn : log.info)(`${i.scene ? `${i.scene}: ` : ''}${i.msg}${i.fix ? c.dim(` (${i.fix})`) : ''}`);
const rel = (f) => path.relative(process.cwd(), f) || f;

async function reelCommand(a) {
  const R = await import('./reel/project.js');
  const sub = a._[1] || 'list', names = a._.slice(2);
  const one = () => { if (!names[0]) throw new FlexitError(`Usage: flexit reel ${sub} <name>`, R.reelNames().length ? `Reels here: ${R.reelNames().join(', ')}` : 'Start one with `flexit reel new "<topic>"`.'); return names[0]; };
  /** The reels named, or with --all every one at the given stages. */
  const pick = (stages) => { if (names.length) return names; if (!a.all) one(); return R.reelNames().filter((n) => stages.includes(R.reelStatus(n).stage)); };
  switch (sub) {
    case 'hooks': {
      const { HOOKS, HOOK_GROUPS, GOALS, suggestHooks } = await import('./reel/hooks.js');
      if (a.goal && !GOALS[a.goal]) throw new FlexitError(`Unknown goal "${a.goal}"`, `Goals: ${Object.keys(GOALS).join(', ')}`);
      if (a.group && !HOOK_GROUPS[a.group]) throw new FlexitError(`Unknown group "${a.group}"`, `Groups: ${Object.keys(HOOK_GROUPS).join(', ')}`);
      const list = suggestHooks({ goal: a.goal, group: a.group, count: a.limit ? +a.limit : HOOKS.length, favour: (await import('./reel/results.js')).learn(R.reelNames().map((n) => R.openReel(n))).favour });
      if (a.json) { console.log(JSON.stringify(list, null, 2)); return 0; }
      for (const g of Object.keys(HOOK_GROUPS)) {
        const mine = list.filter((h) => h.group === g);
        if (!mine.length) continue;
        console.log(`\n${c.bold(HOOK_GROUPS[g])} ${c.dim(g)}`);
        for (const h of mine) console.log(`  ${c.orange(h.id.padEnd(18))} ${h.pattern}\n  ${' '.repeat(18)} ${c.dim(`"${h.example}" Needs: ${h.needs}`)}`);
      }
      return 0;
    }
    case 'new': {
      const r = R.newReel(names.join(' '), { goal: a.goal, length: a.length, name: a.name, series: a.series, audience: a.audience });
      log.ok(`${rel(r.script)} ${c.dim('(write the scenes, then `flexit reel script ' + r.name + '`)')}`);
      console.log(`\nOpenings that suit this goal:`);
      for (const h of r.hooks) console.log(`  ${c.orange(h.id.padEnd(18))} ${h.pattern}`);
      return 0;
    }
    case 'plan': {
      if (!names[0]) throw new FlexitError('Usage: flexit reel plan <topics.txt|csv|json>', 'A text file with one topic per line is enough. A CSV can add goal, audience, length, series and keywords.');
      const r = await R.planReels(names[0], { goal: a.goal, series: a.series });
      if (a.json) { console.log(JSON.stringify(r, null, 2)); return 0; }
      for (const m of r.made) console.log(`${c.bold(m.name.padEnd(36))} ${c.dim(m.goal.padEnd(8))} ${m.hooks.map((h) => c.orange(h.id)).join(', ')}`);
      if (r.skipped.length) log.info(`already here: ${r.skipped.join(', ')}`);
      log.ok(`${r.made.length} reel${r.made.length === 1 ? '' : 's'} started ${c.dim('(write each script.json, then `flexit reel board` shows them together)')}`);
      return 0;
    }
    case 'voice': {
      const V = await import('./reel/voice.js'), r = R.openReel(one());
      if (a.clear) { if (!V.clearVoice(r)) log.info(`${r.name} already uses the generated voice`); return 0; }
      if (!names[1]) {
        const gaps = V.voiceGaps(r), lines = V.linesToRead(r.data).filter((l) => !V.readVoice(r.dir) || gaps.includes(l.key));
        if (!lines.length) { log.ok(`${r.name} uses your recording for every line`); return 0; }
        console.log(`\n${c.bold('Read this out, in one recording')}\n`);
        for (const l of lines) console.log(`  ${l.vo}\n`);
        log.info('Leave a short pause between lines. If you trip, stop, breathe and say the whole line again; the last good one is used.');
        log.info(`Then: flexit reel voice ${r.name} your-recording.m4a`);
        return 0;
      }
      if (!R.approvalOf(r).ok) log.warn('this script is not approved yet; a line that changes later has to be read again');
      const out = await V.useRecording(r, names[1], { language: a.language || 'en', model: a.model });
      for (const l of out) {
        if (l.match >= V.GOOD) log.ok(`${l.key}: ${l.seconds.toFixed(1)}s${l.takes > 1 ? c.dim(` (take ${l.takes} of ${l.takes})`) : ''}${l.match < 0.9 ? c.yellow(` heard "${l.heard}"`) : ''}`);
        else if (l.kept) log.info(`${l.key}: not in this recording, keeping the earlier one`);
        else log.err(`${l.key}: ${l.heard ? `not close enough, heard "${l.heard}"` : 'not found'}. Read: "${l.vo}"`);
      }
      const bad = out.filter((l) => l.match < V.GOOD && !l.kept);
      if (bad.length) { log.info(`Record ${bad.length === 1 ? 'that line' : `those ${bad.length} lines`} again on its own and run this with the new file; the rest is kept.`); return 2; }
      log.info(`Listen to them in ${rel(path.join(r.dir, 'voice'))}, then \`flexit reel render ${r.name}\``);
      return 0;
    }
    case 'captions': {
      const Lg = await import('./reel/languages.js'), r = R.openReel(one());
      if (!a.lang) { const have = Lg.languagesOf(r); if (!have.length) throw new FlexitError(`Usage: flexit reel captions ${r.name} --lang ar`); for (const l of have) { const e = Lg.lintLanguage(r, l).filter((i) => i.level === 'error').length; console.log(`${c.bold(Lg.languageName(l).padEnd(14))} ${e ? c.yellow(`${e} to finish`) : R.languageApproval(r, l).ok ? c.green('approved') : c.yellow('waiting for your yes')}`); } return 0; }
      const f = Lg.startLanguage(r, a.lang);
      if (f.todo) { log.ok(`${rel(f.file)} ${c.dim(`(${f.todo} line${f.todo === 1 ? '' : 's'} to translate: fill in each "text")`)}`); return 0; }
      const issues = Lg.lintLanguage(r, a.lang);
      issues.forEach(printIssue);
      if (issues.some((i) => i.level === 'error')) return 2;
      log.ok(`${Lg.languageName(a.lang)}: every line is translated ${c.dim(`(next: \`flexit reel approve ${r.name}\`)`)}`);
      return 0;
    }
    case 'board': {
      const { writeBoard } = await import('./reel/board.js');
      const b = writeBoard();
      log.ok(`${rel(b.file)} ${c.dim(`(${b.reels} reel${b.reels === 1 ? '' : 's'}${b.waiting ? `, ${b.waiting} waiting for your yes` : ''}; open it in a browser)`)}`);
      return 0;
    }
    case 'results': {
      const Rs = await import('./reel/results.js'), { verdictText } = await import('./reel/board.js');
      if (typeof a.from === 'string') {
        const r = Rs.importResults(a.from, (n) => R.openReel(n));
        r.skipped.forEach((x) => log.warn(x));
        log.ok(`${r.done.length} row${r.done.length === 1 ? '' : 's'} read`);
        if (!r.done.length) return 2;
      } else if (names[0] && Rs.METRICS.some((m) => a[m] != null)) {
        const row = Rs.recordResult(R.openReel(names[0]), { views: a.views, reach: a.reach, likes: a.likes, comments: a.comments, saves: a.saves, shares: a.shares, follows: a.follows, clicks: a.clicks, watch: a.watch }, { cut: a.only || 'main', platform: a.platform || 'instagram' });
        log.ok(`${names[0]} (${row.cut}, ${row.platform}): ${Rs.METRICS.filter((m) => row[m] != null).map((m) => `${row[m]} ${m}`).join(', ')}`);
      }
      const all = (names.length ? names : R.reelNames()).map((n) => R.openReel(n)), rows = all.flatMap((r) => Rs.readResults(r).map((p) => ({ reel: r.name, goal: r.data.goal, ...p }))), L = Rs.learn(R.reelNames().map((n) => R.openReel(n)));
      const tests = all.flatMap((r) => Rs.compareCuts(r).map((v) => ({ reel: r.name, ...v })));
      if (a.json) { console.log(JSON.stringify({ posts: rows, tests, hooks: L.groups }, null, 2)); return 0; }
      if (!rows.length) { log.info('No numbers yet. Add some: `flexit reel results <name> --views 2400 --saves 61`'); return 0; }
      for (const r of rows) { const m = Rs.GOAL_METRIC[r.goal]; console.log(`${c.bold(r.reel.padEnd(34))} ${r.cut.padEnd(6)} ${r.platform.padEnd(10)} ${String(r.views).padStart(8)} views ${c.dim(r[m] != null ? `${r[m]} ${m}, ${((100 * r[m]) / r.views).toFixed(2)}%` : `no ${m} recorded`)}`); }
      for (const t of tests) log.info(`${t.reel} on ${t.platform}: ${verdictText(t)}`);
      for (const g of L.groups) console.log(`  ${g.label}: ${g.enough ? `${g.lift.toFixed(1)}x the usual rate over ${g.reels} reels` : c.dim(`${g.reels} reel${g.reels === 1 ? '' : 's'} so far, too few to say`)}`);
      return 0;
    }
    case 'script': {
      const S = await import('./reel/script.js');
      const r = R.openReel(one()), issues = S.lintScript(r.data);
      fs.writeFileSync(path.join(r.dir, 'script.md'), S.scriptMarkdown(r.data, issues));
      if (a.json) { console.log(JSON.stringify({ seconds: +S.estimateSeconds(r.data).toFixed(1), issues }, null, 2)); return issues.some((i) => i.level === 'error') ? 2 : 0; }
      issues.forEach(printIssue);
      const errors = issues.filter((i) => i.level === 'error').length;
      log[errors ? 'err' : 'ok'](`${rel(path.join(r.dir, 'script.md'))} ${c.dim(`about ${S.estimateSeconds(r.data).toFixed(0)}s, ${errors} to fix, ${issues.length - errors} to consider`)}`);
      return errors ? 2 : 0;
    }
    case 'approve': {
      one();
      let ok = true;
      for (const n of names) ok = (await R.approveReel(n, { yes: !!a.approved })) && ok;
      return ok ? 0 : 1;
    }
    case 'tasks': {
      if (a.json) setQuiet(true);
      const t = await R.sceneTasks(one(), { scene: a.scene });
      if (a.json) { console.log(JSON.stringify(t, null, 2)); return 0; }
      console.log(`\n${c.bold(t.topic)} ${c.dim(`${t.seconds.toFixed(1)}s, ${t.look.style} style`)}`);
      for (const s of t.scenes) {
        console.log(`\n${s.done ? c.green('✓') : c.yellow('·')} ${c.bold(s.scene)} ${c.dim(`${s.position}, ${s.seconds.toFixed(2)}s → ${s.write}`)}\n  says  ${s.vo}\n  show  ${s.show || c.dim('(not said in the script)')}`);
        console.log(`  words ${c.dim(s.words.map(([w, x]) => `${w} ${x.toFixed(2)}`).join('  '))}`);
      }
      return 0;
    }
    case 'check': {
      const n = one(), r = a.scene ? await R.checkScene(n, a.scene) : await R.checkReel(n, { cut: a.only });
      r.report.issues.filter((i) => i.level !== 'info').forEach((i) => printIssue({ ...i, scene: null, msg: `${i.code}${i.format ? ` [${i.format}]` : ''}: ${i.msg}` }));
      if (r.missing?.length) log.info(`plain text stands in for: ${r.missing.join(', ')}`);
      if (r.designed === false) log.info('this scene has no file yet; plain text stands in');
      log[r.report.errors ? 'err' : 'ok'](`${r.report.errors} errors, ${r.report.warnings} warnings, ${r.seconds.toFixed(1)}s. Look at ${r.sheets.map(rel).join(', ')}`);
      return r.report.errors ? 2 : 0;
    }
    case 'render': {
      const list = pick(['render', 'checks']);
      if (!list.length) { log.ok('Nothing is waiting to render. `flexit reel list` shows what each reel needs.'); return 0; }
      const out = await R.renderBatch(list, { draft: !!a.draft, only: a.only, workers: a.workers ? +a.workers : undefined });
      console.log('');
      for (const r of out) console.log(r.failed ? `${c.red('✗')} ${r.name.padEnd(28)} ${r.failed}` : `${r.errors ? c.red('✗') : c.green('✓')} ${r.name.padEnd(28)} ${r.seconds.toFixed(1)}s video${r.versions.length > 1 || r.versions[0].id !== 'main' ? ` (${r.versions.map((v) => v.id).join(', ')})` : ''} ${c.dim(`made in ${r.took.toFixed(0)}s, ${r.errors} errors, ${r.warnings} warnings`)}`);
      return out.some((r) => r.failed || r.errors) ? 2 : 0;
    }
    case 'export': {
      const { exportReels } = await import('./reel/handoff.js');
      const list = pick(['ready', 'exported']);
      const r = exportReels(list, { start: typeof a.start === 'string' ? a.start : undefined, times: typeof a.time === 'string' ? a.time.split(',') : undefined, aiLabel: !!a['ai-label'], cut: a.only });
      for (const s of r.skipped) log.info(`skipped ${s}: primetime cannot post this video there`);
      log.ok(`${rel(r.csv)} and primetime.json ${c.dim(`(${r.posts.length} posts from ${list.length} reel${list.length === 1 ? '' : 's'})`)}`);
      log.info(`next: primetime import ${rel(r.csv)} --dry-run, then again with --approval required`);
      if (r.ai) log.info('the CSV cannot carry the AI-content label; send primetime.json through schedule_batch, or set the label in primetime');
      return 0;
    }
    case 'list': {
      const rows = R.reelNames().map((n) => R.reelStatus(n));
      if (a.json) { console.log(JSON.stringify(rows, null, 2)); return 0; }
      if (!rows.length) { log.info('No reels yet. Start one with `flexit reel new "<topic>"`.'); return 0; }
      for (const r of rows) console.log(`${c.bold(r.name.padEnd(30))} ${(r.stage === 'ready' || r.stage === 'exported' ? c.green : c.yellow)(r.stage.padEnd(10))} ${c.dim(r.next)}`);
      return 0;
    }
    default: throw new FlexitError(`Unknown "flexit reel ${sub}"`, 'Use hooks, new, plan, script, approve, voice, captions, tasks, check, render, export, list, board or results.');
  }
}

export { loadTimeline };
