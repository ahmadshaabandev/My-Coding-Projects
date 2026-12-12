// The owner's decisions of 2026-11-28 on the AI tools (decisions 1 to 4):
//
//   1  the Free plan's monthly images never pay for AI images (already so; confirmed here once more)
//   2  POST /api/ai/uploads needs a Starter or Pro plan, or unexpired top-up credits (402
//      ai_credits_required before the image check, nothing charged), and AI.maxUploadsPerAccountPerDay
//      uploads per account per UTC day reach the check (429 after; a refused upload counts)
//   3  AI.maxImagesPerAccountPerDay generated images per account per UTC day (tests/ai-covers.test.ts,
//      tests/review-ai.test.ts R-AI-3)
//   4  the one retry happens only when the output check refuses the image; Workers AI's 3030, errors
//      and timeouts of either call get none. Every generation, refused first image, passed retry and
//      refused retry is counted per UTC day and kind (tool_usage "ai-check:...") and each refusal is
//      one structured console.log line
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkLogBucket, type CheckEvent, type CheckKind } from '../src/ai/budget';
import { mockAi } from '../src/ai/mock';
import { PLANS } from '../src/billing/plans';
import { AI, DAY_MS } from '../src/config';
import { first, run } from '../src/db/client';
import { encodePng } from '../src/render/png-writer';
import type { UserRow } from '../src/types';
import { COVER_PREVIEW, PREVIEW_BODY, addTopup, mockOutbound, postAccount, postTool, resetAi } from './ai-helpers';
import { ORIGIN, apiKeyFor, call, createUser, errorOf, sessionCookieFor, setUsed, usageOf } from './app-helpers';

beforeEach(() => {
  resetAi();
  mockOutbound();
});
afterEach(() => vi.restoreAllMocks());

const day = (): number => Math.floor(Date.now() / DAY_MS);
const count = async (bucket: string): Promise<number> => (await first<{ count: number }>(env.DB, 'SELECT count FROM tool_usage WHERE bucket = ?1', bucket))?.count ?? 0;
const uploadsBucket = (userId: string): string => `ai-uploads:${userId}:${day()}`;

async function account(plan: 'free' | 'starter' | 'pro'): Promise<{ user: UserRow; cookie: string }> {
  const user = await createUser(plan);
  return { user, cookie: await sessionCookieFor(user.id) };
}

/** Uploads made so far: each upload is of other bytes (the same bytes again answer the earlier upload, tests/ai-bulk-start.test.ts). */
let uploads = 0;

async function upload(cookie: string): Promise<Response> {
  const shade = 255 - (uploads++ % 200);
  const png = await encodePng({ data: new Uint8Array(120 * 40 * 4).fill(shade), width: 120, height: 40 });
  const form = new FormData();
  form.append('file', new Blob([png], { type: 'image/png' }), 'logo.png');
  form.append('purpose', 'logo');
  form.append('rights_confirmed', 'true');
  return call('/api/ai/uploads', { method: 'POST', headers: { cookie, origin: ORIGIN }, body: form });
}

describe('decision 1: the Free plan stays, and its monthly images do not pay for AI images', () => {
  it('a Free account with monthly images left gets 402 ai_credits_required for a cover; a top-up pays', async () => {
    expect(AI.freePlanAllowance).toBe(false);
    const free = await account('free');
    expect((await usageOf(free.user.id)).remaining).toBe(PLANS.free.monthlyImages);
    const refused = await postAccount({ cookie: free.cookie }, 'covers', { title: 'Free', style: 'geometric' });
    expect(refused.status).toBe(402);
    expect((await errorOf(refused)).code).toBe('ai_credits_required');
    expect(mockAi.generateCalls).toBe(0);
    await addTopup(free.user.id, 1);
    expect((await postAccount({ cookie: free.cookie }, 'covers', { title: 'Free', style: 'geometric' })).status).toBe(200);
    expect(await usageOf(free.user.id)).toMatchObject({ used: 0, topup_remaining: 0 });
  });
});

describe('decision 2: logo uploads need a paid plan or credits, and a daily limit per account', () => {
  it('refuses a Free account without top-up images with 402 ai_credits_required before the check, counting nothing', async () => {
    const free = await account('free');
    const response = await upload(free.cookie);
    expect(response.status).toBe(402);
    const error = await errorOf(response);
    expect(error.code).toBe('ai_credits_required');
    expect(error.message).toContain('Uploading a logo needs a Starter or Pro plan, or top-up images');
    expect(mockAi.checkCalls).toBe(0);
    expect(await count(uploadsBucket(free.user.id))).toBe(0);
    // An expired top-up does not count.
    await addTopup(free.user.id, 5, Date.now() - 400 * DAY_MS);
    expect((await upload(free.cookie)).status).toBe(402);
    expect(mockAi.checkCalls).toBe(0);
  });

  it('lets a Free account with top-up images, and Starter and Pro (even with no images left), upload for no credit', async () => {
    const free = await account('free');
    await addTopup(free.user.id, 1);
    const starter = await account('starter');
    await setUsed(starter.user, PLANS.starter.monthlyImages);
    const pro = await account('pro');
    for (const who of [free, starter, pro]) {
      const before = await usageOf(who.user.id);
      const response = await upload(who.cookie);
      expect(response.status, who.user.plan).toBe(200);
      const after = await usageOf(who.user.id);
      expect([after.used, after.topup_remaining], who.user.plan).toEqual([before.used, before.topup_remaining]);
      expect(await count(uploadsBucket(who.user.id)), who.user.plan).toBe(1);
    }
    expect(mockAi.checkCalls).toBe(3);
  });

  it('counts each upload before the check, refused ones included, and answers 429 with retry-after at the limit', async () => {
    const starter = await account('starter');
    await run(env.DB, 'INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, ?2, ?3)', uploadsBucket(starter.user.id), AI.maxUploadsPerAccountPerDay - 2, (day() + 2) * DAY_MS);
    // A logo the check refuses still counts.
    mockAi.nextCheckAnswers.push({ human_face: true });
    const refused = await upload(starter.cookie);
    expect(refused.status).toBe(422);
    expect((await errorOf(refused)).code).toBe('upload_refused');
    expect((await upload(starter.cookie)).status).toBe(200);
    expect(await count(uploadsBucket(starter.user.id))).toBe(AI.maxUploadsPerAccountPerDay);
    const checks = mockAi.checkCalls;

    const limited = await upload(starter.cookie);
    expect(limited.status).toBe(429);
    expect(limited.headers.get('retry-after')).toMatch(/^\d+$/);
    const error = await errorOf(limited);
    expect(error.code).toBe('rate_limited');
    expect(error.details).toMatchObject({ limit: AI.maxUploadsPerAccountPerDay, period_seconds: DAY_MS / 1000 });
    expect(mockAi.checkCalls).toBe(checks);
    expect(await count(uploadsBucket(starter.user.id))).toBe(AI.maxUploadsPerAccountPerDay);
  });

  it('gives the count back when the check never answered, and counts the check against the daily neuron budget', async () => {
    const starter = await account('starter');
    const neurons = `ai-neurons:all:${day()}`;
    const spentBefore = await count(neurons);
    expect((await upload(starter.cookie)).status).toBe(200);
    expect((await count(neurons)) - spentBefore).toBe(Math.ceil(AI.outputCheck.estimatedNeurons));
    mockAi.nextCheckAnswers.push('timeout');
    const timedOut = await upload(starter.cookie);
    expect(timedOut.status).toBe(504);
    mockAi.nextCheckAnswers.push('error');
    expect((await upload(starter.cookie)).status).toBe(502);
    expect(await count(uploadsBucket(starter.user.id))).toBe(1);
  });
});

describe('decision 4: the single retry, only after the output check refuses, and its log', () => {
  const KINDS: CheckKind[] = ['cover', 'header', 'qr'];
  const EVENTS: CheckEvent[] = ['generated', 'first_refused', 'retry_passed', 'retry_refused'];
  async function counters(): Promise<Record<string, number>> {
    const out: Record<string, number> = {};
    for (const kind of KINDS) for (const event of EVENTS) out[`${kind}:${event}`] = await count(checkLogBucket(Date.now(), kind, event));
    return out;
  }
  /** What changed in the counters since `before`, without the zeros. */
  async function delta(before: Record<string, number>): Promise<Record<string, number>> {
    const after = await counters();
    return Object.fromEntries(Object.entries(after).map(([key, value]) => [key, value - before[key]!]).filter(([, value]) => value !== 0));
  }
  const refusals = (spy: { mock: { calls: unknown[][] } }): unknown[] => spy.mock.calls.map((args) => args[0]).filter((line) => (line as { event?: string })?.event === 'ai_check_refused');

  it('a refused first image is drawn once more; the retry that passes is counted, and the refusal is logged', async () => {
    const pro = await account('pro');
    const log = vi.spyOn(console, 'log');
    const before = await counters();
    mockAi.nextCheckAnswers.push({ readable_text: true });
    const response = await postAccount({ cookie: pro.cookie }, 'covers', { title: 'Retry once', style: 'geometric' });
    expect(response.status).toBe(200);
    expect(mockAi.generateCalls).toBe(2);
    expect(await delta(before)).toEqual({ 'cover:generated': 2, 'cover:first_refused': 1, 'cover:retry_passed': 1 });
    expect(refusals(log)).toEqual([{ event: 'ai_check_refused', kind: 'cover', attempt: 1, flags: ['readable_text'] }]);
  });

  it('a refused retry answers 422 unclean_output: both refusals counted and logged, an unreadable answer naming every flag', async () => {
    const pro = await account('pro');
    const log = vi.spyOn(console, 'log');
    const before = await counters();
    mockAi.nextCheckAnswers.push('unreadable', { nudity: true, brand_logo: true });
    const response = await postAccount({ cookie: pro.cookie }, 'covers', { title: 'Twice', style: 'geometric', size: 'header' });
    expect(response.status).toBe(422);
    expect((await errorOf(response)).code).toBe('unclean_output');
    expect(mockAi.generateCalls).toBe(2);
    expect(await delta(before)).toEqual({ 'header:generated': 2, 'header:first_refused': 1, 'header:retry_refused': 1 });
    expect(refusals(log)).toEqual([
      { event: 'ai_check_refused', kind: 'header', attempt: 1, flags: [...AI.outputCheck.rejectWhen] },
      { event: 'ai_check_refused', kind: 'header', attempt: 2, flags: AI.outputCheck.rejectWhen.filter((flag) => flag === 'brand_logo' || flag === 'nudity') },
    ]);
    expect((await usageOf(pro.user.id)).used).toBe(0);
  });

  it('nothing else draws a second image in one request: 3030, errors and timeouts of either model call', async () => {
    const pro = await account('pro');
    const cases: Array<[() => void, number, string, Record<string, number>]> = [
      [() => mockAi.failNextGenerate.push('flagged'), 422, 'content_flagged', {}],
      [() => mockAi.failNextGenerate.push('error'), 502, 'ai_unavailable', {}],
      [() => mockAi.failNextGenerate.push('timeout'), 504, 'ai_timeout', {}],
      [() => mockAi.nextCheckAnswers.push('error'), 502, 'ai_unavailable', { 'qr:generated': 1 }],
      [() => mockAi.nextCheckAnswers.push('timeout'), 504, 'ai_timeout', { 'qr:generated': 1 }],
    ];
    for (const [arrange, status, code, logged] of cases) {
      resetAi();
      arrange();
      const before = await counters();
      const response = await postAccount({ cookie: pro.cookie }, 'qr', { url: 'https://example.com/menu', style: 'geometric' });
      expect(response.status, code).toBe(status);
      expect((await errorOf(response)).code, code).toBe(code);
      expect(mockAi.generateCalls, code).toBe(1);
      expect(await delta(before), code).toEqual(logged);
    }
    expect((await usageOf(pro.user.id)).used).toBe(0);
  });

  it('counts free previews under their kind too, in rows kept AI.retryLogDays', async () => {
    const before = await counters();
    expect((await postTool(COVER_PREVIEW, PREVIEW_BODY)).status).toBe(200);
    expect(await delta(before)).toEqual({ 'cover:generated': 1 });
    const bucket = checkLogBucket(Date.now(), 'cover', 'generated');
    expect(bucket).toBe(`ai-check:${new Date(day() * DAY_MS).toISOString().slice(0, 10)}:cover:generated`);
    const row = (await first<{ expires_at: number }>(env.DB, 'SELECT expires_at FROM tool_usage WHERE bucket = ?1', bucket))!;
    expect(row.expires_at).toBe((day() + AI.retryLogDays) * DAY_MS);
  });
});

describe('verification of 2026-11-28: parallel requests', () => {
  it('uploads sent at once at the daily limit: exactly one reaches the check, the rest are 429', async () => {
    const starter = await account('starter');
    await run(env.DB, 'INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, ?2, ?3)', uploadsBucket(starter.user.id), AI.maxUploadsPerAccountPerDay - 1, (day() + 2) * DAY_MS);
    const responses = await Promise.all(Array.from({ length: 4 }, () => upload(starter.cookie)));
    expect(responses.map((response) => response.status).sort()).toEqual([200, 429, 429, 429]);
    expect(mockAi.checkCalls).toBe(1);
    expect(await count(uploadsBucket(starter.user.id))).toBe(AI.maxUploadsPerAccountPerDay);
  });

  it('covers sent at once: each generated image is counted once, and so is each refusal', async () => {
    const pro = await account('pro');
    const bucket = (event: CheckEvent): string => checkLogBucket(Date.now(), 'cover', event);
    const before = await Promise.all((['generated', 'first_refused', 'retry_passed'] as const).map((event) => count(bucket(event))));
    mockAi.nextCheckAnswers.push({ person_or_body: true });
    // Through /v1 with an API key: the tool pages' session route runs one cover per account at a time (src/ai/runs.ts).
    const key = (await apiKeyFor(pro.user.id)).secret;
    const responses = await Promise.all(Array.from({ length: 4 }, (_, i) => postAccount({ key }, 'covers', { title: `At once ${i}`, style: 'geometric' })));
    expect(responses.map((response) => response.status)).toEqual([200, 200, 200, 200]);
    expect(mockAi.generateCalls).toBe(5);
    const after = await Promise.all((['generated', 'first_refused', 'retry_passed'] as const).map((event) => count(bucket(event))));
    expect(after.map((value, i) => value - before[i]!)).toEqual([5, 1, 1]);
  });
});
