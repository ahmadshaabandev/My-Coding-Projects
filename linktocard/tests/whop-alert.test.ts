// The owner's alert on Whop deliveries that were not applied (src/billing/whop.ts "Alerts"): an ignored: or
// error: result of a payment or membership event of one of our three plans emails SUPPORT_EMAIL after the
// webhook has answered (waitUntil), once per event id and at most WHOP_ALERTS_PER_DAY times per UTC day,
// while the normal flows (and refunds, disputes and Whop's dashboard test events) send nothing.
//
// Every delivery here goes through the router WITH an ExecutionContext and waits for its background work
// (waitOnExecutionContext), so each email is observed deterministically; the other Whop suites call the
// router without one, where no alert runs. Each test starts on a UTC day of its own, so the daily cap of
// one test never reaches another (storage is shared by the whole file). Payloads are the 2026-11-25
// fixtures (tests/fixtures/whop) with ids, plans and times replaced; the card, address, phone, IP and the
// Worker's secrets are set to SENTINEL strings that no email may contain.
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WHOP_ALERTS_PER_DAY, WHOP_ALERT_CLAIM_MS, signWhopCheckoutMetadata, whopAlertRetry, type WhopCheckoutMetadata, type WhopItem } from '../src/billing/whop';
import { DAY_MS } from '../src/config';
import { first, getUserById, run } from '../src/db/client';
import { runCleanup } from '../src/lib/cleanup';
import { whopWebhookRouter } from '../src/routes/webhooks/whop';
import type { Env, UserRow } from '../src/types';
import { call, requestUrl, whopHeaders } from './app-helpers';
import disputeCreated from './fixtures/whop/dispute.created.2026-11-25.json';
import disputeUpdated from './fixtures/whop/dispute.updated.2026-11-25.json';
import membershipActivated from './fixtures/whop/membership.activated.2026-11-25.json';
import membershipUpdated from './fixtures/whop/membership.updated.2026-11-25.json';
import paymentFailed from './fixtures/whop/payment.failed.2026-11-25.json';
import paymentSucceeded from './fixtures/whop/payment.succeeded.2026-11-25.json';
import refundCreated from './fixtures/whop/refund.created.2026-11-25.json';
import refundUpdated from './fixtures/whop/refund.updated.2026-11-25.json';

interface WhopFixture {
  id: string;
  type: string;
  timestamp?: string;
  account_id?: string;
  data: Record<string, unknown>;
}

const db = env.DB;
const MINUTE = 60_000;
/** Day 0 of this file; each test moves to a day of its own (beforeEach). */
const BASE = Date.UTC(2026, 11, 1, 12);
const COMPANY = 'biz_kZgTcCliAOoJkw';
const PLAN: Record<WhopItem, string> = { starter: 'plan_testStarter01', pro: 'plan_testPro00001', topup: 'plan_testTopup001' };
/** Every secret of the Worker, as a sentinel: none may reach an email. None is a real secret. */
const SECRETS = {
  SIGNING_MASTER_SECRET: 'SENTINEL-signing-master-secret',
  RESEND_API_KEY: 're_SENTINEL_resend_api_key',
  PADDLE_API_KEY: 'pdl_SENTINEL_paddle_api_key',
  PADDLE_WEBHOOK_SECRET: 'pdl_ntfset_SENTINEL_first,pdl_ntfset_SENTINEL_second',
  WHOP_API_KEY: 'whop_SENTINEL_api_key',
  WHOP_WEBHOOK_SECRET: 'ws_SENTINEL_webhook_secret',
  TURNSTILE_SECRET_KEY: 'SENTINEL-turnstile-secret',
  WEB_RISK_API_KEY: 'SENTINEL-web-risk-key',
} satisfies Partial<Env>;
const SECRET = SECRETS.WHOP_WEBHOOK_SECRET;
const WHOP: Env = {
  ...env,
  ...SECRETS,
  BILLING_PROVIDER: 'whop',
  WHOP_ENVIRONMENT: 'production',
  WHOP_COMPANY_ID: COMPANY,
  WHOP_PLAN_STARTER: PLAN.starter,
  WHOP_PLAN_PRO: PLAN.pro,
  WHOP_PLAN_TOPUP: PLAN.topup,
};
/** As production runs it: only there may a buyer's email find the account. */
const PRODUCTION: Env = { ...WHOP, ENVIRONMENT: 'production' };

/** One request the Worker made to Resend. */
interface SentEmail {
  to: string;
  from: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey: string | null;
  /** What the mock answered: an HTTP status, or 0 when the request failed in transit. */
  status: number;
}

interface Apis {
  emails: SentEmail[];
  whop: Array<{ method: string; url: string }>;
  /** Resend's answer to the next request. */
  resend: () => Response | Promise<Response>;
  /** Whop's answer to GET /memberships/{id}. */
  membership: (id: string) => Response;
}

let apis: Apis;
let day = 0;
/** The pause before the one more try of a send, as the Worker has it; the tests make it 0. */
const RETRY_DELAY_MS = whopAlertRetry.delayMs;

beforeEach(() => {
  whopAlertRetry.delayMs = 0;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(BASE + ++day * DAY_MS);
  apis = { emails: [], whop: [], resend: () => Response.json({ id: 'em_alert' }), membership: (id) => Response.json({ id }, { status: 404 }) };
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = requestUrl(input);
    if (url.host === 'api.resend.com') {
      const headers = new Headers(init?.headers);
      const body = JSON.parse(String(init?.body)) as Omit<SentEmail, 'idempotencyKey' | 'status'>;
      const email: SentEmail = { ...body, idempotencyKey: headers.get('idempotency-key'), status: 0 };
      apis.emails.push(email);
      const response = await apis.resend();
      email.status = response.status;
      return response;
    }
    if (url.host === 'api.whop.com') {
      const method = init?.method ?? 'GET';
      apis.whop.push({ method, url: url.href });
      if (method === 'GET') return apis.membership(decodeURIComponent(url.pathname.split('/').pop() ?? ''));
      return Response.json({ id: 'ok', deleted: true });
    }
    throw new Error(`unexpected fetch ${url.href}`);
  });
});

afterEach(() => {
  whopAlertRetry.delayMs = RETRY_DELAY_MS;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

let sequence = 0;
/** Storage is shared by the whole file, so every id is unique. */
const nextId = (prefix: string): string => `${prefix}_alert${String(++sequence).padStart(4, '0')}`;
const iso = (ms: number): string => new Date(ms).toISOString();
const now = (): number => Date.now();

interface Account {
  userId: string;
  email: string;
  whopUserId: string;
  membershipId: string;
}

/** Ids no account here holds: an event of them matches nobody. */
const stranger = (): Account => {
  const userId = nextId('u_nobody');
  return { userId, email: `${userId}@example.org`, whopUserId: nextId('user'), membershipId: nextId('mem') };
};

async function makeAccount(): Promise<Account> {
  const userId = nextId('u');
  const email = `${userId}@example.com`;
  await run(db, "INSERT INTO users (id, email, created_at, plan) VALUES (?1, ?2, ?3, 'free')", userId, email, now() - DAY_MS);
  return { userId, email, whopUserId: nextId('user'), membershipId: nextId('mem') };
}

async function userRow(userId: string): Promise<UserRow> {
  const user = await getUserById(db, userId);
  if (!user) throw new Error(`no user ${userId}`);
  return user;
}

const metadataFor = (account: Account, item: WhopItem, replaces: string | null = null): Promise<WhopCheckoutMetadata> =>
  signWhopCheckoutMetadata(WHOP, { userId: account.userId, email: account.email, item, replaces });

const SENTINEL = {
  brand: 'SENTINEL-card-brand',
  last4: 'SENTINEL-last4',
  expMonth: 'SENTINEL-exp-month',
  expYear: 'SENTINEL-exp-year',
  bin: 'SENTINEL-bin',
  display: 'SENTINEL-card-display-name',
  address: 'SENTINEL-billing-address-line1',
  city: 'SENTINEL-billing-city',
  phone: 'SENTINEL-phone',
  ip: 'SENTINEL-ip-address',
  userAgent: 'SENTINEL-user-agent',
  name: 'SENTINEL-buyer-name',
  clientSecret: 'SENTINEL-client-secret',
  shipping: 'SENTINEL-shipping-address-line1',
  recoveryUrl: 'https://whop.com/SENTINEL-recovery-url',
  manageUrl: 'https://whop.com/SENTINEL-manage-url',
  licenseKey: 'SENTINEL-license-key',
};

/** The details a payment carries that no alert may repeat: card, billing and shipping address, phone, IP, client secret, recovery link. */
function withPaymentSentinels(data: Record<string, unknown>): void {
  const instrument = (data.payment_instrument ?? {}) as Record<string, unknown>;
  instrument.card = { brand: SENTINEL.brand, last4: SENTINEL.last4, exp_month: SENTINEL.expMonth, exp_year: SENTINEL.expYear, issuer_identification_number: SENTINEL.bin };
  instrument.display_name = SENTINEL.display;
  data.payment_instrument = instrument;
  data.billing_address = { line1: SENTINEL.address, city: SENTINEL.city, postal_code: 'SENTINEL-postal-code', country: 'SENTINEL-country' };
  data.shipping_address = { line1: SENTINEL.shipping, city: SENTINEL.city };
  data.customer_phone = SENTINEL.phone;
  data.client_secret = SENTINEL.clientSecret;
  data.recovery_url = SENTINEL.recoveryUrl;
  data.ip_address = SENTINEL.ip;
  data.user_agent = SENTINEL.userAgent;
  const user = data.user as Record<string, unknown> | null | undefined;
  if (user) user.name = SENTINEL.name;
}

interface PaymentChanges {
  fixture?: unknown;
  type?: string;
  item?: WhopItem | 'placeholder';
  /** null removes it. */
  paymentId?: string | null;
  membershipId?: string | null;
  metadata?: Record<string, unknown>;
  whopUserId?: string;
  email?: string | null;
  billingReason?: string;
  checkoutSurface?: string;
  configurationId?: string | null;
}

function paymentEvent(account: Account, changes: PaymentChanges = {}): WhopFixture {
  const event = structuredClone(changes.fixture ?? paymentSucceeded) as WhopFixture;
  event.id = nextId('msg');
  event.timestamp = iso(now());
  event.account_id = COMPANY;
  if (changes.type) event.type = changes.type;
  const { data } = event;
  if (changes.paymentId === null) delete data.id;
  else data.id = changes.paymentId ?? nextId('pay');
  const plan = changes.item === 'placeholder' ? 'plan_xxxxxxxxxxxxxx' : PLAN[changes.item ?? 'topup'];
  data.variant_id = plan;
  for (const line of (data.line_items as Array<Record<string, unknown>> | undefined) ?? []) line.variant_id = plan;
  if (changes.membershipId !== undefined) data.membership_id = changes.membershipId;
  if (changes.metadata) data.metadata = changes.metadata;
  if (changes.billingReason) data.billing_reason = changes.billingReason;
  if (changes.checkoutSurface) data.checkout_surface = changes.checkoutSurface;
  if (changes.configurationId !== undefined) data.checkout_configuration_id = changes.configurationId;
  data.customer_email = changes.email === undefined ? account.email : changes.email;
  (data.user as Record<string, unknown>).id = changes.whopUserId ?? account.whopUserId;
  withPaymentSentinels(data);
  return event;
}

interface MembershipChanges {
  fixture?: unknown;
  type?: string;
  item?: WhopItem;
  membershipId?: string;
  status?: string;
  /** data.updated_at and the envelope timestamp. */
  at?: number;
  periodStart?: number;
  periodEnd?: number;
  cancelAtPeriodEnd?: boolean;
  metadata?: Record<string, unknown>;
  whopUserId?: string;
  accountId?: string;
}

function membershipEvent(account: Account, changes: MembershipChanges = {}): WhopFixture {
  const event = structuredClone(changes.fixture ?? membershipUpdated) as WhopFixture;
  const at = changes.at ?? now();
  event.id = nextId('msg');
  event.timestamp = iso(at);
  event.account_id = changes.accountId ?? COMPANY;
  if (changes.type) event.type = changes.type;
  const start = changes.periodStart ?? at - DAY_MS;
  Object.assign(event.data, {
    id: changes.membershipId ?? account.membershipId,
    status: changes.status ?? 'active',
    updated_at: iso(at),
    cancel_at_period_end: changes.cancelAtPeriodEnd ?? false,
    variant_id: PLAN[changes.item ?? 'starter'],
    user_id: changes.whopUserId ?? account.whopUserId,
    current_period_start: iso(start),
    current_period_end: iso(changes.periodEnd ?? start + 30 * DAY_MS),
    phone_number: SENTINEL.phone,
    manage_url: SENTINEL.manageUrl,
    license_key: SENTINEL.licenseKey,
    ...(changes.metadata ? { metadata: changes.metadata } : {}),
  });
  return event;
}

function refundEvent(paymentId: string, changes: { fixture?: unknown; status?: string; amount?: number; item?: WhopItem; refundId?: string } = {}): WhopFixture {
  const event = structuredClone(changes.fixture ?? refundUpdated) as WhopFixture;
  event.id = nextId('msg');
  event.timestamp = iso(now());
  event.account_id = COMPANY;
  const payment = event.data.payment as Record<string, unknown>;
  payment.id = paymentId;
  (payment.plan as Record<string, unknown>).id = PLAN[changes.item ?? 'topup'];
  event.data.id = changes.refundId ?? nextId('rf');
  if (changes.status) event.data.status = changes.status;
  if (changes.amount !== undefined) event.data.amount = changes.amount;
  return event;
}

function disputeEvent(paymentId: string, status: string, item: WhopItem, fixture: unknown = disputeUpdated): WhopFixture {
  const event = structuredClone(fixture) as WhopFixture;
  event.id = nextId('msg');
  event.timestamp = iso(now());
  event.account_id = COMPANY;
  Object.assign(event.data, { status, variant_id: PLAN[item] });
  (event.data.payment as Record<string, unknown>).id = paymentId;
  return event;
}

interface Delivery {
  status: number;
  contentType: string | null;
  body: unknown;
}

/**
 * Signs and delivers one event the way Whop does, with an ExecutionContext, and waits for the
 * background work (the alert) before returning. `beforeBackground` runs once the response is in and
 * before that wait.
 */
async function deliver(event: WhopFixture, bindings: Env = WHOP, options: { webhookId?: string; withContext?: boolean; beforeBackground?: () => void } = {}): Promise<Delivery> {
  const raw = JSON.stringify(event);
  const headers = await whopHeaders(options.webhookId ?? event.id, raw, SECRET);
  const init = { method: 'POST', headers, body: raw };
  if (options.withContext === false) {
    const response = await whopWebhookRouter.request('/whop', init, bindings);
    return { status: response.status, contentType: response.headers.get('content-type'), body: await response.json() };
  }
  const ctx = createExecutionContext();
  const response = await whopWebhookRouter.request('/whop', init, bindings, ctx);
  const delivery = { status: response.status, contentType: response.headers.get('content-type'), body: await response.json() };
  options.beforeBackground?.();
  await waitOnExecutionContext(ctx);
  return delivery;
}

/** Delivers and insists on a 200 with this result. */
async function expectResult(event: WhopFixture, result: string, bindings: Env = WHOP): Promise<void> {
  const delivery = await deliver(event, bindings);
  expect({ status: delivery.status, body: delivery.body }, `${event.type} ${event.id}`).toEqual({ status: 200, body: { ok: true, result } });
}

const sent = (): SentEmail[] => apis.emails.filter((email) => email.status === 200);
const onlyEmail = (): SentEmail => {
  expect(apis.emails).toHaveLength(1);
  return apis.emails[0]!;
};

/** `bindings` whose database fails every statement containing `fragment`, with `message`. */
function failingEnv(fragment: string, message = 'D1 is unavailable', bindings: Env = WHOP): Env {
  const inner = bindings.DB;
  const broken = {
    prepare(sql: string): D1PreparedStatement {
      if (sql.includes(fragment)) throw new Error(message);
      return inner.prepare(sql);
    },
    batch: (statements: D1PreparedStatement[]) => inner.batch(statements),
  };
  return { ...bindings, DB: broken as unknown as D1Database };
}
const FAILING_RECORD = 'UPDATE webhook_events SET processed_at';
const ERROR_BODY = { error: { code: 'internal_error', message: 'The event could not be processed. Whop will retry it.' } };

/** `bindings` whose database fails the first `times` statements containing `fragment`, then lets them through. */
function flakyEnv(fragment: string, times: number, bindings: Env = WHOP): Env {
  const inner = bindings.DB;
  let left = times;
  const broken = {
    prepare(sql: string): D1PreparedStatement {
      if (sql.includes(fragment) && left > 0) {
        left--;
        throw new Error('D1 is unavailable');
      }
      return inner.prepare(sql);
    },
    batch: (statements: D1PreparedStatement[]) => inner.batch(statements),
  };
  return { ...bindings, DB: broken as unknown as D1Database };
}

/**
 * `bindings` whose database runs `concurrently` (another delivery's write) once, just before the first
 * statement containing `fragment` executes: the write lands between the handler's read and its own write.
 */
function racingEnv(fragment: string, concurrently: () => Promise<unknown>, bindings: Env = WHOP): Env {
  const inner = bindings.DB;
  let pending = true;
  const race = async (): Promise<void> => {
    if (!pending) return;
    pending = false;
    await concurrently();
  };
  const real = new WeakMap<object, D1PreparedStatement>();
  const wrap = (statement: D1PreparedStatement): D1PreparedStatement => {
    const wrapper = {
      bind: (...values: unknown[]) => wrap(statement.bind(...values)),
      run: async () => (await race(), statement.run()),
      all: async () => (await race(), statement.all()),
      first: async () => (await race(), statement.first()),
    };
    real.set(wrapper, statement);
    return wrapper as unknown as D1PreparedStatement;
  };
  const racing = {
    prepare: (sql: string): D1PreparedStatement => (sql.includes(fragment) ? wrap(inner.prepare(sql)) : inner.prepare(sql)),
    batch: async (statements: D1PreparedStatement[]) => {
      if (statements.some((statement) => real.has(statement))) await race();
      return inner.batch(statements.map((statement) => real.get(statement) ?? statement));
    },
  };
  return { ...bindings, DB: racing as unknown as D1Database };
}
/** grantPlan's UPDATE (src/billing/entitlements.ts) and revokePlan's. */
const GRANT = 'subscription_event_at <= ?9)';
const REVOKE = 'AND (paddle_subscription_id IS NULL OR paddle_subscription_id = ?2)';
/** The alert's day-slot upsert and the release of its claim (src/billing/whop.ts "Alerts"). */
const ALERT_SLOT = 'SELECT ?1, 1, ?2 WHERE 1 <= ?3';
const ALERT_RELEASE = 'DELETE FROM tool_usage WHERE bucket = ?1';

const claimOf = (eventId: string): Promise<{ count: number; expires_at: number } | null> =>
  first<{ count: number; expires_at: number }>(db, 'SELECT count, expires_at FROM tool_usage WHERE bucket = ?1', `whop-alert:event:${eventId}`);
const alertsToday = async (): Promise<number> =>
  (await first<{ count: number }>(db, 'SELECT count FROM tool_usage WHERE bucket = ?1', `whop-alert:day:${Math.floor(now() / DAY_MS)}`))?.count ?? 0;

/** A Starter account on its own membership, bought through our checkout. */
async function starterAccount(): Promise<{ account: Account; metadata: WhopCheckoutMetadata }> {
  const account = await makeAccount();
  const metadata = await metadataFor(account, 'starter');
  await expectResult(membershipEvent(account, { fixture: membershipActivated, metadata }), 'ok');
  return { account, metadata };
}

/**
 * A Pro membership set to end with its period, whose cancel has taken effect (cancel_at 10 minutes ago)
 * while Whop's end of it has not arrived yet: the dashboard sells this account a Starter now
 * (README.md "Billing provider switch": a downgrade is "cancel Pro, then buy Starter when it ends").
 */
async function proJustEnded(): Promise<{ account: Account; pro: string; proMetadata: WhopCheckoutMetadata }> {
  const account = await makeAccount();
  const pro = nextId('mem');
  const proMetadata = await metadataFor(account, 'pro');
  const ended = now() - 10 * MINUTE;
  await expectResult(
    membershipEvent(account, { item: 'pro', membershipId: pro, metadata: proMetadata, cancelAtPeriodEnd: true, at: now() - 20 * MINUTE, periodStart: ended - 30 * DAY_MS, periodEnd: ended }),
    'ok',
  );
  return { account, pro, proMetadata };
}

/** A payment.failed nobody here can be matched to: the cheapest harmful outcome. */
function unmatchedFailure(): WhopFixture {
  const nobody = stranger();
  return paymentEvent(nobody, { fixture: paymentFailed, item: 'starter', email: 'nobody@example.org', membershipId: nobody.membershipId });
}

/* ------------------------------------------------------------------ */
/* Harmful outcomes: exactly one email each, with the right fields       */
/* ------------------------------------------------------------------ */

describe('a payment or membership of our plans that was not applied emails SUPPORT_EMAIL once', () => {
  it('a paid top-up nobody here matches (ignored:no_user): every field of the allowlist, the subject and the Resend request', async () => {
    const buyer = stranger();
    const event = paymentEvent(buyer, { email: 'Stranger@Example.org' });
    await expectResult(event, 'ignored:no_user', PRODUCTION);

    const email = onlyEmail();
    expect(email.to).toBe(env.SUPPORT_EMAIL);
    expect(email.from).toBe(env.MAIL_FROM);
    expect(email.idempotencyKey).toBe(`whop-alert-production-${event.id}`);
    expect(email.subject).toBe('Link To Card (production): Whop payment.succeeded for the top-up ended ignored:no_user');
    const received = iso(now());
    for (const line of [
      `Event id: ${event.id}`,
      'Event type: payment.succeeded',
      'Result: ignored:no_user',
      `Plan: top-up (${PLAN.topup})`,
      `Whop payment: ${String(event.data.id)}`,
      `Whop user: ${buyer.whopUserId}`,
      'Account: none found',
      "Buyer email: stranger@example.org (Whop's customer email in the event)",
      `Received: ${received} (UTC)`,
    ]) {
      expect(email.text).toContain(line);
      expect(email.html).toContain(line);
    }
    // A one-time payment has no membership; the email says only what the event has.
    expect(email.text).not.toContain('Whop membership:');
    expect(email.text).toContain('On production, the Whop event payment.succeeded for the top-up ended ignored:no_user. Whop took this payment');
    expect(email.text).toContain(`npx wrangler d1 execute DB --env production --remote --command "SELECT event_type, result, processed_at FROM webhook_events WHERE event_id = '${event.id}'"`);
    expect(email.text).toContain(`GO-LIVE-WHOP.md check 6 lists the latest deliveries: npx wrangler d1 execute DB --env production --remote --command "SELECT event_type, result FROM webhook_events WHERE event_id NOT LIKE 'ltc:%' ORDER BY received_at DESC LIMIT 20"`);
    expect(email.text).toContain('If the buyer paid and did not get what they bought, grant it by hand or refund the payment in Whop');
    expect(email.text).not.toContain('daily cap');
    expect(email.html).toMatch(/^<!doctype html>/);
    // The claim outlives Whop's retries (about 3 days); one slot of the day is used.
    expect(await claimOf(event.id)).toEqual({ count: 1, expires_at: now() + WHOP_ALERT_CLAIM_MS });
    expect(WHOP_ALERT_CLAIM_MS).toBeGreaterThan(3 * DAY_MS);
    expect(await alertsToday()).toBe(1);
  });

  it("through the Worker's own fetch handler too: the mounted route has the request's ExecutionContext", async () => {
    const event = unmatchedFailure();
    const raw = JSON.stringify(event);
    const response = await call('/api/webhooks/whop', { method: 'POST', headers: await whopHeaders(event.id, raw, SECRET), body: raw }, WHOP);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, result: 'ignored:no_user' });
    expect(onlyEmail().subject).toBe('Link To Card (test): Whop payment.failed for the Starter plan ended ignored:no_user');
  });

  it('a membership nobody here matches (ignored:no_user): no email in a 2026-11-25 membership, so none is named', async () => {
    const buyer = stranger();
    const event = membershipEvent(buyer, { fixture: membershipActivated, type: 'membership.activated' });
    await expectResult(event, 'ignored:no_user');
    const email = onlyEmail();
    expect(email.subject).toBe('Link To Card (test): Whop membership.activated for the Starter plan ended ignored:no_user');
    expect(email.text).toContain(`Whop membership: ${buyer.membershipId}`);
    expect(email.text).toContain(`Whop user: ${buyer.whopUserId}`);
    expect(email.text).toContain('Buyer email: not in the event');
    expect(email.text).toContain('Account: none found');
    expect(email.text).not.toContain('Whop payment:');
    // Not production or staging: the queries name the local database.
    expect(email.text).toContain('npx wrangler d1 execute DB --local --command');
  });

  it('a failed payment nobody here matches (ignored:no_user)', async () => {
    const event = unmatchedFailure();
    await expectResult(event, 'ignored:no_user');
    const email = onlyEmail();
    expect(email.subject).toBe('Link To Card (test): Whop payment.failed for the Starter plan ended ignored:no_user');
    expect(email.text).toContain('This payment attempt failed and charged nothing');
    expect(email.text).toContain('Buyer email: nobody@example.org');
  });

  it('a second Starter membership while Starter is in force (ignored:other_subscription): the account and its email', async () => {
    const { account } = await starterAccount();
    const second = membershipEvent(account, { membershipId: nextId('mem'), metadata: await metadataFor(account, 'starter'), at: now() + MINUTE });
    await expectResult(second, 'ignored:other_subscription');
    const email = onlyEmail();
    expect(email.subject).toBe('Link To Card (test): Whop membership.updated for the Starter plan ended ignored:other_subscription');
    expect(email.text).toContain(`Account: ${account.userId} (found by the webhook)`);
    // A 2026-11-25 membership names no buyer, and the account's email is not the payer's: no address at all, the account id names it.
    expect(email.text).toContain('Buyer email: not in the event');
    expect(email.text).not.toContain('Account email');
    expect(email.text).not.toContain(account.email);
    expect(email.html).not.toContain(account.email);
    expect(email.text).toContain('Refund it and cancel the membership in Whop, or apply it by hand.');
    expect((await userRow(account.userId)).paddle_subscription_id).toBe(account.membershipId);
  });

  it('a store purchase of Pro while Starter is in force, applied through its payment (ignored:other_subscription)', async () => {
    const { account } = await starterAccount();
    const pro = nextId('mem');
    apis.membership = (id) => Response.json({ id, status: 'active', variant_id: PLAN.pro, user_id: account.whopUserId, updated_at: iso(now() + MINUTE), cancel_at_period_end: false });
    const payment = paymentEvent(account, { item: 'pro', membershipId: pro, billingReason: 'subscription_create', configurationId: null });
    await expectResult(payment, 'ignored:other_subscription', PRODUCTION);
    const email = onlyEmail();
    expect(email.subject).toBe('Link To Card (production): Whop payment.succeeded for the Pro plan ended ignored:other_subscription');
    expect(email.text).toContain(`Whop membership: ${pro}`);
    expect(email.text).toContain(`Buyer email: ${account.email} (Whop's customer email in the event)`);
  });

  it('the membership of a deleted account still renewing (ignored:no_user): the account our signed metadata names, never the unsigned ltc_email', async () => {
    const account = await makeAccount();
    const metadata = await metadataFor(account, 'starter');
    await run(db, 'DELETE FROM users WHERE id = ?1', account.userId);
    await expectResult(membershipEvent(account, { metadata }), 'ignored:no_user');
    const email = onlyEmail();
    expect(email.text).toContain(`Account: ${account.userId} (named by our signed checkout metadata; no such account here now, it may have been deleted)`);
    expect(email.text).toContain('No account here matches it: no checkout metadata of ours naming an account that is still here,');
    expect(email.text).toContain('Buyer email: not in the event');
    // ltc_email is the account's address (and ltc_sig does not cover it): never in the alert.
    expect(metadata.ltc_email).toBe(account.email);
    expect(email.text).not.toContain(account.email);
    expect(email.html).not.toContain(account.email);
    expect(email.text).not.toContain(metadata.ltc_sig);
  });

  it('a status the Worker does not act on, a membership it cannot read, a top-up payment without an id, another business', async () => {
    const account = await makeAccount();
    const metadata = await metadataFor(account, 'starter');
    const drafted = membershipEvent(account, { status: 'drafted', metadata });
    await expectResult(drafted, 'ignored:unknown_status');
    const statusless = membershipEvent(account, { metadata });
    delete statusless.data.status;
    await expectResult(statusless, 'ignored:malformed');
    const idless = paymentEvent(account, { paymentId: null, metadata: await metadataFor(account, 'topup') });
    await expectResult(idless, 'ignored:malformed');
    const foreign = membershipEvent(account, { metadata, accountId: 'biz_someoneElse0' });
    await expectResult(foreign, 'ignored:other_account');

    expect(apis.emails.map((email) => email.subject)).toEqual([
      'Link To Card (test): Whop membership.updated for the Starter plan ended ignored:unknown_status',
      'Link To Card (test): Whop membership.updated for the Starter plan ended ignored:malformed',
      'Link To Card (test): Whop payment.succeeded for the top-up ended ignored:malformed',
      'Link To Card (test): Whop membership.updated for the Starter plan ended ignored:other_account',
    ]);
    expect(apis.emails[0]?.text).toContain(`Account: ${account.userId} (found by the webhook)`);
    // The top-up payment without an id: no payment line, the account named by our signed metadata.
    expect(apis.emails[2]?.text).not.toContain('Whop payment:');
    expect(apis.emails[2]?.text).toContain(`Account: ${account.userId} (named by our signed checkout metadata)`);
    expect(apis.emails[3]?.text).toContain('The event names another Whop business than WHOP_COMPANY_ID.');
  });

  it('error: alerts once across Whop\'s retries of the same webhook-id, and not again when a retry applies it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const account = await makeAccount();
    const event = paymentEvent(account, { metadata: await metadataFor(account, 'topup') });
    const broken = failingEnv(FAILING_RECORD);
    expect(await deliver(event, broken)).toMatchObject({ status: 500, body: ERROR_BODY });
    expect(await deliver(event, broken)).toMatchObject({ status: 500, body: ERROR_BODY });
    await expectResult(event, 'ignored:already_credited');
    expect(await deliver(event)).toMatchObject({ status: 200, body: { ok: true, duplicate: true } });

    const email = onlyEmail();
    expect(email.subject).toBe('Link To Card (test): Whop payment.succeeded for the top-up failed (error:), Whop retries it');
    expect(email.text).toContain('Result: error:D1 is unavailable');
    // The top-up was credited: only recording the result failed. So the email says it may not have been applied, never that it was not.
    expect(email.text).toContain('the Whop event payment.succeeded for the top-up ended in an error (error:): it may not have been applied, check the record.');
    expect(email.text).toContain('Whop took this payment: if it was not applied, a buyer may have paid without getting what they bought.');
    expect(email.text).toContain('Processing the event, or recording its result, failed, so the Worker answered 500 and Whop retries the delivery, about 12 times over about 3 days: it may have been applied before the error, or a retry may still apply it.');
    expect(email.text).toContain('What to do: check the record first, as the event may have been applied before the error or by a retry since.');
    expect(email.text).toContain(
      `Its row, with the result of the latest attempt (an error: there does not mean nothing was applied): npx wrangler d1 execute DB --local --command "SELECT event_type, result, processed_at FROM webhook_events WHERE event_id = '${event.id}'"`,
    );
    expect(email.text).toContain(`Its top-up, a row if it was credited: npx wrangler d1 execute DB --local --command "SELECT user_id, images, created_at, refunded_at FROM topups WHERE paddle_transaction_id = '${event.data.id}'"`);
    expect(await first(db, 'SELECT user_id FROM topups WHERE paddle_transaction_id = ?1', event.data.id)).toMatchObject({ user_id: account.userId });
    for (const untrue of ['was not applied as it should be', 'could not process', 'was not matched as it should be']) expect(email.text).not.toContain(untrue);
    expect(email.idempotencyKey).toBe(`whop-alert-test-${event.id}`);
  });

  it('error: on a membership applied before recording its result failed: the email says it may not have been applied, check the record', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const account = await makeAccount();
    const event = membershipEvent(account, { fixture: membershipActivated, metadata: await metadataFor(account, 'starter') });
    expect(await deliver(event, failingEnv(FAILING_RECORD))).toMatchObject({ status: 500, body: ERROR_BODY });
    // Applied: the account holds the membership on Starter.
    expect(await userRow(account.userId)).toMatchObject({ plan: 'starter', paddle_subscription_id: account.membershipId });
    const email = onlyEmail();
    expect(email.subject).toBe('Link To Card (test): Whop membership.activated for the Starter plan failed (error:), Whop retries it');
    expect(email.text).toContain('the Whop event membership.activated for the Starter plan ended in an error (error:): it may not have been applied, check the record.');
    expect(email.text).toContain("The event reports the membership's state (a plan starting, renewing or ending).");
    expect(email.text).toContain(
      `The account holding its membership, with its plan and the time of the last event applied to it: npx wrangler d1 execute DB --local --command "SELECT id, plan, subscription_status, cancel_at, subscription_event_at FROM users WHERE paddle_subscription_id = '${account.membershipId}'"`,
    );
    for (const untrue of ['was not applied as it should be', 'could not process']) expect(email.text).not.toContain(untrue);
    for (const untrue of ['was not applied as it should be', 'could not process']) expect(email.html).not.toContain(untrue);
  });

  it('error: of a first attempt that failed before applying anything: the same wording, since Whop retries it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const account = await makeAccount();
    const event = membershipEvent(account, { fixture: membershipActivated, metadata: await metadataFor(account, 'starter') });
    expect(await deliver(event, failingEnv(GRANT))).toMatchObject({ status: 500, body: ERROR_BODY });
    expect(await userRow(account.userId)).toMatchObject({ plan: 'free' });
    const email = onlyEmail();
    expect(email.text).toContain('ended in an error (error:): it may not have been applied, check the record.');
    expect(email.text).toContain('it may have been applied before the error, or a retry may still apply it');
    expect(email.text).not.toContain('was not applied as it should be');
    // Whop's retry applies it: no second email.
    await expectResult(event, 'ok');
    expect(apis.emails).toHaveLength(1);
    expect(await userRow(account.userId)).toMatchObject({ plan: 'starter' });
  });

  it('an ignored: alert keeps its wording: it was deliberately not applied', async () => {
    const { account } = await starterAccount();
    await expectResult(membershipEvent(account, { membershipId: nextId('mem'), metadata: await metadataFor(account, 'starter'), at: now() + MINUTE }), 'ignored:other_subscription');
    const email = onlyEmail();
    expect(email.text).toContain("The membership's state (a plan starting, renewing or ending) was not applied as it should be.");
    expect(email.text).not.toContain('may not have been applied');
    expect(email.text).not.toContain('Its top-up, a row if it was credited');
    expect(email.text).not.toContain('The account holding its membership, with its plan');
  });

  it('error: of a payment.failed: its row only, no top-up or account query (applying it changes nothing a query shows)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const account = await makeAccount();
    const event = paymentEvent(account, { fixture: paymentFailed, type: 'payment.failed', metadata: await metadataFor(account, 'topup') });
    expect(await deliver(event, failingEnv(FAILING_RECORD))).toMatchObject({ status: 500, body: ERROR_BODY });
    const email = onlyEmail();
    expect(email.text).toContain('This payment attempt failed and charged nothing.');
    expect(email.text).toContain('it may not have been applied, check the record.');
    expect(email.text).toContain(`WHERE event_id = '${event.id}'`);
    expect(email.text).not.toContain('FROM topups');
    expect(email.text).not.toContain('FROM users');
  });

  it("a Starter bought once Pro's cancel took effect, whose events are older than Pro's end, applied first (ignored:stale)", async () => {
    const { account, pro, proMetadata } = await proJustEnded();
    // Whop stamps Pro's end later than the new Starter's events, and it is applied first.
    await expectResult(membershipEvent(account, { type: 'membership.deactivated', item: 'pro', membershipId: pro, metadata: proMetadata, status: 'expired', cancelAtPeriodEnd: true, at: now() + 5 * MINUTE }), 'ok');
    const metadata = await metadataFor(account, 'starter');
    await expectResult(membershipEvent(account, { fixture: membershipActivated, type: 'membership.activated', metadata }), 'ignored:stale');
    await expectResult(membershipEvent(account, { metadata }), 'ignored:stale');
    // Its payment, found by our metadata, applies nothing itself.
    await expectResult(
      paymentEvent(account, { item: 'starter', membershipId: account.membershipId, metadata, billingReason: 'subscription_create', configurationId: nextId('ch') }),
      'ok:subscription_payment',
    );
    expect((await userRow(account.userId)).plan).toBe('free');
    expect(apis.emails.map((email) => email.subject)).toEqual([
      'Link To Card (test): Whop membership.activated for the Starter plan ended ignored:stale',
      'Link To Card (test): Whop membership.updated for the Starter plan ended ignored:stale',
    ]);
    expect(apis.emails[0]?.text).toContain('An older event of a renewing membership the account does not hold, while the account has nothing in force');
    expect(apis.emails[0]?.text).toContain(`Whop membership: ${account.membershipId}`);
    expect(apis.emails[0]?.text).toContain(`Account: ${account.userId} (found by the webhook)`);
  });

  it("the same Starter while Pro's end is applied concurrently: its grant loses the race (ignored:stale)", async () => {
    const { account, pro } = await proJustEnded();
    // revokePlan of Pro's end, stamped 5 minutes after the Starter's event, lands between the Starter's read and its grant.
    const proEnds = (): Promise<number> =>
      run(db, "UPDATE users SET plan = 'free', paddle_subscription_id = ?1, subscription_status = 'expired', period_start = NULL, period_end = NULL, cancel_at = NULL, subscription_event_at = ?2 WHERE id = ?3", pro, now() + 5 * MINUTE, account.userId);
    await expectResult(membershipEvent(account, { fixture: membershipActivated, type: 'membership.activated', metadata: await metadataFor(account, 'starter') }), 'ignored:stale', racingEnv(GRANT, proEnds));
    expect(onlyEmail().subject).toBe('Link To Card (test): Whop membership.activated for the Starter plan ended ignored:stale');
    expect((await userRow(account.userId)).plan).toBe('free');
  });

  it('the same lost race when the re-read of the account then fails: still 200 ignored:stale, and it alerts', async () => {
    const { account, pro } = await proJustEnded();
    // After Pro's end lands, the database fails the handler's re-read of the account (findUser by id).
    let armed = false;
    const inner = WHOP.DB;
    const rereadFails: Env = {
      ...WHOP,
      DB: {
        prepare(sql: string): D1PreparedStatement {
          if (armed && sql.includes('FROM users WHERE id = ?1')) throw new Error('D1 is unavailable');
          return inner.prepare(sql);
        },
        batch: (statements: D1PreparedStatement[]) => inner.batch(statements),
      } as unknown as D1Database,
    };
    const proEnds = async (): Promise<void> => {
      await run(db, "UPDATE users SET plan = 'free', paddle_subscription_id = ?1, subscription_status = 'expired', period_start = NULL, period_end = NULL, cancel_at = NULL, subscription_event_at = ?2 WHERE id = ?3", pro, now() + 5 * MINUTE, account.userId);
      armed = true;
    };
    await expectResult(membershipEvent(account, { fixture: membershipActivated, type: 'membership.activated', metadata: await metadataFor(account, 'starter') }), 'ignored:stale', racingEnv(GRANT, proEnds, rereadFails));
    expect(onlyEmail().subject).toBe('Link To Card (test): Whop membership.activated for the Starter plan ended ignored:stale');
    expect((await userRow(account.userId)).plan).toBe('free');
  });
});

/* ------------------------------------------------------------------ */
/* Normal flows: no email at all                                        */
/* ------------------------------------------------------------------ */

describe('the normal flows send no alert', () => {
  afterEach(() => {
    expect(apis.emails).toEqual([]);
  });

  it('a Starter purchase whose membership events arrive out of order (ignored:stale)', async () => {
    const account = await makeAccount();
    const metadata = await metadataFor(account, 'starter');
    await expectResult(membershipEvent(account, { metadata, at: now() + 2 * MINUTE }), 'ok');
    await expectResult(membershipEvent(account, { fixture: membershipActivated, type: 'membership.activated', metadata, at: now() + MINUTE }), 'ignored:stale');
    await expectResult(
      paymentEvent(account, { item: 'starter', membershipId: account.membershipId, metadata, billingReason: 'subscription_create', configurationId: nextId('ch') }),
      'ok:subscription_payment',
    );
    expect(await userRow(account.userId)).toMatchObject({ plan: 'starter', paddle_subscription_id: account.membershipId });
  });

  it('Starter to Pro, then the old Starter membership\'s later events and its end (ignored:other_subscription, ignored:stale)', async () => {
    const { account, metadata } = await starterAccount();
    const pro = nextId('mem');
    const proMetadata = await metadataFor(account, 'pro', account.membershipId);
    await expectResult(membershipEvent(account, { fixture: membershipActivated, type: 'membership.activated', item: 'pro', membershipId: pro, metadata: proMetadata, at: now() + MINUTE }), 'ok:replaced');
    expect(apis.whop).toEqual([{ method: 'POST', url: `https://api.whop.com/api/v1/memberships/${account.membershipId}/cancel` }]);
    await expectResult(paymentEvent(account, { item: 'pro', membershipId: pro, metadata: proMetadata, billingReason: 'subscription_create', configurationId: nextId('ch') }), 'ok:subscription_payment');
    // The cancel the Worker asked for comes back as the old membership's update: it ends with its period.
    await expectResult(membershipEvent(account, { metadata, cancelAtPeriodEnd: true, at: now() + 2 * MINUTE }), 'ignored:other_subscription');
    // An older event of it, delivered late.
    await expectResult(membershipEvent(account, { fixture: membershipActivated, type: 'membership.activated', metadata, at: now() - MINUTE }), 'ignored:stale');
    // Its end, a month later, in both shapes Whop may send.
    await expectResult(membershipEvent(account, { metadata, status: 'canceled', cancelAtPeriodEnd: true, at: now() + 29 * DAY_MS }), 'ignored:other_subscription');
    await expectResult(membershipEvent(account, { type: 'membership.deactivated', metadata, status: 'expired', at: now() + 29 * DAY_MS + MINUTE }), 'ignored:other_subscription');
    // Pro's own renewal.
    await expectResult(membershipEvent(account, { item: 'pro', membershipId: pro, metadata: proMetadata, at: now() + 30 * DAY_MS }), 'ok');
    expect(await userRow(account.userId)).toMatchObject({ plan: 'pro', paddle_subscription_id: pro });
  });

  it('a renewal: the membership\'s new period, its payment and the activation Whop also sends', async () => {
    const { account, metadata } = await starterAccount();
    const renewed = now() + 29 * DAY_MS;
    await expectResult(membershipEvent(account, { metadata, at: renewed, periodStart: renewed }), 'ok');
    await expectResult(
      paymentEvent(account, { item: 'starter', membershipId: account.membershipId, metadata, billingReason: 'subscription_cycle', checkoutSurface: 'off_session', configurationId: null }),
      'ok:subscription_payment',
    );
    await expectResult(membershipEvent(account, { fixture: membershipActivated, type: 'membership.activated', metadata, at: renewed, periodStart: renewed }), 'ok');
    // A failed renewal attempt Whop retries is noted, not alerted.
    await expectResult(paymentEvent(account, { fixture: paymentFailed, item: 'starter', membershipId: account.membershipId, metadata }), 'ok:payment_failed');
  });

  it('a top-up purchase and the membership of the top-up plan it makes (ignored:topup_membership)', async () => {
    const account = await makeAccount();
    const metadata = await metadataFor(account, 'topup');
    const payment = paymentEvent(account, { metadata });
    await expectResult(payment, 'ok');
    const topupMembership = nextId('mem');
    await expectResult(membershipEvent(account, { fixture: membershipActivated, type: 'membership.activated', item: 'topup', membershipId: topupMembership, status: 'completed', metadata }), 'ignored:topup_membership');
    await expectResult(membershipEvent(account, { item: 'topup', membershipId: topupMembership, status: 'completed', metadata }), 'ignored:topup_membership');
    // The same payment again under another webhook-id (a resend): its top-up is there already.
    await expectResult({ ...structuredClone(payment), id: nextId('msg') }, 'ignored:already_credited');
  });

  it('a full refund of a top-up, in order and with the refund first (ignored:refunded_before_credit)', async () => {
    const account = await makeAccount();
    const metadata = await metadataFor(account, 'topup');
    const paid = paymentEvent(account, { metadata });
    await expectResult(paid, 'ok');
    await expectResult(refundEvent(String(paid.data.id)), 'ok');

    const later = paymentEvent(account, { metadata });
    await expectResult(refundEvent(String(later.data.id)), 'ok:refunded_before_credit');
    await expectResult(later, 'ignored:refunded_before_credit');
  });

  it('a cancellation at period end, then the end', async () => {
    const { account, metadata } = await starterAccount();
    await expectResult(membershipEvent(account, { metadata, cancelAtPeriodEnd: true, at: now() + MINUTE }), 'ok');
    await expectResult(membershipEvent(account, { metadata, status: 'canceled', cancelAtPeriodEnd: true, at: now() + 2 * MINUTE }), 'ok');
    expect((await userRow(account.userId)).plan).toBe('free');
  });

  it("an account deleted after its period-end cancel (GO-LIVE.md section 8), then its membership's end (ignored:no_user)", async () => {
    const { account, metadata } = await starterAccount();
    // The owner cancels the membership in the Whop dashboard at period end, then marks the account.
    await expectResult(membershipEvent(account, { metadata, cancelAtPeriodEnd: true, at: now() + MINUTE }), 'ok');
    expect(
      await run(db, "UPDATE users SET suspended_at = ?1, suspended_reason = 'deletion requested', deletion_requested_at = ?1 WHERE id = ?2", now(), account.userId),
    ).toBe(1);
    await runCleanup(env, now() + DAY_MS);
    expect(await getUserById(db, account.userId)).toBeNull();
    // A month later Whop ends the membership: no account holds it, and it can neither charge nor be served.
    await expectResult(membershipEvent(account, { metadata, status: 'canceled', cancelAtPeriodEnd: true, at: now() + 29 * DAY_MS }), 'ignored:no_user');
    await expectResult(membershipEvent(account, { type: 'membership.deactivated', metadata, status: 'expired', at: now() + 29 * DAY_MS + MINUTE }), 'ignored:no_user');
  });

  it('an event that loses the write race to a newer event of the same membership (ignored:stale, grantPlan and revokePlan refused)', async () => {
    const { account, metadata } = await starterAccount();
    const newerAt = (at: number) => (): Promise<number> => run(db, 'UPDATE users SET subscription_event_at = ?1 WHERE id = ?2', at, account.userId);
    await expectResult(membershipEvent(account, { metadata, at: now() + MINUTE }), 'ignored:stale', racingEnv(GRANT, newerAt(now() + 2 * MINUTE)));
    await expectResult(membershipEvent(account, { metadata, status: 'canceled', at: now() + 3 * MINUTE }), 'ignored:stale', racingEnv(REVOKE, newerAt(now() + 4 * MINUTE)));
    expect(await userRow(account.userId)).toMatchObject({ plan: 'starter', paddle_subscription_id: account.membershipId });
  });

  it("a Starter bought once Pro's cancel took effect, with its events newer than Pro's end: applied, nothing to alert", async () => {
    const { account, pro, proMetadata } = await proJustEnded();
    await expectResult(membershipEvent(account, { type: 'membership.deactivated', item: 'pro', membershipId: pro, metadata: proMetadata, status: 'expired', cancelAtPeriodEnd: true }), 'ok');
    const metadata = await metadataFor(account, 'starter');
    await expectResult(membershipEvent(account, { fixture: membershipActivated, type: 'membership.activated', metadata, at: now() + MINUTE }), 'ok');
    // Pro's own older events, delivered late, stay ignored: it has ended.
    await expectResult(membershipEvent(account, { item: 'pro', membershipId: pro, metadata: proMetadata, cancelAtPeriodEnd: true, at: now() - 15 * MINUTE }), 'ignored:stale');
    expect(await userRow(account.userId)).toMatchObject({ plan: 'starter', paddle_subscription_id: account.membershipId });
  });

  it("Whop's dashboard test events: their placeholder plan is none of ours, whatever they end with", async () => {
    // As Whop sends them to this business (production's at 23:46:25 UTC ended ignored:unknown_plan), and untouched.
    for (const bindings of [WHOP, PRODUCTION]) {
      for (const fixture of [paymentSucceeded, paymentFailed, membershipActivated, membershipUpdated]) {
        const sample = structuredClone(fixture) as WhopFixture;
        sample.id = nextId('msg');
        sample.account_id = COMPANY;
        const expected = sample.type === 'payment.failed' ? 'ignored:no_user' : 'ignored:unknown_plan';
        await expectResult(sample, expected, bindings);
        const untouched = { ...(structuredClone(fixture) as WhopFixture), id: nextId('msg') };
        await expectResult(untouched, 'ignored:other_account', bindings);
      }
    }
  });

  it('refunds and disputes never alert, whatever they end with', async () => {
    const account = await makeAccount();
    const starterPayment = nextId('pay');
    const topupPayment = nextId('pay');
    await expectResult(refundEvent(topupPayment, { fixture: refundCreated }), 'ignored:refund_pending');
    await expectResult(refundEvent(starterPayment, { item: 'starter' }), 'ignored:not_topup');
    await expectResult(paymentEvent(account, { paymentId: topupPayment, metadata: await metadataFor(account, 'topup') }), 'ok');
    await expectResult(refundEvent(topupPayment, { amount: 1 }), 'ignored:partial_refund');
    await expectResult(disputeEvent(topupPayment, 'needs_response', 'topup', disputeCreated), 'ignored:dispute_needs_response');
    await expectResult(disputeEvent(starterPayment, 'lost', 'starter'), 'ignored:not_topup');
    await expectResult(disputeEvent(topupPayment, 'lost', 'topup'), 'ok');
    await expectResult(disputeEvent(topupPayment, 'lost', 'topup'), 'ignored:already_refunded');
  });
});

/* ------------------------------------------------------------------ */
/* Rate limit                                                          */
/* ------------------------------------------------------------------ */

describe('the rate limit: once per event id, a daily cap, and a failed send gives both back', () => {
  it(`sends at most ${WHOP_ALERTS_PER_DAY} a UTC day; the one that reaches the cap says so, later ones are suppressed until the next day`, async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(WHOP_ALERTS_PER_DAY).toBe(20);
    for (let n = 0; n < WHOP_ALERTS_PER_DAY; n++) await expectResult(unmatchedFailure(), 'ignored:no_user');
    expect(sent()).toHaveLength(WHOP_ALERTS_PER_DAY);
    const last = sent()[WHOP_ALERTS_PER_DAY - 1]!;
    expect(last.subject).toBe('Link To Card (test): Whop payment.failed for the Starter plan ended ignored:no_user (daily alert cap reached)');
    expect(last.text).toContain(`This is alert ${WHOP_ALERTS_PER_DAY} of today (UTC), the daily cap: further alerts today are suppressed. Run GO-LIVE-WHOP.md check 6 to see every delivery.`);
    for (const email of sent().slice(0, -1)) {
      expect(email.subject).not.toContain('cap');
      expect(email.text).toContain(`Sent once per event and at most ${WHOP_ALERTS_PER_DAY} times per UTC day.`);
    }

    const suppressed = unmatchedFailure();
    await expectResult(suppressed, 'ignored:no_user');
    expect(apis.emails).toHaveLength(WHOP_ALERTS_PER_DAY);
    expect(warn.mock.calls.flat().join(' ')).toContain(`whop alert for ${suppressed.id} (payment.failed, ignored:no_user) suppressed: ${WHOP_ALERTS_PER_DAY} alerts were sent today (UTC)`);
    // The suppressed event keeps no claim: an error: retried on a later day may still alert then.
    expect(await claimOf(suppressed.id)).toBeNull();
    expect(await alertsToday()).toBe(WHOP_ALERTS_PER_DAY);

    // The next UTC day (a day of its own: the next test starts on the one after).
    vi.setSystemTime(BASE + ++day * DAY_MS);
    await expectResult(unmatchedFailure(), 'ignored:no_user');
    expect(apis.emails).toHaveLength(WHOP_ALERTS_PER_DAY + 1);
    expect(apis.emails.at(-1)?.subject).not.toContain('cap');
    expect(await alertsToday()).toBe(1);
  });

  it('a send that fails (an error status, a network failure, a timeout) releases the event and its slot, so the retry of an error: alerts', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const account = await makeAccount();
    const event = paymentEvent(account, { metadata: await metadataFor(account, 'topup') });
    const broken = failingEnv(FAILING_RECORD);
    const failures: Array<() => Response | Promise<Response>> = [
      () => Response.json({ statusCode: 500, name: 'application_error', message: 'Something went wrong' }, { status: 500 }),
      () => Promise.reject(new TypeError('Network connection lost.')),
      () => Promise.reject(new DOMException('The operation timed out.', 'TimeoutError')),
    ];
    for (const failure of failures) {
      apis.resend = failure;
      expect(await deliver(event, broken)).toMatchObject({ status: 500, body: ERROR_BODY });
      expect(await claimOf(event.id)).toBeNull();
      expect(await alertsToday()).toBe(0);
    }
    expect(log.mock.calls.flat().join(' ')).toContain(`whop alert for ${event.id} (payment.succeeded, error:) not sent:`);
    apis.resend = () => Response.json({ id: 'em_alert' });
    expect(await deliver(event, broken)).toMatchObject({ status: 500, body: ERROR_BODY });
    // Each failure is a transient one: tried twice, with the same key.
    expect(apis.emails.map((email) => email.status)).toEqual([500, 500, 0, 0, 0, 0, 200]);
    expect(new Set(apis.emails.map((email) => email.idempotencyKey))).toEqual(new Set([`whop-alert-test-${event.id}`]));
    expect(await alertsToday()).toBe(1);
    // The next retry finds the top-up credited by the first attempt: nothing more is sent.
    await expectResult(event, 'ignored:already_credited');
    expect(sent()).toHaveLength(1);
  });

  it('two deliveries of the same event at once send one email', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const account = await makeAccount();
    const event = paymentEvent(account, { metadata: await metadataFor(account, 'topup') });
    const broken = failingEnv(FAILING_RECORD);
    const answers = await Promise.all([deliver(event, broken), deliver(event, broken)]);
    expect(answers.map((answer) => answer.status)).toEqual([500, 500]);
    expect(sent()).toHaveLength(1);
  });

  it('a send that fails in transit (a 5xx, a 429, the network, a timeout) is tried once more, with the same key and body', async () => {
    expect(RETRY_DELAY_MS).toBe(2_000);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const transient: Array<() => Response | Promise<Response>> = [
      () => Response.json({ statusCode: 500, name: 'internal_server_error', message: 'Something went wrong' }, { status: 500 }),
      () => Response.json({ statusCode: 429, name: 'rate_limit_exceeded', message: 'Too many requests' }, { status: 429 }),
      () => new Response('Bad gateway', { status: 502 }),
      () => Promise.reject(new TypeError('Network connection lost.')),
      () => Promise.reject(new DOMException('The operation timed out.', 'TimeoutError')),
    ];
    for (const failure of transient) {
      apis.emails = [];
      let calls = 0;
      apis.resend = () => (++calls === 1 ? failure() : Response.json({ id: 'em_alert' }));
      // A paid top-up nobody matches: answered 200, so Whop never sends it again.
      const event = paymentEvent(stranger(), { email: 'buyer@example.org' });
      await expectResult(event, 'ignored:no_user');
      const [first, second] = apis.emails;
      expect(apis.emails).toHaveLength(2);
      expect(second?.status).toBe(200);
      expect({ subject: second?.subject, text: second?.text, html: second?.html, key: second?.idempotencyKey }).toEqual({ subject: first?.subject, text: first?.text, html: first?.html, key: first?.idempotencyKey });
      expect(await claimOf(event.id)).not.toBeNull();
      expect(warn.mock.calls.flat().join(' ')).toContain(`whop alert for ${event.id} (payment.succeeded, ignored:no_user): the send failed (`);
    }
    expect(await alertsToday()).toBe(transient.length);
  });

  it('when the second try fails too, an ignored: alert gives its claim and slot back and is only logged; a refused send is tried once', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    apis.resend = () => Response.json({ statusCode: 500, name: 'application_error', message: 'Something went wrong' }, { status: 500 });
    const event = unmatchedFailure();
    await expectResult(event, 'ignored:no_user');
    expect(apis.emails.map((email) => email.status)).toEqual([500, 500]);
    expect(await claimOf(event.id)).toBeNull();
    expect(await alertsToday()).toBe(0);
    expect(log.mock.calls.flat().join(' ')).toContain(`whop alert for ${event.id} (payment.failed, ignored:no_user) not sent: application_error`);

    // Resend refused the message itself: another try would be refused too.
    apis.emails = [];
    apis.resend = () => Response.json({ statusCode: 422, name: 'validation_error', message: 'Invalid `to` field.' }, { status: 422 });
    await expectResult(unmatchedFailure(), 'ignored:no_user');
    expect(apis.emails.map((email) => email.status)).toEqual([422]);
    // No RESEND_API_KEY: nothing reaches Resend, and nothing is tried again.
    apis.emails = [];
    await expectResult(unmatchedFailure(), 'ignored:no_user', { ...WHOP, RESEND_API_KEY: '' });
    expect(apis.emails).toEqual([]);
    expect(await alertsToday()).toBe(0);
  });

  it('a failure between the claim and the send gives the claim back, so the next retry of the error: alerts', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const account = await makeAccount();
    const event = paymentEvent(account, { metadata: await metadataFor(account, 'topup'), email: null });
    // The day's slot cannot be taken: nothing is sent, and neither the claim nor a slot is kept.
    expect(await deliver(event, failingEnv(ALERT_SLOT, 'D1 is unavailable', failingEnv(FAILING_RECORD)))).toMatchObject({ status: 500, body: ERROR_BODY });
    expect(apis.emails).toEqual([]);
    expect(await claimOf(event.id)).toBeNull();
    expect(await alertsToday()).toBe(0);
    expect(log.mock.calls.flat().join(' ')).toContain(`whop alert for ${event.id} (payment.succeeded, error:) failed: D1 is unavailable`);

    expect(await deliver(event, failingEnv(FAILING_RECORD))).toMatchObject({ status: 500, body: ERROR_BODY });
    expect(sent()).toHaveLength(1);
    expect(await claimOf(event.id)).not.toBeNull();
    expect(await alertsToday()).toBe(1);
  });

  it("the account's row failing to read does not hold the alert back: it goes out without what that read adds", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const account = await makeAccount();
    const event = paymentEvent(account, { metadata: await metadataFor(account, 'topup'), email: null });
    expect(await deliver(event, failingEnv('SELECT id FROM users WHERE id', 'D1 is unavailable', failingEnv(FAILING_RECORD)))).toMatchObject({ status: 500, body: ERROR_BODY });
    const email = onlyEmail();
    expect(email.status).toBe(200);
    expect(email.text).toContain(`Account: ${account.userId} (named by our signed checkout metadata)`);
    expect(email.text).toContain('Buyer email: not in the event');
    expect(email.text).not.toContain(account.email);
    expect(await alertsToday()).toBe(1);
  });

  it('a release that fails is tried again; the slot and the claim always go back together', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const account = await makeAccount();
    apis.resend = () => Response.json({ statusCode: 500, name: 'application_error', message: 'Something went wrong' }, { status: 500 });
    const event = paymentEvent(account, { metadata: await metadataFor(account, 'topup') });
    expect(await deliver(event, flakyEnv(ALERT_RELEASE, 1, failingEnv(FAILING_RECORD)))).toMatchObject({ status: 500, body: ERROR_BODY });
    expect(await claimOf(event.id)).toBeNull();
    expect(await alertsToday()).toBe(0);
    // Failing twice, the release leaves both: the claim and its slot, never one of them.
    const other = paymentEvent(account, { metadata: await metadataFor(account, 'topup') });
    expect(await deliver(other, flakyEnv(ALERT_RELEASE, 2, failingEnv(FAILING_RECORD)))).toMatchObject({ status: 500, body: ERROR_BODY });
    expect(await claimOf(other.id)).not.toBeNull();
    expect(await alertsToday()).toBe(1);
    expect(log.mock.calls.flat().join(' ')).toContain(`whop alert for ${other.id} (payment.succeeded, error:): its claim could not be released, so no retry of it alerts for 5 days`);
    // The first event's next retry alerts.
    apis.resend = () => Response.json({ id: 'em_alert' });
    expect(await deliver(event, failingEnv(FAILING_RECORD))).toMatchObject({ status: 500, body: ERROR_BODY });
    expect(sent()).toHaveLength(1);
  });

  it("every retry's email is the same, so Resend can match it to its key: Received is when the event first arrived", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const account = await makeAccount();
    const event = paymentEvent(account, { metadata: await metadataFor(account, 'topup') });
    const firstArrival = iso(now());
    apis.resend = () => Response.json({ statusCode: 422, name: 'validation_error', message: 'Invalid `to` field.' }, { status: 422 });
    expect(await deliver(event, failingEnv(FAILING_RECORD))).toMatchObject({ status: 500, body: ERROR_BODY });
    // Whop's next retry, half an hour later (the same UTC day).
    vi.setSystemTime(now() + 30 * MINUTE);
    apis.resend = () => Response.json({ id: 'em_alert' });
    expect(await deliver(event, failingEnv(FAILING_RECORD))).toMatchObject({ status: 500, body: ERROR_BODY });
    expect(apis.emails.map((email) => email.status)).toEqual([422, 200]);
    expect(apis.emails[1]?.text).toBe(apis.emails[0]?.text);
    expect(apis.emails[1]?.text).toContain(`Received: ${firstArrival} (UTC)`);
  });
});

/* ------------------------------------------------------------------ */
/* The webhook's answer never changes                                   */
/* ------------------------------------------------------------------ */

describe("the webhook's answer is the same with the alert, whatever the alert meets", () => {
  const conditions: Array<[string, (bindings: Env) => Env, () => Response | Promise<Response>]> = [
    ['Resend accepts', (bindings) => bindings, () => Response.json({ id: 'em_alert' })],
    ['Resend answers 500', (bindings) => bindings, () => Response.json({ name: 'application_error' }, { status: 500 })],
    ['Resend is unreachable', (bindings) => bindings, () => Promise.reject(new TypeError('Network connection lost.'))],
    ['Resend times out', (bindings) => bindings, () => Promise.reject(new DOMException('The operation timed out.', 'TimeoutError'))],
    ['SUPPORT_EMAIL is empty', (bindings) => ({ ...bindings, SUPPORT_EMAIL: '' }), () => Response.json({ id: 'em_alert' })],
    ['RESEND_API_KEY is not set', (bindings) => ({ ...bindings, RESEND_API_KEY: '' }), () => Response.json({ id: 'em_alert' })],
    ['the alert\'s own database writes fail', (bindings) => failingEnv('tool_usage', 'D1 is unavailable', bindings), () => Response.json({ id: 'em_alert' })],
  ];

  it.each(conditions)('%s: an ignored: delivery answers 200 with its result, an error: delivery the same 500', async (_name, bindingsFor, resend) => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    apis.resend = resend;
    // The reference: the same kinds of delivery without an ExecutionContext, where no alert runs.
    const reference = {
      ignored: await deliver(unmatchedFailure(), WHOP, { withContext: false }),
      error: await deliver(paymentEvent(await makeAccount()), failingEnv(FAILING_RECORD), { withContext: false }),
    };
    expect(reference.ignored).toMatchObject({ status: 200, body: { ok: true, result: 'ignored:no_user' } });
    expect(reference.ignored.contentType).toMatch(/^application\/json/);
    expect(reference.error).toMatchObject({ status: 500, contentType: 'application/json; charset=utf-8', body: ERROR_BODY });
    expect(apis.emails).toEqual([]);

    expect(await deliver(unmatchedFailure(), bindingsFor(WHOP))).toEqual(reference.ignored);
    const account = await makeAccount();
    expect(await deliver(paymentEvent(account, { metadata: await metadataFor(account, 'topup') }), bindingsFor(failingEnv(FAILING_RECORD)))).toEqual(reference.error);
  });

  it('SUPPORT_EMAIL empty: one log line naming the event, nothing claimed, nothing sent', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const event = unmatchedFailure();
    await expectResult(event, 'ignored:no_user', { ...WHOP, SUPPORT_EMAIL: '  ' });
    expect(apis.emails).toEqual([]);
    expect(log.mock.calls).toEqual([[`whop alert for ${event.id} (payment.failed, ignored:no_user) not sent: SUPPORT_EMAIL is not set`]]);
    expect(await claimOf(event.id)).toBeNull();
    expect(await alertsToday()).toBe(0);
  });

  it('the answer does not wait for the alert: it is in while Resend has not answered yet', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    apis.resend = async () => {
      await gate;
      return Response.json({ id: 'em_alert' });
    };
    let answeredBeforeResend = false;
    const delivery = await deliver(unmatchedFailure(), WHOP, {
      beforeBackground: () => {
        answeredBeforeResend = apis.emails.every((email) => email.status === 0);
        release();
      },
    });
    expect(delivery).toMatchObject({ status: 200, body: { ok: true, result: 'ignored:no_user' } });
    expect(answeredBeforeResend).toBe(true);
    expect(sent()).toHaveLength(1);
  });

  it('logs name the event id and never an email address', async () => {
    const lines: string[] = [];
    for (const method of ['error', 'warn', 'log'] as const) vi.spyOn(console, method).mockImplementation((...args: unknown[]) => void lines.push(args.map(String).join(' ')));
    apis.resend = () => Response.json({ name: 'validation_error', message: 'Invalid `to` field.' }, { status: 422 });
    const event = unmatchedFailure();
    await expectResult(event, 'ignored:no_user');
    expect(lines.join('\n')).toContain(event.id);
    expect(lines.join('\n')).not.toMatch(/[^\s@]+@[^\s@]+\.[a-z]+/i);
  });
});

/* ------------------------------------------------------------------ */
/* What the email may contain                                          */
/* ------------------------------------------------------------------ */

describe('the email is an allowlist: no card, address, phone, IP, metadata signature, header or secret', () => {
  it('none of the sentinels of the payloads, the signature or the Worker\'s secrets reach any alert', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const signatures: string[] = [];
    const signatureOf = async (event: WhopFixture): Promise<void> => {
      signatures.push((await whopHeaders(event.id, JSON.stringify(event), SECRET))['webhook-signature']!.slice(3));
    };
    const { account } = await starterAccount();
    const secondMetadata = await metadataFor(account, 'starter');
    const events = [
      // A paid top-up nobody matches, with every payment detail Whop sends.
      paymentEvent(stranger(), { email: 'someone@example.org' }),
      // A failed payment whose metadata, ltc_sig included, was signed for Pro and arrives on Starter: it matches nobody.
      paymentEvent(stranger(), { fixture: paymentFailed, item: 'starter', metadata: await metadataFor(account, 'pro'), email: null }),
      // A second Starter membership of the account, with our signed metadata.
      membershipEvent(account, { membershipId: nextId('mem'), metadata: secondMetadata, at: now() + MINUTE }),
    ];
    for (const event of events) {
      await signatureOf(event);
      await deliver(event, PRODUCTION);
    }
    // An error whose message carries a secret: the recorded result keeps the message, the email does not.
    const failing = paymentEvent(account, { metadata: await metadataFor(account, 'topup') });
    await deliver(failing, failingEnv(FAILING_RECORD, `D1 is unavailable (${SECRETS.WHOP_API_KEY} ${SECRETS.SIGNING_MASTER_SECRET})`));
    expect(apis.emails).toHaveLength(4);
    expect(apis.emails[3]?.text).toContain('Result: error:D1 is unavailable ([redacted] [redacted])');

    const everything = JSON.stringify(apis.emails.map(({ subject, text, html }) => ({ subject, text, html })));
    expect(everything).not.toContain('SENTINEL');
    for (const forbidden of [secondMetadata.ltc_sig, 'ltc_sig', 'payment_instrument', 'billing_address', 'webhook-signature', '4242', 'visa', 'Marcus Webb', ...signatures]) {
      expect(everything, forbidden).not.toContain(forbidden);
    }
    // The fields that are there are the allowlisted ones.
    expect(apis.emails[2]?.text).toContain(`Account: ${account.userId} (found by the webhook)`);
  });

  it('escapes the HTML version, checks the email address and leaves the row query out for an id it cannot quote', async () => {
    // A webhook-id is any printable ASCII without spaces.
    await deliver(paymentEvent(stranger(), { email: "o'brien&co@example.org" }), PRODUCTION, { webhookId: `msg_<b>bold</b>&"x"` });
    await deliver(paymentEvent(stranger(), { email: 'not an email <a@b>' }), PRODUCTION);

    const [odd, bad] = apis.emails;
    expect(odd?.text).toContain('Event id: msg_<b>bold</b>&"x"');
    expect(odd?.html).toContain('Event id: msg_&lt;b&gt;bold&lt;/b&gt;&amp;&quot;x&quot;');
    expect(odd?.html).not.toContain('<b>');
    expect(odd?.html).toContain("Buyer email: o'brien&amp;co@example.org");
    expect(odd?.text).not.toContain('Its row:');
    expect(odd?.idempotencyKey).toBe('whop-alert-production-msg_<b>bold</b>&"x"');
    expect(bad?.text).toContain('Buyer email: not in the event');
    expect(bad?.text).toContain('Its row:');
  });

  it('an idempotency key that would pass 256 characters is the SHA-256 of the event id', async () => {
    const webhookId = `msg_${'x'.repeat(240)}`;
    await deliver(unmatchedFailure(), WHOP, { webhookId });
    expect(onlyEmail().idempotencyKey).toMatch(/^whop-alert-test-[0-9a-f]{64}$/);
  });
});
