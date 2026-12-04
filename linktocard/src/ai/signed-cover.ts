/**
 * Signed cover URLs (AI-SPEC.md sections 5 and 9), for pages and feeds that put a cover in an
 * <img> or a meta tag without calling the API first:
 *
 *   GET {APP_URL}/v1/ai/cover/{siteId}.png?preset=<preset id>&title=<text>&description=<text>&sig=<hex>
 *
 * Signed with the site's secret by the recipe of card URLs (src/lib/signed-url.ts): lowercase hex
 * HMAC-SHA256 over these lines joined with "\n":
 *
 *   /v1/ai/cover/s_abc123.png        the pathname, exactly as requested
 *   description,preset,title         the parameter names (sig excluded), sorted, joined with ","
 *   description=...                  one "name=value" line per parameter, DECODED values
 *   preset=aip_...
 *   title=Ten ways to plan a garden
 *
 * preset and title are required, description is optional, and nothing else is accepted. The
 * signature is verified before anything else is read: the preset, the text, the account's credits.
 *
 * Made by one request at a time and charged once, by the charge-once rule of charts (src/charts/service.ts):
 *   - the cover's id is a keyed hash of account, site, preset id, title, description and the plan's
 *     mark: the first request claims that id, holds a credit before the model is called, makes the
 *     cover, stores it for good and charges it (src/ai/service.ts makePresetCover); every later
 *     request is served from R2 and costs nothing (x-ltc-credits-used: 0)
 *   - views that come while the cover is being made (crawlers often fetch an og:image several times
 *     at once) call no model while that request works: they wait for it, as long as it may run
 *     (CLAIM_WAIT_MS of src/ai/service.ts, from AI: 130 seconds now), and get its cover at no charge.
 *     When it ended without a cover, a refusal is answered from memory (below) without a model call;
 *     otherwise a waiting view does not make the cover itself (its waitUntil time is mostly used up by
 *     then, so a model call it started could be cut off unpaid): it answers 402 if the account cannot
 *     pay, else 503 ai_busy (cover_in_progress) with Retry-After, as does a view still waiting after
 *     CLAIM_WAIT_MS. The next view claims the id and makes the cover (one model call at a time)
 *   - the paid work runs in waitUntil: a crawler that gives up before the cover is made does not stop
 *     it (Cloudflare allows it about 30 seconds more), so the cover is stored and charged, and the next
 *     view is served it. When the Worker is stopped all the same: a cover it stored but did not charge
 *     is charged by the next view, which also deletes the stopped request's credit hold in the same
 *     batch (its bucket is in the cover's meta), unless the daily cleanup deleted it first, once
 *     AI.unpaidImageKeepDays old (then the next view makes a new cover); a charge it had only claimed ('pending' ledger row) is
 *     waited for (503 cover_in_progress) until it is older than AI.creditHoldMs, then taken over and
 *     charged; with no cover stored, its claim and hold lapse (AI.creditHoldMs, AI.modelCreditHoldMs)
 *   - the charge record (src/lib/quota.ts chargeRecordBucket) is keyed WITHOUT the mark and written
 *     in the transaction that takes the credit; when the mark changes (Free to a paid plan, or back),
 *     the cover is made again in the new mark without a new charge for AI.signedCover.chargeMemoryDays
 *   - editing the preset later does not change covers already made; deleting it does not remove them
 * The daily neuron budget and the account's daily cap apply to every cover made (src/ai/checks.ts).
 * HEAD never generates and never charges.
 *
 * While AI_ENABLED is off (owner's decision of 2026-11-28: only new generations stop), the URL is
 * verified as when on, and a cover already stored and paid for (its charge record exists, it is marked
 * charged, or its ledger row holds the charge) is served from R2 exactly as when on, to GET and HEAD.
 * When a change of plan changed the mark since, the stored copy in the other mark is served: drawing
 * it again in the new mark is a new generation, which waits until AI is back on. Anything else
 * answers 503 not_configured: nothing is generated or charged while off.
 */
import { AI, DAY_MS } from '../config';
import { first, getUserById } from '../db/client';
import { hmacSha256Hex, sha256Hex, timingSafeEqual } from '../lib/crypto';
import { ApiError } from '../lib/errors';
import { featureEnabled, featureNotConfigured } from '../lib/features';
import { etagFor, imageHeaders, matchesEtag, notModified, type Background } from '../lib/http';
import { chargeRecordBucket, hasChargeRecord } from '../lib/quota';
import { enforceRateLimit } from '../lib/rate-limit';
import { SIG_PARAM, canonicalString, deriveSiteSecret, signCanonical } from '../lib/signed-url';
import type { Env, SiteRow } from '../types';
import type { CoverMark } from './compose';
import { coverSettings, getPreset, isPresetId } from './presets';
import { answerRememberedRefusal, assertCanPay, chargedInLedger, makePresetCover, planMark, storedPresetCover, textField } from './service';
import { assetHeaders, isServedAsset, liveAsset, type AiAssetRow } from './storage';

export const COVER_PARAMS = ['preset', 'title', 'description'] as const;
type CoverParam = (typeof COVER_PARAMS)[number];

// The site id is restricted to characters no URL parser rewrites, as in a card URL's path.
const COVER_PATH = /^\/v1\/ai\/cover\/([A-Za-z0-9_-]{1,64})\.png$/;
const SIG_HEX = /^[0-9a-fA-F]{64}$/;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

export type CoverUrlFailure = 'missing_sig' | 'malformed_sig' | 'duplicate_param' | 'unknown_param' | 'bad_value' | 'url_too_long' | 'signature_mismatch';

const FAILURE_MESSAGES: Record<CoverUrlFailure, string> = {
  missing_sig: 'The URL has no "sig" parameter. A signed URL ends with &sig=<64 hexadecimal characters>.',
  malformed_sig: 'The "sig" parameter must be exactly 64 hexadecimal characters (an HMAC-SHA256 digest).',
  duplicate_param: 'Each parameter may appear only once in a signed URL.',
  unknown_param: `A signed cover URL takes these parameters only: ${COVER_PARAMS.join(', ')} and ${SIG_PARAM}.`,
  bad_value: 'Parameter values may not contain control characters (line breaks, tabs).',
  url_too_long: `A signed cover URL (path and query) may be at most ${AI.signedCover.maxUrlChars} characters long.`,
  signature_mismatch: 'The signature does not match this URL. Check the site secret and that the path and every parameter are signed exactly as they are sent.',
};

export function describeCoverUrlFailure(reason: CoverUrlFailure): string {
  return FAILURE_MESSAGES[reason];
}

export function parseCoverPath(pathname: string): { siteId: string } | null {
  const match = COVER_PATH.exec(pathname);
  return match ? { siteId: match[1]! } : null;
}

export type CoverUrlResult = { ok: true; params: Partial<Record<CoverParam, string>> } | { ok: false; reason: CoverUrlFailure };

/** Verifies a requested cover URL against a site secret; nothing of the values is parsed here. */
export async function verifyAiCoverUrl(url: URL, secret: string): Promise<CoverUrlResult> {
  if (url.pathname.length + url.search.length > AI.signedCover.maxUrlChars) return { ok: false, reason: 'url_too_long' };
  const entries = [...url.searchParams];
  if (entries.some(([name]) => name !== SIG_PARAM && !(COVER_PARAMS as readonly string[]).includes(name))) return { ok: false, reason: 'unknown_param' };
  const signatures = url.searchParams.getAll(SIG_PARAM);
  if (signatures.length === 0) return { ok: false, reason: 'missing_sig' };
  const names = entries.map(([name]) => name);
  if (new Set(names).size !== names.length) return { ok: false, reason: 'duplicate_param' };
  const signature = signatures[0]!;
  if (!SIG_HEX.test(signature)) return { ok: false, reason: 'malformed_sig' };
  const params = entries.filter(([name]) => name !== SIG_PARAM);
  if (params.some(([, value]) => CONTROL_CHARS.test(value))) return { ok: false, reason: 'bad_value' };
  const expected = await signCanonical(secret, canonicalString(url.pathname, params));
  if (!timingSafeEqual(expected, signature.toLowerCase())) return { ok: false, reason: 'signature_mismatch' };
  return { ok: true, params: Object.fromEntries(params) as Partial<Record<CoverParam, string>> };
}

export interface CoverUrlInput {
  baseUrl: string;
  siteId: string;
  preset: string;
  title: string;
  description?: string;
  secret: string;
}

/** Builds a signed cover URL (tests, and the dashboard if it offers one). Throws 400 for one the verifier would refuse. */
export async function buildAiCoverUrl(input: CoverUrlInput): Promise<string> {
  const pathname = `/v1/ai/cover/${input.siteId}.png`;
  const invalid = (message: string, reason: string): ApiError => new ApiError('invalid_request', message, { details: { reason } });
  if (!parseCoverPath(pathname)) throw invalid('A site id may only contain letters, digits, "_" and "-".', 'bad_path');
  const params: [string, string][] = [
    ['preset', input.preset],
    ['title', input.title],
    ...(input.description !== undefined ? ([['description', input.description]] as [string, string][]) : []),
  ];
  if (params.some(([, value]) => CONTROL_CHARS.test(value))) throw invalid(describeCoverUrlFailure('bad_value'), 'bad_value');
  const query = new URLSearchParams(params);
  query.append(SIG_PARAM, await signCanonical(input.secret, canonicalString(pathname, params)));
  const pathAndQuery = `${pathname}?${query.toString()}`;
  if (pathAndQuery.length > AI.signedCover.maxUrlChars) throw invalid(describeCoverUrlFailure('url_too_long'), 'url_too_long');
  return input.baseUrl.replace(/\/+$/, '') + pathAndQuery;
}

interface CoverKeys {
  /** The stored cover's id (with the mark). */
  id: string;
  /** The charge record's key (without the mark). */
  chargeKey: string;
}

async function coverKeys(env: Pick<Env, 'SIGNING_MASTER_SECRET'>, parts: { userId: string; siteId: string; presetId: string; title: string; description: string | null; mark: string }): Promise<CoverKeys> {
  if (!env.SIGNING_MASTER_SECRET) throw new ApiError('not_configured', 'Signed URLs are not configured on this deployment.');
  const content = [parts.userId, parts.siteId, parts.presetId, parts.title, parts.description];
  const [id, chargeKey] = await Promise.all([
    hmacSha256Hex(env.SIGNING_MASTER_SECRET, JSON.stringify(['ltc-ai-signed-cover-v1', ...content, parts.mark])),
    sha256Hex(JSON.stringify(['ltc-ai-signed-paid-v1', ...content])),
  ]);
  return { id, chargeKey };
}

/** The response for a stored cover; `creditsUsed` is what THIS request cost. */
async function serve(env: Env, request: Request, row: AiAssetRow, cache: 'hit' | 'miss', creditsUsed: number, now: number): Promise<Response> {
  const headers = assetHeaders(row, now);
  headers.set('x-ltc-cache', cache);
  headers.set('x-ltc-credits-used', String(creditsUsed));
  if (creditsUsed === 0 && matchesEtag(request, etagFor(row.id))) return notModified(headers);
  const head = request.method === 'HEAD';
  const object = head ? await env.BUCKET.head(row.r2_key) : await env.BUCKET.get(row.r2_key);
  if (!object) throw new ApiError('not_found', 'This cover is no longer stored.');
  headers.set('content-length', String(object.size));
  return new Response(head ? null : (object as R2ObjectBody).body, { headers });
}

/**
 * AI switched off: the stored cover of this URL, served as when on (GET and HEAD, never a charge) when it
 * is paid for: its charge record exists, it is marked charged, or the ledger holds its charge. The copy in
 * the plan's current mark first, then the one in the other mark (made before a change of plan). Otherwise
 * 503 not_configured. Nothing is generated, charged or written.
 */
async function servePaidWhileOff(env: Env, request: Request, ownerId: string, ids: readonly string[], paidBefore: boolean, now: number): Promise<Response> {
  for (const id of ids) {
    const stored = await liveAsset(env.DB, id, now);
    if (stored && stored.owner_id === ownerId && stored.kind === 'cover' && (paidBefore || stored.charged_to !== null || (await chargedInLedger(env.DB, stored)))) {
      return serve(env, request, stored, 'hit', 0, now);
    }
  }
  throw featureNotConfigured('ai');
}

/** GET and HEAD /v1/ai/cover/{siteId}.png (src/routes/ai.ts); RL_IP comes before. While AI is off, only paid covers (servePaidWhileOff). */
export async function serveSignedCover(env: Env, background: Background, request: Request, now: number): Promise<Response> {
  const url = new URL(request.url);
  const path = parseCoverPath(url.pathname);
  if (!path) throw new ApiError('not_found', 'Not found. Signed cover URLs look like /v1/ai/cover/{site id}.png?preset=...&title=...&sig=...');
  const site = await first<SiteRow>(env.DB, 'SELECT * FROM sites WHERE id = ?1 AND deleted_at IS NULL', path.siteId);
  const owner = site ? await getUserById(env.DB, site.user_id) : null;
  if (!site || !owner) throw new ApiError('not_found', 'Site not found. Check the site id in the URL.');

  // The signature first: an unsigned or altered URL is refused before any of its values is read.
  const secret = await deriveSiteSecret(env.SIGNING_MASTER_SECRET, site.id, site.secret_version);
  const verified = await verifyAiCoverUrl(url, secret);
  if (!verified.ok) throw new ApiError('invalid_signature', describeCoverUrlFailure(verified.reason), { details: { reason: verified.reason } });
  if (owner.suspended_at !== null) throw new ApiError('account_suspended', `This account is suspended. Contact ${env.SUPPORT_EMAIL}.`);

  const { params } = verified;
  if (!isPresetId(params.preset)) throw new ApiError('invalid_request', '"preset" must be the id of one of your brand presets (aip_...).', { details: { field: 'preset' } });
  const title = textField(params.title, 'title', AI.maxChars.title);
  if (!title) throw new ApiError('invalid_request', '"title" is required: the text drawn on the cover.', { details: { field: 'title' } });
  const description = textField(params.description, 'description', AI.maxChars.description);
  const parts = { userId: owner.id, siteId: site.id, presetId: params.preset, title, description };
  const mark = planMark(owner);
  const keys = await coverKeys(env, { ...parts, mark });

  const paidBefore = await hasChargeRecord(env.DB, owner.id, keys.chargeKey, now);
  if (!featureEnabled(env, 'ai')) {
    const otherMark: CoverMark = mark === 'none' ? 'free' : 'none';
    return servePaidWhileOff(env, request, owner.id, [keys.id, (await coverKeys(env, { ...parts, mark: otherMark })).id], paidBefore, now);
  }
  const chargeRecord = { bucket: chargeRecordBucket(owner.id, keys.chargeKey), ttlMs: AI.signedCover.chargeMemoryDays * DAY_MS };
  if (request.method === 'HEAD') {
    // HEAD never generates or charges: it serves the stored cover's headers, or says what a GET would most likely say.
    // It calls no model, so it only reads the credits (assertCanPay) and holds none. A stored cover whose charge
    // never completed is not served (src/ai/storage.ts servedSql): the GET charges it first, so HEAD answers as for one to make.
    const stored = await liveAsset(env.DB, keys.id, now);
    if (stored && stored.owner_id === owner.id && stored.kind === 'cover' && (paidBefore || (await isServedAsset(env.DB, stored.id, now)))) {
      return serve(env, request, stored, 'hit', 0, now);
    }
    if (!paidBefore) await assertCanPay(env, owner, now);
    const headers = imageHeaders({ format: 'png', etag: etagFor(keys.id), cacheControl: 'no-store', cache: 'miss' });
    headers.set('x-ltc-credits-used', '0');
    return new Response(null, { headers });
  }

  // Stored: served (a cover stored by an attempt that stopped before its charge is charged now).
  const stored = await storedPresetCover(env, background, { user: owner, id: keys.id, ...(paidBefore ? { paidBefore } : { chargeRecord }) }, now);
  if (stored) return serve(env, request, stored.row, 'hit', stored.creditsTaken, now);

  const preset = await getPreset(env.DB, owner.id, params.preset);
  if (!preset) throw new ApiError('not_found', 'Preset not found. Check the preset id in the URL.', { details: { field: 'preset' } });
  // A signed URL whose generation was refused answers from memory: an <img> that keeps loading must not keep calling the model.
  const refusalBucket = `ai-signed-refused:${keys.id}:${preset.updated_at}`;
  await answerRememberedRefusal(env.DB, refusalBucket, now);
  // A burst of new covers per account; served covers above never count.
  await enforceRateLimit(env, 'RL_KEY', `ai:${owner.id}`);
  const made = await makePresetCover(
    env,
    background,
    {
      user: owner,
      settings: coverSettings(preset),
      text: { title, description, siteName: null },
      id: keys.id,
      // charge_key: deleting the cover deletes its charge record too (src/ai/storage.ts deleteAsset).
      meta: { signed: true, site_id: site.id, charge_key: keys.chargeKey },
      ...(paidBefore ? { paidBefore } : { chargeRecord }),
      // A refusal is remembered under the claim (src/ai/service.ts), so views waiting for this one answer it too.
      refusalBucket,
    },
    now,
    // A view never takes over a claim after its wait: its waitUntil time is mostly used up by then.
    { takeOver: false },
  );
  return serve(env, request, made.row, made.stored ? 'hit' : 'miss', made.creditsTaken, now);
}
