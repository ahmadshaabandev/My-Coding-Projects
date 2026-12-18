// AI switched off (AI_ENABLED not "true"), owner's decision of 2026-11-28: "signed covers that were
// already made and paid for keep showing from R2. Only new generations stop."
//
//   - every route of src/routes/ai.ts in both states: what reads, deletes, cancels or downloads answers
//     the same on and off, and so does the "Report this QR code" form; what generates, checks with the
//     model, uploads, starts or resumes work, or creates or changes a preset answers 503 not_configured
//     while off (before the body is read) and works while on; on a database without the AI tables
//     (before migration 0009) what keeps working answers 503 not_configured while off, not 500
//   - signed cover URLs while off: a stored, paid cover is served from R2 as when on (GET, HEAD, 304),
//     also when only its ledger row holds the charge, and in the mark it was made with after a change of
//     plan; anything else is 503, and nothing is made or charged
//   - /i/ai/ keeps serving; /api/config says ai.enabled false; /api/me says ai_read_only for the
//     dashboard's read-only tab (false for an account without AI images, and before migration 0009)
//
// Through the real Worker app with the mock provider (tests/ai-helpers.ts, tests/ai-bulk-helpers.ts).
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockAi } from '../src/ai/mock';
import { buildAiCoverUrl } from '../src/ai/signed-cover';
import { first, run } from '../src/db/client';
import { encodePng } from '../src/render/png-writer';
import type { Env } from '../src/types';
import { COVER_PREVIEW, PREVIEW_BODY, QR_PREVIEW, REPORT, mockOutbound, pathOf, postAccount, postTool, resetAi } from './ai-helpers';
import { api, consume, dash, items, makePreset, tool2Account, type Json, type Tool2Account } from './ai-bulk-helpers';
import { ORIGIN, call, createSite, createUser, errorOf, sessionCookieFor, siteSecret, usageOf } from './app-helpers';

beforeEach(() => {
  resetAi();
  mockOutbound();
});
afterEach(() => vi.restoreAllMocks());

const OFF = { AI_ENABLED: 'false' } as const;
const local = (url: string): string => url.slice('http://localhost'.length);

interface World {
  account: Tool2Account;
  preset: Json;
  /** A second preset each state deletes once per surface. */
  spare: Json;
  spareApi: Json;
  cover: { id: string; path: string };
  batch: Json;
  /** A signed cover URL that was opened (made and charged) while on, and one never opened. */
  signedPaid: string;
  signedNew: string;
}

/** Everything an account has made while AI was on: a cover, a signed cover, a finished batch. */
async function world(): Promise<World> {
  const account = await tool2Account('starter');
  const site = await createSite(account.user.id);
  const preset = await makePreset(account, { name: 'Kept', style: 'geometric', palette: ['#0f766e'] });
  const spare = await makePreset(account, { name: 'Spare', style: 'watercolor' });
  const spareApi = await makePreset(account, { name: 'Spare API', style: 'watercolor' });
  const made = await postAccount({ cookie: account.cookie }, 'covers', { title: 'Made while on', style: 'geometric' }, account.bindings);
  expect(made.status).toBe(200);
  const coverJson = (await made.json()) as { id: string; url: string };
  const secret = await siteSecret(site);
  const signedPaid = local(await buildAiCoverUrl({ baseUrl: 'http://localhost', siteId: site.id, preset: preset.id as string, title: 'Signed while on', secret }));
  const signedNew = local(await buildAiCoverUrl({ baseUrl: 'http://localhost', siteId: site.id, preset: preset.id as string, title: 'Never opened', secret }));
  expect((await call(signedPaid, {}, account.bindings)).headers.get('x-ltc-credits-used')).toBe('1');
  const started = await dash(account, 'POST', '/api/ai/batches', { preset_id: preset.id, source: { items: items(1) } });
  expect(started.status).toBe(202);
  await consume(account);
  const batch = (await (await dash(account, 'GET', `/api/ai/batches/${((await started.json()) as Json).id}`)).json()) as Json;
  expect(batch.status).toBe('done');
  return { account, preset, spare, spareApi, cover: { id: coverJson.id, path: pathOf(coverJson.url) }, batch, signedPaid, signedNew };
}

function inState(w: World, state: 'on' | 'off'): Tool2Account {
  return state === 'on' ? w.account : { ...w.account, bindings: { ...w.account.bindings, ...OFF } as Env };
}

async function logoForm(): Promise<FormData> {
  const png = await encodePng({ data: new Uint8Array(120 * 40 * 4).fill(255), width: 120, height: 40 });
  const form = new FormData();
  form.append('file', new Blob([png], { type: 'image/png' }), 'logo.png');
  form.append('purpose', 'logo');
  form.append('rights_confirmed', 'true');
  return form;
}

describe('the routes that keep working while AI is off', () => {
  for (const state of ['on', 'off'] as const) {
    it(`read, delete, cancel and download with AI ${state}`, async () => {
      const w = await world();
      const a = inState(w, state);
      const generated = mockAi.generateCalls;
      const used = (await usageOf(w.account.user.id)).used;
      const batchId = w.batch.id as string;

      const assets = await dash(a, 'GET', '/api/ai/assets');
      expect(assets.status).toBe(200);
      expect(((await assets.json()) as { assets: Json[] }).assets.map((asset) => asset.kind)).toEqual(expect.arrayContaining(['cover']));
      for (const [surface, send] of [
        ['dash', (method: string, path: string) => dash(a, method, `/api/ai${path}`)],
        ['api', (method: string, path: string) => api(a, method, `/v1/ai${path}`)],
      ] as const) {
        const presets = await send('GET', '/presets');
        expect(presets.status, surface).toBe(200);
        expect(((await presets.json()) as { presets: Json[] }).presets.map((preset) => preset.name), surface).toContain('Kept');
        expect((await send('GET', `/presets/${w.preset.id}`)).status, surface).toBe(200);
        expect((await send('GET', '/batches')).status, surface).toBe(200);
        const one = await send('GET', `/batches/${batchId}`);
        expect(one.status, surface).toBe(200);
        expect(((await one.json()) as Json).counts.done, surface).toBe(1);
        const zip = await send('GET', `/batches/${batchId}/zip`);
        expect(zip.status, surface).toBe(200);
        expect(zip.headers.get('content-type'), surface).toBe('application/zip');
        await zip.arrayBuffer();
        // A finished batch: cancel changes nothing and answers it.
        const cancelled = await send('POST', `/batches/${batchId}/cancel`);
        expect(cancelled.status, surface).toBe(200);
        expect(((await cancelled.json()) as Json).status, surface).toBe('done');
      }
      expect((await dash(a, 'DELETE', `/api/ai/presets/${w.spare.id}`)).status).toBe(204);
      expect((await api(a, 'DELETE', `/v1/ai/presets/${w.spareApi.id}`)).status).toBe(204);
      // Stored images stay online, and the owner can delete them.
      expect((await call(w.cover.path, {}, a.bindings)).status).toBe(200);
      expect((await dash(a, 'DELETE', `/api/ai/assets/${w.cover.id}`)).status).toBe(204);
      expect((await call(w.cover.path, {}, a.bindings)).status).toBe(404);
      // A paid signed cover keeps showing.
      const signed = await call(w.signedPaid, {}, a.bindings);
      expect(signed.status).toBe(200);
      expect(signed.headers.get('x-ltc-credits-used')).toBe('0');
      await signed.arrayBuffer();

      expect(mockAi.generateCalls).toBe(generated);
      expect((await usageOf(w.account.user.id)).used).toBe(used);
    });
  }

  it('cancels a running batch while off, and its queued covers fail uncharged when their messages come', async () => {
    const w = await world();
    const started = (await (await dash(w.account, 'POST', '/api/ai/batches', { preset_id: w.preset.id, source: { items: items(2, 'Later') } })).json()) as Json;
    const off = inState(w, 'off');
    const used = (await usageOf(w.account.user.id)).used;
    await consume(w.account, [{ body: w.account.queue.sent.shift()!.body }], off.bindings);
    const cancelled = await dash(off, 'POST', `/api/ai/batches/${started.id}/cancel`);
    expect(cancelled.status).toBe(200);
    const after = (await (await dash(off, 'GET', `/api/ai/batches/${started.id}`)).json()) as Json;
    expect(after.counts).toMatchObject({ done: 0, failed: 1, cancelled: 1 });
    expect(mockAi.generateCalls).toBe(3);
    expect((await usageOf(w.account.user.id)).used).toBe(used);
  });
});

describe('the routes that stop while AI is off', () => {
  it('answer 503 not_configured while off, before the body is read, and nothing is generated, checked or charged', async () => {
    const w = await world();
    const off = inState(w, 'off');
    const batchId = w.batch.id as string;
    const generated = mockAi.generateCalls;
    const checked = mockAi.checkCalls;
    const used = (await usageOf(w.account.user.id)).used;
    let pulled = false;
    const body = (): ReadableStream =>
      new ReadableStream(
        {
          pull() {
            pulled = true;
            throw new Error('the body was read');
          },
        },
        { highWaterMark: 0 },
      );
    const session = { origin: ORIGIN, cookie: w.account.cookie, 'content-type': 'application/json' };
    const key = { authorization: `Bearer ${w.account.key}`, 'content-type': 'application/json' };
    const routes: Array<[string, string, Record<string, string>]> = [
      ['POST', COVER_PREVIEW, { origin: ORIGIN, 'content-type': 'application/json' }],
      ['POST', QR_PREVIEW, { origin: ORIGIN, 'content-type': 'application/json' }],
      // POST /api/tools/ai/report keeps working while off (below: it makes no image).
      ['POST', '/api/ai/covers', session],
      ['POST', '/api/ai/qr', session],
      ['POST', '/api/ai/uploads', { origin: ORIGIN, cookie: w.account.cookie, 'content-type': 'multipart/form-data; boundary=x' }],
      ['POST', '/api/ai/presets', session],
      ['PATCH', `/api/ai/presets/${w.preset.id}`, session],
      ['POST', '/api/ai/batches', session],
      ['POST', `/api/ai/batches/${batchId}/resume`, session],
      ['POST', '/v1/ai/covers', key],
      ['POST', '/v1/ai/qr', key],
      ['POST', '/v1/ai/presets', key],
      ['PATCH', `/v1/ai/presets/${w.preset.id}`, key],
      ['POST', '/v1/ai/batches', key],
      ['POST', `/v1/ai/batches/${batchId}/resume`, key],
    ];
    for (const [method, path, headers] of routes) {
      const response = await call(path, { method, headers, body: body() }, off.bindings);
      expect(response.status, `${method} ${path}`).toBe(503);
      expect((await errorOf(response)).code, `${method} ${path}`).toBe('not_configured');
    }
    // A signed cover URL that was never opened: not made while off.
    const fresh = await call(w.signedNew, {}, off.bindings);
    expect(fresh.status).toBe(503);
    expect((await errorOf(fresh)).code).toBe('not_configured');
    expect((await call(w.signedNew, { method: 'HEAD' }, off.bindings)).status).toBe(503);

    expect(pulled).toBe(false);
    expect(mockAi.generateCalls).toBe(generated);
    expect(mockAi.checkCalls).toBe(checked);
    expect((await usageOf(w.account.user.id)).used).toBe(used);
  });

  it('each works while on', async () => {
    const w = await world();
    const a = w.account;
    const batchId = w.batch.id as string;
    expect((await postTool(COVER_PREVIEW, PREVIEW_BODY)).status).toBe(200);
    expect((await postTool(QR_PREVIEW, { url: 'https://example.com/menu', style: 'geometric', turnstile_token: 't' })).status).toBe(200);
    expect((await postTool(REPORT, { url_or_id: 'https://example.com/menu', reason: 'Testing the form.' })).status).toBe(202);
    expect((await postAccount({ cookie: a.cookie }, 'covers', { title: 'On', style: 'geometric' }, a.bindings)).status).toBe(200);
    expect((await postAccount({ cookie: a.cookie }, 'qr', { url: 'https://example.com/menu', style: 'geometric' }, a.bindings)).status).toBe(200);
    expect((await postAccount({ key: a.key }, 'covers', { title: 'On', style: 'geometric' }, a.bindings)).status).toBe(200);
    expect((await postAccount({ key: a.key }, 'qr', { url: 'https://example.com/menu', style: 'geometric' }, a.bindings)).status).toBe(200);
    expect((await call('/api/ai/uploads', { method: 'POST', headers: { origin: ORIGIN, cookie: a.cookie }, body: await logoForm() }, a.bindings)).status).toBe(200);
    expect((await dash(a, 'POST', '/api/ai/presets', { name: 'New', style: 'geometric' })).status).toBe(201);
    expect((await api(a, 'POST', '/v1/ai/presets', { name: 'New API', style: 'geometric' })).status).toBe(201);
    expect((await dash(a, 'PATCH', `/api/ai/presets/${w.preset.id}`, { name: 'Renamed' })).status).toBe(200);
    expect((await api(a, 'PATCH', `/v1/ai/presets/${w.preset.id}`, { name: 'Renamed again' })).status).toBe(200);
    expect((await dash(a, 'POST', '/api/ai/batches', { preset_id: w.preset.id, source: { items: items(1) } })).status).toBe(202);
    expect((await api(a, 'POST', '/v1/ai/batches', { preset_id: w.preset.id, source: { items: items(1) } })).status).toBe(202);
    // Resume reaches the job (a finished one cannot be resumed): the switch let it through.
    for (const response of [await dash(a, 'POST', `/api/ai/batches/${batchId}/resume`), await api(a, 'POST', `/v1/ai/batches/${batchId}/resume`)]) {
      expect(response.status).toBe(409);
      expect((await errorOf(response)).code).toBe('conflict');
    }
    const fresh = await call(w.signedNew, {}, a.bindings);
    expect(fresh.status).toBe(200);
    expect(fresh.headers.get('x-ltc-credits-used')).toBe('1');
  });
});

describe('signed cover URLs while AI is off', () => {
  it('serve a stored, paid cover from R2 exactly as when on: GET, HEAD and 304, never charged', async () => {
    const w = await world();
    const on = await call(w.signedPaid, {}, w.account.bindings);
    const onBytes = new Uint8Array(await on.arrayBuffer());
    const off = inState(w, 'off').bindings;
    const generated = mockAi.generateCalls;
    const used = (await usageOf(w.account.user.id)).used;

    const got = await call(w.signedPaid, {}, off);
    expect(got.status).toBe(200);
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(onBytes);
    for (const name of ['content-type', 'cache-control', 'etag', 'x-ltc-cache', 'x-ltc-credits-used', 'content-length']) expect(got.headers.get(name), name).toBe(on.headers.get(name));
    const head = await call(w.signedPaid, { method: 'HEAD' }, off);
    expect(head.status).toBe(200);
    expect(head.headers.get('content-length')).toBe(String(onBytes.byteLength));
    expect(await head.text()).toBe('');
    expect((await call(w.signedPaid, { headers: { 'if-none-match': got.headers.get('etag')! } }, off)).status).toBe(304);

    expect(mockAi.generateCalls).toBe(generated);
    expect((await usageOf(w.account.user.id)).used).toBe(used);
  });

  it('serve one whose charge only the ledger holds; without any charge it is 503, and a bad signature is refused as when on', async () => {
    const w = await world();
    const off = inState(w, 'off').bindings;
    const row = (await first<{ id: string; meta: string }>(env.DB, "SELECT id, meta FROM ai_assets WHERE owner_id = ?1 AND kind = 'cover' AND meta LIKE '%\"signed\":true%'", w.account.user.id))!;
    const chargeKey = (JSON.parse(row.meta) as { charge_key: string }).charge_key;
    // Neither marked charged nor remembered by a charge record: only the ledger row is left.
    await run(env.DB, 'UPDATE ai_assets SET charged_to = NULL, credits_used = 0 WHERE id = ?1', row.id);
    await run(env.DB, 'DELETE FROM tool_usage WHERE instr(bucket, ?1) > 0', chargeKey);
    expect((await call(w.signedPaid, {}, off)).status).toBe(200);
    // And without the ledger row: nothing says it was paid for.
    await run(env.DB, 'DELETE FROM renders WHERE cache_key = ?1', row.id);
    const unpaid = await call(w.signedPaid, {}, off);
    expect(unpaid.status).toBe(503);
    expect((await errorOf(unpaid)).code).toBe('not_configured');
    expect((await call(w.signedPaid, { method: 'HEAD' }, off)).status).toBe(503);

    const altered = await call(w.signedPaid.replace('Signed+while+on', 'Signed+while+of'), {}, off);
    expect(altered.status).toBe(403);
    expect((await errorOf(altered)).code).toBe('invalid_signature');
    expect(mockAi.generateCalls).toBe(3);
  });
});

describe('/api/config and /api/me while AI is off', () => {
  it('say ai.enabled false, and ai_read_only for an account with AI images', async () => {
    const w = await world();
    const off = inState(w, 'off');
    expect(((await (await call('/api/config', {}, off.bindings)).json()) as Json).ai).toEqual({ enabled: false });
    expect(((await (await dash(off, 'GET', '/api/me')).json()) as Json).ai_read_only).toBe(true);
    // On: no such field.
    expect((await (await dash(w.account, 'GET', '/api/me')).json()) as Json).not.toHaveProperty('ai_read_only');
    // An account without AI images.
    const user = await createUser('starter');
    const plain = { cookie: await sessionCookieFor(user.id), bindings: off.bindings };
    expect(((await (await dash(plain, 'GET', '/api/me')).json()) as Json).ai_read_only).toBe(false);
  });

  it('answer /api/me before migration 0009 (no ai_assets table) with ai_read_only false', async () => {
    const user = await createUser('starter');
    const db = new Proxy(env.DB, {
      get(target, prop) {
        if (prop === 'prepare') {
          return (sql: string) => {
            if (sql.includes('FROM ai_assets')) throw new Error('D1_ERROR: no such table: ai_assets: SQLITE_ERROR');
            return target.prepare(sql);
          };
        }
        const value = Reflect.get(target, prop, target) as unknown;
        return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
      },
    });
    const response = await dash({ cookie: await sessionCookieFor(user.id), bindings: { ...env, ...OFF, DB: db } as Env }, 'GET', '/api/me');
    expect(response.status).toBe(200);
    expect(((await response.json()) as Json).ai_read_only).toBe(false);
  });
});

describe('verification of 2026-11-28: gaps found after the first implementation', () => {
  it('a paid signed cover keeps showing after a change of plan changed its mark: the stored copy, not a new drawing', async () => {
    const w = await world();
    const onBytes = new Uint8Array(await (await call(w.signedPaid, {}, w.account.bindings)).arrayBuffer());
    const off = inState(w, 'off').bindings;
    const generated = mockAi.generateCalls;
    // Starter to Free: the URL now asks for the Free mark, which needs a new drawing while on.
    await run(env.DB, "UPDATE users SET plan = 'free' WHERE id = ?1", w.account.user.id);
    const got = await call(w.signedPaid, {}, off);
    expect(got.status).toBe(200);
    expect(got.headers.get('x-ltc-credits-used')).toBe('0');
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(onBytes);
    const head = await call(w.signedPaid, { method: 'HEAD' }, off);
    expect(head.status).toBe(200);
    expect(await head.text()).toBe('');
    // Never made: still 503 in either mark.
    expect((await call(w.signedNew, {}, off)).status).toBe(503);
    expect(mockAi.generateCalls).toBe(generated);
    expect((await usageOf(w.account.user.id)).used).toBe(1 + 1 + 1);
  });

  it('a paid signed cover whose stored copy the owner deleted while off answers 503, and is not drawn again', async () => {
    const w = await world();
    const off = inState(w, 'off');
    const row = (await first<{ id: string }>(env.DB, "SELECT id FROM ai_assets WHERE owner_id = ?1 AND kind = 'cover' AND meta LIKE '%\"signed\":true%'", w.account.user.id))!;
    expect((await dash(off, 'DELETE', `/api/ai/assets/${row.id}`)).status).toBe(204);
    const generated = mockAi.generateCalls;
    for (const method of ['GET', 'HEAD']) {
      const response = await call(w.signedPaid, { method }, off.bindings);
      expect(response.status, method).toBe(503);
    }
    expect(mockAi.generateCalls).toBe(generated);
  });

  it('keeps the "Report this QR code" form working while off (it makes no image), as the page still shows it', async () => {
    const off = { ...env, ...OFF } as Env;
    const response = await postTool(REPORT, { url_or_id: 'https://example.com/harmful', reason: 'Reported while AI is paused.' }, { bindings: off });
    expect(response.status).toBe(202);
    const logged = await first<{ count: number }>(env.DB, "SELECT COUNT(*) AS count FROM ai_abuse_log WHERE kind = 'report' AND reason = ?1", 'Reported while AI is paused.');
    expect(logged!.count).toBe(1);
    expect(mockAi.generateCalls + mockAi.checkCalls).toBe(0);
    // The previews next to it still stop.
    expect((await postTool(COVER_PREVIEW, PREVIEW_BODY, { bindings: off })).status).toBe(503);
  });

  it('answers 503 not_configured, not 500, on what keeps working while off, on a database without the AI tables (production before migration 0009)', async () => {
    const user = await createUser('starter');
    const site = await createSite(user.id);
    const db = new Proxy(env.DB, {
      get(target, prop) {
        if (prop === 'prepare') {
          return (sql: string) => {
            if (/\b(?:ai_assets|ai_presets|ai_batches|ai_batch_items|ai_abuse_log)\b/.test(sql)) throw new Error('D1_ERROR: no such table: ai_assets: SQLITE_ERROR');
            return target.prepare(sql);
          };
        }
        const value = Reflect.get(target, prop, target) as unknown;
        return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
      },
    });
    const bindings = { ...env, ...OFF, DB: db } as Env;
    const account = { cookie: await sessionCookieFor(user.id), bindings };
    const signed = local(await buildAiCoverUrl({ baseUrl: 'http://localhost', siteId: site.id, preset: 'aip_x', title: 'Before 0009', secret: await siteSecret(site) }));
    const responses: Array<[string, Response]> = [
      ['GET /api/ai/assets', await dash(account, 'GET', '/api/ai/assets')],
      ['DELETE /api/ai/assets', await dash(account, 'DELETE', `/api/ai/assets/${'a'.repeat(64)}`)],
      ['GET /api/ai/presets', await dash(account, 'GET', '/api/ai/presets')],
      ['GET /api/ai/batches', await dash(account, 'GET', '/api/ai/batches')],
      ['signed cover', await call(signed, {}, bindings)],
      ['report', await postTool(REPORT, { url_or_id: 'https://example.com/x', reason: 'Before 0009.' }, { bindings })],
    ];
    for (const [name, response] of responses) {
      expect(response.status, name).toBe(503);
      expect((await errorOf(response)).code, name).toBe('not_configured');
    }
    // An AI image address with a well-formed id is a plain 404 there, not a 500.
    const image = await call(`/i/ai/${'b'.repeat(64)}.png`, {}, bindings);
    expect(image.status).toBe(404);
  });
});
