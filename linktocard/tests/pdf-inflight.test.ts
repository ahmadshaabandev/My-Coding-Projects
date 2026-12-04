// PDF renders at once per account (PDF.maxRendersInFlight, src/pdf/guard.ts, the owner's decision of 2026-12-01): 3 on
// Free (top-up holders included) and 10 on Starter and Pro, shared by POST /v1/pdf, bulk rows and the signed links of all
// of the account's sites. A place is taken in the batch of the failed-render places and the browser time (in that order),
// before the Free render rate limit, the template and the image downloads (the base order, the lead's design decision of
// the integration), freed on every way out, and stops counting after PDF_PENDING_STALE_MS from the reservation when its
// render was cut off. Identical requests, HEAD of a signed link and the free tools take none; a bulk row over the limit
// goes back to the queue without using a try.
import { createExecutionContext, createMessageBatch, getQueueResult } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PLANS } from '../src/billing/plans';
import { BATCH, DAY_MS, PDF, RATE_LIMITS } from '../src/config';
import { first, run } from '../src/db/client';
import worker from '../src/index';
import { PDF_PENDING_STALE_MS } from '../src/lib/quota';
import { batchPdfJob, batchRenderResult } from '../src/batch/render';
import type { BatchRender } from '../src/batch/types';
import { resetFreeBrake } from '../src/pdf/guard';
import { parsePdfRequest } from '../src/pdf/input';
import { CALL_TIMEOUT_MS } from '../src/pdf/render';
import { getPdf } from '../src/pdf/service';
import type { BatchQueueMessage, Env, RateLimitBinding } from '../src/types';
import { apiKeyFor, bearer, call, createSite, createUser, dohAnswer, errorOf, requestUrl, setUsed, usageOf, userRow } from './app-helpers';
import { batchEnv, certificateRows, deliver, messageFor, QUEUE_NAME, recordingQueue, storeBatch } from './batch-helpers';
import { allowAll, browserErrorResponse, counterOf, limitsOn, mockBrowser, pdfResponse, postPdf, postTool, signedPdfPath, slowDb, utcDay, type MockBrowser } from './pdf-helpers';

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

/** The places of renders under any counter (running, or cut off and never settled), e.g. the browser time "pdfbt:<id>:<day>". */
async function counterPlaces(counter: string): Promise<number> {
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

  it('a bulk row and two API renders hold a Free account\'s 3 places: a further API request and a signed link are refused, nothing counted', async () => {
    const owner = await createUser('free');
    const key = await apiKeyFor(owner.id);
    const site = await createSite(owner.id);
    const { browser, open } = gated();
    const bulk = await bulkSetup(key.secret, browser);
    const delivering = consume(bulk.bindings, bulk.messages);
    await until(() => browser.calls.length >= 1);
    expect(await placesAlive(owner.id)).toBe(1);
    const running = [postPdf(key.secret, invoice(), limitsOn(browser)), postPdf(key.secret, invoice(), limitsOn(browser))];
    await until(() => browser.calls.length >= 3);
    expect(browser.calls).toHaveLength(3);
    expect(await placesAlive(owner.id)).toBe(3);

    const extra = mockBrowser();
    await expectRendersAtOnce(await postPdf(key.secret, invoice(), limitsOn(extra)), 3);
    await expectRendersAtOnce(await call(await signedPdfPath(site, 'invoice', { n: `${++seq}` }), {}, limitsOn(extra)), 3);
    expect(extra.calls).toEqual([]);
    expect(await counterOf(`pdff:${owner.id}:${utcDay()}`)).toBe(0);

    open();
    expect((await Promise.all(running)).map((response) => response.status)).toEqual([200, 200]);
    expect((await delivering).explicitAcks).toEqual(['m0']);
    expect(await bulk.row()).toMatchObject({ status: 'done', attempts: 1 });
    expect(await placesAlive(owner.id)).toBe(0);
  });

  it('a bulk row refused at the limit is not paced (no minRowMs wait: nothing reached the browser); a row that renders is', async () => {
    const realRender: BatchRender = async (bindings, request) => {
      const job = await batchPdfJob(bindings.DB, request.user, request.batch, request.row, request.data, request.verification);
      return batchRenderResult(await getPdf(bindings, request.background, { user: request.user, job, source: 'batch', siteId: null }, { now: request.now, withBody: false }));
    };
    const user = await createUser('starter');
    await presetPlaces(user.id, PDF.maxRendersInFlight.paid);
    const { batch } = await storeBatch({ template: 'invoice', rows: [{ invoice_number: `P-${++seq}` }] }, { user });
    const browser = mockBrowser();
    const bindings = batchEnv({ BROWSER: browser.binding, RATE_LIMITS_DISABLED: '0', RL_IP: allowAll, RL_KEY: allowAll, RL_PDF_KEY: allowAll, RL_PDF_FREE: allowAll, RL_TOOLS_PDF: allowAll });
    const waits: number[] = [];
    const sleep = async (ms: number): Promise<void> => {
      waits.push(ms);
    };
    const settings = { ...BATCH };
    expect(settings.minRowMs).toBeGreaterThan(0);
    const refused = await deliver([{ id: 'p0', body: messageFor(batch.id, [0]) }], { render: realRender, sleep, settings }, bindings);
    expect(refused.result.retryMessages).toHaveLength(1);
    expect(browser.calls).toEqual([]);
    expect(waits).toEqual([]);
    // Once a place is free, the row renders, and that row is paced.
    await run(env.DB, 'DELETE FROM tool_usage WHERE bucket > ?1 AND bucket < ?2', `pdfc:${user.id}:r:`, `pdfc:${user.id}:r;`);
    const rendered = await deliver([{ id: 'p0', body: messageFor(batch.id, [0]), attempts: 2 }], { render: realRender, sleep, settings }, bindings);
    expect(rendered.result.explicitAcks).toEqual(['p0']);
    expect(browser.calls).toHaveLength(1);
    expect(waits).toHaveLength(1);
    expect(waits[0]).toBeGreaterThan(0);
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


/** RL_PDF_FREE as a counter: allows `limit` requests in all, then refuses (the window never ends within a test). */
function countingLimiter(limit: number = RATE_LIMITS.RL_PDF_FREE.limit): RateLimitBinding & { calls: number } {
  const limiter = {
    calls: 0,
    limit: async () => ({ success: ++limiter.calls <= limit }),
  };
  return limiter;
}

const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));

/** Remote images from cdn.example.com: counts the downloads; each waits for `hold` when given, and answers `status`. */
function imageHost(hold: Promise<void> | null = null, status = 200): { fetched: string[] } {
  const fetched: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = requestUrl(input);
    if (url.hostname === 'cloudflare-dns.com') return dohAnswer(url);
    if (url.hostname === 'cdn.example.com') {
      fetched.push(url.href);
      if (hold) await hold;
      if (status !== 200) return new Response('not found', { status });
      return new Response(PNG.slice(), { headers: { 'content-type': 'image/png' } });
    }
    throw new Error(`unexpected request ${url.href}`);
  });
  return { fetched };
}

const withImage = (name: string): Record<string, unknown> => ({ html: '<p>{{n}}</p><img src="{{logo}}">', data: { n: `${++seq}`, logo: `https://cdn.example.com/${name}-${seq}.png` } });

describe('the Free render rate limit (RL_PDF_FREE) and the limit on renders at once', () => {
  it('a Free request refused at the limit on renders at once uses no RL_PDF_FREE request (API and signed links)', async () => {
    const owner = await createUser('free');
    const key = await apiKeyFor(owner.id);
    const site = await createSite(owner.id);
    await presetPlaces(owner.id, PDF.maxRendersInFlight.free);
    const limiter = countingLimiter();
    const browser = mockBrowser();
    // More refusals than RL_PDF_FREE allows in its window: none of them may use it up.
    for (let i = 0; i < RATE_LIMITS.RL_PDF_FREE.limit + 2; i++) {
      await expectRendersAtOnce(await postPdf(key.secret, invoice(), limitsOn(browser, { RL_PDF_FREE: limiter })), PDF.maxRendersInFlight.free);
    }
    await expectRendersAtOnce(await call(await signedPdfPath(site, 'invoice', { n: `${++seq}` }), {}, limitsOn(browser, { RL_PDF_FREE: limiter })), PDF.maxRendersInFlight.free);
    expect(limiter.calls).toBe(0);
    expect(browser.calls).toEqual([]);
    await run(env.DB, 'DELETE FROM tool_usage WHERE bucket > ?1 AND bucket < ?2', `pdfc:${owner.id}:r:`, `pdfc:${owner.id}:r;`);
    expect((await postPdf(key.secret, invoice(), limitsOn(browser, { RL_PDF_FREE: limiter }))).status).toBe(200);
    expect(limiter.calls).toBe(1);
  });

  it('a burst of 10 on Free: 3 render, 7 wait a few seconds without using RL_PDF_FREE, and all 7 then render within its limit', async () => {
    const owner = await createUser('free');
    const key = await apiKeyFor(owner.id);
    const limiter = countingLimiter();
    const { browser, open } = gated();
    const bindings = limitsOn(browser, { RL_PDF_FREE: limiter });
    const bodies = Array.from({ length: RATE_LIMITS.RL_PDF_FREE.limit }, () => invoice());
    const firstRound = bodies.map((body) => postPdf(key.secret, body, bindings));
    await until(() => browser.calls.length >= PDF.maxRendersInFlight.free);
    await sleep(600);
    open();
    const answers = await Promise.all(firstRound);
    const refused = bodies.filter((_body, i) => answers[i]!.status === 429);
    expect(answers.map((response) => response.status).sort()).toEqual([200, 200, 200, 429, 429, 429, 429, 429, 429, 429]);
    for (const response of answers.filter((r) => r.status === 429)) await expectRendersAtOnce(response, PDF.maxRendersInFlight.free);
    expect(limiter.calls).toBe(PDF.maxRendersInFlight.free);
    // The retries the 429 asks for: one after another, each within the limits.
    for (const body of refused) expect((await postPdf(key.secret, body, limitsOn(mockBrowser(), { RL_PDF_FREE: limiter }))).status).toBe(200);
    expect(limiter.calls).toBe(RATE_LIMITS.RL_PDF_FREE.limit);
  });

  it('a request refused by RL_PDF_FREE gives its places back and reaches no browser', async () => {
    const owner = await createUser('free');
    const key = await apiKeyFor(owner.id);
    const browser = mockBrowser();
    const response = await postPdf(key.secret, invoice(), limitsOn(browser, { RL_PDF_FREE: countingLimiter(0) }));
    expect(response.status).toBe(429);
    expect((await errorOf(response)).message).toBe(`Too many requests. Limit: ${RATE_LIMITS.RL_PDF_FREE.limit} per ${RATE_LIMITS.RL_PDF_FREE.periodSeconds} seconds. Retry shortly.`);
    expect(browser.calls).toEqual([]);
    expect(await placesAlive(owner.id)).toBe(0);
    expect(await failedRenderPlaces(owner.id)).toBe(0);
    expect(await counterOf(`pdff:${owner.id}:${utcDay()}`)).toBe(0);
  });
});

describe('where the place is taken', () => {
  it('an account whose renders at once are full is refused before its images are downloaded', async () => {
    const owner = await createUser('pro');
    const key = await apiKeyFor(owner.id);
    await presetPlaces(owner.id, PDF.maxRendersInFlight.paid);
    const { fetched } = imageHost();
    const browser = mockBrowser();
    await expectRendersAtOnce(await postPdf(key.secret, withImage('full'), limitsOn(browser)), PDF.maxRendersInFlight.paid);
    expect(fetched).toEqual([]);
    expect(browser.calls).toEqual([]);
  });

  it('before the downloads: a render still downloading its images holds its place, and a parallel request is refused before its own downloads, using no RL_PDF_FREE request', async () => {
    const owner = await createUser('free');
    const key = await apiKeyFor(owner.id);
    await presetPlaces(owner.id, PDF.maxRendersInFlight.free - 1);
    let release: () => void = () => undefined;
    const { fetched } = imageHost(new Promise<void>((resolve) => (release = resolve)));
    const browser = mockBrowser();
    const limiter = countingLimiter();
    const slow = postPdf(key.secret, withImage('slow'), limitsOn(browser, { RL_PDF_FREE: limiter }));
    await until(() => fetched.length >= 1);
    expect(fetched).toHaveLength(1);
    // The downloading render holds the last place (and its browser time), before any browser call.
    expect(await placesAlive(owner.id)).toBe(PDF.maxRendersInFlight.free);
    expect(await counterPlaces(`pdfbt:${owner.id}:${utcDay()}`)).toBe(1);
    expect(browser.calls).toEqual([]);
    expect(limiter.calls).toBe(1);
    await expectRendersAtOnce(await postPdf(key.secret, withImage('parallel'), limitsOn(browser, { RL_PDF_FREE: limiter })), PDF.maxRendersInFlight.free);
    expect(fetched).toHaveLength(1);
    expect(limiter.calls).toBe(1);
    release();
    expect((await slow).status).toBe(200);
    expect(browser.calls).toHaveLength(1);
    expect(await placesAlive(owner.id)).toBe(PDF.maxRendersInFlight.free - 1);
  });

  it('a place counts from the time of the reservation, not from its claim\'s: alive until PDF_PENDING_STALE_MS after the reservation (MONEY-PDF-0-1)', async () => {
    const owner = await createUser('starter');
    const user = await userRow(owner.id);
    const { job } = await parsePdfRequest(env.DB, user, invoice());
    const { browser, open } = gated();
    // The claim is dated a minute before the reservation (as when a request's time is older than the moment it reserves).
    const claimedAt = Date.now() - 60_000;
    const before = Date.now();
    const running = getPdf(limitsOn(browser), (work) => void work.catch(() => undefined), { user, job, source: 'api', siteId: null }, { now: claimedAt, withBody: false });
    await until(() => browser.calls.length >= 1);
    const after = Date.now();
    const row = await first<{ count: number; expires_at: number }>(env.DB, 'SELECT count, expires_at FROM tool_usage WHERE bucket > ?1 AND bucket < ?2', `pdfc:${owner.id}:r:`, `pdfc:${owner.id}:r;`);
    expect(row!.count).toBeGreaterThanOrEqual(before + PDF_PENDING_STALE_MS);
    expect(row!.count).toBeLessThanOrEqual(after + PDF_PENDING_STALE_MS);
    expect(row!.expires_at).toBe(row!.count);
    open();
    expect((await running).creditsUsed).toBeGreaterThan(0);
    expect(await placesAlive(owner.id)).toBe(0);
  });
});

describe('a render still running always holds its place (MONEY-PDF-1-1)', () => {
  it('its downloads (PDF.maxAssetDownloadMs) and its browser call (CALL_TIMEOUT_MS) fit inside PDF_PENDING_STALE_MS, with 30 s to spare', () => {
    expect(PDF.maxAssetDownloadMs + CALL_TIMEOUT_MS + 30_000).toBeLessThanOrEqual(PDF_PENDING_STALE_MS);
  });

  it('a render whose downloads end past PDF.maxAssetDownloadMs after its reservation never reaches the browser and frees its place: the browser calls in flight never pass the limit', async () => {
    const owner = await createUser('free');
    const key = await apiKeyFor(owner.id);
    let release: () => void = () => undefined;
    const { fetched } = imageHost(new Promise<void>((resolve) => (release = resolve)));
    const { browser, open } = gated();
    const real = Date.now.bind(Date);
    const a = postPdf(key.secret, withImage('slow'), limitsOn(browser));
    await until(() => fetched.length >= 1);
    // 150 s later, A still downloading: B and C reach the browser.
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => real() + 150_000);
    const b = postPdf(key.secret, invoice(), limitsOn(browser));
    const c = postPdf(key.secret, invoice(), limitsOn(browser));
    await until(() => browser.calls.length >= 2);
    expect(browser.calls).toHaveLength(2);
    // Past PDF_PENDING_STALE_MS after A's reservation (where A's place would stop counting), A's download ends: A is
    // refused before the browser, with its place freed and its browser time given back.
    clock.mockImplementation(() => real() + PDF_PENDING_STALE_MS + 1_000);
    release();
    const refused = await a;
    expect(refused.status).toBe(422);
    const error = await errorOf(refused);
    expect(error.code).toBe('image_fetch_failed');
    expect(error.message).toBe(
      `The images in this document did not finish downloading within ${PDF.maxAssetDownloadMs / 1000} s together. Use faster hosts, or fewer or smaller images.`,
    );
    expect(error.details).toMatchObject({ reason: 'timeout', url: fetched[0] });
    expect(browser.calls).toHaveLength(2);
    expect(await placesAlive(owner.id)).toBe(2);
    expect(await counterPlaces(`pdfbt:${owner.id}:${utcDay()}`)).toBe(2);
    // D takes the place A freed (3 in the browser, the limit); E is refused.
    const d = postPdf(key.secret, invoice(), limitsOn(browser));
    await until(() => browser.calls.length >= 3);
    expect(browser.calls).toHaveLength(PDF.maxRendersInFlight.free);
    await expectRendersAtOnce(await postPdf(key.secret, invoice(), limitsOn(browser)), PDF.maxRendersInFlight.free);
    open();
    expect((await Promise.all([b, c, d])).map((response) => response.status)).toEqual([200, 200, 200]);
    clock.mockRestore();
  });

  it('the deadline counts from the reservation: time spent before the downloads (here in the Free render rate limit) uses it up', async () => {
    const owner = await createUser('free');
    const key = await apiKeyFor(owner.id);
    const { fetched } = imageHost();
    const browser = mockBrowser();
    const real = Date.now.bind(Date);
    const clock = vi.spyOn(Date, 'now');
    // RL_PDF_FREE runs after the reservation; it answers PDF.maxAssetDownloadMs later (the clock moves on).
    const limiter: RateLimitBinding = {
      limit: async () => {
        clock.mockImplementation(() => real() + PDF.maxAssetDownloadMs + 1_000);
        return { success: true };
      },
    };
    const response = await postPdf(key.secret, withImage('late'), limitsOn(browser, { RL_PDF_FREE: limiter }));
    clock.mockRestore();
    expect(response.status).toBe(422);
    expect(await errorOf(response)).toMatchObject({ code: 'image_fetch_failed', details: { reason: 'timeout' } });
    expect(fetched).toEqual([]);
    expect(browser.calls).toEqual([]);
    expect(await placesAlive(owner.id)).toBe(0);
    expect(await counterPlaces(`pdfbt:${owner.id}:${utcDay()}`)).toBe(0);
  });
});

describe('a request that stops before the browser frees its place and gives its browser time back', () => {
  it.each([
    ['its template fails (@import)', 422, 'template_error', () => ({ html: '<p>{{n}}</p>', css: '@import url(https://cdn.example.com/x.css);', data: { n: `${++seq}` } })],
    ['an image cannot be downloaded (404)', 422, 'image_fetch_failed', () => withImage('missing')],
  ] as const)('when %s (HTTP %i %s): no place, no hold, nothing counted, and the next request renders', async (_label, status, code, body) => {
    const owner = await createUser('free');
    const key = await apiKeyFor(owner.id);
    await presetPlaces(owner.id, PDF.maxRendersInFlight.free - 1);
    imageHost(null, 404);
    const browser = mockBrowser();
    const response = await postPdf(key.secret, body(), limitsOn(browser));
    expect(response.status).toBe(status);
    expect((await errorOf(response)).code).toBe(code);
    expect(browser.calls).toEqual([]);
    expect(await placesAlive(owner.id)).toBe(PDF.maxRendersInFlight.free - 1);
    expect(await failedRenderPlaces(owner.id)).toBe(0);
    expect(await counterOf(`pdff:${owner.id}:${utcDay()}`)).toBe(0);
    expect(await counterPlaces(`pdfbt:${owner.id}:${utcDay()}`)).toBe(0);
    expect(await counterOf(`pdfbt:${owner.id}:${utcDay()}`)).toBe(0);
    // A leaked place would refuse this one: 2 held elsewhere + 1 leaked = 3.
    expect((await postPdf(key.secret, invoice(), limitsOn(mockBrowser()))).status).toBe(200);
  });
});

describe('a refusal in the batch leaves no place among the renders at once', () => {
  it('refused by the failed-render cap\'s last place, held by a render still running: 429 of a few seconds, no pdfc place, no hold', async () => {
    const owner = await createUser('free');
    const key = await apiKeyFor(owner.id);
    const counter = `pdff:${owner.id}:${utcDay()}`;
    // One place short of the cap in kept failures, the last place held by a render still running: the read-only
    // pre-check passes (it does not count renders running), the batch refuses at its first statement.
    await run(env.DB, 'INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, ?2, ?3)', counter, PDF.maxFailedRendersPerDay.free - 1, (utcDay() + 2) * DAY_MS);
    await run(env.DB, 'INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, ?2, ?3)', `${counter}:r:other`, Date.now() + PDF_PENDING_STALE_MS, (utcDay() + 2) * DAY_MS);
    const browser = mockBrowser();
    const refused = await postPdf(key.secret, invoice(), limitsOn(browser));
    expect(refused.status).toBe(429);
    expect(refused.headers.get('retry-after')).toBe('5');
    expect((await errorOf(refused)).details).toMatchObject({ scope: 'account', running: 1 });
    expect(await placesAlive(owner.id)).toBe(0);
    expect(await counterPlaces(`pdfbt:${owner.id}:${utcDay()}`)).toBe(0);
    expect(await failedRenderPlaces(owner.id)).toBe(1);
    expect(browser.calls).toEqual([]);
  });

  it('the batch takes the place among the renders at once before the browser-time hold: with both full, the renders-at-once 429 answers and nothing is left behind (SCOPE-2-1)', async () => {
    const owner = await createUser('free');
    const key = await apiKeyFor(owner.id);
    const time = `pdfbt:${owner.id}:${utcDay()}`;
    const exp = (utcDay() + 2) * DAY_MS;
    await presetPlaces(owner.id, PDF.maxRendersInFlight.free);
    // Browser time: room for one more call's hold by the read-only pre-check, none once the hold of the render still
    // running is counted, so the batch's time step would refuse. Taken in the decided order (failed-render places,
    // then the place among the renders at once, then the time hold), the batch stops at the renders at once.
    await run(env.DB, 'INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, ?2, ?3)', time, PDF.maxBrowserMsPerDay.free - 2 * CALL_TIMEOUT_MS + 1, exp);
    await run(env.DB, 'INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, ?2, ?3)', `${time}:r:other`, Date.now() + PDF_PENDING_STALE_MS, exp);
    const browser = mockBrowser();
    await expectRendersAtOnce(await postPdf(key.secret, invoice(), limitsOn(browser)), PDF.maxRendersInFlight.free);
    expect(await placesAlive(owner.id)).toBe(PDF.maxRendersInFlight.free);
    expect(await counterPlaces(time)).toBe(1);
    expect(await failedRenderPlaces(owner.id)).toBe(0);
    expect(browser.calls).toEqual([]);
  });
});

describe('a place is freed after an error thrown once it was taken', () => {
  it('the browser binding answers something that is not a Response: 500, the call\'s time is kept, and the next request renders (MONEY-PDF-0-2)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const owner = await createUser('free');
    const key = await apiKeyFor(owner.id);
    await presetPlaces(owner.id, PDF.maxRendersInFlight.free - 1);
    // Reading its headers throws (src/pdf/render.ts browserMsOf), after a call that took at least 60 ms.
    const broken = mockBrowser(async () => {
      await sleep(60);
      return { status: 200, headers: null } as unknown as Response;
    });
    const response = await postPdf(key.secret, invoice(), limitsOn(broken));
    expect(response.status).toBe(500);
    expect(await errorOf(response)).toMatchObject({ code: 'render_failed', message: 'The PDF renderer returned an answer that could not be read. Try again; if it keeps happening, contact support.' });
    expect(broken.calls).toHaveLength(1);
    expect(await placesAlive(owner.id)).toBe(PDF.maxRendersInFlight.free - 1);
    expect(await failedRenderPlaces(owner.id)).toBe(0);
    // The browser was called: its measured time is kept under the account's browser time and recorded like any call.
    expect(await counterPlaces(`pdfbt:${owner.id}:${utcDay()}`)).toBe(0);
    expect(await counterOf(`pdfbt:${owner.id}:${utcDay()}`)).toBeGreaterThanOrEqual(55);
    const usage = await first<{ status: number; wall_ms: number }>(env.DB, 'SELECT status, wall_ms FROM browser_usage WHERE user_id = ?1', owner.id);
    expect(usage).toMatchObject({ status: 0 });
    expect(usage!.wall_ms).toBeGreaterThanOrEqual(55);
    expect((await postPdf(key.secret, invoice(), limitsOn(mockBrowser()))).status).toBe(200);
  });
});
