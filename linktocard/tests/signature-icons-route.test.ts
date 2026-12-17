// The email signature tool's icon route, GET|HEAD /i/s1/{glyph}-{rrggbb}-{px}.png (spec-round2.md 1.1, 3.3, work
// order SERVER; src/signature/route.ts):
//
//   - switch off (SIGNATURE_ICONS_ENABLED not "true"): an icon URL answers exactly like any unknown /i/s1/*.png, with
//     no word about the tool;
//   - switch on: 200 image/png with its exact length, cached for a year (public, immutable), an ETag, 304 on
//     If-None-Match, HEAD with the length and no body; the bytes are iconPng's, and four of them equal the pinned
//     sha256 of tests/node/fixtures/signature/icons-s1-sha256.json (what a v1 URL returns never changes);
//   - one canonical URL per image: upper case, '#', three-digit hex, a size the glyph does not have, a colour a
//     network's rules do not allow, an unknown glyph and an extra segment are all the not-found answer; the query
//     string is ignored (same bytes, one cache entry);
//   - the copy in caches.default answers later requests; nothing is written to the console.
//
// Round 3 (spec-round3.md 1.1, 1.2, 3.4, test A7): every logo size from 16 to 40 (never below a network's minimum) and
// LinkedIn's three glyphs, each only in its file's colour, pinned by tests/node/fixtures/signature/icons-s1-r3-sha256.json;
// parseIconFile refuses LinkedIn's glyphs while SIGNATURE.linkedinLogo is false.
//
// Through the real Worker app (tests/app-helpers.ts call()).
import { env } from 'cloudflare:workers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { glyphById, glyphWidth } from '../src/signature/icon-catalog';
import { ICON_BYTES } from '../src/signature/icon-data';
import { iconPng } from '../src/signature/icon-png';
import { parseIconFile } from '../src/signature/route';
import type { Env } from '../src/types';
import pinned from './node/fixtures/signature/icons-s1-sha256.json';
import pinnedR3 from './node/fixtures/signature/icons-s1-r3-sha256.json';
import { bytesOf, call, isPng, pngDimensions } from './app-helpers';

const ON = { ...env, SIGNATURE_ICONS_ENABLED: 'true' } as Env;
const OFF = { ...env, SIGNATURE_ICONS_ENABLED: 'false' } as Env;
const UNSET = { ...env, SIGNATURE_ICONS_ENABLED: undefined } as Env;
const UNKNOWN = '/i/s1/nothing.png';
const IMMUTABLE = 'public, max-age=31536000, immutable';

afterEach(() => vi.restoreAllMocks());

async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** What a client can tell apart: status, content type, cache rule and body. */
async function answer(path: string, bindings: Env, init: RequestInit = {}): Promise<{ status: number; type: string | null; cache: string | null; body: string }> {
  const response = await call(path, init, bindings);
  return { status: response.status, type: response.headers.get('content-type'), cache: response.headers.get('cache-control'), body: await response.text() };
}

describe('the icon route while SIGNATURE_ICONS_ENABLED is off', () => {
  it('answers an icon URL exactly like any unknown image, GET and HEAD, and names nothing', async () => {
    for (const bindings of [OFF, UNSET]) {
      const unknown = await answer(UNKNOWN, bindings);
      expect(unknown.status).toBe(404);
      expect(JSON.parse(unknown.body).error.code).toBe('not_found');
      expect(unknown.body).not.toMatch(/signature|icon/i);
      for (const path of ['/i/s1/phone-2563eb-16.png', '/i/s1/facebook-0866ff-36.png', '/i/s1/link-ffffff-42.png']) {
        expect(await answer(path, bindings), path).toEqual(unknown);
        const head = await call(path, { method: 'HEAD' }, bindings);
        expect(head.status, path).toBe(404);
        expect(head.headers.get('content-type'), path).toBe(unknown.type);
      }
    }
  });
});

describe('the icon route while SIGNATURE_ICONS_ENABLED is "true"', () => {
  it('draws the icon: 200, image/png, its length, a year of public immutable caching, an ETag, and iconPng\'s bytes at 2x', async () => {
    const response = await call('/i/s1/phone-2563eb-16.png', {}, ON);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(response.headers.get('cache-control')).toBe(IMMUTABLE);
    expect(response.headers.get('etag')).toBe('"s1-phone-2563eb-16"');
    // Web mail must be able to load it.
    expect(response.headers.get('cross-origin-resource-policy')).toBeNull();
    const bytes = await bytesOf(response);
    expect(response.headers.get('content-length')).toBe(String(bytes.length));
    expect(isPng(bytes)).toBe(true);
    expect(pngDimensions(bytes)).toEqual({ width: 32, height: 32 });
    expect(bytes).toEqual(iconPng('phone', '2563eb', 16));
  });

  it('gives the pinned bytes of a contact icon, a two-tone logo, Instagram in another colour and our link icon', async () => {
    const table = pinned as Record<string, string>;
    for (const name of ['phone-2563eb-16', 'facebook-0866ff-36', 'instagram-2563eb-30', 'link-ffffff-42']) {
      expect(table[name], name).toMatch(/^[0-9a-f]{64}$/);
      const response = await call(`/i/s1/${name}.png`, {}, ON);
      expect(response.status, name).toBe(200);
      const bytes = await bytesOf(response);
      expect(await sha256(bytes), name).toBe(table[name]);
      const px = Number(name.split('-')[2]);
      expect(pngDimensions(bytes), name).toEqual({ width: 2 * px, height: 2 * px });
    }
  });

  it('answers If-None-Match with 304 and HEAD with the headers, the length and no body', async () => {
    const path = '/i/s1/email-0f766e-18.png';
    const full = await call(path, {}, ON);
    const length = (await bytesOf(full)).length;
    const etag = full.headers.get('etag')!;

    for (const condition of [etag, `W/${etag}`, `"other", ${etag}`, '*']) {
      const again = await call(path, { headers: { 'if-none-match': condition } }, ON);
      expect(again.status, condition).toBe(304);
      expect(again.headers.get('etag')).toBe(etag);
      expect(again.headers.get('cache-control')).toBe(IMMUTABLE);
      expect(await again.text()).toBe('');
    }
    expect((await call(path, { headers: { 'if-none-match': '"s1-email-0f766e-16"' } }, ON)).status).toBe(200);

    const head = await call(path, { method: 'HEAD' }, ON);
    expect(head.status).toBe(200);
    expect(head.headers.get('content-type')).toBe('image/png');
    expect(head.headers.get('content-length')).toBe(String(length));
    expect(head.headers.get('cache-control')).toBe(IMMUTABLE);
    expect(head.headers.get('etag')).toBe(etag);
    expect((await bytesOf(head)).length).toBe(0);
  });

  it('refuses anything but one canonical URL per image with the not-found answer of an unknown image', async () => {
    const unknown = await answer(UNKNOWN, ON);
    expect(unknown.status).toBe(404);
    const refused = [
      'Phone-2563eb-16.png', // upper case glyph
      'phone-2563EB-16.png', // upper case hex
      'phone-%232563eb-16.png', // '#' (encoded; a raw '#' never reaches a server)
      'phone-25e-16.png', // three-digit hex
      'phone-2563eb-15.png', // not a size of src/config.ts
      'phone-2563eb-36.png', // a logo size, not a contact icon size
      'phone-2563eb-17.png', // a logo size of the slider, not a contact icon size
      'x-000000-15.png', // below the logo size slider
      'facebook-000000-36.png', // a colour Facebook's rules do not allow
      'whatsapp-2563eb-30.png', // WhatsApp: brand colour only
      'x-2563eb-36.png', // X: black or white only
      'pinterest-bd081c-36.png', // Simple Icons' old Pinterest red, not the current one
      'nope-2563eb-16.png', // not in the catalogue
      'constructor-2563eb-16.png', // not an own property that happens to exist on objects
      'linkedin-0a66c2-36.png', // not LinkedIn's blue: its file is #2867b2
      'phone-2563eb-16.PNG',
      'phone-2563eb-16.jpg',
      'phone-2563eb-016.png',
      'phone-2563eb-16.png.png',
      'phone_2563eb_16.png',
    ];
    for (const file of refused) expect(await answer(`/i/s1/${file}`, ON), file).toEqual(unknown);
    // A raw '#' starts the fragment: the server sees /i/s1/phone- and answers as for any unknown path.
    expect((await call('/i/s1/phone-#2563eb-16.png', {}, ON)).status).toBe(404);
    for (const path of ['/i/s1/a/phone-2563eb-16.png', '/i/s2/phone-2563eb-16.png', '/i/S1/phone-2563eb-16.png']) {
      const response = await call(path, {}, ON);
      expect(response.status, path).toBe(404);
      expect(response.headers.get('content-type'), path).toMatch(/^application\/json/);
      expect(((await response.json()) as { error: { code: string } }).error.code, path).toBe('not_found');
    }
  });

  it('ignores the query string: the same bytes and headers, and one cache entry per icon', async () => {
    const path = '/i/s1/web-7c3aed-14.png';
    const plain = await call(path, {}, ON);
    const withQuery = await call(`${path}?utm_source=mail&v=2`, {}, ON);
    expect(withQuery.status).toBe(200);
    expect(withQuery.headers.get('etag')).toBe(plain.headers.get('etag'));
    expect(withQuery.headers.get('cache-control')).toBe(IMMUTABLE);
    expect(await bytesOf(withQuery)).toEqual(await bytesOf(plain));
    expect(await caches.default.match(`http://localhost${path}?utm_source=mail&v=2`)).toBeUndefined();
    const kept = await caches.default.match(`http://localhost${path}`);
    expect(kept).toBeDefined();
    expect(new Uint8Array(await kept!.arrayBuffer())).toEqual(iconPng('web', '7c3aed', 14));
  });

  it('keeps each drawn icon in caches.default under origin and path, and answers from that copy', async () => {
    const path = '/i/s1/calendar-0f766e-16.png';
    expect(await caches.default.match(`http://localhost${path}`)).toBeUndefined();
    expect((await call(path, {}, ON)).status).toBe(200);
    const kept = await caches.default.match(`http://localhost${path}`);
    expect(kept?.headers.get('cache-control')).toBe(IMMUTABLE);
    expect(new Uint8Array(await kept!.arrayBuffer())).toEqual(iconPng('calendar', '0f766e', 16));

    // A copy in the cache is what later requests get (here a stand-in of the same length, so it can be told apart).
    const other = '/i/s1/mobile-123456-18.png';
    const standIn = iconPng('mobile', '000000', 18)!;
    await caches.default.put(`http://localhost${other}`, new Response(standIn, { headers: { 'cache-control': IMMUTABLE, 'content-type': 'image/png' } }));
    const served = await call(other, {}, ON);
    expect(served.headers.get('etag')).toBe('"s1-mobile-123456-18"');
    expect(await bytesOf(served)).toEqual(standIn);
  });

  it('writes nothing to the console, drawn or cached, refused or off', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((name) => vi.spyOn(console, name));
    await (await call('/i/s1/pin-be123c-14.png', {}, ON)).arrayBuffer();
    await (await call('/i/s1/pin-be123c-14.png', {}, ON)).arrayBuffer();
    await (await call('/i/s1/pin-be123c-14.png', { method: 'HEAD' }, ON)).arrayBuffer();
    await (await call('/i/s1/pin-be123c-14.png', { headers: { 'if-none-match': '"s1-pin-be123c-14"' } }, ON)).arrayBuffer();
    await (await call('/i/s1/facebook-000000-36.png', {}, ON)).arrayBuffer();
    await (await call('/i/s1/pin-be123c-14.png', {}, OFF)).arrayBuffer();
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });
});

describe('round 3: logo sizes and LinkedIn (spec-round3.md 1.1, 1.2, test A7)', () => {
  it('draws a new logo size, LinkedIn\'s three files and a round 2 size with their pinned bytes, at 2x their width and height', async () => {
    const table = { ...(pinned as Record<string, string>), ...(pinnedR3 as Record<string, string>) };
    for (const name of ['x-000000-24', 'linkedin-2867b2-36', 'linkedinblack-000000-22', 'linkedinwhite-ffffff-40', 'x-000000-42']) {
      expect(table[name], name).toMatch(/^[0-9a-f]{64}$/);
      const response = await call(`/i/s1/${name}.png`, {}, ON);
      expect(response.status, name).toBe(200);
      expect(response.headers.get('content-type'), name).toBe('image/png');
      expect(response.headers.get('cache-control'), name).toBe(IMMUTABLE);
      const bytes = await bytesOf(response);
      expect(response.headers.get('content-length'), name).toBe(String(bytes.length));
      expect(await sha256(bytes), name).toBe(table[name]);
      const [glyph, , size] = name.split('-') as [string, string, string];
      const px = Number(size);
      expect(pngDimensions(bytes), name).toEqual({ width: 2 * glyphWidth(glyphById(glyph)!, px), height: 2 * px });
    }
    // LinkedIn is wider than tall: 36 px tall is 43 px wide (the blue file), 22 px tall is 24 px wide (black and white).
    expect(pngDimensions(await bytesOf(await call('/i/s1/linkedin-2867b2-36.png', {}, ON)))).toEqual({ width: 86, height: 72 });
    expect(pngDimensions(await bytesOf(await call('/i/s1/linkedinblack-000000-22.png', {}, ON)))).toEqual({ width: 48, height: 44 });
    // Our link icon at a size of the slider, in any colour.
    const link = await call('/i/s1/link-0f766e-17.png', {}, ON);
    expect(link.status).toBe(200);
    const linkBytes = await bytesOf(link);
    expect(linkBytes.length).toBe(ICON_BYTES.link![17]);
    expect(link.headers.get('content-length')).toBe(String(ICON_BYTES.link![17]));
    expect(linkBytes).toEqual(iconPng('link', '0f766e', 17));
  });

  it('every round 2 pinned URL still parses and answers its pinned bytes; every round 3 pin parses and matches iconPng', async () => {
    const round2 = pinned as Record<string, string>;
    const round3 = pinnedR3 as Record<string, string>;
    expect(Object.keys(round2)).toHaveLength(138);
    for (const [name, hash] of Object.entries(round2)) {
      const [glyph, hex, size] = name.split('-') as [string, string, string];
      expect(parseIconFile(`${name}.png`), name).toEqual({ glyph, hex, px: Number(size) });
      const response = await call(`/i/s1/${name}.png`, {}, ON);
      expect(response.status, name).toBe(200);
      expect(await sha256(await bytesOf(response)), name).toBe(hash);
    }
    for (const [name, hash] of Object.entries(round3)) {
      const [glyph, hex, size] = name.split('-') as [string, string, string];
      expect(name in round2, name).toBe(false);
      expect(parseIconFile(`${name}.png`), name).toEqual({ glyph, hex, px: Number(size) });
      expect(await sha256(iconPng(glyph, hex, Number(size))!), name).toBe(hash);
    }
  });

  it('refuses a logo below its network\'s minimum, LinkedIn in any colour but its file\'s, and sizes off the slider', async () => {
    const unknown = await answer(UNKNOWN, ON);
    expect(unknown.status).toBe(404);
    for (const file of [
      'instagram-ff0069-29.png', // Instagram's minimum is 30
      'linkedin-2867b2-21.png', // LinkedIn's minimum is 22
      'linkedin-0a66c2-36.png', // the blue of palette sites, not the file's
      'linkedin-000000-36.png', // black is its own file (linkedinblack)
      'linkedinblack-2867b2-36.png', // the black file is drawn only in black
      'x-000000-41.png', // above the slider, not a round 2 size
      'x-000000-15.png', // below the slider
      'x-000000-43.png',
    ]) {
      expect(await answer(`/i/s1/${file}`, ON), file).toEqual(unknown);
      expect(parseIconFile(file), file).toBeNull();
    }
  });

  it('parseIconFile refuses LinkedIn\'s three glyphs while the switch is off, and nothing else', () => {
    const files = ['linkedin-2867b2-36.png', 'linkedinblack-000000-22.png', 'linkedinwhite-ffffff-40.png'];
    for (const file of files) {
      expect(parseIconFile(file, { linkedinLogo: false }), file).toBeNull();
      expect(parseIconFile(file, { linkedinLogo: true }), file).not.toBeNull();
      expect(parseIconFile(file), file).not.toBeNull();
    }
    expect(parseIconFile('linkedin-2867b2-36.png')).toEqual({ glyph: 'linkedin', hex: '2867b2', px: 36 });
    for (const file of ['x-000000-24.png', 'instagram-123abc-30.png', 'link-0f766e-17.png', 'phone-2563eb-16.png']) {
      expect(parseIconFile(file, { linkedinLogo: false }), file).toEqual(parseIconFile(file));
      expect(parseIconFile(file), file).not.toBeNull();
    }
  });
});

describe('parseIconFile', () => {
  it('reads glyph, colour and size of a valid file name, and nothing else', () => {
    expect(parseIconFile('phone-2563eb-16.png')).toEqual({ glyph: 'phone', hex: '2563eb', px: 16 });
    expect(parseIconFile('x-ffffff-42.png')).toEqual({ glyph: 'x', hex: 'ffffff', px: 42 });
    expect(parseIconFile('instagram-123abc-36.png')).toEqual({ glyph: 'instagram', hex: '123abc', px: 36 });
    expect(parseIconFile('github-181717-30.png')).toEqual({ glyph: 'github', hex: '181717', px: 30 });
    expect(parseIconFile('pinterest-000000-30.png')).toEqual({ glyph: 'pinterest', hex: '000000', px: 30 });
    for (const file of ['', 'phone', 'phone-2563eb-16', 'phone-2563eb-16.png ', ' phone-2563eb-16.png', 'threads-ffffff-30.png', 'telegram-000000-30.png', 'tiktok-ff0050-30.png', 'link-2563eb-14.png', 'toString-2563eb-16.png', '__proto__-2563eb-16.png']) {
      expect(parseIconFile(file), file).toBeNull();
    }
  });
});
