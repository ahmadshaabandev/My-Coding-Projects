// Option B of the free brake (owner's decision of 2026-12-01): a Free account that holds at least one usable top-up
// image (src/lib/quota.ts USABLE_TOPUP, remaining >= 1) is not paused by the free brake, and while it holds one its
// own browser time does not count toward the brake. Free accounts without one (no top-up, expired, used up,
// refunded or revoked) are braked as before, the free tools (POST /api/tools/pdf, the dashboard's Bulk preview
// included) are braked for everyone, and Starter and Pro are unchanged. src/pdf/service.ts preRenderChecks and
// src/pdf/guard.ts FREE_BRAKE_SQL.
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { batchPdfJob, batchRenderResult } from '../src/batch/render';
import { listBatchRows } from '../src/batch/store';
import type { BatchRender } from '../src/batch/types';
import { DAY_MS, PDF } from '../src/config';
import { first, run } from '../src/db/client';
import { BRAKE_MESSAGE, FREE_BRAKE_SQL, resetFreeBrake } from '../src/pdf/guard';
import { getPdf } from '../src/pdf/service';
import type { PlanId } from '../src/billing/plans';
import { apiKeyFor, call, createSite, createUser, errorOf, sessionCookieFor } from './app-helpers';
import { batchEnv, deliver, messageFor, storeBatch } from './batch-helpers';
import { limitsOn, mockBrowser, pdfResponse, postPdf, signedPdfPath, type MockBrowser } from './pdf-helpers';

const BUDGET = 1000;
const OVER = BUDGET * PDF.freeBrakeBudgetMultiple + 1;
const WITH_BUDGET = { PDF_DAILY_BROWSER_MS_BUDGET: String(BUDGET) };

let seq = 0;
const invoice = (): Record<string, unknown> => ({ template: 'invoice', data: { seller_name: 'Fernhill', invoice_number: `B-${++seq}`, items: [{ description: 'x', amount: '1' }] } });

/** The production BatchRender (src/index.ts wires it into queue()): getPdf with source 'batch'. */
const realRender: BatchRender = async (bindings, request) => {
  const job = await batchPdfJob(bindings.DB, request.user, request.batch, request.row, request.data, request.verification);
  const result = await getPdf(bindings, request.background, { user: request.user, job, source: 'batch', siteId: null }, { now: request.now, withBody: false });
  return batchRenderResult(result);
};

type TopupState = 'usable' | 'one image' | 'expired' | 'used up' | 'refunded';

/** A top-up row in the given state (refunded_at is also how a revoked one is stopped: src/lib/quota.ts). */
async function addTopup(userId: string, state: TopupState, now: number = Date.now(), expiresAt: number = now + 365 * DAY_MS): Promise<void> {
  const id = `tu_b${++seq}`;
  const remaining = state === 'used up' ? 0 : state === 'one image' ? 1 : 1000;
  await run(
    env.DB,
    'INSERT INTO topups (id, user_id, paddle_transaction_id, images, remaining, created_at, expires_at, refunded_at) VALUES (?1, ?2, ?3, 1000, ?4, ?5, ?6, ?7)',
    id,
    userId,
    `txn_${id}`,
    remaining,
    now - 1000,
    state === 'expired' ? now - 1 : expiresAt,
    state === 'refunded' ? now - 500 : null,
  );
}

async function usageRow(userId: string | null, source: 'api' | 'signed' | 'batch' | 'tool', plan: PlanId | null, wallMs: number, createdAt: number = Date.now() - 60_000): Promise<void> {
  await run(
    env.DB,
    'INSERT INTO browser_usage (id, user_id, source, status, browser_ms, wall_ms, pages, created_at, plan) VALUES (?1, ?2, ?3, 422, 0, ?4, NULL, ?5, ?6)',
    `bu_b${++seq}`,
    userId,
    source,
    wallMs,
    createdAt,
    plan,
  );
}

/** Engages the brake: free-tool time over one daily budget (the free tools' time always counts). */
const engageBrake = (): Promise<void> => usageRow(null, 'tool', null, OVER);

async function freeAccount(topup: TopupState | null): Promise<{ id: string; secret: string }> {
  const user = await createUser('free');
  if (topup) await addTopup(user.id, topup);
  return { id: user.id, secret: (await apiKeyFor(user.id)).secret };
}

async function expectBraked(response: Response, browser: MockBrowser): Promise<void> {
  expect(response.status).toBe(429);
  expect(response.headers.get('retry-after')).toBe('3600');
  expect((await errorOf(response)).message).toBe(BRAKE_MESSAGE);
  expect(browser.calls).toEqual([]);
}

beforeEach(async () => {
  // Quota warning emails go out in the background: no network in tests.
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ id: 'em_test' }));
  await run(env.DB, 'DELETE FROM browser_usage');
  resetFreeBrake();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await run(env.DB, 'DELETE FROM browser_usage');
  resetFreeBrake();
});

describe('a Free account that holds a usable top-up image is not paused by the free brake (option B)', () => {
  it('the brake message says who is paused and who is not', () => {
    expect(BRAKE_MESSAGE).toBe(
      "PDF rendering is paused in the free tools, the dashboard's Bulk preview included, and on the Free plan for accounts that hold no top-up images: " +
        'together they used their daily allowance of browser time in the last 24 hours. ' +
        'It resumes on its own as that use ages out of the 24-hour window, at the latest 24 hours after it stopped. ' +
        'Other PDFs (Starter, Pro, and Free accounts that hold top-up images) are not paused, and stored PDFs keep working.',
    );
  });

  it('POST /v1/pdf, a signed link (GET and HEAD) and a bulk row of a holder pass the brake; a Free account without a top-up gets 429 for each', async () => {
    await engageBrake();
    const holder = await freeAccount('usable');
    const other = await freeAccount(null);

    const browser = mockBrowser();
    expect((await postPdf(holder.secret, invoice(), limitsOn(browser, WITH_BUDGET))).status).toBe(200);
    const holderSite = await createSite(holder.id);
    const holderLink = await signedPdfPath(holderSite, 'invoice', { n: `${++seq}` });
    expect((await call(holderLink, { method: 'HEAD' }, limitsOn(browser, WITH_BUDGET))).status).toBe(200);
    expect((await call(holderLink, {}, limitsOn(browser, WITH_BUDGET))).status).toBe(200);
    expect(browser.calls).toHaveLength(2);

    const none = mockBrowser();
    await expectBraked(await postPdf(other.secret, invoice(), limitsOn(none, WITH_BUDGET)), none);
    const otherLink = await signedPdfPath(await createSite(other.id), 'invoice', { n: `${++seq}` });
    const head = await call(otherLink, { method: 'HEAD' }, limitsOn(none, WITH_BUDGET));
    expect(head.status).toBe(429);
    expect(head.headers.get('retry-after')).toBe('3600');
    await expectBraked(await call(otherLink, {}, limitsOn(none, WITH_BUDGET)), none);
  });

  it('a bulk row of a holder is made; a bulk row of a Free account without a top-up fails with the brake message', async () => {
    await engageBrake();
    const holderUser = await createUser('free');
    await addTopup(holderUser.id, 'usable');
    const otherUser = await createUser('free');
    for (const [user, expected] of [
      [holderUser, { status: 'done', error: null }],
      [otherUser, { status: 'failed', error: { code: 'rate_limited', message: BRAKE_MESSAGE } }],
    ] as const) {
      const browser = mockBrowser(() => pdfResponse('1-page'));
      const { batch } = await storeBatch({ template: 'invoice', rows: [{ invoice_number: `R-${++seq}` }] }, { user, plan: 'free' });
      await deliver([{ body: messageFor(batch.id, [0]) }], { render: realRender }, batchEnv(limitsOn(browser, { ...WITH_BUDGET, PDF_ENABLED: 'true', BATCH_ENABLED: 'true' })));
      const [row] = await listBatchRows(env.DB, batch.id, { limit: 1 });
      expect(row).toMatchObject(expected.error ? { status: expected.status, error: expected.error } : { status: expected.status });
      expect(browser.calls).toHaveLength(expected.status === 'done' ? 1 : 0);
    }
  });

  it('a holder of exactly 1 usable top-up image is exempt (its PDF is paid from the allowance)', async () => {
    await engageBrake();
    const holder = await freeAccount('one image');
    const browser = mockBrowser();
    expect((await postPdf(holder.secret, invoice(), limitsOn(browser, WITH_BUDGET))).status).toBe(200);
    expect(browser.calls).toHaveLength(1);
    expect(await first(env.DB, 'SELECT remaining FROM topups WHERE user_id = ?1', holder.id)).toEqual({ remaining: 1 });
  });

  it.each(['expired', 'used up', 'refunded'] as const)('a Free account whose only top-up is %s is braked like one without a top-up', async (state) => {
    await engageBrake();
    const account = await freeAccount(state);
    const browser = mockBrowser();
    await expectBraked(await postPdf(account.secret, invoice(), limitsOn(browser, WITH_BUDGET)), browser);
  });

  it('the free tools stay braked for everyone, a holder and a Starter account (the Bulk preview) included', async () => {
    await engageBrake();
    const holder = await freeAccount('usable');
    const starter = await createUser('starter');
    for (const cookie of [null, await sessionCookieFor(holder.id), await sessionCookieFor(starter.id)]) {
      const browser = mockBrowser();
      const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '198.51.100.71', origin: new URL(env.APP_URL).origin };
      if (cookie) headers.cookie = cookie;
      const tool = await call('/api/tools/pdf', { method: 'POST', headers, body: JSON.stringify({ tool: 'invoice', data: {} }) }, limitsOn(browser, WITH_BUDGET));
      await expectBraked(tool, browser);
    }
  });

  it('the brake is one sum: Free-account time alone, with no free-tool time, pauses the free tools and a Starter or Pro Bulk preview (the Bulk hint says "the daily limit on free PDF rendering", not the tools\' own time)', async () => {
    const free = await freeAccount(null);
    await usageRow(free.id, 'api', 'free', OVER);
    expect(await first(env.DB, "SELECT COUNT(*) AS n FROM browser_usage WHERE source = 'tool'")).toEqual({ n: 0 });
    for (const plan of ['starter', 'pro'] as const) {
      const browser = mockBrowser();
      const headers = { 'content-type': 'application/json', 'cf-connecting-ip': '198.51.100.72', origin: new URL(env.APP_URL).origin, cookie: await sessionCookieFor((await createUser(plan)).id) };
      await expectBraked(await call('/api/tools/pdf', { method: 'POST', headers, body: JSON.stringify({ tool: 'invoice', data: {} }) }, limitsOn(browser, WITH_BUDGET)), browser);
    }
  });

  it('Starter and Pro are unchanged: they render while the brake is on', async () => {
    await engageBrake();
    for (const plan of ['starter', 'pro'] as const) {
      const key = await apiKeyFor((await createUser(plan)).id);
      const browser = mockBrowser();
      expect((await postPdf(key.secret, invoice(), limitsOn(browser, WITH_BUDGET))).status).toBe(200);
      expect(browser.calls).toHaveLength(1);
    }
  });

  it("a holder's heavy browser time does not engage the brake for others; once its top-up is used up, the same time counts", async () => {
    const holder = await freeAccount('usable');
    const heavy = mockBrowser(() => pdfResponse('1-page', OVER));
    expect((await postPdf(holder.secret, invoice(), limitsOn(heavy, WITH_BUDGET))).status).toBe(200);
    expect(await first(env.DB, 'SELECT plan, browser_ms FROM browser_usage WHERE user_id = ?1', holder.id)).toEqual({ plan: 'free', browser_ms: OVER });
    resetFreeBrake();
    const other = await freeAccount(null);
    expect((await postPdf(other.secret, invoice(), limitsOn(mockBrowser(), WITH_BUDGET))).status).toBe(200);

    await run(env.DB, 'UPDATE topups SET remaining = 0 WHERE user_id = ?1', holder.id);
    resetFreeBrake();
    const none = mockBrowser();
    await expectBraked(await postPdf(other.secret, invoice(), limitsOn(none, WITH_BUDGET)), none);
  });
});

describe("the brake's sum leaves out the rows of accounts that hold a usable top-up image, in both SQL variants", () => {
  it.each(Object.keys(FREE_BRAKE_SQL) as Array<keyof typeof FREE_BRAKE_SQL>)('%s', async (variant) => {
    const now = Date.now();
    const user = async (plan: PlanId, topup: TopupState | null, expiresAt?: number): Promise<string> => {
      const created = await createUser(plan);
      if (topup) await addTopup(created.id, topup, now, expiresAt);
      return created.id;
    };
    // Powers of two, so the sum says which rows counted.
    await usageRow(null, 'tool', null, 1);
    await usageRow(await user('free', null), 'api', 'free', 2);
    await usageRow(await user('free', 'expired'), 'signed', 'free', 4);
    await usageRow(await user('free', 'used up'), 'batch', 'free', 8);
    await usageRow(await user('free', 'refunded'), 'api', 'free', 16);
    // A holder whose only top-up image expires in an hour, and one with a large top-up.
    const soon = await user('free', 'one image', now + 3600_000);
    await usageRow(soon, 'api', 'free', 32);
    const holder = await user('free', 'usable');
    await usageRow(holder, 'signed', 'free', 64);
    await usageRow(holder, 'batch', 'free', 128);
    await usageRow(await user('starter', null), 'api', 'starter', 256);
    await usageRow(await user('pro', 'usable'), 'api', 'pro', 512);
    // Older than 24 hours: never counts.
    await usageRow(await user('free', null), 'api', 'free', 1024, now - DAY_MS - 1);

    const sum = async (at: number): Promise<number> => (await first<{ ms: number }>(env.DB, FREE_BRAKE_SQL[variant], at - DAY_MS, at))?.ms ?? -1;
    expect(await sum(now)).toBe(1 + 2 + 4 + 8 + 16);
    // ?2 is "now" for the top-ups too: two hours later the first holder's image has expired, and its row counts.
    expect(await sum(now + 2 * 3600_000)).toBe(1 + 2 + 4 + 8 + 16 + 32);
  });
});
