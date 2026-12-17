export type BlockVerdict = { blocked: false } | { blocked: true; reason: string };

const STRONG_MARKERS: [RegExp, string][] = [
  [
    /cf-browser-verification|__cf_chl_|<title>\s*Just a moment\.\.\.|Attention Required! \| Cloudflare/i,
    "challenge Cloudflare",
  ],
  [/captcha-delivery\.com|ddjskey|dd_cookie_test/i, "challenge DataDome"],
  [/px-captcha|Press & Hold to confirm/i, "challenge PerimeterX"],
  [/Pardon Our Interruption|Request unsuccessful\. Incapsula/i, "page de blocage"],
];

const WEAK_MARKERS: [RegExp, string][] = [
  [/g-recaptcha|h-captcha|hcaptcha\.com|cf-turnstile/i, "captcha"],
  [/datadome|perimeterx|Access Denied|vérification de sécurité/i, "page de vérification"],
];

const BLOCKING_STATUSES = new Set([401, 403, 429, 451]);

export function detectBlock(status: number, body: string): BlockVerdict {
  if (BLOCKING_STATUSES.has(status)) return { blocked: true, reason: `HTTP ${status}` };
  const head = body.slice(0, 300_000);
  for (const [pattern, reason] of STRONG_MARKERS) {
    if (pattern.test(head)) return { blocked: true, reason };
  }
  return { blocked: false };
}

export function detectEmptyPageChallenge(body: string): BlockVerdict {
  const head = body.slice(0, 300_000);
  for (const [pattern, reason] of WEAK_MARKERS) {
    if (pattern.test(head)) return { blocked: true, reason };
  }
  return { blocked: false };
}
