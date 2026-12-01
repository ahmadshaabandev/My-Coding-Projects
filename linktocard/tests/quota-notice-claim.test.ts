// The 90% / 100% usage notice after a committed charge (owner's decision of 2026-12-01: "do the code fix so a failed
// 90%/100% notice step logs and carries on instead of failing an already-paid request"). The notice is claimed after
// the take that charges the image has committed (src/lib/quota.ts chargeRender and chargeClaimedPdf, claimNotice); a
// D1 error on that claim used to throw, so a request whose image was counted, marked paid and served answered 500.
// Now the failed claim is logged and read as "not crossed": the request answers with its image, the image is counted
// once, and the next charge from the allowance past the threshold claims the notice and sends it, once. A D1 error on
// the take itself still throws, as before (the lost-answer case is intentional; terms draft 17b describes it).
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockAi } from '../src/ai/mock';
import { PLANS } from '../src/billing/plans';
import { DAY_MS } from '../src/config';
import { all, first } from '../src/db/client';
import { chargePdf, chargeRender, type ChargeResult, type PdfCharge, type RenderCharge } from '../src/lib/quota';
import type { UsagePeriodRow, UserRow } from '../src/types';
import { failingDb, lostAnswerDb, mockOutbound, postAccount, resetAi, type Outbound } from './ai-helpers';
import { bytesOf, call, createSite, createTemplate, createUser, isPng, sessionCookieFor, setUsed, signedPath, usageOf } from './app-helpers';

let outbound: Outbound;
let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  resetAi();
  outbound = mockOutbound();
  logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

const FREE = PLANS.free.monthlyImages;
const STARTER = PLANS.starter.monthlyImages;

/** The claim of the 90% notice (src/lib/quota.ts CLAIM_NOTIFIED_90_SQL), of the 100% one, and the allowance take. */
const is90Claim = (sql: string): boolean => sql.includes('SET notified_90 =');
const isNoticeClaim = (sql: string): boolean => is90Claim(sql) || sql.includes('SET notified_100 =');
const isAllowanceTake = (sql: string): boolean => sql.includes('SET used = used + 1');

let keySeq = 0;
function render(overrides: Partial<RenderCharge> = {}): RenderCharge {
  const cacheKey = overrides.cacheKey ?? `ck_notice${++keySeq}`;
  return { cacheKey, siteId: null, source: 'og', template: 'blog', width: 1200, height: 630, format: 'png', bytes: 1234, r2Key: `renders/${cacheKey}.png`, ttlMs: 7 * DAY_MS, ...overrides };
}
function pdf(units: number): PdfCharge {
  const cacheKey = `pdf_notice${++keySeq}`;
  return { cacheKey, siteId: null, source: 'api', template: 'invoice', bytes: 4321, r2Key: `r/u/${cacheKey}.pdf`, ttlMs: 7 * DAY_MS, units };
}
function charged(result: ChargeResult): Extract<ChargeResult, { status: 'charged' }> {
  if (result.status !== 'charged') throw new Error(`expected a charge, got ${result.status}`);
  return result;
}

async function periodOf(user: UserRow): Promise<UsagePeriodRow> {
  const usage = await usageOf(user.id);
  return (await first<UsagePeriodRow>(env.DB, 'SELECT * FROM usage_periods WHERE user_id = ?1 AND period_start = ?2', user.id, usage.period_start))!;
}

/** The console.error lines of failed notice claims: a stable tag and the user id, never the email address. */
function claimLogs(user: UserRow): string[] {
  const lines = logged.mock.calls.map((args: unknown[]) => args.map(String).join(' '));
  for (const line of lines) expect(line).not.toContain(user.email);
  return lines.filter((line: string) => line.startsWith('quota_notice_claim_failed:') && line.includes(user.id));
}

const notices = (user: UserRow, percent: 90 | 100): Outbound['emails'] => outbound.emails.filter((mail) => mail.to === user.email && mail.subject.includes(`${percent}%`));

describe('chargeRender: a failed notice claim after a committed take', () => {
  it('returns charged, counts the image once, logs, and the next charge past 90% claims the notice once', async () => {
    const user = await createUser('free');
    await setUsed(user, FREE * 0.9 - 1);
    const result = charged(await chargeRender(failingDb(env.DB, is90Claim), user, render(), Date.now()));
    expect(result).toMatchObject({ chargedTo: 'plan', crossed90: false, crossed100: false, usage: { used: FREE * 0.9 } });
    expect(await periodOf(user)).toMatchObject({ used: FREE * 0.9, notified_90: 0, notified_100: 0 });
    expect(claimLogs(user)).toHaveLength(1);
    expect(claimLogs(user)[0]).toContain('90%');
    // Delayed, not lost: notified_90 is still below the allowance, so the next take past 90% claims it.
    expect(charged(await chargeRender(env.DB, user, render(), Date.now()))).toMatchObject({ crossed90: true, crossed100: false, usage: { used: FREE * 0.9 + 1 } });
    expect(charged(await chargeRender(env.DB, user, render(), Date.now()))).toMatchObject({ crossed90: false, crossed100: false });
    expect(await periodOf(user)).toMatchObject({ used: FREE * 0.9 + 2, notified_90: FREE, notified_100: 0 });
  });

  it('carries on when both claims fail on the image that reaches 100%: charged once, two log lines, no flag written', async () => {
    const user = await createUser('free');
    await setUsed(user, FREE - 1);
    const result = charged(await chargeRender(failingDb(env.DB, isNoticeClaim), user, render(), Date.now()));
    expect(result).toMatchObject({ chargedTo: 'plan', crossed90: false, crossed100: false, usage: { used: FREE } });
    expect(await periodOf(user)).toMatchObject({ used: FREE, notified_90: 0, notified_100: 0 });
    expect(claimLogs(user)).toHaveLength(2);
    expect(await all(env.DB, "SELECT cache_key FROM renders WHERE user_id = ?1 AND charged_to = 'plan'", user.id)).toHaveLength(1);
  });

  it('still throws when the take batch itself fails (before or after its commit), as before', async () => {
    const user = await createUser('free');
    await setUsed(user, FREE * 0.9 - 1);
    await expect(chargeRender(failingDb(env.DB, isAllowanceTake), user, render(), Date.now())).rejects.toThrow(/D1_ERROR/);
    expect((await usageOf(user.id)).used).toBe(FREE * 0.9 - 1);
    // The lost answer: the take committed, the answer is an error (the case terms draft 17b describes).
    await expect(chargeRender(lostAnswerDb(env.DB, isAllowanceTake), user, render(), Date.now())).rejects.toThrow(/D1_ERROR/);
    expect((await usageOf(user.id)).used).toBe(FREE * 0.9);
    expect(claimLogs(user)).toEqual([]);
  });
});

describe('chargePdf: a failed notice claim after a paid block', () => {
  it('returns charged, counts the block once, logs, and the next PDF past 90% claims the notice once', async () => {
    const user = await createUser('free');
    await setUsed(user, FREE * 0.9 - 2);
    const result = charged(await chargePdf(failingDb(env.DB, is90Claim), user, pdf(2), Date.now()));
    expect(result).toMatchObject({ chargedTo: 'plan', crossed90: false, usage: { used: FREE * 0.9 } });
    expect(await periodOf(user)).toMatchObject({ notified_90: 0 });
    expect(claimLogs(user)).toHaveLength(1);
    expect(charged(await chargePdf(env.DB, user, pdf(1), Date.now()))).toMatchObject({ crossed90: true, usage: { used: FREE * 0.9 + 1 } });
    expect(charged(await chargePdf(env.DB, user, pdf(1), Date.now()))).toMatchObject({ crossed90: false });
  });
});

describe('GET /v1/og: a failed notice claim', () => {
  it('answers 200 with the image, counts it once, logs, and the next image past 90% sends the notice once', async () => {
    const user = await createUser('free');
    const cookie = await sessionCookieFor(user.id);
    const site = await createSite(user.id);
    const templateId = await createTemplate(cookie);
    const card = (n: number): Promise<string> => signedPath(site, templateId, { title: 'Notice claim', n: String(n) });
    await setUsed(user, FREE * 0.9 - 1);

    const response = await call(await card(1), {}, { ...env, DB: failingDb(env.DB, is90Claim) });
    expect(response.status).toBe(200);
    expect(isPng(await bytesOf(response))).toBe(true);
    expect((await usageOf(user.id)).used).toBe(FREE * 0.9);
    const cacheKey = (response.headers.get('etag') ?? '').replaceAll('"', '');
    const row = await first<{ charged_to: string; r2_key: string }>(env.DB, 'SELECT charged_to, r2_key FROM renders WHERE cache_key = ?1', cacheKey);
    expect(row?.charged_to).toBe('plan');
    expect(await env.BUCKET.head(row!.r2_key)).not.toBeNull();
    expect(claimLogs(user)).toHaveLength(1);
    expect(notices(user, 90)).toEqual([]);

    // The same card again is served without a new charge.
    expect((await call(await card(1))).status).toBe(200);
    expect((await usageOf(user.id)).used).toBe(FREE * 0.9);

    expect((await call(await card(2))).status).toBe(200);
    expect(notices(user, 90)).toHaveLength(1);
    expect((await call(await card(3))).status).toBe(200);
    expect(notices(user, 90)).toHaveLength(1);
    expect((await usageOf(user.id)).used).toBe(FREE * 0.9 + 2);
  });
});

describe('POST /api/ai/covers: a failed notice claim', () => {
  it('answers 200 with the cover, served and listed, counted once, logs, and the next cover past 90% sends the notice once', async () => {
    const user = await createUser('starter');
    const cookie = await sessionCookieFor(user.id);
    await setUsed(user, STARTER * 0.9 - 1);

    const response = await postAccount({ cookie }, 'covers', { title: 'Notice claim', style: 'geometric' }, { ...env, DB: failingDb(env.DB, is90Claim) });
    expect(response.status).toBe(200);
    const cover = (await response.json()) as { id: string };
    expect((await usageOf(user.id)).used).toBe(STARTER * 0.9);
    expect(await first(env.DB, 'SELECT charged_to, credits_used FROM ai_assets WHERE id = ?1', cover.id)).toEqual({ charged_to: 'plan', credits_used: 1 });
    expect((await call(`/i/ai/${cover.id}.png`)).status).toBe(200);
    const listed = (await (await call('/api/ai/assets', { headers: { cookie } })).json()) as { assets: { id: string }[] };
    expect(listed.assets.map((asset) => asset.id)).toContain(cover.id);
    expect(claimLogs(user)).toHaveLength(1);
    expect(notices(user, 90)).toEqual([]);
    expect(mockAi.generateCalls).toBe(1);

    expect((await postAccount({ cookie }, 'covers', { title: 'Notice claim 2', style: 'geometric' })).status).toBe(200);
    expect(notices(user, 90)).toHaveLength(1);
    expect((await postAccount({ cookie }, 'covers', { title: 'Notice claim 3', style: 'geometric' })).status).toBe(200);
    expect(notices(user, 90)).toHaveLength(1);
    expect((await usageOf(user.id)).used).toBe(STARTER * 0.9 + 2);
  });
});
