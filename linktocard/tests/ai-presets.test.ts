// Tool 2 brand presets (src/ai/presets.ts, AI-SPEC.md sections 5 and 9) through the real Worker
// app: the kill switch, create / list / read / change / delete with a session and with an API key,
// the field rules, at most AI.maxPresetsPerAccount per account, logos kept while a preset uses
// them and deleted with the last one, references switched off, and final covers read from a preset.
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AI, DAY_MS } from '../src/config';
import { first, run } from '../src/db/client';
import { runCleanup } from '../src/lib/cleanup';
import { mockOutbound, pathOf, postAccount, resetAi } from './ai-helpers';
import { PRESET, api, dash, makePreset, tool2Account, uploadLogo, type Json } from './ai-bulk-helpers';
import { ORIGIN, bytesOf, call, errorOf, pngDimensions } from './app-helpers';

beforeEach(() => {
  resetAi();
  mockOutbound();
});
afterEach(() => vi.restoreAllMocks());

const assetRow = (id: string) => first<{ id: string; expires_at: number | null; r2_key: string }>(env.DB, 'SELECT id, expires_at, r2_key FROM ai_assets WHERE id = ?1', id);

describe('the kill switch', () => {
  // Reading, deleting, cancelling and downloading keep working while off: tests/ai-switch-off.test.ts.
  it('answers 503 not_configured on every Tool 2 path that changes a preset or starts work while AI_ENABLED is off', async () => {
    const account = await tool2Account('starter', { AI_ENABLED: 'false' });
    for (const [method, path] of [
      ['POST', '/api/ai/presets'],
      ['PATCH', '/api/ai/presets/aip_x'],
      ['POST', '/api/ai/batches'],
      ['POST', '/api/ai/batches/aib_x/resume'],
    ] as const) {
      const response = await dash(account, method, path, {});
      expect(response.status, `${method} ${path}`).toBe(503);
      expect((await errorOf(response)).code).toBe('not_configured');
    }
    for (const [method, path] of [
      ['POST', '/v1/ai/presets'],
      ['PATCH', '/v1/ai/presets/aip_x'],
      ['POST', '/v1/ai/batches'],
      ['POST', '/v1/ai/batches/aib_x/resume'],
    ] as const) {
      const response = await api(account, method, path, {});
      expect(response.status, `${method} ${path}`).toBe(503);
      expect((await errorOf(response)).code).toBe('not_configured');
    }
  });
});

describe('presets', () => {
  it('creates, lists, reads, changes and deletes a preset with a session', async () => {
    const account = await tool2Account();
    const created = await makePreset(account, { name: '  Newsletter   header ', style: 'watercolor', palette: ['#1D4ED8'], size: 'header', layout: 'center', motif: 'waves' });
    expect(created).toMatchObject({ name: 'Newsletter header', style: 'watercolor', palette: ['#1d4ed8'], motif: 'waves', layout: 'center', size: 'header', width: 1200, height: 400, logo_id: null, reference_ids: [] });
    expect(created.id).toMatch(/^aip_[0-9a-z]+$/);
    const defaults = await makePreset(account, { name: 'Defaults', style: 'geometric' });
    expect(defaults).toMatchObject({ palette: [], motif: 'auto', layout: 'left', size: 'cover', width: 1200, height: 630 });

    const list = (await (await dash(account, 'GET', '/api/ai/presets')).json()) as { presets: Json[] };
    expect(list.presets.map((preset) => preset.id)).toEqual([created.id, defaults.id]);
    expect(await (await dash(account, 'GET', `/api/ai/presets/${created.id}`)).json()).toEqual(created);

    const changed = await dash(account, 'PATCH', `/api/ai/presets/${created.id}`, { name: 'Renamed', size: 'cover' });
    expect(changed.status).toBe(200);
    expect(await changed.json()).toMatchObject({ id: created.id, name: 'Renamed', style: 'watercolor', size: 'cover', width: 1200, height: 630 });

    expect((await dash(account, 'DELETE', `/api/ai/presets/${created.id}`)).status).toBe(204);
    expect((await dash(account, 'GET', `/api/ai/presets/${created.id}`)).status).toBe(404);
    expect((await dash(account, 'DELETE', `/api/ai/presets/${created.id}`)).status).toBe(404);
  });

  it('deletes a preset that a batch has used with 204, and the batch keeps its copy', async () => {
    // D1 counts the ON DELETE SET NULL update of ai_batches.preset_id in meta.changes (found while driving the dashboard).
    const account = await tool2Account();
    const preset = await makePreset(account, { name: 'Used by a batch', style: 'geometric' });
    const userId = (await first<{ user_id: string }>(env.DB, 'SELECT user_id FROM ai_presets WHERE id = ?1', preset.id))!.user_id;
    await run(env.DB, "INSERT INTO ai_batches (id, user_id, preset_id, preset, source, status, total, created_at) VALUES ('aib_used', ?1, ?2, '{}', 'items', 'done', 1, ?3)", userId, preset.id, Date.now());
    expect((await dash(account, 'DELETE', `/api/ai/presets/${preset.id}`)).status).toBe(204);
    expect((await dash(account, 'GET', `/api/ai/presets/${preset.id}`)).status).toBe(404);
    expect(await first<{ preset_id: string | null; preset: string }>(env.DB, "SELECT preset_id, preset FROM ai_batches WHERE id = 'aib_used'")).toEqual({ preset_id: null, preset: '{}' });
  });

  it('refuses fields that are missing, unknown or invalid with 400, naming the field', async () => {
    const account = await tool2Account();
    const fieldOf = async (body: unknown): Promise<unknown> => {
      const response = await dash(account, 'POST', '/api/ai/presets', body);
      expect(response.status, JSON.stringify(body)).toBe(400);
      return (await errorOf(response)).details?.field;
    };
    expect(await fieldOf({ style: 'geometric' })).toBe('name');
    expect(await fieldOf({ name: 'x'.repeat(AI.maxPresetNameChars + 1), style: 'geometric' })).toBe('name');
    expect(await fieldOf({ name: 'A', style: 'photo-of-a-person' })).toBe('style');
    expect(await fieldOf({ name: 'A', style: 'geometric', palette: ['red'] })).toBe('palette');
    expect(await fieldOf({ name: 'A', style: 'geometric', size: 'banner' })).toBe('size');
    expect(await fieldOf({ name: 'A', style: 'geometric', motif: 'faces' })).toBe('motif');
    const unknown = await dash(account, 'POST', '/api/ai/presets', { ...PRESET, prompt: 'a portrait' });
    expect(unknown.status).toBe(400);
    const references = await dash(account, 'POST', '/api/ai/presets', { ...PRESET, reference_ids: ['0'.repeat(64)] });
    expect(references.status).toBe(400);
    expect((await errorOf(references)).details).toMatchObject({ field: 'reference_ids', reason: 'references_disabled' });
    const created = await makePreset(account);
    expect((await dash(account, 'PATCH', `/api/ai/presets/${created.id}`, {})).status).toBe(400);
  });

  it('keeps at most AI.maxPresetsPerAccount presets per account', async () => {
    const account = await tool2Account();
    for (let i = 0; i < AI.maxPresetsPerAccount; i++) await makePreset(account, { name: `P${i}`, style: 'geometric' });
    const over = await dash(account, 'POST', '/api/ai/presets', { name: 'One more', style: 'geometric' });
    expect(over.status).toBe(409);
    expect((await errorOf(over)).details).toMatchObject({ max_presets: AI.maxPresetsPerAccount });
    // Another account has its own presets.
    const other = await tool2Account();
    expect((await dash(other, 'POST', '/api/ai/presets', PRESET)).status).toBe(201);
  });

  it('works with an API key, and one account never sees another account presets', async () => {
    const account = await tool2Account('pro');
    const created = await api(account, 'POST', '/v1/ai/presets', PRESET);
    expect(created.status).toBe(201);
    const preset = (await created.json()) as Json;
    expect(((await (await api(account, 'GET', '/v1/ai/presets')).json()) as { presets: Json[] }).presets.map((p) => p.id)).toEqual([preset.id]);
    expect((await api(account, 'PATCH', `/v1/ai/presets/${preset.id}`, { style: 'neon-night' })).status).toBe(200);

    const other = await tool2Account();
    expect(((await (await dash(other, 'GET', '/api/ai/presets')).json()) as { presets: Json[] }).presets).toEqual([]);
    expect((await dash(other, 'GET', `/api/ai/presets/${preset.id}`)).status).toBe(404);
    expect((await dash(other, 'PATCH', `/api/ai/presets/${preset.id}`, { name: 'Mine now' })).status).toBe(404);
    expect((await dash(other, 'DELETE', `/api/ai/presets/${preset.id}`)).status).toBe(404);
    expect((await api(account, 'DELETE', `/v1/ai/presets/${preset.id}`)).status).toBe(204);
  });

  it('changes refuse a cross-site request and need a session; reads need a session', async () => {
    const account = await tool2Account();
    const crossSite = await call('/api/ai/presets', { method: 'POST', headers: { cookie: account.cookie, origin: 'https://evil.example', 'content-type': 'application/json' }, body: JSON.stringify(PRESET) }, account.bindings);
    expect(crossSite.status).toBe(403);
    const noSession = await call('/api/ai/presets', { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify(PRESET) }, account.bindings);
    expect(noSession.status).toBe(401);
    expect((await call('/api/ai/presets', {}, account.bindings)).status).toBe(401);
    expect((await call('/v1/ai/presets', {}, account.bindings)).status).toBe(401);
  });
});

describe('logos in presets', () => {
  it('keeps a logo while a preset uses it, past the 24 hours of an upload, and deletes it with the last preset', async () => {
    const account = await tool2Account();
    const logo = await uploadLogo(account);
    expect((await assetRow(logo))?.expires_at).not.toBeNull();
    const a = await makePreset(account, { ...PRESET, name: 'A', logo_id: logo });
    const b = await makePreset(account, { ...PRESET, name: 'B', logo_id: logo });
    expect(a.logo_id).toBe(logo);
    expect((await assetRow(logo))?.expires_at).toBeNull();

    // The daily cleanup two days later leaves it.
    await runCleanup(env, Date.now() + 2 * DAY_MS);
    const kept = await assetRow(logo);
    expect(kept).not.toBeNull();
    expect(await env.BUCKET.head(kept!.r2_key)).not.toBeNull();

    // One preset stops using it: still used by the other.
    expect((await dash(account, 'PATCH', `/api/ai/presets/${a.id}`, { logo_id: null })).status).toBe(200);
    expect(await assetRow(logo)).not.toBeNull();
    // The last one goes: the logo and its object go too.
    expect((await dash(account, 'DELETE', `/api/ai/presets/${b.id}`)).status).toBe(204);
    expect(await assetRow(logo)).toBeNull();
    expect(await env.BUCKET.head(kept!.r2_key)).toBeNull();
  });

  it('refuses a logo that is not this account upload, or not a logo', async () => {
    const account = await tool2Account();
    const other = await tool2Account();
    const theirs = await uploadLogo(other);
    const response = await dash(account, 'POST', '/api/ai/presets', { ...PRESET, logo_id: theirs });
    expect(response.status).toBe(404);
    expect((await errorOf(response)).details?.field).toBe('logo_id');
    expect((await dash(account, 'POST', '/api/ai/presets', { ...PRESET, logo_id: 'not-an-id' })).status).toBe(404);
    // An expired upload is gone.
    const mine = await uploadLogo(account);
    await run(env.DB, 'UPDATE ai_assets SET expires_at = ?2 WHERE id = ?1', mine, Date.now() - 1);
    expect((await dash(account, 'POST', '/api/ai/presets', { ...PRESET, logo_id: mine })).status).toBe(404);
  });
});

describe('final covers from a preset', () => {
  it('fill in what the request leaves out: the header size, the layout and the logo', async () => {
    const account = await tool2Account();
    const logo = await uploadLogo(account);
    const preset = await makePreset(account, { name: 'Header', style: 'paper-cut', size: 'header', layout: 'center', logo_id: logo });
    const response = await postAccount({ cookie: account.cookie }, 'covers', { title: 'Weekly letter', preset_id: preset.id }, account.bindings);
    expect(response.status, await response.clone().text()).toBe(200);
    const cover = (await response.json()) as Json;
    expect(cover).toMatchObject({ width: 1200, height: 400, size: 'header', credits_used: 1 });
    const image = await call(pathOf(cover.url as string), {}, account.bindings);
    expect(pngDimensions(await bytesOf(image))).toEqual({ width: 1200, height: 400 });
  });
});
