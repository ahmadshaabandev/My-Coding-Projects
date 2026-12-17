// The email signature tool's icon route, GET|HEAD /i/s3/{glyph}-{rrggbb}-{px}.png (spec-round2.md 1.1, 3.3, work
// order SERVER; spec-round4.md 1.5, 3.4; src/signature/route.ts):
//
//   - switch off (SIGNATURE_ICONS_ENABLED not "true"): an icon URL answers exactly like any unknown /i/s3/*.png, with
//     no word about the tool;
//   - switch on: 200 image/png with its exact length, cached for a year (public, immutable), an ETag, 304 on
//     If-None-Match, HEAD with the length and no body; the bytes are iconPng's and equal the pinned sha256 of
//     tests/node/fixtures/signature/icons-s3-sha256.json (what an s3 URL returns never changes);
//   - one canonical URL per image: upper case, '#', three-digit hex, a size the glyph does not have, a colour a
//     network's rules do not allow, an unknown glyph and an extra segment are all the not-found answer; the query
//     string is ignored (same bytes, one cache entry);
//   - the copy in caches.default answers later requests; nothing is written to the console.
//
// Round 3 (spec-round3.md 1.1, 1.2, 3.4): every logo size from 16 to 40 (until round 5 never below a network's minimum)
// and LinkedIn's glyphs, each only in its file's colour; parseIconFile refuses LinkedIn's glyphs while
// SIGNATURE.linkedinLogo is false.
//
// Round 4 (spec-round4.md 1.1, 1.5, 3.4, test A7): /i/s1/ is no longer registered and answers like any unknown image;
// LinkedIn is li, liblack and liwhite (the [in] square, 21 to 40 px in round 4, square); round 3's linkedin* ids and the
// size 42 are gone. Polish 3: the set is s3 (s2 stopped the white mark of Facebook and Pinterest one device pixel short
// of the disc's edge and was never served); /i/s2/ is not registered either; the ETag reads "s3-...".
//
// Round 5 (spec-round5.md 1.3, 5.1 item 8): no network has a smallest logo size any more (the owner's decision of
// 2026-12-17). Instagram at 16 to 29 px and LinkedIn's li, liblack and liwhite at 16 to 20 px are new s3 URLs (71 renders,
// 631 pinned in all), served 200 with the year-long immutable caching like every other; no existing render changed.
// Sizes 15 and 41 (and 42), LinkedIn in another colour, a white Threads and every /i/s1/ and /i/s2/ address still answer
// like any unknown image, 404 with no-store.
//
// Through the real Worker app (tests/app-helpers.ts call()).
import { env } from 'cloudflare:workers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ICON_BYTES } from '../src/signature/icon-data';
import { iconPng } from '../src/signature/icon-png';
import { parseIconFile } from '../src/signature/route';
import type { Env } from '../src/types';
import pinned from './node/fixtures/signature/icons-s3-sha256.json';
import { bytesOf, call, isPng, pngDimensions } from './app-helpers';

const ON = { ...env, SIGNATURE_ICONS_ENABLED: 'true' } as Env;
const OFF = { ...env, SIGNATURE_ICONS_ENABLED: 'false' } as Env;
const UNSET = { ...env, SIGNATURE_ICONS_ENABLED: undefined } as Env;
const UNKNOWN = '/i/s3/nothing.png';
const PINS = pinned as Record<string, string>;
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
      for (const path of ['/i/s3/phone-2563eb-16.png', '/i/s3/facebook-0866ff-36.png', '/i/s3/link-ffffff-40.png', '/i/s3/li-2867b2-21.png', '/i/s3/li-2867b2-16.png', '/i/s3/instagram-ff0069-16.png']) {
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
    const response = await call('/i/s3/phone-2563eb-16.png', {}, ON);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(response.headers.get('cache-control')).toBe(IMMUTABLE);
    expect(response.headers.get('etag')).toBe('"s3-phone-2563eb-16"');
    // Web mail must be able to load it.
    expect(response.headers.get('cross-origin-resource-policy')).toBeNull();
    const bytes = await bytesOf(response);
    expect(response.headers.get('content-length')).toBe(String(bytes.length));
    expect(isPng(bytes)).toBe(true);
    expect(pngDimensions(bytes)).toEqual({ width: 32, height: 32 });
    expect(bytes).toEqual(iconPng('phone', '2563eb', 16));
  });

  it('gives the pinned bytes of a contact icon, a two-tone logo, Instagram in another colour and our link icon', async () => {
    for (const name of ['phone-2563eb-16', 'facebook-0866ff-36', 'instagram-2563eb-30', 'link-ffffff-40']) {
      expect(PINS[name], name).toMatch(/^[0-9a-f]{64}$/);
      const response = await call(`/i/s3/${name}.png`, {}, ON);
      expect(response.status, name).toBe(200);
      const bytes = await bytesOf(response);
      expect(await sha256(bytes), name).toBe(PINS[name]);
      const px = Number(name.split('-')[2]);
      expect(pngDimensions(bytes), name).toEqual({ width: 2 * px, height: 2 * px });
    }
  });

  it('answers If-None-Match with 304 and HEAD with the headers, the length and no body', async () => {
    const path = '/i/s3/email-0f766e-18.png';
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
    expect((await call(path, { headers: { 'if-none-match': '"s3-email-0f766e-16"' } }, ON)).status).toBe(200);
    // round 3's and round 4's first ETags of the same icon are other sets
    expect((await call(path, { headers: { 'if-none-match': '"s1-email-0f766e-18"' } }, ON)).status).toBe(200);
    expect((await call(path, { headers: { 'if-none-match': '"s2-email-0f766e-18"' } }, ON)).status).toBe(200);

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
      'li-0a66c2-36.png', // not LinkedIn's blue: its file is #2867b2
      'linkedin-2867b2-36.png', // round 3's glyph: gone (the whole file, registered mark included)
      'phone-2563eb-16.PNG',
      'phone-2563eb-16.jpg',
      'phone-2563eb-016.png',
      'phone-2563eb-16.png.png',
      'phone_2563eb_16.png',
    ];
    for (const file of refused) expect(await answer(`/i/s3/${file}`, ON), file).toEqual(unknown);
    // A raw '#' starts the fragment: the server sees /i/s3/phone- and answers as for any unknown path.
    expect((await call('/i/s3/phone-#2563eb-16.png', {}, ON)).status).toBe(404);
    for (const path of ['/i/s3/a/phone-2563eb-16.png', '/i/s4/phone-2563eb-16.png', '/i/S3/phone-2563eb-16.png', '/i/s2/phone-2563eb-16.png', '/i/s1/phone-2563eb-16.png']) {
      const response = await call(path, {}, ON);
      expect(response.status, path).toBe(404);
      expect(response.headers.get('content-type'), path).toMatch(/^application\/json/);
      expect(((await response.json()) as { error: { code: string } }).error.code, path).toBe('not_found');
    }
  });

  it('ignores the query string: the same bytes and headers, and one cache entry per icon', async () => {
    const path = '/i/s3/web-7c3aed-14.png';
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
    const path = '/i/s3/calendar-0f766e-16.png';
    expect(await caches.default.match(`http://localhost${path}`)).toBeUndefined();
    expect((await call(path, {}, ON)).status).toBe(200);
    const kept = await caches.default.match(`http://localhost${path}`);
    expect(kept?.headers.get('cache-control')).toBe(IMMUTABLE);
    expect(new Uint8Array(await kept!.arrayBuffer())).toEqual(iconPng('calendar', '0f766e', 16));

    // A copy in the cache is what later requests get (here a stand-in of the same length, so it can be told apart).
    const other = '/i/s3/mobile-123456-18.png';
    const standIn = iconPng('mobile', '000000', 18)!;
    await caches.default.put(`http://localhost${other}`, new Response(standIn, { headers: { 'cache-control': IMMUTABLE, 'content-type': 'image/png' } }));
    const served = await call(other, {}, ON);
    expect(served.headers.get('etag')).toBe('"s3-mobile-123456-18"');
    expect(await bytesOf(served)).toEqual(standIn);
  });

  it('writes nothing to the console, drawn or cached, refused or off', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((name) => vi.spyOn(console, name));
    await (await call('/i/s3/pin-be123c-14.png', {}, ON)).arrayBuffer();
    await (await call('/i/s3/pin-be123c-14.png', {}, ON)).arrayBuffer();
    await (await call('/i/s3/pin-be123c-14.png', { method: 'HEAD' }, ON)).arrayBuffer();
    await (await call('/i/s3/pin-be123c-14.png', { headers: { 'if-none-match': '"s3-pin-be123c-14"' } }, ON)).arrayBuffer();
    await (await call('/i/s3/facebook-000000-36.png', {}, ON)).arrayBuffer();
    await (await call('/i/s1/pin-be123c-14.png', {}, ON)).arrayBuffer();
    await (await call('/i/s3/pin-be123c-14.png', {}, OFF)).arrayBuffer();
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });
});

describe('round 4: the set s3, LinkedIn\'s [in] square, sizes 16 to 40 (spec-round4.md 1.1, 1.5, 3.4, test A7)', () => {
  it('draws LinkedIn\'s three squares, Facebook, X and a slider size with their pinned bytes, square at 2x, with an "s3-..." ETag', async () => {
    for (const name of ['li-2867b2-21', 'liblack-000000-30', 'liwhite-ffffff-40', 'facebook-0866ff-24', 'x-000000-16']) {
      expect(PINS[name], name).toMatch(/^[0-9a-f]{64}$/);
      const response = await call(`/i/s3/${name}.png`, {}, ON);
      expect(response.status, name).toBe(200);
      expect(response.headers.get('content-type'), name).toBe('image/png');
      expect(response.headers.get('cache-control'), name).toBe(IMMUTABLE);
      expect(response.headers.get('etag'), name).toBe(`"s3-${name}"`);
      const bytes = await bytesOf(response);
      expect(response.headers.get('content-length'), name).toBe(String(bytes.length));
      expect(await sha256(bytes), name).toBe(PINS[name]);
      const px = Number(name.split('-')[2]);
      expect(pngDimensions(bytes), name).toEqual({ width: 2 * px, height: 2 * px });
    }
    // Our link icon at a size of the slider, in any colour.
    const link = await call('/i/s3/link-0f766e-17.png', {}, ON);
    expect(link.status).toBe(200);
    const linkBytes = await bytesOf(link);
    expect(linkBytes.length).toBe(ICON_BYTES.link![17]);
    expect(link.headers.get('content-length')).toBe(String(ICON_BYTES.link![17]));
    expect(linkBytes).toEqual(iconPng('link', '0f766e', 17));
    expect(pngDimensions(linkBytes)).toEqual({ width: 34, height: 34 });
  });

  it('every pinned s3 name parses and answers its pinned bytes through the route', async () => {
    // Round 4's 560 and round 5's 71 (spec-round5.md 1.3).
    expect(Object.keys(PINS)).toHaveLength(631);
    for (const [name, hash] of Object.entries(PINS)) {
      const [glyph, hex, size] = name.split('-') as [string, string, string];
      expect(parseIconFile(`${name}.png`), name).toEqual({ glyph, hex, px: Number(size) });
      const response = await call(`/i/s3/${name}.png`, {}, ON);
      expect(response.status, name).toBe(200);
      expect(await sha256(await bytesOf(response)), name).toBe(hash);
    }
  });

  it('answers /i/s1/ and /i/s2/, round 3\'s LinkedIn glyphs, LinkedIn in another colour and sizes off the slider like any unknown image', async () => {
    const unknown = await answer(UNKNOWN, ON);
    expect(unknown.status).toBe(404);
    for (const path of [
      '/i/s1/x-000000-36.png', // round 2 and 3's set: no longer registered
      '/i/s1/linkedin-2867b2-36.png',
      '/i/s2/x-000000-36.png', // round 4's set before polish 3: never served, not registered
      '/i/s2/facebook-0866ff-24.png',
      '/i/s3/linkedin-2867b2-36.png', // round 3's id: gone under s3 too
      '/i/s3/linkedinblack-000000-30.png',
      '/i/s3/li-0a66c2-24.png', // the blue of palette sites, not the file's
      '/i/s3/li-000000-24.png', // black is its own file (liblack)
      '/i/s3/liblack-2867b2-24.png', // the black file is drawn only in black
      '/i/s3/liwhite-000000-24.png',
      '/i/s3/x-000000-42.png', // round 2's 42 is gone
      '/i/s3/x-000000-15.png', // below the slider
      '/i/s3/x-000000-41.png', // above the slider
      '/i/s3/link-2563eb-42.png',
    ]) {
      expect(await answer(path, ON), path).toEqual(unknown);
      const file = path.split('/').pop()!;
      if (path.startsWith('/i/s3/')) expect(parseIconFile(file), file).toBeNull();
    }
    for (const path of ['/i/s1/x-000000-36.png', '/i/s1/phone-2563eb-16.png', '/i/s2/x-000000-36.png', '/i/s2/facebook-0866ff-24.png']) {
      const head = await call(path, { method: 'HEAD' }, ON);
      expect(head.status, path).toBe(404);
      expect(head.headers.get('etag'), path).toBeNull();
    }
  });

  it('parseIconFile refuses LinkedIn\'s three glyphs while the switch is off, and nothing else', () => {
    const files = ['li-2867b2-21.png', 'liblack-000000-30.png', 'liwhite-ffffff-40.png'];
    for (const file of files) {
      expect(parseIconFile(file, { linkedinLogo: false }), file).toBeNull();
      expect(parseIconFile(file, { linkedinLogo: true }), file).not.toBeNull();
      expect(parseIconFile(file), file).not.toBeNull();
    }
    expect(parseIconFile('li-2867b2-36.png')).toEqual({ glyph: 'li', hex: '2867b2', px: 36 });
    for (const file of ['x-000000-24.png', 'instagram-123abc-30.png', 'link-0f766e-17.png', 'phone-2563eb-16.png', 'facebook-0866ff-16.png']) {
      expect(parseIconFile(file, { linkedinLogo: false }), file).toEqual(parseIconFile(file));
      expect(parseIconFile(file), file).not.toBeNull();
    }
  });
});

describe('round 5: every logo at every slider size, 16 to 40 (spec-round5.md 1.3, 5.1 item 8, test A7)', () => {
  it('draws the sizes a network minimum withheld until round 5 (LinkedIn 16 to 20, Instagram 16 to 29): 200, a year of immutable caching, an "s3-..." ETag, the pinned bytes, square at 2x', async () => {
    for (const name of ['li-2867b2-16', 'li-2867b2-20', 'liblack-000000-16', 'liwhite-ffffff-20', 'instagram-ff0069-16', 'instagram-2563eb-29', 'instagram-000000-16', 'instagram-ffffff-20']) {
      expect(PINS[name], name).toMatch(/^[0-9a-f]{64}$/);
      const [glyph, hex, size] = name.split('-') as [string, string, string];
      expect(parseIconFile(`${name}.png`), name).toEqual({ glyph, hex, px: Number(size) });
      const response = await call(`/i/s3/${name}.png`, {}, ON);
      expect(response.status, name).toBe(200);
      expect(response.headers.get('content-type'), name).toBe('image/png');
      expect(response.headers.get('cache-control'), name).toBe(IMMUTABLE);
      expect(response.headers.get('etag'), name).toBe(`"s3-${name}"`);
      const bytes = await bytesOf(response);
      expect(response.headers.get('content-length'), name).toBe(String(bytes.length));
      expect(bytes.length, name).toBe(ICON_BYTES[glyph]![Number(size)]);
      expect(await sha256(bytes), name).toBe(PINS[name]);
      expect(pngDimensions(bytes), name).toEqual({ width: 2 * Number(size), height: 2 * Number(size) });
    }
  });

  it('still answers sizes off the slider, LinkedIn in another colour, a white Threads and every /i/s1/ and /i/s2/ address like any unknown image, 404 with no-store', async () => {
    const unknown = await answer(UNKNOWN, ON);
    expect(unknown.status).toBe(404);
    expect(unknown.cache).toBe('no-store');
    expect(JSON.parse(unknown.body).error.code).toBe('not_found');
    for (const path of [
      '/i/s3/li-2867b2-15.png', // below the slider
      '/i/s3/li-2867b2-41.png', // above the slider
      '/i/s3/instagram-ff0069-15.png',
      '/i/s3/instagram-ff0069-41.png',
      '/i/s3/x-000000-15.png',
      '/i/s3/x-000000-41.png',
      '/i/s3/x-000000-42.png', // round 2's 42 is gone
      '/i/s3/li-0a66c2-16.png', // the blue of palette sites, not the file's
      '/i/s3/li-000000-16.png', // black is its own file (liblack)
      '/i/s3/liblack-2867b2-16.png', // the black file is drawn only in black
      '/i/s3/liwhite-000000-20.png', // the white file only in white
      '/i/s3/threads-ffffff-16.png', // Threads: its black logo only
      '/i/s3/threads-ffffff-24.png',
      '/i/s1/li-2867b2-16.png', // the old sets are not registered, new sizes included
      '/i/s1/instagram-ff0069-16.png',
      '/i/s2/li-2867b2-16.png',
      '/i/s2/instagram-ff0069-20.png',
      '/i/s1/x-000000-36.png', // round 4's entries
      '/i/s1/linkedin-2867b2-36.png',
      '/i/s2/x-000000-36.png',
      '/i/s2/facebook-0866ff-24.png',
    ]) {
      const got = await answer(path, ON);
      expect(got.status, path).toBe(404);
      expect(got.cache, path).toBe('no-store');
      expect(got, path).toEqual(unknown);
      const file = path.split('/').pop()!;
      if (path.startsWith('/i/s3/')) expect(parseIconFile(file), file).toBeNull();
    }
  });
});

describe('parseIconFile', () => {
  it('reads glyph, colour and size of a valid file name, and nothing else', () => {
    expect(parseIconFile('phone-2563eb-16.png')).toEqual({ glyph: 'phone', hex: '2563eb', px: 16 });
    expect(parseIconFile('x-ffffff-40.png')).toEqual({ glyph: 'x', hex: 'ffffff', px: 40 });
    expect(parseIconFile('instagram-123abc-36.png')).toEqual({ glyph: 'instagram', hex: '123abc', px: 36 });
    expect(parseIconFile('github-181717-30.png')).toEqual({ glyph: 'github', hex: '181717', px: 30 });
    expect(parseIconFile('pinterest-000000-30.png')).toEqual({ glyph: 'pinterest', hex: '000000', px: 30 });
    for (const file of ['', 'phone', 'phone-2563eb-16', 'phone-2563eb-16.png ', ' phone-2563eb-16.png', 'threads-ffffff-30.png', 'telegram-000000-30.png', 'tiktok-ff0050-30.png', 'link-2563eb-14.png', 'toString-2563eb-16.png', '__proto__-2563eb-16.png', 'x-ffffff-42.png', 'linkedin-2867b2-36.png']) {
      expect(parseIconFile(file), file).toBeNull();
    }
  });
});
