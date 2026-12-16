# Launch kit

_Platform rules researched 2026-12. Platforms change often; re-check before a big launch._

**Search keywords:** launch video, voiceover, product demo video

## Files

- **landscape**: `flexit-landscape.mp4` (cover `poster-landscape.jpg`)
- **vertical**: `flexit-vertical.mp4` (cover `poster-vertical.jpg`)
- **portrait**: `flexit-portrait.mp4` (cover `poster-portrait.jpg`)
- **square**: `flexit-square.mp4` (cover `poster-square.jpg`)
- **Subtitles**: `captions.srt` / `captions.vtt` (also burned in)
- **README**: `readme.gif` / `readme.mp4`

## Instagram Reels

Upload `flexit-vertical.mp4`, cover `poster-vertical.jpg`.

**Post**

```text
Launch video from your code, voiceover and subtitles included

FlexIt read its own repo, wrote the script, scored the music and cut this reel. Send this to someone shipping something this week. Link in bio.

#buildinpublic #indiehackers #devtools #opensource
```

Checklist:
- [ ] Upload the 9:16 video
- [ ] Set the cover from poster-vertical.jpg
- [ ] Turn on auto captions or keep the burned-in subtitles
- [ ] Consider a Trial Reel first to test with non-followers
- [ ] Put the link in your bio

## TikTok

Upload `flexit-vertical.mp4`, cover `poster-vertical.jpg`.

**Post**

```text
launch video from your code in one command. What would you run it on?

#buildinpublic #devtools
```

Checklist:
- [ ] Upload the 9:16 video with a descriptive file name
- [ ] Pick the cover from the poster frame
- [ ] Keep the burned-in subtitles (or turn on auto captions)
- [ ] Put the link in your bio

## YouTube Shorts

Upload `flexit-vertical.mp4`, cover `poster-vertical.jpg`.

**Title**

```text
Launch video from your code
```

**Description**

```text
#devtools #opensource
```

Checklist:
- [ ] Upload the 9:16 video
- [ ] Upload captions.srt
- [ ] Link the related long video if you have one

## X

Upload `flexit-landscape.mp4`, cover `poster-landscape.jpg`.

**Post**

```text
I built FlexIt: point it at a repo and get a launch video with a voiceover, an original score cut to the beat, subtitles, and every format from 9:16 to 16:9.

This video is FlexIt's own launch, made with one command.
```

**First reply**

```text
Open source: https://github.com/aijacob/flexit
```

Checklist:
- [ ] Upload the video natively (not a YouTube link)
- [ ] Set the thumbnail from the poster
- [ ] Post the link as the first reply
- [ ] Pin the post to your profile on launch day

## LinkedIn

Upload `flexit-portrait.mp4`, cover `poster-portrait.jpg`.

**Post**

```text
Most side projects launch with a screenshot and a link. Then nobody watches.

So I built FlexIt, an open-source tool that turns a project into a launch video. It reads the code, records real terminal output or screenshots, writes a voiceover with a free local voice, composes music on the same beat grid as the cuts, burns in subtitles, and renders 9:16, 16:9, 4:5 and 1:1 from one timeline.

Before it renders, it asks what the video is for and where it will be posted, and afterwards it writes the post copy for each platform.

It also checks its own work: text contrast, reading time, platform safe zones, loudness, and secrets showing up on screen.

The video above is FlexIt's own launch, made with one command. What would you point it at first?

#opensource #buildinpublic
```

**First comment**

```text
Repo: https://github.com/aijacob/flexit
```

Checklist:
- [ ] Upload the 4:5 (or 1:1) video natively
- [ ] Upload captions.srt as the subtitle file
- [ ] Post the link as the first comment
- [ ] Reply to every comment in the first hour

## Threads

Upload `flexit-portrait.mp4`, cover `poster-portrait.jpg`.

**Post**

```text
Built a tool that turns a repo into a launch video: local voiceover, music cut to the beat, subtitles, every format. This reel made itself. github.com/aijacob/flexit
```

**Topic tag:** Indie Hackers

Checklist:
- [ ] Upload the video natively
- [ ] Add one topic tag

## Bluesky

Upload `flexit-landscape.mp4`, cover `poster-landscape.jpg`.

**Post**

```text
FlexIt turns a repo into a launch video: local voiceover, an original score cut to the beat, subtitles, and every social format from one timeline. This one made itself.

https://github.com/aijacob/flexit
```

Checklist:
- [ ] Upload the video natively
- [ ] Add alt text

## Show HN

**Title**

```text
Show HN: FlexIt, launch videos from a repo with voiceover, score and subtitles
```

**Description**

```text
https://github.com/aijacob/flexit

FlexIt renders a short launch video from a JSON timeline that an agent (or you) writes after reading the project.

How it works: every frame is drawn in headless Chromium as a pure function of time, then piped to ffmpeg. The voiceover is Kokoro-82M running locally; word timings come from aligning punctuation with pauses in the audio, or from ElevenLabs alignment when you use it. The music is synthesised in plain JS on the same beat grid as the scene cuts, so cuts land on beats and the drop lands on the reveal; it ducks under the voice and the mix is normalised to -14 LUFS. One timeline renders 16:9, 9:16 and 1:1 with per-format layouts.

The part I cared most about is the checks: contrast is measured against the pixels actually behind each line of text, reading time is checked per line (scenes stretch automatically), vertical text has to stay clear of the Reels/TikTok interface, and the render fails if an API key shows up in any frame.

Rough edges: the generated music is pleasant but not a composer; Kokoro is English-first; rendering is about 15 frames per second on a laptop.

The demo video in the README was made by FlexIt about itself.
```

Checklist:
- [ ] Link the repo or site, not the video

## Reddit

Upload `flexit-landscape.mp4`, cover `poster-landscape.jpg`.

**Title**

```text
I built an open-source tool that turns a repo into a launch video (voiceover, music, subtitles, every format)
```

**Description**

```text
I kept shipping side projects with a screenshot and a link, so I built FlexIt. It reads the project, records real terminal output or screenshots, and renders a 20 to 30 second video with a local AI voiceover, original music cut to the beat, burned-in subtitles, and 16:9, 9:16 and 1:1 versions. It also writes launch copy and checks it against each platform's limits.

The demo is FlexIt's own launch video, made with one command. Feedback welcome, especially on the music and the default look.

https://github.com/aijacob/flexit
```

Checklist:
- [ ] Read each subreddit's rules first

## Product Hunt

Upload `flexit-landscape.mp4`, cover `poster-landscape.jpg`.

**Tagline**

```text
Launch videos from your code, voice and music included
```

Checklist:
- [ ] Use the 16:9 video as the gallery video

## Alt text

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
