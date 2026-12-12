/**
 * AI images (src/ai): covers from an AI background (Tool 1) and scan-safe QR codes on an AI
 * background (Tool 3). AI-SPEC.md section 9. While AI_ENABLED is not "true", only new generations
 * stop (owner's decision of 2026-11-28): the paths of WHILE_OFF keep working (the account's images
 * and uploads, listing and deleting them, presets read and deleted, batches read, cancelled and
 * downloaded as ZIP, and signed cover URLs of covers already stored and paid for, which
 * src/ai/signed-cover.ts serves from R2), and so does REPORT_WHILE_OFF, the "Report this QR code"
 * form of the QR codes that stay online. Every other path and method answers 503 not_configured,
 * before the limits, the account and the body: the free previews, covers, QR codes, uploads, batch
 * starts and resumes, and preset changes. A database without the AI tables (production before
 * migration 0009_ai.sql) answers 503 not_configured, on or off, on every path here: the services
 * check the tables before a free preview is counted, before a credit is held and before any model
 * call (src/ai/storage.ts assertAiTables), and any other "no such table" error becomes that 503 too.
 *
 *   POST /api/tools/ai/cover-preview   free cover preview (public, same-origin, Turnstile)  aiToolRouter
 *   POST /api/tools/ai/qr-preview      free QR preview (public, same-origin, Turnstile)
 *   POST /api/tools/ai/report          "Report this QR code" (public, same-origin) -> 202
 *
 *   POST   /api/ai/covers              final cover, 1 credit (session, same-origin)       aiDashboardRouter
 *   POST   /api/ai/qr                  paid QR code, PNG plus SVG, 1 credit (session, same-origin)
 *   POST   /api/ai/game-images         a game icon (1 credit) or thumbnail (2 credits), AI_GAME_SIZES (session,
 *                                      same-origin; the Roblox and Fortnite pages, src/ai/service.ts createGameImage)
 *   POST   /api/ai/clothing            a Roblox shirt or pants template, 585 x 559, 1 credit (session, same-origin;
 *                                      the clothing maker, src/ai/service.ts createClothingImage)
 *   POST   /api/ai/uploads             a logo or reference image (session, multipart, own origin)
 *   GET    /api/ai/assets              the account's AI images and uploads (session)
 *   DELETE /api/ai/assets/{id}         deletes one of them (session, same-origin)
 *   GET    /api/ai/presets             brand presets (Tool 2, src/ai/presets.ts); POST one (same-origin)
 *   GET    /api/ai/presets/{id}        one preset; PATCH and DELETE it (same-origin)
 *   POST   /api/ai/batches             a bulk cover job (Tool 2, src/ai/batches.ts; same-origin) -> 202, or 200 with
 *                                      replayed_by for a repeated start (startPageBatch, below)
 *   GET    /api/ai/batches             the account's jobs, newest first (?limit=); ?request_ref= the look of the
 *                                      bulk page: { batches, running, matched } (lookPageBatch)
 *   GET    /api/ai/batches/{id}        one job with every item: the progress
 *   GET    /api/ai/batches/{id}/zip    the finished covers as one ZIP
 *   POST   /api/ai/batches/{id}/resume a job paused for credits runs again (same-origin) -> 202
 *   POST   /api/ai/batches/{id}/cancel the items not started are cancelled (same-origin)
 *
 *   POST /v1/ai/covers                 final cover (API key)                               aiApiRouter
 *   POST /v1/ai/qr                     paid QR code (API key)
 *   /v1/ai/presets[/{id}], /v1/ai/batches[/{id}[/zip|/resume|/cancel]]: the same with an API key
 *   GET, HEAD /v1/ai/cover/{siteId}.png?preset=&title=&description=&sig=
 *                                      signed cover URL (public; src/ai/signed-cover.ts)
 *
 * The session routes POST /api/ai/covers and /api/ai/qr are the tool pages' (docs/proposals/2026-12-request-ref.md and
 * 2026-12-live-hold.md, approved on 2026-12-05; src/ai/service.ts onePaidImagePerRef): a request_ref pays for one
 * image at most, so a repeat of a request that made its image gets that image back with "replayed": true and nothing
 * charged, and a reference that paid for another image answers 409 conflict request_ref_used; and an account runs one
 * such request per tool at a time, so a request that meets a running one answers 409 conflict request_in_progress
 * (Retry-After, and the running request named in details: tool, request_ref, started_at, ends_at, running_ms) before
 * anything is checked, held or sent to the model. GET /api/ai/assets lists the account's running tool-page requests as
 * `running`, read in one batch with the listing (src/ai/runs.ts), so "not running and not listed" means that request
 * ended without a paid image among the listed ones. The /v1 routes are not affected.
 *
 * POST /api/ai/batches with the session is the bulk page's start (docs/proposals/2026-12-next-change-plan.md, Part 2,
 * with the owner's choices of 2026-12-05; src/ai/batches.ts startPageBatch). It takes request_ref like the tool pages
 * (takeRequestRef; one is made for a start without it), and the job's id is derived from the account and the reference.
 * The same reference and body again answers 200 with that job and "replayed_by": "request_ref"; the same reference with
 * another body, 409 conflict request_ref_used. An unfinished job the bulk page started with the same covers (the feed
 * address as sent or the CSV's posts, the site name, and the preset's size, style, motif, text layout, colours and
 * logo) answers 200 with that job and "replayed_by": "same_covers", and ties the reference to it for 24 hours. One bulk
 * start per account runs at a time: another answers 409 conflict request_in_progress (Retry-After, the running start
 * named in details). Nothing is created or charged for any of these answers. GET /api/ai/batches?request_ref= answers
 * { batches: [the reference's job, if any, without items], running: [the account's running bulk start, if any],
 * matched: true when that job was a same_covers answer }. /v1/ai/batches is as it was: no request_ref, always a new job.
 *
 * The images themselves are served by GET /i/ai/{id}.{png|jpg|svg} (src/routes/images.ts), and the JPEG display copy
 * of a paid cover or QR code by GET /i/ai/{id}-display.jpg, which POST /api/ai/covers, POST /api/ai/qr and GET
 * /api/ai/assets name as preview_url when the image has one (src/ai/storage.ts; never in the /v1 answers).
 * Limits: the free tools use RL_PLAYGROUND per client against bursts (their own counter) and
 * the D1 daily counts of src/ai/limits.ts; the account routes RL_KEY per account or key, the
 * /v1 routes RL_IP as well; GET /api/ai/assets RL_AI_LIST per account. Spend: src/ai/budget.ts.
 * Credits: src/ai/service.ts.
 */
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { requireApiKey, requireSameOrigin, requireSession } from '../auth/middleware';
import { AI } from '../config';
import { ApiError, errorResponse } from '../lib/errors';
import { featureEnabled, featureNotConfigured } from '../lib/features';
import { backgroundFor, iso, readBodyBytes, readJsonObject, type JsonObject } from '../lib/http';
import { clientIp, enforceRateLimit } from '../lib/rate-limit';
import type { AppEnv } from '../types';
import { createClothingImage, createCover, createCoverPreview, createGameImage, createQr, createQrPreview, createUpload, reportAbuse, type ClientInfo } from '../ai/service';
import {
  aiBatchJson,
  aiBatchZipResponse,
  batchCountsOf,
  cancelAiBatch,
  createAiBatch,
  getAiBatch,
  listAiBatchItems,
  listAiBatches,
  lookPageBatch,
  resumeAiBatch,
  settleBeforeDelete,
  startPageBatch,
  type AiBatchRow,
} from '../ai/batches';
import { createPreset, deletePreset, getPreset, listPresets, presetJson, presetNotFound, updatePreset } from '../ai/presets';
import { REQUEST_REF, runningFromRows, runningStatement } from '../ai/runs';
import { serveSignedCover } from '../ai/signed-cover';
import { accountAssetsStatement, deleteAsset, isAssetId, aiAssetUrl, previewUrlOf, SERVED_KINDS, type AiAssetRow } from '../ai/storage';
import { first, isMissingTableError } from '../db/client';

export const aiToolRouter = new Hono<AppEnv>();
export const aiDashboardRouter = new Hono<AppEnv>();
export const aiApiRouter = new Hono<AppEnv>();

/**
 * What keeps working while AI_ENABLED is off, by method and path below /api/ai or /v1/ai (HEAD as
 * GET). None of these generates, calls a model, uploads, or starts or resumes work.
 */
export const WHILE_OFF: ReadonlyArray<readonly [method: string, path: RegExp]> = [
  ['GET', /^\/assets$/],
  ['DELETE', /^\/assets\/[^/]+$/],
  ['GET', /^\/presets(?:\/[^/]+)?$/],
  ['DELETE', /^\/presets\/[^/]+$/],
  ['GET', /^\/batches(?:\/[^/]+(?:\/zip)?)?$/],
  ['POST', /^\/batches\/[^/]+\/cancel$/],
  ['GET', /^\/cover\/[^/]+$/],
];

export function servedWhileOff(method: string, path: string): boolean {
  const rest = path.replace(/^\/(?:api|v1)\/ai(?=\/|$)/, '');
  const verb = method === 'HEAD' ? 'GET' : method;
  return WHILE_OFF.some(([allowed, pattern]) => allowed === verb && pattern.test(rest));
}

/** The one free-tool path that keeps working while off: the abuse report form, which makes no image. */
export const REPORT_WHILE_OFF = ['POST', '/api/tools/ai/report'] as const;

/**
 * Runs a path of these routers: on a database without the AI tables (a deployment before migration
 * 0009_ai.sql) a "no such table" error answers 503 not_configured, not 500, on or off.
 */
const runWithTables: MiddlewareHandler<AppEnv> = async (c, next) => {
  await next();
  if (c.error && isMissingTableError(c.error)) c.res = errorResponse(featureNotConfigured('ai'), c.env.APP_URL);
};

/** The kill switch of the free tools: first on each of their paths, before anything is read or counted. */
const aiToolSwitch: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (featureEnabled(c.env, 'ai')) return runWithTables(c, next);
  if (c.req.method !== REPORT_WHILE_OFF[0] || c.req.path !== REPORT_WHILE_OFF[1]) throw featureNotConfigured('ai');
  await runWithTables(c, next);
};

/** The kill switch of the account routes: WHILE_OFF passes (each route checks its own access), the rest answers 503. */
const aiEnabledOrServedWhileOff: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (featureEnabled(c.env, 'ai')) return runWithTables(c, next);
  if (!servedWhileOff(c.req.method, c.req.path)) throw featureNotConfigured('ai');
  await runWithTables(c, next);
};

// aiToolRouter shares /api/tools with the other free tools: only its own paths are switched.
aiToolRouter.use('/ai', aiToolSwitch);
aiToolRouter.use('/ai/*', aiToolSwitch);
aiDashboardRouter.use('*', aiEnabledOrServedWhileOff);
aiApiRouter.use('*', aiEnabledOrServedWhileOff);

function clientOf(request: Request): ClientInfo {
  return { client: clientIp(request), remoteIp: request.headers.get('cf-connecting-ip') };
}

const readBody = (c: Context<AppEnv>) => readJsonObject(c.req.raw, AI.maxRequestBodyBytes);

/* ------------------------------------------------------------------ */
/* Free tools                                                          */
/* ------------------------------------------------------------------ */

/** Bursts per client, in the playground's limiter with a counter of their own. */
async function freeBurst(c: Context<AppEnv>, name: string): Promise<void> {
  await enforceRateLimit(c.env, 'RL_PLAYGROUND', `ai-${name}:${clientIp(c.req.raw)}`);
}

aiToolRouter.post('/ai/cover-preview', requireSameOrigin, async (c) => {
  await freeBurst(c, 'preview');
  const body = await readBody(c);
  return c.json(await createCoverPreview(c.env, backgroundFor(c), body, clientOf(c.req.raw), Date.now()));
});

aiToolRouter.post('/ai/qr-preview', requireSameOrigin, async (c) => {
  await freeBurst(c, 'preview');
  const body = await readBody(c);
  return c.json(await createQrPreview(c.env, backgroundFor(c), body, clientOf(c.req.raw), Date.now()));
});

aiToolRouter.post('/ai/report', requireSameOrigin, async (c) => {
  await freeBurst(c, 'report');
  const body = await readBody(c);
  await reportAbuse(c.env, backgroundFor(c), body, clientOf(c.req.raw), Date.now());
  return c.json({ received: true }, 202);
});

/* ------------------------------------------------------------------ */
/* Account: session and API key                                        */
/* ------------------------------------------------------------------ */

/** One generating request per account (session) or key (API) under RL_KEY, counted apart from images. */
async function accountBurst(c: Context<AppEnv>): Promise<void> {
  await enforceRateLimit(c.env, 'RL_KEY', `ai:${c.var.apiKey?.id ?? c.var.user.id}`);
}

/** A request_ref that is not a tool page's reference: 32 lowercase hexadecimal characters. */
function badRequestRef(): ApiError {
  return new ApiError('invalid_request', '"request_ref" must be 32 lowercase hexadecimal characters.', { details: { field: 'request_ref' } });
}

/**
 * The tool page's own reference of a paid request (site/public/assets/js/ai-tools.js newRequestRef): taken out of the
 * body before the body is checked, kept in the image's meta and listed by GET /api/ai/assets as request_ref
 * (src/ai/service.ts PaidRequestOptions). It pays for one image at most (onePaidImagePerRef). A request without one
 * gets one made by the server, written into its run row and its image's meta (src/ai/runs.ts newRequestRef). Only
 * these session routes and the bulk page's start take it; /v1/ai/covers, /v1/ai/qr and /v1/ai/batches do not.
 */
function takeRequestRef(body: JsonObject): string | undefined {
  const ref = body.request_ref;
  delete body.request_ref;
  if (ref === undefined) return undefined;
  if (typeof ref !== 'string' || !REQUEST_REF.test(ref)) throw badRequestRef();
  return ref;
}

aiDashboardRouter.post('/covers', requireSameOrigin, requireSession, async (c) => {
  await accountBurst(c);
  const body = await readBody(c);
  const requestRef = takeRequestRef(body);
  return c.json(await createCover(c.env, backgroundFor(c), c.var.user, body, Date.now(), { ...(requestRef ? { requestRef } : {}), toolPage: true }));
});

aiDashboardRouter.post('/qr', requireSameOrigin, requireSession, async (c) => {
  await accountBurst(c);
  const body = await readBody(c);
  const requestRef = takeRequestRef(body);
  return c.json(await createQr(c.env, backgroundFor(c), c.var.user, body, Date.now(), { ...(requestRef ? { requestRef } : {}), toolPage: true }));
});

/** The game pages' paid request: the same one-use request_ref and live hold, with the image's size as its tool. */
aiDashboardRouter.post('/game-images', requireSameOrigin, requireSession, async (c) => {
  await accountBurst(c);
  const body = await readBody(c);
  const requestRef = takeRequestRef(body);
  return c.json(await createGameImage(c.env, backgroundFor(c), c.var.user, body, Date.now(), { ...(requestRef ? { requestRef } : {}), toolPage: true }));
});

/** The Roblox clothing maker's paid request: the same one-use request_ref and live hold, with the clothing type as its tool. */
aiDashboardRouter.post('/clothing', requireSameOrigin, requireSession, async (c) => {
  await accountBurst(c);
  const body = await readBody(c);
  const requestRef = takeRequestRef(body);
  return c.json(await createClothingImage(c.env, backgroundFor(c), c.var.user, body, Date.now(), { ...(requestRef ? { requestRef } : {}), toolPage: true }));
});

/**
 * Uploads are multipart, so requireSameOrigin's JSON rule cannot apply: the Origin header must be
 * this site's (browsers always send it on a POST), as for font uploads (src/routes/studio.ts).
 */
const requireOwnOrigin: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (c.req.header('origin') !== new URL(c.env.APP_URL).origin) {
    throw new ApiError('forbidden', 'Uploads must come from the website (same-origin request with an Origin header).');
  }
  await next();
};

aiDashboardRouter.post('/uploads', requireOwnOrigin, requireSession, async (c) => {
  await accountBurst(c);
  const request = c.req.raw;
  const type = (request.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
  if (type !== 'multipart/form-data') {
    throw new ApiError('invalid_request', 'Send the upload as multipart/form-data with the fields "file", "purpose" and "rights_confirmed".');
  }
  const bytes = await readBodyBytes(request, AI.uploads.maxRequestBytes);
  let form: FormData;
  try {
    form = await new Request(request.url, { method: 'POST', headers: { 'content-type': request.headers.get('content-type')! }, body: bytes }).formData();
  } catch {
    throw new ApiError('invalid_request', 'The request body could not be read as multipart/form-data.');
  }
  return c.json(await createUpload(c.env, backgroundFor(c), c.var.user, form, Date.now()));
});

function assetJson(c: Context<AppEnv>, row: AiAssetRow): Record<string, unknown> {
  let meta: Record<string, unknown> = {};
  try {
    meta = JSON.parse(row.meta) as Record<string, unknown>;
  } catch {
    // An unreadable meta column shows as {}.
  }
  // The display copy the dashboard's cards show (src/ai/storage.ts previewUrlOf): only on a cover or QR code stored with one.
  const previewUrl = previewUrlOf(c.env, row);
  return {
    id: row.id,
    kind: row.kind,
    url: SERVED_KINDS.includes(row.kind) ? aiAssetUrl(c.env, row.id, row.mime) : null,
    ...(previewUrl ? { preview_url: previewUrl } : {}),
    mime: row.mime,
    width: row.width,
    height: row.height,
    bytes: row.bytes,
    parent_id: row.parent_id,
    tool: typeof meta.tool === 'string' ? meta.tool : null,
    // The tool page's reference of the paid request that made it (takeRequestRef); null for every other image.
    request_ref: typeof meta.request_ref === 'string' ? meta.request_ref : null,
    credits_used: row.credits_used,
    charged_to: row.charged_to,
    created_at: iso(row.created_at),
    expires_at: row.expires_at === null ? null : iso(row.expires_at),
  };
}

/**
 * The account's images, newest first. Signed in only (requireSession), and only the caller's own rows (owner_id in
 * listAccountAssets). RL_AI_LIST per account: the dashboard's Recent AI images and the tool pages' lookups for the image
 * of a paid request (findMadeImage, which takes a 429 like any failed look and looks again on its schedule).
 * `running`: the account's running tool-page requests (src/ai/runs.ts, as GET /api/me ai_running), read in the same
 * batch as the images, so one state: a run row is released only after its charge batch committed, so a reference that
 * is neither running nor listed belongs to a request that ended without a paid image among these.
 */
aiDashboardRouter.get('/assets', requireSession, async (c) => {
  await enforceRateLimit(c.env, 'RL_AI_LIST', c.var.user.id);
  const limit = Number(c.req.query('limit') ?? '50');
  const now = Date.now();
  const userId = c.var.user.id;
  const [running, listed] = await c.env.DB.batch<Record<string, unknown>>([
    runningStatement(c.env.DB, userId, now),
    accountAssetsStatement(c.env.DB, userId, now, Number.isFinite(limit) ? limit : 50),
  ]);
  return c.json({
    assets: ((listed?.results ?? []) as unknown as AiAssetRow[]).map((row) => assetJson(c, row)),
    running: runningFromRows(userId, (running?.results ?? []) as unknown as { bucket: string; expires_at: number }[], now),
  });
});

aiDashboardRouter.delete('/assets/:id', requireSameOrigin, requireSession, async (c) => {
  const id = c.req.param('id');
  const row = isAssetId(id) ? await first<AiAssetRow>(c.env.DB, 'SELECT * FROM ai_assets WHERE id = ?1 AND owner_id = ?2', id, c.var.user.id) : null;
  // A QR code's SVG goes with its PNG; it is not deleted on its own.
  if (!row || row.kind === 'qr_svg') throw new ApiError('not_found', 'Image not found.');
  // A bulk cover's item keeps the charge this delete would erase the record of (src/ai/batches.ts).
  await settleBeforeDelete(c.env, backgroundFor(c), row, Date.now());
  await deleteAsset(c.env, row);
  return c.body(null, 204);
});

aiApiRouter.use('*', async (c, next) => {
  await enforceRateLimit(c.env, 'RL_IP', clientIp(c.req.raw));
  await next();
});

aiApiRouter.post('/covers', requireApiKey, async (c) => {
  await accountBurst(c);
  const body = await readBody(c);
  return c.json(await createCover(c.env, backgroundFor(c), c.var.user, body, Date.now()));
});

aiApiRouter.post('/qr', requireApiKey, async (c) => {
  await accountBurst(c);
  const body = await readBody(c);
  return c.json(await createQr(c.env, backgroundFor(c), c.var.user, body, Date.now()));
});

/* ------------------------------------------------------------------ */
/* Tool 2: presets and bulk covers, on both surfaces                   */
/* ------------------------------------------------------------------ */

type Guard = MiddlewareHandler<AppEnv>;

/** Runs `first`, then `second`, then the route. */
const both =
  (first: Guard, second: Guard): Guard =>
  async (c, next) => {
    await first(c, async () => {
      await second(c, next);
    });
  };

/**
 * Registers the preset and bulk routes on one surface: `read` guards every route, `write` the changing ones. `surface`:
 * 'page', the session routes, where the batch start is the bulk page's (startPageBatch) and GET /batches takes
 * ?request_ref=; 'api', the /v1 routes, as they were.
 */
function registerTool2(router: Hono<AppEnv>, prefix: string, read: Guard, write: Guard, surface: 'page' | 'api'): void {
  router.get('/presets', read, async (c) => c.json({ presets: (await listPresets(c.env.DB, c.var.user.id)).map(presetJson) }));

  router.post('/presets', write, async (c) => {
    const body = await readBody(c);
    return c.json(presetJson(await createPreset(c.env, c.var.user.id, body, Date.now())), 201);
  });

  router.get('/presets/:id', read, async (c) => {
    const preset = await getPreset(c.env.DB, c.var.user.id, (c.req.param('id') ?? ''));
    if (!preset) throw presetNotFound('id');
    return c.json(presetJson(preset));
  });

  router.patch('/presets/:id', write, async (c) => {
    const body = await readBody(c);
    return c.json(presetJson(await updatePreset(c.env, c.var.user.id, (c.req.param('id') ?? ''), body, Date.now())));
  });

  router.delete('/presets/:id', write, async (c) => {
    if (!(await deletePreset(c.env, c.var.user.id, (c.req.param('id') ?? '')))) throw presetNotFound('id');
    return c.body(null, 204);
  });

  const batchBody = async (c: Context<AppEnv>, batch: AiBatchRow, withItems: boolean): Promise<Record<string, unknown>> =>
    aiBatchJson(c.env, prefix, batch, await batchCountsOf(c.env.DB, batch.id), withItems ? await listAiBatchItems(c.env.DB, batch.id) : null);
  const findBatch = async (c: Context<AppEnv>): Promise<AiBatchRow> => {
    const batch = await getAiBatch(c.env.DB, c.var.user.id, (c.req.param('id') ?? ''));
    if (!batch) throw new ApiError('not_found', 'No bulk cover job with this id on your account.');
    return batch;
  };

  router.post('/batches', write, async (c) => {
    await accountBurst(c);
    const body = await readJsonObject(c.req.raw, AI.maxBatchRequestBytes);
    if (surface === 'api') {
      const batch = await createAiBatch(c.env, backgroundFor(c), c.var.user, body, Date.now());
      return c.json(await batchBody(c, batch, true), 202);
    }
    const requestRef = takeRequestRef(body);
    const started = await startPageBatch(c.env, backgroundFor(c), c.var.user, body, Date.now(), requestRef);
    const json = await batchBody(c, started.batch, true);
    // A repeated start: the job it found, with nothing created or charged for this request.
    if (started.replayedBy !== null) return c.json({ ...json, replayed_by: started.replayedBy }, 200);
    return c.json(json, 202);
  });

  router.get('/batches', read, async (c) => {
    const ref = surface === 'page' ? c.req.query('request_ref') : undefined;
    if (ref !== undefined) {
      if (!REQUEST_REF.test(ref)) throw badRequestRef();
      const look = await lookPageBatch(c.env, c.var.user.id, ref, Date.now());
      const batches = look.batch ? [aiBatchJson(c.env, prefix, look.batch, await batchCountsOf(c.env.DB, look.batch.id), null)] : [];
      return c.json({ batches, running: look.running, matched: look.matched });
    }
    const raw = c.req.query('limit');
    const limit = raw === undefined ? AI.batchListDefaultLimit : Number(raw);
    if (!Number.isInteger(limit) || limit < 1 || limit > AI.batchListMaxLimit) {
      throw new ApiError('invalid_request', `"limit" must be a whole number from 1 to ${AI.batchListMaxLimit}.`, { details: { field: 'limit' } });
    }
    const page = await listAiBatches(c.env.DB, c.var.user.id, limit);
    return c.json({ batches: page.map(({ batch, counts }) => aiBatchJson(c.env, prefix, batch, counts, null)) });
  });

  router.get('/batches/:id', read, async (c) => c.json(await batchBody(c, await findBatch(c), true)));

  router.get('/batches/:id/zip', read, async (c) => aiBatchZipResponse(c.env, await findBatch(c), Date.now()));

  router.post('/batches/:id/resume', write, async (c) => {
    const batch = await resumeAiBatch(c.env, backgroundFor(c), c.var.user, (await findBatch(c)).id, Date.now());
    return c.json(await batchBody(c, batch, false), 202);
  });

  router.post('/batches/:id/cancel', write, async (c) => {
    const batch = await cancelAiBatch(c.env, c.var.user, (await findBatch(c)).id, Date.now());
    return c.json(await batchBody(c, batch, false));
  });
}

registerTool2(aiDashboardRouter, '/api/ai/batches', requireSession, both(requireSameOrigin, requireSession), 'page');
registerTool2(aiApiRouter, '/v1/ai/batches', requireApiKey, requireApiKey, 'api');

/** Signed cover URLs: public, the signature is the authentication (src/ai/signed-cover.ts; while AI is off, stored and paid covers only). */
aiApiRouter.get('/cover/*', async (c) => serveSignedCover(c.env, backgroundFor(c), c.req.raw, Date.now()));
