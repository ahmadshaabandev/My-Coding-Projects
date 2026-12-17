/**
 * Builds the pictures of the email signature tool (spec-round2.md 1.1 to 1.8, work order ICONS) from the vendored
 * drawings in scripts/signature-icons/ (sources, versions and licences: scripts/signature-icons/SOURCES.md). No browser
 * and no new dependency: the repository's @resvg/resvg-wasm rasterises in Node, node:zlib compresses.
 *
 * Glyphs (contact icons, our link icon, network logos): each one at 2x of each of its CSS sizes becomes a palette image
 * whose entries are 16 levels of coverage (two-tone logos: times 4 levels of white). The fixed chunks of that PNG are
 * written to src/signature/icon-data.ts as a recipe; the icon route (src/signature/icon-png.ts) adds the palette in the
 * requested colour. A recipe that is committed is kept as long as the glyph still rasterises to the same palette
 * indices: the bytes a sent email points at never change. If a drawing or the rasteriser changes what a committed
 * recipe holds, the run stops: a redraw belongs in a new set ("s4"), not in "s3".
 *
 * Set "s2" (spec-round4.md 1.5) replaced "s1" before production: icon-data.ts names its set (ICON_DATA_SET), and the
 * recipes of another set are not kept, so the first run of a new set writes every recipe. What s2 draws differently:
 * the rim of a two-tone logo is the logo's own outline in its own colour (no white share from the plate), LinkedIn is
 * its [in] square, our link icon's viewBox is fitted to its chain, and logos exist at 16 to 40 px only. Set "s3"
 * (spec-round4.md 1.5, polish 3) replaced "s2" before either was served: where the white mark of a two-tone logo meets
 * the rim (Facebook's stem, Pinterest's "P"), s2 cut it one device pixel short of the disc's edge with a nub of white in
 * the middle, visible on dark backgrounds; s3 follows the disc's arc there. Everything else is drawn as in s2.
 *
 * LinkedIn's logo (spec-round3.md 1.1, spec-round4.md 1.1) is not an SVG: its three glyphs come from LinkedIn's own PNG
 * files in scripts/signature-icons/linkedin/ (sha256 checked, decoded with node:zlib, one colour checked). Only the
 * file's largest connected part is kept, the [in] square (the registered-trademark sign is cropped off at the owner's
 * decision of 2026-12-17); its box is placed in a square canvas, scaled with an exact-area box filter in integers to
 * 2x of each size (one factor on both axes), then quantised to the same 16 coverage levels as every glyph.
 *
 * Flags (--flags): the 4:3 flags of flag-icons at 32 x 24 and 40 x 30 (shown at 16 x 12 and 20 x 15), with a baked
 * hairline of one device pixel (black at 18 % opacity, on opaque edge pixels only) so that white flags show on white
 * paper; the smaller of a truecolour or an exact palette PNG, zlib level 9. A flag file that exists is never changed:
 * the run stops if it would be.
 *
 * Usage (from linktocard/):
 *   npx tsx scripts/build-signature-icons.ts                     glyph recipes, icon-data.ts and the page module
 *   npx tsx scripts/build-signature-icons.ts --flags <dir>       also the missing flag files from flag-icons' flags/4x3
 *   npx tsx scripts/build-signature-icons.ts --country-json <f>  rewrite flags.json from flag-icons' country.json
 *   npx tsx scripts/build-signature-icons.ts --calling-codes <f> rewrite calling-codes.json from libphonenumber-js's
 *                                                                metadata.min.json
 *   npx tsx scripts/build-signature-icons.ts --check             write nothing; exit 1 when anything committed differs
 *                                                                from what the inputs give (compressed bytes are never
 *                                                                compared, so a newer zlib cannot fail it)
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';
import { Resvg, initWasm } from '@resvg/resvg-wasm';
import { SIGNATURE } from '../src/config';
import { crc32 } from '../src/render/png-writer';
import { FLAG_SET, ICON_SET, SIGNATURE_GLYPHS, glyphById, glyphClearRatio, glyphMinPx, glyphSizes, type SignatureGlyph } from '../src/signature/icon-catalog';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const INPUTS = join(ROOT, 'scripts/signature-icons');
export const ICON_DATA_FILE = join(ROOT, 'src/signature/icon-data.ts');
export const PAGE_MODULE_FILE = join(ROOT, 'site/public/assets/js/signature-icon-data.js');
export const FLAG_DIR = join(ROOT, `site/public/assets/signature-flags/${FLAG_SET}`);
export const FLAGS_JSON = join(INPUTS, 'flags.json');
export const CALLING_CODES_JSON = join(INPUTS, 'calling-codes.json');

/** Coverage levels of a glyph (entry 0 is transparent), and white levels of a two-tone glyph. */
const ALPHA_LEVELS = 16;
const WHITE_LEVELS = 4;
/** The flags' hairline: black at this opacity over each opaque edge pixel. */
const HAIRLINE_OPACITY = 0.18;

// ------------------------------------------------------------------ rasterising

let wasm: Promise<void> | null = null;
function resvgReady(): Promise<void> {
  wasm ??= initWasm(readFileSync(join(ROOT, 'node_modules/@resvg/resvg-wasm/index_bg.wasm'))).catch((error: unknown) => {
    // Another module of the same process may have started it first.
    if (!(error instanceof Error && /already initiali[sz]ed/i.test(error.message))) throw error;
  });
  return wasm;
}

/** RGBA pixels of an SVG drawn at this width (the height follows its viewBox). */
function rasterSvg(svg: string, width: number): { rgba: Uint8Array; width: number; height: number } {
  const resvg = new Resvg(svg, { fitTo: { mode: 'width', value: width } });
  const image = resvg.render();
  const out = { rgba: new Uint8Array(image.pixels), width: image.width, height: image.height };
  image.free();
  resvg.free();
  return out;
}

const alphaOf = (rgba: Uint8Array): Uint8Array => {
  const alpha = new Uint8Array(rgba.length / 4);
  for (let i = 0; i < alpha.length; i++) alpha[i] = rgba[i * 4 + 3]!;
  return alpha;
};

/** The vendored drawing of a glyph, every colour turned black (only coverage is kept). */
export function glyphSvg(glyph: SignatureGlyph): string {
  const file = glyph.source.file.split('/').pop()!;
  const path = join(INPUTS, glyph.source.set, file);
  return readFileSync(path, 'utf8').replace(/currentColor/g, '#000');
}

/** The plate of a two-tone logo on the 24 grid of Simple Icons. */
const PLATE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="12"/></svg>';

export interface GlyphRaster {
  /** Device pixels: 2x the CSS width and height (every glyph is square since s2). */
  width: number;
  height: number;
  /** Coverage of the whole picture, 0 to 255 per pixel, row by row. */
  alpha: Uint8Array;
  /** Share of white in a covered pixel, 0 to 255 (always 0 for one-colour glyphs). */
  white: Uint8Array;
}

/** A glyph at 2x of a CSS size, before any quantising. */
export async function rasterGlyph(id: string, px: number): Promise<GlyphRaster> {
  const glyph = glyphById(id);
  if (!glyph) throw new Error(`unknown glyph "${id}"`);
  if (!glyphSizes(glyph).includes(px)) throw new Error(`glyph "${id}" has no size ${px}`);
  const size = px * 2;
  if (glyph.art !== null) {
    // A raster source (spec-round4.md 1.1 steps 4 and 5): the [in] square, one scale factor on both axes, 2px x 2px.
    const square = artSquare(glyph);
    const alpha = scaleArt(square.alpha, square.side, square.side, size, size);
    return { width: size, height: size, alpha, white: new Uint8Array(alpha.length) };
  }
  await resvgReady();
  const drawn = rasterSvg(glyphSvg(glyph), size);
  if (drawn.width !== size || drawn.height !== size) throw new Error(`glyph "${id}" is not square: ${drawn.width} x ${drawn.height}`);
  const glyphAlpha = alphaOf(drawn.rgba);
  if (glyph.plate === null) return { width: size, height: size, alpha: glyphAlpha, white: new Uint8Array(glyphAlpha.length) };
  // Two-tone: the disc is coloured, the glyph's cut-out is painted white (its rules ask for a white mark, not a hole).
  const plateAlpha = alphaOf(rasterSvg(PLATE_SVG, size).rgba);
  const { alpha, white } = twoTone(plateAlpha, glyphAlpha, size);
  return { width: size, height: size, alpha, white };
}

/**
 * Coverage and white share of a two-tone logo from the plate's coverage P and the glyph's G (spec-round4.md 1.5 item 1).
 * A pixel is interior when P = 255 at it and at its 8 neighbours (outside the canvas counts as 0): alpha 255, white
 * share (P - G) / P. Any other pixel is the rim: when one of its 4 neighbours is fully covered by the plate (P = 255)
 * with a white share of at least 1/2 and here 2G < P, it is the white mark reaching the rim (Facebook's stem, Pinterest's
 * "P"): alpha P, white share (P - G) / P; otherwise alpha G and no white, the logo's own outline in its own colour. (The
 * plate, a circle, is not exactly each logo's outline, so s1's white share of P - G gave rim pixels a pale ring on dark
 * backgrounds. s2 asked for an interior neighbour: the last row of a white mark had none, so the mark stopped one device
 * pixel short of the disc's edge but for a nub where the row above was interior; s3 asks for a fully covered one.)
 */
export function twoTone(plate: Uint8Array, glyph: Uint8Array, size: number): { alpha: Uint8Array; white: Uint8Array } {
  const P = (x: number, y: number): number => (x < 0 || y < 0 || x >= size || y >= size ? 0 : plate[y * size + x]!);
  const interior = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let all = true;
      for (let dy = -1; dy <= 1 && all; dy++) for (let dx = -1; dx <= 1 && all; dx++) all = P(x + dx, y + dy) === 255;
      interior[y * size + x] = all ? 1 : 0;
    }
  }
  const markAt = (x: number, y: number): boolean => {
    if (x < 0 || y < 0 || x >= size || y >= size) return false;
    const i = y * size + x;
    return plate[i] === 255 && 2 * (plate[i]! - glyph[i]!) >= plate[i]!;
  };
  const alpha = new Uint8Array(size * size);
  const white = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const p = plate[i]!;
      const g = glyph[i]!;
      if (interior[i] === 1) {
        const total = Math.max(p, g);
        alpha[i] = total;
        white[i] = total === 0 ? 0 : Math.round((255 * Math.max(0, p - g)) / total);
      } else if (2 * g < p && (markAt(x + 1, y) || markAt(x - 1, y) || markAt(x, y + 1) || markAt(x, y - 1))) {
        alpha[i] = p;
        white[i] = Math.round((255 * (p - g)) / p);
      } else {
        alpha[i] = g;
        white[i] = 0;
      }
    }
  }
  return { alpha, white };
}

// ------------------------------------------------------------------ raster sources (LinkedIn's files)

/** The pixels of an 8-bit RGBA, non-interlaced PNG, decoded with node:zlib (no package); any other PNG stops the run. */
export function decodeRgbaPng(bytes: Uint8Array): { width: number; height: number; rgba: Uint8Array } {
  if (bytes.length < 8 || !Buffer.from(bytes.subarray(0, 8)).equals(Buffer.from(PNG_SIGNATURE))) throw new Error('not a PNG file');
  const chunks = chunksOf(bytes, 8);
  const head = chunks[0];
  if (!head || head[0] !== 'IHDR' || head[1].length !== 13) throw new Error('a PNG without IHDR first');
  const view = new DataView(head[1].buffer, head[1].byteOffset, 13);
  const width = view.getUint32(0);
  const height = view.getUint32(4);
  const [depth, colourType, compression, filter, interlace] = head[1].subarray(8, 13);
  if (depth !== 8 || colourType !== 6 || compression !== 0 || filter !== 0 || interlace !== 0) {
    throw new Error(`a PNG that is not 8-bit RGBA without interlacing (depth ${depth}, colour type ${colourType}, interlace ${interlace})`);
  }
  const data = new Uint8Array(inflateSync(concat(chunks.filter(([type]) => type === 'IDAT').map(([, part]) => part))));
  const bpp = 4;
  const stride = width * bpp;
  if (data.length !== height * (stride + 1)) throw new Error(`a PNG whose image data has ${data.length} bytes, not ${height * (stride + 1)}`);
  const rgba = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const type = data[y * (stride + 1)]!;
    const line = y * (stride + 1) + 1;
    const out = y * stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? rgba[out + i - bpp]! : 0;
      const b = y > 0 ? rgba[out - stride + i]! : 0;
      const c = i >= bpp && y > 0 ? rgba[out - stride + i - bpp]! : 0;
      let predictor: number;
      if (type === 0) predictor = 0;
      else if (type === 1) predictor = a;
      else if (type === 2) predictor = b;
      else if (type === 3) predictor = (a + b) >> 1;
      else if (type === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        predictor = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      } else throw new Error(`a PNG row with filter type ${type}`);
      rgba[out + i] = (data[line + i]! + predictor) & 255;
    }
  }
  return { width, height, rgba };
}

/** A raster source cut to its largest connected part, in a square canvas (spec-round4.md 1.1). */
export interface ArtSquare {
  /** The canvas side S = max(w, h) of the part's box. */
  side: number;
  /** S x S coverage: the part's own pixels at offset (floor((S - w) / 2), floor((S - h) / 2)), every other pixel 0. */
  alpha: Uint8Array;
  /** The 8-connected parts of the file's pixels with alpha > 0, and the largest one's box in the file. */
  parts: number;
  box: { x: number; y: number; w: number; h: number };
  /** Pixels with alpha > 0 outside the largest part (set to 0: the registered-trademark sign). */
  dropped: number;
}

const artCache = new Map<string, ArtSquare>();

/**
 * The [in] square of a glyph's raster source, decoded once per process (spec-round4.md 1.1 recipe steps 1 to 3, after
 * spec-round3.md 1.1 steps 1 to 3). The run stops unless the file's sha256 and size are the catalogue's and every visible
 * pixel has the glyph's one colour. The file's alpha is labelled in 8-connected parts of alpha > 0; the largest part is
 * kept and every other pixel set to 0 (nothing is recoloured); its bounding box must equal the catalogue's `art.crop`
 * and the canvas side `art.side`, otherwise the run stops. The box is copied into an S x S canvas of zeros.
 */
export function artSquare(glyph: SignatureGlyph): ArtSquare {
  const art = glyph.art;
  if (art === null) throw new Error(`glyph "${glyph.id}" has no raster source`);
  const path = join(INPUTS, glyph.source.set, glyph.source.file.split('/').pop()!);
  const known = artCache.get(path);
  if (known) return known;
  const bytes = new Uint8Array(readFileSync(path));
  const hash = createHash('sha256').update(bytes).digest('hex');
  if (hash !== art.sha256) throw new Error(`${path}: sha256 ${hash}, not the catalogue's ${art.sha256}`);
  const image = decodeRgbaPng(bytes);
  const W = image.width;
  const H = image.height;
  if (W !== art.width || H !== art.height) throw new Error(`${path}: ${W} x ${H}, not ${art.width} x ${art.height}`);
  const rgb = [0, 2, 4].map((at) => parseInt(glyph.brand!.slice(at, at + 2), 16));
  const alpha = new Uint8Array(W * H);
  for (let i = 0; i < alpha.length; i++) {
    alpha[i] = image.rgba[i * 4 + 3]!;
    if (alpha[i] === 0) continue;
    if (image.rgba[i * 4] !== rgb[0] || image.rgba[i * 4 + 1] !== rgb[1] || image.rgba[i * 4 + 2] !== rgb[2]) {
      throw new Error(`${path}: pixel ${i % W}, ${Math.floor(i / W)} is not #${glyph.brand}`);
    }
  }
  // The 8-connected parts of alpha > 0 (label -1: not visited), with their size and box.
  const label = new Int32Array(W * H).fill(-1);
  const stack = new Int32Array(W * H);
  const parts: Array<{ count: number; x0: number; y0: number; x1: number; y1: number }> = [];
  for (let start = 0; start < alpha.length; start++) {
    if (alpha[start] === 0 || label[start] !== -1) continue;
    const part = { count: 0, x0: W, y0: H, x1: -1, y1: -1 };
    const id = parts.length;
    let top = 0;
    stack[top++] = start;
    label[start] = id;
    while (top > 0) {
      const at = stack[--top]!;
      const x = at % W;
      const y = (at - x) / W;
      part.count += 1;
      part.x0 = Math.min(part.x0, x);
      part.x1 = Math.max(part.x1, x);
      part.y0 = Math.min(part.y0, y);
      part.y1 = Math.max(part.y1, y);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const next = ny * W + nx;
          if (alpha[next] !== 0 && label[next] === -1) {
            label[next] = id;
            stack[top++] = next;
          }
        }
      }
    }
    parts.push(part);
  }
  if (parts.length === 0) throw new Error(`${path}: no visible pixel`);
  let best = 0;
  for (let id = 1; id < parts.length; id++) if (parts[id]!.count > parts[best]!.count) best = id;
  const kept = parts[best]!;
  const box = { x: kept.x0, y: kept.y0, w: kept.x1 - kept.x0 + 1, h: kept.y1 - kept.y0 + 1 };
  const crop = art.crop;
  if (box.x !== crop.x || box.y !== crop.y || box.w !== crop.w || box.h !== crop.h) {
    throw new Error(`${path}: the largest part's box is x ${box.x}, y ${box.y}, ${box.w} x ${box.h}, not the catalogue's crop x ${crop.x}, y ${crop.y}, ${crop.w} x ${crop.h}`);
  }
  const side = Math.max(box.w, box.h);
  if (side !== art.side) throw new Error(`${path}: the square side is ${side}, not the catalogue's ${art.side}`);
  const ox = Math.floor((side - box.w) / 2);
  const oy = Math.floor((side - box.h) / 2);
  const square = new Uint8Array(side * side);
  let dropped = 0;
  for (let i = 0; i < alpha.length; i++) {
    if (alpha[i] === 0) continue;
    if (label[i] !== best) {
      dropped += 1;
      continue;
    }
    const x = i % W;
    const y = (i - x) / W;
    square[(y - box.y + oy) * side + (x - box.x + ox)] = alpha[i]!;
  }
  const out: ArtSquare = { side, alpha: square, parts: parts.length, box, dropped };
  artCache.set(path, out);
  return out;
}

/**
 * An exact-area box filter in integers (spec-round3.md 1.1 step 5; since s2 always square, spec-round4.md 1.1 step 4):
 * the source (W x H coverage) scaled by Hd / H on both axes into the left of an outWidth x Hd canvas (for the [in]
 * square W = H and outWidth = Hd). In units of 1 / Hd of a source pixel, source column x spans
 * [x * Hd, (x + 1) * Hd) and target column i spans [i * H, (i + 1) * H), so every overlap is an integer (rows the same);
 * a target pixel is the overlap-weighted sum divided by its area H * H, rounded. Columns past the artwork stay 0.
 */
export function scaleArt(alpha: Uint8Array, W: number, H: number, outWidth: number, Hd: number): Uint8Array {
  if (Hd > H) throw new Error('the box filter only scales down');
  const rows = new Float64Array(H * outWidth);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const a = alpha[y * W + x]!;
      if (a === 0) continue;
      const start = x * Hd;
      const end = start + Hd;
      for (let i = Math.floor(start / H); i < outWidth && i * H < end; i++) {
        const at = y * outWidth + i;
        rows[at] = rows[at]! + a * (Math.min(end, (i + 1) * H) - Math.max(start, i * H));
      }
    }
  }
  const out = new Uint8Array(outWidth * Hd);
  const area = H * H;
  for (let j = 0; j < Hd; j++) {
    const top = j * H;
    const bottom = top + H;
    for (let i = 0; i < outWidth; i++) {
      let total = 0;
      for (let y = Math.floor(top / Hd); y < H && y * Hd < bottom; y++) {
        total += rows[y * outWidth + i]! * (Math.min(bottom, (y + 1) * Hd) - Math.max(top, y * Hd));
      }
      out[j * outWidth + i] = Math.round(total / area);
    }
  }
  return out;
}

// ------------------------------------------------------------------ palette images

interface Indexed {
  width: number;
  height: number;
  depth: 4 | 8;
  /** Per palette entry: its alpha (tRNS) and its white share (0 to 255). */
  alpha: number[];
  white: number[];
  /** The image data before compression: per row a filter byte (0) and the packed palette indices. */
  rows: Uint8Array;
}

function indexGlyph(raster: GlyphRaster, twoTone: boolean): Indexed {
  const keys = new Map<number, number>([[0, 0]]);
  const alpha = [0];
  const white = [0];
  const indices = new Uint8Array(raster.alpha.length);
  for (let i = 0; i < indices.length; i++) {
    const a = Math.round((raster.alpha[i]! / 255) * (ALPHA_LEVELS - 1));
    if (a === 0) continue;
    const w = twoTone ? Math.round((raster.white[i]! / 255) * (WHITE_LEVELS - 1)) : 0;
    const key = a * WHITE_LEVELS + w;
    let entry = keys.get(key);
    if (entry === undefined) {
      entry = alpha.length;
      keys.set(key, entry);
      alpha.push(Math.round((a * 255) / (ALPHA_LEVELS - 1)));
      white.push(Math.round((w * 255) / (WHITE_LEVELS - 1)));
    }
    indices[i] = entry;
  }
  if (alpha.length > 256) throw new Error('more than 256 palette entries');
  const depth = alpha.length <= 16 ? 4 : 8;
  const perByte = 8 / depth;
  const stride = Math.ceil(raster.width / perByte);
  const rows = new Uint8Array(raster.height * (stride + 1));
  for (let y = 0; y < raster.height; y++) {
    for (let x = 0; x < raster.width; x++) {
      const at = y * (stride + 1) + 1 + Math.floor(x / perByte);
      rows[at] = rows[at]! | (indices[y * raster.width + x]! << (8 - depth * ((x % perByte) + 1)));
    }
  }
  return { width: raster.width, height: raster.height, depth, alpha, white, rows };
}

/** The palette index rows of a glyph at a CSS size, before compression (what a recipe's IDAT inflates to). */
export async function glyphIndices(id: string, px: number): Promise<Uint8Array> {
  return (await indexedGlyph(id, px)).rows;
}

async function indexedGlyph(id: string, px: number): Promise<Indexed> {
  const glyph = glyphById(id);
  if (!glyph) throw new Error(`unknown glyph "${id}"`);
  return indexGlyph(await rasterGlyph(id, px), glyph.plate !== null);
}

const PNG_SIGNATURE = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);

function chunk(type: string, data: Uint8Array): Uint8Array {
  const tag = new TextEncoder().encode(type);
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(tag, 4);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(tag, data));
  return out;
}

const concat = (parts: readonly Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};

function ihdr(width: number, height: number, depth: number, colourType: number): Uint8Array {
  const data = new Uint8Array(13);
  const view = new DataView(data.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  data[8] = depth;
  data[9] = colourType;
  return chunk('IHDR', data);
}

const zlib = (data: Uint8Array): Uint8Array => new Uint8Array(deflateSync(data, { level: 9, memLevel: 9 }));

/** A recipe as icon-data.ts stores it. */
export interface Recipe {
  head: string;
  trns: string;
  tail: string;
  white: readonly number[];
}

const b64 = (bytes: Uint8Array): string => Buffer.from(bytes).toString('base64');
const unb64 = (text: string): Uint8Array => new Uint8Array(Buffer.from(text, 'base64'));

function recipeOf(indexed: Indexed): Recipe {
  return {
    head: b64(concat([PNG_SIGNATURE, ihdr(indexed.width, indexed.height, indexed.depth, 3)])),
    trns: b64(chunk('tRNS', Uint8Array.from(indexed.alpha))),
    tail: b64(concat([chunk('IDAT', zlib(indexed.rows)), chunk('IEND', new Uint8Array(0))])),
    white: indexed.white,
  };
}

/** The chunks of a PNG part: [type, data]. */
function chunksOf(bytes: Uint8Array, from = 0): Array<[string, Uint8Array]> {
  const out: Array<[string, Uint8Array]> = [];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let at = from; at < bytes.length; ) {
    const length = view.getUint32(at);
    out.push([new TextDecoder().decode(bytes.subarray(at + 4, at + 8)), bytes.subarray(at + 8, at + 8 + length)]);
    at += 12 + length;
  }
  return out;
}

/** The image data a committed recipe inflates to. */
export function recipeRows(recipe: Recipe): Uint8Array {
  const idat = chunksOf(unb64(recipe.tail)).filter(([type]) => type === 'IDAT').map(([, data]) => data);
  return new Uint8Array(inflateSync(concat(idat)));
}

/** What differs between a committed recipe and a fresh rasterisation, compressed bytes aside; '' when nothing does. */
function recipeDifference(recipe: Recipe, fresh: Indexed): string {
  const freshRecipe = recipeOf(fresh);
  if (recipe.head !== freshRecipe.head) return 'its IHDR (size or bit depth)';
  if (recipe.trns !== freshRecipe.trns) return 'its coverage levels (tRNS)';
  if (recipe.white.join(',') !== freshRecipe.white.join(',')) return 'its white levels';
  if (!Buffer.from(recipeRows(recipe)).equals(Buffer.from(fresh.rows))) return 'its pixels';
  return '';
}

/** The byte length of a recipe's PNG in any colour. */
export const recipeBytes = (recipe: Recipe): number => unb64(recipe.head).length + 12 + 3 * recipe.white.length + unb64(recipe.trns).length + unb64(recipe.tail).length;

// ------------------------------------------------------------------ flags

/** The best of a truecolour PNG (adaptive filters) and an exact palette PNG of these pixels. */
export function smallestPng(rgba: Uint8Array, width: number, height: number): Uint8Array {
  const opaque = rgba.every((value, index) => index % 4 !== 3 || value === 255);
  const candidates: Uint8Array[] = [];
  // Truecolour, each row with the filter whose output has the smallest sum of absolute values.
  const channels = opaque ? 3 : 4;
  const stride = width * channels;
  const raw = new Uint8Array(height * (stride + 1));
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const row = new Uint8Array(stride);
    for (let x = 0; x < width; x++) for (let c = 0; c < channels; c++) row[x * channels + c] = rgba[(y * width + x) * 4 + c]!;
    let best = new Uint8Array(0);
    let bestSum = Infinity;
    let bestFilter = 0;
    for (let filter = 0; filter < 5; filter++) {
      const out = new Uint8Array(stride);
      for (let i = 0; i < stride; i++) {
        const a = i >= channels ? row[i - channels]! : 0;
        const b = previous[i]!;
        const c = i >= channels ? previous[i - channels]! : 0;
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        const paeth = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        out[i] = (row[i]! - [0, a, b, (a + b) >> 1, paeth][filter]!) & 255;
      }
      const sum = out.reduce((total, value) => total + (value < 128 ? value : 256 - value), 0);
      if (sum < bestSum) {
        bestSum = sum;
        best = out;
        bestFilter = filter;
      }
    }
    raw[y * (stride + 1)] = bestFilter;
    raw.set(best, y * (stride + 1) + 1);
    previous = row;
  }
  candidates.push(concat([PNG_SIGNATURE, ihdr(width, height, 8, opaque ? 2 : 6), chunk('IDAT', zlib(raw)), chunk('IEND', new Uint8Array(0))]));
  // An exact palette, when there are at most 256 colours.
  const colours = new Map<number, number>();
  for (let i = 0; i < width * height && colours.size <= 256; i++) {
    const key = ((rgba[i * 4]! << 24) | (rgba[i * 4 + 1]! << 16) | (rgba[i * 4 + 2]! << 8) | rgba[i * 4 + 3]!) >>> 0;
    if (!colours.has(key)) colours.set(key, colours.size);
  }
  if (colours.size <= 256) {
    const n = colours.size;
    const depth = n <= 2 ? 1 : n <= 4 ? 2 : n <= 16 ? 4 : 8;
    const perByte = 8 / depth;
    const rowBytes = Math.ceil(width / perByte);
    const data = new Uint8Array(height * (rowBytes + 1));
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const key = ((rgba[i * 4]! << 24) | (rgba[i * 4 + 1]! << 16) | (rgba[i * 4 + 2]! << 8) | rgba[i * 4 + 3]!) >>> 0;
        const at = y * (rowBytes + 1) + 1 + Math.floor(x / perByte);
        data[at] = data[at]! | (colours.get(key)! << (8 - depth * ((x % perByte) + 1)));
      }
    }
    const palette = new Uint8Array(n * 3);
    const transparency = new Uint8Array(n);
    for (const [key, index] of colours) {
      palette[index * 3] = key >>> 24;
      palette[index * 3 + 1] = (key >>> 16) & 255;
      palette[index * 3 + 2] = (key >>> 8) & 255;
      transparency[index] = key & 255;
    }
    const parts = [PNG_SIGNATURE, ihdr(width, height, depth, 3), chunk('PLTE', palette)];
    if (!opaque) parts.push(chunk('tRNS', transparency));
    parts.push(chunk('IDAT', zlib(data)), chunk('IEND', new Uint8Array(0)));
    candidates.push(concat(parts));
  }
  // The smaller; on a tie the truecolour one (the first).
  return candidates.reduce((best, candidate) => (candidate.length < best.length ? candidate : best));
}

/** A flag at a device width (4:3), with its hairline, as the PNG we publish. */
export async function flagPng(svg: string, width: number): Promise<Uint8Array> {
  await resvgReady();
  const height = (width * 3) / 4;
  const drawn = rasterSvg(svg, width);
  if (drawn.width !== width || drawn.height !== height) throw new Error(`a flag drew at ${drawn.width} x ${drawn.height}, not ${width} x ${height}`);
  const rgba = drawn.rgba;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x !== 0 && y !== 0 && x !== width - 1 && y !== height - 1) continue;
      const i = (y * width + x) * 4;
      if (rgba[i + 3] !== 255) continue;
      for (let c = 0; c < 3; c++) rgba[i + c] = Math.round(rgba[i + c]! * (1 - HAIRLINE_OPACITY));
    }
  }
  return smallestPng(rgba, width, height);
}

/** Flag file name: {cc}-{CSS width}.png. */
export const flagFile = (cc: string, cssWidth: number): string => `${cc}-${cssWidth}.png`;

// ------------------------------------------------------------------ the two tables

/** flags.json: country code -> English name (flag-icons' country.json: every ISO 3166-1 entry, plus xk, sh-ac, sh-ta). */
export function readFlags(): Record<string, string> {
  return JSON.parse(readFileSync(FLAGS_JSON, 'utf8')) as Record<string, string>;
}

/** calling-codes.json: calling code -> the flags' country codes, main country first. */
export function readCallingCodes(): Record<string, string[]> {
  return JSON.parse(readFileSync(CALLING_CODES_JSON, 'utf8')) as Record<string, string[]>;
}

/** The flags we publish, from flag-icons' country.json: the ISO ones and the three that calling codes need. */
export function flagsFromCountryJson(text: string): Record<string, string> {
  const extra = ['xk', 'sh-ac', 'sh-ta'];
  const entries = (JSON.parse(text) as Array<{ code: string; iso: boolean; name: string }>).filter((entry) => entry.iso || extra.includes(entry.code));
  const missing = extra.filter((code) => !entries.some((entry) => entry.code === code));
  if (missing.length > 0) throw new Error(`country.json has no ${missing.join(', ')}`);
  return Object.fromEntries(entries.map((entry) => [entry.code, entry.name] as const).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

/** libphonenumber-js's country_calling_codes as flag codes: AC, TA and XK to sh-ac, sh-ta and xk; region 001 left out. */
export function callingCodesFromMetadata(text: string, flags: Readonly<Record<string, string>>): Record<string, string[]> {
  const codes = (JSON.parse(text) as { country_calling_codes: Record<string, string[]> }).country_calling_codes;
  const rename: Record<string, string> = { AC: 'sh-ac', TA: 'sh-ta', XK: 'xk' };
  const out: Record<string, string[]> = {};
  for (const code of Object.keys(codes).sort((a, b) => Number(a) - Number(b))) {
    const countries = (codes[code] ?? []).filter((region) => region !== '001').map((region) => rename[region] ?? region.toLowerCase());
    const unknown = countries.filter((cc) => !(cc in flags));
    if (unknown.length > 0) throw new Error(`calling code +${code}: no flag for ${unknown.join(', ')}`);
    if (countries.length > 0) out[code] = countries;
  }
  return out;
}

const flagsJsonText = (flags: Readonly<Record<string, string>>): string =>
  `{\n${Object.entries(flags).map(([cc, name]) => `  ${JSON.stringify(cc)}: ${JSON.stringify(name)}`).join(',\n')}\n}\n`;

const callingCodesJsonText = (codes: Readonly<Record<string, readonly string[]>>): string =>
  `{\n${Object.entries(codes).map(([code, countries]) => `  ${JSON.stringify(code)}: [${countries.map((cc) => JSON.stringify(cc)).join(', ')}]`).join(',\n')}\n}\n`;

// ------------------------------------------------------------------ the two generated modules

export type Recipes = Record<string, Record<number, Recipe>>;

const GENERATED = 'Generated by scripts/build-signature-icons.ts; do not edit.';

export function iconDataText(recipes: Readonly<Recipes>): string {
  const lines: string[] = [];
  lines.push(`// ${GENERATED}`);
  lines.push(`// The recipes of the email signature icons (set "${ICON_SET}", spec-round2.md 1.1 and 3.2, spec-round4.md 1.5): per glyph`);
  lines.push('// and CSS size, the fixed chunks of its palette PNG as base64 (signature + IHDR, tRNS, IDAT + IEND) and the white share');
  lines.push('// of each palette entry. src/signature/icon-png.ts adds the PLTE chunk in the requested colour. What a recipe gives');
  lines.push('// never changes. Every logo size from 16 to 40 (never below a network\'s minimum), and LinkedIn\'s [in] square from');
  lines.push('// LinkedIn\'s own files (spec-round4.md 1.1).');
  lines.push('export interface IconRecipe { head: string; trns: string; tail: string; white: readonly number[] }');
  lines.push('');
  lines.push('/** The icon set these recipes belong to: the generator keeps no recipe of another set. */');
  lines.push(`export const ICON_DATA_SET = ${js(ICON_SET)};`);
  lines.push('');
  lines.push('export const ICON_RECIPES: Readonly<Record<string, Readonly<Record<number, IconRecipe>>>> = {');
  for (const [glyph, sizes] of Object.entries(recipes)) {
    lines.push(`  ${glyph}: {`);
    for (const [px, recipe] of Object.entries(sizes)) {
      lines.push(`    ${px}: {`);
      lines.push(`      head: '${recipe.head}',`);
      lines.push(`      trns: '${recipe.trns}',`);
      lines.push(`      tail: '${recipe.tail}',`);
      lines.push(`      white: [${recipe.white.join(', ')}],`);
      lines.push('    },');
    }
    lines.push('  },');
  }
  lines.push('};');
  lines.push('');
  lines.push('/** The exact byte length of each PNG, the same for every colour. */');
  lines.push('export const ICON_BYTES: Readonly<Record<string, Readonly<Record<number, number>>>> = {');
  for (const [glyph, sizes] of Object.entries(recipes)) {
    lines.push(`  ${glyph}: { ${Object.entries(sizes).map(([px, recipe]) => `${px}: ${recipeBytes(recipe)}`).join(', ')} },`);
  }
  lines.push('};');
  return `${lines.join('\n')}\n`;
}

const js = (text: string): string => `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
const key = (name: string): string => (/^[a-z_$][a-z0-9_$]*$/i.test(name) || /^(0|[1-9][0-9]*)$/.test(name) ? name : js(name));

/** The flags in the picker's order: English names sorted with Intl.Collator('en'). */
export function flagOrder(flags: Readonly<Record<string, string>>): string[] {
  const collator = new Intl.Collator('en');
  return Object.keys(flags).sort((a, b) => collator.compare(flags[a]!, flags[b]!) || (a < b ? -1 : 1));
}

export function pageModuleText(recipes: Readonly<Recipes>, flags: Readonly<Record<string, string>>, callingCodes: Readonly<Record<string, readonly string[]>>, flagBytes: (cc: string, cssWidth: number) => number): string {
  const lines: string[] = [];
  lines.push(`// ${GENERATED}`);
  lines.push('// What the email signature page knows about its pictures (spec-round2.md 3.2, spec-round3.md 3.3, spec-round4.md');
  lines.push('// 3.3): the logo size slider and the LinkedIn switch; each glyph\'s network, colour policy, other versions, light-tile');
  lines.push('// rule, minimum size, clear space, and per CSS size (the sizes the route serves) the bytes of its PNG (the same for');
  lines.push('// every colour; every glyph is square); each flag\'s English name and file sizes, and the calling codes that pick a');
  lines.push('// flag from "+<code>". No picture is in here: a signature points at the files on our domain.');
  lines.push('export const ICON_DATA = Object.freeze({');
  lines.push(`  iconSet: ${js(ICON_SET)},`);
  lines.push(`  flagSet: ${js(FLAG_SET)},`);
  lines.push(
    `  logos: Object.freeze({ minPx: ${SIGNATURE.logoMinPx}, maxPx: ${SIGNATURE.logoMaxPx}, defaultPx: ${SIGNATURE.logoDefaultPx}, clearRatio: ${SIGNATURE.logoClearRatio}, linkedinLogo: ${SIGNATURE.linkedinLogo} }),`,
  );
  lines.push('  glyphs: Object.freeze({');
  const frozen = (table: Readonly<Record<string, string>>): string => {
    const entries = Object.entries(table).map(([name, value]) => `${name}: ${js(value)}`).join(', ');
    return `Object.freeze({${entries === '' ? '' : ` ${entries} `}})`;
  };
  const nullable = (value: string | null): string => (value === null ? 'null' : js(value));
  for (const glyph of SIGNATURE_GLYPHS) {
    const bytes = glyphSizes(glyph).map((px) => `${px}: ${recipeBytes(recipes[glyph.id]![px]!)}`).join(', ');
    lines.push(
      `    ${key(glyph.id)}: Object.freeze({ kind: ${js(glyph.kind)}, network: ${nullable(glyph.network)}, anyColour: ${glyph.anyColour}, brand: ${nullable(glyph.brand)}, variants: ${frozen(glyph.variants)}, versions: ${frozen(glyph.versions)}, tile: ${nullable(glyph.tile)}, minPx: ${glyphMinPx(glyph)}, clearRatio: ${glyphClearRatio(glyph)}, bytes: Object.freeze({ ${bytes} }) }),`,
    );
  }
  lines.push('  }),');
  lines.push('  flags: Object.freeze({');
  for (const cc of flagOrder(flags)) {
    const bytes = SIGNATURE.flagPx.map((width) => `${width}: ${flagBytes(cc, width)}`).join(', ');
    lines.push(`    ${key(cc)}: Object.freeze({ name: ${js(flags[cc]!)}, bytes: Object.freeze({ ${bytes} }) }),`);
  }
  lines.push('  }),');
  lines.push('  callingCodes: Object.freeze({');
  for (const [code, countries] of Object.entries(callingCodes)) lines.push(`    ${key(code)}: Object.freeze([${countries.map(js).join(', ')}]),`);
  lines.push('  }),');
  lines.push('});');
  return `${lines.join('\n')}\n`;
}

// ------------------------------------------------------------------ the run

/** The committed recipes of the current set; none when icon-data.ts holds another set (s1's recipes are not kept). */
async function committedRecipes(): Promise<Recipes> {
  if (!existsSync(ICON_DATA_FILE)) return {};
  const module = (await import(pathToFileURL(ICON_DATA_FILE).href)) as { ICON_RECIPES: Recipes; ICON_DATA_SET?: string };
  return module.ICON_DATA_SET === ICON_SET ? module.ICON_RECIPES : {};
}

/** Recipes for every glyph and size: the committed one where it still matches, a new one where there is none. */
async function buildRecipes(committed: Readonly<Recipes>, problems: string[]): Promise<Recipes> {
  const recipes: Recipes = {};
  for (const glyph of SIGNATURE_GLYPHS) {
    recipes[glyph.id] = {};
    for (const px of glyphSizes(glyph)) {
      const fresh = await indexedGlyph(glyph.id, px);
      const old = committed[glyph.id]?.[px];
      if (old === undefined) {
        recipes[glyph.id]![px] = recipeOf(fresh);
        continue;
      }
      const difference = recipeDifference(old, fresh);
      if (difference !== '') problems.push(`${glyph.id} at ${px} px: ${difference} differs from the committed ${ICON_SET} recipe (a redraw goes to a new set)`);
      recipes[glyph.id]![px] = old;
    }
  }
  for (const [glyph, sizes] of Object.entries(committed)) {
    for (const px of Object.keys(sizes)) {
      if (recipes[glyph]?.[Number(px)] === undefined) problems.push(`${glyph} at ${px} px: a committed recipe the catalogue no longer has (an ${ICON_SET} URL never goes away)`);
    }
  }
  return recipes;
}

function flagBytesOnDisk(cc: string, cssWidth: number): number {
  const path = join(FLAG_DIR, flagFile(cc, cssWidth));
  if (!existsSync(path)) throw new Error(`${path} is missing: run with --flags <flag-icons flags/4x3>`);
  return readFileSync(path).length;
}

/** The flag files a run would write: missing ones; a file whose bytes would change is a problem. */
async function buildFlags(dir: string, flags: Readonly<Record<string, string>>, problems: string[]): Promise<Array<[string, Uint8Array]>> {
  const out: Array<[string, Uint8Array]> = [];
  for (const cc of Object.keys(flags)) {
    const svg = readFileSync(join(dir, `${cc}.svg`), 'utf8');
    for (const cssWidth of SIGNATURE.flagPx) {
      const png = await flagPng(svg, cssWidth * 2);
      const path = join(FLAG_DIR, flagFile(cc, cssWidth));
      if (!existsSync(path)) out.push([path, png]);
      else if (!Buffer.from(readFileSync(path)).equals(Buffer.from(png))) problems.push(`${flagFile(cc, cssWidth)}: exists with other bytes; a ${FLAG_SET} flag never changes`);
    }
  }
  return out;
}

/** Everything --check compares; an empty list when the committed files are what the inputs give. */
export async function check(): Promise<string[]> {
  const problems: string[] = [];
  const committed = await committedRecipes();
  const recipes = await buildRecipes(committed, problems);
  const { ICON_BYTES } = (await import(pathToFileURL(ICON_DATA_FILE).href)) as { ICON_BYTES: Record<string, Record<number, number>> };
  for (const [glyph, sizes] of Object.entries(recipes)) {
    for (const [px, recipe] of Object.entries(sizes)) {
      if (ICON_BYTES[glyph]?.[Number(px)] !== recipeBytes(recipe)) problems.push(`ICON_BYTES.${glyph}[${px}] is not the length of its recipe (${recipeBytes(recipe)})`);
    }
  }
  if (readFileSync(ICON_DATA_FILE, 'utf8') !== iconDataText(recipes)) problems.push('src/signature/icon-data.ts is not what the committed recipes give');
  const flags = readFlags();
  const files = existsSync(FLAG_DIR) ? readdirSync(FLAG_DIR).sort() : [];
  const expected = Object.keys(flags).flatMap((cc) => SIGNATURE.flagPx.map((width) => flagFile(cc, width))).sort();
  if (files.join('\n') !== expected.join('\n')) problems.push(`${FLAG_DIR} does not hold exactly one file per flag and width`);
  try {
    if (readFileSync(PAGE_MODULE_FILE, 'utf8') !== pageModuleText(recipes, flags, readCallingCodes(), flagBytesOnDisk)) problems.push('site/public/assets/js/signature-icon-data.js is not what the recipes, the two tables and the flag files give');
  } catch (error) {
    problems.push((error as Error).message);
  }
  return problems;
}

function option(argv: readonly string[], name: string): string | undefined {
  const at = argv.indexOf(name);
  if (at < 0) return undefined;
  const value = argv[at + 1];
  if (value === undefined || value.startsWith('--')) throw new Error(`${name} needs a path`);
  return value;
}

async function main(argv: readonly string[]): Promise<number> {
  if (argv.includes('--check')) {
    const problems = await check();
    for (const problem of problems) console.error(problem);
    return problems.length === 0 ? 0 : 1;
  }
  const problems: string[] = [];
  const countryJson = option(argv, '--country-json');
  if (countryJson !== undefined) writeFileSync(FLAGS_JSON, flagsJsonText(flagsFromCountryJson(readFileSync(countryJson, 'utf8'))));
  const flags = readFlags();
  const callingCodes = option(argv, '--calling-codes');
  if (callingCodes !== undefined) writeFileSync(CALLING_CODES_JSON, callingCodesJsonText(callingCodesFromMetadata(readFileSync(callingCodes, 'utf8'), flags)));
  const recipes = await buildRecipes(await committedRecipes(), problems);
  const flagDir = option(argv, '--flags');
  const newFlags = flagDir === undefined ? [] : await buildFlags(flagDir, flags, problems);
  if (problems.length > 0) {
    for (const problem of problems) console.error(problem);
    console.error('Nothing was written.');
    return 1;
  }
  mkdirSync(FLAG_DIR, { recursive: true });
  for (const [path, png] of newFlags) writeFileSync(path, png);
  writeFileSync(ICON_DATA_FILE, iconDataText(recipes));
  mkdirSync(dirname(PAGE_MODULE_FILE), { recursive: true });
  writeFileSync(PAGE_MODULE_FILE, pageModuleText(recipes, flags, readCallingCodes(), flagBytesOnDisk));
  const recipeCount = Object.values(recipes).reduce((sum, sizes) => sum + Object.keys(sizes).length, 0);
  console.log(`${SIGNATURE_GLYPHS.length} glyphs, ${recipeCount} recipes, ${Object.keys(flags).length} flags (${newFlags.length} flag files written)`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (error: unknown) => {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 1;
    },
  );
}
