// The pictures of the email signature tool (spec 5.4, 8.4, lane 2b): the PNG engine bundle
// (site/src-browser/signature-png.ts -> assets/js/vendor/signature-png.js, built here as client-pdf.test.ts does) and the
// pure parts of site/public/assets/js/signature-images.js, imported as Node imports it.
//
// The files are small and made in this test (PNG chunks, GIF, WebP and BMP headers, an EXIF block), except
// tests/node/fixtures/signature/images/canvas-16x16.jpg: a 16 x 16 JPEG written by Chromium's canvas (toBlob at quality
// 0.8) for this test, which carries the JFIF segment and the colour profile Chromium adds to every JPEG.
//
// optimiseImage decodes with an <img> and draws on a canvas, so its picture path runs only in a browser and is not
// executed here; its refusals and the two cases that return the original before decoding are.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { crc32 } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SIGNATURE } from '../../src/config';
import { BROWSER_BUNDLES, bundleBrowserCode, type BundleResult } from '../../scripts/build-browser-bundles.mts';
// @ts-expect-error - a plain browser module without types
import * as images from '../../site/public/assets/js/signature-images.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const FIXTURES = join(ROOT, 'tests/node/fixtures/signature/images');
const LIMITS = SIGNATURE;
const BUNDLE = BROWSER_BUNDLES.find((bundle) => bundle.out.endsWith('/signature-png.js'))!;

type EncodePng = (rgba: ArrayBuffer, width: number, height: number, colours: number) => ArrayBuffer;
const scratch = mkdtempSync(join(tmpdir(), 'ltc-signature-png-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));
let built: BundleResult;
let encodePng: EncodePng;
beforeAll(async () => {
  built = await bundleBrowserCode(BUNDLE);
  const out = join(scratch, 'signature-png.js');
  writeFileSync(out, built.code);
  encodePng = ((await import(pathToFileURL(out).href)) as { encodePng: EncodePng }).encodePng;
});

/* ------------------------------------------------------------------ small files */

const ascii = (text: string): number[] => Array.from(text, (c) => c.charCodeAt(0));
const u32be = (n: number): number[] => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const u16le = (n: number): number[] => [n & 255, (n >>> 8) & 255];
const u24le = (n: number): number[] => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255];
const u32le = (n: number): number[] => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
const concat = (...parts: Array<ArrayLike<number>>): Uint8Array => {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** One PNG chunk with its CRC. */
function chunk(type: string, data: ArrayLike<number> = []): Uint8Array {
  const body = concat(ascii(type), data);
  return concat(u32be(data.length), body, u32be(crc32(body)));
}
/** The chunks of a PNG file as [type, data] (the file must be whole). */
function chunksOf(png: Uint8Array): Array<[string, Uint8Array]> {
  const out: Array<[string, Uint8Array]> = [];
  let at = 8;
  while (at + 12 <= png.length) {
    const length = ((png[at]! << 24) | (png[at + 1]! << 16) | (png[at + 2]! << 8) | png[at + 3]!) >>> 0;
    out.push([String.fromCharCode(...png.subarray(at + 4, at + 8)), png.subarray(at + 8, at + 8 + length)]);
    at += 12 + length;
  }
  return out;
}
/** A PNG from encodePng with extra chunks put in after IHDR (`early`) and before IEND (`late`). */
function pngWith(base: Uint8Array, early: Uint8Array[], late: Uint8Array[] = []): Uint8Array {
  const list = chunksOf(base);
  const parts: Array<ArrayLike<number>> = [PNG_SIGNATURE];
  for (const [type, data] of list) {
    if (type === 'IEND') parts.push(...late);
    parts.push(chunk(type, data));
    if (type === 'IHDR') parts.push(...early);
  }
  return concat(...parts);
}
/** RGBA pixels: two flat colours, or noise. */
function pixels(width: number, height: number, kind: 'two' | 'noise' | 'alpha'): ArrayBuffer {
  const rgba = new Uint8Array(width * height * 4);
  let seed = 12345;
  for (let p = 0; p < width * height; p += 1) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const left = p % width < width / 2;
    if (kind === 'two') rgba.set(left ? [37, 99, 235, 255] : [255, 255, 255, 255], p * 4);
    else rgba.set([seed & 255, (seed >>> 8) & 255, (seed >>> 16) & 255, kind === 'alpha' && left ? 0 : 255], p * 4);
  }
  return rgba.buffer;
}

const jpegFixture = (): Uint8Array => new Uint8Array(readFileSync(join(FIXTURES, 'canvas-16x16.jpg')));
/** An APP1 "Exif" segment: IFD0 with the orientation and a pointer to a GPS IFD with a latitude (as phones write it). */
function exifSegment(orientation: number): Uint8Array {
  // Little-endian TIFF. IFD0 at 8: 2 entries (0x0112 orientation, 0x8825 GPS IFD pointer), next IFD 0.
  // GPS IFD at 38: 2 entries (0x0001 GPSLatitudeRef "N", 0x0002 GPSLatitude, 3 RATIONALs at 68), next 0.
  const ifd0 = [...u16le(2), ...u16le(0x0112), ...u16le(3), ...u32le(1), ...u16le(orientation), 0, 0, ...u16le(0x8825), ...u16le(4), ...u32le(1), ...u32le(38), ...u32le(0)];
  const gps = [...u16le(2), ...u16le(0x0001), ...u16le(2), ...u32le(2), ...ascii('N'), 0, 0, 0, ...u16le(0x0002), ...u16le(5), ...u32le(3), ...u32le(68), ...u32le(0)];
  const latitude = [...u32le(52), ...u32le(1), ...u32le(31), ...u32le(1), ...u32le(1234), ...u32le(100)];
  const tiff = [0x49, 0x49, 0x2a, 0x00, ...u32le(8), ...ifd0, ...gps, ...latitude];
  expect(8 + ifd0.length).toBe(38);
  expect(38 + gps.length).toBe(68);
  const payload = [...ascii('Exif'), 0, 0, ...tiff];
  return concat([0xff, 0xe1, ((payload.length + 2) >>> 8) & 255, (payload.length + 2) & 255], payload);
}
/** The JPEG fixture with an EXIF segment (and an XMP segment and a comment, which also go) after SOI. */
function phonePhoto(orientation: number): Uint8Array {
  const jpeg = jpegFixture();
  const xmpPayload = ascii('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>');
  const xmp = concat([0xff, 0xe1, 0, xmpPayload.length + 2], xmpPayload);
  const comment = concat([0xff, 0xfe, 0, 9], ascii('camera!'));
  return concat(jpeg.subarray(0, 2), exifSegment(orientation), xmp, comment, jpeg.subarray(2));
}
/** The JPEG's segments as [marker, bytes]; the last one runs from SOS to the end of the file (the scan data). */
function jpegParts(jpeg: Uint8Array): Array<[number, Uint8Array]> {
  const out: Array<[number, Uint8Array]> = [];
  let at = 2;
  while (at < jpeg.length) {
    const marker = jpeg[at + 1]!;
    if (marker === 0xda) {
      out.push([marker, jpeg.subarray(at)]);
      break;
    }
    const length = (jpeg[at + 2]! << 8) | jpeg[at + 3]!;
    out.push([marker, jpeg.subarray(at, at + 2 + length)]);
    at += 2 + length;
  }
  return out;
}
const hasBytes = (haystack: Uint8Array, needle: string): boolean => Buffer.from(haystack).includes(Buffer.from(needle, 'latin1'));

/** A GIF with `frames` image descriptors (1 x 1, a global colour table of two colours). */
function gif(frames: number, width = 40, height = 20): Uint8Array {
  const parts: Array<ArrayLike<number>> = [ascii('GIF89a'), u16le(width), u16le(height), [0x80, 0, 0], [0, 0, 0, 255, 255, 255]];
  if (frames > 1) parts.push([0x21, 0xff, 0x0b, ...ascii('NETSCAPE2.0'), 3, 1, 0, 0, 0]);
  for (let f = 0; f < frames; f += 1) {
    parts.push([0x21, 0xf9, 4, 0, 10, 0, 0, 0]); // graphic control extension
    parts.push([0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0]); // image descriptor, no local table
    parts.push([2, 2, 0x4c, 0x01, 0]); // LZW minimum code size 2, one sub-block, end
  }
  parts.push([0x3b]);
  return concat(...parts);
}
const riff = (body: Uint8Array): Uint8Array => concat(ascii('RIFF'), u32le(body.length + 4), ascii('WEBP'), body);
const webpLossy = (width: number, height: number): Uint8Array => riff(concat(ascii('VP8 '), u32le(10), [0, 0, 0, 0x9d, 0x01, 0x2a], u16le(width), u16le(height), [0, 0]));
const webpLossless = (width: number, height: number): Uint8Array => {
  const bits = (width - 1) | ((height - 1) << 14);
  return riff(concat(ascii('VP8L'), u32le(10), [0x2f], u32le(bits), [0, 0, 0, 0, 0]));
};
function webpExtended(width: number, height: number, animatedFrames: number): Uint8Array {
  const flags = animatedFrames > 0 ? 0x02 : 0;
  const parts: Array<ArrayLike<number>> = [ascii('VP8X'), u32le(10), [flags, 0, 0, 0], u24le(width - 1), u24le(height - 1)];
  if (animatedFrames > 0) parts.push(ascii('ANIM'), u32le(6), [0, 0, 0, 0, 0, 0]);
  for (let f = 0; f < animatedFrames; f += 1) parts.push(ascii('ANMF'), u32le(16), new Uint8Array(16));
  return riff(concat(...parts));
}
function bmp(width: number, height: number, core = false): Uint8Array {
  const header = core ? concat(u32le(12), u16le(width), u16le(height), u16le(1), u16le(24)) : concat(u32le(40), u32le(width), u32le(height >>> 0), u16le(1), u16le(24), new Uint8Array(24));
  return concat(ascii('BM'), u32le(14 + header.length), [0, 0, 0, 0], u32le(14 + header.length), header);
}

/* ------------------------------------------------------------------ the bundle */

const LATER_METHODS: RegExp[] = [
  /\.at\(/, /\.showModal\(/, /\bcrypto\.randomUUID\(/, /\bBroadcastChannel\b/, /\.requestSubmit\(/, /\bAbortSignal\.timeout\(/, /\.with\(/,
  /\b(?:Compression|Decompression)Stream\b/, /\bURL\.canParse\(/, /\bAbortSignal\.any\(/, /\bstructuredClone\(/, /\bObject\.hasOwn\(/,
  /\.findLast(?:Index)?\(/, /\.to(?:Sorted|Reversed|Spliced)\(/, /\.(?:isWellFormed|toWellFormed)\(/, /\bArray\.fromAsync\(/,
  /\b(?:Object|Map)\.groupBy\(/, /\bPromise\.withResolvers\(/,
];

describe('the PNG bundle (assets/js/vendor/signature-png.js)', () => {
  it('is @pdf-lib/upng and pako, each with its licence text in the banner', () => {
    expect(built.packages.map((pkg) => `${pkg.name}@${pkg.version}`)).toEqual(['@pdf-lib/upng@1.0.1', 'pako@1.0.11']);
    const banner = built.code.slice(0, built.code.indexOf('*/') + 2);
    expect(banner.startsWith("/*! assets/js/vendor/signature-png.js: Link To Card's email signature tool: ")).toBe(true);
    for (const pkg of built.packages) {
      expect(banner).toContain(`${pkg.name} ${pkg.version}: ${pkg.license}`);
      const lines = pkg.licenseText.split(/\r?\n/).filter((line) => line.trim() !== '');
      expect(banner).toContain(lines[0]!.trim());
      expect(banner).toContain(lines[lines.length - 1]!.trim().replace(/\*\//g, '* /'));
    }
  });

  it('has no way to send data anywhere, no eval, no WebAssembly and no lookbehind', () => {
    const forbidden = /\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|importScripts|\beval\s*\(|new Function\s*\(|\bimport\s*\(|WebAssembly|\(\?<[=!]/;
    expect(built.code.match(forbidden)?.[0] ?? null).toBeNull();
    expect(built.code).not.toMatch(/(^|[;}\s])import\s*[{*"'\w]/m);
  });

  it('calls nothing newer than Safari 15.0 (no hit at all for LATER_METHODS)', () => {
    const scan = readFileSync(join(ROOT, 'tests/node/page-scripts-safari15.test.ts'), 'utf8');
    for (const pattern of LATER_METHODS) expect(scan, pattern.source).toContain(pattern.source);
    expect(LATER_METHODS.filter((pattern) => pattern.test(built.code)).map((pattern) => pattern.source)).toEqual([]);
  });

  it('is under 80 KB and the same bytes on every build', async () => {
    expect(Buffer.byteLength(built.code)).toBeLessThan(80 * 1024);
    expect((await bundleBrowserCode(BUNDLE)).code).toBe(built.code);
  });

  it('encodePng writes a PNG; 256 colours give fewer bytes than all colours for a noisy picture', () => {
    const two = new Uint8Array(encodePng(pixels(64, 64, 'two'), 64, 64, 256));
    expect(Array.from(two.subarray(0, 8))).toEqual(PNG_SIGNATURE);
    expect(images.sniffImage(two)).toMatchObject({ mime: 'image/png', width: 64, height: 64, frames: 1 });
    const noisy = pixels(64, 64, 'noise');
    expect(encodePng(noisy, 64, 64, 256).byteLength).toBeLessThan(encodePng(noisy, 64, 64, 0).byteLength);
    expect(encodePng(noisy, 64, 64, 64).byteLength).toBeLessThan(encodePng(noisy, 64, 64, 256).byteLength);
  });

  it('encodePng refuses arguments that do not describe a picture', () => {
    expect(() => encodePng(new ArrayBuffer(12), 2, 2, 256)).toThrow(RangeError);
    expect(() => encodePng(new ArrayBuffer(16), 0, 4, 256)).toThrow(RangeError);
    expect(() => encodePng(new ArrayBuffer(16), 2, 2, 300)).toThrow(RangeError);
  });
});

/* ------------------------------------------------------------------ sniffImage */

describe('sniffImage (5.4 step 1)', () => {
  it('reads PNG, JPEG, GIF, WebP and BMP headers', () => {
    const png = new Uint8Array(encodePng(pixels(30, 10, 'two'), 30, 10, 256));
    expect(images.sniffImage(png)).toEqual({ mime: 'image/png', width: 30, height: 10, frames: 1, orientation: 1, hasExif: false });
    expect(images.sniffImage(png.buffer)).toMatchObject({ width: 30 });
    expect(images.sniffImage(jpegFixture())).toEqual({ mime: 'image/jpeg', width: 16, height: 16, frames: 1, orientation: 1, hasExif: false });
    expect(images.sniffImage(gif(1))).toEqual({ mime: 'image/gif', width: 40, height: 20, frames: 1, orientation: 1, hasExif: false });
    expect(images.sniffImage(gif(3))).toMatchObject({ mime: 'image/gif', frames: 3 });
    expect(images.sniffImage(webpLossy(300, 100))).toEqual({ mime: 'image/webp', width: 300, height: 100, frames: 1, orientation: 1, hasExif: false });
    expect(images.sniffImage(webpLossless(64, 48))).toMatchObject({ mime: 'image/webp', width: 64, height: 48, frames: 1 });
    expect(images.sniffImage(webpExtended(500, 400, 0))).toMatchObject({ mime: 'image/webp', width: 500, height: 400, frames: 1 });
    expect(images.sniffImage(bmp(120, -40))).toEqual({ mime: 'image/bmp', width: 120, height: 40, frames: 1, orientation: 1, hasExif: false });
    expect(images.sniffImage(bmp(12, 8, true))).toMatchObject({ mime: 'image/bmp', width: 12, height: 8 });
  });

  it('reports animation: a PNG with acTL and a WebP with the animation flag give more than one frame', () => {
    const base = new Uint8Array(encodePng(pixels(8, 8, 'two'), 8, 8, 256));
    const apng = pngWith(base, [chunk('acTL', [...u32be(3), ...u32be(0)])]);
    expect(images.sniffImage(apng)).toMatchObject({ mime: 'image/png', frames: 3 });
    expect(images.sniffImage(webpExtended(100, 50, 4))).toMatchObject({ mime: 'image/webp', frames: 4 });
    expect(images.sniffImage(webpExtended(100, 50, 1))!.frames).toBeGreaterThan(1);
  });

  it('reads the JPEG orientation and the PNG eXIf chunk; the size stays the stored one', () => {
    expect(images.sniffImage(phonePhoto(6))).toEqual({ mime: 'image/jpeg', width: 16, height: 16, frames: 1, orientation: 6, hasExif: true });
    expect(images.sniffImage(phonePhoto(1))).toMatchObject({ orientation: 1, hasExif: true });
    const base = new Uint8Array(encodePng(pixels(8, 8, 'two'), 8, 8, 256));
    expect(images.sniffImage(pngWith(base, [], [chunk('eXIf', [0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8])]))).toMatchObject({ mime: 'image/png', hasExif: true });
  });

  it('refuses anything else: text, SVG, a header without a size, nothing', () => {
    expect(images.sniffImage(new TextEncoder().encode('Hello, this is a text file.\n'))).toBeNull();
    expect(images.sniffImage(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
    expect(images.sniffImage(new Uint8Array(PNG_SIGNATURE))).toBeNull();
    expect(images.sniffImage(jpegFixture().subarray(0, 40))).toBeNull();
    expect(images.sniffImage(gif(1, 0, 0))).toBeNull();
    expect(images.sniffImage(new Uint8Array(0))).toBeNull();
    expect(images.sniffImage('not bytes')).toBeNull();
  });
});

/* ------------------------------------------------------------------ the plan, the pixels, the candidates */

describe('planImage (5.4 step 3)', () => {
  const plan = (input: Record<string, unknown>) => images.planImage({ displayHeight: null, scale: 1, ...input }, LIMITS);

  it('takes the height from the natural size it is given and doubles the pixels at scale 2', () => {
    expect(plan({ naturalWidth: 600, naturalHeight: 200, displayWidth: 120 })).toEqual({ displayWidth: 120, displayHeight: 40, pixelWidth: 120, pixelHeight: 40, resized: true, tooLarge: false });
    expect(plan({ naturalWidth: 600, naturalHeight: 200, displayWidth: 120, scale: 2 })).toMatchObject({ displayHeight: 40, pixelWidth: 240, pixelHeight: 80 });
    // a phone photo with orientation 6: the decoded <img> gives 3000 x 4000, so the height follows that
    expect(plan({ naturalWidth: 3000, naturalHeight: 4000, displayWidth: 120 })).toMatchObject({ displayHeight: 160, pixelWidth: 120, pixelHeight: 160 });
    expect(plan({ naturalWidth: 1000, naturalHeight: 1, displayWidth: 24 })).toMatchObject({ displayHeight: 1, pixelHeight: 1 });
  });

  it('never enlarges', () => {
    expect(plan({ naturalWidth: 100, naturalHeight: 100, displayWidth: 80, scale: 2 })).toMatchObject({ displayWidth: 80, displayHeight: 80, pixelWidth: 100, pixelHeight: 100, resized: false });
    expect(plan({ naturalWidth: 50, naturalHeight: 20, displayWidth: 240 })).toMatchObject({ displayWidth: 240, displayHeight: 96, pixelWidth: 50, pixelHeight: 20, resized: false });
    const odd = plan({ naturalWidth: 300, naturalHeight: 100, displayWidth: 100, displayHeight: 100, scale: 2 });
    expect(odd.pixelWidth).toBeLessThanOrEqual(300);
    expect(odd.pixelHeight).toBeLessThanOrEqual(100);
  });

  it('keeps the picture at its own size when no displayed width is given', () => {
    expect(plan({ naturalWidth: 640, naturalHeight: 480, displayWidth: null, scale: 2 })).toEqual({ displayWidth: 640, displayHeight: 480, pixelWidth: 640, pixelHeight: 480, resized: false, tooLarge: false });
  });

  it('sets tooLarge above maxOutputPixels or maxOutputSidePx', () => {
    expect(plan({ naturalWidth: 240, naturalHeight: 4096, displayWidth: 240 })).toMatchObject({ pixelHeight: 4096, tooLarge: false });
    expect(plan({ naturalWidth: 240, naturalHeight: 4097, displayWidth: 240 })).toMatchObject({ pixelHeight: 4097, tooLarge: true });
    expect(plan({ naturalWidth: 1000, naturalHeight: 1000, displayWidth: 1000 })).toMatchObject({ tooLarge: false });
    expect(plan({ naturalWidth: 1001, naturalHeight: 1000, displayWidth: 1001 })).toMatchObject({ tooLarge: true });
    expect(plan({ naturalWidth: 300, naturalHeight: 30000, displayWidth: 240, scale: 2 })).toMatchObject({ tooLarge: true });
    // A very tall picture: the pixels fit, but the display height (7,200 at a width of 240) could not be kept.
    expect(plan({ naturalWidth: 100, naturalHeight: 3000, displayWidth: 240 })).toMatchObject({ pixelWidth: 100, pixelHeight: 3000, displayHeight: 7200, tooLarge: true });
    expect(plan({ naturalWidth: 200, naturalHeight: 4000, displayWidth: 240, scale: 2 })).toMatchObject({ displayHeight: 4800, tooLarge: true });
    expect(plan({ naturalWidth: 100, naturalHeight: 1700, displayWidth: 240 })).toMatchObject({ displayHeight: 4080, tooLarge: false });
    expect(() => plan({ naturalWidth: 0, naturalHeight: 10, displayWidth: 10 })).toThrow(RangeError);
  });
});

describe('analysePixels (5.4 step 5)', () => {
  it('finds see-through pixels and counts colours up to the limit plus one', () => {
    expect(images.analysePixels(new Uint8Array(pixels(16, 16, 'two')), LIMITS.flatColourLimit)).toEqual({ hasAlpha: false, distinctColours: 2 });
    expect(images.analysePixels(new Uint8Array(pixels(16, 16, 'alpha')), LIMITS.flatColourLimit).hasAlpha).toBe(true);
    const noisy = images.analysePixels(new Uint8Array(pixels(100, 100, 'noise')), LIMITS.flatColourLimit);
    expect(noisy).toEqual({ hasAlpha: false, distinctColours: LIMITS.flatColourLimit + 1 });
    expect(images.analysePixels(new Uint8ClampedArray(pixels(10, 10, 'noise')), 5).distinctColours).toBe(6);
    // a view that does not start on a 4-byte boundary is read too
    const odd = new Uint8Array(new ArrayBuffer(4 * 4 + 1), 1, 16);
    odd.set([1, 2, 3, 255, 1, 2, 3, 255, 9, 9, 9, 128, 1, 2, 3, 255]);
    expect(images.analysePixels(odd, 4096)).toEqual({ hasAlpha: true, distinctColours: 2 });
  });
});

describe('chooseCandidates (5.4 step 6)', () => {
  const choose = (facts: Record<string, unknown>, options: Record<string, unknown> = {}) =>
    images.chooseCandidates({ hasAlpha: false, originalMime: 'image/png', ...facts }, { fewColours: false, flatten: false, keepMime: false, ...options }, LIMITS) as Array<{ type: string; colours: number; flatten: boolean }>;

  it('a flat picture gives PNG candidates and no JPEG', () => {
    expect(choose({ distinctColours: 2000 })).toEqual([{ type: 'png', colours: 256, flatten: false }]);
    expect(choose({ distinctColours: 200, hasAlpha: true })).toEqual([{ type: 'png', colours: 256, flatten: false }, { type: 'png', colours: 0, flatten: false }]);
    expect(choose({ distinctColours: 4096 }, { fewColours: true, flatten: true })).toEqual([{ type: 'png', colours: 256, flatten: false }, { type: 'png', colours: 64, flatten: false }]);
    expect(choose({ distinctColours: 3, originalMime: 'image/jpeg' }).every((c) => c.type === 'png')).toBe(true);
  });

  it('a photo-like picture without alpha gives JPEG', () => {
    expect(choose({ distinctColours: 4097 })).toEqual([{ type: 'jpeg', colours: 0, flatten: false }]);
    expect(choose({ distinctColours: 4097 }, { fewColours: true })).toEqual([{ type: 'jpeg', colours: 0, flatten: false }]);
  });

  it('a photo-like picture with alpha gives PNG with all colours only, and JPEG only with flatten', () => {
    expect(choose({ distinctColours: 4097, hasAlpha: true })).toEqual([{ type: 'png', colours: 0, flatten: false }]);
    expect(choose({ distinctColours: 4097, hasAlpha: true }, { flatten: true })).toEqual([{ type: 'png', colours: 0, flatten: true }, { type: 'jpeg', colours: 0, flatten: true }]);
  });

  it('with flatten and alpha, a flat logo\'s PNGs are drawn on white too (W-B44), also under keepMime; without alpha nothing changes', () => {
    expect(choose({ distinctColours: 3, hasAlpha: true }, { flatten: true, fewColours: true })).toEqual([
      { type: 'png', colours: 256, flatten: true }, { type: 'png', colours: 0, flatten: true }, { type: 'png', colours: 64, flatten: true },
    ]);
    expect(choose({ distinctColours: 3, hasAlpha: true }, { flatten: true, keepMime: true }).every((c) => c.type === 'png' && c.flatten)).toBe(true);
    expect(choose({ distinctColours: 4097, hasAlpha: true }, { flatten: true, keepMime: true })).toEqual([{ type: 'png', colours: 0, flatten: true }]);
    expect(choose({ distinctColours: 3, hasAlpha: true }).every((c) => !c.flatten)).toBe(true);
    expect(choose({ distinctColours: 3, hasAlpha: false }, { flatten: true }).every((c) => !c.flatten)).toBe(true);
  });

  it('with keepMime: a PNG gives only PNG, a JPEG only JPEG, a GIF, BMP or WebP nothing', () => {
    expect(choose({ distinctColours: 4097 }, { keepMime: true }).map((c) => c.type)).toEqual(['png']);
    expect(choose({ distinctColours: 10 }, { keepMime: true }).every((c) => c.type === 'png')).toBe(true);
    expect(choose({ distinctColours: 4097, hasAlpha: true }, { keepMime: true, flatten: true }).map((c) => c.type)).toEqual(['png']);
    expect(choose({ distinctColours: 10, originalMime: 'image/jpeg' }, { keepMime: true }).map((c) => c.type)).toEqual(['jpeg']);
    expect(choose({ distinctColours: 4097, originalMime: 'image/jpeg' }, { keepMime: true }).map((c) => c.type)).toEqual(['jpeg']);
    for (const mime of ['image/gif', 'image/bmp', 'image/webp']) expect(choose({ distinctColours: 10, originalMime: mime }, { keepMime: true })).toEqual([]);
  });
});

describe('mayKeepOriginal (5.4 step 8)', () => {
  it('only a JPEG with orientation 1 or a PNG without eXIf', () => {
    expect(images.mayKeepOriginal(images.sniffImage(jpegFixture()))).toBe(true);
    expect(images.mayKeepOriginal(images.sniffImage(phonePhoto(1)))).toBe(true);
    expect(images.mayKeepOriginal(images.sniffImage(phonePhoto(6)))).toBe(false);
    const base = new Uint8Array(encodePng(pixels(8, 8, 'two'), 8, 8, 256));
    expect(images.mayKeepOriginal(images.sniffImage(base))).toBe(true);
    expect(images.mayKeepOriginal(images.sniffImage(pngWith(base, [chunk('eXIf', [0x4d, 0x4d, 0, 0x2a])])))).toBe(false);
    expect(images.mayKeepOriginal(images.sniffImage(gif(1)))).toBe(false);
    expect(images.mayKeepOriginal(null)).toBe(false);
  });
});

/* ------------------------------------------------------------------ metadata */

describe('stripJpegMetadata', () => {
  it('removes the EXIF block of a phone photo (orientation 6 and a GPS position), XMP and comments; the scan data is unchanged', () => {
    const photo = phonePhoto(6);
    expect(hasBytes(photo, 'Exif')).toBe(true);
    for (const keepProfile of [false, true]) {
      const stripped = images.stripJpegMetadata(photo, { keepProfile }) as Uint8Array;
      expect(hasBytes(stripped, 'Exif')).toBe(false);
      expect(hasBytes(stripped, 'xmpmeta')).toBe(false);
      expect(hasBytes(stripped, 'camera!')).toBe(false);
      expect(images.sniffImage(stripped)).toMatchObject({ width: 16, height: 16, orientation: 1, hasExif: false });
      // Everything a decoder reads (tables, frame, scan and its data to EOI) is there byte for byte, in order.
      const decoderParts = (jpeg: Uint8Array) => jpegParts(jpeg).filter(([marker]) => !(marker >= 0xe0 && marker <= 0xef) && marker !== 0xfe).map(([marker, bytes]) => [marker, Buffer.from(bytes).toString('hex')]);
      expect(decoderParts(stripped)).toEqual(decoderParts(jpegFixture()));
      expect(Array.from(stripped.subarray(-2))).toEqual([0xff, 0xd9]);
    }
  });

  it('keepProfile: true keeps the ICC segment (and JFIF); false drops the ICC segment', () => {
    const jpeg = jpegFixture();
    const markers = (bytes: Uint8Array) => jpegParts(bytes).map(([marker]) => marker);
    expect(markers(jpeg).slice(0, 2)).toEqual([0xe0, 0xe2]);
    const kept = images.stripJpegMetadata(phonePhoto(6), { keepProfile: true }) as Uint8Array;
    expect(hasBytes(kept, 'ICC_PROFILE')).toBe(true);
    expect(Buffer.from(kept).equals(Buffer.from(jpeg))).toBe(true);
    const dropped = images.stripJpegMetadata(jpeg, { keepProfile: false }) as Uint8Array;
    expect(hasBytes(dropped, 'ICC_PROFILE')).toBe(false);
    expect(hasBytes(dropped, 'JFIF')).toBe(true);
    expect(jpeg.length - dropped.length).toBe(474); // the profile Chromium adds to every JPEG (5.4 step 6)
    // an Adobe APP14 segment stays
    const adobe = concat(jpeg.subarray(0, 2), [0xff, 0xee, 0, 14], ascii('Adobe'), [0, 100, 0, 0, 0, 0, 1], jpeg.subarray(2));
    expect(hasBytes(images.stripJpegMetadata(adobe, { keepProfile: false }) as Uint8Array, 'Adobe')).toBe(true);
  });

  it('gives null for a file that is not a JPEG or whose segments cannot be followed', () => {
    expect(images.stripJpegMetadata(new TextEncoder().encode('hello'), { keepProfile: false })).toBeNull();
    const broken = concat(jpegFixture().subarray(0, 20), [0xff, 0xdb, 0xff, 0xff]);
    expect(images.stripJpegMetadata(broken, { keepProfile: false })).toBeNull();
  });
});

describe('stripPngMetadata', () => {
  it('removes tEXt, zTXt, iTXt, eXIf and tIME and keeps IHDR, PLTE, IDAT and IEND', () => {
    const base = new Uint8Array(encodePng(pixels(16, 16, 'two'), 16, 16, 256));
    const types = (png: Uint8Array) => chunksOf(png).map(([type]) => type);
    expect(types(base)).toContain('PLTE');
    const full = pngWith(
      base,
      [chunk('tIME', [7, 234, 12, 16, 12, 0, 0]), chunk('eXIf', [0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8])],
      [chunk('tEXt', ascii('Author\0Someone')), chunk('iTXt', ascii('Comment\0\0\0\0\0Hello')), chunk('zTXt', [...ascii('Software'), 0, 0, 0x78, 0x9c, 3, 0, 0, 0, 0, 1])],
    );
    const stripped = images.stripPngMetadata(full) as Uint8Array;
    expect(types(stripped)).toEqual(types(base));
    expect(types(stripped)).toEqual(expect.arrayContaining(['IHDR', 'PLTE', 'IDAT', 'IEND']));
    expect(Buffer.from(stripped).equals(Buffer.from(base))).toBe(true);
    expect(images.sniffImage(stripped)).toMatchObject({ hasExif: false });
  });

  it('gives null for a file that is not a whole PNG', () => {
    const base = new Uint8Array(encodePng(pixels(4, 4, 'two'), 4, 4, 256));
    expect(images.stripPngMetadata(base.subarray(0, base.length - 6))).toBeNull();
    expect(images.stripPngMetadata(jpegFixture())).toBeNull();
  });
});

/* ------------------------------------------------------------------ data: URIs */

describe('data: URIs', () => {
  it('round trip, with line breaks and an upper-case prefix on the way in', () => {
    const bytes = new Uint8Array(encodePng(pixels(8, 8, 'noise'), 8, 8, 0));
    const uri = images.bytesToDataUri(bytes, 'image/png') as string;
    expect(uri.startsWith('data:image/png;base64,')).toBe(true);
    expect(uri).not.toMatch(/\s/);
    const wrapped = `DATA:IMAGE/PNG;BASE64,${uri.slice(22).replace(/(.{60})/g, '$1\r\n ')}`;
    const back = images.dataUriToBytes(wrapped) as { mime: string; bytes: Uint8Array };
    expect(back.mime).toBe('image/png');
    expect(Buffer.from(back.bytes).equals(Buffer.from(bytes))).toBe(true);
    expect(images.dataUriToBytes(`data:image/jpg;base64,${Buffer.from(jpegFixture()).toString('base64')}`)).toMatchObject({ mime: 'image/jpeg' });
    expect(images.dataUriToBytes('data:image/png;charset=utf-8;base64,AAAA')).toMatchObject({ mime: 'image/png', bytes: new Uint8Array([0, 0, 0]) });
    expect(images.bytesToDataUri(new Uint8Array(70_000).fill(7), 'image/jpeg').length).toBe(22 + 1 + Math.ceil(70_000 / 3) * 4);
  });

  it('gives null for anything that is not a base64 data: URI', () => {
    for (const bad of ['', 'data:image/png,abc', 'data:image/png;base64,ab$c', 'data:image/png;base64,a', 'https://example.com/a.png', 'data:image/png;base64,AA==AA']) expect(images.dataUriToBytes(bad), bad).toBeNull();
  });
});

/* ------------------------------------------------------------------ optimiseImage, the parts that run before decoding */

describe('optimiseImage: refusals and originals before decoding (the canvas path runs only in a browser)', () => {
  const options = { displayWidth: 80, displayHeight: null, scale: 1, fewColours: false, flatten: false, firstFrameOnly: true, keepMime: false };
  const code = async (bytes: unknown, opts = options, limits: typeof LIMITS = LIMITS) => {
    try {
      await images.optimiseImage(bytes, opts, limits);
      return 'resolved';
    } catch (error) {
      return (error as { code?: string }).code;
    }
  };

  it('refuses what is not a picture, a file above maxImageFileBytes and a header above maxImagePixels', async () => {
    expect(images.PNG_ENGINE_URL).toBe('./vendor/signature-png.js');
    expect(await code(new TextEncoder().encode('not a picture'))).toBe('not-image');
    expect(await code('text')).toBe('not-image');
    expect(await code(jpegFixture(), options, { ...LIMITS, maxImageFileBytes: 100 })).toBe('too-large');
    expect(await code(gif(1, 6000, 6000))).toBe('too-many-pixels');
  });

  it('an animation with firstFrameOnly false comes back as it is, with the note animated-kept', async () => {
    const animated = gif(3);
    const result = await images.optimiseImage(animated, { ...options, firstFrameOnly: false }, LIMITS);
    expect(result).toEqual({ bytes: animated, mime: 'image/gif', pixelWidth: 40, pixelHeight: 20, displayWidth: 80, displayHeight: 40, originalBytes: animated.length, kept: 'original', notes: ['animated-kept'] });
  });

  it('with keepMime a GIF, BMP or WebP is not written again (type-kept)', async () => {
    for (const file of [gif(1, 20, 10), bmp(20, 10), webpLossy(20, 10)]) {
      const result = await images.optimiseImage(file, { ...options, displayWidth: null, keepMime: true, firstFrameOnly: false }, LIMITS);
      expect(result).toMatchObject({ bytes: file, kept: 'original', notes: ['type-kept'], displayWidth: 20, displayHeight: 10 });
    }
  });
});
