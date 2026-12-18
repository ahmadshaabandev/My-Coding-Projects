// The dashboard's billing endpoints on a deployment that sells through Whop, through the real
// app: POST /api/billing/checkout, GET /api/config, GET /api/me, POST /api/billing/portal and
// POST /api/billing/change-plan. Whop's API is mocked at fetch(): every call is recorded with its
// URL, method, headers and JSON body, and a call to any other host fails the test. WHOP below is
// the pool's env plus the Whop values, the way tests/whop-webhook.test.ts passes its bindings; the
// pool's own env sells through Paddle, and the Paddle side is pinned in tests/dashboard-api.test.ts.
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlanId } from '../src/billing/plans';
import {
  WHOP_API_VERSION_DATE,
  WHOP_CHECKOUT_FAILED,
  WHOP_CHECKOUT_TIMEOUT_MS,
  WHOP_MEMBERSHIP_TIMEOUT_MS,
  verifiedCheckoutMetadata,
  type WhopCheckoutMetadata,
  type WhopItem,
} from '../src/billing/whop';
import { DAY_MS, RATE_LIMITS } from '../src/config';
import { run } from '../src/db/client';
import type { Env, RateLimitBinding, UserRow } from '../src/types';
import { ORIGIN, call, createUser, dashboard, errorOf, requestUrl, sessionCookieFor, userRow, whopHeaders } from './app-helpers';
import membershipActivated from './fixtures/whop/membership.activated.2026-11-25.json';

const NOW = Date.UTC(2026, 10, 22, 12);
/** Obviously fake: the real values are Cloudflare secrets the owner sets. */
const API_KEY = 'whop_apikey_test_not_a_real_key';
const WEBHOOK_SECRET = `ws_${'0'.repeat(64)}`;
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
  WHOP_WEBHOOK_SECRET: WEBHOOK_SECRET,
};
const SANDBOX: Env = { ...WHOP, WHOP_ENVIRONMENT: 'sandbox', WHOP_COMPANY_ID: '' };
const ORDERS = 'https://whop.com/@me/settings/orders/';
const PURCHASE_URL = 'https://whop.com/checkout/ch_xxxxxxxxxxxxxx/';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const json = async <T>(response: Response): Promise<T> => (await response.json()) as T;

/** Ends the current fetch mock only: other spies (on console, say) keep recording. */
function restoreFetch(): void {
  (globalThis.fetch as unknown as { mockRestore?: () => void }).mockRestore?.();
}

/* ------------------------------------------------------------------ */
/* Accounts and the mocked Whop API                                    */
/* ------------------------------------------------------------------ */

interface Account {
  user: UserRow;
  cookie: string;
}

async function signedIn(plan: PlanId = 'free'): Promise<Account> {
  const user = await createUser(plan);
  return { user, cookie: await sessionCookieFor(user.id) };
}

interface Mirrored {
  subscriptionId?: string | null;
  customerId?: string | null;
  status?: string | null;
  priceId?: string | null;
  periodEnd?: number | null;
  cancelAt?: number | null;
}

/** The billing columns as the webhooks leave them (subscription_event_at a day back). */
async function mirror(account: Account, fields: Mirrored): Promise<UserRow> {
  await run(
    env.DB,
    `UPDATE users SET paddle_subscription_id = ?1, paddle_customer_id = ?2, subscription_status = ?3, subscription_price_id = ?4,
       period_start = ?5, period_end = ?6, cancel_at = ?7, subscription_event_at = ?8 WHERE id = ?9`,
    fields.subscriptionId ?? null,
    fields.customerId ?? null,
    fields.status ?? null,
    fields.priceId ?? null,
    fields.periodEnd === undefined || fields.periodEnd === null ? null : NOW - 10 * DAY_MS,
    fields.periodEnd ?? null,
    fields.cancelAt ?? null,
    NOW - DAY_MS,
    account.user.id,
  );
  return userRow(account.user.id);
}

/** A Whop member on `plan`, its membership in force for another 20 days unless `fields` says otherwise. */
async function whopMember(plan: 'starter' | 'pro', fields: Mirrored = {}): Promise<Account & { membershipId: string; whopUserId: string }> {
  const account = await signedIn(plan);
  const membershipId = `mem_${account.user.id}`;
  const whopUserId = `user_${account.user.id}`;
  await mirror(account, { subscriptionId: membershipId, customerId: whopUserId, status: 'active', priceId: PLAN[plan], periodEnd: NOW + 20 * DAY_MS, ...fields });
  return { ...account, membershipId, whopUserId };
}

interface ApiCall {
  url: string;
  method: string | undefined;
  headers: Headers;
  body: unknown;
  hasSignal: boolean;
}

/**
 * Records every outbound call and answers it with `respond`. Whop's API is expected;
 * Paddle's is allowed only when a test passes `paddle` (the unchanged Paddle portal).
 */
function mockApis(respond: (url: URL, init: RequestInit | undefined) => Response | Promise<Response>, options: { paddle?: boolean } = {}): ApiCall[] {
  const calls: ApiCall[] = [];
  const hosts = ['api.whop.com', 'sandbox-api.whop.com', ...(options.paddle ? ['sandbox-api.paddle.com'] : [])];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = requestUrl(input);
    if (!hosts.includes(url.host)) throw new Error(`unexpected fetch ${url.href}`);
    calls.push({
      url: url.href,
      method: init?.method,
      headers: new Headers(init?.headers),
      body: init?.body === undefined || init.body === null ? undefined : JSON.parse(String(init.body)),
      hasSignal: init?.signal instanceof AbortSignal,
    });
    return respond(url, init);
  });
  return calls;
}

/** Whop's answer to POST /checkout_configurations: the request echoed, with a purchase_url. */
function configurationAnswer(purchaseUrl: unknown = PURCHASE_URL): (url: URL, init: RequestInit | undefined) => Response {
  return (_url, init) => {
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    return Response.json({ id: 'ch_xxxxxxxxxxxxxx', purchase_url: purchaseUrl, metadata: null, mode: body.mode, redirect_url: body.redirect_url });
  };
}

const membershipAnswer = (id: string, extra: Record<string, unknown> = {}): Response =>
  Response.json({ id, status: 'active', cancel_at_period_end: false, variant_id: PLAN.starter, manage_url: null, ...extra });

const checkout = (account: Account, body: unknown, bindings: Env = WHOP): Promise<Response> =>
  dashboard(account.cookie, 'POST', '/api/billing/checkout', body, bindings);

/** The checkout link the endpoint answers: purchase_url with the account's email prefilled. */
const withEmail = (purchaseUrl: string, email: string): string => `${purchaseUrl}${purchaseUrl.includes('?') ? '&' : '?'}${new URLSearchParams({ email })}`;

/** Asserts a request went out exactly the way the checkout must send it, and returns its metadata. */
function expectConfigurationCall(call: ApiCall | undefined, item: WhopItem, bindings: Env = WHOP): WhopCheckoutMetadata {
  expect(call).toBeDefined();
  expect(call!.url).toBe(`${bindings.WHOP_ENVIRONMENT === 'sandbox' ? 'https://sandbox-api.whop.com' : 'https://api.whop.com'}/api/v1/checkout_configurations`);
  expect(call!.method).toBe('POST');
  expect(call!.headers.get('authorization')).toBe(`Bearer ${API_KEY}`);
  expect(call!.headers.get('api-version-date')).toBe(WHOP_API_VERSION_DATE);
  expect(call!.headers.get('content-type')).toBe('application/json');
  expect(call!.hasSignal).toBe(true);
  const body = call!.body as Record<string, unknown>;
  expect(body).toEqual({
    ...(bindings.WHOP_COMPANY_ID ? { account_id: bindings.WHOP_COMPANY_ID } : {}),
    variant_id: PLAN[item],
    mode: 'payment',
    metadata: expect.any(Object),
    redirect_url: `${env.APP_URL}/dashboard?checkout=whop&item=${item}`,
  });
  return body.metadata as WhopCheckoutMetadata;
}

/* ------------------------------------------------------------------ */
/* POST /api/billing/checkout                                          */
/* ------------------------------------------------------------------ */

describe('POST /api/billing/checkout', () => {
  it('needs a session and a same-origin JSON request, and refuses a suspended account', async () => {
    const calls = mockApis(configurationAnswer());
    const signedOut = await dashboard(null, 'POST', '/api/billing/checkout', { item: 'starter' }, WHOP);
    expect(signedOut.status).toBe(401);
    expect((await errorOf(signedOut)).code).toBe('unauthorized');

    const { user, cookie } = await signedIn();
    const crossSite = await call(
      '/api/billing/checkout',
      { method: 'POST', headers: { cookie, origin: 'https://evil.example', 'content-type': 'application/json' }, body: JSON.stringify({ item: 'starter' }) },
      WHOP,
    );
    expect(crossSite.status).toBe(403);
    expect((await errorOf(crossSite)).code).toBe('forbidden');
    // What an HTML form on another site could send without a preflight.
    const form = await call(
      '/api/billing/checkout',
      { method: 'POST', headers: { cookie, origin: ORIGIN, 'content-type': 'text/plain' }, body: JSON.stringify({ item: 'starter' }) },
      WHOP,
    );
    expect(form.status).toBe(403);

    await run(env.DB, 'UPDATE users SET suspended_at = ?1 WHERE id = ?2', NOW, user.id);
    const suspended = await dashboard(cookie, 'POST', '/api/billing/checkout', { item: 'starter' }, WHOP);
    expect(suspended.status).toBe(403);
    expect((await errorOf(suspended)).code).toBe('account_suspended');
    expect(calls).toEqual([]);
  });

  it('creates a checkout configuration with signed metadata and sends the buyer to it, email prefilled', async () => {
    const account = await signedIn();
    // A "+" and an "@" show the email is URL-encoded into the link.
    const email = `${account.user.id}+whop@example.com`;
    await run(env.DB, 'UPDATE users SET email = ?1 WHERE id = ?2', email, account.user.id);
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const calls = mockApis(configurationAnswer());

    const response = await checkout(account, { item: 'starter' });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ url: withEmail(PURCHASE_URL, email), item: 'starter' });
    expect(withEmail(PURCHASE_URL, email)).toContain('%2Bwhop%40example.com');

    expect(calls).toHaveLength(1);
    const metadata = expectConfigurationCall(calls[0], 'starter');
    expect(metadata).toEqual({ ltc_user_id: account.user.id, ltc_email: email, ltc_item: 'starter', ltc_replaces: '', ltc_sig: expect.stringMatching(/^[0-9a-f]{64}$/) });
    expect(timeout).toHaveBeenCalledWith(WHOP_CHECKOUT_TIMEOUT_MS);
    expect(WHOP_CHECKOUT_TIMEOUT_MS).toBe(10_000);

    // ltc_sig is valid: the webhook's verifier accepts it for the plan this checkout sells, and
    // nowhere else (another plan, another deployment's master secret, an edited field).
    expect(await verifiedCheckoutMetadata(WHOP, metadata, PLAN.starter)).toEqual({ userId: account.user.id, item: 'starter', replaces: null });
    expect(await verifiedCheckoutMetadata(WHOP, metadata, PLAN.pro)).toBeNull();
    expect(await verifiedCheckoutMetadata({ ...WHOP, SIGNING_MASTER_SECRET: 'another-deployment-secret' }, metadata, PLAN.starter)).toBeNull();
    expect(await verifiedCheckoutMetadata(WHOP, { ...metadata, ltc_user_id: 'u_somebody_else' }, PLAN.starter)).toBeNull();

    // Nothing is granted by starting a checkout: only the webhook does that.
    expect(await userRow(account.user.id)).toMatchObject({ plan: 'free', paddle_subscription_id: null, paddle_customer_id: null });
  });

  it('keeps a purchase_url query, resolves a relative one on the Whop host, and uses the sandbox when configured', async () => {
    const account = await signedIn();
    let purchaseUrl: unknown = 'https://whop.com/checkout/plan_testStarter01/?session=ch_xxxxxxxxxxxxxx';
    const calls = mockApis((url, init) => configurationAnswer(purchaseUrl)(url, init));
    expect(await json(await checkout(account, { item: 'starter' }))).toEqual({
      url: `https://whop.com/checkout/plan_testStarter01/?session=ch_xxxxxxxxxxxxxx&${new URLSearchParams({ email: account.user.email })}`,
      item: 'starter',
    });

    purchaseUrl = '/checkout/ch_relative0000000/';
    expect((await json<{ url: string }>(await checkout(account, { item: 'pro' }))).url).toBe(withEmail('https://whop.com/checkout/ch_relative0000000/', account.user.email));

    // The sandbox: its own API, its own checkout host, and no account_id while WHOP_COMPANY_ID is empty.
    purchaseUrl = 'https://sandbox.whop.com/checkout/ch_sandbox000000/';
    expect((await json<{ url: string }>(await checkout(account, { item: 'topup' }, SANDBOX))).url).toBe(
      withEmail('https://sandbox.whop.com/checkout/ch_sandbox000000/', account.user.email),
    );
    expectConfigurationCall(calls[2], 'topup', SANDBOX);
    expect(calls[2]?.body).not.toHaveProperty('account_id');
    purchaseUrl = '/checkout/ch_relative0000000/';
    expect((await json<{ url: string }>(await checkout(account, { item: 'starter' }, SANDBOX))).url).toBe(
      withEmail('https://sandbox.whop.com/checkout/ch_relative0000000/', account.user.email),
    );
  });

  it('sells a top-up to a Free account, and to an account on a plan without touching its membership', async () => {
    const free = await signedIn();
    const calls = mockApis(configurationAnswer());
    const response = await checkout(free, { item: 'topup' });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ url: withEmail(PURCHASE_URL, free.user.email), item: 'topup' });
    const metadata = expectConfigurationCall(calls[0], 'topup');
    expect(metadata).toMatchObject({ ltc_user_id: free.user.id, ltc_item: 'topup', ltc_replaces: '' });
    expect(await verifiedCheckoutMetadata(WHOP, metadata, PLAN.topup)).toEqual({ userId: free.user.id, item: 'topup', replaces: null });

    // A member buys a top-up as it is: no replacement, no plan rule. A Paddle subscriber too.
    const pro = await whopMember('pro');
    expect((await checkout(pro, { item: 'topup' })).status).toBe(200);
    expect(expectConfigurationCall(calls[1], 'topup').ltc_replaces).toBe('');
    const paddle = await signedIn('starter');
    await mirror(paddle, { subscriptionId: `sub_${paddle.user.id}`, customerId: `ctm_${paddle.user.id}`, status: 'active', periodEnd: NOW + 5 * DAY_MS });
    expect((await checkout(paddle, { item: 'topup' })).status).toBe(200);
    expect(calls).toHaveLength(3);
  });

  it('Starter to Pro replaces the Starter membership: ltc_replaces names it, signed', async () => {
    const calls = mockApis(configurationAnswer());
    // In force while active, past_due (Whop's grace period) or set to end later with its period.
    for (const fields of [{}, { status: 'past_due' }, { cancelAt: NOW + 3 * DAY_MS }] satisfies Mirrored[]) {
      const starter = await whopMember('starter', fields);
      const response = await checkout(starter, { item: 'pro' });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ url: withEmail(PURCHASE_URL, starter.user.email), item: 'pro' });
      const metadata = expectConfigurationCall(calls.at(-1), 'pro');
      expect(metadata).toMatchObject({ ltc_user_id: starter.user.id, ltc_item: 'pro', ltc_replaces: starter.membershipId });
      expect(await verifiedCheckoutMetadata(WHOP, metadata, PLAN.pro)).toEqual({ userId: starter.user.id, item: 'pro', replaces: starter.membershipId });
      // The replaced membership is part of what is signed.
      expect(await verifiedCheckoutMetadata(WHOP, { ...metadata, ltc_replaces: 'mem_somebody_else' }, PLAN.pro)).toBeNull();
    }
  });

  it('a membership that is no longer in force replaces nothing', async () => {
    const calls = mockApis(configurationAnswer());
    for (const fields of [{ status: 'canceled' }, { status: 'expired' }, { cancelAt: NOW - 1 }, { status: 'completed' }] satisfies Mirrored[]) {
      const ended = await whopMember('starter', fields);
      expect((await checkout(ended, { item: 'pro' })).status).toBe(200);
      expect(expectConfigurationCall(calls.at(-1), 'pro').ltc_replaces).toBe('');
      // And the plan it had can be bought again.
      expect((await checkout(ended, { item: 'starter' })).status).toBe(200);
    }
  });

  it('refuses the plan the account is already on, and Pro to Starter with the day Pro ends', async () => {
    const calls = mockApis(configurationAnswer());
    const starter = await whopMember('starter');
    const sameStarter = await checkout(starter, { item: 'starter' });
    expect(sameStarter.status).toBe(409);
    expect(await errorOf(sameStarter)).toMatchObject({ code: 'conflict', message: 'You are already on the Starter plan.' });
    const pro = await whopMember('pro', { periodEnd: Date.UTC(2026, 11, 20, 15) });
    expect((await errorOf(await checkout(pro, { item: 'pro' }))).message).toBe('You are already on the Pro plan.');

    const downgrade = await checkout(pro, { item: 'starter' });
    expect(downgrade.status).toBe(409);
    expect(await errorOf(downgrade)).toMatchObject({
      code: 'conflict',
      message: 'To move to Starter, cancel Pro under Manage subscription. Pro stays active until 2026-12-20; after that, choose Starter here.',
    });
    // A scheduled cancellation is the day it ends.
    const canceling = await whopMember('pro', { periodEnd: Date.UTC(2026, 11, 20, 15), cancelAt: Date.UTC(2026, 11, 18, 9) });
    expect((await errorOf(await checkout(canceling, { item: 'starter' }))).message).toContain('Pro stays active until 2026-12-18;');
    // No date known: the same route, without one.
    const undated = await whopMember('pro', { periodEnd: null });
    expect((await errorOf(await checkout(undated, { item: 'starter' }))).message).toBe(
      'To move to Starter, cancel Pro under Manage subscription; after it ends, choose Starter here.',
    );
    expect(calls).toEqual([]);
  });

  it('a Paddle subscription in force must be managed first; it is never replaced through Whop', async () => {
    const calls = mockApis(configurationAnswer());
    const paddle = await signedIn('starter');
    await mirror(paddle, { subscriptionId: `sub_${paddle.user.id}`, customerId: `ctm_${paddle.user.id}`, status: 'active', periodEnd: NOW + 5 * DAY_MS });
    const upgrade = await checkout(paddle, { item: 'pro' });
    expect(upgrade.status).toBe(409);
    expect(await errorOf(upgrade)).toMatchObject({ code: 'conflict', message: 'Manage your current subscription first.' });
    expect((await errorOf(await checkout(paddle, { item: 'starter' }))).message).toBe('You are already on the Starter plan.');
    expect(calls).toEqual([]);

    // Once it has ended (Paddle's paused or canceled), Whop sells any plan.
    await mirror(paddle, { subscriptionId: `sub_${paddle.user.id}`, customerId: `ctm_${paddle.user.id}`, status: 'canceled' });
    expect((await checkout(paddle, { item: 'pro' })).status).toBe(200);
    expect(expectConfigurationCall(calls[0], 'pro').ltc_replaces).toBe('');
  });

  it('answers 409 on a Paddle deployment and 503 while the Whop checkout is closed', async () => {
    const calls = mockApis(configurationAnswer());
    const account = await signedIn();
    // The pool's env sells through Paddle: its browser opens Paddle's overlay instead.
    for (const bindings of [env, { ...WHOP, BILLING_PROVIDER: 'paddle' }, { ...WHOP, BILLING_PROVIDER: undefined }]) {
      const response = await checkout(account, { item: 'starter' }, bindings);
      expect(response.status).toBe(409);
      expect(await errorOf(response)).toMatchObject({ code: 'conflict', message: "Checkout on this site opens in Paddle's overlay, not here." });
    }
    for (const closed of [
      { CHECKOUT_ENABLED: 'false' },
      { WHOP_API_KEY: '' },
      { WHOP_API_KEY: undefined },
      { WHOP_WEBHOOK_SECRET: '' },
      { WHOP_WEBHOOK_SECRET: undefined },
      { WHOP_PLAN_TOPUP: '' },
      { WHOP_PLAN_PRO: ' ' },
    ]) {
      const response = await checkout(account, { item: 'starter' }, { ...WHOP, ...closed });
      expect(response.status, JSON.stringify(closed)).toBe(503);
      expect(await errorOf(response)).toMatchObject({ code: 'not_configured', message: 'Checkout is not open yet.' });
    }
    expect(calls).toEqual([]);
  });

  it('validates the item', async () => {
    const calls = mockApis(configurationAnswer());
    const account = await signedIn();
    for (const body of [{}, { item: 'enterprise' }, { item: 'Starter' }, { item: 1 }, { item: null }]) {
      const response = await checkout(account, body);
      expect(response.status, JSON.stringify(body)).toBe(400);
      expect(await errorOf(response)).toMatchObject({ code: 'invalid_request', message: '"item" must be "starter", "pro" or "topup".' });
    }
    expect((await checkout(account, 'starter')).status).toBe(400);
    expect(calls).toEqual([]);
  });

  it('refuses a purchase_url that is not a Whop checkout page of this environment', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const account = await signedIn();
    const cases: Array<[unknown, Env]> = [
      ['https://evil.example/checkout/ch_xxxxxxxxxxxxxx/', WHOP],
      ['https://whop.com.evil.example/checkout/ch_xxxxxxxxxxxxxx/', WHOP],
      ['http://whop.com/checkout/ch_xxxxxxxxxxxxxx/', WHOP],
      ['https://user:pass@whop.com/checkout/ch_xxxxxxxxxxxxxx/', WHOP],
      ['https://whop.com:8443/checkout/ch_xxxxxxxxxxxxxx/', WHOP],
      ['javascript:alert(1)', WHOP],
      ['//evil.example/checkout/', WHOP],
      [null, WHOP],
      ['', WHOP],
      [42, WHOP],
      // A sandbox deployment opens sandbox pages only, and production ones production pages only.
      ['https://whop.com/checkout/ch_xxxxxxxxxxxxxx/', SANDBOX],
      ['https://sandbox.whop.com/checkout/ch_xxxxxxxxxxxxxx/', WHOP],
    ];
    for (const [purchaseUrl, bindings] of cases) {
      restoreFetch();
      mockApis(configurationAnswer(purchaseUrl));
      const response = await checkout(account, { item: 'starter' }, bindings);
      expect(response.status, String(purchaseUrl)).toBe(500);
      expect(await errorOf(response)).toMatchObject({ code: 'internal_error', message: WHOP_CHECKOUT_FAILED, details: { reason: 'unexpected_purchase_url' } });
    }
    expect(error).toHaveBeenCalledWith(expect.stringContaining('ch_xxxxxxxxxxxxxx'));
  });

  it('a Whop error, a timeout or an unexpected answer is a 500 that never carries the key', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const account = await signedIn();
    const failures: Array<[string, () => Response | Promise<Response>, Record<string, unknown>]> = [
      // 401 / 403: the key is wrong or lacks checkout_configuration:create.
      ['401', () => Response.json({ error: { type: 'unauthorized', message: `bad key ${API_KEY}` } }, { status: 401 }), { whop_status: 401 }],
      ['403', () => Response.json({ error: { message: `key ${API_KEY} lacks checkout_configuration:create` } }, { status: 403 }), { whop_status: 403 }],
      ['500', () => new Response(`upstream failed for ${API_KEY}`, { status: 500 }), { whop_status: 500 }],
      ['a timeout', () => Promise.reject(new DOMException('The operation timed out.', 'TimeoutError')), { whop_status: null, reason: 'unreachable' }],
      ['a network error', () => Promise.reject(new TypeError('Network connection lost.')), { whop_status: null, reason: 'unreachable' }],
      ['not JSON', () => new Response('<html>bad gateway</html>', { status: 200 }), { whop_status: 200, reason: 'unexpected_response' }],
      ['no id', () => Response.json({ purchase_url: PURCHASE_URL }), { whop_status: 200, reason: 'unexpected_response' }],
      // The status in the details is the one Whop answered with, whatever 2xx it was.
      ['no id, answered 201', () => Response.json({ purchase_url: PURCHASE_URL }, { status: 201 }), { whop_status: 201, reason: 'unexpected_response' }],
    ];
    for (const [label, respond, details] of failures) {
      restoreFetch();
      const calls = mockApis(respond);
      const response = await checkout(account, { item: 'pro' });
      const text = await response.text();
      expect(response.status, label).toBe(500);
      expect(JSON.parse(text).error, label).toMatchObject({ code: 'internal_error', message: WHOP_CHECKOUT_FAILED, details });
      expect(text, label).not.toContain(API_KEY);
      expect(calls, label).toHaveLength(1);
    }
    // Logged for the operator with Whop's status, never with the key or Whop's answer.
    const logged = error.mock.calls.map((args) => args.map(String).join(' ')).join('\n');
    expect(logged).toContain('"whop_status":403');
    expect(logged).not.toContain(API_KEY);
    expect(logged).not.toContain('lacks checkout_configuration');
    expect(await userRow(account.user.id)).toMatchObject({ plan: 'free' });
  });

  it('is rate-limited per account, before Whop is called', async () => {
    const calls = mockApis(configurationAnswer());
    const account = await signedIn();
    const keys: string[] = [];
    const deny: RateLimitBinding = {
      limit: ({ key }) => {
        keys.push(key);
        return Promise.resolve({ success: false });
      },
    };
    const response = await checkout(account, { item: 'starter' }, { ...WHOP, RATE_LIMITS_DISABLED: '0', RL_AUTH: deny });
    expect(response.status).toBe(429);
    expect((await errorOf(response)).code).toBe('rate_limited');
    expect(response.headers.get('retry-after')).toBe(String(RATE_LIMITS.RL_AUTH.periodSeconds));
    expect(keys).toEqual([`checkout:${account.user.id}`]);
    expect(calls).toEqual([]);
  });

  it('end to end: the metadata it sends is what the webhook trusts to put a Starter member on Pro', async () => {
    const starter = await whopMember('starter');
    const proMembership = `mem_pro_${starter.user.id}`;
    const calls = mockApis((url, init) =>
      url.pathname.endsWith('/checkout_configurations') ? configurationAnswer()(url, init) : membershipAnswer(starter.membershipId, { cancel_at_period_end: true }),
    );
    expect((await checkout(starter, { item: 'pro' })).status).toBe(200);
    const metadata = expectConfigurationCall(calls[0], 'pro');

    // Whop copies the configuration's metadata onto the new membership and reports it.
    const event = structuredClone(membershipActivated) as typeof membershipActivated & { data: Record<string, unknown> };
    event.id = `msg_e2e_${starter.user.id}`;
    event.account_id = COMPANY;
    event.timestamp = new Date(NOW).toISOString();
    Object.assign(event.data, {
      id: proMembership,
      status: 'active',
      variant_id: PLAN.pro,
      user_id: starter.whopUserId,
      metadata,
      updated_at: new Date(NOW).toISOString(),
      current_period_start: new Date(NOW).toISOString(),
      current_period_end: new Date(NOW + 30 * DAY_MS).toISOString(),
    });
    const raw = JSON.stringify(event);
    const delivered = await call('/api/webhooks/whop', { method: 'POST', headers: await whopHeaders(event.id, raw, WEBHOOK_SECRET), body: raw }, WHOP);
    expect(delivered.status).toBe(200);
    expect(await delivered.json()).toEqual({ ok: true, result: 'ok:replaced' });
    expect(await userRow(starter.user.id)).toMatchObject({ plan: 'pro', paddle_subscription_id: proMembership, subscription_price_id: PLAN.pro, cancel_at: null });
    // The replaced Starter membership is set to end with its paid period, never at once.
    expect(calls[1]).toMatchObject({
      url: `https://api.whop.com/api/v1/memberships/${starter.membershipId}/cancel`,
      method: 'POST',
      body: { cancel_at_period_end: true },
      hasSignal: true,
    });
    expect(calls[1]?.headers.get('authorization')).toBe(`Bearer ${API_KEY}`);
    expect(calls[1]?.headers.get('api-version-date')).toBe(WHOP_API_VERSION_DATE);
    expect(calls).toHaveLength(2);
  });
});

describe('one open plan checkout link per account (the double-checkout rule)', () => {
  /** Whop answers each new configuration with the next id, and every DELETE with `deletion`. */
  function linkApi(deletion: () => Response | Promise<Response> = () => Response.json({ deleted: true })): ApiCall[] {
    let next = 0;
    return mockApis((url, init) => {
      if (init?.method === 'DELETE') return deletion();
      const id = `ch_link${String(++next).padStart(8, '0')}`;
      return Response.json({ id, purchase_url: `https://whop.com/checkout/${id}/` });
    });
  }
  const summary = (calls: ApiCall[]): string[] => calls.map((entry) => `${entry.method} ${new URL(entry.url).pathname}`);

  it('a new Starter or Pro link deletes the one made before it on Whop; a top-up link is left out of it', async () => {
    const calls = linkApi();
    const account = await signedIn();
    // Starter, abandoned; then Pro: the Starter link can no longer be paid.
    expect((await checkout(account, { item: 'starter' })).status).toBe(200);
    expect((await checkout(account, { item: 'pro' })).status).toBe(200);
    // A top-up link is not a plan: it neither deletes the open plan link nor is deleted by the next one.
    expect((await checkout(account, { item: 'topup' })).status).toBe(200);
    expect((await checkout(account, { item: 'pro' })).status).toBe(200);
    expect(summary(calls)).toEqual([
      'POST /api/v1/checkout_configurations',
      'POST /api/v1/checkout_configurations',
      'DELETE /api/v1/checkout_configurations/ch_link00000001',
      'POST /api/v1/checkout_configurations',
      'POST /api/v1/checkout_configurations',
      'DELETE /api/v1/checkout_configurations/ch_link00000002',
    ]);
    const deletion = calls[2]!;
    expect(deletion.headers.get('authorization')).toBe(`Bearer ${API_KEY}`);
    expect(deletion.headers.get('api-version-date')).toBe(WHOP_API_VERSION_DATE);
    expect(deletion.hasSignal).toBe(true);
    // Each account has its own: another account's click deletes nothing of this one.
    calls.length = 0;
    expect((await checkout(await signedIn(), { item: 'starter' })).status).toBe(200);
    expect(summary(calls)).toEqual(['POST /api/v1/checkout_configurations']);
  });

  it('a link that cannot be deleted still gives the buyer the new checkout, and is logged', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const calls = linkApi(() => Response.json({ error: { type: 'forbidden' } }, { status: 403 }));
    const account = await signedIn();
    expect((await checkout(account, { item: 'starter' })).status).toBe(200);
    const second = await checkout(account, { item: 'starter' });
    expect(second.status).toBe(200);
    expect(await json(second)).toEqual({ url: withEmail('https://whop.com/checkout/ch_link00000002/', account.user.email), item: 'starter' });
    expect(summary(calls).at(-1)).toBe('DELETE /api/v1/checkout_configurations/ch_link00000001');
    expect(String(log.mock.calls.at(-1)?.[0])).toContain(account.user.id);
    expect(String(log.mock.calls.at(-1)?.[0])).not.toContain(API_KEY);
  });
});

/* ------------------------------------------------------------------ */
/* GET /api/config and GET /api/me                                     */
/* ------------------------------------------------------------------ */

describe('GET /api/config', () => {
  it('on a Whop deployment: billing and whop are set, paddle is null, and no key or plan id is published', async () => {
    const response = await call('/api/config', {}, WHOP);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('public, max-age=300');
    const config = await json<Record<string, unknown>>(response);
    expect(config).toMatchObject({ app_url: env.APP_URL, environment: 'test', paddle: null, billing: { provider: 'whop', checkout_open: true } });
    expect(config.billing).toEqual({ provider: 'whop', checkout_open: true });
    expect(config.whop).toEqual({ environment: 'production' });
    const text = JSON.stringify(config);
    for (const secret of [API_KEY, WEBHOOK_SECRET, env.SIGNING_MASTER_SECRET, ...Object.values(PLAN), env.PADDLE_API_KEY ?? 'unset', env.PADDLE_CLIENT_TOKEN ?? 'unset']) {
      expect(text).not.toContain(secret);
    }

    expect((await json<{ whop: unknown }>(await call('/api/config', {}, SANDBOX))).whop).toEqual({ environment: 'sandbox' });
    // Closed: no whop block, and checkout_open says so.
    const closed = await json<Record<string, unknown>>(await call('/api/config', {}, { ...WHOP, CHECKOUT_ENABLED: 'false' }));
    expect(closed).toMatchObject({ paddle: null, whop: null, billing: { provider: 'whop', checkout_open: false } });
    const noKey = await json<Record<string, unknown>>(await call('/api/config', {}, { ...WHOP, WHOP_API_KEY: '' }));
    expect(noKey).toMatchObject({ paddle: null, whop: null, billing: { provider: 'whop', checkout_open: false } });
    const noSecret = await json<Record<string, unknown>>(await call('/api/config', {}, { ...WHOP, WHOP_WEBHOOK_SECRET: '' }));
    expect(noSecret).toMatchObject({ paddle: null, whop: null, billing: { provider: 'whop', checkout_open: false } });
  });

  it('keeps the checkout closed with the API key but no webhook secret, which would charge buyers and grant nothing', async () => {
    // The webhook of such a Worker answers 503 to every delivery, signed or not: nothing bought could reach the account.
    const keyOnly: Env = { ...WHOP, WHOP_WEBHOOK_SECRET: undefined };
    const delivery = await call('/api/webhooks/whop', { method: 'POST', body: '{}' }, keyOnly);
    expect(delivery.status).toBe(503);
    expect(await errorOf(delivery)).toMatchObject({ code: 'not_configured', message: 'Whop webhooks are not configured.' });
    const calls = mockApis(configurationAnswer());
    const config = await json<Record<string, unknown>>(await call('/api/config', {}, keyOnly));
    expect(config).toMatchObject({ paddle: null, whop: null, billing: { provider: 'whop', checkout_open: false } });
    const account = await signedIn();
    for (const item of ['starter', 'pro', 'topup']) {
      const response = await checkout(account, { item }, keyOnly);
      expect(response.status, item).toBe(503);
      expect(await errorOf(response)).toMatchObject({ code: 'not_configured', message: 'Checkout is not open yet.' });
    }
    // Whop is never asked for a checkout link.
    expect(calls).toEqual([]);
    // With the secret as well, the same account gets its link.
    expect((await checkout(account, { item: 'topup' }, WHOP)).status).toBe(200);
    expect(calls).toHaveLength(1);
  });

  it('on a Paddle deployment: the Paddle settings as before, whop null even with every Whop value set', async () => {
    const paddleConfig = {
      environment: 'sandbox',
      client_token: env.PADDLE_CLIENT_TOKEN,
      prices: { starter: env.PADDLE_PRICE_STARTER, pro: env.PADDLE_PRICE_PRO, topup: env.PADDLE_PRICE_TOPUP },
    };
    for (const bindings of [env, { ...WHOP, BILLING_PROVIDER: 'paddle' }, { ...WHOP, BILLING_PROVIDER: 'Whop' }]) {
      const config = await json<Record<string, unknown>>(await call('/api/config', {}, bindings));
      expect(config.paddle).toEqual(paddleConfig);
      expect(config.billing).toEqual({ provider: 'paddle', checkout_open: true });
      expect(config.whop).toBeNull();
    }
    const closed = await json<Record<string, unknown>>(await call('/api/config', {}, { ...env, PADDLE_CLIENT_TOKEN: '' }));
    expect(closed).toMatchObject({ paddle: null, whop: null, billing: { provider: 'paddle', checkout_open: false } });
  });
});

describe('GET /api/me', () => {
  interface Me {
    user: { billing_provider: string | null; has_billing: boolean; subscription: { status: string; provider: string | null } | null };
  }
  const me = async (account: Account, bindings: Env = WHOP): Promise<Me['user']> => (await json<Me>(await dashboard(account.cookie, 'GET', '/api/me', undefined, bindings))).user;

  it('reports the provider of the stored ids, whatever BILLING_PROVIDER says', async () => {
    const free = await signedIn();
    expect(await me(free)).toMatchObject({ billing_provider: null, has_billing: false, subscription: null });

    const member = await whopMember('starter');
    for (const bindings of [WHOP, env]) {
      expect(await me(member, bindings)).toMatchObject({ billing_provider: 'whop', has_billing: true, subscription: { status: 'active', provider: 'whop' } });
    }

    // Top-ups only: a Whop buyer with no membership.
    const buyer = await signedIn();
    await mirror(buyer, { customerId: `user_${buyer.user.id}` });
    expect(await me(buyer)).toMatchObject({ billing_provider: 'whop', has_billing: true, subscription: null });

    const paddle = await signedIn('pro');
    await mirror(paddle, { subscriptionId: `sub_${paddle.user.id}`, customerId: `ctm_${paddle.user.id}`, status: 'active', periodEnd: NOW + 5 * DAY_MS });
    expect(await me(paddle)).toMatchObject({ billing_provider: 'paddle', has_billing: true, subscription: { provider: 'paddle' } });

    // A former Paddle customer now on a Whop membership: the subscription decides.
    const moved = await signedIn('pro');
    await mirror(moved, { subscriptionId: `mem_${moved.user.id}`, customerId: `ctm_${moved.user.id}`, status: 'active', periodEnd: NOW + 5 * DAY_MS });
    expect(await me(moved)).toMatchObject({ billing_provider: 'whop', subscription: { provider: 'whop' } });
  });
});

/* ------------------------------------------------------------------ */
/* POST /api/billing/portal                                            */
/* ------------------------------------------------------------------ */

describe('POST /api/billing/portal', () => {
  const portal = (account: Account, bindings: Env = WHOP): Promise<Response> => dashboard(account.cookie, 'POST', '/api/billing/portal', {}, bindings);

  it("opens the membership's manage_url for a Whop member", async () => {
    const member = await whopMember('starter');
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const calls = mockApis(() => membershipAnswer(member.membershipId, { manage_url: 'https://whop.com/billing/manage/mber_xxxxxxxxxxxxxx/' }));
    const response = await portal(member);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ url: 'https://whop.com/billing/manage/mber_xxxxxxxxxxxxxx/' });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ url: `https://api.whop.com/api/v1/memberships/${member.membershipId}`, method: 'GET', body: undefined, hasSignal: true });
    expect(calls[0]?.headers.get('authorization')).toBe(`Bearer ${API_KEY}`);
    expect(calls[0]?.headers.get('api-version-date')).toBe(WHOP_API_VERSION_DATE);
    expect(timeout).toHaveBeenCalledWith(WHOP_MEMBERSHIP_TIMEOUT_MS);
    expect(WHOP_MEMBERSHIP_TIMEOUT_MS).toBe(5_000);

    // The membership decides, not BILLING_PROVIDER: a Paddle deployment sends it to Whop too.
    expect(await json(await portal(member, { ...WHOP, BILLING_PROVIDER: 'paddle' }))).toEqual({ url: 'https://whop.com/billing/manage/mber_xxxxxxxxxxxxxx/' });
    // An ended membership still has its billing page (history, receipts).
    const ended = await whopMember('starter', { status: 'canceled' });
    expect((await portal(ended)).status).toBe(200);
  });

  it('falls back to the Whop orders page without manage_url, with a foreign one, or when Whop fails; never an error', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const member = await whopMember('pro');
    const fallbacks: Array<[string, () => Response | Promise<Response>]> = [
      ['manage_url null (the key lacks member:manage)', () => membershipAnswer(member.membershipId)],
      ['manage_url on another host', () => membershipAnswer(member.membershipId, { manage_url: 'https://evil.example/billing/manage/x/' })],
      ['manage_url over http', () => membershipAnswer(member.membershipId, { manage_url: 'http://whop.com/billing/manage/x/' })],
      ['manage_url empty', () => membershipAnswer(member.membershipId, { manage_url: '' })],
      ['a 403', () => Response.json({ error: { message: `no member:basic:read for ${API_KEY}` } }, { status: 403 })],
      ['a 500', () => new Response('oops', { status: 500 })],
      ['a timeout', () => Promise.reject(new DOMException('The operation timed out.', 'TimeoutError'))],
      ['not JSON', () => new Response('<html>', { status: 200 })],
    ];
    for (const [label, respond] of fallbacks) {
      restoreFetch();
      const calls = mockApis(respond);
      const response = await portal(member);
      expect(response.status, label).toBe(200);
      expect(await response.json(), label).toEqual({ url: ORDERS, fallback: true });
      expect(calls, label).toHaveLength(1);
    }

    // Without an API key Whop is not called at all.
    restoreFetch();
    const calls = mockApis(() => membershipAnswer(member.membershipId));
    expect(await json(await portal(member, { ...WHOP, WHOP_API_KEY: '' }))).toEqual({ url: ORDERS, fallback: true });
    // The sandbox has its own orders page (an assumption: the same path on the sandbox host).
    expect(await json(await portal(member, { ...SANDBOX, WHOP_API_KEY: undefined }))).toEqual({ url: 'https://sandbox.whop.com/@me/settings/orders/', fallback: true });
    expect(calls).toEqual([]);

    // Logged for the operator with the membership id, never with the key or Whop's answer.
    const logged = warn.mock.calls.map((args) => args.map(String).join(' ')).join('\n');
    expect(logged).toContain(member.membershipId);
    expect(logged).not.toContain(API_KEY);
    expect(logged).not.toContain('member:basic:read for');
  });

  it("sends a Whop buyer with top-ups only to the orders page, without calling Whop", async () => {
    const calls = mockApis(() => membershipAnswer('mem_x'));
    const buyer = await signedIn();
    await mirror(buyer, { customerId: `user_${buyer.user.id}` });
    // The pool's own env is a Paddle deployment whose top-level WHOP_ENVIRONMENT is "sandbox" (wrangler.toml).
    expect(env.WHOP_ENVIRONMENT).toBe('sandbox');
    for (const bindings of [WHOP, SANDBOX, env]) {
      const response = await portal(buyer, bindings);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ url: bindings.WHOP_ENVIRONMENT === 'sandbox' ? 'https://sandbox.whop.com/@me/settings/orders/' : ORDERS });
    }
    expect(calls).toEqual([]);
  });

  it('keeps the Paddle portal for a Paddle customer, and the 409 before any purchase, on a Whop deployment too', async () => {
    const paddle = await signedIn('starter');
    await mirror(paddle, { subscriptionId: `sub_${paddle.user.id}`, customerId: `ctm_${paddle.user.id}`, status: 'active', periodEnd: NOW + 5 * DAY_MS });
    const calls = mockApis(
      () => Response.json({ data: { urls: { general: { overview: 'https://customer-portal.paddle.com/cpl_1?action=overview' }, subscriptions: [] } } }, { status: 201 }),
      { paddle: true },
    );
    for (const bindings of [WHOP, env]) {
      const response = await portal(paddle, bindings);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ url: 'https://customer-portal.paddle.com/cpl_1?action=overview' });
    }
    expect(calls.map((entry) => entry.url)).toEqual([
      `https://sandbox-api.paddle.com/customers/ctm_${paddle.user.id}/portal-sessions`,
      `https://sandbox-api.paddle.com/customers/ctm_${paddle.user.id}/portal-sessions`,
    ]);

    const free = await signedIn();
    const none = await portal(free);
    expect(none.status).toBe(409);
    expect(await errorOf(none)).toMatchObject({
      code: 'conflict',
      message: 'There is no billing account yet: it is created by your first purchase. Choose a plan on the pricing page.',
    });
    expect(calls).toHaveLength(2);
  });
});

/* ------------------------------------------------------------------ */
/* POST /api/billing/change-plan                                       */
/* ------------------------------------------------------------------ */

describe('POST /api/billing/change-plan', () => {
  const changePlan = (account: Account, plan: unknown, bindings: Env = WHOP): Promise<Response> =>
    dashboard(account.cookie, 'POST', '/api/billing/change-plan', { plan }, bindings);

  it('changes no Whop membership: Starter to Pro is a new checkout, Pro to Starter a cancellation', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      throw new Error(`unexpected outbound request to ${requestUrl(input).href}`);
    });
    const starter = await whopMember('starter');
    const pro = await whopMember('pro', { periodEnd: Date.UTC(2026, 11, 20, 15) });
    const upgrade = await changePlan(starter, 'pro');
    expect(upgrade.status).toBe(409);
    expect(await errorOf(upgrade)).toMatchObject({
      code: 'conflict',
      message: 'Upgrade to Pro through a new checkout from the dashboard.',
      details: { action: 'checkout', item: 'pro' },
    });

    const downgrade = await changePlan(pro, 'starter');
    expect(downgrade.status).toBe(409);
    expect((await errorOf(downgrade)).message).toBe(
      'To move to Starter, cancel Pro under Manage subscription. Pro stays active until 2026-12-20; after that, choose Starter here.',
    );
    expect((await errorOf(await changePlan(starter, 'starter'))).message).toBe('You are already on the Starter plan.');

    // The stored membership decides on a Paddle deployment too (after a switch back; the pool's Paddle key is
    // set there), but there is no Whop checkout there: the member is told to cancel on Whop first, under the
    // portal button that build labels "Manage billing", and never pointed to a checkout.
    for (const [member, target, message] of [
      [starter, 'pro', 'Your Starter plan is billed through Whop, which cannot change it. To move to Pro, cancel it under Manage billing. Starter stays active until 2026-12-12. After it ends, choose Pro here.'],
      [pro, 'starter', 'Your Pro plan is billed through Whop, which cannot change it. To move to Starter, cancel it under Manage billing. Pro stays active until 2026-12-20. After it ends, choose Starter here.'],
      [starter, 'starter', 'You are already on the Starter plan.'],
    ] as const) {
      const response = await changePlan(member, target, env);
      expect(response.status).toBe(409);
      const error = await errorOf(response);
      expect(error).toMatchObject({ code: 'conflict', message });
      expect(error.message).not.toContain('checkout');
      expect(error.details).toBeUndefined();
    }
    // The checkout agrees: it sells exactly the upgrade change-plan points to.
    expect((await errorOf(await checkout(pro, { item: 'starter' }))).message).toBe((await errorOf(await changePlan(pro, 'starter'))).message);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('on a Whop deployment changes no Paddle subscription either, and still validates the request', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      throw new Error(`unexpected outbound request to ${requestUrl(input).href}`);
    });
    const paddle = await signedIn('starter');
    await mirror(paddle, { subscriptionId: `sub_${paddle.user.id}`, customerId: `ctm_${paddle.user.id}`, status: 'active', periodEnd: NOW + 5 * DAY_MS });
    const response = await changePlan(paddle, 'pro');
    expect(response.status).toBe(409);
    expect(await errorOf(response)).toMatchObject({ code: 'conflict', message: 'Manage your current subscription first.' });

    // Nothing in force: the same answer as on Paddle, pointing to the checkout.
    const free = await signedIn();
    const ended = await whopMember('starter', { cancelAt: NOW - 1 });
    for (const account of [free, ended]) {
      const nothing = await changePlan(account, 'pro');
      expect(nothing.status).toBe(409);
      expect(await errorOf(nothing)).toMatchObject({
        message: 'You have no active subscription to change. Subscribe through the checkout on the pricing page.',
        details: { action: 'checkout' },
      });
    }
    for (const plan of ['free', 'enterprise', undefined]) {
      expect((await changePlan(paddle, plan)).status).toBe(400);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
