# Launch kit

`flexit/kit.json`:

```json
{
  "x": "...",
  "linkedin": "...",
  "bluesky": "...",
  "threads": "...",
  "instagram": "...",
  "showhn": { "title": "Show HN: ...", "url": "https://...", "text": "..." },
  "reddit": { "title": "...", "body": "...", "subreddits": ["r/SideProject"] },
  "producthunt": { "tagline": "...", "description": "..." },
  "youtube": { "title": "...", "description": "..." },
  "alt": "What happens in the video, scene by scene, for screen readers."
}
```

All fields are optional except `x`, which also becomes `share-copy.txt`.

## Limits FlexIt enforces

| Field | Limit |
|---|---|
| X | 280, every link counts as 23 |
| Bluesky | 300 |
| Threads | 500 |
| LinkedIn | 3000 (first ~1300 show before "see more") |
| Instagram / TikTok caption | 2200 |
| Show HN title | 80, must start with `Show HN: ` |
| Reddit title | 300 |
| Product Hunt tagline | 60 |
| Product Hunt description | 260 |
| YouTube title | 100 |
| Alt text | 1000 |

## Voice of the copy

- Say what it does in plain words in the first line. No "excited to share", "introducing", "game-changer", "revolutionize", "supercharge", "seamless", rocket emoji.
- No em dashes; they read as machine-written on social.
- One link, at the end.
- Show HN: plain, technical, honest about what is rough. HN does not render video; link the repo or site.
- Reddit: written for that subreddit, asks for feedback, follows its self-promotion rules.
- LinkedIn: the problem, what you built, how to try it. Short paragraphs.
- Alt text: describe what a viewer sees, scene by scene.

## Which file where

| Platform | Video | Thumbnail |
|---|---|---|
| X, YouTube, Product Hunt | `flexit-landscape.mp4` | `poster-landscape.jpg` |
| Reels, TikTok, Shorts, Stories | `flexit-vertical.mp4` | `poster-vertical.jpg` |
| LinkedIn feed, Instagram feed | `flexit-square.mp4` | `poster-square.jpg` |
| GitHub README | `readme.gif` (or `readme.mp4` dragged into the README editor) | |

Upload `captions.srt` where the platform accepts it (YouTube, LinkedIn, X via Media Studio). Subtitles are also burned in, so feeds that autoplay muted still read.
