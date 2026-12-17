/* What works on each platform right now, as rules FlexIt can check.
   Researched December 2026. Platforms change often: re-check the sources before relying on a rule. */

export const RESEARCHED = '2026-12';

const SLOP_TAGS = ['#fyp', '#foryou', '#foryoupage', '#viral', '#explore', '#explorepage', '#reels', '#trending', '#tiktok', '#instagood'];

export const PLAYBOOKS = {
  x: {
    label: 'X',
    file: ['landscape', 'portrait', 'square', 'vertical'],
    limits: { text: 280 },
    hashtags: { max: 2, ideal: [0, 1] },
    link: 'reply',
    visible: 280,
    write: [
      'First line is the hook: the problem or the boldest true claim, under about 100 characters.',
      'Upload the video natively. Keep the link out of the post and put it in your first reply: link posts from non-Premium accounts got close to zero engagement in 2025.',
      'Zero or one hashtag. End with a question or a one-word reply prompt to pull replies.',
    ],
    checklist: ['Upload the video natively (not a YouTube link)', 'Set the thumbnail from the poster', 'Post the link as the first reply', 'Pin the post to your profile on launch day'],
    sources: ['https://buffer.com/resources/links-on-x/', 'https://buffer.com/library/twitter-timeline-algorithm/'],
  },
  linkedin: {
    label: 'LinkedIn',
    file: ['portrait', 'square', 'landscape'],
    limits: { text: 3000 },
    hashtags: { max: 5, ideal: [0, 3] },
    link: 'comment',
    visible: 210,
    write: [
      'The first two lines decide everything: only they show before "see more". Lead with the problem or result, not "Excited to share".',
      'Short paragraphs, one idea each. Plain words. Specific numbers only if they are real.',
      'No outbound link in the post: put it in the first comment. Links early in the post limit reach.',
      'End with a genuine question; posts with a question drew 77% more comments, and comments in the first hour carry the most weight.',
      'Three hashtags at most, or none.',
    ],
    checklist: ['Upload the 4:5 (or 1:1) video natively', 'Upload captions.srt as the subtitle file', 'Post the link as the first comment', 'Reply to every comment in the first hour'],
    sources: ['https://metricool.com/linkedin-algorithm/', 'https://blog.hootsuite.com/linkedin-algorithm/'],
  },
  instagram: {
    label: 'Instagram Reels',
    file: ['vertical', 'portrait'],
    limits: { text: 2200 },
    hashtags: { max: 5, hard: true, ideal: [3, 5] },
    link: 'bio',
    visible: 125,
    write: [
      'Instagram caps every post at 5 hashtags (since December 2025). Use 3 to 5 specific ones, no #fyp or #viral.',
      'Write the first line the way someone would search: the main keyword in plain words. Instagram search reads captions, on-screen text and speech.',
      'Only about the first 125 characters show before "more". The hook goes there.',
      'Ask for a send, not a like: "Send this to someone who..." Sends are weighted above likes.',
      'Links are not clickable in captions: say "link in bio".',
    ],
    checklist: ['Upload the 9:16 video', 'Set the cover from poster-vertical.jpg', 'Turn on auto captions or keep the burned-in subtitles', 'Consider a Trial Reel first to test with non-followers', 'Put the link in your bio'],
    sources: ['https://www.socialmediatoday.com/news/instagram-implements-new-limits-on-hashtag-use/808309/', 'https://metricool.com/instagram-reels-guide/'],
  },
  tiktok: {
    label: 'TikTok',
    file: ['vertical'],
    limits: { text: 4000 },
    hashtags: { max: 5, ideal: [1, 3] },
    link: 'bio',
    visible: 100,
    write: [
      'TikTok is a search engine: put the exact phrase people would search in the first line of the caption.',
      'Say the same keyword out loud and show it on screen in the first 3 seconds; TikTok transcribes speech.',
      'One to three specific hashtags (never more than five). Skip #fyp and #viral.',
      'Ask a question to get comments (questions drew about 26% more). Do not ask for likes.',
    ],
    checklist: ['Upload the 9:16 video with a descriptive file name', 'Pick the cover from the poster frame', 'Keep the burned-in subtitles (or turn on auto captions)', 'Put the link in your bio'],
    sources: ['https://metricool.com/tiktok-seo/', 'https://blog.hootsuite.com/tiktok-seo/'],
  },
  youtubeShorts: {
    label: 'YouTube Shorts',
    file: ['vertical'],
    limits: { title: 100, description: 5000 },
    hashtags: { max: 3, ideal: [1, 3] },
    link: 'description',
    visible: 40,
    write: [
      'Title: 20 to 40 characters, 4 to 6 words, main keyword first. The mobile feed cuts titles around 40 characters.',
      'Description: first line repeats the keyword in a sentence; add the link and 1 to 3 hashtags.',
    ],
    checklist: ['Upload the 9:16 video', 'Upload captions.srt', 'Link the related long video if you have one'],
    sources: ['https://vidiq.com/blog/post/youtube-shorts-titles/'],
  },
  youtube: {
    label: 'YouTube',
    file: ['landscape'],
    limits: { title: 100, description: 5000 },
    hashtags: { max: 3, ideal: [0, 3] },
    link: 'description',
    visible: 70,
    write: ['Title with the keyword in the first 60 characters, specific and true.', 'Description: two sentences that say what it is, then the link, then up to 3 hashtags.'],
    checklist: ['Upload the 16:9 video', 'Set the thumbnail from poster-landscape.jpg', 'Upload captions.srt'],
    sources: ['https://vidiq.com/blog/post/youtube-seo/'],
  },
  threads: {
    label: 'Threads',
    file: ['portrait', 'vertical', 'square'],
    limits: { text: 500 },
    hashtags: { max: 1, hard: true, ideal: [0, 1] },
    link: 'ok',
    visible: 500,
    write: ['Conversational, first person. Threads allows one topic tag per post; pick the community you want to reach.'],
    checklist: ['Upload the video natively', 'Add one topic tag'],
    sources: ['https://techcrunch.com/2025/03/20/threads-adds-new-features-to-highlight-topics-and-limit-replies/'],
  },
  bluesky: {
    label: 'Bluesky',
    file: ['landscape', 'square'],
    limits: { text: 300 },
    hashtags: { max: 2, ideal: [0, 1] },
    link: 'ok',
    visible: 300,
    write: ['Plain and direct. Links are fine here. Add alt text to the video.'],
    checklist: ['Upload the video natively', 'Add alt text'],
    sources: [],
  },
  facebook: {
    label: 'Facebook',
    file: ['portrait', 'square', 'vertical'],
    limits: { text: 63206 },
    hashtags: { max: 3, ideal: [0, 2] },
    link: 'comment',
    visible: 125,
    write: ['Hook in the first 125 characters. Put the link in a comment.'],
    checklist: ['Upload natively', 'Upload captions.srt'],
    sources: [],
  },
  showhn: { label: 'Show HN', file: [], limits: { title: 80, text: 2000 }, hashtags: { max: 0, ideal: [0, 0] }, link: 'ok', write: ['Title starts with "Show HN: ", says plainly what it is. Text: why you built it, how it works, what is rough. HN does not embed video.'], checklist: ['Link the repo or site, not the video'], sources: ['https://news.ycombinator.com/showhn.html'] },
  reddit: { label: 'Reddit', file: ['landscape', 'vertical'], limits: { title: 300, text: 40000 }, hashtags: { max: 0, ideal: [0, 0] }, link: 'ok', write: ['Written for that subreddit, asks for feedback, follows its self-promotion rules.'], checklist: ['Read each subreddit\'s rules first'], sources: [] },
  producthunt: { label: 'Product Hunt', file: ['landscape'], limits: { tagline: 60, description: 260 }, hashtags: { max: 0, ideal: [0, 0] }, link: 'ok', write: ['Tagline under 60 characters that says what it does.'], checklist: ['Use the 16:9 video as the gallery video'], sources: [] },
};

export const ALIASES = { reels: 'instagram', ig: 'instagram', shorts: 'youtubeShorts', 'youtube-shorts': 'youtubeShorts', twitter: 'x', hn: 'showhn', ph: 'producthunt' };

const URL_RE = /https?:\/\/\S{1,2000}|\b[\w-]{1,63}\.(?:com|dev|io|app|ai|ae|org|net|co)(?:\/\S{0,2000})?/gi;
const TAG_RE = /(^|\s)#[\p{L}\p{N}_]+/gu;

/** Normalise a kit entry (string or object) to { text, title, description, hashtags[], reply, firstComment, topic }. */
export function entry(v) {
  if (v == null) return null;
  if (typeof v === 'string') return { text: v, hashtags: [] };
  return { ...v, text: v.text ?? v.caption ?? '', hashtags: v.hashtags || [] };
}

export function fullText(e) {
  const tags = e.hashtags.map((h) => (h.startsWith('#') ? h : '#' + h));
  const inText = (e.text.match(TAG_RE) || []).map((t) => t.trim().toLowerCase());
  const extra = tags.filter((t) => !inText.includes(t.toLowerCase()));
  return [e.text.trim(), extra.join(' ')].filter(Boolean).join('\n\n');
}

/** Platform-specific checks. ctx: { keywords, firstSeconds (text spoken or shown in the first 3s) } */
export function lintPlatform(key, e, ctx = {}) {
  const pb = PLAYBOOKS[key];
  const out = [];
  if (!pb || !e) return out;
  const L = (m, level = 'warn') => out.push({ level, key, msg: `${pb.label}: ${m}` });
  const body = fullText(e);
  const len = [...body].length;
  if (pb.limits.text && len > pb.limits.text) L(`${len}/${pb.limits.text} characters`, 'error');
  for (const f of ['title', 'description', 'tagline']) if (pb.limits[f] && e[f] && [...e[f]].length > pb.limits[f]) L(`${f} is ${[...e[f]].length}/${pb.limits[f]} characters`, 'error');
  const tags = [...new Set((body.match(TAG_RE) || []).map((t) => t.trim().toLowerCase()))];
  if (pb.hashtags.max === 0 && tags.length) L('hashtags do not belong here');
  else if (tags.length > pb.hashtags.max) L(`${tags.length} hashtags; ${pb.hashtags.hard ? 'the platform allows' : 'use at most'} ${pb.hashtags.max}`, pb.hashtags.hard ? 'error' : 'warn');
  const junk = tags.filter((t) => SLOP_TAGS.includes(t));
  if (junk.length) L(`generic tags ${junk.join(' ')} do not help discovery; use specific ones`);
  const links = e.text.match(URL_RE) || [];
  if (links.length && pb.link === 'reply') L(`link in the post body; move it to "reply" (link posts get almost no reach on X)`);
  if (links.length && pb.link === 'comment') L(`link in the post body; move it to "firstComment"`);
  if (links.some((u) => /^https?:/.test(u)) && pb.link === 'bio') L('links are not clickable here; say "link in bio" instead');
  const first = (e.title || e.text).split('\n')[0];
  if (pb.visible && [...first].length > pb.visible && !e.title) L(`first line is ${[...first].length} characters; only about ${pb.visible} show before it is cut`);
  if (e.title && pb.visible && [...e.title].length > pb.visible) L(`title is ${[...e.title].length} characters; about ${pb.visible} show on mobile`);
  const kw = (ctx.keywords || [])[0];
  if (kw && ['tiktok', 'instagram', 'youtubeShorts', 'youtube'].includes(key)) {
    const head = (e.title || first).toLowerCase();
    if (!head.includes(kw.toLowerCase())) L(`put the search phrase "${kw}" in the ${e.title ? 'title' : 'first line'}`);
    if (ctx.firstSeconds != null && !ctx.firstSeconds.toLowerCase().includes(kw.toLowerCase())) L(`"${kw}" is not said or shown in the first 3 seconds of the video; search reads speech and on-screen text`);
  }
  if (key === 'tiktok' && /\b(like this|smash (the )?like|double tap|hit like)\b/i.test(body)) L('asking for likes tends to backfire; ask a question instead');
  if (key === 'linkedin' && !/\?/.test(e.text)) L('no question in the post; a genuine question at the end pulls comments', 'info');
  if (key === 'showhn' && e.title && !/^Show HN: /.test(e.title)) L('title must start with "Show HN: "', 'error');
  if (key === 'threads' && e.topic && /\s/.test(e.topic) && e.topic.length > 50) L('topic tag is too long');
  return out;
}
