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

## Why it is different

- **Voiceover that runs on your machine.** [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) is built in: free, offline, no key, using the full-quality model and its top-graded voice (`af_heart`) by default. `flexit voices` samples the best voices so you can pick by ear. ElevenLabs and OpenAI voices plug in with a key.
- **An original score for every video.** FlexIt composes the music on the same beat grid as your cuts, so every scene change lands on a beat, the drop lands on your reveal, and the music ducks under every spoken line. Nothing to license.
- **Subtitles timed to the voice.** Word-level highlighting, merged so no caption flashes by, placed above each platform's interface.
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

Needs Node 20+ and ffmpeg (`winget install ffmpeg`, `brew install ffmpeg`, or `apt install ffmpeg`). The first voiceover downloads the ~90 MB Kokoro model once.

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

**Scene types:** `title`, `terminal`, `code`, `screen`, `flow`, `features`, `stat`, `quote`, `footage`, `outro`, and `html` for anything custom. **Transitions:** `cut`, `fade`, `push`, `wipe`, `zoom`, `flash`, `rise`. **Tones:** `default`, `polished`, `yc-parody`, `chaotic`, `deadpan`, `cinematic`, `app-store`, `chill`. Full reference: [skills/flexit/references/timeline.md](skills/flexit/references/timeline.md).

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
| `flexit doctor` | What is installed, what is missing, how to fix it |

## Voice, music, sound

| Voice provider | Needs |
|---|---|
| `kokoro` (default) | Nothing. Local, free, Apache-2.0. Full-quality model, `af_heart` voice (Kokoro's only A-grade voice) by default. |
| `elevenlabs` | `ELEVENLABS_API_KEY`. Exact word timings for subtitles. |
| `openai` | `OPENAI_API_KEY`. Steer delivery with `instructions`. |
| `system` | Nothing. Windows SAPI, macOS `say`, or espeak-ng. |

Music moods: `uplifting`, `corporate`, `chill`, `cinematic`, `energetic`, `minimal`. Each has an intro, a riser into the scene you mark `"drop": true`, a one-beat stop before the outro, and a final hit that rings out exactly at the end. Bring your own track with `"music": { "file": "track.mp3", "credit": "..." }`.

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
      - uses: aijacob/flexit@v1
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

See [SECURITY.md](SECURITY.md) for the threat model and how to report a vulnerability.

## Credits

Inspired by [/brag](https://github.com/latent-spaces/brag) by latent-spaces, which showed how good an agent-made launch video can be. FlexIt is a separate implementation with its own renderer, audio engine and checks.

Voice: [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) via [kokoro-js](https://github.com/hexgrad/kokoro). Fonts: Space Grotesk, Inter, JetBrains Mono, Instrument Serif, Bebas Neue, Archivo Black via [Fontsource](https://fontsource.org) (SIL OFL). Rendering: [Playwright](https://playwright.dev) and [FFmpeg](https://ffmpeg.org).

## License

MIT © Athul Iyju Jacob
