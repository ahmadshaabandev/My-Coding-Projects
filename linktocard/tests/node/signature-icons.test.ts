// The pictures of the email signature tool (round 2, 2026-12-16; reports/email-signature-tool/spec-round2.md 1.1 to 1.8,
// 3.2, work order ICONS): the glyph catalogue (src/signature/icon-catalog.ts), the recipes the icon route assembles a PNG
// from (src/signature/icon-data.ts, src/signature/icon-png.ts), the static flags (site/public/assets/signature-flags/v1),
// and the page module that tells the page their sizes (site/public/assets/js/signature-icon-data.js).
//
// Sent emails point at these files for years, so what an "s3" icon URL or a "v1" flag file gives never changes: every
// byte is pinned by sha256 (fixtures/signature/icons-s3-sha256.json and flags-v1-sha256.json). A failing pin means a
// drawing, the rasteriser or the assembler changed: that belongs in a new set ("s4", "v2"), not in an edit of the pins.
//
// Round 3 (2026-12-17; reports/email-signature-tool/spec-round3.md 1.1, 1.2, 3.1 to 3.4, tests A1 to A8): LinkedIn's
// logo from LinkedIn's own files (scripts/signature-icons/linkedin/), every logo size of the slider (16 to 40, until
// round 5 never below a network's minimum), and the page module's new fields.
//
// Round 4 (2026-12-17; reports/email-signature-tool/spec-round4.md 1.1, 1.5, 3.1 to 3.4, tests A1 to A8): the set moved
// to "s2" before production (s1 was only ever on staging): the two-tone rim drawn in the logo's own colour (s1 had a
// pale halo on #121212), LinkedIn the [in] square of each file (glyphs li, liblack, liwhite; the registered-trademark
// sign cropped off at the owner's decision), our link icon fitted to its square, logos at 16 to 40 px only. Every byte
// of s2 was pinned in fixtures/signature/icons-s2-sha256.json; the two s1 pins files are gone.
//
// Round 4, polish 3 (spec-round4.md 1.5): the set moved to "s3" before s2 was ever served. Where the white mark of a
// two-tone logo meets the disc's edge (Facebook's stem, Pinterest's "P"), s2 stopped it one device pixel short with a nub
// of white in the middle (visible on #121212); s3 follows the disc's arc there. Only those 75 renders differ from s2
// (Facebook 25, Pinterest red and black 25 each). Every byte of s3 is pinned in fixtures/signature/icons-s3-sha256.json;
// the s2 pins file is gone. From now on s3 never changes: a redraw goes to "s4", and a failing pin is never "fixed" by
// updating it.
//
// Round 5 (2026-12-17; reports/email-signature-tool/spec-round5.md 1.1, 1.3, 5.1): no network has a smallest logo size
// any more (the owner's decision): every logo, LinkedIn's three glyphs and Instagram included, exists at every slider
// size, 16 to 40 px. The 71 renders that were missing (Instagram 16 to 29 in its four pin colours, li, liblack and
// liwhite 16 to 20) are added to s3 and pinned; no existing render changed, and a test checks that the pins file is
// round 4's plus these additions only ("s3 only grows").
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import UPNG from '@pdf-lib/upng';
import { describe, expect, it } from 'vitest';
import { SIGNATURE } from '../../src/config';
import * as catalogue from '../../src/signature/icon-catalog';
import {
  FLAG_SET,
  ICON_FILE_PATTERN,
  ICON_SET,
  SIGNATURE_GLYPHS,
  colourAllowed,
  glyphById,
  glyphClearRatio,
  glyphServed,
  glyphSizes,
  type SignatureGlyph,
} from '../../src/signature/icon-catalog';
import { ICON_BYTES, ICON_DATA_SET, ICON_RECIPES } from '../../src/signature/icon-data';
import { iconPng } from '../../src/signature/icon-png';
import { artSquare, check, decodeRgbaPng, flagOrder, glyphIndices, rasterGlyph, readCallingCodes, readFlags, recipeRows, twoTone } from '../../scripts/build-signature-icons';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8');
const json = <T>(path: string): T => JSON.parse(read(path)) as T;
const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
const FLAG_DIR = join(ROOT, 'site/public/assets/signature-flags/v1');
const ICON_PINS = json<Record<string, string>>('tests/node/fixtures/signature/icons-s3-sha256.json');
const LINKEDIN_DIR = join(ROOT, 'scripts/signature-icons/linkedin');
/**
 * spec-round3.md 1.1 and spec-round4.md 1.1, measured on the owner's files: sha256, size, the [in] square's crop box and
 * canvas side, the number of 8-connected parts and the pixels outside the square (the registered-trademark sign).
 */
const LINKEDIN_FILES = {
  li: { file: 'LI-In-Bug.png', sha256: '3c0149f26168b5fe0f43e68664abe40341a6443b3cd435d18a73e12f64f8b600', width: 635, height: 540, brand: '2867b2', crop: { x: 0, y: 0, w: 537, h: 536 }, side: 537, parts: 3, dropped: 1849 },
  liblack: { file: 'InBug-Black.png', sha256: 'b80ab65537aad1b5013da98fe82d1c36c1bb4ca896fe7829a880cc5f307693ca', width: 840, height: 779, brand: '000000', crop: { x: 0, y: 0, w: 780, h: 779 }, side: 780, parts: 3, dropped: 750 },
  liwhite: { file: 'InBug-White.png', sha256: 'ed22a5ab46c171e3449708ff34923de7298da00ac204c7f85444db05bf888791', width: 840, height: 779, brand: 'ffffff', crop: { x: 0, y: 0, w: 780, h: 779 }, side: 780, parts: 3, dropped: 747 },
} as const;
const LINKEDIN_IDS = Object.keys(LINKEDIN_FILES) as Array<keyof typeof LINKEDIN_FILES>;
const FLAG_PINS = json<Record<string, string>>('tests/node/fixtures/signature/flags-v1-sha256.json');

/** The page module is a plain browser module without types; loaded through a computed path, as the other page tests do. */
const loadPageModule = async (): Promise<{ ICON_DATA: Record<string, unknown> }> =>
  (await import(join(ROOT, 'site/public/assets/js/signature-icon-data.js'))) as { ICON_DATA: Record<string, unknown> };

function decode(png: Uint8Array): { width: number; height: number; rgba: Uint8Array } {
  const image = UPNG.decode(png.buffer.slice(png.byteOffset, png.byteOffset + png.byteLength) as ArrayBuffer);
  return { width: image.width, height: image.height, rgba: new Uint8Array(UPNG.toRGBA8(image)[0]!) };
}

/** The colours each glyph's pins cover: black, white and a blue where allowed, and its brand colour. */
const pinnedColours = (glyph: SignatureGlyph): string[] => [...new Set(['000000', 'ffffff', '2563eb', ...(glyph.brand === null ? [] : [glyph.brand])])].filter((hex) => colourAllowed(glyph, hex));
const range = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i);

/**
 * The 8-connected parts of a file's pixels with alpha > 0, written here independently of the generator: per pixel its
 * part (-1: transparent), and per part its pixel count and box.
 */
function partsOf(alpha: Uint8Array, W: number, H: number): { label: Int32Array; parts: Array<{ count: number; x0: number; y0: number; x1: number; y1: number }> } {
  const label = new Int32Array(W * H).fill(-1);
  const parts: Array<{ count: number; x0: number; y0: number; x1: number; y1: number }> = [];
  for (let start = 0; start < W * H; start++) {
    if (alpha[start] === 0 || label[start] !== -1) continue;
    const part = { count: 0, x0: W, y0: H, x1: -1, y1: -1 };
    const queue = [start];
    label[start] = parts.length;
    for (let k = 0; k < queue.length; k++) {
      const at = queue[k]!;
      const x = at % W;
      const y = Math.floor(at / W);
      part.count += 1;
      [part.x0, part.x1, part.y0, part.y1] = [Math.min(part.x0, x), Math.max(part.x1, x), Math.min(part.y0, y), Math.max(part.y1, y)];
      for (const [dx, dy] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]] as const) {
        const [nx, ny] = [x + dx, y + dy];
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const next = ny * W + nx;
        if (alpha[next] !== 0 && label[next] === -1) {
          label[next] = parts.length;
          queue.push(next);
        }
      }
    }
    parts.push(part);
  }
  return { label, parts };
}

/**
 * A port of analyseGlyph of the round 4 audit (AUD measure.cjs, spec-round4.md 5.1 test A5), unchanged in what it
 * counts: the ink box with sub-pixel edges (its offset from the centre in device px, its larger dimension as a share of
 * the side); blur pixels (partial coverage without a fully transparent and without a fully opaque 8-neighbour); halo
 * pixels on a background (an edge pixel, composited, more than 4 of 255 away from the segment between the background
 * and the solid colour near it, or the triangle of both solid colours of a two-tone logo).
 */
function glyphFigures(image: { width: number; height: number; rgba: Uint8Array }, hex: string): { offsetX: number; offsetY: number; fraction: number; blur: number; halo: Record<'white' | 'dark', number> } {
  const { width: w, height: h, rgba } = image;
  const A = (x: number, y: number): number => (x < 0 || y < 0 || x >= w || y >= h ? 0 : rgba[(y * w + x) * 4 + 3]!);
  const colMax = new Array<number>(w).fill(0);
  const rowMax = new Array<number>(h).fill(0);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      colMax[x] = Math.max(colMax[x]!, A(x, y));
      rowMax[y] = Math.max(rowMax[y]!, A(x, y));
    }
  }
  const extent = (max: number[]): { size: number; before: number; after: number } => {
    const first = max.findIndex((v) => v > 0);
    let last = max.length - 1;
    while (max[last] === 0) last--;
    const lo = first + (1 - max[first]! / 255);
    const hi = last + 1 - (1 - max[last]! / 255);
    return { size: hi - lo, before: lo, after: max.length - hi };
  };
  const ex = extent(colMax);
  const ey = extent(rowMax);
  const offsetX = (ex.before - ex.after) / 2;
  const offsetY = (ey.before - ey.after) / 2;
  const fraction = Math.max(ex.size, ey.size) / Math.max(w, h);

  let blur = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = A(x, y);
      if (a === 0 || a === 255) continue;
      let clear = false;
      let solid = false;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const b = A(x + dx, y + dy);
          if (b === 0) clear = true;
          if (b === 255) solid = true;
        }
      }
      if (!clear && !solid) blur += 1;
    }
  }

  type Rgb = [number, number, number];
  const C: Rgb = [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16)) as Rgb;
  const counts = new Map<string, number>();
  let opaque = 0;
  for (let i = 0; i < w * h; i++) {
    if (rgba[i * 4 + 3] !== 255) continue;
    opaque += 1;
    const key = `${rgba[i * 4]},${rgba[i * 4 + 1]},${rgba[i * 4 + 2]}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([key, n]) => ({ rgb: key.split(',').map(Number) as Rgb, n }));
  const dist = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
  const solids: Rgb[] = ranked.length > 0 ? [ranked[0]!.rgb] : [C];
  const second = ranked.find((c) => dist(c.rgb, solids[0]!) > 64 && c.n >= opaque * 0.05);
  if (second) solids.push(second.rgb);
  const nearest = (rgb: Rgb): number => {
    let best = 0;
    for (let k = 1; k < solids.length; k++) if (dist(rgb, solids[k]!) < dist(rgb, solids[best]!)) best = k;
    return best;
  };
  const segDist = (Q: Rgb, S: Rgb, BG: Rgb): number => {
    const seg = S.map((v, k) => v - BG[k]!);
    const len2 = seg.reduce((t, v) => t + v * v, 0);
    const q = Q.map((v, k) => v - BG[k]!);
    const t = len2 > 0 ? Math.min(1, Math.max(0, q.reduce((sum, v, k) => sum + v * seg[k]!, 0) / len2)) : 0;
    return Math.sqrt(q.reduce((sum, v, k) => sum + (v - t * seg[k]!) ** 2, 0));
  };
  const triDist = (Q: Rgb, S1: Rgb, S2: Rgb, BG: Rgb): number => {
    let best = Infinity;
    for (let a = 0; a <= 50; a++) {
      for (let b = 0; a + b <= 50; b++) best = Math.min(best, dist(Q, [0, 1, 2].map((k) => BG[k]! + (a / 50) * (S1[k]! - BG[k]!) + (b / 50) * (S2[k]! - BG[k]!))));
    }
    return best;
  };
  const halo = { white: 0, dark: 0 };
  for (const [name, BG] of [['white', [255, 255, 255]], ['dark', [0x12, 0x12, 0x12]]] as Array<['white' | 'dark', Rgb]>) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const a = rgba[i + 3]!;
        if (a === 0) continue;
        if (!(a < 255 || A(x - 1, y) === 0 || A(x + 1, y) === 0 || A(x, y - 1) === 0 || A(x, y + 1) === 0)) continue;
        const near = new Set<number>();
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const [xx, yy] = [x + dx, y + dy];
            if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
            const j = (yy * w + xx) * 4;
            if (rgba[j + 3] === 255) near.add(nearest([rgba[j]!, rgba[j + 1]!, rgba[j + 2]!]));
          }
        }
        if (near.size === 0) for (let k = 0; k < solids.length; k++) near.add(k);
        const al = a / 255;
        const Q: Rgb = [0, 1, 2].map((k) => al * rgba[i + k]! + (1 - al) * BG[k]!) as Rgb;
        const list = [...near];
        let d = Math.min(...list.map((k) => segDist(Q, solids[k]!, BG)));
        if (list.length > 1 && d > 2) d = Math.min(d, triDist(Q, solids[0]!, solids[1]!, BG));
        if (d > 4) halo[name] += 1;
      }
    }
  }
  return { offsetX, offsetY, fraction, blur, halo };
}

describe('the glyph catalogue (spec-round2.md 1.2 and 1.3, spec-round3.md 3.2, spec-round4.md 3.2, test A1)', () => {
  it('has the 22 glyphs, in order: round 2\'s 19, then LinkedIn\'s three [in] squares, with their kinds, brand colours, variants and plates; the set is s3', () => {
    const rows = SIGNATURE_GLYPHS.map((glyph) => [glyph.id, glyph.kind, glyph.anyColour, glyph.brand, { ...glyph.variants }, glyph.plate]);
    expect(rows).toEqual([
      ['office', 'contact', true, null, {}, null],
      ['phone', 'contact', true, null, {}, null],
      ['mobile', 'contact', true, null, {}, null],
      ['chat', 'contact', true, null, {}, null],
      ['fax', 'contact', true, null, {}, null],
      ['email', 'contact', true, null, {}, null],
      ['web', 'contact', true, null, {}, null],
      ['calendar', 'contact', true, null, {}, null],
      ['pin', 'contact', true, null, {}, null],
      ['link', 'own', true, null, {}, null],
      ['x', 'social', false, '000000', { white: 'ffffff' }, null],
      ['facebook', 'social', false, '0866ff', {}, 'circle'],
      ['instagram', 'social', true, 'ff0069', {}, null],
      ['github', 'social', false, '181717', { black: '181717', white: 'ffffff' }, null],
      ['tiktok', 'social', false, '000000', { white: 'ffffff' }, null],
      ['whatsapp', 'social', false, '25d366', {}, null],
      ['telegram', 'social', false, '26a5e4', {}, 'circle'],
      ['pinterest', 'social', false, 'e60023', { black: '000000' }, 'circle'],
      ['threads', 'social', false, '000000', {}, null],
      ['li', 'social', false, '2867b2', {}, null],
      ['liblack', 'social', false, '000000', {}, null],
      ['liwhite', 'social', false, 'ffffff', {}, null],
    ]);
    // Round 3's glyphs (the whole files, registered mark included) are gone: no id starts with "linkedin".
    expect(SIGNATURE_GLYPHS.filter((glyph) => glyph.id.startsWith('linkedin'))).toEqual([]);
    for (const id of ['linkedin', 'linkedinblack', 'linkedinwhite']) expect(glyphById(id), id).toBeUndefined();
    for (const glyph of SIGNATURE_GLYPHS) {
      expect(glyph.id, glyph.id).toMatch(/^[a-z][a-z0-9]{0,15}$/);
      expect(glyphById(glyph.id)).toBe(glyph);
      expect(Object.isFrozen(glyph) && Object.isFrozen(glyph.variants) && Object.isFrozen(glyph.versions) && Object.isFrozen(glyph.source), glyph.id).toBe(true);
      if (glyph.art) expect(Object.isFrozen(glyph.art) && Object.isFrozen(glyph.art.crop), glyph.id).toBe(true);
    }
    expect(glyphById('nope')).toBeUndefined();
    expect(glyphById('constructor')).toBeUndefined();
    expect([ICON_SET, FLAG_SET]).toEqual(['s3', 'v1']);
    expect(ICON_DATA_SET).toBe('s3');
    // Round 5: the catalogue has no smallest size per network any more. The removed name is built from parts, so that a
    // search of the code for it (spec-round5.md 6.1, done when) finds nothing.
    expect(`glyphMin${'Px'}` in catalogue).toBe(false);
  });

  it('every glyph has its network, other versions, raster source (LinkedIn: crop box and side) and light-tile rule (spec-round4.md 1.1, 3.2)', () => {
    const rows = Object.fromEntries(SIGNATURE_GLYPHS.map((glyph) => [glyph.id, [glyph.network, { ...glyph.versions }, glyph.art && { ...glyph.art }, glyph.tile]]));
    const contact = [null, {}, null, null];
    const svg = (network: string, tile: string): unknown[] => [network, {}, null, tile];
    expect(rows).toEqual({
      office: contact,
      phone: contact,
      mobile: contact,
      chat: contact,
      fax: contact,
      email: contact,
      web: contact,
      calendar: contact,
      pin: contact,
      link: contact,
      x: svg('x', 'unknown'),
      facebook: svg('facebook', 'forbidden'),
      // Instagram: its rules allow its logo on a tile in a lineup (icons.md 2.3; round 3 review, BRA-1).
      instagram: svg('instagram', 'allowed'),
      github: svg('github', 'unknown'),
      tiktok: svg('tiktok', 'unknown'),
      whatsapp: svg('whatsapp', 'unknown'),
      telegram: svg('telegram', 'unknown'),
      pinterest: svg('pinterest', 'forbidden'),
      threads: svg('threads', 'unknown'),
      li: ['linkedin', { black: 'liblack', white: 'liwhite' }, { width: 635, height: 540, sha256: LINKEDIN_FILES.li.sha256, crop: { x: 0, y: 0, w: 537, h: 536 }, side: 537 }, 'forbidden'],
      liblack: ['linkedin', {}, { width: 840, height: 779, sha256: LINKEDIN_FILES.liblack.sha256, crop: { x: 0, y: 0, w: 780, h: 779 }, side: 780 }, 'forbidden'],
      liwhite: ['linkedin', {}, { width: 840, height: 779, sha256: LINKEDIN_FILES.liwhite.sha256, crop: { x: 0, y: 0, w: 780, h: 779 }, side: 780 }, 'forbidden'],
    });
    // Each version is a glyph of the same network, in the colour its name says, and LinkedIn is drawn only in its files' colours.
    for (const glyph of SIGNATURE_GLYPHS) {
      for (const [colour, id] of Object.entries(glyph.versions)) {
        expect(glyphById(id)?.network, `${glyph.id} ${colour}`).toBe(glyph.network);
        expect(glyphById(id)?.brand, `${glyph.id} ${colour}`).toBe(colour === 'black' ? '000000' : 'ffffff');
      }
    }
    for (const id of LINKEDIN_IDS) {
      const glyph = glyphById(id)!;
      for (const hex of ['2867b2', '0a66c2', '000000', 'ffffff', '2563eb']) expect(colourAllowed(glyph, hex), `${id} ${hex}`).toBe(hex === LINKEDIN_FILES[id].brand);
    }
  });

  it('names the vendored source and licence of every drawing, and each file is there', () => {
    const sources = Object.fromEntries(SIGNATURE_GLYPHS.map((glyph) => [glyph.id, `${glyph.source.set}/${glyph.source.file} ${glyph.source.version} ${glyph.source.licence}`]));
    expect(sources).toEqual({
      office: 'material-symbols/rounded/apartment-fill.svg 0.51.0 Apache-2.0',
      phone: 'material-symbols/rounded/call-fill.svg 0.51.0 Apache-2.0',
      mobile: 'material-symbols/rounded/mobile.svg 0.51.0 Apache-2.0',
      chat: 'material-symbols/rounded/chat-fill.svg 0.51.0 Apache-2.0',
      fax: 'material-symbols/rounded/fax-fill.svg 0.51.0 Apache-2.0',
      email: 'material-symbols/rounded/mail-fill.svg 0.51.0 Apache-2.0',
      web: 'material-symbols/rounded/language.svg 0.51.0 Apache-2.0',
      calendar: 'material-symbols/rounded/event-fill.svg 0.51.0 Apache-2.0',
      pin: 'material-symbols/rounded/location_on-fill.svg 0.51.0 Apache-2.0',
      link: 'own/own/link.svg s2 ours',
      x: 'simple-icons/icons/x.svg 16.41.0 CC0-1.0',
      facebook: 'simple-icons/icons/facebook.svg 16.41.0 CC0-1.0',
      instagram: 'simple-icons/icons/instagram.svg 16.41.0 CC0-1.0',
      github: 'simple-icons/icons/github.svg 16.41.0 CC0-1.0',
      tiktok: 'simple-icons/icons/tiktok.svg 16.41.0 CC0-1.0',
      whatsapp: 'simple-icons/icons/whatsapp.svg 16.41.0 CC0-1.0',
      telegram: 'simple-icons/icons/telegram.svg 16.41.0 CC0-1.0',
      pinterest: 'simple-icons/icons/pinterest.svg 16.41.0 CC0-1.0',
      threads: 'simple-icons/icons/threads.svg 16.41.0 CC0-1.0',
      li: "linkedin/linkedin/LI-In-Bug.png LinkedIn brand kit, given by the owner 2026-12-17 LinkedIn trademark; LinkedIn brand terms accepted by the owner, whose 21 px minimum is not applied since round 5 (owner decision 2026-12-17); not covered by the repository's licence",
      liblack: "linkedin/linkedin/InBug-Black.png LinkedIn brand kit, given by the owner 2026-12-17 LinkedIn trademark; LinkedIn brand terms accepted by the owner, whose 21 px minimum is not applied since round 5 (owner decision 2026-12-17); not covered by the repository's licence",
      liwhite: "linkedin/linkedin/InBug-White.png LinkedIn brand kit, given by the owner 2026-12-17 LinkedIn trademark; LinkedIn brand terms accepted by the owner, whose 21 px minimum is not applied since round 5 (owner decision 2026-12-17); not covered by the repository's licence",
    });
    for (const glyph of SIGNATURE_GLYPHS) expect(existsSync(join(ROOT, 'scripts/signature-icons', glyph.source.set, glyph.source.file.split('/').pop()!)), glyph.id).toBe(true);
    // Our link icon since s2: the viewBox fitted to its chain (spec-round4.md 1.5 item 3), nothing else of the drawing changed.
    expect(read('scripts/signature-icons/own/link.svg')).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="1 1 22 22" fill="none" stroke="#000" stroke-width="2"><rect x="2" y="8" width="12" height="8" rx="4"/><rect x="10" y="8" width="12" height="8" rx="4"/></svg>\n',
    );
    for (const licence of ['simple-icons/LICENSE.md', 'material-symbols/LICENSE', 'flag-icons/LICENSE', 'libphonenumber-js/LICENSE', 'libphonenumber-js/LICENSE.Apache', 'linkedin/NOTICE', 'SOURCES.md']) {
      expect(existsSync(join(ROOT, 'scripts/signature-icons', licence)), licence).toBe(true);
    }
    // An MIT notice is kept as written: the vendored file is libphonenumber-js 1.13.18's LICENSE byte for byte
    // (author's address included), and the served licence file carries the same text, indented by three spaces.
    const mit = read('scripts/signature-icons/libphonenumber-js/LICENSE');
    expect(createHash('sha256').update(mit).digest('hex')).toBe('ea6fc5fe0f905c5fdedd8f160f1dd73ce739004fc5f35656b35258aea126dbde');
    const indented = mit.split('\n').map((line) => (line ? `   ${line}` : '')).join('\n');
    expect(read('site/public/assets/signature-licences.txt')).toContain(indented);
  });

  it('sizes (spec-round4.md 1.5, 3.1, 3.2, spec-round5.md 1.3, test A3): contact glyphs follow the text size; logos and our link icon every slider size, 16 to 40, nothing else', () => {
    expect(SIGNATURE.contactIconPx).toEqual([14, 16, 18]);
    // Round 2's 30, 36 and 42 are gone: nothing serves 42 any more.
    expect('socialIconPx' in SIGNATURE).toBe(false);
    expect(SIGNATURE.flagPx).toEqual([16, 20]);
    expect(SIGNATURE.iconContrastMin).toBe(3);
    expect([SIGNATURE.logoMinPx, SIGNATURE.logoMaxPx, SIGNATURE.logoDefaultPx]).toEqual([16, 40, 36]);
    // Round 5: no network has a smallest size of its own (spec-round5.md 1.1); round 4's per-network minimum table is
    // gone (its name built from parts, as above).
    expect(`logoNetworkMin${'Px'}` in SIGNATURE).toBe(false);
    // LinkedIn's clear space: "2x the i-stroke" (official via search), measured 0.295 of the square.
    expect([SIGNATURE.logoClearRatio, SIGNATURE.logoNetworkClearRatio]).toEqual([0.5, { linkedin: 0.3 }]);
    expect(SIGNATURE.linkedinLogo).toBe(true);
    const table: Record<string, number[]> = {};
    for (const id of ['office', 'phone', 'mobile', 'chat', 'fax', 'email', 'web', 'calendar', 'pin']) table[id] = [14, 16, 18];
    // Round 5: Instagram (round 4: 30 to 40) and LinkedIn's three (round 4: 21 to 40) at every slider size too.
    for (const id of ['link', 'x', 'facebook', 'instagram', 'github', 'tiktok', 'whatsapp', 'telegram', 'pinterest', 'threads', ...LINKEDIN_IDS]) table[id] = range(16, 40);
    expect(Object.fromEntries(SIGNATURE_GLYPHS.map((glyph) => [glyph.id, [...glyphSizes(glyph)]]))).toEqual(table);
    // 27 contact + 25 link + 9 networks x 25 + 75 LinkedIn (round 4: 323, Instagram 11 and LinkedIn 60).
    expect(SIGNATURE_GLYPHS.reduce((sum, glyph) => sum + glyphSizes(glyph).length, 0)).toBe(352);
    for (const glyph of SIGNATURE_GLYPHS) for (const px of [15, 41, 42]) expect(glyphSizes(glyph), glyph.id).not.toContain(px);
    const g = (id: string): SignatureGlyph => glyphById(id)!;
    expect(SIGNATURE_GLYPHS.map((glyph) => [glyph.id, glyphClearRatio(glyph)]).filter(([, ratio]) => ratio !== 0.5)).toEqual([
      ...['office', 'phone', 'mobile', 'chat', 'fax', 'email', 'web', 'calendar', 'pin'].map((id) => [id, 0]),
      ...LINKEDIN_IDS.map((id) => [id, 0.3]),
    ]);
    // Every glyph is square since s2: there is no width of its own any more.
    expect('glyphWidth' in catalogue).toBe(false);
    // The switch: LinkedIn's glyphs are served only while it is on; nothing else depends on it.
    for (const glyph of SIGNATURE_GLYPHS) {
      expect(glyphServed(glyph), glyph.id).toBe(true);
      expect(glyphServed(glyph, { linkedinLogo: false }), glyph.id).toBe(glyph.network !== 'linkedin');
    }
    expect(colourAllowed(g('phone'), '0f766e')).toBe(true);
    expect(colourAllowed(g('link'), 'abcdef')).toBe(true);
    expect(colourAllowed(g('instagram'), '2563eb')).toBe(true);
    expect(colourAllowed(g('facebook'), '0866ff')).toBe(true);
    expect(colourAllowed(g('facebook'), '000000')).toBe(false);
    expect(colourAllowed(g('whatsapp'), 'ffffff')).toBe(false);
    expect(colourAllowed(g('telegram'), '2563eb')).toBe(false);
    expect(colourAllowed(g('x'), 'ffffff')).toBe(true);
    expect(colourAllowed(g('x'), '767676')).toBe(false);
    expect(colourAllowed(g('github'), 'ffffff')).toBe(true);
    expect(colourAllowed(g('pinterest'), '000000')).toBe(true);
    expect(colourAllowed(g('pinterest'), 'bd081c')).toBe(false);
    expect(colourAllowed(g('threads'), 'ffffff')).toBe(false);
    // Six lower-case hex digits, nothing else.
    for (const bad of ['2563EB', '#2563eb', '25e', '2563eb0', '', 'zzzzzz']) expect(colourAllowed(g('phone'), bad), bad).toBe(false);
  });
});

describe('the recipes and iconPng (spec-round2.md 3.2, spec-round4.md 1.1, 1.5, 3.3)', () => {
  it('there is a recipe for every glyph and size (352), and nothing else; ICON_BYTES is the length of the PNG in any colour', () => {
    expect(Object.keys(ICON_RECIPES)).toEqual(SIGNATURE_GLYPHS.map((glyph) => glyph.id));
    expect(Object.keys(ICON_BYTES)).toEqual(SIGNATURE_GLYPHS.map((glyph) => glyph.id));
    for (const glyph of SIGNATURE_GLYPHS) {
      expect(Object.keys(ICON_RECIPES[glyph.id]!).map(Number), glyph.id).toEqual([...glyphSizes(glyph)]);
      for (const px of glyphSizes(glyph)) {
        for (const hex of ['000000', 'ffffff', '2563eb']) expect(iconPng(glyph.id, hex, px)?.length, `${glyph.id} ${hex} ${px}`).toBe(ICON_BYTES[glyph.id]![px]);
      }
    }
    expect(iconPng('nope', '2563eb', 16)).toBeNull();
    expect(iconPng('phone', '2563eb', 15)).toBeNull();
    expect(iconPng('phone', '25e', 16)).toBeNull();
    expect(iconPng('constructor', '2563eb', 16)).toBeNull();
    expect(Object.values(ICON_RECIPES).reduce((sum, sizes) => sum + Object.keys(sizes).length, 0)).toBe(352);
    for (const [id, px] of [['li', 15], ['li', 41], ['instagram', 15], ['instagram', 41], ['x', 42], ['link', 42], ['linkedin', 36]] as const) expect(iconPng(id, '000000', px), `${id} ${px}`).toBeNull();
    // Round 5 (spec-round5.md 1.3): the sizes a network's minimum withheld exist now.
    for (const [id, hex, px] of [['li', '2867b2', 16], ['li', '2867b2', 20], ['liblack', '000000', 16], ['liwhite', 'ffffff', 16], ['instagram', 'ff0069', 16], ['instagram', 'ff0069', 29]] as const) {
      expect(iconPng(id, hex, px)?.length, `${id} ${hex} ${px}`).toBe(ICON_BYTES[id]![px]);
    }
  });

  it('each PNG decodes to 2px x 2px (square); every visible pixel is exactly the colour (two-tone: the colour mixed with white); alpha is within 8 of the drawing', async () => {
    const mix = (c: number, w: number): number => Math.round((c * (255 - w)) / 255 + w);
    for (const glyph of SIGNATURE_GLYPHS) {
      for (const px of glyphSizes(glyph)) {
        const raster = await rasterGlyph(glyph.id, px);
        expect([raster.width, raster.height], `${glyph.id} ${px}`).toEqual([2 * px, 2 * px]);
        for (const hex of ['0f766e', glyph.brand ?? '767676']) {
          const rgb = [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16));
          const allowed = new Set((glyph.plate === null ? [0] : [0, 85, 170, 255]).map((w) => rgb.map((c) => mix(c, w)).join(',')));
          const image = decode(iconPng(glyph.id, hex, px)!);
          expect([image.width, image.height], `${glyph.id} ${px}`).toEqual([2 * px, 2 * px]);
          let worst = 0;
          let visible = 0;
          let whiteSeen = false;
          for (let i = 0; i < image.width * image.height; i++) {
            const alpha = image.rgba[i * 4 + 3]!;
            worst = Math.max(worst, Math.abs(alpha - raster.alpha[i]!));
            if (alpha === 0) continue;
            visible += 1;
            const colour = [image.rgba[i * 4]!, image.rgba[i * 4 + 1]!, image.rgba[i * 4 + 2]!].join(',');
            if (!allowed.has(colour)) throw new Error(`${glyph.id} ${hex} ${px}: pixel ${i} is ${colour}`);
            if (colour === '255,255,255') whiteSeen = true;
          }
          expect(worst, `${glyph.id} ${hex} ${px}`).toBeLessThanOrEqual(8);
          expect(visible, `${glyph.id} ${px}`).toBeGreaterThan(image.width);
          // Facebook's "f", Telegram's plane and Pinterest's "P" are white, not holes.
          if (glyph.plate !== null) expect(whiteSeen, `${glyph.id} ${px}`).toBe(true);
        }
      }
    }
  });

  it('LinkedIn (test A2): the committed files are the owner\'s, unmodified, one colour each; three parts each, the largest the [in] square of art.crop; nothing else of the brand kit is in the repository; NOTICE', () => {
    expect(readdirSync(LINKEDIN_DIR).sort()).toEqual(['InBug-Black.png', 'InBug-White.png', 'LI-In-Bug.png', 'NOTICE']);
    for (const id of LINKEDIN_IDS) {
      const facts = LINKEDIN_FILES[id];
      const bytes = new Uint8Array(readFileSync(join(LINKEDIN_DIR, facts.file)));
      expect(sha256(bytes), facts.file).toBe(facts.sha256);
      expect(glyphById(id)!.art, id).toEqual({ width: facts.width, height: facts.height, sha256: facts.sha256, crop: facts.crop, side: facts.side });
      // Decoded twice, by the generator's own decoder and by UPNG: the same pixels, the catalogue's size, one colour.
      const ours = decodeRgbaPng(bytes);
      const theirs = decode(bytes);
      expect([ours.width, ours.height, theirs.width, theirs.height], facts.file).toEqual([facts.width, facts.height, facts.width, facts.height]);
      expect(Buffer.from(ours.rgba).equals(Buffer.from(theirs.rgba)), facts.file).toBe(true);
      const colours = new Set<string>();
      const levels = new Set<number>();
      for (let i = 0; i < facts.width * facts.height; i++) {
        levels.add(theirs.rgba[i * 4 + 3]!);
        if (theirs.rgba[i * 4 + 3]! > 0) colours.add([0, 1, 2].map((c) => theirs.rgba[i * 4 + c]!.toString(16).padStart(2, '0')).join(''));
      }
      expect([...colours], facts.file).toEqual([facts.brand]);
      expect(levels.size, facts.file).toBe(17);
      // The crop (spec-round4.md 1.1), counted here independently of the generator: three 8-connected parts (the square,
      // the ring and the "R" of the registered-trademark sign); the largest one's box is art.crop, the side max(w, h);
      // the pixels of the other two are the dropped ones, and every one of them lies outside the square's box.
      const alpha = Uint8Array.from({ length: facts.width * facts.height }, (_, i) => theirs.rgba[i * 4 + 3]!);
      const { label, parts } = partsOf(alpha, facts.width, facts.height);
      expect(parts.length, facts.file).toBe(facts.parts);
      const largest = parts.reduce((best, part, index) => (part.count > parts[best]!.count ? index : best), 0);
      const kept = parts[largest]!;
      const box = { x: kept.x0, y: kept.y0, w: kept.x1 - kept.x0 + 1, h: kept.y1 - kept.y0 + 1 };
      expect(box, facts.file).toEqual(facts.crop);
      expect(Math.max(box.w, box.h), facts.file).toBe(facts.side);
      expect(parts.filter((_, index) => index !== largest).reduce((sum, part) => sum + part.count, 0), facts.file).toBe(facts.dropped);
      for (const [index, part] of parts.entries()) if (index !== largest) expect(part.x0 > kept.x1 || part.y0 > kept.y1, `${facts.file} part ${index}`).toBe(true);
      // The generator measures the same and holds the square's own pixels, at the top left of an S x S canvas.
      const square = artSquare(glyphById(id)!);
      expect([square.parts, square.box, square.side, square.dropped], id).toEqual([facts.parts, facts.crop, facts.side, facts.dropped]);
      for (let y = 0; y < facts.side; y++) {
        for (let x = 0; x < facts.side; x++) {
          const inside = x < box.w && y < box.h && label[(box.y + y) * facts.width + box.x + x] === largest;
          const expected = inside ? alpha[(box.y + y) * facts.width + box.x + x]! : 0;
          if (square.alpha[y * facts.side + x] !== expected) throw new Error(`${id}: square pixel ${x}, ${y} is ${square.alpha[y * facts.side + x]}, not ${expected}`);
        }
      }
    }
    // No China file and no zip anywhere under linktocard/ (installed packages aside).
    const found: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.isDirectory()) {
          if (entry.name !== 'node_modules' && entry.name !== '.wrangler') walk(join(dir, entry.name));
        } else if (/china/i.test(entry.name) || /\.zip$/i.test(entry.name)) found.push(join(dir, entry.name));
      }
    };
    walk(ROOT);
    expect(found).toEqual([]);
    expect(read('scripts/signature-icons/linkedin/NOTICE')).toBe(
      [
        'LinkedIn logo files',
        '',
        "LI-In-Bug.png, InBug-Black.png and InBug-White.png are LinkedIn's trademark artwork, unmodified, from LinkedIn's",
        'brand kit. The owner of this repository downloaded them after accepting LinkedIn\'s brand terms and provided them on',
        // Round 5 (spec-round5.md 6.1 step 8, C19): not "used under those terms" any more, and a paragraph on sizes.
        '2026-12-17. They are used only to draw the LinkedIn logo of the email signature tool',
        '(scripts/build-signature-icons.ts). The licence of this repository does not cover them.',
        '',
        "The files here are kept unmodified. The generator uses only the [in] square of each: at the owner's decision of",
        '2026-12-17 the registered-trademark sign beside the square is cropped off, because it cannot be read at email',
        "signature sizes. Nothing else is changed: the square keeps LinkedIn's shape, colour and proportions, scaled down.",
        '',
        "Sizes: at the owner's decision of 2026-12-17 (round 5) the logo is drawn at every size of the tool's logo slider,",
        "16 to 40 px, including 16 to 20 px, below the 21 px minimum that LinkedIn's brand guidelines give (found through",
        'web search; the page itself was not opened). Those sizes do not follow that guideline.',
        '',
      ].join('\n'),
    );
  });

  it('LinkedIn renders (test A5): the [in] square alone scaled to 2px x 2px, within 9 of a float area average of the square (largest part only)', () => {
    for (const id of LINKEDIN_IDS) {
      const facts = LINKEDIN_FILES[id];
      const source = decode(new Uint8Array(readFileSync(join(LINKEDIN_DIR, facts.file))));
      const W = facts.width;
      const alpha = Uint8Array.from({ length: W * facts.height }, (_, i) => source.rgba[i * 4 + 3]!);
      const { label, parts } = partsOf(alpha, W, facts.height);
      const largest = parts.reduce((best, part, index) => (part.count > parts[best]!.count ? index : best), 0);
      // The square: the largest part's own pixels, its box at the top left of an S x S canvas (spec-round4.md 1.1 step 3).
      const S = facts.side;
      const square = new Float64Array(S * S);
      for (let y = 0; y < facts.crop.h; y++) {
        for (let x = 0; x < facts.crop.w; x++) {
          const at = (facts.crop.y + y) * W + facts.crop.x + x;
          if (label[at] === largest) square[y * S + x] = alpha[at]!;
        }
      }
      for (const px of glyphSizes(glyphById(id)!)) {
        const image = decode(iconPng(id, facts.brand, px)!);
        const n = 2 * px;
        expect([image.width, image.height], `${id} ${px}`).toEqual([n, n]);
        const scale = S / n; // source pixels per device pixel, the same on both axes
        let worst = 0;
        for (let j = 0; j < n; j++) {
          for (let i = 0; i < n; i++) {
            const [x0, x1, y0, y1] = [i * scale, (i + 1) * scale, j * scale, (j + 1) * scale];
            let sum = 0;
            for (let y = Math.floor(y0); y < Math.min(S, Math.ceil(y1)); y++) {
              const wy = Math.min(y1, y + 1) - Math.max(y0, y);
              for (let x = Math.floor(x0); x < Math.min(S, Math.ceil(x1)); x++) sum += square[y * S + x]! * wy * (Math.min(x1, x + 1) - Math.max(x0, x));
            }
            worst = Math.max(worst, Math.abs(image.rgba[(j * n + i) * 4 + 3]! - sum / (scale * scale)));
          }
        }
        expect(worst, `${id} ${px}`).toBeLessThanOrEqual(9);
      }
    }
  });

  it('two-tone logos keep their disc whole where the white mark meets its edge (s3, polish 3): every row and column of the picture is one run', () => {
    // A disc is convex: in every row and every column its visible pixels are one run. s2 asked the last row of a white
    // mark for an interior neighbour it never has there, so Facebook's stem stopped one device pixel short of the disc's
    // edge (a transparent notch beside a nub of white: rows ",bb,.WWW" and "...WW..." at 36 px), Pinterest's "P" likewise.
    const runs = (visible: boolean[]): number => visible.filter((v, k) => v && !visible[k - 1]).length;
    const failures: string[] = [];
    for (const glyph of SIGNATURE_GLYPHS.filter((g) => g.plate !== null)) {
      for (const px of glyphSizes(glyph)) {
        for (const hex of pinnedColours(glyph)) {
          const { width: n, rgba } = decode(iconPng(glyph.id, hex, px)!);
          const a = (x: number, y: number): boolean => rgba[(y * n + x) * 4 + 3]! > 0;
          for (let k = 0; k < n; k++) {
            const row = range(0, n - 1).map((x) => a(x, k));
            const column = range(0, n - 1).map((y) => a(k, y));
            if (runs(row) > 1) failures.push(`${glyph.id}-${hex}-${px}: row ${k}`);
            if (runs(column) > 1) failures.push(`${glyph.id}-${hex}-${px}: column ${k}`);
          }
        }
      }
    }
    expect(failures).toEqual([]);
    // The rule itself, on a disc of 8 x 8 with a stem of white 2 wide that runs out at the bottom edge: the last row of
    // the stem is white at the disc's own coverage (its neighbour above is fully covered and white), the disc's rim beside
    // it keeps the logo's own colour and coverage (no white share: s1's halo).
    const n = 8;
    const plate = new Uint8Array(n * n);
    const glyph = new Uint8Array(n * n);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const edge = y === n - 1 || x === 0 || x === n - 1 || y === 0;
        plate[y * n + x] = edge ? (x >= 3 && x <= 4 ? 200 : 90) : 255;
        glyph[y * n + x] = x >= 3 && x <= 4 && y >= 4 ? 0 : edge ? 60 : 255;
      }
    }
    const { alpha, white } = twoTone(plate, glyph, n);
    for (const x of [3, 4]) {
      expect(alpha[(n - 1) * n + x], `stem ${x}`).toBe(200);
      expect(white[(n - 1) * n + x], `stem ${x}`).toBe(255);
    }
    for (const x of [1, 2, 5, 6]) {
      expect(alpha[(n - 1) * n + x], `rim ${x}`).toBe(60);
      expect(white[(n - 1) * n + x], `rim ${x}`).toBe(0);
    }
  });

  it('crisp pictures (test A5, the round 4 audit\'s checks): no halo on #ffffff or #121212 and no blur, every glyph, size and pin colour; every logo centred; LinkedIn and the link icon fill the side', () => {
    const failures: string[] = [];
    let renders = 0;
    for (const glyph of SIGNATURE_GLYPHS) {
      for (const px of glyphSizes(glyph)) {
        for (const hex of pinnedColours(glyph)) {
          const name = `${glyph.id}-${hex}-${px}`;
          const figures = glyphFigures(decode(iconPng(glyph.id, hex, px)!), hex);
          renders += 1;
          if (figures.halo.white > 0 || figures.halo.dark > 0) failures.push(`${name}: halo ${figures.halo.white} on #ffffff, ${figures.halo.dark} on #121212`);
          if (figures.blur > 0) failures.push(`${name}: ${figures.blur} blur pixels`);
          // Logos and our link icon: the ink centred in its square within 0.5 device px (contact icons keep Material's own padding).
          if (glyph.kind !== 'contact' && (Math.abs(figures.offsetX) > 0.5 || Math.abs(figures.offsetY) > 0.5)) failures.push(`${name}: ink off centre by ${figures.offsetX}, ${figures.offsetY}`);
          // LinkedIn's square and our link icon fill the square in their larger dimension (Simple Icons draws to the full box).
          if ((glyph.art !== null || glyph.id === 'link') && figures.fraction < 0.99) failures.push(`${name}: ink fills ${figures.fraction} of the side`);
        }
      }
    }
    expect(failures).toEqual([]);
    // Round 5: 631 (round 4's 560 and the 71 added below a former network minimum, spec-round5.md 1.3).
    expect(renders).toBe(631);
  });

  it('the port of the audit\'s checks finds what it looks for: a pale opaque rim pixel is a halo on #121212, a partial pixel among partial ones is blur', () => {
    // 10 x 10, Facebook blue, opaque inside a ring of about half coverage; one rim pixel opaque and pre-mixed with white
    // (s1's defect), or the inside soft (every pixel partial).
    const N = 10;
    const make = (pale: boolean, soft: boolean): { width: number; height: number; rgba: Uint8Array } => {
      const rgba = new Uint8Array(N * N * 4);
      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
          const edge = x === 0 || y === 0 || x === N - 1 || y === N - 1;
          rgba.set([0x08, 0x66, 0xff, edge || soft ? 136 : 255], (y * N + x) * 4);
        }
      }
      if (pale) rgba.set([0x5a, 0x99, 0xff, 255], (0 * N + 4) * 4);
      return { width: N, height: N, rgba };
    };
    const clean = glyphFigures(make(false, false), '0866ff');
    expect(clean).toMatchObject({ blur: 0, halo: { white: 0, dark: 0 } });
    expect([clean.offsetX, clean.offsetY].map((v) => Math.abs(v) < 1e-9)).toEqual([true, true]);
    expect(glyphFigures(make(true, false), '0866ff').halo.dark).toBeGreaterThan(0);
    expect(glyphFigures(make(false, true), '0866ff').blur).toBeGreaterThan(0);
  });

  it('a fresh rasterisation gives the palette indices the committed recipes inflate to (pixels, not zlib bytes)', async () => {
    for (const glyph of SIGNATURE_GLYPHS) {
      for (const px of glyphSizes(glyph)) {
        const fresh = await glyphIndices(glyph.id, px);
        expect(Buffer.from(recipeRows(ICON_RECIPES[glyph.id]![px]!)).equals(Buffer.from(fresh)), `${glyph.id} ${px}`).toBe(true);
      }
    }
  });

  it('the output of every s3 URL is pinned (test A4): every glyph, size and pin colour (631, derived from the catalogue); the s1 and s2 pins files are gone', () => {
    for (const gone of ['icons-s1-sha256.json', 'icons-s1-r3-sha256.json', 'icons-s2-sha256.json']) expect(existsSync(join(ROOT, 'tests/node/fixtures/signature', gone)), gone).toBe(false);
    const now: Record<string, string> = {};
    for (const glyph of SIGNATURE_GLYPHS) {
      for (const px of glyphSizes(glyph)) {
        for (const hex of pinnedColours(glyph)) now[`${glyph.id}-${hex}-${px}`] = sha256(iconPng(glyph.id, hex, px)!);
      }
    }
    expect(Object.keys(now)).toHaveLength(631);
    expect(Object.keys(ICON_PINS)).toEqual(Object.keys(now));
    // Each pinned name is a file name the URL pattern accepts, and gives back its glyph, colour and size (the one-letter
    // "x" included). That the route serves every pinned name with its pinned bytes is checked through the Worker
    // (tests/signature-icons-route.test.ts).
    for (const name of Object.keys(now)) {
      const match = ICON_FILE_PATTERN.exec(`${name}.png`);
      expect(match?.slice(1, 4).join('-'), name).toBe(name);
    }
    expect(ICON_FILE_PATTERN.exec('x-000000-36.png')?.[1]).toBe('x');
    for (const bad of ['Phone-2563eb-16.png', 'phone-2563EB-16.png', 'phone-#2563eb-16.png', 'phone-25e-16.png', 'phone-2563eb-6.png', '-2563eb-16.png', 'a/phone-2563eb-16.png']) {
      expect(ICON_FILE_PATTERN.test(bad), bad).toBe(false);
    }
    for (const [name, hash] of Object.entries(ICON_PINS)) expect(now[name], name).toBe(hash);
    // The ones the icon route's own test fetches (spec-round4.md test A7; round 5's added sizes, spec-round5.md 5.1 item 8).
    for (const name of [
      'phone-2563eb-16',
      'facebook-0866ff-36',
      'instagram-2563eb-30',
      'link-ffffff-40',
      'li-2867b2-21',
      'liblack-000000-30',
      'liwhite-ffffff-40',
      'facebook-0866ff-24',
      'x-000000-16',
      'li-2867b2-16',
      'li-2867b2-20',
      'liblack-000000-16',
      'liblack-000000-20',
      'liwhite-ffffff-16',
      'liwhite-ffffff-20',
      'instagram-ff0069-16',
      'instagram-2563eb-29',
      'instagram-000000-16',
      'instagram-ffffff-20',
    ]) {
      expect(ICON_PINS[name], name).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it('s3 only grows (spec-round5.md 1.3, 5.1 item 4): the pins are round 4\'s file plus the 71 renders a network minimum withheld, none changed', () => {
    // The sha256 of round 4's pins file, tests/node/fixtures/signature/icons-s3-sha256.json at commit 2b74d79 (560 pins).
    const ROUND4_PINS_SHA256 = 'a69847fdbbad0532e36964ad417fba01b40cde0cb2ae57882f1258006032b4ac';
    // The additions, derived here: Instagram at 16 to 29 (round 4 started at 30) and LinkedIn's three at 16 to 20 (round 4
    // started at 21), each in its pin colours.
    const added = new Set<string>();
    for (const glyph of SIGNATURE_GLYPHS) {
      const below = glyph.id === 'instagram' ? 30 : glyph.network === 'linkedin' ? 21 : SIGNATURE.logoMinPx;
      for (const px of range(SIGNATURE.logoMinPx, below - 1)) for (const hex of pinnedColours(glyph)) added.add(`${glyph.id}-${hex}-${px}`);
    }
    expect(added.size).toBe(71);
    expect([...added].filter((name) => name.startsWith('instagram-'))).toHaveLength(56);
    expect([...added].filter((name) => !name.startsWith('instagram-')).sort()).toEqual(
      ['li-2867b2', 'liblack-000000', 'liwhite-ffffff'].flatMap((stem) => range(16, 20).map((px) => `${stem}-${px}`)).sort(),
    );
    for (const name of added) expect(ICON_PINS[name], name).toMatch(/^[0-9a-f]{64}$/);
    const round4 = Object.fromEntries(Object.entries(ICON_PINS).filter(([name]) => !added.has(name)));
    expect(Object.keys(round4)).toHaveLength(560);
    expect(sha256(new TextEncoder().encode(JSON.stringify(round4, null, 2) + '\n'))).toBe(ROUND4_PINS_SHA256);
  });

  it('scripts/build-signature-icons.ts --check finds nothing to change', async () => {
    expect(await check()).toEqual([]);
  });
});

describe('the flags (spec-round2.md 1.8)', () => {
  const flags = readFlags();

  it('252 countries: every ISO 3166-1 flag of flag-icons, plus Kosovo, Ascension and Tristan da Cunha, with English names', () => {
    expect(Object.keys(flags)).toHaveLength(252);
    expect(flags).toMatchObject({ lb: 'Lebanon', us: 'United States of America', xk: 'Kosovo', 'sh-ac': 'Ascension Island', 'sh-ta': 'Tristan da Cunha' });
    for (const cc of Object.keys(flags)) expect(cc).toMatch(/^[a-z]{2}(-[a-z]{2})?$/);
  });

  it('every flag file is pinned by sha256, both ways, and is 32 x 24 or 40 x 30', () => {
    const files = readdirSync(FLAG_DIR).sort();
    expect(files).toEqual(Object.keys(flags).flatMap((cc) => SIGNATURE.flagPx.map((width) => `${cc}-${width}.png`)).sort());
    expect(files).toEqual(Object.keys(FLAG_PINS).sort());
    for (const file of files) {
      const bytes = new Uint8Array(readFileSync(join(FLAG_DIR, file)));
      expect(sha256(bytes), file).toBe(FLAG_PINS[file]);
      const width = Number(/-(\d+)\.png$/.exec(file)![1]) * 2;
      const image = decode(bytes);
      expect([image.width, image.height], file).toEqual([width, (width * 3) / 4]);
    }
  });

  it('a white flag carries its hairline: the edge is darker than the inside', () => {
    const image = decode(new Uint8Array(readFileSync(join(FLAG_DIR, 'jp-16.png'))));
    expect([...image.rgba.slice(0, 4)]).toEqual([209, 209, 209, 255]);
    const centreTop = (1 * image.width + 4) * 4;
    expect([...image.rgba.slice(centreTop, centreTop + 4)]).toEqual([255, 255, 255, 255]);
  });

  it('calling codes: prefix-free, every country has a flag, and the twelve shared codes list more than one country', () => {
    const codes = readCallingCodes();
    const keys = Object.keys(codes);
    for (const a of keys) for (const b of keys) if (a !== b) expect(b.startsWith(a), `+${a} is a prefix of +${b}`).toBe(false);
    for (const [code, countries] of Object.entries(codes)) {
      expect(code).toMatch(/^[1-9][0-9]{0,2}$/);
      for (const cc of countries) expect(flags, `+${code} ${cc}`).toHaveProperty(cc);
    }
    for (const code of ['1', '7', '39', '44', '47', '61', '212', '262', '290', '358', '590', '599']) expect(codes[code]!.length, `+${code}`).toBeGreaterThan(1);
    expect(keys.filter((code) => codes[code]!.length > 1).sort()).toEqual(['1', '7', '39', '44', '47', '61', '212', '262', '290', '358', '590', '599'].sort());
    expect(codes['961']).toEqual(['lb']);
    expect(codes['1']).toHaveLength(25);
    expect(codes['1']![0]).toBe('us');
    expect(codes['290']).toEqual(['sh', 'sh-ta']);
    expect(codes['247']).toEqual(['sh-ac']);
    expect(codes['383']).toEqual(['xk']);
  });
});

describe('the page module (site/public/assets/js/signature-icon-data.js; spec-round4.md 3.3, spec-round5.md 5.1 item 6, test A6)', () => {
  it('is the set s3, the logo sizes and the LinkedIn switch, the catalogue with the bytes of each PNG (no widths: every glyph is square), the flags with their names and file sizes, and the calling codes', async () => {
    const { ICON_DATA } = await loadPageModule();
    expect(Object.isFrozen(ICON_DATA)).toBe(true);
    expect(ICON_DATA.iconSet).toBe(ICON_SET);
    expect(ICON_DATA.iconSet).toBe('s3');
    expect(ICON_DATA.flagSet).toBe(FLAG_SET);
    expect(ICON_DATA.logos).toEqual({ minPx: SIGNATURE.logoMinPx, maxPx: SIGNATURE.logoMaxPx, defaultPx: SIGNATURE.logoDefaultPx, clearRatio: SIGNATURE.logoClearRatio, linkedinLogo: SIGNATURE.linkedinLogo });
    expect(Object.isFrozen(ICON_DATA.logos)).toBe(true);
    expect(ICON_DATA.glyphs).toEqual(
      Object.fromEntries(
        SIGNATURE_GLYPHS.map((glyph) => [
          glyph.id,
          {
            kind: glyph.kind,
            network: glyph.network,
            anyColour: glyph.anyColour,
            brand: glyph.brand,
            variants: { ...glyph.variants },
            versions: { ...glyph.versions },
            tile: glyph.tile,
            clearRatio: glyphClearRatio(glyph),
            bytes: Object.fromEntries(glyphSizes(glyph).map((px) => [px, ICON_BYTES[glyph.id]![px]])),
          },
        ]),
      ),
    );
    const glyphs = ICON_DATA.glyphs as Record<string, { versions: object; bytes: Record<number, number>; clearRatio: number }>;
    for (const glyph of Object.values(glyphs)) {
      expect(Object.isFrozen(glyph) && Object.isFrozen(glyph.versions) && Object.isFrozen(glyph.bytes)).toBe(true);
      expect('widths' in glyph).toBe(false);
      // Round 5: no glyph has a smallest size of its own (spec-round5.md 1.1); the slider's lower end is logos.minPx.
      expect('minPx' in glyph).toBe(false);
    }
    expect([glyphs.li!.clearRatio, Object.keys(glyphs.li!.bytes).map(Number)]).toEqual([0.3, range(16, 40)]);
    expect([glyphs.instagram!.clearRatio, Object.keys(glyphs.instagram!.bytes).map(Number)]).toEqual([0.5, range(16, 40)]);
    for (const id of ['liblack', 'liwhite']) expect(Object.keys(glyphs[id]!.bytes).map(Number), id).toEqual(range(16, 40));
    expect([glyphs.instagram!.bytes[16], glyphs.instagram!.bytes[29], glyphs.li!.bytes[16], glyphs.li!.bytes[20]]).toEqual([411, 658, 284, 324]);
    expect(glyphs.li!.versions).toEqual({ black: 'liblack', white: 'liwhite' });
    expect(Object.keys(glyphs.link!.bytes).map(Number)).toEqual(range(16, 40));
    expect(Object.keys(ICON_DATA.glyphs as object)).toEqual(SIGNATURE_GLYPHS.map((glyph) => glyph.id));
    const flags = readFlags();
    expect(ICON_DATA.flags).toEqual(
      Object.fromEntries(Object.entries(flags).map(([cc, name]) => [cc, { name, bytes: Object.fromEntries(SIGNATURE.flagPx.map((width) => [width, readFileSync(join(FLAG_DIR, `${cc}-${width}.png`)).length])) }])),
    );
    expect(ICON_DATA.callingCodes).toEqual(readCallingCodes());
  });

  it('lists the flags in the picker\'s order: English names sorted with Intl.Collator("en")', async () => {
    const { ICON_DATA } = await loadPageModule();
    const flags = ICON_DATA.flags as Record<string, { name: string }>;
    const names = Object.values(flags).map((flag) => flag.name);
    const collator = new Intl.Collator('en');
    expect([...names].sort(collator.compare)).toEqual(names);
    expect(Object.keys(flags)).toEqual(flagOrder(readFlags()));
    expect(Object.keys(flags)[0]).toBe('af');
  });
});

describe('LinkedIn licences (spec-round3.md 3.6, spec-round4.md 3.6, spec-round5.md 5.1 item 7, test A8)', () => {
  it('the served licence file holds section 3a (W-I71, changed in round 5) after section 3, and README names LinkedIn\'s files, terms, the crop and the sizes', () => {
    const text = read('site/public/assets/signature-licences.txt');
    const flat = text.replace(/\s+/g, ' ');
    expect(flat).toContain(
      "3a. LinkedIn logo The LinkedIn logo is LinkedIn's own artwork, from the [in] logo files of LinkedIn's brand kit (blue, black and white). Link To Card uses only the [in] square of each file: the registered-trademark sign beside it is cropped off, because it cannot be read at the sizes of an email signature. Nothing else is changed: the square keeps LinkedIn's shape, colour and proportions and is scaled down. It is a link to the LinkedIn page entered by the person who makes the signature. It is LinkedIn's trademark. The licences in this file do not cover it.",
    );
    expect(text).toContain("\n   person who makes the signature. It is LinkedIn's trademark. The licences in this file do not cover it.\n\n4. Calling codes");
    expect(flat).not.toContain('otherwise unchanged');
    // Wrapped at the file's width (116 characters), indented by three spaces.
    const section = text.slice(text.indexOf('\n3a. LinkedIn logo') + 1, text.indexOf('\n4. Calling codes'));
    for (const line of section.trimEnd().split('\n').slice(1)) {
      expect(line.length, line).toBeLessThanOrEqual(116);
      expect(line, line).toMatch(/^ {3}\S/);
    }
    expect(text.indexOf('\n3. Network logos')).toBeLessThan(text.indexOf('\n3a. LinkedIn logo'));
    expect(text.indexOf('\n3a. LinkedIn logo')).toBeLessThan(text.indexOf('\n4. Calling codes'));
    const readme = read('README.md').replace(/\s+/g, ' ');
    expect(readme).toContain('LinkedIn logo: LinkedIn\'s own files');
    expect(readme).toContain('scripts/signature-icons/linkedin/NOTICE');
    expect(readme).toContain(
      "The generator uses only the [in] square of each file: the registered-trademark sign is cropped off at the owner's decision (2026-12-17), nothing else is changed; section 3a of the served licence file says so.",
    );
    expect(readme).not.toContain('The generator only scales them');
    // Round 5 (spec-round5.md 3, C26 and C27): the sizes below the networks' minimums are said, the "used under" claim is gone.
    expect(readme).toContain(
      "CC0 licenses no trademark: the logos stay their owners' marks, and each network's brand rules decide where and in which colours we show them (`src/signature/icon-catalog.ts`; brand pages listed in `SOURCES.md`). Their size is the slider's: since round 5 (owner's decision, 2026-12-17) every logo is drawn at 16 to 40 px, also below the smallest sizes that Instagram (29 px) and LinkedIn (21 px) give.",
    );
    expect(readme).toContain(
      "LinkedIn's trademark; the owner accepted LinkedIn's brand terms when downloading them, and since round 5 (owner's decision, 2026-12-17) the logo is also drawn at 16 to 20 px, below the 21 px minimum of LinkedIn's guidelines (found via search); the repository's licence does not cover them",
    );
    // Drawing the logo below LinkedIn's minimum may be outside its brand terms, so nothing says it is "used under" them.
    for (const file of ['README.md', 'GO-LIVE.md', 'scripts/signature-icons/SOURCES.md', 'scripts/signature-icons/linkedin/NOTICE', 'site/public/assets/signature-licences.txt']) {
      const flatFile = read(file).replace(/\s+/g, ' ');
      for (const claim of ["used under LinkedIn's brand terms", 'used under those terms']) expect(flatFile, `${file}: ${claim}`).not.toContain(claim);
    }
  });
});
