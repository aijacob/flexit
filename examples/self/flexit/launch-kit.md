# Launch kit

## Files

- **landscape**: `flexit-landscape.mp4` (thumbnail `poster-landscape.jpg`)
- **vertical**: `flexit-vertical.mp4` (thumbnail `poster-vertical.jpg`)
- **square**: `flexit-square.mp4` (thumbnail `poster-square.jpg`)
- **Subtitles**: `captions.srt` and `captions.vtt` (upload them where the platform allows; captions are also burned in)
- **README**: `readme.gif` / `readme.mp4`

## X

_Post with the 16:9 video; vertical also works on mobile._

```text
I built FlexIt: point it at a repo and get a launch video with a voiceover, an original score cut to the beat, subtitles, and 16:9, 9:16 and 1:1 versions.

This video is FlexIt's own launch, made with one command.

https://github.com/aijacob/flexit
```

## LinkedIn

_Upload the square or 16:9 video natively, and add captions.srt._

```text
Most side projects get a screenshot and a link. Then nobody watches.

So I built FlexIt, an open-source tool that turns a project into a short launch video. It reads the code, records real terminal output or screenshots, writes a voiceover with a free local voice, composes original music on the same beat grid as the cuts, burns in subtitles, and renders 16:9, 9:16 and 1:1 from one timeline.

It also checks its own work: text contrast, reading time, platform safe zones, loudness, and secrets showing up on screen.

The video above is FlexIt's own launch, made with one command. It works as a Claude Code skill, a CLI, or a GitHub Action that attaches a video to every release.

https://github.com/aijacob/flexit
```

## Bluesky

```text
FlexIt turns a repo into a launch video: local voiceover, an original score cut to the beat, subtitles, and every social format from one timeline. This one made itself.

https://github.com/aijacob/flexit
```

## Instagram / TikTok / Shorts

_Use the 9:16 video; set the cover from poster-vertical.jpg._

```text
You shipped it. Nobody saw it.

FlexIt turns your project into a launch video with voiceover, music and subtitles in every format. Open source, link in bio.
```

## Show HN

_HN does not embed video. Link the repo or site, and keep the text plain._

```text
Show HN: FlexIt, launch videos from a repo with voiceover, score and subtitles
https://github.com/aijacob/flexit

FlexIt renders a short launch video from a JSON timeline that an agent (or you) writes after reading the project.

How it works: every frame is drawn in headless Chromium as a pure function of time, then piped to ffmpeg. The voiceover is Kokoro-82M running locally; word timings come from aligning punctuation with pauses in the audio, or from ElevenLabs alignment when you use it. The music is synthesised in plain JS on the same beat grid as the scene cuts, so cuts land on beats and the drop lands on the reveal; it ducks under the voice and the mix is normalised to -14 LUFS. One timeline renders 16:9, 9:16 and 1:1 with per-format layouts.

The part I cared most about is the checks: contrast is measured against the pixels actually behind each line of text, reading time is checked per line (scenes stretch automatically), vertical text has to stay clear of the Reels/TikTok interface, and the render fails if an API key shows up in any frame.

Rough edges: the generated music is pleasant but not a composer; Kokoro is English-first; rendering is about 15 frames per second on a laptop.

The demo video in the README was made by FlexIt about itself.
```

## Reddit

_Suggested: r/SideProject, r/opensource, r/ClaudeAI. Read each subreddit's self-promotion rules first._

```text
I built an open-source tool that turns a repo into a launch video (voiceover, music, subtitles, every format)

I kept shipping side projects with a screenshot and a link, so I built FlexIt. It reads the project, records real terminal output or screenshots, and renders a 20 to 30 second video with a local AI voiceover, original music cut to the beat, burned-in subtitles, and 16:9, 9:16 and 1:1 versions. It also writes launch copy and checks it against each platform's limits.

The demo is FlexIt's own launch video, made with one command. Feedback welcome, especially on the music and the default look.

https://github.com/aijacob/flexit
```

## Product Hunt

_Use the 16:9 video as the gallery video._

```text
Launch videos from your code, voice and music included

Point FlexIt at a repo, site or CLI. Get a launch video with voiceover, an original score cut to the beat, subtitles, and 16:9, 9:16 and 1:1 versions, plus launch copy for every platform. Open source.
```

## Alt text

_Paste this wherever the platform asks for a video description._

```text
A 30-second launch video on a dark background with orange accents. It opens on 'You shipped it. Nobody saw it.', then 'One command turns your repo into a launch video.' A terminal types npx flexit-cli render and streams real output ending in 'Done'. Three cards land one by one: Voiceover, Subtitles, Every format. A counter runs from 90 down to 0 minutes spent in a video editor. A GitHub Actions snippet appears, and it ends on the FlexIt wordmark with the command npx flexit-cli init. Subtitles follow the voiceover throughout.
```

## Credits

```text
Music: original score generated by FlexIt (uplifting, 118 bpm). Free to use, no attribution required.
Voice: Kokoro-82M text-to-speech (Apache-2.0), voice am_michael. AI-generated voice.
Type: Space Grotesk, Inter, JetBrains Mono (SIL Open Font License).
Made with FlexIt: github.com/aijacob/flexit
```
