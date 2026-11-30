// Credit holds and cover claims (src/ai/service.ts holdAiCredit, makePresetCover; src/lib/quota.ts
// holdCredits): a request that will charge an AI image holds its credit before the first model call,
// so parallel requests with credits for one image make one image, not one each that only one can pay
// for. A fixed cover id (signed cover URLs, bulk items) is claimed first: a second request for it
// waits and never calls the model. The mock provider counts the model calls.
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { batchCoverId } from '../src/ai/batches';
import { mockAi } from '../src/ai/mock';
import { aiHoldRange, holdAiCredit } from '../src/ai/service';
import { buildAiCoverUrl } from '../src/ai/signed-cover';
import { AI, DAY_MS } from '../src/config';
import { all, first, run } from '../src/db/client';
import { runCleanup } from '../src/lib/cleanup';
import { addTopup, mockOutbound, postAccount, resetAi } from './ai-helpers';
import { consume, dash, items, makePreset, tool2Account, type Json } from './ai-bulk-helpers';
import { apiKeyFor, call, createSite, createUser, errorOf, sessionCookieFor, setUsed, siteSecret, usageOf } from './app-helpers';

beforeEach(() => {
  resetAi();
  mockOutbound();
});
afterEach(() => vi.restoreAllMocks());

const statuses = (responses: Response[]): number[] => responses.map((response) => response.status).sort();
const ok = (n: number): number[] => Array.from({ length: n }, () => 200);
const refused = (n: number): number[] => Array.from({ length: n }, () => 402);

/** The account's credit holds that are still in the table (live or not). */
const holdRows = async (userId: string): Promise<{ bucket: string; expires_at: number }[]> => {
  const { from, to } = aiHoldRange(userId);
  return all(env.DB, 'SELECT bucket, expires_at FROM tool_usage WHERE bucket > ?1 AND bucket < ?2', from, to);
};

const accountImages = async (userId: string): Promise<number> =>
  (await first<{ count: number }>(env.DB, 'SELECT count FROM tool_usage WHERE bucket = ?1', `ai-images:${userId}:${Math.floor(Date.now() / DAY_MS)}`))?.count ?? 0;

const coverRows = async (userId: string): Promise<number> => (await first<{ n: number }>(env.DB, "SELECT COUNT(*) AS n FROM ai_assets WHERE owner_id = ?1 AND kind = 'cover'", userId))!.n;

/**
 * env.DB, except that the first batch() holding a statement whose SQL matches waits until release():
 * a request paused at a known point, so another one can run in between (as in tests/review-ai.test.ts).
 */
function gatedDb(db: D1Database, matches: (sql: string) => boolean): { db: D1Database; reached: Promise<void>; release: () => void } {
  const sqlOf = new WeakMap<object, string>();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  let reach!: () => void;
  const reached = new Promise<void>((resolve) => (reach = resolve));
  let tripped = false;
  const own = <T extends object>(target: T, prop: string | symbol): unknown => {
    const value = Reflect.get(target, prop, target) as unknown;
    return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
  };
  const wrapped = new Proxy(db, {
    get(target, prop) {
      if (prop === 'prepare') {
        return (sql: string) =>
          new Proxy(target.prepare(sql), {
            get(statement, name) {
              if (name !== 'bind') return own(statement, name);
              return (...values: unknown[]) => {
                const bound = statement.bind(...values);
                sqlOf.set(bound, sql);
                return bound;
              };
            },
          });
      }
      if (prop === 'batch') {
        return async (statements: D1PreparedStatement[]) => {
          if (!tripped && statements.some((statement) => matches(sqlOf.get(statement) ?? ''))) {
            tripped = true;
            reach();
            await gate;
          }
          return target.batch(statements);
        };
      }
      return own(target, prop);
    },
  });
  return { db: wrapped, reached, release };
}

/** The batch that takes a credit hold: the only statement that sums the counts of tool_usage rows. */
const isHoldBatch = (sql: string): boolean => sql.includes('SELECT SUM(count) FROM tool_usage');

describe('parallel paid requests with credits for one image', () => {
  it('POST /api/ai/covers x10 on a Free account with 1 top-up image: 1 model call, one 200, nine 402 ai_credits_required', async () => {
    const user = await createUser('free');
    await addTopup(user.id, 1);
    const cookie = await sessionCookieFor(user.id);
    const responses = await Promise.all(Array.from({ length: 10 }, (_, i) => postAccount({ cookie }, 'covers', { title: `Race ${i}`, style: 'soft-gradient' })));
    expect(statuses(responses)).toEqual([...ok(1), ...refused(9)]);
    for (const response of responses.filter((r) => r.status === 402)) expect((await errorOf(response)).code).toBe('ai_credits_required');
    expect(mockAi.generateCalls).toBe(1);
    expect(mockAi.checkCalls).toBe(1);
    expect(await accountImages(user.id)).toBe(1);
    expect((await usageOf(user.id)).topup_remaining).toBe(0);
    expect(await coverRows(user.id)).toBe(1);
    expect(await holdRows(user.id)).toEqual([]);
  });

  it('POST /api/ai/qr x10 on Starter with 1 image left in the allowance: 1 model call, one 200, nine 402 quota_exceeded', async () => {
    const user = await createUser('starter');
    await setUsed(user, (await usageOf(user.id)).limit - 1);
    const cookie = await sessionCookieFor(user.id);
    const responses = await Promise.all(Array.from({ length: 10 }, (_, i) => postAccount({ cookie }, 'qr', { url: `https://example.com/r${i}`, style: 'geometric' })));
    expect(statuses(responses)).toEqual([...ok(1), ...refused(9)]);
    for (const response of responses.filter((r) => r.status === 402)) expect((await errorOf(response)).code).toBe('quota_exceeded');
    expect(mockAi.generateCalls).toBe(1);
    expect((await usageOf(user.id)).remaining).toBe(0);
    expect(await holdRows(user.id)).toEqual([]);
  });

  it('POST /v1/ai/covers x10 with an API key (Pro, 1 image left): 1 model call, one 200, nine 402', async () => {
    const user = await createUser('pro');
    await setUsed(user, (await usageOf(user.id)).limit - 1);
    const key = (await apiKeyFor(user.id)).secret;
    const responses = await Promise.all(Array.from({ length: 10 }, (_, i) => postAccount({ key }, 'covers', { title: `API race ${i}`, style: 'geometric' })));
    expect(statuses(responses)).toEqual([...ok(1), ...refused(9)]);
    expect(mockAi.generateCalls).toBe(1);
    expect((await usageOf(user.id)).remaining).toBe(0);
    expect(await holdRows(user.id)).toEqual([]);
  });

  it('a reused background is held too: with 1 credit, 5 parallel covers on one background make one cover and no model call', async () => {
    const user = await createUser('free');
    await addTopup(user.id, 2);
    const cookie = await sessionCookieFor(user.id);
    const first = await postAccount({ cookie }, 'covers', { title: 'Background', style: 'geometric' });
    expect(first.status).toBe(200);
    const backgroundId = ((await first.json()) as Json).background_id as string;
    const calls = mockAi.generateCalls;
    const responses = await Promise.all(Array.from({ length: 5 }, (_, i) => postAccount({ cookie }, 'covers', { title: `Reuse ${i}`, background_id: backgroundId })));
    expect(statuses(responses)).toEqual([...ok(1), ...refused(4)]);
    expect(mockAi.generateCalls).toBe(calls);
    expect((await usageOf(user.id)).topup_remaining).toBe(0);
  });
});

describe('parallel paid requests with credits for all of them', () => {
  it('10 covers and 10 QR codes at once all succeed: no request is refused because of the others\' holds', async () => {
    const user = await createUser('pro');
    const cookie = await sessionCookieFor(user.id);
    const responses = await Promise.all([
      ...Array.from({ length: 10 }, (_, i) => postAccount({ cookie }, 'covers', { title: `Plenty ${i}`, style: 'soft-gradient' })),
      ...Array.from({ length: 10 }, (_, i) => postAccount({ cookie }, 'qr', { url: `https://example.com/p${i}`, style: 'geometric' })),
    ]);
    expect(statuses(responses)).toEqual(ok(20));
    expect(mockAi.generateCalls).toBe(20);
    expect((await usageOf(user.id)).used).toBe(20);
    expect(await holdRows(user.id)).toEqual([]);
  });

  it('exactly as many as there are credits pass: 4 credits, 10 requests, 4 images', async () => {
    const user = await createUser('free');
    await addTopup(user.id, 4);
    const cookie = await sessionCookieFor(user.id);
    const responses = await Promise.all(Array.from({ length: 10 }, (_, i) => postAccount({ cookie }, 'covers', { title: `Four ${i}`, style: 'geometric' })));
    expect(statuses(responses)).toEqual([...ok(4), ...refused(6)]);
    expect(mockAi.generateCalls).toBe(4);
    expect((await usageOf(user.id)).topup_remaining).toBe(0);
  });
});

describe('a hold left behind (a Worker that stopped mid-request)', () => {
  it('counts until AI.creditHoldMs has passed, then stops counting, and the daily cleanup deletes it', async () => {
    const user = await createUser('free');
    await addTopup(user.id, 1);
    const cookie = await sessionCookieFor(user.id);
    // Taken 1.5 s short of AI.creditHoldMs ago and never released: it holds the only credit for 1.5 s more.
    await holdAiCredit(env, user, Date.now() - AI.creditHoldMs + 1500);
    const blocked = await postAccount({ cookie }, 'covers', { title: 'Blocked', style: 'geometric' });
    expect(blocked.status).toBe(402);
    expect((await errorOf(blocked)).code).toBe('ai_credits_required');
    expect(mockAi.generateCalls).toBe(0);

    await new Promise((resolve) => setTimeout(resolve, 1700));
    const later = await postAccount({ cookie }, 'covers', { title: 'Later', style: 'geometric' });
    expect(later.status).toBe(200);
    expect(mockAi.generateCalls).toBe(1);
    expect((await usageOf(user.id)).topup_remaining).toBe(0);

    const left = await holdRows(user.id);
    expect(left).toHaveLength(1);
    expect(left[0]!.expires_at).toBeLessThanOrEqual(Date.now());
    await runCleanup(env, Date.now());
    expect(await holdRows(user.id)).toEqual([]);
  });

  it('a hold taken longer ago than AI.creditHoldMs never counts', async () => {
    const user = await createUser('free');
    await addTopup(user.id, 1);
    await holdAiCredit(env, user, Date.now() - AI.creditHoldMs - 1);
    const response = await postAccount({ cookie: await sessionCookieFor(user.id) }, 'covers', { title: 'Free to go', style: 'geometric' });
    expect(response.status).toBe(200);
  });
});

describe('signed cover URLs: first views at once', () => {
  async function signedSetup(plan: 'free' | 'starter' | 'pro'): Promise<{ account: Awaited<ReturnType<typeof tool2Account>>; path: string }> {
    const account = await tool2Account(plan);
    const site = await createSite(account.user.id);
    const preset = await makePreset(account, { name: 'Signed', style: 'geometric', palette: ['#0f766e'] });
    const url = await buildAiCoverUrl({ baseUrl: 'http://localhost', siteId: site.id, preset: preset.id as string, title: `Crawled at once ${crypto.randomUUID()}`, secret: await siteSecret(site) });
    return { account, path: url.slice('http://localhost'.length) };
  }

  it('8 parallel first GETs make one generation and one charge; every view gets the same cover', async () => {
    const { account, path } = await signedSetup('pro');
    const responses = await Promise.all(Array.from({ length: 8 }, () => call(path, {}, account.bindings)));
    expect(statuses(responses)).toEqual(ok(8));
    expect(mockAi.generateCalls).toBe(1);
    expect(await accountImages(account.user.id)).toBe(1);
    expect(responses.map((r) => Number(r.headers.get('x-ltc-credits-used'))).reduce((a, b) => a + b, 0)).toBe(1);
    expect(responses.filter((r) => r.headers.get('x-ltc-cache') === 'miss')).toHaveLength(1);
    const bodies = await Promise.all(responses.map(async (r) => new Uint8Array(await r.arrayBuffer())));
    for (const body of bodies) expect(body).toEqual(bodies[0]);
    expect((await usageOf(account.user.id)).used).toBe(1);
    expect(await coverRows(account.user.id)).toBe(1);
    // The claim on the cover id and the credit hold are both gone.
    expect(await all(env.DB, "SELECT bucket FROM tool_usage WHERE bucket LIKE 'ai-making:%'")).toEqual([]);
    expect(await holdRows(account.user.id)).toEqual([]);
  });

  it('views that wait for a request that finds no credit answer 402 too, without a model call', async () => {
    const { account, path } = await signedSetup('starter');
    await setUsed(account.user, (await usageOf(account.user.id)).limit);
    // The first view claims the cover id and stops just before its credit hold.
    const gated = gatedDb(env.DB, isHoldBatch);
    const firstView = call(path, {}, { ...account.bindings, DB: gated.db });
    await gated.reached;
    const waiting = Promise.all(Array.from({ length: 3 }, () => call(path, {}, account.bindings)));
    setTimeout(gated.release, 600);
    const responses = [await firstView, ...(await waiting)];
    expect(statuses(responses)).toEqual(refused(4));
    for (const response of responses) expect((await errorOf(response)).code).toBe('quota_exceeded');
    expect(mockAi.generateCalls).toBe(0);
  });

  it('views that wait for a request whose image was refused answer 503 ai_busy with Retry-After, without a model call', async () => {
    const { account, path } = await signedSetup('pro');
    const gated = gatedDb(env.DB, isHoldBatch);
    const firstView = call(path, {}, { ...account.bindings, DB: gated.db });
    await gated.reached;
    mockAi.failNextGenerate.push('flagged');
    const waiting = Promise.all(Array.from({ length: 3 }, () => call(path, {}, account.bindings)));
    setTimeout(gated.release, 600);
    const [first, ...others] = [await firstView, ...(await waiting)];
    expect(first!.status).toBe(422);
    for (const response of others) {
      expect(response.status).toBe(503);
      expect(response.headers.get('retry-after')).toMatch(/^\d+$/);
      const error = await errorOf(response);
      expect(error.code).toBe('ai_busy');
      expect(error.details).toEqual({ reason: 'cover_in_progress' });
    }
    expect(mockAi.generateCalls).toBe(1);
    // A later view answers the refusal from memory, still without a model call.
    expect((await call(path, {}, account.bindings)).status).toBe(422);
    expect(mockAi.generateCalls).toBe(1);
  });
});

describe('bulk covers', () => {
  it('a job of 10 on 1 credit, its items delivered to 5 consumers at once: one generation, one cover, the job paused', async () => {
    const account = await tool2Account('free');
    await addTopup(account.user.id, 1);
    const preset = await makePreset(account);
    const created = await dash(account, 'POST', '/api/ai/batches', { preset_id: preset.id, source: { items: items(10) } });
    expect(created.status).toBe(202);
    const jobId = ((await created.json()) as Json).id as string;
    const sent = account.queue.sent.splice(0).map((message) => ({ body: message.body }));
    await Promise.all(sent.slice(0, 5).map((delivery) => consume(account, [delivery])));
    expect(mockAi.generateCalls).toBe(1);
    expect((await usageOf(account.user.id)).topup_remaining).toBe(0);
    const job = (await (await dash(account, 'GET', `/api/ai/batches/${jobId}`)).json()) as Json;
    expect(job.status).toBe('paused_no_credits');
    expect((job.items as Json[]).filter((item) => item.status === 'done')).toHaveLength(1);
    expect((job.items as Json[]).filter((item) => item.status === 'failed')).toHaveLength(0);
    expect(await holdRows(account.user.id)).toEqual([]);
  });

  it('an item whose cover id another delivery is making is retried later, not failed, and makes nothing', async () => {
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    const created = await dash(account, 'POST', '/api/ai/batches', { preset_id: preset.id, source: { items: items(1) } });
    const jobId = ((await created.json()) as Json).id as string;
    // Another delivery of this item holds the claim on its cover id, and stops without a cover.
    const claim = `ai-making:${await batchCoverId(env, jobId, 0)}`;
    await run(env.DB, 'INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, 1, ?2)', claim, Date.now() + AI.creditHoldMs);
    setTimeout(() => void run(env.DB, 'DELETE FROM tool_usage WHERE bucket = ?1', claim), 600);
    const { result, retried } = await consume(account);
    expect(mockAi.generateCalls).toBe(0);
    expect(result.retryMessages).toHaveLength(1);
    expect(retried).toHaveLength(1);
    // Back in the queue without using up one of its attempts, as for the daily budget.
    expect(await first(env.DB, 'SELECT status, attempts, error_code FROM ai_batch_items WHERE batch_id = ?1 AND idx = 0', jobId)).toEqual({ status: 'queued', attempts: 0, error_code: 'ai_busy' });
    // The next delivery makes it, charged once.
    await consume(account, retried);
    expect(mockAi.generateCalls).toBe(1);
    expect((await usageOf(account.user.id)).used).toBe(1);
  });
});

describe('the hold and the charge are one decision', () => {
  it('Starter with 2 images left and no top-ups: 2 of 6 parallel covers pass; the allowance is never overdrawn', async () => {
    const user = await createUser('starter');
    const limit = (await usageOf(user.id)).limit;
    await setUsed(user, limit - 2);
    const cookie = await sessionCookieFor(user.id);
    const responses = await Promise.all(Array.from({ length: 6 }, (_, i) => postAccount({ cookie }, 'covers', { title: `Two ${i}`, style: 'geometric' })));
    expect(statuses(responses)).toEqual([...ok(2), ...refused(4)]);
    expect(mockAi.generateCalls).toBe(2);
    expect((await usageOf(user.id)).used).toBe(limit);
  });
});
