// The display copy of a paid cover or QR code (docs/proposals/2026-12-next-change-plan.md, Part 1 B; the owner's
// answer of 2026-12-05: "JPEG display copy, our pages only, with the screen-scan test for QR"):
//   - every paid cover and QR code is stored with a JPEG display copy beside its PNG (a cover at its own size, 1200 x
//     630 or 1200 x 400; a QR code at AI.displayCopy.qrSide, 1024 px), drawn from the same pixels, recorded in the
//     image's meta (display: { width, height, bytes }); the PNG itself is unchanged
//   - GET /i/ai/{id}-display.jpg serves it under exactly its image's checks (paid, not expired, owner there and not
//     suspended) and charges nothing; anything else is 404
//   - preview_url names it only where it exists, and only in the tool pages' answers (POST /api/ai/covers, /api/ai/qr,
//     their replays) and GET /api/ai/assets; /v1 answers are as they were
//   - it is deleted wherever its PNG is: DELETE /api/ai/assets, the 402 after a store, the unpaid and expired
//     cleanups, a failed row write, account deletion
//   - each copy of the fixtures is under 300 KB (AI.displayCopy.targetBytes), and the QR copy still decodes to its URL
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { composeCover, displayCopyOf, type PixelImage } from '../src/ai/compose';
import { mockPixels } from '../src/ai/mock';
import { composeVerifiedQr, decodeQr } from '../src/ai/qr';
import { buildAiCoverUrl } from '../src/ai/signed-cover';
import { deleteAsset, deleteExpiredAiAssets, storeAsset, type AiAssetRow } from '../src/ai/storage';
import { AI, DAY_MS } from '../src/config';
import { all, first, run } from '../src/db/client';
import { runCleanup } from '../src/lib/cleanup';
import { encodeRasterJpeg, rasterize } from '../src/render/engine';
import type { Env } from '../src/types';
import { addTopup, failingDb, gatedDb, mockOutbound, pathOf, postAccount, postTool, QR_PREVIEW, resetAi } from './ai-helpers';
import { api, consume, dash, makePreset, tool2Account, type Json, type Tool2Account } from './ai-bulk-helpers';
import { bytesOf, call, createSite, errorOf, isJpeg, isPng, pngDimensions, renderCount, setUsed, siteSecret, usageOf } from './app-helpers';
import { decodePng, diffPixels, toBase64 } from './helpers';
// Vite inline imports: real model backgrounds of the site's gallery, as data: URIs.
import coverCircuits from '../site/public/assets/img/ai/cover-circuits.jpg?inline';
import coverPrisms from '../site/public/assets/img/ai/cover-prisms.jpg?inline';
import coverTiles from '../site/public/assets/img/ai/cover-tiles.jpg?inline';
import coverWatercolor from '../site/public/assets/img/ai/cover-watercolor.jpg?inline';
import headerCoastal from '../site/public/assets/img/ai/header-coastal.jpg?inline';
import headerSnow from '../site/public/assets/img/ai/header-snow.jpg?inline';
import qrDocs from '../site/public/assets/img/ai/qr-docs.jpg?inline';
import qrTools from '../site/public/assets/img/ai/qr-tools.jpg?inline';

beforeEach(() => {
  resetAi();
  mockOutbound();
});
afterEach(() => vi.restoreAllMocks());

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const BUDGET = 300 * 1024;
const DISPLAY = /^https:\/\/linktocard\.test\/i\/ai\/([0-9a-f]{64})-display\.jpg$/;

/** Width and height from a baseline or progressive JPEG's SOF marker. */
function jpegSize(bytes: Uint8Array): { width: number; height: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 2;
  while (at < bytes.length) {
    const marker = view.getUint16(at);
    const length = view.getUint16(at + 2);
    if (marker >= 0xffc0 && marker <= 0xffc2) return { width: view.getUint16(at + 7), height: view.getUint16(at + 5) };
    at += 2 + length;
  }
  throw new Error('no SOF marker');
}

/** A JPEG decoded to RGBA pixels by resvg, at `side` pixels wide (its own width by default). */
async function decodeJpeg(bytes: Uint8Array, width = jpegSize(bytes).width): Promise<{ width: number; height: number; pixels: Uint8Array }> {
  const size = jpegSize(bytes);
  const height = Math.round((size.height * width) / size.width);
  const href = `data:image/jpeg;base64,${toBase64(bytes)}`;
  return rasterize(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${size.width} ${size.height}"><image width="${size.width}" height="${size.height}" href="${href}"/></svg>`, width);
}

/** A data: URI as the PixelImage of a background. */
function fixture(uri: string): PixelImage {
  const bytes = Uint8Array.from(atob(uri.slice(uri.indexOf(',') + 1)), (c) => c.charCodeAt(0));
  return { bytes, mime: 'image/jpeg', ...jpegSize(bytes) };
}

async function mockBackground(width: number, height: number, seed: number): Promise<PixelImage> {
  return { bytes: await encodeRasterJpeg({ width, height, pixels: mockPixels(width, height, seed) }), mime: 'image/jpeg', width, height };
}

const rowOf = (id: string) => first<AiAssetRow>(env.DB, 'SELECT * FROM ai_assets WHERE id = ?1', id);
const metaOf = async (id: string): Promise<Json> => JSON.parse((await rowOf(id))!.meta) as Json;
/** Where the display copy of the image stored at `r2Key` lives: beside it, "-display.jpg" for its extension. */
const displayKeyOf = (r2Key: string): string => r2Key.replace(/\.[a-z]+$/, '-display.jpg');
const stored = async (key: string): Promise<boolean> => (await env.BUCKET.head(key)) !== null;
const displayPath = (id: string): string => `/i/ai/${id}-display.jpg`;

interface Listed {
  id: string;
  kind: string;
  url: string | null;
  preview_url?: string | null;
}

async function listed(account: Pick<Tool2Account, 'cookie' | 'bindings'>): Promise<Listed[]> {
  const response = await dash(account, 'GET', '/api/ai/assets');
  expect(response.status).toBe(200);
  return ((await response.json()) as { assets: Listed[] }).assets;
}

/** Whether two byte arrays are equal (a boolean, so that a failure never makes vitest diff megabytes of bytes). */
function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  for (let i = 0; i < a.byteLength; i++) if (a[i] !== b[i]) return false;
  return true;
}

const newRef = (): string => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

/** The take batch of an allowance charge (src/lib/quota.ts): what a gate holds back. */
const isAllowanceTake = (sql: string): boolean => sql.includes('SET used = used + 1');

/** A cover from the tool page (POST /api/ai/covers with the session). */
async function pageCover(account: Tool2Account, body: Json = {}): Promise<Json> {
  const response = await postAccount({ cookie: account.cookie }, 'covers', { title: 'Shipping a zero-downtime Postgres migration', style: 'geometric', request_ref: newRef(), ...body }, account.bindings);
  expect(response.status, await response.clone().text()).toBe(200);
  return (await response.json()) as Json;
}

async function pageQr(account: Tool2Account, url = `https://example.com/menu/${crypto.randomUUID()}`): Promise<Json> {
  const response = await postAccount({ cookie: account.cookie }, 'qr', { url, style: 'geometric', request_ref: newRef() }, account.bindings);
  expect(response.status, await response.clone().text()).toBe(200);
  return (await response.json()) as Json;
}

/* ------------------------------------------------------------------ */
/* A: made with every paid cover and QR code                           */
/* ------------------------------------------------------------------ */

describe('A: the display copy is made with every paid cover and QR code', () => {
  it('a cover from the tool page: a 1200 x 630 JPEG beside its PNG, in its meta, named by preview_url, the same picture, no extra charge', async () => {
    const account = await tool2Account('free');
    await addTopup(account.user.id, 3);
    const cover = await pageCover(account);
    const id = cover.id as string;
    expect(cover.preview_url).toBe(`https://linktocard.test/i/ai/${id}-display.jpg`);
    expect(cover.url).toBe(`https://linktocard.test/i/ai/${id}.png`);

    const row = (await rowOf(id))!;
    expect(row.r2_key).toBe(`ai/u/${account.user.id}/${id}.png`);
    const served = await call(pathOf(cover.preview_url as string));
    expect(served.status).toBe(200);
    expect(served.headers.get('content-type')).toBe('image/jpeg');
    const png = await call(pathOf(cover.url as string));
    expect(served.headers.get('cache-control')).toBe(png.headers.get('cache-control'));
    expect(served.headers.get('cross-origin-resource-policy')).toBe('cross-origin');
    const bytes = await bytesOf(served);
    expect(isJpeg(bytes)).toBe(true);
    expect(jpegSize(bytes)).toEqual({ width: 1200, height: 630 });
    expect(Number(served.headers.get('content-length'))).toBe(bytes.byteLength);
    expect(bytes.byteLength).toBeLessThan(BUDGET);
    expect((await metaOf(id)).display).toEqual({ width: 1200, height: 630, bytes: bytes.byteLength });
    expect(await stored(`ai/u/${account.user.id}/${id}-display.jpg`)).toBe(true);

    // The PNG is what it was: the full image, at its size; the copy shows the same picture, Free mark included.
    const pngBytes = await bytesOf(png);
    expect(isPng(pngBytes)).toBe(true);
    expect(pngDimensions(pngBytes)).toEqual({ width: 1200, height: 630 });
    expect(row.bytes).toBe(pngBytes.byteLength);
    const differing = diffPixels(await decodePng(pngBytes), await decodeJpeg(bytes));
    expect(differing).toBeLessThan(1200 * 630 * 0.01);

    // One credit for the image; serving its copy (three times) takes nothing.
    for (let i = 0; i < 3; i++) expect((await call(displayPath(id))).status).toBe(200);
    expect((await usageOf(account.user.id)).topup_remaining).toBe(2);
    expect(await renderCount(account.user.id)).toBe(1);
  });

  it('a header cover: 1200 x 400', async () => {
    const account = await tool2Account('starter');
    const cover = await pageCover(account, { size: 'header' });
    const bytes = await bytesOf(await call(pathOf(cover.preview_url as string)));
    expect(jpegSize(bytes)).toEqual({ width: 1200, height: 400 });
    expect((await metaOf(cover.id as string)).display).toEqual({ width: 1200, height: 400, bytes: bytes.byteLength });
  });

  it('a QR code from the tool page: a 1024 px JPEG that still decodes to its URL; the SVG has no copy', async () => {
    const account = await tool2Account('starter');
    const url = 'https://example.com/menu/today?table=12';
    const qr = await pageQr(account, url);
    const id = qr.id as string;
    expect(qr.preview_url).toBe(`https://linktocard.test/i/ai/${id}-display.jpg`);
    expect(qr.png_url).toBe(`https://linktocard.test/i/ai/${id}.png`);
    const bytes = await bytesOf(await call(pathOf(qr.preview_url as string)));
    expect(jpegSize(bytes)).toEqual({ width: AI.displayCopy.qrSide, height: AI.displayCopy.qrSide });
    expect(AI.displayCopy.qrSide).toBe(1024);
    expect(bytes.byteLength).toBeLessThan(BUDGET);
    expect(decodeQr(await decodeJpeg(bytes))).toBe(url);
    expect((await metaOf(id)).display).toEqual({ width: 1024, height: 1024, bytes: bytes.byteLength });
    const svgId = /\/i\/ai\/([0-9a-f]{64})\.svg$/.exec(qr.svg_url as string)![1]!;
    expect((await metaOf(svgId)).display).toBeUndefined();
    expect((await call(displayPath(svgId))).status).toBe(404);
  });

  it('a repeat of the tool page request (replayed) names the same copy', async () => {
    const account = await tool2Account('starter');
    const ref = newRef();
    const first = await pageCover(account, { request_ref: ref });
    const again = await pageCover(account, { request_ref: ref });
    expect(again).toMatchObject({ id: first.id, replayed: true, preview_url: first.preview_url });
    const qrRef = newRef();
    const qrBody = { url: 'https://example.com/replayed', style: 'geometric', request_ref: qrRef };
    const qr = (await (await postAccount({ cookie: account.cookie }, 'qr', qrBody, account.bindings)).json()) as Json;
    const qrAgain = (await (await postAccount({ cookie: account.cookie }, 'qr', qrBody, account.bindings)).json()) as Json;
    expect(qrAgain).toMatchObject({ id: qr.id, replayed: true, preview_url: qr.preview_url });
    expect(qr.preview_url).toMatch(DISPLAY);
  });

  it('/v1/ai/covers and /v1/ai/qr: made and listed for the dashboard, but their answers are as they were (no preview_url)', async () => {
    const account = await tool2Account('pro');
    const cover = (await (await api(account, 'POST', '/v1/ai/covers', { title: 'From the API', style: 'geometric' })).json()) as Json;
    const qr = (await (await api(account, 'POST', '/v1/ai/qr', { url: 'https://example.com/api', style: 'geometric' })).json()) as Json;
    expect(cover).not.toHaveProperty('preview_url');
    expect(qr).not.toHaveProperty('preview_url');
    expect(cover.id).toMatch(/^[0-9a-f]{64}$/);
    expect((await metaOf(cover.id as string)).display).toMatchObject({ width: 1200, height: 630 });
    expect((await metaOf(qr.id as string)).display).toMatchObject({ width: 1024, height: 1024 });
    const list = await listed(account);
    expect(list.find((asset) => asset.id === cover.id)?.preview_url).toBe(`https://linktocard.test/i/ai/${cover.id}-display.jpg`);
    expect(list.find((asset) => asset.id === qr.id)?.preview_url).toBe(`https://linktocard.test/i/ai/${qr.id}-display.jpg`);
    expect((await call(displayPath(cover.id as string))).status).toBe(200);
  });

  it('GET /api/ai/assets: preview_url only on a cover or QR code that has a copy; never on an SVG, an upload or an older image', async () => {
    const account = await tool2Account('starter');
    const cover = await pageCover(account);
    const qr = await pageQr(account);
    // An image stored before the display copy existed: no meta.display (an object at the copy's key changes nothing).
    const old = await pageCover(account, { title: 'Made before the copy' });
    const oldRow = (await rowOf(old.id as string))!;
    await run(env.DB, "UPDATE ai_assets SET meta = json_remove(meta, '$.display') WHERE id = ?1", old.id);
    expect(await stored(displayKeyOf(oldRow.r2_key))).toBe(true);
    const list = await listed(account);
    const byId = new Map(list.map((asset) => [asset.id, asset]));
    expect(byId.get(cover.id as string)?.preview_url).toBe(cover.preview_url);
    expect(byId.get(qr.id as string)?.preview_url).toBe(qr.preview_url);
    expect(byId.get(old.id as string)).not.toHaveProperty('preview_url');
    const svg = list.find((asset) => asset.kind === 'qr_svg')!;
    expect(svg).not.toHaveProperty('preview_url');
    expect((await call(displayPath(old.id as string))).status).toBe(404);
  });

  it('a bulk cover: its copy beside its attempt\'s PNG, listed with preview_url', async () => {
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    const started = await api(account, 'POST', '/v1/ai/batches', { preset_id: preset.id, source: { items: [{ title: 'Bulk one' }] } });
    expect(started.status, await started.clone().text()).toBe(202);
    await consume(account);
    const cover = (await first<AiAssetRow>(env.DB, "SELECT * FROM ai_assets WHERE owner_id = ?1 AND kind = 'cover'", account.user.id))!;
    expect(cover.charged_to).toBe('plan');
    // The fixed id's key of one attempt (aiAttemptR2Key), and its copy beside it.
    expect(cover.r2_key).toMatch(new RegExp(`^ai/u/${account.user.id}/${cover.id}-[0-9a-f]{12}\\.png$`));
    expect(await stored(displayKeyOf(cover.r2_key))).toBe(true);
    expect(JSON.parse(cover.meta).display).toMatchObject({ width: 1200, height: 630 });
    expect((await listed(account)).find((asset) => asset.id === cover.id)?.preview_url).toBe(`https://linktocard.test/i/ai/${cover.id}-display.jpg`);
    const served = await call(displayPath(cover.id));
    expect(served.status).toBe(200);
    expect(jpegSize(await bytesOf(served))).toEqual({ width: 1200, height: 630 });
  });

  it('a signed cover: made with its copy on the first view', async () => {
    const account = await tool2Account('starter');
    const site = await createSite(account.user.id);
    const preset = await makePreset(account, { name: 'Signed', style: 'geometric', palette: ['#0f766e'] });
    const url = await buildAiCoverUrl({ baseUrl: 'http://localhost', siteId: site.id, preset: preset.id as string, title: 'Signed with a copy', secret: await siteSecret(site) });
    const view = await call(url.slice('http://localhost'.length), {}, account.bindings);
    expect(view.status).toBe(200);
    const cover = (await first<AiAssetRow>(env.DB, "SELECT * FROM ai_assets WHERE owner_id = ?1 AND kind = 'cover'", account.user.id))!;
    expect(JSON.parse(cover.meta).display).toMatchObject({ width: 1200, height: 630 });
    expect((await call(displayPath(cover.id))).status).toBe(200);
  });

  it('a free preview has no copy', async () => {
    const response = await postTool(QR_PREVIEW, { url: 'https://example.com/free', style: 'geometric', turnstile_token: 'test-token' });
    expect(response.status, await response.clone().text()).toBe(200);
    const preview = (await response.json()) as Json;
    expect(preview).not.toHaveProperty('preview_url');
    expect((await metaOf(preview.preview_id as string)).display).toBeUndefined();
    expect((await call(displayPath(preview.preview_id as string))).status).toBe(404);
  });
});

/* ------------------------------------------------------------------ */
/* B: served only while its image is                                   */
/* ------------------------------------------------------------------ */

describe('B: GET /i/ai/{id}-display.jpg is served exactly while its image is', () => {
  it('an image whose charge failed (stored, not paid): neither its PNG nor its copy is served', async () => {
    const account = await tool2Account('starter');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const failed = await postAccount({ cookie: account.cookie }, 'qr', { url: 'https://example.com/unpaid', style: 'geometric', request_ref: newRef() }, { ...account.bindings, DB: failingDb(env.DB, isAllowanceTake) });
    expect(failed.status).toBe(500);
    const qr = (await first<AiAssetRow>(env.DB, "SELECT * FROM ai_assets WHERE owner_id = ?1 AND kind = 'qr'", account.user.id))!;
    expect(qr.charged_to).toBeNull();
    expect(await stored(displayKeyOf(qr.r2_key))).toBe(true);
    expect((await call(`/i/ai/${qr.id}.png`)).status).toBe(404);
    expect((await call(displayPath(qr.id))).status).toBe(404);
    expect((await call(displayPath(qr.id), { method: 'HEAD' })).status).toBe(404);
    expect(await listed(account)).toEqual([]);
  });

  it('a suspended owner: 403 account_suspended, as for the PNG; served again once the suspension is lifted', async () => {
    const account = await tool2Account('starter');
    const cover = await pageCover(account);
    await run(env.DB, 'UPDATE users SET suspended_at = ?2 WHERE id = ?1', account.user.id, Date.now());
    const refused = await call(displayPath(cover.id as string));
    expect(refused.status).toBe(403);
    expect((await errorOf(refused)).code).toBe('account_suspended');
    expect((await call(pathOf(cover.url as string))).status).toBe(403);
    await run(env.DB, 'UPDATE users SET suspended_at = NULL WHERE id = ?1', account.user.id);
    expect((await call(displayPath(cover.id as string))).status).toBe(200);
  });

  it('an owner that is gone, or an image past an expiry: 404', async () => {
    const account = await tool2Account('starter');
    const cover = await pageCover(account);
    const qr = await pageQr(account);
    for (const id of [cover.id, qr.id]) expect((await call(displayPath(id as string))).status).toBe(200);
    await run(env.DB, 'UPDATE ai_assets SET expires_at = ?2 WHERE id = ?1', qr.id, Date.now() - 1);
    expect((await call(displayPath(qr.id as string))).status).toBe(404);
    expect((await call(pathOf(qr.png_url as string))).status).toBe(404);
    await run(env.DB, 'DELETE FROM users WHERE id = ?1', account.user.id);
    expect((await call(displayPath(cover.id as string))).status).toBe(404);
    expect((await call(pathOf(cover.url as string))).status).toBe(404);
  });

  it('other names are 404: the id as .jpg, a bad id, a copy whose object is missing', async () => {
    const account = await tool2Account('starter');
    const cover = await pageCover(account);
    const id = cover.id as string;
    expect((await call(displayPath(id))).status).toBe(200);
    expect((await call(`/i/ai/${id}.jpg`)).status).toBe(404);
    expect((await call(`/i/ai/${id.toUpperCase()}-display.jpg`)).status).toBe(404);
    expect((await call(`/i/ai/${id}-display.png`)).status).toBe(404);
    expect((await call(`/i/ai/${id}-display.jpg.png`)).status).toBe(404);
    expect((await call(`/i/ai/${'0'.repeat(64)}-display.jpg`)).status).toBe(404);
    const row = (await rowOf(id))!;
    await env.BUCKET.delete(displayKeyOf(row.r2_key));
    expect((await call(displayPath(id))).status).toBe(404);
    expect((await call(pathOf(cover.url as string))).status).toBe(200);
  });

  it('HEAD, and If-None-Match with the copy\'s own ETag (not the PNG\'s): 304 only for its own', async () => {
    const account = await tool2Account('starter');
    const cover = await pageCover(account);
    const full = await call(displayPath(cover.id as string));
    const etag = full.headers.get('etag')!;
    const pngEtag = (await call(pathOf(cover.url as string))).headers.get('etag')!;
    expect(etag).toBeTruthy();
    expect(etag).not.toBe(pngEtag);
    const head = await call(displayPath(cover.id as string), { method: 'HEAD' });
    expect(head.status).toBe(200);
    expect(head.headers.get('content-length')).toBe(full.headers.get('content-length'));
    expect((await head.arrayBuffer()).byteLength).toBe(0);
    expect((await call(displayPath(cover.id as string), { headers: { 'if-none-match': etag } })).status).toBe(304);
    expect((await call(displayPath(cover.id as string), { headers: { 'if-none-match': pngEtag } })).status).toBe(200);
    // The checks run before a 304 too.
    await run(env.DB, 'UPDATE users SET suspended_at = ?2 WHERE id = ?1', account.user.id, Date.now());
    expect((await call(displayPath(cover.id as string), { headers: { 'if-none-match': etag } })).status).toBe(403);
  });

  it('served while AI_ENABLED is off, as the PNG is', async () => {
    const account = await tool2Account('starter');
    const cover = await pageCover(account);
    const off = { ...env, AI_ENABLED: 'false' } as Env;
    expect((await call(displayPath(cover.id as string), {}, off)).status).toBe(200);
    expect((await call(pathOf(cover.url as string), {}, off)).status).toBe(200);
  });
});

/* ------------------------------------------------------------------ */
/* C: deleted wherever its image is                                    */
/* ------------------------------------------------------------------ */

describe('C: the copy is deleted wherever its image is deleted', () => {
  it('DELETE /api/ai/assets/{id}: a cover\'s and a QR code\'s copies go with them', async () => {
    const account = await tool2Account('starter');
    const cover = await pageCover(account);
    const qr = await pageQr(account);
    const keys = await Promise.all([cover.id, qr.id].map(async (id) => displayKeyOf((await rowOf(id as string))!.r2_key)));
    for (const key of keys) expect(await stored(key)).toBe(true);
    for (const id of [cover.id, qr.id]) expect((await dash(account, 'DELETE', `/api/ai/assets/${id}`)).status).toBe(204);
    for (const key of keys) expect(await stored(key)).toBe(false);
    expect((await call(displayPath(cover.id as string))).status).toBe(404);
  });

  it('a stored image that could not be paid in the end (402): its PNG and its copy are deleted again', async () => {
    const account = await tool2Account('starter');
    const gated = gatedDb(env.DB, isAllowanceTake);
    const pending = api({ ...account, bindings: { ...account.bindings, DB: gated.db } }, 'POST', '/v1/ai/covers', { title: 'Paid in the end?', style: 'geometric' });
    await gated.reached;
    const row = (await first<AiAssetRow>(env.DB, "SELECT * FROM ai_assets WHERE owner_id = ?1 AND kind = 'cover'", account.user.id))!;
    expect(await stored(row.r2_key)).toBe(true);
    expect(await stored(displayKeyOf(row.r2_key))).toBe(true);
    // The allowance is used up meanwhile (another device): the take finds nothing to take.
    await setUsed(account.user, 1_000_000);
    gated.release();
    expect((await pending).status).toBe(402);
    expect(await rowOf(row.id)).toBeNull();
    expect(await stored(row.r2_key)).toBe(false);
    expect(await stored(displayKeyOf(row.r2_key))).toBe(false);
  });

  it('the unpaid cleanup: an unpaid QR code\'s PNG, SVG and copy go once it is AI.unpaidImageKeepDays old', async () => {
    const account = await tool2Account('starter');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const failed = await postAccount({ cookie: account.cookie }, 'qr', { url: 'https://example.com/old-unpaid', style: 'geometric', request_ref: newRef() }, { ...account.bindings, DB: failingDb(env.DB, isAllowanceTake) });
    expect(failed.status).toBe(500);
    const rows = await all<AiAssetRow>(env.DB, "SELECT * FROM ai_assets WHERE owner_id = ?1 AND kind IN ('qr', 'qr_svg')", account.user.id);
    expect(rows.map((row) => row.kind).sort()).toEqual(['qr', 'qr_svg']);
    const png = rows.find((row) => row.kind === 'qr')!;
    expect(await stored(displayKeyOf(png.r2_key))).toBe(true);
    await run(env.DB, 'UPDATE ai_assets SET created_at = created_at - ?2 WHERE owner_id = ?1', account.user.id, (AI.unpaidImageKeepDays + 1) * DAY_MS);
    await runCleanup(env, Date.now());
    expect(await rowOf(png.id)).toBeNull();
    for (const row of rows) expect(await stored(row.r2_key)).toBe(false);
    expect(await stored(displayKeyOf(png.r2_key))).toBe(false);
  });

  it('the expired cleanup: a cover or QR code row past an expiry goes with its copy', async () => {
    const account = await tool2Account('starter');
    const cover = await pageCover(account);
    const row = (await rowOf(cover.id as string))!;
    expect(await stored(displayKeyOf(row.r2_key))).toBe(true);
    await run(env.DB, 'UPDATE ai_assets SET expires_at = ?2 WHERE id = ?1', row.id, Date.now() - 1000);
    expect(await deleteExpiredAiAssets(env, Date.now(), 100)).toBeGreaterThanOrEqual(1);
    expect(await rowOf(row.id)).toBeNull();
    expect(await stored(row.r2_key)).toBe(false);
    expect(await stored(displayKeyOf(row.r2_key))).toBe(false);
  });

  it('a failed row write deletes both objects; a failed copy write stores the image without a copy', async () => {
    const account = await tool2Account('starter');
    const now = Date.now();
    const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);
    const display = { bytes: new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]), width: 1200, height: 630 };
    const id = '9'.repeat(63) + 'a';
    const asset = { id, ownerId: account.user.id, kind: 'cover' as const, mime: 'image/png' as const, width: 1200, height: 630, meta: { tool: 'cover' }, expiresAt: null, display };
    const noInsert = failingDb(env.DB, (sql) => sql.includes('INSERT INTO ai_assets'));
    await expect(storeAsset({ DB: noInsert, BUCKET: env.BUCKET }, asset, png, now)).rejects.toThrow(/D1_ERROR/);
    expect(await stored(`ai/u/${account.user.id}/${id}.png`)).toBe(false);
    expect(await stored(`ai/u/${account.user.id}/${id}-display.jpg`)).toBe(false);

    // R2 refuses the copy: the image is stored all the same, with no copy recorded.
    const refusingCopy = new Proxy(env.BUCKET, {
      get(target, prop) {
        if (prop === 'put') return (key: string, ...rest: unknown[]) => (key.endsWith('-display.jpg') ? Promise.reject(new Error('R2 put failed (simulated)')) : (target.put as (...args: unknown[]) => unknown)(key, ...rest));
        const value = Reflect.get(target, prop, target) as unknown;
        return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
      },
    });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const row = await storeAsset({ DB: env.DB, BUCKET: refusingCopy as R2Bucket }, asset, png, now);
    expect(JSON.parse(row.meta)).toEqual({ tool: 'cover' });
    expect(JSON.parse((await rowOf(id))!.meta)).toEqual({ tool: 'cover' });
    expect(await stored(row.r2_key)).toBe(true);
    expect(await stored(displayKeyOf(row.r2_key))).toBe(false);

    // Stored with its copy: deleteAsset removes both.
    const id2 = '8'.repeat(63) + 'b';
    const row2 = await storeAsset(env, { ...asset, id: id2 }, png, now);
    expect(JSON.parse(row2.meta)).toEqual({ tool: 'cover', display: { width: 1200, height: 630, bytes: display.bytes.byteLength } });
    expect(await stored(`ai/u/${account.user.id}/${id2}-display.jpg`)).toBe(true);
    await deleteAsset(env, row2);
    expect(await stored(row2.r2_key)).toBe(false);
    expect(await stored(`ai/u/${account.user.id}/${id2}-display.jpg`)).toBe(false);
  });

  it('account deletion: nothing is left under the account\'s prefix, copies included', async () => {
    const account = await tool2Account('starter');
    const cover = await pageCover(account);
    const key = displayKeyOf((await rowOf(cover.id as string))!.r2_key);
    expect(await stored(key)).toBe(true);
    await run(env.DB, 'UPDATE users SET suspended_at = ?2, deletion_requested_at = ?2 WHERE id = ?1', account.user.id, Date.now());
    await runCleanup(env, Date.now());
    expect(await stored(key)).toBe(false);
    expect((await env.BUCKET.list({ prefix: `ai/u/${account.user.id}/` })).objects).toEqual([]);
  });
});

/* ------------------------------------------------------------------ */
/* D: size budget and the scan from the screen                         */
/* ------------------------------------------------------------------ */

describe('D: the size budget on fixtures, and the QR copy still scans', () => {
  it(`covers on real model backgrounds and mock ones, both sizes, both layouts, with the Free mark: each copy under ${BUDGET / 1024} KB; the PNG is byte for byte the one made without a copy`, async () => {
    const backgrounds = [coverCircuits, coverPrisms, coverTiles, coverWatercolor, headerCoastal, headerSnow].map(fixture);
    backgrounds.push(await mockBackground(1216, 640, 11), await mockBackground(1216, 400, 12));
    const sizes: string[] = [];
    for (const [index, background] of backgrounds.entries()) {
      for (const size of ['cover', 'header'] as const) {
        const input = {
          size,
          layout: index % 2 === 0 ? ('left' as const) : ('center' as const),
          text: { title: 'Shipping a zero-downtime Postgres migration in 2026', description: 'What we learnt moving 4 TB without a minute of downtime.', siteName: 'The Engineering Letter' },
          background,
          mark: index % 3 === 0 ? ('free' as const) : ('none' as const),
        };
        const withCopy = await composeCover({ ...input, displayCopy: true });
        const without = await composeCover(input);
        expect(sameBytes(withCopy.bytes, without.bytes), `${index} ${size}: the PNG changed`).toBe(true);
        expect(without.display ?? null).toBeNull();
        const copy = withCopy.display!;
        expect(copy).toMatchObject({ width: AI.coverSizes[size].width, height: AI.coverSizes[size].height });
        expect(jpegSize(copy.bytes)).toEqual({ width: copy.width, height: copy.height });
        expect(copy.bytes.byteLength, `${index} ${size}`).toBeLessThan(AI.displayCopy.targetBytes);
        sizes.push(`${index}/${size}: ${Math.round(copy.bytes.byteLength / 1024)} KB (PNG ${Math.round(withCopy.bytes.byteLength / 1024)} KB)`);
      }
    }
    expect(AI.displayCopy.targetBytes).toBe(BUDGET);
    console.log(`display copies of covers: ${sizes.join(', ')}`);
  }, 180_000);

  it('QR codes on real and mock backgrounds, short to the longest URL: each copy 1024 px, under the budget, decoding to its URL at its own size', async () => {
    const longest = `https://example.com/${'x'.repeat(AI.qr.maxUrlChars - 'https://example.com/'.length)}`;
    const cases: [PixelImage, string, readonly string[]][] = [
      [fixture(qrDocs), 'https://example.com/', []],
      [fixture(qrTools), 'https://events.example.com/2026/11/28/launch-party?ref=qr&utm_source=flyer', ['#1d4ed8', '#f59e0b']],
      [await mockBackground(1024, 1024, 21), 'https://example.com/blog/ten-ways-to-plan-a-garden', ['#14532d']],
      [await mockBackground(1024, 1024, 22), longest, []],
      [fixture(qrDocs), longest, ['#7c3aed']],
      [fixture(qrTools), longest, ['#1d4ed8']],
    ];
    const sizes: string[] = [];
    for (const [index, [background, url, palette]] of cases.entries()) {
      const mark = index % 2 === 0 ? ('free' as const) : ('none' as const);
      const verified = await composeVerifiedQr(url, background, { side: AI.qrPaidSide, palette, mark, displaySide: AI.displayCopy.qrSide });
      const plain = await composeVerifiedQr(url, background, { side: AI.qrPaidSide, palette, mark });
      expect(sameBytes(verified.png, plain.png), `${url}: the PNG changed`).toBe(true);
      expect(plain.display ?? null).toBeNull();
      const copy = verified.display!;
      expect(copy).toMatchObject({ width: 1024, height: 1024 });
      expect(jpegSize(copy.bytes)).toEqual({ width: 1024, height: 1024 });
      expect(copy.bytes.byteLength, url).toBeLessThan(AI.displayCopy.targetBytes);
      // As the tool page shows it on a 2x screen: one image pixel per screen pixel.
      expect(decodeQr(await decodeJpeg(copy.bytes)), url).toBe(url);
      sizes.push(`${index}: ${Math.round(copy.bytes.byteLength / 1024)} KB (PNG ${Math.round(verified.png.byteLength / 1024)} KB)`);
    }
    console.log(`display copies of QR codes: ${sizes.join(', ')}`);
  }, 240_000);

  it('a sweep of 12 URL lengths up to the longest, on mock backgrounds with palettes: every copy decodes to its URL', async () => {
    const failures: string[] = [];
    for (let i = 0; i < 12; i++) {
      const length = Math.round(20 + ((AI.qr.maxUrlChars - 20) * i) / 11);
      const base = `https://example.com/s/${i}/`;
      let url = base;
      for (let k = 0; url.length < length; k++) url += 'abcdefghijklmnopqrstuvwxyz0123456789-_'[(k * 7 + i) % 38];
      const verified = await composeVerifiedQr(url, await mockBackground(1024, 1024, 100 + i), { side: AI.qrPaidSide, palette: i % 2 === 0 ? ['#1d4ed8', '#f59e0b'] : ['#14532d'], mark: i % 3 === 0 ? 'free' : 'none', displaySide: AI.displayCopy.qrSide });
      if (!verified.display || decodeQr(await decodeJpeg(verified.display.bytes)) !== url) failures.push(`${url.length}`);
    }
    expect(failures).toEqual([]);
  }, 300_000);

  it('a copy whose pixels would not decode is not made (the image is delivered without one); a copy over the target is encoded once more at the fallback quality', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const url = `https://example.com/${'x'.repeat(AI.qr.maxUrlChars - 'https://example.com/'.length)}`;
    // The longest URL at 256 px: modules about one pixel wide; the sampled copy does not decode, so there is none.
    const tiny = await composeVerifiedQr(url, await mockBackground(1024, 1024, 31), { side: AI.qrPaidSide, palette: [], mark: 'none', displaySide: 256 });
    expect(tiny.png.byteLength).toBeGreaterThan(0);
    expect(tiny.display).toBeNull();

    // Noise does not compress: over the target at the first quality, so the copy is the fallback quality's.
    const width = 1200;
    const height = 630;
    const pixels = new Uint8Array(width * height * 4);
    for (let at = 0; at < pixels.length; at += 65536) crypto.getRandomValues(pixels.subarray(at, Math.min(at + 65536, pixels.length)));
    for (let at = 3; at < pixels.length; at += 4) pixels[at] = 255;
    const first = await encodeRasterJpeg({ width, height, pixels }, AI.displayCopy.quality);
    expect(first.byteLength).toBeGreaterThan(AI.displayCopy.targetBytes);
    const copy = await displayCopyOf({ width, height, pixels });
    expect(sameBytes(copy!.bytes, await encodeRasterJpeg({ width, height, pixels }, AI.displayCopy.fallbackQuality))).toBe(true);
    expect(copy!.bytes.byteLength).toBeLessThan(first.byteLength);
    // Under the target, the first quality's copy is kept.
    const calm = { width: 64, height: 64, pixels: new Uint8Array(64 * 64 * 4).fill(200) };
    expect(sameBytes((await displayCopyOf(calm))!.bytes, await encodeRasterJpeg(calm, AI.displayCopy.quality))).toBe(true);
  }, 120_000);
});
