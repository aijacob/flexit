# timeline.json

One file describes the whole video. Every format (16:9, 9:16, 1:1) is rendered from it; layouts adapt per format.

```json
{
  "title": "Tidepool",
  "tone": "app-store",
  "formats": ["vertical", "landscape", "portrait"],
  "look": { "style": "kinetic" },
  "audio": {
    "voice": { "enabled": true, "provider": "auto", "voice": "af_heart", "speed": 1.05 },
    "music": { "mood": "corporate", "bpm": 112, "key": "D major", "seed": 7 },
    "sfx": true,
    "lufs": -14
  },
  "captions": { "enabled": true, "style": "box" },
  "poster": { "scene": "hook", "at": 0.8 },
  "scenes": [ ... ]
}
```

Brand (colors, fonts, logo, url, install, handle, pronounce) lives in `flexit.config.json` at the project root; a `brand` object in the timeline overrides it. Answers in `flexit/brief.json` fill any of `formats`, `tone`, `look.style`, `captions` and `audio.voice` the timeline leaves out.

| Formats | Size | For |
|---|---|---|
| `vertical` (9:16) | 1080×1920 | Reels, TikTok, Shorts, Stories |
| `landscape` (16:9) | 1920×1080 | YouTube, X, Product Hunt, websites |
| `portrait` (4:5) | 1080×1350 | Instagram, LinkedIn and Facebook feeds |
| `square` (1:1) | 1080×1080 | Any feed |

| `look.style` | Look |
|---|---|
| `studio` | Dark, studio-lit, cards with depth (default) |
| `minimal` | No effects, hairline borders, lots of space |
| `editorial` | Serif headlines, left aligned, printed rules |
| `kinetic` | Oversized type, text scenes flip onto a solid accent field, hard cuts |
| `brutal` | Thick borders, hard offset shadows, flat colour |
| `terminal` | Mono type, phosphor glow, scanlines |

| `captions.style` | Look |
|---|---|
| `box` | Spoken word in a solid accent box (CapCut style) |
| `karaoke` | Words light up as they are said |
| `single` | One big word at a time |
| `pop` | Dark pill, spoken word in accent |
| `clean` | White with shadow |
| `loud` | Heavy uppercase with outline |

`pacing`: `normal` (default) lets scenes breathe; `tight` follows the voice with no dead air and cuts on the half beat, for reels.

`voFile` on a scene uses a person's own recording of its `vo` line instead of a generated voice; it is cleaned, trimmed and lined up with the words. `captions.lang` with `captions.lines` (`{ "scene id": "translated line" }`) shows the captions in another language while the voice stays as it is.

`audio.voice.timing`: `exact` (default) lines the script up with the audio on this machine so captions and cards land on the word (English); `estimate` skips that model.

## Common scene fields

| Field | Meaning |
|---|---|
| `id` | unique name, used in reports |
| `type` | one of the types below |
| `beats` | length in music beats (default 4). At 118 bpm a beat is 0.51 s. `duration` in seconds also works; it snaps to the grid |
| `vo` | voiceover line for this scene. The scene stretches to fit it |
| `transition` | how this scene comes in (tone sets the default). Calm: `cut`, `fade`, `push`, `rise`, `wipe`, `zoom`. With character: `light-leak` (warm film flare), `zoom-blur`, `rgb-split`, `glitch` (with a digital stutter sound), `pixelate`, `clock-wipe`, `checkerboard` (accent tiles sweep across), `flip` (3D card turn). Use the second group once or twice per video, where the cut means something |
| `label` | a lower third: `"Name"` or `{ "name": "Athul Iyju Jacob", "role": "Founder", "at": 0.5 }`. It slides in above the subtitles and out before the scene ends |
| `watermark` | `false` hides the corner watermark on this scene |
| `captions` | `true` or `false`: show or hide the burned-in captions on this scene. `slam` and synced `title` scenes hide them, because their text is the caption |
| `chapter` | starts a YouTube chapter here, with this title (only used when the video is long enough for chapters) |
| `drop` | `true` on the reveal scene: the music drops here |
| `poster` | `true` to use this scene's settled frame as the thumbnail |
| `bg` | `"aura"`, `"grid"`, `"spot"`, `"solid"`, or `{ "footage": "stock/clip.mp4", "dim": 0.7 }` / `{ "image": "shots/hero.png", "dim": 0.6 }` |

`look.watermark`: `true` (or `{ "position": "top-right" | "top-left" | "bottom-right" | "bottom-left", "opacity": 0.85 }`) keeps the logo, or the brand name in type when there is no logo, in a safe corner on every scene but the outro.

Text fields accept light markup: `*word*` accent color, `_word_` second accent, `==word==` highlighter. `\n` forces a line break.

Any image or footage field can be per-format: `{ "landscape": "a.png", "vertical": "b.png", "square": "a.png" }`.

## Scene types

### title
Big kinetic headline.
`kicker` (small label above), `text` (required), `sub`, `align` (`center` | `left`), `size` (scale, default 1), `style` (`rise` | `fade` | `pop` | `blur`), `sync` (`true`: each word lands as the voice says it; use the spoken words as the text).

### terminal
A real command typed and its real output streamed in, scaled to fit the scene.
`heading`, `sub`, `command`, `cast` (from `flexit term record`), or `output` (raw text with ANSI colors), or `lines` (array). `highlight`: line indexes (negative counts from the end) or substrings to glow at the end. `commands`: array of `{ command, cast|output|lines, highlight }` for several in a row. `windowTitle`, `prompt` (default `$`), `typeSpeed` (chars/s, default 26), `fontSize` (in units), `rows`.
When `command` is set alongside `cast`, it replaces the recorded command line (use the public form, e.g. `npx your-tool`).

### code
A snippet in an editor window, lines appearing in order.
`heading`, `sub`, `filename`, `code` (string with `\n`), `highlight` (1-based line numbers), `fontSize`.

### screen
A screenshot in a frame with a slow camera move.
`image`, `frame` (`browser` | `phone` | `none`), `url` (browser bar text), `heading`, `sub`, `focus` `{x,y,w,h}` (0 to 1 of the image) to zoom into, `scroll` (0 to 1: pan down a tall full-page shot), `highlight` `{x,y,w,h}` to ring, `cursor` `[{ x, y, click, at }]` (0 to 1 of the image; `at` in seconds, spread evenly when left out) for a pointer that glides to each spot and clicks where `click` is true. For several screens in a row, use `flow`.

### flow
A click-through: screenshots with a cursor that moves, clicks and types.
`steps`: `[{ image, action: click|type|hover|none, target: {x,y,w,h}, text }]` (exactly what `flexit shoot --steps` writes to `flow.json`; prefix image paths with the shots folder). `frame`, `url`, `heading`, `zoom` (camera follow, default 1.18).

### features
2 to 4 cards that land one by one. If the voiceover says an item's name, its card lands on that word.
`title`, `items`: `[{ label, detail, say }]` (`say` = the word to sync to, if different from the label).

### stat
A number that counts up (or down with `from`). Real numbers only.
`value`, `from`, `prefix`, `unit`, `label`, `source`.

### chart
A line or bar chart drawn as the narration plays. One point is highlighted in the accent, with its value called out; if the voiceover names its label, the highlight lands on that word. Real data only, with its `source`.
`kind` (`line` | `bar`; bars by default up to 12 points), `data` (`[{ label, value }]` or plain numbers, 2 to 120 points), `highlight` (label or index; default the last point), `say` (word to sync the highlight to, if not the label), `prefix`, `unit`, `decimals`, `source`, `heading`, `sub`.

### quote
A real quote from a real person who said it publicly.
`quote`, `author`, `align`.

### footage
Full-bleed stock or own footage with a headline over a scrim.
`src` (video or image, or per-format object), `text`, `sub`, `textAt` (`left` | `bottom`), `dim` (scrim strength %, default 82 to 88), `from` (start offset in the clip, s), `speed`.

### slam
One phrase at a time filling the frame, cut on the voice.
`parts` (1 to 12 short phrases, in spoken order), `size` (scale).

### strike
A belief crossed out, then what is true.
`wrong`, `right`, `say` (the spoken word or phrase the new line lands on, when the line itself is not spoken).

### compare
Two sides, the first dimming as the second lands. Stacked on tall formats.
`left` and `right`: `{ "title", "items": [up to 4 short lines] }`, `heading`, `neutral` (`true`: dots instead of cross and check, and neither side dims).

### path
2 to 5 connected steps; the line runs to each one as it is said.
`items`: `[{ label, detail, say }]`, `title`.

### reveal
Two states of one thing: the first picture, wiped over by the second on the word in `say`.
```json
{ "type": "reveal", "before": "shots/old.png", "after": "shots/new.png", "beforeLabel": "Goes quiet", "afterLabel": "Gets a yes", "say": "now", "position": "50% 0%" }
```
Use two real pictures of the same shape. `fit` is `cover` or `contain`; `heading` is optional; an empty label (`""`) hides it. Never stage a "before" or present a mock-up as a client's result.

### spotlight
One picture looked at part by part. The view moves to each point as it is named and the rest dims.
```json
{ "type": "spotlight", "image": "shots/email.png", "points": [
  { "x": 0.05, "y": 0.35, "w": 0.42, "h": 0.05, "label": "No reason beside the price", "say": "price" },
  { "x": 0.05, "y": 0.58, "w": 0.22, "h": 0.05, "label": "Nothing to do next", "say": "ends" } ] }
```
Positions are fractions of the picture (0 to 1), up to 5 points. Read them off the image, then check the still. `zoom` caps how close it goes (3.2).

### checklist
2 to 6 lines, all visible from the start, each ticked as it is said. `"no": true` crosses it instead.
```json
{ "type": "checklist", "title": "Before you send", "items": ["What they get", { "label": "Three pages of terms", "no": true }, { "label": "One easy yes", "say": "yes" }] }
```

### rank
A countdown. List the items in the order they are said: the last one takes first place. `"up": true` counts 1, 2, 3 instead.
```json
{ "type": "rank", "title": "Lines to cut", "items": [{ "label": "Hope you are well" }, { "label": "Just checking in" }, { "label": "Let me know", "detail": "Know what?" }] }
```
2 to 5 items. If the order comes from data, say where in `detail` or the voiceover.

### chat
A message thread with typing dots. For illustration only: never present invented messages as a real person's.
`messages`: `[{ "from": "me" | "them", "text", "say" }]` (1 to 6), `title`.

### outro
Logo or wordmark, tagline, call to action, handle, optional QR.
`text` (wordmark if no logo), `logo` (svg/png, defaults to brand logo), `sub`, `cta` (defaults to brand install command, then url), `ctaStyle` (`solid` | `ghost`), `handle`, `qr` (`true` for the brand url, or a url).

### html
Escape hatch for custom layouts or the project's own components.
`html` (string or .html file), `css` (string or .css file), `align`. Animate any element with `data-in="rise|fade|pop|blur|left|right|scale|draw" data-at="0.4" data-dur="0.6"`; add `data-words` to animate word by word, `data-readable` to include it in reading-time and contrast checks, `data-fit="8"` to auto-fit text to a max size in units, `data-sfx="pop"` to trigger a sound, `data-say="word"` to enter on that spoken word or phrase instead of at a time (`"you#2"` for the second "you").

## Units and safe areas

Sizes are in units: 1 unit = 1% of the frame's short side (10.8 px at 1080p). FlexIt keeps all text inside each platform's safe area (vertical: between 13% and 80% of the height, clear of the right-side buttons) and above the subtitle band. `flexit check` measures this.
