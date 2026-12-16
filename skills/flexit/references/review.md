# Reviewing stills and fixing the check report

## Reading the contact sheets

`flexit preview` writes one still per scene (at its settled moment, text fully in) and one per cut (mid-transition), for every format, plus `sheet-<format>.jpg` that tiles them, and `vertical-safezones.jpg` with the areas Reels and TikTok cover tinted red.

Look at them as a viewer scrolling past, then as an editor:

| You see | Fix |
|---|---|
| Hook doesn't read in one glance | Fewer words, or split into kicker + 4-word line |
| Text small in 9:16 or 4:5 | Fewer words per scene, or `size: 1.2` on a `title`; terminals: fewer `rows` |
| Desktop screenshot tiny in 9:16 | Shoot again with `--mobile` and give the scene a per-format image: `"image": { "landscape": "shots/desk.png", "vertical": "shots-mobile/shot.png" }` |
| Screenshot zoom lands on nothing | Set `focus` to the box of the thing that matters (0 to 1 of the image) |
| Terminal shows setup noise, not the result | Record a tighter command, or `highlight` the result line |
| Cards feel empty in 16:9 | Add `detail` to each item, or use 4 items |
| Off-brand color or font | Fix `flexit.config.json`, not the timeline |
| Blank still at a `fade` cut | Expected: fades dip through the background |
| Half of two scenes at a `push` cut | Expected: that is the transition mid-way |

## Check report errors

| Code | Meaning | Usual fix |
|---|---|---|
| `contrast` | Text fails WCAG contrast against the pixels behind it | Use `fg` text, darken a footage scrim (`dim`), or pick a different accent for that word |
| `overflow`, `off-frame` | Text wider than its box or outside the frame | Fewer words; long URLs and package names go in a `cta`, not a title |
| `safe-zone` | Text under the Reels/TikTok interface (outside 13% to 80% of the height, or under the right-side buttons) | Usually caused by long lists in 9:16: fewer items, shorter details |
| `reading-time` | A line is on screen for less time than it takes to read | Normally fixed automatically by stretching; if it remains, cut words |
| `secret` | A key or token appears in a frame | Remove it, re-record, and rotate the key if it was real |
| `frames` | The file is missing frames | Re-render that format |
| `gif-size` | README GIF over 10 MB | Shorter video, or use `readme.mp4` in the README instead |

Warnings worth acting on: `vo-repeat` (a line echoes itself once pronounced), `collision` involving a subtitle, `small-text` in 9:16, `loudness` far from -14 LUFS. Notes about Discord's 10 MB limit are informational.
