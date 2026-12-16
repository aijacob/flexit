# Voice, music and sound

## Voice providers

| `provider` | Needs | Notes |
|---|---|---|
| `kokoro` | nothing (default) | Runs locally, free, Apache-2.0. Full-quality model by default (first run downloads ~310 MB; `"quality": "fast"` uses the ~90 MB 8-bit model, which sounds slightly metallic). |
| `elevenlabs` | `ELEVENLABS_API_KEY` | Most natural. Exact word timings for subtitles. `voice` = voice id. `model` defaults to `eleven_multilingual_v2`. |
| `openai` | `OPENAI_API_KEY` | `voice` e.g. `ash`, `coral`, `alloy`; `instructions` steer delivery ("warm, confident, unhurried"). Must be disclosed as AI-generated. |
| `system` | nothing | OS voice (Windows SAPI, macOS `say`, espeak-ng). Last resort. |

`auto` picks kokoro, then ElevenLabs, then OpenAI, then system.

Kokoro voices worth using, with Kokoro's own grades ([VOICES.md](https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md)):

| Voice | Grade | Sound |
|---|---|---|
| `af_heart` | A | Female, warm American. The default, and the best Kokoro voice |
| `af_bella` | A- | Female, bright American |
| `af_nicole` | B- | Female, soft American |
| `bf_emma` | B- | Female, British |
| `am_michael`, `am_fenrir`, `am_puck` | C+ | Male, American (neutral, deeper, energetic) |
| `bm_george` | C | Male, British |

Avoid D and F voices (`am_adam`, `am_onyx`, `am_echo`, ...); FlexIt warns when one is used. For a male lead that has to sound premium, use ElevenLabs.

Pick by ear: `flexit voices` writes a sample of each recommended voice to `flexit/voices/` (`--say "your line"` to hear your own script, `--voices af_heart,am_fenrir` to compare a few). Send the files to the user and let them choose.

`speed` 0.95 to 1.12 sounds natural; 1.08 suits launch videos. Add hard words to `pronounce` in `flexit.config.json`; subtitles keep the written form.

Every clip is resampled with SoX, trimmed, low-cut at 70 Hz, de-essed, gently levelled (2:1) and placed 0.25 s into its scene. Music ducks about 11 dB under the voice, with look-ahead so the dip lands before the first word.

## Music

FlexIt writes an original score for every video, on the same beat grid as the cuts, so every scene change lands on a beat. It is generated, so there is nothing to license or credit.

| `mood` | Feel | Default bpm |
|---|---|---|
| `uplifting` | four-on-the-floor, plucked arps, wide pads | 118 |
| `corporate` | light drums, electric piano, gentle arps | 104 to 112 |
| `chill` | swung lo-fi drums, 7th chords, vinyl | 88 |
| `cinematic` | toms, string pads, ostinato bass, impact on the drop | 96 |
| `energetic` | driving house, off-beat bass, stabs | 132 |
| `minimal` | soft pads and a tick, for deadpan | 92 |

Structure follows the timeline: a filtered intro until the scene marked `drop`, a riser into it, the full groove, a one-beat stop before the outro, then a final hit and held chord that fades exactly at the end.

`key` ("A minor", "F major") and `seed` change the progression voicing and key choice. Same seed, same track.

Your own track: `"music": { "file": "audio/track.mp3", "credit": "Song by Artist (license)" }`. It is looped or trimmed to length and faded. The credit goes into `credits.txt` and the launch kit.

## Sound effects

Generated from what happens on screen: whooshes on transitions, key taps on typing, clicks on cursor clicks, tuned pops when cards land, a tick roll for stat counters, a hit on the outro. They follow the music's key. Turn off with `"sfx": false`.

## Loudness

The final mix is normalised to -14 LUFS integrated with a -1.5 dBTP ceiling (two-pass EBU R128), which is what YouTube, Instagram, TikTok and Spotify normalise to. Change with `"lufs"`.
