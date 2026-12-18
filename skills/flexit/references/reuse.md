# Reusing a video the user already has

When the user hands over a finished video (a talk, a demo recording, last month's launch film) and wants it on another platform, you do not need a timeline. Three commands cover most requests, and each writes a new file next to the original.

## Another shape: `flexit cutdown`

```
flexit cutdown demo.mp4 --to vertical               # 9:16, the whole frame over a blurred copy
flexit cutdown demo.mp4 --to square --mode crop      # 1:1, filled, centred
flexit cutdown demo.mp4 --to vertical --mode crop --x 0.3   # follow a subject on the left third
flexit cutdown demo.mp4 --to portrait --logo mark.png      # 4:5 with a corner mark
```

Pick the mode by what is in the frame. `blur` keeps everything, so screen recordings and slides stay whole, but text in them shrinks to about half size on 9:16: add subtitles afterwards. `crop` fills the frame and suits a person talking; check that the subject stays in the crop for the whole video, and move it with `--x` if not. `fit` adds plain bars when blur looks busy. Reels and Shorts cap at 3 minutes, TikTok at 10; the command warns.

## Subtitles: `flexit captions`

```
flexit captions demo-vertical.mp4 --style box        # .srt, .vtt and a copy with captions burned in
flexit captions talk.mp4 --style karaoke             # words light up as they are said
flexit captions talk.mp4 --no-burn                   # subtitle files only, for YouTube or LinkedIn uploads
```

Whisper runs on the user's machine (the model downloads once), so nothing is uploaded. Inside a FlexIt project, the `pronounce` map in `flexit.config.json` is reversed to fix names the transcriber hears as words ("Flex it" back to "FlexIt"). Read the `.srt` before sending: names and numbers are where transcription slips.

The subtitle files follow reading rules (two lines of 42 characters at most, a second or more on screen, never longer than seven, no line ending on "the" or "of"). The burned captions are short and punchy for feeds: `box`, `clean`, `loud` or `karaoke`, placed in the band Reels and TikTok leave free on 9:16.

## Music: `flexit addmusic`

```
flexit addmusic demo.mp4 --mood chill
```

An original score for the length of the video, ducked whenever the video's own sound has speech, mixed to -14 LUFS. Moods: `uplifting`, `corporate`, `chill`, `cinematic`, `energetic`, `minimal`. No credit or licence needed: the music is generated.

## A typical "make it work for Reels" request

1. `flexit cutdown demo.mp4 --to vertical` (or `--mode crop` for a talking head)
2. `flexit captions demo-vertical.mp4 --style box`
3. `flexit addmusic demo-vertical-captions.mp4 --mood chill` if it has no music
4. Look at a frame from the start, the middle and the end before sending.
