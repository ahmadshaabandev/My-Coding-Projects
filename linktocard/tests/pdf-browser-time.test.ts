// Browser time per account and UTC day (src/pdf/guard.ts "Browser time per day", the owner's decision of 2026-12-01):
// the budgets by plan and scope (POST /v1/pdf and bulk rows per account, the signed links of all of an account's sites
// together), 75 s held per render while it runs, taken in the batch of its failed-render place so concurrent renders
// cannot pass the budget, replaced by the measured time once the call is over, whatever its result; a render cut off
// keeps the 75 s; the next UTC day starts afresh; HEAD of a signed link reads only; the free tools and the Bulk preview
// are not affected; a Free account with top-up images has the Free values; a bulk row past it fails without being
// charged. The scheduled handler's hourly alarm is in tests/pdf-alarm.test.ts.
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { batchPdfJob, batchRenderResult } from '../src/batch/render';
import { listBatchRows } from '../src/batch/store';
import type { BatchRender } from '../src/batch/types';
import { DAY_MS, PDF } from '../src/config';
import { first, run } from '../src/db/client';
import { runCleanup } from '../src/lib/cleanup';
import { PDF_PENDING_STALE_MS } from '../src/lib/quota';
import { browserMsPerDay, resetFreeBrake } from '../src/pdf/guard';
import { CALL_TIMEOUT_MS } from '../src/pdf/render';
import { getPdf } from '../src/pdf/service';
import { apiKeyFor, call, createSite, createUser, errorOf, usageOf } from './app-helpers';
import { batchEnv, deliver, messageFor, storeBatch } from './batch-helpers';
import { allowAll, browserErrorResponse, counterOf, limitsOn, mockBrowser, pdfResponse, postPdf, postTool, signedPdfPath, slowDb, utcDay } from './pdf-helpers';

afterEach(() => {
  vi.restoreAllMocks();
});

beforeEach(async () => {
  // Quota warning emails go out in the background: no network in tests.
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ id: 'em_test' }));
  // The free brake (src/pdf/guard.ts) sums the Free browser time of this file's earlier tests otherwise.
  await run(env.DB, 'DELETE FROM browser_usage');
  resetFreeBrake();
});

let seq = 0;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const invoice = (): Record<string, unknown> => ({ template: 'invoice', data: { seller_name: 'Fernhill', invoice_number: `BT-${++seq}`, items: [{ description: 'x', amount: '1' }] } });
const accountTime = (userId: string, day = utcDay()): string => `pdfbt:${userId}:${day}`;
const sitesTime = (userId: string, day = utcDay()): string => `pdfbto:${userId}:${day}`;
const preset = (bucket: string, ms: number): Promise<number> =>
  run(env.DB, 'INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, ?2, ?3) ON CONFLICT (bucket) DO UPDATE SET count = excluded.count', bucket, ms, (utcDay() + 2) * DAY_MS);
/** The places of renders under a counter (running, or cut off and never settled): browser time (pdfbt, pdfbto), failed renders (pdff, pdffs, pdffo) or renders at once (pdfc). */
const placesOf = async (counter: string): Promise<number> =>
  (await first<{ n: number }>(env.DB, 'SELECT COUNT(*) AS n FROM tool_usage WHERE bucket > ?1 AND bucket < ?2', `${counter}:r:`, `${counter}:r;`))?.n ?? 0;
/** A place of another render that is still running under a counter: alive for PDF_PENDING_STALE_MS from now. */
const liveHold = (counter: string, id = 'other'): Promise<number> =>
  run(env.DB, 'INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, ?2, ?3)', `${counter}:r:${id}`, Date.now() + PDF_PENDING_STALE_MS, (utcDay() + 2) * DAY_MS);
const toMidnight = (): number => Math.ceil(((utcDay() + 1) * DAY_MS - Date.now()) / 1000);
const PLAN_LIMITS = [
  ['free', PDF.maxBrowserMsPerDay.free, PDF.maxSignedBrowserMsPerDay.free],
  ['starter', PDF.maxBrowserMsPerDay.starter, PDF.maxSignedBrowserMsPerDay.paid],
  ['pro', PDF.maxBrowserMsPerDay.pro, PDF.maxSignedBrowserMsPerDay.paid],
] as const;

async function addTopup(userId: string): Promise<void> {
  const now = Date.now();
  await run(
    env.DB,
    'INSERT INTO topups (id, user_id, paddle_transaction_id, images, remaining, created_at, expires_at) VALUES (?1, ?2, ?3, 1000, 1000, ?4, ?5)',
    `tu_bt${++seq}`,
    userId,
    `txn_bt${seq}`,
    now,
    now + 365 * DAY_MS,
  );
}

/** A browser that answers only once `open()` is called, so renders stay running. */
function gatedBrowser(respond: () => Response = () => pdfResponse('1-page', 0)) {
  let open: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (open = resolve));
  const browser = mockBrowser(async () => {
    await gate;
    return respond();
  });
  return { browser, open };
}

describe('the budgets (src/config.ts PDF, the owner\'s decision of 2026-12-01)', () => {
  it('are 15, 60 and 180 minutes for the API and bulk rows, 15 and 60 for the signed links of all sites; a render holds 75 s', () => {
    expect(PDF.maxBrowserMsPerDay).toEqual({ free: 15 * 60_000, starter: 60 * 60_000, pro: 180 * 60_000 });
    expect(PDF.maxSignedBrowserMsPerDay).toEqual({ free: 15 * 60_000, paid: 60 * 60_000 });
    expect(CALL_TIMEOUT_MS).toBe(75_000);
    for (const [plan, account, signed] of PLAN_LIMITS) {
      expect(browserMsPerDay({ kind: 'account', id: 'u' }, plan)).toBe(account);
      expect(browserMsPerDay({ kind: 'site', id: 's', ownerId: 'u' }, plan)).toBe(signed);
    }
  });

  it.each(PLAN_LIMITS)('%s, POST /v1/pdf: a render fits with exactly 75 s left, then 429 until 00:00 UTC that says so', async (plan, limit) => {
    const owner = await createUser(plan);
    const key = await apiKeyFor(owner.id);
    await preset(accountTime(owner.id), limit - CALL_TIMEOUT_MS);
    const browser = mockBrowser(() => pdfResponse('1-page', 2000));
    expect((await postPdf(key.secret, invoice(), limitsOn(browser))).status).toBe(200);
    expect(await counterOf(accountTime(owner.id))).toBe(limit - CALL_TIMEOUT_MS + 2000);
    const refused = await postPdf(key.secret, invoice(), limitsOn(browser));
    expect(refused.status).toBe(429);
    expect(browser.calls).toHaveLength(1);
    const error = await errorOf(refused);
    expect(error).toMatchObject({ code: 'rate_limited', details: { limit_ms: limit, scope: 'account', period_seconds: 86_400 } });
    expect(error.message).toContain(
      `This account has used its ${limit / 60_000} minutes of PDF browser time for today, or has less than the 75 seconds left that a new render holds while it runs. ` +
        'Renders that made a PDF and renders that failed both count, including failures of the renderer. New PDFs can be made again after 00:00 UTC (in ',
    );
    expect(error.message).toMatch(/\(in \d+ (h \d+ )?min\); stored PDFs keep working\. Signed PDF links are counted separately\.$/);
    expect(Math.abs(Number(refused.headers.get('retry-after')) - toMidnight())).toBeLessThanOrEqual(5);
    expect(error.details?.retry_after_seconds).toBe(Number(refused.headers.get('retry-after')));
    // A millisecond less than 75 s left is not enough either.
    const other = await createUser(plan);
    await preset(accountTime(other.id), limit - CALL_TIMEOUT_MS + 1);
    expect((await postPdf((await apiKeyFor(other.id)).secret, invoice(), limitsOn(browser))).status).toBe(429);
    expect(browser.calls).toHaveLength(1);
  });

  it.each(PLAN_LIMITS)('%s, signed links: all sites of the account share one budget, separate from POST /v1/pdf', async (plan, _limit, signed) => {
    const owner = await createUser(plan);
    const key = await apiKeyFor(owner.id);
    const site = await createSite(owner.id);
    const otherSite = await createSite(owner.id);
    await preset(sitesTime(owner.id), signed - CALL_TIMEOUT_MS);
    const browser = mockBrowser(() => pdfResponse('1-page', 1500));
    expect((await call(await signedPdfPath(site, 'invoice', { n: `${++seq}` }), {}, limitsOn(browser))).status).toBe(200);
    expect(await counterOf(sitesTime(owner.id))).toBe(signed - CALL_TIMEOUT_MS + 1500);
    for (const target of [site, otherSite]) {
      const refused = await call(await signedPdfPath(target, 'invoice', { n: `${++seq}` }), {}, limitsOn(browser));
      expect(refused.status).toBe(429);
      const error = await errorOf(refused);
      expect(error).toMatchObject({ code: 'rate_limited', details: { limit_ms: signed, scope: 'sites' } });
      expect(error.message).toContain(
        `The signed PDF links of this account's sites together have used their ${signed / 60_000} minutes of browser time for today, or have less than the 75 seconds left that a new render holds while it runs. New signed PDFs can be made again after 00:00 UTC (in `,
      );
      expect(error.message).toContain('stored PDFs keep working, and POST /v1/pdf is not affected.');
    }
    expect(browser.calls).toHaveLength(1);
    // The account's own POST /v1/pdf has its own budget.
    expect((await postPdf(key.secret, invoice(), limitsOn(browser))).status).toBe(200);
    expect(await counterOf(accountTime(owner.id))).toBe(1500);
  });
});

describe('the time is held before the browser runs, in the batch of the failed-render place', () => {
  it('concurrent requests cannot pass the budget: with room for 4 renders, 12 at once reach the browser 4 times', async () => {
    const owner = await createUser('pro');
    const key = await apiKeyFor(owner.id);
    const limit = PDF.maxBrowserMsPerDay.pro;
    await preset(accountTime(owner.id), limit - 4 * CALL_TIMEOUT_MS);
    const { browser, open } = gatedBrowser();
    // A remote D1's round trips, so that requests overlap at every step.
    const bindings = limitsOn(browser, { DB: slowDb(env.DB, 20) });
    let answered = 0;
    const requests = Array.from({ length: 12 }, () =>
      postPdf(key.secret, invoice(), bindings).then((response) => {
        answered += 1;
        return response;
      }),
    );
    for (let i = 0; i < 300 && answered < 8; i++) await sleep(20);
    expect(browser.calls).toHaveLength(4);
    expect(await placesOf(accountTime(owner.id))).toBe(4);
    // The 8 refused by the browser time left no failed-render place and no place among the renders at once behind
    // (the same batch takes those first, src/pdf/guard.ts reserveFailedRender): only the 4 running hold one.
    expect(await placesOf(`pdff:${owner.id}:${utcDay()}`)).toBe(4);
    expect(await placesOf(`pdfc:${owner.id}`)).toBe(4);
    open();
    const responses = await Promise.all(requests);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 200, 200, 200, ...Array.from({ length: 8 }, () => 429)]);
    // Refused while the 4 ran: a short wait that says why, not the day's end.
    const refused = responses.find((response) => response.status === 429)!;
    expect(refused.headers.get('retry-after')).toBe('5');
    const error = await errorOf(refused);
    expect(error).toMatchObject({ code: 'rate_limited', details: { limit_ms: limit, scope: 'account', running: 4, retry_after_seconds: 5 } });
    expect(error.message).toBe(
      `4 PDF renders are still running for this account. Each holds 75 seconds of today's ${limit / 60_000} minutes of PDF browser time until it ends, ` +
        'and with the time already used they leave less than the 75 seconds a new render holds. Retry in 5 s: a render that ends keeps only the time it used.',
    );
    expect(browser.calls).toHaveLength(4);
    // Each ended with its measured time, far less than the 75 s it held: room again.
    expect(await placesOf(accountTime(owner.id))).toBe(0);
    expect(await placesOf(`pdff:${owner.id}:${utcDay()}`)).toBe(0);
    expect(await placesOf(`pdfc:${owner.id}`)).toBe(0);
    const kept = await counterOf(accountTime(owner.id));
    expect(kept).toBeGreaterThanOrEqual(limit - 4 * CALL_TIMEOUT_MS);
    expect(kept).toBeLessThan(limit - 3 * CALL_TIMEOUT_MS);
    expect((await postPdf(key.secret, invoice(), limitsOn(browser))).status).toBe(200);
  }, 60_000);

  it('a render the batch refuses for browser time takes no failed-render place and no place among the renders at once: 25 retries, then a render once the time is free', async () => {
    const owner = await createUser('pro');
    const key = await apiKeyFor(owner.id);
    const limit = PDF.maxBrowserMsPerDay.pro;
    const failed = `pdff:${owner.id}:${utcDay()}`;
    // Room for 2 renders less a millisecond, and another render running: the read-only pre-check passes (it does not count
    // renders running), the batch refuses (kept + 2 x 75 s > limit), so the failed-render place and the place among the
    // renders at once it took must be undone. 25 retries: more than the Pro limit on renders at once (10), so a place
    // left behind by each refusal would turn the answer into the renders-at-once 429.
    await preset(accountTime(owner.id), limit - 2 * CALL_TIMEOUT_MS + 1);
    await liveHold(accountTime(owner.id));
    const browser = mockBrowser();
    for (let i = 0; i < 25; i++) {
      const refused = await postPdf(key.secret, invoice(), limitsOn(browser));
      expect(refused.status).toBe(429);
      expect(await errorOf(refused)).toMatchObject({ code: 'rate_limited', details: { limit_ms: limit, scope: 'account', running: 1, retry_after_seconds: 5 } });
      expect(await placesOf(failed)).toBe(0);
      expect(await placesOf(`pdfc:${owner.id}`)).toBe(0);
    }
    expect(await counterOf(failed)).toBe(0);
    expect(browser.calls).toEqual([]);
    // The other render ends having used nothing; the account renders again, its failed-render cap untouched.
    await run(env.DB, 'DELETE FROM tool_usage WHERE bucket = ?1', `${accountTime(owner.id)}:r:other`);
    expect((await postPdf(key.secret, invoice(), limitsOn(browser))).status).toBe(200);
    expect(await placesOf(failed)).toBe(0);
  });

  it('a signed link the batch refuses for browser time takes neither the site\'s nor the account\'s failed-render place, nor a place among the renders at once', async () => {
    const owner = await createUser('free');
    const site = await createSite(owner.id);
    const limit = PDF.maxSignedBrowserMsPerDay.free;
    await preset(sitesTime(owner.id), limit - 2 * CALL_TIMEOUT_MS + 1);
    await liveHold(sitesTime(owner.id));
    const browser = mockBrowser();
    for (let i = 0; i < 3; i++) {
      const refused = await call(await signedPdfPath(site, 'invoice', { n: `${++seq}` }), {}, limitsOn(browser));
      expect(refused.status).toBe(429);
      expect(await errorOf(refused)).toMatchObject({ code: 'rate_limited', details: { limit_ms: limit, scope: 'sites', running: 1 } });
      expect(await placesOf(`pdffs:${site.id}:${utcDay()}`)).toBe(0);
      expect(await placesOf(`pdffo:${owner.id}:${utcDay()}`)).toBe(0);
      expect(await placesOf(`pdfc:${owner.id}`)).toBe(0);
    }
    expect(browser.calls).toEqual([]);
  });

  it('the measured time replaces the 75 s held: held while the call runs, then exactly the browser time', async () => {
    const owner = await createUser('starter');
    const key = await apiKeyFor(owner.id);
    const { browser, open } = gatedBrowser(() => pdfResponse('1-page', 5000));
    const running = postPdf(key.secret, invoice(), limitsOn(browser));
    for (let i = 0; i < 100 && browser.calls.length < 1; i++) await sleep(20);
    expect(await placesOf(accountTime(owner.id))).toBe(1);
    expect(await counterOf(accountTime(owner.id))).toBe(0);
    open();
    expect((await running).status).toBe(200);
    expect(await placesOf(accountTime(owner.id))).toBe(0);
    expect(await counterOf(accountTime(owner.id))).toBe(5000);
  });

  it('identical requests at the same time hold the time once', async () => {
    const owner = await createUser('starter');
    const key = await apiKeyFor(owner.id);
    const body = invoice();
    const { browser, open } = gatedBrowser(() => pdfResponse('1-page', 1000));
    const requests = Array.from({ length: 5 }, () => postPdf(key.secret, body, limitsOn(browser)));
    for (let i = 0; i < 100 && browser.calls.length < 1; i++) await sleep(20);
    await sleep(200);
    expect(await placesOf(accountTime(owner.id))).toBe(1);
    open();
    expect((await Promise.all(requests)).map((response) => response.status)).toEqual([200, 200, 200, 200, 200]);
    expect(browser.calls).toHaveLength(1);
    expect(await counterOf(accountTime(owner.id))).toBe(1000);
  });
});

describe('every render that reaches the browser uses it, whatever its result', () => {
  it.each([
    ['a PDF', 200, () => pdfResponse('1-page', 3000)],
    ['Browser Run 503 (provider)', 500, () => browserErrorResponse(503, 'Service unavailable', 3000)],
    ['Browser Run 500 "Page crashed!" (provider)', 500, () => browserErrorResponse(500, 'Page crashed!', 3000)],
    ['Browser Run busy (429)', 429, () => browserErrorResponse(429, 'Too many requests', 3000)],
    ['a browser 422 (document)', 422, () => browserErrorResponse(422, 'Printing failed', 3000)],
    ['more than 50 pages (document)', 422, () => pdfResponse('51-pages', 3000)],
  ] as const)('%s -> HTTP %i, 3 s counted, nothing held', async (_label, status, respond) => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const owner = await createUser('pro');
    const key = await apiKeyFor(owner.id);
    const response = await postPdf(key.secret, invoice(), limitsOn(mockBrowser(respond as () => Response)));
    expect(response.status).toBe(status);
    expect(await counterOf(accountTime(owner.id))).toBe(3000);
    expect(await placesOf(accountTime(owner.id))).toBe(0);
  });

  it('an unreachable binding counts the measured length of the call', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const owner = await createUser('starter');
    const key = await apiKeyFor(owner.id);
    const down = mockBrowser(async () => {
      await sleep(60);
      throw new Error('network connection lost');
    });
    expect((await postPdf(key.secret, invoice(), limitsOn(down))).status).toBe(500);
    const kept = await counterOf(accountTime(owner.id));
    expect(kept).toBeGreaterThanOrEqual(50);
    expect(kept).toBeLessThan(CALL_TIMEOUT_MS);
    expect(await placesOf(accountTime(owner.id))).toBe(0);
  });

  it('a provider outage stops a Free account once its 15 minutes are used, until 00:00 UTC; renders that never reached the browser count nothing', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const owner = await createUser('free');
    const key = await apiKeyFor(owner.id);
    // Slow crashes of 60 s each (as X-Browser-Ms-Used), never counted as failed renders.
    const crash = mockBrowser(() => browserErrorResponse(500, 'Page crashed!', 60_000));
    const statuses: number[] = [];
    for (let i = 0; i < 15; i++) statuses.push((await postPdf(key.secret, invoice(), limitsOn(crash))).status);
    // After 14 x 60 s = 14 minutes, less than the 75 s a render holds is left: 429 until 00:00 UTC.
    expect(statuses).toEqual([...Array.from({ length: 14 }, () => 500), 429]);
    expect(crash.calls).toHaveLength(14);
    expect(await counterOf(accountTime(owner.id))).toBe(14 * 60_000);
    expect(await counterOf(`pdff:${owner.id}:${utcDay()}`)).toBe(0);

    // Refused before the browser (the Free render rate limit): nothing held, nothing counted.
    const fresh = await createUser('free');
    const deny = { limit: () => Promise.resolve({ success: false }) };
    const limited = await postPdf((await apiKeyFor(fresh.id)).secret, invoice(), limitsOn(crash, { RL_PDF_FREE: deny }));
    expect(limited.status).toBe(429);
    expect(await counterOf(accountTime(fresh.id))).toBe(0);
    expect(await placesOf(accountTime(fresh.id))).toBe(0);
  }, 60_000);

  it('a render cut off before it ends keeps its 75 s for the day', async () => {
    const owner = await createUser('starter');
    const key = await apiKeyFor(owner.id);
    const limit = PDF.maxBrowserMsPerDay.starter;
    await preset(accountTime(owner.id), limit - 2 * CALL_TIMEOUT_MS + 1);
    // With room for one more render, it renders...
    const control = await createUser('starter');
    await preset(accountTime(control.id), limit - 2 * CALL_TIMEOUT_MS + 1);
    expect((await postPdf((await apiKeyFor(control.id)).secret, invoice(), limitsOn(mockBrowser()))).status).toBe(200);
    // ... but not next to a place left by a request the runtime cut off (alive until a moment ago, never settled).
    await run(env.DB, 'INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, ?2, ?3)', `${accountTime(owner.id)}:r:cut-off`, Date.now() - 1, (utcDay() + 2) * DAY_MS);
    const browser = mockBrowser();
    const refused = await postPdf(key.secret, invoice(), limitsOn(browser));
    expect(refused.status).toBe(429);
    expect((await errorOf(refused)).message).toContain(`This account has used its ${limit / 60_000} minutes of PDF browser time for today`);
    expect(Number(refused.headers.get('retry-after'))).toBeGreaterThan(5);
    expect(browser.calls).toEqual([]);
  });

  it('the next UTC day starts afresh, and the cleanup removes a day\'s rows after it expires', async () => {
    const owner = await createUser('free');
    const key = await apiKeyFor(owner.id);
    const yesterday = utcDay() - 1;
    await run(env.DB, 'INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, ?2, ?3)', accountTime(owner.id, yesterday), PDF.maxBrowserMsPerDay.free * 2, (yesterday + 2) * DAY_MS);
    await run(env.DB, 'INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, ?2, ?3)', `${accountTime(owner.id, yesterday)}:r:cut-off`, Date.now() - DAY_MS, (yesterday + 2) * DAY_MS);
    expect((await postPdf(key.secret, invoice(), limitsOn(mockBrowser(() => pdfResponse('1-page', 700))))).status).toBe(200);
    expect(await counterOf(accountTime(owner.id))).toBe(700);
    await runCleanup(env, (utcDay() + 2) * DAY_MS + 1);
    expect(await counterOf(accountTime(owner.id))).toBe(0);
    expect(await counterOf(accountTime(owner.id, yesterday))).toBe(0);
    expect(await placesOf(accountTime(owner.id, yesterday))).toBe(0);
  });
});

describe('HEAD of a signed link reads it and holds nothing', () => {
  it('429 once the signed links\' time is used; nothing held or counted; 200 before', async () => {
    const owner = await createUser('free');
    const site = await createSite(owner.id);
    const browser = mockBrowser();
    const link = await signedPdfPath(site, 'invoice', { n: `${++seq}` });
    expect((await call(link, { method: 'HEAD' }, limitsOn(browser))).status).toBe(200);
    expect(await placesOf(sitesTime(owner.id))).toBe(0);
    await preset(sitesTime(owner.id), PDF.maxSignedBrowserMsPerDay.free - CALL_TIMEOUT_MS + 1);
    const head = await call(link, { method: 'HEAD' }, limitsOn(browser));
    expect(head.status).toBe(429);
    expect(Math.abs(Number(head.headers.get('retry-after')) - toMidnight())).toBeLessThanOrEqual(5);
    expect((await call(link, {}, limitsOn(browser))).status).toBe(429);
    expect(await placesOf(sitesTime(owner.id))).toBe(0);
    expect(await counterOf(sitesTime(owner.id))).toBe(PDF.maxSignedBrowserMsPerDay.free - CALL_TIMEOUT_MS + 1);
    expect(browser.calls).toEqual([]);
  });
});

describe('who it applies to', () => {
  it('the free tools (the dashboard\'s Bulk preview included) are not affected and use no account\'s time', async () => {
    const before = await first<{ n: number }>(env.DB, "SELECT COUNT(*) AS n FROM tool_usage WHERE bucket LIKE 'pdfbt%'");
    const browser = mockBrowser(() => pdfResponse('1-page', 60_000));
    const response = await postTool({ tool: 'html-to-pdf', html: `<p>Preview ${++seq}</p>` }, limitsOn(browser), { 'cf-connecting-ip': `203.0.113.${(seq % 200) + 20}` });
    expect(response.status).toBe(200);
    expect(browser.calls).toHaveLength(1);
    expect(await first<{ n: number }>(env.DB, "SELECT COUNT(*) AS n FROM tool_usage WHERE bucket LIKE 'pdfbt%'")).toEqual(before);
  });

  it('a Free account that holds top-up images has the Free values; Starter renders with the same time used', async () => {
    const used = PDF.maxBrowserMsPerDay.free - CALL_TIMEOUT_MS + 1;
    const holder = await createUser('free');
    await addTopup(holder.id);
    await preset(accountTime(holder.id), used);
    const browser = mockBrowser();
    const refused = await postPdf((await apiKeyFor(holder.id)).secret, invoice(), limitsOn(browser));
    expect(refused.status).toBe(429);
    expect(await errorOf(refused)).toMatchObject({ details: { limit_ms: PDF.maxBrowserMsPerDay.free, scope: 'account' } });
    const site = await createSite(holder.id);
    await preset(sitesTime(holder.id), PDF.maxSignedBrowserMsPerDay.free - CALL_TIMEOUT_MS + 1);
    expect((await call(await signedPdfPath(site, 'invoice', { n: `${++seq}` }), {}, limitsOn(browser))).status).toBe(429);
    expect(browser.calls).toEqual([]);
    const starter = await createUser('starter');
    await preset(accountTime(starter.id), used);
    expect((await postPdf((await apiKeyFor(starter.id)).secret, invoice(), limitsOn(browser))).status).toBe(200);
  });

  it('bulk rows count on the account, and a row past it fails with that message, without rendering or using an image', async () => {
    const realRender: BatchRender = async (bindings, request) => {
      const job = await batchPdfJob(bindings.DB, request.user, request.batch, request.row, request.data, request.verification);
      return batchRenderResult(await getPdf(bindings, request.background, { user: request.user, job, source: 'batch', siteId: null }, { now: request.now, withBody: false }));
    };
    const user = await createUser('free');
    const { batch } = await storeBatch({ template: 'invoice', rows: [{ invoice_number: 'R-1' }, { invoice_number: 'R-2' }] }, { user });
    const browser = mockBrowser(() => pdfResponse('1-page', 4000));
    const bindings = batchEnv({ BROWSER: browser.binding, RATE_LIMITS_DISABLED: '0', RL_IP: allowAll, RL_KEY: allowAll, RL_PDF_KEY: allowAll, RL_PDF_FREE: allowAll, RL_TOOLS_PDF: allowAll });
    await deliver([{ id: 'b0', body: messageFor(batch.id, [0]) }], { render: realRender }, bindings);
    expect(await counterOf(accountTime(user.id))).toBe(4000);
    // The account's POST /v1/pdf and bulk rows share the budget: now it is used up.
    await preset(accountTime(user.id), PDF.maxBrowserMsPerDay.free - CALL_TIMEOUT_MS + 1);
    const used = (await usageOf(user.id)).used;
    const { result } = await deliver([{ id: 'b1', body: messageFor(batch.id, [1]) }], { render: realRender }, bindings);
    expect(result.explicitAcks).toEqual(['b1']);
    expect(result.retryMessages).toEqual([]);
    const rows = await listBatchRows(env.DB, batch.id, { limit: 5 });
    expect(rows.map((row) => row.status)).toEqual(['done', 'failed']);
    expect(rows[1]!.error?.code).toBe('rate_limited');
    expect(rows[1]!.error?.message).toContain(`This account has used its ${PDF.maxBrowserMsPerDay.free / 60_000} minutes of PDF browser time for today`);
    expect(rows[1]!.creditsUsed ?? 0).toBe(0);
    expect(browser.calls).toHaveLength(1);
    expect((await usageOf(user.id)).used).toBe(used);
  });
});
