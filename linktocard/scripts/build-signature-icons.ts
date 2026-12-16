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
 * recipe holds, the run stops: a redraw belongs in a new set ("s2"), not in "s1".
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
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';
import { Resvg, initWasm } from '@resvg/resvg-wasm';
import { SIGNATURE } from '../src/config';
import { crc32 } from '../src/render/png-writer';
import { FLAG_SET, ICON_SET, SIGNATURE_GLYPHS, glyphById, glyphSizes, type SignatureGlyph } from '../src/signature/icon-catalog';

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
  /** Device pixels per side (2x the CSS size). */
  size: number;
  /** Coverage of the whole picture, 0 to 255 per pixel. */
  alpha: Uint8Array;
  /** Share of white in a covered pixel, 0 to 255 (always 0 for one-colour glyphs). */
  white: Uint8Array;
}

/** A glyph at 2x of a CSS size, before any quantising. */
export async function rasterGlyph(id: string, px: number): Promise<GlyphRaster> {
  const glyph = glyphById(id);
  if (!glyph) throw new Error(`unknown glyph "${id}"`);
  if (!glyphSizes(glyph).includes(px)) throw new Error(`glyph "${id}" has no size ${px}`);
  await resvgReady();
  const size = px * 2;
  const drawn = rasterSvg(glyphSvg(glyph), size);
  if (drawn.width !== size || drawn.height !== size) throw new Error(`glyph "${id}" is not square: ${drawn.width} x ${drawn.height}`);
  const glyphAlpha = alphaOf(drawn.rgba);
  if (glyph.plate === null) return { size, alpha: glyphAlpha, white: new Uint8Array(glyphAlpha.length) };
  // Two-tone: the disc is coloured, the glyph's cut-out is painted white (its rules ask for a white mark, not a hole).
  const plateAlpha = alphaOf(rasterSvg(PLATE_SVG, size).rgba);
  const alpha = new Uint8Array(glyphAlpha.length);
  const white = new Uint8Array(glyphAlpha.length);
  for (let i = 0; i < alpha.length; i++) {
    const total = Math.max(plateAlpha[i]!, glyphAlpha[i]!);
    alpha[i] = total;
    white[i] = total === 0 ? 0 : Math.round((255 * Math.max(0, plateAlpha[i]! - glyphAlpha[i]!)) / total);
  }
  return { size, alpha, white };
}

// ------------------------------------------------------------------ palette images

interface Indexed {
  size: number;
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
  const stride = Math.ceil(raster.size / perByte);
  const rows = new Uint8Array(raster.size * (stride + 1));
  for (let y = 0; y < raster.size; y++) {
    for (let x = 0; x < raster.size; x++) {
      const at = y * (stride + 1) + 1 + Math.floor(x / perByte);
      rows[at] = rows[at]! | (indices[y * raster.size + x]! << (8 - depth * ((x % perByte) + 1)));
    }
  }
  return { size: raster.size, depth, alpha, white, rows };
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
    head: b64(concat([PNG_SIGNATURE, ihdr(indexed.size, indexed.size, indexed.depth, 3)])),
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
  lines.push('// The recipes of the email signature icons (set "s1", spec-round2.md 1.1 and 3.2): per glyph and CSS size, the fixed');
  lines.push('// chunks of its palette PNG as base64 (signature + IHDR, tRNS, IDAT + IEND) and the white share of each palette entry.');
  lines.push('// src/signature/icon-png.ts adds the PLTE chunk in the requested colour. What a recipe gives never changes.');
  lines.push('export interface IconRecipe { head: string; trns: string; tail: string; white: readonly number[] }');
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
  lines.push('// What the email signature page knows about its pictures (spec-round2.md 3.2): each glyph\'s colour policy and the');
  lines.push('// size of its PNG in bytes per CSS size (the same for every colour), each flag\'s English name and file sizes, and the');
  lines.push('// calling codes that pick a flag from "+<code>". No picture is in here: a signature points at the files on our domain.');
  lines.push('export const ICON_DATA = Object.freeze({');
  lines.push(`  iconSet: ${js(ICON_SET)},`);
  lines.push(`  flagSet: ${js(FLAG_SET)},`);
  lines.push('  glyphs: Object.freeze({');
  for (const glyph of SIGNATURE_GLYPHS) {
    const variants = Object.entries(glyph.variants).map(([name, hex]) => `${name}: ${js(hex)}`).join(', ');
    const bytes = glyphSizes(glyph).map((px) => `${px}: ${recipeBytes(recipes[glyph.id]![px]!)}`).join(', ');
    lines.push(
      `    ${key(glyph.id)}: Object.freeze({ kind: ${js(glyph.kind)}, anyColour: ${glyph.anyColour}, brand: ${glyph.brand === null ? 'null' : js(glyph.brand)}, variants: Object.freeze({${variants === '' ? '' : ` ${variants} `}}), bytes: Object.freeze({ ${bytes} }) }),`,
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

async function committedRecipes(): Promise<Recipes> {
  if (!existsSync(ICON_DATA_FILE)) return {};
  const module = (await import(pathToFileURL(ICON_DATA_FILE).href)) as { ICON_RECIPES: Recipes };
  return module.ICON_RECIPES;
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
  console.log(`${SIGNATURE_GLYPHS.length} glyphs, ${Object.keys(flags).length} flags (${newFlags.length} flag files written)`);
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
