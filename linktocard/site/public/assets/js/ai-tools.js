// Shared code of the AI image tools (site feature "ai"). Each page loads its own script, which
// imports this module: ai-cover.js (/tools/og-image-generator), ai-qr.js (/tools/ai-qr-code-art),
// ai-bulk.js (/tools/bulk-blog-covers), ai-game.js (/tools/roblox-thumbnail-maker,
// /tools/fortnite-thumbnail-maker) and ai-clothing.js (/tools/roblox-clothing-maker); the dashboard's AI images tab
// (dashboard/ai.js) uses it too.
//
// Routes (src/routes/ai.ts; every JSON error is { error: { code, message, details? } }, and every AI
// route answers 503 not_configured while AI_ENABLED is off):
//   POST /api/tools/ai/cover-preview  public  { check_id?, url?, title, description?, site_name?, style,
//                                               palette?, motif?, layout?, turnstile_token }
//                                     -> { preview_id, image_url, width, height, expires_at, background_id, style, motif, layout }
//   POST /api/ai/covers               session { background_id?, title, ..., preset_id?, logo_id?, size?, request_ref? }
//                                     -> { id, url, preview_url?, width, height, size, background_id, credits_used, meta_tags, created_at, usage }
//   POST /api/tools/ai/qr-preview     public  { url, style, palette?, motif?, turnstile_token }
//                                     -> { preview_id, image_url, width, height, verified, attempt, encoded_url, expires_at, background_id }
//   POST /api/ai/qr                   session { url, style, palette?, motif?, background_id?, request_ref? }
//                                     -> { id, png_url, svg_url, preview_url?, width, height, verified, attempt, encoded_url, credits_used, usage }
//                                     Both paid routes (src/ai/service.ts onePaidImagePerRef, src/ai/runs.ts): a request_ref
//                                     pays for one image, so a repeat of a request that made its image gets that image back
//                                     with "replayed": true (no meta_tags, no encoded_url) and nothing charged, and one that
//                                     paid for another image is 409 conflict request_ref_used; and an account runs one such
//                                     request per tool at a time, so another is 409 conflict request_in_progress, which names
//                                     the running one (details: tool, request_ref, started_at, ends_at, running_ms). preview_url
//                                     is the image's JPEG display copy, when it has one: the frame shows it, the links the PNG.
//   POST /api/ai/game-images          session { game, size?, title?, style, palette?, motif?, layout?, request_ref? }
//                                     -> { id, url, preview_url?, width, height, game, size, credits_used, created_at, usage }
//                                     The cover's paid path with the size as its tool (icon, thumbnail) and the size's
//                                     credits (GET /api/config ai.game_sizes); a title naming a game, brand or character
//                                     is 400 invalid_request (details.reason blocked_name) before anything is held.
//   POST /api/ai/clothing             session { clothing, theme?, palette?, request_ref? }
//                                     -> { id, url, preview_url?, width, height, clothing, credits_used, created_at, usage }
//                                     The same paid path with the clothing type as its tool (shirt, pants), one image's
//                                     credits, a 585 x 559 PNG transparent outside the template's regions; a theme naming a
//                                     game, brand or character is 400 invalid_request (details.reason blocked_name).
//   POST /api/ai/uploads              session multipart: file, purpose ('logo'), rights_confirmed=true -> { id, width, height, expires_at }
//   GET /api/ai/assets, DELETE /api/ai/assets/{id}                session (each image: ..., request_ref, credits_used, charged_to,
//                                     preview_url?; and `running`, the account's running cover and QR requests, read with them)
//   GET/POST /api/ai/presets, PATCH/DELETE /api/ai/presets/{id}   session
//   POST /api/ai/batches              session { preset_id, source: { rss_url } | { csv } | { items }, site_name?, request_ref? }
//                                     -> 202 the batch it created; 200 with replayed_by "request_ref" (the batch its reference
//                                     created) or "same_covers" (an unfinished batch of the same covers, or the one its
//                                     reference was tied to), nothing created or charged; 409 conflict request_in_progress
//                                     while another start of the account runs (one at a time), request_ref_used for its
//                                     reference with another body (src/ai/batches.ts startPageBatch)
//   GET /api/ai/batches, GET /api/ai/batches/{id}, GET /api/ai/batches/{id}/zip; GET /api/ai/batches?request_ref= the
//                                     look of a start: { batches: [its batch, if any], running: [the running start], matched }
//   POST /api/tools/ai/report         public  { url_or_id, reason, email? } -> 202
//   GET /api/config                   { ai: { enabled, turnstile_site_key, free_previews, styles, motifs, ... } }
//                                     free_previews false: no Turnstile here yet, so every free preview answers
//                                     503 not_configured (details.reason turnstile_not_configured); credits still work
//   GET /api/me                       the signed-in account and its usage (401 when signed out); while AI is on, ai_running:
//                                     the account's running cover and QR requests ({ tool, request_ref, running_ms, ... })
//
// What the visitor types, and everything the server sends back, is only ever set as a form value,
// an attribute or textContent, never parsed as HTML.

export const API = {
  coverPreview: '/api/tools/ai/cover-preview',
  covers: '/api/ai/covers',
  gameImages: '/api/ai/game-images',
  clothing: '/api/ai/clothing',
  qrPreview: '/api/tools/ai/qr-preview',
  qr: '/api/ai/qr',
  uploads: '/api/ai/uploads',
  assets: '/api/ai/assets',
  presets: '/api/ai/presets',
  batches: '/api/ai/batches',
  report: '/api/tools/ai/report',
  config: '/api/config',
  me: '/api/me',
};

export const TURNSTILE_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

const HEX = /^#[0-9a-f]{6}$/;

/** Up to `max` colours as #rrggbb in lower case, without repeats; anything else is dropped. */
export function paletteOf(values, max) {
  const out = [];
  for (const value of values) {
    const hex = String(value ?? '').trim().toLowerCase();
    if (HEX.test(hex) && !out.includes(hex)) out.push(hex);
    if (out.length >= max) break;
  }
  return out;
}

/** A text field's value, trimmed; undefined when empty, so an optional field is left out of the request. */
function optional(value) {
  const text = String(value ?? '').trim();
  return text === '' ? undefined : text;
}

/** Drops undefined entries, so the JSON carries only what the visitor filled in. */
function compact(object) {
  return Object.fromEntries(Object.entries(object).filter(([, value]) => value !== undefined));
}

const paletteField = (values, max) => {
  const palette = paletteOf(values.palette ?? [], max);
  return palette.length > 0 ? palette : undefined;
};

/** The body of POST /api/tools/ai/cover-preview from the cover form's values. */
export function coverPreviewRequest(values, turnstileToken, maxPalette) {
  return compact({
    check_id: optional(values.check_id),
    url: optional(values.url),
    title: optional(values.title),
    description: optional(values.description),
    site_name: optional(values.site_name),
    style: values.style,
    palette: paletteField(values, maxPalette),
    motif: optional(values.motif),
    layout: values.layout === 'center' ? 'center' : 'left',
    turnstile_token: turnstileToken,
  });
}

/** The body of POST /api/tools/ai/qr-preview from the QR form's values. */
export function qrPreviewRequest(values, turnstileToken, maxPalette) {
  return compact({
    url: String(values.url ?? '').trim(),
    style: values.style,
    palette: paletteField(values, maxPalette),
    motif: optional(values.motif),
    turnstile_token: turnstileToken,
  });
}

/** The body of POST /api/ai/covers (signed in) from the cover form's values and, when it buys a preview, its background_id. */
export function coverRequest(values, maxPalette) {
  return compact({
    background_id: optional(values.background_id),
    title: String(values.title ?? '').trim(),
    description: optional(values.description),
    site_name: optional(values.site_name),
    style: values.style,
    palette: paletteField(values, maxPalette),
    motif: optional(values.motif),
    layout: values.layout === 'center' ? 'center' : 'left',
    preset_id: optional(values.preset_id),
    logo_id: optional(values.logo_id),
    size: values.size === 'header' ? 'header' : undefined,
  });
}

/**
 * The body of POST /api/ai/game-images (signed in) from a game page's form: its game, the size chosen (a page with one
 * size sends it as a hidden field), the optional title, the colours and the layout. No style or motif: a game image has
 * its own prompt (src/config.ts AI.gamePrompt), its scenes from the title's words, and the server takes neither field.
 */
export function gameRequest(values, game, maxPalette) {
  return compact({
    game,
    size: values.size === 'icon' ? 'icon' : 'thumbnail',
    title: optional(values.title),
    palette: paletteField(values, maxPalette),
    layout: values.layout === 'center' ? 'center' : 'left',
  });
}

/**
 * The body of POST /api/ai/clothing (signed in) from the clothing maker's form: the type chosen, the optional theme
 * (the server reads only its words, for patterns and a material of fixed tables: AI_CLOTHING_PATTERNS,
 * AI_CLOTHING_MATERIALS) and the colours.
 */
export function clothingRequest(values, maxPalette) {
  return compact({
    clothing: values.clothing === 'pants' ? 'pants' : 'shirt',
    theme: optional(values.theme),
    palette: paletteField(values, maxPalette),
  });
}

/** The body of POST /api/ai/qr (signed in). */
export function qrRequest(values, maxPalette) {
  return compact({
    url: String(values.url ?? '').trim(),
    style: values.style,
    palette: paletteField(values, maxPalette),
    motif: optional(values.motif),
    background_id: optional(values.background_id),
  });
}

/** The body of POST and PATCH /api/ai/presets from the preset form's values. */
export function presetRequest(values, maxPalette) {
  return compact({
    name: String(values.name ?? '').trim(),
    style: values.style,
    palette: paletteOf(values.palette ?? [], maxPalette),
    motif: optional(values.motif) ?? 'auto',
    layout: values.layout === 'center' ? 'center' : 'left',
    size: values.size === 'header' ? 'header' : 'cover',
    logo_id: values.logo_id === null ? null : optional(values.logo_id),
  });
}

/** The body of POST /api/ai/batches: exactly one source, the feed address first, then the CSV text. */
export function batchRequest(presetId, values) {
  const rssUrl = optional(values.rss_url);
  const csv = optional(values.csv);
  const source = rssUrl !== undefined ? { rss_url: rssUrl } : csv !== undefined ? { csv } : Array.isArray(values.items) ? { items: values.items } : undefined;
  return compact({ preset_id: presetId, source });
}

/** The body of POST /api/tools/ai/report. */
export function reportRequest(values) {
  return compact({ url_or_id: String(values.url_or_id ?? '').trim(), reason: String(values.reason ?? '').trim(), email: optional(values.email) });
}

/** Text from a stored check, cut like the server cuts it (src/ai/service.ts cut): at most `max` code points. */
export function cutText(text, max) {
  const clean = String(text ?? '').replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').replace(/\s+/g, ' ').trim();
  const points = Array.from(clean);
  return points.length <= max ? clean : `${points.slice(0, max - 3).join('').trimEnd()}...`;
}

/** The first title of a CSV text (header row "title,..."), for the free preview of a batch. */
export function firstCsvTitle(text) {
  const rows = [];
  let row = [''];
  let quoted = false;
  const source = String(text ?? '').replace(/^﻿/, '');
  for (let i = 0; i < source.length && rows.length < 2; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') {
        row[row.length - 1] += '"';
        i++;
      } else if (char === '"') quoted = false;
      else row[row.length - 1] += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') row.push('');
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i++;
      if (row.some((cell) => cell.trim() !== '')) rows.push(row);
      row = [''];
    } else row[row.length - 1] += char;
  }
  if (rows.length < 2 && row.some((cell) => cell.trim() !== '')) rows.push(row);
  const header = (rows[0] ?? []).map((cell) => cell.trim().toLowerCase());
  const column = header.indexOf('title');
  if (column === -1 || rows.length < 2) return '';
  return String(rows[1][column] ?? '').trim();
}

/* ------------------------------------------------------------------ errors */

/** Why a QR link was refused (details.reason of 422 url_refused, src/ai/url-safety.ts), in our words. */
export const URL_REASONS = {
  not_http: 'A QR code here can only hold an http:// or https:// address.',
  invalid_url: 'This is not a valid web address. Check it for typing mistakes.',
  too_long: 'The address is too long for a QR code here. Use a shorter address for the same page.',
  credentials: 'Addresses with a user name or password in them are not accepted.',
  ip_address: 'Addresses with an IP address instead of a domain name are not accepted.',
  not_public_host: 'The address must use a public domain name.',
  shortener: 'Short links are not accepted. Use the address the short link leads to.',
  blocked_domain: 'This domain is listed as unsafe, so no QR code is made for it.',
  blocked_url: 'This address is listed as unsafe, so no QR code is made for it.',
  no_such_domain: 'This domain does not exist. Check the address for typing mistakes.',
};

/** A title for each error code; the message under it is the server's own, or the fallback here. */
const ERRORS = {
  invalid_request: ['Check the form.', 'One of the fields is not accepted.'],
  turnstile_failed: ['The check that you are a person did not pass.', 'Complete the check again, then press the button again.'],
  content_flagged: ['The image service refused to draw this picture.', 'Nothing was charged. Try another style or motif.'],
  unclean_output: ['The picture did not pass our image check twice.', 'Nothing was charged. Try another style or motif.'],
  url_refused: ['This link cannot go in a QR code.', 'The address was refused.'],
  ai_busy: ['AI images have reached their limit for today.', 'Try again after 00:00 UTC. Nothing was charged.'],
  rate_limited: ['Limit reached.', 'Wait a while, then try again.'],
  ai_credits_required: ['The Free plan’s monthly images do not pay for AI images.', 'Top-up images, or the images of a Starter or Pro plan, do.'],
  quota_exceeded: ['No images are left on your account.', 'Buy a top-up or change your plan to make more.'],
  upload_refused: ['This image cannot be used.', 'Use a PNG or JPEG file of your own.'],
  payload_too_large: ['The file is too large.', 'Use a smaller file.'],
  not_found: ['Not found.', 'It may have expired. Start again.'],
  ai_unavailable: ['The image service did not answer.', 'Nothing was charged. Try again in a minute.'],
  ai_timeout: ['The picture took too long to draw.', 'Nothing was charged. Try again.'],
  render_failed: ['The image could not be made.', 'Nothing was charged. Try another style.'],
  not_configured: ['The AI image tools are not switched on here yet.', ''],
  forbidden: ['This request was refused.', 'Reload the page and try again.'],
  unauthorized: ['You are signed out.', 'Sign in again, then try again.'],
};

/**
 * details.reason of a 503 ai_busy that is not the daily limit (src/ai/service.ts): [title, fallback message].
 * credits_held: the account can pay, but its credits are held by its other AI image requests: usually images
 *   being made right now, or a request that stopped before it finished, whose hold lasts until a time the answer
 *   gives (details.held_until, shown in the visitor's own time by heldUntilText). When every hold is one of a request
 *   that stopped (stoppedHolds), the page says so in its own words, with no title (stoppedHoldsText).
 * cover_in_progress: another request is making the same cover (a signed cover URL or a batch item).
 */
export const BUSY_REASONS = {
  credits_held: ['Your credits are held by your other AI image requests.', 'Usually these are AI images being made right now. Nothing was charged. Try again in a few seconds.'],
  cover_in_progress: ['This cover is being made by another request.', 'Nothing was charged. Try again in a few seconds.'],
};

/**
 * The sentence a credits_held answer gets for its details.held_until (src/ai/service.ts creditsHeldError: when the
 * first of the account's holds ends at the latest), in the visitor's own time; '' without a valid time. The time is
 * rounded up to the minute, as the server's own message rounds it (utcMinute): localTime shows no seconds, so a time
 * cut down to the minute would say "at the latest" up to 59 seconds before the hold ends.
 */
export function heldUntilText(heldUntil) {
  const at = typeof heldUntil === 'string' ? Date.parse(heldUntil) : Number.NaN;
  if (!Number.isFinite(at)) return '';
  const when = localTime(new Date(Math.ceil(at / 60_000) * 60_000).toISOString());
  return when ? `Held until ${when} (your time) at the latest.` : '';
}

/**
 * How many requests that stopped before they finished hold the account's credits, from a credits_held answer's details
 * (src/ai/service.ts creditsHeldError: `holds`, its live holds; `stopped_requests`, how many of them are older than any
 * request can run, each the hold of one request that stopped): that count when every hold is such a one, else 0 (one may
 * belong to a request still running, or an older server sent no counts).
 */
export function stoppedHolds(details) {
  const holds = details?.holds;
  return Number.isInteger(holds) && holds > 0 && details.stopped_requests === holds ? holds : 0;
}

/**
 * The page's words for credits held only by requests that stopped before they finished (the owner's wording of
 * 2026-12-05): no title, and the time in the visitor's own time only (heldUntilText); the server's message keeps UTC.
 */
/**
 * The owner's sentence (approved 2026-12-05) for a credits_held answer of today's server (its details carry the hold
 * counts) whose holds are not all of requests that stopped: one of them may still be running, and it is not a request
 * this page looks for (a request of this page's own tool is taken over instead: paidOutcome). No title.
 */
export const RUNNING_HOLD_TEXT = 'Your remaining credits are held by another AI image request that may still be in progress. Nothing was charged.';

export function stoppedHoldsText(count) {
  return count === 1
    ? 'Your remaining credits are held by an AI image request that stopped before it finished. Nothing was charged.'
    : 'Your remaining credits are held by AI image requests that stopped before they finished. Nothing was charged.';
}

/**
 * A credits_held answer for an image of more credits than one (a game thumbnail) refused while only part of the credits
 * that pay for it is held (src/ai/service.ts creditsHeldError: details.credits_needed, the image's credits, and
 * details.free_credits, those not held, fewer): how many are not held, then the owner's sentence for the others
 * (RUNNING_HOLD_TEXT, or stoppedHoldsText for `stopped` requests that stopped) with "The others" for "Your remaining
 * credits", which would be untrue (review of round 1; not approved yet). '' for details that do not say so.
 */
export function partlyHeldText(details, stopped) {
  const needed = details?.credits_needed;
  const free = details?.free_credits;
  if (!Number.isInteger(needed) || !Number.isInteger(free) || free < 1 || free >= needed) return '';
  const others = (stopped > 0 ? stoppedHoldsText(stopped) : RUNNING_HOLD_TEXT).replace(/^Your remaining credits /, 'The others ');
  return `This image costs ${needed} credits, and only ${free} of your credits that pay for AI images ${free === 1 ? 'is' : 'are'} not held. ${others}`;
}

/** details.reason of the 503 not_configured a free preview answers while the deployment has no Turnstile (src/ai/limits.ts). */
export const FREE_PREVIEWS_OFF_REASON = 'turnstile_not_configured';
const FREE_PREVIEWS_OFF_TITLE = 'Free previews are not available here yet.';
const FREE_PREVIEWS_OFF_MESSAGE = 'Each free preview needs the check that you are a person, which is not set up here yet. Signed in, you can still make full-size AI images with credits.';

/** A 2xx answer this page could not read: [title, message] (describeAiError; the owner's wording of 2026-12-05). */
const UNREADABLE = ['The server sent a reply this page could not read.', 'Reload the page and try again.'];

/** Codes whose own words here say it all: the server's message would repeat the title (and name its own URLs). */
const OWN_WORDS = new Set(['turnstile_failed', 'ai_credits_required', 'quota_exceeded']);

/** Codes whose next step is a page of ours: [link text, href]. */
const ACTIONS = {
  ai_credits_required: ['See top-ups and plans', '/pricing'],
  quota_exceeded: ['See top-ups and plans', '/pricing'],
};

/**
 * What to show for a failed answer: { code, title, message, reason?, action?, siteKey?, retryAfter? }.
 * `status` 0 means the server could not be reached. `title` is '' for a problem whose message says it all (credits held
 * only by requests that stopped: the owner's decision of 2026-12-05); showProblem then shows the message alone.
 */
export function describeAiError(status, body, { retryAfter = null } = {}) {
  if (status === 0) return { code: null, title: 'The server could not be reached.', message: 'Check your connection and try again.' };
  const error = body && typeof body === 'object' && body.error && typeof body.error === 'object' ? body.error : null;
  const code = typeof error?.code === 'string' ? error.code : null;
  const server = typeof error?.message === 'string' && error.message.trim() !== '' ? error.message.trim() : null;
  const details = error?.details && typeof error.details === 'object' ? error.details : {};
  const known = code ? ERRORS[code] : null;
  if (!known) {
    // A 2xx whose body is not what the page asked for (GET /api/config answering a page that is not JSON): the server
    // answered, so neither "could not be reached" nor "the request failed" is true (WORD-1).
    if (status >= 200 && status < 300) return { code, title: UNREADABLE[0], message: UNREADABLE[1] };
    if (server) return { code, title: 'That did not work.', message: server };
    if (status === 429) return { code, title: 'Too many requests in a short time.', message: 'Wait a minute, then try again.' };
    if (status >= 500) return { code, title: `The server had a problem (HTTP ${status}).`, message: 'Wait a minute, then try again.' };
    return { code, title: `The request failed (HTTP ${status}).`, message: 'Reload the page and try again.' };
  }
  const problem = { code, title: known[0], message: OWN_WORDS.has(code) ? known[1] : (server ?? known[1]) };
  // An image of more than one credit that the account cannot pay as one block (src/ai/service.ts cannotPayError): the
  // server's sentence alone, as credits may be left, fewer than the image costs ("No images are left" would be untrue).
  if (OWN_WORDS.has(code) && Number.isInteger(details.credits_needed) && details.credits_needed > 1 && server) {
    problem.title = '';
    problem.message = server;
  }
  if (code === 'url_refused') {
    const reason = typeof details.reason === 'string' ? details.reason : null;
    problem.reason = reason;
    problem.message = (reason && URL_REASONS[reason]) || server || known[1];
  }
  if (code === 'upload_refused' && typeof details.reason === 'string') problem.reason = details.reason;
  // The daily limit (src/ai/budget.ts busyError, no details.reason): the server's message starts with the title, so the
  // page's own message goes under it and the title is said once (the owner's decision of 2026-12-05).
  if (code === 'ai_busy' && typeof details.reason !== 'string') problem.message = known[1];
  // Not the daily limit: credits held by other AI image requests, or a cover another request is making.
  if (code === 'ai_busy' && typeof details.reason === 'string' && BUSY_REASONS[details.reason]) {
    problem.reason = details.reason;
    problem.title = BUSY_REASONS[details.reason][0];
    problem.message = server ?? BUSY_REASONS[details.reason][1];
    // Held only by requests that stopped before they finished: the owner's sentence, with no title (showProblem).
    const stopped = details.reason === 'credits_held' ? stoppedHolds(details) : 0;
    const partly = details.reason === 'credits_held' ? partlyHeldText(details, stopped) : '';
    if (partly) {
      // Only part of the credits that pay for this image is held: how many are not, then the others, with no title.
      problem.title = '';
      problem.message = partly;
    } else if (stopped > 0) {
      problem.title = '';
      problem.message = stoppedHoldsText(stopped);
    } else if (details.reason === 'credits_held' && Number.isInteger(details.holds) && details.holds > 0) {
      // Today's server, and a hold that may still be running: the owner's sentence, with no title.
      problem.title = '';
      problem.message = RUNNING_HOLD_TEXT;
    }
    const held = details.reason === 'credits_held' ? heldUntilText(details.held_until) : '';
    if (held) {
      problem.heldUntil = details.held_until;
      problem.message = `${problem.message} ${held}`;
    }
  }
  if (code === 'turnstile_failed') problem.siteKey = typeof details.site_key === 'string' ? details.site_key : null;
  // The tools are on, but this deployment cannot check people yet, so it makes no free preview (src/ai/limits.ts).
  if (code === 'not_configured' && details.reason === FREE_PREVIEWS_OFF_REASON) {
    problem.title = FREE_PREVIEWS_OFF_TITLE;
    problem.message = server ?? FREE_PREVIEWS_OFF_MESSAGE;
  }
  if (code === 'invalid_request' && typeof details.field === 'string') problem.field = details.field;
  if (ACTIONS[code]) problem.action = { text: ACTIONS[code][0], href: ACTIONS[code][1] };
  if (Number.isFinite(retryAfter)) problem.retryAfter = retryAfter;
  return problem;
}

/* ------------------------------------------------------------------ requests */

/**
 * One JSON request to our own API. Resolves { ok, status, body, headers }; never throws for an HTTP
 * error, and answers status 0 when the server could not be reached.
 */
export async function request(path, { method = 'GET', json, form, signal } = {}) {
  const init = { method, credentials: 'same-origin', headers: { accept: 'application/json' }, signal };
  if (json !== undefined) {
    init.headers['content-type'] = 'application/json';
    init.body = JSON.stringify(json);
  } else if (form !== undefined) {
    init.body = form;
  }
  let response;
  try {
    response = await fetch(path, init);
  } catch (failure) {
    if (failure?.name === 'AbortError') throw failure;
    return { ok: false, status: 0, body: null, headers: new Headers() };
  }
  const body = response.status === 204 ? null : await response.json().catch(() => null);
  return { ok: response.ok, status: response.status, body, headers: response.headers };
}

/** The problem of a failed `request` answer. */
export function problemOf(answer) {
  const retry = Number(answer.headers?.get?.('retry-after'));
  return describeAiError(answer.status, answer.body, { retryAfter: Number.isFinite(retry) && retry > 0 ? retry : null });
}

/* ------------------------------------------------------------------ paid requests whose answer was lost */

/**
 * The error codes of our API (src/lib/errors.ts ERROR_STATUS; tests/node/ai-unclear-answers.test.ts holds this list to
 * it). Every error the Worker answers is our error JSON with one of them, { error: { code, message, docs } }
 * (src/lib/errors.ts errorResponse): from the routes, the session and same-origin checks, and the app's notFound and
 * onError (src/index.ts). An error answer without one is not ours: a proxy's 408, a page of Cloudflare's edge, a
 * captive portal's sign-in page.
 */
export const API_ERROR_CODES = [
  'invalid_request',
  'unsupported_size',
  'unsupported_format',
  'unauthorized',
  'invalid_api_key',
  'quota_exceeded',
  'ai_credits_required',
  'invalid_signature',
  'account_suspended',
  'plan_required',
  'forbidden',
  'verification_required',
  'turnstile_failed',
  'not_found',
  'conflict',
  'gone',
  'payload_too_large',
  'unsupported_media_type',
  'template_error',
  'image_fetch_failed',
  'page_fetch_failed',
  'content_flagged',
  'unclean_output',
  'upload_refused',
  'url_refused',
  'rate_limited',
  'render_failed',
  'internal_error',
  'ai_unavailable',
  'not_configured',
  'ai_busy',
  'render_timeout',
  'ai_timeout',
];

/**
 * A paid request (POST /api/ai/covers, POST /api/ai/qr) takes its credit only after the image is made and stored, in
 * the one database batch that also marks the image paid (src/ai/service.ts chargeAiImage, src/lib/quota.ts
 * chargeRender); nothing after that batch can fail the request. So every answer with an error code of ours
 * (API_ERROR_CODES) says that nothing was taken, except internal_error: a database error out of that batch, which may
 * have committed. The work also runs to its end when the page stops waiting (src/ai/service.ts untilSettled). Whether
 * the image was made is open after no answer at all (status 0), an error answer that is not ours (no error code of our
 * API: a 502, 503 or 504 of the network in front, and as much a 4xx, such as a proxy's 408 or a page of Cloudflare's
 * edge, which says nothing of what the Worker did with the request: P1), internal_error, or a 2xx whose body could not
 * be read (`made` says whether the body is one).
 */
export function outcomeUnknown(answer, made) {
  if (answer.ok) return !made(answer.body);
  const code = answer.body?.error?.code;
  if (!API_ERROR_CODES.includes(code)) return true;
  return code === 'internal_error';
}

/**
 * `request` for a paid POST: a request the browser stops answers status 0 like a lost one, since the server may have
 * made the image anyway. While the page stays (an app switch, a network drop, a page restored from the back-forward
 * cache), that answer leads to the lookup below. When the page is reloaded or left, no script is left to act on it:
 * the record this page keeps of the request in its history entry (pendingPaid) leads to the same lookup when the page
 * opens again from that same entry (a reload, or Back or Forward to that entry). Any other entry learns of the request
 * from the server (GET /api/me ai_running, or the 409 of its own tap; see pendingPaid).
 *
 * `at`: the time of the tap (this browser's clock). An answer that has still not come once the request cannot be running
 * any more (paidRequestEnd: a connection held open that never answers, a body that never ends) is taken as no answer,
 * status 0, so that the page looks for the image then instead of waiting for good (CHG-2, LK-2). The request is aborted
 * then (no request left open: a connection that never answers would otherwise stay held, plan item D of the owner's
 * production test of 2026-12-05); the server's work is not cut by it (src/ai/service.ts untilSettled), and by then it
 * cannot be running any more anyway. An answer that comes after that is not read.
 */
export function paidRequest(path, json, at = Date.now()) {
  const lost = () => ({ ok: false, status: 0, body: null, headers: new Headers() });
  const controller = new AbortController();
  let timer;
  const deadline = new Promise((resolve) => {
    timer = setTimeout(() => {
      resolve(lost());
      controller.abort();
    }, Math.max(0, paidRequestEnd(at) - Date.now()));
  });
  const sent = request(path, { method: 'POST', json, signal: controller.signal }).catch(lost);
  return Promise.race([sent, deadline]).then((answer) => {
    clearTimeout(timer);
    return answer;
  });
}

/** details.reason of the 409 conflict a paid request gets while another of its tool runs (src/ai/runs.ts requestInProgressError). */
export const REQUEST_IN_PROGRESS = 'request_in_progress';
/** details.reason of the 409 conflict a paid request gets when its reference already paid for another image (src/ai/service.ts). */
export const REQUEST_REF_USED = 'request_ref_used';
const REQUEST_REF = /^[0-9a-f]{32}$/;

/**
 * A running paid request the server named (an entry of GET /api/me ai_running, of GET /api/ai/assets running, or the
 * details of a 409 request_in_progress), as this page's record of it: { tool, ref, at }, with `at` set back from `now` by
 * how long it has been running on the server's clock (running_ms), so no clock agreement is needed (the time the answer
 * took only makes the page's window end a little later, the safe side). Null for an entry of another tool, or one that
 * is not a running request: a ref that is not 32 hex characters, a running_ms that is not a number from 0 to
 * PAID_REQUEST_MAX_MS (no request runs longer than its run row).
 */
export function runningRecord(entry, tool, now = Date.now()) {
  if (!entry || typeof entry !== 'object' || entry.tool !== tool) return null;
  const { request_ref: ref, running_ms: running } = entry;
  if (typeof ref !== 'string' || !REQUEST_REF.test(ref)) return null;
  if (typeof running !== 'number' || !Number.isFinite(running) || running < 0 || running > PAID_REQUEST_MAX_MS) return null;
  return { tool, ref, at: now - running };
}

/**
 * The running request of `tool` that refused this page's paid request, as a record (runningRecord), or null:
 *   - 409 conflict, details.reason request_in_progress: a request of this account and tool runs (src/ai/runs.ts: one
 *     per tool at a time); nothing was made, checked or charged for this one;
 *   - 503 ai_busy credits_held whose credits may be held by a request still running (not every hold is one of a request
 *     that stopped, stoppedHolds), when details.running names a request of `tool`: that request may still be in
 *     progress, and nothing was made or charged for this one. (The server takes a tool's run row before its credit
 *     hold, so a tap of `tool` that reaches the hold has no request of its own tool running: this does not come today.)
 * A 409 that names the other tool, or a conflict for another reason, is not one: the page shows it as a problem.
 */
export function refusedForRunning(answer, tool, now = Date.now()) {
  const error = answer?.body?.error;
  const details = error && typeof error === 'object' && error.details && typeof error.details === 'object' ? error.details : null;
  if (!details) return null;
  if (answer.status === 409 && error.code === 'conflict' && details.reason === REQUEST_IN_PROGRESS) return runningRecord(details, tool, now);
  if (answer.status === 503 && error.code === 'ai_busy' && details.reason === 'credits_held' && stoppedHolds(details) === 0 && Array.isArray(details.running)) {
    for (const entry of details.running) {
      const record = runningRecord(entry, tool, now);
      if (record) return record;
    }
  }
  return null;
}

/**
 * A new reference for one paid request: 32 hexadecimal characters, sent as request_ref with POST /api/ai/covers or
 * /api/ai/qr. The server keeps it in the image's meta and GET /api/ai/assets lists it (src/routes/ai.ts
 * takeRequestRef), so findMadeImage finds the image of that request and no other: not a bulk cover, a signed cover
 * URL's cover, one made with an API key, or one made from another tab or device.
 */
export function newRequestRef() {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * How many of the account's newest images each look reads: the most GET /api/ai/assets gives (src/ai/storage.ts
 * listAccountAssets). The listing is ordered by the time each request started and holds logos, covers, QR codes and their
 * SVGs, so images of the account started after the page's request (another tab, the API, a bulk job, uploads) come
 * before its image; 20 rows let 20 of them hide it.
 */
export const LOOKUP_LIMIT = 100;
/**
 * The waits before the first looks at the account's images for a paid request whose outcome is open: at once, then five
 * more within 40 s. A request still running is usually done by then.
 */
export const LOOKUP_WAITS_MS = [0, 3000, 5000, 7000, 10_000, 15_000];
/** The wait between the later looks, while the request may still be running (lookupWaits). */
export const LOOKUP_EVERY_MS = 20_000;
/** How long one look may take: a look with no answer by then (a connection that never answers) is a failed look. */
export const LOOK_TIMEOUT_MS = 15_000;
/** The least time between two looks when the page, shown again, looks at once (findMadeImage). */
const WAKE_GAP_MS = 3000;
/**
 * How long after its tap a paid request can still be running at the most: the credit hold of a request that calls the
 * model, which outlasts every such request (src/config.ts AI.modelCreditHoldMs, 5 minutes). Until then the page keeps
 * looking and offers no paid button (lookupWaits); past it one look is enough, and a record that finds nothing is
 * dropped (pendingPaid).
 */
export const PAID_REQUEST_MAX_MS = 300_000;
/**
 * The server starts the hold when the request reaches it (src/routes/ai.ts, src/ai/service.ts holdAiCredit), after the
 * tap by the time the POST takes on the way: the page's window is longer by this much, so that it does not end before
 * the hold of a request that took up to this long to arrive.
 */
export const PAID_REQUEST_REACH_MS = 10_000;

/**
 * When a paid request tapped at `at` (this browser's clock) cannot be running any more: at + PAID_REQUEST_MAX_MS +
 * PAID_REQUEST_REACH_MS, rounded up to the minute, so that the time the page names (stillRunningUntil, which shows no
 * seconds) is the time of its last look.
 */
export function paidRequestEnd(at) {
  return Math.ceil((at + PAID_REQUEST_MAX_MS + PAID_REQUEST_REACH_MS) / 60_000) * 60_000;
}

/**
 * The waits of a lookup for a paid request tapped at `at` (this browser's clock), starting `now`: LOOKUP_WAITS_MS, then
 * one look every LOOKUP_EVERY_MS, and a last look once the request cannot be running any more (paidRequestEnd). So
 * the page never offers its paid button again while that request may still make and charge an image. A request past
 * that time gets one look.
 */
export function lookupWaits(at, now) {
  const end = paidRequestEnd(at);
  if (!(now < end)) return [0];
  const waits = [];
  let time = now;
  for (const wait of LOOKUP_WAITS_MS) {
    if (time + wait >= end) break;
    waits.push(wait);
    time += wait;
  }
  while (time + LOOKUP_EVERY_MS < end) {
    waits.push(LOOKUP_EVERY_MS);
    time += LOOKUP_EVERY_MS;
  }
  waits.push(end - time);
  return waits;
}

/**
 * The time until which a paid request tapped at `at` can still be running and the page keeps looking for its image
 * (paidRequestEnd), in the visitor's own time; '' once it has passed.
 */
export function stillRunningUntil(at, now = Date.now()) {
  const end = paidRequestEnd(at);
  return now < end ? localTime(new Date(end).toISOString()) : '';
}

/**
 * A GET of our own API that gives up after `ms`: `request`'s answer, or { ok: false, status: 0 } once the time is up (a
 * connection that never answers), so that nothing waits on it for good.
 */
export async function requestWithin(path, ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await request(path, { signal: controller.signal });
  } catch {
    return { ok: false, status: 0, body: null, headers: new Headers() };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Per window: the pauses of a lookup under way, which the page shown again (visibilitychange to visible, pageshow) ends
 * at once. A page whose tab slept (a locked phone, another app, a laptop asleep, the back-forward cache) gets its
 * timers late or not at all while it sleeps; shown again, it looks at once instead of waiting out a pause.
 */
const wakeWindows = new WeakMap();

function wakersHere() {
  let wakers = wakeWindows.get(window);
  if (wakers) return wakers;
  wakers = new Set();
  wakeWindows.set(window, wakers);
  const wake = () => {
    for (const each of [...wakers]) each();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden') wake();
  });
  window.addEventListener('pageshow', wake);
  return wakers;
}

/** Waits `ms`, or less when the page is shown again (wakersHere). */
function pause(ms) {
  return new Promise((resolve) => {
    const wakers = wakersHere();
    const done = () => {
      clearTimeout(timer);
      wakers.delete(done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    wakers.add(done);
  });
}

/**
 * The image a paid request tapped at `at` (this browser's clock) made, found by the reference it was sent with
 * (newRequestRef): { image, assets }; { several, assets } when the last look that got an answer saw two or more (each
 * paid); or null. A match is an image of `kind` in GET /api/ai/assets whose request_ref is `ref`, and paid (charged to
 * the plan's images or a top-up, with credits used: the listing holds an image only once its charge has been taken).
 *
 * The looks follow lookupWaits, as times by the clock, to the end the page names (paidRequestEnd; lookUntil, below). A
 * look with no answer within LOOK_TIMEOUT_MS is a failed look, as is an answer that is not a listing (a 429 of
 * RL_AI_LIST, a page of the network in front). `beforeLook` runs before each look (the page's note drops its time once
 * that has passed).
 *
 * The early stop (2026-12-live-hold.md section 12, part 1, which the owner chose on 2026-12-05): each listing also says
 * which of the account's cover and QR requests are running (`running`, read in one batch with the images; a request's
 * run row is released only after its charge committed). Once the request has been seen running (`seenRunning`: the
 * server named it, in GET /api/me or a 409; or an earlier look listed it), a look that lists it neither running nor with
 * its image ends the lookup with null: it ended without a paid image among the rows read. A request not yet seen
 * running (it may not have reached the server) is never cut short this way, nor by a listing without `running` (an
 * older server).
 *
 * Two or more matches are not shown as the request's image: the page cannot say "charged once" of either. The server
 * now refuses a second image for a reference (src/ai/service.ts onePaidImagePerRef), so only images made before that
 * rule can match twice (the same body delivered twice by the network); the page keeps looking to the end, and then says
 * what the last look saw.
 */
export async function findMadeImage(kind, ref, { at, beforeLook, seenRunning = false } = {}) {
  let several = null;
  let named = seenRunning === true;
  const found = await lookUntil(
    at,
    async () => {
      const answer = await requestWithin(`${API.assets}?limit=${LOOKUP_LIMIT}`, LOOK_TIMEOUT_MS);
      if (!answer.ok || !Array.isArray(answer.body?.assets)) return undefined;
      const assets = answer.body.assets;
      const made = assets.filter(
        (asset) =>
          asset?.kind === kind &&
          typeof ref === 'string' &&
          asset.request_ref === ref &&
          (asset.charged_to === 'plan' || asset.charged_to === 'topup') &&
          Number(asset.credits_used) > 0 &&
          typeof asset.url === 'string',
      );
      if (made.length === 1) return { image: made[0], assets };
      several = made.length > 1 ? { several: made, assets } : null;
      const running = answer.body.running;
      if (Array.isArray(running)) {
        if (running.some((entry) => typeof ref === 'string' && entry?.request_ref === ref)) named = true;
        // Seen running before, and now neither running nor listed: it ended without a paid image (the early stop).
        else if (named && made.length === 0) return null;
      }
      return undefined;
    },
    { beforeLook },
  );
  return found === undefined ? several : found;
}

/**
 * The looks of a request tapped (or sent) at `at`, this browser's clock: `look()` at each time of lookupWaits(at), to
 * the end the page names (paidRequestEnd), until it gives something other than undefined, which is returned; undefined
 * once the last look (at or after the end) gave nothing. findMadeImage looks with it for a paid image, and the bulk page
 * (ai-bulk.js) for the batch of its start's reference. Before each pause the clock is read again, so a page whose
 * timers slept (a locked phone, another app, a laptop asleep) makes no look it missed, looks at once when shown again
 * (pause), and once the end has passed makes its last look and stops, instead of waiting out every pause after the time
 * it named. A clock set back during the looks does not make them last longer (the page moves on only with the time that
 * passes, as a sleeping page's clock does). `beforeLook` runs before each look (the page's note drops its time once
 * that has passed).
 */
export async function lookUntil(at, look, { beforeLook } = {}) {
  const end = paidRequestEnd(at);
  // This browser's clock, less any time it was set back during the lookup: a clock set back does not make the page
  // wait longer (it moves on only with the time that passes, as a sleeping page's clock does).
  let seen = Date.now();
  let back = 0;
  const clock = () => {
    const now = Date.now();
    if (now < seen) back += seen - now;
    seen = now;
    return now + back;
  };
  const times = [];
  let time = clock();
  for (const wait of lookupWaits(at, time)) times.push((time += wait));
  let next = 0;
  let lastLook = Number.NEGATIVE_INFINITY;
  for (;;) {
    const due = times[next];
    if (clock() < due) {
      await pause(due - clock());
      // Shown again just after a look: no second look so soon.
      if (clock() < due && clock() - lastLook < WAKE_GAP_MS) continue;
    }
    const last = clock() >= end;
    beforeLook?.();
    lastLook = clock();
    const outcome = await look();
    if (outcome !== undefined) return outcome;
    if (last) return undefined;
    // The next look of the schedule that is still ahead; the last one, at the end, once every other has passed.
    const now = clock();
    next = times.findIndex((each) => each > now);
    if (next === -1) next = times.length - 1;
  }
}

/** Where pendingPaid keeps its record in history.state. */
const PENDING_KEY = 'ltcPaidRequest';
/** Where pendingPaid keeps, in history.state, the references of records the page has cleared (the newest CLEARED_MAX). */
const CLEARED_KEY = 'ltcPaidCleared';
const CLEARED_MAX = 10;

/** The references an entry's state lists as cleared. */
function clearedIn(state) {
  const list = state && typeof state === 'object' ? state[CLEARED_KEY] : null;
  return Array.isArray(list) ? list.filter((ref) => typeof ref === 'string') : [];
}

/**
 * The state of the current entry with the record taken out if its reference is in `cleared`, and `cleared` listed (the
 * newest CLEARED_MAX), or null when nothing is left; undefined when the entry already says all that.
 */
function stateWithCleared(state, cleared) {
  const current = state && typeof state === 'object' ? state : {};
  const list = [...cleared].slice(-CLEARED_MAX);
  const record = current[PENDING_KEY];
  const drop = record && cleared.has(record.ref);
  const listed = clearedIn(current);
  if (!drop && list.length === listed.length && list.every((ref, index) => listed[index] === ref)) return undefined;
  const next = { ...current };
  if (drop) delete next[PENDING_KEY];
  if (list.length > 0) next[CLEARED_KEY] = list;
  else delete next[CLEARED_KEY];
  return Object.keys(next).length > 0 ? next : null;
}

/**
 * Per window (one in a browser): the record this document keeps (`live`, from set() or a get() that found one, until
 * clear()), and the references this tab's pages have cleared (this document's, and those listed in the entries it has
 * seen). A same-document navigation (a link to #report or the skip link to #content, and Back or Forward between such
 * entries) changes the history entry without loading the page, and the new entry's state is its own: on popstate and
 * hashchange the live record is written into the entry that is now current, so a reload there still finds it, and a
 * record cleared before leaves the entry it is found in. The cleared references are kept in the state of each entry
 * that drops a record too, so that a document opened later on one of those entries knows them: Back or Forward from it
 * to an entry that still holds such a record (one the clearing document never went back to) drops that record, and a
 * reload there does not look up a request that has had its answer. Installed by the page's first get(), set() or clear():
 * the tool pages call get() first thing when they start, before they wait for anything (GET /api/config, GET /api/me),
 * so that a link followed while the page opens, or on a page that cannot be used (notReached, switchedOff), carries the
 * record too (LK-1). A link followed before the page's module script has run at all makes an entry without it.
 */
const pendingWindows = new WeakMap();

function pendingHere() {
  let mine = pendingWindows.get(window);
  if (mine) return mine;
  mine = { live: null, cleared: new Set() };
  pendingWindows.set(window, mine);
  const learn = (state) => {
    for (const ref of clearedIn(state)) mine.cleared.add(ref);
  };
  try {
    learn(history.state);
  } catch {
    // No history state here.
  }
  const follow = () => {
    try {
      const state = history.state && typeof history.state === 'object' ? history.state : {};
      learn(state);
      const there = state[PENDING_KEY];
      if (mine.live) {
        if (there?.ref !== mine.live.ref) history.replaceState({ ...state, [PENDING_KEY]: mine.live }, '');
      } else if (there && mine.cleared.has(there.ref)) {
        const next = stateWithCleared(state, mine.cleared);
        if (next !== undefined) history.replaceState(next, '');
      }
    } catch {
      // No history state here: nothing to carry.
    }
  };
  window.addEventListener('popstate', follow);
  window.addEventListener('hashchange', follow);
  return mine;
}

/**
 * This page's record of the paid request it has sent and has no clear answer to: { tool, ref, at, title? } (ref:
 * newRequestRef; at: the time of the tap by this browser's clock, only compared with that clock). It is kept in the
 * state of the history entry the request was sent from (history.replaceState, no URL change), and carried into the
 * entries this document moves to by a link within the page or Back and Forward between them (pendingHere): a reload of
 * such an entry, or Back or Forward to it from another page, brings it back while the tab is open; no cookie and no web
 * storage. Set just before the POST; cleared on an answer that says what happened, when the image is found, or once the
 * request cannot be running any more. A page that opens with a record looks for that request's image before it offers
 * its paid button again.
 *
 * Any other entry of the tool page (an earlier one reached by Back or Forward from another page, a new one opened from
 * a link such as the dashboard's "Make a cover", another tab, another device) has no record: no entry can read
 * another's state, and the record may live nowhere else (no cookie or web storage). The server covers them
 * (docs/proposals/2026-12-live-hold.md, option C): it runs one paid request per account and tool from these pages at a
 * time, answers another one 409 request_in_progress with nothing made or charged, naming the running one
 * (refusedForRunning), and lists the running ones in GET /api/me (ai_running). Such an entry takes the running request
 * over, as this entry's own record without a title, when it opens (adopt) or when its tap is refused (set), and looks
 * for its image before it offers the paid button again. What is still not covered: a link within the page followed
 * before its module script has run (see pendingHere); and an entry restored from the back-forward cache runs no script,
 * so it learns of the running request only from the 409 of its tap.
 *
 * A record whose tap time is ahead of this browser's clock (the clock set back since the tap) is taken as tapped now,
 * and kept so: the request was sent no later than now, so it cannot be running past paidRequestEnd(now), and the page
 * neither keeps its paid controls locked nor names a time further ahead than that (LK-4).
 */
export const pendingPaid = {
  get(tool) {
    try {
      const mine = pendingHere();
      const record = history.state?.[PENDING_KEY];
      if (record?.tool !== tool || typeof record.ref !== 'string' || !Number.isFinite(record.at)) return null;
      // A request whose record was cleared in this tab (its answer came while the page was on another entry): gone.
      if (mine.cleared.has(record.ref)) {
        const next = stateWithCleared(history.state, mine.cleared);
        if (next !== undefined) history.replaceState(next, '');
        return null;
      }
      // A tap ahead of this clock: taken as now (LK-4), in the entry too, so that a reload does not move it on again.
      const now = Date.now();
      const kept = record.at > now ? { ...record, at: now } : record;
      if (kept !== record) {
        try {
          history.replaceState({ ...history.state, [PENDING_KEY]: kept }, '');
        } catch {
          // Not written: this document still takes it as now.
        }
      }
      // The page that found it keeps it from now on, as if it had set it.
      mine.live = kept;
      return kept;
    } catch {
      return null;
    }
  },
  set(record) {
    try {
      const mine = pendingHere();
      mine.live = record;
      // A request the server names running now is live, though this tab cleared its reference before (a resend of it
      // by the network that runs again): a reload of this entry must not drop it.
      mine.cleared.delete(record.ref);
      const state = history.state && typeof history.state === 'object' ? history.state : {};
      const next = { ...state, [PENDING_KEY]: record };
      const listed = clearedIn(state);
      if (listed.includes(record.ref)) {
        const rest = listed.filter((ref) => ref !== record.ref);
        if (rest.length > 0) next[CLEARED_KEY] = rest;
        else delete next[CLEARED_KEY];
      }
      history.replaceState(next, '');
    } catch {
      // No history state here: a reload then forgets the request, as before.
    }
  },
  /**
   * When the page opens with no record of its own: the first request of `tool` that GET /api/me (`me`) lists as running
   * (ai_running, runningRecord) and this tab has not cleared, set as this entry's record and returned; else null. The
   * page then looks for its image before it offers the paid button (2026-12-live-hold.md section 4.6). A reference this
   * tab cleared (its answer came, or its lookup ended) is not taken over again: its row may outlive it for a moment, or
   * be left behind by a stopped Worker.
   */
  adopt(me, tool) {
    try {
      const mine = pendingHere();
      const list = Array.isArray(me?.ai_running) ? me.ai_running : [];
      for (const entry of list) {
        const record = runningRecord(entry, tool, Date.now());
        if (!record || mine.cleared.has(record.ref)) continue;
        pendingPaid.set(record);
        return record;
      }
    } catch {
      // No history state here: nothing taken over.
    }
    return null;
  },
  clear() {
    try {
      const mine = pendingHere();
      if (mine.live) mine.cleared.add(mine.live.ref);
      mine.live = null;
      const state = history.state;
      if (typeof state?.[PENDING_KEY]?.ref === 'string') mine.cleared.add(state[PENDING_KEY].ref);
      const next = stateWithCleared(state, mine.cleared);
      if (next !== undefined) history.replaceState(next, '');
    } catch {
      // Nothing to clear.
    }
  },
};

/**
 * The waits before GET /api/config or GET /api/me is asked again when a tool page opens and gets no answer that says (no
 * connection, no answer within LOOK_TIMEOUT_MS, a 5xx or another error that is not a 401, a body that is not JSON): two
 * more tries within about 4 s, so that a moment without a connection is not taken for the AI tools switched off (P3) or
 * for a visitor signed out (P2).
 */
export const OPEN_RETRY_WAITS_MS = [1000, 3000];

/** `read()` (or `first`, a read already made), then again after each of OPEN_RETRY_WAITS_MS while its result has `failed`. */
async function readAgain(read, first = read()) {
  let result = await first;
  for (const wait of OPEN_RETRY_WAITS_MS) {
    if (!result.failed) break;
    await new Promise((resolve) => setTimeout(resolve, wait));
    result = await read();
  }
  return result;
}

/**
 * One GET /api/config: { ai } with its ai block (null while the switch is off, or when the server sends none), or
 * { failed } with the answer when it does not say: no answer, an error, or a body that is not JSON.
 */
async function readAiConfig() {
  const answer = await requestWithin(API.config, LOOK_TIMEOUT_MS);
  if (!answer.ok || !answer.body || typeof answer.body !== 'object') return { failed: answer };
  const ai = answer.body.ai;
  return { ai: ai && ai.enabled === true ? { ...ai, support_email: answer.body.support_email ?? null } : null };
}

/**
 * GET /api/config's ai block, asked again while the answer does not say (OPEN_RETRY_WAITS_MS): { ai }, null when the switch
 * is off; or { ai: null, problem } when no try got an answer that says, with the problem of the last one (problemOf: "The
 * server could not be reached.", "The server had a problem (HTTP 503).", ...), which the page shows instead of saying
 * that the tools are switched off (notReached; P3).
 */
export async function loadAiConfig() {
  const result = await readAgain(readAiConfig);
  return result.failed ? { ai: null, problem: problemOf(result.failed) } : { ai: result.ai };
}

/**
 * GET /api/me: the account, or null when signed out (no redirect, unlike the dashboard's client). `within`: give up
 * after that many milliseconds (requestWithin), with null.
 */
export async function loadMe({ within } = {}) {
  const answer = within ? await requestWithin(API.me, within) : await request(API.me);
  return answer.ok && answer.body?.user ? answer.body : null;
}

/**
 * One GET /api/me, given up after LOOK_TIMEOUT_MS: { me } signed in; { me: null } on a 401, signed out; and
 * { me: null, failed: true } on any other answer (no answer, the time limit, a 5xx, a page of the network in front),
 * which does not say whether the visitor is signed in (P2).
 */
export async function readAccount() {
  const answer = await requestWithin(API.me, LOOK_TIMEOUT_MS);
  if (answer.ok && answer.body?.user) return { me: answer.body };
  return answer.status === 401 ? { me: null } : { me: null, failed: true };
}

/**
 * readAccount, asked again while it fails (OPEN_RETRY_WAITS_MS); `first`: a read already made. Still failing after the
 * tries: { me: null, failed: true }. Without a record of a paid request the pages then take the visitor as signed out
 * (P2: a few tries, then signed out); while signed in is not known because of such a record (accountUnknown in
 * ai-cover.js and ai-qr.js), it stays not known: only a 401 is signed out there (PAGE-1, rule 4).
 */
export function loadAccount(first) {
  return readAgain(readAccount, first);
}

/** Images this account can spend on AI images now: the monthly ones only where they pay (AI.freePlanAllowance). */
export function aiCreditsLeft(me, ai) {
  const usage = me?.usage ?? {};
  const allowance = me?.user?.plan !== 'free' || ai?.free_plan_allowance === true;
  return (allowance ? Number(usage.remaining) || 0 : 0) + (Number(usage.topup_remaining) || 0);
}

/** "3 images", "1 image". */
export const images = (count) => `${count.toLocaleString('en-US')} ${count === 1 ? 'image' : 'images'}`;

/** The sign-in link that brings the visitor back to `next` (a path of ours). */
export function signInHref(next) {
  return `/login?next=${encodeURIComponent(next)}`;
}

/* ------------------------------------------------------------------ uploads */

const IMAGE_TYPES = ['image/png', 'image/jpeg'];

async function imageSize(blob) {
  const bitmap = await createImageBitmap(blob);
  const size = { width: bitmap.width, height: bitmap.height, bitmap };
  return size;
}

/**
 * A logo file within the limits, made smaller in the browser when it is too large: the longest side
 * at most `maxSide` pixels and the file at most `maxBytes`. PNG stays PNG (a logo may be transparent).
 * Rejects with a message the page can show.
 */
export async function fitImage(file, { maxSide, maxBytes }) {
  if (!file || !IMAGE_TYPES.includes(file.type)) throw new Error('Use a PNG or JPEG file.');
  let size;
  try {
    size = await imageSize(file);
  } catch {
    throw new Error('This file could not be read as an image. Use a PNG or JPEG file.');
  }
  if (size.width <= maxSide && size.height <= maxSide && file.size <= maxBytes) {
    size.bitmap.close?.();
    return file;
  }
  for (const scale of [1, 0.75, 0.5, 0.35]) {
    const factor = Math.min(1, maxSide / Math.max(size.width, size.height)) * scale;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(size.width * factor));
    canvas.height = Math.max(1, Math.round(size.height * factor));
    canvas.getContext('2d').drawImage(size.bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, file.type, 0.9));
    if (blob && blob.size <= maxBytes) {
      size.bitmap.close?.();
      return new File([blob], file.type === 'image/png' ? 'logo.png' : 'logo.jpg', { type: file.type });
    }
  }
  size.bitmap.close?.();
  throw new Error(`The image is still larger than ${Math.round(maxBytes / 1024)} KB after making it smaller. Use a simpler or smaller file.`);
}

/** POST /api/ai/uploads: resolves the upload ({ id, width, height, ... }) or the problem. */
export async function uploadImage(file, purpose) {
  const form = new FormData();
  form.append('purpose', purpose);
  form.append('rights_confirmed', 'true');
  form.append('file', file, file.name || `${purpose}.${file.type === 'image/png' ? 'png' : 'jpg'}`);
  const answer = await request(API.uploads, { method: 'POST', form });
  return answer.ok ? { upload: answer.body } : { problem: problemOf(answer) };
}

/* ------------------------------------------------------------------ the page */

/** A small element builder: el('a', { href, class }, 'text', child). Text is always a text node. */
export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value);
    else if (key === 'hidden' || key === 'disabled') node[key] = Boolean(value);
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  node.append(...children.flat().filter((child) => child !== undefined && child !== null && child !== false));
  return node;
}

/**
 * A web address as text with a break opportunity (a <wbr> element) at each of its natural points, for a narrow screen:
 * after a run of "/" or of "-" (where a browser breaks after a hyphen anyway, so every break is one of these), and
 * before ".", "?", "#", "&", "=", "_", "~", "%", "+", "," and ";". The parts and the <wbr> elements, to append to an
 * element: built in the DOM, never parsed as HTML, so the text stays the address exactly (a <wbr> adds no character to
 * it, nor to a copy of it). A part still wider than its line is broken by the page's overflow-wrap.
 *
 * Split by a loop over the characters, not by a regular expression with a lookbehind: Safari before 16.4 (all of iOS
 * 15) cannot parse one, and a regular expression it cannot parse stops this module and every page that imports it
 * (D1-PAID-2; tests/node/page-scripts-safari15.test.ts).
 */
export function linkParts(address) {
  const text = String(address ?? '');
  const parts = [];
  let part = '';
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const after = index > 0 && '/-'.includes(text[index - 1]) && !'/-'.includes(char);
    if (part !== '' && (after || '.?#&=_~%+,;'.includes(char))) {
      parts.push(part);
      part = '';
    }
    part += char;
  }
  if (part !== '') parts.push(part);
  const out = [];
  parts.forEach((part, index) => {
    if (index > 0) out.push(document.createElement('wbr'));
    out.push(part);
  });
  return out;
}

/**
 * Whether a thrown value is a problem to show ({ title, message, ... }: describeAiError's, or one a page builds), not an
 * Error from the code. Its title may be '' (describeAiError).
 */
export function isProblem(value) {
  return Boolean(value) && typeof value === 'object' && !(value instanceof Error) && typeof value.title === 'string' && (value.title !== '' || typeof value.message === 'string');
}

/** Shows a problem in an alert element: the title in bold (none when it is ''), the message, and a link when there is a next step. */
export function showProblem(box, problem) {
  if (problem.title) box.replaceChildren(el('strong', {}, `${problem.title} `), problem.message ?? '');
  else box.replaceChildren(problem.message ?? '');
  if (problem.action) box.append(' ', el('a', { href: problem.action.href }, problem.action.text));
  box.hidden = false;
}

/**
 * One lock for the make, preview and paid controls of a tool page. take() is called on the first tap, before any
 * await: from then until release() (in a finally) every control of the lock is disabled, the tapped one says
 * `label`, and `held` is true, so the form's submit handler (Enter in a text field too) does nothing. A second tap
 * can never send a second request, paid or not, while one is running. add() puts in a control made later; say()
 * changes what the tapped control says while the lock is held (release() still puts back its own words).
 *
 * The tapped control keeps the focus it has (D1-PAGE-6): a disabled control loses it, so a keyboard or screen reader
 * would be left on the page itself for the whole request and lookup (up to about 6 minutes). A tapped control with
 * focus is marked aria-disabled instead, which site.css shows exactly as disabled (.btn[aria-disabled='true']); a tap
 * or Enter on it reaches its handlers, and every handler of the lock's controls, the form's submit handler too, does
 * nothing while `held`, as for any other way in.
 */
export function pageLock(controls) {
  const all = new Set(controls.filter(Boolean));
  let held = false;
  let busy = null;
  let kept = null;
  return {
    get held() {
      return held;
    },
    add(control) {
      all.add(control);
      control.disabled = held;
    },
    take(control, label) {
      if (held) return false;
      held = true;
      const focused = Boolean(control) && typeof document !== 'undefined' && document.activeElement === control;
      for (const each of all) {
        if (each === control && focused) {
          kept = control;
          control.setAttribute('aria-disabled', 'true');
        } else {
          each.disabled = true;
        }
      }
      if (control && label) {
        busy = { control, text: control.textContent, label };
        control.textContent = label;
        control.setAttribute('aria-busy', 'true');
      }
      return true;
    },
    say(label) {
      if (!held || !busy) return;
      busy.label = label;
      busy.control.textContent = label;
    },
    release() {
      if (busy) {
        // A label set while the lock was held (the result's own words) stays.
        if (busy.control.textContent === busy.label) busy.control.textContent = busy.text;
        busy.control.removeAttribute('aria-busy');
        busy = null;
      }
      if (kept) {
        kept.removeAttribute('aria-disabled');
        kept = null;
      }
      for (const each of all) each.disabled = false;
      held = false;
    },
  };
}

/** How long an image that failed to load waits before its one more try (imageFrame). */
export const IMAGE_RETRY_MS = 1500;
/** How long an image may take before the frame's line says it is slow, with "Load it again" and "Open the image". */
export const IMAGE_SLOW_MS = 8000;
/** How long an image may take before its download is cancelled and the line says it did not load. */
export const IMAGE_GIVE_UP_MS = 30_000;

/**
 * The image of a result frame (.ai-frame: the img and a line of text), so that the frame is never a blank box and never
 * waits on a stuck download (the owner's production test of 2026-12-05). The times run from each show() and from each
 * "Load it again":
 *   - at once, the image is shown while it arrives (a PNG is drawn from the top down), with "Loading the image…" in the
 *     line, which ai-tools.css lays over it; on load the line goes and no timer is left;
 *   - a first error: one more try after IMAGE_RETRY_MS; a second error, at once: "The image did not load.";
 *   - at IMAGE_SLOW_MS without the image: "The image is slow to load." The download goes on (a 1.6 MB QR code takes
 *     12 s at 1 Mbit/s);
 *   - at IMAGE_GIVE_UP_MS without the image: the download is cancelled (removeAttribute('src'), which frees the
 *     connection unless another tab shows the same address), and the line says "The image did not load.".
 * Each of the last three puts a "Load it again" button and an "Open the image" link in the line. Both use an address
 * with a query never used before on this page (?retry=N, ?open=N; GET /i/ai/ reads the path only, src/routes/images.ts),
 * so that neither joins a download that is stuck, in this tab or another (a browser shares one download of an address
 * between its tabs), nor answers with a failure the browser kept for it. "Load it again" cancels the download still
 * running first. A later show() replaces an earlier one, whose events and timers are then ignored, and so are those of
 * a download the frame has cancelled.
 *
 * show(src, alt, width, height, { open }): `open` is the full image "Open the image" leads to when the frame shows a
 * smaller copy of it (preview_url, the JPEG display copy of a paid cover or QR code: src/ai/storage.ts); "Load it again"
 * loads `src` again. Without it, both use `src`.
 *
 * The line is not a live region (one that goes from hidden to shown is not read out reliably), so the page's own
 * role=status line (`status`) gets the words of each failure and of "slow" too, and "Loading the image…" when the
 * visitor asks again. Once the image has loaded, those words are no longer true: the frame empties the status line if
 * it still says what the frame put there (the page may have said something else since).
 */
export function imageFrame(image, line, { status } = {}) {
  let turn = 0;
  let timers = [];
  let said = null;
  const used = { retry: 0, open: 0 };
  const fresh = (src, name) => `${src}${src.includes('?') ? '&' : '?'}${name}=${(used[name] += 1)}`;
  const stop = () => {
    for (const timer of timers) clearTimeout(timer);
    timers = [];
  };
  const announce = (text) => {
    if (!status) return;
    status.textContent = text;
    said = text;
  };
  const unsay = () => {
    if (status && said !== null && status.textContent === said) status.textContent = '';
    said = null;
  };
  /** The line's words; with `full`, the "Load it again" button and the "Open the image" link (to `full`) after them, said out loud too. */
  const say = (text, full, again) => {
    line.replaceChildren(text);
    if (full) {
      const open = el('a', { href: fresh(full, 'open') }, 'Open the image');
      // Followed again (Back, then the link once more): a new address again.
      open.addEventListener('click', () => open.setAttribute('href', fresh(full, 'open')));
      line.append(' ', el('button', { class: 'btn btn-secondary btn-sm', type: 'button', onclick: again }, 'Load it again'), ' ', open);
      announce(text);
    }
    line.hidden = false;
  };
  /** Loads `address` (the image `src`, or `src` with a fresh query) into the frame, with the times from now; `full`: the image "Open the image" opens. */
  const load = (src, address, full) => {
    const mine = ++turn;
    stop();
    const later = (action, ms) => {
      timers.push(
        setTimeout(() => {
          if (mine === turn) action();
        }, ms),
      );
    };
    const again = () => {
      load(src, fresh(src, 'retry'), full);
      announce('Loading the image…');
    };
    const failed = () => {
      stop();
      // Nothing more of this download counts: a late event of it changes nothing.
      turn += 1;
      image.hidden = true;
      say('The image did not load.', full, again);
    };
    let retried = false;
    // A download still running (this image's, or the image shown before) is cancelled before the next one starts.
    image.removeAttribute('src');
    image.hidden = false;
    image.onload = () => {
      if (mine !== turn) return;
      stop();
      image.hidden = false;
      line.hidden = true;
      line.replaceChildren();
      unsay();
    };
    image.onerror = () => {
      if (mine !== turn) return;
      // A broken image is not shown while the next try waits, nor after.
      image.hidden = true;
      if (retried) return failed();
      retried = true;
      later(() => {
        image.hidden = false;
        image.src = fresh(src, 'retry');
      }, IMAGE_RETRY_MS);
    };
    say('Loading the image…');
    later(() => say('The image is slow to load.', full, again), IMAGE_SLOW_MS);
    later(() => {
      image.removeAttribute('src');
      failed();
    }, IMAGE_GIVE_UP_MS);
    image.src = address;
  };
  return {
    show(src, alt, width, height, { open } = {}) {
      said = null;
      image.width = width;
      image.height = height;
      image.alt = alt;
      load(src, src, typeof open === 'string' && open !== '' ? open : src);
    },
  };
}

/** Values of a form, with every checked palette colour under `palette`. */
export function formValues(form) {
  const values = {};
  for (const control of form.elements) {
    if (!control.name || control.disabled) continue;
    if (control.type === 'radio' || control.type === 'checkbox') {
      if (control.checked) values[control.name] = control.value;
    } else if (control.type !== 'file' && control.type !== 'submit' && control.type !== 'button') {
      values[control.name] = control.value;
    }
  }
  values.palette = [...form.querySelectorAll('input[data-palette]')].map((input) => input.value);
  return values;
}

/**
 * The colour picker of a form: up to `max` colours, each a colour input with a remove button, and
 * an "Add a colour" button. All of it works with a keyboard.
 */
export function paletteControl(container, max, initial = []) {
  const list = el('div', { class: 'ai-swatches' });
  const add = el('button', { class: 'btn btn-secondary btn-sm', type: 'button' }, 'Add a colour');
  const defaults = ['#1d3557', '#e9c46a', '#2a9d8f'];
  function renumber() {
    [...list.children].forEach((item, index) => {
      item.querySelector('input').setAttribute('aria-label', `Colour ${index + 1}`);
      item.querySelector('button').setAttribute('aria-label', `Remove colour ${index + 1}`);
    });
    add.hidden = list.children.length >= max;
  }
  function addColour(value, focus) {
    if (list.children.length >= max) return;
    const input = el('input', { type: 'color', value: HEX.test(value) ? value : defaults[list.children.length % defaults.length], 'data-palette': true });
    const remove = el('button', { class: 'ai-swatch-remove', type: 'button' }, '×');
    const item = el('span', { class: 'ai-swatch' }, input, remove);
    remove.addEventListener('click', () => {
      const index = [...list.children].indexOf(item);
      item.remove();
      renumber();
      (list.children[Math.min(index, list.children.length - 1)]?.querySelector('input') ?? add).focus();
    });
    list.append(item);
    renumber();
    if (focus) input.focus();
  }
  add.addEventListener('click', () => addColour(null, true));
  container.replaceChildren(list, add);
  for (const value of initial) addColour(value, false);
  renumber();
  return {
    set(values) {
      list.replaceChildren();
      for (const value of values ?? []) addColour(value, false);
      renumber();
    },
    values: () => [...list.querySelectorAll('input')].map((input) => input.value),
  };
}

let turnstileLoad = null;

function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  turnstileLoad ??= new Promise((resolve, reject) => {
    const script = el('script', { src: TURNSTILE_SRC, async: true });
    script.addEventListener('load', () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('no turnstile'))));
    script.addEventListener('error', () => {
      turnstileLoad = null;
      script.remove();
      reject(new Error('script failed'));
    });
    document.head.append(script);
  });
  return turnstileLoad;
}

/**
 * The Cloudflare Turnstile widget in `slot`. Each free preview spends one token: take() hands the
 * token over once and resets the widget. With no site key (a local server without Turnstile) there
 * is no widget, and the server decides.
 */
export function turnstileWidget(slot, siteKey, { onerror } = {}) {
  let token = null;
  let widgetId = null;
  if (!siteKey) {
    slot.closest('.tool-verify')?.setAttribute('hidden', '');
    return { take: () => 'not-configured', reset() {}, hasToken: () => true, focus() {} };
  }
  loadTurnstile().then(
    (turnstile) => {
      widgetId = turnstile.render(slot, {
        sitekey: siteKey,
        theme: 'auto',
        size: slot.clientWidth < 300 ? 'compact' : 'flexible',
        callback: (value) => {
          token = value;
        },
        'expired-callback': () => {
          token = null;
        },
        'error-callback': () => {
          token = null;
          onerror?.({ title: 'The check that you are a person did not work.', message: 'Reload the page and try again. Browser extensions that block scripts can stop it.' });
        },
      });
    },
    () => onerror?.({ title: 'The check that you are a person could not load.', message: 'A browser extension or network filter may be blocking challenges.cloudflare.com. Allow it, or try again later.' }),
  );
  const reset = () => {
    token = null;
    if (widgetId !== null && window.turnstile) window.turnstile.reset(widgetId);
  };
  return {
    hasToken: () => token !== null,
    take() {
      const value = token;
      reset();
      return value;
    },
    reset,
    focus: () => slot.scrollIntoView({ block: 'center' }),
  };
}

/** Per-tab memory, so a visitor who signs in comes back to the preview they made. Storage can be blocked. */
export const tabMemory = {
  get(key) {
    try {
      return JSON.parse(sessionStorage.getItem(key) ?? 'null');
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      sessionStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Private mode or blocked storage: the page still works, the visitor just starts again.
    }
  },
  remove(key) {
    try {
      sessionStorage.removeItem(key);
    } catch {
      // Nothing to remove.
    }
  },
};

/**
 * The visitor's own date and time an ISO timestamp names, in the dashboard's style (dashboard/helpers.js formatDateTime,
 * whose words tests/node/ai-paid-flow.test.ts holds these to): "Dec 4, 2026, 7:27 PM". '' for a time that is not one.
 * `timeZone` is for tests; the pages leave it out.
 */
export function localTime(iso, timeZone) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(date);
}

/**
 * Whether this deployment makes free previews (GET /api/config ai.free_previews): false while it has no
 * Turnstile secret or site key, when every free preview would answer 503 not_configured. An older server
 * that does not send the field is taken to make them.
 */
export function freePreviewsOn(ai) {
  return ai?.free_previews !== false;
}

/**
 * The page without free previews: the notice #ai-no-free shows, and the box of the check that you are a
 * person goes, since no check can be shown. The page script then offers what still works: signed in, the
 * full-size image with credits; signed out, the way to sign in.
 */
export function showFreePreviewsOff(main) {
  const notice = main.querySelector('#ai-no-free');
  if (notice) notice.hidden = false;
  for (const box of main.querySelectorAll('.tool-verify')) box.setAttribute('hidden', '');
}

/**
 * The page with free previews. A page built without them (SITE_AI_FREE_PREVIEWS=off, as production is) prints
 * the box of the check that you are a person and "Preview the first title" hidden, and the submit button with
 * the paid image's words, so that nothing offers a preview before this script knows there is one. When the
 * deployment makes them after all (its Turnstile keys came before its pages were built again), they come back:
 * the boxes and #ai-try are shown, and the button takes its data-preview-label.
 */
export function showFreePreviewsOn(main) {
  for (const box of main.querySelectorAll('.tool-verify')) box.hidden = false;
  const tryButton = main.querySelector('#ai-try');
  if (tryButton) tryButton.hidden = false;
  const submit = main.querySelector('#ai-submit[data-preview-label]');
  if (submit) submit.textContent = submit.dataset.previewLabel;
}

/** Turns the page off when the AI routes are off: the notice shows and every control is disabled. */
export function switchedOff(form) {
  const off = document.getElementById('ai-off');
  if (off) off.hidden = false;
  if (form) for (const control of form.elements) control.disabled = true;
}

/**
 * The page when GET /api/config got no answer that says, after its tries (loadAiConfig): every control is disabled, as
 * when switched off, and the alert `box` (#ai-error) shows the problem of the last answer, not the #ai-off notice, which
 * would say the tools are switched off (P3). A pending paid request's record stays in the history entry, for the
 * lookup of the page opened again.
 */
export function notReached(form, box, problem) {
  if (form) for (const control of form.elements) control.disabled = true;
  if (box) showProblem(box, problem);
}
