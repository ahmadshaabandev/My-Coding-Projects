/**
 * AI images (src/ai): covers from an AI background (Tool 1) and scan-safe QR codes on an AI
 * background (Tool 3). AI-SPEC.md section 9. Every path of every router here answers 503
 * not_configured unless AI_ENABLED is "true", before the limits, the account and the body.
 *
 *   POST /api/tools/ai/cover-preview   free cover preview (public, same-origin, Turnstile)  aiToolRouter
 *   POST /api/tools/ai/qr-preview      free QR preview (public, same-origin, Turnstile)
 *   POST /api/tools/ai/report          "Report this QR code" (public, same-origin) -> 202
 *
 *   POST   /api/ai/covers              final cover, 1 credit (session, same-origin)       aiDashboardRouter
 *   POST   /api/ai/qr                  paid QR code, PNG plus SVG, 1 credit (session, same-origin)
 *   POST   /api/ai/uploads             a logo or reference image (session, multipart, own origin)
 *   GET    /api/ai/assets              the account's AI images and uploads (session)
 *   DELETE /api/ai/assets/{id}         deletes one of them (session, same-origin)
 *   GET    /api/ai/presets             brand presets (Tool 2, src/ai/presets.ts); POST one (same-origin)
 *   GET    /api/ai/presets/{id}        one preset; PATCH and DELETE it (same-origin)
 *   POST   /api/ai/batches             a bulk cover job (Tool 2, src/ai/batches.ts; same-origin) -> 202
 *   GET    /api/ai/batches             the account's jobs, newest first (?limit=)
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
 * The images themselves are served by GET /i/ai/{id}.{png|jpg|svg} (src/routes/images.ts).
 * Limits: the free tools use RL_PLAYGROUND per client against bursts (their own counter) and
 * the D1 daily counts of src/ai/limits.ts; the account routes RL_KEY per account or key, the
 * /v1 routes RL_IP as well. Spend: src/ai/budget.ts. Credits: src/ai/service.ts.
 */
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { requireApiKey, requireSameOrigin, requireSession } from '../auth/middleware';
import { AI } from '../config';
import { ApiError } from '../lib/errors';
import { assertFeatureEnabled } from '../lib/features';
import { backgroundFor, iso, readBodyBytes, readJsonObject } from '../lib/http';
import { clientIp, enforceRateLimit } from '../lib/rate-limit';
import type { AppEnv } from '../types';
import { createCover, createCoverPreview, createQr, createQrPreview, createUpload, reportAbuse, type ClientInfo } from '../ai/service';
import {
  aiBatchJson,
  aiBatchZipResponse,
  batchCountsOf,
  cancelAiBatch,
  createAiBatch,
  getAiBatch,
  listAiBatchItems,
  listAiBatches,
  resumeAiBatch,
  type AiBatchRow,
} from '../ai/batches';
import { createPreset, deletePreset, getPreset, listPresets, presetJson, presetNotFound, updatePreset } from '../ai/presets';
import { serveSignedCover } from '../ai/signed-cover';
import { deleteAsset, isAssetId, listAccountAssets, aiAssetUrl, SERVED_KINDS, type AiAssetRow } from '../ai/storage';
import { first } from '../db/client';

export const aiToolRouter = new Hono<AppEnv>();
export const aiDashboardRouter = new Hono<AppEnv>();
export const aiApiRouter = new Hono<AppEnv>();

/** The kill switch: first on every AI path and method, before anything is read or counted. */
const aiEnabledOnly: MiddlewareHandler<AppEnv> = async (c, next) => {
  assertFeatureEnabled(c.env, 'ai');
  await next();
};

// aiToolRouter shares /api/tools with the other free tools: only its own paths are switched.
aiToolRouter.use('/ai', aiEnabledOnly);
aiToolRouter.use('/ai/*', aiEnabledOnly);
aiDashboardRouter.use('*', aiEnabledOnly);
aiApiRouter.use('*', aiEnabledOnly);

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

aiDashboardRouter.post('/covers', requireSameOrigin, requireSession, async (c) => {
  await accountBurst(c);
  const body = await readBody(c);
  return c.json(await createCover(c.env, backgroundFor(c), c.var.user, body, Date.now()));
});

aiDashboardRouter.post('/qr', requireSameOrigin, requireSession, async (c) => {
  await accountBurst(c);
  const body = await readBody(c);
  return c.json(await createQr(c.env, backgroundFor(c), c.var.user, body, Date.now()));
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
  return {
    id: row.id,
    kind: row.kind,
    url: SERVED_KINDS.includes(row.kind) ? aiAssetUrl(c.env, row.id, row.mime) : null,
    mime: row.mime,
    width: row.width,
    height: row.height,
    bytes: row.bytes,
    parent_id: row.parent_id,
    tool: typeof meta.tool === 'string' ? meta.tool : null,
    credits_used: row.credits_used,
    charged_to: row.charged_to,
    created_at: iso(row.created_at),
    expires_at: row.expires_at === null ? null : iso(row.expires_at),
  };
}

aiDashboardRouter.get('/assets', requireSession, async (c) => {
  const limit = Number(c.req.query('limit') ?? '50');
  const rows = await listAccountAssets(c.env.DB, c.var.user.id, Date.now(), Number.isFinite(limit) ? limit : 50);
  return c.json({ assets: rows.map((row) => assetJson(c, row)) });
});

aiDashboardRouter.delete('/assets/:id', requireSameOrigin, requireSession, async (c) => {
  const id = c.req.param('id');
  const row = isAssetId(id) ? await first<AiAssetRow>(c.env.DB, 'SELECT * FROM ai_assets WHERE id = ?1 AND owner_id = ?2', id, c.var.user.id) : null;
  // A QR code's SVG goes with its PNG; it is not deleted on its own.
  if (!row || row.kind === 'qr_svg') throw new ApiError('not_found', 'Image not found.');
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

/** Registers the preset and bulk routes on one surface: `read` guards every route, `write` the changing ones. */
function registerTool2(router: Hono<AppEnv>, prefix: string, read: Guard, write: Guard): void {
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
    const batch = await createAiBatch(c.env, c.var.user, body, Date.now());
    return c.json(await batchBody(c, batch, true), 202);
  });

  router.get('/batches', read, async (c) => {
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
    const batch = await resumeAiBatch(c.env, c.var.user, (await findBatch(c)).id, Date.now());
    return c.json(await batchBody(c, batch, false), 202);
  });

  router.post('/batches/:id/cancel', write, async (c) => {
    const batch = await cancelAiBatch(c.env, c.var.user, (await findBatch(c)).id, Date.now());
    return c.json(await batchBody(c, batch, false));
  });
}

registerTool2(aiDashboardRouter, '/api/ai/batches', requireSession, both(requireSameOrigin, requireSession));
registerTool2(aiApiRouter, '/v1/ai/batches', requireApiKey, requireApiKey);

/** Signed cover URLs: public, the signature is the authentication (src/ai/signed-cover.ts). */
aiApiRouter.get('/cover/*', async (c) => serveSignedCover(c.env, backgroundFor(c), c.req.raw, Date.now()));
