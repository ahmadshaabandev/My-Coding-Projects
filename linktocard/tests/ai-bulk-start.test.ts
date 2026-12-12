/// <reference path="./fixtures/ai/raw.d.ts" />
// The bulk page's batch start (POST /api/ai/batches with the session; src/ai/batches.ts startPageBatch), as Part 2 of
// docs/proposals/2026-12-next-change-plan.md assumes it, with the owner's choices of 2026-12-05:
//   1 a repeated start of the same covers gets the unfinished job back (200 replayed_by same_covers)
//   2 a feed is matched by its address as sent
//   4 the same reference with another body is refused (409 request_ref_used, server message S2)
//   5 the job id is derived from the account and the reference, with no time limit (200 replayed_by request_ref)
//   8 a logo is recognised by its bytes (POST /api/ai/uploads answers the account's upload of the same bytes)
// and the design lines it rests on: the live hold (one bulk start per account, run row tool "bulk", 409
// request_in_progress with S1), C10 (a reference answered same_covers is tied to that job for 24 hours), C11 (a job
// never claimed has its messages sent again), the server order (design line 8), the start in waitUntil with the insert
// guarded by the run row (design line 10), GET /api/ai/batches?request_ref= ({ batches, running, matched }) and the
// changed ENQUEUE_FAILED item message (item 13). /v1/ai/batches is unchanged.
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { refBatchId, startPageBatch } from '../src/ai/batches';
import { mockAi } from '../src/ai/mock';
import { AI, DAY_MS } from '../src/config';
import { all, first, getUserById, run } from '../src/db/client';
import { encodePng } from '../src/render/png-writer';
import type { AiBatchQueueMessage, Env } from '../src/types';
import { mockOutbound, postAccount, resetAi } from './ai-helpers';
import { api, consume, csv, dash, makePreset, PRESET, tool2Account, type Json, type Tool2Account } from './ai-bulk-helpers';
import { gate, newRef, openGates } from './ai-run-helpers';
import { ORIGIN, call, dohAnswer, errorOf, requestUrl, setUsed, usageOf } from './app-helpers';
import { recordingQueue } from './batch-helpers';
import rssFeed from './fixtures/ai/feed-rss.xml?raw';

beforeEach(() => {
  resetAi();
  mockOutbound();
});
afterEach(() => {
  openGates();
  vi.restoreAllMocks();
});

/** Server message S1 (item 11 of the plan), with its minutes from the run row's length. */
const S1 = `Your earlier request to start a batch still counts as running, for at most ${AI.modelCreditHoldMs / 60_000} minutes after it arrived. Nothing was created or charged for this one. See Batches in the AI images tab of your dashboard.`;
/** Server message S2 (item 12). */
const S2 = 'This request reference was already used for another batch. Nothing was created or charged for this request. See Batches in the AI images tab of your dashboard.';
const BAD_REF = '"request_ref" must be 32 lowercase hexadecimal characters.';

const withDb = (account: Tool2Account, db: D1Database): Pick<Tool2Account, 'cookie' | 'bindings'> => ({ cookie: account.cookie, bindings: { ...account.bindings, DB: db } });

/** A start as the bulk page sends it: the body, plus the tap's reference. */
function start(account: Pick<Tool2Account, 'cookie' | 'bindings'>, body: Json, ref?: string): Promise<Response> {
  return dash(account, 'POST', '/api/ai/batches', ref === undefined ? body : { ...body, request_ref: ref });
}

async function started(account: Pick<Tool2Account, 'cookie' | 'bindings'>, body: Json, ref?: string, status = 202): Promise<Json> {
  const response = await start(account, body, ref);
  expect(response.status, await response.clone().text()).toBe(status);
  return (await response.json()) as Json;
}

async function look(account: Tool2Account, ref: string): Promise<Json> {
  const response = await dash(account, 'GET', `/api/ai/batches?request_ref=${ref}`);
  expect(response.status).toBe(200);
  return (await response.json()) as Json;
}

const jobCount = async (userId: string): Promise<number> => (await first<{ n: number }>(env.DB, 'SELECT COUNT(*) AS n FROM ai_batches WHERE user_id = ?1', userId))!.n;
const bulkRunRows = (userId: string) => all<{ bucket: string; count: number; expires_at: number }>(env.DB, 'SELECT * FROM tool_usage WHERE bucket > ?1 AND bucket < ?2', `ai-run:${userId}:bulk:`, `ai-run:${userId}:bulk;`);
const tieRows = (userId: string, ref: string) => all<{ bucket: string; expires_at: number }>(env.DB, 'SELECT bucket, expires_at FROM tool_usage WHERE bucket > ?1 AND bucket < ?2', `ai-bulk-tie:${userId}:${ref}:`, `ai-bulk-tie:${userId}:${ref};`);
/** The batch() that stores a job of the bulk page (src/ai/batches.ts INSERT_PAGE_BATCH_SQL). */
const isJobInsert = (sql: string): boolean => sql.includes('INSERT INTO ai_batches');

/** A CSV body as the bulk page sends it. */
const csvBody = (presetId: string, rows = 3, extra: Json = {}): Json => ({ preset_id: presetId, source: { csv: csv(rows) }, ...extra });

/** A 409 request_in_progress of the bulk start naming `ref`, with S1, Retry-After and the server's times. */
async function expectBulkInProgress(response: Response, ref: string): Promise<Json> {
  expect(response.status).toBe(409);
  expect(response.headers.get('retry-after')).toBe(String(AI.busyRetryAfterSeconds));
  const error = await errorOf(response);
  expect(error.code).toBe('conflict');
  expect(error.message).toBe(S1);
  expect(error.details).toMatchObject({ reason: 'request_in_progress', tool: 'bulk', request_ref: ref, retry_after_seconds: AI.busyRetryAfterSeconds });
  const details = error.details as Json;
  expect(Date.parse(details.ends_at) - Date.parse(details.started_at)).toBe(AI.modelCreditHoldMs);
  expect(details.running_ms).toBeGreaterThanOrEqual(0);
  return details;
}

async function expectRefUsed(response: Response): Promise<void> {
  expect(response.status).toBe(409);
  const error = await errorOf(response);
  expect(error.code).toBe('conflict');
  expect(error.message).toBe(S2);
  expect(error.details).toMatchObject({ reason: 'request_ref_used' });
}

/** A PNG logo upload of the account: `shade` makes its bytes. */
async function uploadPng(account: Tool2Account, shade = 255): Promise<Response> {
  const png = await encodePng({ data: new Uint8Array(120 * 40 * 4).fill(shade), width: 120, height: 40 });
  const form = new FormData();
  form.append('file', new Blob([png], { type: 'image/png' }), 'logo.png');
  form.append('purpose', 'logo');
  form.append('rights_confirmed', 'true');
  return call('/api/ai/uploads', { method: 'POST', headers: { cookie: account.cookie, origin: ORIGIN }, body: form }, account.bindings);
}
async function logoId(account: Tool2Account, shade = 255): Promise<string> {
  const response = await uploadPng(account, shade);
  expect(response.status, await response.clone().text()).toBe(200);
  return ((await response.json()) as Json).id as string;
}

/** Serves these feeds (and public DNS answers) besides what mockOutbound serves; counts each feed's fetches. */
function serveFeeds(feeds: Record<string, string>): Record<string, number> {
  const fetched: Record<string, number> = {};
  const spy = vi.mocked(globalThis.fetch);
  const previous = spy.getMockImplementation()!;
  spy.mockImplementation(async (input, init) => {
    const url = requestUrl(input as RequestInfo);
    if (url.origin + url.pathname === 'https://cloudflare-dns.com/dns-query') return dohAnswer(url);
    const feed = feeds[url.href];
    if (feed === undefined) return previous(input, init);
    fetched[url.href] = (fetched[url.href] ?? 0) + 1;
    return new Response(feed, { headers: { 'content-type': 'application/rss+xml; charset=utf-8' } });
  });
  return fetched;
}

/* ------------------------------------------------------------------ */
/* One job per request reference (choices 4 and 5)                     */
/* ------------------------------------------------------------------ */

describe('one job per request reference', () => {
  it('the same reference and body again: 200 replayed_by request_ref with the same job; nothing created, queued or charged, also once it has finished', async () => {
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    const ref = newRef();
    const body = csvBody(preset.id as string);
    const first = await started(account, body, ref);
    expect(first.id).toBe(await refBatchId(account.user.id, ref));
    expect(first.id).toMatch(/^aib_[0-9a-f]{48}$/);
    expect(first.replayed_by).toBeUndefined();
    expect(account.queue.sent).toHaveLength(3);

    // The page sends the same body and reference again (its schedule), here with its fields in another order.
    const again = await started(account, { source: body.source, preset_id: body.preset_id }, ref, 200);
    expect(again).toMatchObject({ id: first.id, replayed_by: 'request_ref', total: 3, status: 'queued' });
    expect(again.items).toHaveLength(3);
    expect(account.queue.sent).toHaveLength(3);
    expect(await jobCount(account.user.id)).toBe(1);

    await consume(account);
    expect((await usageOf(account.user.id)).used).toBe(3);
    const late = await started(account, body, ref, 200);
    expect(late).toMatchObject({ id: first.id, replayed_by: 'request_ref', status: 'done', credits_used: 3 });
    expect(account.queue.sent).toEqual([]);
    expect((await usageOf(account.user.id)).used).toBe(3);
    expect(mockAi.generateCalls).toBe(3);
    expect(await bulkRunRows(account.user.id)).toEqual([]);
  });

  it('the same reference with another body: 409 request_ref_used with S2, nothing created; with no time limit', async () => {
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    const ref = newRef();
    const job = await started(account, csvBody(preset.id as string, 3), ref);
    await expectRefUsed(await start(account, csvBody(preset.id as string, 4), ref));
    await expectRefUsed(await start(account, csvBody(preset.id as string, 3, { site_name: 'Other' }), ref));
    expect(await jobCount(account.user.id)).toBe(1);
    expect(account.queue.sent).toHaveLength(3);

    // No time limit: the job answers its reference days later, and still refuses another body with it.
    await run(env.DB, 'UPDATE ai_batches SET created_at = created_at - ?2 WHERE id = ?1', job.id, 3 * DAY_MS);
    expect(await started(account, csvBody(preset.id as string, 3), ref, 200)).toMatchObject({ id: job.id, replayed_by: 'request_ref' });
    await expectRefUsed(await start(account, csvBody(preset.id as string, 4), ref));
    expect(await bulkRunRows(account.user.id)).toEqual([]);
  });

  it('the reference is answered before the preset and the credits: a deleted preset or no credits left still get the job back', async () => {
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    const ref = newRef();
    const body = csvBody(preset.id as string);
    const job = await started(account, body, ref);
    await setUsed(account.user, 2000);
    expect((await dash(account, 'DELETE', `/api/ai/presets/${preset.id}`)).status).toBe(204);
    expect(await started(account, body, ref, 200)).toMatchObject({ id: job.id, replayed_by: 'request_ref' });
    // A new reference with that body: the preset is gone, so "Preset not found." (the body checks come before the match).
    expect((await start(account, body, newRef())).status).toBe(404);
  });

  it('another account with the same reference makes its own job, and never sees the first one', async () => {
    const a = await tool2Account('starter');
    const b = await tool2Account('starter');
    const ref = newRef();
    const jobA = await started(a, csvBody((await makePreset(a)).id as string), ref);
    const jobB = await started(b, csvBody((await makePreset(b)).id as string), ref);
    expect(jobB.id).not.toBe(jobA.id);
    expect(jobB.id).toBe(await refBatchId(b.user.id, ref));
    expect((await look(b, ref)).batches.map((batch: Json) => batch.id)).toEqual([jobB.id]);
  });

  it('a start without a reference (a page from before this change) gets a job of its own; the same covers still answer the unfinished job', async () => {
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    const one = await started(account, csvBody(preset.id as string, 2));
    expect(one.id).toMatch(/^aib_[0-9a-f]{48}$/);
    const two = await started(account, csvBody(preset.id as string, 3));
    expect(two.id).not.toBe(one.id);
    // Item 9: an old page's repeat of the same covers is answered with that job (followed under "Progress").
    expect(await started(account, csvBody(preset.id as string, 2), undefined, 200)).toMatchObject({ id: one.id, replayed_by: 'same_covers' });
    expect(await jobCount(account.user.id)).toBe(2);
  });

  it('a request_ref that is not 32 lowercase hex characters: 400 before anything is read or held', async () => {
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    for (const bad of ['ABCDEF', newRef().toUpperCase(), 42, '']) {
      const response = await start(account, csvBody(preset.id as string), bad as string);
      expect(response.status).toBe(400);
      const error = await errorOf(response);
      expect(error.message).toBe(BAD_REF);
      expect(error.details).toMatchObject({ field: 'request_ref' });
    }
    expect(await jobCount(account.user.id)).toBe(0);
    expect(await bulkRunRows(account.user.id)).toEqual([]);
    const lookBad = await dash(account, 'GET', '/api/ai/batches?request_ref=nope');
    expect(lookBad.status).toBe(400);
    expect((await errorOf(lookBad)).message).toBe(BAD_REF);
  });

  it('/v1/ai/batches is unchanged: request_ref is an unknown field, and the same body twice makes two jobs', async () => {
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    const body = csvBody(preset.id as string);
    const refused = await api(account, 'POST', '/v1/ai/batches', { ...body, request_ref: newRef() });
    expect(refused.status).toBe(400);
    expect((await errorOf(refused)).details).toMatchObject({ unknown_fields: ['request_ref'] });
    const one = await api(account, 'POST', '/v1/ai/batches', body);
    const two = await api(account, 'POST', '/v1/ai/batches', body);
    expect([one.status, two.status]).toEqual([202, 202]);
    const ids = [((await one.json()) as Json).id, ((await two.json()) as Json).id];
    expect(ids[0]).not.toBe(ids[1]);
    expect(ids[0]).toMatch(/^aib_[0-9a-z]{16}$/);
    // A job the API started is never matched by the bulk page's start, nor is one from before this change.
    expect((await start(account, body, newRef())).status).toBe(409);
    expect((await errorOf(await start(account, body, newRef()))).details).toMatchObject({ max_active_batches: AI.maxActiveBatchesPerAccount });
    // GET /v1/ai/batches lists as before, whatever request_ref says.
    const listed = (await (await api(account, 'GET', `/v1/ai/batches?request_ref=${newRef()}`)).json()) as Json;
    expect(listed.batches).toHaveLength(2);
    expect(listed.matched).toBeUndefined();
  });
});

/* ------------------------------------------------------------------ */
/* The live hold: one bulk start per account (design line 9)           */
/* ------------------------------------------------------------------ */

describe('one running bulk start per account', () => {
  it('a second start while the first runs: 409 request_in_progress with S1 naming the first, nothing created; the look shows it running', async () => {
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    const refA = newRef();
    const gated = gate(isJobInsert);
    const first = start(withDb(account, gated.db), csvBody(preset.id as string, 3), refA);
    await gated.reached;
    const details = await expectBulkInProgress(await start(account, csvBody(preset.id as string, 5), newRef()), refA);
    expect(details.running_ms).toBeLessThan(10_000);
    // The same reference sent again by the page: it is named itself, so the page looks.
    await expectBulkInProgress(await start(account, csvBody(preset.id as string, 3), refA), refA);
    const looked = await look(account, refA);
    expect(looked).toMatchObject({ batches: [], matched: false });
    expect(looked.running).toEqual([expect.objectContaining({ tool: 'bulk', request_ref: refA })]);
    expect(await jobCount(account.user.id)).toBe(0);

    gated.release();
    expect((await first).status).toBe(202);
    const after = await look(account, refA);
    expect(after).toMatchObject({ running: [], matched: false });
    expect(after.batches.map((batch: Json) => batch.id)).toEqual([await refBatchId(account.user.id, refA)]);
    expect(after.batches[0].items).toBeUndefined();
    expect((await start(account, csvBody(preset.id as string, 5), newRef())).status).toBe(202);
    expect(await bulkRunRows(account.user.id)).toEqual([]);
  });

  it('the clock-jump case (owner, 2026-12-05): a tap after the page stopped looking too early, with a new reference, is refused while the first start runs, and gets the first job once it is stored; nothing is created or charged for it', async () => {
    // A device clock set forward ends the page's window early and offers "Make the covers" while the first start may
    // still run. The server keeps its own clock: the second tap meets the run row, and a later tap the same covers.
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    const body = csvBody(preset.id as string, 3);
    const firstRef = newRef();
    const gated = gate(isJobInsert);
    const firstTap = start(withDb(account, gated.db), body, firstRef);
    await gated.reached;
    await expectBulkInProgress(await start(account, body, newRef()), firstRef);
    expect(await jobCount(account.user.id)).toBe(0);
    gated.release();
    const job = (await (await firstTap).json()) as Json;
    const thirdTap = await started(account, body, newRef(), 200);
    expect(thirdTap).toMatchObject({ id: job.id, replayed_by: 'same_covers' });
    expect(await jobCount(account.user.id)).toBe(1);
    expect(account.queue.sent).toHaveLength(3);
    await consume(account);
    expect((await usageOf(account.user.id)).used).toBe(3);
    expect(mockAi.generateCalls).toBe(3);
  });

  it('two starts racing (eight at once, eight references, the same covers): one job, stored and queued once; every other start is refused or answered with it', async () => {
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    const body = csvBody(preset.id as string, 2);
    const refs = Array.from({ length: 8 }, () => newRef());
    const responses = await Promise.all(refs.map((ref) => start(account, body, ref)));
    const statuses = responses.map((response) => response.status);
    expect(statuses.filter((status) => status === 202)).toHaveLength(1);
    const winner = refs[statuses.indexOf(202)]!;
    const jobId = await refBatchId(account.user.id, winner);
    for (const [at, response] of responses.entries()) {
      if (response.status === 202) continue;
      if (response.status === 409) await expectBulkInProgress(response, winner);
      else expect(await response.json(), refs[at]).toMatchObject({ id: jobId, replayed_by: 'same_covers' });
    }
    expect(await jobCount(account.user.id)).toBe(1);
    expect(account.queue.sent).toHaveLength(2);
    expect(await bulkRunRows(account.user.id)).toEqual([]);
  });

  it('a bulk start does not block covers or QR codes, is not listed with them, and a running cover does not block it', async () => {
    const account = await tool2Account('pro');
    const preset = await makePreset(account);
    const ref = newRef();
    const gated = gate(isJobInsert);
    const bulk = start(withDb(account, gated.db), csvBody(preset.id as string), ref);
    await gated.reached;
    expect((await postAccount({ cookie: account.cookie }, 'covers', { title: 'Beside a batch', style: 'geometric', request_ref: newRef() })).status).toBe(200);
    const me = (await (await dash(account, 'GET', '/api/me')).json()) as Json;
    expect(me.ai_running).toEqual([]);
    const assets = (await (await dash(account, 'GET', '/api/ai/assets')).json()) as Json;
    expect(assets.running).toEqual([]);
    gated.release();
    expect((await bulk).status).toBe(202);

    const coverGate = gate((sql) => sql.includes('SELECT SUM(count) FROM tool_usage'));
    const cover = postAccount({ cookie: account.cookie }, 'covers', { title: 'Running', style: 'geometric', request_ref: newRef() }, { ...account.bindings, DB: coverGate.db });
    await coverGate.reached;
    expect((await start(account, csvBody(preset.id as string, 4), newRef())).status).toBe(202);
    coverGate.release();
    expect((await cover).status).toBe(200);
  });

  it('every ending releases the run row: stored, replayed, matched, refused (S2, 400, 404, 402, the cap, the feed) and a queue that fails', async () => {
    const fetched = serveFeeds({ 'https://garden.example.com/empty.xml': '<rss><channel><title>Empty</title></channel></rss>' });
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    const id = preset.id as string;
    const ref = newRef();
    const endings: [string, () => Promise<Response>, number][] = [
      ['stored', () => start(account, csvBody(id, 2), ref), 202],
      ['replayed', () => start(account, csvBody(id, 2), ref), 200],
      ['matched', () => start(account, csvBody(id, 2), newRef()), 200],
      ['S2', () => start(account, csvBody(id, 3), ref), 409],
      ['400', () => start(account, { ...csvBody(id), style: 'x' }, newRef()), 400],
      ['404', () => start(account, csvBody('aip_unknown'), newRef()), 404],
      ['feed', () => start(account, { preset_id: id, source: { rss_url: 'https://garden.example.com/empty.xml' } }, newRef()), 422],
      ['queue', () => start({ cookie: account.cookie, bindings: { ...account.bindings, BATCH_QUEUE: recordingQueue<AiBatchQueueMessage>({ failOnCall: 1 }) as unknown as Env['BATCH_QUEUE'] } }, csvBody(id, 4), newRef()), 202],
      ['cap', async () => {
        await started(account, csvBody(id, 5), newRef());
        return start(account, csvBody(id, 6), newRef());
      }, 409],
    ];
    for (const [name, send, status] of endings) {
      const response = await send();
      expect(response.status, `${name}: ${await response.clone().text()}`).toBe(status);
      expect(await bulkRunRows(account.user.id), name).toEqual([]);
    }
    expect(fetched['https://garden.example.com/empty.xml']).toBe(1);
    await setUsed(account.user, 2000);
    const poor = await start(account, csvBody(id, 7), newRef());
    expect(poor.status).toBe(402);
    expect(await bulkRunRows(account.user.id)).toEqual([]);
  });

  it('a row left behind by a stopped start: 409 until it expires (running_ms on the server clock), then taken over', async () => {
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    const left = newRef();
    const bucket = `ai-run:${account.user.id}:bulk:${left}`;
    await run(env.DB, 'INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, 7, ?2)', bucket, Date.now() - 240_000 + AI.modelCreditHoldMs);
    const details = await expectBulkInProgress(await start(account, csvBody(preset.id as string), newRef()), left);
    expect(details.running_ms).toBeGreaterThanOrEqual(240_000);
    expect(details.running_ms).toBeLessThan(250_000);
    await run(env.DB, 'UPDATE tool_usage SET expires_at = ?2 WHERE bucket = ?1', bucket, Date.now() - 1);
    expect((await start(account, csvBody(preset.id as string), newRef())).status).toBe(202);
  });

  it('the insert is guarded by the run row (design line 10): a start whose row was taken over, or ran out, stores nothing', async () => {
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    for (const lose of ['UPDATE tool_usage SET count = count + 1 WHERE bucket > ?1 AND bucket < ?2', 'UPDATE tool_usage SET expires_at = 1 WHERE bucket > ?1 AND bucket < ?2']) {
      const gated = gate(isJobInsert);
      const ref = newRef();
      const pending = start(withDb(account, gated.db), csvBody(preset.id as string), ref);
      await gated.reached;
      await run(env.DB, lose, `ai-run:${account.user.id}:bulk:`, `ai-run:${account.user.id}:bulk;`);
      gated.release();
      const response = await pending;
      expect(response.status, lose).toBe(500);
      expect((await errorOf(response)).code).toBe('internal_error');
      expect(await jobCount(account.user.id)).toBe(0);
      expect(await first(env.DB, 'SELECT COUNT(*) AS n FROM ai_batch_items WHERE batch_id = ?1', await refBatchId(account.user.id, ref))).toEqual({ n: 0 });
      expect(account.queue.sent).toEqual([]);
      await run(env.DB, 'DELETE FROM tool_usage WHERE bucket > ?1 AND bucket < ?2', `ai-run:${account.user.id}:bulk:`, `ai-run:${account.user.id}:bulk;`);
    }
    expect((await start(account, csvBody(preset.id as string), newRef())).status).toBe(202);
  });

  it('the start runs in waitUntil (untilSettled), so a client that goes away cuts nothing short', async () => {
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    const user = (await getUserById(env.DB, account.user.id))!;
    const work: Promise<unknown>[] = [];
    const result = await startPageBatch(account.bindings, (promise) => work.push(promise), user, csvBody(preset.id as string), Date.now(), newRef());
    expect(result.replayedBy).toBeNull();
    // The first background task is the start itself (the "finished" email would be another).
    expect(work.length).toBeGreaterThanOrEqual(1);
    await expect(work[0]).resolves.toBeUndefined();
    expect(await bulkRunRows(account.user.id)).toEqual([]);
  });
});

/* ------------------------------------------------------------------ */
/* The same covers (choices 1, 2 and 8), C10                            */
/* ------------------------------------------------------------------ */

describe('the same covers', () => {
  it('a new reference with the same covers gets the unfinished job: 200 same_covers, before the 402 and the cap; nothing created or charged', async () => {
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    const job = await started(account, csvBody(preset.id as string, 3), newRef());
    expect(await started(account, csvBody(preset.id as string, 3), newRef(), 200)).toMatchObject({ id: job.id, replayed_by: 'same_covers', total: 3 });
    // At the cap of unfinished jobs, and with no credits left: still that job.
    await started(account, csvBody(preset.id as string, 4), newRef());
    await setUsed(account.user, 2000);
    expect(await started(account, csvBody(preset.id as string, 3), newRef(), 200)).toMatchObject({ id: job.id, replayed_by: 'same_covers' });
    expect(await jobCount(account.user.id)).toBe(2);
    expect(account.queue.sent).toHaveLength(7);
    expect((await usageOf(account.user.id)).used).toBe(2000);
  });

  it('a reload after the record was lost: a new preset of the same settings and the logo chosen again (the same bytes) get the first job, and the new reference is tied to it', async () => {
    const account = await tool2Account('starter');
    const logo = await logoId(account);
    const first = await makePreset(account, { ...PRESET, name: 'Blog', logo_id: logo });
    const job = await started(account, csvBody(first.id as string), newRef());
    // The reload lost the page's record: the visitor picks the same file again and saves the form as a new preset.
    const picked = await logoId(account);
    expect(picked).toBe(logo);
    const second = await makePreset(account, { ...PRESET, name: 'Blog again', logo_id: picked });
    expect(second.id).not.toBe(first.id);
    const ref = newRef();
    expect(await started(account, csvBody(second.id as string), ref, 200)).toMatchObject({ id: job.id, replayed_by: 'same_covers' });
    expect(await look(account, ref)).toMatchObject({ batches: [expect.objectContaining({ id: job.id })], matched: true, running: [] });
    expect(await started(account, csvBody(second.id as string), ref, 200)).toMatchObject({ id: job.id, replayed_by: 'same_covers' });
    expect(await jobCount(account.user.id)).toBe(1);
  });

  it('what is not the same covers starts a new job: another site name, style, logo or post; a cancelled or finished job; a job of the API', async () => {
    const account = await tool2Account('pro');
    const preset = await makePreset(account);
    const base = csvBody(preset.id as string, 3);
    const job = await started(account, base, newRef());
    const other = async (body: Json): Promise<void> => {
      const made = await started(account, body, newRef());
      expect(made.id).not.toBe(job.id);
      expect((await dash(account, 'POST', `/api/ai/batches/${made.id}/cancel`)).status).toBe(200);
    };
    await other({ ...base, site_name: 'Garden notes' });
    await other(csvBody((await makePreset(account, { ...PRESET, style: 'geometric' })).id as string, 3));
    await other(csvBody((await makePreset(account, { ...PRESET, palette: ['#000000', '#ffffff'] })).id as string, 3));
    await other(csvBody((await makePreset(account, { ...PRESET, layout: 'center' })).id as string, 3));
    await other(csvBody((await makePreset(account, { ...PRESET, size: 'header' })).id as string, 3));
    await other(csvBody((await makePreset(account, { ...PRESET, logo_id: await logoId(account, 200) })).id as string, 3));
    await other({ preset_id: preset.id, source: { csv: csv(3).replace('part 3', 'part three') } });
    // The same posts as a JSON list are the same posts.
    const asList = csv(3).split('\r\n').slice(1).map((line) => {
      const [, title, description, url] = /^"(.*)",(.*),(.*)$/.exec(line)!;
      return { title, description, url };
    });
    expect(await started(account, { preset_id: preset.id, source: { items: asList } }, newRef(), 200)).toMatchObject({ id: job.id, replayed_by: 'same_covers' });
    // A cancelled job is not matched; nor is a finished one.
    expect((await dash(account, 'POST', `/api/ai/batches/${job.id}/cancel`)).status).toBe(200);
    const again = await started(account, base, newRef());
    expect(again.id).not.toBe(job.id);
    await consume(account);
    expect((await dash(account, 'GET', `/api/ai/batches/${again.id}`)).status).toBe(200);
    expect(((await (await dash(account, 'GET', `/api/ai/batches/${again.id}`)).json()) as Json).status).toBe('done');
    expect((await started(account, base, newRef())).id).not.toBe(again.id);
  });

  it('a job cancelled while one of its covers is still being made (unfinished, but cancelled) is not the same covers', async () => {
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    const body = csvBody(preset.id as string, 3);
    const job = await started(account, body, newRef());
    // A delivery holds item 0's claim when the owner cancels: the job stays unfinished until that try ends.
    await run(env.DB, "UPDATE ai_batch_items SET status = 'running', claimed_at = ?2, attempts = 1 WHERE batch_id = ?1 AND idx = 0", job.id, Date.now());
    expect((await dash(account, 'POST', `/api/ai/batches/${job.id}/cancel`)).status).toBe(200);
    expect(await first(env.DB, 'SELECT status, finished_at FROM ai_batches WHERE id = ?1', job.id)).toEqual({ status: 'cancelled', finished_at: null });
    const fresh = await started(account, body, newRef());
    expect(fresh.id).not.toBe(job.id);
  });

  it('a feed is matched by its address as sent, before it is fetched; another address, or a site name asked for, is another job', async () => {
    const fetched = serveFeeds({ 'https://garden.example.com/feed.xml': rssFeed, 'https://garden.example.com/feed.xml?': rssFeed });
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    const feed = { preset_id: preset.id, source: { rss_url: 'https://garden.example.com/feed.xml' } };
    const job = await started(account, feed, newRef());
    expect(job).toMatchObject({ source: 'rss', site_name: 'Green & Quiet Gardens', total: 3 });
    expect(fetched['https://garden.example.com/feed.xml']).toBe(1);
    expect(await started(account, feed, newRef(), 200)).toMatchObject({ id: job.id, replayed_by: 'same_covers' });
    expect(fetched['https://garden.example.com/feed.xml']).toBe(1);
    // The feed's own title is not the same as asking for it by name.
    const named = await started(account, { ...feed, site_name: 'Green & Quiet Gardens' }, newRef());
    expect(named.id).not.toBe(job.id);
    expect((await dash(account, 'POST', `/api/ai/batches/${named.id}/cancel`)).status).toBe(200);
    const otherAddress = await started(account, { preset_id: preset.id, source: { rss_url: 'https://garden.example.com/feed.xml?' } }, newRef());
    expect(otherAddress.id).not.toBe(job.id);
  });

  it('the preset and the body are checked before the match: an unknown field is a 400 and an unknown preset a 404, not the job', async () => {
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    await started(account, csvBody(preset.id as string), newRef());
    const unknown = await start(account, { ...csvBody(preset.id as string), title: 'x' }, newRef());
    expect(unknown.status).toBe(400);
    expect((await errorOf(unknown)).details).toMatchObject({ unknown_fields: ['title'] });
    expect((await start(account, csvBody('aip_unknown'), newRef())).status).toBe(404);
  });

  it('C10: a reference answered same_covers stays tied to that job for 24 hours, with its own body: same_covers again after the job has ended, S2 for another body, a new job after the tie', async () => {
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    const body = csvBody(preset.id as string, 2);
    const job = await started(account, body, newRef());
    const ref = newRef();
    // The same covers sent with keys in another order: the same body for the tie.
    expect(await started(account, { source: body.source, preset_id: body.preset_id }, ref, 200)).toMatchObject({ id: job.id, replayed_by: 'same_covers' });
    const [tie] = await tieRows(account.user.id, ref);
    expect(tie!.bucket).toMatch(new RegExp(`^ai-bulk-tie:${account.user.id}:${ref}:${job.id}:[0-9a-f]{64}$`));
    expect(Math.abs(tie!.expires_at - (Date.now() + AI.requestRefKeepMs))).toBeLessThan(10_000);

    // The job ends (cancelled): the same covers would no longer find it, the tie still does.
    expect((await dash(account, 'POST', `/api/ai/batches/${job.id}/cancel`)).status).toBe(200);
    expect(await started(account, body, ref, 200)).toMatchObject({ id: job.id, replayed_by: 'same_covers', status: 'cancelled' });
    expect(await look(account, ref)).toMatchObject({ batches: [expect.objectContaining({ id: job.id, status: 'cancelled' })], matched: true });
    await expectRefUsed(await start(account, csvBody(preset.id as string, 3), ref));
    expect(await jobCount(account.user.id)).toBe(1);

    // After the tie: a new start with that reference makes the reference's own job.
    await run(env.DB, 'UPDATE tool_usage SET expires_at = ?2 WHERE bucket = ?1', tie!.bucket, Date.now() - 1);
    const own = await started(account, body, ref);
    expect(own.id).toBe(await refBatchId(account.user.id, ref));
    expect(await look(account, ref)).toMatchObject({ batches: [expect.objectContaining({ id: own.id })], matched: false });
  });

  it('GET /api/ai/batches?request_ref=: nothing for an unknown reference; the job with its counts and without items; the list as before without the parameter', async () => {
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    expect(await look(account, newRef())).toEqual({ batches: [], running: [], matched: false });
    const ref = newRef();
    const job = await started(account, csvBody(preset.id as string), ref);
    const found = await look(account, ref);
    expect(found.matched).toBe(false);
    expect(found.running).toEqual([]);
    expect(found.batches).toHaveLength(1);
    expect(found.batches[0]).toMatchObject({ id: job.id, status: 'queued', total: 3, counts: { queued: 3 } });
    expect(found.batches[0].items).toBeUndefined();
    const listed = (await (await dash(account, 'GET', '/api/ai/batches')).json()) as Json;
    expect(Object.keys(listed)).toEqual(['batches']);
  });
});

/* ------------------------------------------------------------------ */
/* C11: a job never claimed                                            */
/* ------------------------------------------------------------------ */

describe('a job never claimed (C11)', () => {
  const age = (id: string, ms: number) => run(env.DB, 'UPDATE ai_batches SET created_at = created_at - ?2 WHERE id = ?1', id, ms);

  it('a replay that finds a job no delivery claimed for more than 2 minutes sends its queued messages again, once per 2 minutes; each cover is made and charged once', async () => {
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    const ref = newRef();
    const body = csvBody(preset.id as string, 3);
    const job = await started(account, body, ref);
    const firstMessages = account.queue.sent.splice(0).map((sent) => ({ body: sent.body }));
    expect(firstMessages).toHaveLength(3);

    // Younger than AI.bulkUnclaimedResendMs: nothing is sent again.
    await started(account, body, ref, 200);
    expect(account.queue.sent).toEqual([]);
    await age(job.id as string, AI.bulkUnclaimedResendMs + 1000);
    await started(account, body, ref, 200);
    expect(account.queue.sent.map((sent) => sent.body)).toEqual([0, 1, 2].map((item) => ({ kind: 'ai-cover', batchId: job.id, item })));
    const items = await all<{ updated_at: number }>(env.DB, 'SELECT updated_at FROM ai_batch_items WHERE batch_id = ?1', job.id);
    for (const item of items) expect(Date.now() - item.updated_at).toBeLessThan(10_000);
    // Once per AI.bulkUnclaimedResendMs.
    const resent = account.queue.sent.splice(0).map((sent) => ({ body: sent.body }));
    await started(account, body, ref, 200);
    expect(account.queue.sent).toEqual([]);

    // The first messages arrive after all, with the ones sent again: each cover once.
    await consume(account, [...firstMessages, ...resent]);
    expect((await usageOf(account.user.id)).used).toBe(3);
    expect(mockAi.generateCalls).toBe(3);
    expect(((await (await dash(account, 'GET', `/api/ai/batches/${job.id}`)).json()) as Json)).toMatchObject({ status: 'done', credits_used: 3 });
  });

  it('the same covers send them again too; a job a delivery has claimed, or a young one, is never sent again', async () => {
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    const lost = await started(account, csvBody(preset.id as string, 2), newRef());
    account.queue.sent.splice(0);
    await age(lost.id as string, AI.bulkUnclaimedResendMs + 1000);
    await started(account, csvBody(preset.id as string, 2), newRef(), 200);
    expect(account.queue.sent.map((sent) => sent.body.item)).toEqual([0, 1]);
    account.queue.sent.splice(0);

    const claimed = await started(account, csvBody(preset.id as string, 4), newRef());
    const messages = account.queue.sent.splice(0).map((sent) => ({ body: sent.body }));
    await consume(account, messages.slice(0, 1));
    await age(claimed.id as string, AI.bulkUnclaimedResendMs + 1000);
    await started(account, csvBody(preset.id as string, 4), newRef(), 200);
    expect(account.queue.sent).toEqual([]);
  });
});

/* ------------------------------------------------------------------ */
/* Item 13: ENQUEUE_FAILED                                             */
/* ------------------------------------------------------------------ */

describe('a cover that could not be queued (item 13)', () => {
  it('its message says to send it again in a new job once this one has finished', async () => {
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    const failing = recordingQueue<AiBatchQueueMessage>({ failOnCall: 1 });
    const job = await started({ cookie: account.cookie, bindings: { ...account.bindings, BATCH_QUEUE: failing as unknown as Env['BATCH_QUEUE'] } }, csvBody(preset.id as string, 2), newRef());
    expect(job).toMatchObject({ status: 'failed', credits_used: 0 });
    expect(job.items.map((item: Json) => item.error)).toEqual([0, 1].map(() => ({ code: 'internal_error', message: 'This cover could not be queued. Nothing was charged for it; send it again in a new job once this one has finished.' })));
  });
});

/* ------------------------------------------------------------------ */
/* Choice 8: a logo recognised by its bytes                            */
/* ------------------------------------------------------------------ */

describe('logo uploads recognised by their bytes', () => {
  const day = (): number => Math.floor(Date.now() / DAY_MS);
  const uploadsCounted = async (userId: string): Promise<number> => (await first<{ count: number }>(env.DB, 'SELECT count FROM tool_usage WHERE bucket = ?1', `ai-uploads:${userId}:${day()}`))?.count ?? 0;

  it('the same bytes again answer the same upload, with nothing checked or counted; other bytes, another account or an expired upload make a new one', async () => {
    const account = await tool2Account('starter');
    const first = (await (await uploadPng(account)).json()) as Json;
    expect(mockAi.checkCalls).toBe(1);
    expect(await uploadsCounted(account.user.id)).toBe(1);
    const again = await uploadPng(account);
    expect(again.status).toBe(200);
    const { expires_at: firstExpiry, ...same } = first;
    const answered = (await again.json()) as Json;
    expect(answered).toMatchObject(same);
    expect(Date.parse(answered.expires_at)).toBeGreaterThanOrEqual(Date.parse(firstExpiry));
    expect(mockAi.checkCalls).toBe(1);
    expect(await uploadsCounted(account.user.id)).toBe(1);
    const row = await getRow(first.id as string);
    expect(JSON.parse(row.meta)).toMatchObject({ purpose: 'logo', sha256: expect.stringMatching(/^[0-9a-f]{64}$/) });

    expect(await logoId(account, 200)).not.toBe(first.id);
    const other = await tool2Account('starter');
    expect(await logoId(other)).not.toBe(first.id);
    await run(env.DB, 'UPDATE ai_assets SET expires_at = ?2 WHERE id = ?1', first.id, Date.now() - 1);
    expect(await logoId(account)).not.toBe(first.id);
    expect(mockAi.checkCalls).toBe(4);
  });

  it('an upload answered again is kept for AI.uploadTtlMs from now at least; one a preset keeps stays kept', async () => {
    const account = await tool2Account('starter');
    const id = await logoId(account);
    await run(env.DB, 'UPDATE ai_assets SET expires_at = ?2 WHERE id = ?1', id, Date.now() + 60_000);
    const refreshed = (await (await uploadPng(account)).json()) as Json;
    expect(refreshed.id).toBe(id);
    expect(Math.abs(Date.parse(refreshed.expires_at) - (Date.now() + AI.uploadTtlMs))).toBeLessThan(10_000);
    expect(Math.abs((await getRow(id)).expires_at! - (Date.now() + AI.uploadTtlMs))).toBeLessThan(10_000);

    await makePreset(account, { ...PRESET, logo_id: id });
    expect((await getRow(id)).expires_at).toBeNull();
    const kept = (await (await uploadPng(account)).json()) as Json;
    expect(kept).toMatchObject({ id, expires_at: null });
    expect((await getRow(id)).expires_at).toBeNull();
    expect(mockAi.checkCalls).toBe(1);
  });
});

const getRow = async (id: string) => (await first<{ meta: string; expires_at: number | null }>(env.DB, 'SELECT meta, expires_at FROM ai_assets WHERE id = ?1', id))!;
