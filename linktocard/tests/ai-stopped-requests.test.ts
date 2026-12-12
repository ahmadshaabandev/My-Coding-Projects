// What a paid AI request that stopped before it finished (its Worker killed, or still at work 30 s after its
// client left, or a D1 write that failed) leaves behind, and how the next requests deal with it (review round 3,
// MONEY-R3-1 to MONEY-R3-5):
//   - its credit hold lasts AI.modelCreditHoldMs (minutes, not a day), and the 503 credits_held says when a
//     request that stopped holds the credit until (src/ai/service.ts creditsHeldError)
//   - the bulk consumer never fails an item for credits_held: on a message's last delivery the item is sent again,
//     delayed until the hold expires, and after HELD_CREDITS_WAIT_MS of that the job pauses, resumable
//   - a cover it stored but did not charge is charged by the next request together with the release of its hold
//   - the ledger row of a charge claimed before its take is 'pending', never proof of payment: a young one makes the
//     next view wait (503), an old one is taken over and charged (src/lib/quota.ts chargeRender)
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HELD_CREDITS_WAIT_MS, type AiHeldCreditsMessage } from '../src/ai/batches';
import { mockAi } from '../src/ai/mock';
import { aiHoldRange, holdAiCredit } from '../src/ai/service';
import { buildAiCoverUrl } from '../src/ai/signed-cover';
import { AI, BATCH, DAY_MS } from '../src/config';
import { all, first, run } from '../src/db/client';
import { chargeRender, type RenderCharge } from '../src/lib/quota';
import type { AiBatchQueueMessage } from '../src/types';
import { addTopup, failingDb, gatedDb, mockOutbound, postAccount, resetAi } from './ai-helpers';
import { consume, dash, items, makePreset, tool2Account, type Json, type Tool2Account } from './ai-bulk-helpers';
import { apiKeyFor, call, createSite, createUser, errorOf, sessionCookieFor, setUsed, siteSecret, usageOf } from './app-helpers';

beforeEach(() => {
  resetAi();
  mockOutbound();
});
afterEach(() => vi.restoreAllMocks());

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** The account's credit holds still in the table that count at `at` (live). */
async function liveHolds(userId: string, at = Date.now()): Promise<{ bucket: string; expires_at: number }[]> {
  const { from, to } = aiHoldRange(userId);
  return all(env.DB, 'SELECT bucket, expires_at FROM tool_usage WHERE bucket > ?1 AND bucket < ?2 AND expires_at > ?3', from, to, at);
}

/** "14:05": the UTC minute by which a hold expiring at `at` is over. */
const minuteAfter = (at: number): string => new Date(Math.ceil(at / 60_000) * 60_000).toISOString().slice(11, 16);

/** The release of a credit hold (holdAiCredit's release(), a DELETE of its bucket): failing, the hold stays as a killed Worker leaves it. */
const isHoldRelease = (sql: string, values: unknown[]): boolean => sql === 'DELETE FROM tool_usage WHERE bucket = ?1' && String(values[0]).startsWith('ai-hold:');

async function signedCover(plan: 'free' | 'starter' | 'pro'): Promise<{ account: Tool2Account; path: string }> {
  const account = await tool2Account(plan);
  const site = await createSite(account.user.id);
  const preset = await makePreset(account, { name: 'Signed', style: 'geometric', palette: ['#0f766e'] });
  const url = await buildAiCoverUrl({ baseUrl: 'http://localhost', siteId: site.id, preset: preset.id as string, title: `Stopped ${crypto.randomUUID()}`, secret: await siteSecret(site) });
  return { account, path: url.slice('http://localhost'.length) };
}

const coverOf = (userId: string) =>
  first<{ id: string; charged_to: string | null; credits_used: number; meta: string }>(env.DB, "SELECT id, charged_to, credits_used, meta FROM ai_assets WHERE owner_id = ?1 AND kind = 'cover'", userId);
const ledgerOf = (id: string) => first<{ charged_to: string; created_at: number }>(env.DB, 'SELECT charged_to, created_at FROM renders WHERE cache_key = ?1', id);

/* ------------------------------------------------------------------ */
/* MONEY-R3-2: what credits_held says                                  */
/* ------------------------------------------------------------------ */

describe('503 credits_held tells a request that may still be running from one that stopped', () => {
  it('a hold young enough to belong to a running request: Retry-After 10, "still being made", and when it expires at the latest', async () => {
    const user = await createUser('free');
    await addTopup(user.id, 1);
    const takenAt = Date.now();
    const other = await holdAiCredit(env, user, takenAt, { callsModel: true });
    const held = await postAccount({ cookie: await sessionCookieFor(user.id) }, 'covers', { title: 'Second click', style: 'geometric' });
    expect(held.status).toBe(503);
    expect(held.headers.get('retry-after')).toBe('10');
    const error = await errorOf(held);
    expect(error.details).toMatchObject({ reason: 'credits_held', retry_after_seconds: 10, held_until: new Date(takenAt + AI.modelCreditHoldMs).toISOString() });
    expect(error.message).toBe('Your remaining credits are held by AI images that are still being made. Nothing was charged; try again when they are finished.');
    await other.release();
  });

  it('every hold older than the longest request (AI.modelRequestMs): until when (UTC), nothing charged, Retry-After until then', async () => {
    const user = await createUser('free');
    await addTopup(user.id, 1);
    // Taken a minute after a request that calls the model can no longer be running; never released (its Worker stopped).
    const takenAt = Date.now() - AI.modelRequestMs - 60_000;
    await holdAiCredit(env, user, takenAt, { callsModel: true });
    const expiresAt = takenAt + AI.modelCreditHoldMs;
    const before = Date.now();
    const held = await postAccount({ cookie: await sessionCookieFor(user.id) }, 'covers', { title: 'After the stop', style: 'geometric' });
    expect(held.status).toBe(503);
    const retryAfter = Number(held.headers.get('retry-after'));
    expect(retryAfter).toBeGreaterThanOrEqual(Math.floor((expiresAt - Date.now()) / 1000));
    expect(retryAfter).toBeLessThanOrEqual(Math.ceil((expiresAt - before) / 1000));
    const error = await errorOf(held);
    expect(error.code).toBe('ai_busy');
    expect(error.details).toMatchObject({ reason: 'credits_held', retry_after_seconds: retryAfter, held_until: new Date(expiresAt).toISOString(), holds: 1, stopped_requests: 1, running: [] });
    // The owner's wording of 2026-12-05 (UTC kept for API users; the pages use details and the visitor's own time).
    expect(error.message).toBe(`Your remaining credits are held until ${minuteAfter(expiresAt)} UTC by an AI image request that stopped before it finished. Nothing was charged.`);
    expect((error.details?.usage as { topup_remaining: number }).topup_remaining).toBe(1);
    expect(mockAi.generateCalls).toBe(0);
  });

  it('Retry-After is at least 10 s, also for a stopped request\'s hold that expires sooner; Starter (allowance) too', async () => {
    const user = await createUser('starter');
    await setUsed(user, (await usageOf(user.id)).limit - 1);
    await holdAiCredit(env, user, Date.now() - AI.modelCreditHoldMs + 3000, { callsModel: true });
    const held = await postAccount({ cookie: await sessionCookieFor(user.id) }, 'qr', { url: 'https://example.com/soon', style: 'geometric' });
    expect(held.status).toBe(503);
    expect(held.headers.get('retry-after')).toBe('10');
    expect((await errorOf(held)).message).toContain('stopped before it finished');
  });

  it('several stopped holds: "by AI image requests that stopped before they finished", and details count them', async () => {
    const user = await createUser('free');
    await addTopup(user.id, 2);
    const firstAt = Date.now() - AI.modelRequestMs - 90_000;
    await holdAiCredit(env, user, firstAt, { callsModel: true });
    await holdAiCredit(env, user, Date.now() - AI.modelRequestMs - 30_000, { callsModel: true });
    const held = await postAccount({ cookie: await sessionCookieFor(user.id) }, 'covers', { title: 'Two stopped', style: 'geometric' });
    expect(held.status).toBe(503);
    const error = await errorOf(held);
    const firstExpiry = firstAt + AI.modelCreditHoldMs;
    expect(error.message).toBe(`Your remaining credits are held until ${minuteAfter(firstExpiry)} UTC by AI image requests that stopped before they finished. Nothing was charged.`);
    expect(error.details).toMatchObject({ reason: 'credits_held', held_until: new Date(firstExpiry).toISOString(), holds: 2, stopped_requests: 2, running: [] });
  });

  it('details.running names the account\'s running tool-page requests, never the refused request\'s own; a hold that may still run is counted apart', async () => {
    const user = await createUser('free');
    await addTopup(user.id, 1);
    const cookie = await sessionCookieFor(user.id);
    // A QR code from the QR page holds the only credit and is past its model call.
    const qrRef = '0123456789abcdef0123456789abcdef';
    const gated = gatedDb(env.DB, (sql) => sql.includes('SET remaining = remaining - 1'));
    const qrPost = postAccount({ cookie }, 'qr', { url: 'https://example.com/held', style: 'geometric', request_ref: qrRef }, { ...env, DB: gated.db });
    await gated.reached;
    try {
      const coverRef = 'fedcba9876543210fedcba9876543210';
      const held = await postAccount({ cookie }, 'covers', { title: 'While the QR code is made', style: 'geometric', request_ref: coverRef });
      expect(held.status).toBe(503);
      const error = await errorOf(held);
      expect(error.message).toBe('Your remaining credits are held by AI images that are still being made. Nothing was charged; try again when they are finished.');
      expect(error.details).toMatchObject({ reason: 'credits_held', holds: 1, stopped_requests: 0 });
      const running = error.details?.running as { tool: string; request_ref: string; running_ms: number }[];
      expect(running.map((request) => [request.tool, request.request_ref])).toEqual([['qr', qrRef]]);
      expect(running[0]!.running_ms).toBeGreaterThanOrEqual(0);
      // An API request (no run row of its own) sees the same running list.
      const apiHeld = await postAccount({ key: (await apiKeyFor(user.id)).secret }, 'covers', { title: 'API', style: 'geometric' });
      expect(apiHeld.status).toBe(503);
      expect(((await errorOf(apiHeld)).details?.running as { request_ref: string }[]).map((request) => request.request_ref)).toEqual([qrRef]);
    } finally {
      gated.release();
    }
    expect((await qrPost).status).toBe(200);
  });

  it('one stopped and one running hold: the running one decides (Retry-After 10, "still being made"); held_until is the first expiry', async () => {
    const user = await createUser('free');
    await addTopup(user.id, 2);
    const stoppedAt = Date.now() - AI.modelRequestMs - 30_000;
    await holdAiCredit(env, user, stoppedAt, { callsModel: true });
    const running = await holdAiCredit(env, user, Date.now(), { callsModel: true });
    const held = await postAccount({ cookie: await sessionCookieFor(user.id) }, 'covers', { title: 'Both held', style: 'geometric' });
    expect(held.status).toBe(503);
    expect(held.headers.get('retry-after')).toBe('10');
    const error = await errorOf(held);
    expect(error.message).toContain('still being made');
    expect(error.details?.held_until).toBe(new Date(stoppedAt + AI.modelCreditHoldMs).toISOString());
    expect(error.details).toMatchObject({ holds: 2, stopped_requests: 1, running: [] });
    await running.release();
  });
});

/* ------------------------------------------------------------------ */
/* MONEY-R3-1: the bulk consumer waits out held credits                */
/* ------------------------------------------------------------------ */

describe('bulk covers never fail an item because its credits are held', () => {
  async function oneItemJob(account: Tool2Account, n = 1): Promise<{ jobId: string; messages: { body: AiBatchQueueMessage }[] }> {
    const preset = await makePreset(account);
    const created = await dash(account, 'POST', '/api/ai/batches', { preset_id: preset.id, source: { items: items(n) } });
    expect(created.status).toBe(202);
    return { jobId: ((await created.json()) as Json).id as string, messages: account.queue.sent.splice(0).map((sent) => ({ body: sent.body })) };
  }
  const jobOf = async (account: Tool2Account, id: string): Promise<Json> => (await (await dash(account, 'GET', `/api/ai/batches/${id}`)).json()) as Json;
  const itemRow = (jobId: string, idx = 0) => first<{ status: string; attempts: number; error_code: string | null }>(env.DB, 'SELECT status, attempts, error_code FROM ai_batch_items WHERE batch_id = ?1 AND idx = ?2', jobId, idx);
  const lastDelivery = BATCH.queueMaxRetries + 1;

  it('on the last delivery, with a stopped request\'s hold: the item is sent again (not failed), and is made and charged once after the hold expires', async () => {
    const account = await tool2Account('free');
    await addTopup(account.user.id, 1);
    const { jobId, messages } = await oneItemJob(account);
    // A hold left by a request that stopped; it expires in 1.5 s.
    await holdAiCredit(env, account.user, Date.now() - AI.modelCreditHoldMs + 1500, { callsModel: true });
    const before = Date.now();
    const { result } = await consume(account, [{ body: messages[0]!.body, attempts: lastDelivery }]);
    expect(result.retryMessages).toEqual([]);
    expect(mockAi.generateCalls).toBe(0);
    expect(await itemRow(jobId)).toEqual({ status: 'queued', attempts: 0, error_code: 'ai_busy' });
    const job = await jobOf(account, jobId);
    expect(job.status).toBe('running');
    expect(job.counts.failed).toBe(0);
    // Sent again as a new message, delayed by at least BATCH.retryDelaySeconds (the hold expires sooner).
    expect(account.queue.sent).toHaveLength(1);
    const again = account.queue.sent.splice(0)[0]!;
    expect(again.delaySeconds).toBe(BATCH.retryDelaySeconds);
    const body = again.body as AiHeldCreditsMessage;
    expect(body).toMatchObject({ kind: 'ai-cover', batchId: jobId, item: 0, heldResends: 1 });
    expect(body.heldSince).toBeGreaterThanOrEqual(before);

    await sleep(1700);
    await consume(account, [{ body }]);
    expect(mockAi.generateCalls).toBe(1);
    expect(await itemRow(jobId)).toMatchObject({ status: 'done' });
    expect(await jobOf(account, jobId)).toMatchObject({ status: 'done', credits_used: 1, counts: { done: 1, failed: 0 } });
    expect((await usageOf(account.user.id)).topup_remaining).toBe(0);
  });

  it('the new message waits until the hold expires when that is later than the queue\'s retry delay', async () => {
    const account = await tool2Account('starter');
    await setUsed(account.user, (await usageOf(account.user.id)).limit - 1);
    const { jobId, messages } = await oneItemJob(account);
    const takenAt = Date.now() - AI.modelRequestMs - 20_000;
    const stopped = await holdAiCredit(env, account.user, takenAt, { callsModel: true });
    const before = Date.now();
    await consume(account, [{ body: messages[0]!.body, attempts: lastDelivery }]);
    const again = account.queue.sent.splice(0)[0]!;
    const untilExpiry = (takenAt + AI.modelCreditHoldMs - before) / 1000;
    expect(again.delaySeconds).toBeGreaterThanOrEqual(Math.floor(untilExpiry) - 2);
    expect(again.delaySeconds).toBeLessThanOrEqual(Math.ceil(untilExpiry));
    expect(await itemRow(jobId)).toEqual({ status: 'queued', attempts: 0, error_code: 'ai_busy' });
    // Once the hold is gone, the message makes the cover.
    await stopped.release();
    await consume(account, [{ body: again.body }]);
    expect(await jobOf(account, jobId)).toMatchObject({ status: 'done', credits_used: 1 });
    expect((await usageOf(account.user.id)).remaining).toBe(0);
  });

  it(`waits at most HELD_CREDITS_WAIT_MS (${HELD_CREDITS_WAIT_MS / 60_000} minutes) after it was first sent again; then the job pauses, uncharged and resumable`, async () => {
    expect(HELD_CREDITS_WAIT_MS).toBe(AI.bulkHeldCreditsWaitMs);
    expect(AI.bulkHeldCreditsWaitMs).toBe(2 * AI.modelCreditHoldMs);
    const account = await tool2Account('free');
    await addTopup(account.user.id, 1);
    const { jobId, messages } = await oneItemJob(account);
    const other = await holdAiCredit(env, account.user, Date.now(), { callsModel: true });

    // Within the bound: sent again once more.
    const recent: AiHeldCreditsMessage = { ...messages[0]!.body, heldResends: 3, heldSince: Date.now() - 60_000 };
    await consume(account, [{ body: recent, attempts: lastDelivery }]);
    expect(account.queue.sent.splice(0).map((sent) => (sent.body as AiHeldCreditsMessage).heldResends)).toEqual([4]);
    expect((await jobOf(account, jobId)).status).toBe('running');

    // Past it: the job pauses for held credits; the item waits, queued and uncharged, and nothing is sent.
    const old: AiHeldCreditsMessage = { ...messages[0]!.body, heldResends: 9, heldSince: Date.now() - HELD_CREDITS_WAIT_MS + 10_000 };
    await consume(account, [{ body: old, attempts: lastDelivery }]);
    expect(account.queue.sent).toEqual([]);
    const paused = await jobOf(account, jobId);
    expect(paused).toMatchObject({ status: 'paused_no_credits', counts: { queued: 1, failed: 0, done: 0 }, credits_used: 0, finished_at: null });
    expect(paused.paused.reason).toBe('credits_held');
    expect(paused.paused.message).toContain('held by its other AI images');
    expect(await itemRow(jobId)).toEqual({ status: 'queued', attempts: 0, error_code: 'ai_busy' });
    expect(mockAi.generateCalls).toBe(0);

    // Resumable: once the hold is gone, the job runs again and the cover is made.
    await other.release();
    const resumed = await dash(account, 'POST', `/api/ai/batches/${jobId}/resume`);
    expect(resumed.status).toBe(202);
    await consume(account);
    expect(await jobOf(account, jobId)).toMatchObject({ status: 'done', credits_used: 1 });
  });

  it('a job whose last credit another request holds ends done, never failed or partial, however often its messages come', async () => {
    const account = await tool2Account('free');
    await addTopup(account.user.id, 2);
    const { jobId, messages } = await oneItemJob(account, 2);
    // Another request of the account holds one of the two credits through all of this.
    const other = await holdAiCredit(env, account.user, Date.now(), { callsModel: true });
    let pending = messages.map((message) => ({ body: message.body, attempts: lastDelivery }));
    for (let round = 0; round < 4; round++) {
      await consume(account, pending);
      pending = account.queue.sent.splice(0).map((sent) => ({ body: sent.body, attempts: lastDelivery }));
      const job = await jobOf(account, jobId);
      expect(['running', 'queued']).toContain(job.status);
      expect(job.counts.failed).toBe(0);
    }
    // One cover took the free credit; the other waited without failing.
    expect(mockAi.generateCalls).toBe(1);
    expect(pending).toHaveLength(1);
    await other.release();
    await consume(account, pending);
    expect(await jobOf(account, jobId)).toMatchObject({ status: 'done', credits_used: 2, counts: { done: 2, failed: 0 } });
    expect((await usageOf(account.user.id)).topup_remaining).toBe(0);
  });
});

/* ------------------------------------------------------------------ */
/* MONEY-R3-4 and MONEY-R3-5: a stored cover a stopped request left     */
/* ------------------------------------------------------------------ */

describe('a cover that a stopped request stored but did not charge', () => {
  it('stopped before its ledger claim (hold not released): the next view charges it and deletes that hold in the same batch; one credit less, no hold left', async () => {
    const { account, path } = await signedCover('free');
    await addTopup(account.user.id, 2);
    const stopped = failingDb(env.DB, (sql, values) => sql.startsWith('INSERT INTO renders') || isHoldRelease(sql, values));
    const firstView = await call(path, {}, { ...account.bindings, DB: stopped });
    expect(firstView.status).toBeGreaterThanOrEqual(500);
    expect(mockAi.generateCalls).toBe(1);
    const cover = (await coverOf(account.user.id))!;
    expect(cover.charged_to).toBeNull();
    // The meta names the hold of the request that stored it; that hold is still live.
    const holds = await liveHolds(account.user.id);
    expect(holds.map((hold) => hold.bucket)).toEqual([(JSON.parse(cover.meta) as { credit_hold: string }).credit_hold]);
    expect((await usageOf(account.user.id)).topup_remaining).toBe(2);

    const next = await call(path, {}, account.bindings);
    expect(next.status).toBe(200);
    expect(next.headers.get('x-ltc-credits-used')).toBe('1');
    expect(mockAi.generateCalls).toBe(1);
    expect(await liveHolds(account.user.id)).toEqual([]);
    expect((await usageOf(account.user.id)).topup_remaining).toBe(1);
    // The one credit left is free to pay for the next image: no 503 credits_held.
    const another = await postAccount({ cookie: account.cookie }, 'covers', { title: 'With the last credit', style: 'geometric' });
    expect(another.status).toBe(200);
    expect((await usageOf(account.user.id)).topup_remaining).toBe(0);
  });

  /** The first view stores the cover, claims its ledger row, and stops before the batch that takes the credit commits. */
  async function stoppedBeforeTake(): Promise<{ account: Tool2Account; path: string; id: string }> {
    const { account, path } = await signedCover('starter');
    const stopped = failingDb(env.DB, (sql, values) => sql.includes('SET used = used + 1') || isHoldRelease(sql, values));
    const firstView = await call(path, {}, { ...account.bindings, DB: stopped });
    expect(firstView.status).toBeGreaterThanOrEqual(500);
    const cover = (await coverOf(account.user.id))!;
    expect(cover.charged_to).toBeNull();
    // The claim before the take is unpaid, and says so.
    expect((await ledgerOf(cover.id))?.charged_to).toBe('pending');
    expect((await usageOf(account.user.id)).used).toBe(0);
    return { account, path, id: cover.id };
  }

  it('stopped between its ledger claim and its take: the next view is not served the cover for free (503 cover_in_progress while the claim is young)', async () => {
    const { account, path, id } = await stoppedBeforeTake();
    const next = await call(path, {}, account.bindings);
    expect(next.status).toBe(503);
    const error = await errorOf(next);
    expect(error.code).toBe('ai_busy');
    expect(error.details?.reason).toBe('cover_in_progress');
    expect(next.headers.get('retry-after')).toBe('10');
    expect((await coverOf(account.user.id))!.charged_to).toBeNull();
    expect((await ledgerOf(id))?.charged_to).toBe('pending');
    expect((await usageOf(account.user.id)).used).toBe(0);
    expect(mockAi.generateCalls).toBe(1);
  }, 20_000);

  it('a pending claim older than the claim on a cover id (AI.creditHoldMs) is unpaid: the next view takes it over, charges once and releases the stopped holder\'s hold', async () => {
    const { account, path, id } = await stoppedBeforeTake();
    expect(await liveHolds(account.user.id)).toHaveLength(1);
    // That claim was made longer ago than any live charge can take.
    await run(env.DB, 'UPDATE renders SET created_at = created_at - ?2 WHERE cache_key = ?1', id, AI.creditHoldMs + 1000);
    const next = await call(path, {}, account.bindings);
    expect(next.status).toBe(200);
    expect(next.headers.get('x-ltc-credits-used')).toBe('1');
    expect((await usageOf(account.user.id)).used).toBe(1);
    expect((await ledgerOf(id))?.charged_to).toBe('plan');
    expect((await coverOf(account.user.id))).toMatchObject({ charged_to: 'plan', credits_used: 1 });
    expect(await liveHolds(account.user.id)).toEqual([]);
    // Charged once: later views are free.
    const later = await call(path, {}, account.bindings);
    expect(later.headers.get('x-ltc-credits-used')).toBe('0');
    expect((await usageOf(account.user.id)).used).toBe(1);
    expect(mockAi.generateCalls).toBe(1);
  });
});

/* ------------------------------------------------------------------ */
/* MONEY-R3-5 at the ledger: the claim is 'pending' until the take       */
/* ------------------------------------------------------------------ */

describe('chargeRender: a pending claim is unpaid, and a take-over never charges twice', () => {
  const NOW = Date.UTC(2026, 10, 30, 12);
  function aiImage(cacheKey: string): RenderCharge {
    return { cacheKey, siteId: null, source: 'api', template: 'ai-cover', width: 1200, height: 630, format: 'png', bytes: 1000, r2Key: `ai/u/x/${cacheKey}.png`, ttlMs: 7 * DAY_MS };
  }

  it('without takeOverPendingBefore (every image but fixed-id AI covers) a pending row is a duplicate, as before', async () => {
    const user = await createUser('starter', NOW);
    const key = `ck_pending_${crypto.randomUUID()}`;
    const failing = failingDb(env.DB, (sql) => sql.includes('SET used = used + 1'));
    await expect(chargeRender(failing, user, aiImage(key), NOW)).rejects.toThrow('simulated');
    expect((await ledgerOf(key))?.charged_to).toBe('pending');
    expect(await chargeRender(env.DB, user, aiImage(key), NOW + 3_600_000)).toEqual({ status: 'duplicate' });
    expect((await usageOf(user.id, NOW + 3_600_000)).used).toBe(0);
  });

  it('a claimant whose take comes after another request took its pending row over takes nothing: one charge in all', async () => {
    const user = await createUser('starter', NOW);
    const key = `ck_takeover_${crypto.randomUUID()}`;
    // A: claims at NOW and is held just before its take batch.
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let reach!: () => void;
    const reached = new Promise<void>((resolve) => (reach = resolve));
    const slow = new Proxy(env.DB, {
      get(target, prop) {
        if (prop === 'batch') {
          return async (statements: D1PreparedStatement[]) => {
            reach();
            await gate;
            return target.batch(statements);
          };
        }
        const value = Reflect.get(target, prop, target) as unknown;
        return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
      },
    });
    const a = chargeRender(slow, user, aiImage(key), NOW);
    await reached;
    expect((await ledgerOf(key))?.charged_to).toBe('pending');
    // B: later than AI.creditHoldMs after A's claim, takes the row over and charges.
    const later = NOW + AI.creditHoldMs + 1000;
    const b = await chargeRender(env.DB, user, aiImage(key), later, { takeOverPendingBefore: later - AI.creditHoldMs });
    expect(b.status).toBe('charged');
    expect(await ledgerOf(key)).toEqual({ charged_to: 'plan', created_at: later });
    // A goes on: its label, count and take no longer match its row, so it takes nothing, and says another request holds it.
    release();
    expect(await a).toEqual({ status: 'duplicate' });
    expect((await usageOf(user.id, later)).used).toBe(1);
    expect(await ledgerOf(key)).toEqual({ charged_to: 'plan', created_at: later });
  });

  it('a top-up charge labels its row in the take batch too: the claim is pending, the take makes it topup', async () => {
    const user = await createUser('free', NOW);
    await addTopup(user.id, 1, NOW);
    const key = `ck_topup_${crypto.randomUUID()}`;
    const charged = await chargeRender(env.DB, user, aiImage(key), NOW, { fromAllowance: false });
    expect(charged).toMatchObject({ status: 'charged', chargedTo: 'topup' });
    expect((await ledgerOf(key))?.charged_to).toBe('topup');
    // Nothing left: the pending claim is released again.
    const none = `ck_none_${crypto.randomUUID()}`;
    expect((await chargeRender(env.DB, user, aiImage(none), NOW, { fromAllowance: false })).status).toBe('quota_exceeded');
    expect(await ledgerOf(none)).toBeNull();
  });
});
