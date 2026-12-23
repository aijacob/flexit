# Reel mode

Use this when someone wants short videos that teach, argue or explain, more than once: "make a reel about my pricing", "ten reels for next month", "turn this blog post into reels". A single video that launches a product is the normal run in SKILL.md.

Many topics at once: `flexit reel plan topics.txt` (a topic per line, or a CSV with goal, audience, length, series and keywords) starts them all and gives each its own three openings to try, in `hook.try`.

Each reel is a folder, `flexit/reels/<name>/`. The words live in `script.json`, each scene's look in its own `scenes/<id>.json`, and FlexIt puts the timeline together. The same colors, fonts, voice and captions apply to every reel.

## The run

1. **Look, once per project.** Check `flexit.config.json` has the person's colors, fonts and logo, and add `reel` (below). A saved brand carries it to other projects.
2. **Start**: `flexit reel new "<topic>" --goal save --length 30 --series "<name>"`. It suggests openings the latest reels have not used.
3. **Script**: write `script.json`, then `flexit reel script <name>` until nothing must be fixed.
4. **Ask**: show the person the script in your reply. Only after a clear yes to those words, `flexit reel approve <name> --approved`.
5. **Scenes**: `flexit reel tasks <name>`, design every scene, `flexit reel check <name> --scene <id>` on each, and look at the sheet it names.
6. **Whole reel**: `flexit reel check <name>`, read the sheet as a sequence, fix.
7. **Render**: `flexit reel render <name>`, or `--all` for every reel that is waiting. Run it in the background.
8. **Post copy**: `kit.json` in the reel's folder, then `flexit kit flexit/reels/<name>`.
9. **Hand over**: send the videos and covers. If they use primetime, `flexit reel export --all`.

`flexit reel list` says where every reel stands and what it needs next. `flexit reel board` writes `flexit/reels/board.html`, one page with every video, script, version and result; it is the easiest way to show someone a batch and ask which ones they want. Ticking reels there only writes the approve command. The yes still has to come from them.

## The approval is theirs

FlexIt will not render a reel whose exact words nobody approved, and changing a spoken line asks again. Never pass `--approved` for a script the person has not said yes to in this conversation, and never edit `approval.json`. For a batch, show all the scripts together and approve only the ones they pick. Changing how a scene looks needs no new approval.

## Writing the script

```json
{
  "topic": "Why people scroll past you",
  "goal": "save",
  "audience": "small business owners who write their own posts",
  "length": 25,
  "keywords": ["first line", "caption hook"],
  "hook": { "formula": "not-the-reason", "options": ["two or three other openings you considered"] },
  "scenes": [
    { "id": "hook", "vo": "Your logo is not the reason people scroll past you.", "show": "One phrase at a time, filling the frame" },
    { "id": "steps", "vo": "Name the problem. Say what it costs them. Then show the way out.", "show": "Three connected steps, each lit as it is said" },
    { "id": "end", "vo": "Save this for the next time you write a post.", "show": "Name and the save prompt" }
  ]
}
```

- `goal`: `follow`, `comment`, `save`, `share`, `visit` or `book`. The last line asks for that one thing.
- `show`: what the viewer sees. It adds to the line; it does not repeat it.
- `source`: needed on any line with a figure or a "studies show". Use the person's own numbers or a source you have read. If there is none, drop the claim. Never make one up.

What makes one work:

- **One idea.** If it needs "also", it is two reels.
- **Start in the middle.** No greeting, no "in this video". The first sentence is under 12 words and names a problem, a result or a surprise. `flexit reel hooks --goal save` lists 36 shapes with what each needs to be true. Fill the shape with something specific to this person; do not copy the example.
- **Keep the promise.** Whatever the hook opens, the reel closes before the last line.
- **Write for the ear.** Short sentences, 5 to 12 words. One scene is one thought, about 2 to 5 seconds.
- **Ask what they know.** The best material is what the person says to customers every week: the question they keep getting, the mistake they keep fixing. If you have none of that, ask one question before writing.
- **About 3.4 words a second.** 25 seconds is around 75 words.

## Designing scenes

`flexit reel tasks <name>` gives each scene its exact length, the time every word is spoken, what to show, and the scenes before and after. Write the scene as a timeline scene without `id` or `vo`:

```json
{ "type": "path", "items": [ { "label": "Name the problem", "say": "Name" }, { "label": "Say the cost", "say": "Say" }, { "label": "Show the way out", "say": "show" } ] }
```

| The line does this | Scene |
|---|---|
| Lands a short, hard statement | `slam` (one phrase at a time, filling the frame) |
| Makes a point in one sentence | `title` with `"sync": true` (each word lands as it is spoken) |
| Replaces a belief or a bad habit | `strike` |
| Sets two things side by side | `compare` |
| Gives steps in order | `path` |
| Works through a list | `checklist` (ticks, or crosses with `"no": true`) |
| Counts down to the best or worst | `rank` |
| Shows what changed | `reveal`, with two real pictures |
| Points at parts of one picture | `spotlight` |
| Quotes a conversation | `chat` (made-up exchanges only as an obvious illustration, never as a real client) |
| Proves with a number | `stat` or `chart`, with `source` |
| Shows the real thing | `screen`, `flow`, `terminal`, `code`, `footage` |
| Needs a picture of its own | `html` with `data-say="word"` on the parts that land on words |
| Asks for the action | `outro` with `cta` |

- Vary the scenes. Two of the same type in a row looks like slides.
- At least one scene per reel should be a picture, not words: an `html` drawing, a real screenshot, a chart.
- Change something on screen every 2 to 3 seconds.
- `slam` and synced `title` scenes hide the captions, because their text is the caption. `"captions": true` or `false` on any scene overrides that.
- Leave the bottom fifth empty. The app covers it.

**Several scenes at once.** When you can run subagents, give each one a scene: `flexit reel tasks <name> --scene <id> --json` is its whole brief, it writes one file, and checks run side by side without touching each other. Then read the full sheet yourself: scenes built apart need one pair of eyes for rhythm and repetition.

## Testing openings

Most of a reel's result is its first line, so make the same reel with another one. Add up to four to `script.json`:

```json
"variants": [ { "id": "b", "formula": "not-the-reason", "vo": "Your price is not why the client goes quiet.", "show": "The belief struck out", "source": "" } ]
```

Only the first scene changes: design it in `scenes/<first scene>.b.json` (`flexit reel tasks` includes it). The words are approved with the script, every variant passes the same checks, and `flexit reel render` makes `cuts/b/` with its own cover. Make the openings different in kind, not in wording. Post them at least a week apart, or use Instagram's trial reels, and hand one over with `flexit reel export <name> --only b`.

## Results

Numbers go in by hand or from a CSV with `reel`, `views` and any of `version, platform, reach, likes, comments, saves, shares, follows, clicks, watch`:

```bash
flexit reel results the-quote-email --views 2400 --saves 61
flexit reel results the-quote-email --only b --views 2100 --saves 88
flexit reel results --from insights.csv
```

Record only what the person gives you. FlexIt compares openings on what the reel asked for (saves for `save`, and so on), one platform at a time, and says "too few views" or "too close to call" when that is the truth. Repeat its verdict; do not name a winner it has not. After three or more reels with the same kind of opening, `flexit reel new` and `plan` start suggesting what has worked on this account first.

## The person's own voice

A real voice beats a generated one when the person is the brand. Offer it once.

1. `flexit reel voice <name>` prints the lines to read. They record one take on a phone, pausing between lines, and repeat any line they trip on.
2. `flexit reel voice <name> take.m4a` finds every line, uses the last good reading of it, and cuts it to the script. Everything happens on this machine.
3. A line it cannot find, or that was read with other words, is listed. Record just that line and run it again; the rest is kept.

If the person changed the wording on purpose and it is better, change the script, get their yes, and run it again. Captions follow the script, so the two must match. Use only a recording the person made or has the right to use. `--clear` returns to the generated voice.

## Captions in other languages

The voice stays; the words on screen change. In the Gulf an Arabic version is often worth making.

1. `flexit reel captions <name> --lang ar` writes `captions/ar.json` with every spoken line and an empty `text`.
2. Translate each one as a caption: the meaning, no longer than the original, in the reader's everyday words. Leave names in Latin letters if that is how they are written.
3. Run the same command to check it. Then show the person the lines and get a yes, the same as for the script, and suggest a native speaker reads them when the person cannot.
4. `flexit reel approve <name> --approved`, then `flexit reel render <name>` adds `cuts/ar/` with the video and `captions.ar.srt`.

Arabic, Urdu, Persian, Hindi, Cyrillic, Greek, Vietnamese and every Latin alphabet work out of the box. For others set `"captions": { "font": { "family": "...", "src": "fonts/file.ttf" } }` in `flexit.config.json`. Text inside scenes is not translated.

## Cover

The cover says the hook in large type, inside the part Instagram's profile grid shows (`cover-grid.jpg` is that crop). Under 7 words reads best; set them in `cover.json`:

```json
{ "text": "It is not your *logo*", "image": "shots/desk.jpg" }
```

`image` is optional. A variant's cover uses its own opening words over the same image; `cover.<id>.json` overrides that. For anything else, `{ "scene": { ... } }` takes a whole timeline scene.

## Project settings

```json
"reel": {
  "style": "kinetic", "captions": "box", "tone": "default", "formats": ["vertical"],
  "length": 30, "series": "Say it better", "voice": { "voice": "af_heart" }, "music": { "mood": "corporate" }
}
```

Every reel gets its own variation of the score in that mood.

## primetime

`flexit reel export --all --start 2027-01-04 --time 09:00,19:30` writes `flexit/reels/primetime.csv` and `primetime.json`: one post per platform with its own copy, filling those times day by day. Leave out `--start` to let primetime pick the best slots. Nothing is posted. The person imports the CSV with `primetime import <file> --dry-run` and then `--approval required`, or you pass `primetime.json` to primetime's `schedule_batch` tool once they have said yes; either way each post waits for approval there. Only finished reels with no check errors and clean copy are exported. Two things to tell them: covers are set in primetime or the app by hand, and `--ai-label` marks posts as AI-made where TikTok and YouTube support it (automatic with OpenAI voices, carried only by the JSON).
