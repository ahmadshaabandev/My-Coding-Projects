/**
 * The AI tools behind the routes of src/routes/ai.ts (AI-SPEC.md sections 4, 6 and 9).
 *
 *   createCoverPreview   free cover preview: Turnstile, per-client limits, a background from the
 *                        model (checked), the cover at 600 x 315 with the preview mark; both kept
 *                        24 hours, so buying the preview reuses that exact background
 *   createCover          final cover (session or API key): 1 credit
 *   createQrPreview      free QR preview, 600 x 600, verified, preview mark
 *   createQr             paid QR code (session or API key): 2048 x 2048 PNG plus the QR layer as SVG, 1 credit
 *   createUpload         a logo or reference image (session): needs a Starter or Pro plan or credits
 *                        for an AI image (402 ai_credits_required), costs no credit, and at most
 *                        AI.maxUploadsPerAccountPerDay per UTC day reach the image check
 *   reportAbuse          the public "Report this QR code" form
 *
 * Credits: an image is charged only once it exists and is stored, through the ledger of every image
 * (src/lib/quota.ts chargeRender: a `renders` row whose cache key is the asset id). Starter and Pro
 * pay from their monthly allowance, then from top-ups; the Free plan only from top-ups
 * (AI.freePlanAllowance false: 402 ai_credits_required otherwise). Nothing is charged for a request
 * that was refused, flagged, unclean, failed or timed out. A Free account's images carry the Free
 * corner mark, like every Free render.
 *
 * Before its first model call, a request that will charge an image holds the credit that will pay
 * for it (holdAiCredit), and the charge takes the held credit in one batch. With credits for one
 * image, parallel requests therefore make one image, not one each that only one of them can pay for.
 * A cover with a fixed id (signed cover URLs, bulk items) is also claimed before anything is made
 * (claimCover): a second request for the same id waits for the first one instead of making its own.
 * Before any of this, and before a free preview is checked or counted, the AI tables must exist
 * (src/ai/storage.ts assertAiTables).
 *
 * No text of a request reaches the model: the prompt is buildPrompt of enums and colours
 * (src/ai/prompt.ts). Title, description and site name are drawn by Satori (src/ai/compose.ts).
 */
import { effectivePlanId, getPlan } from '../billing/plans';
import { quotaRemedy } from '../billing/offers';
import { AI, AI_COVER_SIZES, DAY_MS, type AiCoverSize, type AiLayout, type AiMotif, type AiStyle } from '../config';
import { first, normalizeEmail, run } from '../db/client';
import { checkForPreview } from '../cards/playground-from-check';
import { toHex } from '../lib/crypto';
import { ApiError } from '../lib/errors';
import { sendEmail } from '../lib/email';
import { assertKnownFields, codePointLength, iso, usageJson, type Background, type JsonObject } from '../lib/http';
import { planWatermark, quotaExceededError, sendQuotaEmail } from '../lib/images';
import { chargeRender, getUsage, holdCredits, releaseCreditHold } from '../lib/quota';
import { bumpCounter, limitsDisabled } from '../inspect/limits';
import { createEmojiLoader } from '../render/emoji';
import type { Env, UsageSummary, UserRow } from '../types';
import { releaseAccountUpload, reserveAccountUpload } from './budget';
import { generateCheckedBackground, assertUploadShape, checkUpload, type UploadPurpose } from './checks';
import { composeCover, type CoverMark, type PixelImage } from './compose';
import { parseLayout, parseMotif, parsePalette, parseStyle, resolveMotif } from './prompt';
import { reserveFreePreview, assertTurnstile, freePreviewsReady } from './limits';
import { isBilled } from './provider';
import { composeVerifiedQr, qrLayerSvg, qrMatrix } from './qr';
import { aiAssetUrl, aiAttemptR2Key, assertAiTables, assetBytes, deleteAsset, liveAsset, markCharged, storeAsset, type AiAssetRow } from './storage';
import { checkQrTarget, logAbuse } from './url-safety';

const COVER_PREVIEW_FIELDS = ['check_id', 'url', 'title', 'description', 'site_name', 'style', 'palette', 'motif', 'layout', 'turnstile_token'] as const;
const COVER_FIELDS = ['background_id', 'title', 'description', 'site_name', 'style', 'palette', 'motif', 'layout', 'preset_id', 'logo_id', 'size'] as const;
const QR_PREVIEW_FIELDS = ['url', 'style', 'palette', 'motif', 'turnstile_token'] as const;
const QR_FIELDS = ['url', 'style', 'palette', 'motif', 'background_id'] as const;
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

export interface AiCreditHold {
  /** Its tool_usage bucket, ai-hold:{account}:{random}: the charge deletes it in the batch that takes the credit. */
  bucket: string;
  /** Gives the hold back when no charge took it. Never throws: a hold that stays stops counting after AI.creditHoldMs. */
  release(): Promise<void>;
}

/**
 * Before the first model call of a request that will charge an AI image: holds AI.creditsPerImage of
 * the account's credits for AI.creditHoldMs (src/lib/quota.ts holdCredits), or throws the 402 the
 * charge would give, as assertCanPay does (quota_exceeded, or ai_credits_required when only top-ups
 * may pay). Holds of parallel requests and the charges that take them are decided one at a time
 * against the credits, so with credits for n images at most n requests reach the model. The charge
 * deletes the hold in the batch that takes the credit (takeAiCredit's `hold`); the caller calls
 * release() in a finally for every other ending.
 *
 * Left out: a charge that is not an AI image (a card, chart or PDF) does not look at holds, so one
 * that takes the last credit while an AI image is being made makes that image's charge fail (402,
 * the image deleted). That costs one generation per credit spent elsewhere at that moment.
 */
export async function holdAiCredit(env: Env, user: UserRow, now: number): Promise<AiCreditHold> {
  await assertAiTables(env.DB);
  const fromAllowance = allowancePaysAi(user, now);
  const { from } = aiHoldRange(user.id);
  const bucket = `${from}${toHex(crypto.getRandomValues(new Uint8Array(12)))}`;
  const { held, usage } = await holdCredits(env.DB, user, { bucket, range: aiHoldRange(user.id), units: AI.creditsPerImage, expiresAt: now + AI.creditHoldMs, fromAllowance }, now);
  if (!held) throw fromAllowance ? quotaExceededError(env, usage) : aiCreditsRequiredError(env, usage);
  return {
    bucket,
    release: () => releaseCreditHold(env.DB, bucket).catch((error: unknown) => console.error('An AI credit hold was not released; it stops counting by itself:', error)),
  };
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
  /** The bucket of this request's credit hold (holdAiCredit), deleted in the transaction that takes the credit. */
  hold?: string;
}

/**
 * Takes the credit of one stored image through the ledger (and writes `chargeRecord`, the charge-once
 * record of a signed cover, and deletes `hold`, in the same transaction). 'held_elsewhere': a ledger
 * row for this id exists already, so another attempt at a fixed id holds its charge; nothing was
 * taken and nothing is deleted. When nothing could be taken, the image (and `extra`, the SVG of a QR
 * code) is deleted again and 402 answers. Sends the 90% / 100% allowance notices like every charge.
 */
async function takeAiCredit(env: Env, background: Background, user: UserRow, asset: AiAssetRow, template: string, now: number, options: ChargeOptions = {}): Promise<AiCharge> {
  const { extra = [], chargeRecord, hold } = options;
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
    },
    now,
    { fromAllowance },
  );
  if (charge.status === 'duplicate') return { status: 'held_elsewhere' };
  if (charge.status !== 'charged') {
    for (const row of [...extra, asset]) await deleteAsset(env, row);
    throw fromAllowance ? quotaExceededError(env, charge.usage) : aiCreditsRequiredError(env, charge.usage);
  }
  await markCharged(env.DB, asset.id, AI.creditsPerImage, charge.chargedTo);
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

export function planMark(user: Pick<UserRow, 'plan'>): CoverMark {
  return planWatermark(user) === 'none' ? 'none' : 'free';
}

/* ------------------------------------------------------------------ */
/* Backgrounds                                                         */
/* ------------------------------------------------------------------ */

type Tool = 'cover' | 'qr';

interface BackgroundMeta {
  tool?: Tool;
  style?: AiStyle;
  motif?: AiMotif;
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

interface NewBackground {
  tool: Tool;
  scope: 'free' | 'account';
  user: UserRow | null;
  style: AiStyle;
  motif: AiMotif;
  layout: AiLayout;
  palette: string[];
  width: number;
  height: number;
  ttlMs: number;
}

async function newBackground(env: Env, background: Background, spec: NewBackground, now: number): Promise<{ row: AiAssetRow; image: PixelImage }> {
  const generated = await generateCheckedBackground(
    env,
    background,
    {
      scope: spec.scope,
      userId: spec.user?.id ?? null,
      spec: { kind: spec.tool, style: spec.style, motif: spec.motif, layout: spec.layout, palette: spec.palette },
      width: spec.width,
      height: spec.height,
    },
    now,
  );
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
        style: spec.style,
        motif: spec.motif,
        layout: spec.layout,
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

/** Runs a free preview's work under its reservation: given back when the failure was not the visitor's. */
async function underReservation<T>(release: () => Promise<void>, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof ApiError && RELEASING.includes(error.code) && !isBilled(error)) await release().catch(() => undefined);
    throw error;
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
  return underReservation(reservation.release, async () => {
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

export async function createCover(env: Env, background: Background, user: UserRow, body: JsonObject, now: number): Promise<Record<string, unknown>> {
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
  const hold = await holdAiCredit(env, user, now);
  try {
    const bg = reuse
      ? await reusableBackground(env, user, body.background_id, 'cover', now)
      : await newBackground(
          env,
          background,
          { tool: 'cover', scope: 'account', user, style: style!, motif: resolveMotif(motif, text.title), layout, palette, ...AI.coverSizes[size].generate, ttlMs: AI.backgroundTtlMs },
          now,
        );

    const composed = await composeCover({ size, layout, text, background: bg.image, logo, mark: planMark(user) }, { loadEmoji: createEmojiLoader(env.ASSETS) });
    const cover = await storeAsset(
      env,
      { ownerId: user.id, kind: 'cover', mime: 'image/png', width: composed.width, height: composed.height, parentId: bg.row.id, meta: { tool: 'cover', size, layout, reused_background: reuse }, expiresAt: null },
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
    };
  } finally {
    await hold.release();
  }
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

const LEDGER_OF_ASSET_SQL = "SELECT charged_to FROM renders WHERE cache_key = ?1 AND user_id = ?2 AND r2_key LIKE 'ai/%'";
/** How often, and how many times, a cover whose charge another attempt holds is looked at again. */
const SETTLE_POLL_MS = 100;
const SETTLE_POLLS = 30;

/**
 * A stored, unmarked cover whose ledger row another attempt has claimed: that attempt may still be
 * taking the credit, or failing to (and then deletes the cover). Waits until the cover is marked
 * charged (served) or gone (null). Still unmarked after the wait: that attempt stopped after its
 * claim, and as for every image its claim counts as the charge (src/lib/quota.ts chargeRender:
 * never twice), so the cover is marked from the ledger row; null when that row is gone too.
 */
async function heldCover(env: Env, row: AiAssetRow, now: number): Promise<PresetCover | null> {
  for (let poll = 0; poll < SETTLE_POLLS; poll++) {
    await new Promise((resolve) => setTimeout(resolve, SETTLE_POLL_MS));
    const current = await liveAsset(env.DB, row.id, now);
    if (!current) return null;
    if (current.charged_to !== null) return { row: current, creditsUsed: current.credits_used, creditsTaken: 0, usage: null, stored: true };
  }
  const ledger = await first<{ charged_to: string }>(env.DB, LEDGER_OF_ASSET_SQL, row.id, row.owner_id);
  if (ledger?.charged_to !== 'plan' && ledger?.charged_to !== 'topup') return null;
  await markCharged(env.DB, row.id, AI.creditsPerImage, ledger.charged_to);
  return { row: { ...row, credits_used: AI.creditsPerImage, charged_to: ledger.charged_to }, creditsUsed: AI.creditsPerImage, creditsTaken: 0, usage: null, stored: true };
}

/**
 * The stored cover of a fixed id, or null. One that an earlier attempt stored but did not charge is
 * charged now: a 'topup' ledger row was written with the credit, so it is only marked; a 'plan' row
 * is also how every claim starts, so another attempt may still be charging it (heldCover waits for
 * that); otherwise the credit is taken here (402 deletes it again).
 */
export async function storedPresetCover(env: Env, background: Background, job: Pick<PresetCoverJob, 'user' | 'id' | 'chargeRecord' | 'paidBefore'>, now: number): Promise<PresetCover | null> {
  const row = await liveAsset(env.DB, job.id, now);
  if (!row) return null;
  if (row.owner_id !== job.user.id || row.kind !== 'cover') throw new ApiError('internal_error', 'An image id is already taken. Nothing was charged; try again.');
  if (row.charged_to !== null || job.paidBefore) return { row, creditsUsed: row.credits_used, creditsTaken: 0, usage: null, stored: true };
  const ledger = await first<{ charged_to: string }>(env.DB, LEDGER_OF_ASSET_SQL, row.id, job.user.id);
  if (ledger?.charged_to === 'topup') {
    await markCharged(env.DB, row.id, AI.creditsPerImage, ledger.charged_to);
    return { row: { ...row, credits_used: AI.creditsPerImage, charged_to: ledger.charged_to }, creditsUsed: AI.creditsPerImage, creditsTaken: 0, usage: null, stored: true };
  }
  if (ledger?.charged_to === 'plan') return heldCover(env, row, now);
  const charge = await takeAiCredit(env, background, job.user, row, 'ai-cover', now, job.chargeRecord ? { chargeRecord: job.chargeRecord } : {});
  if (charge.status === 'held_elsewhere') return heldCover(env, row, now);
  return { row: { ...row, credits_used: AI.creditsPerImage }, creditsUsed: AI.creditsPerImage, creditsTaken: AI.creditsPerImage, usage: charge.usage, stored: true };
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
/** How often, and for how long at most, a request that did not get the claim looks for the cover its holder makes. */
const CLAIM_POLL_MS = 250;
const CLAIM_WAIT_MS = 20_000;
/** Retry-After of the 503 that a request answers when it waited for the holder in vain. */
const CLAIM_RETRY_SECONDS = 10;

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

/** 503 ai_busy (details.reason cover_in_progress): another request is making this cover, or just failed to. */
function coverInProgressError(): ApiError {
  return new ApiError('ai_busy', 'This cover is being made by another request right now. Try again in a few seconds. Nothing was charged.', {
    headers: { 'retry-after': String(CLAIM_RETRY_SECONDS) },
    details: { reason: 'cover_in_progress' },
  });
}

/**
 * Another request holds the claim on this cover id: waits for its cover, and never calls the model.
 * Answers the cover once its holder stored and charged it (or stored it, when it was paid before),
 * with nothing taken by this request. When the holder stopped without one: a cover it stored but did
 * not charge is charged here (storedPresetCover); otherwise the 402 an account that cannot pay gets,
 * or 503 ai_busy with Retry-After. Also 503 when the holder is still at work after CLAIM_WAIT_MS.
 */
async function waitForClaimedCover(env: Env, background: Background, job: PresetCoverJob, now: number): Promise<PresetCover> {
  const deadline = Date.now() + CLAIM_WAIT_MS;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, CLAIM_POLL_MS));
    const row = await liveAsset(env.DB, job.id, now);
    if (row && row.owner_id === job.user.id && row.kind === 'cover' && (row.charged_to !== null || job.paidBefore)) {
      return { row, creditsUsed: row.credits_used, creditsTaken: 0, usage: null, stored: true };
    }
    if (await coverClaimed(env.DB, job.id, now)) continue;
    const stored = await storedPresetCover(env, background, job, now);
    if (stored) return stored;
    if (!job.paidBefore) await assertCanPay(env, job.user, now);
    break;
  }
  throw coverInProgressError();
}

/**
 * A cover from a preset's settings (bulk items, signed cover URLs) under a fixed id: the stored one
 * if there is one. Otherwise the id is claimed (claimCover); a request that does not get the claim
 * waits for the one that has it (waitForClaimedCover) and makes nothing. The holder holds a credit
 * (unless paid before), makes a new background, composes the cover (Free mark on the Free plan),
 * stores it and charges 1 credit, then releases the claim and the hold.
 * Throws the errors of createCover: 402, 422 content_flagged | unclean_output, 503 ai_busy, ...
 */
export async function makePresetCover(env: Env, background: Background, job: PresetCoverJob, now: number): Promise<PresetCover> {
  const found = await storedPresetCover(env, background, job, now);
  if (found) return found;
  const claim = await claimCover(env.DB, job.id, now);
  if (claim === null) return waitForClaimedCover(env, background, job, now);
  try {
    // Made by a holder whose claim ended between the look above and this claim.
    const made = await storedPresetCover(env, background, job, now);
    if (made) return made;
    const hold = job.paidBefore ? null : await holdAiCredit(env, job.user, now);
    try {
      return await newPresetCover(env, background, job, hold, now);
    } finally {
      await hold?.release();
    }
  } finally {
    await releaseCoverClaim(env.DB, job.id, claim);
  }
}

/**
 * makePresetCover's work under the claim: a new background, the cover composed, stored at once and
 * charged (taking `hold`). Should another attempt have stored this id first all the same (a claim
 * taken over after it expired), the one whose row insert loses drops its own object and answers the
 * winner's cover.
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
  const composed = await composeCover({ size: settings.size, layout: settings.layout, text, background: bg.image, logo, mark: planMark(user) }, { loadEmoji: createEmojiLoader(env.ASSETS) });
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
        meta: { tool: 'cover', size: settings.size, layout: settings.layout, ...job.meta, ...(job.paidBefore ? { paid_before: true } : {}) },
        expiresAt: null,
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
  const charge = await takeAiCredit(env, background, user, cover, 'ai-cover', now, { ...(job.chargeRecord ? { chargeRecord: job.chargeRecord } : {}), ...(hold ? { hold: hold.bucket } : {}) });
  if (charge.status === 'held_elsewhere') {
    // Another attempt that found this cover stored is charging it: served once that charge holds.
    const held = await heldCover(env, cover, now);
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
  return underReservation(reservation.release, async () => {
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

export async function createQr(env: Env, background: Background, user: UserRow, body: JsonObject, now: number): Promise<Record<string, unknown>> {
  assertKnownFields(body, QR_FIELDS);
  const reuse = body.background_id !== undefined;
  const style = reuse && body.style === undefined ? null : parseStyle(body.style);
  const motif = resolveMotif(parseMotif(body.motif), '');
  await assertAiTables(env.DB);
  const text = await checkQrTarget(env, body.url, user.id, now);
  const matrix = qrMatrix(text);

  // Held before the model call, and also when a background is reused, as for covers.
  const hold = await holdAiCredit(env, user, now);
  try {
    const bg = reuse
      ? await reusableBackground(env, user, body.background_id, 'qr', now)
      : await newBackground(env, background, { tool: 'qr', scope: 'account', user, style: style!, motif, layout: 'center', palette: parsePalette(body.palette), ...AI.qrBackground, ttlMs: AI.backgroundTtlMs }, now);
    // A reused background keeps the palette it was made with unless the request names one.
    const palette = body.palette !== undefined ? parsePalette(body.palette) : reuse ? parsePalette(metaOf(bg.row).palette ?? []) : parsePalette(undefined);

    const verified = await composeVerifiedQr(text, bg.image, { side: AI.qrPaidSide, palette, mark: planMark(user) });
    const png = await storeAsset(
      env,
      {
        ownerId: user.id,
        kind: 'qr',
        mime: 'image/png',
        width: verified.side,
        height: verified.side,
        parentId: bg.row.id,
        meta: { tool: 'qr', attempt: verified.attempt, step: verified.composition.step.name, module_fraction: Math.round(verified.composition.moduleFraction * 1000) / 1000 },
        expiresAt: null,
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
    { ownerId: user.id, kind: purpose, mime: header.mime, width: header.width, height: header.height, meta: { purpose }, expiresAt: now + AI.uploadTtlMs },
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
