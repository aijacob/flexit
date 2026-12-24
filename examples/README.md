# Examples

| Folder | Shows |
|---|---|
| [`self`](self) | FlexIt's own launch video: a real recorded terminal run, feature cards synced to the voiceover, a stat, a code snippet, all three formats. |
| [`hello`](hello) | The smallest useful timeline: three scenes, `app-store` tone, a different brand. |
| [`reels`](reels) | Three reels made with `flexit reel`: scripts, scene files, covers' words and post copy. Run `npx flexit-cli reel render --all` inside it. The third, `the-quote-email`, uses the picture scenes, a second opening and Arabic captions, with the Arabic left waiting for a native speaker's yes: render the rest with `--only main` and `--only b`, and see it all with `npx flexit-cli reel board`. |
| [`sink`](sink) | Screenshots and a click-through `flow` made with `flexit shoot --steps`, a footage scene, a custom `html` scene and a QR outro on a light theme. |

Run any of them from its folder:

```bash
cd examples/hello
npx flexit-cli preview   # stills
npx flexit-cli render    # videos, captions, GIF, checks
```
