// Deploy 3 of the owner's rollout (the AI image tools in production, prepared 2026-11-30): production has no
// Turnstile yet (no TURNSTILE_SITE_KEY in [env.production.vars], no TURNSTILE_SECRET_KEY), and every free AI
// preview needs a passed Turnstile check. So on a deployed Worker (ENVIRONMENT "production" here) without both
// values, the free previews fail closed: 503 not_configured, details.reason "turnstile_not_configured", whatever
// token is sent, before the token, the limits, the budgets or the model; /api/config says ai.free_previews: false
// so the pages can say so. The account routes (credits) never ask for Turnstile and keep working, and the
// approved numbers hold there: 1 credit per image, the Free plan's monthly images do not pay, the daily budgets
// of src/config.ts (200,000 and 20,000 estimated neurons) apply when no variable overrides them.
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { neuronBudgets } from '../src/ai/budget';
import { FREE_PREVIEWS_OFF_REASON, freePreviewsReady } from '../src/ai/limits';
import { mockAi } from '../src/ai/mock';
import { AI, DAY_MS } from '../src/config';
import { all, first } from '../src/db/client';
import type { Env } from '../src/types';
import { COVER_PREVIEW, PREVIEW_BODY, QR_PREVIEW, addTopup, mockOutbound, postAccount, postTool, resetAi, type Outbound } from './ai-helpers';
import { apiKeyFor, bearer, call, createUser, errorOf, sessionCookieFor, usageOf } from './app-helpers';

let outbound: Outbound;
beforeEach(() => {
  resetAi();
  outbound = mockOutbound();
});
afterEach(() => vi.restoreAllMocks());

const SITE_KEY = '0x4AAAAAAAproductionsitekey';
/** A deployed Worker as production runs it before Ahmad's Turnstile keys: AI on, no Turnstile value, no budget variable. */
const production: Env = {
  ...env,
  ENVIRONMENT: 'production',
  AI_ENABLED: 'true',
  TURNSTILE_SITE_KEY: undefined,
  TURNSTILE_SECRET_KEY: undefined,
  AI_DAILY_NEURON_BUDGET: undefined,
  AI_FREE_DAILY_NEURON_BUDGET: undefined,
};
const QR_BODY = { url: 'https://example.com/menu', style: 'geometric', turnstile_token: 't' };

const freeCounts = () => all<{ bucket: string }>(env.DB, "SELECT bucket FROM tool_usage WHERE bucket LIKE 'ai-free%' OR bucket LIKE 'ai-neurons:free:%'");

describe('free AI previews without Turnstile (production before the keys)', () => {
  it('answer 503 not_configured, with or without a token, before anything is checked, counted or drawn', async () => {
    const before = (await freeCounts()).length;
    const bodies: Array<[string, Record<string, unknown>]> = [
      [COVER_PREVIEW, PREVIEW_BODY],
      [COVER_PREVIEW, { ...PREVIEW_BODY, turnstile_token: undefined }],
      [COVER_PREVIEW, { ...PREVIEW_BODY, turnstile_token: 'not-configured' }],
      [QR_PREVIEW, QR_BODY],
      [QR_PREVIEW, { ...QR_BODY, turnstile_token: undefined }],
    ];
    for (const [path, body] of bodies) {
      const response = await postTool(path, body, { bindings: production });
      expect(response.status, `${path} ${JSON.stringify(body)}`).toBe(503);
      const error = await errorOf(response);
      expect(error.code).toBe('not_configured');
      expect(error.details).toEqual({ reason: FREE_PREVIEWS_OFF_REASON });
      // A true message: free previews need the check, which is not set up; credits still work.
      expect(error.message).toBe(
        'Free AI previews are not available on this site yet: each one needs the check that you are a person, which is not set up here yet. Signed in, you can still make full-size AI images with credits.',
      );
    }
    expect(FREE_PREVIEWS_OFF_REASON).toBe('turnstile_not_configured');
    // No model call, no Turnstile call, no outside resolver asked for the QR link, nothing counted.
    expect(mockAi.generateCalls).toBe(0);
    expect(mockAi.checkCalls).toBe(0);
    expect(outbound.turnstile).toBe(0);
    expect(outbound.resolved).toEqual([]);
    expect((await freeCounts()).length).toBe(before);
    expect(await first(env.DB, "SELECT 1 AS found FROM ai_assets WHERE kind = 'preview' AND owner_id IS NULL AND created_at > ?1", Date.now() - 60_000)).toBeNull();
  });

  it('stay off with only one of the two values: the site key without the secret, or the secret without the site key', async () => {
    for (const bindings of [
      { ...production, TURNSTILE_SITE_KEY: SITE_KEY },
      { ...production, TURNSTILE_SECRET_KEY: 'a-secret-without-its-site-key' },
      { ...production, TURNSTILE_SITE_KEY: '  ', TURNSTILE_SECRET_KEY: 'secret' },
    ]) {
      expect(freePreviewsReady(bindings)).toBe(false);
      const response = await postTool(COVER_PREVIEW, PREVIEW_BODY, { bindings });
      expect(response.status).toBe(503);
      expect((await errorOf(response)).details).toEqual({ reason: FREE_PREVIEWS_OFF_REASON });
    }
    expect(outbound.turnstile).toBe(0);
    expect(mockAi.generateCalls).toBe(0);
  });

  it('come back with both values: each needs a token Cloudflare accepts', async () => {
    const ready: Env = { ...production, TURNSTILE_SITE_KEY: SITE_KEY, TURNSTILE_SECRET_KEY: 'secret' };
    expect(freePreviewsReady(ready)).toBe(true);
    const missing = await postTool(COVER_PREVIEW, { ...PREVIEW_BODY, turnstile_token: undefined }, { bindings: ready });
    expect(missing.status).toBe(403);
    expect((await errorOf(missing)).details).toEqual({ site_key: SITE_KEY });
    outbound.turnstilePasses = false;
    expect((await postTool(COVER_PREVIEW, PREVIEW_BODY, { bindings: ready })).status).toBe(403);
    expect(mockAi.generateCalls).toBe(0);
    outbound.turnstilePasses = true;
    expect((await postTool(COVER_PREVIEW, PREVIEW_BODY, { bindings: ready })).status).toBe(200);
    expect(outbound.turnstile).toBe(2);
  });

  it('are what /api/config says: ai.free_previews false without both values, true with both (and locally)', async () => {
    const aiOf = async (bindings: Env) => ((await (await call('/api/config', {}, bindings)).json()) as { ai: Record<string, unknown> }).ai;
    expect(await aiOf(production)).toMatchObject({ enabled: true, turnstile_site_key: null, free_previews: false });
    expect(await aiOf({ ...production, TURNSTILE_SITE_KEY: SITE_KEY })).toMatchObject({ turnstile_site_key: SITE_KEY, free_previews: false });
    expect(await aiOf({ ...production, TURNSTILE_SITE_KEY: SITE_KEY, TURNSTILE_SECRET_KEY: 'secret' })).toMatchObject({ free_previews: true });
    // wrangler dev and the tests: any token passes without a secret.
    expect(await aiOf(env)).toMatchObject({ free_previews: true });
    // Off: only enabled: false, as before.
    expect(await aiOf({ ...production, AI_ENABLED: 'false' })).toEqual({ enabled: false });
  });
});

describe('paid AI images without Turnstile (production before the keys)', () => {
  it('a Starter cover and QR code (session) and a Pro cover (API key) work, 1 credit each, with no Turnstile call', async () => {
    const starter = await createUser('starter');
    const cookie = await sessionCookieFor(starter.id);
    const cover = await postAccount({ cookie }, 'covers', { title: 'Plan a garden', style: 'geometric' }, production);
    expect(cover.status, await cover.clone().text()).toBe(200);
    expect(((await cover.json()) as { credits_used: number }).credits_used).toBe(AI.creditsPerImage);
    const qr = await postAccount({ cookie }, 'qr', { url: 'https://example.com/menu', style: 'geometric' }, production);
    expect(qr.status, await qr.clone().text()).toBe(200);
    expect(((await qr.json()) as { credits_used: number }).credits_used).toBe(AI.creditsPerImage);
    expect((await usageOf(starter.id)).used).toBe(2 * AI.creditsPerImage);

    const pro = await createUser('pro');
    const key = await apiKeyFor(pro.id);
    const api = await postAccount({ key: key.secret }, 'covers', { title: 'Weekly notes', style: 'grain-minimal' }, production);
    expect(api.status, await api.clone().text()).toBe(200);
    expect((await usageOf(pro.id)).used).toBe(AI.creditsPerImage);
    expect(outbound.turnstile).toBe(0);
  });

  it('the Free plan\'s monthly images do not pay (402 ai_credits_required); top-up images do', async () => {
    expect(AI.freePlanAllowance).toBe(false);
    const free = await createUser('free');
    const cookie = await sessionCookieFor(free.id);
    const refused = await postAccount({ cookie }, 'covers', { title: 'Free', style: 'geometric' }, production);
    expect(refused.status).toBe(402);
    expect((await errorOf(refused)).code).toBe('ai_credits_required');
    expect(mockAi.generateCalls).toBe(0);
    await addTopup(free.id, 1);
    const paid = await postAccount({ cookie }, 'covers', { title: 'Free', style: 'geometric' }, production);
    expect(paid.status, await paid.clone().text()).toBe(200);
    expect(await usageOf(free.id)).toMatchObject({ used: 0, topup_remaining: 0 });
  });

  it('a bad API key answers 401 on /v1/ai/covers while AI is on (503 while it is off); /v1/ai/usage is no route', async () => {
    const bad = { method: 'POST', headers: { 'content-type': 'application/json', ...bearer('ltc_live_not_a_real_key') }, body: '{}' };
    const on = await call('/v1/ai/covers', bad, production);
    expect(on.status).toBe(401);
    expect((await errorOf(on)).code).toBe('invalid_api_key');
    const off = await call('/v1/ai/covers', bad, { ...production, AI_ENABLED: 'false' });
    expect(off.status).toBe(503);
    expect((await errorOf(off)).code).toBe('not_configured');
    // GET /v1/ai/usage is not an AI route: 404 while AI is on, the switch's 503 while off. The account's usage is GET /v1/usage.
    const usageOn = await call('/v1/ai/usage', { headers: bearer('ltc_live_not_a_real_key') }, production);
    expect(usageOn.status).toBe(404);
    expect((await call('/v1/ai/usage', { headers: bearer('ltc_live_not_a_real_key') }, { ...production, AI_ENABLED: 'false' })).status).toBe(503);
    expect((await call('/v1/usage', { headers: bearer('ltc_live_not_a_real_key') }, production)).status).toBe(401);
  });

  it('the daily budgets are the approved 200,000 and 20,000 estimated neurons when no variable overrides them (about $2.20 a day at $0.011 per 1,000)', () => {
    expect(neuronBudgets(production)).toEqual({ all: 200_000, free: 20_000 });
    expect(neuronBudgets({ AI_DAILY_NEURON_BUDGET: '20000', AI_FREE_DAILY_NEURON_BUDGET: '2000' })).toEqual({ all: 20_000, free: 2_000 });
    expect((AI.dailyNeuronBudget / 1000) * 0.011).toBeCloseTo(2.2, 10);
    expect([AI.freePreviewsPerIpPerDay, AI.maxImagesPerAccountPerDay, AI.creditsPerImage]).toEqual([3, 100, 1]);
    expect(DAY_MS).toBe(86_400_000);
  });
});
