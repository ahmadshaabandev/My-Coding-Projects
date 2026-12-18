// One image per request reference on the tool pages' paid routes (docs/proposals/2026-12-request-ref.md, with the
// owner's decisions of 2026-12-05: no migration, a 24-hour window AI.requestRefKeepMs, combined with the live hold of
// 2026-12-live-hold.md): a request_ref pays for one image at most, cover or QR code. A repeat of a request that made
// its image gets that image back (200, "replayed": true) with nothing charged, made or checked; a repeat while it
// runs gets 409 request_in_progress; a reference that paid for an image of the other tool, or for two, gets 409
// request_ref_used; a request that ended without a paid image leaves its reference free. Section 5, tests 1 to 22
// (test 6 as the live hold has it: different references at once are one per tool, one after another all made).
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockAi } from '../src/ai/mock';
import { holdAiCredit } from '../src/ai/service';
import { AI, DAY_MS } from '../src/config';
import { all, first, run } from '../src/db/client';
import { toHex } from '../src/lib/crypto';
import type { Env } from '../src/types';
import { addTopup, failingDb, lostAnswerDb, mockOutbound, postAccount, resetAi, type Outbound } from './ai-helpers';
import { type Json } from './ai-bulk-helpers';
import {
  COVER_IN_PROGRESS,
  REF_USED,
  assetCount,
  gate,
  holdRows,
  isAllowanceTake,
  isRunClaim,
  isRunRelease,
  newRef,
  openGates,
  runRows,
} from './ai-run-helpers';
import { apiKeyFor, createUser, dashboard, errorOf, sessionCookieFor, setUsed, usageOf, userRow } from './app-helpers';

let outbound: Outbound;
beforeEach(() => {
  resetAi();
  outbound = mockOutbound();
});
afterEach(() => {
  openGates();
  vi.restoreAllMocks();
});

const withDb = (db: D1Database, bindings: Env = env): Env => ({ ...bindings, DB: db });
const coverBody = (ref?: string, extra: Json = {}): Json => ({ title: 'Ten ways to plan a garden', style: 'geometric', ...extra, ...(ref ? { request_ref: ref } : {}) });
const qrBody = (ref?: string, extra: Json = {}): Json => ({ url: 'https://example.com/garden', style: 'geometric', ...extra, ...(ref ? { request_ref: ref } : {}) });

async function account(plan: 'free' | 'starter' | 'pro', topup = 0): Promise<{ id: string; cookie: string }> {
  const user = await createUser(plan);
  if (topup > 0) await addTopup(user.id, topup);
  return { id: user.id, cookie: await sessionCookieFor(user.id) };
}

async function expectRefUsed(response: Response): Promise<void> {
  expect(response.status).toBe(409);
  const error = await errorOf(response);
  expect(error.code).toBe('conflict');
  expect(error.message).toBe(REF_USED);
  expect(error.details).toEqual({ reason: 'request_ref_used' });
}

/** A paid image inserted directly, as one made before this change could be (meta.request_ref, charged). */
async function insertPaid(userId: string, kind: 'cover' | 'qr', ref: string, createdAt = Date.now()): Promise<string> {
  const id = toHex(crypto.getRandomValues(new Uint8Array(32)));
  await run(
    env.DB,
    `INSERT INTO ai_assets (id, owner_id, kind, r2_key, mime, width, height, bytes, parent_id, meta, credits_used, charged_to, created_at, expires_at)
     VALUES (?1, ?2, ?3, ?4, 'image/png', 1200, 630, 10, NULL, ?5, 1, 'topup', ?6, NULL)`,
    id,
    userId,
    kind,
    `ai/u/${userId}/${id}.png`,
    JSON.stringify({ tool: kind, request_ref: ref }),
    createdAt,
  );
  return id;
}

/* ------------------------------------------------------------------ */
/* Repeats                                                             */
/* ------------------------------------------------------------------ */

describe('a repeat of a request that made its image gets that image back, and nothing more is charged', () => {
  it('1. cover: the same body and reference twice', async () => {
    const user = await account('free', 3);
    const ref = newRef();
    const firstAnswer = await postAccount({ cookie: user.cookie }, 'covers', coverBody(ref));
    expect(firstAnswer.status).toBe(200);
    const made = (await firstAnswer.json()) as Json;
    expect(made).not.toHaveProperty('replayed');
    const again = await postAccount({ cookie: user.cookie }, 'covers', coverBody(ref));
    expect(again.status).toBe(200);
    const replay = (await again.json()) as Json;
    expect(replay).toMatchObject({
      replayed: true,
      id: made.id,
      url: made.url,
      width: made.width,
      height: made.height,
      size: 'cover',
      background_id: made.background_id,
      credits_used: 1,
      created_at: made.created_at,
    });
    // Nothing of the request's own text: the meta tags are the page's to build.
    expect(replay).not.toHaveProperty('meta_tags');
    expect(replay.usage.topup_remaining).toBe(2);
    expect(mockAi.generateCalls).toBe(1);
    expect(mockAi.checkCalls).toBe(1);
    expect(await assetCount(user.id, 'cover')).toBe(1);
    expect((await usageOf(user.id)).topup_remaining).toBe(2);
    expect(await runRows(user.id)).toEqual([]);
    expect(await holdRows(user.id)).toEqual([]);
    // The replayed image is served.
    expect((await dashboard(null, 'GET', new URL(replay.url as string).pathname)).status).toBe(200);
  });

  it('2. QR code: the same SVG, one qr and one qr_svg row, and the URL checks ran once', async () => {
    const user = await account('pro');
    const ref = newRef();
    const made = (await (await postAccount({ cookie: user.cookie }, 'qr', qrBody(ref))).json()) as Json;
    const checks = { resolved: outbound.resolved.length, webRisk: outbound.webRisk.length };
    expect(checks.resolved).toBeGreaterThan(0);
    const again = await postAccount({ cookie: user.cookie }, 'qr', qrBody(ref));
    expect(again.status).toBe(200);
    const replay = (await again.json()) as Json;
    expect(replay).toMatchObject({
      replayed: true,
      id: made.id,
      png_url: made.png_url,
      svg_url: made.svg_url,
      width: made.width,
      height: made.height,
      verified: true,
      attempt: made.attempt,
      background_id: made.background_id,
      credits_used: 1,
      created_at: made.created_at,
    });
    expect(replay).not.toHaveProperty('encoded_url');
    expect({ resolved: outbound.resolved.length, webRisk: outbound.webRisk.length }).toEqual(checks);
    expect(await assetCount(user.id, 'qr')).toBe(1);
    expect(await assetCount(user.id, 'qr_svg')).toBe(1);
    expect((await usageOf(user.id)).used).toBe(1);
    expect(mockAi.generateCalls).toBe(1);
  });

  it('3. a reused background (no model call), and a Starter account whose allowance stays at 1 used', async () => {
    const user = await account('starter');
    const background = (await (await postAccount({ cookie: user.cookie }, 'covers', coverBody(newRef()))).json()) as Json;
    const ref = newRef();
    const body = coverBody(ref, { background_id: background.background_id });
    delete body.style;
    expect((await postAccount({ cookie: user.cookie }, 'covers', body)).status).toBe(200);
    expect(mockAi.generateCalls).toBe(1);
    expect((await usageOf(user.id)).used).toBe(2);
    const replay = (await (await postAccount({ cookie: user.cookie }, 'covers', body)).json()) as Json;
    expect(replay.replayed).toBe(true);
    expect(replay.usage.used).toBe(2);
    expect((await usageOf(user.id)).used).toBe(2);
    expect(mockAi.generateCalls).toBe(1);
  });
});

/* ------------------------------------------------------------------ */
/* In progress and concurrency                                         */
/* ------------------------------------------------------------------ */

describe('in progress and concurrency', () => {
  it('4. a second POST while the first is past its model call: 409 request_in_progress with no hold, model call or charge; a third after the first ended gets the image', async () => {
    const user = await account('starter');
    const ref = newRef();
    const gated = gate(isAllowanceTake);
    const firstPost = postAccount({ cookie: user.cookie }, 'covers', coverBody(ref), withDb(gated.db));
    await gated.reached;
    expect(mockAi.generateCalls).toBe(1);
    expect(await holdRows(user.id)).toHaveLength(1);
    const second = await postAccount({ cookie: user.cookie }, 'covers', coverBody(ref));
    expect(second.status).toBe(409);
    expect(second.headers.get('retry-after')).toBe('10');
    const error = await errorOf(second);
    expect(error.message).toBe(COVER_IN_PROGRESS);
    expect(error.details).toMatchObject({ reason: 'request_in_progress', tool: 'cover', request_ref: ref, retry_after_seconds: 10 });
    expect(await holdRows(user.id)).toHaveLength(1);
    expect(mockAi.generateCalls).toBe(1);
    expect((await usageOf(user.id)).used).toBe(0);
    gated.release();
    const made = (await (await firstPost).json()) as Json;
    const third = (await (await postAccount({ cookie: user.cookie }, 'covers', coverBody(ref))).json()) as Json;
    expect(third).toMatchObject({ replayed: true, id: made.id });
    expect((await usageOf(user.id)).used).toBe(1);
  });

  it('5. eight parallel POSTs with the same reference and credits for eight: one fresh 200, the rest 409 or replayed; one generation, one credit, one image, nothing left', async () => {
    const user = await account('free', 8);
    const ref = newRef();
    const responses = await Promise.all(Array.from({ length: 8 }, () => postAccount({ cookie: user.cookie }, 'covers', coverBody(ref))));
    const bodies = await Promise.all(responses.map(async (response) => ({ status: response.status, body: (await response.json()) as Json })));
    const fresh = bodies.filter(({ status, body }) => status === 200 && body.replayed !== true);
    expect(fresh).toHaveLength(1);
    for (const { status, body } of bodies.filter((answer) => answer !== fresh[0])) {
      if (status === 200) expect(body).toMatchObject({ replayed: true, id: fresh[0]!.body.id });
      else expect([status, body.error.details.reason, body.error.details.request_ref]).toEqual([409, 'request_in_progress', ref]);
    }
    expect(mockAi.generateCalls).toBe(1);
    expect((await usageOf(user.id)).topup_remaining).toBe(7);
    expect(await assetCount(user.id, 'cover')).toBe(1);
    expect(await runRows(user.id)).toEqual([]);
    expect(await holdRows(user.id)).toEqual([]);
  });

  it('6. different references are not one: one after another, each makes its image (a cover and a QR code may also run at once)', async () => {
    const user = await account('pro');
    for (let i = 0; i < 4; i++) expect((await postAccount({ cookie: user.cookie }, 'covers', coverBody(newRef(), { title: `Post ${i}` }))).status).toBe(200);
    const [a, b] = await Promise.all([postAccount({ cookie: user.cookie }, 'covers', coverBody(newRef())), postAccount({ cookie: user.cookie }, 'qr', qrBody(newRef()))]);
    expect([a!.status, b!.status]).toEqual([200, 200]);
    expect((await usageOf(user.id)).used).toBe(6);
    expect(mockAi.generateCalls).toBe(6);
  });

  it('7. a request that ended between the look and the claim: the look under the claim answers its image, with no model call', async () => {
    const user = await account('starter');
    const ref = newRef();
    const firstGate = gate(isAllowanceTake);
    const firstPost = postAccount({ cookie: user.cookie }, 'covers', coverBody(ref), withDb(firstGate.db));
    await firstGate.reached;
    // The second request has looked (nothing paid yet) and waits at its claim.
    const claimGate = gate(isRunClaim);
    const secondPost = postAccount({ cookie: user.cookie }, 'covers', coverBody(ref), withDb(claimGate.db));
    await claimGate.reached;
    firstGate.release();
    const made = (await (await firstPost).json()) as Json;
    expect(await runRows(user.id)).toEqual([]);
    claimGate.release();
    const second = await secondPost;
    expect(second.status).toBe(200);
    expect((await second.json()) as Json).toMatchObject({ replayed: true, id: made.id });
    expect(mockAi.generateCalls).toBe(1);
    expect((await usageOf(user.id)).used).toBe(1);
    expect(await runRows(user.id)).toEqual([]);
  });
});

/* ------------------------------------------------------------------ */
/* A request that made nothing frees its reference                     */
/* ------------------------------------------------------------------ */

describe('a request that ended without a paid image leaves its reference free', () => {
  it('8. content_flagged: nothing charged, nothing left; the same reference then makes the image and charges once', async () => {
    const user = await account('free', 2);
    const ref = newRef();
    mockAi.failNextGenerate.push('flagged');
    expect((await postAccount({ cookie: user.cookie }, 'covers', coverBody(ref))).status).toBe(422);
    expect((await usageOf(user.id)).topup_remaining).toBe(2);
    expect(await runRows(user.id)).toEqual([]);
    const made = await postAccount({ cookie: user.cookie }, 'covers', coverBody(ref));
    expect(made.status).toBe(200);
    expect((await made.json()) as Json).not.toHaveProperty('replayed');
    expect((await usageOf(user.id)).topup_remaining).toBe(1);
  });

  it('9. 402: after a top-up, the same reference makes the image and charges once', async () => {
    const user = await account('free');
    const ref = newRef();
    expect((await postAccount({ cookie: user.cookie }, 'qr', qrBody(ref))).status).toBe(402);
    await addTopup(user.id, 1);
    const made = await postAccount({ cookie: user.cookie }, 'qr', qrBody(ref));
    expect(made.status).toBe(200);
    expect((await made.json()) as Json).not.toHaveProperty('replayed');
    expect((await usageOf(user.id)).topup_remaining).toBe(0);
  });

  it('10. a 400 for a bad body that carries a reference: the reference stays free', async () => {
    const user = await account('pro');
    const ref = newRef();
    expect((await postAccount({ cookie: user.cookie }, 'covers', { style: 'geometric', request_ref: ref })).status).toBe(400);
    const made = await postAccount({ cookie: user.cookie }, 'covers', coverBody(ref));
    expect(made.status).toBe(200);
    expect((await made.json()) as Json).not.toHaveProperty('replayed');
  });
});

/* ------------------------------------------------------------------ */
/* Stopped requests and D1 errors                                      */
/* ------------------------------------------------------------------ */

describe('stopped requests and D1 errors', () => {
  it('11. a live run row left by a stopped request with the reference: 409 until it expires, then the request takes it over and makes the image once', async () => {
    const user = await account('pro');
    const ref = newRef();
    await run(env.DB, 'INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, 5, ?2)', `ai-run:${user.id}:cover:${ref}`, Date.now() + 1500);
    const refused = await postAccount({ cookie: user.cookie }, 'covers', coverBody(ref));
    expect(refused.status).toBe(409);
    expect((await errorOf(refused)).details).toMatchObject({ reason: 'request_in_progress', request_ref: ref });
    await new Promise((resolve) => setTimeout(resolve, 1700));
    expect((await postAccount({ cookie: user.cookie }, 'covers', coverBody(ref))).status).toBe(200);
    expect((await usageOf(user.id)).used).toBe(1);
    expect(mockAi.generateCalls).toBe(1);
    expect(await runRows(user.id)).toEqual([]);
  });

  it('12. a stored cover with the reference whose charge never completed: not replayed; a new image is made and charged once, and the unpaid one stays unlisted', async () => {
    const user = await account('pro');
    const ref = newRef();
    const unpaid = toHex(crypto.getRandomValues(new Uint8Array(32)));
    await run(
      env.DB,
      `INSERT INTO ai_assets (id, owner_id, kind, r2_key, mime, width, height, bytes, parent_id, meta, credits_used, charged_to, created_at, expires_at)
       VALUES (?1, ?2, 'cover', ?3, 'image/png', 1200, 630, 10, NULL, ?4, 0, NULL, ?5, NULL)`,
      unpaid,
      user.id,
      `ai/u/${user.id}/${unpaid}.png`,
      JSON.stringify({ tool: 'cover', request_ref: ref }),
      Date.now() - 60_000,
    );
    const made = await postAccount({ cookie: user.cookie }, 'covers', coverBody(ref));
    expect(made.status).toBe(200);
    const body = (await made.json()) as Json;
    expect(body).not.toHaveProperty('replayed');
    expect(body.id).not.toBe(unpaid);
    expect((await usageOf(user.id)).used).toBe(1);
    const listed = (await (await dashboard(user.cookie, 'GET', '/api/ai/assets')).json()) as Json;
    expect(listed.assets.map((asset: Json) => asset.id)).toEqual([body.id]);
    // From now on the reference answers the paid one.
    expect((await (await postAccount({ cookie: user.cookie }, 'covers', coverBody(ref))).json()) as Json).toMatchObject({ replayed: true, id: body.id });
  });

  it('13. the take batch commits but its answer is lost: 500; the same reference then gets that image back; one credit in total', async () => {
    const user = await account('starter');
    const ref = newRef();
    const lost = await postAccount({ cookie: user.cookie }, 'covers', coverBody(ref), withDb(lostAnswerDb(env.DB, isAllowanceTake)));
    expect(lost.status).toBe(500);
    expect((await errorOf(lost)).code).toBe('internal_error');
    expect((await usageOf(user.id)).used).toBe(1);
    const stored = await first<{ id: string }>(env.DB, "SELECT id FROM ai_assets WHERE owner_id = ?1 AND kind = 'cover'", user.id);
    const again = await postAccount({ cookie: user.cookie }, 'covers', coverBody(ref));
    expect(again.status).toBe(200);
    expect((await again.json()) as Json).toMatchObject({ replayed: true, id: stored!.id, credits_used: 1 });
    expect((await usageOf(user.id)).used).toBe(1);
    expect(mockAi.generateCalls).toBe(1);
  });

  it('14. the release of the run row fails: repeats of a made image are still answered (the look comes first); a failed request\'s reference answers 409 until its row expires', async () => {
    const user = await account('pro');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const madeRef = newRef();
    const made = (await (await postAccount({ cookie: user.cookie }, 'covers', coverBody(madeRef), withDb(failingDb(env.DB, isRunRelease)))).json()) as Json;
    expect(await runRows(user.id)).toHaveLength(1);
    expect((await (await postAccount({ cookie: user.cookie }, 'covers', coverBody(madeRef))).json()) as Json).toMatchObject({ replayed: true, id: made.id });
    await run(env.DB, 'UPDATE tool_usage SET expires_at = ?2 WHERE bucket = ?1', `ai-run:${user.id}:cover:${madeRef}`, Date.now() - 1);

    const failedRef = newRef();
    mockAi.failNextGenerate.push('flagged');
    expect((await postAccount({ cookie: user.cookie }, 'qr', qrBody(failedRef), withDb(failingDb(env.DB, isRunRelease)))).status).toBe(422);
    const refused = await postAccount({ cookie: user.cookie }, 'qr', qrBody(failedRef));
    expect(refused.status).toBe(409);
    expect((await errorOf(refused)).details).toMatchObject({ reason: 'request_in_progress', tool: 'qr', request_ref: failedRef });
    await run(env.DB, 'UPDATE tool_usage SET expires_at = ?2 WHERE bucket = ?1', `ai-run:${user.id}:qr:${failedRef}`, Date.now() - 1);
    const madeLater = await postAccount({ cookie: user.cookie }, 'qr', qrBody(failedRef));
    expect(madeLater.status).toBe(200);
    expect((await madeLater.json()) as Json).not.toHaveProperty('replayed');
    expect((await usageOf(user.id)).used).toBe(2);
  });
});

/* ------------------------------------------------------------------ */
/* Rules                                                               */
/* ------------------------------------------------------------------ */

describe('rules', () => {
  it('15. a reference used for a cover, then sent to /api/ai/qr: 409 request_ref_used, with no model call, no URL check and no charge (and the other way round)', async () => {
    const user = await account('pro');
    const ref = newRef();
    expect((await postAccount({ cookie: user.cookie }, 'covers', coverBody(ref))).status).toBe(200);
    await expectRefUsed(await postAccount({ cookie: user.cookie }, 'qr', qrBody(ref)));
    expect(outbound.resolved).toEqual([]);
    expect(outbound.webRisk).toEqual([]);
    const qrRef = newRef();
    expect((await postAccount({ cookie: user.cookie }, 'qr', qrBody(qrRef))).status).toBe(200);
    const checks = outbound.resolved.length;
    await expectRefUsed(await postAccount({ cookie: user.cookie }, 'covers', coverBody(qrRef)));
    expect(outbound.resolved.length).toBe(checks);
    expect(mockAi.generateCalls).toBe(2);
    expect((await usageOf(user.id)).used).toBe(2);
  });

  it('16. two paid images with the reference (made before this rule): 409 request_ref_used', async () => {
    const user = await account('pro');
    const ref = newRef();
    await insertPaid(user.id, 'cover', ref, Date.now() - 5000);
    await insertPaid(user.id, 'cover', ref, Date.now() - 4000);
    await expectRefUsed(await postAccount({ cookie: user.cookie }, 'covers', coverBody(ref)));
    expect(mockAi.generateCalls).toBe(0);
    expect(await runRows(user.id)).toEqual([]);
  });

  it('17. a paid image with the reference older than AI.requestRefKeepMs: a new image is made', async () => {
    const user = await account('pro');
    const ref = newRef();
    const old = await insertPaid(user.id, 'cover', ref, Date.now() - AI.requestRefKeepMs - 1000);
    const made = await postAccount({ cookie: user.cookie }, 'covers', coverBody(ref));
    expect(made.status).toBe(200);
    const body = (await made.json()) as Json;
    expect(body).not.toHaveProperty('replayed');
    expect(body.id).not.toBe(old);
    // One just inside the window is answered.
    const recentRef = newRef();
    const recent = await insertPaid(user.id, 'cover', recentRef, Date.now() - AI.requestRefKeepMs + 60_000);
    const replay = await postAccount({ cookie: user.cookie }, 'covers', coverBody(recentRef));
    expect((await replay.json()) as Json).toMatchObject({ replayed: true, id: recent });
  });

  it('18. account B sending account A\'s reference makes B\'s own image; A\'s is never returned', async () => {
    const a = await account('pro');
    const b = await account('pro');
    const ref = newRef();
    const madeA = (await (await postAccount({ cookie: a.cookie }, 'covers', coverBody(ref))).json()) as Json;
    const answerB = await postAccount({ cookie: b.cookie }, 'covers', coverBody(ref));
    expect(answerB.status).toBe(200);
    const madeB = (await answerB.json()) as Json;
    expect(madeB).not.toHaveProperty('replayed');
    expect(madeB.id).not.toBe(madeA.id);
    expect((await usageOf(b.id)).used).toBe(1);
  });

  it('19. without request_ref: two POSTs make two images, each with a reference of its own made by the server; /v1 still refuses request_ref', async () => {
    const user = await account('pro');
    expect((await postAccount({ cookie: user.cookie }, 'covers', coverBody())).status).toBe(200);
    expect((await postAccount({ cookie: user.cookie }, 'covers', coverBody())).status).toBe(200);
    const refs = (await all<{ meta: string }>(env.DB, "SELECT meta FROM ai_assets WHERE owner_id = ?1 AND kind = 'cover'", user.id)).map((row) => (JSON.parse(row.meta) as Json).request_ref);
    expect(refs).toHaveLength(2);
    for (const ref of refs) expect(ref).toMatch(/^[0-9a-f]{32}$/);
    expect(refs[0]).not.toBe(refs[1]);
    const key = (await apiKeyFor(user.id)).secret;
    for (const path of ['covers', 'qr'] as const) {
      const refused = await postAccount({ key }, path, path === 'covers' ? coverBody(newRef()) : qrBody(newRef()));
      expect(refused.status).toBe(400);
    }
    // /v1 images carry no reference.
    expect((await postAccount({ key }, 'covers', coverBody())).status).toBe(200);
    const apiCover = await first<{ meta: string }>(env.DB, "SELECT meta FROM ai_assets WHERE owner_id = ?1 AND kind = 'cover' ORDER BY created_at DESC LIMIT 1", user.id);
    expect(JSON.parse(apiCover!.meta) as Json).not.toHaveProperty('request_ref');
  });

  it('20. the run row is not a credit hold: with one credit and a live run row of the other tool, the credit pays; credits_held never counts one', async () => {
    const user = await account('free', 1);
    await run(env.DB, 'INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, 1, ?2)', `ai-run:${user.id}:qr:${newRef()}`, Date.now() + 60_000);
    const other = await holdAiCredit(env, await userRow(user.id), Date.now(), { callsModel: true });
    const held = await postAccount({ cookie: user.cookie }, 'covers', coverBody(newRef()));
    expect(held.status).toBe(503);
    expect((await errorOf(held)).details).toMatchObject({ reason: 'credits_held', holds: 1 });
    await other.release();
    expect((await postAccount({ cookie: user.cookie }, 'covers', coverBody(newRef()))).status).toBe(200);
  });

  it('21. AI switched off: 503 not_configured, with no D1 read', async () => {
    const user = await account('pro');
    let reads = 0;
    const counting = new Proxy(env.DB, {
      get(target, prop) {
        if (prop === 'prepare' || prop === 'batch') reads++;
        const value = Reflect.get(target, prop, target) as unknown;
        return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
      },
    });
    for (const path of ['covers', 'qr'] as const) {
      const response = await postAccount({ cookie: user.cookie }, path, path === 'covers' ? coverBody(newRef()) : qrBody(newRef()), { ...env, AI_ENABLED: 'false', DB: counting });
      expect(response.status).toBe(503);
      expect((await errorOf(response)).code).toBe('not_configured');
    }
    expect(reads).toBe(0);
  });

  it('22. config: the run row lasts AI.modelCreditHoldMs, at least AI.modelRequestMs; a reference answers for 24 hours', () => {
    expect(AI.modelCreditHoldMs).toBeGreaterThanOrEqual(AI.modelRequestMs);
    expect(AI.requestRefKeepMs).toBe(DAY_MS);
  });

  it('a Starter account at its limit: a repeat of a made image is answered without the 402 (the look comes before everything else)', async () => {
    const user = await createUser('starter');
    const cookie = await sessionCookieFor(user.id);
    const ref = newRef();
    const made = (await (await postAccount({ cookie }, 'covers', coverBody(ref))).json()) as Json;
    await setUsed(user, (await usageOf(user.id)).limit);
    const replay = await postAccount({ cookie }, 'covers', coverBody(ref));
    expect(replay.status).toBe(200);
    expect((await replay.json()) as Json).toMatchObject({ replayed: true, id: made.id });
  });
});
