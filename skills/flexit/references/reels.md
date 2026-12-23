# Reel mode

Use this when someone wants short videos that teach, argue or explain, more than once: "make a reel about my pricing", "ten reels for next month", "turn this blog post into reels". A single video that launches a product is the normal run in SKILL.md.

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

`flexit reel list` says where every reel stands and what it needs next.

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

## Cover

The cover says the hook in large type, inside the part Instagram's profile grid shows (`cover-grid.jpg` is that crop). Under 7 words reads best; set them in `cover.json`:

```json
{ "text": "It is not your *logo*", "image": "shots/desk.jpg" }
```

`image` is optional. For anything else, `{ "scene": { ... } }` takes a whole timeline scene.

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
