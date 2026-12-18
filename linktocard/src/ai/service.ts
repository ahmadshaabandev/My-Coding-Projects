/**
 * The AI tools behind the routes of src/routes/ai.ts (AI-SPEC.md sections 4, 6 and 9).
 *
 *   createCoverPreview   free cover preview: Turnstile, per-client limits, a background from the
 *                        model (checked), the cover at 600 x 315 with the preview mark; both kept
 *                        24 hours, so buying the preview reuses that exact background
 *   createCover          final cover (session or API key): 1 credit
 *   createQrPreview      free QR preview, 600 x 600, verified, preview mark
 *   createQr             paid QR code (session or API key): 2048 x 2048 PNG plus the QR layer as SVG, 1 credit
 *   createGameImage      a game icon or thumbnail (session only: the Roblox and Fortnite pages), on the cover's paid
 *                        path: AI_GAME_SIZES' credits (icon 1, thumbnail 2), held, charged once as one block, and
 *                        refused with 400 before anything is held when its title names a game, brand or character
 *   createClothingImage  a Roblox shirt or pants template (session only: the clothing maker), 585 x 559, on the same
 *                        paid path: AI.creditsPerImage, held and charged once, refused with 400 before anything is
 *                        held when its theme names a game, brand or character
 *   createUpload         a logo or reference image (session): needs a Starter or Pro plan or credits
 *                        for an AI image (402 ai_credits_required), costs no credit, and at most
 *                        AI.maxUploadsPerAccountPerDay per UTC day reach the image check; the same file
 *                        again answers the account's upload of those bytes (uploadOfBytes)
 *   reportAbuse          the public "Report this QR code" form
 *
 * Credits: an image is charged only once it exists and is stored, through the ledger of every image
 * (src/lib/quota.ts chargeRender: a `renders` row whose cache key is the asset id), and only while the
 * row it read is still stored: an image whose charge never completed is deleted by the daily cleanup
 * once it is AI.unpaidImageKeepDays old (src/ai/storage.ts deleteUnpaidAiImages), and never charged. Starter and Pro
 * pay from their monthly allowance, then from top-ups; the Free plan only from top-ups
 * (AI.freePlanAllowance false: 402 ai_credits_required otherwise). Nothing is charged for a request
 * that was refused, flagged, unclean, failed or timed out. A Free account's images carry the Free
 * corner mark, like every Free render, except a clothing design, which carries no mark on any plan (the owner's
 * decision 1 of 2026-12-10).
 *
 * Before its first model call, a request that will charge an image holds the credit that will pay
 * for it (holdAiCredit), and the charge takes the held credit in one batch. With credits for one
 * image, parallel requests therefore make one image, not one each that only one of them can pay for;
 * a request that finds its credits held by the others answers 503 ai_busy (credits_held), not 402.
 * A cover with a fixed id (signed cover URLs, bulk items) is also claimed before anything is made
 * (claimCover): a second request for the same id waits for the first one instead of making its own.
 * The paid work runs in waitUntil (untilSettled), so a client that goes away does not stop a cover
 * whose model call answered from being stored and charged, or its hold and claim from being released.
 * Before any of this, and before a free preview is checked or counted, the AI tables must exist
 * (src/ai/storage.ts assertAiTables).
 *
 * Tool pages (the session routes POST /api/ai/covers and /api/ai/qr; docs/proposals/2026-12-request-ref.md and
 * 2026-12-live-hold.md, approved on 2026-12-05): a request reference pays for one image at most, cover or QR code,
 * within AI.requestRefKeepMs of that image being made, and an account runs one tool-page request per tool at a time
 * (onePaidImagePerRef, src/ai/runs.ts). A repeat of a request that made its image gets that image back (replayed),
 * with nothing charged; a request that meets a running one gets 409 request_in_progress before anything is checked,
 * held or sent to the model. The /v1 routes, bulk items and signed cover URLs are not affected.
 *
 * Every paid cover and QR code (both surfaces, bulk items, signed covers) is stored with a JPEG display copy beside its
 * PNG, from the same pixels (src/ai/storage.ts; docs/proposals/2026-12-next-change-plan.md Part 1 B, approved on
 * 2026-12-05). Only the tool pages' answers name it, as preview_url (previewField), and only when it was stored; the /v1
 * answers are as they were. A copy that could not be made or written leaves the image without one, never unpaid.
 *
 * No text of a request reaches the model: the prompt is buildPrompt of enums and colours
 * (src/ai/prompt.ts), a game image's of the scene ids its title's words name (resolveGameScenes, a fixed table), and a
 * clothing design's of the material and pattern ids its theme's words name (resolveClothingTheme, fixed tables).
 * Title, description and site name are drawn by Satori (src/ai/compose.ts).
 */
import { effectivePlanId, getPlan } from '../billing/plans';
import { quotaRemedy } from '../billing/offers';
import {
  AI,
  AI_CLOTHING,
  AI_COVER_SIZES,
  AI_GAME_SIZES,
  AI_GAMES,
  DAY_MS,
  type AiClothingMaterial,
  type AiClothingPattern,
  type AiClothingType,
  type AiCoverSize,
  type AiGame,
  type AiGameScene,
  type AiGameSize,
  type AiLayout,
  type AiMotif,
  type AiStyle,
} from '../config';
import { all, first, normalizeEmail, run } from '../db/client';
import { checkForPreview } from '../cards/playground-from-check';
import { sha256Hex, toHex } from '../lib/crypto';
import { ApiError, isApiError } from '../lib/errors';
import { sendEmail } from '../lib/email';
import { assertKnownFields, codePointLength, iso, usageJson, type Background, type JsonObject } from '../lib/http';
import { planWatermark, quotaExceededError, sendQuotaEmail } from '../lib/images';
import { chargeRender, getUsage, holdCredits, releaseCreditHold } from '../lib/quota';
import { bumpCounter, limitsDisabled } from '../inspect/limits';
import { createEmojiLoader } from '../render/emoji';
import type { Env, UsageSummary, UserRow } from '../types';
import { releaseAccountUpload, reserveAccountUpload } from './budget';
import { generateCheckedBackground, assertUploadShape, checkUpload, type UploadPurpose } from './checks';
import { composeClothing, composeCover, type CoverMark, type PixelImage } from './compose';
import { blockedNameIn } from './names';
import { parseLayout, parseMotif, parsePalette, parseStyle, resolveClothingTheme, resolveGameScenes, resolveMotif, type PromptSpec } from './prompt';
import { reserveFreePreview, assertTurnstile, freePreviewsReady } from './limits';
import { isBilled } from './provider';
import { composeVerifiedQr, qrLayerSvg, qrMatrix } from './qr';
import { claimRun, newRequestRef, releaseRun, requestInProgressError, runningFromRows, runningStatement, type RunTool } from './runs';
import { aiAssetUrl, aiAttemptR2Key, assertAiTables, assetBytes, deleteAsset, keepUploadUntil, liveAsset, markCharged, paidImagesOfRef, previewUrlOf, qrSvgOf, storeAsset, uploadOfBytes, type AiAssetRow } from './storage';
import { checkQrTarget, logAbuse } from './url-safety';

const COVER_PREVIEW_FIELDS = ['check_id', 'url', 'title', 'description', 'site_name', 'style', 'palette', 'motif', 'layout', 'turnstile_token'] as const;
const COVER_FIELDS = ['background_id', 'title', 'description', 'site_name', 'style', 'palette', 'motif', 'layout', 'preset_id', 'logo_id', 'size'] as const;
const QR_PREVIEW_FIELDS = ['url', 'style', 'palette', 'motif', 'turnstile_token'] as const;
const QR_FIELDS = ['url', 'style', 'palette', 'motif', 'background_id'] as const;
/** No style or motif: a game image has its own prompt (AI.gamePrompt), its scenes from the title's words (AI_GAME_SCENES). */
const GAME_FIELDS = ['game', 'size', 'title', 'palette', 'layout'] as const;
/** A clothing design: its type, an optional theme (read only for words of AI_CLOTHING_PATTERNS and _MATERIALS) and colours. */
const CLOTHING_FIELDS = ['clothing', 'theme', 'palette'] as const;
const REPORT_FIELDS = ['url_or_id', 'reason', 'email'] as const;

/**
 * Errors that cost us nothing and are not the visitor's doing: the free preview is given back.
 * Not given back after neurons were spent on an image that was then refused or could not be
 * drawn (unclean_output, render_failed, url_refused): a loop of those would empty the free budget.
 * Nor for any of these codes when the error is a BilledModelError (src/ai/provider.ts): a model call
 * that answered, or an error after a generation that answered, was billed.
 */
const RELEASING: readonly string[] = ['ai_busy', 'ai_unavailable', 'ai_timeout', 'content_flagged', 'not_configured'];

/** An upload's check that gave no verdict (the budget refused it, the model failed or timed out): its daily count is given back. */
const UNANSWERED: readonly string[] = ['ai_busy', 'ai_unavailable', 'ai_timeout', 'not_configured'];

export interface ClientInfo {
  /** The limit key: IPv4 address or IPv6 /64 (src/lib/rate-limit.ts clientIp). */
  client: string;
  /** CF-Connecting-IP, for Turnstile. */
  remoteIp: string | null;
}

/* ------------------------------------------------------------------ */
/* Fields                                                              */
/* ------------------------------------------------------------------ */

function invalid(message: string, field: string): ApiError {
  return new ApiError('invalid_request', message, { details: { field } });
}

/** Control characters and runs of white space become one space. */
export function normalise(text: string): string {
  return text.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** A text field of the request: absent or empty is null; over `max` code points is 400. */
export function textField(value: unknown, field: string, max: number): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw invalid(`"${field}" must be a string.`, field);
  const text = normalise(value);
  if (text === '') return null;
  if (codePointLength(text) > max) throw invalid(`"${field}" may be at most ${max} characters.`, field);
  return text;
}

/** Page text from a stored check, cut to `max` code points. */
export function cut(text: string | null, max: number): string | null {
  if (text === null) return null;
  const clean = normalise(text);
  if (clean === '') return null;
  const points = [...clean];
  return points.length <= max ? clean : `${points.slice(0, max - 3).join('').trimEnd()}...`;
}

function parseCoverSize(value: unknown): AiCoverSize {
  if (value === undefined) return 'cover';
  if (typeof value === 'string' && value in AI_COVER_SIZES) return value as AiCoverSize;
  throw invalid('"size" must be "cover" (1200 x 630) or "header" (1200 x 400).', 'size');
}

interface CoverText {
  title: string;
  description: string | null;
  siteName: string | null;
}

/** Title, description and site name of the stored OG check `checkId` (no new page fetch). */
async function textFromCheck(db: D1Database, checkId: unknown, now: number): Promise<{ text: Partial<CoverText>; page: string }> {
  if (typeof checkId !== 'string') throw invalid('"check_id" must be the id of a check from the preview checker.', 'check_id');
  const result = await checkForPreview(db, checkId, now);
  if (!result) throw new ApiError('not_found', 'This check has expired. Check the page again, then generate the cover.');
  const max = AI.maxChars;
  const text: Partial<CoverText> = {};
  const title = cut(result.preview.title ?? result.og.title ?? result.page.title, max.title);
  if (title) text.title = title;
  text.description = cut(result.preview.description ?? result.og.description ?? result.page.description, max.description);
  text.siteName = cut(result.preview.site_name ?? result.og.site_name ?? result.preview.domain, max.siteName);
  return { text, page: result.final_url || result.url };
}

/** The page a free cover preview is for (its per-page limit): an http(s) URL, normalised, or null. */
function pageKey(value: unknown): string | null {
  if (typeof value !== 'string' || value.trim() === '') return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('not http');
    url.hash = '';
    return url.href;
  } catch {
    throw invalid('"url" must be the http(s) address of the page.', 'url');
  }
}

function coverText(body: JsonObject, fromCheck: Partial<CoverText>): CoverText {
  const max = AI.maxChars;
  const title = textField(body.title, 'title', max.title) ?? fromCheck.title ?? null;
  if (!title) throw invalid('"title" is required: the text drawn on the cover.', 'title');
  return {
    title,
    description: body.description !== undefined ? textField(body.description, 'description', max.description) : (fromCheck.description ?? null),
    siteName: body.site_name !== undefined ? textField(body.site_name, 'site_name', max.siteName) : (fromCheck.siteName ?? null),
  };
}

function escapeAttribute(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** The tags a page puts in its <head> for this cover. */
export function coverMetaTags(url: string, width: number, height: number, alt: string): string {
  const image = escapeAttribute(url);
  return [
    `<meta property="og:image" content="${image}">`,
    `<meta property="og:image:width" content="${width}">`,
    `<meta property="og:image:height" content="${height}">`,
    `<meta property="og:image:alt" content="${escapeAttribute(alt)}">`,
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:image" content="${image}">`,
  ].join('\n');
}

/* ------------------------------------------------------------------ */
/* Credits                                                             */
/* ------------------------------------------------------------------ */

/** Whether the plan in force pays AI images from its monthly allowance (Starter and Pro; Free only if AI.freePlanAllowance). */
export function allowancePaysAi(user: Pick<UserRow, 'plan' | 'cancel_at'>, now: number): boolean {
  return effectivePlanId(user, now) !== 'free' || AI.freePlanAllowance;
}

export function aiCreditsRequiredError(env: Env, usage: UsageSummary): ApiError {
  const remedy = quotaRemedy(env, getPlan(usage.plan));
  return new ApiError(
    'ai_credits_required',
    `AI images are paid from the images of a Starter or Pro plan, or from top-up images. The Free plan's monthly images do not cover them${remedy ? `; to make AI images, ${remedy}` : ''}.`,
    { details: { usage: usageJson(usage) } },
  );
}

/**
 * 402 for an image of `credits` credits that the account cannot pay. One credit: quotaExceededError, or
 * aiCreditsRequiredError when only top-ups pay. More (a game thumbnail, AI_GAME_SIZES), charged as one block from the
 * allowance or from one top-up (src/lib/quota.ts takeSqlFor): the same two while the account has no credit that pays for
 * AI images at all, else this block's own sentence, with details.credits_needed (the pages show it, not their own
 * words for "no images left", which would not be true then). Not approved yet.
 */
export function cannotPayError(env: Env, usage: UsageSummary, fromAllowance: boolean, credits: number): ApiError {
  const available = (fromAllowance ? usage.remaining : 0) + usage.topup_remaining;
  if (credits <= 1 || available <= 0) return fromAllowance ? quotaExceededError(env, usage) : aiCreditsRequiredError(env, usage);
  const message = fromAllowance
    ? `This image costs ${credits} credits, paid together from your plan's monthly images or from one top-up, and neither has ${credits} left. Nothing was charged.`
    : `This image costs ${credits} credits, paid together from one top-up, and none of your top-ups has ${credits} left. Nothing was charged.`;
  return new ApiError(fromAllowance ? 'quota_exceeded' : 'ai_credits_required', message, { details: { usage: usageJson(usage), credits_needed: credits } });
}

/**
 * 402 unless the account can pay one AI image now. It only reads, and holds nothing: for answers that
 * call no model (HEAD of a signed cover, starting or resuming a bulk job). Before a model call that
 * will charge, holdAiCredit holds the credit instead.
 */
export async function assertCanPay(env: Env, user: UserRow, now: number): Promise<void> {
  const usage = await getUsage(env.DB, user, now);
  const allowance = allowancePaysAi(user, now);
  const available = (allowance ? usage.remaining : 0) + usage.topup_remaining;
  if (available >= AI.creditsPerImage) return;
  throw allowance ? quotaExceededError(env, usage) : aiCreditsRequiredError(env, usage);
}

/** Every credit hold of one account lies strictly between these two (";" follows ":"; ids hold neither). */
export function aiHoldRange(userId: string): { from: string; to: string } {
  return { from: `ai-hold:${userId}:`, to: `ai-hold:${userId};` };
}

/**
 * The kind of a hold, the first part of its bucket after aiHoldRange's `from`: a request that calls
 * the model holds for AI.modelCreditHoldMs, one that reuses a background for AI.creditHoldMs. So a
 * hold's start is its expiry minus its kind's length (holdStart).
 */
const HOLD_KINDS = { model: AI.modelCreditHoldMs, reuse: AI.creditHoldMs } as const;
type HoldKind = keyof typeof HOLD_KINDS;

/** When a hold of this account was taken, from its bucket and expiry; an unknown kind counts as a model hold. */
function holdStart(userId: string, hold: { bucket: string; expires_at: number }): number {
  const kind = hold.bucket.slice(aiHoldRange(userId).from.length).split(':')[0] ?? '';
  return hold.expires_at - ((HOLD_KINDS as Record<string, number | undefined>)[kind] ?? AI.modelCreditHoldMs);
}

export interface AiCreditHold {
  /** Its tool_usage bucket, ai-hold:{account}:{kind}:{random}: the charge deletes it in the batch that takes the credit. */
  bucket: string;
  /** Gives the hold back when no charge took it, unless it was kept. Never throws: a hold that stays stops counting when it expires. */
  release(): Promise<void>;
  /**
   * Keeps the hold for a stored image that still waits for its charge: release() then gives nothing back.
   * The charge that takes that image over deletes it (heldBy), or it expires (newPresetCover).
   */
  keep(): void;
}

/** Retry-After of the 503 that answers a request whose credits are held by the account's other AI images being made (AI.busyRetryAfterSeconds). */
const CREDITS_HELD_RETRY_SECONDS = AI.busyRetryAfterSeconds;

/** "14:05": the UTC time of `at`, rounded up to the minute (the credit is free by then). */
function utcMinute(at: number): string {
  return new Date(Math.ceil(at / 60_000) * 60_000).toISOString().slice(11, 16);
}

/**
 * 503 ai_busy (details.reason credits_held): the account can pay for an image, but its credits are
 * held by its other AI images. When those finish, their charges take the credits, or their holds
 * give them back; either way this is not the 402 of an account with no credits. details.held_until
 * is when the first of those holds expires at the latest (ISO); details.retry_after_seconds is the
 * Retry-After.
 *
 *   - at least one of the holds is younger than AI.modelRequestMs: its request may still be running,
 *     so the credits are held by images "still being made", Retry-After 10
 *   - every one is older: the requests that took them stopped before they finished (a Worker killed,
 *     or still at work 30 s after its client left), and nothing ends their holds before they expire.
 *     The answer says until when (UTC), and Retry-After is the seconds until the first one expires
 *     (at least 10). Its wording is the owner's of 2026-12-05 (UTC kept here for API users; the tool
 *     pages word it in the visitor's own time from the details below)
 *
 * What a page needs to word it truthfully, in details: `holds`, how many live holds the account has;
 * `stopped_requests`, how many of them are older than AI.modelRequestMs (each belongs to one request that
 * stopped before it finished); and `running`, the account's running tool-page requests (src/ai/runs.ts),
 * without the caller's own (`ownRun`, its run row's bucket). The holds and the run rows are read in one batch.
 *
 * `partly`: an image of more credits than one (a game thumbnail, one block) refused while only part of the credits
 * that pay for it is held (review of round 1: "Your remaining credits are held" was untrue then). The message says
 * how many of them are not held and that the others are held, in the two ways above; details add `credits_needed`
 * (the block) and `free_credits` (the credits not held, fewer than the block), from which the pages word it.
 */
async function creditsHeldError(
  db: D1Database,
  userId: string,
  usage: UsageSummary,
  now: number,
  ownRun?: string,
  partly?: { credits: number; free: number },
): Promise<ApiError> {
  const { from, to } = aiHoldRange(userId);
  const [holdRows, runRows] = await db.batch<{ bucket: string; expires_at: number }>([
    db.prepare('SELECT bucket, expires_at FROM tool_usage WHERE bucket > ?1 AND bucket < ?2 AND expires_at > ?3').bind(from, to, now),
    runningStatement(db, userId, now),
  ]);
  const holds = holdRows?.results ?? [];
  const heldUntil = holds.length > 0 ? Math.min(...holds.map((hold) => hold.expires_at)) : null;
  const stopped = holds.filter((hold) => now - holdStart(userId, hold) >= AI.modelRequestMs).length;
  const running = heldUntil === null || stopped < holds.length;
  const retryAfter = running || heldUntil === null ? CREDITS_HELD_RETRY_SECONDS : Math.max(CREDITS_HELD_RETRY_SECONDS, Math.ceil((heldUntil - now) / 1000));
  const allHeld =
    running || heldUntil === null
      ? 'Your remaining credits are held by AI images that are still being made. Nothing was charged; try again when they are finished.'
      : `Your remaining credits are held until ${utcMinute(heldUntil)} UTC by ${holds.length === 1 ? 'an AI image request that stopped before it finished' : 'AI image requests that stopped before they finished'}. Nothing was charged.`;
  // Partly held: the same words for the credits that are held ("The others"), after how many are not.
  const message = partly
    ? `This image costs ${partly.credits} credits, and only ${partly.free} of your credits that pay for AI images ${partly.free === 1 ? 'is' : 'are'} not held. ${allHeld.replace(/^Your remaining credits /, 'The others ')}`
    : allHeld;
  return new ApiError('ai_busy', message, {
    headers: { 'retry-after': String(retryAfter) },
    details: {
      reason: 'credits_held',
      retry_after_seconds: retryAfter,
      ...(heldUntil !== null ? { held_until: iso(heldUntil) } : {}),
      holds: holds.length,
      stopped_requests: stopped,
      running: runningFromRows(userId, runRows?.results ?? [], now, ownRun),
      ...(partly ? { credits_needed: partly.credits, free_credits: partly.free } : {}),
      usage: usageJson(usage),
    },
  });
}

/**
 * Before the first model call of a request that will charge an AI image: holds AI.creditsPerImage of
 * the account's credits (src/lib/quota.ts holdCredits), for AI.modelCreditHoldMs when the request
 * will call the model, else AI.creditHoldMs. Holds of parallel requests and the charges that take
 * them are decided one at a time against the credits, so with credits for n images at most n
 * requests reach the model. The charge deletes the hold in the batch that takes the credit
 * (takeAiCredit's `hold`); the caller calls release() in a finally for every other ending, and runs
 * its work in waitUntil (untilSettled), so that a client going away ends it the same way. One ending
 * keeps it instead (keep): a cover of a fixed id stored before a take whose outcome is unknown (a D1
 * error), which a later attempt charges with this hold (newPresetCover, heldBy).
 *
 * Refused: when the account cannot pay one image even with no hold of its own, the 402 the charge
 * would give, as assertCanPay does (quota_exceeded, or ai_credits_required when only top-ups may
 * pay). When it can, the credits are held by its other AI images: 503 ai_busy (credits_held,
 * creditsHeldError) with Retry-After, which the bulk consumer waits out without failing the item.
 * `ownRun`: the bucket of the caller's run row (a tool-page request), left out of that answer's running list.
 *
 * Left out: a charge that is not an AI image (a card, chart or PDF) does not look at holds, so one
 * that takes the last credit while an AI image is being made makes that image's charge fail (402,
 * the image deleted). That costs one generation per credit spent elsewhere at that moment.
 */
export async function holdAiCredit(env: Env, user: UserRow, now: number, options: { callsModel: boolean; ownRun?: string; credits?: number }): Promise<AiCreditHold> {
  await assertAiTables(env.DB);
  const fromAllowance = allowancePaysAi(user, now);
  const { from } = aiHoldRange(user.id);
  const kind: HoldKind = options.callsModel ? 'model' : 'reuse';
  const bucket = `${from}${kind}:${toHex(crypto.getRandomValues(new Uint8Array(12)))}`;
  const expiresAt = now + HOLD_KINDS[kind];
  // AI.creditsPerImage, or a game size's credits (AI_GAME_SIZES), held as one block that must fit one place.
  const credits = options.credits ?? AI.creditsPerImage;
  const { held, usage, largestTopup, heldUnits } = await holdCredits(env.DB, user, { bucket, range: aiHoldRange(user.id), units: credits, expiresAt, fromAllowance }, now);
  if (!held) {
    // usage is read in the same batch, without the holds: what the account could pay if no image of it were being made.
    const allowanceLeft = fromAllowance ? usage.remaining : 0;
    const fits = credits === 1 ? allowanceLeft + usage.topup_remaining >= credits : allowanceLeft >= credits || (largestTopup ?? 0) >= credits;
    if (!fits) throw cannotPayError(env, usage, fromAllowance, credits);
    // A block refused while some of the credits that pay for it are not held (fewer than the block: heldUnits is read
    // in the batch that refused it). For one credit this never comes: a refusal leaves none of them free.
    const free = allowanceLeft + usage.topup_remaining - (heldUnits ?? 0);
    const partly = credits > 1 && free > 0 && free < credits ? { credits, free } : undefined;
    throw await creditsHeldError(env.DB, user.id, usage, now, options.ownRun, partly);
  }
  let kept = false;
  return {
    bucket,
    release: async () => {
      if (kept) return;
      await releaseCreditHold(env.DB, bucket).catch((error: unknown) => console.error('An AI credit hold was not released; it stops counting when it expires:', error));
    },
    keep: () => {
      kept = true;
    },
  };
}

/**
 * Paid work that holds a credit or a cover claim runs to its end when the client goes away:
 * Cloudflare cancels a request's tasks on a disconnect unless they are in waitUntil, which allows
 * about 30 s more (as src/pdf/service.ts untilSettled does for PDFs). So a cover whose model call
 * answered is still stored and charged, and its hold and claim released, instead of left to lapse
 * with the model call unpaid. Its result and error still go to the caller.
 */
export function untilSettled<T>(background: Background, work: Promise<T>): Promise<T> {
  background(
    work.then(
      () => undefined,
      () => undefined,
    ),
  );
  return work;
}

/**
 * Before an upload's image check: 402 ai_credits_required unless the plan in force is Starter or Pro,
 * or the account has credits that pay for an AI image now (top-ups; on the Free plan its monthly images
 * only if AI.freePlanAllowance). The same parts as assertCanPay. Nothing is charged for an upload.
 */
export async function assertMayUpload(env: Env, user: UserRow, now: number): Promise<void> {
  if (effectivePlanId(user, now) !== 'free') return;
  const usage = await getUsage(env.DB, user, now);
  const available = (allowancePaysAi(user, now) ? usage.remaining : 0) + usage.topup_remaining;
  if (available >= AI.creditsPerImage) return;
  const remedy = quotaRemedy(env, getPlan(usage.plan));
  throw new ApiError(
    'ai_credits_required',
    `Uploading a logo needs a Starter or Pro plan, or ${AI.freePlanAllowance ? 'images left' : 'top-up images'} to pay for AI images. The upload itself costs nothing${remedy ? `; to upload one, ${remedy}` : ''}.`,
    { details: { usage: usageJson(usage) } },
  );
}

/** Whether the ledger holds the charge of an AI asset (a 'plan' or 'topup' row whose cache key is its id). */
export async function chargedInLedger(db: D1Database, row: Pick<AiAssetRow, 'id' | 'owner_id'>): Promise<boolean> {
  if (row.owner_id === null) return false;
  const ledger = await first<{ charged_to: string }>(db, LEDGER_OF_ASSET_SQL, row.id, row.owner_id);
  return ledger?.charged_to === 'plan' || ledger?.charged_to === 'topup';
}

type AiCharge = { status: 'charged'; usage: UsageSummary } | { status: 'held_elsewhere' };

interface ChargeOptions {
  /** Further stored files of the image (the SVG of a QR code): deleted with it when nothing is taken. */
  extra?: AiAssetRow[];
  /** The charge-once record of a signed cover, written in the transaction that takes the credit. */
  chargeRecord?: { bucket: string; ttlMs: number };
  /**
   * The bucket of the credit hold that pays for this image (holdAiCredit): this request's own, or the
   * hold of a request that stopped after storing the image (heldBy). Deleted in the transaction that
   * takes the credit.
   */
  hold?: string;
  /** A 'pending' ledger row of this id claimed before this time is taken over (chargeRender): its charge stopped before its take. */
  takeOverPendingBefore?: number;
  /** What the image costs: AI.creditsPerImage, or a game size's credits (AI_GAME_SIZES), taken as one block. */
  credits?: number;
}

/**
 * Takes the credit of one stored image through the ledger, and in the same transaction marks the
 * image paid (charged_to, credits_used: what src/ai/storage.ts serves and lists by), writes
 * `chargeRecord`, the charge-once record of a signed cover, and deletes `hold`. 'held_elsewhere': a ledger
 * row for this id exists already, so another attempt at a fixed id holds its charge, or the image was
 * deleted after it was read (the daily cleanup of unpaid images: chargeRender takes a credit only while
 * this exact row is stored); nothing was taken and nothing is deleted. Either way the caller looks at
 * the image again: a deleted one is gone, and a cover with a fixed id is then made again and charged once. When nothing could be taken, the image (and `extra`, the SVG of a QR
 * code) is deleted again and 402 answers. Sends the 90% / 100% allowance notices like every charge.
 */
async function takeAiCredit(env: Env, background: Background, user: UserRow, asset: AiAssetRow, template: string, now: number, options: ChargeOptions = {}): Promise<AiCharge> {
  const { extra = [], chargeRecord, hold, takeOverPendingBefore, credits = AI.creditsPerImage } = options;
  const fromAllowance = allowancePaysAi(user, now);
  const charge = await chargeRender(
    env.DB,
    user,
    {
      cacheKey: asset.id,
      siteId: null,
      source: 'api',
      template,
      width: asset.width,
      height: asset.height,
      format: 'png',
      bytes: asset.bytes + extra.reduce((sum, row) => sum + row.bytes, 0),
      r2Key: asset.r2_key,
      ttlMs: getPlan(user.plan).cacheDays * DAY_MS,
      ...(chargeRecord ? { chargeRecord } : {}),
      ...(hold ? { releaseHold: hold } : {}),
      // Marked paid with the take, never after it: an image is served and listed only once it is paid.
      markAsset: { id: asset.id, credits },
    },
    now,
    { fromAllowance, ...(takeOverPendingBefore !== undefined ? { takeOverPendingBefore } : {}) },
  );
  if (charge.status === 'duplicate') return { status: 'held_elsewhere' };
  if (charge.status !== 'charged') {
    for (const row of [...extra, asset]) await deleteAsset(env, row);
    throw cannotPayError(env, charge.usage, fromAllowance, credits);
  }
  const percent = charge.crossed100 ? 100 : charge.crossed90 ? 90 : null;
  if (percent !== null) background(sendQuotaEmail(env, user, percent, charge.usage));
  return { status: 'charged', usage: charge.usage };
}

/** takeAiCredit for an image with a random id, which no other attempt can hold: anything but a charge deletes it again. */
async function chargeAiImage(env: Env, background: Background, user: UserRow, asset: AiAssetRow, template: string, now: number, options: ChargeOptions = {}): Promise<UsageSummary> {
  const charge = await takeAiCredit(env, background, user, asset, template, now, options);
  if (charge.status === 'charged') return charge.usage;
  for (const row of [...(options.extra ?? []), asset]) await deleteAsset(env, row);
  throw new ApiError('internal_error', 'The image could not be charged. Nothing was charged; try again.');
}

export function planMark(user: Pick<UserRow, 'plan'>): Exclude<CoverMark, 'preview'> {
  return planWatermark(user) === 'none' ? 'none' : 'free';
}

/* ------------------------------------------------------------------ */
/* Backgrounds                                                         */
/* ------------------------------------------------------------------ */

/** What a background is drawn for: a cover, a QR code, a game image of one of AI_GAME_SIZES, or a clothing design. */
type Tool = 'cover' | 'qr' | AiGameSize | AiClothingType;

interface BackgroundMeta {
  tool?: Tool;
  style?: AiStyle;
  motif?: AiMotif;
  /** A game image's background: the scene ids of its title (src/ai/prompt.ts resolveGameScenes). */
  scenes?: AiGameScene[];
  /** A clothing design's print: the pattern ids of its theme (src/ai/prompt.ts resolveClothingTheme). */
  patterns?: AiClothingPattern[];
  /** A clothing design's material, when its theme names one (src/ai/prompt.ts resolveClothingTheme). */
  material?: AiClothingMaterial;
  layout?: AiLayout;
  palette?: string[];
}

function metaOf(row: Pick<AiAssetRow, 'meta'>): BackgroundMeta & Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(row.meta);
    return typeof value === 'object' && value !== null ? (value as BackgroundMeta & Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function pixelImage(row: Pick<AiAssetRow, 'mime' | 'width' | 'height'>, bytes: Uint8Array): PixelImage {
  if (row.mime === 'image/svg+xml') throw new Error('an SVG is not a pixel image');
  return { bytes, mime: row.mime, width: row.width, height: row.height };
}

/**
 * A background named by background_id: an unexpired background of this tool that belongs to this
 * account, or that is behind a free preview (owner NULL; its 64-hex id came with the preview).
 */
async function reusableBackground(env: Env, user: UserRow, id: unknown, tool: Tool, now: number): Promise<{ row: AiAssetRow; image: PixelImage }> {
  const row = await liveAsset(env.DB, id, now);
  if (!row || row.kind !== 'background' || (row.owner_id !== null && row.owner_id !== user.id) || metaOf(row).tool !== tool) {
    throw new ApiError('not_found', 'Background not found. Backgrounds are kept for 24 hours; generate a new one.', { details: { field: 'background_id' } });
  }
  return { row, image: pixelImage(row, await assetBytes(env.BUCKET, row)) };
}

/**
 * What the model is asked for: a cover or QR background (a style and a motif), a game image (AI.gamePrompt), each with a
 * layout, or a clothing design's print (AI.clothingPrompt), which has none: it fills the whole picture.
 */
type BackgroundLook =
  | { tool: 'cover' | 'qr'; style: AiStyle; motif: AiMotif; layout: AiLayout }
  | {
      tool: AiGameSize;
      /** The scene ids of the title's words (src/ai/prompt.ts resolveGameScenes). */
      scenes: AiGameScene[];
      /** A game image without a title (src/ai/prompt.ts GamePromptSpec.untitled). */
      untitled?: boolean;
      layout: AiLayout;
    }
  | {
      tool: AiClothingType;
      /** The pattern ids of the theme's words (src/ai/prompt.ts resolveClothingTheme). */
      patterns: AiClothingPattern[];
      /** The material id of the theme's words, if any (src/ai/prompt.ts resolveClothingTheme). */
      material: AiClothingMaterial | null;
    };

type NewBackground = BackgroundLook & {
  scope: 'free' | 'account';
  user: UserRow | null;
  palette: string[];
  width: number;
  height: number;
  ttlMs: number;
};

async function newBackground(env: Env, background: Background, spec: NewBackground, now: number): Promise<{ row: AiAssetRow; image: PixelImage }> {
  const prompt: PromptSpec =
    'patterns' in spec
      ? { kind: spec.tool, material: spec.material, patterns: spec.patterns, palette: spec.palette }
      : 'scenes' in spec
        ? { kind: spec.tool, scenes: spec.scenes, layout: spec.layout, palette: spec.palette, ...(spec.untitled ? { untitled: true } : {}) }
        : { kind: spec.tool, style: spec.style, motif: spec.motif, layout: spec.layout, palette: spec.palette };
  const generated = await generateCheckedBackground(env, background, { scope: spec.scope, userId: spec.user?.id ?? null, spec: prompt, width: spec.width, height: spec.height }, now);
  const { image } = generated;
  const row = await storeAsset(
    env,
    {
      ownerId: spec.user?.id ?? null,
      kind: 'background',
      mime: image.mime,
      width: image.width,
      height: image.height,
      meta: {
        tool: spec.tool,
        ...('patterns' in prompt ? { patterns: [...prompt.patterns], ...(prompt.material ? { material: prompt.material } : {}) } : 'scenes' in prompt ? { scenes: [...prompt.scenes], layout: prompt.layout } : { style: prompt.style, motif: prompt.motif, layout: prompt.layout }),
        palette: spec.palette,
        model: image.model,
        attempts: generated.attempts,
        estimated_neurons: generated.neurons,
      },
      expiresAt: now + spec.ttlMs,
    },
    image.bytes,
    now,
  );
  return { row, image: { bytes: image.bytes, mime: image.mime, width: image.width, height: image.height } };
}

/**
 * A free preview that failed after the model ran stays counted (see RELEASING): its answer says so, with
 * the first sentence of `error` and without "try again", since trying again for the same page or
 * link answers 429 for the rest of the UTC day. `what` names the per-page limit ('page' or 'link'),
 * null when the preview had none.
 */
function countedPreviewError(error: ApiError, what: 'page' | 'link' | null): ApiError {
  const reason = /^[^.]*\./.exec(error.message)?.[0] ?? 'The preview could not be made.';
  const counted = what ? `This still counts as today's free preview for this ${what}, because the image model ran.` : "This still counts as one of today's free previews, because the image model ran.";
  return new ApiError(error.code, `${reason} ${counted} Nothing was charged.`, { ...(error.details ? { details: error.details } : {}), ...(error.headers ? { headers: error.headers } : {}) });
}

/**
 * Runs a free preview's work under its reservation: given back when the failure was not the
 * visitor's and no model call that answered was spent on it; otherwise the answer says that the
 * preview still counts (countedPreviewError).
 */
async function underReservation<T>(release: () => Promise<void>, what: 'page' | 'link' | null, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    if (RELEASING.includes(error.code) && !isBilled(error)) {
      await release().catch(() => undefined);
      throw error;
    }
    throw countedPreviewError(error, what);
  }
}

/* ------------------------------------------------------------------ */
/* Tool 1: covers                                                      */
/* ------------------------------------------------------------------ */

export async function createCoverPreview(env: Env, background: Background, body: JsonObject, client: ClientInfo, now: number): Promise<Record<string, unknown>> {
  assertKnownFields(body, COVER_PREVIEW_FIELDS);
  // Every field that needs no lookup is checked before the Turnstile token is spent.
  const style = parseStyle(body.style);
  const palette = parsePalette(body.palette);
  const motifChoice = parseMotif(body.motif);
  const layout = parseLayout(body.layout);
  if (body.check_id === undefined) coverText(body, {});
  const urlPage = body.check_id === undefined ? pageKey(body.url) : null;
  await assertAiTables(env.DB);
  await assertTurnstile(env, body.turnstile_token, client.remoteIp);
  const fromCheck = body.check_id !== undefined ? await textFromCheck(env.DB, body.check_id, now) : null;
  const text = coverText(body, fromCheck?.text ?? {});
  const page = fromCheck?.page ?? urlPage;
  const motif = resolveMotif(motifChoice, text.title);

  const reservation = await reserveFreePreview(env, client.client, page, now);
  const ttlMs = AI.freePreviewTtlMs;
  return underReservation(reservation.release, page === null ? null : 'page', async () => {
    const bg = await newBackground(env, background, { tool: 'cover', scope: 'free', user: null, style, motif, layout, palette, ...AI.coverSizes.cover.generate, ttlMs }, now);
    const composed = await composeCover({ size: 'cover', layout, text, background: bg.image, mark: 'preview', outputWidth: AI.previewCover.width }, { loadEmoji: createEmojiLoader(env.ASSETS) });
    const preview = await storeAsset(
      env,
      { ownerId: null, kind: 'preview', mime: 'image/png', width: composed.width, height: composed.height, parentId: bg.row.id, meta: { tool: 'cover', layout }, expiresAt: now + ttlMs },
      composed.bytes,
      now,
    );
    return {
      preview_id: preview.id,
      image_url: aiAssetUrl(env, preview.id, 'image/png'),
      width: preview.width,
      height: preview.height,
      expires_at: iso(now + ttlMs),
      background_id: bg.row.id,
      style,
      motif,
      layout,
    };
  });
}

interface PresetRow {
  id: string;
  style: string;
  palette: string;
  motif: string;
  layout: string;
  size: string;
  logo_id: string | null;
}

async function loadPreset(db: D1Database, userId: string, id: unknown): Promise<PresetRow> {
  const row = typeof id === 'string' && /^aip_[A-Za-z0-9_-]{1,64}$/.test(id) ? await first<PresetRow>(db, 'SELECT * FROM ai_presets WHERE id = ?1 AND user_id = ?2', id, userId) : null;
  if (!row) throw new ApiError('not_found', 'Preset not found.', { details: { field: 'preset_id' } });
  return row;
}

function presetPalette(row: PresetRow | null): unknown {
  if (!row) return undefined;
  try {
    return JSON.parse(row.palette) as unknown;
  } catch {
    return undefined;
  }
}

async function accountLogo(env: Env, user: UserRow, id: unknown, now: number): Promise<PixelImage | null> {
  if (id === undefined || id === null) return null;
  const row = await liveAsset(env.DB, id, now);
  if (!row || row.kind !== 'logo' || row.owner_id !== user.id) {
    throw new ApiError('not_found', 'Logo not found. Uploads are kept for 24 hours unless a preset keeps them; upload it again.', { details: { field: 'logo_id' } });
  }
  return pixelImage(row, await assetBytes(env.BUCKET, row));
}

/**
 * What the session routes pass for a tool page's paid request (src/routes/ai.ts), not part of the API.
 *   requestRef  the page's own reference of that request (takeRequestRef), kept in the image's meta as request_ref and
 *               listed by GET /api/ai/assets, so that a page whose request ended without a clear answer, or that was
 *               reloaded while it ran, finds the image of that request and no other (site/public/assets/js/ai-tools.js
 *               findMadeImage). It pays for one image at most (onePaidImagePerRef). Read only with toolPage.
 *   toolPage    the request comes from a tool page (the session routes): it takes the run row of src/ai/runs.ts and is
 *               answered by its reference (onePaidImagePerRef). Without a requestRef the server makes one, written
 *               into the run row and the image's meta. Without toolPage (the /v1 routes, which take no reference)
 *               the request runs as before.
 */
export interface PaidRequestOptions {
  requestRef?: string;
  toolPage?: true;
}

/**
 * What paidCover and paidQr are given: the reference for the image's meta, the caller's run row (holdAiCredit's
 * ownRun), and whether the answer is a tool page's (toolPage: it names the display copy, previewField).
 */
interface PaidWork {
  requestRef?: string;
  ownRun?: string;
  toolPage?: true;
}

/** preview_url for a tool page's answer: the stored image's display copy, left out when it has none. */
function previewField(env: Env, row: AiAssetRow): { preview_url?: string } {
  const url = previewUrlOf(env, row);
  return url ? { preview_url: url } : {};
}

/** POST /api/ai/covers and /v1/ai/covers: runs to its end in waitUntil (untilSettled), also when the client goes away. */
export function createCover(env: Env, background: Background, user: UserRow, body: JsonObject, now: number, options: PaidRequestOptions = {}): Promise<Record<string, unknown>> {
  if (!options.toolPage) return untilSettled(background, paidCover(env, background, user, body, now, {}));
  return untilSettled(background, onePaidImagePerRef(env, user, 'cover', options.requestRef, now, (work) => paidCover(env, background, user, body, now, work)));
}

/* ------------------------------------------------------------------ */
/* Tool pages: one image per request reference, one request per tool   */
/* ------------------------------------------------------------------ */

/**
 * 409 conflict (details.reason request_ref_used): the reference already paid for an image of the other tool, or for
 * more than one image (images made before this rule). Nothing was made, checked or charged. Approved on 2026-12-05.
 */
function requestRefUsedError(): ApiError {
  return new ApiError('conflict', 'This request reference was already used for another image. Nothing was charged. See Recent AI images in your dashboard.', {
    details: { reason: 'request_ref_used' },
  });
}

/**
 * The tool-page tool an image of the account was made by: a QR code, a game image or a clothing design (its meta's
 * tool), else a cover.
 */
function toolOfImage(row: AiAssetRow): RunTool {
  if (row.kind === 'qr') return 'qr';
  const tool = metaOf(row).tool;
  if (typeof tool !== 'string') return 'cover';
  if (Object.hasOwn(AI_GAME_SIZES, tool)) return tool as AiGameSize;
  return Object.hasOwn(AI_CLOTHING.types, tool) ? (tool as AiClothingType) : 'cover';
}

/**
 * The credits a paid image cost: its mark, or, for one paid by its ledger row before the mark was written, what its
 * tool charges (a game size's credits, else one image's: a clothing design costs one image's).
 */
const creditsOf = (row: AiAssetRow): number => {
  if (row.charged_to !== null) return row.credits_used;
  const tool = toolOfImage(row);
  return tool === 'icon' || tool === 'thumbnail' ? AI_GAME_SIZES[tool].credits : AI.creditsPerImage;
};

/**
 * The answer to a repeat of the request that made this paid cover: what is stored, with "replayed": true and the
 * account's usage now. Left out, since nothing of the request's own text is stored: meta_tags (the page builds them
 * from its own title, as for an image its lookup found).
 */
async function replayedCover(env: Env, user: UserRow, row: AiAssetRow, now: number): Promise<Record<string, unknown>> {
  const meta = metaOf(row);
  return {
    id: row.id,
    url: aiAssetUrl(env, row.id, 'image/png'),
    width: row.width,
    height: row.height,
    size: meta.size === 'header' ? 'header' : 'cover',
    background_id: row.parent_id,
    credits_used: creditsOf(row),
    created_at: iso(row.created_at),
    usage: usageJson(await getUsage(env.DB, user, now)),
    replayed: true,
    ...previewField(env, row),
  };
}

/** replayedCover for a QR code: its PNG and the SVG of its QR layer. Left out: encoded_url (the address is not stored). */
async function replayedQr(env: Env, user: UserRow, row: AiAssetRow, now: number): Promise<Record<string, unknown>> {
  const svg = await qrSvgOf(env.DB, row);
  const attempt = metaOf(row).attempt;
  return {
    id: row.id,
    png_url: aiAssetUrl(env, row.id, 'image/png'),
    svg_url: svg ? aiAssetUrl(env, svg.id, 'image/svg+xml') : null,
    width: row.width,
    height: row.height,
    verified: true,
    ...(typeof attempt === 'number' ? { attempt } : {}),
    background_id: row.parent_id,
    credits_used: creditsOf(row),
    created_at: iso(row.created_at),
    usage: usageJson(await getUsage(env.DB, user, now)),
    replayed: true,
    ...previewField(env, row),
  };
}

/**
 * The look of onePaidImagePerRef: the replay of the paid image of this tool that `ref` made (in the last
 * AI.requestRefKeepMs), 409 request_ref_used when it paid for an image of the other tool or for more than one, or null
 * when it paid for none (it was never used, or every request with it ended without a paid image).
 */
async function answerUsedRef(env: Env, user: UserRow, tool: RunTool, ref: string, now: number): Promise<Record<string, unknown> | null> {
  const paid = await paidImagesOfRef(env.DB, user.id, ref, now);
  if (paid.length === 0) return null;
  const [image] = paid;
  // A game image is stored as a cover (no new kind without a migration): its tool is in its meta (toolOfImage).
  if (paid.length > 1 || toolOfImage(image!) !== tool) throw requestRefUsedError();
  if (tool === 'cover') return replayedCover(env, user, image!, now);
  if (tool === 'shirt' || tool === 'pants') return replayedClothing(env, user, image!, now);
  return tool === 'qr' ? replayedQr(env, user, image!, now) : replayedGame(env, user, image!, now);
}

/**
 * A tool page's paid request (createCover and createQr with toolPage), in this order:
 *   1. the look: a reference that already paid for this tool's image gets that image back (replayed), with nothing
 *      charged, made or checked; one that paid for another image, 409 request_ref_used (answerUsedRef)
 *   2. the run row (src/ai/runs.ts claimRun), before the body checks, the URL checks, the credit hold and the model:
 *      while another request of this account and tool, or with this reference, runs, 409 request_in_progress, which
 *      names it
 *   3. the look again, under the run row: a request with this reference that ended between 1 and 2
 *   4. `make`, today's paidCover or paidQr: body checks, URL checks, hold, model, store, charge
 *   5. the run row released in a finally, after the charge batch committed or the work ended without one
 * A request without a reference (an older page, a hand-made call) gets one made here (newRequestRef), written into
 * the run row and the image's meta; it skips the looks, as no image can carry a reference just made. Every step runs
 * in the caller's untilSettled, so a client that goes away still releases the row.
 */
async function onePaidImagePerRef(
  env: Env,
  user: UserRow,
  tool: RunTool,
  sentRef: string | undefined,
  now: number,
  make: (work: PaidWork) => Promise<Record<string, unknown>>,
): Promise<Record<string, unknown>> {
  await assertAiTables(env.DB);
  const ref = sentRef ?? newRequestRef();
  if (sentRef !== undefined) {
    const replay = await answerUsedRef(env, user, tool, ref, now);
    if (replay) return replay;
  }
  const claim = await claimRun(env.DB, user.id, tool, ref, now);
  if (!claim.held) throw requestInProgressError(claim.running);
  try {
    if (sentRef !== undefined) {
      const replay = await answerUsedRef(env, user, tool, ref, now);
      if (replay) return replay;
    }
    return await make({ requestRef: ref, ownRun: claim.bucket, toolPage: true });
  } finally {
    await releaseRun(env.DB, claim);
  }
}

async function paidCover(env: Env, background: Background, user: UserRow, body: JsonObject, now: number, { requestRef, ownRun, toolPage }: PaidWork): Promise<Record<string, unknown>> {
  assertKnownFields(body, COVER_FIELDS);
  const preset = body.preset_id !== undefined ? await loadPreset(env.DB, user.id, body.preset_id) : null;
  const text = coverText(body, {});
  const size = parseCoverSize(body.size ?? preset?.size);
  const layout = parseLayout(body.layout ?? preset?.layout);
  const logo = await accountLogo(env, user, body.logo_id ?? preset?.logo_id ?? undefined, now);
  const reuse = body.background_id !== undefined;
  // Validated before anything is spent, also when a reused background makes them unused.
  const style = reuse && body.style === undefined && !preset ? null : parseStyle(body.style ?? preset?.style);
  const palette = parsePalette(body.palette ?? presetPalette(preset));
  const motif = parseMotif(body.motif ?? preset?.motif);

  // Held before the model call, and also when a background is reused, so every paid cover is decided the same way.
  const hold = await holdAiCredit(env, user, now, { callsModel: !reuse, ...(ownRun ? { ownRun } : {}) });
  try {
    const bg = reuse
      ? await reusableBackground(env, user, body.background_id, 'cover', now)
      : await newBackground(
          env,
          background,
          { tool: 'cover', scope: 'account', user, style: style!, motif: resolveMotif(motif, text.title), layout, palette, ...AI.coverSizes[size].generate, ttlMs: AI.backgroundTtlMs },
          now,
        );

    const composed = await composeCover({ size, layout, text, background: bg.image, logo, mark: planMark(user), displayCopy: true }, { loadEmoji: createEmojiLoader(env.ASSETS) });
    const cover = await storeAsset(
      env,
      {
        ownerId: user.id,
        kind: 'cover',
        mime: 'image/png',
        width: composed.width,
        height: composed.height,
        parentId: bg.row.id,
        meta: { tool: 'cover', size, layout, reused_background: reuse, ...(requestRef ? { request_ref: requestRef } : {}) },
        expiresAt: null,
        display: composed.display ?? null,
      },
      composed.bytes,
      now,
    );
    const usage = await chargeAiImage(env, background, user, cover, 'ai-cover', now, { hold: hold.bucket });
    const url = aiAssetUrl(env, cover.id, 'image/png');
    return {
      id: cover.id,
      url,
      width: cover.width,
      height: cover.height,
      size,
      background_id: bg.row.id,
      credits_used: AI.creditsPerImage,
      meta_tags: coverMetaTags(url, cover.width, cover.height, text.title.slice(0, AI.maxChars.alt)),
      created_at: iso(now),
      usage: usageJson(usage),
      ...(toolPage ? previewField(env, cover) : {}),
    };
  } finally {
    await hold.release();
  }
}

/* ------------------------------------------------------------------ */
/* Game images: a Roblox icon or thumbnail, a Fortnite thumbnail       */
/* ------------------------------------------------------------------ */

/** The game of POST /api/ai/game-images: a key of AI_GAMES. */
function parseGame(value: unknown): AiGame {
  if (typeof value === 'string' && value in AI_GAMES) return value as AiGame;
  throw invalid(`"game" must be one of ${Object.keys(AI_GAMES).join(', ')}.`, 'game');
}

/** The size of a game image: one the game makes (AI_GAMES); may be left out when the game makes one size only. */
function parseGameSize(game: AiGame, value: unknown): AiGameSize {
  const sizes: readonly AiGameSize[] = AI_GAMES[game];
  if (value === undefined && sizes.length === 1) return sizes[0]!;
  if (typeof value === 'string' && (sizes as readonly string[]).includes(value)) return value as AiGameSize;
  throw invalid(`"size" must be ${sizes.map((size) => `"${size}"`).join(' or ')} for ${game}.`, 'size');
}

/**
 * 400 invalid_request (details.reason blocked_name, details.name as AI.blockedNames spells it): a text of the request
 * holds the name of a game, a brand or a character (src/ai/names.ts). Answered before the run row, the credit hold and
 * any model call: nothing was made, held or charged. One sentence (round 1 of 2026-12-10: "one short refusal
 * sentence"), not approved yet.
 */
function blockedNameError(field: 'title' | 'theme', name: string): ApiError {
  return new ApiError('invalid_request', `The ${field} contains a game, brand or character name that is not allowed here (${name}), so nothing was made or charged.`, {
    details: { field, reason: 'blocked_name', name },
  });
}

/**
 * POST /api/ai/game-images (session only: the game pages): a game icon or thumbnail on the cover's paid path
 * (onePaidImagePerRef: the one-use request_ref and the live hold, with the size as its tool; then paidGame). The game
 * and the size are read first, since the size is the run row's tool, and the title's name block comes before anything
 * else runs (no run row, no credit hold, no model call: a title with a blocked name never made an image, so there is
 * nothing to replay); every other field is checked under the run row.
 */
export async function createGameImage(env: Env, background: Background, user: UserRow, body: JsonObject, now: number, options: PaidRequestOptions = {}): Promise<Record<string, unknown>> {
  assertKnownFields(body, GAME_FIELDS);
  const game = parseGame(body.game);
  const size = parseGameSize(game, body.size);
  const title = textField(body.title, 'title', AI.maxChars.title);
  const blocked = blockedNameIn(title);
  if (blocked) throw blockedNameError('title', blocked);
  return untilSettled(background, onePaidImagePerRef(env, user, size, options.requestRef, now, (work) => paidGame(env, background, user, body, game, size, title, now, work)));
}

/**
 * A game image: the body checks (the title was read and its names checked by createGameImage), the hold of the size's
 * credits (one block), a new background drawn at the size and checked (the game prompt, AI.gamePrompt: the scenes of the
 * title's words, resolveGameScenes, never the title), the optional title set on it by the cover's
 * renderer (no title: the picture alone), stored as a cover (meta: tool and size, game, request_ref) with its display
 * copy, and charged once, the size's credits.
 */
async function paidGame(
  env: Env,
  background: Background,
  user: UserRow,
  body: JsonObject,
  game: AiGame,
  size: AiGameSize,
  title: string | null,
  now: number,
  { requestRef, ownRun }: PaidWork,
): Promise<Record<string, unknown>> {
  const palette = parsePalette(body.palette);
  const layout = parseLayout(body.layout);
  const spec = AI_GAME_SIZES[size];

  const hold = await holdAiCredit(env, user, now, { callsModel: true, credits: spec.credits, ...(ownRun ? { ownRun } : {}) });
  try {
    const bg = await newBackground(
      env,
      background,
      { tool: size, scenes: resolveGameScenes(title), untitled: title === null, scope: 'account', user, layout, palette, ...spec.generate, ttlMs: AI.backgroundTtlMs },
      now,
    );
    const composed = await composeCover(
      { size, layout, text: title === null ? null : { title, description: null, siteName: null }, background: bg.image, mark: planMark(user), displayCopy: true },
      { loadEmoji: createEmojiLoader(env.ASSETS) },
    );
    const image = await storeAsset(
      env,
      {
        ownerId: user.id,
        kind: 'cover',
        mime: 'image/png',
        width: composed.width,
        height: composed.height,
        parentId: bg.row.id,
        meta: { tool: size, size, game, layout, titled: title !== null, ...(requestRef ? { request_ref: requestRef } : {}) },
        expiresAt: null,
        display: composed.display ?? null,
      },
      composed.bytes,
      now,
    );
    const usage = await chargeAiImage(env, background, user, image, `ai-${size}`, now, { hold: hold.bucket, credits: spec.credits });
    return {
      id: image.id,
      url: aiAssetUrl(env, image.id, 'image/png'),
      width: image.width,
      height: image.height,
      game,
      size,
      credits_used: spec.credits,
      created_at: iso(now),
      usage: usageJson(usage),
      ...previewField(env, image),
    };
  } finally {
    await hold.release();
  }
}

/** replayedCover for a game image: what is stored, "replayed": true, the account's usage now. */
async function replayedGame(env: Env, user: UserRow, row: AiAssetRow, now: number): Promise<Record<string, unknown>> {
  const meta = metaOf(row);
  return {
    id: row.id,
    url: aiAssetUrl(env, row.id, 'image/png'),
    width: row.width,
    height: row.height,
    ...(typeof meta.game === 'string' ? { game: meta.game } : {}),
    size: toolOfImage(row),
    credits_used: creditsOf(row),
    created_at: iso(row.created_at),
    usage: usageJson(await getUsage(env.DB, user, now)),
    replayed: true,
    ...previewField(env, row),
  };
}

/* ------------------------------------------------------------------ */
/* Roblox clothing: a shirt or pants template                          */
/* ------------------------------------------------------------------ */

/** The type of POST /api/ai/clothing: a key of AI_CLOTHING.types ("shirt" or "pants"). */
function parseClothingType(value: unknown): AiClothingType {
  if (typeof value === 'string' && Object.hasOwn(AI_CLOTHING.types, value)) return value as AiClothingType;
  throw invalid(`"clothing" must be ${Object.keys(AI_CLOTHING.types).map((type) => `"${type}"`).join(' or ')}.`, 'clothing');
}

/**
 * POST /api/ai/clothing (session only: the Roblox clothing maker): a shirt or pants template on the game images' paid
 * path (onePaidImagePerRef: the one-use request_ref and the live hold, with the type as its tool; then paidClothing). The
 * type is read first, since it is the run row's tool, and the theme's name block comes before anything else runs (no run
 * row, no credit hold, no model call: a theme with a blocked name never made a design, so there is nothing to replay);
 * every other field is checked under the run row. The theme is the request's only text: it is never drawn and never
 * sent to the model, only read for words of AI_CLOTHING_PATTERNS and AI_CLOTHING_MATERIALS.
 */
export async function createClothingImage(env: Env, background: Background, user: UserRow, body: JsonObject, now: number, options: PaidRequestOptions = {}): Promise<Record<string, unknown>> {
  assertKnownFields(body, CLOTHING_FIELDS);
  const type = parseClothingType(body.clothing);
  const theme = textField(body.theme, 'theme', AI.maxThemeChars);
  const blocked = blockedNameIn(theme);
  if (blocked) throw blockedNameError('theme', blocked);
  return untilSettled(background, onePaidImagePerRef(env, user, type, options.requestRef, now, (work) => paidClothing(env, background, user, body, type, theme, now, work)));
}

/**
 * A clothing design: the colours checked (the theme was read and its names checked by createClothingImage), the hold of
 * one image's credits, a new print drawn and checked (the clothing prompt, AI.clothingPrompt: the material and the
 * patterns of the theme's words, resolveClothingTheme, never the theme), cut into the template's regions
 * (src/ai/compose.ts composeClothing: 585 x 559, transparent outside them, no mark on any plan), stored as a cover
 * (meta: tool, request_ref) with its display copy, and charged once, AI.creditsPerImage.
 */
async function paidClothing(
  env: Env,
  background: Background,
  user: UserRow,
  body: JsonObject,
  type: AiClothingType,
  theme: string | null,
  now: number,
  { requestRef, ownRun }: PaidWork,
): Promise<Record<string, unknown>> {
  const palette = parsePalette(body.palette);
  const hold = await holdAiCredit(env, user, now, { callsModel: true, ...(ownRun ? { ownRun } : {}) });
  try {
    const bg = await newBackground(
      env,
      background,
      { tool: type, ...resolveClothingTheme(theme), scope: 'account', user, palette, ...AI_CLOTHING.generate, ttlMs: AI.backgroundTtlMs },
      now,
    );
    const composed = await composeClothing({ type, background: bg.image, displayCopy: true });
    const image = await storeAsset(
      env,
      {
        ownerId: user.id,
        kind: 'cover',
        mime: 'image/png',
        width: composed.width,
        height: composed.height,
        parentId: bg.row.id,
        meta: { tool: type, clothing: type, themed: theme !== null, ...(requestRef ? { request_ref: requestRef } : {}) },
        expiresAt: null,
        display: composed.display ?? null,
      },
      composed.bytes,
      now,
    );
    const usage = await chargeAiImage(env, background, user, image, `ai-${type}`, now, { hold: hold.bucket });
    return {
      id: image.id,
      url: aiAssetUrl(env, image.id, 'image/png'),
      width: image.width,
      height: image.height,
      clothing: type,
      credits_used: AI.creditsPerImage,
      created_at: iso(now),
      usage: usageJson(usage),
      ...previewField(env, image),
    };
  } finally {
    await hold.release();
  }
}

/** replayedCover for a clothing design: what is stored, "replayed": true, the account's usage now. */
async function replayedClothing(env: Env, user: UserRow, row: AiAssetRow, now: number): Promise<Record<string, unknown>> {
  return {
    id: row.id,
    url: aiAssetUrl(env, row.id, 'image/png'),
    width: row.width,
    height: row.height,
    clothing: toolOfImage(row),
    credits_used: creditsOf(row),
    created_at: iso(row.created_at),
    usage: usageJson(await getUsage(env.DB, user, now)),
    replayed: true,
    ...previewField(env, row),
  };
}

/* ------------------------------------------------------------------ */
/* Tool 2: covers from a preset, with a fixed id                       */
/* ------------------------------------------------------------------ */

/** What a preset decides about a cover (src/ai/presets.ts coverSettings). */
export interface CoverSettings {
  style: AiStyle;
  palette: string[];
  motif: AiMotif | 'auto';
  layout: AiLayout;
  size: AiCoverSize;
  logoId: string | null;
}

export interface PresetCoverJob {
  user: UserRow;
  settings: CoverSettings;
  text: CoverText;
  /**
   * The cover's id, derived by the caller from what the cover is (a bulk item, a signed URL), so a
   * second attempt finds what the first one made instead of making and charging another.
   */
  id: string;
  /** Added to the cover's meta beside tool, size and layout. Never page text. */
  meta: Record<string, unknown>;
  /** Charge once (signed covers): the record written in the transaction that takes the credit. */
  chargeRecord?: { bucket: string; ttlMs: number };
  /** The charge is remembered (signed covers): made and stored again without a charge. */
  paidBefore?: boolean;
  /**
   * Signed covers: the tool_usage bucket that remembers a refusal of this cover (content_flagged,
   * unclean_output) for AI.signedCover.refusalMemoryHours. Read under the claim before anything is
   * made, and written before the claim is released, so a request that takes the claim over after a
   * refusal answers it from memory instead of calling the model again.
   */
  refusalBucket?: string;
  /**
   * Bulk items only: when this delivery claimed the item (src/ai/batches.ts claimItem, the item's
   * claimed_at). While a delivery holds the item's claim no other attempt at its cover id can be live:
   * the claim is exclusive and outlasts the longest delivery (BATCH.claimTimeoutMinutes, the consumer's
   * 15-minute wall clock), the next delivery comes only after this one released it or its claim timed
   * out, and no signed cover URL or random-id cover can have a batch cover id (batchCoverId is keyed of
   * its own). So a 'pending' ledger row of the cover claimed before this time belongs to an earlier
   * delivery whose charge stopped before its take, and is taken over at once (pendingCutoff), not after
   * LEDGER_PENDING_STALE_MS. A row claimed at this time or later is never taken over early.
   */
  takeOverPendingBefore?: number;
}

export interface PresetCover {
  row: AiAssetRow;
  /** Credits this cover cost (0 when it was paid before). */
  creditsUsed: number;
  /** Credits taken by THIS call: 0 when the cover was found stored or another attempt holds its charge. */
  creditsTaken: number;
  /** The usage after this call's charge, when it took one. */
  usage: UsageSummary | null;
  /** Found stored: nothing was generated. */
  stored: boolean;
}

const LEDGER_OF_ASSET_SQL = "SELECT charged_to, created_at FROM renders WHERE cache_key = ?1 AND user_id = ?2 AND r2_key LIKE 'ai/%'";
/** How often, and how many times, a cover whose charge another attempt holds is looked at again. */
const SETTLE_POLL_MS = 100;
const SETTLE_POLLS = 30;
/**
 * A 'pending' ledger row (src/lib/quota.ts chargeRender: the claim before the take, labelled 'plan'
 * or 'topup' in the batch that takes the credit) claimed longer ago than this belongs to a charge
 * that stopped before its take: AI.creditHoldMs, the claim on a cover id, which outlasts every
 * request that may still be running. Such a row is unpaid, and the cover is charged (taking it over).
 */
const LEDGER_PENDING_STALE_MS = AI.creditHoldMs;

interface AssetLedger {
  charged_to: string;
  created_at: number;
}

type PresetCoverKey = Pick<PresetCoverJob, 'user' | 'id' | 'chargeRecord' | 'paidBefore' | 'takeOverPendingBefore'>;

/**
 * A 'pending' ledger row of the job's cover claimed before this time is unpaid, its charge stopped
 * before its take, and the cover is charged by taking it over: LEDGER_PENDING_STALE_MS ago, or for a
 * bulk item the time its delivery claimed the item, when that is later (PresetCoverJob.takeOverPendingBefore).
 */
function pendingCutoff(job: PresetCoverKey, now: number): number {
  const stale = now - LEDGER_PENDING_STALE_MS;
  return job.takeOverPendingBefore === undefined ? stale : Math.max(stale, job.takeOverPendingBefore);
}

/** Only a 'plan' or 'topup' ledger row says that an image was paid for. */
const paidLabel = (ledger: AssetLedger | null): 'plan' | 'topup' | null => (ledger?.charged_to === 'plan' || ledger?.charged_to === 'topup' ? ledger.charged_to : null);

/** The cover, marked charged from its paid ledger row (the charge took the credit; the mark had not been written). */
async function markedFromLedger(env: Env, row: AiAssetRow, label: 'plan' | 'topup'): Promise<PresetCover> {
  await markCharged(env.DB, row.id, AI.creditsPerImage, label);
  return { row: { ...row, credits_used: AI.creditsPerImage, charged_to: label }, creditsUsed: AI.creditsPerImage, creditsTaken: 0, usage: null, stored: true };
}

/**
 * The credit hold of the request that stored this cover (recorded in its meta by newPresetCover),
 * when it belongs to the cover's account: a charge of the cover by another request deletes it in
 * the same batch, so a holder that stopped after storing it does not keep a second credit held.
 */
function heldBy(row: AiAssetRow, userId: string): string | undefined {
  const bucket = metaOf(row).credit_hold;
  const { from, to } = aiHoldRange(userId);
  return typeof bucket === 'string' && bucket > from && bucket < to ? bucket : undefined;
}

/**
 * Takes the credit of a stored cover that no charge holds: its ledger row is missing, or 'pending'
 * and claimed before pendingCutoff (taken over). Deletes the hold of the request that stored it in
 * the same batch (heldBy). Another attempt holding the charge after all: heldCover, once.
 */
async function chargeStoredCover(env: Env, background: Background, job: PresetCoverKey, row: AiAssetRow, now: number, wait: boolean): Promise<PresetCover | null> {
  const hold = heldBy(row, job.user.id);
  const charge = await takeAiCredit(env, background, job.user, row, 'ai-cover', now, {
    ...(job.chargeRecord ? { chargeRecord: job.chargeRecord } : {}),
    ...(hold ? { hold } : {}),
    takeOverPendingBefore: pendingCutoff(job, now),
  });
  if (charge.status === 'held_elsewhere') {
    if (wait) return heldCover(env, background, job, row, now, false);
    throw coverInProgressError();
  }
  return { row: { ...row, credits_used: AI.creditsPerImage }, creditsUsed: AI.creditsPerImage, creditsTaken: AI.creditsPerImage, usage: charge.usage, stored: true };
}

/**
 * A stored, unmarked cover whose ledger row another attempt has claimed: that attempt may still be
 * taking the credit, or failing to (and then deletes the cover). Waits until the cover is marked
 * charged (served) or gone (null). Still unmarked after the wait: a paid ledger row ('plan' or
 * 'topup') marks it; no row, null (that charge failed and released it); a 'pending' row claimed
 * before pendingCutoff is unpaid, and the cover is charged here (when `mayCharge`); a younger one
 * may still be paid or released, so 503 ai_busy cover_in_progress, never a cover served unpaid.
 */
async function heldCover(env: Env, background: Background, job: PresetCoverKey, row: AiAssetRow, now: number, mayCharge = true): Promise<PresetCover | null> {
  for (let poll = 0; poll < SETTLE_POLLS; poll++) {
    await new Promise((resolve) => setTimeout(resolve, SETTLE_POLL_MS));
    const current = await liveAsset(env.DB, row.id, now);
    if (!current) return null;
    if (current.charged_to !== null) return { row: current, creditsUsed: current.credits_used, creditsTaken: 0, usage: null, stored: true };
  }
  const ledger = await first<AssetLedger>(env.DB, LEDGER_OF_ASSET_SQL, row.id, job.user.id);
  const paid = paidLabel(ledger);
  if (paid) return markedFromLedger(env, row, paid);
  if (!ledger) return null;
  if (mayCharge && ledger.charged_to === 'pending' && ledger.created_at < pendingCutoff(job, now)) return chargeStoredCover(env, background, job, row, now, false);
  throw coverInProgressError();
}

/**
 * The stored cover of a fixed id, or null. One that an earlier attempt stored but did not charge is
 * charged now: a paid ledger row ('plan' or 'topup', written with the credit) only marks it; a
 * 'pending' row is another attempt's charge between its claim and its take (heldCover waits for it)
 * unless it was claimed before pendingCutoff (older than LEDGER_PENDING_STALE_MS, or, for a bulk
 * item, before its delivery claimed the item); otherwise the credit is taken here, with the stopped
 * holder's hold (chargeStoredCover; 402 deletes the cover again).
 */
export async function storedPresetCover(env: Env, background: Background, job: PresetCoverKey, now: number): Promise<PresetCover | null> {
  const row = await liveAsset(env.DB, job.id, now);
  if (!row) return null;
  if (row.owner_id !== job.user.id || row.kind !== 'cover') throw new ApiError('internal_error', 'An image id is already taken. Nothing was charged; try again.');
  if (row.charged_to !== null || job.paidBefore) return { row, creditsUsed: row.credits_used, creditsTaken: 0, usage: null, stored: true };
  const ledger = await first<AssetLedger>(env.DB, LEDGER_OF_ASSET_SQL, row.id, job.user.id);
  const paid = paidLabel(ledger);
  if (paid) return markedFromLedger(env, row, paid);
  if (ledger?.charged_to === 'pending' && ledger.created_at >= pendingCutoff(job, now)) return heldCover(env, background, job, row, now);
  return chargeStoredCover(env, background, job, row, now, true);
}

/**
 * The cover of a fixed id when it is paid for, else null. Nothing is charged, made or waited for: it
 * reads the cover, and marks one whose paid ledger row ('plan' or 'topup') has no mark yet, as
 * storedPresetCover does. For a caller about to report the cover's attempt as failed and uncharged
 * (src/ai/batches.ts itemFailed): a take batch that committed and whose answer was then lost (a D1
 * error after the commit, src/lib/quota.ts chargeRender) took the credit and marked the cover paid.
 */
export async function paidPresetCover(env: Env, userId: string, id: string, now: number): Promise<PresetCover | null> {
  const row = await liveAsset(env.DB, id, now);
  if (!row || row.owner_id !== userId || row.kind !== 'cover') return null;
  if (row.charged_to !== null) return { row, creditsUsed: row.credits_used, creditsTaken: 0, usage: null, stored: true };
  const paid = paidLabel(await first<AssetLedger>(env.DB, LEDGER_OF_ASSET_SQL, row.id, userId));
  return paid ? markedFromLedger(env, row, paid) : null;
}

/*
 * The claim on a fixed cover id: tool_usage row ai-making:{id}, whose count is the holder's token. Only
 * the request that holds it makes the cover; it lasts AI.creditHoldMs, so a claim left by a Worker that
 * stopped mid-request is taken over once it expired.
 */
const claimBucket = (id: string): string => `ai-making:${id}`;
const CLAIM_COVER_SQL = `INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, ?2, ?3)
  ON CONFLICT (bucket) DO UPDATE SET count = excluded.count, expires_at = excluded.expires_at
  WHERE tool_usage.expires_at <= ?4`;
/**
 * How long a request that did not get the claim waits for its holder at most (AI.claimWaitMs): as long
 * as the holder may run, every attempt's two model calls (generation and check) at AI.timeoutMs each,
 * and 10 s to compose, store and charge the cover. 130 s with AI as it is.
 */
export const CLAIM_WAIT_MS = AI.claimWaitMs;
/** Pauses between looks at the holder's cover: from 250 ms, growing to 2 s. */
const CLAIM_POLL_FIRST_MS = 250;
const CLAIM_POLL_LONGEST_MS = 2_000;
/** Retry-After of the 503 that a request answers when it waited for the holder in vain (AI.busyRetryAfterSeconds). */
const CLAIM_RETRY_SECONDS = AI.busyRetryAfterSeconds;

/** The remembered refusal of a signed cover (PresetCoverJob.refusalBucket): 422 as the refusal was, else nothing. */
export async function answerRememberedRefusal(db: D1Database, bucket: string, now: number): Promise<void> {
  const refused = await first<{ count: number }>(db, 'SELECT count FROM tool_usage WHERE bucket = ?1 AND expires_at > ?2', bucket, now);
  if (!refused) return;
  throw new ApiError(
    refused.count === 2 ? 'content_flagged' : 'unclean_output',
    `This cover could not be made with this preset and text, and was refused less than ${AI.signedCover.refusalMemoryHours} hours ago. Change the preset or the text to try again. Nothing was charged.`,
  );
}

/** Remembers a refused cover (content_flagged as 2, unclean_output as 1) for AI.signedCover.refusalMemoryHours; any other error is not remembered. */
async function rememberRefusal(db: D1Database, bucket: string, error: unknown, now: number): Promise<void> {
  if (!(error instanceof ApiError) || (error.code !== 'content_flagged' && error.code !== 'unclean_output')) return;
  await db
    .prepare('INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, ?2, ?3) ON CONFLICT (bucket) DO UPDATE SET count = ?2, expires_at = ?3')
    .bind(bucket, error.code === 'content_flagged' ? 2 : 1, now + AI.signedCover.refusalMemoryHours * 3_600_000)
    .run()
    .catch((failure: unknown) => console.error('A refused signed cover was not remembered:', failure));
}

/** Claims the making of cover `id`: the token that releases the claim, or null while another request holds it. */
async function claimCover(db: D1Database, id: string, now: number): Promise<number | null> {
  const token = (crypto.getRandomValues(new Uint32Array(1))[0]! & 0x7fffffff) + 1;
  return (await run(db, CLAIM_COVER_SQL, claimBucket(id), token, now + AI.creditHoldMs, now)) === 1 ? token : null;
}

async function releaseCoverClaim(db: D1Database, id: string, token: number): Promise<void> {
  await run(db, 'DELETE FROM tool_usage WHERE bucket = ?1 AND count = ?2', claimBucket(id), token).catch((error: unknown) =>
    console.error('The claim on an AI cover id was not released; it expires by itself:', error),
  );
}

async function coverClaimed(db: D1Database, id: string, now: number): Promise<boolean> {
  return (await first<{ live: number }>(db, 'SELECT 1 AS live FROM tool_usage WHERE bucket = ?1 AND expires_at > ?2', claimBucket(id), now)) !== null;
}

/** 503 ai_busy (details.reason cover_in_progress): another request is making this cover, or has just failed to. */
function coverInProgressError(): ApiError {
  return new ApiError('ai_busy', 'Another request is making this cover, or has just failed to. Try again in a few seconds. Nothing was charged.', {
    headers: { 'retry-after': String(CLAIM_RETRY_SECONDS) },
    details: { reason: 'cover_in_progress' },
  });
}

/**
 * Another request holds the claim on this cover id: waits for its cover, as long as the holder may
 * run (CLAIM_WAIT_MS), and calls no model while it holds the claim. Answers the cover once its holder
 * stored and charged it (or stored it, when it was paid before), with nothing taken by this request.
 * When the holder ended without one: a cover it stored but did not charge is charged here
 * (storedPresetCover), and a refusal it remembered is answered. Otherwise, when `takeOver` (the bulk
 * consumer, whose invocation has a 15-minute wall clock), this request makes the cover itself, once
 * (presetCover with takeOver false: it claims the id first, so one model call at a time per cover id
 * still holds). Without `takeOver` (a signed cover view, whose waitUntil time the wait has used up):
 * the 402 an account that cannot pay gets, else 503 ai_busy cover_in_progress with Retry-After, as
 * when the holder is still at work after CLAIM_WAIT_MS; the next view claims the id and makes it.
 */
async function waitForClaimedCover(env: Env, background: Background, job: PresetCoverJob, now: number, takeOver: boolean): Promise<PresetCover> {
  const deadline = Date.now() + CLAIM_WAIT_MS;
  for (let pause = CLAIM_POLL_FIRST_MS; Date.now() < deadline; pause = Math.min(pause * 2, CLAIM_POLL_LONGEST_MS)) {
    await new Promise((resolve) => setTimeout(resolve, Math.min(pause, Math.max(0, deadline - Date.now()))));
    const row = await liveAsset(env.DB, job.id, now);
    if (row && row.owner_id === job.user.id && row.kind === 'cover' && (row.charged_to !== null || job.paidBefore)) {
      return { row, creditsUsed: row.credits_used, creditsTaken: 0, usage: null, stored: true };
    }
    if (await coverClaimed(env.DB, job.id, Date.now())) continue;
    const stored = await storedPresetCover(env, background, job, now);
    if (stored) return stored;
    // The holder's image was refused: its refusal, written before it let the claim go.
    if (job.refusalBucket) await answerRememberedRefusal(env.DB, job.refusalBucket, Date.now());
    if (takeOver) return presetCover(env, background, job, Date.now(), false);
    if (!job.paidBefore) await assertCanPay(env, job.user, now);
    break;
  }
  throw coverInProgressError();
}

/**
 * A cover from a preset's settings (bulk items, signed cover URLs) under a fixed id: the stored one
 * if there is one. Otherwise the id is claimed (claimCover); a request that does not get the claim
 * waits for the one that has it (waitForClaimedCover), and, with `takeOver` (the bulk consumer
 * only), makes the cover itself if that one ended without it. The holder answers a remembered
 * refusal (job.refusalBucket), holds a credit (unless paid before), makes a new background, composes
 * the cover (Free mark on the Free plan), stores it (with its hold's bucket in the meta) and charges
 * 1 credit, then releases the claim and the hold. It runs in waitUntil (untilSettled), so a client
 * going away does not cut it short.
 * Throws the errors of createCover: 402, 422 content_flagged | unclean_output, 503 ai_busy, ...
 */
export function makePresetCover(env: Env, background: Background, job: PresetCoverJob, now: number, options: { takeOver: boolean }): Promise<PresetCover> {
  return untilSettled(background, presetCover(env, background, job, now, options.takeOver));
}

async function presetCover(env: Env, background: Background, job: PresetCoverJob, now: number, takeOver: boolean): Promise<PresetCover> {
  const found = await storedPresetCover(env, background, job, now);
  if (found) return found;
  const claim = await claimCover(env.DB, job.id, now);
  if (claim === null) return waitForClaimedCover(env, background, job, now, takeOver);
  try {
    // Made by a holder whose claim ended between the look above and this claim.
    const made = await storedPresetCover(env, background, job, now);
    if (made) return made;
    // Refused by a holder that ended just before this claim: answered from memory, with no model call.
    if (job.refusalBucket) await answerRememberedRefusal(env.DB, job.refusalBucket, now);
    const hold = job.paidBefore ? null : await holdAiCredit(env, job.user, now, { callsModel: true });
    try {
      return await newPresetCover(env, background, job, hold, now);
    } catch (error) {
      // Remembered while this request still holds the claim, so a request that takes it over next reads it.
      if (job.refusalBucket) await rememberRefusal(env.DB, job.refusalBucket, error, now);
      throw error;
    } finally {
      // Not when newPresetCover kept it for a stored cover whose take failed with an unknown outcome (keep).
      await hold?.release();
    }
  } finally {
    await releaseCoverClaim(env.DB, job.id, claim);
  }
}

/**
 * makePresetCover's work under the claim: a new background, the cover composed, stored at once and
 * charged (taking `hold`, which is kept for the stored cover when the take fails with an unknown
 * outcome, a D1 error, so that the attempt that charges the cover later takes it). Should another
 * attempt have stored this id first all the same (a claim taken over after it expired), the one
 * whose row insert loses drops its own object and answers the winner's cover.
 */
async function newPresetCover(env: Env, background: Background, job: PresetCoverJob, hold: AiCreditHold | null, now: number): Promise<PresetCover> {
  const { user, settings, text } = job;
  const logo = await accountLogo(env, user, settings.logoId ?? undefined, now);
  const bg = await newBackground(
    env,
    background,
    { tool: 'cover', scope: 'account', user, style: settings.style, motif: resolveMotif(settings.motif, text.title), layout: settings.layout, palette: settings.palette, ...AI.coverSizes[settings.size].generate, ttlMs: AI.backgroundTtlMs },
    now,
  );
  const composed = await composeCover({ size: settings.size, layout: settings.layout, text, background: bg.image, logo, mark: planMark(user), displayCopy: true }, { loadEmoji: createEmojiLoader(env.ASSETS) });
  let cover: AiAssetRow;
  try {
    cover = await storeAsset(
      env,
      {
        id: job.id,
        r2Key: aiAttemptR2Key(user.id, job.id, 'image/png'),
        ownerId: user.id,
        kind: 'cover',
        mime: 'image/png',
        width: composed.width,
        height: composed.height,
        parentId: bg.row.id,
        // credit_hold: should this request stop after storing the cover, the request that charges it deletes this hold too.
        meta: { tool: 'cover', size: settings.size, layout: settings.layout, ...job.meta, ...(job.paidBefore ? { paid_before: true } : {}), ...(hold ? { credit_hold: hold.bucket } : {}) },
        expiresAt: null,
        // Beside this attempt's own key, so an attempt that loses the race for the row deletes only its own copy too.
        display: composed.display ?? null,
      },
      composed.bytes,
      now,
    );
  } catch (error) {
    // Another attempt stored this id first (its object is untouched: ours had a key of its own).
    const winner = await storedPresetCover(env, background, job, now);
    if (winner) return winner;
    throw error;
  }
  if (job.paidBefore) return { row: cover, creditsUsed: 0, creditsTaken: 0, usage: null, stored: false };
  let charge: AiCharge;
  try {
    charge = await takeAiCredit(env, background, user, cover, 'ai-cover', now, {
      ...(job.chargeRecord ? { chargeRecord: job.chargeRecord } : {}),
      ...(hold ? { hold: hold.bucket } : {}),
      // A bulk item: a pending row an earlier delivery left for this id is not a live charge (PresetCoverJob.takeOverPendingBefore).
      ...(job.takeOverPendingBefore !== undefined ? { takeOverPendingBefore: job.takeOverPendingBefore } : {}),
    });
  } catch (error) {
    // Not an answer but a failure of D1, so the take's outcome is unknown (chargeRender leaves its ledger row
    // 'pending'): the stored cover may still wait for its charge, which a later attempt makes. Its hold stays for
    // it, so another image of the account cannot hold that credit and call the model meanwhile; that charge
    // deletes the hold in the batch that takes the credit (heldBy: the cover's meta names it), or it expires.
    // A take that did commit deleted it already. A 402 is an answer: the cover is gone, and the hold given back.
    if (!isApiError(error)) hold?.keep();
    throw error;
  }
  if (charge.status === 'held_elsewhere') {
    // Another attempt that found this cover stored is charging it: served once that charge holds.
    const held = await heldCover(env, background, job, cover, now, false);
    if (held) return { ...held, stored: false };
    await assertCanPay(env, user, now);
    throw new ApiError('internal_error', 'The cover could not be charged. Nothing was charged; try again.');
  }
  return { row: { ...cover, credits_used: AI.creditsPerImage }, creditsUsed: AI.creditsPerImage, creditsTaken: AI.creditsPerImage, usage: charge.usage, stored: false };
}

/* ------------------------------------------------------------------ */
/* Tool 3: QR codes                                                    */
/* ------------------------------------------------------------------ */

export async function createQrPreview(env: Env, background: Background, body: JsonObject, client: ClientInfo, now: number): Promise<Record<string, unknown>> {
  assertKnownFields(body, QR_PREVIEW_FIELDS);
  const style = parseStyle(body.style);
  const palette = parsePalette(body.palette);
  const motif = resolveMotif(parseMotif(body.motif), '');
  await assertAiTables(env.DB);
  // The token first: the URL checks below ask outside resolvers, which an anonymous caller must not drive.
  await assertTurnstile(env, body.turnstile_token, client.remoteIp);
  const text = await checkQrTarget(env, body.url, null, now);
  // The size check needs no model: a URL whose code cannot be drawn is refused before anything is spent.
  qrMatrix(text);

  const reservation = await reserveFreePreview(env, client.client, text, now);
  const ttlMs = AI.freePreviewTtlMs;
  return underReservation(reservation.release, 'link', async () => {
    const bg = await newBackground(env, background, { tool: 'qr', scope: 'free', user: null, style, motif, layout: 'center', palette, ...AI.qrBackground, ttlMs }, now);
    const verified = await composeVerifiedQr(text, bg.image, { side: AI.qrPreviewSide, palette, mark: 'preview' });
    const preview = await storeAsset(
      env,
      { ownerId: null, kind: 'preview', mime: 'image/png', width: verified.side, height: verified.side, parentId: bg.row.id, meta: { tool: 'qr', attempt: verified.attempt, step: verified.composition.step.name }, expiresAt: now + ttlMs },
      verified.png,
      now,
    );
    return {
      preview_id: preview.id,
      image_url: aiAssetUrl(env, preview.id, 'image/png'),
      width: verified.side,
      height: verified.side,
      verified: true,
      attempt: verified.attempt,
      encoded_url: text,
      expires_at: iso(now + ttlMs),
      background_id: bg.row.id,
      style,
      motif,
    };
  });
}

/** POST /api/ai/qr and /v1/ai/qr: runs to its end in waitUntil (untilSettled), also when the client goes away. */
export function createQr(env: Env, background: Background, user: UserRow, body: JsonObject, now: number, options: PaidRequestOptions = {}): Promise<Record<string, unknown>> {
  if (!options.toolPage) return untilSettled(background, paidQr(env, background, user, body, now, {}));
  return untilSettled(background, onePaidImagePerRef(env, user, 'qr', options.requestRef, now, (work) => paidQr(env, background, user, body, now, work)));
}

async function paidQr(env: Env, background: Background, user: UserRow, body: JsonObject, now: number, { requestRef, ownRun, toolPage }: PaidWork): Promise<Record<string, unknown>> {
  assertKnownFields(body, QR_FIELDS);
  const reuse = body.background_id !== undefined;
  const style = reuse && body.style === undefined ? null : parseStyle(body.style);
  const motif = resolveMotif(parseMotif(body.motif), '');
  await assertAiTables(env.DB);
  const text = await checkQrTarget(env, body.url, user.id, now);
  const matrix = qrMatrix(text);

  // Held before the model call, and also when a background is reused, as for covers.
  const hold = await holdAiCredit(env, user, now, { callsModel: !reuse, ...(ownRun ? { ownRun } : {}) });
  try {
    const bg = reuse
      ? await reusableBackground(env, user, body.background_id, 'qr', now)
      : await newBackground(env, background, { tool: 'qr', scope: 'account', user, style: style!, motif, layout: 'center', palette: parsePalette(body.palette), ...AI.qrBackground, ttlMs: AI.backgroundTtlMs }, now);
    // A reused background keeps the palette it was made with unless the request names one.
    const palette = body.palette !== undefined ? parsePalette(body.palette) : reuse ? parsePalette(metaOf(bg.row).palette ?? []) : parsePalette(undefined);

    const verified = await composeVerifiedQr(text, bg.image, { side: AI.qrPaidSide, palette, mark: planMark(user), displaySide: AI.displayCopy.qrSide });
    const png = await storeAsset(
      env,
      {
        ownerId: user.id,
        kind: 'qr',
        mime: 'image/png',
        width: verified.side,
        height: verified.side,
        parentId: bg.row.id,
        meta: { tool: 'qr', attempt: verified.attempt, step: verified.composition.step.name, module_fraction: Math.round(verified.composition.moduleFraction * 1000) / 1000, ...(requestRef ? { request_ref: requestRef } : {}) },
        expiresAt: null,
        display: verified.display ?? null,
      },
      verified.png,
      now,
    );
    const svgText = qrLayerSvg(matrix, verified.composition.colours);
    const svg = await storeAsset(
      env,
      { ownerId: user.id, kind: 'qr_svg', mime: 'image/svg+xml', width: matrix.size + 2 * AI.qr.quietZoneModules + 2, height: matrix.size + 2 * AI.qr.quietZoneModules + 2, parentId: png.id, meta: { tool: 'qr' }, expiresAt: null },
      new TextEncoder().encode(svgText),
      now,
    );
    const usage = await chargeAiImage(env, background, user, png, 'ai-qr', now, { extra: [svg], hold: hold.bucket });
    return {
      id: png.id,
      png_url: aiAssetUrl(env, png.id, 'image/png'),
      svg_url: aiAssetUrl(env, svg.id, 'image/svg+xml'),
      width: verified.side,
      height: verified.side,
      verified: true,
      attempt: verified.attempt,
      encoded_url: text,
      background_id: bg.row.id,
      credits_used: AI.creditsPerImage,
      created_at: iso(now),
      usage: usageJson(usage),
      ...(toolPage ? previewField(env, png) : {}),
    };
  } finally {
    await hold.release();
  }
}

/* ------------------------------------------------------------------ */
/* Uploads                                                             */
/* ------------------------------------------------------------------ */

export async function createUpload(env: Env, background: Background, user: UserRow, form: FormData, now: number): Promise<Record<string, unknown>> {
  const purpose = form.get('purpose');
  if (purpose !== 'logo' && purpose !== 'reference') throw invalid('"purpose" must be "logo" or "reference".', 'purpose');
  if (purpose === 'reference' && !AI.referencesEnabled) {
    throw new ApiError('invalid_request', 'Reference images are not switched on yet.', { details: { field: 'purpose', reason: 'references_disabled' } });
  }
  if (form.get('rights_confirmed') !== 'true') {
    throw invalid('Confirm that you own this image or may use it: send "rights_confirmed" with the value "true".', 'rights_confirmed');
  }
  const file = form.get('file');
  if (typeof file === 'string' || file === null) throw invalid('"file" must be the image file (PNG or JPEG).', 'file');
  await assertAiTables(env.DB);
  // Before anything is checked or counted: an account that cannot pay for AI images has no use for an upload.
  await assertMayUpload(env, user, now);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const header = assertUploadShape(bytes, purpose as UploadPurpose);
  // The same file again (the bulk page's logo chosen again, owner's choice 8 of 2026-12-05): the account's own upload of
  // these bytes is answered, kept for at least AI.uploadTtlMs from now, with nothing checked or counted. Its id is the
  // logo_id that a preset keeps and that the bulk page's same-covers match compares (src/ai/batches.ts startPageBatch),
  // so a file picked again cannot start, and charge, a second batch. The hash is kept in the upload's meta (no migration).
  const sha256 = await sha256Hex(bytes);
  const known = await uploadOfBytes(env.DB, user.id, purpose as UploadPurpose, sha256, now);
  if (known) {
    const expiresAt = known.expires_at === null ? null : await keepUploadUntil(env.DB, known, now + AI.uploadTtlMs);
    return { id: known.id, purpose, width: known.width, height: known.height, bytes: known.bytes, expires_at: expiresAt === null ? null : iso(expiresAt) };
  }
  // Counted before the check; a refused upload stays counted, an unanswered check is given back.
  await reserveAccountUpload(env.DB, user.id, now);
  try {
    await checkUpload(env, background, { bytes, mime: header.mime }, purpose as UploadPurpose, now);
  } catch (error) {
    if (error instanceof ApiError && UNANSWERED.includes(error.code)) await releaseAccountUpload(env.DB, user.id, now).catch(() => undefined);
    throw error;
  }
  // The file name is never stored: it is user text and has no use here.
  const row = await storeAsset(
    env,
    { ownerId: user.id, kind: purpose, mime: header.mime, width: header.width, height: header.height, meta: { purpose, sha256 }, expiresAt: now + AI.uploadTtlMs },
    bytes,
    now,
  );
  return { id: row.id, purpose, width: row.width, height: row.height, bytes: row.bytes, expires_at: iso(now + AI.uploadTtlMs) };
}

/* ------------------------------------------------------------------ */
/* Abuse reports                                                       */
/* ------------------------------------------------------------------ */

export async function reportAbuse(env: Env, background: Background, body: JsonObject, client: ClientInfo, now: number): Promise<void> {
  assertKnownFields(body, REPORT_FIELDS);
  const target = textField(body.url_or_id, 'url_or_id', AI.abuse.maxTargetChars);
  if (!target) throw invalid('"url_or_id" is required: the address in the QR code, or the image link.', 'url_or_id');
  const reason = textField(body.reason, 'reason', AI.abuse.maxReasonChars);
  if (!reason) throw invalid('"reason" is required: what is wrong with it.', 'reason');
  let email: string | null = null;
  if (body.email !== undefined && body.email !== null && body.email !== '') {
    email = normalizeEmail(body.email);
    if (!email) throw invalid('"email" is not a valid email address.', 'email');
  }
  if (!limitsDisabled(env)) {
    const day = Math.floor(now / DAY_MS);
    if ((await bumpCounter(env.DB, `ai-report:${client.client}:${day}`, (day + 2) * DAY_MS)) > AI.abuse.reportsPerIpPerDay) {
      throw new ApiError('rate_limited', `At most ${AI.abuse.reportsPerIpPerDay} reports a day can be sent from one address. Write to ${env.SUPPORT_EMAIL} instead.`);
    }
  }
  await logAbuse(env.DB, { kind: 'report', target, reason, email }, now);
  const lines = [`Target: ${target}`, `Reason: ${reason}`, `Reply to: ${email ?? '(none given)'}`, `Received: ${new Date(now).toISOString()}`];
  background(
    sendEmail(env, {
      to: env.SUPPORT_EMAIL,
      subject: 'Link To Card: AI image abuse report',
      text: `${lines.join('\n')}\n`,
      html: `<!doctype html><html lang="en"><body><pre>${lines.join('\n').replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre></body></html>`,
      ...(email ? { replyTo: email } : {}),
    }).then((result) => {
      if (!result.ok) console.error(`abuse report email was not sent: ${result.error}`);
    }),
  );
}

/* ------------------------------------------------------------------ */
/* /api/config                                                         */
/* ------------------------------------------------------------------ */

/** The "ai" block of GET /api/config: what the tool pages need. Only `enabled: false` while AI_ENABLED is off. */
export function aiConfig(env: Env, enabled: boolean): Record<string, unknown> {
  if (!enabled) return { enabled: false };
  return {
    enabled: true,
    turnstile_site_key: env.TURNSTILE_SITE_KEY || null,
    // false while this deployment lacks a Turnstile value (src/ai/limits.ts freePreviewsReady): every free preview
    // then answers 503 not_configured, and the pages say so; the account routes (credits) work as usual.
    free_previews: freePreviewsReady(env),
    styles: Object.keys(AI.styles),
    motifs: ['auto', ...Object.keys(AI.motifs)],
    layouts: ['left', 'center'],
    sizes: Object.entries(AI.coverSizes).map(([id, size]) => ({ id, width: size.width, height: size.height })),
    max_palette_colours: AI.maxPaletteColours,
    max_chars: { title: AI.maxChars.title, description: AI.maxChars.description, site_name: AI.maxChars.siteName },
    free_previews_per_day: AI.freePreviewsPerIpPerDay,
    free_previews_per_page_per_day: AI.freePreviewsPerPagePerIpPerDay,
    preview_hours: AI.freePreviewTtlMs / 3_600_000,
    credits_per_image: AI.creditsPerImage,
    // The game pages' sizes and what each costs (AI_GAME_SIZES), and the games and their sizes (AI_GAMES).
    game_sizes: Object.entries(AI_GAME_SIZES).map(([id, size]) => ({ id, width: size.width, height: size.height, credits: size.credits })),
    games: Object.fromEntries(Object.entries(AI_GAMES).map(([game, sizes]) => [game, [...sizes]])),
    // The Roblox clothing maker's template and types (AI_CLOTHING); each design costs credits_per_image.
    clothing: { width: AI_CLOTHING.template.width, height: AI_CLOTHING.template.height, types: Object.keys(AI_CLOTHING.types) },
    free_plan_allowance: AI.freePlanAllowance,
    qr: { max_url_chars: AI.qr.maxUrlChars, preview_side: AI.qrPreviewSide, paid_side: AI.qrPaidSide },
    bulk: {
      max_presets: AI.maxPresetsPerAccount,
      max_preset_name_chars: AI.maxPresetNameChars,
      max_items: AI.maxBulkItems,
      max_feed_items: AI.maxFeedItems,
      max_active_jobs: AI.maxActiveBatchesPerAccount,
    },
    uploads: {
      types: [...AI.uploads.types],
      logo: { max_bytes: AI.uploads.maxLogoBytes, max_side: AI.uploads.maxLogoSide },
      reference: AI.referencesEnabled ? { max_bytes: AI.uploads.maxReferenceBytes, max_side: AI.uploads.maxReferenceSide, max_count: AI.uploads.maxReferences } : null,
    },
  };
}
