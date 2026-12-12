// Credit holds and cover claims (src/ai/service.ts holdAiCredit, makePresetCover; src/lib/quota.ts
// holdCredits): a request that will charge an AI image holds its credit before the first model call,
// so parallel requests with credits for one image make one image, not one each that only one can pay
// for. A request whose credits are only held by the others answers 503 ai_busy (credits_held), not the
// 402 of an account with no credits. A fixed cover id (signed cover URLs, bulk items) is claimed
// first: a second request for it waits, never calls the model while the first one works, and (in the
// bulk consumer only, never a signed-cover view) makes the cover itself if the first one ended without
// it. The paid work runs in waitUntil, so a
// client that goes away after the model call still gets its cover stored and charged. The mock
// provider counts the model calls.
// Parallel requests of one account go through /v1 with an API key here: the session routes of the
// tool pages run one request per account and tool at a time since 2026-12-05 (src/ai/runs.ts), so
// parallel session requests of one tool are refused with 409 before any hold (tests/ai-running-requests.test.ts).
// The hold itself is the same for both.
import { SELF } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { batchCoverId } from '../src/ai/batches';
import { MockOutputChecker, mockAi } from '../src/ai/mock';
import { CLAIM_WAIT_MS, aiHoldRange, holdAiCredit } from '../src/ai/service';
import { buildAiCoverUrl } from '../src/ai/signed-cover';
import { AI, DAY_MS } from '../src/config';
import { all, first, run } from '../src/db/client';
import { runCleanup } from '../src/lib/cleanup';
import { addTopup, mockOutbound, postAccount, resetAi } from './ai-helpers';
import { consume, dash, items, makePreset, tool2Account, type Json } from './ai-bulk-helpers';
import { ORIGIN, apiKeyFor, call, createSite, createUser, errorOf, sessionCookieFor, setUsed, siteSecret, usageOf } from './app-helpers';

beforeEach(() => {
  resetAi();
  mockOutbound();
});
afterEach(() => vi.restoreAllMocks());

const statuses = (responses: Response[]): number[] => responses.map((response) => response.status).sort();
const ok = (n: number): number[] => Array.from({ length: n }, () => 200);
const refused = (n: number): number[] => Array.from({ length: n }, () => 402);
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The requests that did not make the image: each either found the credit taken (402 `code`) or still
 * held by the one being made (503 ai_busy, credits_held, with Retry-After and the account's usage).
 * Which of the two depends on when it came; neither called the model.
 */
async function expectRefusedOrHeld(responses: Response[], code: string): Promise<void> {
  for (const response of responses) {
    expect([402, 503]).toContain(response.status);
    const error = await errorOf(response);
    if (response.status === 402) {
      expect(error.code).toBe(code);
    } else {
      expect(error.code).toBe('ai_busy');
      expect(error.details?.reason).toBe('credits_held');
      expect(response.headers.get('retry-after')).toMatch(/^\d+$/);
    }
  }
}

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
  it('POST /v1/ai/covers x10 on a Free account with 1 top-up image: 1 model call, one 200, nine 402 ai_credits_required or 503 credits_held', async () => {
    const user = await createUser('free');
    await addTopup(user.id, 1);
    const key = (await apiKeyFor(user.id)).secret;
    const responses = await Promise.all(Array.from({ length: 10 }, (_, i) => postAccount({ key }, 'covers', { title: `Race ${i}`, style: 'soft-gradient' })));
    expect(responses.filter((r) => r.status === 200)).toHaveLength(1);
    await expectRefusedOrHeld(responses.filter((r) => r.status !== 200), 'ai_credits_required');
    expect(mockAi.generateCalls).toBe(1);
    expect(mockAi.checkCalls).toBe(1);
    expect(await accountImages(user.id)).toBe(1);
    expect((await usageOf(user.id)).topup_remaining).toBe(0);
    expect(await coverRows(user.id)).toBe(1);
    expect(await holdRows(user.id)).toEqual([]);
  });

  it('POST /v1/ai/qr x10 on Starter with 1 image left in the allowance: 1 model call, one 200, nine 402 quota_exceeded or 503 credits_held', async () => {
    const user = await createUser('starter');
    await setUsed(user, (await usageOf(user.id)).limit - 1);
    const key = (await apiKeyFor(user.id)).secret;
    const responses = await Promise.all(Array.from({ length: 10 }, (_, i) => postAccount({ key }, 'qr', { url: `https://example.com/r${i}`, style: 'geometric' })));
    expect(responses.filter((r) => r.status === 200)).toHaveLength(1);
    await expectRefusedOrHeld(responses.filter((r) => r.status !== 200), 'quota_exceeded');
    expect(mockAi.generateCalls).toBe(1);
    expect((await usageOf(user.id)).remaining).toBe(0);
    expect(await holdRows(user.id)).toEqual([]);
  });

  it('POST /v1/ai/covers x10 with an API key (Pro, 1 image left): 1 model call, one 200, nine 402 or 503 credits_held', async () => {
    const user = await createUser('pro');
    await setUsed(user, (await usageOf(user.id)).limit - 1);
    const key = (await apiKeyFor(user.id)).secret;
    const responses = await Promise.all(Array.from({ length: 10 }, (_, i) => postAccount({ key }, 'covers', { title: `API race ${i}`, style: 'geometric' })));
    expect(responses.filter((r) => r.status === 200)).toHaveLength(1);
    await expectRefusedOrHeld(responses.filter((r) => r.status !== 200), 'quota_exceeded');
    expect(mockAi.generateCalls).toBe(1);
    expect((await usageOf(user.id)).remaining).toBe(0);
    expect(await holdRows(user.id)).toEqual([]);
  });

  it('a reused background is held too: with 1 credit, 5 parallel covers on one background make one cover and no model call', async () => {
    const user = await createUser('free');
    await addTopup(user.id, 2);
    const key = (await apiKeyFor(user.id)).secret;
    const first = await postAccount({ key }, 'covers', { title: 'Background', style: 'geometric' });
    expect(first.status).toBe(200);
    const backgroundId = ((await first.json()) as Json).background_id as string;
    const calls = mockAi.generateCalls;
    const responses = await Promise.all(Array.from({ length: 5 }, (_, i) => postAccount({ key }, 'covers', { title: `Reuse ${i}`, background_id: backgroundId })));
    expect(responses.filter((r) => r.status === 200)).toHaveLength(1);
    await expectRefusedOrHeld(responses.filter((r) => r.status !== 200), 'ai_credits_required');
    expect(mockAi.generateCalls).toBe(calls);
    expect((await usageOf(user.id)).topup_remaining).toBe(0);
  });
});

describe('parallel paid requests with credits for all of them', () => {
  it('10 covers and 10 QR codes at once all succeed: no request is refused because of the others\' holds', async () => {
    const user = await createUser('pro');
    const key = (await apiKeyFor(user.id)).secret;
    const responses = await Promise.all([
      ...Array.from({ length: 10 }, (_, i) => postAccount({ key }, 'covers', { title: `Plenty ${i}`, style: 'soft-gradient' })),
      ...Array.from({ length: 10 }, (_, i) => postAccount({ key }, 'qr', { url: `https://example.com/p${i}`, style: 'geometric' })),
    ]);
    expect(statuses(responses)).toEqual(ok(20));
    expect(mockAi.generateCalls).toBe(20);
    expect((await usageOf(user.id)).used).toBe(20);
    expect(await holdRows(user.id)).toEqual([]);
  });

  it('exactly as many as there are credits pass: 4 credits, 10 requests, 4 images', async () => {
    const user = await createUser('free');
    await addTopup(user.id, 4);
    const key = (await apiKeyFor(user.id)).secret;
    const responses = await Promise.all(Array.from({ length: 10 }, (_, i) => postAccount({ key }, 'covers', { title: `Four ${i}`, style: 'geometric' })));
    expect(responses.filter((r) => r.status === 200)).toHaveLength(4);
    await expectRefusedOrHeld(responses.filter((r) => r.status !== 200), 'ai_credits_required');
    expect(mockAi.generateCalls).toBe(4);
    expect((await usageOf(user.id)).topup_remaining).toBe(0);
  });
});

describe('a hold left behind (a Worker that stopped mid-request)', () => {
  it('without a model call: counts until AI.creditHoldMs has passed, then stops counting, and the daily cleanup deletes it', async () => {
    const user = await createUser('free');
    await addTopup(user.id, 1);
    const cookie = await sessionCookieFor(user.id);
    // Taken 1.5 s short of AI.creditHoldMs ago and never released: it holds the only credit for 1.5 s more.
    await holdAiCredit(env, user, Date.now() - AI.creditHoldMs + 1500, { callsModel: false });
    const blocked = await postAccount({ cookie }, 'covers', { title: 'Blocked', style: 'geometric' });
    // The account still has its credit: it is held, not spent, so this is not a 402.
    expect(blocked.status).toBe(503);
    const error = await errorOf(blocked);
    expect(error.code).toBe('ai_busy');
    expect(error.details?.reason).toBe('credits_held');
    expect((error.details?.usage as { topup_remaining: number }).topup_remaining).toBe(1);
    expect(mockAi.generateCalls).toBe(0);

    await sleep(1700);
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

  it('a hold taken longer ago than AI.creditHoldMs, of a request without a model call, never counts', async () => {
    const user = await createUser('free');
    await addTopup(user.id, 1);
    await holdAiCredit(env, user, Date.now() - AI.creditHoldMs - 1, { callsModel: false });
    const response = await postAccount({ cookie: await sessionCookieFor(user.id) }, 'covers', { title: 'Free to go', style: 'geometric' });
    expect(response.status).toBe(200);
  });

  it('a hold of a request that calls the model lasts AI.modelCreditHoldMs: from the longest such request (generation and check per attempt, the waitUntil grace), not a day', () => {
    // The bound of the engineer's design: (1 + retries) x 2 x timeoutMs (each attempt's generation and check) + the 30 s
    // Cloudflare gives waitUntil work after the client left; the hold adds a margin and is whole minutes, at most 15.
    const longestModelWork = (1 + AI.outputCheck.retries) * 2 * AI.timeoutMs + 30_000;
    expect(AI.modelRequestMs).toBeGreaterThanOrEqual(longestModelWork);
    expect(AI.modelCreditHoldMs).toBeGreaterThanOrEqual(AI.modelRequestMs);
    expect(AI.modelCreditHoldMs).toBeGreaterThanOrEqual(longestModelWork);
    expect(AI.modelCreditHoldMs).toBeLessThanOrEqual(15 * 60_000);
    expect(AI.modelCreditHoldMs % 60_000).toBe(0);
    // A request that may still be running is never mistaken for one that stopped: its hold outlasts it.
    expect(AI.modelCreditHoldMs).toBeGreaterThan(CLAIM_WAIT_MS);
  });

  it('with a model call: it counts for AI.modelCreditHoldMs, so the credit cannot pay for a second model call meanwhile, and is never taken', async () => {
    const user = await createUser('free');
    await addTopup(user.id, 1);
    const cookie = await sessionCookieFor(user.id);
    // A request that reached the model longer ago than any request runs (AI.modelRequestMs), and whose Worker stopped before its charge.
    const takenAt = Date.now() - AI.modelRequestMs - 1000;
    await holdAiCredit(env, user, takenAt, { callsModel: true });
    expect((await holdRows(user.id)).map((row) => row.expires_at)).toEqual([takenAt + AI.modelCreditHoldMs]);
    const blocked = await postAccount({ cookie }, 'covers', { title: 'Still held', style: 'geometric' });
    expect(blocked.status).toBe(503);
    expect((await errorOf(blocked)).details?.reason).toBe('credits_held');
    expect(mockAi.generateCalls).toBe(0);
    expect((await usageOf(user.id)).topup_remaining).toBe(1);
    // A hold of that kind taken longer ago than AI.modelCreditHoldMs no longer counts, and the daily cleanup deletes
    // it; the live one stays.
    const other = await createUser('free');
    await addTopup(other.id, 1);
    await holdAiCredit(env, other, Date.now() - AI.modelCreditHoldMs - 1, { callsModel: true });
    expect((await postAccount({ cookie: await sessionCookieFor(other.id) }, 'covers', { title: 'After a day', style: 'geometric' })).status).toBe(200);
    await runCleanup(env, Date.now());
    expect(await holdRows(user.id)).toHaveLength(1);
    expect(await holdRows(other.id)).toEqual([]);
  });
});

describe('credits held by the account\'s other AI images are not missing credits (503 credits_held, not 402)', () => {
  it('Free with 1 top-up and a live hold: 503 ai_busy credits_held with the usage; once the hold is given back, the same request makes the image', async () => {
    const user = await createUser('free');
    await addTopup(user.id, 1);
    const cookie = await sessionCookieFor(user.id);
    const other = await holdAiCredit(env, user, Date.now(), { callsModel: true });
    const held = await postAccount({ cookie }, 'covers', { title: 'Second click', style: 'geometric' });
    expect(held.status).toBe(503);
    expect(held.headers.get('retry-after')).toBe('10');
    const error = await errorOf(held);
    expect(error.code).toBe('ai_busy');
    expect(error.message).toContain('held by AI images that are still being made');
    expect(error.message).not.toContain('top-up');
    expect(error.details?.reason).toBe('credits_held');
    expect((error.details?.usage as { topup_remaining: number }).topup_remaining).toBe(1);
    expect(mockAi.generateCalls).toBe(0);
    // That other image failed (refused, unclean, model down): its hold is given back.
    await other.release();
    expect((await postAccount({ cookie }, 'covers', { title: 'Second click again', style: 'geometric' })).status).toBe(200);
    expect((await usageOf(user.id)).topup_remaining).toBe(0);
  });

  it('Starter with 1 image left and a live hold: 503 credits_held, not "the monthly allowance is used up"', async () => {
    const user = await createUser('starter');
    await setUsed(user, (await usageOf(user.id)).limit - 1);
    const other = await holdAiCredit(env, user, Date.now(), { callsModel: true });
    const held = await postAccount({ cookie: await sessionCookieFor(user.id) }, 'qr', { url: 'https://example.com/held', style: 'geometric' });
    expect(held.status).toBe(503);
    const error = await errorOf(held);
    expect(error.details?.reason).toBe('credits_held');
    expect(error.message).not.toContain('used up');
    expect((error.details?.usage as { remaining: number }).remaining).toBe(1);
    await other.release();
  });

  it('an account with no credit at all still gets the 402, with or without holds', async () => {
    const user = await createUser('free');
    const response = await postAccount({ cookie: await sessionCookieFor(user.id) }, 'covers', { title: 'Nothing', style: 'geometric' });
    expect(response.status).toBe(402);
    expect((await errorOf(response)).code).toBe('ai_credits_required');
  });

  it('two parallel covers on 1 top-up, the first one flagged: never a 402 while the credit is there, and the credit pays for one image in the end', async () => {
    for (let round = 0; round < 3; round++) {
      resetAi();
      const user = await createUser('free');
      await addTopup(user.id, 1);
      const key = (await apiKeyFor(user.id)).secret;
      mockAi.failNextGenerate.push('flagged');
      const responses = await Promise.all([0, 1].map((i) => postAccount({ key }, 'covers', { title: `Click ${round} ${i}`, style: 'geometric' })));
      const codes = (await Promise.all(responses.map(async (r) => (r.status === 200 ? '200' : `${r.status} ${(await errorOf(r)).details?.reason ?? ''}`)))).sort();
      // The flagged one answers 422; the other made the image (200), or met the flagged one's hold (503 credits_held).
      expect(codes.filter((code) => code.startsWith('422'))).toHaveLength(1);
      expect(codes.filter((code) => code.startsWith('402'))).toEqual([]);
      if (!codes.includes('200')) {
        expect(codes).toContain('503 credits_held');
        // Its retry after Retry-After makes the image.
        expect((await postAccount({ key }, 'covers', { title: `Retry ${round}`, style: 'geometric' })).status).toBe(200);
      }
      expect((await usageOf(user.id)).topup_remaining).toBe(0);
      expect(await holdRows(user.id)).toEqual([]);
    }
  });
});

describe('a client that goes away after the model call (Cloudflare cancels what is not in waitUntil)', () => {
  /**
   * POST or GET through the real Worker (SELF), aborted by the client while the output check of its
   * cover runs, i.e. after the model's generation answered. The check is held until the abort; flags on
   * globalThis are polled with timers, as no promise may cross the two request contexts.
   */
  async function abortAfterGeneration(url: string, init: RequestInit = {}): Promise<{ checksFinished: () => number }> {
    const g = globalThis as unknown as { holdCheck: boolean; reached: boolean; released: boolean; finished: number };
    g.holdCheck = true;
    g.reached = false;
    g.released = false;
    g.finished = 0;
    const original = MockOutputChecker.prototype.inspect;
    vi.spyOn(MockOutputChecker.prototype, 'inspect').mockImplementation(async function (this: MockOutputChecker, image, signal) {
      if (g.holdCheck) {
        g.reached = true;
        while (!g.released) await sleep(20);
      }
      const verdict = await original.call(this, image, signal);
      g.finished++;
      return verdict;
    });
    const controller = new AbortController();
    const answered = SELF.fetch(url, { ...init, signal: controller.signal }).then(
      () => 'answered',
      () => 'aborted',
    );
    for (let i = 0; i < 300 && !g.reached; i++) await sleep(20);
    expect(g.reached).toBe(true);
    controller.abort();
    expect(await answered).toBe('aborted');
    await sleep(100);
    g.holdCheck = false;
    g.released = true;
    return { checksFinished: () => g.finished };
  }

  const until = async (done: () => Promise<boolean>): Promise<void> => {
    for (let i = 0; i < 150 && !(await done()); i++) await sleep(20);
  };

  for (const path of ['/api/ai/covers', '/api/ai/qr'] as const) {
    it(`${path}, Free account with 1 top-up: the cancelled request still stores and charges its image; the credit pays for 1 model call, then 402`, async () => {
      const user = await createUser('free');
      await addTopup(user.id, 1);
      const cookie = await sessionCookieFor(user.id);
      const body = path === '/api/ai/covers' ? { title: 'Cancelled', style: 'geometric' } : { url: 'https://example.com/cancelled', style: 'geometric' };
      const init = { method: 'POST', headers: { 'content-type': 'application/json', cookie, origin: ORIGIN }, body: JSON.stringify(body) };
      const aborted = await abortAfterGeneration(`http://localhost${path}`, init);
      await until(async () => (await holdRows(user.id)).length === 0);
      expect(aborted.checksFinished()).toBe(1);
      expect(mockAi.generateCalls).toBe(1);
      expect((await usageOf(user.id)).topup_remaining).toBe(0);
      expect(await holdRows(user.id)).toEqual([]);
      const kind = path === '/api/ai/covers' ? 'cover' : 'qr';
      expect((await first<{ n: number }>(env.DB, 'SELECT COUNT(*) AS n FROM ai_assets WHERE owner_id = ?1 AND kind = ?2 AND charged_to IS NOT NULL', user.id, kind))!.n).toBe(1);
      // The credit is spent: the next request answers 402 before any model call.
      const next = await SELF.fetch(`http://localhost${path}`, init);
      expect(next.status).toBe(402);
      expect((await errorOf(next)).code).toBe('ai_credits_required');
      expect(mockAi.generateCalls).toBe(1);
    });
  }

  it('a signed cover whose first view is cancelled after the generation: stored and charged once; the next view is served it at once, with no model call', async () => {
    const account = await tool2Account('pro');
    const site = await createSite(account.user.id);
    const preset = await makePreset(account, { name: 'Signed', style: 'geometric', palette: ['#0f766e'] });
    const url = await buildAiCoverUrl({ baseUrl: 'http://localhost', siteId: site.id, preset: preset.id as string, title: `Crawler gave up ${crypto.randomUUID()}`, secret: await siteSecret(site) });
    await abortAfterGeneration(url);
    await until(async () => (await usageOf(account.user.id)).used === 1);
    expect(await all(env.DB, "SELECT bucket FROM tool_usage WHERE bucket LIKE 'ai-making:%'")).toEqual([]);
    expect(await holdRows(account.user.id)).toEqual([]);
    const started = Date.now();
    const second = await SELF.fetch(url);
    expect(second.status).toBe(200);
    expect(second.headers.get('x-ltc-credits-used')).toBe('0');
    expect(Date.now() - started).toBeLessThan(5000);
    expect(mockAi.generateCalls).toBe(1);
    expect((await usageOf(account.user.id)).used).toBe(1);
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

  it('views that wait for a request whose image was refused answer that refusal from memory, without a model call', async () => {
    const { account, path } = await signedSetup('pro');
    const gated = gatedDb(env.DB, isHoldBatch);
    const firstView = call(path, {}, { ...account.bindings, DB: gated.db });
    await gated.reached;
    mockAi.failNextGenerate.push('flagged');
    const waiting = Promise.all(Array.from({ length: 3 }, () => call(path, {}, account.bindings)));
    setTimeout(gated.release, 600);
    const responses = [await firstView, ...(await waiting)];
    expect(statuses(responses)).toEqual([422, 422, 422, 422]);
    for (const response of responses) expect((await errorOf(response)).code).toBe('content_flagged');
    expect(mockAi.generateCalls).toBe(1);
    // A later view answers the refusal from memory, still without a model call.
    expect((await call(path, {}, account.bindings)).status).toBe(422);
    expect(mockAi.generateCalls).toBe(1);
    expect(await all(env.DB, "SELECT bucket FROM tool_usage WHERE bucket LIKE 'ai-making:%'")).toEqual([]);
  });

  it('views that wait for a request whose model was unavailable do not make the cover themselves: 503 cover_in_progress, no model call; the next view makes it', async () => {
    const { account, path } = await signedSetup('pro');
    // The first view claims the cover id and stops just before its credit hold; its generation then fails.
    const gated = gatedDb(env.DB, isHoldBatch);
    const firstView = call(path, {}, { ...account.bindings, DB: gated.db });
    await gated.reached;
    mockAi.failNextGenerate.push('error');
    const waiting = Promise.all(Array.from({ length: 3 }, () => call(path, {}, account.bindings)));
    setTimeout(gated.release, 600);
    const responses = [await firstView, ...(await waiting)];
    expect(responses.map((r) => r.status)).toEqual([502, 503, 503, 503]);
    expect((await errorOf(responses[0]!)).code).toBe('ai_unavailable');
    for (const response of responses.slice(1)) {
      // A waiting view's waitUntil time is mostly used up: a model call it started could be cut off unpaid.
      const error = await errorOf(response);
      expect(error.code).toBe('ai_busy');
      expect(error.details?.reason).toBe('cover_in_progress');
      expect(response.headers.get('retry-after')).toBe('10');
    }
    expect(mockAi.generateCalls).toBe(1);
    expect((await usageOf(account.user.id)).used).toBe(0);
    expect(await all(env.DB, "SELECT bucket FROM tool_usage WHERE bucket LIKE 'ai-making:%'")).toEqual([]);
    expect(await holdRows(account.user.id)).toEqual([]);
    // A fresh view claims the id and makes the cover: one more model call, charged once.
    const next = await call(path, {}, account.bindings);
    expect(next.status).toBe(200);
    expect(next.headers.get('x-ltc-credits-used')).toBe('1');
    expect(mockAi.generateCalls).toBe(2);
    expect((await usageOf(account.user.id)).used).toBe(1);
    expect(await coverRows(account.user.id)).toBe(1);
  });

  it(`views wait as long as the first one may run (CLAIM_WAIT_MS, ${CLAIM_WAIT_MS / 1000} s): a first view slower than 20 s is waited for, with one generation`, async () => {
    expect(CLAIM_WAIT_MS).toBe((1 + AI.outputCheck.retries) * 2 * AI.timeoutMs + 10_000);
    const { account, path } = await signedSetup('pro');
    // The first view claims the cover id, then stops for 21 s before its credit hold.
    const gated = gatedDb(env.DB, isHoldBatch);
    const firstView = call(path, {}, { ...account.bindings, DB: gated.db });
    await gated.reached;
    const waiting = Promise.all(Array.from({ length: 3 }, () => call(path, {}, account.bindings)));
    setTimeout(gated.release, 21_000);
    const responses = [await firstView, ...(await waiting)];
    expect(statuses(responses)).toEqual(ok(4));
    expect(mockAi.generateCalls).toBe(1);
    expect((await usageOf(account.user.id)).used).toBe(1);
  }, 60_000);
});

describe('bulk covers', () => {
  /** Delivers `deliveries`, then every message the consumer asked to retry, until none is left. */
  async function consumeAll(account: Awaited<ReturnType<typeof tool2Account>>, deliveries: { body: Json; attempts?: number }[]): Promise<number> {
    let rounds = 0;
    let pending = deliveries;
    while (pending.length > 0 && rounds < 10) {
      rounds++;
      const results = await Promise.all(pending.map((delivery) => consume(account, [delivery as never])));
      pending = results.flatMap((result) => result.retried);
    }
    return rounds;
  }

  it('a job of 10 on 1 credit, its items delivered to 5 consumers at once: one generation, one cover, the job paused once the credit is spent', async () => {
    const account = await tool2Account('free');
    await addTopup(account.user.id, 1);
    const preset = await makePreset(account);
    const created = await dash(account, 'POST', '/api/ai/batches', { preset_id: preset.id, source: { items: items(10) } });
    expect(created.status).toBe(202);
    const jobId = ((await created.json()) as Json).id as string;
    const sent = account.queue.sent.splice(0).map((message) => ({ body: message.body }));
    // Items that met the credit's hold wait (503 credits_held) and come back; then they find it spent (402).
    await consumeAll(account, sent.slice(0, 5));
    expect(mockAi.generateCalls).toBe(1);
    expect((await usageOf(account.user.id)).topup_remaining).toBe(0);
    const job = (await (await dash(account, 'GET', `/api/ai/batches/${jobId}`)).json()) as Json;
    expect(job.status).toBe('paused_no_credits');
    expect((job.items as Json[]).filter((item) => item.status === 'done')).toHaveLength(1);
    expect((job.items as Json[]).filter((item) => item.status === 'failed')).toHaveLength(0);
    expect(await holdRows(account.user.id)).toEqual([]);
  });

  it('an item that meets another request\'s hold waits without using an attempt, and is made once that request gives the credit back', async () => {
    const account = await tool2Account('free');
    await addTopup(account.user.id, 1);
    const preset = await makePreset(account);
    const created = await dash(account, 'POST', '/api/ai/batches', { preset_id: preset.id, source: { items: items(1) } });
    const jobId = ((await created.json()) as Json).id as string;
    // A cover of the same account is being made right now: it holds the only credit.
    const other = await holdAiCredit(env, account.user, Date.now(), { callsModel: true });
    const { result, retried } = await consume(account);
    expect(mockAi.generateCalls).toBe(0);
    expect(result.retryMessages).toHaveLength(1);
    expect(await first(env.DB, 'SELECT status, attempts, error_code FROM ai_batch_items WHERE batch_id = ?1 AND idx = 0', jobId)).toEqual({ status: 'queued', attempts: 0, error_code: 'ai_busy' });
    const waiting = (await (await dash(account, 'GET', `/api/ai/batches/${jobId}`)).json()) as Json;
    expect(waiting.status).not.toBe('paused_no_credits');
    // That cover fails (refused, unclean, model down): its hold is given back, and the item is made with the credit.
    await other.release();
    await consume(account, retried);
    expect(mockAi.generateCalls).toBe(1);
    const job = (await (await dash(account, 'GET', `/api/ai/batches/${jobId}`)).json()) as Json;
    expect(job.status).toBe('done');
    expect((await usageOf(account.user.id)).topup_remaining).toBe(0);
  });

  it('a job of 2 on 1 credit, both items at once, the first generation flagged: one fails, the other is made, the job is partial', async () => {
    for (let round = 0; round < 3; round++) {
      resetAi();
      const account = await tool2Account('free');
      await addTopup(account.user.id, 1);
      const preset = await makePreset(account);
      const created = await dash(account, 'POST', '/api/ai/batches', { preset_id: preset.id, source: { items: items(2) } });
      const jobId = ((await created.json()) as Json).id as string;
      const sent = account.queue.sent.splice(0).map((message) => ({ body: message.body }));
      mockAi.failNextGenerate.push('flagged');
      await consumeAll(account, sent);
      const job = (await (await dash(account, 'GET', `/api/ai/batches/${jobId}`)).json()) as Json;
      expect(job.status).toBe('partial');
      expect((job.items as Json[]).map((item) => item.status).sort()).toEqual(['done', 'failed']);
      expect(mockAi.generateCalls).toBe(2);
      expect((await usageOf(account.user.id)).topup_remaining).toBe(0);
    }
  });

  it('an item whose cover id another delivery holds waits for it, and makes the cover itself, once, when that delivery stops without one', async () => {
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    const created = await dash(account, 'POST', '/api/ai/batches', { preset_id: preset.id, source: { items: items(1) } });
    const jobId = ((await created.json()) as Json).id as string;
    // Another delivery of this item holds the claim on its cover id, and stops without a cover.
    const claim = `ai-making:${await batchCoverId(env, jobId, 0)}`;
    await run(env.DB, 'INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, 1, ?2)', claim, Date.now() + AI.creditHoldMs);
    let generatedWhileClaimed = -1;
    setTimeout(() => {
      generatedWhileClaimed = mockAi.generateCalls;
      void run(env.DB, 'DELETE FROM tool_usage WHERE bucket = ?1', claim);
    }, 600);
    const { result } = await consume(account);
    // Nothing was made while the other delivery held the claim; then this one made it, charged once.
    expect(generatedWhileClaimed).toBe(0);
    expect(mockAi.generateCalls).toBe(1);
    expect(result.retryMessages).toHaveLength(0);
    expect(await first(env.DB, 'SELECT status FROM ai_batch_items WHERE batch_id = ?1 AND idx = 0', jobId)).toEqual({ status: 'done' });
    expect((await usageOf(account.user.id)).used).toBe(1);
  });
});

describe('the hold and the charge are one decision', () => {
  it('Starter with 2 images left and no top-ups: 2 of 6 parallel covers pass; the allowance is never overdrawn', async () => {
    const user = await createUser('starter');
    const limit = (await usageOf(user.id)).limit;
    await setUsed(user, limit - 2);
    const key = (await apiKeyFor(user.id)).secret;
    const responses = await Promise.all(Array.from({ length: 6 }, (_, i) => postAccount({ key }, 'covers', { title: `Two ${i}`, style: 'geometric' })));
    expect(responses.filter((r) => r.status === 200)).toHaveLength(2);
    await expectRefusedOrHeld(responses.filter((r) => r.status !== 200), 'quota_exceeded');
    expect(mockAi.generateCalls).toBe(2);
    expect((await usageOf(user.id)).used).toBe(limit);
  });
});
