// A bulk item whose cover is paid ends done with that charge, on every path (review round 6, the recheck of
// MONEY-R4R-1): src/ai/batches.ts keeps the rule in the statements that write items, not in their callers. Every
// batch() that writes an item's status ends with bookkeeping(), which runs SETTLE_PAID_SQL first: an item of that
// write that is queued, failed or cancelled while its cover is paid (servedSql: charged_to set, or a 'plan' or
// 'topup' ledger row) is set done with the cover and its credit, and the job's credits_used is counted from its
// items. The paths, each reproduced from the recheck with a take batch that commits and loses its answer
// (lostAnswerDb on 'SET used = used + 1'):
//   A  the kill switch (AI_SWITCHED_OFF)          C  a suspended account or one being deleted (ACCOUNT_UNAVAILABLE)
//   B  a job that pauses and is then cancelled    D  two D1 failures in a row, then the daily sweep (failStaleAiItems)
// and the writes around them: a release for a retry, a resume whose queue send fails, a claim lost before the charge
// committed (completeItem's own batch settles it).
// An item whose cover is not paid still fails or is cancelled uncharged and unserved on each path. And the daily
// sweep goes by a job's last activity, not its creation: a job resumed after BATCH.staleAfterDays keeps its items.
// F, the review of round 6: a try that stops without writing its item (a D1 failure outside its try, a Worker that
// stopped) in a job cancelled or paused meanwhile; its next delivery waits for the claim to time out and then cancels
// the item or queues it again (waitForClaim), and on the message's last delivery sends it again. The "finished" email
// of a job a release finished, or whose email's claim failed. The owner deleting the cover of an item not settled yet.
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AI_BATCH_STALE_MS, STALE_ITEM, aiBatchJson, batchCountsOf, failStaleAiItems, getAiBatch, handleAiBatchMessage, listAiBatchItems } from '../src/ai/batches';
import { mockAi } from '../src/ai/mock';
import { AI, BATCH, DAY_MS } from '../src/config';
import { first, run } from '../src/db/client';
import { runCleanup } from '../src/lib/cleanup';
import type { AiBatchQueueMessage, Env } from '../src/types';
import { addTopup, failingDb, gatedDb, lostAnswerDb, mockOutbound, resetAi, type Outbound } from './ai-helpers';
import { consume, dash, items, makePreset, tool2Account, zipNames, type Delivery, type Json, type Tool2Account } from './ai-bulk-helpers';
import { recordingQueue } from './batch-helpers';
import { bytesOf, call, setUsed, usageOf } from './app-helpers';

let outbound: Outbound;
beforeEach(() => {
  resetAi();
  outbound = mockOutbound();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

const OFF = { AI_ENABLED: 'false' } as const;
const lastDelivery = BATCH.queueMaxRetries + 1;
const claimTimeoutMs = BATCH.claimTimeoutMinutes * 60_000;

/** The take batch of an allowance charge (src/lib/quota.ts TAKE_FROM_ALLOWANCE_SQL). */
const isAllowanceTake = (sql: string): boolean => sql.includes('SET used = used + 1');
/** releaseItem's statement (src/ai/batches.ts): back to queued for a retry or a wait. */
const isRelease = (sql: string): boolean => sql.includes('attempts = attempts - ?6');
/** liveAsset's read (src/ai/storage.ts), which paidPresetCover makes before an item would fail. */
const isCoverRead = (sql: string): boolean => sql.startsWith('SELECT * FROM ai_assets WHERE id = ?1');

/** Matches the first statement `matches` picks after a take batch was bound: the next D1 failure after the take's. */
function afterTake(matches: (sql: string) => boolean): (sql: string) => boolean {
  let taken = false;
  return (sql) => {
    if (isAllowanceTake(sql)) taken = true;
    if (!taken || !matches(sql)) return false;
    taken = false;
    return true;
  };
}

/** Two D1 failures in a row: the take commits and loses its answer, then the next write (or read) `then` picks fails too. */
const twoFailures = (then: (sql: string) => boolean): D1Database => failingDb(lostAnswerDb(env.DB, isAllowanceTake), afterTake(then));

type AssetRow = { id: string; charged_to: string | null; credits_used: number; r2_key: string };
type ItemRow = { status: string; attempts: number; asset_id: string | null; credits_used: number | null; error_code: string | null; error_message: string | null };
const coverOf = (userId: string) => first<AssetRow>(env.DB, "SELECT * FROM ai_assets WHERE owner_id = ?1 AND kind = 'cover' ORDER BY created_at LIMIT 1", userId);
const ledgerOf = (id: string) => first<{ charged_to: string }>(env.DB, 'SELECT charged_to FROM renders WHERE cache_key = ?1', id);
const itemRow = (jobId: string, idx = 0) => first<ItemRow>(env.DB, 'SELECT status, attempts, asset_id, credits_used, error_code, error_message FROM ai_batch_items WHERE batch_id = ?1 AND idx = ?2', jobId, idx);
const jobOf = async (account: Tool2Account, id: string, bindings: Env = account.bindings): Promise<Json> =>
  (await (await dash({ cookie: account.cookie, bindings }, 'GET', `/api/ai/batches/${id}`)).json()) as Json;
const served = async (path: string, bindings: Env = env): Promise<number> => (await call(path, {}, bindings)).status;

async function listed(account: Tool2Account, bindings: Env = account.bindings): Promise<string[]> {
  const response = await dash({ cookie: account.cookie, bindings }, 'GET', '/api/ai/assets');
  expect(response.status).toBe(200);
  return ((await response.json()) as { assets: { id: string }[] }).assets.map((asset) => asset.id);
}

async function zipOf(account: Tool2Account, jobId: string, bindings: Env = account.bindings): Promise<string[] | number> {
  const response = await dash({ cookie: account.cookie, bindings }, 'GET', `/api/ai/batches/${jobId}/zip`);
  return response.status === 200 ? zipNames(await bytesOf(response)) : response.status;
}

/** Jobs started per account so far: each later job gets posts of its own (the bulk page's start answers a repeat of the same covers with the unfinished job, src/ai/batches.ts startPageBatch). */
const jobsStarted = new Map<string, number>();

async function job(account: Tool2Account, count: number): Promise<{ jobId: string; bodies: AiBatchQueueMessage[] }> {
  const preset = await makePreset(account);
  const started = jobsStarted.get(account.user.id) ?? 0;
  jobsStarted.set(account.user.id, started + 1);
  const created = await dash(account, 'POST', '/api/ai/batches', { preset_id: preset.id, source: { items: items(count, started === 0 ? 'Post' : `Post ${started + 1}`) } });
  expect(created.status).toBe(202);
  return { jobId: ((await created.json()) as Json).id as string, bodies: account.queue.sent.splice(0).map((sent) => sent.body) };
}

/** A Starter account with one image of its allowance left. */
async function oneCreditLeft(): Promise<Tool2Account> {
  const account = await tool2Account('starter');
  await setUsed(account.user, (await usageOf(account.user.id)).limit - 1);
  return account;
}

/** As if the delivery that claimed the item had stopped longer ago than its claim lasts. */
const claimTimedOut = (jobId: string) => run(env.DB, "UPDATE ai_batch_items SET claimed_at = claimed_at - ?2, updated_at = updated_at - ?2 WHERE batch_id = ?1 AND status = 'running'", jobId, claimTimeoutMs + 60_000);

/** As if nothing had happened in the job for BATCH.staleAfterDays and a day. */
async function idleForDays(jobId: string): Promise<void> {
  const ago = AI_BATCH_STALE_MS + DAY_MS;
  await run(env.DB, 'UPDATE ai_batches SET created_at = created_at - ?2 WHERE id = ?1', jobId, ago);
  await run(env.DB, 'UPDATE ai_batch_items SET updated_at = updated_at - ?2, claimed_at = claimed_at - ?2 WHERE batch_id = ?1', jobId, ago);
}

/** The paid item and its job as the customer sees them: done, charged once, served, listed and in the ZIP. */
async function expectPaidAndDone(account: Tool2Account, jobId: string, expected: { job: Json; bindings?: Env; credits?: number }): Promise<AssetRow> {
  const bindings = expected.bindings ?? account.bindings;
  const cover = (await coverOf(account.user.id))!;
  expect((await ledgerOf(cover.id))?.charged_to).toBe('plan');
  expect(await itemRow(jobId)).toMatchObject({ status: 'done', asset_id: cover.id, credits_used: expected.credits ?? 1, error_code: null, error_message: null });
  const body = await jobOf(account, jobId, bindings);
  expect(body).toMatchObject({ credits_used: 1, ...expected.job });
  expect(body.items[0]).toMatchObject({ status: 'done', credits_used: 1, error: null, cover: { id: cover.id } });
  expect(await served(`/i/ai/${cover.id}.png`, bindings)).toBe(200);
  expect(await listed(account, bindings)).toContain(cover.id);
  expect(await zipOf(account, jobId, bindings)).toEqual([expect.stringMatching(/^001-post-number-1\.png$/)]);
  expect(mockAi.generateCalls).toBe(1);
  return cover;
}

/** The unpaid item and its job: failed or cancelled uncharged, its cover stored but not served, listed or zipped. */
async function expectUnpaid(account: Tool2Account, jobId: string, item: Partial<ItemRow>, jobFields: Json, bindings: Env = account.bindings): Promise<void> {
  const cover = (await coverOf(account.user.id))!;
  expect(cover.charged_to).toBeNull();
  expect(['plan', 'topup']).not.toContain((await ledgerOf(cover.id))?.charged_to);
  expect(await itemRow(jobId)).toMatchObject({ credits_used: null, ...item });
  expect(await jobOf(account, jobId, bindings)).toMatchObject({ credits_used: 0, ...jobFields });
  expect((await usageOf(account.user.id)).used).toBe(0);
  expect(await served(`/i/ai/${cover.id}.png`, bindings)).toBe(404);
  expect(await listed(account, bindings)).not.toContain(cover.id);
  expect(await zipOf(account, jobId, bindings)).toBe(404);
}

/* ------------------------------------------------------------------ */
/* A: the kill switch                                                  */
/* ------------------------------------------------------------------ */

describe('A: new AI images are switched off while an item whose cover was charged waits', () => {
  it('the recheck: delivery 1 loses the take\'s answer, the switch goes off, delivery 2 comes; the item is done, charged once (round 6)', async () => {
    const account = await tool2Account('starter');
    const { jobId, bodies } = await job(account, 1);
    const delivery1 = await consume(account, [{ body: bodies[0]! }], { ...account.bindings, DB: lostAnswerDb(env.DB, isAllowanceTake) });
    expect(delivery1.retried).toEqual([{ body: bodies[0], attempts: 2 }]);
    // Settled by the release itself: never queued as "Nothing was charged for it" while its cover is paid.
    expect(await itemRow(jobId)).toMatchObject({ status: 'done', credits_used: 1, error_code: null });
    const off = { ...account.bindings, ...OFF };
    await consume(account, delivery1.retried, off);
    expect((await usageOf(account.user.id)).used).toBe(1);
    await expectPaidAndDone(account, jobId, { job: { status: 'done', counts: { done: 1, failed: 0 } }, bindings: off });
    expect(await served(`/i/ai/${(await coverOf(account.user.id))!.id}.png`)).toBe(200);
  });

  it('two D1 failures leave the item claimed with its cover paid; the next delivery after its claim timed out meets the switch: done, not failed (round 6, failItem)', async () => {
    const account = await tool2Account('starter');
    const { jobId, bodies } = await job(account, 1);
    const delivery1 = await consume(account, [{ body: bodies[0]! }], { ...account.bindings, DB: twoFailures(isRelease) });
    expect(delivery1.retried).toEqual([{ body: bodies[0], attempts: 2 }]);
    expect(await itemRow(jobId)).toMatchObject({ status: 'running', attempts: 1, credits_used: null });
    expect(await coverOf(account.user.id)).toMatchObject({ charged_to: 'plan', credits_used: 1 });
    await claimTimedOut(jobId);
    const off = { ...account.bindings, ...OFF };
    expect((await consume(account, delivery1.retried, off)).retried).toEqual([]);
    expect((await itemRow(jobId))?.attempts).toBe(2);
    await expectPaidAndDone(account, jobId, { job: { status: 'done', counts: { done: 1, failed: 0 } }, bindings: off });
    expect((await usageOf(account.user.id)).used).toBe(1);
  });

  it('an item whose take failed before its commit still fails uncharged when the switch is off: not served, not listed, no ZIP', async () => {
    const account = await tool2Account('starter');
    const { jobId, bodies } = await job(account, 1);
    const delivery1 = await consume(account, [{ body: bodies[0]! }], { ...account.bindings, DB: failingDb(env.DB, isAllowanceTake) });
    expect(delivery1.retried).toHaveLength(1);
    const off = { ...account.bindings, ...OFF };
    await consume(account, delivery1.retried, off);
    await expectUnpaid(account, jobId, { status: 'failed', error_code: 'not_configured', error_message: 'AI images were switched off before this cover was made. Nothing was charged for it.' }, { status: 'failed', counts: { done: 0, failed: 1 } }, off);
  });
});

/* ------------------------------------------------------------------ */
/* B: a job that pauses and is then cancelled                          */
/* ------------------------------------------------------------------ */

describe('B: a job that pauses, then is cancelled, with an item whose cover was charged', () => {
  it('the recheck: item 0 takes the last credit and loses the answer, item 1 pauses the job; paused, then cancelled, item 0 is done and counted (round 6)', async () => {
    const account = await oneCreditLeft();
    const { jobId, bodies } = await job(account, 2);
    const delivery1 = await consume(account, bodies.map((body) => ({ body })), { ...account.bindings, DB: lostAnswerDb(env.DB, isAllowanceTake) });
    expect(delivery1.retried).toEqual([{ body: bodies[0], attempts: 2 }]);
    // While paused: the paid item is done and its credit counted; the other waits, uncharged.
    const paused = await jobOf(account, jobId);
    expect(paused).toMatchObject({ status: 'paused_no_credits', paused: { reason: 'quota_exceeded' }, credits_used: 1, counts: { done: 1, queued: 1, failed: 0, cancelled: 0 } });
    expect(paused.items.map((item: Json) => [item.status, item.credits_used, item.error?.code ?? null])).toEqual([
      ['done', 1, null],
      ['queued', 0, 'quota_exceeded'],
    ]);
    // Item 0's retry only acks; the resume answers 402, as the credit is spent; the owner cancels.
    expect((await consume(account, delivery1.retried)).retried).toEqual([]);
    expect((await dash(account, 'POST', `/api/ai/batches/${jobId}/resume`)).status).toBe(402);
    const cancelled = await dash(account, 'POST', `/api/ai/batches/${jobId}/cancel`);
    expect(cancelled.status).toBe(200);
    expect((await usageOf(account.user.id)).remaining).toBe(0);
    await expectPaidAndDone(account, jobId, { job: { status: 'cancelled', counts: { done: 1, cancelled: 1, queued: 0 } } });
    expect(await itemRow(jobId, 1)).toMatchObject({ status: 'cancelled', credits_used: null, asset_id: null });
  });

  it('two D1 failures leave item 0 claimed with its cover paid; item 1 pauses the job; item 0\'s next delivery, which makes nothing in a paused job, makes it done and counted (round 6, waiting)', async () => {
    const account = await oneCreditLeft();
    const { jobId, bodies } = await job(account, 2);
    const delivery1 = await consume(account, [{ body: bodies[0]! }], { ...account.bindings, DB: twoFailures(isRelease) });
    expect(delivery1.retried).toEqual([{ body: bodies[0], attempts: 2 }]);
    await consume(account, [{ body: bodies[1]! }]);
    expect(await jobOf(account, jobId)).toMatchObject({ status: 'paused_no_credits', credits_used: 0, counts: { running: 1, queued: 1 } });
    // Its claim is still live: the delivery only acks, and settles the item by its paid cover.
    expect((await consume(account, delivery1.retried)).retried).toEqual([]);
    expect(await itemRow(jobId)).toMatchObject({ status: 'done', credits_used: 1, attempts: 1 });
    await expectPaidAndDone(account, jobId, { job: { status: 'paused_no_credits', counts: { done: 1, queued: 1, running: 0 } } });
    expect(await itemRow(jobId, 1)).toMatchObject({ status: 'queued', credits_used: null });
  });

  it('two D1 failures leave item 0 claimed with its cover paid in a paused job; the cancel, once its claim timed out, makes it done, not cancelled (round 6, cancelAiBatch)', async () => {
    const account = await oneCreditLeft();
    const { jobId, bodies } = await job(account, 2);
    await consume(account, [{ body: bodies[0]! }], { ...account.bindings, DB: twoFailures(isRelease) });
    await consume(account, [{ body: bodies[1]! }]);
    expect(await jobOf(account, jobId)).toMatchObject({ status: 'paused_no_credits', credits_used: 0, counts: { running: 1, queued: 1 } });
    await claimTimedOut(jobId);
    expect((await dash(account, 'POST', `/api/ai/batches/${jobId}/cancel`)).status).toBe(200);
    await expectPaidAndDone(account, jobId, { job: { status: 'cancelled', counts: { done: 1, cancelled: 1, running: 0 } } });
  });

  it('two D1 failures leave item 0 claimed with its cover paid in a paused job; the resume, once its claim timed out, makes it done at once and sends only item 1 (round 6, resumeAiBatch)', async () => {
    const account = await oneCreditLeft();
    const { jobId, bodies } = await job(account, 2);
    await consume(account, [{ body: bodies[0]! }], { ...account.bindings, DB: twoFailures(isRelease) });
    await consume(account, [{ body: bodies[1]! }]);
    await claimTimedOut(jobId);
    await addTopup(account.user.id, 5);
    expect((await dash(account, 'POST', `/api/ai/batches/${jobId}/resume`)).status).toBe(202);
    // Before any delivery: item 0 is done with its charge, counted, and gets no message.
    expect(await itemRow(jobId)).toMatchObject({ status: 'done', credits_used: 1, error_code: null });
    expect(await jobOf(account, jobId)).toMatchObject({ status: 'running', credits_used: 1, counts: { done: 1, queued: 1, running: 0 } });
    expect(account.queue.sent.map((sent) => sent.body.item)).toEqual([1]);
    await consume(account);
    expect(await jobOf(account, jobId)).toMatchObject({ status: 'done', credits_used: 2, counts: { done: 2 } });
    expect(await zipOf(account, jobId)).toHaveLength(2);
    expect(mockAi.generateCalls).toBe(2);
    expect(outbound.emails.filter((mail) => mail.to === account.user.email)).toHaveLength(1);
  });

  it('a resume that leaves no item to make finishes the job at once, done and charged once, and the owner gets the "finished" email (round 6, resumeAiBatch)', async () => {
    const account = await tool2Account('starter');
    const { jobId, bodies } = await job(account, 1);
    await consume(account, [{ body: bodies[0]! }], { ...account.bindings, DB: twoFailures(isRelease) });
    await run(env.DB, "UPDATE ai_batches SET status = 'paused_no_credits', paused_reason = 'quota_exceeded' WHERE id = ?1", jobId);
    await claimTimedOut(jobId);
    expect((await dash(account, 'POST', `/api/ai/batches/${jobId}/resume`)).status).toBe(202);
    expect(account.queue.sent).toEqual([]);
    await expectPaidAndDone(account, jobId, { job: { status: 'done', counts: { done: 1, queued: 0, running: 0 } } });
    const mails = outbound.emails.filter((mail) => mail.to === account.user.email);
    expect(mails.map((mail) => mail.subject)).toEqual(['Your Link To Card covers are ready']);
    expect(mails[0]!.text).toContain('The job used 1 image: one for each finished cover.');
  });

  it('a resume whose queue send fails fails the items it could not send, uncharged, but item 0, whose cover was charged, is done (round 6, resumeAiBatch and enqueueItems)', async () => {
    const account = await oneCreditLeft();
    const { jobId, bodies } = await job(account, 2);
    await consume(account, [{ body: bodies[0]! }], { ...account.bindings, DB: twoFailures(isRelease) });
    await consume(account, [{ body: bodies[1]! }]);
    await claimTimedOut(jobId);
    await addTopup(account.user.id, 5);
    const failingQueue = recordingQueue<AiBatchQueueMessage>({ failOnCall: 1 });
    const resumed = await dash({ cookie: account.cookie, bindings: { ...account.bindings, BATCH_QUEUE: failingQueue as unknown as Env['BATCH_QUEUE'] } }, 'POST', `/api/ai/batches/${jobId}/resume`);
    expect(resumed.status).toBe(202);
    await expectPaidAndDone(account, jobId, { job: { status: 'partial', counts: { done: 1, failed: 1 } } });
    expect(await itemRow(jobId, 1)).toMatchObject({ status: 'failed', error_code: 'internal_error', credits_used: null });
  });

  it('a cancelled item whose take failed before its commit stays cancelled and uncharged', async () => {
    const account = await tool2Account('starter');
    const { jobId, bodies } = await job(account, 1);
    expect((await consume(account, [{ body: bodies[0]! }], { ...account.bindings, DB: failingDb(env.DB, isAllowanceTake) })).retried).toHaveLength(1);
    expect((await dash(account, 'POST', `/api/ai/batches/${jobId}/cancel`)).status).toBe(200);
    await expectUnpaid(account, jobId, { status: 'cancelled' }, { status: 'cancelled', counts: { cancelled: 1, done: 0 } });
  });

  it('a claim lost while its cover was being charged (it timed out and the job was cancelled): the charge that then commits makes the item done (round 6, completeItem)', async () => {
    const account = await tool2Account('starter');
    const { jobId, bodies } = await job(account, 1);
    const gated = gatedDb(env.DB, isAllowanceTake);
    const delivery = consume(account, [{ body: bodies[0]! }], { ...account.bindings, DB: gated.db });
    await gated.reached;
    // The cover is stored and its charge waits at the take: not paid, so the cancel cancels the item.
    await claimTimedOut(jobId);
    expect((await dash(account, 'POST', `/api/ai/batches/${jobId}/cancel`)).status).toBe(200);
    expect(await itemRow(jobId)).toMatchObject({ status: 'cancelled', credits_used: null });
    gated.release();
    await delivery;
    await expectPaidAndDone(account, jobId, { job: { status: 'cancelled', counts: { done: 1, cancelled: 0 } } });
    expect((await usageOf(account.user.id)).used).toBe(1);
  });

  it('the same, and the write that marks the item done fails too: the item stays cancelled until its next delivery, which makes it done (round 6, a finished item\'s delivery)', async () => {
    const account = await tool2Account('starter');
    const { jobId, bodies } = await job(account, 1);
    const isComplete = (sql: string): boolean => sql.includes("SET status = 'done', claimed_at = NULL, asset_id = ?4");
    const gated = gatedDb(env.DB, isAllowanceTake);
    const delivery = consume(account, [{ body: bodies[0]! }], { ...account.bindings, DB: failingDb(gated.db, isComplete) });
    await gated.reached;
    await claimTimedOut(jobId);
    expect((await dash(account, 'POST', `/api/ai/batches/${jobId}/cancel`)).status).toBe(200);
    gated.release();
    const { retried } = await delivery;
    expect(retried).toEqual([{ body: bodies[0], attempts: 2 }]);
    expect(await itemRow(jobId)).toMatchObject({ status: 'cancelled', credits_used: null });
    expect(await coverOf(account.user.id)).toMatchObject({ charged_to: 'plan' });
    expect((await consume(account, retried)).retried).toEqual([]);
    await expectPaidAndDone(account, jobId, { job: { status: 'cancelled', counts: { done: 1, cancelled: 0 } } });
  });
});

/* ------------------------------------------------------------------ */
/* C: a suspended account, or one being deleted                        */
/* ------------------------------------------------------------------ */

describe('C: an account being deleted while an item whose cover was charged waits', () => {
  it('the recheck: delivery 1 loses the take\'s answer, the deletion is requested, delivery 2 comes; the item is done, charged once (round 6)', async () => {
    const account = await tool2Account('starter');
    const { jobId, bodies } = await job(account, 1);
    const delivery1 = await consume(account, [{ body: bodies[0]! }], { ...account.bindings, DB: lostAnswerDb(env.DB, isAllowanceTake) });
    await run(env.DB, 'UPDATE users SET deletion_requested_at = ?2 WHERE id = ?1', account.user.id, Date.now());
    await consume(account, delivery1.retried);
    await expectPaidAndDone(account, jobId, { job: { status: 'done', counts: { done: 1, failed: 0 } } });
  });

  it('two D1 failures, then the account is suspended for deletion: the next delivery makes the item done, and the deletion then removes the job with the account (round 6, failItem)', async () => {
    const account = await tool2Account('starter');
    const { jobId, bodies } = await job(account, 1);
    const delivery1 = await consume(account, [{ body: bodies[0]! }], { ...account.bindings, DB: twoFailures(isRelease) });
    await claimTimedOut(jobId);
    const now = Date.now();
    await run(env.DB, 'UPDATE users SET deletion_requested_at = ?2, suspended_at = ?2 WHERE id = ?1', account.user.id, now);
    await consume(account, delivery1.retried);
    const cover = (await coverOf(account.user.id))!;
    expect(cover).toMatchObject({ charged_to: 'plan', credits_used: 1 });
    expect(await itemRow(jobId)).toMatchObject({ status: 'done', asset_id: cover.id, credits_used: 1, error_code: null });
    // What the job reports until the account is gone (a suspended account reaches no route: read here).
    const batch = (await getAiBatch(env.DB, account.user.id, jobId))!;
    const body = aiBatchJson(env, '/api/ai/batches', batch, await batchCountsOf(env.DB, jobId), await listAiBatchItems(env.DB, jobId));
    expect(body).toMatchObject({ status: 'done', credits_used: 1, counts: { done: 1, failed: 0 } });
    expect((body.items as Json[])[0]).toMatchObject({ status: 'done', credits_used: 1, error: null });
    expect(await jobOf(account, jobId)).toMatchObject({ error: { code: 'account_suspended' } });
    // The deletion: the cover's object first, then the account's rows, the job and its items with them.
    expect((await runCleanup(env, Date.now())).deletedAccounts).toBeGreaterThanOrEqual(1);
    expect(await first(env.DB, 'SELECT COUNT(*) AS n FROM users WHERE id = ?1', account.user.id)).toEqual({ n: 0 });
    expect(await first(env.DB, 'SELECT COUNT(*) AS n FROM ai_batches WHERE id = ?1', jobId)).toEqual({ n: 0 });
    expect(await first(env.DB, 'SELECT COUNT(*) AS n FROM ai_batch_items WHERE batch_id = ?1', jobId)).toEqual({ n: 0 });
    expect(await first(env.DB, 'SELECT COUNT(*) AS n FROM ai_assets WHERE owner_id = ?1', account.user.id)).toEqual({ n: 0 });
    expect(await env.BUCKET.head(cover.r2_key)).toBeNull();
  });

  it('an item whose take failed before its commit still fails uncharged for an account being deleted', async () => {
    const account = await tool2Account('starter');
    const { jobId, bodies } = await job(account, 1);
    const delivery1 = await consume(account, [{ body: bodies[0]! }], { ...account.bindings, DB: failingDb(env.DB, isAllowanceTake) });
    await run(env.DB, 'UPDATE users SET deletion_requested_at = ?2 WHERE id = ?1', account.user.id, Date.now());
    await consume(account, delivery1.retried);
    await expectUnpaid(account, jobId, { status: 'failed', error_code: 'account_suspended' }, { status: 'failed', counts: { failed: 1 } });
  });
});

/* ------------------------------------------------------------------ */
/* D: two D1 failures in a row, then the daily sweep                   */
/* ------------------------------------------------------------------ */

describe('D: the daily sweep of idle jobs (failStaleAiItems)', () => {
  it.each([
    { cover: 'marked paid', unmark: false },
    { cover: 'paid by its ledger row only', unmark: true },
  ])('round 5\'s corner: the take loses its answer and the read before failing the item fails, on the message\'s last delivery; the sweep makes the item done, not failed as lost ($cover)', async ({ unmark }) => {
    const account = await tool2Account('starter');
    const { jobId, bodies } = await job(account, 1);
    const last = await consume(account, [{ body: bodies[0]!, attempts: lastDelivery }], { ...account.bindings, DB: twoFailures(isCoverRead) });
    expect(last.retried).toEqual([]);
    expect(await itemRow(jobId)).toMatchObject({ status: 'running', credits_used: null });
    // A paid ledger row whose mark is missing pays the cover too (servedSql), at AI.creditsPerImage.
    if (unmark) await run(env.DB, "UPDATE ai_assets SET charged_to = NULL, credits_used = 0 WHERE owner_id = ?1 AND kind = 'cover'", account.user.id);
    await idleForDays(jobId);
    expect((await runCleanup(env, Date.now())).staleAiBatchItems).toBe(1);
    await expectPaidAndDone(account, jobId, { job: { status: 'done', counts: { done: 1, failed: 0, running: 0 } }, credits: AI.creditsPerImage });
  });

  it('the same in a paused job, which the sweep never fails: its stuck item is done, the job stays paused with that credit counted (round 6)', async () => {
    const account = await oneCreditLeft();
    const { jobId, bodies } = await job(account, 2);
    await consume(account, [{ body: bodies[0]! }], { ...account.bindings, DB: twoFailures(isRelease) });
    await consume(account, [{ body: bodies[1]! }]);
    await idleForDays(jobId);
    expect(await failStaleAiItems(env, Date.now() - AI_BATCH_STALE_MS, Date.now(), 10)).toBe(1);
    await expectPaidAndDone(account, jobId, { job: { status: 'paused_no_credits', counts: { done: 1, queued: 1, running: 0 } } });
    expect(await itemRow(jobId, 1)).toMatchObject({ status: 'queued', credits_used: null, error_code: 'quota_exceeded' });
  });

  it('an item stuck with an unpaid cover fails uncharged as before; in a paused job it goes back to queued, uncharged', async () => {
    for (const paused of [false, true]) {
      resetAi();
      const account = await tool2Account('starter');
      const { jobId, bodies } = await job(account, 1);
      const takeThenRelease = (() => {
        const afterFailedTake = afterTake(isRelease);
        return (sql: string): boolean => afterFailedTake(sql) || isAllowanceTake(sql);
      })();
      await consume(account, [{ body: bodies[0]! }], { ...account.bindings, DB: failingDb(env.DB, takeThenRelease) });
      expect(await itemRow(jobId)).toMatchObject({ status: 'running', credits_used: null });
      if (paused) await run(env.DB, "UPDATE ai_batches SET status = 'paused_no_credits', paused_reason = 'quota_exceeded' WHERE id = ?1", jobId);
      await idleForDays(jobId);
      expect(await failStaleAiItems(env, Date.now() - AI_BATCH_STALE_MS, Date.now(), 10)).toBe(1);
      if (paused) await expectUnpaid(account, jobId, { status: 'queued' }, { status: 'paused_no_credits', counts: { queued: 1, running: 0 } });
      else await expectUnpaid(account, jobId, { status: 'failed', error_code: 'internal_error', error_message: 'This cover was not made in time: its queue message was lost. Nothing was charged for it; send it again in a new job.' }, { status: 'failed', counts: { failed: 1 } });
    }
  });

  it('goes by a job\'s last activity, not its creation: a job resumed more than BATCH.staleAfterDays after it was made keeps its queued items; an idle one is swept (round 6)', async () => {
    const account = await tool2Account('free');
    await addTopup(account.user.id, 1);
    const { jobId, bodies } = await job(account, 2);
    await consume(account, bodies.map((body) => ({ body })));
    expect(await jobOf(account, jobId)).toMatchObject({ status: 'paused_no_credits', counts: { done: 1, queued: 1 } });
    // Paused for longer than the sweep's age, then resumed: item 1 gets a new message now.
    await idleForDays(jobId);
    await addTopup(account.user.id, 5);
    expect((await dash(account, 'POST', `/api/ai/batches/${jobId}/resume`)).status).toBe(202);
    expect(account.queue.sent.map((sent) => sent.body.item)).toEqual([1]);
    expect(await failStaleAiItems(env, Date.now() - AI_BATCH_STALE_MS, Date.now(), 10)).toBe(0);
    expect(await itemRow(jobId, 1)).toMatchObject({ status: 'queued', error_code: 'ai_credits_required' });
    await consume(account);
    expect(await jobOf(account, jobId)).toMatchObject({ status: 'done', credits_used: 2, counts: { done: 2 } });

    // A job whose message was lost and that nothing touched since is still swept, uncharged.
    const lost = await job(account, 1);
    await idleForDays(lost.jobId);
    expect(await failStaleAiItems(env, Date.now() - AI_BATCH_STALE_MS, Date.now(), 10)).toBe(1);
    expect(await itemRow(lost.jobId)).toMatchObject({ status: 'failed', credits_used: null, error_code: 'internal_error' });
    expect(await jobOf(account, lost.jobId)).toMatchObject({ status: 'failed', credits_used: 0 });
  });
});

/* ------------------------------------------------------------------ */
/* E: the integrator's round 6 (the census of item writers)            */
/* ------------------------------------------------------------------ */

/** completeItem's statement (src/ai/batches.ts): the item done with its cover. */
const isComplete = (sql: string): boolean => sql.includes("SET status = 'done', claimed_at = NULL, asset_id = ?4");
const mailsTo = (account: Tool2Account) => outbound.emails.filter((mail) => mail.to === account.user.email);

describe('E: a delivery that finds the claim held, a release in a cancelled job, and the "finished" email of every job that finishes on its own', () => {
  it.each([
    { held: 2, note: 'a later delivery' },
    { held: lastDelivery, note: 'the message\'s last delivery' },
  ])('one D1 failure is enough: the take commits and the write that marks the item done fails; $note, which finds the claim still held, makes the item done (integrator round 6, held)', async ({ held }) => {
    const account = await tool2Account('starter');
    const { jobId, bodies } = await job(account, 1);
    const failed = await consume(account, [{ body: bodies[0]!, attempts: held - 1 }], { ...account.bindings, DB: failingDb(env.DB, isComplete) });
    expect(failed.retried).toEqual([{ body: bodies[0], attempts: held }]);
    expect(await itemRow(jobId)).toMatchObject({ status: 'running', credits_used: null });
    expect(await coverOf(account.user.id)).toMatchObject({ charged_to: 'plan', credits_used: 1 });
    // The claim has not timed out. Before, this delivery waited for it (or, on the last delivery, acked and left the
    // item running with credits_used 0 until a resume, a cancel or the daily sweep).
    expect((await consume(account, failed.retried)).retried).toEqual([]);
    expect((await usageOf(account.user.id)).used).toBe(1);
    await expectPaidAndDone(account, jobId, { job: { status: 'done', counts: { done: 1, running: 0 } } });
    expect(mailsTo(account).map((mail) => mail.subject)).toEqual(['Your Link To Card covers are ready']);
  });

  it('a delivery that finds the claim held while the cover is still being charged settles nothing: it waits, and the holder makes the item done, charged once', async () => {
    const account = await tool2Account('starter');
    const { jobId, bodies } = await job(account, 1);
    const gated = gatedDb(env.DB, isAllowanceTake);
    const holder = consume(account, [{ body: bodies[0]! }], { ...account.bindings, DB: gated.db });
    await gated.reached;
    // The cover is stored and its charge waits at the take: not paid, so the duplicate delivery waits for the claim.
    const duplicate = await consume(account, [{ body: bodies[0]!, attempts: 2 }]);
    expect(duplicate.retried).toEqual([{ body: bodies[0], attempts: 3 }]);
    expect(await itemRow(jobId)).toMatchObject({ status: 'running', credits_used: null, asset_id: null });
    expect(await coverOf(account.user.id)).toMatchObject({ charged_to: null });
    expect(await jobOf(account, jobId)).toMatchObject({ status: 'running', credits_used: 0 });
    gated.release();
    expect((await holder).retried).toEqual([]);
    await expectPaidAndDone(account, jobId, { job: { status: 'done', counts: { done: 1 } } });
    expect((await usageOf(account.user.id)).used).toBe(1);
  });

  it('a cover whose try fails on our side after the owner cancelled the job is cancelled, uncharged, and the job finishes, so it no longer counts against the unfinished jobs (integrator round 6, releaseItem)', async () => {
    const account = await tool2Account('starter');
    const { jobId, bodies } = await job(account, 1);
    const gated = gatedDb(failingDb(env.DB, isAllowanceTake), isAllowanceTake);
    const delivery = consume(account, [{ body: bodies[0]! }], { ...account.bindings, DB: gated.db });
    await gated.reached;
    expect((await dash(account, 'POST', `/api/ai/batches/${jobId}/cancel`)).status).toBe(200);
    // Being made under a live claim: the cancel leaves it to its delivery.
    expect(await itemRow(jobId)).toMatchObject({ status: 'running' });
    gated.release();
    const { retried } = await delivery;
    // Its take failed before its commit: a retry in a running job, here cancelled, not queued again for good.
    expect(await itemRow(jobId)).toMatchObject({ status: 'cancelled', credits_used: null, asset_id: null, error_code: 'internal_error' });
    expect(await jobOf(account, jobId)).toMatchObject({ status: 'cancelled', finished_at: expect.any(String), counts: { cancelled: 1, queued: 0, running: 0 } });
    expect((await consume(account, retried)).retried).toEqual([]);
    await expectUnpaid(account, jobId, { status: 'cancelled' }, { status: 'cancelled', counts: { cancelled: 1 } });
    // Before, the item stayed queued in the cancelled job, which stayed unfinished: the next new job answered 409.
    for (let n = 0; n < AI.maxActiveBatchesPerAccount; n++) await job(account, 1);
    expect(mockAi.generateCalls).toBe(1);
    expect(mailsTo(account)).toEqual([]);
  });

  it('the same when that try\'s take committed and lost its answer: the item is done, charged once, and the cancelled job finishes with that credit and its ZIP (census P4)', async () => {
    const account = await tool2Account('starter');
    const { jobId, bodies } = await job(account, 1);
    const gated = gatedDb(lostAnswerDb(env.DB, isAllowanceTake), isAllowanceTake);
    const delivery = consume(account, [{ body: bodies[0]! }], { ...account.bindings, DB: gated.db });
    await gated.reached;
    expect((await dash(account, 'POST', `/api/ai/batches/${jobId}/cancel`)).status).toBe(200);
    gated.release();
    const { retried } = await delivery;
    expect(await itemRow(jobId)).toMatchObject({ status: 'done', credits_used: 1, error_code: null });
    expect((await consume(account, retried)).retried).toEqual([]);
    await expectPaidAndDone(account, jobId, { job: { status: 'cancelled', finished_at: expect.any(String), counts: { done: 1, cancelled: 0, queued: 0 } } });
    expect((await usageOf(account.user.id)).used).toBe(1);
  });

  it('the census\'s P5: the owner deletes the listed cover of the item whose take lost its answer while the job is paused, then resumes; that item stays done and is not made or charged again (2 credits for 2 items)', async () => {
    const account = await oneCreditLeft();
    const { jobId, bodies } = await job(account, 2);
    await consume(account, bodies.map((body) => ({ body })), { ...account.bindings, DB: lostAnswerDb(env.DB, isAllowanceTake) });
    expect(await jobOf(account, jobId)).toMatchObject({ status: 'paused_no_credits', credits_used: 1, counts: { done: 1, queued: 1 } });
    const cover = (await coverOf(account.user.id))!;
    expect(await listed(account)).toContain(cover.id);
    expect((await dash(account, 'DELETE', `/api/ai/assets/${cover.id}`)).status).toBe(204);
    // The item keeps its charge, without its cover.
    expect(await itemRow(jobId)).toMatchObject({ status: 'done', credits_used: 1, asset_id: null });
    await addTopup(account.user.id, 5);
    expect((await dash(account, 'POST', `/api/ai/batches/${jobId}/resume`)).status).toBe(202);
    expect(account.queue.sent.map((sent) => sent.body.item)).toEqual([1]);
    await consume(account);
    expect(await jobOf(account, jobId)).toMatchObject({ status: 'done', credits_used: 2, counts: { done: 2 } });
    expect(mockAi.generateCalls).toBe(2);
    const usage = await usageOf(account.user.id);
    expect([usage.remaining, usage.topup_remaining]).toEqual([0, 4]);
  });

  it('with new AI images paused, a job paused after the take of one of its covers lost its answer cannot be resumed (503) but can be cancelled: that cover stays done and in the ZIP (census, the kill-switch routes)', async () => {
    const account = await oneCreditLeft();
    const { jobId, bodies } = await job(account, 2);
    await consume(account, bodies.map((body) => ({ body })), { ...account.bindings, DB: lostAnswerDb(env.DB, isAllowanceTake) });
    const off = { ...account.bindings, ...OFF };
    expect((await dash({ cookie: account.cookie, bindings: off }, 'POST', `/api/ai/batches/${jobId}/resume`)).status).toBe(503);
    expect((await dash({ cookie: account.cookie, bindings: off }, 'POST', `/api/ai/batches/${jobId}/cancel`)).status).toBe(200);
    await expectPaidAndDone(account, jobId, { job: { status: 'cancelled', counts: { done: 1, cancelled: 1, queued: 0 } }, bindings: off });
  });

  it('a job the daily sweep finishes gets the "finished" email, once (integrator round 6, failStaleAiItems)', async () => {
    const account = await tool2Account('starter');
    const lost = await job(account, 2);
    await idleForDays(lost.jobId);
    expect((await runCleanup(env, Date.now())).staleAiBatchItems).toBe(2);
    expect(await jobOf(account, lost.jobId)).toMatchObject({ status: 'failed', credits_used: 0, counts: { failed: 2 } });
    const mails = mailsTo(account);
    expect(mails.map((mail) => mail.subject)).toEqual(['Your Link To Card covers could not be made']);
    expect(mails[0]!.text).toContain('2 covers could not be made. Nothing was charged for them.');
    expect(mails[0]!.text).toContain('The job used 0 images: one for each finished cover.');
    await runCleanup(env, Date.now());
    expect(mailsTo(account)).toHaveLength(1);
    // Bindings without the Worker's (a test passing DB and BUCKET only) sweep the same and send nothing.
    const quiet = await job(account, 1);
    await idleForDays(quiet.jobId);
    expect(await failStaleAiItems({ DB: env.DB, SIGNING_MASTER_SECRET: env.SIGNING_MASTER_SECRET }, Date.now() - AI_BATCH_STALE_MS, Date.now(), 10)).toBe(1);
    expect(mailsTo(account)).toHaveLength(1);
  });

  it('a job none of whose messages could be sent has finished at once, failed and uncharged, and the owner gets the "finished" email (integrator round 6, createAiBatch)', async () => {
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    const failingQueue = recordingQueue<AiBatchQueueMessage>({ failOnCall: 1 });
    const created = await dash({ cookie: account.cookie, bindings: { ...account.bindings, BATCH_QUEUE: failingQueue as unknown as Env['BATCH_QUEUE'] } }, 'POST', '/api/ai/batches', { preset_id: preset.id, source: { items: items(2) } });
    expect(created.status).toBe(202);
    expect(await created.json()).toMatchObject({ status: 'failed', credits_used: 0, counts: { failed: 2, queued: 0 } });
    const mails = mailsTo(account);
    expect(mails.map((mail) => mail.subject)).toEqual(['Your Link To Card covers could not be made']);
    expect(mails[0]!.text).toContain('2 covers could not be made. Nothing was charged for them.');
    expect(mockAi.generateCalls).toBe(0);
  });
});

/* ------------------------------------------------------------------ */
/* F: the round 6 review                                               */
/* ------------------------------------------------------------------ */

/** getUserById's read (src/db/client.ts): handleAiBatchMessage makes it after the claim, outside its try. */
const isUserRead = (sql: string): boolean => sql === 'SELECT * FROM users WHERE id = ?';
/** notifyIfFinished's claim of the "finished" email (src/ai/batches.ts). */
const isNotifyClaim = (sql: string): boolean => sql.includes('SET notified_at = ?2');

/** `matches`, for the first statement it picks only. */
function once(matches: (sql: string) => boolean): (sql: string) => boolean {
  let used = false;
  return (sql) => {
    if (used || !matches(sql)) return false;
    used = true;
    return true;
  };
}

/** A delivery that dies after its claim without writing its item: one D1 failure outside its try. The consumer retries the message. */
const diesAfterClaim = (): D1Database => failingDb(env.DB, once(isUserRead));

/** One delivery handled as the consumer hands it over, for the outcome (and the retry delay) it answers. */
function deliverOnce(account: Tool2Account, delivery: Delivery) {
  return handleAiBatchMessage(delivery.body, { env: account.bindings, background: () => undefined, messageAttempts: delivery.attempts ?? 1, settings: BATCH, now: Date.now });
}

/** A retry or a send delayed until the item's claim times out: about BATCH.claimTimeoutMinutes from now (the claim was made just now). */
function expectUntilClaimTimesOut(delaySeconds: number | undefined): void {
  expect(delaySeconds).toBeGreaterThan(claimTimeoutMs / 1000 - 120);
  expect(delaySeconds).toBeLessThanOrEqual(claimTimeoutMs / 1000 + 1);
}

describe('F: a try that stops without writing its item in a job cancelled or paused meanwhile, and the "finished" email (round 6 review)', () => {
  it.each([
    { how: 'a D1 failure after its claim, outside its try', stop: 'd1' },
    { how: 'its Worker stopped while the cover was being made', stop: 'worker' },
  ])('R6-MONEY-1, R6-H1-1: the try being made when the owner cancels stops ($how); its next delivery waits for its claim, and once that has timed out the item is cancelled, uncharged, and the job finishes', async ({ stop }) => {
    const account = await tool2Account('starter');
    const { jobId, bodies } = await job(account, 1);
    let next: Delivery;
    if (stop === 'd1') {
      const died = await consume(account, [{ body: bodies[0]! }], { ...account.bindings, DB: diesAfterClaim() });
      expect(died.retried).toEqual([{ body: bodies[0], attempts: 2 }]);
      next = died.retried[0]!;
    } else {
      // As claimItem leaves it when the delivery that claimed it stops: Queues then delivers the message again.
      const now = Date.now();
      await run(env.DB, "UPDATE ai_batch_items SET status = 'running', claimed_at = ?2, attempts = 1, updated_at = ?2 WHERE batch_id = ?1 AND idx = 0", jobId, now);
      await run(env.DB, "UPDATE ai_batches SET status = 'running', started_at = ?2 WHERE id = ?1", jobId, now);
      next = { body: bodies[0]!, attempts: 2 };
    }
    expect(await itemRow(jobId)).toMatchObject({ status: 'running', attempts: 1, credits_used: null });
    // The cancel leaves an item under a live claim to its holder.
    const cancelled = await dash(account, 'POST', `/api/ai/batches/${jobId}/cancel`);
    expect(cancelled.status).toBe(200);
    expect(await cancelled.json()).toMatchObject({ status: 'cancelled', finished_at: null, counts: { running: 1, cancelled: 0 } });
    // Its next delivery comes while the claim is live: it waits for the claim to time out, as in a running job. Before,
    // it acked, no message was left, and the job stayed unfinished (409 for the next new job, no Cancel on the dashboard).
    const waited = await deliverOnce(account, next);
    expect(waited.kind).toBe('retry');
    expectUntilClaimTimesOut(waited.kind === 'retry' ? waited.delaySeconds : undefined);
    expect(await itemRow(jobId)).toMatchObject({ status: 'running', credits_used: null });
    // Once the claim has timed out nobody holds it: the item is cancelled, uncharged, and the job finishes.
    await claimTimedOut(jobId);
    expect((await consume(account, [{ body: next.body, attempts: next.attempts! + 1 }])).retried).toEqual([]);
    expect(await itemRow(jobId)).toMatchObject({ status: 'cancelled', attempts: 1, credits_used: null, asset_id: null });
    expect(await jobOf(account, jobId)).toMatchObject({ status: 'cancelled', finished_at: expect.any(String), credits_used: 0, counts: { cancelled: 1, running: 0 } });
    // It no longer counts against the unfinished jobs.
    for (let n = 0; n < AI.maxActiveBatchesPerAccount; n++) await job(account, 1);
    expect((await usageOf(account.user.id)).used).toBe(0);
    expect(mockAi.generateCalls).toBe(0);
    expect(mailsTo(account)).toEqual([]);
  });

  it('R6-DOCS-2: the try being made when the owner cancels fails on our side, and the write that releases its item fails too; once its claim timed out the item is cancelled, uncharged, and the job finishes', async () => {
    const account = await tool2Account('starter');
    const { jobId, bodies } = await job(account, 1);
    const gated = gatedDb(failingDb(failingDb(env.DB, isAllowanceTake), isRelease), isAllowanceTake);
    const delivery = consume(account, [{ body: bodies[0]! }], { ...account.bindings, DB: gated.db });
    await gated.reached;
    expect((await dash(account, 'POST', `/api/ai/batches/${jobId}/cancel`)).status).toBe(200);
    gated.release();
    const { retried } = await delivery;
    expect(retried).toEqual([{ body: bodies[0], attempts: 2 }]);
    expect(await itemRow(jobId)).toMatchObject({ status: 'running', credits_used: null });
    // Before, this delivery acked and the job stayed cancelled with finished_at null and an item running.
    const waited = await consume(account, retried);
    expect(waited.retried).toEqual([{ body: bodies[0], attempts: 3 }]);
    await claimTimedOut(jobId);
    expect((await consume(account, waited.retried)).retried).toEqual([]);
    await expectUnpaid(account, jobId, { status: 'cancelled' }, { status: 'cancelled', finished_at: expect.any(String), counts: { cancelled: 1, running: 0 } });
    for (let n = 0; n < AI.maxActiveBatchesPerAccount; n++) await job(account, 1);
    expect(mockAi.generateCalls).toBe(1);
  });

  it.each([
    { when: 'within its claim\'s time', resumeFirst: true },
    { when: 'once its claim timed out', resumeFirst: false },
  ])('R6-MONEY-1 (E2): a try stops without writing its item, another item pauses the job, the owner tops up and resumes $when: the item is made, charged once, and the job finishes', async ({ resumeFirst }) => {
    const account = await oneCreditLeft();
    const { jobId, bodies } = await job(account, 3);
    const first3 = await consume(account, bodies.map((body) => ({ body })), { ...account.bindings, DB: diesAfterClaim() });
    expect(first3.retried).toEqual([{ body: bodies[0], attempts: 2 }]);
    expect(await jobOf(account, jobId)).toMatchObject({ status: 'paused_no_credits', credits_used: 1, counts: { running: 1, done: 1, queued: 1 } });
    // Item 0's next delivery, in the paused job while its claim is live, waits for the claim. Before, it acked.
    const waited = await consume(account, first3.retried);
    expect(waited.retried).toEqual([{ body: bodies[0], attempts: 3 }]);
    await addTopup(account.user.id, 5);
    if (resumeFirst) {
      // The resume sends the queued item only: item 0 is still claimed.
      expect((await dash(account, 'POST', `/api/ai/batches/${jobId}/resume`)).status).toBe(202);
      expect(account.queue.sent.map((sent) => sent.body.item)).toEqual([2]);
      await consume(account);
      expect(await jobOf(account, jobId)).toMatchObject({ status: 'running', finished_at: null, counts: { done: 2, running: 1 } });
      // Its message comes back once the claim timed out, in a running job: this delivery claims it and makes it.
      await claimTimedOut(jobId);
      expect((await consume(account, waited.retried)).retried).toEqual([]);
    } else {
      // Its message comes back once the claim timed out, in the paused job: the item is queued again, uncharged.
      await claimTimedOut(jobId);
      expect((await consume(account, waited.retried)).retried).toEqual([]);
      expect(await itemRow(jobId)).toMatchObject({ status: 'queued', credits_used: null });
      expect(await jobOf(account, jobId)).toMatchObject({ status: 'paused_no_credits', counts: { queued: 2, running: 0 } });
      expect((await dash(account, 'POST', `/api/ai/batches/${jobId}/resume`)).status).toBe(202);
      expect(account.queue.sent.map((sent) => sent.body.item)).toEqual([0, 2]);
      await consume(account);
    }
    expect(await jobOf(account, jobId)).toMatchObject({ status: 'done', credits_used: 3, finished_at: expect.any(String), counts: { done: 3, running: 0, queued: 0 } });
    expect(mockAi.generateCalls).toBe(3);
    expect((await usageOf(account.user.id)).topup_remaining).toBe(3);
    // The allowance's own "used up" email aside (item 1 took its last image).
    expect(mailsTo(account).filter((mail) => mail.subject.includes('covers')).map((mail) => mail.subject)).toEqual(['Your Link To Card covers are ready']);
  });

  it('R6-H1-1: when the delivery that finds the claim live is the message\'s last, the item is sent again as a new message for when the claim times out: in a cancelled job it is then cancelled and the job finishes; in a running one it is made, charged once', async () => {
    for (const cancel of [true, false]) {
      resetAi();
      const account = await tool2Account('starter');
      const { jobId, bodies } = await job(account, 1);
      const died = await consume(account, [{ body: bodies[0]!, attempts: lastDelivery - 1 }], { ...account.bindings, DB: diesAfterClaim() });
      expect(died.retried).toEqual([{ body: bodies[0], attempts: lastDelivery }]);
      if (cancel) expect((await dash(account, 'POST', `/api/ai/batches/${jobId}/cancel`)).status).toBe(200);
      expect((await consume(account, died.retried)).retried).toEqual([]);
      // Before, this delivery acked and nothing was sent: the item stayed running until the daily sweep.
      expect(account.queue.sent).toHaveLength(1);
      const again = account.queue.sent[0]!;
      expect(again.body).toEqual(bodies[0]);
      expectUntilClaimTimesOut(again.delaySeconds);
      expect(await itemRow(jobId)).toMatchObject({ status: 'running' });
      await claimTimedOut(jobId);
      expect((await consume(account)).retried).toEqual([]);
      if (cancel) {
        expect(await itemRow(jobId)).toMatchObject({ status: 'cancelled', credits_used: null });
        expect(await jobOf(account, jobId)).toMatchObject({ status: 'cancelled', finished_at: expect.any(String), credits_used: 0, counts: { cancelled: 1, running: 0 } });
        expect(mockAi.generateCalls).toBe(0);
        expect(mailsTo(account)).toEqual([]);
      } else {
        await expectPaidAndDone(account, jobId, { job: { status: 'done', counts: { done: 1, running: 0 } } });
        expect((await usageOf(account.user.id)).used).toBe(1);
        expect(mailsTo(account).map((mail) => mail.subject)).toEqual(['Your Link To Card covers are ready']);
      }
    }
  });

  it('an item that has used its attempts is not sent again that way (a try that keeps stopping its Worker is not sent again for ever): it is left running to the daily sweep, which fails it uncharged', async () => {
    const account = await tool2Account('starter');
    const { jobId, bodies } = await job(account, 1);
    await run(env.DB, 'UPDATE ai_batch_items SET attempts = ?2 WHERE batch_id = ?1', jobId, BATCH.maxRowAttempts - 1);
    const died = await consume(account, [{ body: bodies[0]!, attempts: lastDelivery - 1 }], { ...account.bindings, DB: diesAfterClaim() });
    expect(await itemRow(jobId)).toMatchObject({ status: 'running', attempts: BATCH.maxRowAttempts });
    expect((await consume(account, died.retried)).retried).toEqual([]);
    expect(account.queue.sent).toEqual([]);
    expect(await itemRow(jobId)).toMatchObject({ status: 'running', credits_used: null });
    await idleForDays(jobId);
    expect(await failStaleAiItems(env, Date.now() - AI_BATCH_STALE_MS, Date.now(), 10)).toBe(1);
    expect(await itemRow(jobId)).toMatchObject({ status: 'failed', credits_used: null, error_code: STALE_ITEM.code, error_message: STALE_ITEM.message });
    expect(mockAi.generateCalls).toBe(0);
  });

  it.each([
    { end: 'a cancel once its claim timed out' },
    { end: 'the daily sweep' },
  ])('left open (SWEEP-N1): a try that stops on its message\'s last delivery leaves no message; a resume before its claim\'s time leaves it running, unpaid, and the job cannot be resumed again; $end ends it, uncharged', async ({ end }) => {
    // Pins the README's "Left open" bullet of the round 6 review: what ends such an item, and that such a resume does not.
    const account = await tool2Account('starter');
    const { jobId, bodies } = await job(account, 2);
    // The allowance is used up after the job was created (a new job needs a credit).
    await setUsed(account.user, (await usageOf(account.user.id)).limit);
    // Item 0's last delivery claims it and stops (one D1 failure outside its try): no retry, so no message is left.
    const died = await consume(account, [{ body: bodies[0]!, attempts: lastDelivery }], { ...account.bindings, DB: diesAfterClaim() });
    expect(died.retried).toEqual([]);
    expect(account.queue.sent).toEqual([]);
    expect(await itemRow(jobId)).toMatchObject({ status: 'running', attempts: 1, credits_used: null });
    // Item 1 finds no credit: the job pauses.
    expect((await consume(account, [{ body: bodies[1]! }])).retried).toEqual([]);
    expect(await jobOf(account, jobId)).toMatchObject({ status: 'paused_no_credits', paused: { reason: 'quota_exceeded' }, counts: { running: 1, queued: 1 } });
    // The owner tops up and resumes within the claim's time: the resume sends item 1 only, and leaves item 0 to its claim.
    await addTopup(account.user.id, 5);
    expect((await dash(account, 'POST', `/api/ai/batches/${jobId}/resume`)).status).toBe(202);
    expect(account.queue.sent.map((sent) => sent.body.item)).toEqual([1]);
    expect((await consume(account)).retried).toEqual([]);
    expect(await itemRow(jobId)).toMatchObject({ status: 'running', credits_used: null });
    expect(await jobOf(account, jobId)).toMatchObject({ status: 'running', finished_at: null, credits_used: 1, counts: { done: 1, running: 1 } });
    // Running, the job cannot be resumed again, also once the claim has timed out.
    await claimTimedOut(jobId);
    expect((await dash(account, 'POST', `/api/ai/batches/${jobId}/resume`)).status).toBe(409);
    expect(account.queue.sent).toEqual([]);
    expect(await itemRow(jobId)).toMatchObject({ status: 'running', credits_used: null });
    if (end === 'the daily sweep') {
      await idleForDays(jobId);
      expect(await failStaleAiItems(env, Date.now() - AI_BATCH_STALE_MS, Date.now(), 10)).toBe(1);
      expect(await itemRow(jobId)).toMatchObject({ status: 'failed', credits_used: null, asset_id: null, error_code: STALE_ITEM.code, error_message: STALE_ITEM.message });
      expect(await jobOf(account, jobId)).toMatchObject({ status: 'partial', finished_at: expect.any(String), credits_used: 1, counts: { done: 1, failed: 1, running: 0 } });
    } else {
      const cancelled = await dash(account, 'POST', `/api/ai/batches/${jobId}/cancel`);
      expect(cancelled.status).toBe(200);
      expect(await itemRow(jobId)).toMatchObject({ status: 'cancelled', credits_used: null, asset_id: null });
      expect(await cancelled.json()).toMatchObject({ status: 'cancelled', finished_at: expect.any(String), credits_used: 1, counts: { done: 1, cancelled: 1, running: 0 } });
    }
    // Item 0 was never made or charged: 1 model call, the 1 credit of item 1.
    expect(mockAi.generateCalls).toBe(1);
    expect((await usageOf(account.user.id)).topup_remaining).toBe(4);
  });

  it.each([1, 2])('R6-DOCS-1: in a %i-item job, the take of the last item commits and loses its answer: the release that settles it finishes the job, and the owner gets the "finished" email then, once', async (count) => {
    const account = await tool2Account('starter');
    const { jobId, bodies } = await job(account, count);
    if (count === 2) expect((await consume(account, [{ body: bodies[0]! }])).retried).toEqual([]);
    const last = bodies[count - 1]!;
    const lost = await consume(account, [{ body: last }], { ...account.bindings, DB: lostAnswerDb(env.DB, isAllowanceTake) });
    expect(lost.retried).toEqual([{ body: last, attempts: 2 }]);
    expect(await jobOf(account, jobId)).toMatchObject({ status: 'done', credits_used: count, finished_at: expect.any(String) });
    // Before, no delivery sent it: the release finished the job, and its retry found the item done and only acked.
    expect(mailsTo(account).map((mail) => mail.subject)).toEqual(['Your Link To Card covers are ready']);
    expect((await consume(account, lost.retried)).retried).toEqual([]);
    expect(mailsTo(account)).toHaveLength(1);
    expect((await usageOf(account.user.id)).used).toBe(count);
  });

  it('R6-MONEY-3: the delivery that finishes the job cannot claim its "finished" email (one D1 failure); its retry, which finds the item done, sends it, once', async () => {
    const account = await tool2Account('starter');
    const { jobId, bodies } = await job(account, 1);
    const failed = await consume(account, [{ body: bodies[0]! }], { ...account.bindings, DB: failingDb(env.DB, isNotifyClaim) });
    expect(failed.retried).toEqual([{ body: bodies[0], attempts: 2 }]);
    expect(await first(env.DB, 'SELECT status, notified_at FROM ai_batches WHERE id = ?1', jobId)).toEqual({ status: 'done', notified_at: null });
    expect(mailsTo(account)).toEqual([]);
    // Before, the retry only acked, and the daily sweep never looks at a finished job: no email at all.
    expect((await consume(account, failed.retried)).retried).toEqual([]);
    expect(mailsTo(account).map((mail) => mail.subject)).toEqual(['Your Link To Card covers are ready']);
    expect((await consume(account, failed.retried)).retried).toEqual([]);
    expect(mailsTo(account)).toHaveLength(1);
    expect((await usageOf(account.user.id)).used).toBe(1);
    expect(mockAi.generateCalls).toBe(1);
  });
});

describe('F: the owner deletes the listed cover of an item that is not settled yet (round 6 review, R6-MONEY-2)', () => {
  it('on the message\'s last delivery the take loses its answer and the read before failing the item fails too; the owner deletes the listed cover: the item is settled first, done with that credit, the job finishes, and the sweep never fails it as uncharged', async () => {
    const account = await tool2Account('starter');
    const { jobId, bodies } = await job(account, 1);
    const last = await consume(account, [{ body: bodies[0]!, attempts: lastDelivery }], { ...account.bindings, DB: twoFailures(isCoverRead) });
    expect(last.retried).toEqual([]);
    expect(await itemRow(jobId)).toMatchObject({ status: 'running', credits_used: null });
    const cover = (await coverOf(account.user.id))!;
    expect(cover).toMatchObject({ charged_to: 'plan' });
    expect(await listed(account)).toContain(cover.id);
    expect((await dash(account, 'DELETE', `/api/ai/assets/${cover.id}`)).status).toBe(204);
    // Before, the item stayed running with credits_used 0, and the daily sweep later failed it with "Nothing was charged
    // for it" and the "could not be made" email, while its credit was taken.
    expect(await itemRow(jobId)).toMatchObject({ status: 'done', credits_used: 1, asset_id: null, error_code: null });
    expect(await jobOf(account, jobId)).toMatchObject({ status: 'done', credits_used: 1, finished_at: expect.any(String), counts: { done: 1, running: 0 } });
    expect(mailsTo(account).map((mail) => mail.subject)).toEqual(['Your Link To Card covers are ready']);
    expect(await coverOf(account.user.id)).toBeNull();
    await idleForDays(jobId);
    expect(await failStaleAiItems(env, Date.now() - AI_BATCH_STALE_MS, Date.now(), 10)).toBe(0);
    expect(await itemRow(jobId)).toMatchObject({ status: 'done', credits_used: 1 });
    expect((await usageOf(account.user.id)).used).toBe(1);
    expect(mockAi.generateCalls).toBe(1);
  });

  it('with a delivery left (the write that marks the item done failed): after the delete, that delivery neither makes nor charges the cover again (the census\'s P5 with a failed write)', async () => {
    const account = await tool2Account('starter');
    const { jobId, bodies } = await job(account, 1);
    const failed = await consume(account, [{ body: bodies[0]! }], { ...account.bindings, DB: failingDb(env.DB, isComplete) });
    expect(failed.retried).toEqual([{ body: bodies[0], attempts: 2 }]);
    const cover = (await coverOf(account.user.id))!;
    expect(await itemRow(jobId)).toMatchObject({ status: 'running', credits_used: null });
    expect((await dash(account, 'DELETE', `/api/ai/assets/${cover.id}`)).status).toBe(204);
    expect(await itemRow(jobId)).toMatchObject({ status: 'done', credits_used: 1, asset_id: null });
    // Even once the claim has timed out (before, its next delivery then claimed the item and made and charged a second cover).
    await claimTimedOut(jobId);
    expect((await consume(account, failed.retried)).retried).toEqual([]);
    expect(await jobOf(account, jobId)).toMatchObject({ status: 'done', credits_used: 1, counts: { done: 1 } });
    expect(mockAi.generateCalls).toBe(1);
    expect((await usageOf(account.user.id)).used).toBe(1);
    expect(mailsTo(account)).toHaveLength(1);
  });

  it('deleting the cover of an item that is done changes nothing in its job but the item\'s asset (it keeps its credit)', async () => {
    const account = await tool2Account('starter');
    const { jobId, bodies } = await job(account, 1);
    await consume(account, bodies.map((body) => ({ body })));
    const before = await jobOf(account, jobId);
    const cover = (await coverOf(account.user.id))!;
    expect((await dash(account, 'DELETE', `/api/ai/assets/${cover.id}`)).status).toBe(204);
    expect(await jobOf(account, jobId)).toMatchObject({ status: 'done', credits_used: 1, finished_at: before.finished_at, counts: before.counts });
    expect(await itemRow(jobId)).toMatchObject({ status: 'done', credits_used: 1, asset_id: null });
    expect(mailsTo(account)).toHaveLength(1);
  });
});
