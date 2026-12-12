// A Workers AI call that answered is billed by Cloudflare whatever it answered (src/ai/provider.ts
// BilledModelError): an answer the provider cannot use (no image, not base64, neither JPEG nor PNG)
// still answers 502 ai_unavailable and charges no credit, but its estimated neurons count against the
// daily budgets, the account's daily image stays counted, and a free preview is not given back. So
// the daily cap still switches AI off (503 ai_busy) if the model's answers stop being readable. A check
// call that ran out of time after a good generation counts its estimate too.
//
// Also here: in production, Cloudflare's documented Turnstile test values count as no value
// (src/ai/limits.ts freePreviewsReady), so free previews stay off until real keys are set.
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FREE_PREVIEWS_OFF_REASON, freePreviewsReady } from '../src/ai/limits';
import { mockAi } from '../src/ai/mock';
import { aiHoldRange } from '../src/ai/service';
import { AI, AI_MODELS, DAY_MS } from '../src/config';
import { all, first, run } from '../src/db/client';
import type { Env } from '../src/types';
import { COVER_PREVIEW, PREVIEW_BODY, QR_PREVIEW, addTopup, mockOutbound, postAccount, postTool, resetAi, type Outbound } from './ai-helpers';
import { call, createUser, errorOf, sessionCookieFor, usageOf } from './app-helpers';

let outbound: Outbound;
beforeEach(async () => {
  resetAi();
  outbound = mockOutbound();
  await run(env.DB, "DELETE FROM tool_usage WHERE bucket LIKE 'ai-neurons:%' OR bucket LIKE 'ai-budget-alarm:%'");
});
afterEach(() => vi.restoreAllMocks());

const day = (): number => Math.floor(Date.now() / DAY_MS);
const count = async (bucket: string): Promise<number> => (await first<{ count: number }>(env.DB, 'SELECT count FROM tool_usage WHERE bucket = ?1', bucket))?.count ?? 0;
const neuronsAll = (): Promise<number> => count(`ai-neurons:all:${day()}`);
const accountImages = (userId: string): Promise<number> => count(`ai-images:${userId}:${day()}`);

/** What one cover background reserves: the generation (1216 x 640, one started megapixel) and its check, rounded up. */
const PER_COVER = Math.ceil(AI_MODELS[AI.model].neuronsPerOutputMegapixel) + Math.ceil(AI.outputCheck.estimatedNeurons);

type Answer = 'webp' | 'no-image' | 'not-base64';

/** An AI binding whose image model answers `answer` (and counts its runs); the check model passes every image. */
function stubAi(answer: Answer): { binding: Env['AI']; runs: { image: number; check: number } } {
  const runs = { image: 0, check: 0 };
  const binding = {
    run: async (model: string) => {
      if (model === AI.outputCheck.model) {
        runs.check++;
        return { response: JSON.stringify(Object.fromEntries(AI.outputCheck.rejectWhen.map((flag) => [flag, false]))) };
      }
      runs.image++;
      if (answer === 'no-image') return { result: 'done' };
      if (answer === 'not-base64') return { image: '%%% not base64 %%%' };
      // A WebP file (RIFF....WEBPVP8 ): an image, but not one the provider takes.
      return { image: btoa('RIFF\u0000\u0000\u0000\u0000WEBPVP8 \u0000\u0000\u0000\u0000') };
    },
  };
  return { binding: binding as unknown as Env['AI'], runs };
}

const workersAi = (binding: Env['AI'], extra: Partial<Env> = {}): Env => ({ ...env, AI_PROVIDER: 'workers-ai', AI: binding, ...extra }) as Env;

describe('a model call that answered with something unusable is counted as spent', () => {
  for (const answer of ['webp', 'no-image', 'not-base64'] as const) {
    it(`${answer}: 502 ai_unavailable, no credit taken, the estimate counted, the account's image counted`, async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const { binding, runs } = stubAi(answer);
      const user = await createUser('starter');
      const before = await neuronsAll();
      const response = await postAccount({ cookie: await sessionCookieFor(user.id) }, 'covers', { title: 'Unreadable', style: 'geometric' }, workersAi(binding));
      expect(response.status).toBe(502);
      const error = await errorOf(response);
      expect(error.code).toBe('ai_unavailable');
      // The answer never says it was billed: that is ours to count, not the customer's to pay.
      expect(error.details).toBeUndefined();
      expect(runs).toEqual({ image: 1, check: 0 });
      expect((await neuronsAll()) - before).toBe(PER_COVER);
      expect(await accountImages(user.id)).toBe(1);
      expect((await usageOf(user.id)).used).toBe(0);
    });
  }

  it('the daily budget then switches the AI tools off: 503 ai_busy, with no model call and no credit taken', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { binding, runs } = stubAi('webp');
    const bindings = workersAi(binding, { AI_DAILY_NEURON_BUDGET: '1000' });
    const user = await createUser('free');
    await addTopup(user.id, 1);
    const cookie = await sessionCookieFor(user.id);
    const codes: string[] = [];
    for (let i = 0; i < 10; i++) {
      const response = await postAccount({ cookie }, 'covers', { title: `Unreadable ${i}`, style: 'geometric' }, bindings);
      codes.push(`${response.status} ${(await errorOf(response)).code}`);
    }
    // 1000 neurons hold 6 reservations of 155; the 7th does not fit.
    const fits = Math.floor(1000 / PER_COVER);
    expect(fits).toBe(6);
    expect(codes).toEqual([...Array.from({ length: fits }, () => '502 ai_unavailable'), ...Array.from({ length: 10 - fits }, () => '503 ai_busy')]);
    expect(runs.image).toBe(fits);
    expect(await neuronsAll()).toBe(fits * PER_COVER);
    expect(await accountImages(user.id)).toBe(fits);
    // Nothing charged, and no credit hold left behind.
    expect((await usageOf(user.id)).topup_remaining).toBe(1);
    const { from, to } = aiHoldRange(user.id);
    expect(await all(env.DB, 'SELECT bucket FROM tool_usage WHERE bucket > ?1 AND bucket < ?2', from, to)).toEqual([]);
    // 930 of 1000 counted: the 80% alert went out, as for any spend.
    expect(outbound.emails.map((email) => email.subject)).toEqual(['Link To Card: all AI images at 80% of the daily AI budget']);
  });

  it('a free preview is not given back for it: the 3 previews a day run out after 3 unusable answers', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { binding, runs } = stubAi('webp');
    // The per-client limits counted, as in production.
    const bindings = { ...workersAi(binding), RATE_LIMITS_DISABLED: undefined } as Env;
    const ip = '203.0.113.77';
    const codes: string[] = [];
    for (let i = 0; i < AI.freePreviewsPerIpPerDay + 1; i++) {
      const response = await postTool(COVER_PREVIEW, { ...PREVIEW_BODY, title: `Preview ${i}` }, { ip, bindings });
      codes.push(`${response.status} ${(await errorOf(response)).code}`);
    }
    expect(codes).toEqual([...Array.from({ length: AI.freePreviewsPerIpPerDay }, () => '502 ai_unavailable'), '429 rate_limited']);
    expect(runs.image).toBe(AI.freePreviewsPerIpPerDay);
    expect(await count(`ai-neurons:free:${day()}`)).toBe(AI.freePreviewsPerIpPerDay * PER_COVER);
  });
});

describe('the output check after a good generation', () => {
  it('a check that ran out of time counts its estimate as well as the generation\'s', async () => {
    const user = await createUser('starter');
    const before = await neuronsAll();
    mockAi.nextCheckAnswers.push('timeout');
    const response = await postAccount({ cookie: await sessionCookieFor(user.id) }, 'covers', { title: 'Slow check', style: 'geometric' });
    expect(response.status).toBe(504);
    expect((await errorOf(response)).code).toBe('ai_timeout');
    expect((await neuronsAll()) - before).toBe(PER_COVER);
    expect(await accountImages(user.id)).toBe(1);
    expect((await usageOf(user.id)).used).toBe(0);
  });

  it('a check that failed after a good generation does not give the free preview back', async () => {
    const bindings = { ...env, RATE_LIMITS_DISABLED: undefined } as Env;
    const ip = '203.0.113.78';
    for (let i = 0; i < AI.freePreviewsPerIpPerDay; i++) {
      mockAi.nextCheckAnswers.push(i % 2 === 0 ? 'error' : 'timeout');
      const response = await postTool(COVER_PREVIEW, { ...PREVIEW_BODY, title: `Checked ${i}` }, { ip, bindings });
      expect(response.status).toBe(i % 2 === 0 ? 502 : 504);
    }
    expect((await postTool(COVER_PREVIEW, PREVIEW_BODY, { ip, bindings })).status).toBe(429);
    expect(mockAi.generateCalls).toBe(AI.freePreviewsPerIpPerDay);
  });

  it('a free preview that failed after the model ran says that it still counts, and does not say "try again"; the same page then answers 429', async () => {
    const bindings = { ...env, RATE_LIMITS_DISABLED: undefined } as Env;
    const ip = '203.0.113.80';
    const page = 'https://example.com/counted-page';
    for (const [answer, status] of [['error', 502], ['timeout', 504]] as const) {
      mockAi.nextCheckAnswers.push(answer);
      const failed = await postTool(COVER_PREVIEW, { ...PREVIEW_BODY, url: `${page}/${answer}` }, { ip, bindings });
      expect(failed.status).toBe(status);
      const error = await errorOf(failed);
      expect(error.message).toContain("This still counts as today's free preview for this page, because the image model ran. Nothing was charged.");
      expect(error.message).not.toMatch(/try again/i);
      const again = await postTool(COVER_PREVIEW, { ...PREVIEW_BODY, url: `${page}/${answer}` }, { ip, bindings });
      expect(again.status).toBe(429);
      expect((await errorOf(again)).message).toContain("You have used today's free preview for this page.");
    }
    // Without a page (title only), it counts against the previews of the day.
    mockAi.nextCheckAnswers.push('error');
    const noPage = await postTool(COVER_PREVIEW, PREVIEW_BODY, { ip: '203.0.113.81', bindings });
    expect((await errorOf(noPage)).message).toContain("This still counts as one of today's free previews, because the image model ran.");
    // An unclean image of a QR preview: the link's preview of the day.
    mockAi.nextCheckAnswers.push({ nudity: true }, { nudity: true });
    const qr = await postTool(QR_PREVIEW, { url: 'https://example.com/qr-counted', style: 'geometric', turnstile_token: 'test-token' }, { ip: '203.0.113.82', bindings });
    expect(qr.status).toBe(422);
    const qrError = await errorOf(qr);
    expect(qrError.code).toBe('unclean_output');
    expect(qrError.message).toBe("The generated image did not pass our image check twice. This still counts as today's free preview for this link, because the image model ran. Nothing was charged.");
  });

  it('a model that refused (3030) costs nothing, and the free preview is given back as before', async () => {
    const bindings = { ...env, RATE_LIMITS_DISABLED: undefined } as Env;
    const ip = '203.0.113.79';
    const before = await neuronsAll();
    for (let i = 0; i < AI.freePreviewsPerIpPerDay; i++) mockAi.failNextGenerate.push('flagged');
    for (let i = 0; i < AI.freePreviewsPerIpPerDay; i++) expect((await postTool(COVER_PREVIEW, { ...PREVIEW_BODY, title: `Flagged ${i}` }, { ip, bindings })).status).toBe(422);
    expect((await postTool(COVER_PREVIEW, PREVIEW_BODY, { ip, bindings })).status).toBe(200);
    expect((await neuronsAll()) - before).toBe(PER_COVER);
  });
});

describe('Turnstile test values in production', () => {
  const REAL_SITE_KEY = '0x4AAAAAAAproductionsitekey';
  const REAL_SECRET = '0x4AAAAAAAproductionsecretvalue000';
  const TEST_SITE_KEYS = ['1x00000000000000000000AA', '2x00000000000000000000AB', '1x00000000000000000000BB', '2x00000000000000000000BB', '3x00000000000000000000FF'];
  const TEST_SECRETS = ['1x0000000000000000000000000000000AA', '2x0000000000000000000000000000000AA', '3x0000000000000000000000000000000AA'];
  const ready = (environment: string, siteKey: string | undefined, secret: string | undefined): boolean =>
    freePreviewsReady({ ENVIRONMENT: environment, TURNSTILE_SITE_KEY: siteKey, TURNSTILE_SECRET_KEY: secret } as Env);

  it('count as no value in production: free previews stay off', () => {
    expect(ready('production', REAL_SITE_KEY, REAL_SECRET)).toBe(true);
    for (const siteKey of TEST_SITE_KEYS) expect(ready('production', siteKey, REAL_SECRET), siteKey).toBe(false);
    for (const secret of TEST_SECRETS) expect(ready('production', REAL_SITE_KEY, secret), secret).toBe(false);
    expect(ready('production', ` ${TEST_SITE_KEYS[0]} `, REAL_SECRET)).toBe(false);
  });

  it('keep working on staging (and locally)', () => {
    expect(ready('staging', TEST_SITE_KEYS[0], TEST_SECRETS[0])).toBe(true);
    expect(ready('staging', TEST_SITE_KEYS[4], TEST_SECRETS[2])).toBe(true);
    expect(ready('test', undefined, undefined)).toBe(true);
  });

  it('a production preview with the test values answers 503 not_configured before Turnstile, and /api/config says free_previews false', async () => {
    const production = { ...env, ENVIRONMENT: 'production', AI_ENABLED: 'true', TURNSTILE_SITE_KEY: TEST_SITE_KEYS[0], TURNSTILE_SECRET_KEY: TEST_SECRETS[0] } as Env;
    const response = await postTool(COVER_PREVIEW, PREVIEW_BODY, { bindings: production });
    expect(response.status).toBe(503);
    expect((await errorOf(response)).details).toEqual({ reason: FREE_PREVIEWS_OFF_REASON });
    expect(outbound.turnstile).toBe(0);
    expect(mockAi.generateCalls).toBe(0);
    const config = (await (await call('/api/config', {}, production)).json()) as { ai: { free_previews: boolean } };
    expect(config.ai.free_previews).toBe(false);
  });
});
