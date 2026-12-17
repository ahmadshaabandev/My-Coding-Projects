/**
 * The "s3" PNG of a signature glyph in any colour (spec-round2.md 1.1 and 3.2, spec-round4.md 1.5), assembled from a
 * stored recipe: scripts/build-signature-icons.ts rasterised each glyph once into a palette image whose entries are
 * levels of coverage (and, for two-tone logos, of white), and stored the fixed chunks (signature + IHDR, tRNS, IDAT +
 * IEND). A request only writes the PLTE chunk: each entry is the requested colour mixed with white by the entry's white
 * share. No decoding, no compression, and the byte length does not depend on the colour (ICON_BYTES).
 *
 * The output for a glyph, colour and size never changes (tests/node/fixtures/signature/icons-s3-sha256.json pins it).
 */
import { crc32 } from '../render/png-writer';
import { ICON_RECIPES } from './icon-data';

interface Parts {
  head: Uint8Array;
  trns: Uint8Array;
  tail: Uint8Array;
  white: readonly number[];
}

const PLTE = Uint8Array.of(0x50, 0x4c, 0x54, 0x45);
const decoded = new Map<string, Parts>();

function fromBase64(text: string): Uint8Array {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** The recipe of a glyph at a CSS size, decoded once per isolate. */
function partsOf(glyph: string, px: number): Parts | null {
  const key = `${glyph}-${px}`;
  const cached = decoded.get(key);
  if (cached) return cached;
  const recipe = Object.prototype.hasOwnProperty.call(ICON_RECIPES, glyph) ? ICON_RECIPES[glyph]?.[px] : undefined;
  if (!recipe) return null;
  const parts = { head: fromBase64(recipe.head), trns: fromBase64(recipe.trns), tail: fromBase64(recipe.tail), white: recipe.white };
  decoded.set(key, parts);
  return parts;
}

/** The PLTE chunk: entry i is the colour mixed with white by white[i] / 255. */
function paletteChunk(rgb: readonly [number, number, number], white: readonly number[]): Uint8Array {
  const data = new Uint8Array(white.length * 3);
  for (let i = 0; i < white.length; i++) {
    const w = white[i]!;
    for (let c = 0; c < 3; c++) data[i * 3 + c] = Math.round((rgb[c]! * (255 - w)) / 255 + w);
  }
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length);
  chunk.set(PLTE, 4);
  chunk.set(data, 8);
  view.setUint32(8 + data.length, crc32(PLTE, data));
  return chunk;
}

/** The s3 PNG of a glyph at a CSS size in a colour ('rrggbb'), or null when there is no recipe. Pure; no checks of policy. */
export function iconPng(glyph: string, hex: string, px: number): Uint8Array | null {
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return null;
  const parts = partsOf(glyph, px);
  if (!parts) return null;
  const rgb = [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)] as const;
  const plte = paletteChunk(rgb, parts.white);
  const out = new Uint8Array(parts.head.length + plte.length + parts.trns.length + parts.tail.length);
  let at = 0;
  for (const piece of [parts.head, plte, parts.trns, parts.tail]) {
    out.set(piece, at);
    at += piece.length;
  }
  return out;
}
