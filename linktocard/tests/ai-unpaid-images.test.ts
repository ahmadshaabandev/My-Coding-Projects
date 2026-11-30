// AI images whose charge did not complete (review round 4):
//   - MONEY-R4-1: a bulk item whose take batch failed after its ledger claim ends done and charged once. The next
//     delivery holds the item's claim, so no other attempt at its cover id is live, and it takes the 'pending' claim
//     an earlier delivery left over at once (PresetCoverJob.takeOverPendingBefore in src/ai/service.ts). A pending
//     claim made after the delivery claimed the item is never taken over, and on a message's last delivery an item
//     whose cover is still in progress is sent again, not failed; after AI.bulkHeldCreditsWaitMs its job pauses
//     (paused_reason cover_in_progress), resumable
//   - MONEY-R4-2: a cover or QR code is served from /i/ai/ and listed (GET /api/ai/assets, the recent renders, the
//     read-only AI tab, a batch ZIP) only once it is paid (src/ai/storage.ts servedSql); the charge marks it paid in
//     the batch that takes the credit (src/lib/quota.ts markAsset). Paid and free images are served as before.
// And the re-review of round 4:
//   - MONEY-R4R-1: a take batch that commits and loses its answer (a D1 error after the commit) on a delivery that may not
//     retry the item (its last attempt, or the message's last delivery) took the credit and marked the cover paid: the
//     item ends done with that charge (src/ai/batches.ts itemFailed reads paidPresetCover before it fails an item), never
//     failed as "Nothing was charged for it" while the cover is served and listed
//   - MONEY-R4R-2: a take batch that fails without an answer keeps its delivery's credit hold for the stored cover
//     (AiCreditHold.keep in src/ai/service.ts newPresetCover), so another item of the account cannot hold that credit and
//     call the model before the next delivery charges the cover (with that hold, heldBy); a 402 still gives it back
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HELD_CREDITS_WAIT_MS, type AiHeldCreditsMessage } from '../src/ai/batches';
import { mockAi } from '../src/ai/mock';
import { CLAIM_WAIT_MS, aiHoldRange, paidPresetCover } from '../src/ai/service';
import { buildAiCoverUrl } from '../src/ai/signed-cover';
import { AI, BATCH, DAY_MS } from '../src/config';
import { all, first, run } from '../src/db/client';
import { chargeRender, type RenderCharge } from '../src/lib/quota';
import type { AiBatchQueueMessage, Env } from '../src/types';
import { COVER_PREVIEW, QR_PREVIEW, PREVIEW_BODY, addTopup, failingDb, gatedDb, lostAnswerDb, mockOutbound, pathOf, postAccount, postTool, resetAi } from './ai-helpers';
import { consume, dash, items, makePreset, tool2Account, zipNames, type Json, type Tool2Account } from './ai-bulk-helpers';
import { bytesOf, call, createSite, createUser, sessionCookieFor, setUsed, siteSecret, usageOf } from './app-helpers';

beforeEach(() => {
  resetAi();
  mockOutbound();
});
afterEach(() => vi.restoreAllMocks());

const OFF = { AI_ENABLED: 'false' } as const;
const lastDelivery = BATCH.queueMaxRetries + 1;
/** The take batch of an allowance charge (src/lib/quota.ts TAKE_FROM_ALLOWANCE_SQL). */
const isAllowanceTake = (sql: string): boolean => sql.includes('SET used = used + 1');

type AssetRow = { id: string; kind: string; mime: string; charged_to: string | null; credits_used: number; meta: string; r2_key: string; width: number; height: number; bytes: number };
const coverOf = (userId: string) => first<AssetRow>(env.DB, "SELECT * FROM ai_assets WHERE owner_id = ?1 AND kind = 'cover' ORDER BY created_at LIMIT 1", userId);
const ledgerOf = (id: string) => first<{ charged_to: string; created_at: number }>(env.DB, 'SELECT charged_to, created_at FROM renders WHERE cache_key = ?1', id);

async function liveHolds(userId: string): Promise<unknown[]> {
  const { from, to } = aiHoldRange(userId);
  return all(env.DB, 'SELECT bucket FROM tool_usage WHERE bucket > ?1 AND bucket < ?2 AND expires_at > ?3', from, to, Date.now());
}

/** The ids GET /api/ai/assets lists for this account. */
async function listed(account: Pick<Tool2Account, 'cookie' | 'bindings'>): Promise<string[]> {
  const response = await dash(account, 'GET', '/api/ai/assets');
  expect(response.status).toBe(200);
  return ((await response.json()) as { assets: { id: string }[] }).assets.map((asset) => asset.id);
}

/** The ids of the dashboard's recent renders (GET /api/renders). */
async function recentRenders(account: Pick<Tool2Account, 'cookie' | 'bindings'>): Promise<{ id: string; charged_to: string }[]> {
  return ((await (await dash(account, 'GET', '/api/renders')).json()) as { renders: { id: string; charged_to: string }[] }).renders;
}

const served = async (path: string, bindings: Env = env, method = 'GET'): Promise<number> => (await call(path, { method }, bindings)).status;

it('the waits and the Retry-After of a cover being made live in src/config.ts AI, with the values they had in src/ai/service.ts', () => {
  expect(AI.busyRetryAfterSeconds).toBe(10);
  expect(AI.claimWaitMs).toBe((1 + AI.outputCheck.retries) * 2 * AI.timeoutMs + 10_000);
  expect(AI.claimWaitMs).toBe(130_000);
  expect(CLAIM_WAIT_MS).toBe(AI.claimWaitMs);
  expect(AI.waitUntilGraceMs).toBe(30_000);
  expect(AI.modelRequestMs).toBe((1 + AI.outputCheck.retries) * 2 * AI.timeoutMs + AI.waitUntilGraceMs + 30_000);
});

/* ------------------------------------------------------------------ */
/* MONEY-R4-1: bulk items                                              */
/* ------------------------------------------------------------------ */

describe('a bulk item whose charge an earlier delivery left unfinished', () => {
  async function oneItemJob(account: Tool2Account): Promise<{ jobId: string; body: AiBatchQueueMessage }> {
    const preset = await makePreset(account);
    const created = await dash(account, 'POST', '/api/ai/batches', { preset_id: preset.id, source: { items: items(1) } });
    expect(created.status).toBe(202);
    return { jobId: ((await created.json()) as Json).id as string, body: account.queue.sent.splice(0)[0]!.body };
  }
  const jobOf = async (account: Tool2Account, id: string): Promise<Json> => (await (await dash(account, 'GET', `/api/ai/batches/${id}`)).json()) as Json;
  const itemRow = (jobId: string) => first<{ status: string; attempts: number; error_code: string | null; credits_used: number | null }>(env.DB, 'SELECT status, attempts, error_code, credits_used FROM ai_batch_items WHERE batch_id = ?1 AND idx = 0', jobId);

  /** Delivery 1 stores the cover, claims its ledger row and fails in the batch that takes the credit (a D1 error). */
  async function takeFailsOnDelivery1(account: Tool2Account, body: AiBatchQueueMessage): Promise<AssetRow> {
    const first = await consume(account, [{ body }], { ...account.bindings, DB: failingDb(env.DB, isAllowanceTake) });
    expect(first.retried).toEqual([{ body, attempts: 2 }]);
    const cover = (await coverOf(account.user.id))!;
    expect(cover.charged_to).toBeNull();
    expect((await ledgerOf(cover.id))?.charged_to).toBe('pending');
    expect((await usageOf(account.user.id)).used).toBe(0);
    expect(mockAi.generateCalls).toBe(1);
    return cover;
  }

  it('the take batch fails on delivery 1 and deliveries 2 to 6 follow: the item ends done and charged once, the job done, and the cover is served only once charged', async () => {
    const account = await tool2Account('starter');
    const { jobId, body } = await oneItemJob(account);
    const cover = await takeFailsOnDelivery1(account, body);
    expect(await itemRow(jobId)).toMatchObject({ status: 'queued', attempts: 1, error_code: 'internal_error' });
    // Not paid yet: not served and not listed.
    expect(await served(`/i/ai/${cover.id}.png`)).toBe(404);
    expect(await listed(account)).not.toContain(cover.id);

    // Deliveries 2 to 6 come with the queue's delays (the claim is 40 s old at delivery 2, then 33 s older at each);
    // the later ones are duplicates of a message the queue had already delivered (at-least-once).
    for (let attempts = 2; attempts <= lastDelivery; attempts++) {
      await run(env.DB, "UPDATE renders SET created_at = created_at - ?2 WHERE cache_key = ?1 AND charged_to = 'pending'", cover.id, attempts === 2 ? 40_000 : 33_000);
      const { retried } = await consume(account, [{ body, attempts }]);
      expect(retried).toEqual([]);
      expect(await itemRow(jobId)).toMatchObject({ status: 'done', error_code: null, credits_used: 1 });
    }
    expect(await jobOf(account, jobId)).toMatchObject({ status: 'done', credits_used: 1, counts: { done: 1, failed: 0 }, paused: null });
    expect((await usageOf(account.user.id)).used).toBe(1);
    expect((await ledgerOf(cover.id))?.charged_to).toBe('plan');
    expect(await coverOf(account.user.id)).toMatchObject({ id: cover.id, charged_to: 'plan', credits_used: 1 });
    expect(mockAi.generateCalls).toBe(1);
    expect(await liveHolds(account.user.id)).toEqual([]);
    // Paid from its charge on: served, listed, and in the job's ZIP.
    expect(await served(`/i/ai/${cover.id}.png`)).toBe(200);
    expect(await listed(account)).toContain(cover.id);
    expect(zipNames(await bytesOf(await dash(account, 'GET', `/api/ai/batches/${jobId}/zip`)))).toHaveLength(1);
  }, 60_000);

  // MONEY-R4R-1: the take batch commits and its answer is lost (a D1 error after the commit, which chargeRender
  // documents) on a delivery that may not retry the item. The credit was taken and the cover marked paid in that
  // batch, so the item ends done with its charge, never failed as "Nothing was charged for it".
  it.each([
    { when: "the item's last attempt", itemAttempts: BATCH.maxRowAttempts - 1, attempts: 3 },
    { when: "the message's last delivery", itemAttempts: 0, attempts: lastDelivery },
  ])('a take batch that commits but loses its answer on $when: the item ends done with its charge, not failed as uncharged (MONEY-R4R-1)', async ({ itemAttempts, attempts }) => {
    const account = await tool2Account('starter');
    const { jobId, body } = await oneItemJob(account);
    await run(env.DB, 'UPDATE ai_batch_items SET attempts = ?2 WHERE batch_id = ?1', jobId, itemAttempts);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { retried } = await consume(account, [{ body, attempts }], { ...account.bindings, DB: lostAnswerDb(env.DB, isAllowanceTake) });
    expect(retried).toEqual([]);
    expect(account.queue.sent).toEqual([]);
    const cover = (await coverOf(account.user.id))!;
    expect(cover).toMatchObject({ charged_to: 'plan', credits_used: 1 });
    expect((await usageOf(account.user.id)).used).toBe(1);
    expect(await first(env.DB, 'SELECT status, attempts, asset_id, credits_used, error_code, error_message FROM ai_batch_items WHERE batch_id = ?1 AND idx = 0', jobId)).toEqual({
      status: 'done',
      attempts: itemAttempts + 1,
      asset_id: cover.id,
      credits_used: 1,
      error_code: null,
      error_message: null,
    });
    expect(await jobOf(account, jobId)).toMatchObject({ status: 'done', credits_used: 1, counts: { done: 1, failed: 0 }, paused: null });
    // What the customer paid for is theirs: served, listed, and in the job's ZIP.
    expect(await served(`/i/ai/${cover.id}.png`)).toBe(200);
    expect(await listed(account)).toContain(cover.id);
    expect(zipNames(await bytesOf(await dash(account, 'GET', `/api/ai/batches/${jobId}/zip`)))).toHaveLength(1);
    expect(mockAi.generateCalls).toBe(1);
    expect(await liveHolds(account.user.id)).toEqual([]);
  });

  it('a take batch that fails before its commit on the last attempt still fails the item uncharged: the cover is not served and nothing is taken (MONEY-R4R-1)', async () => {
    const account = await tool2Account('starter');
    const { jobId, body } = await oneItemJob(account);
    await run(env.DB, 'UPDATE ai_batch_items SET attempts = ?2 WHERE batch_id = ?1', jobId, BATCH.maxRowAttempts - 1);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { retried } = await consume(account, [{ body, attempts: 3 }], { ...account.bindings, DB: failingDb(env.DB, isAllowanceTake) });
    expect(retried).toEqual([]);
    const cover = (await coverOf(account.user.id))!;
    expect(cover.charged_to).toBeNull();
    expect((await usageOf(account.user.id)).used).toBe(0);
    expect(await itemRow(jobId)).toMatchObject({ status: 'failed', error_code: 'internal_error', credits_used: null });
    expect(await jobOf(account, jobId)).toMatchObject({ status: 'failed', credits_used: 0, counts: { done: 0, failed: 1 } });
    expect(await served(`/i/ai/${cover.id}.png`)).toBe(404);
    expect(await listed(account)).not.toContain(cover.id);
  });

  it('paidPresetCover only reads: an unpaid cover is null, and a paid ledger row marks a cover that has no mark yet (MONEY-R4R-1)', async () => {
    const account = await tool2Account('starter');
    const { body } = await oneItemJob(account);
    const cover = await takeFailsOnDelivery1(account, body);
    // Its charge is pending: not paid, and nothing is taken, made or waited for.
    const started = Date.now();
    expect(await paidPresetCover(env, account.user.id, cover.id, Date.now())).toBeNull();
    expect(Date.now() - started).toBeLessThan(1000);
    expect((await ledgerOf(cover.id))?.charged_to).toBe('pending');
    expect((await usageOf(account.user.id)).used).toBe(0);
    // A ledger row that says it was paid marks the cover, as storedPresetCover does; another account's id is never its own.
    await run(env.DB, "UPDATE renders SET charged_to = 'plan' WHERE cache_key = ?1", cover.id);
    expect(await paidPresetCover(env, 'usr_someoneelse', cover.id, Date.now())).toBeNull();
    expect(await paidPresetCover(env, account.user.id, cover.id, Date.now())).toMatchObject({ row: { id: cover.id, charged_to: 'plan', credits_used: 1 }, creditsUsed: 1, creditsTaken: 0 });
    expect(await coverOf(account.user.id)).toMatchObject({ charged_to: 'plan', credits_used: 1 });
    expect((await usageOf(account.user.id)).used).toBe(0);
    expect(await paidPresetCover(env, account.user.id, 'f'.repeat(64), Date.now())).toBeNull();
    expect(mockAi.generateCalls).toBe(1);
  });

  // MONEY-R4R-2: a take batch that fails (a D1 error, its outcome unknown) leaves the stored cover waiting for its
  // charge, so its delivery's credit hold is kept, not given back: no other image of the account can hold that credit
  // and call the model meanwhile. The charge that takes the cover over deletes the hold (heldBy).
  it('a take batch that fails keeps its credit hold for the stored cover: with one credit left, the other item calls no model until that cover is charged, then pauses (MONEY-R4R-2)', async () => {
    const account = await tool2Account('starter');
    const limit = (await usageOf(account.user.id)).limit;
    await setUsed(account.user, limit - 1);
    const preset = await makePreset(account);
    const created = await dash(account, 'POST', '/api/ai/batches', { preset_id: preset.id, source: { items: items(2) } });
    expect(created.status).toBe(202);
    const jobId = ((await created.json()) as Json).id as string;
    const [m0, m1] = account.queue.sent.splice(0).map((sent) => sent.body);
    expect([m0!.item, m1!.item]).toEqual([0, 1]);
    const rowOf = (idx: number) => first<{ status: string; error_code: string | null; credits_used: number | null }>(env.DB, 'SELECT status, error_code, credits_used FROM ai_batch_items WHERE batch_id = ?1 AND idx = ?2', jobId, idx);

    // Item 0: model call 1, the cover stored, and its take fails: retried, and its hold is still there.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const item0 = await consume(account, [{ body: m0! }], { ...account.bindings, DB: failingDb(env.DB, isAllowanceTake) });
    expect(item0.retried).toHaveLength(1);
    expect(mockAi.generateCalls).toBe(1);
    expect(await liveHolds(account.user.id)).toHaveLength(1);
    // Item 1: the one credit left is held for item 0's cover, so it waits (credits_held), with no model call.
    const item1 = await consume(account, [{ body: m1! }]);
    expect(item1.retried).toHaveLength(1);
    expect(await rowOf(1)).toMatchObject({ status: 'queued', error_code: 'ai_busy' });
    expect(mockAi.generateCalls).toBe(1);
    // Item 0's next delivery charges the stored cover; the hold goes in the batch that takes the credit.
    expect((await consume(account, item0.retried)).retried).toEqual([]);
    expect(await rowOf(0)).toMatchObject({ status: 'done', credits_used: 1 });
    expect(await liveHolds(account.user.id)).toEqual([]);
    expect((await usageOf(account.user.id)).used).toBe(limit);
    // Item 1 then finds no credit: the job pauses for credits, and the model was called once in all.
    await consume(account, item1.retried);
    const job = await jobOf(account, jobId);
    expect(job).toMatchObject({ status: 'paused_no_credits', credits_used: 1, counts: { done: 1, queued: 1, failed: 0 } });
    expect(job.paused.reason).toBe('quota_exceeded');
    expect(mockAi.generateCalls).toBe(1);
  }, 30_000);

  it('a take that answers 402 (a card took the last credit meanwhile) gives its hold back: the cover is gone and the job pauses (MONEY-R4R-2)', async () => {
    const account = await tool2Account('starter');
    const limit = (await usageOf(account.user.id)).limit;
    await setUsed(account.user, limit - 1);
    const { jobId, body } = await oneItemJob(account);
    const slow = gatedDb(env.DB, isAllowanceTake);
    const delivery = consume(account, [{ body }], { ...account.bindings, DB: slow.db });
    await slow.reached;
    expect(await liveHolds(account.user.id)).toHaveLength(1);
    await setUsed(account.user, limit);
    slow.release();
    expect((await delivery).retried).toEqual([]);
    expect(await coverOf(account.user.id)).toBeNull();
    expect(await liveHolds(account.user.id)).toEqual([]);
    expect(await jobOf(account, jobId)).toMatchObject({ status: 'paused_no_credits', credits_used: 0, counts: { queued: 1, done: 0 } });
    expect((await usageOf(account.user.id)).used).toBe(limit);
  });

  it('a second delivery of the message while the first is charging finds the item claimed: it takes nothing over and charges nothing', async () => {
    const account = await tool2Account('starter');
    const { jobId, body } = await oneItemJob(account);
    const slow = gatedDb(env.DB, isAllowanceTake);
    const a = consume(account, [{ body }], { ...account.bindings, DB: slow.db });
    await slow.reached;
    const cover = (await coverOf(account.user.id))!;
    const claim = (await ledgerOf(cover.id))!;
    expect(claim.charged_to).toBe('pending');
    const b = await consume(account, [{ body, attempts: 2 }]);
    expect(b.retried).toHaveLength(1);
    expect(await ledgerOf(cover.id)).toEqual(claim);
    expect((await usageOf(account.user.id)).used).toBe(0);
    slow.release();
    expect((await a).retried).toEqual([]);
    await consume(account, b.retried);
    expect(await jobOf(account, jobId)).toMatchObject({ status: 'done', credits_used: 1, counts: { done: 1, failed: 0 } });
    expect((await usageOf(account.user.id)).used).toBe(1);
    expect(mockAi.generateCalls).toBe(1);
  });

  it('even a delivery whose item claim timed out while it was charging (past the consumer\'s wall clock, simulated) is charged once in all', async () => {
    const account = await tool2Account('starter');
    const { jobId, body } = await oneItemJob(account);
    const slow = gatedDb(env.DB, isAllowanceTake);
    const a = consume(account, [{ body }], { ...account.bindings, DB: slow.db });
    await slow.reached;
    const cover = (await coverOf(account.user.id))!;
    const claim = (await ledgerOf(cover.id))!;
    await run(env.DB, 'UPDATE ai_batch_items SET claimed_at = claimed_at - ?2 WHERE batch_id = ?1', jobId, BATCH.claimTimeoutMinutes * 60_000 + 1000);
    // B claims the item, takes A's pending claim over and charges the cover A stored, with no model call.
    const b = await consume(account, [{ body, attempts: 2 }]);
    expect(b.retried).toEqual([]);
    const taken = (await ledgerOf(cover.id))!;
    expect(taken.charged_to).toBe('plan');
    expect(taken.created_at).toBeGreaterThan(claim.created_at);
    expect((await usageOf(account.user.id)).used).toBe(1);
    // A's take comes after: its row is no longer its own, so it takes nothing.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    slow.release();
    expect((await a).retried).toEqual([]);
    expect((await usageOf(account.user.id)).used).toBe(1);
    expect(await ledgerOf(cover.id)).toEqual(taken);
    expect(await jobOf(account, jobId)).toMatchObject({ status: 'done', credits_used: 1, counts: { done: 1, failed: 0 } });
    expect(mockAi.generateCalls).toBe(1);
    expect(await liveHolds(account.user.id)).toEqual([]);
  });

  it('a pending claim made after the delivery claimed the item is a live charge, never taken over: on the last delivery the item is sent again, not failed, and that charge is the only one', async () => {
    const account = await tool2Account('starter');
    const { jobId, body } = await oneItemJob(account);
    // Delivery 1 stores the cover and stops before its ledger claim.
    const first = await consume(account, [{ body }], { ...account.bindings, DB: failingDb(env.DB, (sql) => sql.startsWith('INSERT INTO renders')) });
    expect(first.retried).toHaveLength(1);
    const cover = (await coverOf(account.user.id))!;
    expect(await ledgerOf(cover.id)).toBeNull();
    // Another charge of this cover claims its ledger row later than the next delivery claims the item, and is held before its take.
    const claimant = gatedDb(env.DB, isAllowanceTake);
    const charge: RenderCharge = { cacheKey: cover.id, siteId: null, source: 'api', template: 'ai-cover', width: cover.width, height: cover.height, format: 'png', bytes: cover.bytes, r2Key: cover.r2_key, ttlMs: 30 * DAY_MS };
    const claimedAt = Date.now() + 60_000;
    const charging = chargeRender(claimant.db, account.user, charge, claimedAt);
    await claimant.reached;

    const before = Date.now();
    const { result } = await consume(account, [{ body, attempts: lastDelivery }]);
    expect(result.retryMessages).toEqual([]);
    // Not taken over, nothing charged, and the item is not failed: it is sent again as a new message.
    expect(await ledgerOf(cover.id)).toEqual({ charged_to: 'pending', created_at: claimedAt });
    expect((await usageOf(account.user.id)).used).toBe(0);
    expect(await itemRow(jobId)).toMatchObject({ status: 'queued', attempts: 1, error_code: 'ai_busy' });
    expect((await jobOf(account, jobId))).toMatchObject({ status: 'running', counts: { failed: 0 } });
    expect(account.queue.sent).toHaveLength(1);
    const again = account.queue.sent.splice(0)[0]!;
    expect(again.delaySeconds).toBe(BATCH.retryDelaySeconds);
    expect(again.body as AiHeldCreditsMessage).toMatchObject({ kind: 'ai-cover', batchId: jobId, item: 0, heldResends: 1 });
    expect((again.body as AiHeldCreditsMessage).heldSince).toBeGreaterThanOrEqual(before);

    // That charge lands; the item is done with it, and nothing more is taken.
    claimant.release();
    expect(await charging).toMatchObject({ status: 'charged', chargedTo: 'plan' });
    await consume(account, [{ body: again.body }]);
    expect(await jobOf(account, jobId)).toMatchObject({ status: 'done', credits_used: 1, counts: { done: 1, failed: 0 } });
    expect((await usageOf(account.user.id)).used).toBe(1);
    expect(await coverOf(account.user.id)).toMatchObject({ charged_to: 'plan' });
    expect(mockAi.generateCalls).toBe(1);
  }, 30_000);

  it(`a cover still in progress after HELD_CREDITS_WAIT_MS (${HELD_CREDITS_WAIT_MS / 60_000} minutes) of waits pauses the job (cover_in_progress), uncharged and resumable; resumed, it is charged once`, async () => {
    const account = await tool2Account('starter');
    const { jobId, body } = await oneItemJob(account);
    const cover = await takeFailsOnDelivery1(account, body);
    // As if that claim were a live one, made after the next delivery's claim.
    await run(env.DB, 'UPDATE renders SET created_at = ?2 WHERE cache_key = ?1', cover.id, Date.now() + 60_000);
    const old: AiHeldCreditsMessage = { ...body, heldResends: 9, heldSince: Date.now() - HELD_CREDITS_WAIT_MS + 10_000 };
    await consume(account, [{ body: old, attempts: lastDelivery }]);
    expect(account.queue.sent).toEqual([]);
    const paused = await jobOf(account, jobId);
    expect(paused).toMatchObject({ status: 'paused_no_credits', credits_used: 0, counts: { queued: 1, failed: 0, done: 0 }, finished_at: null });
    expect(paused.paused.reason).toBe('cover_in_progress');
    expect(paused.paused.message).toContain('still being made');
    expect(await itemRow(jobId)).toMatchObject({ status: 'queued', error_code: 'ai_busy' });
    expect((await usageOf(account.user.id)).used).toBe(0);

    // That charge stopped (its claim is older than the next delivery's): resumed, the item takes it over and is charged once.
    await run(env.DB, 'UPDATE renders SET created_at = ?2 WHERE cache_key = ?1', cover.id, Date.now() - 1000);
    expect((await dash(account, 'POST', `/api/ai/batches/${jobId}/resume`)).status).toBe(202);
    await consume(account);
    expect(await jobOf(account, jobId)).toMatchObject({ status: 'done', credits_used: 1, counts: { done: 1, failed: 0 } });
    expect((await usageOf(account.user.id)).used).toBe(1);
    expect(mockAi.generateCalls).toBe(1);
  }, 30_000);
});

/* ------------------------------------------------------------------ */
/* MONEY-R4-2: served and listed only once paid                        */
/* ------------------------------------------------------------------ */

describe('a cover or QR code is served and listed only once it is paid', () => {
  async function signedCoverPath(account: Tool2Account, title = `Unpaid ${crypto.randomUUID()}`): Promise<string> {
    const site = await createSite(account.user.id);
    const preset = await makePreset(account, { name: 'Signed', style: 'geometric', palette: ['#0f766e'] });
    const url = await buildAiCoverUrl({ baseUrl: 'http://localhost', siteId: site.id, preset: preset.id as string, title, secret: await siteSecret(site) });
    return url.slice('http://localhost'.length);
  }
  const off = (account: Tool2Account): Tool2Account => ({ ...account, bindings: { ...account.bindings, ...OFF } });

  it('a signed cover whose take batch failed: 404 at /i/ai/, not listed (assets, recent renders, the read-only tab), HEAD says it is not stored; once a view charges it, all of these show it', async () => {
    const account = await tool2Account('starter');
    const path = await signedCoverPath(account);
    const firstView = await call(path, {}, { ...account.bindings, DB: failingDb(env.DB, isAllowanceTake) });
    expect(firstView.status).toBeGreaterThanOrEqual(500);
    const cover = (await coverOf(account.user.id))!;
    expect(cover.charged_to).toBeNull();
    expect((await ledgerOf(cover.id))?.charged_to).toBe('pending');

    expect(await served(`/i/ai/${cover.id}.png`)).toBe(404);
    expect(await served(`/i/ai/${cover.id}.png`, env, 'HEAD')).toBe(404);
    expect(await served(`/i/ai/${cover.id}.png`, { ...env, ...OFF })).toBe(404);
    expect(await listed(account)).not.toContain(cover.id);
    expect((await recentRenders(account)).map((render) => render.id)).not.toContain(cover.id);
    expect(((await (await dash(off(account), 'GET', '/api/me')).json()) as Json).ai_read_only).toBe(false);
    const head = await call(path, { method: 'HEAD' }, account.bindings);
    expect(head.status).toBe(200);
    expect(head.headers.get('x-ltc-cache')).toBe('miss');
    expect(head.headers.get('content-length')).toBeNull();

    // The claim is older than any live charge: the next view charges it, once.
    await run(env.DB, 'UPDATE renders SET created_at = created_at - ?2 WHERE cache_key = ?1', cover.id, AI.creditHoldMs + 1000);
    const next = await call(path, {}, account.bindings);
    expect(next.status).toBe(200);
    expect(next.headers.get('x-ltc-credits-used')).toBe('1');
    expect((await usageOf(account.user.id)).used).toBe(1);
    expect(await served(`/i/ai/${cover.id}.png`)).toBe(200);
    expect(await served(`/i/ai/${cover.id}.png`, { ...env, ...OFF })).toBe(200);
    expect(await listed(account)).toContain(cover.id);
    expect(await recentRenders(account)).toContainEqual(expect.objectContaining({ id: cover.id, charged_to: 'plan' }));
    expect(((await (await dash(off(account), 'GET', '/api/me')).json()) as Json).ai_read_only).toBe(true);
    expect((await call(path, { method: 'HEAD' }, account.bindings)).headers.get('x-ltc-cache')).toBe('hit');
    expect(mockAi.generateCalls).toBe(1);
  }, 20_000);

  it('a QR code whose charge failed: neither its PNG nor its SVG is served or listed, and nothing was charged', async () => {
    const user = await createUser('starter');
    const account = { cookie: await sessionCookieFor(user.id), bindings: env };
    const response = await postAccount({ cookie: account.cookie }, 'qr', { url: 'https://example.com/r4/unpaid', style: 'bold-flat' }, { ...env, DB: failingDb(env.DB, isAllowanceTake) });
    expect(response.status).toBe(500);
    const rows = await all<AssetRow>(env.DB, "SELECT * FROM ai_assets WHERE owner_id = ?1 AND kind IN ('qr', 'qr_svg') ORDER BY kind", user.id);
    expect(rows.map((row) => [row.kind, row.charged_to])).toEqual([
      ['qr', null],
      ['qr_svg', null],
    ]);
    const [png, svg] = rows as [AssetRow, AssetRow];
    expect((await ledgerOf(png.id))?.charged_to).toBe('pending');
    expect(await served(`/i/ai/${png.id}.png`)).toBe(404);
    expect(await served(`/i/ai/${svg.id}.svg`)).toBe(404);
    expect(await served(`/i/ai/${svg.id}.svg`, { ...env, ...OFF })).toBe(404);
    expect(await listed(account)).toEqual([]);
    expect((await usageOf(user.id)).used).toBe(0);
  });

  it('a QR code whose take committed but whose answer was lost is paid: marked in that batch, served and listed (PNG and SVG), also once its ledger row is gone', async () => {
    const user = await createUser('starter');
    const account = { cookie: await sessionCookieFor(user.id), bindings: env };
    const response = await postAccount({ cookie: account.cookie }, 'qr', { url: 'https://example.com/r4/lost', style: 'bold-flat' }, { ...env, DB: lostAnswerDb(env.DB, isAllowanceTake) });
    expect(response.status).toBe(500);
    expect((await usageOf(user.id)).used).toBe(1);
    const [png, svg] = (await all<AssetRow>(env.DB, "SELECT * FROM ai_assets WHERE owner_id = ?1 AND kind IN ('qr', 'qr_svg') ORDER BY kind", user.id)) as [AssetRow, AssetRow];
    expect(png).toMatchObject({ charged_to: 'plan', credits_used: 1 });
    expect(await served(`/i/ai/${png.id}.png`)).toBe(200);
    expect(await served(`/i/ai/${svg.id}.svg`)).toBe(200);
    expect((await listed(account)).sort()).toEqual([png.id, svg.id].sort());
    // The daily cleanup deletes an expired ledger row; the image stays the account's, paid.
    await run(env.DB, 'DELETE FROM renders WHERE cache_key = ?1', png.id);
    expect(await served(`/i/ai/${png.id}.png`)).toBe(200);
    expect(await served(`/i/ai/${svg.id}.svg`)).toBe(200);
    expect((await listed(account)).sort()).toEqual([png.id, svg.id].sort());
  });

  it('a cover whose ledger row says it was paid but whose mark is missing (as code before this round could leave it) is served and listed; a pending row is not paid', async () => {
    const user = await createUser('starter');
    const account = { cookie: await sessionCookieFor(user.id), bindings: env };
    const cover = (await (await postAccount({ cookie: account.cookie }, 'covers', { title: 'Paid, mark missing', style: 'geometric' })).json()) as { id: string };
    await run(env.DB, 'UPDATE ai_assets SET charged_to = NULL, credits_used = 0 WHERE id = ?1', cover.id);
    expect((await ledgerOf(cover.id))?.charged_to).toBe('plan');
    expect(await served(`/i/ai/${cover.id}.png`)).toBe(200);
    expect(await listed(account)).toContain(cover.id);
    await run(env.DB, "UPDATE renders SET charged_to = 'pending' WHERE cache_key = ?1", cover.id);
    expect(await served(`/i/ai/${cover.id}.png`)).toBe(404);
    expect(await listed(account)).not.toContain(cover.id);
  });

  it('paid covers and QR codes, free previews and AI-off serving are as before; backgrounds are never served', async () => {
    const user = await createUser('starter');
    const account = { cookie: await sessionCookieFor(user.id), bindings: env };
    const cover = (await (await postAccount({ cookie: account.cookie }, 'covers', { title: 'Paid and served', style: 'geometric' })).json()) as { id: string; url: string; background_id: string };
    const qr = (await (await postAccount({ cookie: account.cookie }, 'qr', { url: 'https://example.com/r4/paid', style: 'bold-flat' })).json()) as { id: string; png_url: string; svg_url: string };
    const coverPreview = (await (await postTool(COVER_PREVIEW, PREVIEW_BODY)).json()) as { image_url: string; background_id: string };
    const qrPreview = (await (await postTool(QR_PREVIEW, { url: 'https://example.com/r4/preview', style: 'watercolor', turnstile_token: 't' })).json()) as { image_url: string };
    expect((await usageOf(user.id)).used).toBe(2);
    for (const bindings of [env, { ...env, ...OFF }] as Env[]) {
      for (const url of [cover.url, qr.png_url, qr.svg_url, coverPreview.image_url, qrPreview.image_url]) expect(await served(pathOf(url), bindings)).toBe(200);
      expect(await served(`/i/ai/${cover.background_id}.jpg`, bindings)).toBe(404);
      expect(await served(`/i/ai/${coverPreview.background_id}.jpg`, bindings)).toBe(404);
    }
    const ids = await listed(account);
    expect(ids).toEqual(expect.arrayContaining([cover.id, qr.id]));
    expect(ids).toHaveLength(3);
  });

  it('a signed cover made again in a new mark without a charge (charge once) is served and listed: by its paid_before mark, or while its charge record lives', async () => {
    const account = await tool2Account('free');
    await addTopup(account.user.id, 1);
    const path = await signedCoverPath(account);
    expect((await call(path, {}, account.bindings)).headers.get('x-ltc-credits-used')).toBe('1');
    const marked = (await coverOf(account.user.id))!;
    await run(env.DB, "UPDATE users SET plan = 'starter' WHERE id = ?1", account.user.id);
    expect((await call(path, {}, account.bindings)).headers.get('x-ltc-credits-used')).toBe('0');
    const again = (await first<AssetRow>(env.DB, "SELECT * FROM ai_assets WHERE owner_id = ?1 AND kind = 'cover' AND id <> ?2", account.user.id, marked.id))!;
    expect(again.charged_to).toBeNull();
    expect(JSON.parse(again.meta)).toMatchObject({ paid_before: true, signed: true });
    const both = async (): Promise<[number, boolean]> => [await served(`/i/ai/${again.id}.png`), (await listed(account)).includes(again.id)];
    expect(await both()).toEqual([200, true]);
    // Without the paid_before mark, its charge record (live) still says its content was paid for.
    await run(env.DB, "UPDATE ai_assets SET meta = json_remove(meta, '$.paid_before') WHERE id = ?1", again.id);
    expect(await both()).toEqual([200, true]);
    // With the mark and without the record: by the mark.
    await run(env.DB, 'UPDATE ai_assets SET meta = ?2 WHERE id = ?1', again.id, again.meta);
    await run(env.DB, "DELETE FROM tool_usage WHERE bucket LIKE 'emailpaid:' || ?1 || ':%'", account.user.id);
    expect(await both()).toEqual([200, true]);
    // With neither, it is not paid.
    await run(env.DB, "UPDATE ai_assets SET meta = json_remove(meta, '$.paid_before') WHERE id = ?1", again.id);
    expect(await both()).toEqual([404, false]);
    // The first cover was charged: served throughout.
    expect(await served(`/i/ai/${marked.id}.png`)).toBe(200);
  });

  it('the recent renders still list every other image whose ledger row is pending, as before', async () => {
    const account = await tool2Account('starter');
    const key = `ck_r4_${crypto.randomUUID()}`;
    const card: RenderCharge = { cacheKey: key, siteId: null, source: 'api', template: 'tpl', width: 1200, height: 630, format: 'png', bytes: 1000, r2Key: `${account.user.id}/${key}.png`, ttlMs: 30 * DAY_MS };
    await expect(chargeRender(failingDb(env.DB, isAllowanceTake), account.user, card, Date.now())).rejects.toThrow('simulated');
    expect(await recentRenders(account)).toContainEqual(expect.objectContaining({ id: key, charged_to: 'pending' }));
  });

  it('a batch ZIP leaves out a done item whose cover is not paid (left by code before round 3, which marked such an item done)', async () => {
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    const created = (await (await dash(account, 'POST', '/api/ai/batches', { preset_id: preset.id, source: { items: items(2) } })).json()) as Json;
    await consume(account);
    expect((await dash(account, 'GET', `/api/ai/batches/${created.id}`)).status).toBe(200);
    const covers = await all<{ asset_id: string }>(env.DB, 'SELECT asset_id FROM ai_batch_items WHERE batch_id = ?1 ORDER BY idx', created.id);
    expect(zipNames(await bytesOf(await dash(account, 'GET', `/api/ai/batches/${created.id}/zip`)))).toHaveLength(2);
    await run(env.DB, 'UPDATE ai_assets SET charged_to = NULL, credits_used = 0 WHERE id = ?1', covers[1]!.asset_id);
    await run(env.DB, 'DELETE FROM renders WHERE cache_key = ?1', covers[1]!.asset_id);
    const names = zipNames(await bytesOf(await dash(account, 'GET', `/api/ai/batches/${created.id}/zip`)));
    expect(names).toHaveLength(1);
    expect(names[0]!.startsWith('001-')).toBe(true);
  });
});
