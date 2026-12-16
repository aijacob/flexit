<div align="center">

# FlexIt

**You shipped it. Now flex it.**

Turn any project, website or CLI into a launch video with a real voiceover, an original score cut to the beat, burned-in subtitles, and every social format from one timeline. Then get launch copy for X, LinkedIn, Show HN, Reddit and Product Hunt, checked against each platform's limits.

<img src="docs/demo.gif" alt="FlexIt's own launch video: a headline reading 'You shipped it. Nobody saw it.', a terminal running npx flexit-cli render, three feature cards, a CI snippet, and the install command" width="760">

<sub>This video was made by FlexIt, about FlexIt, with one command. <a href="docs/flexit-launch.mp4">Watch it with sound</a>. The timeline that made it is in <a href="examples/self">examples/self</a>.</sub>

</div>

## What you get from one render

| File | For |
|---|---|
| `flexit-landscape.mp4` (1920×1080) | X, YouTube, Product Hunt, LinkedIn |
| `flexit-vertical.mp4` (1080×1920) | Reels, TikTok, Shorts, Stories, with text kept clear of each app's buttons |
| `flexit-square.mp4` (1080×1080) | LinkedIn and Instagram feeds |
| `poster-*.jpg` | Thumbnails, also baked in as frame 0 so every platform shows the right still |
| `captions.srt`, `captions.vtt` | Subtitles to upload; they are also burned in for muted autoplay |
| `readme.gif`, `readme.mp4` | A loop for your README, kept under GitHub's size limit |
| `check-report.md` | Measured quality gates: contrast, safe zones, reading time, loudness, secrets |
| `launch-kit.md`, `share-copy.txt` | Copy for each platform, length-checked |
| `credits.txt` | Every credit the video needs (voice, footage, fonts) |

## Why it is different

- **Voiceover that runs on your machine.** [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) is built in: free, offline, no key. ElevenLabs and OpenAI voices plug in with a key.
- **An original score for every video.** FlexIt composes the music on the same beat grid as your cuts, so every scene change lands on a beat, the drop lands on your reveal, and the music ducks under every spoken line. Nothing to license.
- **Subtitles timed to the voice.** Word-level highlighting, merged so no caption flashes by, placed above each platform's interface.
- **One timeline, three formats.** Layouts adapt per aspect ratio. No re-running and getting a different video.
- **Shows the real thing.** `flexit term record` runs your CLI and replays its real output. `flexit shoot` screenshots your site or clicks through a flow with a moving cursor. Code scenes use your real snippets.
- **Stock footage when it helps.** Search and download Pexels or Pixabay clips from the terminal, with credits recorded for you.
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

The skill reads your code, records real output, writes the script and timeline, reviews stills, renders, fixes anything the checks flag, and writes the launch copy.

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
| `flexit init` | Starts `flexit.config.json` and `flexit/timeline.json` |
| `flexit preview` | Stills of every scene and transition plus contact sheets and a vertical safe-zone overlay |
| `flexit render` | All formats, captions, README loop, credits, checks. `--draft`, `--formats`, `--no-voice`, `--no-music`, `--no-captions`, `--stems` |
| `flexit check` | The quality gates without rendering video |
| `flexit voice` | Generate the voiceover and print the resolved timing |
| `flexit music` | Write the score alone to `music.wav` (`--mood`, `--bpm`, `--key`, `--seed`) |
| `flexit term record -o x.cast -- <cmd>` | Run a command and record its real output; secrets and home paths are redacted |
| `flexit shoot <url\|file>` | Screenshots; `--full`, `--mobile`, `--steps steps.json` for a click-through |
| `flexit stock search <query>` | Pexels or Pixabay clips (`--photo`, `--orientation portrait`) |
| `flexit stock get pexels:<id>` | Download with its credit recorded |
| `flexit kit` | Check `kit.json` copy and write `launch-kit.md` |
| `flexit doctor` | What is installed, what is missing, how to fix it |

## Voice, music, sound

| Voice provider | Needs |
|---|---|
| `kokoro` (default) | Nothing. Local, free, Apache-2.0. 28 voices. |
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

- Only files you point it at are read. The render page can load local files and nothing else: every network request from a composition is blocked.
- `term record` redacts API keys, tokens, emails and home paths before saving.
- Checks fail the render if a key or token shows up anywhere in the frames, and warn on emails, phone numbers and internal hostnames.
- Stock downloads are checked to be video or image content before they are saved.
- Content fetched from websites is treated as data. The skill never runs anything it downloaded.

## Credits

Inspired by [/brag](https://github.com/latent-spaces/brag) by latent-spaces, which showed how good an agent-made launch video can be. FlexIt is a separate implementation with its own renderer, audio engine and checks.

Voice: [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) via [kokoro-js](https://github.com/hexgrad/kokoro). Fonts: Space Grotesk, Inter, JetBrains Mono, Instrument Serif, Bebas Neue, Archivo Black via [Fontsource](https://fontsource.org) (SIL OFL). Rendering: [Playwright](https://playwright.dev) and [FFmpeg](https://ffmpeg.org).

## License

MIT © Athul Iyju Jacob
