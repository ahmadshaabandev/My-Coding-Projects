// /tools/email-signature-generator: pictures. Reads a picture's type and size from its first bytes, plans the small
// copy, and writes it again as a PNG or a JPEG in this browser. Nothing is uploaded.
//
// Build spec 3.7, 5.4 and 7.3 (reports/email-signature-tool/spec.md). Everything but optimiseImage is pure and runs in
// Node tests; optimiseImage decodes with an <img> on a blob: URL and draws on a canvas, so it runs only in a browser.
// The PNG encoder is the bundle vendor/signature-png.js (@pdf-lib/upng), loaded with import() the first time a PNG is
// written. Limits come from the `limits` argument (the SIGNATURE object of src/config.ts); none is written here.
//
// Codes, not sentences: the page turns the `notes` of a result and the `.code` of a refusal into its own wording.

/** The PNG engine, relative to this module. */
export const PNG_ENGINE_URL = './vendor/signature-png.js';

const PNG = 'image/png';
const JPEG = 'image/jpeg';
const GIF = 'image/gif';
const WEBP = 'image/webp';
const BMP = 'image/bmp';

/** An Error with a `.code` the page can turn into a sentence. */
function coded(code) {
  const error = new Error(`signature picture: ${code}`);
  error.code = code;
  return error;
}

/* ------------------------------------------------------------------ bytes */

/** A Uint8Array view of `bytes` (Uint8Array, another typed array or an ArrayBuffer), else null. */
function asBytes(bytes) {
  if (bytes instanceof Uint8Array) return bytes;
  if (bytes instanceof ArrayBuffer) return new Uint8Array(bytes);
  if (ArrayBuffer.isView(bytes)) return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return null;
}

const u16be = (b, i) => (b[i] << 8) | b[i + 1];
const u16le = (b, i) => b[i] | (b[i + 1] << 8);
const u24le = (b, i) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
const u32be = (b, i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
const u32le = (b, i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
const i32le = (b, i) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24);
const ascii = (text) => Array.from(text, (c) => c.charCodeAt(0));
const tag = (b, i) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);

function startsWith(b, prefix, at = 0) {
  if (b.length < at + prefix.length) return false;
  for (let k = 0; k < prefix.length; k += 1) if (b[at + k] !== prefix[k]) return false;
  return true;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const EXIF_ID = [...ascii('Exif'), 0, 0];
const ICC_ID = [...ascii('ICC_PROFILE'), 0];

/* ------------------------------------------------------------------ JPEG (modelled on site/src-browser/pdf-local.ts) */

/**
 * The marker segments of a JPEG that starts with SOI, in file order, up to and including EOI, as
 * { start, end, marker }. The entropy-coded data after each SOS belongs to that SOS segment. Fill and stray bytes
 * between segments are skipped, as decoders do. marker -1: the file breaks off there.
 */
function jpegSegments(b) {
  const out = [{ start: 0, end: 2, marker: 0xd8 }];
  let i = 2;
  while (i + 1 < b.length) {
    const marker = b[i + 1];
    if (b[i] !== 0xff || marker === 0xff) {
      i += 1;
      continue;
    }
    if (marker === 0xd9) {
      out.push({ start: i, end: i + 2, marker });
      return out;
    }
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      i += 2;
      continue;
    }
    const length = i + 3 < b.length ? u16be(b, i + 2) : 0;
    if (length < 2 || i + 2 + length > b.length) {
      out.push({ start: i, end: b.length, marker: -1 });
      return out;
    }
    let end = i + 2 + length;
    if (marker === 0xda) {
      // Entropy-coded data runs to the next marker that is not a stuffed 0xFF00 or a restart marker.
      while (end + 1 < b.length && !(b[end] === 0xff && b[end + 1] !== 0x00 && !(b[end + 1] >= 0xd0 && b[end + 1] <= 0xd7))) end += 1;
      if (end + 1 >= b.length) end = b.length;
    }
    out.push({ start: i, end, marker });
    i = end;
  }
  return out;
}

/** Start-of-frame markers carry the size; C4 (Huffman tables), C8 and CC are not frames. */
const isFrameMarker = (marker) => marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;

/** Orientation tag (0x0112) of an EXIF APP1 payload starting at `start` ("Exif\0\0" + TIFF); 1 when absent. */
function exifOrientation(b, start, end) {
  const tiff = start + EXIF_ID.length;
  if (end - tiff < 8) return 1;
  const little = b[tiff] === 0x49 && b[tiff + 1] === 0x49;
  if (!little && !(b[tiff] === 0x4d && b[tiff + 1] === 0x4d)) return 1;
  const r16 = (i) => (little ? u16le(b, i) : u16be(b, i));
  const r32 = (i) => (little ? u32le(b, i) : u32be(b, i));
  const ifd = tiff + r32(tiff + 4);
  if (ifd + 2 > end) return 1;
  const count = r16(ifd);
  for (let k = 0; k < count; k += 1) {
    const entry = ifd + 2 + k * 12;
    if (entry + 12 > end) return 1;
    if (r16(entry) === 0x0112) {
      const value = r16(entry + 8);
      return value >= 1 && value <= 8 ? value : 1;
    }
  }
  return 1;
}

function sniffJpeg(b) {
  let orientation = 1;
  let hasExif = false;
  for (const { start, end, marker } of jpegSegments(b)) {
    // APP1 "Exif\0\0" comes before the frame header in camera files.
    if (marker === 0xe1 && startsWith(b, EXIF_ID, start + 4)) {
      hasExif = true;
      orientation = exifOrientation(b, start + 4, end);
    }
    if (isFrameMarker(marker)) {
      if (start + 9 > b.length) return null;
      return { mime: JPEG, width: u16be(b, start + 7), height: u16be(b, start + 5), frames: 1, orientation, hasExif };
    }
    if (marker === 0xda || marker === 0xd9 || marker === -1) return null;
  }
  return null;
}

/* ------------------------------------------------------------------ PNG, GIF, WebP, BMP */

/** PNG chunks after the signature as { type, start, dataStart, end }; null when one runs past the end of the file. */
function pngChunks(b) {
  const chunks = [];
  let at = PNG_SIGNATURE.length;
  while (at + 12 <= b.length) {
    const length = u32be(b, at);
    const type = tag(b, at + 4);
    const end = at + 12 + length;
    if (end > b.length) return null;
    chunks.push({ type, start: at, dataStart: at + 8, end });
    if (type === 'IEND') return chunks;
    at = end;
  }
  return at === b.length ? chunks : null;
}

function sniffPng(b) {
  if (b.length < 24 || tag(b, 12) !== 'IHDR') return null;
  let frames = 1;
  let hasExif = false;
  // A broken chunk list does not refuse the picture here: the decoder decides. Only what was read counts.
  let at = PNG_SIGNATURE.length;
  while (at + 12 <= b.length) {
    const length = u32be(b, at);
    const type = tag(b, at + 4);
    if (type === 'acTL' && at + 12 <= b.length) frames = Math.max(1, u32be(b, at + 8));
    if (type === 'eXIf') hasExif = true;
    if (type === 'IEND') break;
    at += 12 + length;
  }
  return { mime: PNG, width: u32be(b, 16), height: u32be(b, 20), frames, orientation: 1, hasExif };
}

/** GIF: counts the image descriptors (frames), following the blocks to the trailer or to the end of the data. */
function sniffGif(b) {
  if (b.length < 13) return null;
  const width = u16le(b, 6);
  const height = u16le(b, 8);
  let at = 13;
  if (b[10] & 0x80) at += 3 * (1 << ((b[10] & 7) + 1));
  let frames = 0;
  const skipSubBlocks = (from) => {
    let i = from;
    while (i < b.length && b[i] !== 0) i += b[i] + 1;
    return i + 1;
  };
  while (at < b.length) {
    const block = b[at];
    if (block === 0x3b) break;
    if (block === 0x21) at = skipSubBlocks(at + 2);
    else if (block === 0x2c) {
      frames += 1;
      if (at + 10 > b.length) break;
      const packed = b[at + 9];
      at += 10;
      if (packed & 0x80) at += 3 * (1 << ((packed & 7) + 1));
      at = skipSubBlocks(at + 1); // the LZW minimum code size, then the data
    } else break;
  }
  return { mime: GIF, width, height, frames: Math.max(1, frames), orientation: 1, hasExif: false };
}

/** WebP: "RIFF" size "WEBP", then VP8 (lossy), VP8L (lossless) or VP8X (extended; flag 0x02 = animated). */
function sniffWebp(b) {
  if (b.length < 30) return null;
  const chunk = tag(b, 12);
  const result = (width, height, frames) => ({ mime: WEBP, width, height, frames, orientation: 1, hasExif: false });
  if (chunk === 'VP8 ' && startsWith(b, [0x9d, 0x01, 0x2a], 23)) return result(u16le(b, 26) & 0x3fff, u16le(b, 28) & 0x3fff, 1);
  if (chunk === 'VP8L' && b[20] === 0x2f) {
    const bits = u32le(b, 21);
    return result((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1, 1);
  }
  if (chunk === 'VP8X') {
    let frames = 1;
    if (b[20] & 0x02) {
      let count = 0;
      for (let at = 12; at + 8 <= b.length; at += 8 + u32le(b, at + 4) + (u32le(b, at + 4) & 1)) if (tag(b, at) === 'ANMF') count += 1;
      frames = Math.max(2, count);
    }
    return result(u24le(b, 24) + 1, u24le(b, 27) + 1, frames);
  }
  return null;
}

/** BMP: "BM", then the DIB header (12 bytes: 16-bit sizes; 40 and more: 32-bit, a negative height = top-down). */
function sniffBmp(b) {
  if (b.length < 26) return null;
  const header = u32le(b, 14);
  if (header === 12) return { mime: BMP, width: u16le(b, 18), height: u16le(b, 20), frames: 1, orientation: 1, hasExif: false };
  if (header < 40 || b.length < 26) return null;
  return { mime: BMP, width: Math.abs(i32le(b, 18)), height: Math.abs(i32le(b, 22)), frames: 1, orientation: 1, hasExif: false };
}

/**
 * Type, pixel size in the header, frames, JPEG orientation (1 when absent) and whether EXIF data is there (a PNG eXIf
 * chunk, a JPEG Exif segment), from the first bytes. null for anything but PNG, JPEG, GIF, WebP and BMP, and for a
 * header that gives no size. For a JPEG with orientation 5 to 8 the size is the stored (unrotated) one (3.7).
 */
export function sniffImage(bytes) {
  const b = asBytes(bytes);
  if (!b) return null;
  let found = null;
  if (startsWith(b, PNG_SIGNATURE)) found = sniffPng(b);
  else if (startsWith(b, [0xff, 0xd8, 0xff])) found = sniffJpeg(b);
  else if (startsWith(b, ascii('GIF87a')) || startsWith(b, ascii('GIF89a'))) found = sniffGif(b);
  else if (startsWith(b, ascii('RIFF')) && startsWith(b, ascii('WEBP'), 8)) found = sniffWebp(b);
  else if (startsWith(b, ascii('BM'))) found = sniffBmp(b);
  if (!found || !(found.width > 0) || !(found.height > 0)) return null;
  return found;
}

/* ------------------------------------------------------------------ the plan, the pixels, the candidates */

const positiveInt = (value) => (typeof value === 'number' && Number.isFinite(value) && value >= 1 ? Math.round(value) : null);

/**
 * 5.4 step 3. naturalWidth and naturalHeight come from the decoded <img> only (it has applied the EXIF orientation).
 * displayHeight defaults to max(1, round(displayWidth * naturalHeight / naturalWidth)); displayWidth null means the
 * picture's own size. The pixel size is the display size times `scale`, made smaller in proportion where that would
 * enlarge the picture in either direction: never larger than the picture. tooLarge: above maxOutputPixels or
 * maxOutputSidePx, or a display side above maxOutputSidePx.
 */
export function planImage(input, limits) {
  const naturalWidth = positiveInt(input && input.naturalWidth);
  const naturalHeight = positiveInt(input && input.naturalHeight);
  if (naturalWidth === null || naturalHeight === null) throw new RangeError('planImage: the picture has no size');
  const displayWidth = positiveInt(input.displayWidth) ?? naturalWidth;
  const displayHeight = positiveInt(input.displayHeight) ?? Math.max(1, Math.round((displayWidth * naturalHeight) / naturalWidth));
  const scale = input.scale === 2 ? 2 : 1;
  const factor = Math.min(1, naturalWidth / (displayWidth * scale), naturalHeight / (displayHeight * scale));
  const pixelWidth = Math.min(naturalWidth, Math.max(1, Math.round(displayWidth * scale * factor)));
  const pixelHeight = Math.min(naturalHeight, Math.max(1, Math.round(displayHeight * scale * factor)));
  // A display side above maxOutputSidePx is refused too: the signature could not keep that height (a very tall picture).
  const tooLarge = pixelWidth * pixelHeight > limits.maxOutputPixels || pixelWidth > limits.maxOutputSidePx || pixelHeight > limits.maxOutputSidePx || displayWidth > limits.maxOutputSidePx || displayHeight > limits.maxOutputSidePx;
  return { displayWidth, displayHeight, pixelWidth, pixelHeight, resized: pixelWidth !== naturalWidth || pixelHeight !== naturalHeight, tooLarge };
}

/**
 * 5.4 step 5. `rgba`: 4 bytes a pixel. hasAlpha: any alpha under 255. distinctColours: counting stops at limit + 1, so
 * "flat" is distinctColours <= limit.
 */
export function analysePixels(rgba, limit) {
  const b = asBytes(rgba);
  if (!b) throw new TypeError('analysePixels: rgba must be bytes');
  const pixels = Math.floor(b.length / 4);
  const words = b.byteOffset % 4 === 0 ? new Uint32Array(b.buffer, b.byteOffset, pixels) : null;
  const seen = new Set();
  let counting = true;
  let hasAlpha = false;
  for (let p = 0; p < pixels; p += 1) {
    if (!hasAlpha && b[p * 4 + 3] < 255) hasAlpha = true;
    if (counting) {
      const i = p * 4;
      seen.add(words ? words[p] : ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0);
      if (seen.size > limit) counting = false;
    }
    if (!counting && hasAlpha) break;
  }
  return { hasAlpha, distinctColours: seen.size };
}

/**
 * 5.4 step 6: the files to try, by what the picture is.
 * - flat (at most flatColourLimit colours): PNG at pngColours; PNG with all colours too when it has at most 256;
 *   PNG at pngFewColours when fewColours is asked. Never a JPEG.
 * - photo-like without alpha: JPEG.
 * - photo-like with alpha: PNG with all colours; a JPEG on white only when flatten is asked.
 * - keepMime (the file goes back under its old name): only the original's type; PNG as above (a photo-like PNG with
 *   all colours), JPEG for a JPEG, and [] for GIF, BMP and WebP, which are not written again.
 * With flatten asked and a picture with alpha, every PNG is drawn on white too (the white box of 3.8 item 6 and
 * W-B44, also for a flat logo): no candidate keeps see-through pixels.
 */
export function chooseCandidates(facts, options, limits) {
  const flat = facts.distinctColours <= limits.flatColourLimit;
  const opts = options || {};
  const white = Boolean(opts.flatten && facts.hasAlpha);
  const pngFlat = () => {
    const list = [{ type: 'png', colours: limits.pngColours, flatten: white }];
    if (facts.distinctColours <= 256) list.push({ type: 'png', colours: 0, flatten: white });
    if (opts.fewColours) list.push({ type: 'png', colours: limits.pngFewColours, flatten: white });
    return list;
  };
  if (opts.keepMime) {
    if (facts.originalMime === PNG) return flat ? pngFlat() : [{ type: 'png', colours: 0, flatten: white }];
    if (facts.originalMime === JPEG) return [{ type: 'jpeg', colours: 0, flatten: Boolean(facts.hasAlpha) }];
    return [];
  }
  if (flat) return pngFlat();
  if (!facts.hasAlpha) return [{ type: 'jpeg', colours: 0, flatten: false }];
  const list = [{ type: 'png', colours: 0, flatten: white }];
  if (opts.flatten) list.push({ type: 'jpeg', colours: 0, flatten: true });
  return list;
}

/**
 * 5.4 step 8: whether the original file may be kept (after its metadata is removed) instead of a new one: a JPEG whose
 * orientation is absent or 1, or a PNG without an eXIf chunk. A rotated JPEG or a PNG with eXIf is always written again,
 * so a kept file never shows rotated in a mail app that ignores the flag.
 */
export function mayKeepOriginal(sniffed) {
  if (!sniffed) return false;
  if (sniffed.mime === JPEG) return (sniffed.orientation ?? 1) === 1;
  if (sniffed.mime === PNG) return !sniffed.hasExif;
  return false;
}

/* ------------------------------------------------------------------ metadata */

/**
 * The JPEG without its metadata segments: APP1 (EXIF, which holds the camera, the time and often the GPS position, and
 * XMP), APP2 other than the ICC colour profile, APP3 to APP13 and APP15 (maker and IPTC data), comments, and anything
 * after EOI. Kept byte for byte: everything a decoder reads (tables, frame, scans), APP0 (JFIF), APP14 (Adobe colour
 * transform) and, with keepProfile, the ICC profile. null when the file is not a JPEG whose segments can be followed.
 */
export function stripJpegMetadata(bytes, options) {
  const b = asBytes(bytes);
  if (!b || !startsWith(b, [0xff, 0xd8])) return null;
  const keepProfile = Boolean(options && options.keepProfile);
  const segments = jpegSegments(b);
  if (segments.some(({ marker }) => marker === -1)) return null;
  const drop = ({ start, marker }) => {
    if (marker === 0xfe) return true;
    if (marker < 0xe1 || marker > 0xef || marker === 0xee) return false;
    if (marker === 0xe2 && startsWith(b, ICC_ID, start + 4)) return !keepProfile;
    return true;
  };
  const kept = segments.filter((segment) => !drop(segment));
  const out = new Uint8Array(kept.reduce((sum, { start, end }) => sum + end - start, 0));
  let at = 0;
  for (const { start, end } of kept) {
    out.set(b.subarray(start, end), at);
    at += end - start;
  }
  return out;
}

const PNG_METADATA = new Set(['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME']);

/** The PNG without its tEXt, zTXt, iTXt, eXIf and tIME chunks (and nothing after IEND); null when it is not a whole PNG. */
export function stripPngMetadata(bytes) {
  const b = asBytes(bytes);
  if (!b || !startsWith(b, PNG_SIGNATURE)) return null;
  const chunks = pngChunks(b);
  if (!chunks || chunks.length === 0 || chunks[0].type !== 'IHDR' || chunks[chunks.length - 1].type !== 'IEND') return null;
  const kept = chunks.filter((chunk) => !PNG_METADATA.has(chunk.type));
  const out = new Uint8Array(PNG_SIGNATURE.length + kept.reduce((sum, { start, end }) => sum + end - start, 0));
  out.set(PNG_SIGNATURE, 0);
  let at = PNG_SIGNATURE.length;
  for (const { start, end } of kept) {
    out.set(b.subarray(start, end), at);
    at += end - start;
  }
  return out;
}

/* ------------------------------------------------------------------ data: URIs */

const DATA_URI = /^data:([a-z]+\/[a-z0-9.+-]+)?((?:;[a-z0-9-]+(?:=[^;,]*)?)*);base64,([a-z0-9+/]*={0,2})$/i;

/**
 * The type and the bytes of a base64 data: URI; white space anywhere is ignored, and so is the case of the prefix.
 * image/jpg is read as image/jpeg. null for anything else (no base64, characters outside base64, a bad length).
 */
export function dataUriToBytes(uri) {
  const text = String(uri == null ? '' : uri).replace(/[\t\n\f\r ]+/g, '');
  const found = DATA_URI.exec(text);
  if (!found) return null;
  const payload = found[3];
  if (payload.length % 4 === 1) return null;
  let binary;
  try {
    binary = atob(payload);
  } catch {
    return null;
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  const mime = (found[1] || 'text/plain').toLowerCase();
  return { mime: mime === 'image/jpg' ? JPEG : mime, bytes };
}

/** A data: URI of the bytes, in one line: data:{mime};base64,... */
export function bytesToDataUri(bytes, mime) {
  const b = asBytes(bytes);
  if (!b) throw new TypeError('bytesToDataUri: bytes expected');
  const parts = [];
  for (let i = 0; i < b.length; i += 0x6000) parts.push(String.fromCharCode.apply(null, b.subarray(i, i + 0x6000)));
  return `data:${mime};base64,${btoa(parts.join(''))}`;
}

/* ------------------------------------------------------------------ the browser part */

let pngEngine = null;
/** The PNG bundle (cached); a failed load is tried again on the next call. */
function loadPngEngine() {
  pngEngine ??= import(PNG_ENGINE_URL).catch((error) => {
    pngEngine = null;
    throw error;
  });
  return pngEngine;
}

/** 5.4 step 2: an <img> on a blob: URL, decoded; decode() first, then load/error once. The caller revokes `url`. */
async function decodeImage(bytes, mime) {
  const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
  const img = document.createElement('img');
  const loaded = new Promise((resolve, reject) => {
    img.addEventListener('load', () => resolve(), { once: true });
    img.addEventListener('error', () => reject(coded('decode-failed')), { once: true });
  });
  loaded.catch(() => {}); // awaited only when decode() fails
  img.src = url;
  try {
    try {
      await img.decode();
    } catch {
      if (!(img.complete && img.naturalWidth > 0)) await loaded;
    }
  } catch {
    URL.revokeObjectURL(url);
    throw coded('decode-failed');
  }
  if (!(img.naturalWidth > 0 && img.naturalHeight > 0)) {
    URL.revokeObjectURL(url);
    throw coded('decode-failed');
  }
  return { img, url };
}

function canvasOf(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function context2d(canvas) {
  const context = canvas.getContext('2d');
  if (!context) throw coded('encode-failed');
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  return context;
}

/** A canvas's memory is given back when its size is 0 (Safari keeps it otherwise). */
function release(canvas) {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}

/**
 * 5.4 step 4: the picture drawn at width x height. While the source is more than twice the target it is first drawn at
 * half size (quality on large reductions, and every canvas stays under the iPhone's canvas area limit).
 */
function drawScaled(img, width, height) {
  let source = img;
  let sourceWidth = img.naturalWidth;
  let sourceHeight = img.naturalHeight;
  let temporary = null;
  while (sourceWidth > width * 2 && sourceHeight > height * 2) {
    const halfWidth = Math.ceil(sourceWidth / 2);
    const halfHeight = Math.ceil(sourceHeight / 2);
    const half = canvasOf(halfWidth, halfHeight);
    context2d(half).drawImage(source, 0, 0, halfWidth, halfHeight);
    release(temporary);
    temporary = half;
    source = half;
    sourceWidth = halfWidth;
    sourceHeight = halfHeight;
  }
  const canvas = canvasOf(width, height);
  context2d(canvas).drawImage(source, 0, 0, width, height);
  release(temporary);
  return canvas;
}

/** The canvas drawn on white (for a JPEG of a picture with see-through parts). */
function onWhite(canvas) {
  const white = canvasOf(canvas.width, canvas.height);
  const context = context2d(white);
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, white.width, white.height);
  context.drawImage(canvas, 0, 0);
  return white;
}

const toBlob = (canvas, type, quality) =>
  new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), type, quality);
    } catch {
      resolve(null);
    }
  });

async function encodeJpeg(canvas, flatten, limits) {
  const source = flatten ? onWhite(canvas) : canvas;
  try {
    const blob = await toBlob(source, JPEG, limits.jpegQuality);
    if (!blob || blob.type !== JPEG) return null;
    // Chromium's canvas adds a colour profile to every JPEG (474 bytes, measured): it goes with the other metadata.
    return stripJpegMetadata(new Uint8Array(await blob.arrayBuffer()), { keepProfile: false });
  } finally {
    if (source !== canvas) release(source);
  }
}

async function encodePngCandidate(canvas, colours, flatten) {
  let engine;
  try {
    engine = await loadPngEngine();
  } catch {
    return null;
  }
  const source = flatten ? onWhite(canvas) : canvas;
  try {
    const rgba = context2d(source).getImageData(0, 0, source.width, source.height).data;
    // A copy for each call: the encoder must not see pixels another call changed.
    return new Uint8Array(engine.encodePng(rgba.slice().buffer, source.width, source.height, colours));
  } catch {
    return null;
  } finally {
    if (source !== canvas) release(source);
  }
}

/** The result of 5.4 step 9 for the original file, unchanged (an animation, a type that is not written again). */
function original(input, sniffed, options, notes) {
  const displayWidth = positiveInt(options.displayWidth) ?? sniffed.width;
  const displayHeight = positiveInt(options.displayHeight) ?? Math.max(1, Math.round((displayWidth * sniffed.height) / sniffed.width));
  return { bytes: input, mime: sniffed.mime, pixelWidth: sniffed.width, pixelHeight: sniffed.height, displayWidth, displayHeight, originalBytes: input.length, kept: 'original', notes };
}

/**
 * 5.4: the smaller copy of a picture, in this browser. Refusals reject with an Error whose .code is 'not-image',
 * 'too-large' (more than maxImageFileBytes), 'too-many-pixels' (more than maxImagePixels by the header),
 * 'output-too-large' (the plan exceeds maxOutputPixels or maxOutputSidePx), 'decode-failed' or 'encode-failed'.
 * Resolves with { bytes, mime, pixelWidth, pixelHeight, displayWidth, displayHeight, originalBytes, kept, notes }.
 */
export async function optimiseImage(bytes, options, limits) {
  const opts = options || {};
  const input = asBytes(bytes);
  if (!input) throw coded('not-image');
  if (input.length > limits.maxImageFileBytes) throw coded('too-large');
  const sniffed = sniffImage(input);
  if (!sniffed) throw coded('not-image');
  if (sniffed.width * sniffed.height > limits.maxImagePixels) throw coded('too-many-pixels');
  // An animation is never frozen silently (step 7); a GIF, BMP or WebP that keeps its name keeps its type (step 6).
  if (sniffed.frames > 1 && !opts.firstFrameOnly) return original(input, sniffed, opts, ['animated-kept']);
  if (opts.keepMime && sniffed.mime !== PNG && sniffed.mime !== JPEG) return original(input, sniffed, opts, ['type-kept']);

  const { img, url } = await decodeImage(input, sniffed.mime);
  let canvas = null;
  try {
    const plan = planImage({ naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight, displayWidth: opts.displayWidth, displayHeight: opts.displayHeight, scale: opts.scale }, limits);
    if (plan.tooLarge) throw coded('output-too-large');
    canvas = drawScaled(img, plan.pixelWidth, plan.pixelHeight);
    const facts = analysePixels(context2d(canvas).getImageData(0, 0, plan.pixelWidth, plan.pixelHeight).data, limits.flatColourLimit);
    const flat = facts.distinctColours <= limits.flatColourLimit;
    const candidates = chooseCandidates({ hasAlpha: facts.hasAlpha, distinctColours: facts.distinctColours, originalMime: sniffed.mime }, { fewColours: Boolean(opts.fewColours), flatten: Boolean(opts.flatten), keepMime: Boolean(opts.keepMime) }, limits);
    let best = null;
    for (const candidate of candidates) {
      const encoded = candidate.type === 'jpeg' ? await encodeJpeg(canvas, candidate.flatten, limits) : await encodePngCandidate(canvas, candidate.colours, candidate.flatten);
      if (encoded && encoded.length > 0 && (!best || encoded.length < best.bytes.length)) best = { ...candidate, bytes: encoded };
    }
    if (!best) throw coded('encode-failed');

    const notes = [];
    if (sniffed.frames > 1) notes.push('first-frame-only');
    // Step 8: the original, without its metadata, when it is already small enough and smaller than every candidate.
    // Not when the picture was put on white: the original still has its see-through pixels.
    if (!best.flatten && !plan.resized && sniffed.frames === 1 && mayKeepOriginal(sniffed)) {
      const stripped = sniffed.mime === JPEG ? stripJpegMetadata(input, { keepProfile: true }) : stripPngMetadata(input);
      if (stripped && stripped.length < best.bytes.length) {
        notes.push('kept-original');
        if (stripped.length < input.length) notes.push('metadata-removed');
        return { bytes: stripped, mime: sniffed.mime, pixelWidth: plan.pixelWidth, pixelHeight: plan.pixelHeight, displayWidth: plan.displayWidth, displayHeight: plan.displayHeight, originalBytes: input.length, kept: 'original', notes };
      }
    }
    if (plan.resized) notes.push('resized');
    const mime = best.type === 'jpeg' ? JPEG : PNG;
    if (mime === JPEG && sniffed.mime !== JPEG) notes.push('to-jpeg');
    if (best.type === 'png' && best.colours === limits.pngColours) notes.push('colours-256');
    if (best.type === 'png' && best.colours === limits.pngFewColours) notes.push('colours-64');
    if (best.flatten) notes.push('flattened');
    if (!flat && facts.hasAlpha && !best.flatten) notes.push('alpha-photo');
    if (sniffed.hasExif) notes.push('metadata-removed');
    return { bytes: best.bytes, mime, pixelWidth: plan.pixelWidth, pixelHeight: plan.pixelHeight, displayWidth: plan.displayWidth, displayHeight: plan.displayHeight, originalBytes: input.length, kept: 'new', notes };
  } finally {
    release(canvas);
    URL.revokeObjectURL(url);
  }
}
