# Post captions per platform

Run `flexit kit --guide` for the current rules FlexIt enforces (the source of truth is `src/playbooks.js`, researched December 2026). Platforms change their rules often; when you can, search for changes since then before writing.

## kit.json

```json
{
  "keywords": ["launch video generator", "product demo video"],
  "x": { "text": "Hook line.\n\nOne line of proof.", "reply": "https://github.com/you/tool" },
  "linkedin": { "text": "Problem.\n\nWhat you built.\n\nA real question?", "firstComment": "https://github.com/you/tool", "hashtags": ["#opensource"] },
  "instagram": { "text": "launch video generator that writes its own voiceover\n\nWhat happens in the reel. Send this to someone shipping this week. Link in bio.", "hashtags": ["#buildinpublic", "#indiehackers", "#devtools"] },
  "tiktok": { "text": "launch video generator for developers. Which project would you run it on?", "hashtags": ["#buildinpublic", "#devtools"] },
  "youtubeShorts": { "title": "Launch video generator in 1 command", "description": "...", "hashtags": ["#devtools"] },
  "youtube": { "title": "...", "description": "..." },
  "threads": { "text": "...", "topic": "Indie Hackers" },
  "bluesky": "...",
  "facebook": { "text": "...", "firstComment": "https://..." },
  "showhn": { "title": "Show HN: ...", "url": "https://...", "text": "..." },
  "reddit": { "title": "...", "body": "...", "subreddits": ["r/SideProject"] },
  "producthunt": { "tagline": "...", "description": "..." },
  "alt": "What a viewer sees, scene by scene."
}
```

A platform entry can be a plain string or an object. `hashtags` are appended on their own line.

## The rules, in short

| Platform | Hook / first line | Hashtags | Link | Notes |
|---|---|---|---|---|
| Instagram Reels | Keyword phrase in plain words; about 125 characters show before "more" | 3 to 5, hard cap 5 (since Dec 2025) | "Link in bio" | Ask for sends, not likes. Custom cover. Try a Trial Reel. |
| TikTok | The exact search phrase first; say and show it in the first 3 s | 1 to 3, never over 5, no #fyp | Bio | Questions pull comments; asking for likes backfires |
| YouTube Shorts | Title 20 to 40 characters, keyword first | 1 to 3 | Description | Upload captions.srt |
| YouTube | Keyword in the first 60 characters of the title | up to 3 | Description | Thumbnail from the poster |
| X | First line is the hook | 0 to 1 | First reply | Link posts from non-Premium accounts got near-zero engagement in 2025 |
| LinkedIn | The first two lines carry the post | 0 to 3 | First comment | End with a real question; reply within the first hour |
| Threads | Conversational, first person | One topic tag | Fine | |
| Bluesky | Direct | 0 to 1 | Fine | Add alt text |
| Show HN | `Show HN: ` + plain description | none | The repo or site | No video embed; honest about rough edges |
| Reddit | Written for the subreddit | none | Fine | Read the self-promotion rules |
| Product Hunt | Tagline under 60 characters | none | | 16:9 gallery video |

Everywhere: no "excited to share", "game-changer", "revolutionize", "supercharge", "seamless", rocket emoji, or em dashes. Only real numbers. Say what it does in plain words.

## Which file where

| Platform | Video | Cover |
|---|---|---|
| Reels, TikTok, Shorts, Stories | `flexit-vertical.mp4` (9:16) | `poster-vertical.jpg` |
| LinkedIn, Instagram feed, Facebook, Threads | `flexit-portrait.mp4` (4:5), else square | `poster-portrait.jpg` |
| X, YouTube, Product Hunt, website | `flexit-landscape.mp4` (16:9) | `poster-landscape.jpg` |
| GitHub README | `readme.gif` or `readme.mp4` | |

Sources: [Instagram 5-hashtag limit](https://www.socialmediatoday.com/news/instagram-implements-new-limits-on-hashtag-use/808309/), [Metricool Reels guide](https://metricool.com/instagram-reels-guide/), [Metricool TikTok SEO](https://metricool.com/tiktok-seo/), [Metricool LinkedIn algorithm](https://metricool.com/linkedin-algorithm/), [Buffer: links on X](https://buffer.com/resources/links-on-x/), [vidIQ Shorts titles](https://vidiq.com/blog/post/youtube-shorts-titles/), [TechCrunch: Threads topic tags](https://techcrunch.com/2025/03/20/threads-adds-new-features-to-highlight-topics-and-limit-replies/).
