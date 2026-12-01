// PDF renders at once per account (PDF.maxRendersInFlight, src/pdf/guard.ts, the owner's decision of 2026-12-01): 3 on
// Free (top-up holders included) and 10 on Starter and Pro, shared by POST /v1/pdf, bulk rows and the signed links of all
// of the account's sites. A place is taken right before the browser call, in the batch of the failed-render places, freed
// on every way out, and stops counting after PDF_PENDING_STALE_MS when its render was cut off. Identical requests, HEAD
// of a signed link and the free tools take none; a bulk row over the limit goes back to the queue without using a try.
import { createExecutionContext, createMessageBatch, getQueueResult } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PLANS } from '../src/billing/plans';
import { BATCH, DAY_MS, PDF } from '../src/config';
import { first, run } from '../src/db/client';
import worker from '../src/index';
import { PDF_PENDING_STALE_MS } from '../src/lib/quota';
import { resetFreeBrake } from '../src/pdf/guard';
import type { BatchQueueMessage, Env } from '../src/types';
import { apiKeyFor, bearer, call, createSite, createUser, errorOf, setUsed, usageOf } from './app-helpers';
import { certificateRows, QUEUE_NAME, recordingQueue } from './batch-helpers';
import { browserErrorResponse, counterOf, limitsOn, mockBrowser, pdfResponse, postPdf, postTool, signedPdfPath, slowDb, utcDay, type MockBrowser } from './pdf-helpers';

beforeEach(() => {
  resetFreeBrake();
});

afterEach(() => {
  vi.restoreAllMocks();
});

let seq = 0;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const invoice = (): Record<string, unknown> => ({ template: 'invoice', data: { seller_name: 'Fernhill', invoice_number: `AT-${++seq}`, items: [{ description: 'x', amount: '1' }] } });

const message = (limit: number): string =>
  `${limit} PDF renders are already running for this account, the most that may run at once on your plan. Retry in a few seconds: a render that ends frees its place.`;

/** A browser that holds every call until open() (then answers with `respond`). */
function gated(respond: () => Response | Promise<Response> = () => pdfResponse('1-page', 0)): { browser: MockBrowser; open: () => void } {
  let open: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (open = resolve));
  const browser = mockBrowser(async () => {
    await gate;
    return respond();
  });
  return { browser, open: () => open() };
}

async function until(condition: () => boolean): Promise<void> {
  for (let i = 0; i < 300 && !condition(); i++) await sleep(20);
}

/** The account's places among the renders at once that still count (alive). */
async function placesAlive(userId: string, now: number = Date.now()): Promise<number> {
  const row = await first<{ n: number }>(env.DB, 'SELECT COUNT(*) AS n FROM tool_usage WHERE bucket > ?1 AND bucket < ?2 AND count > ?3', `pdfc:${userId}:r:`, `pdfc:${userId}:r;`, now);
  return row?.n ?? 0;
}

/** The account's places under its failed-render cap (POST /v1/pdf and bulk rows), alive or not. */
async function failedRenderPlaces(userId: string): Promise<number> {
  const counter = `pdff:${userId}:${utcDay()}`;
  const row = await first<{ n: number }>(env.DB, 'SELECT COUNT(*) AS n FROM tool_usage WHERE bucket > ?1 AND bucket < ?2', `${counter}:r:`, `${counter}:r;`);
  return row?.n ?? 0;
}

/** `n` places of renders running elsewhere (alive for another minute). */
async function presetPlaces(userId: string, n: number): Promise<void> {
  for (let i = 0; i < n; i++) {
    const alive = Date.now() + 60_000;
    await run(env.DB, 'INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, ?2, ?2)', `pdfc:${userId}:r:preset-${++seq}`, alive);
  }
}

async function giveTopup(userId: string): Promise<void> {
  const now = Date.now();
  await run(
    env.DB,
    'INSERT INTO topups (id, user_id, paddle_transaction_id, images, remaining, created_at, expires_at) VALUES (?1, ?2, ?3, 1000, 1000, ?4, ?5)',
    `tu_inflight${++seq}`,
    userId,
    `txn_inflight${seq}`,
    now,
    now + 365 * DAY_MS,
  );
}

async function expectRendersAtOnce(response: Response, limit: number): Promise<void> {
  expect(response.status).toBe(429);
  expect(response.headers.get('retry-after')).toBe('5');
  const error = await errorOf(response);
  expect(error.code).toBe('rate_limited');
  expect(error.message).toBe(message(limit));
  expect(error.details).toEqual({ limit, retry_after_seconds: 5 });
}

describe('the limit per plan', () => {
  it('is 3 on Free, top-up holders included, and 10 on Starter and Pro (src/config.ts)', () => {
    expect(PDF.maxRendersInFlight).toEqual({ free: 3, paid: 10 });
  });

  it.each([
    ['free', false, PDF.maxRendersInFlight.free],
    ['free', true, PDF.maxRendersInFlight.free],
    ['starter', false, PDF.maxRendersInFlight.paid],
    ['pro', false, PDF.maxRendersInFlight.paid],
  ] as const)('%s (top-up: %s): exactly %i renders reach the browser at once, the next answers 429 for 5 s', async (plan, topup, limit) => {
    const owner = await createUser(plan);
    if (topup) await giveTopup(owner.id);
    const key = await apiKeyFor(owner.id);
    const { browser, open } = gated();
    const running = Array.from({ length: limit }, () => postPdf(key.secret, invoice(), limitsOn(browser)));
    await until(() => browser.calls.length >= limit);
    expect(browser.calls).toHaveLength(limit);
    expect(await placesAlive(owner.id)).toBe(limit);

    // Refused requests go to a browser that answers at once, so a wrong pass shows as a call there, not as a hang.
    const extra = mockBrowser();
    await expectRendersAtOnce(await postPdf(key.secret, invoice(), limitsOn(extra)), limit);
    expect(extra.calls).toEqual([]);
    expect(browser.calls).toHaveLength(limit);
    // A short wait, not a failure: nothing is counted or charged, and the refused request holds no failed-render place.
    expect(await counterOf(`pdff:${owner.id}:${utcDay()}`)).toBe(0);
    expect(await failedRenderPlaces(owner.id)).toBe(limit);

    open();
    expect((await Promise.all(running)).map((response) => response.status)).toEqual(Array(limit).fill(200));
    expect(await placesAlive(owner.id)).toBe(0);
    expect((await postPdf(key.secret, invoice(), limitsOn(mockBrowser()))).status).toBe(200);
    expect(await placesAlive(owner.id)).toBe(0);
  });

  it('requests sent at the same time cannot pass it together: 8 at once on Free, with a slow database, 3 reach the browser', async () => {
    const owner = await createUser('free');
    const key = await apiKeyFor(owner.id);
    const { browser, open } = gated();
    const bindings = limitsOn(browser, { DB: slowDb(env.DB, 40) });
    const responses = Array.from({ length: 8 }, () => postPdf(key.secret, invoice(), bindings));
    await until(() => browser.calls.length >= PDF.maxRendersInFlight.free);
    await sleep(1500);
    const reached = browser.calls.length;
    open();
    const settled = await Promise.all(responses);
    expect(reached).toBe(PDF.maxRendersInFlight.free);
    const statuses = settled.map((response) => response.status).sort();
    expect(statuses).toEqual([200, 200, 200, 429, 429, 429, 429, 429]);
    for (const response of settled.filter((r) => r.status === 429)) expect((await errorOf(response)).message).toBe(message(PDF.maxRendersInFlight.free));
    expect(await placesAlive(owner.id)).toBe(0);
    expect(await failedRenderPlaces(owner.id)).toBe(0);
    expect(await counterOf(`pdff:${owner.id}:${utcDay()}`)).toBe(0);
  });
});

describe('one limit for the API, the signed links of all sites and bulk rows', () => {
  async function consume(bindings: Env, bodies: BatchQueueMessage[], attempts = 1) {
    const batch = createMessageBatch<BatchQueueMessage>(
      QUEUE_NAME,
      bodies.map((body, i) => ({ id: `m${i}`, timestamp: new Date(), attempts, body })),
    );
    // getQueueResult has no delays: the retry() calls are read from the messages themselves.
    const retries = batch.messages.map((m) => vi.spyOn(m, 'retry'));
    const ctx = createExecutionContext();
    await worker.queue!(batch as MessageBatch<BatchQueueMessage>, bindings, ctx);
    const result = await getQueueResult(batch, ctx);
    const retryMessages = result.retryMessages.map(({ msgId }) => ({ msgId, delaySeconds: retries[Number(msgId.slice(1))]!.mock.calls[0]?.[0]?.delaySeconds }));
    return { ...result, retryMessages };
  }

  async function bulkSetup(secret: string, browser: MockBrowser) {
    const queue = recordingQueue<BatchQueueMessage>();
    const bindings = limitsOn(browser, { PDF_ENABLED: 'true', BATCH_ENABLED: 'true', BATCH_QUEUE: queue } as Partial<Env>);
    const response = await call(
      '/v1/batches',
      { method: 'POST', headers: { ...bearer(secret), 'content-type': 'application/json' }, body: JSON.stringify({ template: 'certificate', rows: certificateRows(1), verify: false }) },
      bindings,
    );
    expect(response.status, await response.clone().text()).toBe(202);
    const { id } = (await response.json()) as { id: string };
    const messages = queue.sent.map((sent) => sent.body);
    const row = () => first<{ status: string; attempts: number; error_code: string | null }>(env.DB, 'SELECT status, attempts, error_code FROM batch_rows WHERE batch_id = ?1 AND idx = 0', id);
    return { id, queue, bindings, messages, row };
  }

  it('Free: one API render and signed links of two sites hold the 3 places; the API, a signed link and a bulk row then wait', async () => {
    const owner = await createUser('free');
    const key = await apiKeyFor(owner.id);
    const [siteA, siteB] = [await createSite(owner.id), await createSite(owner.id)];
    const { browser, open } = gated();
    const running = [
      postPdf(key.secret, invoice(), limitsOn(browser)),
      call(await signedPdfPath(siteA!, 'invoice', { n: `${++seq}` }), {}, limitsOn(browser)),
      call(await signedPdfPath(siteB!, 'invoice', { n: `${++seq}` }), {}, limitsOn(browser)),
    ];
    await until(() => browser.calls.length >= 3);
    expect(browser.calls).toHaveLength(3);

    const extra = mockBrowser();
    await expectRendersAtOnce(await postPdf(key.secret, invoice(), limitsOn(extra)), 3);
    await expectRendersAtOnce(await call(await signedPdfPath(siteA!, 'invoice', { n: `${++seq}` }), {}, limitsOn(extra)), 3);
    await expectRendersAtOnce(await call(await signedPdfPath(siteB!, 'invoice', { n: `${++seq}` }), {}, limitsOn(extra)), 3);

    // A bulk row: back to the queue after the limit's Retry-After, without using one of its tries; nothing charged.
    const usedBefore = (await usageOf(owner.id)).used;
    const bulk = await bulkSetup(key.secret, extra);
    const first1 = await consume(bulk.bindings, bulk.messages);
    expect(first1.retryMessages).toEqual([{ msgId: 'm0', delaySeconds: 5 }]);
    expect(first1.explicitAcks).toEqual([]);
    expect(await bulk.row()).toEqual({ status: 'queued', attempts: 0, error_code: 'rate_limited' });
    expect(browser.calls).toHaveLength(3);
    expect(extra.calls).toEqual([]);
    expect((await usageOf(owner.id)).used).toBe(usedBefore);
    expect(await counterOf(`pdff:${owner.id}:${utcDay()}`)).toBe(0);

    open();
    expect((await Promise.all(running)).map((response) => response.status)).toEqual([200, 200, 200]);
    expect(await placesAlive(owner.id)).toBe(0);
    const again = await consume(bulk.bindings, bulk.messages, 2);
    expect(again.explicitAcks).toEqual(['m0']);
    expect(await bulk.row()).toMatchObject({ status: 'done', attempts: 1 });
    expect(extra.calls).toHaveLength(1);
  });

  it('a bulk row that meets the limit on its message\'s last delivery goes back as a new message, never failed', async () => {
    const owner = await createUser('starter');
    const key = await apiKeyFor(owner.id);
    await presetPlaces(owner.id, PDF.maxRendersInFlight.paid);
    const browser = mockBrowser();
    const bulk = await bulkSetup(key.secret, browser);
    const sentBefore = bulk.queue.sent.length;
    const last = await consume(bulk.bindings, bulk.messages, BATCH.queueMaxRetries + 1);
    expect(last.explicitAcks).toEqual(['m0']);
    expect(last.retryMessages).toEqual([]);
    expect(bulk.queue.sent.slice(sentBefore)).toEqual([{ body: { batchId: bulk.id, rows: [0], attempt: 1 }, delaySeconds: 5 }]);
    expect(await bulk.row()).toEqual({ status: 'queued', attempts: 0, error_code: 'rate_limited' });
    expect(browser.calls).toEqual([]);
  });

  it('a bulk row that meets the limit many times keeps all of its tries for real failures', async () => {
    const owner = await createUser('pro');
    const key = await apiKeyFor(owner.id);
    await presetPlaces(owner.id, PDF.maxRendersInFlight.paid);
    const browser = mockBrowser();
    const bulk = await bulkSetup(key.secret, browser);
    for (let delivery = 1; delivery <= BATCH.maxRowAttempts + 1; delivery++) {
      expect((await consume(bulk.bindings, bulk.messages, delivery)).retryMessages).toEqual([{ msgId: 'm0', delaySeconds: 5 }]);
    }
    expect(await bulk.row()).toEqual({ status: 'queued', attempts: 0, error_code: 'rate_limited' });
    await run(env.DB, 'DELETE FROM tool_usage WHERE bucket > ?1 AND bucket < ?2', `pdfc:${owner.id}:r:`, `pdfc:${owner.id}:r;`);
    expect((await consume(bulk.bindings, bulk.messages, BATCH.maxRowAttempts + 2)).explicitAcks).toEqual(['m0']);
    expect(await bulk.row()).toMatchObject({ status: 'done', attempts: 1 });
  });
});

describe('a place is freed on every way out', () => {
  // A Free account with 2 of its 3 places held elsewhere: a leaked place would refuse the request after it.
  it.each([
    ['a PDF', 200, () => pdfResponse('1-page', 0)],
    ['a document failure (kept as a failed render)', 422, () => pdfResponse('51-pages', 0)],
    ['a provider failure (given back)', 500, () => browserErrorResponse(503, 'Service unavailable', null)],
    ['Browser Run busy (given back)', 429, () => browserErrorResponse(429, 'Too many requests', null)],
    ['an unreachable binding (the call threw)', 500, () => Promise.reject(new Error('network connection lost'))],
  ] as const)('after %s (HTTP %i) the next request renders', async (_label, status, respond) => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const owner = await createUser('free');
    const key = await apiKeyFor(owner.id);
    await presetPlaces(owner.id, PDF.maxRendersInFlight.free - 1);
    const browser = mockBrowser(respond as () => Response);
    expect((await postPdf(key.secret, invoice(), limitsOn(browser))).status).toBe(status);
    expect(browser.calls).toHaveLength(1);
    expect(await placesAlive(owner.id)).toBe(PDF.maxRendersInFlight.free - 1);
    expect((await postPdf(key.secret, invoice(), limitsOn(mockBrowser()))).status).toBe(200);
    expect(await placesAlive(owner.id)).toBe(PDF.maxRendersInFlight.free - 1);
  });

  it('after an error thrown once the browser has answered (the charge failed)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const owner = await createUser('free');
    const key = await apiKeyFor(owner.id);
    await presetPlaces(owner.id, PDF.maxRendersInFlight.free - 1);
    const failingCharge = new Proxy(env.DB, {
      get(target, prop) {
        const value = Reflect.get(target, prop, target);
        if (prop === 'prepare') {
          return (sql: string) => {
            if (sql.includes("SET charged_to = 'plan'")) throw new Error('D1 is down');
            return target.prepare(sql);
          };
        }
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    const browser = mockBrowser();
    expect((await postPdf(key.secret, invoice(), limitsOn(browser, { DB: failingCharge }))).status).toBe(500);
    expect(browser.calls).toHaveLength(1);
    expect(await placesAlive(owner.id)).toBe(PDF.maxRendersInFlight.free - 1);
    expect((await postPdf(key.secret, invoice(), limitsOn(mockBrowser()))).status).toBe(200);
  });

  it('after a 402 once rendered (the PDF needed more images than were left)', async () => {
    const owner = await createUser('free');
    const key = await apiKeyFor(owner.id);
    await presetPlaces(owner.id, PDF.maxRendersInFlight.free - 1);
    await setUsed(owner, PLANS.free.monthlyImages - PDF.baseUnits);
    const twelve = mockBrowser(() => pdfResponse('12-pages', 0));
    expect((await postPdf(key.secret, invoice(), limitsOn(twelve))).status).toBe(402);
    expect(await counterOf(`pdff:${owner.id}:${utcDay()}`)).toBe(1);
    expect(await placesAlive(owner.id)).toBe(PDF.maxRendersInFlight.free - 1);
    expect((await postPdf(key.secret, invoice(), limitsOn(mockBrowser()))).status).toBe(200);
  });

  it('a render cut off before it ended stops holding its place after PDF_PENDING_STALE_MS, not at the day\'s end', async () => {
    const owner = await createUser('free');
    const key = await apiKeyFor(owner.id);
    const { browser, open } = gated();
    const hung = Array.from({ length: PDF.maxRendersInFlight.free }, () => postPdf(key.secret, invoice(), limitsOn(browser)));
    await until(() => browser.calls.length >= PDF.maxRendersInFlight.free);
    await expectRendersAtOnce(await postPdf(key.secret, invoice(), limitsOn(mockBrowser())), PDF.maxRendersInFlight.free);
    // Their requests never end (as if cut off): once the stale window is over, their places no longer count.
    const real = Date.now.bind(Date);
    const spy = vi.spyOn(Date, 'now').mockImplementation(() => real() + PDF_PENDING_STALE_MS - 2_000);
    expect((await postPdf(key.secret, invoice(), limitsOn(mockBrowser()))).status).toBe(429);
    spy.mockImplementation(() => real() + PDF_PENDING_STALE_MS + 1_000);
    const fresh = mockBrowser();
    expect((await postPdf(key.secret, invoice(), limitsOn(fresh))).status).toBe(200);
    expect(fresh.calls).toHaveLength(1);
    spy.mockRestore();
    open();
    await Promise.all(hung);
  });
});

describe('what takes no place', () => {
  it('identical requests at the same time: one renders, the others wait for it and are not refused', async () => {
    const owner = await createUser('free');
    const key = await apiKeyFor(owner.id);
    await presetPlaces(owner.id, PDF.maxRendersInFlight.free - 1);
    const { browser, open } = gated();
    const body = invoice();
    const identical = Array.from({ length: 5 }, () => postPdf(key.secret, body, limitsOn(browser)));
    await until(() => browser.calls.length >= 1);
    await sleep(600);
    expect(browser.calls).toHaveLength(1);
    expect(await placesAlive(owner.id)).toBe(PDF.maxRendersInFlight.free);
    open();
    expect((await Promise.all(identical)).map((response) => response.status)).toEqual([200, 200, 200, 200, 200]);
    expect(browser.calls).toHaveLength(1);
    expect(await placesAlive(owner.id)).toBe(PDF.maxRendersInFlight.free - 1);
  });

  it('HEAD of a signed link never takes one and is not refused by the limit; the GET is', async () => {
    const owner = await createUser('free');
    const site = await createSite(owner.id);
    await presetPlaces(owner.id, PDF.maxRendersInFlight.free);
    const link = await signedPdfPath(site, 'invoice', { n: `${++seq}` });
    const browser = mockBrowser();
    expect((await call(link, { method: 'HEAD' }, limitsOn(browser))).status).toBe(200);
    expect(await placesAlive(owner.id)).toBe(PDF.maxRendersInFlight.free);
    await expectRendersAtOnce(await call(link, {}, limitsOn(browser)), PDF.maxRendersInFlight.free);
    expect(browser.calls).toEqual([]);
  });

  it('the free tools (no account) are not under it: 4 at once from 4 networks all render', async () => {
    const { browser, open } = gated();
    const before = await first<{ n: number }>(env.DB, "SELECT COUNT(*) AS n FROM tool_usage WHERE bucket LIKE 'pdfc:%'");
    const tools = Array.from({ length: 4 }, (_, i) =>
      postTool({ tool: 'invoice', data: { seller_name: `Tool ${++seq}` } }, limitsOn(browser), { 'cf-connecting-ip': `198.51.100.${200 + (seq % 50) + i}` }),
    );
    await until(() => browser.calls.length >= 4);
    expect(browser.calls).toHaveLength(4);
    expect(await first<{ n: number }>(env.DB, "SELECT COUNT(*) AS n FROM tool_usage WHERE bucket LIKE 'pdfc:%'")).toEqual(before);
    open();
    expect((await Promise.all(tools)).map((response) => response.status)).toEqual([200, 200, 200, 200]);
  });

  it('a request refused before the browser (402, the failed-render cap) never holds one', async () => {
    const owner = await createUser('free');
    const key = await apiKeyFor(owner.id);
    await setUsed(owner, PLANS.free.monthlyImages);
    const browser = mockBrowser();
    expect((await postPdf(key.secret, invoice(), limitsOn(browser))).status).toBe(402);
    const other = await createUser('free');
    const otherKey = await apiKeyFor(other.id);
    await run(env.DB, 'INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, ?2, ?3)', `pdff:${other.id}:${utcDay()}`, PDF.maxFailedRendersPerDay.free, (utcDay() + 2) * DAY_MS);
    expect((await postPdf(otherKey.secret, invoice(), limitsOn(browser))).status).toBe(429);
    expect(await placesAlive(owner.id)).toBe(0);
    expect(await placesAlive(other.id)).toBe(0);
    expect(browser.calls).toEqual([]);
  });
});
