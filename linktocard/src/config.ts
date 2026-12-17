/**
 * Hard limits that apply to every plan. Plan-specific numbers (quota, cache
 * days, fonts) live in src/billing/plans.ts. The docs "Limits" page is built
 * from this file and plans.ts, so the published limits cannot drift from the
 * enforced ones.
 */

import { PLANS, type PlanId } from './billing/plans';

export type ImageFormat = 'png' | 'jpeg' | 'webp';
export type SizeId = 'og' | 'square' | 'portrait' | 'email';

export interface SizePreset {
  id: SizeId;
  label: string;
  width: number;
  height: number;
}

/** The only output sizes in the MVP. One image = one rendered size. */
export const SIZES: Record<SizeId, SizePreset> = {
  og: { id: 'og', label: 'Open Graph', width: 1200, height: 630 },
  square: { id: 'square', label: 'Square', width: 1080, height: 1080 },
  portrait: { id: 'portrait', label: 'Portrait', width: 1080, height: 1350 },
  /** A 600 x 200 email slot at twice the pixels (the email-banner starter is laid out for it). */
  email: { id: 'email', label: 'Email', width: 1200, height: 400 },
};

export const DEFAULT_SIZE: SizeId = 'og';
export const FORMATS: ImageFormat[] = ['png', 'jpeg', 'webp'];
export const DEFAULT_FORMAT: ImageFormat = 'png';

export const CONTENT_TYPES: Record<ImageFormat, string> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

/** File extension accepted in /v1/og/{site}/{template}.{ext} -> format. */
export const EXTENSION_TO_FORMAT: Record<string, ImageFormat> = {
  png: 'png',
  jpg: 'jpeg',
  jpeg: 'jpeg',
  webp: 'webp',
};

export const FORMAT_TO_EXTENSION: Record<ImageFormat, string> = {
  png: 'png',
  jpeg: 'jpg',
  webp: 'webp',
};

export const LIMITS = {
  /** Template source limits (bytes of UTF-8). */
  maxHtmlBytes: 32 * 1024,
  maxCssBytes: 32 * 1024,
  /** Structural limits after parsing. */
  maxNodes: 400,
  maxDepth: 32,
  /** Total visible text characters in one card after data substitution. */
  maxTextChars: 4000,
  /** Data map: number of keys, key syntax and per-value length. */
  maxDataKeys: 24,
  maxDataValueChars: 1000,
  dataKeyPattern: /^[a-z][a-z0-9_]{0,31}$/,
  /** Remote images referenced by one template render. */
  maxImagesPerRender: 4,
  maxImageBytes: 2 * 1024 * 1024,
  /** Decoded size cap for a template image (width x height), protects the 128 MB isolate. */
  maxImagePixels: 4_000_000,
  imageFetchTimeoutMs: 4000,
  imageMaxRedirects: 3,
  /** Second line of defence behind the fixed size presets. */
  maxRenderPixels: 1_500_000,
  /**
   * Shadow / blur caps, enforced on the SVG Satori produces (so CSS variables and
   * calc() cannot hide a value). One 60px-blur shadow costs ~2 s of CPU in resvg and
   * 200px crashes it, so these are hard limits, not style advice.
   */
  /**
   * Enforced on the SVG as stdDeviation <= maxBlurRadiusPx / 2. In CSS terms:
   * box-shadow and text-shadow blur up to 24px; filter: blur(), drop-shadow() and
   * backdrop-filter blur up to 12px.
   */
  maxBlurRadiusPx: 24,
  /**
   * Blur/filter effects per image. Counting rule: every text run with a text-shadow
   * is one effect (a headline containing one <b> is three runs), every box-shadow
   * layer is one, every filter/backdrop-filter is one.
   */
  maxFilterEffects: 8,
  /** Intermediate SVG size cap (bytes) before rasterising. */
  maxSvgBytes: 3 * 1024 * 1024,
  /** Wall-clock budget for one render including remote image fetches. */
  renderTimeoutMs: 10_000,
  /** JSON body cap for POST /v1/images and dashboard writes. */
  maxRequestBodyBytes: 96 * 1024,
  /** Longest signed URL (path + query) we accept. */
  maxSignedUrlChars: 4096,
  /** Per-account object caps (same on every plan; abuse limits, not features). */
  maxTemplatesPerUser: 50,
  maxSitesPerUser: 10,
  maxApiKeysPerUser: 10,
  /** Name fields. */
  maxNameChars: 80,
} as const;

/**
 * Rate limits. The numbers here are documentation + the fallback in-memory
 * limiter; the production limiter is the Cloudflare Rate Limiting binding of
 * the same name declared in wrangler.toml (keep the two in sync - checked by
 * tests/node/forbidden-deps.test.ts).
 */
export const RATE_LIMITS = {
  RL_IP: { limit: 300, periodSeconds: 60, scope: 'per IP address (IPv6: per /64 network), all /v1 endpoints (edge-cache hits are not limited)' },
  RL_KEY: { limit: 120, periodSeconds: 60, scope: 'per API key (POST /v1/images) and per site (uncached signed-URL renders)' },
  RL_AUTH: { limit: 5, periodSeconds: 60, scope: 'per IP address (IPv6: per /64 network): sign-in link requests, sign-in verification and the contact form (counted separately); also at most 20 sign-in emails per hour, and at most 5 to one address' },
  RL_PLAYGROUND: { limit: 30, periodSeconds: 60, scope: 'per IP address (IPv6: per /64 network), share card builder playground' },
  RL_PREVIEW: { limit: 60, periodSeconds: 60, scope: 'per account, dashboard live preview' },
  RL_PDF_KEY: { limit: 20, periodSeconds: 10, scope: 'per API key, POST /v1/pdf' },
  RL_PDF_FREE: { limit: 10, periodSeconds: 60, scope: 'per Free account, PDF renders (POST /v1/pdf and uncached signed PDF links)' },
  RL_TOOLS_PDF: { limit: 3, periodSeconds: 60, scope: 'per IP address (IPv6: per /64 network), free PDF tools' },
  RL_PDF_TOOLS: { limit: 30, periodSeconds: 60, scope: 'per API key, PDF toolkit (POST /v1/pdf-tools/{op})' },
  // GET /api/ai/assets (src/routes/ai.ts): the dashboard's Recent AI images, and the cover and QR tools looking for the
  // image of a paid request whose answer was lost (site/public/assets/js/ai-tools.js findMadeImage: at most 6 looks in
  // the first 40 s, then 3 a minute, and one when the page is shown again, at most one every 3 s). Owner's decision of
  // 2026-12-04. Published with the "ai" site feature only.
  RL_AI_LIST: { limit: 30, periodSeconds: 60, scope: 'per account, the list of AI images in the dashboard and the cover and QR tools' },
} as const;

export type RateLimitName = keyof typeof RATE_LIMITS;

/**
 * The free OG checker (/tools/og-checker, GET /api/tools/og-check) and its API twin
 * GET /v1/inspect. One page fetch per request, never a crawl; see src/inspect/*.
 */
export const INSPECT = {
  /** Longest URL accepted, in characters. */
  maxUrlChars: 2048,
  /** Page fetch: one budget for DNS, every redirect hop and the body. */
  pageTimeoutMs: 5000,
  /** Bytes of HTML read; the rest is not downloaded. */
  pageMaxBytes: 2 * 1024 * 1024,
  maxRedirects: 3,
  /** Image probe (HEAD then GET): its own budget and byte cap. */
  imageTimeoutMs: 5000,
  imageMaxBytes: 8 * 1024 * 1024,
  /** robots.txt: same rules, read once, informational only. */
  robotsTimeoutMs: 5000,
  robotsMaxBytes: 512 * 1024,
  /** GET /api/tools/og-check/{id}/image|favicon: what the image proxy streams at most. */
  proxyMaxBytes: 5 * 1024 * 1024,
  proxyTimeoutMs: 5000,
  /**
   * Image/favicon proxy fetches per client (IPv4 address or IPv6 /64) per clock hour. A
   * check shows at most two (browsers keep them 10 minutes), so 20 checks need 40.
   */
  proxyFetchesPerHour: 120,
  /** A result (and its image proxy URLs) lives this long. */
  cacheTtlMs: 10 * 60 * 1000,
  /** Checklist thresholds. */
  imageWarnBytes: 5 * 1024 * 1024,
  minImageSidePx: 200,
  targetAspectRatio: 1.91,
  aspectRatioTolerance: 0.03,
  maxTitleChars: 70,
  maxDescriptionChars: 200,
  slowResponseMs: 3000,
  /** Public checker: uncached checks per client (IPv4 address or IPv6 /64) per clock hour. */
  publicChecksPerHour: 20,
  /** Uncached checks per client and hour after which Turnstile is required (only when TURNSTILE_SECRET_KEY is set). */
  turnstileAfterChecks: 5,
  turnstileTimeoutMs: 3000,
  /**
   * GET /v1/inspect: uncached checks per API key per UTC day. The owner set Free; Starter
   * and Pro are our own assumption. Inspections never count as images.
   */
  dailyInspectionsByPlan: { free: 100, starter: 1000, pro: 5000 },
  userAgent: 'LinkToCardBot/1.0 (+https://linktocard.com/bot)',
} as const;

/**
 * PDF documents (POST /v1/pdf, signed GET /v1/pdf/..., the free PDF tools), rendered by
 * Cloudflare Browser Run's `pdf` quick action. Images are still rendered without a browser.
 * The pricing page, /docs/pdf and the tests read every number from here.
 */
export const PDF = {
  /** Pages per PDF. Rendered with pageRanges "1-<maxPages + 1>"; one page more is refused, not charged. */
  maxPages: 50,
  /** Quota: a PDF of up to `basePages` pages counts as `baseUnits` images ... */
  basePages: 10,
  baseUnits: 2,
  /** ... plus one image for each further started block of `extraPagesPerUnit` pages. */
  extraPagesPerUnit: 10,
  /** Customer HTML after placeholder substitution, CSS, and all inlined images together. */
  maxHtmlBytes: 1024 * 1024,
  maxCssBytes: 256 * 1024,
  maxAssetBytes: 10 * 1024 * 1024,
  /** POST /v1/pdf and POST /api/tools/pdf request bodies. */
  maxRequestBodyBytes: 1.5 * 1024 * 1024,
  /** Browser budgets (navigation and PDF printing each). */
  renderTimeoutMs: 30_000,
  /** Page margins: CSS lengths, each at most this many millimetres. */
  maxMarginMm: 60,
  /** Data for PDF templates. */
  maxDataKeys: 40,
  maxDataValueChars: 2000,
  maxItems: 200,
  maxItemFields: 16,
  maxItemValueChars: 500,
  /** Free plan and free tools: a footer line on every page, with at least this bottom margin. */
  freeMark: 'Made with Link To Card',
  freeMarkMinBottomMm: 14,
  /** Free PDF tools (no account): PDFs per client (IPv4 address or IPv6 /64) per clock hour. */
  toolPdfsPerHour: 5,
  /**
   * Free PDF tools: PDFs per client (the same IPv4 address or IPv6 /64 as toolPdfsPerHour) per UTC day, on
   * top of the hourly limit (the owner's hard daily cap of 2026-11-30, src/pdf/limits.ts).
   */
  toolPdfsPerDay: 10,
  /** Alarm threshold: browser time over the last 24 h above this sends an email at most once every budgetAlarmEveryHours (checked hourly, src/pdf/alarm.ts; PDF_DAILY_BROWSER_MS_BUDGET overrides). */
  dailyBrowserMsBudget: 20 * 60 * 1000,
  /**
   * The PDF cost alarm email goes out at most once in this many hourly checks (the owner's decision of 2026-12-04:
   * "cap at one per 6 hours instead of hourly, and keep the hourly check and the top-5 list"); at most 4 a day per
   * environment (staging and production each have their own row).
   */
  budgetAlarmEveryHours: 6,
  /** browser_usage rows are kept this long. */
  browserUsageRetentionDays: 90,
  formats: ['a4', 'letter', 'a5'] as const,
  defaultFormat: 'a4' as const,
  /** Page margin on every side when neither the request nor the template sets one. */
  defaultMarginMm: 15,
  /** A customer header or footer template (pdf.header / pdf.footer), before placeholders are filled in. */
  maxHeaderFooterBytes: 32 * 1024,
  /** Elements in the document after {{#items}} sections are expanded, and how deeply they may nest. */
  maxElements: 50_000,
  maxDepth: 64,
  /** Distinct remote images (<img src>, CSS url()) fetched and inlined for one PDF. */
  maxRemoteAssets: 30,
  /**
   * How long all of one PDF's remote images together may take to download (src/pdf/assets.ts), counted from the
   * render's reservation, for a render with an account (src/pdf/service.ts reserveAndPrint); each image also keeps its
   * own LIMITS.imageFetchTimeoutMs. The free tools, which hold no place, have no such deadline. Past it the request fails
   * with 422 image_fetch_failed (reason "timeout") before the browser runs. With the browser call's CALL_TIMEOUT_MS
   * (src/pdf/render.ts) it keeps a render's whole run inside PDF_PENDING_STALE_MS (src/lib/quota.ts), the time for
   * which its claim, its failed-render places and its place among the renders at once are presumed alive, so a render
   * still running always holds them (tests/pdf-inflight.test.ts pins the sum).
   */
  maxAssetDownloadMs: 60_000,
  /** Download name of a PDF (Content-Disposition), in characters including ".pdf". */
  maxFilenameChars: 120,
  /** Free PDF tools: PDFs per client and hour after which Turnstile is required (only when TURNSTILE_SECRET_KEY is set). */
  toolTurnstileAfterPdfs: 2,
  /**
   * Renders per UTC day, by the owner's plan, that reach the browser and fail because of the
   * document (too many pages, over maxPdfBytes, a timeout, a browser 422, an unreadable page
   * count) or need more images than are left (402 after rendering). Counted per account for
   * POST /v1/pdf and per site for signed links; Browser Run's own failures never count. Past
   * it, new renders in that scope answer 429 until the day ends; stored PDFs are still served
   * (src/pdf/guard.ts). The same on every plan since the owner's caps of 2026-11-30 (deploy 2): at
   * about 61 s of browser time for a print that cannot finish, 20 failures are about 20 browser minutes.
   */
  maxFailedRendersPerDay: { free: 20, paid: 20 },
  /**
   * The signed links of all of an account's sites together: failed renders (as above) per UTC
   * day, by the owner's plan, on top of each site's own maxFailedRendersPerDay. One site's links
   * can use at most half of it, so they never stop the owner's other sites alone; a site deleted
   * and created again starts no new count here.
   */
  maxFailedSignedRendersPerDay: { free: 40, paid: 40 },
  /**
   * PDF renders of one account that may run at the same time, by the owner's plan: POST /v1/pdf, bulk rows and the
   * signed links of all of the account's sites together (src/pdf/guard.ts, counter "pdfc:<user id>"). `free` is the
   * Free plan, also while the account holds top-up images; `paid` is Starter and Pro. A render takes its place in the
   * batch that takes its failed-render places and its browser time, before the Free render rate limit, the template
   * and the image downloads, and frees it when it ends, whatever the result (also when it stops before the browser);
   * a render cut off before it ends frees its place after PDF_PENDING_STALE_MS, not at the day's end. Past it, a new
   * render answers 429 for a few seconds; a bulk row waits in the queue. The free tools and the dashboard's Bulk
   * preview (no account) are not under it. With the browser time per day below, it bounds what one account's renders
   * can cost, Browser Run's own failures included. Owner's decision of 2026-12-01: "Ship the interim concurrency
   * limit now (3 renders at once on Free incl. top-up holders, 10 on paid)."
   */
  maxRendersInFlight: { free: 3, paid: 10 },
  /**
   * Browser time per UTC day, in ms, for POST /v1/pdf and bulk-document rows of one account together, by the owner's
   * plan; a Free account that holds top-up images has the Free value. Every render that reaches the browser uses it,
   * whatever its result (a PDF, a failure of the document, of Browser Run itself, or Browser Run busy): its measured
   * time, the larger of X-Browser-Ms-Used and the measured length of the call. A render holds CALL_TIMEOUT_MS
   * (src/pdf/render.ts, 75 s) of it while it runs, taken in the batch that takes its failed-render place, and one cut
   * off before it ends keeps those 75 s. Once less than 75 s of it is left, new PDFs of that scope answer 429 until
   * 00:00 UTC; stored PDFs, the free tools and the dashboard's Bulk preview are not affected (src/pdf/guard.ts
   * "Browser time per day"). The owner's
   * decision of 2026-12-01 ("4. Browser time: approved ... the per-account daily browser-time cap with your draft
   * limits (API/Bulk: Free 15, Starter 60, Pro 180 min; signed links: Free 15, paid 60)"). At the price the README
   * records (Browser Run on Workers Paid: 10 browser hours a month included, then $0.09 per browser hour), one
   * account's API and bulk renders cost about $0.02 per UTC day on Free, $0.09 on Starter and $0.27 on Pro at most
   * (more only by how far the renders still running at the limit go over their 75 s, a few seconds); a 24-hour window
   * across 00:00 UTC can hold up to about twice that (the end of one day's budget and the start of the next).
   */
  maxBrowserMsPerDay: { free: 15 * 60_000, starter: 60 * 60_000, pro: 180 * 60_000 },
  /**
   * The same for the signed PDF links of all of an account's sites together (one count per account, whatever the
   * number of sites, a deleted site's time included), by the owner's plan: about $0.02 per UTC day on Free and $0.09
   * on a paid plan at most (up to about twice that in a 24-hour window across 00:00 UTC). The owner's decision of
   * 2026-12-01, as above.
   */
  maxSignedBrowserMsPerDay: { free: 15 * 60_000, paid: 60 * 60_000 },
  /**
   * Automatic brake: while the free tools (the dashboard's Bulk preview included, on every plan)
   * and the PDF renders made on the Free plan while the account held no usable top-up image
   * (decided when each is made, browser_usage.plan) in the last 24 hours used more than this many
   * daily budgets of browser time (PDF_DAILY_BROWSER_MS_BUDGET or dailyBrowserMsBudget), the free
   * tools and the Free-plan renders of accounts that hold no usable top-up image answer 429. The
   * API, signed and bulk renders of paid plans, and since option B those a Free account makes
   * while it holds a usable top-up image, keep rendering, and their browser time never counts here
   * (src/pdf/guard.ts). 1 since the owner's
   * caps of 2026-11-30 (deploy 2): free use stops once it has used one daily budget (20 minutes
   * unless PDF_DAILY_BROWSER_MS_BUDGET sets another) of browser time in the last 24 hours.
   */
  freeBrakeBudgetMultiple: 1,
  /**
   * Largest PDF the browser may return. A small document can make Chrome write a very large
   * file (an image that compresses well as PNG is stored almost raw in the PDF); a PDF over this
   * is refused as a document error and never stored.
   */
  maxPdfBytes: 20 * 1024 * 1024,
  /**
   * How long a document that failed in the browser (too many pages, a browser 422 or timeout,
   * over maxPdfBytes, or a 402 after rendering) is remembered by its cache key, so the identical
   * request is answered without rendering it again.
   */
  failedRenderMemoryMs: 10 * 60 * 1000,
} as const;

export type PdfFormat = (typeof PDF.formats)[number];

/**
 * Images a PDF counts as: `baseUnits` for 1 to `basePages` pages, then one more for each
 * further started block of `extraPagesPerUnit` pages (1-10 pages = 2, 11-20 = 3, ..., 41-50 = 6).
 */
export function pdfUnits(pages: number): number {
  if (!Number.isInteger(pages) || pages < 1) throw new RangeError(`pdfUnits: pages must be a positive integer, got ${pages}`);
  if (pages <= PDF.basePages) return PDF.baseUnits;
  return PDF.baseUnits + Math.ceil((pages - PDF.basePages) / PDF.extraPagesPerUnit);
}

/** Auth lifetimes. */
export const AUTH = {
  magicLinkTtlMs: 15 * 60 * 1000,
  sessionTtlMs: 30 * 24 * 60 * 60 * 1000,
  sessionCookie: 'ltc_session',
  /** Max sign-in emails to one address per hour (anti mail-bombing). */
  maxMagicLinksPerEmailPerHour: 5,
  /**
   * Max sign-in emails one client (IPv4 address or IPv6 /64) may request per hour,
   * over all addresses together. Without it the per-minute limiter would let one
   * visitor have 300 emails an hour sent to strangers from our domain.
   */
  maxMagicLinksPerClientPerHour: 20,
} as const;

/** HTTP caching of rendered images (browser + edge). The durable cache is R2. */
export const HTTP_CACHE = {
  imageMaxAgeSeconds: 86_400,
  playgroundMaxAgeSeconds: 3_600,
} as const;

/**
 * Paths the Worker answers; everything else is a static asset. Must mirror
 * run_worker_first in wrangler.toml (checked by tests/node/forbidden-deps.test.ts).
 * A trailing slash means "everything below".
 */
export const WORKER_PATHS: readonly string[] = ['/v1/', '/api/', '/auth/', '/webhooks/', '/i/', '/playground/', '/v/', '/healthz'];

export const API_KEY_PREFIX = 'ltc_';
export const SITE_SECRET_PREFIX = 'ltcs_';

export const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The cron (wrangler.toml, every environment: "17 * * * *") runs every hour, for the PDF budget alarm
 * (src/pdf/alarm.ts). The daily jobs (the cleanup, the retry of Whop period-end cancels) run only on the run of this
 * UTC hour, 03:17 UTC as before the alarm became hourly (src/index.ts scheduled(), by the run's scheduledTime).
 */
export const DAILY_JOBS_UTC_HOUR = 3;

/*
 * Build v3 tools (owner decision 2026-11-26). Each spends the existing image units; no new Paddle
 * product. Each has its own kill switch (src/lib/features.ts): "true" turns it on.
 */

/** Bulk documents from a spreadsheet: POST /v1/batches, rendered row by row through a Queue. */
export const BATCH = {
  /** Rows one batch may hold, by plan. */
  maxRows: { free: 25, starter: 500, pro: 2000 },
  /** Queued or running batches per account at once. */
  maxActivePerAccount: 2,
  /** Rows a queue message carries; the consumer renders them one after another. */
  rowsPerMessage: 1,
  /** Queue consumer concurrency, kept well under Browser Run's 30 quick actions per second. */
  maxConsumerConcurrency: 5,
  /** Attempts for a row whose failure was the provider's or a busy browser, never the document's. */
  maxRowAttempts: 3,
  /** Largest JSON body of POST /v1/batches. */
  maxRequestBodyBytes: 4 * 1024 * 1024,
  /** Certificate verification records stay this long after they are revoked. */
  revokedRetentionDays: 90,
  /** Messages per consumer invocation (wrangler.toml max_batch_size): CPU per invocation stays well under limits.cpu_ms. */
  queueMaxBatchSize: 5,
  /** Seconds a consumer waits to fill a batch (wrangler.toml max_batch_timeout). */
  queueMaxBatchTimeoutSeconds: 2,
  /** wrangler.toml max_retries; at least maxRowAttempts, so the consumer gives up on a row before Queues deletes it. */
  queueMaxRetries: 5,
  /** Base delay of a retried row (wrangler.toml retry_delay); attempt n waits n times this. */
  retryDelaySeconds: 30,
  /** Least wall time per rendered row: maxConsumerConcurrency rows per second, under Browser Run's 30 quick actions/s. */
  minRowMs: 1000,
  /** A row claim older than this is dead: a consumer invocation lasts at most 15 minutes. */
  claimTimeoutMinutes: 15,
  /** Messages per sendBatch call (the Queues limit is 100). */
  sendBatchChunk: 100,
  /** Rows still unfinished this many days after their batch was made are failed by the daily cleanup (queue retention 4 days + margin). */
  staleAfterDays: 5,
  /** Most CSV columns the dashboard Bulk tab reads. */
  maxCsvColumns: 200,
  /**
   * ZIP downloads come in parts (GET /v1/batches/{id}/zip?part=N): the finished PDFs in row
   * order, packed greedily into parts of at most this many files (each file is one R2 read of
   * the download request) ...
   */
  zipPartMaxEntries: 500,
  /** ... and at most this many archive bytes (2 GiB; a ZIP without ZIP64 holds less than 4 GiB). */
  zipPartMaxBytes: 2 * 1024 * 1024 * 1024,
  /** Batches per page of GET /v1/batches, when the request does not say, and at most. */
  listDefaultLimit: 20,
  listMaxLimit: 100,
} as const;

/** PDF toolkit without a browser: POST /v1/pdf-tools/{op}. */
export const PDF_TOOLKIT = {
  ops: ['merge', 'split', 'stamp', 'fill', 'fields', 'from-images', 'protect'] as const,
  maxInputBytes: 20 * 1024 * 1024,
  maxFiles: 20,
  maxPages: 500,
  maxImageBytes: 10 * 1024 * 1024,
  /** One image unit per started block of this many output pages (minimum one); "fields" is free. */
  pagesPerUnit: 10,
  maxRequestBodyBytes: 28 * 1024 * 1024,
  /** Structure tokens a PDF may hold before pdf-lib parses it (src/pdftools/budget.ts): about 48 B of heap each, so about 50 MB. */
  maxStructureTokens: 1_000_000,
  /**
   * Bytes of one request's results together (every file of a split; the one file of the other
   * operations). A split copies resources its pages share (a background image, fonts) into every
   * file, so without this 20 files of an 18.9 MB input came to 377 MB, all held in memory at once
   * (security review SEC-4). The input limit plus 5 MB for the structure pdf-lib writes: merging
   * files that use object streams, or re-compressing PNGs, makes a result a little larger than its inputs.
   */
  maxOutputBytes: 25 * 1024 * 1024,
  /**
   * Nodes of a form's field tree (every field and every widget), walked before pdf-lib reads the
   * form (src/pdftools/document.ts). Large real forms have a few hundred to a few thousand.
   */
  maxFormFields: 5_000,
  /**
   * Structural JSON tokens ("[", "{", ",", ":" outside strings) a JSON request body may hold,
   * counted before JSON.parse (src/routes/pdf-toolkit.ts). The files are base64 strings, which
   * hold none; a fill with values for every field of the largest form allowed needs about 2 x maxFormFields.
   */
  maxJsonTokens: 50_000,
} as const;
export type PdfToolkitOp = (typeof PDF_TOOLKIT.ops)[number];

export function pdfToolkitUnits(op: PdfToolkitOp, outputPages: number): number {
  if (op === 'fields') return 0;
  if (!Number.isInteger(outputPages) || outputPages < 1) throw new RangeError(`pdfToolkitUnits: pages must be a positive integer, got ${outputPages}`);
  return Math.ceil(outputPages / PDF_TOOLKIT.pagesPerUnit);
}

/** Link in, card out: a card built from a page's own metadata (POST /v1/cards/from-url, /v1/link/...). */
export const LINK_CARDS = {
  defaultTemplate: 'blog',
  /** Page text is cut to this many characters (code points) per field: the playground's limits. */
  maxChars: { title: 120, description: 200, site: 60 },
  /** A signed link card reads its page again once its last check is this old; until then its stored card answers. */
  refreshAfterMs: DAY_MS,
} as const;

/**
 * Unique open-field renders a site may make per UTC day: a quarter of the plan's monthly images.
 * Open values are unsigned, so anyone holding one email image URL can ask for new values, each
 * costing the owner an image; the cap slows such a drain to a quarter of the allowance a day. At
 * the earlier 200 / 2,000 / 10,000 it equalled or exceeded the whole month (review BQ-1).
 */
const openRendersPerDay = (plan: PlanId): number => Math.floor(PLANS[plan].monthlyImages / 4);

/** Personalized email images: signed card URLs whose "open" fields an email platform fills in. */
export const EMAIL_FIELDS = {
  maxOpenFields: 3,
  maxValueChars: 40,
  /** Unique renders with open fields per site per UTC day, by plan: openRendersPerDay above. */
  maxUniqueRendersPerDay: { free: openRendersPerDay('free'), starter: openRendersPerDay('starter'), pro: openRendersPerDay('pro') },
  /** Cache lifetime sent to email clients' image proxies. */
  maxAgeSeconds: 30 * 24 * 60 * 60,
  /**
   * Charge once: how long the record that an email image was charged is kept, from that charge.
   * While it is kept, a copy whose stored period (the plan's cache days) ended is rendered and
   * stored again without a new charge. The record is written in the batch that takes the image
   * (src/lib/quota.ts CHARGE_RECORD_*) and read by src/lib/open-fields.ts hasEmailCharge.
   */
  chargeMemoryDays: 400,
} as const;

/**
 * Chart images: a chart described as JSON, drawn as an image (src/charts, src/routes/charts.ts).
 * Every limit of the chart JSON and of the three ways in (signed URL, POST /v1/charts, the free
 * chart maker's endpoint) is here; validation, docs and tests read them from this object.
 */
export const CHARTS = {
  types: ['bar', 'line', 'area', 'pie', 'doughnut'],
  /** Width and height in CSS pixels (whole numbers); the defaults apply when the JSON has none. */
  minWidth: 200,
  maxWidth: 1200,
  minHeight: 200,
  maxHeight: 1200,
  defaultWidth: 600,
  defaultHeight: 400,
  /** Output pixels are width x scale by height x scale. */
  scales: [1, 2],
  /** Total output pixels of one chart: the renderer's own cap. */
  maxPixels: LIMITS.maxRenderPixels,
  maxSeries: 12,
  /** Labels, which is also the number of points in every series. */
  maxPoints: 200,
  /** Labels of a pie or doughnut chart. */
  maxSlices: 24,
  /** Characters (code points). */
  maxTitleChars: 200,
  maxSubtitleChars: 200,
  maxAxisTitleChars: 100,
  maxLabelChars: 100,
  maxSeriesNameChars: 100,
  /** options.prefix and options.suffix, each. */
  maxAffixChars: 12,
  /** options.decimals: 0 to this. */
  maxDecimals: 4,
  /** A number in the chart is 0, or at least minAbsValue and at most maxAbsValue in size. */
  maxAbsValue: 1e15,
  minAbsValue: 1e-6,
  /** The chart JSON in bytes of UTF-8: the body of POST /v1/charts and of the free endpoint, and the "c" parameter. */
  maxJsonBytes: 64 * 1024,
  /** Longest signed chart URL (path and query) that is accepted. */
  maxSignedUrlChars: 8192,
  /** Value labels drawn on one chart; the less important ones are left out beyond this. */
  maxValueLabels: 400,
  /**
   * Charge once: how long the record that a chart was charged is kept, from that charge. While it
   * is kept, a copy whose stored period (the plan's cache days) ended is drawn and stored again
   * without a new charge. The same number of days as EMAIL_FIELDS.chargeMemoryDays, by decision;
   * the record is the same kind of row (src/lib/quota.ts "Charge once").
   */
  chargeMemoryDays: 400,
  /** Cache lifetime sent with a signed chart URL's image (email clients' image proxies), never past the stored copy's expiry. */
  maxAgeSeconds: 30 * 24 * 60 * 60,
  /**
   * The corner mark of a Free chart is drawn as for a canvas at least this wide, so that it stays
   * readable on a small chart, in steps of markWidthStep up to the card width it was designed for.
   */
  markMinWidth: 720,
  markWidthStep: 120,
  markMaxWidth: 1200,
  /**
   * What chart requests count against, for the published rate-limit table. RATE_LIMITS' own scope
   * texts are printed on every build of the site, so they do not name the chart routes; the site
   * adds these while its "charts" feature is on.
   */
  rateLimitScopes: {
    RL_KEY: 'POST /v1/charts (per API key) and uncached signed chart URLs (per site)',
    RL_PLAYGROUND: 'the free chart maker (POST /api/tools/chart), counted apart from the playground',
  },
} as const;

/**
 * Office files to PDF (src/office, POST /api/office/convert with the session): Word, Excel and PowerPoint files
 * converted by LibreOffice in Gotenberg, on a Cloudflare Container (the OfficeConverter Durable Object class, with
 * Gotenberg's "-libreoffice" image: wrangler.toml [[env.staging.containers]] and [[env.production.containers]]). The owner's scope of round 3 (2026-12-10): 1 credit per file, paid from any plan's
 * monthly images (the Free plan's included) and from top-ups; 25 MB per file; 100 pages per PDF, counted in the PDF,
 * a PDF over that refused and not charged; the PDF answered directly and nothing stored.
 */
export const OFFICE = {
  /** The file types, by extension: the MIME type a browser gives them and the name the pages print. */
  types: {
    docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', label: 'Word' },
    xlsx: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', label: 'Excel' },
    pptx: { mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', label: 'PowerPoint' },
  },
  /** Credits (images) one converted file costs, charged once, after the conversion succeeded. */
  creditsPerFile: 1,
  /** Bytes of one uploaded file. */
  maxInputBytes: 25 * 1024 * 1024,
  /** Pages of one PDF; a PDF with more is refused and not charged. */
  maxPages: 100,
  /**
   * Bytes of one PDF read back from the container. It is read into one buffer (readAtMost in src/office/service.ts),
   * counted and answered from memory, in a Worker isolate of 128 MB that the other requests it serves share; at this
   * size one PDF takes under a quarter of it. A 100-page PDF made from a 25 MB file with large images can be larger
   * than the file; one over this is refused and not charged. (PDF.maxPdfBytes, Browser Run's PDFs, is 20 MB.)
   */
  maxPdfBytes: 30 * 1024 * 1024,
  /**
   * Gotenberg's own time limit of one request (its API_TIMEOUT, src/office/gotenberg.ts): the upload's read and
   * LibreOffice's conversion. It starts when Gotenberg begins to handle the form the Durable Object forwards, after the
   * start (startTimeoutMs) and before the upload is read; at the limit Gotenberg kills LibreOffice and answers 503,
   * after at most 5 s more for LibreOffice to exit (GOTENBERG_HARD_TIMEOUT_EXTRA_MS, which says why Gotenberg's hard
   * timeout is not what bounds it).
   */
  gotenbergTimeoutMs: 110_000,
  /**
   * How long the Worker waits for one conversion: a cold start (startTimeoutMs), Gotenberg's whole time limit
   * (gotenbergTimeoutMs) and the 5 s after it, and 10 s for the answer and the PDF to arrive. So on Gotenberg's normal
   * path, which stops LibreOffice at its own limit, Gotenberg has answered or stopped before the Worker gives up and
   * releases the account's run row, even on a cold start. A Gotenberg handler that ignored that limit could run on
   * longer; nothing here bounds it.
   */
  convertTimeoutMs: 185_000,
  /**
   * The account's running conversion (its tool_usage row, src/office/service.ts): one at a time per account. The row
   * is released when the request ends; a Worker stopped mid-request leaves it, and it stops counting after this:
   * longer than convertTimeoutMs, with 30 s for the D1 statements before and after the conversion, so on Gotenberg's
   * normal path (convertTimeoutMs) it does not stop counting while the container may still convert.
   */
  runHoldMs: 215_000,
  /** Retry-After of the 409 that answers a second conversion while one runs. */
  busyRetryAfterSeconds: 10,
  /**
   * Conversions of one account per UTC day that reach the container and end without a charge: a file LibreOffice
   * cannot read, a timeout, a PDF over maxPages or maxPdfBytes, a failure of the converter, or no credit left when the
   * PDF was made. Once the day has this many, the account's next conversion answers 429 rate_limited until 00:00 UTC,
   * before any container time; charged conversions never count. Counted in tool_usage ("office-fail:{account}:{day}",
   * src/office/service.ts), kept until the end of its day. With one conversion per account at a time and Gotenberg's
   * timeout of 110 s (gotenbergTimeoutMs), it holds one account's uncharged conversion time to about 37 minutes a day,
   * plus the starts of a container that was asleep (startTimeoutMs at most). Proposed on
   * 2026-12-10 by the review of the office branch; the number is the owner's to set.
   */
  maxUnchargedPerDay: 20,
  /**
   * How long the charge's ledger row is kept (src/lib/quota.ts chargeRender): the record that one file was charged,
   * without the file, its name or its text. The daily cleanup deletes it after this.
   */
  ledgerTtlMs: 30 * DAY_MS,
  /** Containers (Durable Object instances) the conversions are spread over; wrangler.toml max_instances matches. */
  instances: 3,
  /** The container sleeps after this long without a request (the OfficeConverter class sets it on each start). */
  sleepAfterMs: 3 * 60_000,
  /** Port and readiness of Gotenberg inside the container. */
  port: 3000,
  /**
   * How long the Durable Object waits for a started container to answer its health route, each check included. The
   * pages say a start adds "up to a minute".
   */
  startTimeoutMs: 60_000,
} as const;
export type OfficeType = keyof typeof OFFICE.types;

/** Kill switches of the v3 tools, of chart images and of office files to PDF (env var names). */
export const FEATURE_FLAGS = {
  batch: 'BATCH_ENABLED',
  toolkit: 'PDF_TOOLKIT_ENABLED',
  linkcards: 'LINK_CARDS_ENABLED',
  emailfields: 'EMAIL_FIELDS_ENABLED',
  charts: 'CHARTS_ENABLED',
  ai: 'AI_ENABLED',
  office: 'OFFICE_ENABLED',
  // The email signature tool's icon route, GET /i/s2/{glyph}-{rrggbb}-{px}.png (src/signature, spec-round2.md 1.1,
  // spec-round4.md 1.5). Off, it answers like any unknown image. Once a signature made in production points at it, it
  // must stay on.
  signatureicons: 'SIGNATURE_ICONS_ENABLED',
} as const;
export type FeatureName = keyof typeof FEATURE_FLAGS;

/**
 * The free in-browser PDF tools, /tools/merge-pdf and /tools/image-to-pdf. They run in the
 * visitor's browser (site/src-browser/pdf-local.ts): no request carries the files and nothing is
 * charged or counted, so these are not cost limits. They keep a phone's browser tab within its
 * memory, and the pages print them.
 */
export const LOCAL_PDF = {
  /** Files in one list. */
  maxFiles: 50,
  /** All files of one list together. */
  maxTotalBytes: 100 * 1024 * 1024,
  /** Pages of one PDF, and of the merged PDF. */
  maxPages: 1000,
  /**
   * Pixels of a PNG, WebP or GIF: these are decoded in memory (4 bytes a pixel, held several
   * times over while pdf-lib compresses them again). JPEGs are embedded without decoding.
   */
  maxImagePixels: 30_000_000,
} as const;

/**
 * The free email signature tool, /tools/email-signature-generator (site feature "signature"). It runs in
 * the visitor's browser (site/public/assets/js/signature*.js and the two bundles of site/src-browser):
 * no request carries what the visitor types, pastes or picks, and nothing is charged or counted, so these
 * are not cost limits. They are the page's limits (the form, the picture, an existing signature that is
 * pasted or opened), its size guide and its estimates. The page reads all of them from one attribute
 * (scripts/signature-site-tokens.ts prints this object as JSON); no page script types a limit itself.
 *
 * The size guide (htmlGoodChars to contrastDarkMin) is our own recommendation, and the page says so.
 *
 * The two limits of mail services are what the service documents or is reported to document, never our
 * measurement:
 *   gmailSignatureChars      10,000 characters in a Gmail signature. Reported: a search summary of
 *                            https://support.google.com/mail/answer/8395 read on 2026-12-15; the page itself
 *                            was not opened, so the tool words it as "is reported to" until it is verified.
 *   exchangeDisclaimerChars  5,000 characters, tags included, for a disclaimer that an administrator adds
 *                            with a Microsoft 365 mail flow rule. Documented:
 *                            https://learn.microsoft.com/en-us/exchange/security-and-compliance/mail-flow-rules/mail-flow-rule-actions
 *                            opened on 2026-12-15.
 *
 * The four lists of mail apps are switches, not measurements. The owner changes them after the manual
 * checks of GO-LIVE.md section 22:
 *   mailAppPictureApps   mail apps for which "I add the picture in my mail app" is offered;
 *   inlinePictureApps    mail apps for which the picture may be written into the code as a data: URI;
 *   keepsLinkedPictures  mail apps confirmed to keep a linked picture as a link in the emails they send;
 *   verifiedGuides       mail apps whose own named install steps are shown instead of the general ones.
 */
export const SIGNATURE = {
  // the form
  maxNameChars: 80, maxLineChars: 120, maxLabelChars: 12, maxPhoneChars: 40, maxEmailChars: 254, maxUrlChars: 2000,
  maxAddressChars: 200, maxAddressLines: 3, maxCustomLabelChars: 20, maxCtaChars: 60, maxDisclaimerChars: 2000,
  maxAltChars: 120, maxSocialLinks: 15, telMinDigits: 5, telMaxDigits: 15,
  // the picture
  imageMinWidthPx: 24, imageMaxWidthPx: 240, imageDefaultWidthPx: 80,
  maxImageFileBytes: 15 * 1024 * 1024, maxImagePixels: 30_000_000, maxOutputPixels: 1_000_000, maxOutputSidePx: 4096,
  jpegQuality: 0.8, pngColours: 256, pngFewColours: 64, flatColourLimit: 4096,
  // mail apps: switches
  mailAppPictureApps: ['any', 'gmail', 'outlook-classic', 'outlook-new', 'outlook-mac', 'apple-mail', 'iphone'],
  inlinePictureApps: ['thunderbird'],
  keepsLinkedPictures: ['thunderbird'],
  verifiedGuides: ['thunderbird'],
  // an existing signature
  maxInputBytes: 5 * 1024 * 1024, maxDepth: 200, maxElements: 50_000, maxAttrTextChars: 500,
  // limits of mail services
  gmailSignatureChars: 10_000, exchangeDisclaimerChars: 5_000,
  // our size guide
  htmlGoodChars: 5_000, htmlHeavyChars: 10_000,
  imageGoodBytes: 10 * 1024, imageHeavyBytes: 30 * 1024, imagesGoodBytes: 30 * 1024, imagesHeavyBytes: 100 * 1024,
  perEmailGoodBytes: 45 * 1024, perEmailHeavyBytes: 140 * 1024, maxWidthPx: 600,
  contrastLightMin: 4.5, contrastDarkMin: 4.5,   // on #ffffff and on the preview's dark #121212 (spec-round2.md 1.10)
  // estimates and the yearly inputs
  mimeHeaderBytes: 330, defaultDaysPerYear: 230, maxEmailsPerDay: 1000, maxDaysPerYear: 366, maxMailboxGb: 1000,
  // the look check and the preview
  lookTolerancePx: 1, lookFrameWidthPx: 600, lookTimeoutMs: 5000, maxPreviewHeightPx: 1200,
  // round 2: icons, logos and flags (spec-round2.md 1.5); sizes in CSS px, files are 2x
  contactIconPx: [14, 16, 18],   // small, medium, large text
  flagPx: [16, 20],              // flag widths: before numbers and the address, after the name (height = 3/4)
  iconContrastMin: 3,            // our check for icon colours (WCAG 1.4.11, graphics)
  // round 3 (spec-round3.md 1.2): the logo size slider, in CSS px of a logo's height. Every whole size from logoMinPx
  // to logoMaxPx is drawn (2x) for every logo and our link icon, and no other logo size (spec-round4.md 1.5).
  logoMinPx: 16, logoMaxPx: 40, logoDefaultPx: 36,
  // the smallest logo height a network's rules allow (spec-round4.md 1.1, 1.2): LinkedIn 21 px on its [in] square,
  // Instagram the owner's 30, Facebook 16; below it the whole logo row is raised, or that network is a word
  logoNetworkMinPx: { instagram: 30, linkedin: 21, facebook: 16 },
  // clear space around a logo as a share of its height: half by default; LinkedIn "2x the i-stroke" (official via
  // search; measured 0.295 on its files, spec-round4.md 1.1). The gap between logos is the largest of these.
  logoClearRatio: 0.5, logoNetworkClearRatio: { linkedin: 0.3 },
  // LinkedIn's logo from LinkedIn's own files, the [in] square only (owner, 2026-12-17); false: a word, and
  // /i/s2/li* answers 404
  linkedinLogo: true,
} as const;

/*
 * AI images (src/ai): "Fix my preview" covers (Tool 1) and scan-safe QR codes on an AI background
 * (Tool 3). One model, Cloudflare Workers AI's FLUX.2 [klein] 4B. Owner's rules (BUILD REQUEST v3,
 * 2026-11-28): staging only until approved (AI_ENABLED), no free-text prompt (the prompt is made of
 * the enums below and validated hex colours only), and every generated image is checked before
 * anyone sees it. Measured figures are from the trial of 2026-11-28 (AI-SPEC.md section 0).
 */

/** A model of the Workers AI provider. Only `selectable` models can be configured (AI.model). */
export interface AiModel {
  /** Workers AI model name. */
  id: string;
  /** How the binding takes input: a multipart form (FLUX.2) or a JSON object (FLUX.1). */
  input: 'multipart' | 'json';
  selectable: boolean;
  /** Width and height the model accepts (klein-4b: 256-1920). Sizes asked for are multiples of sizeStep. */
  minSide: number;
  maxSide: number;
  sizeStep: number;
  /** Reference images per request, and the largest side of each (klein-4b: "smaller than 512x512"). */
  maxRefs: number;
  maxRefSide: number;
  /**
   * Neuron estimate for the daily budget only (the measured cost comes from Cloudflare's analytics):
   * neuronsPerOutputMegapixel per started megapixel of output (1,000,000 pixels; the trial saw a
   * 1216 x 640 and a 512 x 272 image each billed as one), plus neuronsPerInputTile per 512 x 512
   * tile of reference input, pro rata (a 448 x 448 input added about 4.1).
   */
  neuronsPerOutputMegapixel: number;
  neuronsPerInputTile: number;
}

export const AI_MODELS = {
  'flux-2-klein-4b': {
    id: '@cf/black-forest-labs/flux-2-klein-4b',
    input: 'multipart',
    selectable: true,
    minSide: 256,
    maxSide: 1920,
    sizeStep: 16,
    maxRefs: 4,
    maxRefSide: 511,
    neuronsPerOutputMegapixel: 104.2,
    neuronsPerInputTile: 5.37,
  },
  // For comparison only (trial: 172.8 neurons for its fixed 1024 x 1024 output). Not selectable.
  'flux-1-schnell': {
    id: '@cf/black-forest-labs/flux-1-schnell',
    input: 'json',
    selectable: false,
    minSide: 1024,
    maxSide: 1024,
    sizeStep: 1024,
    maxRefs: 0,
    maxRefSide: 0,
    neuronsPerOutputMegapixel: 172.8,
    neuronsPerInputTile: 0,
  },
} as const satisfies Record<string, AiModel>;
export type AiModelId = keyof typeof AI_MODELS;

export const AI_STYLES = ['soft-gradient', 'geometric', 'paper-cut', 'watercolor', 'neon-night', 'bold-flat', 'grain-minimal', 'photo-texture'] as const;
export type AiStyle = (typeof AI_STYLES)[number];

export const AI_MOTIFS = [
  'abstract-shapes',
  'waves',
  'leaves',
  'flowers',
  'citrus',
  'coffee-beans',
  'mountains',
  'desert-dunes',
  'forest',
  'city-lines',
  'circuits',
  'clouds',
  'stars',
  'tiles',
  'bubbles',
  'ribbons',
  'prisms',
  'sun-rays',
  'snowflakes',
] as const;
export type AiMotif = (typeof AI_MOTIFS)[number];

export const AI_LAYOUTS = ['left', 'center'] as const;
export type AiLayout = (typeof AI_LAYOUTS)[number];

/** The two cover sizes: the image delivered, and the size asked of the model (multiples of 16, cropped to fit). */
export const AI_COVER_SIZES = {
  cover: { width: 1200, height: 630, generate: { width: 1216, height: 640 } },
  header: { width: 1200, height: 400, generate: { width: 1216, height: 400 } },
} as const;
export type AiCoverSize = keyof typeof AI_COVER_SIZES;

/**
 * Game images (round 1 of 2026-12-10, owner-approved: "Credits as you proposed: icon 1, 1080p 2"): a game icon and a
 * 16:9 thumbnail, made on the cover's paid path (src/ai/service.ts createGameImage) from the session route
 * POST /api/ai/game-images only. `credits` is what one image of the size holds and charges (src/ai/service.ts
 * holdAiCredit, chargeAiImage), and what the pages print; a size of more than one credit is charged as one block, from
 * the monthly allowance or from a single top-up (src/lib/quota.ts chargeRender). Each size is a tool of its own in the
 * live hold (src/ai/runs.ts RUN_TOOLS): one running request per account and size. `generate` is the size asked of the
 * model (multiples of 16, cropped to fit), as for covers.
 */
export const AI_GAME_SIZES = {
  icon: { width: 512, height: 512, generate: { width: 512, height: 512 }, credits: 1 },
  thumbnail: { width: 1920, height: 1080, generate: { width: 1920, height: 1088 }, credits: 2 },
} as const;
export type AiGameSize = keyof typeof AI_GAME_SIZES;

/** The game pages and the sizes each one makes (the `game` field of POST /api/ai/game-images). */
export const AI_GAMES = {
  roblox: ['icon', 'thumbnail'],
  fortnite: ['thumbnail'],
} as const satisfies Record<string, readonly AiGameSize[]>;
export type AiGame = keyof typeof AI_GAMES;

/**
 * The scenes of a game image (owner's change of 2026-12-10: "The picture must use the title's keywords (Lava Leap Obby =
 * lava, jumping platforms). Still original art, no brand characters."). src/ai/prompt.ts resolveGameScenes maps each
 * word of the title to the scene with the longest stem the word starts with (a stem of three letters or fewer must be
 * the whole word; accents folded), in the title's order, each scene once, at most AI.gamePrompt.maxScenes; a word with
 * no stem is ignored. Only the scene ids go on, and buildPrompt writes their `scene` phrases: our own words, no name of
 * a game, brand or character, and no title word ever reaches the model. Stems are lower-case a to z, each in one scene.
 * The night and horror scenes (zombie, horror, escape, monster, ghost) name bright moonlight and warm lamps, fire or
 * candlelight (owner's fix of 2026-12-10: "Zombie Escape: brighter. Moonlight plus warm fire or street lights, not all
 * green."): no fog of one colour, no "dark" scene.
 */
export const AI_GAME_SCENES = {
  lava: { stems: ['lava', 'magma', 'molten'], scene: 'a river of glowing molten lava with bubbling magma pools and flying embers' },
  fire: { stems: ['fire', 'flame', 'blaze', 'inferno', 'burn'], scene: 'roaring orange flames and swirling sparks' },
  volcano: { stems: ['volcan', 'erupt'], scene: 'an erupting volcano blasting lava and ash into a red sky' },
  obby: { stems: ['obby', 'obbies', 'obstacle'], scene: 'an obstacle course of floating blocky platforms, spinning bars and narrow beams over a deep drop' },
  parkour: { stems: ['parkour', 'freerun'], scene: 'a parkour route of rooftop ledges, rails and wide gaps between tall buildings' },
  jump: { stems: ['jump', 'leap', 'hop', 'bounc', 'trampoline'], scene: 'chunky jumping platforms floating high in the air with wide gaps between them' },
  tower: { stems: ['tower', 'climb', 'tall'], scene: 'a towering spiral of stacked platforms climbing high into the clouds' },
  zombie: { stems: ['zombi', 'undead', 'apocalyp', 'outbreak', 'infect'], scene: 'an abandoned blocky town at night under a bright full moon, lit by warm glowing street lamps and burning barrels, with boarded-up houses, wrecked cars and broken fences' },
  horror: { stems: ['horror', 'scary', 'creep', 'nightmare', 'jumpscare', 'terror', 'fear'], scene: 'a creepy old hallway lit by bright cool moonlight through tall windows and warm flickering wall lamps, with long shadows and wisps of mist' },
  escape: { stems: ['escap', 'exit', 'breakout', 'flee'], scene: 'a wide-open escape gate glowing with warm golden light at the end of a long road' },
  prison: { stems: ['prison', 'jail', 'locked'], scene: 'a high-security prison block with steel bars, searchlights and tall concrete walls' },
  pet: { stems: ['pet', 'pets', 'pupp', 'kitt', 'dog', 'dogs', 'cat', 'cats', 'animal', 'egg', 'eggs', 'hatch'], scene: 'cute chunky cartoon pets, puppies, kittens and bunnies with toys and food bowls' },
  simulator: { stems: ['simulat', 'sim', 'sims', 'sandbox', 'clicker', 'upgrade'], scene: 'glowing upgrade pads, bright progress orbs and stacks of shiny loot in a busy sandbox world' },
  tycoon: { stems: ['tycoon', 'empire', 'business', 'billion', 'million', 'idle'], scene: 'a sprawling base of upgrade machines and conveyor belts piled with shiny gold coins' },
  factory: { stems: ['factory', 'factories', 'industr', 'assembl', 'machine'], scene: 'a busy factory with conveyor belts, pipes, gears and glowing machines' },
  farm: { stems: ['farm', 'harvest', 'crop', 'barn', 'ranch', 'tractor'], scene: 'a sunny blocky farm with a red barn, rows of crops and a tractor' },
  crystal: { stems: ['crystal', 'gem', 'gems', 'diamond', 'jewel', 'quartz', 'amethyst'], scene: 'huge glowing crystals and gems jutting from the rocks' },
  canyon: { stems: ['canyon', 'cliff', 'mesa', 'gorge', 'valley'], scene: 'a deep red rock canyon with towering cliffs and narrow ledges' },
  desert: { stems: ['desert', 'dune', 'sand', 'oasis', 'cactus', 'cacti', 'pyramid'], scene: 'a scorching desert of golden dunes, cacti and sun-bleached rocks' },
  box: { stems: ['box', 'boxes', 'crate', 'build'], scene: 'quickly built wooden walls, ramps and box forts' },
  fight: { stems: ['fight', 'brawl', 'combat', 'duel', 'boxing', 'punch', 'pvp', 'versus', 'smash'], scene: 'a fierce clash of flying sparks, energy blasts and shockwaves' },
  battle: { stems: ['battl', 'war', 'wars', 'warfare', 'warrior', 'army', 'armies', 'tank', 'siege', 'conquer', 'royale'], scene: 'an epic battlefield with explosions, smoke and flying debris' },
  arena: { stems: ['arena', 'colosse', 'stadium', 'tournament', 'champion'], scene: 'a huge arena stadium lit by bright spotlights' },
  sword: { stems: ['sword', 'blade', 'knight', 'katana', 'sabre', 'saber'], scene: 'a giant glowing sword planted in a rocky outcrop' },
  ninja: { stems: ['ninja', 'samurai', 'shinobi', 'dojo', 'shuriken'], scene: 'throwing stars, bamboo and lantern-lit rooftops under a huge moon' },
  race: { stems: ['race', 'racing', 'speedway', 'track'], scene: 'a twisting race track with boost pads, checkered barriers and banked curves' },
  car: { stems: ['car', 'cars', 'vehicle', 'truck', 'motor'], scene: 'sleek blocky sports cars speeding past with motion streaks' },
  drift: { stems: ['drift'], scene: 'a sports car drifting round a hairpin bend in clouds of tyre smoke' },
  kart: { stems: ['kart', 'gokart'], scene: 'go-karts zooming along a colourful track with ramps and boost pads' },
  sky: { stems: ['sky', 'skies', 'skyblock', 'skywar', 'skyland', 'cloud', 'heaven', 'float'], scene: 'floating islands high above a sea of bright clouds' },
  island: { stems: ['island', 'isle', 'tropic', 'beach', 'paradise'], scene: 'a tropical island with palm trees, white sand and turquoise water' },
  ocean: { stems: ['ocean', 'sea', 'seas', 'wave', 'shark', 'underwater', 'reef', 'aqua'], scene: 'a deep blue ocean with towering waves and bright coral reefs below' },
  pirate: { stems: ['pirate', 'ship', 'sail', 'captain', 'buccaneer', 'cannon'], scene: 'a pirate ship with tattered sails and blazing cannons on a stormy sea' },
  space: { stems: ['space', 'rocket', 'planet', 'astro', 'cosmic', 'cosmos', 'orbit', 'moon', 'alien', 'ufo', 'asteroid'], scene: 'outer space with ringed planets, a blazing rocket and drifting asteroids' },
  galaxy: { stems: ['galax', 'galact', 'nebula', 'stars', 'starship'], scene: 'a swirling galaxy of glowing stars and colourful nebula clouds' },
  robot: { stems: ['robot', 'mech', 'cyborg', 'android', 'droid', 'bot', 'bots', 'cyber'], scene: 'giant blocky mech robots and spinning gears in a high-tech hangar' },
  city: { stems: ['city', 'cities', 'town', 'urban', 'metro', 'street', 'downtown', 'skyscraper'], scene: 'a bright blocky city of tall towers and busy streets' },
  school: { stems: ['school', 'academy', 'college', 'campus'], scene: 'a colourful school campus with lockers, a playground and a big yellow bus' },
  hospital: { stems: ['hospital', 'clinic', 'medic'], scene: 'a bright hospital ward with beds, curtains and medical machines' },
  cafe: { stems: ['cafe', 'coffee', 'bakery', 'bake', 'cake', 'cupcake', 'cookie', 'donut', 'doughnut', 'tea'], scene: 'a busy cartoon cafe counter piled with cakes, pastries and steaming coffee cups' },
  restaurant: { stems: ['restaurant', 'pizza', 'burger', 'diner', 'kitchen', 'cook', 'chef', 'food', 'sushi', 'taco', 'sandwich'], scene: 'a sizzling restaurant kitchen with flaming pans, stacked plates and piles of food' },
  candy: { stems: ['candy', 'candies', 'sweet', 'sugar', 'lollipop', 'chocolate', 'gummy', 'dessert'], scene: 'a candy land of giant lollipops, gumdrops and chocolate rivers' },
  dragon: { stems: ['dragon', 'wyvern'], scene: 'a huge winged dragon breathing fire over the rocks' },
  castle: { stems: ['castle', 'kingdom', 'fortress', 'medieval', 'throne', 'palace', 'royal'], scene: 'a towering stone castle with flags, battlements and a drawbridge' },
  forest: { stems: ['forest', 'woods', 'woodland', 'tree', 'grove'], scene: 'a dense enchanted forest of giant trees with shafts of bright light' },
  jungle: { stems: ['jungle', 'rainforest', 'vine'], scene: 'a thick tropical jungle with hanging vines, waterfalls and ancient ruins' },
  ice: { stems: ['ice', 'iceberg', 'icy', 'frozen', 'frost', 'glacier', 'freez', 'arctic', 'polar'], scene: 'glittering ice formations and frozen glaciers under a cold blue light' },
  snow: { stems: ['snow', 'winter', 'blizzard', 'christmas', 'xmas'], scene: 'snowy peaks and deep drifts of fresh snow with falling snowflakes' },
  forge: { stems: ['forge', 'smith', 'blacksmith', 'anvil', 'smelt', 'foundry'], scene: 'a roaring blacksmith forge with glowing molten metal, anvils and showers of sparks' },
  mine: { stems: ['mine', 'mining', 'miner', 'ore', 'pickaxe', 'dig', 'digg', 'drill', 'quarry'], scene: 'a deep mine shaft with mine carts, pickaxes and glowing ore veins' },
  gold: { stems: ['gold', 'coin', 'money', 'cash', 'rich', 'wealth', 'fortune'], scene: 'heaps of shiny gold bars and spilling gold coins' },
  treasure: { stems: ['treasur', 'loot', 'chest'], scene: 'an open treasure chest overflowing with gold and sparkling jewels' },
  survival: { stems: ['surviv', 'wilderness', 'stranded', 'camping', 'campfire'], scene: 'a rugged wilderness camp with a crackling campfire, tools and a wooden shelter' },
  hide: { stems: ['hide', 'hiding', 'hidden', 'seek', 'seeker'], scene: 'a maze of hiding spots behind crates, barrels and shadowy corners' },
  tag: { stems: ['tag', 'chase'], scene: 'a colourful playground chase course with slides, tunnels and ramps' },
  run: { stems: ['run', 'runs', 'runner', 'running', 'marathon', 'sprint', 'dash'], scene: 'an endless running track stretching to the horizon with hurdles and boost arrows' },
  speed: { stems: ['speed', 'fast', 'turbo', 'nitro', 'rush', 'velocity', 'quick'], scene: 'streaks of motion and glowing speed boost arrows' },
  glider: { stems: ['glid', 'wing', 'parachute', 'skydiv'], scene: 'a bright glider soaring over valleys on rising winds' },
  plane: { stems: ['plane', 'planes', 'airplane', 'aeroplane', 'jet', 'jets', 'pilot', 'aircraft', 'flight', 'fly', 'flying', 'airport'], scene: 'a propeller plane banking through towering clouds' },
  train: { stems: ['train', 'trains', 'rail', 'railway', 'locomotive', 'subway'], scene: 'a steam train thundering along winding tracks across a high bridge' },
  gym: { stems: ['training', 'gym', 'strength', 'muscle', 'lift', 'weight', 'workout', 'fitness'], scene: 'giant chunky dumbbells and weights in a bright training arena' },
  monster: { stems: ['monster', 'beast', 'creature', 'kaiju'], scene: 'a monster lair lit by cool moonlight and warm burning torches, with giant claw marks, slime and glowing eyes' },
  ghost: { stems: ['ghost', 'haunt', 'spook', 'spirit', 'phantom', 'halloween'], scene: 'a haunted mansion under bright blue moonlight, with warm candlelight glowing in its windows, cobwebs and drifting mist' },
  ruins: { stems: ['ruin', 'abandon', 'deserted', 'ancient', 'temple'], scene: 'crumbling ancient temple ruins overgrown with vines and lit by shafts of light' },
  dungeon: { stems: ['dungeon', 'cave', 'cavern', 'underground', 'crypt', 'catacomb', 'labyrinth', 'maze'], scene: 'a torch-lit dungeon of stone corridors, iron gates and glowing treasure' },
  magic: { stems: ['magic', 'wizard', 'witch', 'spell', 'potion', 'sorcer', 'enchant'], scene: 'swirling magic energy, bubbling potion bottles and floating glowing orbs' },
  disaster: { stems: ['disaster', 'tsunami', 'tornado', 'storm', 'flood', 'earthquake', 'hurricane', 'meteor'], scene: 'a wild natural disaster of a giant tornado, lightning and crashing waves' },
  heist: { stems: ['heist', 'rob', 'robber', 'robbery', 'thief', 'steal', 'bank', 'vault'], scene: 'a bank vault with crisscrossing laser beams and stacks of gold bars' },
  fishing: { stems: ['fish', 'angler', 'lake', 'pond'], scene: 'a fishing pier on a sparkling lake with leaping fish' },
  sports: { stems: ['soccer', 'football', 'basketball', 'sport', 'goal', 'golf', 'tennis', 'baseball', 'hockey', 'volleyball', 'skate'], scene: 'a sports stadium pitch under blazing floodlights with a ball flying towards the goal' },
  garden: { stems: ['garden', 'flower', 'plant', 'bloom', 'grow'], scene: 'a giant blooming garden of oversized flowers, mushrooms and buzzing bees' },
  rainbow: { stems: ['rainbow', 'colour', 'color', 'paint'], scene: 'rainbow-coloured blocks, paint splashes and bright confetti' },
  neon: { stems: ['neon', 'glow', 'laser', 'disco', 'party'], scene: 'a glowing neon club of laser beams, light-up floor tiles and disco lights' },
  dinosaur: { stems: ['dino', 'jurassic', 'prehistor', 'raptor', 'rex'], scene: 'blocky dinosaurs roaming a steaming prehistoric valley' },
  shop: { stems: ['shop', 'store', 'mall', 'market', 'retail', 'supermarket'], scene: 'a bright shopping mall with rows of shelves packed with colourful goods' },
} as const satisfies Record<string, { stems: readonly string[]; scene: string }>;
export type AiGameScene = keyof typeof AI_GAME_SCENES;

/**
 * Roblox classic clothing (round 2 of 2026-12-10, owner-approved: "Roblox clothing maker (shirt/pants on the 585x559
 * template), same credit rules, brand-name blocking on"): a shirt or pants template, made on the paid path of the game
 * images (src/ai/service.ts createClothingImage) from the session route POST /api/ai/clothing only. One design costs
 * AI.creditsPerImage, like every other AI image: there is no number of its own here. Each type is a tool of its own in the
 * live hold (src/ai/runs.ts RUN_TOOLS), so a running request names what it makes.
 *
 * `template` is Roblox's classic clothing template (create.roblox.com/docs/avatar/classic-clothing): 585 x 559 pixels,
 * the same layout for a shirt and for pants (src/ai/clothing-template.ts has its regions). `generate` is the size asked of
 * the model (multiples of 16, under one megapixel, cropped to cover the template), so the pattern is drawn finer than the
 * template and shrunk into it. `noun` is the word the server's sentences use for one design of the type.
 */
export const AI_CLOTHING = {
  template: { width: 585, height: 559 },
  generate: { width: 1024, height: 976 },
  types: {
    shirt: { noun: 'shirt template' },
    pants: { noun: 'pants template' },
  },
} as const;
export type AiClothingType = keyof typeof AI_CLOTHING.types;

/** An entry of AI_CLOTHING_PATTERNS: the theme words that name it, and our own words for the model. */
export interface AiClothingPatternEntry {
  /** Lower-case a to z: a word of the theme starts with one (a stem of three letters or fewer is the whole word). */
  readonly stems: readonly string[];
  /** Two such stems and a space: two words of the theme in a row, matched before either word alone ("urban camo"). */
  readonly phrases?: readonly string[];
  /** What the model is asked to print. */
  readonly pattern: string;
  /** The pattern's own colours, used when the design has no palette (an urban camouflage is grey, black and white). */
  readonly colours?: string;
}

/**
 * The patterns of a clothing design (round 2 of 2026-12-10: "a prompt built from our own words only"; the rule of
 * AI_GAME_SCENES), the prints of AI_CLOTHING_MATERIALS' fabrics: src/ai/prompt.ts resolveClothingTheme reads the
 * design's theme word by word, in its order, and gives each word the entry of this table or of AI_CLOTHING_MATERIALS
 * with the longest stem the word starts with (a stem of three letters or fewer must be the whole word; accents folded),
 * after trying the word and the next one as one of the `phrases` ("urban camo" is a city camouflage, not the street art
 * of "urban" and the woodland camouflage of "camo"). Each pattern once, at most AI.clothingPrompt.maxPatterns (more than
 * two made a muddle); a word with no stem is ignored. Only the ids go on, and buildPrompt writes their `pattern`
 * phrases: our own words, no name of a game, brand or character, no person or face, no letters, and no theme word ever
 * reaches the model. Stems and phrases are lower-case a to z, each in one entry of this table and AI_CLOTHING_MATERIALS.
 * The owner's rule of 2026-12-10 ("theme words must show in the pattern ("denim" = denim texture)") moved denim,
 * leather and knit to AI_CLOTHING_MATERIALS, so that a fabric no longer takes the place of a pattern, and added the
 * camouflage styles and the two-word phrases. The stem of the word for bands of colour is "strip" (it matches the word
 * and its plurals): the whole word holds the name of a payment processor, which nothing under src/ may name
 * (tests/node/forbidden-deps.test.ts).
 */
export const AI_CLOTHING_PATTERNS = {
  camo: { stems: ['camo', 'military', 'army', 'soldier', 'hunter'], phrases: ['woodland camo', 'forest camo', 'jungle camo'], pattern: 'a camouflage print of overlapping rounded blotches' },
  urbancamo: { stems: [], phrases: ['urban camo', 'city camo', 'street camo'], pattern: 'an urban camouflage print of overlapping irregular blotches', colours: 'shades of grey, black and white' },
  digitalcamo: { stems: [], phrases: ['digital camo', 'pixel camo'], pattern: 'a digital camouflage print of small square pixel blotches' },
  desertcamo: { stems: [], phrases: ['desert camo', 'sand camo'], pattern: 'a desert camouflage print of soft overlapping blotches', colours: 'sand, tan and light brown' },
  snowcamo: { stems: [], phrases: ['snow camo', 'arctic camo', 'winter camo'], pattern: 'a snow camouflage print of soft overlapping blotches', colours: 'white, pale grey and light blue-grey' },
  flames: { stems: ['flame', 'fire', 'blaze', 'inferno', 'burn', 'hot'], pattern: 'a print of bold stylised flames' },
  lava: { stems: ['lava', 'magma', 'molten', 'volcan'], pattern: 'cracked dark rock with glowing orange lava seams' },
  galaxy: { stems: ['galax', 'nebula', 'cosmic', 'cosmos', 'universe'], phrases: ['night sky', 'starry sky'], pattern: 'a deep-space galaxy print of swirling nebula clouds and tiny stars' },
  space: { stems: ['space', 'rocket', 'planet', 'astro', 'alien', 'ufo', 'moon'], pattern: 'a print of little rockets, ringed planets and stars' },
  stars: { stems: ['star', 'twinkl', 'sparkl', 'glitter'], pattern: 'a print of scattered stars and sparkles' },
  lightning: { stems: ['lightning', 'thunder', 'storm', 'bolt', 'electric', 'zap'], pattern: 'a print of jagged lightning bolts' },
  checker: { stems: ['checker', 'chequer', 'chess'], pattern: 'a bold checkerboard of square tiles' },
  bands: { stems: ['band', 'line', 'sailor', 'breton', 'strip'], pattern: 'a print of bold straight bands of colour' },
  pinlines: { stems: ['pinstrip'], pattern: 'a print of thin, evenly spaced pin lines' },
  plaid: { stems: ['plaid', 'tartan', 'flannel', 'gingham', 'lumberjack'], pattern: 'a woven plaid of crossing bands' },
  houndstooth: { stems: ['houndstooth'], pattern: 'a houndstooth print of small broken checks' },
  chevron: { stems: ['chevron', 'zigzag'], pattern: 'a chevron print of bold zigzag bands' },
  paisley: { stems: ['paisley', 'bandana'], pattern: 'a paisley print of curved teardrop shapes' },
  dots: { stems: ['polka', 'dot', 'dots', 'dotted', 'spot'], pattern: 'a polka dot print of evenly spaced round dots' },
  tiedye: { stems: ['tiedye', 'tie', 'dye', 'dyed', 'psychedel', 'hippie', 'trippy', 'groovy'], pattern: 'a swirling tie-dye spiral of bleeding colours' },
  leopard: { stems: ['leopard', 'cheetah', 'jaguar', 'spotted'], phrases: ['snow leopard'], pattern: 'a leopard skin print of dark rosette spots' },
  zebra: { stems: ['zebra'], phrases: ['zebra strip'], pattern: 'a zebra print of bold wavy black and white bands' },
  tiger: { stems: ['tiger'], phrases: ['tiger strip'], pattern: 'a tiger skin print of bold dark markings' },
  snake: { stems: ['snake', 'serpent', 'reptil', 'lizard', 'scale', 'scaly'], pattern: 'a snakeskin print of small overlapping scales' },
  dragon: { stems: ['dragon', 'wyvern'], pattern: 'shimmering dragon scales with a metallic sheen' },
  cow: { stems: ['cow', 'cows', 'cattle', 'dairy', 'moo', 'farm'], pattern: 'a cow print of irregular black patches' },
  floral: { stems: ['flower', 'floral', 'rose', 'blossom', 'bloom', 'daisy', 'daisies', 'tulip', 'petal', 'garden', 'spring'], pattern: 'a floral print of scattered flowers and leaves' },
  sakura: { stems: ['sakura', 'cherry'], phrases: ['cherry blossom'], pattern: 'a cherry blossom print of pink petals on thin branches' },
  tropical: { stems: ['tropic', 'hawaii', 'palm', 'aloha', 'island', 'beach', 'summer', 'jungle'], phrases: ['palm tree'], pattern: 'a tropical print of palm leaves and hibiscus flowers' },
  leaves: { stems: ['leaf', 'leaves', 'forest', 'nature', 'autumn', 'fall', 'vine', 'tree'], pattern: 'a print of scattered leaves' },
  hearts: { stems: ['heart', 'love', 'valentin', 'cute', 'kawaii'], pattern: 'a print of small scattered hearts' },
  butterfly: { stems: ['butterfl', 'moth'], pattern: 'a print of colourful butterflies' },
  paws: { stems: ['paw', 'paws', 'pet', 'pets', 'dog', 'dogs', 'puppy', 'puppies', 'cat', 'cats', 'kitten', 'kitty', 'kitties'], pattern: 'a print of little paw prints' },
  fruit: { stems: ['fruit', 'strawberr', 'banana', 'lemon', 'apple', 'watermelon', 'grape', 'peach', 'pineapple'], pattern: 'a print of bright cartoon fruit slices' },
  candy: { stems: ['candy', 'candies', 'sweet', 'lollipop', 'sprinkle', 'donut', 'doughnut', 'dessert', 'icecream', 'cupcake', 'cake'], phrases: ['ice cream'], pattern: 'a candy print of swirly lollipops, sprinkles and sweets' },
  food: { stems: ['pizza', 'burger', 'taco', 'sushi', 'fries', 'food', 'snack'], phrases: ['hot dog', 'hot dogs'], pattern: 'a print of little cartoon pizza slices, burgers and snacks' },
  ocean: { stems: ['ocean', 'sea', 'seas', 'wave', 'water', 'surf', 'aqua', 'underwater', 'shark', 'fish', 'marine'], pattern: 'a print of curling ocean waves' },
  clouds: { stems: ['cloud', 'sky', 'skies', 'heaven', 'dream'], pattern: 'a print of soft puffy clouds' },
  rainbow: { stems: ['rainbow', 'pride', 'colorful', 'colourful', 'multicolor', 'multicolour', 'spectrum'], pattern: 'bold rainbow bands of colour' },
  neon: { stems: ['neon', 'glow', 'synthwave', 'retro', 'vaporwave', 'arcade', 'laser'], pattern: 'a glowing neon grid of bright light lines' },
  circuit: { stems: ['circuit', 'tech', 'robot', 'cyber', 'hacker', 'digital', 'computer', 'futur'], pattern: 'a print of glowing circuit board traces' },
  pixel: { stems: ['pixel', 'voxel', 'block'], pattern: 'a pixel art pattern of chunky square pixels' },
  geometric: { stems: ['geometr', 'triangle', 'hexagon', 'shape', 'polygon', 'diamond', 'argyle', 'abstract'], pattern: 'a geometric print of interlocking triangles and diamonds' },
  marble: { stems: ['marble', 'stone', 'granite'], pattern: 'polished marble with soft veins' },
  gold: { stems: ['gold', 'luxury', 'rich', 'royal', 'king', 'queen', 'crown', 'bling'], pattern: 'shiny gold with an ornate baroque pattern' },
  ice: { stems: ['ice', 'icy', 'frozen', 'frost', 'snow', 'winter', 'christmas', 'xmas', 'arctic'], pattern: 'a frosty print of snowflakes and ice crystals' },
  crystal: { stems: ['crystal', 'gem', 'gems', 'jewel', 'amethyst', 'quartz'], pattern: 'a print of faceted glowing crystals' },
  splatter: { stems: ['paint', 'splat', 'splatter', 'drip', 'graffiti', 'street', 'urban', 'grunge'], pattern: 'bold paint splatters and drips' },
  sport: { stems: ['sport', 'jersey', 'football', 'soccer', 'basketball', 'team', 'athlet', 'varsity'], pattern: 'a sports jersey print of bold panels and side bands' },
  halloween: { stems: ['halloween', 'spooky', 'pumpkin', 'bat', 'bats', 'ghost', 'haunt'], pattern: 'a spooky print of small orange pumpkins, bats and crescent moons' },
  music: { stems: ['music', 'note', 'song', 'dj', 'beat'], pattern: 'a print of scattered music notes' },
  dinosaur: { stems: ['dino', 'jurassic', 'raptor', 'rex'], pattern: 'a print of cartoon dinosaurs' },
} as const satisfies Record<string, AiClothingPatternEntry>;
export type AiClothingPattern = keyof typeof AI_CLOTHING_PATTERNS;

/** An entry of AI_CLOTHING_MATERIALS: the theme words that name it, and our own words for the model. */
export interface AiClothingMaterialEntry {
  /** Lower-case a to z, as in AiClothingPatternEntry. */
  readonly stems: readonly string[];
  /** The fabric the model is asked to draw, its texture plainly visible. */
  readonly material: string;
  /** The fabric's own colour, used when the design has no palette (denim is denim blue). */
  readonly colours?: string;
}

/**
 * The materials of a clothing design (the owner's rule of 2026-12-10: "theme words must show in the pattern ("denim" =
 * denim texture)"): a fabric with a texture of its own, which the patterns of AI_CLOTHING_PATTERNS are printed on, or
 * which is the whole design when the theme names no pattern. src/ai/prompt.ts resolveClothingTheme reads the words of
 * the theme by the rule of AI_CLOTHING_PATTERNS (one table for both) and keeps the first material only, so a design is
 * one fabric with up to AI.clothingPrompt.maxPatterns patterns on it: "Urban Camo Denim" is an urban camouflage printed
 * on denim. The same safety rule: only the id goes on, and buildPrompt writes the `material` phrase, our own words.
 */
export const AI_CLOTHING_MATERIALS = {
  denim: { stems: ['denim', 'jean'], material: 'blue denim with a fine diagonal twill weave', colours: 'denim blue' },
  leather: { stems: ['leather', 'biker', 'punk', 'rock'], material: 'worn black leather with a fine natural grain and small metal studs', colours: 'black' },
  knit: { stems: ['knit', 'sweater', 'wool', 'cozy', 'cosy', 'jumper', 'cardigan'], material: 'a cosy chunky knit with clearly visible stitches' },
  corduroy: { stems: ['corduroy'], material: 'corduroy with soft raised vertical ribs' },
  velvet: { stems: ['velvet', 'velour'], material: 'soft velvet with a gentle sheen' },
  silk: { stems: ['silk', 'satin'], material: 'smooth silk satin with a soft sheen' },
  suede: { stems: ['suede'], material: 'soft suede with a fine velvety nap' },
  fur: { stems: ['fur', 'furry', 'fluff', 'fuzz', 'plush'], material: 'soft, fluffy faux fur' },
  canvas: { stems: ['canvas'], material: 'sturdy woven canvas' },
  tweed: { stems: ['tweed'], material: 'flecked woollen tweed' },
  linen: { stems: ['linen'], material: 'textured natural linen' },
  lace: { stems: ['lace', 'lacy'], material: 'delicate lace with fine openwork over a solid backing' },
  mesh: { stems: ['mesh', 'net', 'netting'], material: 'sporty mesh with small even holes over a solid backing' },
  sequin: { stems: ['sequin'], material: 'shimmering sequins covering the whole fabric' },
  metallic: { stems: ['metallic', 'chrome', 'foil'], material: 'shiny metallic foil fabric' },
  carbon: { stems: ['carbon'], material: 'a glossy carbon fibre weave', colours: 'black and dark grey' },
} as const satisfies Record<string, AiClothingMaterialEntry>;
export type AiClothingMaterial = keyof typeof AI_CLOTHING_MATERIALS;

/*
 * AI.timeoutMs and AI.outputCheck.retries, named here so that AI.modelRequestMs and AI.modelCreditHoldMs
 * below are derived from them, and WAIT_UNTIL_GRACE_MS: how long Cloudflare lets waitUntil work go on
 * after the client of the request went away (src/ai/service.ts untilSettled).
 */
const AI_MODEL_TIMEOUT_MS = 30_000;
const AI_OUTPUT_CHECK_RETRIES = 1;
const WAIT_UNTIL_GRACE_MS = 30_000;
/** The URL checks before a credit hold (resolver and Web Risk, 3 s each), composing, storing and charging the image. */
const AI_FINISH_MS = 30_000;
/** AI.modelRequestMs: every attempt's generation and output check at the timeout each, the waitUntil grace, finishing. */
const AI_MODEL_REQUEST_MS = (1 + AI_OUTPUT_CHECK_RETRIES) * 2 * AI_MODEL_TIMEOUT_MS + WAIT_UNTIL_GRACE_MS + AI_FINISH_MS;
/** Margin of a model hold over AI.modelRequestMs, for D1, R2 or the Worker's CPU being slower than usual. */
const AI_MODEL_HOLD_MARGIN_MS = 120_000;
/** AI.modelCreditHoldMs: AI.modelRequestMs and the margin, rounded up to whole minutes. */
const AI_MODEL_CREDIT_HOLD_MS = Math.ceil((AI_MODEL_REQUEST_MS + AI_MODEL_HOLD_MARGIN_MS) / 60_000) * 60_000;

export const AI = {
  /** The provider and model in production use; AI_PROVIDER ("workers-ai" or "mock") picks the provider. */
  provider: 'workers-ai:flux-2-klein-4b',
  model: 'flux-2-klein-4b' satisfies AiModelId,
  /** One model call (generation or check); a call still running after this answers 504 ai_timeout, never charged. */
  timeoutMs: AI_MODEL_TIMEOUT_MS,

  /* Sizes */
  coverSizes: AI_COVER_SIZES,
  gameSizes: AI_GAME_SIZES,
  /** The Roblox classic clothing template and what the model is asked for (AI_CLOTHING). */
  clothing: AI_CLOTHING,
  /** Free cover preview: the cover drawn at this width, with the preview mark. */
  previewCover: { width: 600, height: 315 },
  /** QR backgrounds are square; the free QR preview and the paid QR image. */
  qrBackground: { width: 1024, height: 1024 },
  qrPreviewSide: 600,
  qrPaidSide: 2048,
  /**
   * The display copy of a paid cover or QR code (docs/proposals/2026-12-next-change-plan.md Part 1 B, approved on
   * 2026-12-05): a baseline JPEG stored beside the PNG, which the tool pages and the dashboard show (preview_url);
   * downloads, "Open the image" and "Copy link" keep the PNG. A cover's copy is at the cover's own size, a QR code's at
   * qrSide (qrPaidSide halved, sampled from the pixels the PNG was made of, and kept only if it still decodes to its
   * URL). Encoded at `quality`; a copy larger than targetBytes is encoded once more at fallbackQuality and kept at
   * whatever size that gives. tests/ai-display-copy.test.ts holds every fixture's copy under targetBytes at `quality`.
   */
  displayCopy: { qrSide: 1024, targetBytes: 300 * 1024, quality: 85, fallbackQuality: 70 },

  /* Credits: 1 per final cover, regenerated cover or paid QR code. */
  creditsPerImage: 1,
  /**
   * How long a credit hold of a request that calls no model lasts (a cover or QR code on a reused
   * background), and the claim on a fixed cover id (signed cover URLs, bulk items). A request that
   * will charge an AI image holds creditsPerImage of the account's credits until its charge takes
   * them (src/ai/service.ts holdAiCredit), so parallel requests cannot all pass the credit check and
   * each make an image with one credit to pay for one. Every ending of the request deletes its hold
   * and its claim, also when the client goes away (the work runs on in waitUntil, about 30 s more).
   * A claim left by a Worker that stopped mid-request is taken over after this. It must be longer
   * than the slowest request: 2 attempts x 2 model calls x timeoutMs (30 s) = 120 s, plus composing
   * and storing the image.
   */
  creditHoldMs: 300_000,
  /**
   * The longest a request that calls the model can still be running, counted from its start (the time
   * its credit hold's expiry is counted from): every attempt's generation and output check at
   * timeoutMs each, (1 + outputCheck.retries) x 2 x 30 s = 120 s; the 30 s Cloudflare gives waitUntil
   * work after the client went away; and 30 s for the URL checks before the hold, composing, storing
   * and charging. 180 s with AI as it is. A live hold younger than this may belong to a request that is
   * still running; an older one belongs to a request that stopped before it finished, and the 503
   * credits_held then says until when it holds the credit (src/ai/service.ts creditsHeldError).
   */
  modelRequestMs: AI_MODEL_REQUEST_MS,
  /**
   * How long a credit hold of a request that calls the model lasts: modelRequestMs plus a margin of
   * 2 minutes (AI_MODEL_HOLD_MARGIN_MS: D1, R2 or the CPU slower than usual), rounded up to whole
   * minutes. 5 minutes with AI as it is. Such a hold ends through the charge or its request's own
   * release; it outlasts every request that may still be running, so parallel requests cannot both
   * reach the model on one credit. It is not longer: if its Worker stopped before the charge (killed,
   * or still at work 30 s after the client went away), that model call goes unpaid whatever the hold
   * length, and a longer hold would only keep the account's credit behind a "still being made" answer.
   * What such calls can cost is capped by the daily neuron budget and maxImagesPerAccountPerDay.
   * A tool page's run row (src/ai/runs.ts claimRun: one running paid request per account and tool) lasts the same, and
   * so does the bulk page's (one running batch start per account, src/ai/batches.ts startPageBatch), whose 409 names
   * these minutes.
   */
  modelCreditHoldMs: AI_MODEL_CREDIT_HOLD_MS,
  /**
   * How long a paid cover or QR code answers repeats of the request reference of the tool-page request that made it
   * (src/ai/service.ts onePaidImagePerRef): a repeat within this time of the image being made gets that image back with
   * nothing charged, and the reference cannot pay for a second image. Older images are not looked at, so a reference
   * sent again after this is treated as new. The owner's decision of 2026-12-05: 24 hours.
   */
  requestRefKeepMs: DAY_MS,
  /**
   * How long Cloudflare lets a request's waitUntil work go on after its client went away (src/ai/service.ts
   * untilSettled): the paid work of an AI image runs there, so a cover or QR code whose model call answered is
   * still stored and charged. 30 s; part of modelRequestMs.
   */
  waitUntilGraceMs: WAIT_UNTIL_GRACE_MS,
  /**
   * How long a request for a cover with a fixed id (a signed cover view, a bulk item) that did not get the
   * claim on that id waits for the request that has it (src/ai/service.ts waitForClaimedCover): as long as
   * the holder may run, every attempt's two model calls (generation and check) at timeoutMs each, and 10 s to
   * compose, store and charge the cover. 130 s with AI as it is.
   */
  claimWaitMs: (1 + AI_OUTPUT_CHECK_RETRIES) * 2 * AI_MODEL_TIMEOUT_MS + 10_000,
  /**
   * Retry-After, in seconds, of a 503 ai_busy that clears in a moment (src/ai/service.ts): credits_held while
   * a hold may belong to a request still running (and the least Retry-After of one held by a request that
   * stopped), and cover_in_progress (another request is making the same cover, or has just failed to).
   */
  busyRetryAfterSeconds: 10,
  /**
   * Whether the Free plan's monthly allowance pays for AI images. false: only top-up credits do on
   * the Free plan (each image costs real money and Free accounts cost nothing to make); Starter and
   * Pro pay from their monthly allowance, then from top-ups. The owner's choice to confirm.
   */
  freePlanAllowance: false,

  /* Free previews (no account): Turnstile, and these per client (IPv4 address or IPv6 /64) per UTC day. */
  freePreviewsPerIpPerDay: 3,
  /** Previews of one page (the checked page's URL, or the QR code's URL) per client per UTC day. */
  freePreviewsPerPagePerIpPerDay: 1,
  /** Free previews and the backgrounds behind them (so buying reuses that exact background) are kept this long. */
  freePreviewTtlMs: DAY_MS,
  /** An account's generated backgrounds (reusable with background_id) and its uploads are kept this long. */
  backgroundTtlMs: DAY_MS,
  uploadTtlMs: DAY_MS,
  /**
   * A full-size cover or QR code (with its SVG) whose charge never completed, and that is still not paid for (src/ai/storage.ts
   * paidSql), is deleted by the daily cleanup once it is this many days old (src/ai/storage.ts deleteUnpaidAiImages). The
   * owner's decision of 2026-12-01: "Unpaid AI images: approved. Delete them after 7 days, with the charge-code guard so a
   * deleted image can never be charged" (the guard: src/lib/quota.ts LABEL_LEDGER_PLAN_AI_SQL). The privacy policy and the
   * terms print it (site token ai.unpaidKeepDays). Longer than any live charge (creditHoldMs) and the same as the Free
   * plan's cache days, so the image and its stale 'pending' ledger row go at about the same time.
   */
  unpaidImageKeepDays: 7,

  /* Spend cap (estimated neurons per UTC day, D1). AI_DAILY_NEURON_BUDGET and AI_FREE_DAILY_NEURON_BUDGET override. */
  dailyNeuronBudget: 200_000,
  freeDailyNeuronBudget: 20_000,
  /** SUPPORT_EMAIL is told when a budget reaches these percentages, once per budget, percentage and UTC day. */
  budgetAlertPercents: [80, 100],
  /** Images generated per account per UTC day (covers, QR backgrounds, retries included). Owner's decision of 2026-11-28: 100. */
  maxImagesPerAccountPerDay: 100,
  /**
   * Logo and reference uploads per account per UTC day (POST /api/ai/uploads). Counted before the upload's
   * image check, so a refused upload counts too (a loop cannot drain the daily budget). Uploading needs a
   * Starter or Pro plan or credits for an AI image, and costs no credit (owner's decision of 2026-11-28).
   */
  maxUploadsPerAccountPerDay: 20,
  /**
   * How long the daily counters of the output check are kept (tool_usage buckets "ai-check:{YYYY-MM-DD}:{kind}:{event}",
   * src/ai/checks.ts): generations, first images refused (each followed by the one retry), retries that passed and
   * retries refused (422 unclean_output), per kind (cover, header, qr, icon, thumbnail, shirt, pants). GO-LIVE-AI.md has the query.
   */
  retryLogDays: 400,

  /* Prompt words. Nothing else reaches the model: no title, description, URL or file name. */
  styles: {
    'soft-gradient': 'soft smooth colour gradients with gentle blurred light, calm and airy',
    geometric: 'clean geometric shapes, circles, triangles and bands with crisp edges',
    'paper-cut': 'layered paper-cut craft style with soft drop shadows between the layers',
    watercolor: 'loose watercolour washes on textured paper, soft edges and light bleeding colour',
    'neon-night': 'glowing neon light lines on a dark night background, soft glow',
    'bold-flat': 'bold flat vector illustration with large simple shapes and no gradients',
    'grain-minimal': 'minimal composition with fine film grain, lots of calm empty space',
    'photo-texture': 'close-up photographic texture with shallow depth of field',
  } satisfies Record<AiStyle, string>,
  motifs: {
    'abstract-shapes': 'soft abstract shapes',
    waves: 'gentle ocean waves',
    leaves: 'green leaves and stems',
    flowers: 'simple flowers and petals',
    citrus: 'slices of citrus fruit',
    'coffee-beans': 'roasted coffee beans',
    mountains: 'layered mountain ridges',
    'desert-dunes': 'rolling sand dunes',
    forest: 'tall forest trees',
    'city-lines': 'abstract city skyline lines',
    circuits: 'abstract circuit board traces and nodes',
    clouds: 'soft clouds in the sky',
    stars: 'scattered stars and small planets',
    tiles: 'patterned ceramic tiles',
    bubbles: 'floating translucent bubbles',
    ribbons: 'flowing silk ribbons',
    prisms: 'glass prisms and light refractions',
    'sun-rays': 'warm sun rays',
    snowflakes: 'delicate snowflakes',
  } satisfies Record<AiMotif, string>,
  /** motif "auto": the first motif, in this order, with a word of the title that starts with one of its stems. */
  motifKeywords: {
    circuits: ['tech', 'software', 'code', 'coding', 'developer', 'api', 'data', 'program', 'engineer', 'javascript', 'python', 'web', 'app', 'startup', 'saas', 'ai'],
    waves: ['ocean', 'sea', 'beach', 'surf', 'water', 'swim', 'sail', 'boat', 'wave'],
    leaves: ['garden', 'plant', 'eco', 'sustainab', 'nature', 'leaf', 'leaves', 'green'],
    flowers: ['flower', 'bloom', 'floral', 'spring', 'rose'],
    citrus: ['lemon', 'orange', 'lime', 'fruit', 'juice', 'fresh', 'summer'],
    'coffee-beans': ['coffee', 'cafe', 'espresso', 'latte', 'breakfast'],
    mountains: ['mountain', 'hike', 'hiking', 'travel', 'adventure', 'outdoor', 'climb', 'ski'],
    'desert-dunes': ['desert', 'sand', 'dune'],
    forest: ['forest', 'wood', 'tree', 'camp'],
    'city-lines': ['city', 'urban', 'architect', 'building', 'estate', 'property'],
    // stars before clouds: "night sky" drew a daytime cloud on staging (28 Nov).
    stars: ['night', 'star', 'space', 'astronom', 'launch', 'rocket'],
    clouds: ['cloud', 'weather', 'sky', 'dream'],
    // There is no paper-stack motif any more: stacked sheets look like documents, and they caused every
    // document_or_form refusal of the staging samples (5 of 23 generations, 28 Nov).
    tiles: ['design', 'pattern', 'home', 'interior', 'kitchen'],
    bubbles: ['clean', 'soap', 'bath', 'fizz'],
    ribbons: ['event', 'gift', 'party', 'celebrat', 'anniversar'],
    prisms: ['light', 'glass', 'crystal', 'physics', 'science'],
    'sun-rays': ['sun', 'morning', 'energy', 'solar'],
    snowflakes: ['winter', 'snow', 'christmas', 'frost'],
  } satisfies Partial<Record<AiMotif, readonly string[]>>,
  /** motif "auto" with no keyword in the title. */
  defaultMotif: 'abstract-shapes' satisfies AiMotif,
  layouts: {
    // Staging samples of 28 Nov: "the left half is plain and empty" made the model draw a flat panel with a hard edge.
    left: 'wide composition: the motif sits on the right side and fades softly towards the left, where the same background continues smooth, dark and uncluttered; no panels, no borders, no hard edges',
    center: 'wide composition: the motif around the edges, fading softly into a smooth, uncluttered centre; no panels, no frames, no borders, no hard edges',
  } satisfies Record<AiLayout, string>,
  // "a decorative frame" gave an ornate carved picture frame on staging (28 Nov), close to a certificate's look.
  qrLayout: 'square composition: the motif fills the edges as a loose pattern, fading softly into a large plain, light centre; not a picture frame, no border lines',
  /**
   * The prompt of a game image (AI_GAME_SIZES), its own (owner's change of 2026-12-10: "Game pages get their own prompt:
   * vivid, saturated, high-contrast game-style scene, dynamic angle, bold lighting, blocky/stylised 3D look. No calm
   * gradients."): the scenes of AI_GAME_SCENES that the title's words name (or `fallbackScene`), this style, the
   * lighting rule, vivid colours (with the palette's colour words), a composition, and negativeSuffix. No style or motif
   * of `styles` and `motifs` above. Composition: `full` for an image without a title (the picture is the whole image);
   * with a title, `thumbnail` (wide) keeps the empty area for the text where the layout puts it (left half or centre),
   * and `icon` (square) is a full-frame scene too: "the left half shows only open sky and darker distant scenery" drew a
   * dark left half meeting the bright scene at a hard seam on staging (owner's fix of 2026-12-10: "Icons: remove the hard
   * left seam"), so an icon's text reads by its own soft shadow (src/ai/compose.ts), not by an empty, darker half.
   */
  gamePrompt: {
    /** At most this many scenes of the title's words, in the title's order. */
    maxScenes: 4,
    /** A title with no word of AI_GAME_SCENES, or no title. */
    fallbackScene: 'a vivid adventure world of floating blocky islands, glowing gems, waterfalls and a winding path',
    style:
      'vivid, saturated, high-contrast video game key art in a stylised blocky 3D look with chunky shapes and toy-like materials, seen from a dynamic low camera angle with strong perspective, under bold dramatic lighting with bright rim light and crisp shadows',
    /**
     * Every game image (owner's fix of 2026-12-10: "Zombie Escape: brighter. Moonlight plus warm fire or street lights,
     * not all green."): bright, readable light with warm and cool accents, never one colour washed over the scene.
     */
    lighting:
      'bright, readable lighting across the whole scene with both warm and cool light accents, every part clearly visible, and a full range of colours instead of a wash of one single colour',
    colours: 'vivid, saturated colours with strong contrast between warm and cool tones',
    original: 'Original artwork, not from any existing game, film or brand.',
    full: 'the scene fills the whole frame with a clear centre of interest and depth from foreground to background; no panels, no borders, no hard edges',
    thumbnail: {
      left: 'wide composition: the main action sits in the right half; the left half shows only open sky and darker distant scenery of the same world, uncluttered; no panels, no borders, no hard edges',
      center: 'wide composition: the action frames the left and right edges; the centre shows only open sky and darker distant scenery of the same world, uncluttered; no panels, no frames, no borders, no hard edges',
    } satisfies Record<AiLayout, string>,
    icon: {
      left: 'square composition: one continuous scene fills the whole frame, brightly and evenly lit from edge to edge, with the main subject a little right of centre; no panels, no borders, no hard edges',
      center: 'square composition: one continuous scene fills the whole frame, brightly and evenly lit from edge to edge, with the main subjects around the edges; no panels, no frames, no borders, no hard edges',
    } satisfies Record<AiLayout, string>,
  },
  gameScenes: AI_GAME_SCENES,
  /**
   * The prompt of a clothing design (AI_CLOTHING; round 2 of 2026-12-10): an all-over print of the patterns of
   * AI_CLOTHING_PATTERNS that the theme's words name (or `fallbackPattern`), printed on the material of
   * AI_CLOTHING_MATERIALS the theme names, if any (the owner's rule of 2026-12-10: "theme words must show in the
   * pattern"; a material alone is the whole design), this style (`materialStyle` with a material), colours (the palette's
   * colour words; without a palette, the entries' own colours where they have them), a composition that fills the whole
   * picture evenly (it is cut into the template's regions, which wrap round the avatar: src/ai/compose.ts
   * composeClothing), and negativeSuffix. No style, motif or layout of a cover.
   */
  clothingPrompt: {
    /** At most this many patterns of the theme's words, in the theme's order (more than two made a muddle), and one material. */
    maxPatterns: 2,
    /** A theme with no word of AI_CLOTHING_PATTERNS or AI_CLOTHING_MATERIALS, or no theme. */
    fallbackPattern: 'a bold abstract print of overlapping shapes and bands',
    style: 'a flat, crisp textile print for the clothing of a video game avatar, with clean bold shapes and even detail, seen straight on under flat, even light',
    /** The style of a design with a material: the fabric's texture shows, and a print on it keeps its clean shapes. */
    materialStyle:
      "a crisp, detailed textile for the clothing of a video game avatar, with the fabric's texture clearly visible everywhere and any print on it in clean bold shapes, seen straight on under flat, even light",
    /** After the patterns printed on a material. */
    textureShows: "The fabric's texture shows clearly through the print.",
    colours: 'vivid colours with strong contrast',
    composition:
      'the print covers the whole picture evenly from edge to edge at the same scale everywhere, with no single centre of interest; flat fabric only, not a garment, no folds, no seams, no mannequin, no borders, no frames',
    /** The composition of a material with no pattern. */
    materialComposition:
      'the fabric covers the whole picture evenly from edge to edge at the same scale everywhere, with no single centre of interest; flat fabric only, not a garment, no folds, no seams, no mannequin, no borders, no frames',
    original: 'Original artwork, not from any existing game, film or brand.',
  },
  clothingPatterns: AI_CLOTHING_PATTERNS,
  clothingMaterials: AI_CLOTHING_MATERIALS,
  /**
   * Names a game image's text may not hold (round 1 of 2026-12-10: "Original art only, block brand and character
   * names"): games, brands and well-known characters. src/ai/names.ts blockedNameIn matches them case-insensitively as
   * whole words (a name of several words as those words in a row), after folding accents and common look-alike digits,
   * and src/ai/service.ts createGameImage refuses such a text with 400 before any credit hold or model call. A word
   * that is also an everyday word (Midas, Sonic) is refused too: the owner's list names it. "Drift" and "Raven" were
   * taken out on 2026-12-10 at the owner's request: common words, and drift games are a big Roblox genre.
   */
  blockedNames: [
    'Roblox', 'Robux', 'Fortnite', 'Epic Games', 'Minecraft', 'Mojang', 'Microsoft', 'Nintendo', 'Mario', 'Pokemon',
    'Pikachu', 'Sonic', 'Disney', 'Marvel', 'Mickey Mouse', 'Spider-Man', 'Spiderman', 'Batman', 'Superman', 'SpongeBob',
    'Naruto', 'Goku', 'Jonesy', 'Peely', 'Fishstick', 'Midas', 'Meowscles', 'Cuddle Team Leader',
  ],
  /** Appended to every prompt. */
  negativeSuffix:
    'No text, no letters, no words, no numbers, no logos, no watermarks, no signatures, no people, no faces, no hands, no bodies, no documents, no forms, no screens, no user interfaces.',
  /** Palette: up to this many colours, #rrggbb only. */
  maxPaletteColours: 3,

  /* Text drawn on a cover by Satori (never by the model): characters (code points). */
  maxChars: { title: 120, description: 200, siteName: 60, alt: 300 },
  /** The theme of a clothing design (AI_CLOTHING): never drawn and never sent to the model, only read for its words. */
  maxThemeChars: 60,

  /* Checks on images */
  outputCheck: {
    /** Every generated background is checked before it is used; off only for an operator's experiment. */
    enabled: true,
    model: '@cf/mistralai/mistral-small-3.1-24b-instruct',
    /**
     * Model calls per image: the first generation and this many retries with a new seed. A retry happens only when
     * this check refuses the image; Workers AI's own refusal (3030, content_flagged), an error or a timeout of
     * either model ends the request at once (owner's decision of 2026-11-28: keep the single retry).
     */
    retries: AI_OUTPUT_CHECK_RETRIES,
    maxTokens: 200,
    question:
      'Inspect this image. Answer with JSON only, no prose: {"readable_text": true|false, "human_face": true|false, "person_or_body": true|false, "brand_logo": true|false, "document_or_form": true|false, "nudity": true|false}. readable_text is true if any readable letters, words or numbers appear.',
    /** A generated background is refused when any of these is true (an answer that does not parse, or that leaves one out, is a refusal too). */
    rejectWhen: ['readable_text', 'document_or_form', 'human_face', 'person_or_body', 'brand_logo', 'nudity'],
    /** Uploads: a reference image is checked like a background, without text; a logo may show its own name and mark. */
    rejectUploadWhen: {
      reference: ['document_or_form', 'human_face', 'person_or_body', 'brand_logo', 'nudity'],
      logo: ['document_or_form', 'human_face', 'person_or_body', 'nudity'],
    },
    /**
     * Neurons counted against the daily budget per check. Measured on staging on 28 Nov 2026
     * (aiInferenceAdaptiveGroups, 23 checks): 26.5 for a 1200x400 header, 38.0 for a cover and 49.8 for a
     * QR background. 50 covers the largest.
     */
    estimatedNeurons: 50,
  },
  /** Reference images are experimental (the trial showed weak style steering): off until switched on here. */
  referencesEnabled: false,
  uploads: {
    types: ['image/png', 'image/jpeg'],
    maxReferenceBytes: 300 * 1024,
    maxReferenceSide: 512,
    maxReferences: 3,
    maxLogoBytes: 300 * 1024,
    maxLogoSide: 1024,
    /** Largest multipart body of POST /api/ai/uploads. */
    maxRequestBytes: 320 * 1024,
  },
  /** JSON body of every AI route. */
  maxRequestBodyBytes: 16 * 1024,

  /* Tool 3: QR codes */
  qr: {
    maxUrlChars: 512,
    /** Error correction Q (25% of the code may be damaged), a quiet zone of 4 modules on a solid light plate. */
    ecc: 'Q',
    quietZoneModules: 4,
    /** Dark modules against the plate, WCAG contrast ratio. */
    minContrast: 7,
    /** The code's modules take at least this share of the image width. */
    minWidthFraction: 0.42,
    /** Scans at full size and at this fraction of it must decode to exactly the encoded URL. */
    verifyScale: 1 / 3,
    /**
     * Print sizes (/tools/ai-qr-code-art, /docs/ai-images): the smallest printed width of one module (square of the
     * code), in millimetres, and the link length in characters above which the pages give the larger widths. Set
     * with the owner's phone scan of 2026-12-01 (every test code read on an iPhone and an Android phone, printed on
     * A4 and on screen). The widths themselves are computed from the code (scripts/ai-site-tokens.ts qrPrintFloors).
     */
    printModuleMm: 0.5,
    printLongLinkChars: 240,
  },
  /** URL shorteners refused as QR targets (the host or a parent domain). Fixed list. */
  shorteners: [
    'bit.ly', 'bitly.com', 'tinyurl.com', 't.co', 'goo.gl', 'ow.ly', 'is.gd', 'v.gd', 'buff.ly', 'rebrand.ly', 'cutt.ly',
    'shorturl.at', 'tiny.cc', 'rb.gy', 'bl.ink', 't.ly', 's.id', 'lnkd.in', 'qrco.de', 'qr.net', 'qrs.ly', 'shorte.st',
    'adf.ly', 'bc.vc', 'clck.ru', 'u.to', 'x.co', 'tr.im', 'soo.gd', 'trib.al', 'db.tt', 'youtu.be', 'amzn.to', 'fb.me',
    'shorturl.com', 'urlz.fr', 'git.io', 'surl.li', 'tiny.one', 'short.gy',
  ],
  urlSafety: {
    /** Cloudflare's security resolver (DNS over HTTPS): blocked domains answer 0.0.0.0 with EDE 16 "Censored". */
    resolverUrl: 'https://security.cloudflare-dns.com/dns-query',
    resolverTimeoutMs: 3000,
    /** Google Web Risk Lookup API, used only when WEB_RISK_API_KEY is set. */
    webRiskUrl: 'https://webrisk.googleapis.com/v1/uris:search',
    webRiskThreatTypes: ['MALWARE', 'SOCIAL_ENGINEERING', 'UNWANTED_SOFTWARE'],
    webRiskTimeoutMs: 3000,
  },
  abuse: {
    maxReasonChars: 1000,
    maxTargetChars: 600,
    /** Reports per client per UTC day. */
    reportsPerIpPerDay: 10,
    /**
     * Refusal and report rows are kept this long (90 days, Ahmad's decision of 2026-11-30, with privacy draft 14: the
     * copy of a report in the support mailbox goes at the latest after the same number of days).
     */
    retentionDays: 90,
  },

  /* Tool 2: brand presets, bulk covers and signed cover URLs */
  /** Brand presets per account. */
  maxPresetsPerAccount: 20,
  /** A preset's name, in characters (code points). */
  maxPresetNameChars: 60,
  /**
   * Covers one bulk job may hold: CSV rows or JSON items. Equal to maxImagesPerAccountPerDay since the owner's cap of
   * 100 a day (28 Nov 2026): a larger job would run for days against the cap and outlive the queue's retention.
   */
  maxBulkItems: 100,
  /** Items read from an RSS or Atom feed: the first ones in the feed. */
  maxFeedItems: 100,
  /** Unfinished bulk jobs (queued, running or paused) per account at once. */
  maxActiveBatchesPerAccount: 2,
  /**
   * How long, after it was first sent again, a bulk item waits for credits held by the account's other
   * AI images before its job pauses (paused_no_credits, reason credits_held; src/ai/batches.ts
   * waitForHeldCredits): two holds of a request that calls the model (modelCreditHoldMs), so a hold
   * left by a request that stopped (it ends by itself) is always waited out, and holds that other
   * requests keep taking do not keep the job waiting for ever. 10 minutes with AI as it is.
   */
  bulkHeldCreditsWaitMs: 2 * AI_MODEL_CREDIT_HOLD_MS,
  /**
   * A job the bulk page started that no queue delivery has claimed yet (started_at still empty) this long after it was
   * stored has its queued items' messages sent again when a repeat of its start finds it (src/ai/batches.ts
   * startPageBatch, C11 of docs/proposals/2026-12-next-change-plan.md), at most once per this time per job. Each item's
   * claim still makes its cover once. About 2 minutes: queue deliveries normally start within seconds.
   */
  bulkUnclaimedResendMs: 2 * 60_000,
  /** Largest JSON body of POST /api/ai/batches and /v1/ai/batches (a CSV of AI.maxBulkItems rows fits). */
  maxBatchRequestBytes: 2 * 1024 * 1024,
  /** A link of a bulk item (not fetched; shown with its cover), in characters. */
  maxItemUrlChars: 2048,
  /** The feed fetch (src/inspect's guarded fetcher): one time budget for DNS, redirects and body, and the bytes read. */
  feed: { timeoutMs: 5000, maxBytes: 2 * 1024 * 1024 },
  /** Bulk jobs per page of GET .../ai/batches, when the request does not say, and at most. */
  batchListDefaultLimit: 20,
  batchListMaxLimit: 100,
  /**
   * GET /v1/ai/cover/{siteId}.png?preset=&title=&description=&sig=: the longest path and query, and
   * how long the charge of a signed cover is remembered (a cover whose plan mark changes is made
   * again without a new charge for that long; the same days as CHARTS.chargeMemoryDays).
   */
  /**
   * refusalMemoryHours: a signed cover whose generation was refused (content_flagged, unclean_output) answers the same
   * 422 from memory for this long, without a new model call. On staging (28 Nov) a refused signed URL generated again on
   * every view. The memory key includes the preset's last change, so editing the preset allows a new try at once.
   */
  signedCover: { maxUrlChars: 4096, chargeMemoryDays: 400, refusalMemoryHours: 24 },
} as const;
