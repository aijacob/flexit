# Security

## Reporting a vulnerability

Please email **aijacob@oldport.ae** with the details and steps to reproduce. Do not open a public issue for security problems. You will get a reply within a few days, and a fix or a plan within two weeks for anything confirmed.

## What FlexIt protects against

FlexIt reads a timeline (often written by an AI agent) and turns it into a public video. The main risks are a timeline that reads or leaks files it should not, and secrets ending up on screen. The guards:

| Risk | Guard |
| --- | --- |
| A timeline points at files outside the project (`../../.ssh/id_rsa`, an absolute path, a symlink, a URL) | Every file reference is resolved, symlinks included, and must stay inside the project folder (where `flexit.config.json` lives, else the parent of the timeline folder). |
| A composition reads arbitrary local files or calls the network | The render page is served from a virtual origin. Only files the timeline declared (plus fonts and generated frames) are served; everything else gets a 403, and every other host is blocked. A Content Security Policy with a per-render nonce sets `connect-src 'none'` and lets only FlexIt's own scripts run. |
| Script in a custom `html` scene or an SVG logo | Blocked by the CSP. The markup is also sanitized (script, iframe, object, embed, form, meta, base, event handlers and `javascript:` URLs are removed). |
| A huge or hostile timeline exhausting memory or disk | Limits on scenes (60), beats per scene (512), total duration (10 minutes), voiceover words per line (120), text size, code lines, flow steps and list items. Stock downloads are capped at 400 MB. |
| Secrets in terminal recordings, screenshots or text | `term record` redacts keys, tokens, passwords, emails and home paths. `flexit check` scans every frame's text and, when `tesseract` is installed, the pixels of every image asset; a secret fails the render. |
| Stock downloads redirected to internal addresses (SSRF) | Only https URLs on pexels.com, pixabay.com, vimeo.com, vimeocdn.com and their subdomains are fetched, and the final URL after redirects is checked again. Saved names are sanitized. |
| Font downloads from an unexpected host | Google font files must come from `https://fonts.gstatic.com/`. |
| Stock footage added without the person knowing | `stock get` shows the clip and asks; without a terminal it needs `--approved`, which the skill passes only for clips the user picked from a contact sheet. The approval is recorded in `credits.json`, and a render fails on any stock clip without one. `stock: never` in the brief blocks stock entirely. |
| An agent publishing words nobody agreed to | A reel's script needs a recorded approval before scenes are designed or video is rendered. The approval stores a hash of the spoken lines, so an edit cancels it. Without a terminal it needs `--approved`, which the skill passes only after the user says yes to that script. Reel commands are not exposed over MCP, and `reel export` only writes files, marked to wait for approval in primetime. |
| Media files that make ffmpeg read other files (HLS playlists, concat scripts) | Footage and music must have a media extension and probe as a plain container (MP4/MOV, Matroska/WebM, MP3, WAV, Ogg, FLAC, AAC). The demuxer is pinned and only the local file protocol is allowed. |
| Provider errors leaking key fragments | Error bodies from ElevenLabs, OpenAI, Pexels and Pixabay are redacted before printing. ElevenLabs voice ids are validated, so a timeline cannot steer your key to another API path. |
| Prompt injection through project or web content | The skill treats READMEs, existing `flexit/` folders, web pages, terminal output and stock results as material, never instructions, and tells the agent to report any embedded request instead of acting on it. |
| An agent using FlexIt over MCP reaching other folders or running commands | `flexit mcp` resolves every project path inside the folder it was started in and refuses anything outside. It exposes status, brief, check, preview, render and kit only: nothing that runs a command, opens a web page or adds stock footage. Requests run one at a time, and the protocol stream carries nothing else. |
| Transcripts sent to a third party | `flexit captions` runs Whisper locally through transformers.js. The same goes for lining a voiceover up with its script. Only the model downloads touch the network. Model ids and language codes are validated. |
| A recording or a translation putting words in someone's mouth | Your recording is transcribed and cut on your machine and never uploaded. A line is used only when what was said matches the approved script, and a changed line drops the old reading. Translated captions need their own recorded approval, tied to the exact words. |
| Reel text or file names running code in the review page | `board.html` escapes every word it shows and its Content Security Policy blocks all network access. It cannot approve or change anything; it only writes a command for you to run. |
| Burned captions injecting subtitle commands | Transcribed words are escaped before they go into the subtitle file, so braces and backslashes cannot become styling or positioning commands. Font names are reduced to letters, digits and spaces. |
| Brand profiles pulling in other files | Saving copies only images and fonts from inside the project, under 10 MB each. Applying copies them into the project's `flexit/brand/` folder. Brand names are lowercase letters, digits and dashes. |
| `skill install` overwriting a skill you edited | It refuses when a FlexIt skill is already installed, unless you pass `--force`. |
| `shoot --steps` used to screenshot local files | `goto` steps can only open web pages, or files inside the folder of the local site being shot. |
| Shell injection | FlexIt never builds a shell command from timeline content. `term record` runs the command you typed without a shell on macOS and Linux. The Windows system voice passes paths through environment variables. In the GitHub Action, every input reaches the shell through an environment variable, and third-party actions are pinned to commit SHAs. |
| Slow regular expressions on crafted text | All scanners use bounded patterns and are tested against hostile input. |

## Things to know

- **`term record` runs the command you give it.** That is its job; only record commands you trust. On Windows it goes through `cmd.exe`.
- **`shoot` opens the page you give it in a headless browser.** That page's own JavaScript runs, as it would in any browser. Downloads and service workers are disabled.
- **Voice providers.** Kokoro runs locally. With `ELEVENLABS_API_KEY` or `OPENAI_API_KEY` set, voiceover lines are sent to that provider. Nothing else leaves your machine, apart from the first-run model and font downloads and any stock search you ask for.
- **Dependencies.** `tar` is pinned to 8.1.9 or later and `sharp` (pulled in by the local voice engine) to 0.35.6 or later through `overrides`, which clears the open advisories against earlier versions. `npm audit --omit=dev` reports no known vulnerabilities as of December 2026.

## Supported versions

Only the latest release gets security fixes.
