// GET /api/ai/assets as the dashboard's Recent AI images reads it (site/public/assets/js/dashboard/ai.js creditLine;
// the cards themselves: tests/node/dashboard-ai-images.test.ts), through the real Worker app with the mock provider.
// Each listed cover or QR code carries what its own charge took: credits_used and charged_to, written in the batch
// that takes the credit ('plan': the plan's monthly images, 'topup': a top-up). The owner's production test of
// 2026-12-04 made one cover and one QR code on the Free plan, each charged 1 credit once to the top-up; the QR code's
// SVG came with it (its row: credits_used 0, charged_to null). A cover paid another way (here a signed cover drawn
// again in the plan's new mark under the charge-once rule) is listed with charged_to null too, so the card says no
// credit line for it rather than guess. Uploads take nothing.
// The owner's review of 2026-12-04 (lookup traffic): the route needs a session and lists only the caller's own images,
// and it is limited per account by RL_AI_LIST (30 a minute): the dashboard's Recent AI images and the cover and QR tools
// looking for the image of a paid request read it.
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildAiCoverUrl } from '../src/ai/signed-cover';
import { RATE_LIMITS } from '../src/config';
import { all, run } from '../src/db/client';
import type { Env, RateLimitBinding } from '../src/types';
import { addTopup, mockOutbound, postAccount, resetAi } from './ai-helpers';
import { dash, makePreset, tool2Account, uploadLogo, type Tool2Account } from './ai-bulk-helpers';
import { call, createSite, siteSecret, usageOf } from './app-helpers';

beforeEach(() => {
  resetAi();
  mockOutbound();
});
afterEach(() => vi.restoreAllMocks());

interface Listed {
  id: string;
  kind: string;
  url: string | null;
  parent_id: string | null;
  credits_used: number;
  charged_to: 'plan' | 'topup' | null;
  created_at: string;
  expires_at: string | null;
}

async function listed(account: Pick<Tool2Account, 'cookie' | 'bindings'>): Promise<Listed[]> {
  const response = await dash(account, 'GET', '/api/ai/assets');
  expect(response.status).toBe(200);
  return ((await response.json()) as { assets: Listed[] }).assets;
}

const ledger = (userId: string) => all<{ template: string; charged_to: string }>(env.DB, 'SELECT template, charged_to FROM renders WHERE user_id = ?1 ORDER BY template', userId);

/** One cover and one QR code from the dashboard's own routes (POST /api/ai/covers, /api/ai/qr). */
async function coverAndQr(account: Tool2Account): Promise<{ cover: { id: string; url: string }; qr: { id: string; png_url: string; svg_url: string } }> {
  const cover = await postAccount({ cookie: account.cookie }, 'covers', { title: 'Shipping a zero-downtime Postgres migration', style: 'geometric' }, account.bindings);
  expect(cover.status, await cover.clone().text()).toBe(200);
  expect(((await cover.clone().json()) as { credits_used: number }).credits_used).toBe(1);
  const qr = await postAccount({ cookie: account.cookie }, 'qr', { url: 'https://example.com/menu', style: 'geometric' }, account.bindings);
  expect(qr.status, await qr.clone().text()).toBe(200);
  expect(((await qr.clone().json()) as { credits_used: number }).credits_used).toBe(1);
  return { cover: (await cover.json()) as { id: string; url: string }, qr: (await qr.json()) as { id: string; png_url: string; svg_url: string } };
}

describe('GET /api/ai/assets: the credit of each listed image', () => {
  it("the owner's case: on the Free plan, a cover and a QR code each 1 credit from top-up images; the SVG comes with the QR code", async () => {
    const account = await tool2Account('free');
    await addTopup(account.user.id, 2);
    const { cover, qr } = await coverAndQr(account);
    // One credit each, both from the top-up; the Free plan's monthly images pay for no AI image.
    const usage = await usageOf(account.user.id);
    expect(usage.topup_remaining).toBe(0);
    expect(usage.used).toBe(0);
    expect(await ledger(account.user.id)).toEqual([
      { template: 'ai-cover', charged_to: 'topup' },
      { template: 'ai-qr', charged_to: 'topup' },
    ]);

    const assets = await listed(account);
    expect(assets).toHaveLength(3);
    // Newest first: the QR code and its SVG (stored in the same request), then the cover.
    expect(assets.at(-1)!.id).toBe(cover.id);
    const byKind = Object.fromEntries(assets.map((asset) => [asset.kind, asset]));
    expect(byKind.cover).toMatchObject({ id: cover.id, url: cover.url, credits_used: 1, charged_to: 'topup', expires_at: null });
    expect(byKind.qr).toMatchObject({ id: qr.id, url: qr.png_url, credits_used: 1, charged_to: 'topup', expires_at: null });
    expect(byKind.qr_svg).toMatchObject({ url: qr.svg_url, parent_id: qr.id, credits_used: 0, charged_to: null, expires_at: null });
    // The date each card shows.
    for (const asset of assets) expect(Number.isNaN(Date.parse(asset.created_at)), asset.kind).toBe(false);
    expect(byKind.qr!.created_at).toBe(byKind.qr_svg!.created_at);
  });

  it("a Starter plan's monthly images: charged_to 'plan', 1 credit each, the SVG with its QR code", async () => {
    const account = await tool2Account('starter');
    const { cover, qr } = await coverAndQr(account);
    expect((await usageOf(account.user.id)).used).toBe(2);
    const assets = await listed(account);
    expect(assets.find((asset) => asset.id === cover.id)).toMatchObject({ kind: 'cover', credits_used: 1, charged_to: 'plan' });
    expect(assets.find((asset) => asset.id === qr.id)).toMatchObject({ kind: 'qr', credits_used: 1, charged_to: 'plan' });
    expect(assets.find((asset) => asset.kind === 'qr_svg')).toMatchObject({ parent_id: qr.id, credits_used: 0, charged_to: null });
  });

  it('a signed cover drawn again in the new mark under the charge-once rule is listed with charged_to null and credits_used 0', async () => {
    const account = await tool2Account('free');
    const site = await createSite(account.user.id);
    const preset = await makePreset(account, { name: 'Signed', style: 'geometric', palette: ['#0f766e'] });
    await addTopup(account.user.id, 1);
    const url = await buildAiCoverUrl({ baseUrl: 'http://localhost', siteId: site.id, preset: preset.id as string, title: 'Marked, then not', secret: await siteSecret(site) });
    const path = url.slice('http://localhost'.length);
    const marked = await call(path, {}, account.bindings);
    expect(marked.headers.get('x-ltc-credits-used')).toBe('1');
    await run(env.DB, "UPDATE users SET plan = 'starter' WHERE id = ?1", account.user.id);
    const unmarked = await call(path, {}, account.bindings);
    expect(unmarked.status).toBe(200);
    expect(unmarked.headers.get('x-ltc-credits-used')).toBe('0');

    const covers = (await listed(account)).filter((asset) => asset.kind === 'cover');
    expect(covers).toHaveLength(2);
    // Newest first: the copy in the new mark took no credit of its own and is listed so; the first took the top-up's.
    expect(covers[0]).toMatchObject({ credits_used: 0, charged_to: null });
    expect(covers[1]).toMatchObject({ credits_used: 1, charged_to: 'topup' });
    expect((await usageOf(account.user.id)).topup_remaining).toBe(0);
  });

  it('request_ref: the tool page\'s reference of its paid request is kept with the cover or QR code it made and listed; every other image lists null', async () => {
    // The page finds the image of its own request after a lost answer or a reload by this, and no other image
    // (site/public/assets/js/ai-tools.js findMadeImage): not a signed cover URL's cover, a bulk cover or one made with an API key.
    const account = await tool2Account('free');
    await addTopup(account.user.id, 4);
    const coverRef = 'a'.repeat(32);
    const qrRef = '0123456789abcdef0123456789abcdef';
    const cover = await postAccount({ cookie: account.cookie }, 'covers', { title: 'With a reference', style: 'geometric', request_ref: coverRef }, account.bindings);
    expect(cover.status, await cover.clone().text()).toBe(200);
    const qr = await postAccount({ cookie: account.cookie }, 'qr', { url: 'https://example.com/menu', style: 'geometric', request_ref: qrRef }, account.bindings);
    expect(qr.status, await qr.clone().text()).toBe(200);
    // Without one, from the API: the same cover, request_ref null.
    const viaApi = await postAccount({ key: account.key }, 'covers', { title: 'From the API', style: 'geometric' }, account.bindings);
    expect(viaApi.status, await viaApi.clone().text()).toBe(200);
    const site = await createSite(account.user.id);
    const preset = await makePreset(account, { name: 'Signed', style: 'geometric', palette: ['#0f766e'] });
    const signed = await buildAiCoverUrl({ baseUrl: 'http://localhost', siteId: site.id, preset: preset.id as string, title: 'Signed, no reference', secret: await siteSecret(site) });
    expect((await call(signed.slice('http://localhost'.length), {}, account.bindings)).status).toBe(200);

    const assets = await listed(account);
    const ref = (id: string): unknown => (assets.find((asset) => asset.id === id) as (Listed & { request_ref?: unknown }) | undefined)?.request_ref;
    expect(ref(((await cover.json()) as { id: string }).id)).toBe(coverRef);
    const qrBody = (await qr.json()) as { id: string; svg_url: string };
    expect(ref(qrBody.id)).toBe(qrRef);
    // The SVG is found by its parent, the QR code.
    expect((assets.find((asset) => asset.kind === 'qr_svg') as Listed & { request_ref?: unknown }).request_ref).toBeNull();
    expect(ref(((await viaApi.json()) as { id: string }).id)).toBeNull();
    const others = assets.filter((asset) => asset.kind === 'cover' && ![coverRef].includes(String((asset as Listed & { request_ref?: unknown }).request_ref)));
    expect(others).toHaveLength(2);
    for (const other of others) expect((other as Listed & { request_ref?: unknown }).request_ref).toBeNull();
  });

  it('the tool pages\' query, ?limit=100: the cover of a request is listed behind 20 covers of the account started after it, which ?limit=20 would hide (LOOKUP-5, CHARGING-2)', async () => {
    const account = await tool2Account('free');
    await addTopup(account.user.id, 25);
    const ref = 'ab'.repeat(16);
    const first = await postAccount({ cookie: account.cookie }, 'covers', { title: 'The cover the page looks for', style: 'geometric', request_ref: ref }, account.bindings);
    expect(first.status, await first.clone().text()).toBe(200);
    const made = (await first.json()) as { id: string };
    // Later images of the same account (another tab, the API, a bulk job): each started after it, so listed before it.
    for (let n = 0; n < 20; n += 1) {
      await new Promise((resolve) => setTimeout(resolve, 2));
      const other = await postAccount({ key: account.key }, 'covers', { title: `Another cover ${n}`, style: 'geometric' }, account.bindings);
      expect(other.status, `cover ${n}`).toBe(200);
    }
    type Row = Listed & { request_ref: string | null };
    const page = async (limit: number): Promise<Row[]> => ((await (await dash(account, 'GET', `/api/ai/assets?limit=${limit}`)).json()) as { assets: Row[] }).assets;
    const hundred = await page(100);
    expect(hundred).toHaveLength(21);
    expect(hundred.at(-1)).toMatchObject({ id: made.id, request_ref: ref, credits_used: 1, charged_to: 'topup' });
    expect((await page(20)).some((row) => row.request_ref === ref)).toBe(false);
  });

  it('request_ref must be 32 lowercase hex characters; the /v1 API does not take it', async () => {
    const account = await tool2Account('starter');
    // Both edges of the length, and the empty string (not "no reference"): S1, S12.
    for (const bad of ['A'.repeat(32), 'a'.repeat(31), 'a'.repeat(33), '', 42, null]) {
      const response = await postAccount({ cookie: account.cookie }, 'covers', { title: 'Bad reference', style: 'geometric', request_ref: bad }, account.bindings);
      expect(response.status, JSON.stringify(bad)).toBe(400);
      expect(((await response.json()) as { error: { code: string; details?: { field?: string } } }).error).toMatchObject({ code: 'invalid_request', details: { field: 'request_ref' } });
    }
    // Neither /v1 route takes it (S3: the covers route too).
    for (const [route, body] of [
      ['qr', { url: 'https://example.com/menu', style: 'geometric' }],
      ['covers', { title: 'From the API', style: 'geometric' }],
    ] as const) {
      const viaApi = await postAccount({ key: account.key }, route, { ...body, request_ref: 'a'.repeat(32) }, account.bindings);
      expect(viaApi.status, route).toBe(400);
      expect(((await viaApi.json()) as { error: { details?: { unknown_fields?: string[] } } }).error.details?.unknown_fields, route).toEqual(['request_ref']);
    }
    // Nothing was made or charged.
    expect((await usageOf(account.user.id)).used).toBe(0);
  });

  it('an upload (a logo) is listed with no credit and takes none', async () => {
    const account = await tool2Account('starter');
    const id = await uploadLogo(account);
    expect((await listed(account)).find((asset) => asset.id === id)).toMatchObject({ kind: 'logo', url: null, credits_used: 0, charged_to: null });
    expect((await usageOf(account.user.id)).used).toBe(0);
    expect(await ledger(account.user.id)).toEqual([]);
  });
});

describe('GET /api/ai/assets: who may read it, and how often (owner\'s review of 2026-12-04)', () => {
  it('signed out: 401, whatever the query; a session of another account never lists this one\'s images', async () => {
    const owner = await tool2Account('free');
    await addTopup(owner.user.id, 2);
    const { cover, qr } = await coverAndQr(owner);
    for (const path of ['/api/ai/assets', '/api/ai/assets?limit=20', `/api/ai/assets?owner_id=${owner.user.id}`]) {
      const signedOut = await call(path, { headers: { origin: 'https://linktocard.test' } }, owner.bindings);
      expect(signedOut.status, path).toBe(401);
      expect(((await signedOut.json()) as { error: { code: string } }).error.code, path).toBe('unauthorized');
      // A cookie that is not a session is no better.
      const forged = await call(path, { headers: { cookie: 'ltc_session=not-a-session' } }, owner.bindings);
      expect(forged.status, path).toBe(401);
    }
    const other = await tool2Account('starter');
    const otherCover = await postAccount({ cookie: other.cookie }, 'covers', { title: 'Another account', style: 'geometric' }, other.bindings);
    expect(otherCover.status).toBe(200);
    const otherId = ((await otherCover.json()) as { id: string }).id;
    // Each sees its own, however it asks: a query naming the other account changes nothing.
    for (const path of ['/api/ai/assets', '/api/ai/assets?limit=100', `/api/ai/assets?owner_id=${owner.user.id}&user_id=${owner.user.id}`]) {
      const response = await dash(other, 'GET', path);
      expect(response.status, path).toBe(200);
      const ids = ((await response.json()) as { assets: Listed[] }).assets.map((asset) => asset.id);
      expect(ids, path).toEqual([otherId]);
    }
    const mine = (await listed(owner)).map((asset) => asset.id);
    expect(mine).toEqual(expect.arrayContaining([cover.id, qr.id]));
    expect(mine).not.toContain(otherId);
  });

  it('RL_AI_LIST is declared for this Worker and allows 30 lists a minute per account', () => {
    expect(RATE_LIMITS.RL_AI_LIST).toMatchObject({ limit: 30, periodSeconds: 60 });
    // The pool's binding from wrangler.toml (the same block in [env.staging] and [env.production]: forbidden-deps.test.ts).
    expect(typeof (env as Env).RL_AI_LIST?.limit).toBe('function');
  });

  it('per account: the 31st list in a minute answers 429 rate_limited with Retry-After; another account\'s counter is its own and unaffected', async () => {
    // A counting stand-in for the binding (the pool's counters roll over on the wall clock's minute, which a run could
    // straddle): it records the key each list is counted under.
    const counts = new Map<string, number>();
    const binding: RateLimitBinding = {
      limit: async ({ key }) => {
        counts.set(key, (counts.get(key) ?? 0) + 1);
        return { success: (counts.get(key) ?? 0) <= RATE_LIMITS.RL_AI_LIST.limit };
      },
    };
    const overrides = { RATE_LIMITS_DISABLED: '0', RL_AI_LIST: binding } as Partial<Env>;
    const first = await tool2Account('free', overrides);
    const second = await tool2Account('free', overrides);
    for (let n = 1; n <= RATE_LIMITS.RL_AI_LIST.limit; n += 1) expect((await dash(first, 'GET', '/api/ai/assets?limit=20')).status, `list ${n}`).toBe(200);
    const refused = await dash(first, 'GET', '/api/ai/assets?limit=20');
    expect(refused.status).toBe(429);
    expect(refused.headers.get('retry-after')).toBe('60');
    expect(((await refused.json()) as { error: { code: string; details?: unknown } }).error).toMatchObject({ code: 'rate_limited', details: { limit: 30, period_seconds: 60 } });
    // The other account: its own 30, then its own 429.
    for (let n = 1; n <= RATE_LIMITS.RL_AI_LIST.limit; n += 1) expect((await dash(second, 'GET', '/api/ai/assets')).status, `second, list ${n}`).toBe(200);
    expect((await dash(second, 'GET', '/api/ai/assets')).status).toBe(429);
    expect([...counts.keys()].sort()).toEqual([first.user.id, second.user.id].sort());
    expect(counts.get(first.user.id)).toBe(31);
    // Signed out, nothing is counted: the session comes first.
    await call('/api/ai/assets', {}, first.bindings);
    expect(counts.size).toBe(2);
    // The routes that make images are not counted here (RL_KEY counts them).
    expect((await dash(first, 'GET', '/api/ai/presets')).status).toBe(200);
    expect(counts.get(first.user.id)).toBe(31);
  });

  it('the pool\'s real binding: 30 lists, then 429, per account (outside the last seconds of a wall-clock minute)', async () => {
    // The local limiter counts per wall-clock minute: start early in one so the 31 lists fall in the same minute.
    const intoMinute = Date.now() % 60_000;
    if (intoMinute > 45_000) await new Promise((resolve) => setTimeout(resolve, 60_500 - intoMinute));
    const limited = { RATE_LIMITS_DISABLED: undefined } as Partial<Env>;
    const first = await tool2Account('starter', limited);
    const second = await tool2Account('starter', limited);
    const statuses: number[] = [];
    for (let n = 0; n <= RATE_LIMITS.RL_AI_LIST.limit; n += 1) statuses.push((await dash(first, 'GET', '/api/ai/assets')).status);
    expect(statuses.slice(0, RATE_LIMITS.RL_AI_LIST.limit).every((status) => status === 200)).toBe(true);
    expect(statuses.at(-1)).toBe(429);
    expect((await dash(second, 'GET', '/api/ai/assets')).status).toBe(200);
  }, 90_000);
});
