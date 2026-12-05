/**
 * Dashboard API under /api: account, API keys, sites, the signed-URL builder,
 * billing, the contact form and the public site configuration. The template
 * studio (templates, preview, fonts) lives in ./studio.ts on the same prefix.
 *
 * Auth is the session cookie. Every write requires a same-origin JSON request
 * (requireSameOrigin), which is the CSRF defence. Guards are attached per
 * route so an unknown /api path is a plain 404.
 *
 * Billing goes through the provider BILLING_PROVIDER selects for new checkouts
 * (Paddle's overlay in the browser, or a Whop checkout this API creates), while
 * an account's existing subscription is always served by the provider its stored
 * id belongs to (mem_ / user_ are Whop, sub_ / ctm_ are Paddle), so subscribers
 * of the other provider keep working after a switch.
 */
import { Hono, type Context } from 'hono';
import { createApiKey, listApiKeys, revokeApiKey, type ApiKeySummary } from '../auth/api-keys';
import { requireSameOrigin, requireSession, requireSessionAllowSuspended } from '../auth/middleware';
import { billingProvider, billingProviderOf, type BillingProvider } from '../billing/entitlements';
import { checkoutOpen } from '../billing/offers';
import { changeSubscriptionPlan, createPortalSession, paddleClientConfig, upgradeAddsImages, type PaidPlanId } from '../billing/paddle';
import { PLANS, PLAN_ORDER, TOPUP, getPlan } from '../billing/plans';
import {
  WHOP_CHECKOUT_FAILED,
  WHOP_ITEMS,
  WHOP_PAYMENT_NOTE_PREFIX,
  createWhopCheckoutConfiguration,
  parsePaymentNote,
  replaceOpenPlanCheckout,
  retrieveWhopMembership,
  signWhopCheckoutMetadata,
  subscriptionInForce,
  whopCheckoutConfig,
  whopCheckoutUrl,
  whopOrdersUrl,
} from '../billing/whop';
import { BATCH, FORMATS, FORMAT_TO_EXTENSION, LIMITS, PDF, SIZES } from '../config';
import { all, first, normalizeEmail, run } from '../db/client';
import { randomId } from '../lib/crypto';
import { contactFormEmail, sendEmail } from '../lib/email';
import { ApiError } from '../lib/errors';
import { assertFeatureEnabled, featureEnabled } from '../lib/features';
import { cleanName, codePointLength, iso, isoOrNull, readJsonObject, usageJson } from '../lib/http';
import { assertTemplateSize, imageUrl, parseFormat, parseSize, resolveTemplate, templateNotFound, templateOptions, validateData } from '../lib/images';
import { OPEN_RESERVED_PARAMS, buildOpenFieldsUrl, templateFields } from '../lib/open-fields';
import { getPdfUsage, getUsage, listRecentRenders } from '../lib/quota';
import { clientIp, enforceRateLimit } from '../lib/rate-limit';
import { SIG_PARAM, SIZE_PARAM, buildSignedUrl, canonicalString, deriveSiteSecret, type OgExtension } from '../lib/signed-url';
import { runningAiRequests } from '../ai/runs';
import { aiConfig } from '../ai/service';
import { aiAssetUrl, hasAiImages } from '../ai/storage';
import { pdfEnabled } from '../pdf/render';
import type { AppEnv, Env, SiteRow, TopupRow, UserRow } from '../types';

const MAX_CONTACT_MESSAGE_CHARS = 4000;
const RECENT_RENDERS = 50;
/** Top-up purchases GET /api/me lists, newest first: far more than an account buys. */
const RECENT_PURCHASES = 100;
const ACTIVE_SUBSCRIPTION_STATUSES: readonly string[] = ['active', 'trialing', 'past_due'];
const PAID_PLANS: readonly PaidPlanId[] = ['starter', 'pro'];

export const dashboardRouter = new Hono<AppEnv>();

const notFound = (what: string): ApiError => new ApiError('not_found', `${what} not found.`);

/* ------------------------------------------------------------------ */
/* Public                                                              */
/* ------------------------------------------------------------------ */

const fontLimits = (plan: { fonts: { maxFiles: number; maxBytesPerFile: number } }): { max_files: number; max_bytes_per_file: number } => ({
  max_files: plan.fonts.maxFiles,
  max_bytes_per_file: plan.fonts.maxBytesPerFile,
});

dashboardRouter.get('/config', (c) => {
  // Each is null unless this deployment sells through that provider and its checkout is open.
  const paddle = paddleClientConfig(c.env);
  const whop = whopCheckoutConfig(c.env);
  c.header('Cache-Control', 'public, max-age=300');
  return c.json({
    app_url: c.env.APP_URL,
    support_email: c.env.SUPPORT_EMAIL,
    environment: c.env.ENVIRONMENT,
    paddle: paddle ? { environment: paddle.environment, client_token: paddle.clientToken, prices: paddle.prices } : null,
    // Who sells here (BILLING_PROVIDER) and whether checkout is open now (src/billing/offers.ts).
    billing: { provider: billingProvider(c.env), checkout_open: checkoutOpen(c.env) },
    // The browser gets neither the API key nor the plan ids: POST /api/billing/checkout creates
    // every Whop checkout on the server, and the page only opens the link it answers.
    whop: whop ? { environment: whop.environment } : null,
    plans: PLAN_ORDER.map((id) => {
      const plan = PLANS[id];
      return {
        id: plan.id,
        name: plan.name,
        price_usd: plan.priceUsd,
        monthly_images: plan.monthlyImages,
        cache_days: plan.cacheDays,
        watermark: plan.watermark,
        fonts: fontLimits(plan),
        top_ups: plan.topUps,
      };
    }),
    topup: { price_usd: TOPUP.priceUsd, images: TOPUP.images, valid_days: TOPUP.validDays },
    sizes: Object.values(SIZES).map(({ id, width, height }) => ({ id, width, height })),
    formats: FORMATS,
    turnstile_site_key: c.env.TURNSTILE_SITE_KEY || null,
    // PDF_ENABLED is "true" and the Browser Run binding exists (src/pdf/render.ts).
    pdf_enabled: pdfEnabled(c.env),
    batch: batchConfig(c.env),
    // AI images (src/ai/service.ts aiConfig): only { enabled: false } while AI_ENABLED is off.
    ai: aiConfig(c.env, featureEnabled(c.env, 'ai')),
  });
});

/**
 * The Bulk tab's limits (site/public/assets/js/dashboard/bulk.js reads these names). Only
 * `enabled: false` while a batch could not start: BATCH_ENABLED off, PDFs off, or no queue.
 */
function batchConfig(env: Env): Record<string, unknown> {
  if (!(featureEnabled(env, 'batch') && pdfEnabled(env) && env.BATCH_QUEUE !== undefined)) return { enabled: false };
  return {
    enabled: true,
    max_rows: { ...BATCH.maxRows },
    max_active: BATCH.maxActivePerAccount,
    max_request_bytes: BATCH.maxRequestBodyBytes,
    max_value_chars: PDF.maxDataValueChars,
    max_columns: BATCH.maxCsvColumns,
    units_per_document: PDF.baseUnits,
    base_pages: PDF.basePages,
    pdf_formats: [...PDF.formats],
  };
}

dashboardRouter.post('/contact', requireSameOrigin, async (c) => {
  await enforceRateLimit(c.env, 'RL_AUTH', `contact:${clientIp(c.req.raw)}`);
  const body = await readJsonObject(c.req.raw);
  // Honeypot: a field no human sees. Bots that fill it get a success and nothing is sent.
  if (typeof body.website === 'string' && body.website.trim() !== '') return c.json({ ok: true });

  const email = normalizeEmail(body.email);
  if (!email) throw new ApiError('invalid_request', 'Enter a valid email address so we can reply.');
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (message === '') throw new ApiError('invalid_request', 'Write a message.');
  if (codePointLength(message) > MAX_CONTACT_MESSAGE_CHARS) {
    throw new ApiError('invalid_request', `A message can be at most ${MAX_CONTACT_MESSAGE_CHARS} characters.`);
  }

  const sent = await sendEmail(c.env, { to: c.env.SUPPORT_EMAIL, replyTo: email, ...contactFormEmail({ fromEmail: email, message }) });
  if (!sent.ok) {
    const advice = `The message could not be sent. Please email ${c.env.SUPPORT_EMAIL} instead.`;
    throw new ApiError(sent.error === 'not_configured' ? 'not_configured' : 'internal_error', advice);
  }
  return c.json({ ok: true });
});

/* ------------------------------------------------------------------ */
/* Account                                                             */
/* ------------------------------------------------------------------ */

type PurchaseRow = Pick<TopupRow, 'id' | 'paddle_transaction_id' | 'images' | 'remaining' | 'created_at' | 'expires_at' | 'refunded_at'> & {
  payment_note: string | null;
};

/**
 * The account's top-up purchases for the dashboard's "Top-up purchases" list, newest first (at most RECENT_PURCHASES):
 * when, how many images, what is left, and the provider's payment reference (a Whop payment pay_... or a Paddle
 * transaction txn_..., told by its prefix). Nothing about the card: the provider keeps that. The amount is the
 * total Whop reported for the payment when it was credited (the ltc:whop_payment note, src/billing/whop.ts), and
 * null where none is held: every Paddle top-up, and a Whop one whose note the 90-day cleanup has deleted.
 * status: 'refunded' (refunded or lost to a dispute), else 'used_up' (no image left), else 'expired', else 'active'.
 */
async function topupPurchases(db: D1Database, userId: string, now: number): Promise<Array<Record<string, unknown>>> {
  const rows = await all<PurchaseRow>(
    db,
    `SELECT t.id, t.paddle_transaction_id, t.images, t.remaining, t.created_at, t.expires_at, t.refunded_at, n.result AS payment_note
     FROM topups t LEFT JOIN webhook_events n ON n.event_id = ?2 || t.paddle_transaction_id
     WHERE t.user_id = ?1 ORDER BY t.created_at DESC, t.id DESC LIMIT ?3`,
    userId,
    WHOP_PAYMENT_NOTE_PREFIX,
    RECENT_PURCHASES,
  );
  return rows.map((row) => {
    const provider = billingProviderOf(row.paddle_transaction_id);
    const noted = provider === 'whop' ? parsePaymentNote(row.payment_note) : null;
    return {
      id: row.id,
      item: 'topup',
      images: row.images,
      remaining: row.remaining,
      created_at: iso(row.created_at),
      expires_at: iso(row.expires_at),
      refunded_at: isoOrNull(row.refunded_at),
      status: row.refunded_at !== null ? 'refunded' : row.remaining <= 0 ? 'used_up' : row.expires_at <= now ? 'expired' : 'active',
      provider,
      payment_ref: row.paddle_transaction_id,
      amount: noted ? { value: noted.amount, currency: noted.currency } : null,
    };
  });
}

dashboardRouter.get('/me', requireSessionAllowSuspended, async (c) => {
  const user = c.var.user;
  const now = Date.now();
  const plan = getPlan(user.plan);
  // The provider of the account's billing, told by the prefix of the subscription it holds,
  // else of its billing customer (a top-up buyer); null before any purchase.
  const provider = billingProviderOf(user.paddle_subscription_id) ?? billingProviderOf(user.paddle_customer_id);
  const topups = await all<Pick<TopupRow, 'id' | 'images' | 'remaining' | 'created_at' | 'expires_at'>>(
    c.env.DB,
    `SELECT id, images, remaining, created_at, expires_at FROM topups
     WHERE user_id = ?1 AND refunded_at IS NULL AND remaining > 0 AND expires_at > ?2 ORDER BY expires_at, id`,
    user.id,
    now,
  );
  return c.json({
    user: {
      id: user.id,
      email: user.email,
      plan: user.plan,
      created_at: iso(user.created_at),
      suspended: user.suspended_at !== null,
      subscription:
        user.subscription_status === null
          ? null
          : { status: user.subscription_status, period_end: isoOrNull(user.period_end), cancel_at: isoOrNull(user.cancel_at), provider },
      has_billing: user.paddle_customer_id !== null,
      billing_provider: provider,
    },
    // usage.pdf: PDFs charged this period and the images they counted as. They are already counted
    // in usage.used, or in a top-up when the block did not fit in the allowance (src/lib/quota.ts).
    usage: { ...usageJson(await getUsage(c.env.DB, user, now)), pdf: await getPdfUsage(c.env.DB, user, now) },
    // The top-ups that can still be used, in the order they are used; created_at is the day it was bought.
    topups: topups.map((topup) => ({ ...topup, created_at: iso(topup.created_at), expires_at: iso(topup.expires_at) })),
    // Every top-up bought, newest first, used or not: the dashboard's "Top-up purchases" (topupPurchases).
    purchases: await topupPurchases(c.env.DB, user.id, now),
    limits: {
      fonts: fontLimits(plan),
      templates: LIMITS.maxTemplatesPerUser,
      sites: LIMITS.maxSitesPerUser,
      api_keys: LIMITS.maxApiKeysPerUser,
    },
    // While AI_ENABLED is on: the account's running tool-page requests (aiRunning). Only while it is off: true when the
    // account has AI images, which the AI images tab then shows read-only.
    ...(featureEnabled(c.env, 'ai') ? await aiRunning(c.env.DB, user.id, now) : { ai_read_only: await hasAiImages(c.env.DB, user.id, now) }),
  });
});

/**
 * GET /api/me's ai_running: the account's running paid requests from the cover and QR tool pages (src/ai/runs.ts),
 * newest first, at most one per tool, [] with none. A tool page that opens while one of its tool runs takes it over
 * and looks for its image. A failed read leaves the field out (the page then behaves as without it; the 409 of the
 * paid routes still refuses a second request).
 */
async function aiRunning(db: D1Database, userId: string, now: number): Promise<{ ai_running?: unknown[] }> {
  try {
    return { ai_running: await runningAiRequests(db, userId, now) };
  } catch (error) {
    console.error('GET /api/me: the running AI requests could not be read; ai_running is left out:', error);
    return {};
  }
}

dashboardRouter.get('/renders', requireSession, async (c) => {
  const user = c.var.user;
  const renders = await listRecentRenders(c.env.DB, user.id, RECENT_RENDERS);
  return c.json({
    renders: renders.map((render) => ({
      id: render.cache_key,
      // An AI image's ledger row names its asset (src/ai/service.ts): it is served from /i/ai/.
      url: render.r2_key.startsWith('ai/') ? aiAssetUrl(c.env, render.cache_key, 'image/png') : imageUrl(c.env, user.id, render.cache_key, render.format),
      template: render.template,
      source: render.source,
      width: render.width,
      height: render.height,
      format: render.format,
      bytes: render.bytes,
      charged_to: render.charged_to,
      created_at: iso(render.created_at),
      expires_at: iso(render.expires_at),
    })),
  });
});

/* ------------------------------------------------------------------ */
/* API keys                                                            */
/* ------------------------------------------------------------------ */

const keyJson = (key: ApiKeySummary): Record<string, unknown> => ({
  id: key.id,
  name: key.name,
  prefix: key.prefix,
  created_at: iso(key.created_at),
  last_used_at: isoOrNull(key.last_used_at),
});

dashboardRouter.get('/keys', requireSession, async (c) => {
  return c.json({ keys: (await listApiKeys(c.env.DB, c.var.user.id)).map(keyJson) });
});

dashboardRouter.post('/keys', requireSameOrigin, requireSession, async (c) => {
  const body = await readJsonObject(c.req.raw);
  const name = cleanName(body.name, 'API key');
  const { row, secret } = await createApiKey(c.env.DB, c.var.user.id, name, Date.now());
  return c.json({ key: keyJson(row), secret }, 201);
});

dashboardRouter.delete('/keys/:id', requireSameOrigin, requireSession, async (c) => {
  if (!(await revokeApiKey(c.env.DB, c.var.user.id, c.req.param('id'), Date.now()))) throw notFound('API key');
  return c.json({ ok: true });
});

/* ------------------------------------------------------------------ */
/* Sites and signed URLs                                               */
/* ------------------------------------------------------------------ */

const siteJson = (site: SiteRow): Record<string, unknown> => ({
  id: site.id,
  name: site.name,
  created_at: iso(site.created_at),
  secret_version: site.secret_version,
});

/** The caller's site; someone else's id is "not found" exactly like a missing one. */
async function ownSite(c: Context<AppEnv>, siteId: unknown): Promise<SiteRow> {
  const site =
    typeof siteId === 'string'
      ? await first<SiteRow>(c.env.DB, 'SELECT * FROM sites WHERE id = ?1 AND user_id = ?2 AND deleted_at IS NULL', siteId, c.var.user.id)
      : null;
  if (!site) throw notFound('Site');
  return site;
}

const siteSecret = (env: Env, site: SiteRow): Promise<string> => deriveSiteSecret(env.SIGNING_MASTER_SECRET, site.id, site.secret_version);

dashboardRouter.get('/sites', requireSession, async (c) => {
  const sites = await all<SiteRow>(
    c.env.DB,
    'SELECT * FROM sites WHERE user_id = ?1 AND deleted_at IS NULL ORDER BY created_at DESC, id',
    c.var.user.id,
  );
  return c.json({ sites: sites.map(siteJson) });
});

dashboardRouter.post('/sites', requireSameOrigin, requireSession, async (c) => {
  const body = await readJsonObject(c.req.raw);
  const site: SiteRow = {
    id: randomId('s'),
    user_id: c.var.user.id,
    name: cleanName(body.name, 'site'),
    secret_version: 1,
    created_at: Date.now(),
    deleted_at: null,
  };
  // Derive first: without a signing master secret no site may be created at all.
  const secret = await siteSecret(c.env, site);
  // The cap is checked inside the INSERT so concurrent requests cannot overshoot it.
  const inserted = await run(
    c.env.DB,
    `INSERT INTO sites (id, user_id, name, secret_version, created_at)
     SELECT ?1, ?2, ?3, ?4, ?5
     WHERE (SELECT COUNT(*) FROM sites WHERE user_id = ?2 AND deleted_at IS NULL) < ?6`,
    site.id,
    site.user_id,
    site.name,
    site.secret_version,
    site.created_at,
    LIMITS.maxSitesPerUser,
  );
  if (inserted !== 1) {
    throw new ApiError('conflict', `You can have at most ${LIMITS.maxSitesPerUser} sites. Delete one to create another.`);
  }
  return c.json({ site: siteJson(site), secret }, 201);
});

dashboardRouter.get('/sites/:id/secret', requireSession, async (c) => {
  return c.json({ secret: await siteSecret(c.env, await ownSite(c, c.req.param('id'))) });
});

dashboardRouter.post('/sites/:id/rotate', requireSameOrigin, requireSession, async (c) => {
  const site = await first<SiteRow>(
    c.env.DB,
    'UPDATE sites SET secret_version = secret_version + 1 WHERE id = ?1 AND user_id = ?2 AND deleted_at IS NULL RETURNING *',
    c.req.param('id'),
    c.var.user.id,
  );
  if (!site) throw notFound('Site');
  return c.json({ site: siteJson(site), secret: await siteSecret(c.env, site) });
});

dashboardRouter.delete('/sites/:id', requireSameOrigin, requireSession, async (c) => {
  const changed = await run(
    c.env.DB,
    'UPDATE sites SET deleted_at = ?1 WHERE id = ?2 AND user_id = ?3 AND deleted_at IS NULL',
    Date.now(),
    c.req.param('id'),
    c.var.user.id,
  );
  if (changed !== 1) throw notFound('Site');
  return c.json({ ok: true });
});

const escapeAttribute = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function metaTags(url: string, width: number, height: number): string {
  const content = escapeAttribute(url);
  return [
    `<meta property="og:image" content="${content}">`,
    `<meta property="og:image:width" content="${width}">`,
    `<meta property="og:image:height" content="${height}">`,
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:image" content="${content}">`,
  ].join('\n');
}

dashboardRouter.post('/sign', requireSameOrigin, requireSession, async (c) => {
  const body = await readJsonObject(c.req.raw);
  const site = await ownSite(c, body.site_id);
  // Open fields while they are off: 503, before the template (the email starters are unknown then too).
  if (body.open !== undefined) assertFeatureEnabled(c.env, 'emailfields');
  const template = await resolveTemplate(c.env.DB, c.var.user.id, body.template, templateOptions(c.env));
  if (!template) throw templateNotFound();
  const format = parseFormat(body.format);
  const size = parseSize(body.size);
  // No URL is signed for a size the starter is not laid out for: it would only ever answer 400.
  assertTemplateSize(template, size, templateOptions(c.env));
  // "open" is reserved whatever EMAIL_FIELDS_ENABLED says: with open fields on, a signed URL reads
  // it as the list of open fields, so a URL signed now with "open" as data would change meaning
  // (or stop verifying) the day the switch is turned on (security review SEC-6).
  const data = validateData(body.data, OPEN_RESERVED_PARAMS);

  const ext = FORMAT_TO_EXTENSION[format] as OgExtension;
  const params = size.id === 'og' ? data : { ...data, [SIZE_PARAM]: size.id };
  if (body.open !== undefined) {
    assertFeatureEnabled(c.env, 'emailfields');
    if (!Array.isArray(body.open) || !body.open.every((field): field is string => typeof field === 'string')) {
      throw new ApiError('invalid_request', '"open" must be a list of field names, for example ["name"].');
    }
    // Signed without the open fields, which are appended empty: the email platform's merge tag goes after "=".
    const { url, canonical } = await buildOpenFieldsUrl({
      baseUrl: c.env.APP_URL,
      siteId: site.id,
      template: template.label,
      ext,
      params,
      secret: await siteSecret(c.env, site),
      open: body.open,
      templateFields: templateFields(template),
    });
    return c.json({ url, canonical, open: body.open });
  }
  const url = await buildSignedUrl({
    baseUrl: c.env.APP_URL,
    siteId: site.id,
    template: template.label,
    ext,
    params,
    secret: await siteSecret(c.env, site),
  });
  return c.json({
    url,
    // The exact string that was signed, so a customer can compare it with their own signer's.
    canonical: canonicalString(new URL(url).pathname, Object.entries(params)),
    meta_tags: metaTags(url, size.width, size.height),
  });
});

/* ------------------------------------------------------------------ */
/* Billing                                                             */
/* ------------------------------------------------------------------ */

const hasActiveSubscription = (user: UserRow): boolean =>
  user.paddle_subscription_id !== null && user.subscription_status !== null && ACTIVE_SUBSCRIPTION_STATUSES.includes(user.subscription_status);

/** A Whop membership (mem_...) in users.paddle_subscription_id; the columns are provider-neutral. */
const isWhopMembership = (id: string | null): id is string => id !== null && id.startsWith('mem_');
/** The Whop user who paid (user_...) in users.paddle_customer_id: set by any Whop purchase, a top-up included. */
const isWhopBuyer = (id: string | null): boolean => id !== null && id.startsWith('user_');

const noSubscriptionToChange = (): ApiError =>
  new ApiError('conflict', 'You have no active subscription to change. Subscribe through the checkout on the pricing page.', {
    details: { action: 'checkout' },
  });

/**
 * Pro to Starter on Whop. Whop cannot move a membership to another plan, so Pro is
 * cancelled (it stays active to the end of its paid period) and Starter is bought
 * after that. The day named is the scheduled cancellation, else the period end.
 */
function whopDowngradeConflict(user: UserRow): ApiError {
  const endsAt = user.cancel_at ?? user.period_end;
  return new ApiError(
    'conflict',
    endsAt === null
      ? 'To move to Starter, cancel Pro under Manage subscription; after it ends, choose Starter here.'
      : `To move to Starter, cancel Pro under Manage subscription. Pro stays active until ${iso(endsAt).slice(0, 10)}; after that, choose Starter here.`,
  );
}

/**
 * Whether the account may buy `plan` through a Whop checkout. Decided from the
 * subscription mirrored on it while that is in force, by the webhook's own test
 * (subscriptionInForce), so no purchase is started that the webhook would then
 * ignore as "another subscription" once the money is taken:
 *   nothing in force                 any plan;
 *   the same plan                    refused;
 *   not a Whop membership (Paddle)   refused: that subscription is managed first;
 *   Whop Starter, buying Pro         allowed, replacing it: the signed ltc_replaces
 *                                    names the membership, and the webhook sets it
 *                                    to end with its paid period;
 *   Whop Pro, buying Starter         refused, with the cancellation route instead.
 * Returns the membership the purchase replaces, or null.
 */
function whopPlanPurchase(user: UserRow, plan: PaidPlanId, now: number): string | null {
  if (!subscriptionInForce(user, now) || user.paddle_subscription_id === null) return null;
  if (user.plan === plan) throw new ApiError('conflict', `You are already on the ${PLANS[plan].name} plan.`);
  if (!isWhopMembership(user.paddle_subscription_id)) throw new ApiError('conflict', 'Manage your current subscription first.');
  if (user.plan === 'starter' && plan === 'pro') return user.paddle_subscription_id;
  if (user.plan === 'pro' && plan === 'starter') throw whopDowngradeConflict(user);
  // A membership in force on an account whose plan says otherwise (set by hand): nothing is sold over it.
  throw new ApiError('conflict', 'Manage your current subscription first.');
}

/**
 * A Whop member on a deployment that sells through Paddle again (after a switch back): there is no
 * Whop checkout here to buy the other plan through, and Whop changes no membership's plan, so the
 * way is to cancel the membership on Whop (the portal button, "Manage billing" in that build) and
 * choose the plan here once it has ended.
 */
function whopMemberOnPaddle(user: UserRow, target: PaidPlanId): ApiError {
  if (user.plan === target) return new ApiError('conflict', `You are already on the ${PLANS[target].name} plan.`);
  const current = PAID_PLANS.find((plan) => plan === user.plan);
  const name = current ? PLANS[current].name : 'current';
  const endsAt = user.cancel_at ?? user.period_end;
  const until = endsAt === null ? '' : ` ${name} stays active until ${iso(endsAt).slice(0, 10)}.`;
  return new ApiError(
    'conflict',
    `Your ${name} plan is billed through Whop, which cannot change it. To move to ${PLANS[target].name}, cancel it under Manage billing.${until} After it ends, choose ${PLANS[target].name} here.`,
  );
}

/**
 * Change-plan never changes a Whop membership (Whop has no plan change), and a
 * deployment that sells through Whop changes no Paddle subscription either. It
 * answers what the checkout would: Starter to Pro is a new checkout (details
 * action "checkout", item "pro") that replaces the Starter membership; Pro to
 * Starter is a cancellation first; the rest as whopPlanPurchase refuses them. On a
 * Paddle deployment a Whop member is told to cancel on Whop first (whopMemberOnPaddle).
 */
function refuseWhopPlanChange(user: UserRow, target: PaidPlanId, now: number, provider: BillingProvider): never {
  if (!subscriptionInForce(user, now)) throw noSubscriptionToChange();
  if (provider !== 'whop' && isWhopMembership(user.paddle_subscription_id)) throw whopMemberOnPaddle(user, target);
  whopPlanPurchase(user, target, now);
  // Only Starter to Pro over a Whop Starter membership gets here: whopPlanPurchase refused the rest.
  throw new ApiError('conflict', 'Upgrade to Pro through a new checkout from the dashboard.', { details: { action: 'checkout', item: 'pro' } });
}

/**
 * Starts a Whop checkout for one item (POST { "item": "starter" | "pro" | "topup" }):
 * a new checkout configuration per click, carrying the signed metadata that ties
 * the purchase to this account and the dashboard as the page Whop returns to. The
 * answer is the Whop page to open, with the account's email prefilled (editable).
 * Nothing is granted here or on the return page: only the webhook does that.
 * A deployment that sells through Paddle answers 409: its checkout is Paddle's
 * overlay in the browser.
 */
dashboardRouter.post('/billing/checkout', requireSameOrigin, requireSession, async (c) => {
  const user = c.var.user;
  const body = await readJsonObject(c.req.raw);
  const item = WHOP_ITEMS.find((entry) => entry === body.item);
  if (!item) throw new ApiError('invalid_request', '"item" must be "starter", "pro" or "topup".');
  if (billingProvider(c.env) !== 'whop') throw new ApiError('conflict', "Checkout on this site opens in Paddle's overlay, not here.");
  const config = whopCheckoutConfig(c.env);
  if (!config) throw new ApiError('not_configured', 'Checkout is not open yet.');

  let replaces: string | null = null;
  if (item === 'topup') {
    // A top-up needs no subscription: every plan with `topUps` (all of them today) can buy one.
    const plan = getPlan(user.plan);
    if (!plan.topUps) throw new ApiError('conflict', `Top-ups are not available on the ${plan.name} plan.`);
  } else {
    replaces = whopPlanPurchase(user, item, Date.now());
  }

  // Counted only when Whop is about to be called: each attempt creates a checkout configuration there.
  await enforceRateLimit(c.env, 'RL_AUTH', `checkout:${user.id}`);
  const metadata = await signWhopCheckoutMetadata(c.env, { userId: user.id, email: user.email, item, replaces });
  const redirectUrl = `${c.env.APP_URL.replace(/\/+$/, '')}/dashboard?checkout=whop&item=${item}`;
  const configuration = await createWhopCheckoutConfiguration(c.env, { variantId: config.plans[item], metadata, redirectUrl }).catch(
    (error: unknown) => {
      // For the operator: a 401 means the API key is missing or invalid; a 403, a refusal (a key without checkout_configuration:create).
      // The error carries Whop's status only: never the key, never Whop's answer.
      if (error instanceof ApiError) console.error(`whop checkout (${item}) for ${user.id} failed: ${error.message} ${JSON.stringify(error.details ?? {})}`);
      throw error;
    },
  );
  const url = whopCheckoutUrl(c.env, configuration.purchaseUrl, user.email);
  if (!url) {
    console.error(`whop checkout configuration ${configuration.id} came back without a checkout link on this environment's Whop host`);
    throw new ApiError('internal_error', WHOP_CHECKOUT_FAILED, { details: { reason: 'unexpected_purchase_url' } });
  }
  // One open plan link per account: this one is noted, and the one before it is deleted on Whop, so an
  // abandoned link cannot be paid later while another plan is in force (the webhook would ignore it).
  if (item !== 'topup') await replaceOpenPlanCheckout(c.env, c.env.DB, user.id, configuration.id, Date.now());
  return c.json({ url, item });
});

/**
 * Where a Whop member manages billing: the membership's own manage_url, which Whop
 * fills in only for an API key with member:manage, else the buyer's Orders page on
 * Whop (`fallback: true`). Never an error: with Whop down or the key missing the
 * buyer still gets to their billing.
 */
async function whopBillingPage(env: Env, membershipId: string): Promise<{ url: string; fallback?: true }> {
  let reason: string;
  try {
    const membership = await retrieveWhopMembership(env, membershipId);
    if (membership.manageUrl) return { url: membership.manageUrl };
    reason = 'no usable manage_url (Whop sends one only to an API key with member:manage)';
  } catch (error) {
    reason = error instanceof ApiError ? `${error.code} ${JSON.stringify(error.details ?? {})}` : 'unexpected error';
  }
  console.warn(`whop: membership ${membershipId}: sent the buyer to the orders page: ${reason}`);
  return { url: whopOrdersUrl(env), fallback: true };
}

dashboardRouter.post('/billing/portal', requireSameOrigin, requireSession, async (c) => {
  const user = c.var.user;
  // Whop has no portal session to mint. The provider is told by the stored ids, not by
  // BILLING_PROVIDER, so a Whop member is still sent to Whop after a switch back to Paddle.
  if (isWhopMembership(user.paddle_subscription_id)) return c.json(await whopBillingPage(c.env, user.paddle_subscription_id));
  // A Whop buyer without a membership (top-ups only): Orders lists every Whop purchase.
  if (isWhopBuyer(user.paddle_customer_id)) return c.json({ url: whopOrdersUrl(c.env) });
  if (user.paddle_customer_id === null) {
    throw new ApiError('conflict', 'There is no billing account yet: it is created by your first purchase. Choose a plan on the pricing page.');
  }
  const subscriptions = hasActiveSubscription(user) && user.paddle_subscription_id ? [user.paddle_subscription_id] : [];
  const portal = await createPortalSession(c.env, user.paddle_customer_id, subscriptions);
  return c.json({
    url: portal.overviewUrl,
    ...(portal.cancelUrl ? { cancel_url: portal.cancelUrl } : {}),
    ...(portal.updatePaymentMethodUrl ? { update_payment_method_url: portal.updatePaymentMethodUrl } : {}),
  });
});

dashboardRouter.post('/billing/change-plan', requireSameOrigin, requireSession, async (c) => {
  const user = c.var.user;
  const body = await readJsonObject(c.req.raw);
  const target = PAID_PLANS.find((plan) => plan === body.plan);
  if (!target) throw new ApiError('invalid_request', '"plan" must be "starter" or "pro".');
  const provider = billingProvider(c.env);
  if (isWhopMembership(user.paddle_subscription_id) || provider === 'whop') refuseWhopPlanChange(user, target, Date.now(), provider);
  if (!hasActiveSubscription(user) || user.paddle_subscription_id === null) throw noSubscriptionToChange();
  if (user.plan === target) throw new ApiError('conflict', `You are already on the ${PLANS[target].name} plan.`);
  const current = PAID_PLANS.find((plan) => plan === user.plan);
  if (!current) throw new ApiError('conflict', 'Your plan cannot be switched from here. Contact support.');
  const now = Date.now();
  const addsImages = upgradeAddsImages(current, target, await getUsage(c.env.DB, user, now), now);
  await changeSubscriptionPlan(c.env, user.paddle_subscription_id, current, target, addsImages);
  return c.json({ ok: true });
});
