/**
 * The Worker: one Hono app for every dynamic path, plus the hourly cron (the daily cleanup among it).
 *
 * Static pages never reach this code: wrangler.toml lists the dynamic prefixes
 * in run_worker_first and everything else is answered from static assets.
 *
 *   /webhooks/paddle        Paddle Billing notifications (raw body, own signature check)
 *   /api/webhooks/whop      Whop billing notifications (raw body, Standard Webhooks signature check;
 *                           mounted before every other /api router: no session, Origin or content-type rule)
 *   /healthz                liveness
 *   /auth/*                 magic-link sign-in, sign-out, and GET /auth/session (signed in or not, for the static pages' header)
 *   /playground/card.png    share card builder playground (and /playground/from-check/..., link cards)
 *   /v/{id}, /v/{id}.json   certificate verification pages (public; BATCH_ENABLED)
 *   /v1/og/...              signed card URLs (public)
 *   /v1/chart/...           signed chart image URLs (public; CHARTS_ENABLED, routes/charts.ts)
 *   /v1/charts              chart images through the API (API key; CHARTS_ENABLED)
 *   /v1/pdf, /v1/pdf/...    PDF documents: API key, and signed PDF links (public)
 *   /v1/link/...            signed link-card URLs (public; LINK_CARDS_ENABLED)
 *   /v1/certificates/...    revoking certificate records (API key)
 *   /v1/batches/...         bulk documents (API key; BATCH_ENABLED and PDFs, routes/batches.ts)
 *   /v1/pdf-tools/{op}      the PDF toolkit, no browser (API key; PDF_TOOLKIT_ENABLED, routes/pdf-toolkit.ts)
 *   /v1/ai/...              AI covers and QR codes (API key; AI_ENABLED, routes/ai.ts)
 *   /v1/*                   API-key endpoints
 *   /i/...                  stored images and PDFs (/i/ai/{id}.{ext}: AI images, src/ai/storage.ts)
 *   /api/tools/*            free tools (public, no session): the OG checker, the PDF tools, the chart maker (/api/tools/chart; CHARTS_ENABLED),
 *                           the free AI previews and abuse reports (/api/tools/ai/...; AI_ENABLED)
 *   /api/ai/...             the website's AI covers, QR codes and uploads (session cookie; AI_ENABLED)
 *   /api/office/convert     the website's office files to PDF (session cookie; OFFICE_ENABLED, routes/office.ts)
 *   /api/certificates/...   the dashboard's certificate records (session cookie)
 *   /api/batches/...        the dashboard's bulk documents (session cookie)
 *   /api/*                  dashboard API (session cookie)
 *
 * scheduled() runs every hour (wrangler.toml "17 * * * *"): the PDF budget alarm on every run, and on the
 * run of DAILY_JOBS_UTC_HOUR (03:17 UTC, by the run's scheduledTime) the daily jobs: the cleanup and the
 * retry of Whop period-end cancels that failed at an upgrade (src/billing/whop.ts runWhopPendingCancels).
 *
 * queue() consumes the bulk-documents queue (BATCH_QUEUE): one PDF per batch row, rendered and
 * charged like POST /v1/pdf, and one AI cover per bulk cover item (src/batch/consumer.ts,
 * src/ai/batches.ts).
 */
import { Hono } from 'hono';
import { consumeBatchMessages } from './batch/consumer';
import { batchPdfJob, batchRenderResult } from './batch/render';
import type { BatchRender } from './batch/types';
import { runWhopPendingCancels } from './billing/whop';
import { BATCH, DAILY_JOBS_UTC_HOUR, LINK_CARDS, WORKER_PATHS } from './config';
import { runCleanup } from './lib/cleanup';
import { ApiError, errorResponse } from './lib/errors';
import { runPdfBudgetAlarm } from './pdf/alarm';
import { getPdf } from './pdf/service';
import { aiApiRouter, aiDashboardRouter, aiToolRouter } from './routes/ai';
import { apiRouter } from './routes/api';
import { authRouter } from './routes/auth';
import { batchesApiRouter, batchesDashboardRouter } from './routes/batches';
import { chartToolRouter, chartUrlRouter, chartsApiRouter } from './routes/charts';
import { dashboardRouter } from './routes/dashboard';
import { imagesRouter } from './routes/images';
import { createLinkRouter } from './routes/link';
import { officeRouter } from './routes/office';
import { ogRouter } from './routes/og';
import { pdfRouter } from './routes/pdf';
import { pdfToolkitRouter } from './routes/pdf-toolkit';
import { playgroundRouter } from './routes/playground';
import { studioRouter } from './routes/studio';
import { toolsRouter } from './routes/tools';
import { toolsPdfRouter } from './routes/tools-pdf';
import { certificatesApiRouter, certificatesDashboardRouter, verifyRouter } from './routes/verify';
import { paddleWebhookRouter } from './routes/webhooks/paddle';
import { whopWebhookRouter } from './routes/webhooks/whop';
import type { AiBatchQueueMessage, AppEnv, BatchQueueMessage, Env } from './types';

/** The Durable Object class whose container converts office files to PDF (wrangler.toml [env.staging.exports], [env.production.exports]). */
export { OfficeConverter } from './office/container';

/** The router. Requests enter through the default export below, which the tests call too. */
export const app = new Hono<AppEnv>();

// Request id and security headers. This middleware reads nothing from the
// request body, so the webhooks below still see the exact bytes Paddle or Whop signed.
app.use('*', async (c, next) => {
  const requestId = crypto.randomUUID();
  c.set('requestId', requestId);
  await next();

  // One mutable copy: cached and R2-backed responses arrive with immutable headers.
  const response = new Response(c.res.body, c.res);
  const { headers } = response;
  headers.set('X-Request-Id', requestId);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  // JSON here is account data or an error: never cached unless a route says otherwise.
  if ((headers.get('content-type') ?? '').startsWith('application/json') && !headers.has('cache-control')) {
    headers.set('Cache-Control', 'no-store');
  }
  c.res = undefined;
  c.res = response;
});

// Mounted first: nothing above or beside them may read the body or demand a session or an Origin.
app.route('/webhooks', paddleWebhookRouter);
// POST /api/webhooks/whop, ahead of every /api router below.
app.route('/api/webhooks', whopWebhookRouter);

app.get('/healthz', (c) => c.json({ ok: true }));
app.route('/auth', authRouter);
app.route('/playground', playgroundRouter);
app.route('/v', verifyRouter);
// Before the API-key routes: signed URLs share the /v1 prefix but carry no key.
app.route('/v1/og', ogRouter);
app.route('/v1/chart', chartUrlRouter);
app.route('/v1/pdf', pdfRouter);
app.route('/v1/link', createLinkRouter(LINK_CARDS));
app.route('/v1/certificates', certificatesApiRouter);
app.route('/v1/batches', batchesApiRouter);
app.route('/v1/pdf-tools', pdfToolkitRouter);
app.route('/v1/charts', chartsApiRouter);
app.route('/v1/ai', aiApiRouter);
app.route('/v1', apiRouter);
app.route('/i', imagesRouter);
app.route('/api/tools', toolsRouter);
app.route('/api/tools', toolsPdfRouter);
app.route('/api/tools', chartToolRouter);
app.route('/api/tools', aiToolRouter);
app.route('/api/ai', aiDashboardRouter);
// The body is a file, not JSON: before the dashboard's /api routers and their same-origin rule (routes/office.ts).
app.route('/api/office', officeRouter);
app.route('/api/certificates', certificatesDashboardRouter);
app.route('/api/batches', batchesDashboardRouter);
app.route('/api', dashboardRouter);
app.route('/api', studioRouter);

app.notFound((c) => {
  const { pathname } = new URL(c.req.url);
  if (WORKER_PATHS.some((prefix) => (prefix.endsWith('/') ? pathname.startsWith(prefix) : pathname === prefix))) {
    return errorResponse(new ApiError('not_found', 'Not found. See the API reference for the available endpoints.'), c.env.APP_URL);
  }
  // Only reachable if routing sends a page request here: let static assets answer with the 404 page.
  return c.env.ASSETS.fetch(c.req.raw);
});

app.onError((error, c) => {
  if (error instanceof ApiError) return errorResponse(error, c.env.APP_URL);
  console.error(`request ${c.get('requestId')} failed:`, error);
  return errorResponse(new ApiError('internal_error', 'Unexpected error. Try again; if it keeps happening, contact support.'), c.env.APP_URL);
});

/**
 * workerd turns a request that declares "Content-Length: 0" (what browsers send for a
 * bodyless POST, and what `wrangler dev` adds to a bodyless DELETE) into an empty body
 * stream. To the app that is simply "no body": the same-origin guard asks for a JSON
 * content type only on requests that carry one.
 */
function withoutEmptyBody(request: Request): Request {
  return request.body !== null && request.headers.get('content-length') === '0' ? new Request(request, { body: null }) : request;
}

/** One batch row, rendered and charged exactly like POST /v1/pdf (source 'batch'). */
const renderBatchRow: BatchRender = async (env, request) => {
  const job = await batchPdfJob(env.DB, request.user, request.batch, request.row, request.data, request.verification);
  const result = await getPdf(env, request.background, { user: request.user, job, source: 'batch', siteId: null }, { now: request.now, withBody: false });
  return batchRenderResult(result);
};

export default {
  fetch: (request: Request, env: Env, ctx: ExecutionContext): Response | Promise<Response> => app.fetch(withoutEmptyBody(request), env, ctx),
  async queue(batch: MessageBatch<BatchQueueMessage | AiBatchQueueMessage>, env: Env, ctx: ExecutionContext): Promise<void> {
    await consumeBatchMessages(batch, env, ctx, { render: renderBatchRow, settings: BATCH });
  },
  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    const now = Date.now();
    // The cron runs every hour; the daily jobs only on the run of DAILY_JOBS_UTC_HOUR (03:17 UTC), never 24 times a day.
    const daily = new Date(controller.scheduledTime).getUTCHours() === DAILY_JOBS_UTC_HOUR;
    if (daily) {
      ctx.waitUntil(
        runCleanup(env, now).then(
          (report) => console.log('cleanup:', JSON.stringify(report)),
          (error: unknown) => console.error('cleanup failed:', error),
        ),
      );
    }
    // Every hour: Browser Run time of the last 24 h against the daily budget; when over, at most one email every
    // PDF.budgetAlarmEveryHours (6) hours, naming the accounts that used the most.
    ctx.waitUntil(
      runPdfBudgetAlarm(env, now).then(
        (report) => console.log('pdf budget:', JSON.stringify(report)),
        (error: unknown) => console.error('pdf budget alarm failed:', error),
      ),
    );
    // Daily: Whop memberships an upgrade replaced whose period-end cancel failed: retried, the owner emailed
    // while any still renews. Nothing at all (no query) without WHOP_API_KEY.
    if (daily) {
      ctx.waitUntil(
        runWhopPendingCancels(env, now).then(
          (report) => {
            if (report) console.log('whop pending cancels:', JSON.stringify(report));
          },
          (error: unknown) => console.error('whop pending cancels failed:', error),
        ),
      );
    }
  },
};
