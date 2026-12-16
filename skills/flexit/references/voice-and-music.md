# Voice, music and sound

## Voice providers

| `provider` | Needs | Notes |
|---|---|---|
| `kokoro` | nothing (default) | Runs locally, free, Apache-2.0 model. First run downloads ~90 MB. |
| `elevenlabs` | `ELEVENLABS_API_KEY` | Most natural. Exact word timings for subtitles. `voice` = voice id. `model` defaults to `eleven_multilingual_v2`. |
| `openai` | `OPENAI_API_KEY` | `voice` e.g. `ash`, `coral`, `alloy`; `instructions` steer delivery ("warm, confident, unhurried"). Must be disclosed as AI-generated. |
| `system` | nothing | OS voice (Windows SAPI, macOS `say`, espeak-ng). Last resort. |

`auto` picks kokoro, then ElevenLabs, then OpenAI, then system.

Kokoro voices: American female `af_heart` (warmest), `af_bella`, `af_nicole`, `af_sarah`, `af_sky`, `af_nova`; American male `am_michael` (default), `am_adam`, `am_onyx` (deep, trailers), `am_puck` (energetic), `am_eric`, `am_liam`, `am_fenrir`; British `bf_emma`, `bf_isabella`, `bm_george`, `bm_lewis`, `bm_daniel`.

`speed` 0.9 to 1.15 sounds natural. Add hard words to `pronounce` in `flexit.config.json`; subtitles keep the written form.

Every clip is trimmed, high-passed, lightly compressed and placed 0.25 s into its scene. Music ducks about 11 dB under the voice, with look-ahead so the dip lands before the first word.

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
