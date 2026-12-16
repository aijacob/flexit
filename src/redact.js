/** Patterns for things that must never appear in a public launch video. */
export const SECRET_PATTERNS = [
  ['AWS access key', /\b(AKIA|ASIA)[0-9A-Z]{16}\b/g],
  ['GitHub token', /\b(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})\b/g],
  ['OpenAI key', /\bsk-(?:proj-|live-)?[A-Za-z0-9_-]{20,}\b/g],
  ['Anthropic key', /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g],
  ['Slack token', /\bxox[abposr]-[A-Za-z0-9-]{10,}\b/g],
  ['Stripe key', /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}\b/g],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/g],
  ['JWT', /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g],
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/g],
  ['npm token', /\bnpm_[A-Za-z0-9]{36}\b/g],
  ['password in URL', /\b[a-z][a-z0-9+.-]*:\/\/[^\s:@/]+:[^\s@/]+@[^\s]+/gi],
  ['bearer token', /\bBearer\s+[A-Za-z0-9._~+/-]{20,}=*/g],
];

export const PII_PATTERNS = [
  ['email address', /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi],
  ['phone number', /(?<![\w.])\+?\d{1,3}[\s.-]?\(?\d{2,4}\)?[\s.-]\d{3,4}[\s.-]?\d{3,4}(?![\w.])/g],
  ['private IP', /\b(?:10\.\d{1,3}|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}\b/g],
  ['internal host', /\b[\w-]+\.(?:internal|local|corp|lan|intranet)\b/gi],
  ['home path', /(?:\/Users\/|\/home\/|C:\\Users\\)[A-Za-z0-9._-]+/g],
];

/** Find secrets and personal data. allow: list of strings that are fine (the brand's own email, url, handle). */
export function scan(text, { allow = [] } = {}) {
  const hits = [];
  const allowed = allow.filter(Boolean).map((a) => String(a).toLowerCase());
  for (const [label, re] of [...SECRET_PATTERNS, ...PII_PATTERNS]) {
    for (const m of String(text).matchAll(re)) {
      const v = m[0];
      if (allowed.some((a) => v.toLowerCase().includes(a) || a.includes(v.toLowerCase()))) continue;
      if (label === 'email address' && /@(example|test|acme)\.|noreply|@users\.noreply/i.test(v)) continue;
      hits.push({ kind: SECRET_PATTERNS.some(([l]) => l === label) ? 'secret' : 'pii', label, value: v });
    }
  }
  return hits;
}

/** Replace secrets (always) and personal data (optionally) with placeholders. */
export function redact(text, { pii = true, allow = [] } = {}) {
  let out = String(text);
  const allowed = allow.filter(Boolean).map((a) => String(a).toLowerCase());
  for (const [label, re] of SECRET_PATTERNS) out = out.replace(re, (v) => (allowed.includes(v.toLowerCase()) ? v : `[${label.replace(/ /g, '-')}]`));
  if (pii) {
    out = out.replace(PII_PATTERNS[0][1], (v) => (allowed.some((a) => v.toLowerCase().includes(a)) ? v : 'you@example.com'));
    out = out.replace(PII_PATTERNS[4][1], (v) => (v.startsWith('C:') ? 'C:\\Users\\you' : v.startsWith('/Users') ? '/Users/you' : '/home/you'));
  }
  return out;
}
