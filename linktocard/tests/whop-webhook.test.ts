// Whop webhooks (POST /api/webhooks/whop), entitlements, the signed checkout metadata and the
// REST client. Payloads are the fixtures in tests/fixtures/whop (the examples of Whop's OpenAPI spec
// at api_version_date 2026-11-25, the version the webhook is pinned to, plus older shapes kept as a
// fallback; see the README there) with ids, plan ids, statuses and dates replaced, signed here with a
// test secret. The suite runs on the 2026-11-25 fixtures; "older shapes" runs the main paths on the others.
// The deployment under test sells through Whop: WHOP below is the pool's env plus the Whop values,
// the way tests/paddle-webhook.test.ts passes its bindings.
import { createExecutionContext, createScheduledController, waitOnExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { billingProvider } from '../src/billing/entitlements';
import { checkoutOpen } from '../src/billing/offers';
import { applyPaddleEvent, paddleClientConfig } from '../src/billing/paddle';
import { TOPUP } from '../src/billing/plans';
import {
  WHOP_API_VERSION_DATE,
  WHOP_CANCEL_ALARM_SUBJECT,
  WHOP_HANDLED_EVENT_TYPES,
  WHOP_RECOMMENDED_EVENTS,
  WHOP_WEBHOOK_TOLERANCE_SECONDS,
  applyWhopEvent,
  billingProviderOf,
  cancelWhopMembershipAtPeriodEnd,
  createWhopCheckoutConfiguration,
  deleteWhopCheckoutConfiguration,
  noteId,
  parseWhopEvent,
  readWhopMoney,
  readWhopPeriodTime,
  retrieveWhopMembership,
  runWhopPendingCancels,
  signWhopCheckoutMetadata,
  verifiedCheckoutMetadata,
  verifyWhopSignature,
  whopApiBase,
  whopCheckoutConfig,
  whopCheckoutOrigin,
  whopCheckoutUrl,
  whopOrdersUrl,
  whopWebhookSecrets,
  type WhopCheckoutMetadata,
  type WhopItem,
} from '../src/billing/whop';
import { DAY_MS } from '../src/config';
import { all, first, getUserById, run } from '../src/db/client';
import { ApiError } from '../src/lib/errors';
import { getUsage } from '../src/lib/quota';
import worker from '../src/index';
import { whopWebhookRouter } from '../src/routes/webhooks/whop';
import type { Env, TopupRow, UserRow } from '../src/types';
import { call, requestUrl, whopHeaders, whopSignature } from './app-helpers';
// The shape the pinned webhook delivers (api_version_date 2026-11-25).
import disputeCreated from './fixtures/whop/dispute.created.2026-11-25.json';
import disputeUpdated from './fixtures/whop/dispute.updated.2026-11-25.json';
import membershipActivated from './fixtures/whop/membership.activated.2026-11-25.json';
import membershipUpdated from './fixtures/whop/membership.updated.2026-11-25.json';
import paymentFailed from './fixtures/whop/payment.failed.2026-11-25.json';
import paymentSucceeded from './fixtures/whop/payment.succeeded.2026-11-25.json';
import refundCreated from './fixtures/whop/refund.created.2026-11-25.json';
import refundUpdated from './fixtures/whop/refund.updated.2026-11-25.json';
// Older shapes, still read as a fallback: an earlier pin, an unpinned envelope, the legacy objects.
import disputeUpdated1113 from './fixtures/whop/dispute.updated.2026-11-13-1.json';
import paymentFailed1113 from './fixtures/whop/payment.failed.2026-11-13-1.json';
import paymentSucceeded1113 from './fixtures/whop/payment.succeeded.2026-11-13-1.json';
import membershipUpdatedLegacy from './fixtures/whop/membership.updated.legacy.json';
import paymentSucceededLegacy from './fixtures/whop/payment.succeeded.legacy.json';
import refundCreatedUnpinned from './fixtures/whop/refund.created.unpinned.json';
import refundUpdatedUnpinned from './fixtures/whop/refund.updated.unpinned.json';
import paddleSubscriptionCreated from './fixtures/paddle/subscription.created.json';

interface WhopFixture {
  id: string;
  type: string;
  api_version?: string;
  api_version_date?: string | null;
  timestamp?: string;
  account_id?: string;
  company_id?: string;
  data: Record<string, unknown>;
}

interface AuditRow {
  event_id: string;
  event_type: string;
  occurred_at: number | null;
  received_at: number;
  processed_at: number | null;
  user_id: string | null;
  result: string | null;
}

const db = env.DB;
const NOW = Date.UTC(2026, 10, 22, 12);
const MINUTE = 60_000;
/** Obviously fake: the real one is a Cloudflare secret the owner sets. */
const SECRET = `ws_${'0'.repeat(64)}`;
const API_KEY = 'whop_apikey_test_not_a_real_key';
const COMPANY = 'biz_kZgTcCliAOoJkw';
const PLAN: Record<WhopItem, string> = { starter: 'plan_testStarter01', pro: 'plan_testPro00001', topup: 'plan_testTopup001' };
const WHOP: Env = {
  ...env,
  BILLING_PROVIDER: 'whop',
  WHOP_ENVIRONMENT: 'production',
  WHOP_COMPANY_ID: COMPANY,
  WHOP_PLAN_STARTER: PLAN.starter,
  WHOP_PLAN_PRO: PLAN.pro,
  WHOP_PLAN_TOPUP: PLAN.topup,
  WHOP_API_KEY: API_KEY,
  WHOP_WEBHOOK_SECRET: SECRET,
};
/** The same deployment as production would run it: only there may an email find the account. */
const PRODUCTION: Env = { ...WHOP, ENVIRONMENT: 'production' };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

let sequence = 0;
/** Storage is shared by the whole file, so every id is unique. */
const nextId = (prefix: string): string => `${prefix}_test${String(++sequence).padStart(4, '0')}`;
const iso = (ms: number): string => new Date(ms).toISOString();
const clone = (fixture: unknown): WhopFixture => structuredClone(fixture) as WhopFixture;

/** A Free account plus the Whop ids its purchases will carry. */
interface Account {
  userId: string;
  email: string;
  whopUserId: string;
  membershipId: string;
}

async function makeAccount(): Promise<Account> {
  const userId = nextId('u');
  const email = `${userId}@example.com`;
  await run(db, "INSERT INTO users (id, email, created_at, plan) VALUES (?1, ?2, ?3, 'free')", userId, email, NOW - DAY_MS);
  return { userId, email, whopUserId: nextId('user'), membershipId: nextId('mem') };
}

async function userRow(userId: string): Promise<UserRow> {
  const user = await getUserById(db, userId);
  if (!user) throw new Error(`no user ${userId}`);
  return user;
}

const topupsOf = (userId: string): Promise<TopupRow[]> => all<TopupRow>(db, 'SELECT * FROM topups WHERE user_id = ?1', userId);
const audit = (eventId: string): Promise<AuditRow | null> => first<AuditRow>(db, 'SELECT * FROM webhook_events WHERE event_id = ?1', eventId);

/** Signed checkout metadata, exactly as the dashboard's checkout sends it. */
const metadataFor = (account: Account, item: WhopItem, replaces: string | null = null, bindings: Env = WHOP): Promise<WhopCheckoutMetadata> =>
  signWhopCheckoutMetadata(bindings, { userId: account.userId, email: account.email, item, replaces });

/** Sets the account field the fixture's envelope uses (account_id when pinned, company_id when not). */
function setAccount(event: WhopFixture, account: string): void {
  if ('account_id' in event) event.account_id = account;
  if ('company_id' in event) event.company_id = account;
}

/** Sets the plan in whichever shape the payload has: variant_id, legacy plan.id and every line item. */
function setVariant(data: Record<string, unknown>, planId: string, quantity = 1): void {
  if ('variant_id' in data) data.variant_id = planId;
  const plan = data.plan as { id: string } | null | undefined;
  if (plan) plan.id = planId;
  if (Array.isArray(data.line_items)) {
    for (const item of data.line_items as Array<Record<string, unknown>>) Object.assign(item, { variant_id: planId, quantity });
  }
}

/**
 * Sets the buyer in whichever shape the payload has: a 2026-11-25 payment's user summary (user.id, no
 * email) plus customer_email, a membership's user_id (no email at 2026-11-25), or legacy user { id, email }.
 */
function setBuyer(data: Record<string, unknown>, whopUserId: string | null, email: string | null): void {
  if ('user_id' in data) data.user_id = whopUserId;
  if ('customer_email' in data) data.customer_email = email;
  const user = data.user as Record<string, unknown> | null | undefined;
  if (user && whopUserId === null) data.user = null;
  else if (user) Object.assign(user, { id: whopUserId }, 'email' in user ? { email } : {});
}

interface PaymentChanges {
  type?: string;
  /** 'other' is a plan that is not configured here. */
  item?: WhopItem | 'other';
  paymentId?: string;
  /** Replaces data.metadata; omitted keeps the fixture's (dated {} / legacy null). */
  metadata?: Record<string, unknown> | null;
  whopUserId?: string | null;
  email?: string | null;
  quantity?: number;
}

function paymentEvent(fixture: unknown, account: Account, changes: PaymentChanges = {}): WhopFixture {
  const event = clone(fixture);
  event.id = nextId('msg');
  event.timestamp = iso(NOW);
  setAccount(event, COMPANY);
  if (changes.type) event.type = changes.type;
  const { data } = event;
  data.id = changes.paymentId ?? nextId('pay');
  setVariant(data, changes.item === 'other' ? 'plan_someOtherProduct' : PLAN[changes.item ?? 'topup'], changes.quantity);
  if (changes.metadata !== undefined) data.metadata = changes.metadata;
  setBuyer(data, changes.whopUserId === undefined ? account.whopUserId : changes.whopUserId, changes.email === undefined ? account.email : changes.email);
  return event;
}

interface MembershipChanges {
  type?: string;
  item?: WhopItem | 'other';
  membershipId?: string;
  status?: string;
  /** data.updated_at and the envelope timestamp. */
  at?: number;
  periodStart?: number;
  periodEnd?: number;
  cancelAtPeriodEnd?: boolean;
  metadata?: Record<string, unknown> | null;
  whopUserId?: string | null;
}

function membershipEvent(fixture: unknown, account: Account, changes: MembershipChanges = {}): WhopFixture {
  const event = clone(fixture);
  event.id = nextId('msg');
  event.timestamp = iso(changes.at ?? NOW);
  setAccount(event, COMPANY);
  if (changes.type) event.type = changes.type;
  const { data } = event;
  data.id = changes.membershipId ?? account.membershipId;
  data.status = changes.status ?? 'active';
  data.updated_at = iso(changes.at ?? NOW);
  data.cancel_at_period_end = changes.cancelAtPeriodEnd ?? false;
  setVariant(data, changes.item === 'other' ? 'plan_someOtherProduct' : PLAN[changes.item ?? 'starter']);
  if (changes.metadata !== undefined) data.metadata = changes.metadata;
  setBuyer(data, changes.whopUserId === undefined ? account.whopUserId : changes.whopUserId, account.email);
  const start = changes.periodStart ?? NOW - DAY_MS;
  const end = changes.periodEnd ?? NOW + 29 * DAY_MS;
  if ('current_period_start' in data) Object.assign(data, { current_period_start: iso(start), current_period_end: iso(end) });
  // The legacy shape gives the period "As a Unix timestamp", in seconds, as a string.
  else Object.assign(data, { renewal_period_start: String(start / 1000), renewal_period_end: String(end / 1000) });
  return event;
}

interface RefundChanges {
  status?: string;
  amount?: unknown;
  total?: unknown;
  type?: string;
  /** The refund's own id (rf_...); omitted keeps the fixture's, so events of one refund share it. */
  refundId?: string;
  /** The plan of the refunded payment (legacy payment.plan.id); omitted keeps the fixture's unconfigured one. */
  item?: WhopItem;
}

function refundEvent(fixture: unknown, paymentId: string, changes: RefundChanges = {}): WhopFixture {
  const event = clone(fixture);
  event.id = nextId('msg');
  event.timestamp = iso(NOW);
  setAccount(event, COMPANY);
  if (changes.type) event.type = changes.type;
  const payment = event.data.payment as Record<string, unknown>;
  payment.id = paymentId;
  if (changes.refundId) event.data.id = changes.refundId;
  if (changes.item) (payment.plan as Record<string, unknown>).id = PLAN[changes.item];
  if (changes.status) event.data.status = changes.status;
  if ('amount' in changes) event.data.amount = changes.amount;
  if ('total' in changes) payment.total = changes.total;
  return event;
}

function disputeEvent(paymentId: string, status: string, type = 'dispute.updated', item: WhopItem = 'topup', fixture?: unknown): WhopFixture {
  const event = clone(fixture ?? (type === 'dispute.created' ? disputeCreated : disputeUpdated));
  event.id = nextId('msg');
  event.type = type;
  event.timestamp = iso(NOW);
  setAccount(event, COMPANY);
  Object.assign(event.data, { status, variant_id: PLAN[item] });
  (event.data.payment as Record<string, unknown>).id = paymentId;
  return event;
}

function post(raw: string, headers: Record<string, string>, bindings: Env = WHOP): Promise<Response> {
  return Promise.resolve(whopWebhookRouter.request('/whop', { method: 'POST', headers, body: raw }, bindings));
}

interface Delivery {
  status: number;
  body: { ok?: boolean; result?: string; duplicate?: boolean; error?: { code: string; message: string } };
}

/** Signs and delivers one event the way Whop does; the webhook-id header is the envelope id unless given. */
async function deliver(event: WhopFixture, bindings: Env = WHOP, webhookId: string = event.id): Promise<Delivery> {
  const raw = JSON.stringify(event);
  const response = await post(raw, await whopHeaders(webhookId, raw, SECRET), bindings);
  return { status: response.status, body: await response.json() };
}

/** Delivers and insists on a 200 with this result. */
async function expectResult(event: WhopFixture, result: string, bindings: Env = WHOP): Promise<void> {
  expect(await deliver(event, bindings)).toEqual({ status: 200, body: { ok: true, result } });
}

/** Records every call to Whop's API and answers it with `respond`; any other host fails the test. */
interface WhopCall {
  url: string;
  method: string | undefined;
  headers: Headers;
  body: unknown;
  hasSignal: boolean;
}

function mockWhopApi(respond: (url: string) => Response | Promise<Response>): WhopCall[] {
  const calls: WhopCall[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = requestUrl(input);
    if (url.host !== 'api.whop.com' && url.host !== 'sandbox-api.whop.com') throw new Error(`unexpected fetch ${url.href}`);
    calls.push({
      url: url.href,
      method: init?.method,
      headers: new Headers(init?.headers),
      body: init?.body === undefined || init.body === null ? undefined : JSON.parse(String(init.body)),
      hasSignal: init?.signal instanceof AbortSignal,
    });
    return respond(url.href);
  });
  return calls;
}

const membershipResponse = (id: string, extra: Record<string, unknown> = {}): Response =>
  Response.json({ id, status: 'active', cancel_at_period_end: true, variant_id: PLAN.starter, manage_url: null, ...extra });

/** An event nobody here acts on: a correctly signed payment.created. */
const unhandledEvent = async (): Promise<WhopFixture> => paymentEvent(paymentSucceeded, await makeAccount(), { type: 'payment.created' });

describe('signature', () => {
  it('accepts a correctly signed event', async () => {
    await expectResult(await unhandledEvent(), 'ignored:unhandled');
  });

  it('verifies the spec test vector byte for byte (clock frozen next to its timestamp)', async () => {
    const secret = `ws_${'3f2a'.repeat(16)}`;
    const body =
      '{"id":"msg_2Xa9","type":"payment.succeeded","api_version":"v1","timestamp":"2025-11-29T07:06:40Z","company_id":"biz_kZgTcCliAOoJkw","data":{"id":"pay_123"}}';
    const signature = 'v1,MYPluijdJWivo86W1evH62Xj0+D7fyX+1q8brJSH+WU=';
    const headers = { id: 'msg_2Xa9', timestamp: '1764400000', signature };
    vi.setSystemTime(1764400000 * 1000 + 42_000);

    expect(await whopSignature('msg_2Xa9', 1764400000, body, secret)).toBe(signature);
    expect(await verifyWhopSignature(body, headers, [secret], Date.now())).toBe('valid');
    expect(await verifyWhopSignature(new TextEncoder().encode(body), headers, [secret], Date.now())).toBe('valid');
    // The key is the ws_ secret verbatim: neither without its prefix nor base64-decoded.
    expect(await verifyWhopSignature(body, headers, ['3f2a'.repeat(16)], Date.now())).toBe('mismatch');

    const response = await post(
      body,
      { 'content-type': 'application/json', 'webhook-id': 'msg_2Xa9', 'webhook-timestamp': '1764400000', 'webhook-signature': signature },
      { ...WHOP, WHOP_WEBHOOK_SECRET: secret },
    );
    expect(response.status).toBe(200);
    // Its data names no plan.
    expect(await response.json()).toEqual({ ok: true, result: 'ignored:unknown_plan' });
    expect(await audit('msg_2Xa9')).toMatchObject({ event_type: 'payment.succeeded', occurred_at: 1764400000 * 1000, result: 'ignored:unknown_plan' });
  });

  it('rejects a wrong secret, an altered body and a re-serialized body', async () => {
    const event = await unhandledEvent();
    const raw = JSON.stringify(event, null, 2);
    const signed = await whopHeaders(event.id, raw, SECRET);
    const responses = [
      await post(raw, await whopHeaders(event.id, raw, `ws_${'1'.repeat(64)}`)),
      await post(raw.replace('"payment.created"', '"payment.succeeded"'), signed),
      // The same JSON, serialized again without the whitespace Whop sent: other bytes, other signature.
      await post(JSON.stringify(JSON.parse(raw)), signed),
    ];
    for (const response of responses) {
      expect(response.status).toBe(401);
      expect(((await response.json()) as Delivery['body']).error).toMatchObject({ code: 'unauthorized', message: 'Invalid Whop signature.' });
    }
    expect(await post(raw, signed)).toHaveProperty('status', 200);
  });

  it.each(['webhook-id', 'webhook-timestamp', 'webhook-signature'])('rejects a delivery without %s', async (header) => {
    const event = await unhandledEvent();
    const raw = JSON.stringify(event);
    const headers = await whopHeaders(event.id, raw, SECRET);
    delete headers[header];
    expect((await post(raw, headers)).status).toBe(401);
    expect(await audit(event.id)).toBeNull();
  });

  it('answers 401, never 500, to a malformed signature header', async () => {
    const event = await unhandledEvent();
    const raw = JSON.stringify(event);
    const headers = await whopHeaders(event.id, raw, SECRET);
    const valid = headers['webhook-signature']!;
    const base64 = valid.slice('v1,'.length);
    for (const signature of [`v1${base64}`, 'v1,@@not*base64@@', 'v1,', '', ' ', base64, 'v1,dGVzdA==']) {
      const response = await post(raw, { ...headers, 'webhook-signature': signature });
      expect(response.status, JSON.stringify(signature)).toBe(401);
    }
    // A malformed id or timestamp is a 401 too.
    const odd: Array<Record<string, string>> = [{ 'webhook-id': 'msg with spaces' }, { 'webhook-id': 'x'.repeat(256) }, { 'webhook-timestamp': 'yesterday' }];
    for (const changes of odd) {
      expect((await post(raw, { ...headers, ...changes })).status).toBe(401);
    }
    expect(await audit(event.id)).toBeNull();
  });

  it('ignores entries of another version and accepts a list in which one v1 entry matches', async () => {
    const event = await unhandledEvent();
    const raw = JSON.stringify(event);
    const headers = await whopHeaders(event.id, raw, SECRET);
    const base64 = headers['webhook-signature']!.slice('v1,'.length);
    const wrong = `v1,${'A'.repeat(43)}=`;
    expect((await post(raw, { ...headers, 'webhook-signature': `v2,${base64}` })).status).toBe(401);
    expect((await post(raw, { ...headers, 'webhook-signature': `${wrong} v1,${'B'.repeat(43)}=` })).status).toBe(401);
    expect((await post(raw, { ...headers, 'webhook-signature': `v2,${base64} ${wrong} junk v1,${base64}` })).status).toBe(200);
  });

  it('accepts either secret while two are configured for a rotation', async () => {
    const next = `ws_${'9'.repeat(64)}`;
    const rotating: Env = { ...WHOP, WHOP_WEBHOOK_SECRET: `${SECRET}, ${next}` };
    expect(whopWebhookSecrets(rotating)).toEqual([SECRET, next]);
    const event = await unhandledEvent();
    const raw = JSON.stringify(event);
    expect((await post(raw, await whopHeaders(event.id, raw, next), rotating)).status).toBe(200);
    expect((await post(raw, await whopHeaders(nextId('msg'), raw, next))).status).toBe(401);
    expect((await post(raw, await whopHeaders(nextId('msg'), raw, SECRET), rotating)).status).toBe(200);
  });

  it('rejects a timestamp more than 300 s away in either direction, accepts both edges, and rejects a non-integer one', async () => {
    const seconds = NOW / 1000;
    expect(WHOP_WEBHOOK_TOLERANCE_SECONDS).toBe(300);
    const raw = JSON.stringify(await unhandledEvent());
    const at = async (timestamp: number | string): Promise<number> => {
      const id = nextId('msg');
      const headers = { 'webhook-id': id, 'webhook-timestamp': String(timestamp), 'webhook-signature': await whopSignature(id, timestamp, raw, SECRET) };
      return (await post(raw, headers)).status;
    };
    expect(await at(seconds - 301)).toBe(401);
    expect(await at(seconds + 301)).toBe(401);
    expect(await at(seconds - 300)).toBe(200);
    expect(await at(seconds + 300)).toBe(200);
    for (const odd of [`${seconds}.5`, `${seconds}.0`, `-${seconds}`, `+${seconds}`, `${seconds}e0`, '']) expect(await at(odd), odd).toBe(401);
  });

  it('answers 503 until the secret is configured, so Whop keeps retrying', async () => {
    const event = await unhandledEvent();
    const raw = JSON.stringify(event);
    for (const secret of [undefined, '', ' , ']) {
      const response = await post(raw, await whopHeaders(event.id, raw, SECRET), { ...WHOP, WHOP_WEBHOOK_SECRET: secret });
      expect(response.status).toBe(503);
      expect(((await response.json()) as Delivery['body']).error).toMatchObject({ code: 'not_configured', message: 'Whop webhooks are not configured.' });
    }
    expect(await audit(event.id)).toBeNull();
  });

  it('works whatever BILLING_PROVIDER says: a configured secret means "accept Whop events"', async () => {
    await expectResult(await unhandledEvent(), 'ignored:unhandled', { ...WHOP, BILLING_PROVIDER: 'paddle' });
  });

  it('refuses a body over 1 MiB with 413 before hashing it', async () => {
    const raw = `{"pad":"${'x'.repeat(1024 * 1024)}"}`;
    const response = await post(raw, await whopHeaders(nextId('msg'), raw, SECRET));
    expect(response.status).toBe(413);
    expect(((await response.json()) as Delivery['body']).error?.code).toBe('payload_too_large');
  });

  it('answers 400 to a signed body that is not an event envelope', async () => {
    const bodies = [
      '{"id": "msg_broken", ',
      '[]',
      '"payment.succeeded"',
      JSON.stringify({ id: 'msg_x', type: 'payment.succeeded' }),
      JSON.stringify({ id: 'msg_x', type: 'payment.succeeded', data: [] }),
      JSON.stringify({ id: 7, type: 'payment.succeeded', data: {} }),
      JSON.stringify({ id: 'msg_x', type: '', data: {} }),
    ];
    for (const raw of bodies) {
      const response = await post(raw, await whopHeaders(nextId('msg'), raw, SECRET));
      expect(response.status, raw).toBe(400);
      expect(((await response.json()) as Delivery['body']).error?.code).toBe('invalid_request');
    }
  });

  it('is mounted at /api/webhooks/whop with no session, Origin or content-type rule, and a trailing slash is not redirected', async () => {
    const event = await unhandledEvent();
    const raw = JSON.stringify(event);
    const headers = { ...(await whopHeaders(event.id, raw, SECRET)), origin: 'https://whop.com', 'content-type': 'text/plain' };
    const response = await call('/api/webhooks/whop', { method: 'POST', headers, body: raw }, WHOP);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, result: 'ignored:unhandled' });
    expect(response.headers.get('x-request-id')).toBeTruthy();

    // Whop treats a redirect as a failed delivery: the exact path answers, nothing else redirects to it.
    const slash = await call('/api/webhooks/whop/', { method: 'POST', headers, body: raw }, WHOP);
    expect(slash.status).toBe(404);
    expect(slash.headers.get('location')).toBeNull();
    expect((await call('/api/webhooks/whop', { method: 'GET' }, WHOP)).status).toBe(404);
    // The real app still refuses an unsigned delivery.
    expect((await call('/api/webhooks/whop', { method: 'POST', body: raw }, WHOP)).status).toBe(401);
  });

  it('reports why a signature failed', async () => {
    const body = '{"a":1}';
    const id = 'msg_reason';
    const timestamp = String(NOW / 1000);
    const signature = await whopSignature(id, timestamp, body, SECRET);
    expect(await verifyWhopSignature(body, { id, timestamp, signature }, [SECRET], NOW)).toBe('valid');
    expect(await verifyWhopSignature(body, { id, timestamp, signature }, [`ws_${'1'.repeat(64)}`], NOW)).toBe('mismatch');
    expect(await verifyWhopSignature(body, { id, timestamp, signature }, [], NOW)).toBe('mismatch');
    expect(await verifyWhopSignature(body, { id: 'msg_other', timestamp, signature }, [SECRET], NOW)).toBe('mismatch');
    expect(await verifyWhopSignature(body, { id, timestamp, signature }, [SECRET], NOW + 301_000)).toBe('stale');
    for (const malformed of [
      { id: null, timestamp, signature },
      { id, timestamp: undefined, signature },
      { id, timestamp, signature: '' },
      { id, timestamp: '12.5', signature },
      { id, timestamp, signature: 'v1' },
    ]) {
      expect(await verifyWhopSignature(body, malformed, [SECRET], NOW)).toBe('malformed');
    }
  });
});

describe('idempotency and the audit trail', () => {
  /** env whose database fails every statement containing `fragment`. */
  function failingEnv(fragment: string): Env {
    const broken = {
      prepare(sql: string): D1PreparedStatement {
        if (sql.includes(fragment)) throw new Error('D1 is unavailable');
        return db.prepare(sql);
      },
      batch: (statements: D1PreparedStatement[]) => db.batch(statements),
    };
    return { ...WHOP, DB: broken as unknown as D1Database };
  }

  it('the same webhook-id twice is a duplicate and credits once', async () => {
    const account = await makeAccount();
    const event = paymentEvent(paymentSucceeded, account, { metadata: await metadataFor(account, 'topup') });
    await expectResult(event, 'ok');
    expect(await deliver(event)).toEqual({ status: 200, body: { ok: true, duplicate: true } });
    expect((await topupsOf(account.userId)).map((topup) => topup.images)).toEqual([TOPUP.images]);
  });

  it('a failed attempt answers 500, leaves processed_at null, and the retry with the same webhook-id applies it', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const account = await makeAccount();
    const event = paymentEvent(paymentSucceeded, account, { metadata: await metadataFor(account, 'topup') });

    const failed = await deliver(event, failingEnv('INSERT INTO topups'));
    expect(failed.status).toBe(500);
    expect(failed.body.error).toMatchObject({ code: 'internal_error', message: 'The event could not be processed. Whop will retry it.' });
    expect(await audit(event.id)).toMatchObject({ processed_at: null, result: 'error:D1 is unavailable' });
    expect(String(log.mock.calls[0]?.[0])).toBe(`whop webhook ${event.id} (payment.succeeded) failed: D1 is unavailable`);
    expect(await topupsOf(account.userId)).toEqual([]);

    await expectResult(event, 'ok');
    expect(await audit(event.id)).toMatchObject({ processed_at: NOW, user_id: account.userId, result: 'ok' });
    expect(await deliver(event)).toEqual({ status: 200, body: { ok: true, duplicate: true } });
    expect(await topupsOf(account.userId)).toHaveLength(1);
  });

  it('answers 500 when the event cannot even be recorded', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const event = await unhandledEvent();
    expect((await deliver(event, failingEnv('webhook_events'))).status).toBe(500);
    expect(await audit(event.id)).toBeNull();
  });

  it('the same payment under a new webhook-id credits once', async () => {
    const account = await makeAccount();
    const metadata = await metadataFor(account, 'topup');
    const paymentId = nextId('pay');
    await expectResult(paymentEvent(paymentSucceeded, account, { paymentId, metadata }), 'ok');
    await expectResult(paymentEvent(paymentSucceeded, account, { paymentId, metadata }), 'ignored:already_credited');
    expect((await topupsOf(account.userId)).map((topup) => topup.remaining)).toEqual([TOPUP.images]);
  });

  it('records the delivery: webhook-id, type, the envelope time, when it was received and processed, the account and the result', async () => {
    const account = await makeAccount();
    const event = paymentEvent(paymentSucceeded, account, { metadata: await metadataFor(account, 'topup') });
    event.timestamp = iso(NOW - MINUTE);
    await expectResult(event, 'ok');
    expect(await audit(event.id)).toEqual({
      event_id: event.id,
      event_type: 'payment.succeeded',
      occurred_at: NOW - MINUTE,
      received_at: NOW,
      processed_at: NOW,
      user_id: account.userId,
      result: 'ok',
    });
  });

  it('keys idempotency on the webhook-id header, and still processes an event whose envelope id differs', async () => {
    const account = await makeAccount();
    const event = paymentEvent(paymentSucceeded, account, { metadata: await metadataFor(account, 'topup') });
    const header = nextId('msg');
    expect(await deliver(event, WHOP, header)).toEqual({ status: 200, body: { ok: true, result: 'ok' } });
    expect(await audit(header)).toMatchObject({ result: 'ok', user_id: account.userId });
    expect(await audit(event.id)).toBeNull();
    expect(await deliver(event, WHOP, header)).toEqual({ status: 200, body: { ok: true, duplicate: true } });
  });

  it('parses the envelope of both pins', () => {
    expect(parseWhopEvent(JSON.stringify(paymentSucceeded))).toMatchObject({
      id: 'msg_xxxxxxxxxxxxxxxxxxxxxxxx',
      type: 'payment.succeeded',
      timestamp: '2026-01-01T12:00:05.000Z',
      accountIds: ['biz_xxxxxxxxxxxxxx'],
      apiVersionDate: '2026-11-25',
      data: { id: 'pay_xxxxxxxxxxxxxx' },
    });
    expect(parseWhopEvent(JSON.stringify(paymentSucceeded1113))).toMatchObject({ timestamp: '2026-08-10T17:03:24.291Z', accountIds: ['biz_xxxxxxxxxxxxxx'], apiVersionDate: '2026-11-13-1' });
    expect(parseWhopEvent(JSON.stringify(paymentSucceededLegacy))).toMatchObject({ accountIds: ['biz_xxxxxxxxxxxxxx'], apiVersionDate: null });
    expect(parseWhopEvent(JSON.stringify({ id: 'msg_1', type: 'x', data: {} }))).toEqual({ id: 'msg_1', type: 'x', timestamp: null, accountIds: [], apiVersionDate: null, data: {} });
    expect(parseWhopEvent('not json')).toBeNull();
  });
});

describe('payment.succeeded', () => {
  it('top-up (dated shape): credits TOPUP.images, the account stays Free, and the Whop user id is stored', async () => {
    const account = await makeAccount();
    const event = paymentEvent(paymentSucceeded, account, { metadata: await metadataFor(account, 'topup') });
    await expectResult(event, 'ok');

    const topups = await topupsOf(account.userId);
    expect(topups).toHaveLength(1);
    expect(topups[0]).toMatchObject({
      paddle_transaction_id: event.data.id,
      images: TOPUP.images,
      remaining: TOPUP.images,
      created_at: NOW,
      expires_at: NOW + TOPUP.validDays * DAY_MS,
      refunded_at: null,
    });
    const user = await userRow(account.userId);
    expect(user).toMatchObject({ plan: 'free', paddle_customer_id: account.whopUserId, paddle_subscription_id: null, subscription_status: null });
    expect((await getUsage(db, user, NOW)).topup_remaining).toBe(TOPUP.images);
  });

  it('top-up (legacy shape: company_id, plan.id, numeric amounts, no line items): one unit, found by the stored Whop user', async () => {
    const account = await makeAccount();
    await run(db, 'UPDATE users SET paddle_customer_id = ?1 WHERE id = ?2', account.whopUserId, account.userId);
    const event = paymentEvent(paymentSucceededLegacy, account);
    expect(event.company_id).toBe(COMPANY);
    expect(event.data.metadata).toBeNull();
    await expectResult(event, 'ok');
    expect((await topupsOf(account.userId)).map((topup) => topup.images)).toEqual([TOPUP.images]);
  });

  it('credits TOPUP.images x the quantity of the top-up line items', async () => {
    const account = await makeAccount();
    await expectResult(paymentEvent(paymentSucceeded, account, { metadata: await metadataFor(account, 'topup'), quantity: 3 }), 'ok');
    expect((await topupsOf(account.userId)).map((topup) => topup.images)).toEqual([3 * TOPUP.images]);

    // Two top-up lines add up; an unusable quantity counts nothing, and no usable line at all is one unit.
    const twoLines = paymentEvent(paymentSucceeded, account, { metadata: await metadataFor(account, 'topup') });
    const line = (twoLines.data.line_items as Array<Record<string, unknown>>)[0]!;
    twoLines.data.line_items = [{ ...line, quantity: 2 }, { ...line, quantity: 1 }, { ...line, quantity: 1.5 }, { ...line, variant_id: PLAN.pro, quantity: 4 }];
    await expectResult(twoLines, 'ok');
    const noUsable = paymentEvent(paymentSucceeded, account, { metadata: await metadataFor(account, 'topup') });
    noUsable.data.line_items = [{ ...line, quantity: 0 }];
    await expectResult(noUsable, 'ok');
    expect((await topupsOf(account.userId)).map((topup) => topup.images).sort((a, b) => a - b)).toEqual([TOPUP.images, 3 * TOPUP.images, 3 * TOPUP.images]);
  });

  it('a top-up works on a paid plan too, and leaves the plan alone', async () => {
    const account = await makeAccount();
    await expectResult(membershipEvent(membershipActivated, account, { item: 'pro', metadata: await metadataFor(account, 'pro') }), 'ok');
    await expectResult(paymentEvent(paymentSucceeded, account, { metadata: await metadataFor(account, 'topup') }), 'ok');
    expect(await userRow(account.userId)).toMatchObject({ plan: 'pro', paddle_subscription_id: account.membershipId });
    expect(await topupsOf(account.userId)).toHaveLength(1);
  });

  it('never replaces a billing customer the account already has, nor takes one another account holds', async () => {
    const account = await makeAccount();
    await run(db, "UPDATE users SET paddle_customer_id = 'ctm_paddle_customer' WHERE id = ?1", account.userId);
    await expectResult(paymentEvent(paymentSucceeded, account, { metadata: await metadataFor(account, 'topup') }), 'ok');
    expect((await userRow(account.userId)).paddle_customer_id).toBe('ctm_paddle_customer');

    const holder = await makeAccount();
    const other = await makeAccount();
    await run(db, 'UPDATE users SET paddle_customer_id = ?1 WHERE id = ?2', holder.whopUserId, holder.userId);
    await expectResult(paymentEvent(paymentSucceeded, other, { metadata: await metadataFor(other, 'topup'), whopUserId: holder.whopUserId }), 'ok');
    expect((await userRow(other.userId)).paddle_customer_id).toBeNull();
  });

  it('finds the account by email only in production, and only for an event without our metadata', async () => {
    const account = await makeAccount();
    const viaStore = (bindings: Env, metadata?: Record<string, unknown> | null): Promise<Delivery> =>
      deliver(paymentEvent(paymentSucceeded, account, { metadata, whopUserId: nextId('user'), email: `  ${account.email.toUpperCase()} ` }), bindings);

    expect((await viaStore(WHOP)).body.result).toBe('ignored:no_user');
    expect((await viaStore(PRODUCTION, { ltc_user_id: account.userId, ltc_item: 'topup', ltc_replaces: '', ltc_sig: '0'.repeat(64) })).body.result).toBe('ignored:no_user');
    expect((await viaStore(PRODUCTION, { ltc_email: account.email })).body.result).toBe('ignored:no_user');
    expect(await topupsOf(account.userId)).toEqual([]);

    expect(await viaStore(PRODUCTION, {})).toEqual({ status: 200, body: { ok: true, result: 'ok' } });
    expect(await viaStore(PRODUCTION, null)).toEqual({ status: 200, body: { ok: true, result: 'ok' } });
    expect(await topupsOf(account.userId)).toHaveLength(2);
  });

  it('a plan payment is noted with the account and changes nothing', async () => {
    const account = await makeAccount();
    const before = await userRow(account.userId);
    // Our checkout's first payment of the plan also closes its link (the next tests); Whop answers that call.
    const calls = mockWhopApi((url) => Response.json({ id: url.split('/').at(-1), deleted: true }));
    const event = paymentEvent(paymentSucceeded, account, { item: 'starter', metadata: await metadataFor(account, 'starter') });
    await expectResult(event, 'ok:subscription_payment');
    expect(calls.map((call) => call.method)).toEqual(['DELETE']);
    expect(await audit(event.id)).toMatchObject({ user_id: account.userId, result: 'ok:subscription_payment' });
    expect(await userRow(account.userId)).toEqual({ ...before, paddle_customer_id: account.whopUserId });
    expect(await topupsOf(account.userId)).toEqual([]);

    // A renewal (legacy shape) is found by its membership.
    await run(db, 'UPDATE users SET paddle_subscription_id = ?1 WHERE id = ?2', account.membershipId, account.userId);
    const renewal = paymentEvent(paymentSucceededLegacy, account, { item: 'pro', whopUserId: nextId('user') });
    (renewal.data.membership as Record<string, unknown>).id = account.membershipId;
    await expectResult(renewal, 'ok:subscription_payment');
    expect(calls).toHaveLength(1);
  });

  describe('the first payment of a plan bought through our checkout closes that checkout link', () => {
    const subscriptionPayment = async (account: Account, changes: PaymentChanges = {}, billingReason = 'subscription_create'): Promise<WhopFixture> => {
      const event = paymentEvent(paymentSucceeded, account, { item: 'pro', metadata: await metadataFor(account, 'pro'), ...changes });
      Object.assign(event.data, { billing_reason: billingReason, checkout_configuration_id: 'ch_paidLink000001' });
      return event;
    };

    it('deletes the configuration once its first payment is in, so a paid link cannot be paid twice', async () => {
      const account = await makeAccount();
      const calls = mockWhopApi(() => Response.json({ id: 'ch_paidLink000001', deleted: true }));
      await expectResult(await subscriptionPayment(account), 'ok:subscription_payment');
      expect(calls).toHaveLength(1);
      expect(calls[0]).toMatchObject({ url: 'https://api.whop.com/api/v1/checkout_configurations/ch_paidLink000001', method: 'DELETE', body: undefined, hasSignal: true });
      expect(calls[0]?.headers.get('authorization')).toBe(`Bearer ${API_KEY}`);
      expect(calls[0]?.headers.get('api-version-date')).toBe(WHOP_API_VERSION_DATE);
      // A link Whop has deleted already (404) is done too.
      mockWhopApi(() => Response.json({ error: { type: 'not_found' } }, { status: 404 }));
      await expectResult(await subscriptionPayment(account, { paymentId: nextId('pay') }), 'ok:subscription_payment');
    });

    it.each([
      ['an error status', () => Response.json({ error: { type: 'forbidden' } }, { status: 403 })],
      ['a timeout', () => Promise.reject(new DOMException('The operation timed out.', 'TimeoutError'))],
    ])('a deletion that fails (%s) still answers 200, says the link was kept, and logs it', async (_name, respond) => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const account = await makeAccount();
      const calls = mockWhopApi(respond);
      const event = await subscriptionPayment(account);
      await expectResult(event, 'ok:subscription_payment:link_kept');
      expect(calls).toHaveLength(1);
      expect(await audit(event.id)).toMatchObject({ user_id: account.userId, result: 'ok:subscription_payment:link_kept' });
      expect(String(log.mock.calls[0]?.[0])).toContain('ch_paidLink000001');
      expect(String(log.mock.calls[0]?.[0])).not.toContain(API_KEY);
    });

    it('leaves alone a renewal, a top-up link, a link that is not ours (no verified metadata) and a payment without one', async () => {
      const account = await makeAccount();
      await run(db, 'UPDATE users SET paddle_subscription_id = ?1 WHERE id = ?2', account.membershipId, account.userId);
      const calls = mockWhopApi(() => Response.json({ deleted: true }));
      await expectResult(await subscriptionPayment(account, {}, 'subscription_cycle'), 'ok:subscription_payment');
      // Paying a top-up link twice credits twice, so top-up links stay open.
      const topup = paymentEvent(paymentSucceeded, account, { metadata: await metadataFor(account, 'topup') });
      Object.assign(topup.data, { checkout_configuration_id: 'ch_topupLink00001' });
      await expectResult(topup, 'ok');
      // A link the owner made in Whop (a store or shared link): found by the membership, never deleted.
      const owners = await subscriptionPayment(account, { metadata: {} });
      owners.data.membership_id = account.membershipId;
      await expectResult(owners, 'ok:subscription_payment');
      const without = await subscriptionPayment(account);
      without.data.checkout_configuration_id = null;
      await expectResult(without, 'ok:subscription_payment');
      // Renewals Whop records as subscription_update, and any charge made off_session ("for a subscription renewal").
      await expectResult(await subscriptionPayment(account, { paymentId: nextId('pay') }, 'subscription_update'), 'ok:subscription_payment');
      const offSession = await subscriptionPayment(account, { paymentId: nextId('pay') });
      offSession.data.checkout_surface = 'off_session';
      await expectResult(offSession, 'ok:subscription_payment');
      expect(calls).toEqual([]);
    });
  });

  it('ignores a payment for a plan that is not configured here, and one for an unknown account', async () => {
    const account = await makeAccount();
    await expectResult(paymentEvent(paymentSucceeded, account, { item: 'other', metadata: await metadataFor(account, 'topup') }), 'ignored:unknown_plan');
    const stranger: Account = { ...account, userId: 'u_nobody', whopUserId: nextId('user') };
    await expectResult(paymentEvent(paymentSucceeded, stranger), 'ignored:no_user');
    expect(await topupsOf(account.userId)).toEqual([]);
  });
});

describe('payment.failed', () => {
  it('is noted with the account, changes nothing, and is ignored for an unknown account', async () => {
    const account = await makeAccount();
    await run(db, "UPDATE users SET plan = 'starter', paddle_subscription_id = ?1, subscription_status = 'active' WHERE id = ?2", account.membershipId, account.userId);
    const before = await userRow(account.userId);
    const event = paymentEvent(paymentFailed, account, { item: 'starter', whopUserId: nextId('user') });
    event.data.membership_id = account.membershipId;
    await expectResult(event, 'ok:payment_failed');
    expect(await audit(event.id)).toMatchObject({ user_id: account.userId, result: 'ok:payment_failed' });
    expect(await userRow(account.userId)).toMatchObject({ plan: before.plan, subscription_status: 'active', paddle_subscription_id: account.membershipId });
    // A failed attempt proves nothing about who pays: no Whop user is stored, even with the account's email.
    expect((await userRow(account.userId)).paddle_customer_id).toBeNull();

    const stranger = paymentEvent(paymentFailed, { ...account, whopUserId: nextId('user') }, { item: 'starter' });
    await expectResult(stranger, 'ignored:no_user');
  });
});

describe('which Whop user is stored on an account', () => {
  it("stores the buyer's Whop user only when the buyer's email is the account's, case and spaces aside", async () => {
    const account = await makeAccount();
    const event = paymentEvent(paymentSucceeded, account, { metadata: await metadataFor(account, 'topup'), email: `  ${account.email.toUpperCase()} ` });
    await expectResult(event, 'ok');
    expect((await userRow(account.userId)).paddle_customer_id).toBe(account.whopUserId);
    // The legacy shape names the buyer as user { id, email }.
    const legacy = await makeAccount();
    await expectResult(paymentEvent(paymentSucceededLegacy, legacy, { metadata: await metadataFor(legacy, 'topup') }), 'ok');
    expect((await userRow(legacy.userId)).paddle_customer_id).toBe(legacy.whopUserId);
  });

  it('never from a payment.failed, signed for the account, of someone else trying its checkout link', async () => {
    const x = await makeAccount();
    const y = await makeAccount();
    const failed = paymentEvent(paymentFailed, x, { item: 'topup', metadata: await metadataFor(x, 'topup'), whopUserId: y.whopUserId, email: y.email });
    await expectResult(failed, 'ok:payment_failed');
    expect((await userRow(x.userId)).paddle_customer_id).toBeNull();
  });

  it("someone else paying the account's link credits the account, but binds nothing: their own later store purchases are never the account's", async () => {
    for (const bindings of [WHOP, PRODUCTION]) {
      const x = await makeAccount();
      const y = await makeAccount();
      // Y pays X's top-up link (a gift, a colleague): X gets the images, X keeps no Whop user of Y's.
      await expectResult(paymentEvent(paymentSucceeded, x, { metadata: await metadataFor(x, 'topup'), whopUserId: y.whopUserId, email: y.email }), 'ok', bindings);
      expect((await topupsOf(x.userId)).length).toBe(1);
      expect((await userRow(x.userId)).paddle_customer_id).toBeNull();
      // Y's own plan membership on X's link grants X (the metadata is X's), and binds nothing either.
      await expectResult(membershipEvent(membershipUpdatedLegacy, { ...x, whopUserId: y.whopUserId, email: y.email }, { metadata: await metadataFor(x, 'starter') }), 'ok', bindings);
      expect((await userRow(x.userId)).paddle_customer_id).toBeNull();

      // Later Y buys a top-up on Whop's own store page (no metadata): never credited to X. In production
      // the email finds Y's own account (and stores Y's Whop user there); on staging nothing matches.
      const store = paymentEvent(paymentSucceeded, y, { metadata: {}, whopUserId: y.whopUserId, email: y.email });
      await expectResult(store, bindings === PRODUCTION ? 'ok' : 'ignored:no_user', bindings);
      expect((await topupsOf(x.userId)).length).toBe(1);
      expect((await topupsOf(y.userId)).length).toBe(bindings === PRODUCTION ? 1 : 0);
      expect((await userRow(y.userId)).paddle_customer_id).toBe(bindings === PRODUCTION ? y.whopUserId : null);
    }
  });
});

describe('memberships', () => {
  it('membership.activated (dated shape) grants Starter with the period, the membership and the plan id', async () => {
    const account = await makeAccount();
    const event = membershipEvent(membershipActivated, account, { metadata: await metadataFor(account, 'starter'), at: NOW - MINUTE, periodStart: NOW - MINUTE });
    await expectResult(event, 'ok');
    expect(await userRow(account.userId)).toMatchObject({
      plan: 'starter',
      // The dated membership names no buyer email, so the Whop user is stored by the payment (which does).
      paddle_customer_id: null,
      paddle_subscription_id: account.membershipId,
      subscription_status: 'active',
      subscription_price_id: PLAN.starter,
      period_start: NOW - MINUTE,
      period_end: NOW + 29 * DAY_MS,
      cancel_at: null,
      subscription_event_at: NOW - MINUTE,
    });
    expect(await audit(event.id)).toMatchObject({ event_type: 'membership.activated', user_id: account.userId, result: 'ok' });
  });

  it('membership.updated (legacy shape, Unix-seconds period) grants Pro, found by the stored Whop user', async () => {
    const account = await makeAccount();
    await run(db, 'UPDATE users SET paddle_customer_id = ?1 WHERE id = ?2', account.whopUserId, account.userId);
    const start = Date.UTC(2026, 10, 20, 8, 30, 15);
    const end = Date.UTC(2026, 11, 20, 8, 30, 15);
    const event = membershipEvent(membershipUpdatedLegacy, account, { item: 'pro', periodStart: start, periodEnd: end });
    expect(event.data.renewal_period_start).toBe(String(start / 1000));
    await expectResult(event, 'ok');
    expect(await userRow(account.userId)).toMatchObject({ plan: 'pro', subscription_price_id: PLAN.pro, period_start: start, period_end: end, cancel_at: null });
  });

  it('cancel_at_period_end keeps the plan until the period ends (cancel_at); undoing it clears cancel_at', async () => {
    const account = await makeAccount();
    const end = NOW + 20 * DAY_MS;
    const metadata = await metadataFor(account, 'starter');
    await expectResult(membershipEvent(membershipActivated, account, { metadata }), 'ok');
    await expectResult(membershipEvent(membershipUpdated, account, { metadata, at: NOW + MINUTE, periodEnd: end, cancelAtPeriodEnd: true }), 'ok');
    expect(await userRow(account.userId)).toMatchObject({ plan: 'starter', subscription_status: 'active', cancel_at: end });
    await expectResult(membershipEvent(membershipUpdated, account, { metadata, at: NOW + 2 * MINUTE, periodEnd: end }), 'ok');
    expect(await userRow(account.userId)).toMatchObject({ plan: 'starter', cancel_at: null });

    // The older SDK's status "canceling" means the same, and is stored as the current shape says it:
    // active, with cancel_at (so every in-force test, Paddle's included, counts the plan in force).
    await expectResult(membershipEvent(membershipUpdatedLegacy, account, { metadata, status: 'canceling', at: NOW + 3 * MINUTE, periodEnd: end }), 'ok');
    expect(await userRow(account.userId)).toMatchObject({ plan: 'starter', subscription_status: 'active', cancel_at: end });
  });

  it('a member in the legacy "canceling" state keeps the plan against a Paddle subscription bought for their public id', async () => {
    const victim = await makeAccount();
    const end = NOW + 20 * DAY_MS;
    await expectResult(
      membershipEvent(membershipUpdatedLegacy, victim, { metadata: await metadataFor(victim, 'starter'), status: 'canceling', periodEnd: end }),
      'ok',
    );
    // Paddle's webhook (unchanged) decides with its own in-force test; custom_data.user_id is set by the browser.
    const attack = structuredClone(paddleSubscriptionCreated) as { event_id: string; event_type: string; occurred_at: string; data: Record<string, unknown> };
    attack.event_id = nextId('evt');
    attack.occurred_at = iso(NOW + MINUTE);
    Object.assign(attack.data, { id: nextId('sub'), customer_id: nextId('ctm'), status: 'active', custom_data: { user_id: victim.userId }, scheduled_change: null });
    (attack.data.items as Array<{ price: { id: string } }>)[0]!.price.id = env.PADDLE_PRICE_STARTER ?? '';
    expect(await applyPaddleEvent(env, db, attack, NOW + MINUTE)).toEqual({ result: 'ignored:other_subscription', userId: victim.userId });
    expect(await userRow(victim.userId)).toMatchObject({ plan: 'starter', paddle_subscription_id: victim.membershipId, subscription_status: 'active', cancel_at: end });
    // Once the Whop period is over nothing is in force, and the same Paddle purchase is accepted.
    expect((await applyPaddleEvent(env, db, { ...attack, event_id: nextId('evt'), occurred_at: iso(end + MINUTE) }, end + MINUTE)).result).toBe('ok');
  });

  it.each(['canceled', 'expired'])('membership.updated %s returns the account to Free', async (status) => {
    const account = await makeAccount();
    const metadata = await metadataFor(account, 'pro');
    await expectResult(membershipEvent(membershipActivated, account, { item: 'pro', metadata }), 'ok');
    await expectResult(membershipEvent(membershipUpdated, account, { item: 'pro', status, at: NOW + MINUTE }), 'ok');
    expect(await userRow(account.userId)).toMatchObject({
      plan: 'free',
      paddle_subscription_id: account.membershipId,
      subscription_status: status,
      period_start: null,
      period_end: null,
      cancel_at: null,
      subscription_event_at: NOW + MINUTE,
    });
  });

  it('past_due keeps the plan while Whop retries the payment', async () => {
    const account = await makeAccount();
    await expectResult(membershipEvent(membershipActivated, account, { metadata: await metadataFor(account, 'starter') }), 'ok');
    await expectResult(membershipEvent(membershipUpdated, account, { status: 'past_due', at: NOW + MINUTE }), 'ok');
    expect(await userRow(account.userId)).toMatchObject({ plan: 'starter', subscription_status: 'past_due' });
  });

  it('a stale event (older than the last one applied) is ignored', async () => {
    const account = await makeAccount();
    const metadata = await metadataFor(account, 'starter');
    await expectResult(membershipEvent(membershipActivated, account, { metadata }), 'ok');
    await expectResult(membershipEvent(membershipUpdated, account, { status: 'canceled', at: NOW + 2 * MINUTE }), 'ok');
    const late = membershipEvent(membershipUpdated, account, { metadata, at: NOW + MINUTE });
    await expectResult(late, 'ignored:stale');
    expect(await userRow(account.userId)).toMatchObject({ plan: 'free', subscription_status: 'canceled', subscription_event_at: NOW + 2 * MINUTE });
    expect(await audit(late.id)).toMatchObject({ processed_at: NOW, user_id: account.userId, result: 'ignored:stale' });
  });

  it('ignores the membership of a top-up, a plan not configured here, a status it does not know and a payload it cannot read', async () => {
    const account = await makeAccount();
    await expectResult(membershipEvent(membershipActivated, account, { item: 'topup', status: 'completed', metadata: await metadataFor(account, 'topup') }), 'ignored:topup_membership');
    await expectResult(membershipEvent(membershipActivated, account, { item: 'other' }), 'ignored:unknown_plan');
    const metadata = await metadataFor(account, 'starter');
    for (const status of ['completed', 'drafted', 'unresolved', 'scheduled', 'archived']) {
      await expectResult(membershipEvent(membershipUpdated, account, { status, metadata }), 'ignored:unknown_status');
    }
    const unreadable = membershipEvent(membershipUpdated, account, { metadata });
    delete unreadable.data.status;
    await expectResult(unreadable, 'ignored:malformed');
    const timeless = membershipEvent(membershipUpdated, account, { metadata });
    delete timeless.data.updated_at;
    delete timeless.timestamp;
    await expectResult(timeless, 'ignored:malformed');
    await expectResult(membershipEvent(membershipActivated, { ...account, userId: 'u_nobody', whopUserId: nextId('user') }), 'ignored:no_user');
    expect((await userRow(account.userId)).plan).toBe('free');
  });

  it('forged metadata (a bad signature, another deployment\'s, another plan\'s) is ignored entirely', async () => {
    const victim = await makeAccount();
    const genuine = await metadataFor(victim, 'starter');
    const otherDeployment = await metadataFor(victim, 'starter', null, { ...WHOP, SIGNING_MASTER_SECRET: 'another-deployments-master-secret' });
    const forgeries: Array<Record<string, unknown>> = [
      { ...genuine, ltc_sig: '0'.repeat(64) },
      otherDeployment,
      { ...genuine, ltc_item: 'pro' },
      { ...genuine, ltc_user_id: 'u_someone_else' },
      { ...genuine, ltc_replaces: 'mem_someone' },
      { ...genuine, ltc_sig: genuine.ltc_sig.toUpperCase() },
      { ...genuine, ltc_replaces: 7 },
    ];
    for (const metadata of forgeries) {
      await expectResult(membershipEvent(membershipActivated, victim, { metadata, whopUserId: nextId('user') }), 'ignored:no_user');
    }
    // Signed for Starter, sent on a Pro membership.
    await expectResult(membershipEvent(membershipActivated, victim, { item: 'pro', metadata: genuine, whopUserId: nextId('user') }), 'ignored:no_user');
    // Forged metadata also rules out the production-only email match.
    await expectResult(membershipEvent(membershipUpdatedLegacy, victim, { metadata: forgeries[0], whopUserId: nextId('user') }), 'ignored:no_user', PRODUCTION);
    expect(await userRow(victim.userId)).toMatchObject({ plan: 'free', paddle_subscription_id: null, paddle_customer_id: null });
    // The control: the genuine metadata on the plan it was signed for does find the account.
    await expectResult(membershipEvent(membershipActivated, victim, { metadata: genuine, whopUserId: nextId('user') }), 'ok');
  });

  it('valid metadata for an account whose plan is in force cannot replace it without naming it', async () => {
    const victim = await makeAccount();
    await expectResult(membershipEvent(membershipActivated, victim, { item: 'pro', metadata: await metadataFor(victim, 'pro'), at: NOW - DAY_MS }), 'ok');
    // Someone else's purchase carrying metadata validly signed for this account (no ltc_replaces, or another id).
    for (const replaces of [null, 'mem_somethingElse']) {
      const intruder = { ...victim, whopUserId: nextId('user'), membershipId: nextId('mem') };
      const event = membershipEvent(membershipActivated, intruder, { metadata: await metadataFor(victim, 'starter', replaces) });
      await expectResult(event, 'ignored:other_subscription');
      expect((await audit(event.id))?.user_id).toBe(victim.userId);
    }
    // Nor can a membership found only by the stored Whop user (the purchase's payment stored it), or by email in production.
    await run(db, 'UPDATE users SET paddle_customer_id = ?1 WHERE id = ?2', victim.whopUserId, victim.userId);
    const sameBuyer = { ...victim, membershipId: nextId('mem') };
    await expectResult(membershipEvent(membershipActivated, sameBuyer, { item: 'starter' }), 'ignored:other_subscription');
    await expectResult(membershipEvent(membershipUpdatedLegacy, { ...victim, membershipId: nextId('mem'), whopUserId: nextId('user') }, { item: 'starter' }), 'ignored:other_subscription', PRODUCTION);
    expect(await userRow(victim.userId)).toMatchObject({ plan: 'pro', paddle_subscription_id: victim.membershipId, subscription_event_at: NOW - DAY_MS });
  });

  it('the end of an old membership does not take the plan away from an account on a newer one', async () => {
    const account = await makeAccount();
    const old = { ...account, membershipId: nextId('mem') };
    await expectResult(membershipEvent(membershipActivated, old, { metadata: await metadataFor(account, 'starter'), at: NOW - 2 * DAY_MS }), 'ok');
    await expectResult(membershipEvent(membershipUpdated, old, { status: 'canceled', at: NOW - DAY_MS }), 'ok');
    await expectResult(membershipEvent(membershipActivated, account, { item: 'pro', metadata: await metadataFor(account, 'pro'), at: NOW }), 'ok');
    await expectResult(membershipEvent(membershipUpdated, old, { status: 'expired', at: NOW + MINUTE, metadata: await metadataFor(account, 'starter') }), 'ignored:other_subscription');
    expect(await userRow(account.userId)).toMatchObject({ plan: 'pro', paddle_subscription_id: account.membershipId, subscription_status: 'active' });
  });

  describe('Starter to Pro: a new membership that replaces the old one', () => {
    async function onStarter(): Promise<{ account: Account; starter: string; pro: string; periodEnd: number }> {
      const account = await makeAccount();
      const periodEnd = NOW + 10 * DAY_MS;
      await expectResult(
        membershipEvent(membershipActivated, account, { metadata: await metadataFor(account, 'starter'), at: NOW - 20 * DAY_MS, periodStart: NOW - 20 * DAY_MS, periodEnd }),
        'ok',
      );
      return { account, starter: account.membershipId, pro: nextId('mem'), periodEnd };
    }

    it('grants Pro and asks Whop to end the Starter membership with its period', async () => {
      const { account, starter, pro, periodEnd } = await onStarter();
      const calls = mockWhopApi((url) => membershipResponse(url.split('/').at(-2)!));
      const event = membershipEvent(membershipActivated, { ...account, membershipId: pro }, { item: 'pro', metadata: await metadataFor(account, 'pro', starter) });
      await expectResult(event, 'ok:replaced');

      expect(await userRow(account.userId)).toMatchObject({
        plan: 'pro',
        paddle_subscription_id: pro,
        subscription_status: 'active',
        subscription_price_id: PLAN.pro,
        period_start: NOW - DAY_MS,
        period_end: NOW + 29 * DAY_MS,
        cancel_at: null,
      });
      expect(calls).toHaveLength(1);
      expect(calls[0]).toMatchObject({
        url: `https://api.whop.com/api/v1/memberships/${starter}/cancel`,
        method: 'POST',
        body: { cancel_at_period_end: true },
        hasSignal: true,
      });
      expect(calls[0]?.headers.get('authorization')).toBe(`Bearer ${API_KEY}`);
      // The owner's pin itself, as a literal: the webhook and every REST call are on 2026-11-25.
      expect(calls[0]?.headers.get('api-version-date')).toBe('2026-11-25');
      expect(calls[0]?.headers.get('content-type')).toBe('application/json');

      // Whop then reports the Starter membership set to cancel, and later ended: neither touches Pro.
      const starterAccount = { ...account, membershipId: starter };
      const starterMetadata = await metadataFor(account, 'starter');
      await expectResult(membershipEvent(membershipUpdated, starterAccount, { metadata: starterMetadata, at: NOW + MINUTE, cancelAtPeriodEnd: true, periodEnd }), 'ignored:other_subscription');
      await expectResult(membershipEvent(membershipUpdated, starterAccount, { metadata: starterMetadata, status: 'expired', at: periodEnd }), 'ignored:other_subscription');
      expect(await userRow(account.userId)).toMatchObject({ plan: 'pro', paddle_subscription_id: pro, cancel_at: null });
      expect(calls).toHaveLength(1);
    });

    it.each([
      ['an error status', () => Response.json({ error: { type: 'forbidden', message: 'missing member:manage' } }, { status: 403 })],
      ['a timeout', () => Promise.reject(new DOMException('The operation timed out.', 'TimeoutError'))],
    ])('when the cancel fails (%s) Pro is still granted, the delivery still succeeds, and the failure is logged', async (_name, respond) => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const { account, starter, pro } = await onStarter();
      const calls = mockWhopApi(respond);
      const event = membershipEvent(membershipActivated, { ...account, membershipId: pro }, { item: 'pro', metadata: await metadataFor(account, 'pro', starter) });
      await expectResult(event, `ok:replaced:cancel_failed:${starter}`);
      expect(calls).toHaveLength(1);
      expect(await userRow(account.userId)).toMatchObject({ plan: 'pro', paddle_subscription_id: pro });
      expect(log).toHaveBeenCalledTimes(1);
      expect(String(log.mock.calls[0]?.[0])).toContain(starter);
      expect(String(log.mock.calls[0]?.[0])).not.toContain(API_KEY);
      // The failure is kept where it can be found again: the delivery names the membership, and a note
      // lets the daily retry (runWhopPendingCancels) try again.
      expect(await audit(event.id)).toMatchObject({ user_id: account.userId, result: `ok:replaced:cancel_failed:${starter}` });
      expect(await audit(noteId('whop_cancel', starter))).toMatchObject({ event_type: 'ltc.whop_cancel', processed_at: NOW, user_id: account.userId, result: 'pending' });
    });

    it('without an API key the cancel cannot be sent: cancel_failed, Pro granted', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const { account, starter, pro } = await onStarter();
      const calls = mockWhopApi(() => membershipResponse(starter));
      const event = membershipEvent(membershipActivated, { ...account, membershipId: pro }, { item: 'pro', metadata: await metadataFor(account, 'pro', starter) });
      await expectResult(event, `ok:replaced:cancel_failed:${starter}`, { ...WHOP, WHOP_API_KEY: '' });
      expect(calls).toEqual([]);
      expect((await userRow(account.userId)).plan).toBe('pro');
    });

    it('a replaced subscription that is not a Whop membership is not cancelled through Whop', async () => {
      const account = await makeAccount();
      await run(
        db,
        "UPDATE users SET plan = 'starter', paddle_subscription_id = 'sub_paddle_starter', subscription_status = 'active', subscription_event_at = ?1 WHERE id = ?2",
        NOW - DAY_MS,
        account.userId,
      );
      const calls = mockWhopApi(() => membershipResponse('x'));
      await expectResult(membershipEvent(membershipActivated, account, { item: 'pro', metadata: await metadataFor(account, 'pro', 'sub_paddle_starter') }), 'ok:replaced:old_not_whop');
      expect(calls).toEqual([]);
      expect(await userRow(account.userId)).toMatchObject({ plan: 'pro', paddle_subscription_id: account.membershipId });
    });

    it('a Starter membership that has already ended is replaced without a cancel', async () => {
      const { account, starter, pro } = await onStarter();
      await expectResult(membershipEvent(membershipUpdated, account, { status: 'canceled', at: NOW - MINUTE }), 'ok');
      const calls = mockWhopApi(() => membershipResponse(starter));
      await expectResult(membershipEvent(membershipActivated, { ...account, membershipId: pro }, { item: 'pro', metadata: await metadataFor(account, 'pro', starter) }), 'ok');
      expect(calls).toEqual([]);
    });
  });
});

describe('a purchase on Whop\'s store page in production: its payment applies the membership (a 2026-11-25 membership names no email)', () => {
  /** The 2026-11-25 Membership as GET /memberships/{id} answers it, for this account's purchase. */
  const membershipRead = (account: Account, changes: MembershipChanges = {}): Record<string, unknown> => membershipEvent(membershipActivated, account, { metadata: {}, ...changes }).data;
  const membershipApi = (account: Account, changes?: MembershipChanges): WhopCall[] => mockWhopApi(() => Response.json(membershipRead(account, changes)));
  /** A first Starter payment from the store page: no metadata, its membership named, the buyer's email the account's. */
  const storePayment = (account: Account, changes: PaymentChanges = {}): WhopFixture => {
    const event = paymentEvent(paymentSucceeded, account, { item: 'starter', metadata: {}, ...changes });
    Object.assign(event.data, { membership_id: account.membershipId, billing_reason: 'subscription_create', checkout_configuration_id: null });
    return event;
  };

  it('membership events first, then the payment: the events find nobody, the payment reads the membership and starts the plan', async () => {
    const account = await makeAccount();
    const calls = membershipApi(account);
    await expectResult(membershipEvent(membershipActivated, account, { metadata: {} }), 'ignored:no_user', PRODUCTION);
    await expectResult(membershipEvent(membershipUpdated, account, { metadata: {} }), 'ignored:no_user', PRODUCTION);
    expect(calls).toEqual([]);
    await expectResult(storePayment(account), 'ok:subscription_payment:membership_applied', PRODUCTION);
    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([`GET https://api.whop.com/api/v1/memberships/${account.membershipId}`]);
    expect(calls[0]?.headers.get('api-version-date')).toBe('2026-11-25');
    expect(calls[0]?.hasSignal).toBe(true);
    expect(await userRow(account.userId)).toMatchObject({
      plan: 'starter',
      paddle_customer_id: account.whopUserId,
      paddle_subscription_id: account.membershipId,
      subscription_status: 'active',
      subscription_price_id: PLAN.starter,
      period_end: NOW + 29 * DAY_MS,
      cancel_at: null,
    });
    // Its later events find the account by the membership it now holds.
    await expectResult(membershipEvent(membershipUpdated, account, { metadata: {}, at: NOW + MINUTE, cancelAtPeriodEnd: true }), 'ok', PRODUCTION);
    expect(await userRow(account.userId)).toMatchObject({ plan: 'starter', cancel_at: NOW + 29 * DAY_MS });
    expect(calls).toHaveLength(1);
  });

  it('an account that already holds another billing customer (a former Paddle customer): the plan starts and the customer id stays', async () => {
    const account = await makeAccount();
    await run(db, "UPDATE users SET paddle_customer_id = 'ctm_formerPaddle01' WHERE id = ?1", account.userId);
    membershipApi(account);
    await expectResult(storePayment(account), 'ok:subscription_payment:membership_applied', PRODUCTION);
    expect(await userRow(account.userId)).toMatchObject({ plan: 'starter', paddle_customer_id: 'ctm_formerPaddle01', paddle_subscription_id: account.membershipId });
    // The events that follow find it by the membership id, although no Whop user was stored.
    await expectResult(membershipEvent(membershipActivated, account, { metadata: {} }), 'ok', PRODUCTION);
    await expectResult(membershipEvent(membershipUpdated, account, { metadata: {}, status: 'canceled', at: NOW + MINUTE }), 'ok', PRODUCTION);
    expect(await userRow(account.userId)).toMatchObject({ plan: 'free', paddle_customer_id: 'ctm_formerPaddle01', subscription_status: 'canceled' });
  });

  it('never replaces a plan in force: a running Paddle subscription stays, and the payment says why', async () => {
    const account = await makeAccount();
    await run(
      db,
      "UPDATE users SET plan = 'pro', paddle_customer_id = 'ctm_paddlePro0001', paddle_subscription_id = 'sub_paddlePro0001', subscription_status = 'active', subscription_event_at = ?1 WHERE id = ?2",
      NOW - DAY_MS,
      account.userId,
    );
    const calls = membershipApi(account);
    await expectResult(storePayment(account), 'ignored:other_subscription', PRODUCTION);
    expect(calls).toHaveLength(1);
    expect(await userRow(account.userId)).toMatchObject({ plan: 'pro', paddle_subscription_id: 'sub_paddlePro0001', subscription_status: 'active', subscription_event_at: NOW - DAY_MS });
  });

  it('on staging the email finds nobody: nothing is read and the account stays Free', async () => {
    const account = await makeAccount();
    const calls = membershipApi(account);
    await expectResult(membershipEvent(membershipActivated, account, { metadata: {} }), 'ignored:no_user');
    await expectResult(membershipEvent(membershipUpdated, account, { metadata: {} }), 'ignored:no_user');
    await expectResult(storePayment(account), 'ignored:no_user');
    expect(calls).toEqual([]);
    expect(await userRow(account.userId)).toMatchObject({ plan: 'free', paddle_subscription_id: null, paddle_customer_id: null });
  });

  it("reads nothing for our own checkout's payment, a renewal of the membership the account holds, or a payment without a membership", async () => {
    const account = await makeAccount();
    const calls = membershipApi(account);
    const ours = storePayment(account, { metadata: await metadataFor(account, 'starter') });
    await expectResult(ours, 'ok:subscription_payment', PRODUCTION);
    const noMembership = storePayment(account);
    noMembership.data.membership_id = null;
    await expectResult(noMembership, 'ok:subscription_payment', PRODUCTION);
    await run(db, 'UPDATE users SET paddle_subscription_id = ?1 WHERE id = ?2', account.membershipId, account.userId);
    const renewal = storePayment(account);
    renewal.data.billing_reason = 'subscription_cycle';
    await expectResult(renewal, 'ok:subscription_payment', PRODUCTION);
    expect(calls).toEqual([]);
  });

  it('a membership that cannot be read fails the delivery (500), so Whop retries it; the retry applies it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const account = await makeAccount();
    const event = storePayment(account);
    for (const respond of [() => Response.json({ error: { type: 'internal' } }, { status: 503 }), () => Promise.reject(new DOMException('The operation timed out.', 'TimeoutError'))]) {
      mockWhopApi(respond);
      const failed = await deliver(event, PRODUCTION);
      expect(failed.status).toBe(500);
      expect(await audit(event.id)).toMatchObject({ processed_at: null });
      expect((await userRow(account.userId)).plan).toBe('free');
    }
    membershipApi(account);
    expect(await deliver(event, PRODUCTION)).toEqual({ status: 200, body: { ok: true, result: 'ok:subscription_payment:membership_applied' } });
    expect(await userRow(account.userId)).toMatchObject({ plan: 'starter', paddle_subscription_id: account.membershipId });
  });

  it('a read Whop refuses (403, 404, any 4xx but 429) is logged, not retried: a retry would fail the same way for three days', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    for (const status of [401, 403, 404]) {
      const account = await makeAccount();
      const calls = mockWhopApi(() => Response.json({ error: { type: 'refused' } }, { status }));
      const event = storePayment(account);
      expect(await deliver(event, PRODUCTION)).toEqual({ status: 200, body: { ok: true, result: 'ok:subscription_payment:membership_unread' } });
      expect(calls).toHaveLength(1);
      expect((await userRow(account.userId)).plan).toBe('free');
      expect(log.mock.calls.flat().join(' ')).toContain(`refused to read (${status}`);
    }
    // A 429 is worth the retry.
    const account = await makeAccount();
    mockWhopApi(() => Response.json({ error: { type: 'rate_limited' } }, { status: 429 }));
    expect((await deliver(storePayment(account), PRODUCTION)).status).toBe(500);
  });

  it("is not applied when the membership read is not the payment's (another plan, another buyer); without an API key nothing is read", async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    for (const changes of [{ item: 'pro' as const }, { whopUserId: nextId('user') }, { membershipId: nextId('mem') }]) {
      const account = await makeAccount();
      membershipApi(account, changes);
      await expectResult(storePayment(account), 'ok:subscription_payment:membership_mismatch', PRODUCTION);
      expect((await userRow(account.userId)).plan).toBe('free');
    }
    const account = await makeAccount();
    const calls = membershipApi(account);
    await expectResult(storePayment(account), 'ok:subscription_payment:membership_unread', { ...PRODUCTION, WHOP_API_KEY: '' });
    expect(calls).toEqual([]);
    expect(log).toHaveBeenCalled();
  });

  it('at 2026-11-25 a membership event alone never finds an account by email, in production either', async () => {
    const account = await makeAccount();
    const event = membershipEvent(membershipUpdated, account, { metadata: {} });
    expect(Object.keys(event.data).filter((key) => /email|^user$/.test(key))).toEqual([]);
    await expectResult(event, 'ignored:no_user', PRODUCTION);
  });
});

describe('one plan per account: what a second paid membership does (the double-checkout rule)', () => {
  async function onPlan(item: 'starter' | 'pro'): Promise<{ account: Account; current: string }> {
    const account = await makeAccount();
    await expectResult(membershipEvent(membershipActivated, account, { item, metadata: await metadataFor(account, item), at: NOW - DAY_MS }), 'ok');
    return { account, current: account.membershipId };
  }

  it('a higher plan bought to replace exactly the one in force (signed ltc_replaces) replaces it', async () => {
    const { account, current } = await onPlan('starter');
    const calls = mockWhopApi((url) => membershipResponse(url.split('/').at(-2)!));
    const pro = { ...account, membershipId: nextId('mem') };
    await expectResult(membershipEvent(membershipActivated, pro, { item: 'pro', metadata: await metadataFor(account, 'pro', current) }), 'ok:replaced');
    expect(await userRow(account.userId)).toMatchObject({ plan: 'pro', paddle_subscription_id: pro.membershipId });
    expect(calls.map((call) => call.url)).toEqual([`https://api.whop.com/api/v1/memberships/${current}/cancel`]);
  });

  it('a second membership of the same plan, even from our own checkout, is ignored and changes nothing', async () => {
    const { account, current } = await onPlan('starter');
    const calls = mockWhopApi(() => membershipResponse('x'));
    const duplicate = { ...account, membershipId: nextId('mem') };
    await expectResult(membershipEvent(membershipActivated, duplicate, { metadata: await metadataFor(account, 'starter') }), 'ignored:other_subscription');
    expect(await userRow(account.userId)).toMatchObject({ plan: 'starter', paddle_subscription_id: current, subscription_event_at: NOW - DAY_MS });
    expect(calls).toEqual([]);
  });

  it('a lower plan while a higher one is in force is ignored, whatever the metadata says it replaces', async () => {
    const { account, current } = await onPlan('pro');
    const calls = mockWhopApi(() => membershipResponse('x'));
    for (const replaces of [null, 'mem_notTheCurrentOne']) {
      const lower = { ...account, membershipId: nextId('mem') };
      await expectResult(membershipEvent(membershipActivated, lower, { metadata: await metadataFor(account, 'starter', replaces) }), 'ignored:other_subscription');
    }
    expect(await userRow(account.userId)).toMatchObject({ plan: 'pro', paddle_subscription_id: current });
    expect(calls).toEqual([]);
  });

  it('a late event of the replaced membership, newer or older, never brings it back', async () => {
    const { account, current } = await onPlan('starter');
    mockWhopApi((url) => membershipResponse(url.split('/').at(-2)!));
    const pro = { ...account, membershipId: nextId('mem') };
    await expectResult(membershipEvent(membershipActivated, pro, { item: 'pro', metadata: await metadataFor(account, 'pro', current) }), 'ok:replaced');
    const old = { ...account, membershipId: current };
    const starterMetadata = await metadataFor(account, 'starter');
    // A renewal of the old membership (newer than the replacement), and one from before it.
    await expectResult(membershipEvent(membershipActivated, old, { metadata: starterMetadata, at: NOW + DAY_MS }), 'ignored:other_subscription');
    await expectResult(membershipEvent(membershipUpdated, old, { metadata: starterMetadata, at: NOW - 2 * DAY_MS }), 'ignored:stale');
    expect(await userRow(account.userId)).toMatchObject({ plan: 'pro', paddle_subscription_id: pro.membershipId });
  });
});

describe('the daily retry of a failed period-end cancel (runWhopPendingCancels)', () => {
  interface CronCall {
    url: string;
    method: string;
    body: unknown;
  }
  /** Whop's membership API and Resend, as the cron sees them; `membership` answers GET /memberships/{id}. */
  function mockCron(membership: (id: string) => Response | Promise<Response>, cancel: () => Response | Promise<Response> = () => Response.json({ id: 'x' })): CronCall[] {
    const calls: CronCall[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = requestUrl(input);
      const method = init?.method ?? 'GET';
      calls.push({ url: url.href, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (url.host === 'api.resend.com') return Response.json({ id: 'em_1' });
      if (url.host !== 'api.whop.com') throw new Error(`unexpected fetch ${url.href}`);
      if (url.pathname.endsWith('/cancel')) return cancel();
      return membership(url.pathname.split('/').at(-1)!);
    });
    return calls;
  }

  /** An account whose upgrade could not cancel its Starter membership: Pro granted, the cancel pending. */
  async function failedUpgrade(): Promise<{ account: Account; starter: string; pro: string; deliveryId: string }> {
    await run(db, "DELETE FROM webhook_events WHERE event_id LIKE 'ltc:whop_cancel:%'");
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const account = await makeAccount();
    await expectResult(membershipEvent(membershipActivated, account, { metadata: await metadataFor(account, 'starter'), at: NOW - DAY_MS }), 'ok');
    const starter = account.membershipId;
    const pro = nextId('mem');
    mockWhopApi(() => Response.json({ error: { type: 'forbidden' } }, { status: 403 }));
    const event = membershipEvent(membershipActivated, { ...account, membershipId: pro }, { item: 'pro', metadata: await metadataFor(account, 'pro', starter) });
    await expectResult(event, `ok:replaced:cancel_failed:${starter}`);
    vi.mocked(globalThis.fetch).mockRestore();
    return { account, starter, pro, deliveryId: event.id };
  }

  it('sets a still-renewing replaced membership to end with its period, once, and relabels the delivery', async () => {
    const { starter, deliveryId } = await failedUpgrade();
    const calls = mockCron((id) => membershipResponse(id, { cancel_at_period_end: false }));
    expect(await runWhopPendingCancels(WHOP, NOW + DAY_MS)).toEqual({ checked: 1, settled: 1, failed: [], alerted: false });
    expect(calls.map(({ method, url }) => `${method} ${url}`)).toEqual([
      `GET https://api.whop.com/api/v1/memberships/${starter}`,
      `POST https://api.whop.com/api/v1/memberships/${starter}/cancel`,
    ]);
    expect(calls[1]?.body).toEqual({ cancel_at_period_end: true });
    expect(await audit(noteId('whop_cancel', starter))).toBeNull();
    expect((await audit(deliveryId))?.result).toBe(`ok:replaced:cancel_retried:${starter}`);

    // Nothing is left to do: a second run calls nobody.
    calls.length = 0;
    expect(await runWhopPendingCancels(WHOP, NOW + 2 * DAY_MS)).toEqual({ checked: 0, settled: 0, failed: [], alerted: false });
    expect(calls).toEqual([]);
  });

  it('a membership already set to end, or ended, loses its note without a cancel', async () => {
    for (const state of [{ cancel_at_period_end: true }, { status: 'canceled', cancel_at_period_end: false }, { status: 'expired' }]) {
      const { starter } = await failedUpgrade();
      const calls = mockCron((id) => membershipResponse(id, state));
      expect((await runWhopPendingCancels(WHOP, NOW + DAY_MS))?.settled).toBe(1);
      expect(calls.map((call) => call.method)).toEqual(['GET']);
      expect(await audit(noteId('whop_cancel', starter))).toBeNull();
    }
  });

  it('never cancels the membership the account holds now', async () => {
    const { account, starter } = await failedUpgrade();
    await run(db, 'UPDATE users SET paddle_subscription_id = ?1 WHERE id = ?2', starter, account.userId);
    const calls = mockCron((id) => membershipResponse(id, { cancel_at_period_end: false }));
    expect((await runWhopPendingCancels(WHOP, NOW + DAY_MS))?.settled).toBe(1);
    expect(calls).toEqual([]);
    expect(await audit(noteId('whop_cancel', starter))).toBeNull();
  });

  it('keeps a cancel that fails again and emails the owner, at most once per UTC day', async () => {
    const { account, starter } = await failedUpgrade();
    const calls = mockCron(() => Response.json({ error: { type: 'forbidden' } }, { status: 403 }));
    expect(await runWhopPendingCancels(WHOP, NOW + DAY_MS)).toEqual({ checked: 1, settled: 0, failed: [starter], alerted: true });
    expect(await audit(noteId('whop_cancel', starter))).toMatchObject({ result: 'pending', user_id: account.userId });
    const emails = calls.filter((call) => call.url.startsWith('https://api.resend.com/'));
    expect(emails).toHaveLength(1);
    const email = emails[0]?.body as { to: string; subject: string; text: string };
    expect(email).toMatchObject({ to: env.SUPPORT_EMAIL, subject: WHOP_CANCEL_ALARM_SUBJECT });
    expect(email.text).toContain(`${starter} (account ${account.userId})`);
    expect(email.text).toContain('set each one to cancel at the end of its period (never at once)');
    expect(email.text).not.toContain(API_KEY);

    // The same day: retried again, no second email. The next day: the email again.
    expect(await runWhopPendingCancels(WHOP, NOW + DAY_MS + MINUTE)).toMatchObject({ failed: [starter], alerted: false });
    expect(await runWhopPendingCancels(WHOP, NOW + 2 * DAY_MS)).toMatchObject({ failed: [starter], alerted: true });
    expect(calls.filter((call) => call.url.startsWith('https://api.resend.com/'))).toHaveLength(2);
  });

  it('does nothing at all, not even a query, without WHOP_API_KEY (production while it sells through Paddle)', async () => {
    await failedUpgrade();
    const calls = mockCron(() => membershipResponse('x'));
    const noDatabase = { prepare: () => { throw new Error('the database was used'); } } as unknown as D1Database;
    for (const bindings of [env, { ...WHOP, WHOP_API_KEY: '' }]) {
      expect(await runWhopPendingCancels({ ...bindings, DB: noDatabase }, NOW + DAY_MS)).toBeNull();
    }
    expect(calls).toEqual([]);
  });

  it('runs from the daily cron next to the cleanup', async () => {
    const { starter } = await failedUpgrade();
    const calls = mockCron((id) => membershipResponse(id, { cancel_at_period_end: false }));
    const logs: string[] = [];
    vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => void logs.push(args.map(String).join(' ')));
    const ctx = createExecutionContext();
    // The daily jobs run on the hourly cron's 03:17 UTC run only (src/index.ts, DAILY_JOBS_UTC_HOUR).
    await worker.scheduled(createScheduledController({ scheduledTime: Math.floor(NOW / DAY_MS) * DAY_MS + (3 * 60 + 17) * 60_000, cron: '17 * * * *' }), WHOP, ctx);
    await waitOnExecutionContext(ctx);
    expect(calls.map((call) => call.method)).toEqual(['GET', 'POST']);
    expect(await audit(noteId('whop_cancel', starter))).toBeNull();
    expect(logs.some((line) => line.startsWith('whop pending cancels:') && line.includes('"settled":1'))).toBe(true);
  });

  it('does not run on the hourly cron\'s other runs: only at 03:17 UTC, never 24 times a day', async () => {
    const { starter } = await failedUpgrade();
    const calls = mockCron((id) => membershipResponse(id, { cancel_at_period_end: false }));
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const day = Math.floor(NOW / DAY_MS) * DAY_MS;
    for (const hour of [0, 2, 4, 12, 23]) {
      const ctx = createExecutionContext();
      await worker.scheduled(createScheduledController({ scheduledTime: day + (hour * 60 + 17) * 60_000, cron: '17 * * * *' }), WHOP, ctx);
      await waitOnExecutionContext(ctx);
    }
    expect(calls.filter((call) => call.url.includes('whop.com'))).toEqual([]);
    expect(await audit(noteId('whop_cancel', starter))).toMatchObject({ result: 'pending' });
  });
});

describe('refunds and disputes', () => {
  async function boughtTopup(): Promise<{ account: Account; paymentId: string }> {
    const account = await makeAccount();
    const paymentId = nextId('pay');
    await expectResult(paymentEvent(paymentSucceeded, account, { paymentId, metadata: await metadataFor(account, 'topup') }), 'ok');
    return { account, paymentId };
  }

  it('refund.created pending is ignored; refund.updated succeeded for the whole payment stops the top-up, once', async () => {
    const { account, paymentId } = await boughtTopup();
    await expectResult(refundEvent(refundCreated, paymentId), 'ignored:refund_pending');
    for (const status of ['requires_action', 'failed', 'canceled']) await expectResult(refundEvent(refundUpdated, paymentId, { status }), `ignored:refund_${status}`);
    expect((await topupsOf(account.userId))[0]?.refunded_at).toBeNull();

    const succeeded = refundEvent(refundUpdated, paymentId);
    await expectResult(succeeded, 'ok');
    expect((await topupsOf(account.userId))[0]?.refunded_at).toBe(NOW);
    expect((await getUsage(db, await userRow(account.userId), NOW)).topup_remaining).toBe(0);
    expect(await audit(succeeded.id)).toMatchObject({ user_id: account.userId, result: 'ok' });
    await expectResult(refundEvent(refundUpdated, paymentId), 'ignored:already_refunded');
  });

  // Defensive: at 2026-11-25 RefundLegacy states amount as a number (required, never null) and
  // payment.total as a number or null, as the fixture does; the Money objects and strings here are
  // not that version's shape, they only keep the readers' fallbacks (readWhopMoney) working.
  it('defensive (RefundLegacy states amount and payment.total as numbers, or a null total, at 2026-11-25): a full refund stated in Money objects or strings still counts; a partial one leaves the top-up alone', async () => {
    expect(typeof refundUpdated.data.amount).toBe('number');
    expect(typeof refundUpdated.data.payment.total).toBe('number');
    const { account, paymentId } = await boughtTopup();
    await expectResult(refundEvent(refundUpdated, paymentId, { amount: 4, total: 8 }), 'ignored:partial_refund');
    await expectResult(refundEvent(refundUpdated, paymentId, { amount: '7.99', total: { amount: '8.00', currency: 'usd' } }), 'ignored:partial_refund');
    await expectResult(refundEvent(refundUpdated, paymentId, { amount: null }), 'ignored:refund_amount_unknown');
    await expectResult(refundEvent(refundUpdated, paymentId, { total: 'eight' }), 'ignored:refund_amount_unknown');
    expect((await topupsOf(account.userId))[0]?.refunded_at).toBeNull();
    await expectResult(refundEvent(refundUpdated, paymentId, { amount: { amount: '8.00', currency: 'usd' }, total: '8' }), 'ok');
    expect((await topupsOf(account.userId))[0]?.refunded_at).toBe(NOW);
  });

  it('a refund of a plan payment (or of no payment we know) is not a top-up', async () => {
    const account = await makeAccount();
    mockWhopApi(() => Response.json({ deleted: true }));
    const plan = paymentEvent(paymentSucceeded, account, { item: 'starter', metadata: await metadataFor(account, 'starter') });
    await expectResult(plan, 'ok:subscription_payment');
    await expectResult(refundEvent(refundUpdated, String(plan.data.id), { item: 'starter' }), 'ignored:not_topup');
    const orphan = refundEvent(refundUpdated, nextId('pay'));
    orphan.data.payment = null;
    await expectResult(orphan, 'ignored:not_topup');
  });

  it('a refund that names its payment only by payment_id (defensive: RefundLegacy has no payment_id) is sized by the total noted at credit, else left alone', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const bare = (paymentId: string): WhopFixture => {
      const event = refundEvent(refundUpdated, paymentId, { refundId: nextId('rf') });
      event.data.payment = null;
      event.data.payment_id = paymentId;
      return event;
    };
    const sized = await boughtTopup();
    await expectResult(bare(sized.paymentId), 'ok');
    expect((await topupsOf(sized.account.userId))[0]?.refunded_at).toBe(NOW);
    // Without the note (the 90-day cleanup removed it, say) it cannot be sized, so it is not applied.
    const unsized = await boughtTopup();
    await run(db, 'DELETE FROM webhook_events WHERE event_id = ?1', noteId('whop_payment', unsized.paymentId));
    await expectResult(bare(unsized.paymentId), 'ignored:refund_total_unknown');
    expect((await topupsOf(unsized.account.userId))[0]?.refunded_at).toBeNull();
  });

  describe('a refund that states no payment total (RefundLegacy allows null, and its 2026-11-25 example has null)', () => {
    it('is sized by the total noted when the top-up was credited', async () => {
      const { account, paymentId } = await boughtTopup();
      expect(await audit(noteId('whop_payment', paymentId))).toMatchObject({ event_type: 'ltc.whop_payment', processed_at: NOW, user_id: account.userId, result: '8:usd' });
      const event = refundEvent(refundUpdated, paymentId, { amount: 8, total: null });
      await expectResult(event, 'ok');
      expect((await topupsOf(account.userId))[0]?.refunded_at).toBe(NOW);
      expect((await getUsage(db, await userRow(account.userId), NOW)).topup_remaining).toBe(0);
      expect(await audit(event.id)).toMatchObject({ user_id: account.userId, result: 'ok' });
    });

    it('is noted, so a later refund that completes the whole counts it', async () => {
      const { account, paymentId } = await boughtTopup();
      await expectResult(refundEvent(refundUpdated, paymentId, { refundId: nextId('rf'), amount: 4, total: null }), 'ignored:partial_refund');
      await expectResult(refundEvent(refundUpdated, paymentId, { refundId: nextId('rf'), amount: 4, total: 8 }), 'ok');
      expect((await topupsOf(account.userId))[0]?.refunded_at).toBe(NOW);
    });

    it('is left alone, and logged, when no total in its currency was noted', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const { account, paymentId } = await boughtTopup();
      // The top-up was credited in usd; a refund stated in eur cannot be compared with that total.
      const euro = refundEvent(refundUpdated, paymentId, { refundId: nextId('rf'), amount: 8, total: null });
      euro.data.currency = 'eur';
      await expectResult(euro, 'ignored:refund_total_unknown');
      expect((await topupsOf(account.userId))[0]?.refunded_at).toBeNull();
      expect(log).toHaveBeenCalledTimes(1);
      expect(String(log.mock.calls[0]?.[0])).toContain(paymentId);
      // The amount stays noted, so the payment and other refunds still see it.
      expect((await all<{ result: string }>(db, 'SELECT result FROM webhook_events WHERE event_id LIKE ?1', `${noteId('whop_refund', paymentId)}:%`)).map((row) => row.result)).toEqual(['8:eur']);
    });
  });

  it.each(['lost', 'prevented'])('a dispute %s stops the top-up', async (status) => {
    const { account, paymentId } = await boughtTopup();
    await expectResult(disputeEvent(paymentId, status), 'ok');
    expect((await topupsOf(account.userId))[0]?.refunded_at).toBe(NOW);
    await expectResult(disputeEvent(paymentId, status, 'dispute.created'), 'ignored:already_refunded');
  });

  it('other dispute statuses, and disputes of other payments, change nothing', async () => {
    const { account, paymentId } = await boughtTopup();
    // Every other status of the 2026-11-25 Dispute enum.
    for (const status of ['needs_response', 'warning_needs_response', 'under_review', 'warning_under_review', 'generating_response', 'won', 'warning_closed']) {
      await expectResult(disputeEvent(paymentId, status, 'dispute.created'), `ignored:dispute_${status}`);
    }
    // A dispute of a payment for a plan (not a top-up) that has no top-up row.
    await expectResult(disputeEvent(nextId('pay'), 'lost', 'dispute.updated', 'starter'), 'ignored:not_topup');
    expect((await topupsOf(account.userId))[0]?.refunded_at).toBeNull();
  });

  it('several partial refunds that add up to the whole payment stop the top-up; one refund reported twice counts once', async () => {
    const { account, paymentId } = await boughtTopup();
    const first = nextId('rf');
    await expectResult(refundEvent(refundCreated, paymentId, { refundId: first, status: 'succeeded', amount: 4, total: 8 }), 'ignored:partial_refund');
    // The same refund again, as refund.updated: still $4 of $8.
    await expectResult(refundEvent(refundUpdated, paymentId, { refundId: first, amount: 4, total: 8 }), 'ignored:partial_refund');
    expect((await topupsOf(account.userId))[0]?.refunded_at).toBeNull();
    // A pending one does not count; a second succeeded $4 makes the whole $8.
    await expectResult(refundEvent(refundCreated, paymentId, { refundId: nextId('rf'), amount: 4, total: 8 }), 'ignored:refund_pending');
    const second = refundEvent(refundUpdated, paymentId, { refundId: nextId('rf'), amount: { amount: '4.00', currency: 'usd' }, total: 8 });
    await expectResult(second, 'ok');
    expect((await topupsOf(account.userId))[0]?.refunded_at).toBe(NOW);
    expect((await getUsage(db, await userRow(account.userId), NOW)).topup_remaining).toBe(0);
    // Each refund is noted with its currency, so refunds are only ever added up in one currency.
    expect(await audit(noteId('whop_refund', paymentId, first))).toMatchObject({ event_type: 'ltc.whop_refund', user_id: account.userId, result: '4:usd' });
  });

  describe('a refund or dispute delivered before the payment (Whop does not deliver in order)', () => {
    /** A top-up payment not delivered yet, and the refund Whop sends for it first: the legacy payment names the top-up plan. */
    async function refundFirst(): Promise<{ account: Account; paymentId: string; payment: WhopFixture }> {
      const account = await makeAccount();
      const paymentId = nextId('pay');
      const payment = paymentEvent(paymentSucceeded, account, { paymentId, metadata: await metadataFor(account, 'topup') });
      return { account, paymentId, payment };
    }

    it('a full refund first: the payment that follows records the top-up already refunded, never usable', async () => {
      const { account, paymentId, payment } = await refundFirst();
      await expectResult(refundEvent(refundUpdated, paymentId, { item: 'topup' }), 'ok:refunded_before_credit');
      await expectResult(payment, 'ignored:refunded_before_credit');
      const topups = await topupsOf(account.userId);
      expect(topups).toHaveLength(1);
      expect(topups[0]).toMatchObject({ paddle_transaction_id: paymentId, images: TOPUP.images, refunded_at: NOW });
      expect((await getUsage(db, await userRow(account.userId), NOW)).topup_remaining).toBe(0);
      // Redelivered, the payment still credits nothing; the refund again finds it refunded.
      await expectResult({ ...payment, id: nextId('msg') }, 'ignored:already_credited');
      await expectResult(refundEvent(refundUpdated, paymentId, { item: 'topup' }), 'ignored:already_refunded');
    });

    it.each(['lost', 'prevented'])('a dispute %s first: the top-up is recorded already stopped', async (status) => {
      const { account, paymentId, payment } = await refundFirst();
      await expectResult(disputeEvent(paymentId, status), 'ok:disputed_before_credit');
      await expectResult(payment, 'ignored:refunded_before_credit');
      expect((await topupsOf(account.userId))[0]?.refunded_at).toBe(NOW);
      expect((await getUsage(db, await userRow(account.userId), NOW)).topup_remaining).toBe(0);
    });

    it('a partial refund first leaves the top-up usable; partial refunds first that add up to the whole do not', async () => {
      const partly = await refundFirst();
      await expectResult(refundEvent(refundUpdated, partly.paymentId, { item: 'topup', refundId: nextId('rf'), amount: 4, total: 8 }), 'ignored:partial_refund');
      await expectResult(partly.payment, 'ok');
      expect((await topupsOf(partly.account.userId))[0]?.refunded_at).toBeNull();
      expect((await getUsage(db, await userRow(partly.account.userId), NOW)).topup_remaining).toBe(TOPUP.images);

      const whole = await refundFirst();
      await expectResult(refundEvent(refundUpdated, whole.paymentId, { item: 'topup', refundId: nextId('rf'), amount: 4, total: 8 }), 'ignored:partial_refund');
      await expectResult(refundEvent(refundUpdated, whole.paymentId, { item: 'topup', refundId: nextId('rf'), amount: 4, total: 8 }), 'ok:refunded_before_credit');
      await expectResult(whole.payment, 'ignored:refunded_before_credit');
      expect((await topupsOf(whole.account.userId))[0]?.refunded_at).toBe(NOW);
    });

    it('a refund first that states no payment total is noted, and the payment decides: the whole is never usable, half is', async () => {
      const whole = await refundFirst();
      await expectResult(refundEvent(refundUpdated, whole.paymentId, { item: 'topup', amount: 8, total: null }), 'ok:refund_noted');
      await expectResult(whole.payment, 'ignored:refunded_before_credit');
      expect((await topupsOf(whole.account.userId))[0]?.refunded_at).toBe(NOW);
      expect((await getUsage(db, await userRow(whole.account.userId), NOW)).topup_remaining).toBe(0);

      const half = await refundFirst();
      await expectResult(refundEvent(refundUpdated, half.paymentId, { item: 'topup', amount: 4, total: null }), 'ok:refund_noted');
      await expectResult(half.payment, 'ok');
      expect((await getUsage(db, await userRow(half.account.userId), NOW)).topup_remaining).toBe(TOPUP.images);
    });

    it('refunds first are added up in their own currency: half of ¥1,200 is not the whole of an $8.00 payment, both halves are', async () => {
      /** A refund in yen of a payment presented to the buyer as ¥1,200 (the payment's total is $8.00, settled in usd). */
      const yen = (paymentId: string, amount: number, total: number | null): WhopFixture => {
        const event = refundEvent(refundUpdated, paymentId, { item: 'topup', refundId: nextId('rf'), amount, total });
        event.data.currency = 'jpy';
        (event.data.payment as Record<string, unknown>).currency = 'jpy';
        return event;
      };
      const presented = (payment: WhopFixture): WhopFixture => {
        Object.assign(payment.data, { currency: 'usd', presentment_total: { amount: '1200', currency: 'jpy', decimals: 0, display_decimals: 0 } });
        return payment;
      };
      const half = await refundFirst();
      await expectResult(yen(half.paymentId, 600, 1200), 'ignored:partial_refund');
      await expectResult(presented(half.payment), 'ok');
      expect((await getUsage(db, await userRow(half.account.userId), NOW)).topup_remaining).toBe(TOPUP.images);

      const both = await refundFirst();
      await expectResult(yen(both.paymentId, 600, null), 'ok:refund_noted');
      await expectResult(yen(both.paymentId, 600, null), 'ok:refund_noted');
      await expectResult(presented(both.payment), 'ignored:refunded_before_credit');
      expect((await getUsage(db, await userRow(both.account.userId), NOW)).topup_remaining).toBe(0);
    });

    it('a refund of a plan payment, or of an unknown plan, with no top-up row is still not a top-up, and is not retried', async () => {
      for (const item of ['starter', 'pro', undefined] as const) {
        const event = refundEvent(refundUpdated, nextId('pay'), item ? { item } : {});
        await expectResult(event, 'ignored:not_topup');
        expect(await audit(event.id)).toMatchObject({ processed_at: NOW, result: 'ignored:not_topup' });
      }
    });
  });
});

describe("the delivery's API version", () => {
  it('a delivery on the pinned version logs nothing; another version, or none, is applied all the same and logged once', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const expected = { status: 200, body: { ok: true, result: 'ignored:refund_pending' } };
    expect(await deliver(refundEvent(refundCreated, nextId('pay')))).toEqual(expected);
    expect(warn).not.toHaveBeenCalled();

    const others: Array<[string, WhopFixture]> = [];
    const older = refundEvent(refundCreated, nextId('pay'));
    older.api_version_date = '2026-07-20';
    others.push(['2026-07-20', older]);
    const unpinned = refundEvent(refundCreated, nextId('pay'));
    unpinned.api_version_date = null;
    others.push(['none', unpinned]);
    const absent = refundEvent(refundCreated, nextId('pay'));
    delete absent.api_version_date;
    others.push(['none', absent]);
    // The envelope of a webhook without a pin: company_id, no api_version_date.
    others.push(['none', refundEvent(refundCreatedUnpinned, nextId('pay'))]);
    for (const [seen, event] of others) {
      warn.mockClear();
      expect(await deliver(event), seen).toEqual(expected);
      expect(warn, seen).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0]?.[0])).toBe(
        `whop webhook ${event.id} (refund.created): api_version_date ${seen}, expected 2026-11-25; set the webhook's API version to 2026-11-25 in the Whop dashboard (scripts/setup-whop.md section 3)`,
      );
    }
    // A duplicate is answered before anything is read, so it is not logged again.
    warn.mockClear();
    expect(await deliver(others[0]![1])).toEqual({ status: 200, body: { ok: true, duplicate: true } });
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('the fixtures: what a webhook pinned to 2026-11-25 delivers', () => {
  // Required fields of the 2026-11-25 OpenAPI spec (info.x-api-version-date "2026-11-25"), webhooks.<event>.
  const PAYMENT_REQUIRED = ['account_id', 'amount_after_fees', 'amount_charged', 'auto_capture_at', 'auto_refunded', 'billing_address', 'billing_reason', 'capture_expires_at', 'checkout_configuration_id', 'checkout_origin', 'checkout_surface', 'client_secret', 'created_at', 'currency', 'customer_email', 'customer_phone', 'decline_code', 'dispute_alerted_at', 'dispute_created_at', 'failure_message', 'financing_installments_count', 'holds', 'id', 'ip_address', 'last_payment_attempt_at', 'line_items', 'member_id', 'membership_id', 'metadata', 'missing_tracking', 'needs_tracking', 'next_payment_attempt_at', 'paid_at', 'payment_instrument', 'payment_method_id', 'payment_method_type', 'payment_rule_matches', 'payments_failed', 'presentment_refunded_amount', 'presentment_tax_amount', 'presentment_total', 'product_id', 'promo_code_id', 'quote_id', 'recovery_url', 'refundable', 'refunded_amount', 'refunded_at', 'resolution_center_ineligible_reason', 'response_due_at', 'retryable', 'risk_score', 'risk_signals', 'settlement_time_at', 'shipment_id', 'shipping_address', 'statement_descriptor', 'status', 'substatus', 'subtotal', 'surcharge', 'tax_amount', 'tax_behavior', 'tax_refunded_amount', 'three_ds_verified', 'total', 'updated_at', 'usd_total', 'user', 'user_agent', 'variant_id', 'verification_checks', 'voidable', 'wuid'];
  const MEMBERSHIP_REQUIRED = ['account', 'affiliate', 'billing_period_days', 'cancel_at_period_end', 'cancel_option', 'canceled_at', 'cancellation_reason', 'collection_method', 'created_at', 'current_period_end', 'current_period_start', 'expires_at', 'external_accounts', 'feedback_option', 'id', 'initial_price', 'license_key', 'manage_url', 'member', 'member_id', 'metadata', 'most_recent_action', 'most_recent_action_at', 'phone_number', 'product', 'product_id', 'promo_code_id', 'renewal_price', 'split_pay_current_payments', 'split_pay_required_payments', 'status', 'updated_at', 'user_id', 'variant_id'];
  const REFUND_REQUIRED = ['amount', 'created_at', 'currency', 'id', 'metadata', 'payment', 'provider', 'provider_created_at', 'reference_status', 'reference_type', 'reference_value', 'status'];
  const REFUND_PAYMENT_REQUIRED = ['billing_reason', 'card_brand', 'card_last4', 'created_at', 'currency', 'dispute_alerted_at', 'id', 'member', 'membership', 'metadata', 'paid_at', 'payment_method_type', 'plan', 'product', 'subtotal', 'tax_amount', 'tax_behavior', 'tax_refunded_amount', 'total', 'usd_total', 'user'];
  const DISPUTE_REQUIRED = ['acceptable', 'account_id', 'amount', 'buyer', 'created_at', 'currency', 'evidence', 'evidence_due_at', 'evidence_editable', 'evidence_locked_reason', 'evidence_submitted_at', 'fee', 'fee_charged', 'id', 'inquiry', 'issuer_comments', 'line_items', 'payment', 'product_id', 'reason', 'reason_code', 'status', 'submission_failure_reason', 'updated_at', 'variant_id'];
  const CURRENT: Record<string, [WhopFixture, readonly string[]]> = {
    'payment.succeeded': [paymentSucceeded as WhopFixture, PAYMENT_REQUIRED],
    'payment.failed': [paymentFailed as WhopFixture, PAYMENT_REQUIRED],
    'membership.activated': [membershipActivated as WhopFixture, MEMBERSHIP_REQUIRED],
    'membership.updated': [membershipUpdated as WhopFixture, MEMBERSHIP_REQUIRED],
    'refund.created': [refundCreated as WhopFixture, REFUND_REQUIRED],
    'refund.updated': [refundUpdated as WhopFixture, REFUND_REQUIRED],
    'dispute.created': [disputeCreated as WhopFixture, DISPUTE_REQUIRED],
    'dispute.updated': [disputeUpdated as WhopFixture, DISPUTE_REQUIRED],
  };

  it('each of the eight events has one, in the 2026-11-25 envelope, with every field its object requires', () => {
    expect(Object.keys(CURRENT)).toEqual([...WHOP_RECOMMENDED_EVENTS]);
    for (const [type, [fixture, required]] of Object.entries(CURRENT)) {
      expect(fixture.type, type).toBe(type);
      expect(fixture.api_version, type).toBe('v1');
      expect(fixture.api_version_date, type).toBe('2026-11-25');
      expect(fixture.api_version_date, type).toBe(WHOP_API_VERSION_DATE);
      expect(typeof fixture.account_id, type).toBe('string');
      expect('company_id' in fixture, type).toBe(false);
      expect(required.filter((key) => !(key in fixture.data)), type).toEqual([]);
    }
  });

  it('payments name the buyer as a user summary plus customer_email; a top-up names no membership', () => {
    for (const fixture of [paymentSucceeded, paymentFailed] as WhopFixture[]) {
      const user = fixture.data.user as Record<string, unknown>;
      expect(Object.keys(user).sort()).toEqual(['badges', 'id', 'name', 'profile_picture', 'username']);
      expect(typeof (user.profile_picture as { url: unknown }).url).toBe('string');
      expect('user_id' in fixture.data).toBe(false);
      expect(fixture.data.customer_email).toBe('buyer@example.com');
    }
    expect(paymentSucceeded.data).toMatchObject({ billing_reason: 'one_time', membership_id: null, checkout_configuration_id: 'ch_xxxxxxxxxxxxxx', paid_at: '2026-01-01T12:00:00.000Z' });
    // 2026-11-17-2: paid_at is null unless the payment is paid.
    expect(paymentFailed.data).toMatchObject({ status: 'open', substatus: 'failed', paid_at: null });
  });

  it('memberships name the buyer only by user_id: no email, no user object, and no status `canceling`', () => {
    for (const fixture of [membershipActivated, membershipUpdated] as WhopFixture[]) {
      expect(Object.keys(fixture.data).filter((key) => /email|^user$/.test(key))).toEqual([]);
      expect(fixture.data.user_id).toBe('user_xxxxxxxxxxxxxx');
      expect(fixture.data.status).toBe('active');
    }
  });

  it('refunds are the legacy refund object inside the 2026-11-25 envelope: numeric amounts, a nested payment', () => {
    for (const fixture of [refundCreated, refundUpdated] as WhopFixture[]) {
      const payment = fixture.data.payment as Record<string, unknown>;
      expect(REFUND_PAYMENT_REQUIRED.filter((key) => !(key in payment))).toEqual([]);
      expect([typeof fixture.data.amount, typeof payment.total]).toEqual(['number', 'number']);
      expect(payment.plan).toMatchObject({ id: 'plan_xxxxxxxxxxxxxx' });
    }
    expect([refundCreated.data.status, refundUpdated.data.status]).toEqual(['pending', 'succeeded']);
  });

  it('the older fixtures say which version they are, and stay as fallback cases', () => {
    for (const fixture of [paymentSucceeded1113, paymentFailed1113, disputeUpdated1113] as WhopFixture[]) {
      expect(fixture.api_version_date).toBe('2026-11-13-1');
      expect(typeof fixture.account_id).toBe('string');
    }
    for (const fixture of [paymentSucceededLegacy, membershipUpdatedLegacy, refundCreatedUnpinned, refundUpdatedUnpinned] as WhopFixture[]) {
      expect('api_version_date' in fixture).toBe(false);
      expect(typeof fixture.company_id).toBe('string');
    }
  });
});

describe('older shapes still read (an earlier pin, an unpinned envelope): the main paths', () => {
  const SHAPES = [
    { name: '2026-11-13-1 payments and dispute, unpinned refunds', paymentSucceeded: paymentSucceeded1113, paymentFailed: paymentFailed1113, refundCreated: refundCreatedUnpinned, refundUpdated: refundUpdatedUnpinned, dispute: disputeUpdated1113 },
    { name: '2026-11-25 (the same paths on the pinned shape)', paymentSucceeded, paymentFailed, refundCreated, refundUpdated, dispute: disputeUpdated },
  ];

  describe.each(SHAPES)('$name', (shape) => {
    it('a top-up through our checkout credits the account and stores the Whop user; a partial refund leaves it, the whole stops it', async () => {
      const account = await makeAccount();
      const paymentId = nextId('pay');
      await expectResult(paymentEvent(shape.paymentSucceeded, account, { paymentId, metadata: await metadataFor(account, 'topup') }), 'ok');
      expect(await userRow(account.userId)).toMatchObject({ plan: 'free', paddle_customer_id: account.whopUserId });
      expect((await getUsage(db, await userRow(account.userId), NOW)).topup_remaining).toBe(TOPUP.images);
      await expectResult(refundEvent(shape.refundCreated, paymentId), 'ignored:refund_pending');
      await expectResult(refundEvent(shape.refundUpdated, paymentId, { refundId: nextId('rf'), amount: 4, total: 8 }), 'ignored:partial_refund');
      await expectResult(refundEvent(shape.refundUpdated, paymentId, { refundId: nextId('rf'), amount: 4, total: 8 }), 'ok');
      expect((await getUsage(db, await userRow(account.userId), NOW)).topup_remaining).toBe(0);
    });

    it('a full refund or a lost dispute before the payment: the top-up is recorded stopped', async () => {
      for (const first of ['refund', 'dispute'] as const) {
        const account = await makeAccount();
        const paymentId = nextId('pay');
        if (first === 'refund') await expectResult(refundEvent(shape.refundUpdated, paymentId, { item: 'topup' }), 'ok:refunded_before_credit');
        else await expectResult(disputeEvent(paymentId, 'lost', 'dispute.updated', 'topup', shape.dispute), 'ok:disputed_before_credit');
        await expectResult(paymentEvent(shape.paymentSucceeded, account, { paymentId, metadata: await metadataFor(account, 'topup') }), 'ignored:refunded_before_credit');
        expect((await getUsage(db, await userRow(account.userId), NOW)).topup_remaining).toBe(0);
      }
    });

    it('a lost dispute stops a credited top-up', async () => {
      const account = await makeAccount();
      const paymentId = nextId('pay');
      await expectResult(paymentEvent(shape.paymentSucceeded, account, { paymentId, metadata: await metadataFor(account, 'topup') }), 'ok');
      await expectResult(disputeEvent(paymentId, 'lost', 'dispute.updated', 'topup', shape.dispute), 'ok');
      expect((await topupsOf(account.userId))[0]?.refunded_at).toBe(NOW);
    });

    it("a plan's first payment through our checkout closes its link; a failed renewal is noted; the plan comes from the membership", async () => {
      const account = await makeAccount();
      const calls = mockWhopApi(() => Response.json({ id: 'ch_xxxxxxxxxxxxxx', deleted: true }));
      const first = paymentEvent(shape.paymentSucceeded, account, { item: 'starter', metadata: await metadataFor(account, 'starter') });
      Object.assign(first.data, { billing_reason: 'subscription_create', checkout_configuration_id: 'ch_xxxxxxxxxxxxxx', membership_id: account.membershipId });
      await expectResult(first, 'ok:subscription_payment');
      expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual(['DELETE https://api.whop.com/api/v1/checkout_configurations/ch_xxxxxxxxxxxxxx']);
      await expectResult(membershipEvent(membershipActivated, account, { metadata: await metadataFor(account, 'starter') }), 'ok');
      const failed = paymentEvent(shape.paymentFailed, account, { item: 'starter', whopUserId: nextId('user') });
      failed.data.membership_id = account.membershipId;
      await expectResult(failed, 'ok:payment_failed');
      await expectResult(membershipEvent(membershipUpdated, account, { status: 'canceled', at: NOW + MINUTE }), 'ok');
      expect(await userRow(account.userId)).toMatchObject({ plan: 'free', paddle_subscription_id: account.membershipId, subscription_status: 'canceled' });
      expect(calls).toHaveLength(1);
    });

    it('an event of another business is ignored', async () => {
      const account = await makeAccount();
      const payment = paymentEvent(shape.paymentSucceeded, account, { metadata: await metadataFor(account, 'topup') });
      payment.account_id = 'biz_someOtherBusiness';
      await expectResult(payment, 'ignored:other_account');
      const refund = refundEvent(shape.refundUpdated, nextId('pay'), { item: 'topup' });
      if ('account_id' in refund) refund.account_id = 'biz_someOtherBusiness';
      else refund.company_id = 'biz_someOtherBusiness';
      await expectResult(refund, 'ignored:other_account');
      expect(await topupsOf(account.userId)).toEqual([]);
    });
  });
});

describe('every event', () => {
  it('an unhandled type is acknowledged with 200', async () => {
    for (const type of ['payment.pending', 'membership.trial_ending_soon', 'dispute_alert.created', 'something.new']) {
      await expectResult(paymentEvent(paymentSucceeded, await makeAccount(), { type }), 'ignored:unhandled');
    }
  });

  it('an event of another Whop business is ignored, in either envelope shape', async () => {
    const account = await makeAccount();
    const dated = paymentEvent(paymentSucceeded, account, { metadata: await metadataFor(account, 'topup') });
    dated.account_id = 'biz_someOtherBusiness';
    await expectResult(dated, 'ignored:other_account');
    const legacy = paymentEvent(paymentSucceededLegacy, account, { metadata: await metadataFor(account, 'topup') });
    legacy.company_id = 'biz_someOtherBusiness';
    await expectResult(legacy, 'ignored:other_account');
    // A refund (RefundLegacy data in the 2026-11-25 envelope, which names the business as account_id) too.
    const refund = refundEvent(refundUpdated, nextId('pay'), { item: 'topup' });
    expect(refund).toHaveProperty('account_id');
    refund.account_id = 'biz_someOtherBusiness';
    await expectResult(refund, 'ignored:other_account');
    expect(await topupsOf(account.userId)).toEqual([]);
    // Without WHOP_COMPANY_ID nothing is compared (a new delivery: the first one was recorded as ignored).
    await expectResult({ ...dated, id: nextId('msg') }, 'ok', { ...WHOP, WHOP_COMPANY_ID: '' });
  });

  it('handles exactly the documented types and recommends the eight to subscribe to', async () => {
    expect(WHOP_HANDLED_EVENT_TYPES).toEqual([
      'payment.succeeded',
      'payment.failed',
      'membership.activated',
      'membership.updated',
      'membership.deactivated',
      'membership.cancel_at_period_end_changed',
      'refund.created',
      'refund.updated',
      'dispute.created',
      'dispute.updated',
    ]);
    expect(WHOP_RECOMMENDED_EVENTS).toEqual([
      'payment.succeeded',
      'payment.failed',
      'membership.activated',
      'membership.updated',
      'refund.created',
      'refund.updated',
      'dispute.created',
      'dispute.updated',
    ]);
    for (const type of WHOP_HANDLED_EVENT_TYPES) {
      const outcome = await applyWhopEvent(WHOP, db, { id: 'msg_direct', type, timestamp: iso(NOW), accountIds: [], apiVersionDate: WHOP_API_VERSION_DATE, data: {} }, NOW);
      expect(outcome.result, type).not.toBe('ignored:unhandled');
    }
  });
});

describe('checkout metadata', () => {
  it('signs ltc_user_id, ltc_item, the plan id and ltc_replaces; ltc_email is informational', async () => {
    const account = await makeAccount();
    const metadata = await metadataFor(account, 'pro', 'mem_old');
    expect(metadata).toEqual({ ltc_user_id: account.userId, ltc_email: account.email, ltc_item: 'pro', ltc_replaces: 'mem_old', ltc_sig: expect.stringMatching(/^[0-9a-f]{64}$/) });
    expect(await verifiedCheckoutMetadata(WHOP, metadata, PLAN.pro)).toEqual({ userId: account.userId, item: 'pro', replaces: 'mem_old' });
    expect(await verifiedCheckoutMetadata(WHOP, { ...metadata, ltc_email: 'someone@else.example' }, PLAN.pro)).not.toBeNull();
    expect(await verifiedCheckoutMetadata(WHOP, await metadataFor(account, 'topup'), PLAN.topup)).toEqual({ userId: account.userId, item: 'topup', replaces: null });

    // Bound to the configured plan of the item: another variant, or a changed plan id, breaks it.
    expect(await verifiedCheckoutMetadata(WHOP, metadata, PLAN.starter)).toBeNull();
    expect(await verifiedCheckoutMetadata({ ...WHOP, WHOP_PLAN_PRO: 'plan_rotated' }, metadata, 'plan_rotated')).toBeNull();
    for (const broken of [null, [], 'ltc', { ...metadata, ltc_user_id: 7 }, { ...metadata, ltc_item: 'enterprise' }, { ...metadata, ltc_sig: undefined }]) {
      expect(await verifiedCheckoutMetadata(WHOP, broken, PLAN.pro)).toBeNull();
    }
    // Should Whop drop the empty ltc_replaces of a plain purchase on its way (or null it), it still verifies
    // as replacing nothing; metadata signed with a membership to replace cannot lose it that way.
    const plain = await metadataFor(account, 'starter');
    const { ltc_replaces: _dropped, ...withoutReplaces } = plain;
    expect(_dropped).toBe('');
    for (const delivered of [withoutReplaces, { ...plain, ltc_replaces: null }]) {
      expect(await verifiedCheckoutMetadata(WHOP, delivered, PLAN.starter)).toEqual({ userId: account.userId, item: 'starter', replaces: null });
    }
    const { ltc_replaces: _named, ...upgradeWithout } = metadata;
    expect(_named).toBe('mem_old');
    for (const stripped of [upgradeWithout, { ...metadata, ltc_replaces: null }, { ...metadata, ltc_replaces: '' }]) {
      expect(await verifiedCheckoutMetadata(WHOP, stripped, PLAN.pro)).toBeNull();
    }

    // The key is derived from SIGNING_MASTER_SECRET; without it nothing verifies or is signed.
    expect(await verifiedCheckoutMetadata({ ...WHOP, SIGNING_MASTER_SECRET: '' }, metadata, PLAN.pro)).toBeNull();
    const unsigned = await signWhopCheckoutMetadata({ ...WHOP, WHOP_PLAN_TOPUP: '' }, { userId: account.userId, email: account.email, item: 'topup' }).catch((error: unknown) => error);
    expect(unsigned).toBeInstanceOf(ApiError);
    expect((unsigned as ApiError).code).toBe('not_configured');
  });
});

describe('configuration', () => {
  it('whopCheckoutConfig is open only for BILLING_PROVIDER "whop" with checkout on, the API key, the webhook secret and all three plans', () => {
    expect(whopCheckoutConfig(WHOP)).toEqual({ environment: 'production', companyId: COMPANY, plans: PLAN });
    expect(JSON.stringify(whopCheckoutConfig(WHOP))).not.toContain(API_KEY);
    expect(whopCheckoutConfig({ ...WHOP, WHOP_ENVIRONMENT: 'sandbox', WHOP_COMPANY_ID: '' })).toEqual({ environment: 'sandbox', companyId: null, plans: PLAN });
    for (const closed of [
      { BILLING_PROVIDER: 'paddle' },
      { BILLING_PROVIDER: undefined },
      { BILLING_PROVIDER: 'Whop' },
      { CHECKOUT_ENABLED: 'false' },
      { WHOP_API_KEY: '' },
      // Without the webhook secret the webhook answers 503: a purchase would be charged and never granted.
      { WHOP_WEBHOOK_SECRET: '' },
      { WHOP_WEBHOOK_SECRET: undefined },
      { WHOP_WEBHOOK_SECRET: ' , ' },
      { WHOP_PLAN_STARTER: '' },
      { WHOP_PLAN_PRO: ' ' },
      { WHOP_PLAN_TOPUP: undefined },
    ]) {
      expect(whopCheckoutConfig({ ...WHOP, ...closed }), JSON.stringify(closed)).toBeNull();
    }
    // A second secret while rotating keeps it open.
    expect(whopCheckoutConfig({ ...WHOP, WHOP_WEBHOOK_SECRET: ` , ${WHOP.WHOP_WEBHOOK_SECRET}` })).not.toBeNull();
  });

  it('checkoutOpen follows the selected provider; Paddle opens no overlay on a Whop deployment', () => {
    expect(billingProvider(WHOP)).toBe('whop');
    expect(billingProvider(env)).toBe('paddle');
    expect(checkoutOpen(WHOP)).toBe(true);
    expect(paddleClientConfig(WHOP)).toBeNull();
    expect(checkoutOpen({ ...WHOP, WHOP_API_KEY: '' })).toBe(false);
    expect(checkoutOpen({ ...WHOP, WHOP_WEBHOOK_SECRET: '' })).toBe(false);
    expect(checkoutOpen({ ...WHOP, WHOP_WEBHOOK_SECRET: undefined })).toBe(false);
    // The pool's own env sells through Paddle exactly as before.
    expect(checkoutOpen(env)).toBe(true);
    expect(paddleClientConfig(env)).not.toBeNull();
    expect(checkoutOpen({ ...env, BILLING_PROVIDER: undefined })).toBe(true);
  });

  it('tells providers apart by the stored id prefix', () => {
    expect(['mem_1', 'user_1', 'pay_1', 'sub_1', 'ctm_1', 'txn_1', 'pri_1', '', null, undefined].map(billingProviderOf)).toEqual([
      'whop',
      'whop',
      'whop',
      'paddle',
      'paddle',
      'paddle',
      null,
      null,
      null,
      null,
    ]);
  });

  it('points at the Whop environment WHOP_ENVIRONMENT names (anything but "sandbox" is production)', () => {
    expect([whopApiBase(WHOP), whopCheckoutOrigin(WHOP), whopOrdersUrl(WHOP)]).toEqual([
      'https://api.whop.com/api/v1',
      'https://whop.com',
      'https://whop.com/@me/settings/orders/',
    ]);
    const sandbox = { WHOP_ENVIRONMENT: 'sandbox' };
    expect([whopApiBase(sandbox), whopCheckoutOrigin(sandbox), whopOrdersUrl(sandbox)]).toEqual([
      'https://sandbox-api.whop.com/api/v1',
      'https://sandbox.whop.com',
      'https://sandbox.whop.com/@me/settings/orders/',
    ]);
    expect(whopApiBase({ WHOP_ENVIRONMENT: 'staging' })).toBe('https://api.whop.com/api/v1');
  });

  it('accepts a checkout link only on the Whop host of the environment, and prefills the email', () => {
    expect(whopCheckoutUrl(WHOP, 'https://whop.com/checkout/ch_xxxxxxxxxxxxxx/', 'a+b@example.com')).toBe('https://whop.com/checkout/ch_xxxxxxxxxxxxxx/?email=a%2Bb%40example.com');
    expect(whopCheckoutUrl(WHOP, '/checkout/ch_1/?x=1', 'a@example.com')).toBe('https://whop.com/checkout/ch_1/?x=1&email=a%40example.com');
    expect(whopCheckoutUrl({ WHOP_ENVIRONMENT: 'sandbox' }, 'https://sandbox.whop.com/checkout/ch_1/', 'a@example.com')).toBe('https://sandbox.whop.com/checkout/ch_1/?email=a%40example.com');
    for (const bad of [null, '', 'http://whop.com/checkout/ch_1/', 'https://sandbox.whop.com/checkout/ch_1/', 'https://whop.com.evil.example/', '//evil.example/x', 'https://whop.com:8443/x', 'https://u:p@whop.com/x', 'javascript:alert(1)']) {
      expect(whopCheckoutUrl(WHOP, bad, 'a@example.com'), String(bad)).toBeNull();
    }
  });

  it('reads periods (ISO or Unix seconds) and money (number, string or Money object)', () => {
    expect(readWhopPeriodTime('2026-01-01T12:00:00.000Z')).toBe(Date.UTC(2026, 0, 1, 12));
    expect(readWhopPeriodTime('1767268800')).toBe(Date.UTC(2026, 0, 1, 12));
    expect(readWhopPeriodTime(1767268800)).toBe(Date.UTC(2026, 0, 1, 12));
    for (const bad of [null, undefined, '', 'soon', 0, -5, Number.NaN, {}]) expect(readWhopPeriodTime(bad)).toBeNull();
    expect([8, '8.00', { amount: '8.00', currency: 'usd', decimals: 2 }, { amount: 7.5 }, 'eight', null, {}, Number.POSITIVE_INFINITY].map(readWhopMoney)).toEqual([8, 8, 8, 7.5, null, null, null, null]);
  });
});

describe('REST client', () => {
  async function rejection(promise: Promise<unknown>): Promise<ApiError> {
    const error = await promise.then(
      () => null,
      (reason: unknown) => reason,
    );
    if (!(error instanceof ApiError)) throw new Error(`expected an ApiError, got ${String(error)}`);
    return error;
  }

  it("pins every call to the dated version the webhook is registered on, 2026-11-25", () => {
    expect(WHOP_API_VERSION_DATE).toBe('2026-11-25');
  });

  it('createWhopCheckoutConfiguration posts the plan, our metadata and the return page, with the key and the API version', async () => {
    const account = await makeAccount();
    const metadata = await metadataFor(account, 'starter');
    const calls = mockWhopApi(() => Response.json({ id: 'ch_xxxxxxxxxxxxxx', purchase_url: 'https://whop.com/checkout/ch_xxxxxxxxxxxxxx/', metadata: null, mode: 'payment' }));
    const redirectUrl = 'https://linktocard.test/dashboard?checkout=whop&item=starter';
    expect(await createWhopCheckoutConfiguration(WHOP, { variantId: PLAN.starter, metadata, redirectUrl })).toEqual({
      id: 'ch_xxxxxxxxxxxxxx',
      purchaseUrl: 'https://whop.com/checkout/ch_xxxxxxxxxxxxxx/',
    });
    expect(calls[0]).toMatchObject({
      url: 'https://api.whop.com/api/v1/checkout_configurations',
      method: 'POST',
      body: { account_id: COMPANY, variant_id: PLAN.starter, mode: 'payment', metadata, redirect_url: redirectUrl },
      hasSignal: true,
    });
    expect(calls[0]?.headers.get('authorization')).toBe(`Bearer ${API_KEY}`);
    expect(calls[0]?.headers.get('api-version-date')).toBe(WHOP_API_VERSION_DATE);
    expect(calls[0]?.headers.get('content-type')).toBe('application/json');

    // Without WHOP_COMPANY_ID account_id is left out; the sandbox has its own API.
    await createWhopCheckoutConfiguration({ ...WHOP, WHOP_COMPANY_ID: '', WHOP_ENVIRONMENT: 'sandbox' }, { variantId: PLAN.starter, metadata, redirectUrl });
    expect(calls[1]?.url).toBe('https://sandbox-api.whop.com/api/v1/checkout_configurations');
    expect(calls[1]?.body).not.toHaveProperty('account_id');
  });

  it('retrieveWhopMembership reads the membership and keeps manage_url only when it is a Whop page', async () => {
    const calls = mockWhopApi(() => membershipResponse('mem_1', { manage_url: 'https://whop.com/billing/manage/mber_1/' }));
    expect(await retrieveWhopMembership(WHOP, 'mem_1')).toEqual({
      id: 'mem_1',
      status: 'active',
      variantId: PLAN.starter,
      cancelAtPeriodEnd: true,
      manageUrl: 'https://whop.com/billing/manage/mber_1/',
    });
    expect(calls[0]).toMatchObject({ url: 'https://api.whop.com/api/v1/memberships/mem_1', method: 'GET', body: undefined });
    expect(calls[0]?.headers.get('api-version-date')).toBe('2026-11-25');

    vi.restoreAllMocks();
    mockWhopApi(() => membershipResponse('mem_1', { manage_url: 'https://evil.example/manage' }));
    expect((await retrieveWhopMembership(WHOP, 'mem_1')).manageUrl).toBeNull();
  });

  it('cancelWhopMembershipAtPeriodEnd always sends cancel_at_period_end: true', async () => {
    const calls = mockWhopApi(() => membershipResponse('mem_2'));
    await expect(cancelWhopMembershipAtPeriodEnd(WHOP, 'mem_2', 2500)).resolves.toBeUndefined();
    expect(calls[0]).toMatchObject({ url: 'https://api.whop.com/api/v1/memberships/mem_2/cancel', method: 'POST', body: { cancel_at_period_end: true } });
  });

  it('a Whop error, a timeout and an unexpected body are internal errors that never carry the key', async () => {
    for (const status of [401, 403, 422, 500]) {
      vi.restoreAllMocks();
      mockWhopApi(() => Response.json({ error: { type: 'unauthorized', message: `bad key ${API_KEY}` } }, { status }));
      const error = await rejection(createWhopCheckoutConfiguration(WHOP, { variantId: PLAN.pro, metadata: await metadataFor(await makeAccount(), 'pro'), redirectUrl: 'https://x.test/' }));
      expect(error.code).toBe('internal_error');
      expect(error.message).toBe('The billing provider could not start the checkout. Try again in a moment.');
      expect(error.details).toEqual({ whop_status: status });
      expect(JSON.stringify({ message: error.message, details: error.details })).not.toContain(API_KEY);
    }

    vi.restoreAllMocks();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      throw new DOMException('The operation timed out.', 'TimeoutError');
    });
    expect((await rejection(retrieveWhopMembership(WHOP, 'mem_1'))).details).toEqual({ whop_status: null, reason: 'unreachable' });

    vi.restoreAllMocks();
    mockWhopApi(() => new Response('<html>bad gateway</html>', { status: 200 }));
    expect((await rejection(retrieveWhopMembership(WHOP, 'mem_1'))).details).toEqual({ whop_status: 200, reason: 'unexpected_response' });

    vi.restoreAllMocks();
    mockWhopApi(() => Response.json({ purchase_url: 'https://whop.com/checkout/x/' }));
    const noId = await rejection(createWhopCheckoutConfiguration(WHOP, { variantId: PLAN.pro, metadata: await metadataFor(await makeAccount(), 'pro'), redirectUrl: 'https://x.test/' }));
    expect(noId.details).toEqual({ whop_status: 200, reason: 'unexpected_response' });
  });

  it('is not_configured without an API key, and never calls Whop then', async () => {
    const calls = mockWhopApi(() => membershipResponse('mem_1'));
    expect((await rejection(retrieveWhopMembership({ ...WHOP, WHOP_API_KEY: '' }, 'mem_1'))).code).toBe('not_configured');
    expect((await rejection(cancelWhopMembershipAtPeriodEnd({ ...WHOP, WHOP_API_KEY: undefined }, 'mem_1', 2500))).status).toBe(503);
    expect(calls).toEqual([]);
  });
});
