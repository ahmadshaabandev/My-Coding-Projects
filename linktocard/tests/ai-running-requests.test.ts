// The live hold of the tool pages (docs/proposals/2026-12-live-hold.md, option C, and the owner's decisions of
// 2026-12-05: one running request PER TOOL, optional part 1 included): an account runs one paid request from a tool
// page (POST /api/ai/covers or /api/ai/qr with the session) per tool at a time. A request that meets a running one
// gets 409 conflict request_in_progress, which names the running request, before anything is checked, held, sent to
// the model or charged. Its run row (tool_usage `ai-run:{account}:{tool}:{ref}`, src/ai/runs.ts) is released by
// every ending; one left behind stops counting after AI.modelCreditHoldMs. GET /api/me (ai_running) and
// GET /api/ai/assets (running) list the running requests. /v1, bulk items and signed cover URLs are not affected.
// Section 8 of the proposal, tests 1 to 15, and the clock-jump case the owner named (decision 2).
import { SELF } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MockOutputChecker, mockAi } from '../src/ai/mock';
import { aiHoldRange, holdAiCredit } from '../src/ai/service';
import { buildAiCoverUrl } from '../src/ai/signed-cover';
import { AI } from '../src/config';
import { first, run } from '../src/db/client';
import { runCleanup } from '../src/lib/cleanup';
import { chargeRecordRange } from '../src/lib/quota';
import type { Env } from '../src/types';
import { addTopup, failingDb, lostAnswerDb, mockOutbound, postAccount, resetAi, type Outbound } from './ai-helpers';
import { consume, dash, items, makePreset, tool2Account, type Json } from './ai-bulk-helpers';
import {
  COVER_IN_PROGRESS,
  QR_IN_PROGRESS,
  assetCount,
  gate,
  holdRows,
  isAllowanceTake,
  isHoldBatch,
  isRunRelease,
  isTopupTake,
  newRef,
  openGates,
  runRows,
  sleep,
  until,
} from './ai-run-helpers';
import { ORIGIN, call, createSite, createUser, dashboard, errorOf, sessionCookieFor, siteSecret, usageOf } from './app-helpers';

let outbound: Outbound;
beforeEach(() => {
  resetAi();
  outbound = mockOutbound();
});
afterEach(() => {
  openGates();
  vi.restoreAllMocks();
});

const cover = (ref: string | null, title = 'A cover'): Json => ({ title, style: 'geometric', ...(ref ? { request_ref: ref } : {}) });
const qr = (ref: string | null, url = 'https://example.com/a'): Json => ({ url, style: 'geometric', ...(ref ? { request_ref: ref } : {}) });
const withDb = (db: D1Database, bindings: Env = env): Env => ({ ...bindings, DB: db });

/** A 409 request_in_progress naming `ref` of `tool`, with the approved message, Retry-After and the server's times. */
async function expectInProgress(response: Response, tool: 'cover' | 'qr', ref: string): Promise<Json> {
  expect(response.status).toBe(409);
  expect(response.headers.get('retry-after')).toBe(String(AI.busyRetryAfterSeconds));
  const error = await errorOf(response);
  expect(error.code).toBe('conflict');
  expect(error.message).toBe(tool === 'cover' ? COVER_IN_PROGRESS : QR_IN_PROGRESS);
  expect(error.details).toMatchObject({ reason: 'request_in_progress', tool, request_ref: ref, retry_after_seconds: AI.busyRetryAfterSeconds });
  const details = error.details as Json;
  expect(Date.parse(details.ends_at) - Date.parse(details.started_at)).toBe(AI.modelCreditHoldMs);
  expect(details.running_ms).toBeGreaterThanOrEqual(0);
  return details;
}

/* ------------------------------------------------------------------ */
/* The rule                                                            */
/* ------------------------------------------------------------------ */

describe('one running tool-page request per account and tool', () => {
  it('1. a second cover with another reference while the first runs: 409 naming the first, with no hold, model call or charge; the first is charged once, and the next cover runs', async () => {
    const user = await createUser('free');
    await addTopup(user.id, 5);
    const cookie = await sessionCookieFor(user.id);
    const refA = newRef();
    const gated = gate(isHoldBatch);
    const first = postAccount({ cookie }, 'covers', cover(refA, 'First'), withDb(gated.db));
    await gated.reached;
    const second = await postAccount({ cookie }, 'covers', cover(newRef(), 'Second'));
    const details = await expectInProgress(second, 'cover', refA);
    expect(details.running_ms).toBeLessThan(60_000);
    // The first request waits before its hold batch ran; the second took no hold and called no model.
    expect(await holdRows(user.id)).toEqual([]);
    expect(mockAi.generateCalls).toBe(0);
    expect((await usageOf(user.id)).topup_remaining).toBe(5);
    gated.release();
    expect((await first).status).toBe(200);
    expect(mockAi.generateCalls).toBe(1);
    expect((await usageOf(user.id)).topup_remaining).toBe(4);
    expect(await runRows(user.id)).toEqual([]);
    expect((await postAccount({ cookie }, 'covers', cover(newRef(), 'Third'))).status).toBe(200);
    expect((await usageOf(user.id)).topup_remaining).toBe(3);
  });

  it('2. QR codes the same; the refused request makes no resolver or Web Risk call, and its bad URL is not even checked', async () => {
    const user = await createUser('starter');
    const cookie = await sessionCookieFor(user.id);
    const refA = newRef();
    const gated = gate(isHoldBatch);
    const first = postAccount({ cookie }, 'qr', qr(refA, 'https://example.com/first'), withDb(gated.db));
    await gated.reached;
    const looked = { resolved: outbound.resolved.length, webRisk: outbound.webRisk.length };
    await expectInProgress(await postAccount({ cookie }, 'qr', qr(newRef(), 'not a link at all')), 'qr', refA);
    expect({ resolved: outbound.resolved.length, webRisk: outbound.webRisk.length }).toEqual(looked);
    expect(mockAi.generateCalls).toBe(0);
    gated.release();
    expect((await first).status).toBe(200);
    expect((await usageOf(user.id)).used).toBe(1);
    expect(await runRows(user.id)).toEqual([]);
  });

  for (const [running, other] of [
    ['covers', 'qr'],
    ['qr', 'covers'],
  ] as const) {
    it(`3. a running ${running === 'covers' ? 'cover' : 'QR code'} does not block a ${other === 'covers' ? 'cover' : 'QR code'}: both are made, two credits`, async () => {
      const user = await createUser('free');
      await addTopup(user.id, 2);
      const cookie = await sessionCookieFor(user.id);
      const gated = gate(isHoldBatch);
      const first = postAccount({ cookie }, running, running === 'covers' ? cover(newRef()) : qr(newRef()), withDb(gated.db));
      await gated.reached;
      expect((await postAccount({ cookie }, other, other === 'covers' ? cover(newRef()) : qr(newRef()))).status).toBe(200);
      gated.release();
      expect((await first).status).toBe(200);
      expect((await usageOf(user.id)).topup_remaining).toBe(0);
      expect(await runRows(user.id)).toEqual([]);
    });
  }

  it('4. two accounts are independent', async () => {
    const one = await createUser('pro');
    const two = await createUser('pro');
    const gated = gate(isHoldBatch);
    const first = postAccount({ cookie: await sessionCookieFor(one.id) }, 'covers', cover(newRef()), withDb(gated.db));
    await gated.reached;
    expect((await postAccount({ cookie: await sessionCookieFor(two.id) }, 'covers', cover(newRef()))).status).toBe(200);
    gated.release();
    expect((await first).status).toBe(200);
  });

  it('5. /v1/ai/covers, /v1/ai/qr, a bulk item and a signed cover view while a session cover runs: made and charged as before, with no run row', async () => {
    const account = await tool2Account('pro');
    const gated = gate(isHoldBatch);
    const refA = newRef();
    const first = postAccount({ cookie: account.cookie }, 'covers', cover(refA, 'Session'), withDb(gated.db, account.bindings));
    await gated.reached;
    expect((await postAccount({ key: account.key }, 'covers', { title: 'API cover', style: 'geometric' })).status).toBe(200);
    expect((await postAccount({ key: account.key }, 'qr', { url: 'https://example.com/api', style: 'geometric' })).status).toBe(200);
    expect((await runRows(account.user.id)).map((row) => row.bucket)).toEqual([`ai-run:${account.user.id}:cover:${refA}`]);

    const preset = await makePreset(account);
    const started = await dash(account, 'POST', '/api/ai/batches', { preset_id: preset.id, source: { items: items(1) } });
    expect(started.status).toBe(202);
    await consume(account);
    expect((await usageOf(account.user.id)).used).toBe(3);

    const site = await createSite(account.user.id);
    const url = await buildAiCoverUrl({ baseUrl: 'http://localhost', siteId: site.id, preset: preset.id as string, title: `Signed ${crypto.randomUUID()}`, secret: await siteSecret(site) });
    const view = await call(url.slice('http://localhost'.length), {}, account.bindings);
    expect(view.status).toBe(200);
    expect(view.headers.get('x-ltc-credits-used')).toBe('1');
    expect((await usageOf(account.user.id)).used).toBe(4);
    expect((await runRows(account.user.id)).map((row) => row.bucket)).toEqual([`ai-run:${account.user.id}:cover:${refA}`]);

    gated.release();
    expect((await first).status).toBe(200);
    expect((await usageOf(account.user.id)).used).toBe(5);
    expect(await runRows(account.user.id)).toEqual([]);
  });

  it('6. eight parallel session covers with eight references and credits for eight: one 200 and seven 409s naming the winner; one generation, one credit, nothing left behind', async () => {
    const user = await createUser('free');
    await addTopup(user.id, 8);
    const cookie = await sessionCookieFor(user.id);
    const refs = Array.from({ length: 8 }, () => newRef());
    // Every request uses the gated database: only the one that took the run row reaches its hold batch and waits there.
    const gated = gate(isHoldBatch);
    let settled = 0;
    const responses = refs.map((ref, i) =>
      postAccount({ cookie }, 'covers', cover(ref, `Parallel ${i}`), withDb(gated.db)).finally(() => {
        settled++;
      }),
    );
    await gated.reached;
    await until(() => settled === 7);
    gated.release();
    const answers = await Promise.all(responses);
    const winners = answers.map((response, i) => (response.status === 200 ? refs[i]! : null)).filter((ref) => ref !== null);
    expect(winners).toHaveLength(1);
    for (const response of answers.filter((r) => r.status !== 200)) await expectInProgress(response, 'cover', winners[0]!);
    expect(mockAi.generateCalls).toBe(1);
    expect((await usageOf(user.id)).topup_remaining).toBe(7);
    expect(await assetCount(user.id, 'cover')).toBe(1);
    expect(await runRows(user.id)).toEqual([]);
    expect(await holdRows(user.id)).toEqual([]);
  });

  it('7. the same reference sent to /api/ai/qr while it runs as a cover: 409 naming the cover, with no model call and no URL check', async () => {
    const user = await createUser('pro');
    const cookie = await sessionCookieFor(user.id);
    const ref = newRef();
    const gated = gate(isHoldBatch);
    const first = postAccount({ cookie }, 'covers', cover(ref), withDb(gated.db));
    await gated.reached;
    await expectInProgress(await postAccount({ cookie }, 'qr', qr(ref)), 'cover', ref);
    expect(outbound.resolved).toEqual([]);
    expect(outbound.webRisk).toEqual([]);
    expect(mockAi.generateCalls).toBe(0);
    gated.release();
    expect((await first).status).toBe(200);
    expect((await usageOf(user.id)).used).toBe(1);
  });

  it('the clock-jump case (owner, 2026-12-05): the page\'s window ended early and its second tap, with a new reference, is refused while the first request runs; nothing is charged for it', async () => {
    // A device clock set forward by minutes ends the page's lookup window early and offers the paid button while the
    // first request still runs. The server keeps its own clock: the second tap's POST meets the first one's run row.
    const user = await createUser('free');
    await addTopup(user.id, 5);
    const cookie = await sessionCookieFor(user.id);
    const firstRef = newRef();
    // The first request is past its model call, waiting at its take batch.
    const gated = gate(isTopupTake);
    const firstTap = postAccount({ cookie }, 'covers', cover(firstRef, 'Clock jump'), withDb(gated.db));
    await gated.reached;
    expect(mockAi.generateCalls).toBe(1);
    const secondTap = await postAccount({ cookie }, 'covers', cover(newRef(), 'Clock jump'));
    await expectInProgress(secondTap, 'cover', firstRef);
    expect(mockAi.generateCalls).toBe(1);
    // A resend of the first tap's own request meanwhile: the same answer, naming its own reference.
    await expectInProgress(await postAccount({ cookie }, 'covers', cover(firstRef, 'Clock jump')), 'cover', firstRef);
    gated.release();
    const made = (await (await firstTap).json()) as Json;
    expect((await usageOf(user.id)).topup_remaining).toBe(4);
    // After the first request ended, its resend gets its cover back, and nothing more is charged.
    const resent = await postAccount({ cookie }, 'covers', cover(firstRef, 'Clock jump'));
    expect(resent.status).toBe(200);
    expect(((await resent.json()) as Json).id).toBe(made.id);
    expect(mockAi.generateCalls).toBe(1);
    expect((await usageOf(user.id)).topup_remaining).toBe(4);
    expect(await assetCount(user.id, 'cover')).toBe(1);
  });
});

/* ------------------------------------------------------------------ */
/* Every ending releases the row                                       */
/* ------------------------------------------------------------------ */

describe('8. every ending of a tool-page request releases its run row', () => {
  /** After the ending: no run row, and the next request of that tool is made. */
  async function nextIsMade(userId: string, cookie: string, path: 'covers' | 'qr'): Promise<void> {
    expect(await runRows(userId)).toEqual([]);
    expect((await postAccount({ cookie }, path, path === 'covers' ? cover(newRef(), 'Next') : qr(newRef(), 'https://example.com/next'))).status).toBe(200);
    expect(await runRows(userId)).toEqual([]);
  }

  it('success', async () => {
    const user = await createUser('pro');
    const cookie = await sessionCookieFor(user.id);
    expect((await postAccount({ cookie }, 'covers', cover(newRef()))).status).toBe(200);
    await nextIsMade(user.id, cookie, 'covers');
  });

  it('402 (no credits), then a top-up', async () => {
    const user = await createUser('free');
    const cookie = await sessionCookieFor(user.id);
    expect((await postAccount({ cookie }, 'covers', cover(newRef()))).status).toBe(402);
    expect(await runRows(user.id)).toEqual([]);
    await addTopup(user.id, 1);
    await nextIsMade(user.id, cookie, 'covers');
  });

  for (const [name, arrange, code] of [
    ['content_flagged', () => mockAi.failNextGenerate.push('flagged'), 'content_flagged'],
    ['unclean_output', () => mockAi.nextCheckAnswers.push({ brand_logo: true }, { nudity: true }), 'unclean_output'],
  ] as const) {
    it(`422 ${name}`, async () => {
      const user = await createUser('pro');
      const cookie = await sessionCookieFor(user.id);
      arrange();
      const refused = await postAccount({ cookie }, 'covers', cover(newRef()));
      expect(refused.status).toBe(422);
      expect((await errorOf(refused)).code).toBe(code);
      await nextIsMade(user.id, cookie, 'covers');
    });
  }

  it('400 for a bad body', async () => {
    const user = await createUser('pro');
    const cookie = await sessionCookieFor(user.id);
    expect((await postAccount({ cookie }, 'covers', { style: 'geometric', request_ref: newRef() })).status).toBe(400);
    expect((await postAccount({ cookie }, 'qr', { url: 'https://example.com/x', style: 'geometric', bogus: 1, request_ref: newRef() })).status).toBe(400);
    await nextIsMade(user.id, cookie, 'covers');
    await nextIsMade(user.id, cookie, 'qr');
  });

  it('503 credits_held', async () => {
    const user = await createUser('free');
    await addTopup(user.id, 1);
    const cookie = await sessionCookieFor(user.id);
    const other = await holdAiCredit(env, user, Date.now(), { callsModel: true });
    const held = await postAccount({ cookie }, 'covers', cover(newRef()));
    expect(held.status).toBe(503);
    expect((await errorOf(held)).details?.reason).toBe('credits_held');
    await other.release();
    await nextIsMade(user.id, cookie, 'covers');
  });

  it('422 url_refused (QR)', async () => {
    const user = await createUser('pro');
    const cookie = await sessionCookieFor(user.id);
    outbound.blocked.add('blocked.example');
    const refused = await postAccount({ cookie }, 'qr', qr(newRef(), 'https://blocked.example/'));
    expect(refused.status).toBe(422);
    expect((await errorOf(refused)).code).toBe('url_refused');
    await nextIsMade(user.id, cookie, 'qr');
  });

  it('500 for a failing take batch: nothing charged', async () => {
    const user = await createUser('starter');
    const cookie = await sessionCookieFor(user.id);
    const failed = await postAccount({ cookie }, 'covers', cover(newRef()), withDb(failingDb(env.DB, isAllowanceTake)));
    expect(failed.status).toBe(500);
    expect((await usageOf(user.id)).used).toBe(0);
    await nextIsMade(user.id, cookie, 'covers');
  });

  it('500 for a take batch whose answer was lost: the image is charged, once', async () => {
    const user = await createUser('starter');
    const cookie = await sessionCookieFor(user.id);
    const lost = await postAccount({ cookie }, 'qr', qr(newRef()), withDb(lostAnswerDb(env.DB, isAllowanceTake)));
    expect(lost.status).toBe(500);
    expect((await usageOf(user.id)).used).toBe(1);
    expect((await first<{ n: number }>(env.DB, "SELECT COUNT(*) AS n FROM ai_assets WHERE owner_id = ?1 AND kind = 'qr' AND charged_to IS NOT NULL", user.id))!.n).toBe(1);
    await nextIsMade(user.id, cookie, 'qr');
  });

  it('a client that goes away after the model call: the cover is stored and charged, and the row released', async () => {
    const user = await createUser('free');
    await addTopup(user.id, 2);
    const cookie = await sessionCookieFor(user.id);
    let reached = false;
    let released = false;
    const original = MockOutputChecker.prototype.inspect;
    vi.spyOn(MockOutputChecker.prototype, 'inspect').mockImplementation(async function (this: MockOutputChecker, image, signal) {
      reached = true;
      while (!released) await sleep(20);
      return original.call(this, image, signal);
    });
    const controller = new AbortController();
    const answered = SELF.fetch('http://localhost/api/ai/covers', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie, origin: ORIGIN },
      body: JSON.stringify(cover(newRef(), 'Gone')),
      signal: controller.signal,
    }).then(
      () => 'answered',
      () => 'aborted',
    );
    await until(() => reached);
    expect((await runRows(user.id)).length).toBe(1);
    controller.abort();
    expect(await answered).toBe('aborted');
    released = true;
    await until(async () => (await runRows(user.id)).length === 0);
    await until(async () => (await usageOf(user.id)).topup_remaining === 1);
    vi.mocked(MockOutputChecker.prototype.inspect).mockRestore();
    await nextIsMade(user.id, cookie, 'covers');
    expect((await usageOf(user.id)).topup_remaining).toBe(0);
  });
});

/* ------------------------------------------------------------------ */
/* Rows left behind                                                    */
/* ------------------------------------------------------------------ */

describe('run rows left behind (a Worker killed mid-request, a failed release)', () => {
  it('9. a live row started 4 minutes ago: 409 naming it, running for about 240 s; an expired row of another reference is ignored, one of the same reference is taken over', async () => {
    const user = await createUser('pro');
    const cookie = await sessionCookieFor(user.id);
    const stuck = newRef();
    const startedAt = Date.now() - 240_000;
    await run(env.DB, 'INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, 7, ?2)', `ai-run:${user.id}:cover:${stuck}`, startedAt + AI.modelCreditHoldMs);
    const details = await expectInProgress(await postAccount({ cookie }, 'covers', cover(newRef())), 'cover', stuck);
    expect(details.started_at).toBe(new Date(startedAt).toISOString());
    expect(details.running_ms).toBeGreaterThanOrEqual(240_000);
    expect(details.running_ms).toBeLessThan(250_000);
    expect(mockAi.generateCalls).toBe(0);

    await run(env.DB, 'UPDATE tool_usage SET expires_at = ?2 WHERE bucket = ?1', `ai-run:${user.id}:cover:${stuck}`, Date.now() - 1);
    expect((await postAccount({ cookie }, 'covers', cover(newRef()))).status).toBe(200);
    // The same reference as the expired row: its bucket is taken over, then released.
    expect((await postAccount({ cookie }, 'covers', cover(stuck))).status).toBe(200);
    expect(await runRows(user.id)).toEqual([]);
    expect((await usageOf(user.id)).used).toBe(2);
  });

  it('10. the release fails: the next request gets 409 until the row expires, then it is made', async () => {
    const user = await createUser('pro');
    const cookie = await sessionCookieFor(user.id);
    const ref = newRef();
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect((await postAccount({ cookie }, 'covers', cover(ref), withDb(failingDb(env.DB, isRunRelease)))).status).toBe(200);
    expect(errors.mock.calls.some((call) => String(call[0]).includes('run row was not released'))).toBe(true);
    await expectInProgress(await postAccount({ cookie }, 'covers', cover(newRef())), 'cover', ref);
    // A QR code is not blocked by it.
    expect((await postAccount({ cookie }, 'qr', qr(newRef()))).status).toBe(200);
    await run(env.DB, 'UPDATE tool_usage SET expires_at = ?2 WHERE bucket = ?1', `ai-run:${user.id}:cover:${ref}`, Date.now() - 1);
    expect((await postAccount({ cookie }, 'covers', cover(newRef()))).status).toBe(200);
    // The daily cleanup deletes the expired row.
    await runCleanup(env, Date.now());
    expect(await runRows(user.id)).toEqual([]);
  });

  it('a row that expires while a request waits for it: refused before, made after', async () => {
    const user = await createUser('pro');
    const cookie = await sessionCookieFor(user.id);
    const stuck = newRef();
    await run(env.DB, 'INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, 3, ?2)', `ai-run:${user.id}:qr:${stuck}`, Date.now() + 1500);
    await expectInProgress(await postAccount({ cookie }, 'qr', qr(newRef())), 'qr', stuck);
    await sleep(1700);
    expect((await postAccount({ cookie }, 'qr', qr(newRef()))).status).toBe(200);
  });
});

/* ------------------------------------------------------------------ */
/* References and listing                                              */
/* ------------------------------------------------------------------ */

describe('references, GET /api/me ai_running and GET /api/ai/assets running', () => {
  it('11. a session request without request_ref: the row and the image carry one server-made reference, a parallel request\'s 409 names it, and the listing shows it', async () => {
    const user = await createUser('pro');
    const cookie = await sessionCookieFor(user.id);
    const gated = gate(isHoldBatch);
    const first = postAccount({ cookie }, 'covers', cover(null, 'No reference'), withDb(gated.db));
    await gated.reached;
    const rows = await runRows(user.id);
    expect(rows).toHaveLength(1);
    const made = /^ai-run:[^:]+:cover:([0-9a-f]{32})$/.exec(rows[0]!.bucket)?.[1];
    expect(made).toMatch(/^[0-9a-f]{32}$/);
    await expectInProgress(await postAccount({ cookie }, 'covers', cover(null, 'Also none')), 'cover', made!);
    gated.release();
    const body = (await (await first).json()) as Json;
    const meta = await first_meta(body.id as string);
    expect(meta.request_ref).toBe(made);
    const listed = (await (await dashboard(cookie, 'GET', '/api/ai/assets')).json()) as Json;
    expect(listed.assets.find((asset: Json) => asset.id === body.id).request_ref).toBe(made);
  });

  it('12. GET /api/me lists the live row; [] with none; never an expired row or another account\'s; left out while AI is off and when the read fails', async () => {
    const user = await createUser('pro');
    const cookie = await sessionCookieFor(user.id);
    const me = async (bindings: Env = env): Promise<Json> => {
      const response = await dashboard(cookie, 'GET', '/api/me', undefined, bindings);
      expect(response.status).toBe(200);
      return (await response.json()) as Json;
    };
    expect((await me()).ai_running).toEqual([]);

    const ref = newRef();
    const gated = gate(isHoldBatch);
    const before = Date.now();
    const first = postAccount({ cookie }, 'qr', qr(ref), withDb(gated.db));
    await gated.reached;
    // Rows that must not be listed: an expired one of this account, a live one of another account, one of another shape.
    const other = await createUser('pro');
    await run(env.DB, 'INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, 1, ?2)', `ai-run:${user.id}:cover:${newRef()}`, Date.now() - 1);
    await run(env.DB, 'INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, 1, ?2)', `ai-run:${other.id}:cover:${newRef()}`, Date.now() + 60_000);
    await run(env.DB, 'INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, 1, ?2)', `ai-run:${user.id}:bogus:${newRef()}`, Date.now() + 60_000);
    const listed = (await me()).ai_running as Json[];
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ tool: 'qr', request_ref: ref });
    expect(Object.keys(listed[0]!).sort()).toEqual(['ends_at', 'request_ref', 'running_ms', 'started_at', 'tool']);
    expect(Date.parse(listed[0]!.started_at)).toBeGreaterThanOrEqual(before);
    expect(Date.parse(listed[0]!.ends_at) - Date.parse(listed[0]!.started_at)).toBe(AI.modelCreditHoldMs);
    expect(listed[0]!.running_ms).toBeGreaterThanOrEqual(0);

    // GET /api/ai/assets lists it too (optional part 1), read with the images.
    const assets = (await (await dashboard(cookie, 'GET', '/api/ai/assets')).json()) as Json;
    expect(assets.running).toEqual([expect.objectContaining({ tool: 'qr', request_ref: ref })]);

    const isRunRead = (sql: string, values: unknown[]): boolean => sql.startsWith('SELECT') && String(values[0]).startsWith('ai-run:');
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const failed = await me(withDb(failingDb(env.DB, isRunRead)));
    expect(failed).not.toHaveProperty('ai_running');
    expect(failed.user.id).toBe(user.id);
    expect(errors).toHaveBeenCalled();
    errors.mockRestore();

    const off = await me({ ...env, AI_ENABLED: 'false' });
    expect(off).not.toHaveProperty('ai_running');
    expect(off.ai_read_only).toBe(false);

    gated.release();
    expect((await first).status).toBe(200);
    expect((await me()).ai_running).toEqual([]);
    const after = (await (await dashboard(cookie, 'GET', '/api/ai/assets')).json()) as Json;
    expect(after.running).toEqual([]);
    expect(after.assets.some((asset: Json) => asset.request_ref === ref && asset.kind === 'qr')).toBe(true);
  });

  it('GET /api/ai/assets reads the running requests and the images in one batch', async () => {
    const user = await createUser('pro');
    const cookie = await sessionCookieFor(user.id);
    // Every statement is tagged with its SQL and the first bound value, and every batch is recorded.
    const tags = new WeakMap<object, string>();
    const batches: string[][] = [];
    const own = <T extends object>(target: T, prop: string | symbol): unknown => {
      const value = Reflect.get(target, prop, target) as unknown;
      return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
    };
    const spy = new Proxy(env.DB, {
      get(target, prop) {
        if (prop === 'prepare') {
          return (sql: string) =>
            new Proxy(target.prepare(sql), {
              get(statement, name) {
                if (name !== 'bind') return own(statement, name);
                return (...values: unknown[]) => {
                  const bound = statement.bind(...values);
                  tags.set(bound, `${String(values[0])} ${sql}`);
                  return bound;
                };
              },
            });
        }
        if (prop === 'batch') {
          return (statements: D1PreparedStatement[]) => {
            batches.push(statements.map((statement) => tags.get(statement) ?? ''));
            return target.batch(statements);
          };
        }
        return own(target, prop);
      },
    });
    const response = await dashboard(cookie, 'GET', '/api/ai/assets', undefined, withDb(spy));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ assets: [], running: [] });
    const both = batches.filter((statements) => statements.some((tag) => tag.startsWith('ai-run:')));
    expect(both).toHaveLength(1);
    expect(both[0]).toHaveLength(2);
    expect(both[0]![0]).toMatch(/^ai-run:/);
    expect(both[0]![1]).toContain('FROM ai_assets');
  });
});

/* ------------------------------------------------------------------ */
/* Nothing else moves                                                  */
/* ------------------------------------------------------------------ */

describe('nothing else moves', () => {
  it('13. a run row never counts as a credit hold, and lies outside the hold and charge-record ranges', async () => {
    const user = await createUser('free');
    await addTopup(user.id, 1);
    const cookie = await sessionCookieFor(user.id);
    // A live run row of the other tool (a QR code request running) while the only credit is free.
    await run(env.DB, 'INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, 99, ?2)', `ai-run:${user.id}:qr:${newRef()}`, Date.now() + 60_000);
    expect((await postAccount({ cookie }, 'covers', cover(newRef()))).status).toBe(200);
    expect((await usageOf(user.id)).topup_remaining).toBe(0);
    const bucket = `ai-run:${user.id}:cover:${newRef()}`;
    for (const range of [aiHoldRange(user.id), chargeRecordRange(user.id)]) expect(bucket > range.from && bucket < range.to).toBe(false);
  });

  it('14. AI switched off: 503 not_configured before any run row is written', async () => {
    const user = await createUser('pro');
    const cookie = await sessionCookieFor(user.id);
    for (const path of ['covers', 'qr'] as const) {
      const response = await postAccount({ cookie }, path, path === 'covers' ? cover(newRef()) : qr(newRef()), { ...env, AI_ENABLED: 'false' });
      expect(response.status).toBe(503);
      expect((await errorOf(response)).code).toBe('not_configured');
    }
    expect(await runRows(user.id)).toEqual([]);
  });

  it('15. the row lasts AI.modelCreditHoldMs, which is at least AI.modelRequestMs', async () => {
    expect(AI.modelCreditHoldMs).toBeGreaterThanOrEqual(AI.modelRequestMs);
    const user = await createUser('pro');
    const cookie = await sessionCookieFor(user.id);
    const gated = gate(isHoldBatch);
    const before = Date.now();
    const first = postAccount({ cookie }, 'covers', cover(newRef()), withDb(gated.db));
    await gated.reached;
    const [row] = await runRows(user.id);
    expect(row!.expires_at - AI.modelCreditHoldMs).toBeGreaterThanOrEqual(before);
    expect(row!.expires_at - AI.modelCreditHoldMs).toBeLessThanOrEqual(Date.now());
    gated.release();
    expect((await first).status).toBe(200);
  });
});

async function first_meta(id: string): Promise<Json> {
  const row = await first<{ meta: string }>(env.DB, 'SELECT meta FROM ai_assets WHERE id = ?1', id);
  return JSON.parse(row!.meta) as Json;
}
