// Unpaid AI images are deleted after AI.unpaidImageKeepDays (the owner's decision of 2026-12-01: "Unpaid AI images:
// approved. Delete them after 7 days, with the charge-code guard so a deleted image can never be charged"):
//   - the daily cleanup (src/ai/storage.ts deleteUnpaidAiImages, from src/lib/cleanup.ts cleanAi) deletes an account's
//     cover or QR code whose charge never completed, once it is 7 days old and still unpaid: its row, its SVG file, its
//     R2 objects and its stale 'pending' ledger row; a younger one, and every paid one, stays
//   - "unpaid" is COALESCE(paidSql, 0) = 0: paidSql is NULL for a cover without meta.paid_before, and NOT paidSql would
//     select no cover at all
//   - rows go before objects, each DELETE checking "still unpaid" in its own statement, so an image charged after the
//     cleanup read it keeps its row and its object
//   - the guard (src/lib/quota.ts AI_ASSET_STORED): an AI charge takes a credit only while the exact row it read (id,
//     account, R2 key) is stored, so a view that read a cover the cleanup then deleted takes nothing, makes a new cover
//     and charges it once; no 404 is ever charged
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockAi } from '../src/ai/mock';
import { buildAiCoverUrl } from '../src/ai/signed-cover';
import { deleteUnpaidAiImages, isServedAsset, unpaidImagesCountSql } from '../src/ai/storage';
import { AI, BATCH, DAY_MS } from '../src/config';
import { all, first, run } from '../src/db/client';
import { CLEANUP_LIMITS, runCleanup } from '../src/lib/cleanup';
import { chargeRecordBucket, chargeRender, type RenderCharge } from '../src/lib/quota';
import type { AiBatchQueueMessage } from '../src/types';
import { addTopup, failingDb, gatedDb, mockOutbound, postAccount, resetAi } from './ai-helpers';
// @ts-expect-error -- Vite raw import; the suite has no vite/client types.
import goLive from '../GO-LIVE.md?raw';
import { consume, dash, items, makePreset, tool2Account, type Json, type Tool2Account } from './ai-bulk-helpers';
import { call, createSite, createUser, sessionCookieFor, siteSecret, usageOf } from './app-helpers';

// Storage is isolated per test FILE (vitest.config.ts), and the cleanup and the read-only count of GO-LIVE.md section 15
// look at every account. So each test starts with no full-size AI image and no AI ledger row left by an earlier test:
// otherwise an image an earlier test left just younger than the keep time (the boundary test's "younger" cover, stored
// at now - 7 days + 60 s) turns old while the file runs, and the counts of later tests depend on how long it took
// (integration stage 2, ai-unpaid review MONEY-1-1).
beforeEach(async () => {
  resetAi();
  mockOutbound();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM ai_assets WHERE kind IN ('cover', 'qr', 'qr_svg')"),
    env.DB.prepare("DELETE FROM renders WHERE r2_key LIKE 'ai/%'"),
  ]);
});
afterEach(() => vi.restoreAllMocks());

/** The take batch of an allowance charge (src/lib/quota.ts TAKE_FROM_ALLOWANCE_SQL). */
const isAllowanceTake = (sql: string): boolean => sql.includes('SET used = used + 1');
/** The take batch of a top-up charge (src/lib/quota.ts): one top-up image used. */
const isTopupTake = (sql: string): boolean => sql.includes('SET remaining = remaining - 1');

type AssetRow = { id: string; kind: string; charged_to: string | null; meta: string; r2_key: string; parent_id: string | null; created_at: number };
/** The account's full-size images (covers, QR codes and their SVGs), not its backgrounds (which expire). */
const assetsOf = (userId: string) =>
  all<AssetRow>(env.DB, "SELECT id, kind, charged_to, meta, r2_key, parent_id, created_at FROM ai_assets WHERE owner_id = ?1 AND kind IN ('cover', 'qr', 'qr_svg') ORDER BY created_at, kind", userId);
const coverOf = (userId: string) => first<AssetRow>(env.DB, "SELECT * FROM ai_assets WHERE owner_id = ?1 AND kind = 'cover' ORDER BY created_at LIMIT 1", userId);
const ledgerOf = (id: string) => first<{ charged_to: string; created_at: number }>(env.DB, 'SELECT charged_to, created_at FROM renders WHERE cache_key = ?1', id);
const rowOf = (id: string) => first<AssetRow>(env.DB, 'SELECT * FROM ai_assets WHERE id = ?1', id);
const stored = async (key: string): Promise<boolean> => (await env.BUCKET.head(key)) !== null;

/** Makes everything of the account `days` days older (its images and ledger rows), and lets its credit holds expire. */
async function age(userId: string, days: number): Promise<void> {
  await run(env.DB, 'UPDATE ai_assets SET created_at = created_at - ?2 WHERE owner_id = ?1', userId, days * DAY_MS);
  await run(env.DB, 'UPDATE renders SET created_at = created_at - ?2 WHERE user_id = ?1', userId, days * DAY_MS);
  await run(env.DB, "UPDATE tool_usage SET expires_at = 0 WHERE bucket LIKE 'ai-hold:%'");
}

/** A QR code whose take batch failed (a D1 error after the ledger claim): stored, unpaid, its ledger row 'pending'. */
async function unpaidQr(cookie: string, url = `https://example.com/unpaid/${crypto.randomUUID()}`): Promise<void> {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const failed = await postAccount({ cookie }, 'qr', { url, style: 'bold-flat' }, { ...env, DB: failingDb(env.DB, isAllowanceTake) });
  expect(failed.status).toBe(500);
}

async function signedCoverPath(account: Tool2Account, title = `Unpaid ${crypto.randomUUID()}`): Promise<string> {
  const site = await createSite(account.user.id);
  const preset = await makePreset(account, { name: 'Signed', style: 'geometric', palette: ['#0f766e'] });
  const url = await buildAiCoverUrl({ baseUrl: 'http://localhost', siteId: site.id, preset: preset.id as string, title, secret: await siteSecret(site) });
  return url.slice('http://localhost'.length);
}

/** A signed cover whose first view's take batch failed: stored, unpaid, its ledger row 'pending'. */
async function unpaidSignedCover(account: Tool2Account): Promise<{ path: string; cover: AssetRow }> {
  const path = await signedCoverPath(account);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const view = await call(path, {}, { ...account.bindings, DB: failingDb(env.DB, isAllowanceTake) });
  expect(view.status).toBeGreaterThanOrEqual(500);
  const cover = (await coverOf(account.user.id))!;
  expect(cover.charged_to).toBeNull();
  expect((await ledgerOf(cover.id))?.charged_to).toBe('pending');
  return { path, cover };
}

/** An ai_assets row (and its object) written directly, for the paid states that no request makes in one step. */
async function insertAsset(ownerId: string, fields: { kind: 'cover' | 'qr' | 'qr_svg'; meta?: Json; chargedTo?: 'plan' | 'topup' | null; parentId?: string | null; createdAt: number }): Promise<AssetRow> {
  const id = crypto.randomUUID().replaceAll('-', '') + crypto.randomUUID().replaceAll('-', '');
  const mime = fields.kind === 'qr_svg' ? 'image/svg+xml' : 'image/png';
  const r2Key = `ai/u/${ownerId}/${id}.${fields.kind === 'qr_svg' ? 'svg' : 'png'}`;
  await env.BUCKET.put(r2Key, new Uint8Array([1, 2, 3]));
  await run(
    env.DB,
    `INSERT INTO ai_assets (id, owner_id, kind, r2_key, mime, width, height, bytes, parent_id, meta, credits_used, charged_to, created_at, expires_at)
     VALUES (?1, ?2, ?3, ?4, ?5, 1, 1, 3, ?6, ?7, ?8, ?9, ?10, NULL)`,
    id,
    ownerId,
    fields.kind,
    r2Key,
    mime,
    fields.parentId ?? null,
    JSON.stringify(fields.meta ?? {}),
    fields.chargedTo ? 1 : 0,
    fields.chargedTo ?? null,
    fields.createdAt,
  );
  return (await rowOf(id))!;
}

/** The ledger row of an AI image, as a charge writes it (src/lib/quota.ts CLAIM_LEDGER_SQL, then its label). */
async function insertLedger(userId: string, asset: Pick<AssetRow, 'id' | 'r2_key'>, chargedTo: 'pending' | 'plan', createdAt: number): Promise<void> {
  await run(
    env.DB,
    `INSERT INTO renders (cache_key, user_id, site_id, source, template, width, height, format, bytes, r2_key, charged_to, period_start, created_at, expires_at)
     VALUES (?1, ?2, NULL, 'api', 'ai-cover', 1, 1, 'png', 3, ?3, ?4, 0, ?5, ?6)`,
    asset.id,
    userId,
    asset.r2_key,
    chargedTo,
    createdAt,
    createdAt + 90 * DAY_MS,
  );
}

it('the keep time and the per-run limit live in src/config.ts AI and CLEANUP_LIMITS, with the approved values', () => {
  expect(AI.unpaidImageKeepDays).toBe(7);
  expect(CLEANUP_LIMITS.aiUnpaidDeletesPerRun).toBe(500);
  // Longer than any live charge, so no image a running request still charges is ever old enough.
  expect(AI.unpaidImageKeepDays * DAY_MS).toBeGreaterThan(AI.creditHoldMs);
  expect(AI.unpaidImageKeepDays * DAY_MS).toBeGreaterThan(AI.modelCreditHoldMs);
});

it('GO-LIVE.md section 15 runs the cleanup\'s own rule as its read-only count, on staging and production', () => {
  const golive = goLive as string;
  const fifteen = golive.slice(golive.indexOf('## 15. Unpaid AI images: 7-day clean-up'));
  expect(fifteen.length).toBeGreaterThan(1000);
  // One line in a double-quoted shell argument.
  expect(unpaidImagesCountSql()).not.toMatch(/["\n`]/);
  for (const where of ['staging', 'production']) expect(fifteen, where).toContain(`npx wrangler d1 execute DB --env ${where} --remote --command "${unpaidImagesCountSql()}"`);
});

describe('the daily cleanup of unpaid AI images', () => {
  it('deletes an unpaid QR code older than 7 days with its PNG and SVG objects and its pending ledger row, and keeps one 6 days old', async () => {
    const user = await createUser('starter');
    const cookie = await sessionCookieFor(user.id);
    await unpaidQr(cookie);
    const rows = await assetsOf(user.id);
    const png = rows.find((row) => row.kind === 'qr')!;
    const svg = rows.find((row) => row.kind === 'qr_svg')!;
    expect(png.charged_to).toBeNull();
    expect(svg.parent_id).toBe(png.id);
    expect((await ledgerOf(png.id))?.charged_to).toBe('pending');
    expect(await stored(png.r2_key)).toBe(true);
    expect(await stored(svg.r2_key)).toBe(true);

    // 6 days old: kept, with everything that belongs to it.
    await age(user.id, 6);
    expect(await deleteUnpaidAiImages(env, Date.now(), 500)).toBe(0);
    expect((await assetsOf(user.id)).map((row) => row.id).sort()).toEqual([png.id, svg.id].sort());
    expect(await stored(png.r2_key)).toBe(true);
    expect((await ledgerOf(png.id))?.charged_to).toBe('pending');

    // 8 days old: deleted.
    await age(user.id, 2);
    expect(await deleteUnpaidAiImages(env, Date.now(), 500)).toBe(1);
    expect(await assetsOf(user.id)).toEqual([]);
    expect(await stored(png.r2_key)).toBe(false);
    expect(await stored(svg.r2_key)).toBe(false);
    expect(await ledgerOf(png.id)).toBeNull();
    // Nothing was charged, then or now; a second run deletes nothing more.
    expect((await usageOf(user.id)).used).toBe(0);
    expect(await deleteUnpaidAiImages(env, Date.now(), 500)).toBe(0);
  }, 30_000);

  it('deletes and counts exactly the unpaid image older than 7 days: 7 days and 1 minute old goes, 7 days less 1 minute stays', async () => {
    const user = await createUser('starter');
    const now = Date.now();
    const keep = AI.unpaidImageKeepDays * DAY_MS;
    const older = await insertAsset(user.id, { kind: 'cover', meta: {}, createdAt: now - keep - 60_000 });
    const younger = await insertAsset(user.id, { kind: 'cover', meta: {}, createdAt: now - keep + 60_000 });
    // The read-only count of GO-LIVE.md section 15 (D1's clock, a moment later) and the run itself draw the same line.
    expect((await first<{ unpaid: number }>(env.DB, unpaidImagesCountSql()))!.unpaid).toBe(1);
    expect(await deleteUnpaidAiImages(env, now, 500)).toBe(1);
    expect((await assetsOf(user.id)).map((row) => row.id)).toEqual([younger.id]);
    expect(await stored(older.r2_key)).toBe(false);
    expect(await stored(younger.r2_key)).toBe(true);
  });

  it('deletes an unpaid cover without paid_before (the COALESCE: NOT paidSql would select none) and a QR PNG whose SVG was never stored', async () => {
    const user = await createUser('starter');
    const old = Date.now() - 8 * DAY_MS;
    const cover = await insertAsset(user.id, { kind: 'cover', meta: { tool: 'cover' }, createdAt: old });
    const signed = await insertAsset(user.id, { kind: 'cover', meta: { tool: 'cover', signed: true, charge_key: 'f'.repeat(64) }, createdAt: old });
    const lonePng = await insertAsset(user.id, { kind: 'qr', meta: { tool: 'qr' }, createdAt: old });
    // The read-only count of GO-LIVE.md section 15 (D1's clock) says what this run deletes.
    const counted = (await first<{ unpaid: number }>(env.DB, unpaidImagesCountSql()))!.unpaid;
    expect(counted).toBe(3);
    expect(await deleteUnpaidAiImages(env, Date.now(), 500)).toBe(3);
    expect((await first<{ unpaid: number }>(env.DB, unpaidImagesCountSql()))!.unpaid).toBe(0);
    expect(await assetsOf(user.id)).toEqual([]);
    for (const row of [cover, signed, lonePng]) expect(await stored(row.r2_key)).toBe(false);
  });

  it('deletes a QR SVG left without its PNG once 7 days old, and keeps the SVG of a paid PNG', async () => {
    const user = await createUser('starter');
    const old = Date.now() - 8 * DAY_MS;
    const orphan = await insertAsset(user.id, { kind: 'qr_svg', parentId: 'a'.repeat(64), createdAt: old });
    const paidPng = await insertAsset(user.id, { kind: 'qr', chargedTo: 'plan', createdAt: old });
    const paidSvg = await insertAsset(user.id, { kind: 'qr_svg', parentId: paidPng.id, createdAt: old });
    expect(await deleteUnpaidAiImages(env, Date.now(), 500)).toBe(1);
    expect((await assetsOf(user.id)).map((row) => row.id).sort()).toEqual([paidPng.id, paidSvg.id].sort());
    expect(await stored(orphan.r2_key)).toBe(false);
    expect(await stored(paidPng.r2_key)).toBe(true);
    expect(await stored(paidSvg.r2_key)).toBe(true);
  });

  it('never deletes a paid image, however old: paid from the allowance, from a top-up, by paid_before, by its ledger row alone, or by a live charge record', async () => {
    // Paid through requests: a QR code from a Starter allowance, a QR code from a Free account's top-up.
    const starter = await createUser('starter');
    expect((await postAccount({ cookie: await sessionCookieFor(starter.id) }, 'qr', { url: 'https://example.com/paid/plan', style: 'bold-flat' })).status).toBe(200);
    const free = await createUser('free');
    await addTopup(free.id, 5);
    expect((await postAccount({ cookie: await sessionCookieFor(free.id) }, 'qr', { url: 'https://example.com/paid/topup', style: 'bold-flat' })).status).toBe(200);
    expect((await assetsOf(starter.id)).find((row) => row.kind === 'qr')?.charged_to).toBe('plan');
    expect((await assetsOf(free.id)).find((row) => row.kind === 'qr')?.charged_to).toBe('topup');
    await age(starter.id, 400);
    await age(free.id, 400);
    // Paid states no single request leaves: made again under the charge-once rule, a credit taken by code before the
    // mark was in the take batch (only the ledger row says so), and a signed cover paid in its other mark.
    const other = await createUser('pro');
    const old = Date.now() - 400 * DAY_MS;
    const paidBefore = await insertAsset(other.id, { kind: 'cover', meta: { signed: true, paid_before: true, charge_key: 'b'.repeat(64) }, createdAt: old });
    const ledgerPaid = await insertAsset(other.id, { kind: 'cover', meta: {}, createdAt: old });
    await insertLedger(other.id, ledgerPaid, 'plan', old);
    const recordPaid = await insertAsset(other.id, { kind: 'cover', meta: { signed: true, charge_key: 'c'.repeat(64) }, createdAt: old });
    await run(env.DB, 'INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, 1, ?2)', chargeRecordBucket(other.id, 'c'.repeat(64)), Date.now() + DAY_MS);
    const before = [...(await assetsOf(starter.id)), ...(await assetsOf(free.id)), ...(await assetsOf(other.id))];
    expect(before).toHaveLength(7);

    expect(await deleteUnpaidAiImages(env, Date.now(), 500)).toBe(0);
    const after = [...(await assetsOf(starter.id)), ...(await assetsOf(free.id)), ...(await assetsOf(other.id))];
    expect(after.map((row) => row.id).sort()).toEqual(before.map((row) => row.id).sort());
    for (const row of after) expect(await stored(row.r2_key), row.kind).toBe(true);
    expect([paidBefore, ledgerPaid, recordPaid].every((row) => after.some((left) => left.id === row.id))).toBe(true);
  }, 60_000);

  it('keeps an image charged after the cleanup read it: the DELETE checks "still unpaid" again, and its object goes only with its row', async () => {
    const user = await createUser('starter');
    const cover = await insertAsset(user.id, { kind: 'cover', meta: {}, createdAt: Date.now() - 8 * DAY_MS });
    // A charge commits between the cleanup's SELECT and its DELETE (it marks the image in the batch that takes the credit).
    const db = new Proxy(env.DB, {
      get(target, prop) {
        if (prop === 'batch') {
          return async (statements: D1PreparedStatement[]) => {
            await run(target, "UPDATE ai_assets SET charged_to = 'plan', credits_used = 1 WHERE id = ?1", cover.id);
            return target.batch(statements);
          };
        }
        const value = Reflect.get(target, prop, target) as unknown;
        return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
      },
    });
    expect(await deleteUnpaidAiImages({ DB: db, BUCKET: env.BUCKET }, Date.now(), 500)).toBe(0);
    expect((await rowOf(cover.id))?.charged_to).toBe('plan');
    expect(await stored(cover.r2_key)).toBe(true);
  });

  it('keeps a pending ledger row younger than any live charge, and every ledger row of an image it did not delete', async () => {
    const user = await createUser('starter');
    const old = Date.now() - 8 * DAY_MS;
    const gone = await insertAsset(user.id, { kind: 'cover', meta: {}, createdAt: old });
    // A charge of this id claimed its row a moment ago (it is running): the row stays, and the take decides.
    await insertLedger(user.id, gone, 'pending', Date.now() - 1000);
    expect(await deleteUnpaidAiImages(env, Date.now(), 500)).toBe(1);
    expect(await rowOf(gone.id)).toBeNull();
    expect((await ledgerOf(gone.id))?.charged_to).toBe('pending');
  });

  it('deletes at most the per-run limit, oldest first, in chunks of 90 (runCleanup reports aiUnpaidImages); the next run continues', async () => {
    await runCleanup(env, Date.now());
    const user = await createUser('starter');
    const total = CLEANUP_LIMITS.aiUnpaidDeletesPerRun + 1;
    const start = Date.now() - 30 * DAY_MS;
    await run(
      env.DB,
      `WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i < ?3 - 1)
       INSERT INTO ai_assets (id, owner_id, kind, r2_key, mime, width, height, bytes, meta, created_at)
       SELECT printf('%064x', i + 1), ?1, 'cover', 'ai/u/' || ?1 || '/' || printf('%064x', i + 1) || '.png', 'image/png', 1, 1, 1, '{}', ?2 + i FROM n`,
      user.id,
      start,
      total,
    );
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const report = await runCleanup(env, Date.now());
    expect(report.aiUnpaidImages).toBe(CLEANUP_LIMITS.aiUnpaidDeletesPerRun);
    const left = await assetsOf(user.id);
    expect(left).toHaveLength(1);
    expect(left[0]!.created_at).toBe(start + total - 1);
    const next = await runCleanup(env, Date.now());
    expect(next.aiUnpaidImages).toBe(1);
    expect(await assetsOf(user.id)).toEqual([]);
    expect((await runCleanup(env, Date.now())).aiUnpaidImages).toBeUndefined();
  }, 60_000);
});

describe('a deleted unpaid cover is never charged; a later view or try makes a new one, charged once', () => {
  it('a signed cover deleted by the cleanup: the next view makes one new cover (one model call) and charges it once', async () => {
    const account = await tool2Account('starter');
    const { path, cover } = await unpaidSignedCover(account);
    await age(account.user.id, 8);
    expect(await deleteUnpaidAiImages(env, Date.now(), 500)).toBe(1);
    expect(await rowOf(cover.id)).toBeNull();
    expect(await ledgerOf(cover.id)).toBeNull();
    expect(await stored(cover.r2_key)).toBe(false);
    const before = mockAi.generateCalls;
    const next = await call(path, {}, account.bindings);
    expect(next.status).toBe(200);
    expect(next.headers.get('x-ltc-credits-used')).toBe('1');
    expect(mockAi.generateCalls - before).toBe(1);
    expect((await usageOf(account.user.id)).used).toBe(1);
    const remade = (await rowOf(cover.id))!;
    expect(remade).toMatchObject({ charged_to: 'plan' });
    expect(remade.r2_key).not.toBe(cover.r2_key);
    expect((await ledgerOf(cover.id))?.charged_to).toBe('plan');
    // Served from then on at no charge.
    const again = await call(path, {}, account.bindings);
    expect(again.status).toBe(200);
    expect(again.headers.get('x-ltc-credits-used')).toBe('0');
    expect((await usageOf(account.user.id)).used).toBe(1);
  }, 60_000);

  it('the race: the cleanup deletes the cover between a view\'s read and its take; the view takes nothing for it, makes a new cover and charges that once (no 404 is charged)', async () => {
    const account = await tool2Account('starter');
    const { path, cover } = await unpaidSignedCover(account);
    await age(account.user.id, 8);
    const gate = gatedDb(env.DB, isAllowanceTake);
    const before = mockAi.generateCalls;
    const view = call(path, {}, { ...account.bindings, DB: gate.db });
    // The view read the stored, unpaid cover and is about to take its credit.
    await gate.reached;
    expect(await deleteUnpaidAiImages(env, Date.now(), 500)).toBe(1);
    expect(await stored(cover.r2_key)).toBe(false);
    gate.release();
    const response = await view;
    expect(response.status).toBe(200);
    expect(response.headers.get('x-ltc-credits-used')).toBe('1');
    expect(mockAi.generateCalls - before).toBe(1);
    expect((await usageOf(account.user.id)).used).toBe(1);
    const remade = (await rowOf(cover.id))!;
    expect(remade.charged_to).toBe('plan');
    expect(remade.r2_key).not.toBe(cover.r2_key);
    expect(await stored(remade.r2_key)).toBe(true);
    // One charge, for the new cover: one paid ledger row.
    expect(await all(env.DB, 'SELECT charged_to FROM renders WHERE user_id = ?1', account.user.id)).toEqual([{ charged_to: 'plan' }]);
  }, 60_000);

  it('the race on a top-up: a Free account with top-up images, the cleanup deletes the cover between a signed view\'s read and its top-up take; one top-up image is used, for a new cover (MONEY-AI-0-1)', async () => {
    const account = await tool2Account('free');
    await addTopup(account.user.id, 5);
    const path = await signedCoverPath(account);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect((await call(path, {}, { ...account.bindings, DB: failingDb(env.DB, isTopupTake) })).status).toBe(500);
    const cover = (await coverOf(account.user.id))!;
    expect(cover.charged_to).toBeNull();
    expect((await usageOf(account.user.id)).topup_remaining).toBe(5);
    await age(account.user.id, 8);
    const gate = gatedDb(env.DB, isTopupTake);
    const before = mockAi.generateCalls;
    const view = call(path, {}, { ...account.bindings, DB: gate.db });
    // The view read the stored, unpaid cover and is about to take a top-up image for it.
    await gate.reached;
    expect(await deleteUnpaidAiImages(env, Date.now(), 500)).toBe(1);
    expect(await stored(cover.r2_key)).toBe(false);
    gate.release();
    const response = await view;
    expect(response.status).toBe(200);
    expect(response.headers.get('x-ltc-credits-used')).toBe('1');
    expect(mockAi.generateCalls - before).toBe(1);
    expect((await usageOf(account.user.id)).topup_remaining).toBe(4);
    const remade = (await rowOf(cover.id))!;
    expect(remade.charged_to).toBe('topup');
    expect(remade.r2_key).not.toBe(cover.r2_key);
    expect(await stored(remade.r2_key)).toBe(true);
    expect(await all(env.DB, 'SELECT charged_to FROM renders WHERE user_id = ?1', account.user.id)).toEqual([{ charged_to: 'topup' }]);
  }, 60_000);

  it('the race on a bulk item: its next try reads the old unpaid cover, the cleanup deletes it before the take; the item is done with one new cover, charged once (MONEY-AI-0-1)', async () => {
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    const created = await dash(account, 'POST', '/api/ai/batches', { preset_id: preset.id, source: { items: items(1) } });
    expect(created.status).toBe(202);
    const jobId = ((await created.json()) as Json).id as string;
    const body: AiBatchQueueMessage = account.queue.sent.splice(0)[0]!.body;
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    // The first try stores the cover, then its take fails: the item goes back to the queue, its cover unpaid.
    expect((await consume(account, [{ body }], { ...account.bindings, DB: failingDb(env.DB, isAllowanceTake) })).retried).toHaveLength(1);
    const cover = (await coverOf(account.user.id))!;
    expect(cover.charged_to).toBeNull();
    await age(account.user.id, 8);
    // The first try's claim on the item has long timed out, so the next delivery takes the item.
    await run(env.DB, 'UPDATE ai_batch_items SET claimed_at = claimed_at - ?2 WHERE batch_id = ?1', jobId, 8 * DAY_MS);
    const gate = gatedDb(env.DB, isAllowanceTake);
    const before = mockAi.generateCalls;
    const delivery = consume(account, [{ body, attempts: 2 }], { ...account.bindings, DB: gate.db });
    await gate.reached;
    expect(await deleteUnpaidAiImages(env, Date.now(), 500)).toBe(1);
    expect(await stored(cover.r2_key)).toBe(false);
    gate.release();
    expect((await delivery).retried).toEqual([]);
    expect(await first(env.DB, 'SELECT status, attempts, credits_used FROM ai_batch_items WHERE batch_id = ?1', jobId)).toEqual({ status: 'done', attempts: 2, credits_used: 1 });
    expect((await usageOf(account.user.id)).used).toBe(1);
    expect(mockAi.generateCalls - before).toBe(1);
    const covers = await all<AssetRow>(env.DB, "SELECT * FROM ai_assets WHERE owner_id = ?1 AND kind = 'cover'", account.user.id);
    expect(covers).toHaveLength(1);
    expect(covers[0]!.charged_to).toBe('plan');
    expect(covers[0]!.r2_key).not.toBe(cover.r2_key);
    expect(await stored(covers[0]!.r2_key)).toBe(true);
    expect(await all(env.DB, 'SELECT charged_to FROM renders WHERE user_id = ?1', account.user.id)).toEqual([{ charged_to: 'plan' }]);
    expect((await (await dash(account, 'GET', `/api/ai/batches/${jobId}`)).json()) as Json).toMatchObject({ status: 'done', credits_used: 1, counts: { done: 1 } });
  }, 60_000);

  it('a bulk cover of a finished job (its last try failed, uncharged) is deleted after 7 days with its pending ledger row; the job stays as it was', async () => {
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    const created = await dash(account, 'POST', '/api/ai/batches', { preset_id: preset.id, source: { items: items(1) } });
    expect(created.status).toBe(202);
    const jobId = ((await created.json()) as Json).id as string;
    const body: AiBatchQueueMessage = account.queue.sent.splice(0)[0]!.body;
    await run(env.DB, 'UPDATE ai_batch_items SET attempts = ?2 WHERE batch_id = ?1', jobId, BATCH.maxRowAttempts - 1);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await consume(account, [{ body, attempts: 3 }], { ...account.bindings, DB: failingDb(env.DB, isAllowanceTake) });
    const cover = (await coverOf(account.user.id))!;
    expect(cover.charged_to).toBeNull();
    const job = (await (await dash(account, 'GET', `/api/ai/batches/${jobId}`)).json()) as Json;
    expect(job).toMatchObject({ status: 'failed', credits_used: 0, counts: { done: 0, failed: 1 } });
    await age(account.user.id, 8);
    expect(await deleteUnpaidAiImages(env, Date.now(), 500)).toBe(1);
    expect(await rowOf(cover.id)).toBeNull();
    expect(await ledgerOf(cover.id)).toBeNull();
    expect(await stored(cover.r2_key)).toBe(false);
    expect((await (await dash(account, 'GET', `/api/ai/batches/${jobId}`)).json()) as Json).toMatchObject({ status: 'failed', credits_used: 0, counts: { done: 0, failed: 1 } });
    expect((await usageOf(account.user.id)).used).toBe(0);
  }, 60_000);
});

describe('a signed cover in the other plan mark (the plan changed between views), when the customer deletes the first mark\'s cover', () => {
  const coversOf = (userId: string) =>
    all<AssetRow & { credits_used: number }>(env.DB, "SELECT * FROM ai_assets WHERE owner_id = ?1 AND kind = 'cover' ORDER BY created_at, id", userId);
  const chargeRecords = (userId: string) => all(env.DB, 'SELECT bucket FROM tool_usage WHERE bucket LIKE ?1', chargeRecordBucket(userId, '%'));

  it('one made under the live charge record carries paid_before: the clean-up never deletes it, and a later view charges that stored cover once (as before this change)', async () => {
    const account = await tool2Account('free');
    await addTopup(account.user.id, 5);
    const path = await signedCoverPath(account);
    const first1 = await call(path, {}, account.bindings);
    expect(first1.headers.get('x-ltc-credits-used')).toBe('1');
    const [firstCover] = await coversOf(account.user.id);
    await run(env.DB, "UPDATE users SET plan = 'starter' WHERE id = ?1", account.user.id);
    const second = await call(path, {}, account.bindings);
    expect(second.status).toBe(200);
    expect(second.headers.get('x-ltc-credits-used')).toBe('0');
    const other = (await coversOf(account.user.id)).find((row) => row.id !== firstCover!.id)!;
    expect(other.charged_to).toBeNull();
    expect(JSON.parse(other.meta).paid_before).toBe(true);
    expect((await dash(account, 'DELETE', `/api/ai/assets/${firstCover!.id}`)).status).toBe(204);
    expect(await chargeRecords(account.user.id)).toEqual([]);
    expect(await isServedAsset(env.DB, other.id, Date.now())).toBe(true);
    await age(account.user.id, 30);
    expect((await runCleanup(env, Date.now())).aiUnpaidImages).toBeUndefined();
    expect((await coversOf(account.user.id)).map((row) => row.id)).toEqual([other.id]);
    expect(await stored(other.r2_key)).toBe(true);
    const before = mockAi.generateCalls;
    const third = await call(path, {}, account.bindings);
    expect(third.status).toBe(200);
    expect(third.headers.get('x-ltc-credits-used')).toBe('1');
    expect(mockAi.generateCalls - before).toBe(0);
    expect(await coversOf(account.user.id)).toMatchObject([{ id: other.id, r2_key: other.r2_key, charged_to: 'plan', credits_used: 1 }]);
  }, 60_000);

  it('only one stored unpaid before the first mark\'s charge, and served only through its live record, becomes unpaid: the clean-up deletes it, and a later view makes a new one, charged once', async () => {
    const account = await tool2Account('starter');
    const path = await signedCoverPath(account);
    // Starter: the first view's take batch fails, so its cover is stored unpaid (no paid_before).
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect((await call(path, {}, { ...account.bindings, DB: failingDb(env.DB, isAllowanceTake) })).status).toBeGreaterThanOrEqual(500);
    const starterCover = (await coverOf(account.user.id))!;
    expect(starterCover.charged_to).toBeNull();
    // Free with a top-up: the Free mark's cover is made and charged once, which writes the charge record.
    await run(env.DB, "UPDATE users SET plan = 'free' WHERE id = ?1", account.user.id);
    await addTopup(account.user.id, 5);
    const freeView = await call(path, {}, account.bindings);
    expect(freeView.status).toBe(200);
    expect(freeView.headers.get('x-ltc-credits-used')).toBe('1');
    const freeCover = (await coversOf(account.user.id)).find((row) => row.id !== starterCover.id)!;
    // Starter again: the stored cover is served at no charge, through the live record, and stays without paid_before.
    await run(env.DB, "UPDATE users SET plan = 'starter' WHERE id = ?1", account.user.id);
    const back = await call(path, {}, account.bindings);
    expect(back.status).toBe(200);
    expect(back.headers.get('x-ltc-credits-used')).toBe('0');
    expect(await rowOf(starterCover.id)).toMatchObject({ charged_to: null, r2_key: starterCover.r2_key });
    expect(JSON.parse((await rowOf(starterCover.id))!.meta).paid_before).toBeUndefined();
    expect(await isServedAsset(env.DB, starterCover.id, Date.now())).toBe(true);
    // The customer deletes the Free mark's cover: the record goes with it, and the Starter cover is unpaid again.
    expect((await dash(account, 'DELETE', `/api/ai/assets/${freeCover.id}`)).status).toBe(204);
    expect(await chargeRecords(account.user.id)).toEqual([]);
    expect(await isServedAsset(env.DB, starterCover.id, Date.now())).toBe(false);
    await age(account.user.id, 8);
    expect((await runCleanup(env, Date.now())).aiUnpaidImages).toBe(1);
    expect(await rowOf(starterCover.id)).toBeNull();
    expect(await stored(starterCover.r2_key)).toBe(false);
    const used = (await usageOf(account.user.id)).used;
    const before = mockAi.generateCalls;
    const next = await call(path, {}, account.bindings);
    expect(next.status).toBe(200);
    expect(next.headers.get('x-ltc-credits-used')).toBe('1');
    expect(mockAi.generateCalls - before).toBe(1);
    expect((await usageOf(account.user.id)).used).toBe(used + 1);
    const remade = (await rowOf(starterCover.id))!;
    expect(remade.charged_to).toBe('plan');
    expect(remade.r2_key).not.toBe(starterCover.r2_key);
  }, 60_000);
});

describe('the guard of an AI charge (src/lib/quota.ts AI_ASSET_STORED)', () => {
  const aiCharge = (userId: string, id: string, r2Key: string): RenderCharge => ({
    cacheKey: id,
    siteId: null,
    source: 'api',
    template: 'ai-cover',
    width: 1200,
    height: 630,
    format: 'png',
    bytes: 3,
    r2Key,
    ttlMs: 7 * DAY_MS,
    markAsset: { id, credits: 1 },
  });

  it('takes nothing for an AI image that is not stored, or stored with another R2 key, from the allowance or a top-up: duplicate, the ledger row released', async () => {
    for (const plan of ['starter', 'free'] as const) {
      const user = await createUser(plan);
      if (plan === 'free') await addTopup(user.id, 3);
      const fromAllowance = plan !== 'free';
      const missing = 'd'.repeat(64);
      expect(await chargeRender(env.DB, user, aiCharge(user.id, missing, `ai/u/${user.id}/${missing}.png`), Date.now(), { fromAllowance })).toEqual({ status: 'duplicate' });
      const asset = await insertAsset(user.id, { kind: 'cover', createdAt: Date.now() });
      expect(await chargeRender(env.DB, user, aiCharge(user.id, asset.id, `ai/u/${user.id}/${asset.id}-000000000000.png`), Date.now(), { fromAllowance })).toEqual({ status: 'duplicate' });
      const usage = await usageOf(user.id);
      expect(usage.used, plan).toBe(0);
      expect(usage.topup_remaining, plan).toBe(plan === 'free' ? 3 : 0);
      expect(await ledgerOf(missing)).toBeNull();
      expect(await ledgerOf(asset.id)).toBeNull();
      expect((await rowOf(asset.id))?.charged_to).toBeNull();
      // The row as it was read: charged once and marked paid.
      const charged = await chargeRender(env.DB, user, aiCharge(user.id, asset.id, asset.r2_key), Date.now(), { fromAllowance });
      expect(charged).toMatchObject({ status: 'charged', chargedTo: plan === 'free' ? 'topup' : 'plan' });
      expect((await rowOf(asset.id))?.charged_to).toBe(plan === 'free' ? 'topup' : 'plan');
    }
  });

  it('a 402 stays a 402 for a stored AI image with no credit left', async () => {
    const user = await createUser('free');
    const asset = await insertAsset(user.id, { kind: 'cover', createdAt: Date.now() });
    expect(await chargeRender(env.DB, user, aiCharge(user.id, asset.id, asset.r2_key), Date.now(), { fromAllowance: false })).toMatchObject({ status: 'quota_exceeded' });
  });

  it('a charge without markAsset (cards, email images, charts) runs no statement that reads ai_assets', async () => {
    const user = await createUser('starter');
    const seen: string[] = [];
    const db = new Proxy(env.DB, {
      get(target, prop) {
        if (prop === 'prepare') {
          return (sql: string) => {
            seen.push(sql);
            return target.prepare(sql);
          };
        }
        const value = Reflect.get(target, prop, target) as unknown;
        return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
      },
    });
    const card: RenderCharge = { cacheKey: `${user.id}:card-${crypto.randomUUID()}`, siteId: null, source: 'api', template: 'blog', width: 1200, height: 630, format: 'png', bytes: 3, r2Key: `r/${user.id}/x.png`, ttlMs: DAY_MS };
    expect(await chargeRender(db, user, card, Date.now())).toMatchObject({ status: 'charged' });
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.filter((sql) => sql.includes('ai_assets'))).toEqual([]);
  });
});
