# Story recipes

Pick the recipe for the kind of project, then adjust for the brief's purpose (`briefs.md`). Beats are starting points; FlexIt stretches scenes that need longer.

## By kind of project

**CLI or developer tool**
1. `title` hook: the pain, in the developer's words ("Your README has a screenshot from 2023.")
2. `title` reveal with `drop`: what it is in one line
3. `terminal` with a recorded real run; `highlight` the line that proves it worked
4. `features` (3 cards) or a second `terminal`
5. `code`: the config, the CI step or the one-line install
6. `outro` with the install command as `cta`

**Web app or SaaS**
1. `title` or `footage` hook: the before
2. `screen` of the landing page or main view, `focus` on the headline or key UI
3. `flow` from `flexit shoot --steps`: type, click, result (the core loop in under 10 s)
4. `features` or a second `flow` for the next most important action
5. `stat` only if it is real (users, time saved measured, stars)
6. `outro` with the URL and a QR code for feeds (`"qr": true`)

**Library or API**
1. `title` hook: what was painful before
2. `code` showing the smallest real usage, `highlight` the line that does the work
3. `terminal` showing the output of running it
4. `features`: what it handles for you
5. `outro` with the install command

**Mobile app**
Shoot with `flexit shoot <url> --mobile` (or use real phone screenshots), use `frame: "phone"` in `screen` and `flow` scenes, and lead with the 9:16 format. Show the app being used, not its store page.

**Design or content tool**
Lead with the output (the thing made with it), then show the making in a `flow`, then the output again bigger. Style `editorial` or `minimal` lets the work carry the frame.

## Hooks that work (and stay true)

| Pattern | Example |
|---|---|
| The viewer's problem | "You shipped it. Nobody saw it." |
| Result first | "This README video took one command." |
| Before / after | "Before: 40 tabs. After: one dashboard." |
| A specific number | "312 emails, sorted overnight." (only if real) |
| A bold true claim | "No editor. No timeline. No export settings." |
| A question answered in the next breath | "What does your CLI look like to a stranger? This." |

Avoid: opening on the logo, "Introducing...", "In today's fast-paced world", a question you never answer, and any claim you can't show.

## Voiceover length guide

At speed 1.08, Kokoro speaks about 3 words per second. Leaving room for the visuals to breathe at each cut, a 30-second video holds about 50 to 65 spoken words in total and a 15-second ad about 25 to 30. Count before you write the timeline; `flexit voice` gives the real number.

## Ending

One action, said and shown: the install command, the URL, or "link in bio" for Reels and TikTok. Don't stack three calls to action. The last frame should read as a still, because many platforms loop it or use it as the end card.
