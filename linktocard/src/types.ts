/**
 * Shared types: Worker bindings, database rows and the contracts between
 * modules. Modules import types from here instead of from each other so the
 * dependency graph stays a tree:
 *
 *   routes/*  ->  lib/images.ts  ->  render/*        (pure rendering, no DB)
 *                               ->  lib/quota.ts    (D1 counters)
 *             ->  auth/*, billing/*                 (D1 + outbound HTTP)
 */
import type { PlanId } from './billing/plans';
import type { ImageFormat, RateLimitName } from './config';

/* ------------------------------------------------------------------ */
/* Bindings                                                            */
/* ------------------------------------------------------------------ */

/** The part of the Workers AI binding this product uses (src/ai/provider.ts). */
export interface AiBinding {
  run(model: string, inputs: unknown, options?: Record<string, unknown>): Promise<unknown>;
}

/** Cloudflare Rate Limiting binding (declared in wrangler.toml). */
export interface RateLimitBinding {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export type EnvironmentName = 'development' | 'test' | 'staging' | 'production';

export interface Env extends Partial<Record<RateLimitName, RateLimitBinding>> {
  /* Storage */
  DB: D1Database;
  BUCKET: R2Bucket;
  ASSETS: Fetcher;

  /* Plain vars (wrangler.toml [vars]) */
  ENVIRONMENT: EnvironmentName;
  /** Public origin, no trailing slash, e.g. https://linktocard.com */
  APP_URL: string;
  SUPPORT_EMAIL: string;
  /** RFC 5322 From value, e.g. "Link To Card <login@linktocard.com>" */
  MAIL_FROM: string;
  /**
   * Which provider new checkouts go through: exactly "whop" selects Whop, anything else (unset
   * included) is Paddle (src/billing/entitlements.ts billingProvider). Stored subscriptions keep
   * being served by the provider their id belongs to, whatever this says.
   */
  BILLING_PROVIDER?: string;
  /** 'sandbox' | 'production' */
  PADDLE_ENV: string;
  /**
   * "true" opens checkout when the selected provider's values are set (Paddle: client token and
   * price ids; Whop: API key and plan ids); anything else shows "Coming soon".
   */
  CHECKOUT_ENABLED?: string;
  /** Client-side token for Paddle.js (test_... / live_...). Public by design. */
  PADDLE_CLIENT_TOKEN?: string;
  PADDLE_PRICE_STARTER?: string;
  PADDLE_PRICE_PRO?: string;
  PADDLE_PRICE_TOPUP?: string;
  /**
   * "production" | "sandbox": which Whop environment the API calls, checkout links and the buyer's
   * orders page belong to. Anything else is production.
   */
  WHOP_ENVIRONMENT?: string;
  /** The Whop business (biz_...) the plans belong to. Sent with each checkout; webhooks of another business are ignored. */
  WHOP_COMPANY_ID?: string;
  /** Whop plan ids (plan_..., "variants" in Whop's current API) of Starter, Pro and the top-up. Public, not secrets. */
  WHOP_PLAN_STARTER?: string;
  WHOP_PLAN_PRO?: string;
  WHOP_PLAN_TOPUP?: string;

  /* Secrets (wrangler secret put / .dev.vars) - never committed */
  /** Master key from which per-site signing secrets are derived. */
  SIGNING_MASTER_SECRET: string;
  RESEND_API_KEY?: string;
  PADDLE_API_KEY?: string;
  /** One secret, or several separated by commas while rotating. */
  PADDLE_WEBHOOK_SECRET?: string;
  /** Whop account API key: creates checkout configurations, reads and cancels memberships (src/billing/whop.ts). */
  WHOP_API_KEY?: string;
  /** Whop webhook signing secret (ws_..., used verbatim), or several separated by commas while rotating. */
  WHOP_WEBHOOK_SECRET?: string;

  /** Cloudflare Turnstile for the public OG checker. Unset: no challenge, the hourly limit alone applies. */
  TURNSTILE_SECRET_KEY?: string;
  /** Public widget key published by /api/config (plain var). */
  TURNSTILE_SITE_KEY?: string;

  /**
   * Cloudflare Browser Run, the renderer of PDF documents. Declared for staging and production
   * only, so the test pool and `wrangler dev` start offline; tests inject a mock.
   */
  BROWSER?: BrowserRun;
  /** "true" turns the PDF endpoints on (they also need BROWSER); anything else answers 503. */
  PDF_ENABLED?: string;
  /** Daily alarm threshold in browser milliseconds over 24 h; unset means PDF.dailyBrowserMsBudget. */
  PDF_DAILY_BROWSER_MS_BUDGET?: string;

  /* Build v3 tools: kill switches ("true" turns each on) and the bulk-documents queue. */
  BATCH_ENABLED?: string;
  PDF_TOOLKIT_ENABLED?: string;
  LINK_CARDS_ENABLED?: string;
  EMAIL_FIELDS_ENABLED?: string;
  /** Chart images (src/charts): must be exactly "true"; anything else and every chart route answers 503. */
  CHARTS_ENABLED?: string;
  /** AI images (src/ai): must be exactly "true"; anything else and every AI route answers 503 before reading the body. */
  AI_ENABLED?: string;
  /** Which image provider runs: "workers-ai" (the AI binding) or "mock" (a gradient, no network; local and tests). */
  AI_PROVIDER?: string;
  /** Workers AI binding. Remote even under `wrangler dev`; unused while AI_PROVIDER is "mock". */
  AI?: AiBinding;
  /** Estimated neurons per UTC day for all AI images, and for the free previews; unset: AI.dailyNeuronBudget / AI.freeDailyNeuronBudget. */
  AI_DAILY_NEURON_BUDGET?: string;
  AI_FREE_DAILY_NEURON_BUDGET?: string;
  /** Google Web Risk API key (secret). Unset: QR targets are checked by the Cloudflare resolver and the blocklist only. */
  WEB_RISK_API_KEY?: string;
  /** Office files to PDF (src/office): must be exactly "true"; anything else and POST /api/office/convert answers 503. */
  OFFICE_ENABLED?: string;
  /** The email signature tool's icon route (src/signature): must be exactly "true"; anything else and /i/s1/... answers like any unknown image. */
  SIGNATURE_ICONS_ENABLED?: string;
  /**
   * The OfficeConverter Durable Object class, whose container runs Gotenberg (src/office/container.ts). Declared for
   * staging and production only (wrangler.toml), so the test pool and `wrangler dev` start without Docker; tests inject
   * a mock.
   */
  OFFICE?: DurableObjectNamespace;
  /** Producer binding of the bulk-documents queue; the consumer is this Worker's queue() handler. */
  BATCH_QUEUE?: Queue<BatchQueueMessage | AiBatchQueueMessage>;

  /** Test-only switch, honoured only when ENVIRONMENT === 'test'. */
  RATE_LIMITS_DISABLED?: string;
}

/** Hono generics used by every router. */
export interface AppVariables {
  user: UserRow;
  apiKey?: ApiKeyRow;
  requestId: string;
}
export type AppEnv = { Bindings: Env; Variables: AppVariables };

/* ------------------------------------------------------------------ */
/* Database rows (mirror src/db/migrations/0001_init.sql)              */
/* ------------------------------------------------------------------ */

export interface UserRow {
  id: string;
  email: string;
  created_at: number;
  plan: PlanId;
  suspended_at: number | null;
  suspended_reason: string | null;
  /*
   * The billing columns are provider-neutral despite their names (no migration; README "Billing
   * provider switch"). The provider is told by the id's prefix (billingProviderOf in
   * src/billing/entitlements.ts), never by BILLING_PROVIDER.
   */
  /** Paddle customer (ctm_...) or Whop user who paid (user_...). */
  paddle_customer_id: string | null;
  /** Paddle subscription (sub_...) or Whop membership (mem_...). */
  paddle_subscription_id: string | null;
  /** The provider's status of that subscription or membership, as last mirrored. */
  subscription_status: string | null;
  /** Paddle price (pri_...) or Whop plan (plan_...). */
  subscription_price_id: string | null;
  period_start: number | null;
  period_end: number | null;
  cancel_at: number | null;
  subscription_event_at: number | null;
  /** Set by the operator on a deletion request; the daily cleanup then purges the account. */
  deletion_requested_at: number | null;
}

export interface ApiKeyRow {
  id: string;
  user_id: string;
  name: string;
  prefix: string;
  key_hash: string;
  created_at: number;
  last_used_at: number | null;
  revoked_at: number | null;
}

export interface SiteRow {
  id: string;
  user_id: string;
  name: string;
  secret_version: number;
  created_at: number;
  deleted_at: number | null;
}

export interface TemplateRow {
  id: string;
  user_id: string;
  name: string;
  html: string;
  css: string;
  version: number;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
}

export interface FontRow {
  id: string;
  user_id: string;
  family: string;
  weight: number;
  style: 'normal' | 'italic';
  format: 'ttf' | 'otf' | 'woff';
  bytes: number;
  sha256: string;
  r2_key: string;
  created_at: number;
  deleted_at: number | null;
}

export interface UsagePeriodRow {
  user_id: string;
  period_start: number;
  period_end: number;
  used: number;
  topup_used: number;
  notified_90: number;
  notified_100: number;
}

export interface TopupRow {
  id: string;
  user_id: string;
  /** The payment that bought it, unique: a Paddle transaction (txn_...) or a Whop payment (pay_...), despite the column name. */
  paddle_transaction_id: string;
  images: number;
  remaining: number;
  created_at: number;
  expires_at: number;
  refunded_at: number | null;
}

/**
 * One ledger row. A stored PDF has one too: format 'pdf', width and height 0, source 'api'
 * (POST /v1/pdf) or 'signed' (signed PDF link); see src/db/migrations/0006_pdf.sql.
 */
export interface RenderRow {
  cache_key: string;
  user_id: string;
  site_id: string | null;
  source: 'og' | 'api' | 'signed';
  template: string;
  width: number;
  height: number;
  format: ImageFormat | 'pdf';
  bytes: number;
  r2_key: string;
  /**
   * 'pending' only for a PDF row whose charge is in progress (src/lib/quota.ts chargePdf); 'none'
   * only for an email image rendered again after its copy expired, which was charged once before
   * (src/lib/quota.ts recordUnchargedRender).
   */
  charged_to: 'plan' | 'topup' | 'pending' | 'none';
  period_start: number;
  created_at: number;
  expires_at: number;
}

/** One OG checker result (src/db/migrations/0005_og_checks.sql). Times are epoch ms. */
export interface OgCheckRow {
  id: string;
  /** The normalised URL that was checked; the cache key. */
  url_key: string;
  /** CheckResult JSON (src/inspect/types.ts) as stored, cached = false. */
  result: string;
  image_url: string | null;
  favicon_url: string | null;
  created_at: number;
  expires_at: number;
}

/** PDFs charged in one billing period and the images they counted as (0006_pdf.sql). */
export interface PdfUsageRow {
  user_id: string;
  period_start: number;
  pdfs: number;
  units: number;
}

/** One PDF render attempt that reached the browser: cost tracking and the daily alarm (0006_pdf.sql). */
export interface BrowserUsageRow {
  id: string;
  /** Null for the free tools, and once the account has been deleted. */
  user_id: string | null;
  source: 'api' | 'signed' | 'tool' | 'batch';
  /** HTTP status of the browser's answer; 0 when the call itself failed. */
  status: number;
  /** X-Browser-Ms-Used; null when the browser did not report it. Browser Run sends 0 for PDF quick actions. */
  browser_ms: number | null;
  /** How long the call took, measured by the Worker; the alarm and the brake count the larger of the two. */
  wall_ms: number | null;
  /** Pages of the PDF it returned; null without a readable PDF. */
  pages: number | null;
  created_at: number;
  /**
   * Migration 0007: the plan the render was made on ('free', 'starter', 'pro'), or 'free_topup' for a Free account that
   * held a usable top-up image (src/pdf/guard.ts FREE_TOPUP_USAGE_PLAN; not a plan id). Null for the free tools and for
   * rows written without the column. Read only by the free brake's sum.
   */
  plan?: string | null;
}

/** A fixed-window counter: per-IP hourly checks, per-key daily inspections. */
export interface ToolUsageRow {
  bucket: string;
  count: number;
  expires_at: number;
}

/* ------------------------------------------------------------------ */
/* Rendering contract (src/render/*)                                   */
/* ------------------------------------------------------------------ */

/** Template data: flat string map. Keys match LIMITS.dataKeyPattern. */
export type TemplateData = Record<string, string>;

export type WatermarkMode = 'none' | 'free' | 'preview';

/** A font ready for Satori. */
export interface LoadedFont {
  family: string;
  weight: number;
  style: 'normal' | 'italic';
  data: ArrayBuffer;
}

export interface RenderInput {
  html: string;
  css: string;
  data: TemplateData;
  width: number;
  height: number;
  format: ImageFormat;
  watermark: WatermarkMode;
}

/**
 * Side effects the renderer needs, injected so that rendering stays pure and
 * testable. Every remote resource goes through one of these - the renderer
 * itself never calls fetch().
 */
export interface RenderDeps {
  /**
   * Fetch a remote image through the SSRF-guarded proxy; resolve to a data: URI.
   * The URI must be base64 PNG, JPEG or GIF, or SVG with a viewBox or width + height.
   * WebP must be transcoded (src/render/proxy.ts does) or rejected by the fetcher.
   */
  fetchImage: (url: string) => Promise<{ dataUri: string }>;
  /** Resolve an emoji grapheme to an SVG data: URI, or undefined to drop it. */
  loadEmoji?: (emoji: string) => Promise<string | undefined>;
  /**
   * Load customer fonts for the given CSS font-family names (paid plans). Return the
   * same ArrayBuffer instances across calls so the font list is not re-parsed.
   */
  loadFonts?: (families: string[]) => Promise<LoadedFont[]>;
}

export interface RenderTimings {
  compileMs: number;
  imagesMs: number;
  layoutMs: number;
  rasterMs: number;
  encodeMs: number;
  totalMs: number;
}

export interface RenderOutput {
  bytes: Uint8Array;
  contentType: string;
  width: number;
  height: number;
  /** Human-readable notes about ignored/unsupported template features. */
  warnings: string[];
  timings: RenderTimings;
}

/* ------------------------------------------------------------------ */
/* Usage / quota contract (src/lib/quota.ts)                           */
/* ------------------------------------------------------------------ */

export interface UsageSummary {
  plan: PlanId;
  /** Billing period the counter belongs to (epoch ms, UTC). */
  period_start: number;
  period_end: number;
  /** Monthly allowance of the plan. */
  limit: number;
  used: number;
  /** max(0, limit - used) */
  remaining: number;
  /** Unexpired purchased top-up images still available. */
  topup_remaining: number;
  /** remaining + topup_remaining */
  total_remaining: number;
  cache_days: number;
  watermark: boolean;
}

/** One message of the bulk-documents queue: rows of one batch to render. */
export interface BatchQueueMessage {
  batchId: string;
  rows: number[];
  /**
   * Always 1: a body never changes on redelivery; Message.attempts counts deliveries and
   * batch_rows.attempts counts renders (src/batch/consumer.ts).
   */
  attempt: number;
}

/**
 * One message of the same queue for bulk AI covers (src/ai/batches.ts): one item of one job. The
 * consumer tells the two kinds apart by `kind`, which a BatchQueueMessage never has.
 */
export interface AiBatchQueueMessage {
  kind: 'ai-cover';
  batchId: string;
  item: number;
}
