# A worked example

FlexIt's own launch video: 30 seconds, four formats, zero errors and zero warnings in the check report. The full project is in `examples/self` in the FlexIt repo.

## The plan behind it

| | |
|---|---|
| What it is | A CLI and agent skill that turns a repo into a launch video |
| Who it is for | Developers who ship side projects and never make the video |
| Angle | You already did the hard part; the video is one command |
| Hook | The viewer's problem in six words: "You shipped it. Nobody saw it." |
| Proof | A real recorded run of `flexit render`, the three things people get, a stat that is true by construction (0 minutes in an editor), the CI snippet |
| Outro | Name, tagline, install command |

The keywords were "launch video", "voiceover" and "product demo video". The first one is spoken in the reveal about 5 seconds in, which is too late on its own, so it also sits in the kicker of the very first frame. That puts it inside the first 3 seconds where TikTok and Instagram search read it.

The outro line had to change once. "FlexIt. Now flex it." sounds like "flex it, now flex it" when spoken, so the voice says "FlexIt. Free, open source, one command away." instead.

## The timeline

```json
{
  "title": "FlexIt",
  "tone": "default",
  "formats": ["landscape", "vertical", "portrait", "square"],
  "audio": { "music": { "mood": "uplifting", "bpm": 118, "key": "F major", "seed": 7 } },
  "captions": { "enabled": true, "style": "pop" },
  "poster": { "scene": "reveal", "at": 0.85 },
  "scenes": [
    { "id": "hook", "type": "title", "beats": 4,
      "kicker": "flexit · launch videos from your code",
      "text": "You shipped it.\nNobody *saw* it.",
      "vo": "You shipped it. Nobody saw it." },
    { "id": "reveal", "type": "title", "beats": 6, "drop": true,
      "text": "One command turns your repo into a *launch video*.",
      "vo": "FlexIt turns your repo into a launch video. One command." },
    { "id": "run", "type": "terminal", "beats": 10,
      "heading": "Real output.\nNo mockups.",
      "command": "npx flexit-cli render", "cast": "render.cast", "highlight": [-1],
      "vo": "It writes the voiceover, scores the music, and renders every format." },
    { "id": "feats", "type": "features", "beats": 8, "title": "Everything a launch needs",
      "items": [
        { "label": "Voiceover", "detail": "Kokoro, free and offline" },
        { "label": "Subtitles", "detail": "Burned in, plus SRT and VTT" },
        { "label": "Every format", "say": "format", "detail": "9:16, 16:9, 4:5, 1:1 and a GIF" } ],
      "vo": "Voiceover, subtitles, every format. One timeline." },
    { "id": "editor", "type": "stat", "beats": 6, "from": 90, "value": 0, "unit": " min",
      "label": "spent in a video editor",
      "vo": "Time in a video editor? Zero." },
    { "id": "ci", "type": "code", "beats": 6, "heading": "Ship it from CI",
      "filename": ".github/workflows/release.yml",
      "code": "- uses: aijacob/flexit@v0.3.1\n  with:\n    timeline: flexit/timeline.json\n    attach-to-release: true",
      "highlight": [1],
      "vo": "Run it in CI, and every release gets a video." },
    { "id": "outro", "type": "outro", "beats": 6, "text": "FlexIt",
      "sub": "You shipped it. Now flex it.",
      "vo": "FlexIt. Free, open source, one command away." }
  ]
}
```

With `flexit.config.json` holding the brand: colors `#0C0B10` / `#F6F3EC` / accent `#FF5B1F`, fonts Space Grotesk, Inter and JetBrains Mono, voice `af_heart` at 1.08, `install: "npx flexit-cli init"`, and `pronounce: { "FlexIt": "Flex it", "CI": "C I" }`.

## What FlexIt did with it

`flexit voice` resolved it to 30.0 s: every scene stretched just enough to fit its line (the hook from 4 to 7 beats, so its six words can be read), and the features cards land on the words "Voiceover", "subtitles" and "format" as they are spoken.

## Why it works

- The first frame states the problem and carries the search phrase.
- Every claim on screen is backed by something real on screen within the next scene.
- The voice never reads the screen: the terminal shows the steps, the voice says what they add up to.
- Each scene has one job, so nothing needs to be read in a hurry.
