/**
 * Whop billing: configuration, webhook signature check (Standard Webhooks),
 * entitlement mirroring, the signed checkout metadata, and the few REST calls
 * the dashboard and the webhook need.
 *
 * Whop is the source of truth for money; `users` only mirrors what the webhooks
 * say, through the same writers as Paddle (src/billing/entitlements.ts) and the
 * same provider-neutral columns. A Whop deployment is selected with
 * BILLING_PROVIDER = "whop"; the webhook works whatever that says, so Whop
 * subscribers keep syncing after a switch back to Paddle.
 *
 * Payload shapes follow Whop's OpenAPI spec at api_version_date 2026-11-25 (test
 * fixtures in tests/fixtures/whop). This deployment's webhook is pinned to that
 * dated version, the same one every REST call sends (WHOP_API_VERSION_DATE), so a
 * delivery is the 2026-11-25 shape: a payment names its buyer as `user` (a user
 * summary: id, username, name, profile_picture, badges) plus `customer_email`, with
 * flat variant_id / membership_id and Money objects; a membership names its buyer
 * only as `user_id` (no email) with ISO current_period_*; refunds keep the legacy
 * refund shape (RefundLegacy: numeric amounts, nested payment) inside the 2026-11-25
 * envelope. The readers below also accept the older shapes (an unpinned or older
 * webhook: nested plan / membership / user with email, numeric amounts, Unix
 * timestamps, the status `canceling`) as a fallback only, and trust no type; a
 * delivery whose api_version_date is not WHOP_API_VERSION_DATE is logged by the route.
 */
import { DAY_MS } from '../config';
import { all, first, normalizeEmail, run } from '../db/client';
import { base64Encode, hmacSha256, sha256Hex, timingSafeEqual, toHex } from '../lib/crypto';
import { sendEmail, type EmailContent } from '../lib/email';
import { ApiError } from '../lib/errors';
import { creditRefundedTopup, creditTopup, markTopupRefunded } from '../lib/quota';
import type { Env, TopupRow, UserRow } from '../types';
import {
  billingProvider,
  findUser,
  grantPlan,
  revokePlan,
  type ApplyResult,
  type BillingUser,
  type MirroredSubscription,
  type PaidPlanId,
  type UserKey,
} from './entitlements';
import { PLANS, TOPUP } from './plans';

export { billingProvider, billingProviderOf, type BillingProvider } from './entitlements';

type Json = Record<string, unknown>;

/* ------------------------------------------------------------------ */
/* Configuration                                                       */
/* ------------------------------------------------------------------ */

/** What a checkout sells: one of the two plans, or the one-time top-up. */
export type WhopItem = PaidPlanId | 'topup';
export const WHOP_ITEMS: readonly WhopItem[] = ['starter', 'pro', 'topup'];

export type WhopEnvironment = 'production' | 'sandbox';

/** wrangler.toml declares unset vars as "", so empty counts as missing. */
function nonEmpty(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/** WHOP_ENVIRONMENT: exactly "sandbox" selects Whop's sandbox; anything else is production. */
export function whopEnvironment(env: Pick<Env, 'WHOP_ENVIRONMENT'>): WhopEnvironment {
  return env.WHOP_ENVIRONMENT === 'sandbox' ? 'sandbox' : 'production';
}

/** The configured Whop plan id (plan_..., a "variant" in Whop's current API) of an item, or null. */
export function whopPlanId(env: Env, item: WhopItem): string | null {
  const key = item === 'topup' ? TOPUP.whopPlanEnv : PLANS[item].whopPlanEnv;
  return key ? nonEmpty(env[key]) : null;
}

/** The item a Whop plan id sells here; null for an id that is not configured (an empty id never matches). */
export function whopItemForPlanId(env: Env, planId: string | null | undefined): WhopItem | null {
  if (!planId) return null;
  return WHOP_ITEMS.find((item) => whopPlanId(env, item) === planId) ?? null;
}

export interface WhopCheckoutConfig {
  environment: WhopEnvironment;
  /** WHOP_COMPANY_ID (biz_...), or null when it is not set. */
  companyId: string | null;
  plans: Record<WhopItem, string>;
}

/**
 * The Whop checkout of this deployment, or null while it is closed: the deployment
 * must sell through Whop (BILLING_PROVIDER "whop"), CHECKOUT_ENABLED must be "true",
 * and the API key, the webhook secret and all three plan ids must be set. Without
 * WHOP_WEBHOOK_SECRET the webhook answers 503, so a purchase would be charged on
 * Whop and never reach the account: the checkout stays closed instead. Holds public
 * values only: never the API key or the secret.
 */
export function whopCheckoutConfig(env: Env): WhopCheckoutConfig | null {
  if (billingProvider(env) !== 'whop') return null;
  if (env.CHECKOUT_ENABLED !== 'true') return null;
  if (!nonEmpty(env.WHOP_API_KEY)) return null;
  if (whopWebhookSecrets(env).length === 0) return null;
  const starter = whopPlanId(env, 'starter');
  const pro = whopPlanId(env, 'pro');
  const topup = whopPlanId(env, 'topup');
  if (!starter || !pro || !topup) return null;
  return { environment: whopEnvironment(env), companyId: nonEmpty(env.WHOP_COMPANY_ID), plans: { starter, pro, topup } };
}

const API_BASE: Record<WhopEnvironment, string> = {
  production: 'https://api.whop.com/api/v1',
  sandbox: 'https://sandbox-api.whop.com/api/v1',
};

const SITE_ORIGIN: Record<WhopEnvironment, string> = {
  production: 'https://whop.com',
  sandbox: 'https://sandbox.whop.com',
};

/** The Whop REST API of this deployment's Whop environment. */
export function whopApiBase(env: Pick<Env, 'WHOP_ENVIRONMENT'>): string {
  return API_BASE[whopEnvironment(env)];
}

/** Origin of Whop's own pages (checkout, billing management) in this deployment's Whop environment. */
export function whopCheckoutOrigin(env: Pick<Env, 'WHOP_ENVIRONMENT'>): string {
  return SITE_ORIGIN[whopEnvironment(env)];
}

/**
 * Where a buyer manages every Whop purchase: Profile, Orders. The production path
 * is documented by Whop; the sandbox one is an ASSUMPTION (the same path on the
 * sandbox host), not confirmed by Whop's docs.
 */
export function whopOrdersUrl(env: Pick<Env, 'WHOP_ENVIRONMENT'>): string {
  return `${whopCheckoutOrigin(env)}/@me/settings/orders/`;
}

/**
 * A URL Whop handed back (a checkout's purchase_url, a membership's manage_url),
 * accepted only when it is https on the Whop host of this deployment's
 * environment (whop.com or sandbox.whop.com, no other port, no credentials).
 * `allowRelative` resolves a path against that host first. Null otherwise.
 */
export function whopPageUrl(env: Pick<Env, 'WHOP_ENVIRONMENT'>, value: unknown, allowRelative = false): URL | null {
  if (typeof value !== 'string' || value.trim() === '') return null;
  const origin = new URL(whopCheckoutOrigin(env));
  let url: URL;
  try {
    url = allowRelative ? new URL(value, origin) : new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.host !== origin.host || url.username !== '' || url.password !== '') return null;
  return url;
}

/**
 * The link to send a buyer to for a new checkout configuration: its purchase_url
 * (a relative one is resolved on the Whop host), accepted by whopPageUrl, with the
 * account's email prefilled (`?email=`, editable, not locked). Null when Whop's
 * answer is not a Whop checkout URL of this environment.
 */
export function whopCheckoutUrl(env: Pick<Env, 'WHOP_ENVIRONMENT'>, purchaseUrl: string | null, email: string): string | null {
  const url = whopPageUrl(env, purchaseUrl, true);
  if (!url) return null;
  url.searchParams.set('email', email);
  return url.href;
}

/* ------------------------------------------------------------------ */
/* Webhook signature (Standard Webhooks)                               */
/* ------------------------------------------------------------------ */

/** Whop's docs: reject a webhook-timestamp more than 5 minutes from now, in either direction. */
export const WHOP_WEBHOOK_TOLERANCE_SECONDS = 300;

export type WhopSignatureVerdict = 'valid' | 'malformed' | 'stale' | 'mismatch';

/**
 * WHOP_WEBHOOK_SECRET may hold several comma-separated ws_ secrets, so a webhook
 * can be replaced (which changes its secret) without a window in which deliveries fail.
 */
export function whopWebhookSecrets(env: Pick<Env, 'WHOP_WEBHOOK_SECRET'>): string[] {
  return (env.WHOP_WEBHOOK_SECRET ?? '')
    .split(',')
    .map((secret) => secret.trim())
    .filter((secret) => secret.length > 0);
}

/** The three signature headers as received (missing = null or undefined). */
export interface WhopWebhookHeaders {
  id: string | null | undefined;
  timestamp: string | null | undefined;
  signature: string | null | undefined;
}

/** Printable ASCII without spaces: Whop's ids look like msg_bQPHmO2eBnHYtWWuxAN9K3Xd. */
const WEBHOOK_ID = /^[\x21-\x7e]{1,255}$/;
/** An HMAC-SHA256 in standard base64 with its padding: 32 bytes are 43 characters and "=". */
const V1_SIGNATURE = /^[A-Za-z0-9+/]{43}=$/;

/**
 * webhook-signature is a space-separated list of `<version>,<base64>` entries.
 * Only v1 entries count; entries of another version or of no recognisable shape
 * are skipped. Null when no usable v1 entry is left.
 */
function v1Signatures(header: string): string[] | null {
  const signatures: string[] = [];
  for (const entry of header.split(' ')) {
    const comma = entry.indexOf(',');
    if (comma === -1) continue;
    const signature = entry.slice(comma + 1);
    if (entry.slice(0, comma) === 'v1' && V1_SIGNATURE.test(signature)) signatures.push(signature);
  }
  return signatures.length > 0 ? signatures : null;
}

const encoder = new TextEncoder();

/**
 * Standard Webhooks as Whop uses it: HMAC-SHA256 over
 * `{webhook-id}.{webhook-timestamp}.{raw body}`, in standard base64, compared in
 * constant time. The key is the UTF-8 bytes of the ws_ secret exactly as Whop
 * shows it: the prefix is not stripped and nothing is base64-decoded (Whop's own
 * SDK encodes the whole secret before handing it to the standardwebhooks library,
 * so that library's decode gives back these same bytes). Any v1 entry matching any
 * secret passes, which covers a rotation. The body is hashed as the exact bytes
 * received; a string is taken as their UTF-8 text.
 */
export async function verifyWhopSignature(
  rawBody: Uint8Array | string,
  headers: WhopWebhookHeaders,
  secrets: readonly string[],
  now: number,
): Promise<WhopSignatureVerdict> {
  const { id, timestamp, signature } = headers;
  if (!id || !WEBHOOK_ID.test(id) || !timestamp || !/^\d{1,12}$/.test(timestamp) || !signature) return 'malformed';
  const candidates = v1Signatures(signature);
  if (!candidates) return 'malformed';
  if (Math.abs(now - Number(timestamp) * 1000) > WHOP_WEBHOOK_TOLERANCE_SECONDS * 1000) return 'stale';

  const body = typeof rawBody === 'string' ? encoder.encode(rawBody) : rawBody;
  const prefix = encoder.encode(`${id}.${timestamp}.`);
  const signed = new Uint8Array(prefix.length + body.length);
  signed.set(prefix, 0);
  signed.set(body, prefix.length);
  for (const secret of secrets) {
    const expected = base64Encode(await hmacSha256(encoder.encode(secret), signed));
    if (candidates.some((candidate) => timingSafeEqual(candidate, expected))) return 'valid';
  }
  return 'mismatch';
}

/* ------------------------------------------------------------------ */
/* Envelope and payload readers                                        */
/* ------------------------------------------------------------------ */

function asRecord(value: unknown): Json | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Json) : null;
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/**
 * The webhook envelope (api_version "v1", the 2026-11-25 envelope: id, type, api_version,
 * api_version_date, timestamp, account_id, data). `data` is the full object named by `type`.
 */
export interface WhopEvent {
  /** The envelope id. Whop sets it to the webhook-id header; the router keys idempotency on the header. */
  id: string;
  type: string;
  /** ISO 8601 time of the event, or null when the envelope has none. */
  timestamp: string | null;
  /** The account the event belongs to: account_id (pins from 2026-08-14) and/or company_id (older pins, no pin). */
  accountIds: string[];
  /** The envelope's api_version_date, the dated version `data` is serialized to; null when it is absent (no pin). */
  apiVersionDate: string | null;
  data: Json;
}

export function parseWhopEvent(rawBody: string): WhopEvent | null {
  let value: unknown;
  try {
    value = JSON.parse(rawBody);
  } catch {
    return null;
  }
  const root = asRecord(value);
  const id = asString(root?.id);
  const type = asString(root?.type);
  const data = asRecord(root?.data);
  if (!root || !id || !type || !data) return null;
  const accountIds = [root.account_id, root.company_id].map(asString).filter((entry): entry is string => entry !== null);
  return { id, type, timestamp: asString(root.timestamp), accountIds, apiVersionDate: asString(root.api_version_date), data };
}

/** ISO 8601 to epoch milliseconds; null for anything else. */
export function parseWhopTime(value: unknown): number | null {
  if (typeof value !== 'string' || value.trim() === '') return null;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
}

/**
 * A period bound: an ISO 8601 string (current shape), or a Unix time in SECONDS as
 * a number or a numeric string (legacy shape, "As a Unix timestamp"). Epoch ms, or null.
 */
export function readWhopPeriodTime(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? Math.round(value * 1000) : null;
  if (typeof value === 'string' && /^\d+(\.\d+)?$/.test(value.trim())) {
    const seconds = Number(value.trim());
    return seconds > 0 ? Math.round(seconds * 1000) : null;
  }
  return parseWhopTime(value);
}

/** A number, a numeric string or a Money object ({ amount: "8.00", currency, ... }) as major units; null otherwise. */
export function readWhopMoney(value: unknown): number | null {
  const amount = asRecord(value)?.amount ?? value;
  if (typeof amount === 'number') return Number.isFinite(amount) ? amount : null;
  if (typeof amount === 'string' && /^-?\d+(\.\d+)?$/.test(amount.trim())) return Number(amount.trim());
  return null;
}

/** A currency code (Whop's are lower-case ISO 4217 codes, plus a few such as whop_usd), lower-cased; null for anything else. */
function currencyOf(value: unknown): string | null {
  const code = asString(value)?.toLowerCase() ?? null;
  return code !== null && /^[a-z_]{1,16}$/.test(code) ? code : null;
}

/** The currency of an amount: the Money object's own, else the payload's `currency`. */
function moneyCurrencyOf(money: unknown, fallback: unknown): string | null {
  return currencyOf(asRecord(money)?.currency) ?? currencyOf(fallback);
}

/** The plan (variant) id of a line item or a payload: variant_id, then the older plan_id, then the legacy plan.id. */
function variantOf(record: Json | null): string | null {
  return asString(record?.variant_id) ?? asString(record?.plan_id) ?? asString(asRecord(record?.plan)?.id);
}

interface LineItem {
  variantId: string | null;
  quantity: unknown;
}

function lineItems(data: Json): LineItem[] {
  if (!Array.isArray(data.line_items)) return [];
  return data.line_items.map(asRecord).map((item) => ({ variantId: variantOf(item), quantity: item?.quantity }));
}

/** The variant a payment or membership is for: its own field, else the first line item's. */
export function readWhopVariantId(data: Json): string | null {
  return variantOf(data) ?? lineItems(data).map((item) => item.variantId).find((id) => id !== null) ?? null;
}

/** Top-up units bought by a payment: the quantities of its top-up line items, or 1 when it has no usable ones. */
function topupUnits(data: Json, topupPlanId: string): number {
  const units = lineItems(data)
    .filter((item) => item.variantId === topupPlanId)
    .reduce((sum, item) => sum + (typeof item.quantity === 'number' && Number.isInteger(item.quantity) && item.quantity > 0 ? item.quantity : 0), 0);
  return units > 0 ? units : 1;
}

/**
 * The Whop user who bought (user_...): user_id (memberships), else user.id (payments at 2026-11-25,
 * whose `user` is a user summary; also the legacy shape). Null when the buyer is an account, not a user.
 */
function whopUserIdOf(data: Json): string | null {
  return asString(data.user_id) ?? asString(asRecord(data.user)?.id);
}

/**
 * The buyer's email as Whop reports it; informational, may be null. A payment carries it as
 * customer_email; a 2026-11-25 membership carries none (only the legacy shape's user.email).
 */
function buyerEmailOf(data: Json): string | null {
  return asString(data.customer_email) ?? asString(asRecord(data.user)?.email);
}

/** The membership a payment belongs to: membership_id, else the legacy membership.id. */
function paymentMembershipIdOf(data: Json): string | null {
  return asString(data.membership_id) ?? asString(asRecord(data.membership)?.id);
}

interface MembershipPeriod {
  start: number | null;
  end: number | null;
}

function membershipPeriodOf(data: Json): MembershipPeriod {
  return {
    start: readWhopPeriodTime(data.current_period_start ?? data.renewal_period_start),
    end: readWhopPeriodTime(data.current_period_end ?? data.renewal_period_end),
  };
}

/** A status for a result string: Whop's statuses are lower-case words; anything else reads "unknown". */
function statusSlug(value: unknown): string {
  return typeof value === 'string' && /^[a-z_]{1,40}$/.test(value) ? value : 'unknown';
}

/* ------------------------------------------------------------------ */
/* Checkout metadata and its signature                                 */
/* ------------------------------------------------------------------ */

/**
 * The metadata every checkout configuration carries. Whop copies it onto the
 * payment and the membership. All values are strings. Browser-set metadata can
 * override a configuration's in Whop's embedded checkout, and account ids are
 * public (they are in image URLs), so only ltc_sig, made with a key derived from
 * SIGNING_MASTER_SECRET, makes ltc_user_id and ltc_replaces trustworthy.
 */
export interface WhopCheckoutMetadata {
  /** The account (u_...) that started the checkout. */
  ltc_user_id: string;
  /** The account's email: informational only, never trusted or signed. */
  ltc_email: string;
  ltc_item: WhopItem;
  /** The membership (mem_...) this purchase replaces (Starter to Pro), or "". */
  ltc_replaces: string;
  /** Hex HMAC-SHA256 of the fields above (signedMetadataText), keyed by metadataKey. */
  ltc_sig: string;
  [key: string]: string;
}

const METADATA_KEY_LABEL = 'whop-checkout-metadata-v1';

/** HMAC-SHA256(SIGNING_MASTER_SECRET, "whop-checkout-metadata-v1"): the key is used for nothing else. */
function metadataKey(env: Pick<Env, 'SIGNING_MASTER_SECRET'>): Promise<Uint8Array> {
  return hmacSha256(env.SIGNING_MASTER_SECRET, METADATA_KEY_LABEL);
}

/** The signed text. The variant id binds the signature to the plan the checkout sells. */
function signedMetadataText(userId: string, item: WhopItem, variantId: string, replaces: string): string {
  return `v1\n${userId}\n${item}\n${variantId}\n${replaces}`;
}

/**
 * Builds the signed metadata for a new checkout configuration of `item`.
 * `replaces` is the in-force membership a Starter-to-Pro purchase replaces (null
 * otherwise). Throws not_configured while the item's plan id or the master secret is missing.
 */
export async function signWhopCheckoutMetadata(
  env: Env,
  input: { userId: string; email: string; item: WhopItem; replaces?: string | null },
): Promise<WhopCheckoutMetadata> {
  const variantId = whopPlanId(env, input.item);
  if (!variantId || !env.SIGNING_MASTER_SECRET) throw new ApiError('not_configured', 'Checkout is not open yet.');
  const replaces = input.replaces ?? '';
  const sig = toHex(await hmacSha256(await metadataKey(env), signedMetadataText(input.userId, input.item, variantId, replaces)));
  return { ltc_user_id: input.userId, ltc_email: input.email, ltc_item: input.item, ltc_replaces: replaces, ltc_sig: sig };
}

export interface VerifiedCheckoutMetadata {
  userId: string;
  item: WhopItem;
  /** The membership the account owner chose to replace, or null. */
  replaces: string | null;
}

/** True when the metadata carries any of our ltc_ keys at all, valid or not. */
function hasCheckoutMetadata(metadata: unknown): boolean {
  const record = asRecord(metadata);
  return record !== null && Object.keys(record).some((key) => key.startsWith('ltc_'));
}

/**
 * The checkout metadata of an event, when it is ours and intact: every signed field
 * is a string, ltc_item is one of our items, the configured plan id of that item is
 * the event's variant id, and ltc_sig matches (constant-time compare). Null
 * otherwise, including metadata signed by another deployment's master secret.
 */
export async function verifiedCheckoutMetadata(
  env: Env,
  metadata: unknown,
  eventVariantId: string | null,
): Promise<VerifiedCheckoutMetadata | null> {
  const record = asRecord(metadata);
  if (!record || !env.SIGNING_MASTER_SECRET) return null;
  const { ltc_user_id: userId, ltc_item: item, ltc_sig: sig } = record;
  // A purchase that replaces nothing is signed with ltc_replaces "". Should Whop drop that empty value
  // on its way to the payment and the membership (its docs do not say it keeps it), a missing or null
  // one reads as "": the signature still decides, so metadata signed with a membership id cannot lose it.
  const replaces = record.ltc_replaces ?? '';
  if (typeof userId !== 'string' || userId === '' || typeof replaces !== 'string' || typeof sig !== 'string') return null;
  if (typeof item !== 'string' || !(WHOP_ITEMS as readonly string[]).includes(item)) return null;
  const variantId = whopPlanId(env, item as WhopItem);
  if (!variantId || variantId !== eventVariantId) return null;
  const expected = toHex(await hmacSha256(await metadataKey(env), signedMetadataText(userId, item as WhopItem, variantId, replaces)));
  if (!timingSafeEqual(sig, expected)) return null;
  return { userId, item: item as WhopItem, replaces: replaces === '' ? null : replaces };
}

/* ------------------------------------------------------------------ */
/* Entitlements                                                        */
/* ------------------------------------------------------------------ */

const PAYMENT_SUCCEEDED = 'payment.succeeded';
const PAYMENT_FAILED = 'payment.failed';
/** One state-based handler for all of them: Whop also delivers membership.activated as membership.updated. */
const MEMBERSHIP_EVENTS: readonly string[] = [
  'membership.activated',
  'membership.updated',
  'membership.deactivated',
  'membership.cancel_at_period_end_changed',
];
const REFUND_EVENTS: readonly string[] = ['refund.created', 'refund.updated'];
const DISPUTE_EVENTS: readonly string[] = ['dispute.created', 'dispute.updated'];

/** Every event type that is acted on here; everything else is acknowledged as ignored:unhandled. */
export const WHOP_HANDLED_EVENT_TYPES: readonly string[] = [PAYMENT_SUCCEEDED, PAYMENT_FAILED, ...MEMBERSHIP_EVENTS, ...REFUND_EVENTS, ...DISPUTE_EVENTS];

/**
 * The events to subscribe the Whop webhook to. membership.deactivated and
 * membership.cancel_at_period_end_changed are superseded by membership.updated:
 * handled if sent, not needed.
 */
export const WHOP_RECOMMENDED_EVENTS: readonly string[] = [
  PAYMENT_SUCCEEDED,
  PAYMENT_FAILED,
  'membership.activated',
  'membership.updated',
  ...REFUND_EVENTS,
  ...DISPUTE_EVENTS,
];

/**
 * Whop's access rule: active and trialing grant access, past_due is the grace period
 * after a failed payment (Whop retries, then cancels by default), and the older
 * `canceling` is an active membership set to end with its period.
 */
const ENTITLED_STATUSES: readonly string[] = ['active', 'trialing', 'past_due', 'canceling'];
const ENDED_STATUSES: readonly string[] = ['canceled', 'expired'];

/**
 * Whether the subscription mirrored on an account (a Whop membership or a Paddle
 * subscription) is in force at `now`: it has an id, its status keeps the plan
 * (ENTITLED_STATUSES, which holds all of Paddle's entitled statuses too), and a
 * scheduled cancellation has not taken effect yet. While it is, the webhook lets
 * another membership take its place only through a signed ltc_replaces naming it,
 * so the dashboard's checkout (src/routes/dashboard.ts) decides what an account may
 * buy from this same test: it never starts a purchase the webhook would ignore. That
 * holds at the click; a link stays payable after it, so the account keeps only its
 * newest plan link open (replaceOpenPlanCheckout) and a paid one is closed by its first
 * payment (closePaidCheckoutLink): the double-checkout rule at applyMembership.
 */
export function subscriptionInForce(user: Pick<UserRow, 'paddle_subscription_id' | 'subscription_status' | 'cancel_at'>, now: number): boolean {
  return (
    user.paddle_subscription_id !== null &&
    user.subscription_status !== null &&
    ENTITLED_STATUSES.includes(user.subscription_status) &&
    (user.cancel_at === null || now < user.cancel_at)
  );
}

/** How long the webhook waits for one Whop call (a cancel, a link deletion); Whop wants an answer within 5 s. */
export const REPLACED_MEMBERSHIP_CANCEL_TIMEOUT_MS = 2_500;

/* ------------------------------------------------------------------ */
/* Notes kept between deliveries                                       */
/* ------------------------------------------------------------------ */

/**
 * What the Whop integration must remember beyond one delivery or one click. There is deliberately
 * no migration (README "Billing provider switch"), so these are rows of webhook_events whose
 * event_id starts with "ltc:" (Whop's webhook-ids are msg_..., Paddle's event ids evt_...: neither
 * can collide):
 *
 *   ltc:whop_refund:<pay_id>:<refund_id>  a succeeded refund of a top-up payment; result "<amount>:<currency>",
 *                                          prefixed "full:" when it completed a refund of the whole payment
 *                                          (notes written before 2026-11-25 carry no ":<currency>")
 *   ltc:whop_payment:<pay_id>             a top-up payment's total as credited: "<total>:<currency>", for a
 *                                          later refund that does not state the payment's total
 *   ltc:whop_dispute:<pay_id>             a lost (or prevented) dispute of a top-up not credited yet
 *   ltc:whop_cancel:<mem_id>              a replaced membership whose period-end cancel has not reached
 *                                          Whop yet (runWhopPendingCancels retries it daily)
 *   ltc:whop_checkout:<user id>           the account's newest Starter/Pro checkout configuration (ch_...)
 *
 * event_type is "ltc.<kind>", processed_at is set (a note is not an unfinished delivery), and user_id
 * names the account where it is known, so the 90-day cleanup and account deletion remove notes like
 * any other row. A note is read by its key, or by a key range on the primary key.
 */
const NOTE = { refund: 'whop_refund', payment: 'whop_payment', dispute: 'whop_dispute', cancel: 'whop_cancel', checkout: 'whop_checkout' } as const;
type NoteKind = (typeof NOTE)[keyof typeof NOTE];

interface NoteRow {
  event_id: string;
  user_id: string | null;
  result: string | null;
}

export const noteId = (kind: NoteKind, ...parts: string[]): string => `ltc:${kind}:${parts.join(':')}`;

async function writeNote(db: D1Database, kind: NoteKind, id: string, value: string, userId: string | null, now: number): Promise<void> {
  await run(
    db,
    `INSERT INTO webhook_events (event_id, event_type, received_at, processed_at, user_id, result)
     VALUES (?1, ?2, ?3, ?3, ?4, ?5)
     ON CONFLICT (event_id) DO UPDATE SET received_at = excluded.received_at, processed_at = excluded.processed_at,
       user_id = COALESCE(excluded.user_id, webhook_events.user_id), result = excluded.result`,
    id,
    `ltc.${kind}`,
    now,
    userId,
    value,
  );
}

const readNote = (db: D1Database, id: string): Promise<NoteRow | null> =>
  first<NoteRow>(db, 'SELECT event_id, user_id, result FROM webhook_events WHERE event_id = ?1', id);

/** The notes whose key starts with `prefix` (which ends in ":"): a range on the primary key (";" follows ":"). */
const notesUnder = (db: D1Database, prefix: string): Promise<NoteRow[]> =>
  all<NoteRow>(db, 'SELECT event_id, user_id, result FROM webhook_events WHERE event_id > ?1 AND event_id < ?2 ORDER BY event_id', prefix, `${prefix.slice(0, -1)};`);

interface RefundNote {
  event_id: string;
  /** Refunded, in major units of `currency`; null when the note cannot be read. */
  amount: number | null;
  /** Null for a note written before refund notes named their currency. */
  currency: string | null;
  /** The refund completed a refund of the whole payment. */
  full: boolean;
}

const refundNoteValue = (whole: boolean, amount: number, currency: string | null): string => `${whole ? 'full:' : ''}${amount}${currency ? `:${currency}` : ''}`;

/** The succeeded refunds noted for a payment. */
async function refundNotes(db: D1Database, paymentId: string): Promise<RefundNote[]> {
  return (await notesUnder(db, `${noteId(NOTE.refund, paymentId)}:`)).map(({ event_id, result }) => {
    const value = result ?? '';
    const match = /^(full:)?(-?\d+(?:\.\d+)?)(?::([a-z_]{1,16}))?$/.exec(value);
    return { event_id, full: value.startsWith('full:'), amount: match ? Number(match[2]) : null, currency: match?.[3] ?? null };
  });
}

/** What `notes` add up to in `currency`; a note without a currency counts in any (as it did when it was written). */
const refundedIn = (notes: readonly RefundNote[], currency: string | null): number =>
  notes.filter((note) => currency === null || note.currency === null || note.currency === currency).reduce((sum, note) => sum + (note.amount ?? 0), 0);

/* ------------------------------------------------------------------ */
/* Finding the account                                                 */
/* ------------------------------------------------------------------ */

interface ResolvedUser {
  user: BillingUser;
  /** How the account was found: only `metadata` may authorise a replacement. */
  via: 'metadata' | 'membership' | 'whop_user' | 'email';
  metadata: VerifiedCheckoutMetadata | null;
}

/**
 * Stores the Whop user who paid (user_...) on the account, as its billing customer, only when it
 * surely is the account's owner: the event's buyer email is the account's email (the dashboard's
 * checkout prefills it). A checkout link can be opened by someone else (it is reusable, and the
 * prefilled email can be changed), and a stored Whop user finds that user's later purchases without
 * our metadata (resolveUser path 3): so a gift, a colleague paying, or a shared browser signed in to
 * another Whop account never binds that person's Whop user to this account. The trade-off: an owner
 * who types another email at checkout is not backfilled; a membership is still found by its id.
 * Never replaces a stored id, and never takes one another account holds (adoptCustomerSql's rule).
 */
async function adoptWhopBuyer(db: D1Database, whopUserId: string | null, userId: string, buyerEmail: string | null): Promise<void> {
  const email = normalizeEmail(buyerEmail);
  if (!whopUserId || !email) return;
  await run(
    db,
    `UPDATE users SET paddle_customer_id = ?1 WHERE id = ?2 AND email = ?3 AND paddle_customer_id IS NULL
       AND NOT EXISTS (SELECT 1 FROM users AS other WHERE other.paddle_customer_id = ?1 AND other.id <> ?2)`,
    whopUserId,
    userId,
    email,
  );
}

/**
 * The account an event belongs to, tried in this order:
 *   1. the verified checkout metadata's ltc_user_id;
 *   2. the stored membership id (users.paddle_subscription_id) = the event's membership;
 *   3. the stored Whop user (users.paddle_customer_id) = the event's buyer;
 *   4. in production only, and only for an event with no ltc_ metadata at all (a
 *      purchase made on Whop's own store page, say): the account whose email is the
 *      buyer's. Metadata that is ours but does not verify (another deployment's, or
 *      forged) rules this out. A match found this way never replaces a plan in force,
 *      because only path 1 can authorise a replacement. At 2026-11-25 only a payment
 *      names the buyer's email (customer_email), a membership never does: so a store
 *      purchase reaches its plan through the payment (applyMembershipOfPayment).
 * With `adopt` (every event but payment.failed: a failed attempt proves nothing about who
 * pays) the Whop user id is then stored on the account when adoptWhopBuyer allows it.
 */
async function resolveUser(
  env: Env,
  db: D1Database,
  data: Json,
  membershipId: string | null,
  variantId: string | null,
  options: { adopt: boolean } = { adopt: true },
): Promise<ResolvedUser | null> {
  const metadata = await verifiedCheckoutMetadata(env, data.metadata, variantId);
  const whopUserId = whopUserIdOf(data);
  const paths: Array<[ResolvedUser['via'], UserKey, string | null]> = [
    ['metadata', 'id', metadata?.userId ?? null],
    ['membership', 'paddle_subscription_id', membershipId],
    ['whop_user', 'paddle_customer_id', whopUserId],
  ];
  if (env.ENVIRONMENT === 'production' && !hasCheckoutMetadata(data.metadata)) {
    paths.push(['email', 'email', normalizeEmail(buyerEmailOf(data))]);
  }
  for (const [via, column, value] of paths) {
    const user = await findUser(db, [[column, value]]);
    if (!user) continue;
    if (options.adopt) await adoptWhopBuyer(db, whopUserId, user.id, buyerEmailOf(data));
    return { user, via, metadata };
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Payments                                                            */
/* ------------------------------------------------------------------ */

/**
 * A refund (or several adding up to the whole payment) or a lost dispute of this payment came before it.
 * Refunds are added up in one currency at a time and compared with a total in that currency: the
 * payment's `total` (at 2026-11-25 in the settlement currency) for refunds in its currency or noted
 * without one, else its `presentment_total` (the currency the buyer saw) for refunds in that one. A
 * refund in neither currency counts only when it was noted as a whole refund ("full:"), and is logged.
 */
async function stoppedBeforeCredit(db: D1Database, paymentId: string, data: Json): Promise<boolean> {
  if (await readNote(db, noteId(NOTE.dispute, paymentId))) return true;
  const refunds = await refundNotes(db, paymentId);
  if (refunds.length === 0) return false;
  if (refunds.some((note) => note.full)) return true;
  const total = readWhopMoney(data.total);
  const currency = moneyCurrencyOf(data.total, data.currency);
  const presented = readWhopMoney(data.presentment_total);
  const presentedCurrency = moneyCurrencyOf(data.presentment_total, undefined);
  if (total !== null && refundedIn(refunds, currency) >= total - 0.005) return true;
  if (presented !== null && presentedCurrency !== null && presentedCurrency !== currency) {
    if (refunds.filter((note) => note.currency === presentedCurrency).reduce((sum, note) => sum + (note.amount ?? 0), 0) >= presented - 0.005) return true;
  }
  const strays = refunds.filter((note) => currency !== null && note.currency !== null && note.currency !== currency && note.currency !== presentedCurrency);
  if (strays.length > 0) {
    console.error(`whop: refunds of ${paymentId} in ${strays.map((note) => note.currency).join(', ')} match neither the payment's currency (${currency ?? 'none'}) nor the one presented (${presentedCurrency ?? 'none'}), so they are not counted against its total`);
  }
  return false;
}

/**
 * payment.succeeded. A top-up is credited here, and only here, with the payment id as
 * its idempotency key, on every plan (top-ups need no subscription). Whop does not deliver
 * in order, so a refund or a lost dispute of this payment may have come first: the top-up is
 * then recorded already stopped (refunded_at set), never usable. The top-up's total is noted
 * (ltc:whop_payment) for a later refund that does not state it. A plan payment records the
 * account; the first payment of a subscription bought through our checkout closes its link
 * (closePaidCheckoutLink), and one found any other way applies its membership when the account
 * does not hold it yet (applyMembershipOfPayment). Otherwise memberships drive the plan.
 */
async function applyPaymentSucceeded(env: Env, db: D1Database, data: Json, now: number): Promise<ApplyResult> {
  const variantId = readWhopVariantId(data);
  const item = whopItemForPlanId(env, variantId);
  if (!item || !variantId) return { result: 'ignored:unknown_plan' };
  // The payment id is the top-up's idempotency key, so a top-up payment without one is not credited.
  const topupPaymentId = item === 'topup' ? asString(data.id) : null;
  if (item === 'topup' && !topupPaymentId) return { result: 'ignored:malformed' };

  const resolved = await resolveUser(env, db, data, paymentMembershipIdOf(data), variantId);
  if (!resolved) return { result: 'ignored:no_user' };
  const userId = resolved.user.id;
  if (!topupPaymentId) {
    const result = await closePaidCheckoutLink(env, data, resolved);
    return (await applyMembershipOfPayment(env, db, data, variantId, resolved, now)) ?? { result, userId };
  }

  // Noted before the credit, so a delivery that fails after it notes it again on Whop's retry.
  const total = readWhopMoney(data.total);
  const currency = moneyCurrencyOf(data.total, data.currency);
  if (total !== null && currency !== null) await writeNote(db, NOTE.payment, noteId(NOTE.payment, topupPaymentId), `${total}:${currency}`, userId, now);
  const credit = { userId, transactionId: topupPaymentId, images: topupUnits(data, variantId) * TOPUP.images, now };
  // Both ignored: results here are by design (no alert): refunded_before_credit, the buyer has the money
  // back (a refund or lost dispute came first); already_credited, this payment's top-up exists already
  // (a retry after a failure that came after the credit), so the buyer has it.
  if (await stoppedBeforeCredit(db, topupPaymentId, data)) {
    return { result: (await creditRefundedTopup(db, credit)) ? 'ignored:refunded_before_credit' : 'ignored:already_credited', userId, expected: true };
  }
  return (await creditTopup(db, credit)) ? { result: 'ok', userId } : { result: 'ignored:already_credited', userId, expected: true };
}

/**
 * A Starter or Pro payment found without our metadata (a purchase on Whop's store page, found in
 * production by the buyer's email, or by a stored Whop user) whose membership the account does
 * not hold yet. At 2026-11-25 a membership names its buyer only by user_id, never by email, and
 * Whop does not deliver in order, so its membership events may have come first and found nobody
 * (ignored:no_user, which Whop does not retry), or may find nobody after this payment (when the
 * account already holds another billing customer, adoptWhopBuyer stores no Whop user). So, as
 * Whop's guide says ("read the current state from the API"), the membership is read
 * (GET /memberships/{id}) and applied to the account this payment found, under the same rules as a
 * membership event (applyMembershipTo): found this way it can start a plan but never replace one in
 * force. Once applied, the account holds the membership id, and its later events find it.
 *
 * Null when there is nothing to read (our checkout's payment, a renewal of the membership the account
 * holds, a payment with no membership id). A read that may succeed later (a timeout, Whop unreachable,
 * a 429 or a 5xx) throws, so the delivery answers 500 and Whop retries it. A read Whop refuses (any
 * other 4xx, such as a 403 for a key without member:basic:read, or a 404) or one without WHOP_API_KEY
 * is logged instead (ok:subscription_payment:membership_unread): retrying it for three days would only
 * risk Whop disabling the webhook.
 */
async function applyMembershipOfPayment(
  env: Env,
  db: D1Database,
  data: Json,
  variantId: string,
  resolved: ResolvedUser,
  now: number,
): Promise<ApplyResult | null> {
  const membershipId = paymentMembershipIdOf(data);
  if (resolved.via === 'metadata' || !membershipId?.startsWith('mem_') || resolved.user.paddle_subscription_id === membershipId) return null;
  const userId = resolved.user.id;
  let membership: Json;
  try {
    membership = await readWhopMembership(env, membershipId, REPLACED_MEMBERSHIP_CANCEL_TIMEOUT_MS);
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    // Whop answering at all with a 4xx (other than 429) is permanent: a retry would get the same 403
    // or 404 for about three days, and an endpoint whose deliveries all fail for 72 hours is disabled
    // (Whop's webhooks guide). Only a timeout, an unreachable Whop, a 429 or a 5xx is worth Whop's retry.
    const whopStatus = asRecord(error.details)?.whop_status;
    const refused = typeof whopStatus === 'number' && whopStatus >= 400 && whopStatus < 500 && whopStatus !== 429;
    if (error.code !== 'not_configured' && !refused) throw error;
    const why = refused ? `which Whop refused to read (${whopStatus}: the API key needs member:basic:read)` : 'which cannot be read without WHOP_API_KEY';
    console.error(`whop: payment ${asString(data.id) ?? 'unknown'} of ${userId} belongs to ${membershipId}, ${why}; its plan waits for a membership event`);
    return { result: 'ok:subscription_payment:membership_unread', userId };
  }
  const fields = readMembership(env, membership, null);
  if ('result' in fields || fields.membershipId !== membershipId || fields.variantId !== variantId || whopUserIdOf(membership) !== whopUserIdOf(data)) {
    console.error(`whop: ${membershipId}, read for payment ${asString(data.id) ?? 'unknown'} of ${userId}, is not that payment's membership of ${variantId} (or cannot be read), so it is not applied`);
    return { result: 'ok:subscription_payment:membership_mismatch', userId };
  }
  const outcome = await applyMembershipTo(env, db, membership, fields, resolved, now);
  return outcome.result === 'ok' ? { result: 'ok:subscription_payment:membership_applied', userId } : outcome;
}

/**
 * The first payment of a Starter or Pro membership bought through our checkout (our verified
 * metadata, so the configuration is one the dashboard created, never a link the owner made in
 * Whop) deletes that checkout configuration, so a paid link cannot be paid a second time: a second
 * membership next to the first would be ignored as another subscription once the money is taken.
 * Renewals are left alone: billing_reason subscription_cycle, or subscription_update (Whop records
 * some renewals that way), or a charge made off_session (checkout_surface: "off_session for a
 * subscription renewal"), none of which is a payment through a checkout link. Best effort, never
 * fails the delivery.
 */
async function closePaidCheckoutLink(env: Env, data: Json, resolved: ResolvedUser): Promise<string> {
  const configurationId = asString(data.checkout_configuration_id);
  const renewal = data.billing_reason === 'subscription_cycle' || data.billing_reason === 'subscription_update' || data.checkout_surface === 'off_session';
  if (!configurationId?.startsWith('ch_') || resolved.via !== 'metadata' || renewal) return 'ok:subscription_payment';
  try {
    await deleteWhopCheckoutConfiguration(env, configurationId, REPLACED_MEMBERSHIP_CANCEL_TIMEOUT_MS);
    return 'ok:subscription_payment';
  } catch (error) {
    console.error(`whop: the paid checkout link ${configurationId} could not be deleted, so it can be paid again; delete it in the Whop dashboard: ${describeError(error)}`);
    return 'ok:subscription_payment:link_kept';
  }
}

/** payment.failed changes nothing: a failed renewal reaches the plan as a past_due membership, and Whop retries. */
async function applyPaymentFailed(env: Env, db: D1Database, data: Json): Promise<ApplyResult> {
  // No adoption: whoever tried and failed to pay has not shown that the account is theirs.
  const resolved = await resolveUser(env, db, data, paymentMembershipIdOf(data), readWhopVariantId(data), { adopt: false });
  return resolved ? { result: 'ok:payment_failed', userId: resolved.user.id } : { result: 'ignored:no_user' };
}

const describeError = (error: unknown): string =>
  error instanceof ApiError ? `${error.message} ${JSON.stringify(error.details ?? {})}` : String(error);

/* ------------------------------------------------------------------ */
/* Memberships                                                         */
/* ------------------------------------------------------------------ */

/**
 * Asks Whop to end a replaced membership with its paid period (never at once). Never fails the
 * delivery. On a failure the membership is noted (ltc:whop_cancel:<mem_id>) and the result names
 * it: runWhopPendingCancels retries it from the daily cron and emails the owner while it still fails.
 */
async function cancelReplacedMembership(env: Env, db: D1Database, userId: string, membershipId: string, now: number): Promise<string> {
  if (!membershipId.startsWith('mem_')) return 'ok:replaced:old_not_whop';
  try {
    await cancelWhopMembershipAtPeriodEnd(env, membershipId, REPLACED_MEMBERSHIP_CANCEL_TIMEOUT_MS);
    return 'ok:replaced';
  } catch (error) {
    console.error(`whop: the replaced membership ${membershipId} could not be set to cancel at period end; the daily retry tries again: ${describeError(error)}`);
    await writeNote(db, NOTE.cancel, noteId(NOTE.cancel, membershipId), 'pending', userId, now).catch((noteError: unknown) =>
      console.error(`whop: the pending cancel of ${membershipId} could not be noted; cancel it in the Whop dashboard: ${String(noteError)}`),
    );
    return `ok:replaced:cancel_failed:${membershipId}`;
  }
}

/**
 * One handler for every membership event: state is driven by `data.status`, not by
 * the event name. Memberships of the top-up are one-time purchases (status
 * `completed`) and never touch the plan.
 *
 * Which membership an account's plan follows (the double-checkout rule):
 *   - the membership it holds, while that is in force, whatever else is paid;
 *   - a higher plan replaces it (Starter to Pro) only when the account owner started that
 *     purchase from the dashboard to replace exactly it (signed ltc_replaces naming it); the
 *     replaced membership is then set to end with its paid period;
 *   - a second membership of the same plan, or a lower plan while a higher one is in force, is
 *     ignored (other_subscription) and must be refunded by hand; the dashboard keeps it from
 *     happening: one open plan checkout link per account (a new one deletes the one before), and a
 *     paid link is deleted by its first payment (closePaidCheckoutLink, replaceOpenPlanCheckout);
 *   - a late event of a membership the account has since replaced never brings it back.
 */
async function applyMembership(env: Env, db: D1Database, event: WhopEvent, now: number): Promise<ApplyResult> {
  const fields = readMembership(env, event.data, event.timestamp);
  if ('result' in fields) return fields;
  const resolved = await resolveUser(env, db, event.data, fields.membershipId, fields.variantId);
  // By design when the membership has ended: the end of a membership no account holds (an account deleted
  // after its period-end cancel, GO-LIVE.md section 8) can neither charge nor be served. One still in force
  // or renewing that reaches no account is a buyer charged and not served: alert.
  if (!resolved) return ENDED_STATUSES.includes(fields.status) ? { result: 'ignored:no_user', expected: true } : { result: 'ignored:no_user' };
  return applyMembershipTo(env, db, event.data, fields, resolved, now);
}

/** What a membership (an event's `data`, or GET /memberships/{id}) says, as applyMembershipTo needs it. */
interface MembershipFields {
  membershipId: string;
  status: string;
  variantId: string;
  item: PaidPlanId;
  /** The membership's updated_at, else the envelope time: the ordering time. */
  orderTime: number;
}

/** The membership's fields, or the result for one that is not a Starter/Pro membership or cannot be read. */
function readMembership(env: Env, data: Json, envelopeTime: string | null): MembershipFields | ApplyResult {
  const variantId = readWhopVariantId(data);
  const item = whopItemForPlanId(env, variantId);
  // Every top-up purchase makes a membership of the top-up plan; the top-up is credited from its payment.
  if (item === 'topup') return { result: 'ignored:topup_membership', expected: true };
  if (!item || !variantId) return { result: 'ignored:unknown_plan' };
  const membershipId = asString(data.id);
  const status = asString(data.status);
  // Without a time the ordering guard cannot place the event, so it is not applied.
  const orderTime = parseWhopTime(data.updated_at) ?? parseWhopTime(envelopeTime);
  if (!membershipId || !status || orderTime === null) return { result: 'ignored:malformed' };
  return { membershipId, status, variantId, item, orderTime };
}

/** Applies a membership to the account it was found for (`resolved`), under the rules above. */
async function applyMembershipTo(env: Env, db: D1Database, data: Json, fields: MembershipFields, resolved: ResolvedUser, now: number): Promise<ApplyResult> {
  const { membershipId, status, variantId, item, orderTime } = fields;
  const { user } = resolved;
  const ok = (result = 'ok'): ApplyResult => ({ result, userId: user.id });
  const ignored = (reason: string): ApplyResult => ({ result: `ignored:${reason}`, userId: user.id });
  /** An ignored: result that a normal flow produces by design: the owner is not alerted (see "Alerts"). */
  const expected = (reason: string): ApplyResult => ({ ...ignored(reason), expected: true });
  // The period-end flag of this membership itself: one that ends with its period renews no more.
  const endsWithPeriod = data.cancel_at_period_end === true || status === 'canceling';
  /**
   * ignored:stale against the account as it is (`current`). By design (not alerted) when a normal flow
   * explains it: an older event of the membership the account holds, of a membership that has ended or
   * ends with its period, or of any membership while another plan is in force (the late events of the
   * Starter an upgrade replaced). Otherwise a renewing membership the account does not hold was not
   * applied while nothing is in force, for example a Starter bought after Pro's cancel took effect whose
   * events are older than Pro's end, applied first: alert.
   */
  const stale = (current: BillingUser): ApplyResult =>
    current.paddle_subscription_id === membershipId || !ENTITLED_STATUSES.includes(status) || endsWithPeriod || subscriptionInForce(current, now)
      ? expected('stale')
      : ignored('stale');

  // Whop does not deliver in order. As for Paddle the guard spans memberships: a late
  // "active" event of a membership the account has since replaced must not bring it back.
  if (user.subscription_event_at !== null && orderTime < user.subscription_event_at) return stale(user);

  const isCurrent = user.paddle_subscription_id === membershipId;
  // The older status `canceling` (an active membership set to end with its period) is stored as
  // `active` with cancel_at, the way the current shape reports a period-end cancel, so every
  // in-force test agrees on it: Paddle's webhook and the dashboard know only active, trialing and
  // past_due, and would otherwise count such a member as having nothing in force.
  const storedStatus = status === 'canceling' ? 'active' : status;
  // customerId null: the Whop user id was already stored by resolveUser when the account had
  // none, and a billing customer the account already holds (a Paddle one, say) is kept.
  const mirrored: MirroredSubscription = { customerId: null, subscriptionId: membershipId, status: storedStatus, priceId: variantId, occurredAt: orderTime };

  if (ENDED_STATUSES.includes(status)) {
    // The end of an old membership must not take the plan away from an account on a newer one.
    // By design: the replaced Starter of an upgrade ends with its period, a second membership ends.
    if (!isCurrent && user.paddle_subscription_id !== null) return expected('other_subscription');
    // revokePlan refuses an event older than the account's last one, or one that lost a race to a newer write (another membership is ruled out above).
    return (await revokePlan(db, user.id, mirrored)) ? ok() : expected('stale');
  }
  if (!ENTITLED_STATUSES.includes(status)) return ignored('unknown_status');

  // While the mirrored subscription is in force another membership takes its place only
  // when the account owner started this purchase to replace exactly it (Starter to Pro):
  // signed metadata, found by that metadata, naming the stored membership. Anything
  // else would let anyone buy a plan for a public account id, have it replace the
  // customer's own, and cancel it again; it also stops late events of an old membership.
  let replaced: string | null = null;
  if (!isCurrent && subscriptionInForce(user, now)) {
    // paddle_subscription_id is not null here (subscriptionInForce), so equality means ltc_replaces named it.
    if (resolved.via !== 'metadata' || resolved.metadata?.replaces !== user.paddle_subscription_id) {
      // By design when this membership ends with its period: the replaced Starter of an upgrade, which the
      // Worker sets to cancel at period end (its membership.updated says so). One that keeps renewing is a
      // second plan the buyer pays for and does not get, or a replaced one whose cancel did not hold: alert.
      return endsWithPeriod ? expected('other_subscription') : ignored('other_subscription');
    }
    replaced = user.paddle_subscription_id;
  }

  const period = membershipPeriodOf(data);
  const cancelAt = endsWithPeriod ? period.end : null;
  const granted = await grantPlan(
    db,
    user.id,
    mirrored,
    item,
    period.start !== null && period.end !== null ? { start: period.start, end: period.end } : null,
    cancelAt,
  );
  // A newer event of this account was applied between the read above and this write: judged against
  // the account as that write left it (by design when it was this membership's, or another plan is now in force).
  if (!granted) {
    // A failed re-read must not turn the answer into an error: it stays ignored:stale, and alerts (unknown which case it is).
    const current = await findUser(db, [['id', user.id]]).then(
      (row) => row,
      () => undefined,
    );
    if (current === undefined) return ignored('stale');
    return current ? stale(current) : expected('stale');
  }
  return replaced === null ? ok() : ok(await cancelReplacedMembership(env, db, user.id, replaced, now));
}

/* ------------------------------------------------------------------ */
/* Refunds and disputes                                                */
/* ------------------------------------------------------------------ */

/** The top-up bought by a payment, if that payment bought one. */
function topupOfPayment(db: D1Database, paymentId: string | null): Promise<Pick<TopupRow, 'user_id'> | null> {
  if (!paymentId) return Promise.resolve(null);
  return first<Pick<TopupRow, 'user_id'>>(db, 'SELECT user_id FROM topups WHERE paddle_transaction_id = ?1', paymentId);
}

/**
 * The key of a top-up payment's note (ltc:whop_payment) is this prefix and the payment id. GET /api/me reads
 * the notes with it for the dashboard's purchase history (src/routes/dashboard.ts); like every note, one is
 * deleted by the 90-day cleanup of webhook_events, and the history then shows that purchase without its amount.
 */
export const WHOP_PAYMENT_NOTE_PREFIX = noteId(NOTE.payment, '');

/** A top-up payment note's "<total>:<currency>" as numbers and a lower-case code; null for anything else. */
export function parsePaymentNote(result: string | null | undefined): { amount: number; currency: string } | null {
  const match = /^(\d+(?:\.\d+)?):([a-z_]{1,16})$/.exec(result ?? '');
  return match ? { amount: Number(match[1]), currency: match[2]! } : null;
}

/** The total a credited top-up payment was noted with (ltc:whop_payment), when it is in `currency`. */
async function creditedTotal(db: D1Database, paymentId: string, currency: string | null): Promise<number | null> {
  const noted = parsePaymentNote((await readNote(db, noteId(NOTE.payment, paymentId)))?.result);
  return noted && currency !== null && noted.currency === currency ? noted.amount : null;
}

/**
 * refund.created / refund.updated: the legacy refund shape (RefundLegacy), which refund events still
 * carry at 2026-11-25, inside the pinned envelope. Only succeeded refunds that add up to the whole top-up
 * payment stop the top-up: one full refund, or several partial ones (Whop allows refunding a payment
 * several times up to its full amount), each refund counted once by its id however many events
 * report it. Less than the whole leaves the top-up alone, since the customer still paid for the
 * images. Whop can refund on its own (dispute alerts, fraud), so a refund may arrive without anyone
 * here asking for it, and, Whop not delivering in order, before the payment.succeeded of a top-up:
 * that refund is recognised by the plan of the payment it carries and noted, so the top-up is
 * credited already stopped (applyPaymentSucceeded). Plan refunds reach the plan as membership events.
 *
 * Every succeeded refund of a top-up is noted with its amount and currency (both required), so later
 * refunds and the payment can count it. Whether it completes the whole is decided against the refund's
 * own payment.total, which RefundLegacy allows to be null (its 2026-11-25 example has null); then
 * against the total noted when the top-up was credited, in the refund's currency; and with neither (a
 * refund before its payment) the payment decides when it arrives (ok:refund_noted). A credited top-up
 * whose total cannot be had is left alone and logged (ignored:refund_total_unknown).
 */
async function applyRefund(env: Env, db: D1Database, data: Json, now: number): Promise<ApplyResult> {
  if (data.status !== 'succeeded') return { result: `ignored:refund_${statusSlug(data.status)}` };
  const payment = asRecord(data.payment);
  const paymentId = asString(payment?.id) ?? asString(data.payment_id);
  if (!paymentId) return { result: 'ignored:not_topup' };
  const topup = await topupOfPayment(db, paymentId);
  // Without a payment object a refund can be told a top-up's only by the top-up it names.
  if (!topup && whopItemForPlanId(env, variantOf(payment)) !== 'topup') return { result: 'ignored:not_topup' };
  const userId = topup?.user_id;

  const amount = readWhopMoney(data.amount);
  // A stated total that is not a number cannot be read; a missing or null one is looked up instead.
  const stated = payment?.total ?? null;
  const statedTotal = readWhopMoney(stated);
  if (amount === null || (stated !== null && statedTotal === null)) return { result: 'ignored:refund_amount_unknown', userId };
  const currency = currencyOf(data.currency);
  const total = statedTotal ?? (topup ? await creditedTotal(db, paymentId, currency) : null);
  const refundNote = noteId(NOTE.refund, paymentId, asString(data.id) ?? 'unknown');
  const others = (await refundNotes(db, paymentId)).filter((note) => note.event_id !== refundNote);
  const whole = total !== null && amount + refundedIn(others, currency) >= total - 0.005;
  await writeNote(db, NOTE.refund, refundNote, refundNoteValue(whole, amount, currency), userId ?? null, now);
  if (!topup) return { result: whole ? 'ok:refunded_before_credit' : total === null ? 'ok:refund_noted' : 'ignored:partial_refund' };
  if (total === null) {
    console.error(`whop: refund ${asString(data.id) ?? 'unknown'} of top-up payment ${paymentId} (${amount} ${currency ?? 'in no currency'}) states no payment total, and none was noted in that currency, so the top-up is left alone; if the whole payment was refunded, set topups.refunded_at by hand`);
    return { result: 'ignored:refund_total_unknown', userId };
  }
  if (!whole) return { result: 'ignored:partial_refund', userId };
  const refunded = await markTopupRefunded(db, paymentId, now);
  return { result: refunded ? 'ok' : 'ignored:already_refunded', userId };
}

/**
 * dispute.created / dispute.updated: a lost dispute (or a prevented one, which settles like
 * lost) stops the top-up; one that arrives before the top-up's payment.succeeded (a top-up by
 * its variant) is noted, so the top-up is credited already stopped.
 */
async function applyDispute(env: Env, db: D1Database, data: Json, now: number): Promise<ApplyResult> {
  if (data.status !== 'lost' && data.status !== 'prevented') return { result: `ignored:dispute_${statusSlug(data.status)}` };
  const paymentId = asString(asRecord(data.payment)?.id) ?? asString(data.payment_id);
  if (!paymentId) return { result: 'ignored:not_topup' };
  const topup = await topupOfPayment(db, paymentId);
  if (!topup) {
    if (whopItemForPlanId(env, readWhopVariantId(data)) !== 'topup') return { result: 'ignored:not_topup' };
    await writeNote(db, NOTE.dispute, noteId(NOTE.dispute, paymentId), statusSlug(data.status), null, now);
    return { result: 'ok:disputed_before_credit' };
  }
  const refunded = await markTopupRefunded(db, paymentId, now);
  return { result: refunded ? 'ok' : 'ignored:already_refunded', userId: topup.user_id };
}

/**
 * Applies one verified webhook event. Safe to call again for the same event:
 * membership writes are plain mirrors under the ordering guard, top-ups are
 * unique per payment, and notes are keyed. Events of another Whop business (when
 * WHOP_COMPANY_ID is set) are ignored whatever their type.
 */
export async function applyWhopEvent(env: Env, db: D1Database, event: WhopEvent, now: number): Promise<ApplyResult> {
  const companyId = nonEmpty(env.WHOP_COMPANY_ID);
  if (companyId !== null && event.accountIds.some((id) => id !== companyId)) return { result: 'ignored:other_account' };
  if (event.type === PAYMENT_SUCCEEDED) return applyPaymentSucceeded(env, db, event.data, now);
  if (event.type === PAYMENT_FAILED) return applyPaymentFailed(env, db, event.data);
  if (MEMBERSHIP_EVENTS.includes(event.type)) return applyMembership(env, db, event, now);
  if (REFUND_EVENTS.includes(event.type)) return applyRefund(env, db, event.data, now);
  if (DISPUTE_EVENTS.includes(event.type)) return applyDispute(env, db, event.data, now);
  return { result: 'ignored:unhandled' };
}

/* ------------------------------------------------------------------ */
/* Open checkout links                                                 */
/* ------------------------------------------------------------------ */

/**
 * Keeps at most one open Starter/Pro checkout link per account. A checkout configuration is
 * reusable and stays payable until it is deleted, and the dashboard decides what an account may
 * buy at the moment of the click: an abandoned link paid days later, while another plan is in
 * force, would take the money for a membership the webhook ignores. So each new plan link
 * (`configurationId`, already created) is noted for the account, and the one noted before it is
 * deleted. Top-up links are not tracked: paying one twice credits twice. Best effort: a failure
 * is logged and never fails the checkout.
 */
export async function replaceOpenPlanCheckout(env: Env, db: D1Database, userId: string, configurationId: string, now: number): Promise<void> {
  const id = noteId(NOTE.checkout, userId);
  try {
    const previous = (await readNote(db, id))?.result ?? null;
    await writeNote(db, NOTE.checkout, id, configurationId, userId, now);
    if (previous && previous !== configurationId && previous.startsWith('ch_')) {
      await deleteWhopCheckoutConfiguration(env, previous, REPLACED_MEMBERSHIP_CANCEL_TIMEOUT_MS);
    }
  } catch (error) {
    console.error(`whop: the previous checkout link of ${userId} could not be closed, so it stays payable: ${describeError(error)}`);
  }
}

/* ------------------------------------------------------------------ */
/* Pending cancels (daily cron)                                        */
/* ------------------------------------------------------------------ */

/** Statuses in which a membership keeps renewing unless it is set to cancel at period end. */
const RENEWING_STATUSES: readonly string[] = ['active', 'trialing', 'past_due'];
/** Memberships retried per cron run, each with at most two Whop calls. */
export const WHOP_PENDING_CANCELS_PER_RUN = 25;
const PENDING_CANCEL_TIMEOUT_MS = 10_000;
export const WHOP_CANCEL_ALARM_SUBJECT = 'Link To Card: a replaced Whop membership is still renewing';

export interface WhopPendingCancelReport {
  /** Pending cancels looked at in this run. */
  checked: number;
  /** Set to end with their period now, or found ended or already set to end. */
  settled: number;
  /** Still pending after this run. */
  failed: string[];
  /** Whether the owner was emailed about them in this run. */
  alerted: boolean;
}

const escapeEmailHtml = (value: string): string => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function pendingCancelAlarmEmail(pending: ReadonlyArray<{ membershipId: string; userId: string | null }>, environment: string): EmailContent {
  const paragraphs = [
    `On ${environment || 'this deployment'}, ${pending.length === 1 ? 'a Whop membership that an upgrade replaced is' : `${pending.length} Whop memberships that upgrades replaced are`} still set to renew: the Worker could not set ${pending.length === 1 ? 'it' : 'them'} to cancel at the end of the paid period, at the upgrade or in the daily retry.`,
    ...pending.map(({ membershipId, userId }) => `${membershipId} (account ${userId ?? 'unknown'})`),
    "In the Whop dashboard, set each one to cancel at the end of its period (never at once), and refund any renewal it charged after the upgrade. The account's dashboard told the buyer it would not renew. The daily retry keeps trying, and this email is sent at most once per UTC day while any is still pending.",
  ];
  return {
    subject: WHOP_CANCEL_ALARM_SUBJECT,
    text: `${paragraphs.join('\n\n')}\n`,
    html:
      '<!doctype html><html lang="en"><head><meta charset="utf-8"></head><body style="font-family:sans-serif;font-size:15px;line-height:1.5;color:#111827">' +
      paragraphs.map((paragraph) => `<p>${escapeEmailHtml(paragraph)}</p>`).join('') +
      '</body></html>',
  };
}

/**
 * Daily (src/index.ts scheduled): retries the period-end cancel of every replaced membership whose
 * cancel failed at the upgrade (ltc:whop_cancel notes). For each: a membership the account still
 * holds is never cancelled (the note is dropped); otherwise Whop is asked for its state, and one
 * that still renews (active, trialing or past_due without cancel_at_period_end) is set to cancel at
 * period end (never at once). A settled one loses its note, and the delivery that failed it is
 * re-labelled ok:replaced:cancel_retried:<mem_id>. While any is still pending the owner is emailed,
 * at most once per UTC day. Null, without touching the database, while no WHOP_API_KEY is set
 * (there is nothing to retry with: production while it sells through Paddle).
 */
export async function runWhopPendingCancels(env: Env, now: number): Promise<WhopPendingCancelReport | null> {
  if (!nonEmpty(env.WHOP_API_KEY)) return null;
  const prefix = `ltc:${NOTE.cancel}:`;
  const notes = (await notesUnder(env.DB, prefix)).slice(0, WHOP_PENDING_CANCELS_PER_RUN);
  const report: WhopPendingCancelReport = { checked: notes.length, settled: 0, failed: [], alerted: false };
  const stillPending: Array<{ membershipId: string; userId: string | null }> = [];
  for (const note of notes) {
    const membershipId = note.event_id.slice(prefix.length);
    try {
      const holder = note.user_id ? await first<{ paddle_subscription_id: string | null }>(env.DB, 'SELECT paddle_subscription_id FROM users WHERE id = ?1', note.user_id) : null;
      if (holder?.paddle_subscription_id !== membershipId) {
        const membership = await retrieveWhopMembership(env, membershipId, PENDING_CANCEL_TIMEOUT_MS);
        if (membership.status !== null && RENEWING_STATUSES.includes(membership.status) && !membership.cancelAtPeriodEnd) {
          await cancelWhopMembershipAtPeriodEnd(env, membershipId, PENDING_CANCEL_TIMEOUT_MS);
        }
        await run(env.DB, 'UPDATE webhook_events SET result = ?1 WHERE result = ?2', `ok:replaced:cancel_retried:${membershipId}`, `ok:replaced:cancel_failed:${membershipId}`);
      } else {
        console.error(`whop: ${membershipId} is the membership its account holds now, so it is not cancelled; its pending cancel is dropped`);
      }
      await run(env.DB, 'DELETE FROM webhook_events WHERE event_id = ?1', note.event_id);
      report.settled++;
    } catch (error) {
      console.error(`whop: the pending cancel of ${membershipId} failed again; cancel it at period end in the Whop dashboard: ${describeError(error)}`);
      report.failed.push(membershipId);
      stillPending.push({ membershipId, userId: note.user_id });
    }
  }
  if (stillPending.length === 0) return report;

  const day = Math.floor(now / DAY_MS);
  const bucket = `whop-cancel-alarm:${day}`;
  const claimed = await run(env.DB, 'INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, 1, ?2) ON CONFLICT (bucket) DO NOTHING', bucket, (day + 2) * DAY_MS);
  if (claimed !== 1) return report;
  const environment = env.ENVIRONMENT || 'unknown';
  const sent = await sendEmail(env, { to: env.SUPPORT_EMAIL, ...pendingCancelAlarmEmail(stillPending, environment), idempotencyKey: `whop-cancel-${environment}-${day}` });
  if (!sent.ok) {
    console.error(`whop: the pending-cancel email was not sent: ${sent.error}`);
    await run(env.DB, 'DELETE FROM tool_usage WHERE bucket = ?1', bucket);
    return report;
  }
  return { ...report, alerted: true };
}

/* ------------------------------------------------------------------ */
/* Alerts: a payment or membership of our plans that was not applied   */
/* ------------------------------------------------------------------ */

/*
 * An ignored: result answers Whop 200 (never sent again) and an error: result 500 (retried for about
 * three days), and neither tells anyone: a buyer could pay and not be served. So the owner is emailed
 * (SUPPORT_EMAIL) when a payment or membership event of one of our three plans ends either way, unless
 * the handler marked the result as one a normal flow produces (ApplyResult.expected, set at its return
 * sites). The plan test skips Whop's dashboard test events, whose placeholder plan ids are none of ours.
 * Refunds and disputes never alert. The route runs this after the result is recorded, in waitUntil, so
 * it can neither change nor delay the webhook's answer.
 *
 * Rate limit, in tool_usage (no migration): one claim per event id, kept longer than Whop retries
 * (so a retried error: alerts once), and at most WHOP_ALERTS_PER_DAY emails per UTC day per environment
 * (each environment has its own database); the email that reaches the cap says that later ones are
 * suppressed. A send that fails in transit is tried once more with the same Idempotency-Key. When it
 * still fails, or anything fails between the claim and the send, the event's claim and its slot of the
 * day are given back together, so Whop's next retry of an error: can alert; an ignored: is not retried
 * by Whop, so that alert is only logged.
 *
 * The email is an allowlist of fields, never the payload: no card or billing details, address, phone,
 * IP, metadata signature or header, and every secret of the Worker is cut out of what it says.
 */

/** The events an alert is sent for: payments and memberships, never refunds or disputes. */
const ALERT_EVENT_TYPES: readonly string[] = [PAYMENT_SUCCEEDED, PAYMENT_FAILED, ...MEMBERSHIP_EVENTS];
/** Alert emails per UTC day per environment. */
export const WHOP_ALERTS_PER_DAY = 20;
/** How long the claim of an event id is kept: longer than Whop retries a delivery (about 3 days). */
export const WHOP_ALERT_CLAIM_MS = 5 * DAY_MS;
/**
 * The pause before the one more try of a send that failed in transit. Worst case 10 s + 2 s + 10 s
 * (sendEmail's timeout) and a few statements: inside the 30 s that waitUntil allows after the answer.
 * An object, so the tests can shorten it.
 */
export const whopAlertRetry = { delayMs: 2_000 };

/** sendEmail's errors worth that one more try: a network failure or timeout, a 429 or a 5xx. Never not_configured, a validation error or a quota. */
const TRANSIENT_SEND_ERRORS: readonly string[] = ['network_error', 'rate_limit_exceeded', 'application_error', 'internal_server_error', 'concurrent_idempotent_requests'];
const transientSendError = (error: string): boolean => TRANSIENT_SEND_ERRORS.includes(error) || /^http_(429|5\d\d)$/.test(error);

export interface WhopAlertInput {
  /** The delivery's webhook-id (the event id the route records). */
  eventId: string;
  event: WhopEvent;
  /** The result as recorded: the handler's, or error:<message>. */
  result: string;
  /** The account the handler found, if it found one. */
  userId: string | null;
  /** The handler marked the result as one a normal flow produces (ApplyResult.expected). */
  expected: boolean;
}

export type WhopAlertOutcome = 'not_due' | 'no_recipient' | 'duplicate' | 'capped' | 'failed' | 'sent';

/** The plan an alert is due for, or null: an ignored: or error: result, not expected, of a payment or membership event of one of our plans. */
export function whopAlertItem(env: Env, input: Pick<WhopAlertInput, 'event' | 'result' | 'expected'>): WhopItem | null {
  if (input.expected || !ALERT_EVENT_TYPES.includes(input.event.type)) return null;
  if (!input.result.startsWith('ignored:') && !input.result.startsWith('error:')) return null;
  return whopItemForPlanId(env, readWhopVariantId(input.event.data));
}

/** What the email says: each field read and checked one by one, never copied from the payload as a whole. */
export interface WhopAlertDetails {
  environment: string;
  eventId: string;
  eventType: string;
  result: string;
  item: WhopItem;
  planId: string;
  paymentId: string | null;
  membershipId: string | null;
  whopUserId: string | null;
  /** `exists`: false when only our metadata names the account and no such account is here (deleted?); null when not known. */
  account: { id: string; via: 'webhook' | 'metadata'; exists: boolean | null } | null;
  /**
   * Whop's customer email in the event: the buyer's. The only email address an alert carries (the privacy
   * policy's Resend row says so): never the account's, which may not be the payer's; the account id names it.
   */
  buyerEmail: string | null;
  /** When the event first arrived (webhook_events.received_at), so the email of every retry is the same. */
  receivedAt: number;
  /** This email took the day's last slot. */
  capReached: boolean;
}

/** Whop's ids (pay_, mem_, user_, plan_) and ours (u_): anything else is left out of the email. */
const ALERT_ID = /^[A-Za-z0-9_-]{1,80}$/;
const alertId = (value: unknown): string | null => {
  const id = asString(value);
  return id !== null && ALERT_ID.test(id) ? id : null;
};

/** The Worker's secrets as configured (each value of a comma-separated list); short values are not secrets worth matching. */
function secretValues(env: Env): string[] {
  const values = [env.SIGNING_MASTER_SECRET, env.RESEND_API_KEY, env.PADDLE_API_KEY, env.WHOP_API_KEY, env.TURNSTILE_SECRET_KEY, env.WEB_RISK_API_KEY];
  const lists = [env.PADDLE_WEBHOOK_SECRET, env.WHOP_WEBHOOK_SECRET].flatMap((list) => (list ?? '').split(','));
  return [...values, ...lists].map((value) => value?.trim() ?? '').filter((value) => value.length >= 8);
}

const ALERT_REASONS: Record<string, string> = {
  'ignored:no_user':
    'No account here matches it: no checkout metadata of ours naming an account that is still here, no account holding its membership or Whop user, and (in production, for an event without our metadata) no account with the buyer\'s email.',
  'ignored:other_subscription':
    'The account has another plan in force, and this membership was not bought to replace it (a second membership of the same plan, or a lower plan while a higher one runs), so it was not applied. Refund it and cancel the membership in Whop, or apply it by hand.',
  'ignored:stale':
    "An older event of a renewing membership the account does not hold, while the account has nothing in force: the account's last applied event is newer (often the end of its previous plan, delivered or stamped later), so this plan was not applied. Apply it by hand, or refund it.",
  'ignored:unknown_status': 'The membership has a status the Worker does not act on (it acts on active, trialing, past_due, canceled and expired, and the older canceling).',
  'ignored:malformed': "The event lacks a field the Worker needs (a membership's id, status or time, or a top-up payment's id).",
  'ignored:other_account': 'The event names another Whop business than WHOP_COMPANY_ID.',
};

function accountLine(account: WhopAlertDetails['account']): string {
  if (!account) return 'Account: none found';
  if (account.via === 'webhook') return `Account: ${account.id} (found by the webhook)`;
  return account.exists === false
    ? `Account: ${account.id} (named by our signed checkout metadata; no such account here now, it may have been deleted)`
    : `Account: ${account.id} (named by our signed checkout metadata)`;
}

const SUBJECT_PREFIX = 'Link To Card';

/** The email for one alert (src/billing/whop.ts "Alerts"): plain text and HTML of the same paragraphs, like pendingCancelAlarmEmail. */
export function whopAlertEmail(details: WhopAlertDetails, env: Env): EmailContent {
  const secrets = secretValues(env);
  const clean = (text: string): string => secrets.reduce((out, secret) => out.split(secret).join('[redacted]'), text);
  const { environment, eventId, eventType, result, item } = details;
  const failed = result.startsWith('error:');
  const plan = item === 'topup' ? 'the top-up' : `the ${PLANS[item].name} plan`;
  // An error: is not known to be unapplied: the failure can come after the event's own writes (recording
  // its result, for one), and Whop retries it. So that email says it may not have been applied; an
  // ignored: was deliberately not applied.
  const what = failed
    ? eventType === PAYMENT_SUCCEEDED
      ? 'Whop took this payment: if it was not applied, a buyer may have paid without getting what they bought.'
      : eventType === PAYMENT_FAILED
        ? 'This payment attempt failed and charged nothing.'
        : "The event reports the membership's state (a plan starting, renewing or ending)."
    : eventType === PAYMENT_SUCCEEDED
      ? 'Whop took this payment, so a buyer may have paid without getting what they bought.'
      : eventType === PAYMENT_FAILED
        ? 'This payment attempt failed and charged nothing, but it was not matched as it should be.'
        : "The membership's state (a plan starting, renewing or ending) was not applied as it should be.";
  const why = failed
    ? 'Processing the event, or recording its result, failed, so the Worker answered 500 and Whop retries the delivery, about 12 times over about 3 days: it may have been applied before the error, or a retry may still apply it. This alert is sent once for the event, whatever its retries do.'
    : (ALERT_REASONS[result] ?? 'The Worker recorded it as ignored and changed nothing for it.');
  const where = environment === 'production' || environment === 'staging' ? `--env ${environment} --remote` : '--local';
  const query = (sql: string): string => `npx wrangler d1 execute DB ${where} --command "${sql}"`;
  const facts = [
    `Event id: ${eventId}`,
    `Event type: ${eventType}`,
    `Result: ${result}`,
    `Plan: ${item === 'topup' ? 'top-up' : PLANS[item].name} (${details.planId})`,
    ...(details.paymentId ? [`Whop payment: ${details.paymentId}`] : []),
    ...(details.membershipId ? [`Whop membership: ${details.membershipId}`] : []),
    ...(details.whopUserId ? [`Whop user: ${details.whopUserId}`] : []),
    accountLine(details.account),
    details.buyerEmail ? `Buyer email: ${details.buyerEmail} (Whop's customer email in the event)` : 'Buyer email: not in the event',
    `Received: ${new Date(details.receivedAt).toISOString()} (UTC)`,
  ];
  const rowSql = /^[A-Za-z0-9_-]+$/.test(eventId) ? `SELECT event_type, result, processed_at FROM webhook_events WHERE event_id = '${eventId}'` : null;
  // The ids are ALERT_ID-checked (letters, digits, _ and -), so they are safe inside the quoted SQL.
  // A payment.failed changes nothing a query could show, so only its row is given.
  const recordQuery =
    eventType === PAYMENT_FAILED
      ? ''
      : item === 'topup' && details.paymentId
        ? ` Its top-up, a row if it was credited: ${query(`SELECT user_id, images, created_at, refunded_at FROM topups WHERE paddle_transaction_id = '${details.paymentId}'`)}`
        : details.membershipId
          ? ` The account holding its membership, with its plan and the time of the last event applied to it: ${query(`SELECT id, plan, subscription_status, cancel_at, subscription_event_at FROM users WHERE paddle_subscription_id = '${details.membershipId}'`)}`
          : '';
  const paragraphs = [
    `On ${environment}, the Whop event ${eventType} for ${plan} ${failed ? 'ended in an error (error:): it may not have been applied, check the record' : `ended ${result}`}. ${what}`,
    why,
    facts.join('\n'),
    failed
      ? `What to do: check the record first, as the event may have been applied before the error or by a retry since.${rowSql ? ` Its row, with the result of the latest attempt (an error: there does not mean nothing was applied): ${query(rowSql)}` : ''}${recordQuery} If it was not applied, find the payment or membership in the Whop dashboard by the ids above: if the buyer paid and did not get what they bought, grant it by hand or refund the payment in Whop; refund and cancel a second membership.`
      : `What to do: find the payment or membership in the Whop dashboard by the ids above. If the buyer paid and did not get what they bought, grant it by hand or refund the payment in Whop; refund and cancel a second membership. Whop does not send an ignored: event again.${rowSql ? ` Its row: ${query(rowSql)}` : ''}`,
    `GO-LIVE-WHOP.md check 6 lists the latest deliveries: npx wrangler d1 execute DB ${where} --command "SELECT event_type, result FROM webhook_events WHERE event_id NOT LIKE 'ltc:%' ORDER BY received_at DESC LIMIT 20"`,
    details.capReached
      ? `This is alert ${WHOP_ALERTS_PER_DAY} of today (UTC), the daily cap: further alerts today are suppressed. Run GO-LIVE-WHOP.md check 6 to see every delivery.`
      : `Sent once per event and at most ${WHOP_ALERTS_PER_DAY} times per UTC day. It never names card or billing details.`,
  ].map(clean);
  const subject = clean(`${SUBJECT_PREFIX} (${environment}): Whop ${eventType} for ${plan} ${failed ? 'failed (error:), Whop retries it' : `ended ${result}`}${details.capReached ? ' (daily alert cap reached)' : ''}`).slice(0, 200);
  return {
    subject: subject.replace(/[\r\n]+/g, ' '),
    text: `${paragraphs.join('\n\n')}\n`,
    html:
      '<!doctype html><html lang="en"><head><meta charset="utf-8"></head><body style="font-family:sans-serif;font-size:15px;line-height:1.5;color:#111827">' +
      paragraphs.map((paragraph) => `<p>${escapeEmailHtml(paragraph).replace(/\n/g, '<br>')}</p>`).join('') +
      '</body></html>',
  };
}

/**
 * The email's fields from the event, the handler's account and our own records; never the raw payload.
 * Its reads are best effort: an alert still goes out when the database fails them (an error: result is
 * often the database failing), without what they would have added.
 */
async function alertDetails(env: Env, input: WhopAlertInput, item: WhopItem, now: number): Promise<Omit<WhopAlertDetails, 'capReached'>> {
  const { data, type } = input.event;
  const planId = readWhopVariantId(data) ?? '';
  const payment = type === PAYMENT_SUCCEEDED || type === PAYMENT_FAILED;
  const read = async <T>(sql: string, ...params: unknown[]): Promise<T | null | undefined> => {
    try {
      return await first<T>(env.DB, sql, ...params);
    } catch {
      return undefined;
    }
  };
  const metadata = await verifiedCheckoutMetadata(env, data.metadata, planId);
  const byWebhook = alertId(input.userId);
  const accountId = byWebhook ?? alertId(metadata?.userId);
  const buyerEmail = normalizeEmail(buyerEmailOf(data));
  // Whether an account named only by our metadata is here (its id only: the alert names no account's email).
  const row = accountId && !byWebhook ? await read<{ id: string }>('SELECT id FROM users WHERE id = ?1', accountId) : undefined;
  const received = (await read<{ received_at: number }>('SELECT received_at FROM webhook_events WHERE event_id = ?1', input.eventId))?.received_at;
  return {
    environment: env.ENVIRONMENT || 'unknown',
    eventId: input.eventId.slice(0, 255),
    eventType: type,
    result: input.result.slice(0, 300),
    item,
    planId: alertId(planId) ?? 'unknown',
    paymentId: payment ? alertId(data.id) : null,
    membershipId: alertId(payment ? paymentMembershipIdOf(data) : data.id),
    whopUserId: alertId(whopUserIdOf(data)),
    account: accountId ? { id: accountId, via: byWebhook ? 'webhook' : 'metadata', exists: byWebhook ? true : row === undefined ? null : row !== null } : null,
    buyerEmail,
    receivedAt: typeof received === 'number' ? received : now,
  };
}

/** One slot of today's alerts in a single statement (parallel deliveries cannot all pass): its number, or null when the day is full. */
const ALERT_SLOT_SQL = `INSERT INTO tool_usage (bucket, count, expires_at) SELECT ?1, 1, ?2 WHERE 1 <= ?3
  ON CONFLICT (bucket) DO UPDATE SET count = count + 1 WHERE count + 1 <= ?3
  RETURNING count`;

/**
 * Gives back an alert's slot of the day (`today`, when it took one) and its event claim, in one
 * transaction: never one without the other. Tried twice; never throws.
 */
async function releaseAlert(db: D1Database, claim: string, today: string | null, label: string): Promise<void> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const statements = [db.prepare('DELETE FROM tool_usage WHERE bucket = ?1').bind(claim)];
      if (today !== null) statements.unshift(db.prepare('UPDATE tool_usage SET count = MAX(0, count - 1) WHERE bucket = ?1').bind(today));
      await db.batch(statements);
      return;
    } catch (error) {
      if (attempt === 2) console.error(`${label}: its claim could not be released, so no retry of it alerts for 5 days: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

/**
 * Emails the owner about one delivery's result when an alert is due (whopAlertItem), under the rate
 * limit above. Called by the route after the result is recorded, in waitUntil. Once the event is claimed
 * it never throws: a failure after the claim gives it back (releaseAlert). Logs name the event id, never
 * an email address.
 */
export async function alertWhopOutcome(env: Env, input: WhopAlertInput, now: number): Promise<WhopAlertOutcome> {
  const item = whopAlertItem(env, input);
  if (!item) return 'not_due';
  const kind = input.result.startsWith('error:') ? 'error:' : input.result;
  const label = `whop alert for ${input.eventId} (${input.event.type}, ${kind})`;
  const to = env.SUPPORT_EMAIL?.trim() ?? '';
  if (!to) {
    console.error(`${label} not sent: SUPPORT_EMAIL is not set`);
    return 'no_recipient';
  }
  // Everything that reads is done before the claim: between the claim and the send only the day's slot is written.
  const details = await alertDetails(env, input, item, now);
  const idempotencyKey = await alertIdempotencyKey(details.environment, input.eventId);
  const claim = `whop-alert:event:${input.eventId}`;
  if ((await run(env.DB, 'INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, 1, ?2) ON CONFLICT (bucket) DO NOTHING', claim, now + WHOP_ALERT_CLAIM_MS)) !== 1) return 'duplicate';

  const day = Math.floor(now / DAY_MS);
  const today = `whop-alert:day:${day}`;
  // Null until the slot is known to be taken: a failed upsert gives back the claim only.
  let slot: number | null = null;
  try {
    slot = (await first<{ count: number }>(env.DB, ALERT_SLOT_SQL, today, (day + 2) * DAY_MS, WHOP_ALERTS_PER_DAY))?.count ?? null;
    if (slot === null) {
      // Released: an error: event retried on a later day may still alert then.
      console.warn(`${label} suppressed: ${WHOP_ALERTS_PER_DAY} alerts were sent today (UTC)`);
      await releaseAlert(env.DB, claim, null, label);
      return 'capped';
    }
    // Built once: a second try carries the same body under the same key, so Resend sends it at most once.
    const message = { to, ...whopAlertEmail({ ...details, capReached: slot >= WHOP_ALERTS_PER_DAY }, env), idempotencyKey };
    let sent = await sendEmail(env, message);
    if (!sent.ok && transientSendError(sent.error)) {
      console.warn(`${label}: the send failed (${sent.error}), trying once more`);
      await new Promise((resolve) => setTimeout(resolve, whopAlertRetry.delayMs));
      sent = await sendEmail(env, message);
    }
    if (sent.ok) return 'sent';
    console.error(`${label} not sent: ${sent.error}`);
  } catch (error) {
    console.error(`${label} failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  await releaseAlert(env.DB, claim, slot === null ? null : today, label);
  return 'failed';
}

/** Resend's key for one environment and event: the event id as is, or its SHA-256 when the key would pass Resend's 256 characters. */
async function alertIdempotencyKey(environment: string, eventId: string): Promise<string> {
  const key = `whop-alert-${environment}-${eventId}`;
  return key.length <= 256 ? key : `whop-alert-${environment}-${await sha256Hex(eventId)}`;
}

/* ------------------------------------------------------------------ */
/* REST client                                                         */
/* ------------------------------------------------------------------ */

/**
 * Sent as Api-Version-Date on every call: a listed version (developer/api/versioning), whose
 * request and response shapes are the ones read here; an explicit header takes precedence over
 * the API key's own pin. It is also the api_version_date the Whop webhook is pinned to (the
 * dashboard's "API version"; scripts/setup-whop.md section 3), so REST answers and deliveries
 * share one shape: the webhook, this constant and the fixtures (tests/fixtures/whop) change together.
 */
export const WHOP_API_VERSION_DATE = '2026-11-25';

export const WHOP_CHECKOUT_TIMEOUT_MS = 10_000;
export const WHOP_MEMBERSHIP_TIMEOUT_MS = 5_000;

/** What the dashboard is told when a checkout cannot be started, whatever went wrong with Whop. */
export const WHOP_CHECKOUT_FAILED = 'The billing provider could not start the checkout. Try again in a moment.';
const REQUEST_FAILED = 'The billing provider could not complete the request. Try again in a moment.';

/**
 * Calls the Whop API and returns the JSON object it answered, with the HTTP status it
 * came with. Every failure is an ApiError: not_configured without WHOP_API_KEY (Whop
 * is not called then), otherwise internal_error with `message` and details
 * { whop_status } (null when Whop was not reached or did not answer in time; plus
 * `reason` for a transport failure or a body that is not a JSON object). Neither the
 * key nor Whop's answer ever goes into the error.
 */
async function whopRequest(
  env: Env,
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  body: Json | null,
  options: { timeoutMs: number; message: string; anyBody?: boolean },
): Promise<{ status: number; data: Json }> {
  const apiKey = nonEmpty(env.WHOP_API_KEY);
  if (!apiKey) throw new ApiError('not_configured', 'Billing is not configured yet.');
  const failed = (details: Record<string, unknown>): ApiError => new ApiError('internal_error', options.message, { details });

  let response: Response;
  try {
    response = await fetch(`${whopApiBase(env)}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${apiKey}`,
        'api-version-date': WHOP_API_VERSION_DATE,
        'content-type': 'application/json',
      },
      ...(body === null ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(options.timeoutMs),
    });
  } catch {
    throw failed({ whop_status: null, reason: 'unreachable' });
  }
  if (!response.ok || options.anyBody) {
    // Drain the body so the connection is released; its content is not used.
    await response.body?.cancel().catch(() => undefined);
    if (response.ok) return { status: response.status, data: {} };
    throw failed({ whop_status: response.status });
  }
  let payload: Json | null;
  try {
    payload = asRecord(await response.json());
  } catch {
    payload = null;
  }
  if (!payload) throw failed({ whop_status: response.status, reason: 'unexpected_response' });
  return { status: response.status, data: payload };
}

export interface WhopCheckoutConfiguration {
  /** ch_... */
  id: string;
  /** Where to send the buyer, as Whop answered it (may be null or relative): pass it through whopCheckoutUrl. */
  purchaseUrl: string | null;
}

/**
 * Creates a checkout configuration (POST /checkout_configurations, permission
 * checkout_configuration:create) for one Whop plan, with our signed metadata and
 * the page Whop sends the buyer back to. A configuration is reusable: create a
 * fresh one per click. mode is "payment" (charge now). account_id is
 * WHOP_COMPANY_ID, left out when that is empty. Errors as whopRequest, with the
 * message "The billing provider could not start the checkout. Try again in a moment.".
 * At 2026-11-25 the reference lists 200, 401 ("missing or invalid authentication") and
 * 409: a 401 means the API key is missing or invalid; a key without
 * checkout_configuration:create would be refused too (a 403, which the reference does not list).
 */
export async function createWhopCheckoutConfiguration(
  env: Env,
  input: { variantId: string; metadata: WhopCheckoutMetadata; redirectUrl: string },
  timeoutMs: number = WHOP_CHECKOUT_TIMEOUT_MS,
): Promise<WhopCheckoutConfiguration> {
  const companyId = nonEmpty(env.WHOP_COMPANY_ID);
  const body: Json = {
    ...(companyId ? { account_id: companyId } : {}),
    variant_id: input.variantId,
    mode: 'payment',
    metadata: input.metadata,
    redirect_url: input.redirectUrl,
  };
  const { status, data } = await whopRequest(env, 'POST', '/checkout_configurations', body, { timeoutMs, message: WHOP_CHECKOUT_FAILED });
  const id = asString(data.id);
  if (!id) throw new ApiError('internal_error', WHOP_CHECKOUT_FAILED, { details: { whop_status: status, reason: 'unexpected_response' } });
  return { id, purchaseUrl: asString(data.purchase_url) };
}

export interface WhopMembership {
  /** mem_... */
  id: string;
  status: string | null;
  variantId: string | null;
  cancelAtPeriodEnd: boolean;
  /**
   * Where the buyer manages this membership's billing, accepted by whopPageUrl (https on
   * this environment's Whop host), else null. Whop leaves it null unless the API key has
   * member:manage (or the caller is the buyer).
   */
  manageUrl: string | null;
}

/**
 * Reads one membership (GET /memberships/{id}, permission member:basic:read).
 * Errors as whopRequest; the caller decides whether a failure matters (the
 * billing portal falls back to the buyer's orders page).
 */
export async function retrieveWhopMembership(env: Env, membershipId: string, timeoutMs: number = WHOP_MEMBERSHIP_TIMEOUT_MS): Promise<WhopMembership> {
  const data = await readWhopMembership(env, membershipId, timeoutMs);
  return {
    id: asString(data.id) ?? membershipId,
    status: asString(data.status),
    variantId: readWhopVariantId(data),
    cancelAtPeriodEnd: data.cancel_at_period_end === true,
    manageUrl: whopPageUrl(env, data.manage_url)?.href ?? null,
  };
}

/** GET /memberships/{id} (permission member:basic:read): the Membership as Whop answers it. Errors as whopRequest. */
async function readWhopMembership(env: Env, membershipId: string, timeoutMs: number): Promise<Json> {
  return (await whopRequest(env, 'GET', `/memberships/${encodeURIComponent(membershipId)}`, null, { timeoutMs, message: REQUEST_FAILED })).data;
}

/**
 * Deletes a checkout configuration (DELETE /checkout_configurations/{id}), so that its checkout
 * link can no longer be paid. Whop's API reference at 2026-11-25: "Deletes a checkout configuration
 * so its checkout URL can no longer be used", permission checkout_configuration:delete, answering
 * 200 { id, deleted: true }, 401, or 404 when it does not exist. A 404 means it is gone already and
 * counts as done; any 2xx is done whatever its body. Other errors as whopRequest.
 */
export async function deleteWhopCheckoutConfiguration(env: Env, configurationId: string, timeoutMs: number): Promise<void> {
  try {
    await whopRequest(env, 'DELETE', `/checkout_configurations/${encodeURIComponent(configurationId)}`, null, { timeoutMs, message: REQUEST_FAILED, anyBody: true });
  } catch (error) {
    if (error instanceof ApiError && asRecord(error.details)?.whop_status === 404) return;
    throw error;
  }
}

/**
 * Sets a membership to end with its current paid period (POST /memberships/{id}/cancel
 * with { "cancel_at_period_end": true }; permission membership:cancel or member:manage).
 * Access stays until the period ends and nothing renews. Never cancels at once: Whop
 * revokes access immediately when cancel_at_period_end is left out. Errors as whopRequest.
 */
export async function cancelWhopMembershipAtPeriodEnd(env: Env, membershipId: string, timeoutMs: number): Promise<void> {
  await whopRequest(env, 'POST', `/memberships/${encodeURIComponent(membershipId)}/cancel`, { cancel_at_period_end: true }, { timeoutMs, message: REQUEST_FAILED });
}
