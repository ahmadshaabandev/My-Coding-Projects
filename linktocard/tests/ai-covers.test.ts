// Tool 1 (AI-SPEC.md sections 4, 7, 8, 9) through the real Worker app with the mock provider: the
// kill switch, the free cover preview (Turnstile, per-client limits, text from a stored check),
// the final cover (credits from the Starter/Pro allowance or top-ups, never the Free allowance; the
// Free mark), nothing charged for a refused, flagged, unclean, failed or timed-out generation, the
// daily neuron budget and its alerts, uploads, serving from /i/ai/, the daily cleanup, account
// deletion and /api/config.
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockAi } from '../src/ai/mock';
import { AI, DAY_MS } from '../src/config';
import { all, first, run } from '../src/db/client';
import { runCleanup } from '../src/lib/cleanup';
import { encodePng } from '../src/render/png-writer';
import type { Env } from '../src/types';
import { COVER_PREVIEW, PREVIEW_BODY, QR_PREVIEW, addTopup, freshIp, limited, mockOutbound, pathOf, postAccount, postTool, resetAi, storeCheck, type Outbound } from './ai-helpers';
import { ORIGIN, apiKeyFor, bytesOf, call, createUser, dashboard, errorOf, isPng, pngDimensions, sessionCookieFor, setUsed, usageOf } from './app-helpers';
import { decodePng, diffPixels } from './helpers';

let outbound: Outbound;
beforeEach(() => {
  resetAi();
  outbound = mockOutbound();
});
afterEach(() => vi.restoreAllMocks());

interface PreviewJson {
  preview_id: string;
  image_url: string;
  width: number;
  height: number;
  expires_at: string;
  background_id: string;
  motif: string;
}

interface CoverJson {
  id: string;
  url: string;
  width: number;
  height: number;
  credits_used: number;
  meta_tags: string;
  background_id: string;
  usage: { used: number; topup_remaining: number };
}

async function preview(body: Record<string, unknown> = PREVIEW_BODY, options: { ip?: string; bindings?: Env } = {}): Promise<PreviewJson> {
  const response = await postTool(COVER_PREVIEW, body, options);
  expect(response.status, await response.clone().text()).toBe(200);
  return (await response.json()) as PreviewJson;
}

async function account(plan: 'free' | 'starter' | 'pro' = 'starter'): Promise<{ id: string; cookie: string }> {
  const user = await createUser(plan);
  return { id: user.id, cookie: await sessionCookieFor(user.id) };
}

const ledgerRows = (userId: string) => all<{ template: string; charged_to: string; r2_key: string }>(env.DB, 'SELECT template, charged_to, r2_key FROM renders WHERE user_id = ?1', userId);

describe('the kill switch', () => {
  const off: Env = { ...env, AI_ENABLED: 'false' };

  // What keeps working while off (reading, deleting, downloading, paid signed covers, the report form): tests/ai-switch-off.test.ts.
  it('answers 503 not_configured on every generating AI route before the account, the limits or the body', async () => {
    let pulled = false;
    const body = () =>
      new ReadableStream(
        {
          pull() {
            pulled = true;
            throw new Error('the body was read');
          },
        },
        { highWaterMark: 0 },
      );
    const routes: [string, string][] = [
      ['POST', COVER_PREVIEW],
      ['POST', QR_PREVIEW],
      // POST /api/tools/ai/report (it makes no image) keeps working while off: tests/ai-switch-off.test.ts.
      ['POST', '/api/tools/ai/anything'],
      ['GET', '/api/tools/ai/report'],
      ['POST', '/api/ai/covers'],
      ['POST', '/api/ai/qr'],
      ['POST', '/api/ai/uploads'],
      ['POST', '/api/ai/presets'],
      ['POST', '/api/ai/batches'],
      ['POST', '/v1/ai/covers'],
      ['POST', '/v1/ai/qr'],
      ['POST', '/v1/ai/batches/aib_x/resume'],
      ['POST', '/api/ai/anything'],
    ];
    for (const [method, path] of routes) {
      const response = await call(path, { method, headers: { 'content-type': 'application/json', origin: 'https://evil.example' }, body: method === 'POST' ? body() : undefined }, off);
      expect(response.status, `${method} ${path}`).toBe(503);
      expect((await errorOf(response)).code).toBe('not_configured');
    }
    expect(pulled).toBe(false);
    expect(mockAi.generateCalls).toBe(0);
    // Anything other than exactly "true" is off.
    expect((await postTool(COVER_PREVIEW, PREVIEW_BODY, { bindings: { ...env, AI_ENABLED: 'TRUE' } })).status).toBe(503);
    // The neighbours under /api/tools are unaffected.
    expect((await call('/api/tools/og-check', {}, off)).status).toBe(400);
  });

  it('/api/config says enabled: false, and the ai block when on', async () => {
    const offConfig = (await (await call('/api/config', {}, off)).json()) as { ai: unknown };
    expect(offConfig.ai).toEqual({ enabled: false });
    const on = (await (await call('/api/config', {}, { ...env, TURNSTILE_SITE_KEY: '1x00000000000000000000AA' })).json()) as { ai: Record<string, unknown> };
    expect(on.ai).toMatchObject({
      enabled: true,
      turnstile_site_key: '1x00000000000000000000AA',
      styles: Object.keys(AI.styles),
      free_previews_per_day: AI.freePreviewsPerIpPerDay,
      credits_per_image: 1,
      free_plan_allowance: false,
    });
    expect(on.ai.motifs).toEqual(['auto', ...Object.keys(AI.motifs)]);
  });
});

describe('free cover preview', () => {
  it('answers a marked 600 x 315 PNG kept 24 hours, and the background behind it', async () => {
    const before = Date.now();
    const json = await preview();
    expect(json).toMatchObject({ width: AI.previewCover.width, height: AI.previewCover.height, motif: 'leaves' });
    expect(Date.parse(json.expires_at) - before).toBeGreaterThanOrEqual(AI.freePreviewTtlMs - 1000);
    const image = await call(pathOf(json.image_url));
    expect(image.status).toBe(200);
    expect(image.headers.get('content-type')).toBe('image/png');
    const bytes = await bytesOf(image);
    expect(pngDimensions(bytes)).toEqual({ width: 600, height: 315 });
    // Stored in R2 at once, both private (background) and served (preview), without an owner.
    const rows = await all<{ id: string; kind: string; owner_id: string | null; r2_key: string; expires_at: number }>(env.DB, 'SELECT * FROM ai_assets WHERE id IN (?1, ?2)', json.preview_id, json.background_id);
    expect(rows.map((row) => row.kind).sort()).toEqual(['background', 'preview']);
    for (const row of rows) {
      expect(row.owner_id).toBeNull();
      expect(row.r2_key.startsWith('ai/free/')).toBe(true);
      expect(await env.BUCKET.head(row.r2_key)).not.toBeNull();
      expect(row.expires_at).toBeGreaterThan(before + AI.freePreviewTtlMs - 1000);
    }
    // The background is never served.
    expect((await call(`/i/ai/${json.background_id}.jpg`)).status).toBe(404);
    expect(mockAi.generateCalls).toBe(1);
    expect(mockAi.checkCalls).toBe(1);
  });

  it('needs a Turnstile token; with a secret, Cloudflare must accept it, before any model call', async () => {
    const missing = await postTool(COVER_PREVIEW, { ...PREVIEW_BODY, turnstile_token: undefined });
    expect(missing.status).toBe(403);
    expect((await errorOf(missing)).code).toBe('turnstile_failed');
    const withSecret: Env = { ...env, TURNSTILE_SECRET_KEY: '2x0000000000000000000000000000000AA', TURNSTILE_SITE_KEY: '2x00000000000000000000AB' };
    outbound.turnstilePasses = false;
    const refused = await postTool(COVER_PREVIEW, PREVIEW_BODY, { bindings: withSecret });
    expect(refused.status).toBe(403);
    expect((await errorOf(refused)).details).toMatchObject({ site_key: '2x00000000000000000000AB' });
    expect(mockAi.generateCalls).toBe(0);
    outbound.turnstilePasses = true;
    expect((await postTool(COVER_PREVIEW, PREVIEW_BODY, { bindings: withSecret })).status).toBe(200);
    expect(outbound.turnstile).toBe(2);
    // A deployed Worker without the secret has no free previews.
    const unset = await postTool(COVER_PREVIEW, PREVIEW_BODY, { bindings: { ...env, ENVIRONMENT: 'staging' } });
    expect(unset.status).toBe(503);
  });

  it('checks the fields before the token is spent', async () => {
    const withSecret: Env = { ...env, TURNSTILE_SECRET_KEY: 'secret' };
    for (const body of [{ ...PREVIEW_BODY, style: 'photo of a face' }, { ...PREVIEW_BODY, palette: ['blue'] }, { ...PREVIEW_BODY, title: '' }, { ...PREVIEW_BODY, prompt: 'a cat' }, { ...PREVIEW_BODY, url: 'ftp://x' }]) {
      const response = await postTool(COVER_PREVIEW, body, { bindings: withSecret });
      expect(response.status, JSON.stringify(body)).toBe(400);
      expect((await errorOf(response)).code).toBe('invalid_request');
    }
    expect(outbound.turnstile).toBe(0);
    expect((await postTool(COVER_PREVIEW, { ...PREVIEW_BODY, title: 'x'.repeat(AI.maxChars.title + 1) })).status).toBe(400);
  });

  it('reads title, description and site name from a stored check, without fetching the page', async () => {
    const check = await storeCheck({ url: 'https://shop.example.com/coffee', title: 'Our coffee roasting guide', description: 'Beans roasted this week.', siteName: 'Example Shop' });
    const json = await preview({ check_id: check, style: 'bold-flat', turnstile_token: 't' });
    expect(json.motif).toBe('coffee-beans');
    expect(outbound.resolved).toEqual([]);
    // A typed field still wins over the check's.
    expect((await preview({ check_id: check, title: 'Another title', style: 'bold-flat', turnstile_token: 't' })).motif).toBe(AI.defaultMotif);
    const expired = await postTool(COVER_PREVIEW, { check_id: 'chk_0000000000000000', style: 'bold-flat', turnstile_token: 't' });
    expect(expired.status).toBe(404);
    // A check without a title needs one in the request.
    const untitled = await storeCheck({ url: 'https://shop.example.com/empty' });
    expect((await postTool(COVER_PREVIEW, { check_id: untitled, style: 'bold-flat', turnstile_token: 't' })).status).toBe(400);
  });

  it('allows 3 previews per client per UTC day over both tools, and 1 per page', async () => {
    const ip = freshIp();
    const send = (body: Record<string, unknown>, path = COVER_PREVIEW) => postTool(path, body, { ip, bindings: limited });
    expect((await send({ ...PREVIEW_BODY, url: 'https://a.example.com/one' })).status).toBe(200);
    const samePage = await send({ ...PREVIEW_BODY, url: 'https://a.example.com/one#top' });
    expect(samePage.status).toBe(429);
    expect((await errorOf(samePage)).details).toMatchObject({ limit: AI.freePreviewsPerPagePerIpPerDay });
    expect((await send({ ...PREVIEW_BODY, url: 'https://a.example.com/two' })).status).toBe(200);
    expect((await send({ url: 'https://a.example.com/menu', style: 'geometric', turnstile_token: 't' }, QR_PREVIEW)).status).toBe(200);
    const fourth = await send({ ...PREVIEW_BODY, url: 'https://a.example.com/three' });
    expect(fourth.status).toBe(429);
    expect(fourth.headers.get('retry-after')).toMatch(/^\d+$/);
    expect((await errorOf(fourth)).details).toMatchObject({ limit: AI.freePreviewsPerIpPerDay });
    expect(mockAi.generateCalls).toBe(3);
    // Another client is not affected.
    expect((await postTool(COVER_PREVIEW, PREVIEW_BODY, { bindings: limited })).status).toBe(200);
  });

  it('gives the preview back when the model refuses (3030), not when the image fails the check', async () => {
    const ip = freshIp();
    for (let i = 0; i < AI.freePreviewsPerIpPerDay; i++) mockAi.failNextGenerate.push('flagged');
    for (let i = 0; i < AI.freePreviewsPerIpPerDay; i++) {
      const flagged = await postTool(COVER_PREVIEW, PREVIEW_BODY, { ip, bindings: limited });
      expect(flagged.status).toBe(422);
      expect((await errorOf(flagged)).code).toBe('content_flagged');
    }
    mockAi.nextCheckAnswers.push({ readable_text: true }, { readable_text: true });
    const unclean = await postTool(COVER_PREVIEW, PREVIEW_BODY, { ip, bindings: limited });
    expect(unclean.status).toBe(422);
    expect((await errorOf(unclean)).code).toBe('unclean_output');
    expect((await postTool(COVER_PREVIEW, PREVIEW_BODY, { ip, bindings: limited })).status).toBe(200);
    expect((await postTool(COVER_PREVIEW, PREVIEW_BODY, { ip, bindings: limited })).status).toBe(200);
    expect((await postTool(COVER_PREVIEW, PREVIEW_BODY, { ip, bindings: limited })).status).toBe(429);
  });

  it('is same-origin only', async () => {
    const response = await postTool(COVER_PREVIEW, PREVIEW_BODY, { headers: { origin: 'https://evil.example' } });
    expect(response.status).toBe(403);
    expect(mockAi.generateCalls).toBe(0);
  });
});

describe('final cover', () => {
  it('Starter: 1 credit from the allowance, 1200 x 630 PNG, the meta tags, served from /i/ai/', async () => {
    const user = await account('starter');
    const response = await postAccount({ cookie: user.cookie }, 'covers', { title: 'Plan a "garden" <today>', description: 'Ten steps', site_name: 'Example', style: 'geometric', palette: ['#1d4ed8'] });
    expect(response.status, await response.clone().text()).toBe(200);
    const json = (await response.json()) as CoverJson;
    expect(json).toMatchObject({ width: 1200, height: 630, credits_used: 1 });
    expect(json.usage.used).toBe(1);
    expect(json.meta_tags).toBe(
      [
        `<meta property="og:image" content="${json.url}">`,
        '<meta property="og:image:width" content="1200">',
        '<meta property="og:image:height" content="630">',
        '<meta property="og:image:alt" content="Plan a &quot;garden&quot; &lt;today&gt;">',
        '<meta name="twitter:card" content="summary_large_image">',
        `<meta name="twitter:image" content="${json.url}">`,
      ].join('\n'),
    );
    expect(json.url).toBe(`${env.APP_URL}/i/ai/${json.id}.png`);
    const image = await call(pathOf(json.url));
    expect(image.status).toBe(200);
    expect(image.headers.get('cache-control')).toMatch(/^public, max-age=\d+$/);
    const etag = image.headers.get('etag')!;
    expect(pngDimensions(await bytesOf(image))).toEqual({ width: 1200, height: 630 });
    expect((await call(pathOf(json.url), { headers: { 'if-none-match': etag } })).status).toBe(304);
    expect((await call(pathOf(json.url), { method: 'HEAD' })).status).toBe(200);
    expect((await call(pathOf(json.url).replace('.png', '.jpg'))).status).toBe(404);

    expect(await ledgerRows(user.id)).toEqual([{ template: 'ai-cover', charged_to: 'plan', r2_key: `ai/u/${user.id}/${json.id}.png` }]);
    const row = await first<{ kind: string; credits_used: number; charged_to: string; expires_at: number | null; meta: string }>(env.DB, 'SELECT * FROM ai_assets WHERE id = ?1', json.id);
    expect(row).toMatchObject({ kind: 'cover', credits_used: 1, charged_to: 'plan', expires_at: null });
    expect(row!.meta).not.toContain('garden');
    // The dashboard's list of renders links the cover where it is served.
    const renders = (await (await dashboard(user.cookie, 'GET', '/api/renders')).json()) as { renders: { url: string }[] };
    expect(renders.renders[0]!.url).toBe(json.url);
  });

  it('header size is 1200 x 400; the API key route answers the same', async () => {
    const user = await createUser('pro');
    const key = await apiKeyFor(user.id);
    const response = await postAccount({ key: key.secret }, 'covers', { title: 'Weekly notes', style: 'grain-minimal', size: 'header', layout: 'center' });
    expect(response.status, await response.clone().text()).toBe(200);
    const json = (await response.json()) as CoverJson;
    expect([json.width, json.height]).toEqual([1200, 400]);
    expect(json.meta_tags).toContain('og:image:height" content="400"');
    expect(pngDimensions(await bytesOf(await call(pathOf(json.url))))).toEqual({ width: 1200, height: 400 });
    expect((await call('/v1/ai/covers', { method: 'POST', body: '{}' })).status).toBe(401);
  });

  it('reuses the previewed background (what you see is what you buy) without a model call', async () => {
    const shown = await preview();
    mockAi.reset();
    const user = await account('starter');
    const response = await postAccount({ cookie: user.cookie }, 'covers', { background_id: shown.background_id, title: PREVIEW_BODY.title });
    expect(response.status, await response.clone().text()).toBe(200);
    expect(((await response.json()) as CoverJson).background_id).toBe(shown.background_id);
    expect(mockAi.generateCalls).toBe(0);
    // Regenerate: a new background, 1 more credit.
    const again = (await (await postAccount({ cookie: user.cookie }, 'covers', { title: PREVIEW_BODY.title, style: 'soft-gradient' })).json()) as CoverJson;
    expect(again.background_id).not.toBe(shown.background_id);
    expect(again.usage.used).toBe(2);
    expect(mockAi.generateCalls).toBe(1);
    // An account's background is its own; a QR background is not a cover background; unknown ids are 404.
    const other = await account('starter');
    for (const id of [again.background_id, 'f'.repeat(64), 'nope']) {
      const refused = await postAccount({ cookie: other.cookie }, 'covers', { background_id: id, title: 'x' });
      expect(refused.status, id).toBe(404);
    }
    const qr = (await (await postTool(QR_PREVIEW, { url: 'https://example.com/', style: 'geometric', turnstile_token: 't' })).json()) as { background_id: string };
    expect((await postAccount({ cookie: other.cookie }, 'covers', { background_id: qr.background_id, title: 'x' })).status).toBe(404);
    expect((await usageOf(other.id)).used).toBe(0);
  });

  it('Free plan: the monthly allowance does not pay (402 ai_credits_required), a top-up does, with the Free mark', async () => {
    const free = await account('free');
    const refused = await postAccount({ cookie: free.cookie }, 'covers', { title: 'Hello', style: 'geometric' });
    expect(refused.status).toBe(402);
    expect((await errorOf(refused)).code).toBe('ai_credits_required');
    expect(mockAi.generateCalls).toBe(0);
    expect((await usageOf(free.id)).used).toBe(0);

    const shown = await preview();
    await addTopup(free.id, 3);
    const paid = await postAccount({ cookie: free.cookie }, 'covers', { background_id: shown.background_id, title: 'Same text' });
    expect(paid.status, await paid.clone().text()).toBe(200);
    const json = (await paid.json()) as CoverJson;
    expect(json.usage.used).toBe(0);
    expect(json.usage.topup_remaining).toBe(2);
    expect((await ledgerRows(free.id))[0]!.charged_to).toBe('topup');

    // The same background and text on Starter: only the corner (the Free mark) differs.
    const starter = await account('starter');
    const clean = (await (await postAccount({ cookie: starter.cookie }, 'covers', { background_id: shown.background_id, title: 'Same text' })).json()) as CoverJson;
    const marked = await decodePng(await bytesOf(await call(pathOf(json.url))));
    const plain = await decodePng(await bytesOf(await call(pathOf(clean.url))));
    expect(diffPixels(marked, plain, { x: 1000, y: 580, w: 200, h: 50 })).toBeGreaterThan(200);
    expect(diffPixels(marked, plain, { x: 0, y: 0, w: 900, h: 500 })).toBe(0);
  });

  it('402 quota_exceeded when Starter has no images left, before any model call', async () => {
    const user = await createUser('starter');
    await setUsed(user, 2000);
    const cookie = await sessionCookieFor(user.id);
    const response = await postAccount({ cookie }, 'covers', { title: 'Hello', style: 'geometric' });
    expect(response.status).toBe(402);
    expect((await errorOf(response)).code).toBe('quota_exceeded');
    expect(mockAi.generateCalls).toBe(0);
  });

  it('charges nothing for a flagged, unclean, failed or timed-out generation', async () => {
    const user = await account('starter');
    const cases: [() => void, number, string][] = [
      [() => mockAi.failNextGenerate.push('flagged'), 422, 'content_flagged'],
      [() => mockAi.nextCheckAnswers.push({ brand_logo: true }, { nudity: true }), 422, 'unclean_output'],
      [() => mockAi.failNextGenerate.push('error'), 502, 'ai_unavailable'],
      [() => mockAi.failNextGenerate.push('timeout'), 504, 'ai_timeout'],
    ];
    for (const [arrange, status, code] of cases) {
      arrange();
      const response = await postAccount({ cookie: user.cookie }, 'covers', { title: 'Hello', style: 'geometric' });
      expect(response.status, code).toBe(status);
      expect((await errorOf(response)).code).toBe(code);
    }
    expect((await usageOf(user.id)).used).toBe(0);
    expect(await ledgerRows(user.id)).toEqual([]);
    expect(await all(env.DB, "SELECT id FROM ai_assets WHERE owner_id = ?1 AND kind = 'cover'", user.id)).toEqual([]);
  });

  it('refuses unknown fields and bad values with 400 before anything is spent', async () => {
    const user = await account('starter');
    for (const body of [{ title: 'x', style: 'geometric', prompt: 'a cat' }, { title: 'x', style: 'geometric', size: 'square' }, { style: 'geometric' }, { title: 'x', style: 'geometric', preset_id: 'aip_missing' }]) {
      const response = await postAccount({ cookie: user.cookie }, 'covers', body);
      expect([400, 404], JSON.stringify(body)).toContain(response.status);
    }
    expect(mockAi.generateCalls).toBe(0);
  });
});

describe('spend cap', () => {
  beforeEach(async () => {
    await run(env.DB, "DELETE FROM tool_usage WHERE bucket LIKE 'ai-neurons:%' OR bucket LIKE 'ai-budget-alarm:%'");
  });
  // One background: 105 neurons (104.2 rounded up) for the image and 100 for its check.
  const perImage = Math.ceil(104.2) + AI.outputCheck.estimatedNeurons;

  it('fills the free budget: free previews answer 503 ai_busy without a model call, accounts still work', async () => {
    const bindings: Env = { ...env, AI_FREE_DAILY_NEURON_BUDGET: String(perImage + 10) };
    expect((await postTool(COVER_PREVIEW, PREVIEW_BODY, { bindings })).status).toBe(200);
    const calls = mockAi.generateCalls;
    const busy = await postTool(COVER_PREVIEW, PREVIEW_BODY, { bindings });
    expect(busy.status).toBe(503);
    expect((await errorOf(busy)).code).toBe('ai_busy');
    expect(busy.headers.get('retry-after')).toMatch(/^\d+$/);
    expect(mockAi.generateCalls).toBe(calls);
    const user = await account('starter');
    expect((await postAccount({ cookie: user.cookie }, 'covers', { title: 'Hello', style: 'geometric' }, bindings)).status).toBe(200);
  });

  it('fills the total budget: every generation answers 503 ai_busy, nothing charged; alerts at 80% and 100% once a day', async () => {
    const bindings: Env = { ...env, AI_DAILY_NEURON_BUDGET: String(2 * perImage) };
    const user = await account('starter');
    expect((await postAccount({ cookie: user.cookie }, 'covers', { title: 'One', style: 'geometric' }, bindings)).status).toBe(200);
    expect(outbound.emails).toEqual([]);
    expect((await postAccount({ cookie: user.cookie }, 'covers', { title: 'Two', style: 'geometric' }, bindings)).status).toBe(200);
    const calls = mockAi.generateCalls;
    for (const response of [
      await postAccount({ cookie: user.cookie }, 'covers', { title: 'Three', style: 'geometric' }, bindings),
      await postTool(COVER_PREVIEW, PREVIEW_BODY, { bindings }),
      await postTool(QR_PREVIEW, { url: 'https://example.com/', style: 'geometric', turnstile_token: 't' }, { bindings }),
    ]) {
      expect(response.status).toBe(503);
      expect((await errorOf(response)).code).toBe('ai_busy');
    }
    expect(mockAi.generateCalls).toBe(calls);
    expect((await usageOf(user.id)).used).toBe(2);
    // The image check of the second background crossed 80% and 100%: one email each, to support.
    expect(outbound.emails.map((email) => email.subject)).toEqual([
      'Link To Card: all AI images at 80% of the daily AI budget',
      'Link To Card: all AI images at 100% of the daily AI budget',
    ]);
    expect(outbound.emails.every((email) => email.to === env.SUPPORT_EMAIL)).toBe(true);
    expect(outbound.emails[1]!.text).toContain('Cloudflare has no hard spending cap for Workers AI');
    // A bigger budget the same day: the spend is still counted, the alerts are not sent again.
    expect((await postAccount({ cookie: user.cookie }, 'covers', { title: 'Four', style: 'geometric' }, { ...bindings, AI_DAILY_NEURON_BUDGET: String(3 * perImage) })).status).toBe(200);
    expect(outbound.emails).toHaveLength(2);
  });

  it('caps one account at AI.maxImagesPerAccountPerDay generated images per UTC day', async () => {
    const user = await account('pro');
    const day = Math.floor(Date.now() / DAY_MS);
    await run(env.DB, 'INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, ?2, ?3)', `ai-images:${user.id}:${day}`, AI.maxImagesPerAccountPerDay, (day + 2) * DAY_MS);
    const response = await postAccount({ cookie: user.cookie }, 'covers', { title: 'Hello', style: 'geometric' });
    expect(response.status).toBe(429);
    expect((await errorOf(response)).details).toMatchObject({ limit: AI.maxImagesPerAccountPerDay });
    expect(mockAi.generateCalls).toBe(0);
    expect((await usageOf(user.id)).used).toBe(0);
  });
});

describe('uploads', () => {
  async function upload(cookie: string, file: Blob | string | null, fields: Record<string, string> = { purpose: 'logo', rights_confirmed: 'true' }, origin = ORIGIN): Promise<Response> {
    const form = new FormData();
    if (file !== null) form.append('file', file as Blob, 'logo.png');
    for (const [name, value] of Object.entries(fields)) form.append(name, value);
    return call('/api/ai/uploads', { method: 'POST', headers: { cookie, origin }, body: form });
  }
  const logoPng = () => encodePng({ data: new Uint8Array(120 * 40 * 4).fill(255), width: 120, height: 40 });

  it('stores a checked logo for 24 hours, and a cover draws it', async () => {
    const user = await account('starter');
    const response = await upload(user.cookie, new Blob([await logoPng()], { type: 'image/png' }));
    expect(response.status, await response.clone().text()).toBe(200);
    const json = (await response.json()) as { id: string; width: number; height: number; expires_at: string };
    expect(json).toMatchObject({ width: 120, height: 40 });
    expect(mockAi.checkCalls).toBe(1);
    expect(mockAi.generateCalls).toBe(0);
    const cover = await postAccount({ cookie: user.cookie }, 'covers', { title: 'With a logo', style: 'geometric', logo_id: json.id });
    expect(cover.status).toBe(200);
    // Uploads are private; another account cannot use the logo.
    const hidden = await call(`/i/ai/${json.id}.png`);
    expect(hidden.status).toBe(404);
    // The 404 of an AI image names no free preview: production makes none.
    expect((await errorOf(hidden)).message).toBe('Image not found. It was deleted, or it has expired.');
    const other = await account('starter');
    expect((await postAccount({ cookie: other.cookie }, 'covers', { title: 'x', style: 'geometric', logo_id: json.id })).status).toBe(404);
  });

  it('refuses what is not allowed with 422 upload_refused, and asks for the rights confirmation', async () => {
    const user = await account('starter');
    const refusedFor = async (response: Response): Promise<string> => {
      expect(response.status).toBe(422);
      const error = await errorOf(response);
      expect(error.code).toBe('upload_refused');
      return String(error.details?.reason);
    };
    expect(await refusedFor(await upload(user.cookie, new Blob(['<svg xmlns="http://www.w3.org/2000/svg"/>'], { type: 'image/svg+xml' })))).toBe('not_png_or_jpeg');
    const huge = await encodePng({ data: new Uint8Array(1100 * 10 * 4), width: 1100, height: 10 });
    expect(await refusedFor(await upload(user.cookie, new Blob([huge])))).toBe('too_many_pixels');
    mockAi.nextCheckAnswers.push({ human_face: true });
    expect(await refusedFor(await upload(user.cookie, new Blob([await logoPng()])))).toBe('image_check');
    // A logo may show its own brand.
    mockAi.nextCheckAnswers.push({ brand_logo: true, readable_text: true });
    expect((await upload(user.cookie, new Blob([await logoPng()]))).status).toBe(200);

    expect((await upload(user.cookie, new Blob([await logoPng()]), { purpose: 'logo' })).status).toBe(400);
    expect((await upload(user.cookie, new Blob([await logoPng()]), { purpose: 'reference', rights_confirmed: 'true' })).status).toBe(400);
    expect((await upload(user.cookie, null)).status).toBe(400);
    expect((await upload(user.cookie, new Blob([await logoPng()]), undefined, 'https://evil.example')).status).toBe(403);
    expect((await call('/api/ai/uploads', { method: 'POST', headers: { origin: ORIGIN }, body: new FormData() })).status).toBe(401);
    const tooBig = await upload(user.cookie, new Blob([new Uint8Array(AI.uploads.maxRequestBytes + 10)]));
    expect(tooBig.status).toBe(413);
  });
});

describe('storage, cleanup and account deletion', () => {
  it('the daily cleanup deletes expired previews, backgrounds and uploads with their objects, and keeps covers', async () => {
    const now = Date.now();
    const shown = await preview();
    const user = await account('starter');
    const cover = (await (await postAccount({ cookie: user.cookie }, 'covers', { background_id: shown.background_id, title: 'Kept' })).json()) as CoverJson;
    const keys = await all<{ id: string; r2_key: string; kind: string }>(env.DB, 'SELECT id, r2_key, kind FROM ai_assets WHERE id IN (?1, ?2, ?3)', shown.preview_id, shown.background_id, cover.id);
    expect(keys).toHaveLength(3);

    const report = await runCleanup(env, now + AI.freePreviewTtlMs + 60_000);
    expect(report.aiAssets).toBeGreaterThanOrEqual(2);
    for (const key of keys.filter((row) => row.kind !== 'cover')) {
      expect(await env.BUCKET.head(key.r2_key)).toBeNull();
      expect(await first(env.DB, 'SELECT id FROM ai_assets WHERE id = ?1', key.id)).toBeNull();
    }
    expect((await call(pathOf(shown.image_url))).status).toBe(404);
    expect((await call(pathOf(cover.url))).status).toBe(200);

    // The cover's ledger row expires with the plan's cache period; the cover itself stays.
    await runCleanup(env, now + 400 * DAY_MS);
    expect(await ledgerRows(user.id)).toEqual([]);
    expect((await usageOf(user.id, now)).used).toBe(1);
    const served = await call(pathOf(cover.url));
    expect(served.status).toBe(200);
    expect(isPng(await bytesOf(served))).toBe(true);
  });

  it('lists and deletes an account\'s AI images', async () => {
    const user = await account('starter');
    const cover = (await (await postAccount({ cookie: user.cookie }, 'covers', { title: 'To delete', style: 'geometric' })).json()) as CoverJson;
    const list = (await (await dashboard(user.cookie, 'GET', '/api/ai/assets')).json()) as { assets: { id: string; kind: string; url: string | null }[] };
    expect(list.assets).toEqual([expect.objectContaining({ id: cover.id, kind: 'cover', url: cover.url })]);
    const other = await account('starter');
    expect((await dashboard(other.cookie, 'DELETE', `/api/ai/assets/${cover.id}`)).status).toBe(404);
    expect((await dashboard(user.cookie, 'DELETE', `/api/ai/assets/${cover.id}`)).status).toBe(204);
    expect((await call(pathOf(cover.url))).status).toBe(404);
    expect((await usageOf(user.id)).used).toBe(1);
  });

  it('account deletion removes the account\'s AI rows and objects', async () => {
    const user = await account('starter');
    const cover = (await (await postAccount({ cookie: user.cookie }, 'covers', { title: 'Mine', style: 'geometric' })).json()) as CoverJson;
    const rows = await all<{ r2_key: string }>(env.DB, 'SELECT r2_key FROM ai_assets WHERE owner_id = ?1', user.id);
    expect(rows.length).toBe(2);
    await run(env.DB, 'UPDATE users SET suspended_at = ?2, deletion_requested_at = ?2 WHERE id = ?1', user.id, Date.now());
    expect((await call(pathOf(cover.url))).status).toBe(403);
    await runCleanup(env, Date.now());
    expect(await all(env.DB, 'SELECT id FROM ai_assets WHERE owner_id = ?1', user.id)).toEqual([]);
    for (const row of rows) expect(await env.BUCKET.head(row.r2_key)).toBeNull();
    expect((await env.BUCKET.list({ prefix: `ai/u/${user.id}/` })).objects).toEqual([]);
    expect((await call(pathOf(cover.url))).status).toBe(404);
  });
});
