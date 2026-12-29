<div align="center">

# FlexIt

**You shipped it. Now flex it.**

Turn any project, website or CLI into a launch, feature, ad or demo video with a real voiceover, an original score cut to the beat, burned-in subtitles, and every social format from one timeline: Reels, TikTok and Shorts (9:16), YouTube (16:9), feeds (4:5 and 1:1). Then get post captions written for each platform's current rules.

<img src="docs/demo.gif" alt="FlexIt's own launch video: a headline reading 'You shipped it. Nobody saw it.', a terminal running npx flexit-cli render, three feature cards, a CI snippet, and the install command" width="760">

<sub>This video was made by FlexIt, about FlexIt, with one command. <a href="docs/flexit-launch.mp4">Watch it with sound</a>. The timeline that made it is in <a href="examples/self">examples/self</a>.</sub>

</div>

## What you get from one render

| File | For |
|---|---|
| `flexit-vertical.mp4` (1080×1920, 9:16) | Reels, TikTok, Shorts, Stories, with text kept clear of each app's buttons |
| `flexit-landscape.mp4` (1920×1080, 16:9) | YouTube, X, Product Hunt, websites |
| `flexit-portrait.mp4` (1080×1350, 4:5) | Instagram, LinkedIn and Facebook feeds |
| `flexit-square.mp4` (1080×1080, 1:1) | Any feed |
| `poster-*.jpg` | Thumbnails, also baked in as frame 0 so every platform shows the right still |
| `captions.srt`, `captions.vtt` | Subtitles to upload; they are also burned in for muted autoplay |
| `readme.gif`, `readme.mp4` | A loop for your README, kept under GitHub's size limit |
| `check-report.md` | Measured quality gates: contrast, safe zones, reading time, loudness, secrets |
| `launch-kit.md`, `share-copy.txt` | Post captions for each platform with the file to upload, the cover, where the link goes, and a posting checklist |
| `credits.txt` | Every credit the video needs (voice, footage, fonts) |

## It asks first

A TikTok ad and an investor update are different videos. Before planning, FlexIt asks (or the agent asks you):

- **What it is for**: launch, new feature, paid ad, demo, investor update, hiring, event, teaser. This changes the story, the length and the ending.
- **Where it will be posted**, which picks the aspect ratios: Reels, TikTok, Shorts (9:16), YouTube and X (16:9), Instagram and LinkedIn feeds (4:5), square, GitHub README.
- **Design style**: `studio`, `minimal`, `editorial`, `kinetic`, `brutal` or `terminal`.
- **Subtitles** and their look: `box` (CapCut style), `karaoke`, `single` word, `pop`, `clean`, `loud`.
- **Post captions**: whether to write the copy for each platform too.
- Voice, audience, length, call to action, tone and music if it can't tell from the project.

`flexit brief` asks in the terminal; `flexit brief --set purpose=ad platforms=reels,tiktok style=kinetic` answers without prompts; agents ask the same questions with their question tool. Answers live in `flexit/brief.json` and set every default.

## Six design styles

| `studio` | `minimal` | `editorial` | `kinetic` | `brutal` | `terminal` |
|---|---|---|---|---|---|
| Dark, studio-lit, cards with depth | No effects, hairlines, space | Serif headlines, printed rules | Oversized type, colour-block flips, hard cuts | Thick borders, offset shadows | Mono type, phosphor glow, scanlines |

Styles use your brand colours; they change type, surfaces, motion and subtitle defaults.

## Post captions that follow each platform's current rules

`flexit kit --guide` prints what works on each platform right now, and `flexit kit` checks your copy against it. For example:

- Instagram's 5-hashtag cap.
- Threads' single topic tag.
- The link goes in the first reply on X and the first comment on LinkedIn, where links in the post cost reach.
- On Instagram and TikTok it's "link in bio".
- The search keyword goes in the first line of TikTok and Reels captions and in the first 40 characters of a Shorts title.
- No #fyp and no "like this" bait.

It even checks that your keyword is **said or shown in the first 3 seconds of the video**, because TikTok and Instagram search read speech and on-screen text. The rules were researched in December 2026, and the sources are in [platforms.md](skills/flexit/references/platforms.md).

## Reel mode: many short videos, one look

For reels that teach, argue or explain, week after week.

```bash
flexit reel new "Why people scroll past you" --goal save
flexit reel script why-people-scroll-past-you     # checks the hook, length, claims and the ask
flexit reel approve why-people-scroll-past-you    # you say yes to the words
flexit reel tasks why-people-scroll-past-you      # what each scene needs, with the time of every word
flexit reel voice why-people-scroll-past-you take.m4a   # optional: your own voice instead of a generated one
flexit reel captions why-people-scroll-past-you --lang ar   # optional: a second version with Arabic captions
flexit reel render --all                          # every reel that is waiting, with its cover
flexit reel board                                 # one page with every reel, its words and how it did
flexit reel export --all --start 2027-01-04       # hand them to primetime for scheduling
```

- **36 hook formulas**, each with what has to be true before you use it. New reels are steered away from the openings your last ones used.
- **Your words, approved.** A figure with no source blocks the script. Nothing renders until a person approves the exact lines, and changing one asks again.
- **Everything lands on the word.** The script is lined up with the audio on your machine, to within about a frame on average, so captions, cards and steps arrive as they are said.
- **One file per scene**, so several agents can design a reel at once, each checking its own scene.
- **Your own voice, in one take.** Read the script into your phone, mistakes and all. FlexIt finds each line, keeps the last good reading, cleans it and cuts the reel to it. Nothing is uploaded.
- **Two openings, one reel.** Add another first line and get a second version to test. `flexit reel results` compares them and says so when the numbers are too small to call.
- **Captions in other languages.** Arabic, Hindi, Urdu, French and more, each approved by you, with right-to-left text set properly and a subtitle file.
- **A month from one list.** `flexit reel plan topics.txt` starts every reel with its own openings, so they do not all begin the same way.
- **Scenes made for explaining**: `slam`, `strike`, `compare`, `path`, `chat`, `reveal`, `spotlight`, `checklist`, `rank`, and headlines that build word by word.
- **A cover for each reel**, sized for the feed and kept inside the profile grid's crop.
- **No dead air.** Tight pacing cuts on the voice and the half beat.

The colors, fonts, voice, captions and score mood come from `flexit.config.json`, so every reel looks like the same account. How to write and design them: [reels.md](skills/flexit/references/reels.md). Examples: [examples/reels](examples/reels).

## Why it is different

- **Voiceover that runs on your machine.** [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) is built in: free, offline, no key, using the full-quality model and its top-graded voice (`af_heart`) by default. `flexit voices` samples the best voices so you can pick by ear. ElevenLabs and OpenAI voices plug in with a key.
- **An original score for every video.** FlexIt composes the music on the same beat grid as your cuts, so every scene change lands on a beat, the drop lands on your reveal, and the music ducks under every spoken line. Nothing to license.
- **Subtitles timed to the voice.** Word-level highlighting from exact word times, merged so no caption flashes by, placed above each platform's interface.
- **One timeline, three formats.** Layouts adapt per aspect ratio. No re-running and getting a different video.
- **Shows the real thing.** `flexit term record` runs your CLI and replays its real output. `flexit shoot` screenshots your site or clicks through a flow with a moving cursor. Code scenes use your real snippets.
- **Stock footage only with your yes.** FlexIt shows numbered previews of Pexels or Pixabay clips and asks before adding any. A clip nobody approved fails the render, and credits are recorded for you. Turn stock off entirely in the brief.
- **Checks you do not have to eyeball.** Text contrast is measured against what is actually behind it. Every line is checked for reading time, overflow, collisions and platform safe zones. Frames, loudness (-14 LUFS), file sizes, and secrets or personal data in the frames are all checked too. Scenes stretch on their own when their text or voiceover needs more time.
- **Ships from CI.** A GitHub Action renders the video and attaches it to every release.
- **Works on Windows, macOS and Linux.** No symlinks, falls back to your installed Chrome or Edge, uses the OS voice if all else fails.

## Quick start

### With Claude Code (or any agent that reads skills)

```
/plugin marketplace add aijacob/flexit
/plugin install flexit@flexit
```

Then in any project: **"let's flex this"**, or `/flexit --tone cinematic`.

Other agents (Cursor, Codex, Copilot, Gemini CLI, opencode):

```
npx skills add https://github.com/aijacob/flexit --skill flexit
```

The skill asks what the video is for and where it will be posted, reads your code, records real output, writes the script and checks its length before rendering, reviews stills, renders, fixes anything the checks flag, and writes the post captions. A complete worked example ships with it.

### By hand

```bash
npx flexit-cli doctor          # checks ffmpeg, browser, voice engine
npx flexit-cli init            # writes flexit.config.json and flexit/timeline.json
npx flexit-cli preview         # stills of every scene and cut, per format
npx flexit-cli render          # the whole thing
```

Needs Node 20+ and ffmpeg (`winget install ffmpeg`, `brew install ffmpeg`, or `apt install ffmpeg`). The first voiceover downloads the Kokoro voice (~310 MB) and the word-timing model (~95 MB) once.

## A timeline

```json
{
  "title": "Tidepool",
  "tone": "app-store",
  "scenes": [
    { "type": "title", "text": "Inbox zero, *by breakfast*.", "vo": "Inbox zero, by breakfast." },
    { "type": "terminal", "heading": "One command", "command": "npx tidepool sort", "cast": "sort.cast", "drop": true,
      "vo": "Point it at your inbox and it sorts every thread by who needs you." },
    { "type": "features", "title": "Overnight, Tidepool", "items": [
        { "label": "Sorts", "detail": "every thread by who needs you" },
        { "label": "Drafts", "detail": "replies in your own voice" },
        { "label": "Waits", "detail": "for your yes before sending" } ],
      "vo": "Overnight, it sorts, drafts, and waits for your yes." },
    { "type": "outro", "text": "Tidepool", "cta": "brew install tidepool", "vo": "Tidepool. Sleep in." }
  ]
}
```

Brand colors, fonts, logo, install command and pronunciations live in `flexit.config.json`.

A few extras work on any scene:

- **Charts.** `{ "type": "chart", "kind": "line", "data": [{ "label": "Mon", "value": 12 }, ...], "highlight": "Sun", "source": "npm, week 51" }` draws the line (or bars) as the narration plays, and the highlighted point lands on the word that names it.
- **A cursor on screenshots.** `"cursor": [{ "x": 0.7, "y": 0.4, "click": true }]` on a `screen` scene glides a pointer to each spot, with a click sound and ripple.
- **Lower thirds.** `"label": { "name": "Athul Iyju Jacob", "role": "Founder" }` slides a name tag in above the subtitles.
- **A corner watermark.** `"look": { "watermark": true }` keeps your logo in a safe corner on every scene except the outro.

**Scene types:** `title`, `terminal`, `code`, `screen`, `flow`, `features`, `stat`, `chart`, `quote`, `footage`, `slam`, `strike`, `compare`, `path`, `chat`, `reveal`, `spotlight`, `checklist`, `rank`, `outro`, and `html` for anything custom. **Transitions:** `cut`, `fade`, `push`, `wipe`, `zoom`, `flash`, `rise`, `glitch`, `rgb-split`, `zoom-blur`, `light-leak`, `clock-wipe`, `pixelate`, `checkerboard`, `flip`. **Tones:** `default`, `polished`, `yc-parody`, `chaotic`, `deadpan`, `cinematic`, `app-store`, `chill`. Full reference: [skills/flexit/references/timeline.md](skills/flexit/references/timeline.md).

## Commands

| Command | What it does |
|---|---|
| `flexit init` | Starts `flexit.config.json` and `flexit/timeline.json`, then asks the brief |
| `flexit brief` | Purpose, platforms and aspect ratios, style, subtitles, post captions, voice, length (`--set k=v`, `--json`) |
| `flexit preview` | Stills of every scene and transition plus contact sheets and a vertical safe-zone overlay |
| `flexit render` | All formats, captions, README loop, credits, checks. `--draft`, `--formats`, `--no-voice`, `--no-music`, `--no-captions`, `--stems` |
| `flexit check` | The quality gates without rendering video |
| `flexit voice` | Generate the voiceover and print the resolved timing |
| `flexit voices` | Sample the best voices (`--say "your line"`) and pick one by ear |
| `flexit music` | Write the score alone to `music.wav` (`--mood`, `--bpm`, `--key`, `--seed`) |
| `flexit term record -o x.cast -- <cmd>` | Run a command and record its real output; secrets and home paths are redacted |
| `flexit shoot <url\|file>` | Screenshots; `--full`, `--mobile`, `--steps steps.json` for a click-through |
| `flexit stock search <query>` | Pexels or Pixabay clips (`--photo`, `--orientation portrait`, `--sheet` for numbered previews) |
| `flexit stock get pexels:<id>` | Shows the clip, asks, then downloads it with its credit |
| `flexit stock approve <file>` | Approve a stock file that is already in the folder |
| `flexit kit` | Check `kit.json` post captions against each platform's rules and write `launch-kit.md` |
| `flexit kit --guide` | What works on each platform now: hooks, hashtags, links, keywords |
| `flexit thumbnail --text "hook"` | A 1280×720 YouTube thumbnail in your brand, beside a screenshot with `--image` |
| `flexit brand save <name>` | Keep this project's colors, fonts, logo and voice as a brand; `flexit brand use <name>` applies it to another project |
| `flexit reel` | Reels in series: `hooks`, `new`, `script`, `approve`, `tasks`, `check`, `render`, `export`, `list`, `plan`, `voice`, `captions`, `board`, `results` |
| `flexit status` | Where the project stands (brief, timeline, assets, render, checks, post copy) and the next step |
| `flexit doctor` | What is installed, what is missing, how to fix it |

### Reuse a video you already have

| Command | What it does |
|---|---|
| `flexit cutdown talk.mp4 --to vertical` | 16:9 into 9:16, 1:1 or 4:5. `--mode blur` keeps the whole frame over a blurred copy, `crop` fills it (`--x 0.3` moves the crop), `--logo mark.png` adds a corner mark |
| `flexit captions talk.mp4 --style karaoke` | Transcribes on your machine with Whisper, writes `.srt` and `.vtt`, and burns in `box`, `clean`, `loud` or `karaoke` captions (`--no-burn` for files only) |
| `flexit addmusic talk.mp4 --mood chill` | Writes an original score under the video's own sound, ducked whenever someone speaks, mixed to -14 LUFS |

### For agents

| Command | What it does |
|---|---|
| `flexit skill install` | Installs the FlexIt skill for Claude Code (`--agent codex` for Codex, `--project` for this folder only) |
| `flexit mcp` | Runs FlexIt as an MCP server over stdio for OpenCode, Cursor, Claude Desktop and others. `flexit mcp --config opencode` prints the config to paste |

## Voice, music, sound

| Voice provider | Needs |
|---|---|
| `kokoro` (default) | Nothing. Local, free, Apache-2.0. Full-quality model, `af_heart` voice (Kokoro's only A-grade voice) by default. |
| `elevenlabs` | `ELEVENLABS_API_KEY`. Exact word timings for subtitles. |
| `openai` | `OPENAI_API_KEY`. Steer delivery with `instructions`. |
| `system` | Nothing. Windows SAPI, macOS `say`, or espeak-ng. |

Music moods: `uplifting`, `corporate`, `chill`, `cinematic`, `energetic`, `minimal`. Each has an intro, a riser into the scene you mark `"drop": true`, a one-beat stop before the outro, and a final hit that rings out exactly at the end. Bring your own track with `"music": { "file": "track.mp3", "credit": "..." }`.

Subtitle files (`captions.srt`, `captions.vtt`) are cut for reading: two lines of 42 characters at most, a second or more on screen, never longer than seven, and no line ending on a word like "the". The captions burned into the video stay short and punchy for social feeds.

Sound effects follow what happens on screen (whooshes on transitions, keys on typing, clicks on cursor clicks, pops tuned to the song's key as cards land). The mix is normalised to -14 LUFS with a -1.5 dBTP ceiling.

## GitHub Action

```yaml
on:
  release:
    types: [published]

jobs:
  video:
    runs-on: ubuntu-latest
    permissions:
      contents: write
    steps:
      - uses: actions/checkout@v4
      - uses: aijacob/flexit@v0.4.2
        with:
          timeline: flexit/timeline.json
          attach-to-release: true
```

The check report is posted to the job summary, the files are uploaded as an artifact, and the job fails if the checks find errors (set `fail-on-check-errors: false` to keep going).

## Safety

- A timeline can only point at files inside its project folder. Absolute paths, `..`, URLs and symlinks that lead outside are rejected.
- The render page runs under a strict Content Security Policy. It can load the files the timeline declared and nothing else: no other local files, no network, and no scripts except FlexIt's own. Custom `html` scenes and inline SVG logos are sanitized as well.
- `term record` redacts API keys, tokens, passwords, emails and home paths before saving.
- Checks fail the render if a key, token or password shows up in the frames or in any image you add (images are read with OCR when `tesseract` is installed). They also warn on emails, phone numbers and internal hostnames.
- Stock footage is added only after you say yes to each clip, and a render fails on any stock clip without a recorded approval. Downloads only come from Pexels, Pixabay and their CDNs over https, size-capped and checked to be video or image content.
- Footage and music must be plain media files. Playlists and ffmpeg scripts, which can point ffmpeg at other files, are refused.
- `shoot --steps` can only navigate to web pages, or to files inside the site folder you pointed it at.
- Content fetched from websites is treated as data. The skill never runs anything it downloaded.
- `flexit captions` transcribes on your machine, and voiceover word times are measured there too. The audio is never uploaded.
- A reel renders only after a person approves its exact words, and `reel export` writes files without posting anything.
- The MCP server only reaches projects inside the folder it was started in, and it has no tools that run commands, open web pages or add stock footage. Those stay with a person at a terminal.
- Brand profiles copy only images and fonts, and `brand use` copies them into the project so renders never read outside it.

See [SECURITY.md](SECURITY.md) for the threat model and how to report a vulnerability.

## Credits

Inspired by [/brag](https://github.com/latent-spaces/brag) by latent-spaces, which showed how good an agent-made launch video can be. FlexIt is a separate implementation with its own renderer, audio engine and checks.

Several ideas in this release, among them the newer transitions, charts drawn on the narration, reading-length subtitle cues, checks for stills and black gaps on the finished file, brand profiles, cut-downs and the MCP server, were inspired by [Agent Video Toolkit](https://github.com/digitalsamba/agent-video-toolkit) by Digital Samba (MIT). FlexIt's versions are its own code.

## License

Apache 2.0 © Athul Iyju Jacob

**Using FlexIt in your own project?** If you share it or something built on it, keep the [NOTICE](https://github.com/aijacob/flexit/blob/main/NOTICE) file with it, as the license asks. A visible credit is optional and always welcome:

```md
[![Made with FlexIt](https://img.shields.io/badge/made_with-FlexIt-blue)](https://github.com/aijacob/flexit)
```
