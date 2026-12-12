// Signed cover URLs (src/ai/signed-cover.ts; AI-SPEC.md sections 5 and 9) through the real Worker
// app with the mock provider: the card signing recipe and nothing else accepted, the signature
// verified before anything else is read, generated once and charged once (later views free from
// R2, also two first views at once), the charge remembered when the plan's mark changes, HEAD never
// generating, the Free plan's rules, and the daily budget applying to every cover.
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockAi } from '../src/ai/mock';
import { buildAiCoverUrl } from '../src/ai/signed-cover';
import { first, run } from '../src/db/client';
import type { SiteRow } from '../src/types';
import { addTopup, mockOutbound, resetAi } from './ai-helpers';
import { dash, makePreset, tool2Account, type Json, type Tool2Account } from './ai-bulk-helpers';
import { bytesOf, call, createSite, errorOf, isPng, pngDimensions, reversedQuery, siteSecret, usageOf } from './app-helpers';

beforeEach(() => {
  resetAi();
  mockOutbound();
});
afterEach(() => vi.restoreAllMocks());

interface Setup {
  account: Tool2Account;
  site: SiteRow;
  preset: Json;
}

async function setup(plan: 'free' | 'starter' | 'pro' = 'starter', presetBody?: Json): Promise<Setup> {
  const account = await tool2Account(plan);
  const site = await createSite(account.user.id);
  const preset = await makePreset(account, presetBody ?? { name: 'Signed', style: 'geometric', palette: ['#0f766e'] });
  return { account, site, preset };
}

async function coverPath(s: Setup, params: { title: string; description?: string; preset?: string }, secret?: string): Promise<string> {
  const url = await buildAiCoverUrl({
    baseUrl: 'http://localhost',
    siteId: s.site.id,
    preset: params.preset ?? (s.preset.id as string),
    title: params.title,
    ...(params.description !== undefined ? { description: params.description } : {}),
    secret: secret ?? (await siteSecret(s.site)),
  });
  return url.slice('http://localhost'.length);
}

function view(s: Setup, path: string, init: RequestInit = {}): Promise<Response> {
  return call(path, init, s.account.bindings);
}

const assetCount = async (userId: string) => (await first<{ n: number }>(env.DB, "SELECT COUNT(*) AS n FROM ai_assets WHERE owner_id = ?1 AND kind = 'cover'", userId))!.n;

describe('generated once, charged once', () => {
  it('the first view makes and charges the cover; every later view is served from R2 for free', async () => {
    const s = await setup('starter');
    const path = await coverPath(s, { title: 'Ten ways to plan a garden', description: 'Start with the light.' });
    const firstView = await view(s, path);
    expect(firstView.status).toBe(200);
    expect(firstView.headers.get('content-type')).toBe('image/png');
    expect(firstView.headers.get('x-ltc-credits-used')).toBe('1');
    expect(firstView.headers.get('x-ltc-cache')).toBe('miss');
    expect(firstView.headers.get('cache-control')).toMatch(/^public, max-age=\d+$/);
    const png = await bytesOf(firstView);
    expect(isPng(png)).toBe(true);
    expect(pngDimensions(png)).toEqual({ width: 1200, height: 630 });
    expect(mockAi.generateCalls).toBe(1);
    expect((await usageOf(s.account.user.id)).used).toBe(1);

    for (const again of [path, reversedQuery(path)]) {
      const later = await view(s, again);
      expect(later.status).toBe(200);
      expect(later.headers.get('x-ltc-credits-used')).toBe('0');
      expect(later.headers.get('x-ltc-cache')).toBe('hit');
      expect(await bytesOf(later)).toEqual(png);
    }
    // A conditional request is answered 304 without the body.
    const etag = firstView.headers.get('etag')!;
    expect((await view(s, path, { headers: { 'if-none-match': etag } })).status).toBe(304);
    expect(mockAi.generateCalls).toBe(1);
    expect((await usageOf(s.account.user.id)).used).toBe(1);
    expect(await assetCount(s.account.user.id)).toBe(1);

    // Another text is another cover.
    const other = await view(s, await coverPath(s, { title: 'Ten ways to plan a garden' }));
    expect(other.headers.get('x-ltc-credits-used')).toBe('1');
    expect((await usageOf(s.account.user.id)).used).toBe(2);
  });

  it('two first views at once make one charge', async () => {
    const s = await setup('pro');
    const path = await coverPath(s, { title: 'Both at once' });
    const [a, b] = await Promise.all([view(s, path), view(s, path)]);
    expect([a.status, b.status]).toEqual([200, 200]);
    const credits = Number(a.headers.get('x-ltc-credits-used')) + Number(b.headers.get('x-ltc-credits-used'));
    expect(credits).toBe(1);
    expect((await usageOf(s.account.user.id)).used).toBe(1);
    expect(await assetCount(s.account.user.id)).toBe(1);
    expect(await bytesOf(a)).toEqual(await bytesOf(b));
  });

  it('a change of the plan mark makes the cover again without a new charge while the charge is remembered', async () => {
    const s = await setup('free');
    await addTopup(s.account.user.id, 1);
    const path = await coverPath(s, { title: 'Marked, then not' });
    const marked = await view(s, path);
    expect(marked.status).toBe(200);
    expect(marked.headers.get('x-ltc-credits-used')).toBe('1');
    expect((await usageOf(s.account.user.id)).topup_remaining).toBe(0);
    const markedPng = await bytesOf(marked);

    await run(env.DB, "UPDATE users SET plan = 'starter' WHERE id = ?1", s.account.user.id);
    const unmarked = await view(s, path);
    expect(unmarked.status).toBe(200);
    expect(unmarked.headers.get('x-ltc-credits-used')).toBe('0');
    expect(await bytesOf(unmarked)).not.toEqual(markedPng);
    expect(mockAi.generateCalls).toBe(2);
    expect((await usageOf(s.account.user.id)).used).toBe(0);
    // And then from R2.
    expect((await view(s, path)).headers.get('x-ltc-cache')).toBe('hit');
    expect(mockAi.generateCalls).toBe(2);
  });

  it('a cover stored by an attempt that stopped before its charge is charged on the next view, once', async () => {
    const s = await setup('starter');
    const path = await coverPath(s, { title: 'Stored, not charged' });
    expect((await view(s, path)).headers.get('x-ltc-credits-used')).toBe('1');
    // As if that attempt had stopped between storing the cover and taking the credit.
    const row = (await first<{ id: string }>(env.DB, "SELECT id FROM ai_assets WHERE owner_id = ?1 AND kind = 'cover'", s.account.user.id))!;
    await run(env.DB, 'UPDATE ai_assets SET charged_to = NULL, credits_used = 0 WHERE id = ?1', row.id);
    await run(env.DB, 'DELETE FROM renders WHERE cache_key = ?1', row.id);
    await run(env.DB, "DELETE FROM tool_usage WHERE bucket LIKE 'emailpaid:' || ?1 || ':%'", s.account.user.id);
    const used = (await usageOf(s.account.user.id)).used;
    const next = await view(s, path);
    expect(next.status).toBe(200);
    expect(next.headers.get('x-ltc-credits-used')).toBe('1');
    expect((await view(s, path)).headers.get('x-ltc-credits-used')).toBe('0');
    expect((await usageOf(s.account.user.id)).used).toBe(used + 1);
    expect(mockAi.generateCalls).toBe(1);
  });

  it('editing or deleting the preset later leaves a cover already made as it is', async () => {
    const s = await setup('starter');
    const path = await coverPath(s, { title: 'Kept as made' });
    const made = await bytesOf(await view(s, path));
    expect((await dash(s.account, 'PATCH', `/api/ai/presets/${s.preset.id}`, { style: 'neon-night' })).status).toBe(200);
    expect(await bytesOf(await view(s, path))).toEqual(made);
    expect((await dash(s.account, 'DELETE', `/api/ai/presets/${s.preset.id}`)).status).toBe(204);
    expect(await bytesOf(await view(s, path))).toEqual(made);
    // A new title with the deleted preset cannot be made.
    const missing = await view(s, await coverPath(s, { title: 'Something new' }));
    expect(missing.status).toBe(404);
    expect(mockAi.generateCalls).toBe(1);
  });

  it('HEAD never generates and never charges', async () => {
    const s = await setup('starter');
    const path = await coverPath(s, { title: 'Head first' });
    const head = await view(s, path, { method: 'HEAD' });
    expect(head.status).toBe(200);
    expect(head.headers.get('x-ltc-cache')).toBe('miss');
    expect(head.headers.get('x-ltc-credits-used')).toBe('0');
    expect(mockAi.generateCalls).toBe(0);
    expect((await usageOf(s.account.user.id)).used).toBe(0);
    await view(s, path);
    const stored = await view(s, path, { method: 'HEAD' });
    expect(stored.headers.get('x-ltc-cache')).toBe('hit');
    expect(Number(stored.headers.get('content-length'))).toBeGreaterThan(0);
  });
});

describe('a refused generation', () => {
  it('is remembered: the next views answer the same 422 without a model call; editing the preset allows a new try', async () => {
    const s = await setup('starter');
    const path = await coverPath(s, { title: 'Field notes from the allotment' });
    // Both tries of the first view are refused by the output check (the generation and its one retry).
    const unclean = { readable_text: false, document_or_form: true, human_face: false, person_or_body: false, brand_logo: false, nudity: false };
    mockAi.nextCheckAnswers.push(unclean, unclean);
    const refused = await view(s, path);
    expect(refused.status).toBe(422);
    expect((await errorOf(refused)).code).toBe('unclean_output');
    const calls = mockAi.generateCalls;
    expect(calls).toBe(2);

    const again = await view(s, path);
    expect(again.status).toBe(422);
    expect((await errorOf(again)).code).toBe('unclean_output');
    expect(mockAi.generateCalls).toBe(calls);
    expect(await usageOf(s.account.user.id)).toMatchObject({ used: 0 });

    // A change to the preset is a new try (the memory key includes the preset's last change).
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect((await dash(s.account, 'PATCH', `/api/ai/presets/${s.preset.id}`, { palette: ['#1d4ed8'] })).status).toBe(200);
    const retried = await view(s, path);
    expect(retried.status).toBe(200);
    expect(mockAi.generateCalls).toBe(calls + 1);
  });
});

describe('the signature', () => {
  it('is verified before anything else: an altered, unsigned or extended URL is 403, even for a preset that does not exist', async () => {
    const s = await setup('starter');
    const path = await coverPath(s, { title: 'Signed title' });
    const reasonOf = async (candidate: string): Promise<unknown> => {
      const response = await view(s, candidate);
      expect(response.status, candidate).toBe(403);
      const error = await errorOf(response);
      expect(error.code).toBe('invalid_signature');
      return error.details?.reason;
    };
    expect(await reasonOf(path.replace('Signed+title', 'Other+title'))).toBe('signature_mismatch');
    expect(await reasonOf(path.replace(/&sig=[0-9a-f]+/, ''))).toBe('missing_sig');
    expect(await reasonOf(path.replace(/sig=[0-9a-f]+/, 'sig=xyz'))).toBe('malformed_sig');
    expect(await reasonOf(`${path}&size=header`)).toBe('unknown_param');
    expect(await reasonOf(`${path}&title=again`)).toBe('duplicate_param');
    expect(await reasonOf(await coverPath(s, { title: 'Signed with another secret' }, 'lts_wrong'))).toBe('signature_mismatch');
    // A wrong signature on a preset that does not exist: refused for the signature, nothing read.
    expect(await reasonOf((await coverPath(s, { title: 'x', preset: 'aip_doesnotexist' })).replace(/sig=[0-9a-f]{4}/, 'sig=0000'))).toBe('signature_mismatch');
    expect(mockAi.generateCalls).toBe(0);
    expect((await usageOf(s.account.user.id)).used).toBe(0);
  });

  it('after the signature: 404 for an unknown site or preset, 400 for a missing or too long title', async () => {
    const s = await setup('starter');
    expect((await view(s, '/v1/ai/cover/s_unknown.png?preset=aip_x&title=x&sig=' + '0'.repeat(64))).status).toBe(404);
    expect((await view(s, '/v1/ai/cover/bad.path.png')).status).toBe(404);
    expect((await view(s, await coverPath(s, { title: 'x', preset: 'aip_doesnotexist' }))).status).toBe(404);
    const noTitle = await view(s, await coverPath(s, { title: '   ' }));
    expect(noTitle.status).toBe(400);
    expect((await errorOf(noTitle)).details?.field).toBe('title');
    expect((await view(s, await coverPath(s, { title: 'x'.repeat(121) }))).status).toBe(400);
    expect(mockAi.generateCalls).toBe(0);
  });

  it('a preset of another account cannot be used, even signed with this site', async () => {
    const s = await setup('starter');
    const other = await tool2Account('starter');
    const theirs = await makePreset(other);
    expect((await view(s, await coverPath(s, { title: 'Borrowed', preset: theirs.id as string }))).status).toBe(404);
  });
});

describe('credits and limits', () => {
  it('the Free plan needs top-up credits (402 ai_credits_required, nothing stored); a top-up pays', async () => {
    const s = await setup('free');
    const path = await coverPath(s, { title: 'Free plan cover' });
    const refused = await view(s, path);
    expect(refused.status).toBe(402);
    expect((await errorOf(refused)).code).toBe('ai_credits_required');
    expect(mockAi.generateCalls).toBe(0);
    expect(await assetCount(s.account.user.id)).toBe(0);
    await addTopup(s.account.user.id, 2);
    const paid = await view(s, path);
    expect(paid.status).toBe(200);
    expect(paid.headers.get('x-ltc-credits-used')).toBe('1');
    expect((await usageOf(s.account.user.id)).topup_remaining).toBe(1);
  });

  it('the daily neuron budget applies: 503 ai_busy, nothing charged; a stored cover is still served', async () => {
    const s = await setup('starter');
    const stored = await coverPath(s, { title: 'Made before the limit' });
    expect((await view(s, stored)).status).toBe(200);
    const tight = { ...s, account: { ...s.account, bindings: { ...s.account.bindings, AI_DAILY_NEURON_BUDGET: '1' } } };
    const busy = await view(tight, await coverPath(s, { title: 'After the limit' }));
    expect(busy.status).toBe(503);
    expect((await errorOf(busy)).code).toBe('ai_busy');
    expect((await view(tight, stored)).status).toBe(200);
    expect((await usageOf(s.account.user.id)).used).toBe(1);
  });
});
