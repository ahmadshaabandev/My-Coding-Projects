// The AI code deployed with AI_ENABLED on to a database without migration 0009_ai.sql (the six AI
// tables): every AI route answers 503 not_configured, never 500, and nothing is spent first: no model
// call, no Turnstile call, no neuron or account counter, no credit hold, no charge, no R2 object.
// The services check the tables before a free preview is counted, before a credit hold and before any
// model call (src/ai/storage.ts assertAiTables); the routers turn any other "no such table" into the
// same 503 (src/routes/ai.ts). This file drops the tables; storage is isolated per test file.
import { env } from 'cloudflare:workers';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockAi } from '../src/ai/mock';
import { buildAiCoverUrl } from '../src/ai/signed-cover';
import { all } from '../src/db/client';
import { encodePng } from '../src/render/png-writer';
import type { Env } from '../src/types';
import { COVER_PREVIEW, PREVIEW_BODY, QR_PREVIEW, addTopup, mockOutbound, postAccount, postTool, resetAi, type Outbound } from './ai-helpers';
import { ORIGIN, apiKeyFor, call, createSite, createUser, errorOf, sessionCookieFor, siteSecret, usageOf } from './app-helpers';

beforeAll(async () => {
  for (const table of ['ai_batch_items', 'ai_batches', 'ai_presets', 'ai_abuse_log', 'ai_url_blocklist', 'ai_assets']) await env.DB.exec(`DROP TABLE ${table}`);
});

let outbound: Outbound;
beforeEach(() => {
  resetAi();
  outbound = mockOutbound();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

/**
 * The bindings with a database object of their own: the check of the AI tables is remembered per
 * isolate and database binding once it passes, so a fresh object makes sure this file sees it run.
 */
function freshBindings(extra: Partial<Env> = {}): Env {
  const db = new Proxy(env.DB, {
    get(target, prop) {
      const value = Reflect.get(target, prop, target) as unknown;
      return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
    },
  });
  return { ...env, AI_ENABLED: 'true', DB: db, ...extra } as Env;
}

/** Everything a request could have spent or held: neuron and account counters, free preview counts, holds and claims. */
const spendRows = () =>
  all<{ bucket: string }>(
    env.DB,
    "SELECT bucket FROM tool_usage WHERE bucket LIKE 'ai-neurons:%' OR bucket LIKE 'ai-images:%' OR bucket LIKE 'ai-uploads:%' OR bucket LIKE 'ai-free%' OR bucket LIKE 'ai-hold:%' OR bucket LIKE 'ai-making:%'",
  );

const aiObjects = async (): Promise<string[]> => (await env.BUCKET.list({ prefix: 'ai/' })).objects.map((object) => object.key);

async function expectNotConfigured(name: string, response: Response): Promise<void> {
  expect(response.status, name).toBe(503);
  expect((await errorOf(response)).code, name).toBe('not_configured');
}

describe('AI on, before migration 0009', () => {
  it('a paid cover and QR code (session and API key) answer 503 not_configured with no model call, nothing held, reserved or charged', async () => {
    const starter = await createUser('starter');
    const free = await createUser('free');
    await addTopup(free.id, 5);
    const cookie = await sessionCookieFor(starter.id);
    const key = (await apiKeyFor(starter.id)).secret;
    const responses: Array<[string, Response]> = [
      ['POST /api/ai/covers', await postAccount({ cookie }, 'covers', { title: 'Before 0009', style: 'geometric' }, freshBindings())],
      ['POST /api/ai/qr', await postAccount({ cookie }, 'qr', { url: 'https://example.com/menu', style: 'geometric' }, freshBindings())],
      ['POST /v1/ai/covers', await postAccount({ key }, 'covers', { title: 'Via the API', style: 'geometric' }, freshBindings())],
      ['POST /v1/ai/qr', await postAccount({ key }, 'qr', { url: 'https://example.com/menu', style: 'geometric' }, freshBindings())],
      ['Free + top-ups POST /api/ai/covers', await postAccount({ cookie: await sessionCookieFor(free.id) }, 'covers', { title: 'Top-ups', style: 'geometric' }, freshBindings())],
    ];
    for (const [name, response] of responses) await expectNotConfigured(name, response);
    expect(mockAi.generateCalls).toBe(0);
    expect(mockAi.checkCalls).toBe(0);
    expect(outbound.resolved).toEqual([]);
    expect(await spendRows()).toEqual([]);
    expect((await usageOf(starter.id)).used).toBe(0);
    expect((await usageOf(free.id)).topup_remaining).toBe(5);
    expect(await all(env.DB, 'SELECT cache_key FROM renders WHERE user_id IN (?1, ?2)', starter.id, free.id)).toEqual([]);
    expect(await aiObjects()).toEqual([]);
  });

  it('the free previews answer 503 not_configured before Turnstile is asked or anything is counted', async () => {
    const bindings = freshBindings({ RATE_LIMITS_DISABLED: undefined, TURNSTILE_SECRET_KEY: 'test-secret' });
    await expectNotConfigured('cover preview', await postTool(COVER_PREVIEW, PREVIEW_BODY, { bindings }));
    await expectNotConfigured('QR preview', await postTool(QR_PREVIEW, { url: 'https://example.com/', style: 'geometric', turnstile_token: 't' }, { bindings }));
    expect(outbound.turnstile).toBe(0);
    expect(outbound.resolved).toEqual([]);
    expect(mockAi.generateCalls).toBe(0);
    expect(await spendRows()).toEqual([]);
  });

  it('an upload, a signed cover URL and the account routes answer 503 not_configured, not 500', async () => {
    const user = await createUser('pro');
    const cookie = await sessionCookieFor(user.id);
    const site = await createSite(user.id);
    const png = await encodePng({ data: new Uint8Array(40 * 20 * 4).fill(255), width: 40, height: 20 });
    const form = new FormData();
    form.append('file', new Blob([png], { type: 'image/png' }), 'logo.png');
    form.append('purpose', 'logo');
    form.append('rights_confirmed', 'true');
    const signed = (await buildAiCoverUrl({ baseUrl: 'http://localhost', siteId: site.id, preset: 'aip_x', title: 'Before 0009', secret: await siteSecret(site) })).slice('http://localhost'.length);
    const session = { cookie, origin: ORIGIN };
    const responses: Array<[string, Response]> = [
      ['POST /api/ai/uploads', await call('/api/ai/uploads', { method: 'POST', headers: session, body: form }, freshBindings())],
      ['GET signed cover', await call(signed, {}, freshBindings())],
      ['GET /api/ai/assets', await call('/api/ai/assets', { headers: session }, freshBindings())],
      ['GET /api/ai/presets', await call('/api/ai/presets', { headers: session }, freshBindings())],
      ['POST /api/ai/presets', await call('/api/ai/presets', { method: 'POST', headers: { ...session, 'content-type': 'application/json' }, body: JSON.stringify({ name: 'P', style: 'geometric' }) }, freshBindings())],
      ['GET /api/ai/batches', await call('/api/ai/batches', { headers: session }, freshBindings())],
    ];
    for (const [name, response] of responses) await expectNotConfigured(name, response);
    expect(mockAi.generateCalls).toBe(0);
    expect(mockAi.checkCalls).toBe(0);
    expect(await spendRows()).toEqual([]);
  });
});
