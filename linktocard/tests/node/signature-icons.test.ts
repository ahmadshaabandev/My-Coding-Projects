// The pictures of the email signature tool (round 2, 2026-12-16; reports/email-signature-tool/spec-round2.md 1.1 to 1.8,
// 3.2, work order ICONS): the glyph catalogue (src/signature/icon-catalog.ts), the recipes the icon route assembles a PNG
// from (src/signature/icon-data.ts, src/signature/icon-png.ts), the static flags (site/public/assets/signature-flags/v1),
// and the page module that tells the page their sizes (site/public/assets/js/signature-icon-data.js).
//
// Sent emails point at these files for years, so what an "s1" icon URL or a "v1" flag file gives never changes: every
// byte is pinned by sha256 (fixtures/signature/icons-s1-sha256.json and flags-v1-sha256.json). A failing pin means a
// drawing, the rasteriser or the assembler changed: that belongs in a new set ("s2", "v2"), not in an edit of the pins.
//
// Round 3 (2026-12-17; reports/email-signature-tool/spec-round3.md 1.1, 1.2, 3.1 to 3.4, tests A1 to A8): LinkedIn's
// logo from LinkedIn's own files (scripts/signature-icons/linkedin/), every logo size of the slider (16 to 40, never
// below a network's minimum), and the page module's new fields. The round 2 pins file stays byte for byte as it was;
// fixtures/signature/icons-s1-r3-sha256.json pins everything round 3 adds.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import UPNG from '@pdf-lib/upng';
import { describe, expect, it } from 'vitest';
import { SIGNATURE } from '../../src/config';
import {
  FLAG_SET,
  ICON_FILE_PATTERN,
  ICON_SET,
  SIGNATURE_GLYPHS,
  colourAllowed,
  glyphById,
  glyphClearRatio,
  glyphMinPx,
  glyphServed,
  glyphSizes,
  glyphWidth,
  type SignatureGlyph,
} from '../../src/signature/icon-catalog';
import { ICON_BYTES, ICON_RECIPES } from '../../src/signature/icon-data';
import { iconPng } from '../../src/signature/icon-png';
import { check, decodeRgbaPng, flagOrder, glyphIndices, rasterGlyph, readCallingCodes, readFlags, recipeRows } from '../../scripts/build-signature-icons';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8');
const json = <T>(path: string): T => JSON.parse(read(path)) as T;
const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
const FLAG_DIR = join(ROOT, 'site/public/assets/signature-flags/v1');
const ICON_PINS = json<Record<string, string>>('tests/node/fixtures/signature/icons-s1-sha256.json');
const ICON_PINS_R3 = json<Record<string, string>>('tests/node/fixtures/signature/icons-s1-r3-sha256.json');
const LINKEDIN_DIR = join(ROOT, 'scripts/signature-icons/linkedin');
/** spec-round3.md 1.1, measured on the owner's files: sha256, size, the [in] box's right edge and the registered mark's box. */
const LINKEDIN_FILES = {
  linkedin: { file: 'LI-In-Bug.png', sha256: '3c0149f26168b5fe0f43e68664abe40341a6443b3cd435d18a73e12f64f8b600', width: 635, height: 540, brand: '2867b2', boxRight: 537, mark: { x0: 560, x1: 635, y0: 466, y1: 540 } },
  linkedinblack: { file: 'InBug-Black.png', sha256: 'b80ab65537aad1b5013da98fe82d1c36c1bb4ca896fe7829a880cc5f307693ca', width: 840, height: 779, brand: '000000', boxRight: 780, mark: { x0: 798, x1: 840, y0: 627, y1: 669 } },
  linkedinwhite: { file: 'InBug-White.png', sha256: 'ed22a5ab46c171e3449708ff34923de7298da00ac204c7f85444db05bf888791', width: 840, height: 779, brand: 'ffffff', boxRight: 780, mark: { x0: 798, x1: 840, y0: 627, y1: 669 } },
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

describe('the glyph catalogue (spec-round2.md 1.2 and 1.3, spec-round3.md 1.1 and 3.2)', () => {
  it('has the 22 glyphs, in order: round 2\'s 19 unchanged, then LinkedIn\'s three, with their kinds, brand colours, variants and plates', () => {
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
      ['linkedin', 'social', false, '2867b2', {}, null],
      ['linkedinblack', 'social', false, '000000', {}, null],
      ['linkedinwhite', 'social', false, 'ffffff', {}, null],
    ]);
    for (const glyph of SIGNATURE_GLYPHS) {
      expect(glyph.id, glyph.id).toMatch(/^[a-z][a-z0-9]{0,15}$/);
      expect(glyphById(glyph.id)).toBe(glyph);
      expect(Object.isFrozen(glyph) && Object.isFrozen(glyph.variants) && Object.isFrozen(glyph.versions) && Object.isFrozen(glyph.source), glyph.id).toBe(true);
      if (glyph.art) expect(Object.isFrozen(glyph.art), glyph.id).toBe(true);
    }
    expect(glyphById('nope')).toBeUndefined();
    expect(glyphById('constructor')).toBeUndefined();
    expect([ICON_SET, FLAG_SET]).toEqual(['s1', 'v1']);
  });

  it('round 3: every glyph has its network, other versions, raster source and light-tile rule (spec-round3.md 3.2)', () => {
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
      linkedin: ['linkedin', { black: 'linkedinblack', white: 'linkedinwhite' }, { width: 635, height: 540, sha256: LINKEDIN_FILES.linkedin.sha256 }, 'forbidden'],
      linkedinblack: ['linkedin', {}, { width: 840, height: 779, sha256: LINKEDIN_FILES.linkedinblack.sha256 }, 'forbidden'],
      linkedinwhite: ['linkedin', {}, { width: 840, height: 779, sha256: LINKEDIN_FILES.linkedinwhite.sha256 }, 'forbidden'],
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
      link: 'own/own/link.svg s1 ours',
      x: 'simple-icons/icons/x.svg 16.41.0 CC0-1.0',
      facebook: 'simple-icons/icons/facebook.svg 16.41.0 CC0-1.0',
      instagram: 'simple-icons/icons/instagram.svg 16.41.0 CC0-1.0',
      github: 'simple-icons/icons/github.svg 16.41.0 CC0-1.0',
      tiktok: 'simple-icons/icons/tiktok.svg 16.41.0 CC0-1.0',
      whatsapp: 'simple-icons/icons/whatsapp.svg 16.41.0 CC0-1.0',
      telegram: 'simple-icons/icons/telegram.svg 16.41.0 CC0-1.0',
      pinterest: 'simple-icons/icons/pinterest.svg 16.41.0 CC0-1.0',
      threads: 'simple-icons/icons/threads.svg 16.41.0 CC0-1.0',
      linkedin: "linkedin/linkedin/LI-In-Bug.png LinkedIn brand kit, given by the owner 2026-12-17 LinkedIn trademark; LinkedIn brand terms (accepted by the owner); not covered by the repository's licence",
      linkedinblack: "linkedin/linkedin/InBug-Black.png LinkedIn brand kit, given by the owner 2026-12-17 LinkedIn trademark; LinkedIn brand terms (accepted by the owner); not covered by the repository's licence",
      linkedinwhite: "linkedin/linkedin/InBug-White.png LinkedIn brand kit, given by the owner 2026-12-17 LinkedIn trademark; LinkedIn brand terms (accepted by the owner); not covered by the repository's licence",
    });
    for (const glyph of SIGNATURE_GLYPHS) expect(existsSync(join(ROOT, 'scripts/signature-icons', glyph.source.set, glyph.source.file.split('/').pop()!)), glyph.id).toBe(true);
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

  it('sizes (spec-round3.md 1.2): contact glyphs follow the text size; logos and our link icon every slider size and round 2\'s, never below the network\'s minimum', () => {
    expect(SIGNATURE.contactIconPx).toEqual([14, 16, 18]);
    expect(SIGNATURE.socialIconPx).toEqual([30, 36, 42]);
    expect(SIGNATURE.flagPx).toEqual([16, 20]);
    expect(SIGNATURE.iconContrastMin).toBe(3);
    expect([SIGNATURE.logoMinPx, SIGNATURE.logoMaxPx, SIGNATURE.logoDefaultPx]).toEqual([16, 40, 36]);
    expect(SIGNATURE.logoNetworkMinPx).toEqual({ instagram: 30, linkedin: 22, facebook: 16 });
    expect([SIGNATURE.logoClearRatio, SIGNATURE.logoNetworkClearRatio]).toEqual([0.5, { linkedin: 1 }]);
    expect(SIGNATURE.linkedinLogo).toBe(true);
    const range = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i);
    const table: Record<string, number[]> = {};
    for (const id of ['office', 'phone', 'mobile', 'chat', 'fax', 'email', 'web', 'calendar', 'pin']) table[id] = [14, 16, 18];
    for (const id of ['link', 'x', 'facebook', 'github', 'tiktok', 'whatsapp', 'telegram', 'pinterest', 'threads']) table[id] = [...range(16, 40), 42];
    table.instagram = [...range(30, 40), 42];
    for (const id of LINKEDIN_IDS) table[id] = [...range(22, 40), 42];
    expect(Object.fromEntries(SIGNATURE_GLYPHS.map((glyph) => [glyph.id, [...glyphSizes(glyph)]]))).toEqual(table);
    expect(SIGNATURE_GLYPHS.reduce((sum, glyph) => sum + glyphSizes(glyph).length, 0)).toBe(333);
    // Round 2's sizes are all still there (existing URLs keep their meaning).
    for (const glyph of SIGNATURE_GLYPHS.slice(0, 19)) for (const px of glyph.kind === 'contact' ? SIGNATURE.contactIconPx : SIGNATURE.socialIconPx) expect(glyphSizes(glyph), `${glyph.id} ${px}`).toContain(px);
    const g = (id: string): SignatureGlyph => glyphById(id)!;
    expect(SIGNATURE_GLYPHS.map((glyph) => [glyph.id, glyphMinPx(glyph), glyphClearRatio(glyph)]).filter(([, min, ratio]) => min !== 0 || ratio !== 0.5)).toEqual([
      ...['office', 'phone', 'mobile', 'chat', 'fax', 'email', 'web', 'calendar', 'pin'].map((id) => [id, 0, 0]),
      ['facebook', 16, 0.5],
      ['instagram', 30, 0.5],
      ...LINKEDIN_IDS.map((id) => [id, 22, 1]),
    ]);
    // Widths: square, or LinkedIn's aspect ratio rounded up (spec-round3.md 1.1).
    expect([22, 24, 30, 36, 40, 42].map((px) => glyphWidth(g('linkedin'), px))).toEqual([26, 29, 36, 43, 48, 50]);
    for (const id of ['linkedinblack', 'linkedinwhite']) expect([22, 24, 30, 36, 40, 42].map((px) => glyphWidth(g(id), px)), id).toEqual([24, 26, 33, 39, 44, 46]);
    expect(glyphWidth(g('x'), 24)).toBe(24);
    expect(glyphWidth(g('phone'), 14)).toBe(14);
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

describe('the recipes and iconPng (spec-round2.md 3.2)', () => {
  it('there is a recipe for every glyph and size (333), and nothing else; ICON_BYTES is the length of the PNG in any colour', () => {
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
  });

  it('each PNG decodes to 2x its width and height; every visible pixel is exactly the colour (two-tone: the colour mixed with white); alpha is within 8 of the drawing', async () => {
    const mix = (c: number, w: number): number => Math.round((c * (255 - w)) / 255 + w);
    for (const glyph of SIGNATURE_GLYPHS) {
      for (const px of glyphSizes(glyph)) {
        const raster = await rasterGlyph(glyph.id, px);
        expect([raster.width, raster.height], `${glyph.id} ${px}`).toEqual([2 * glyphWidth(glyph, px), 2 * px]);
        for (const hex of ['0f766e', glyph.brand ?? '767676']) {
          const rgb = [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16));
          const allowed = new Set((glyph.plate === null ? [0] : [0, 85, 170, 255]).map((w) => rgb.map((c) => mix(c, w)).join(',')));
          const image = decode(iconPng(glyph.id, hex, px)!);
          expect([image.width, image.height], `${glyph.id} ${px}`).toEqual([2 * glyphWidth(glyph, px), 2 * px]);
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

  it('LinkedIn: the committed files are the owner\'s, one colour each; nothing else of the brand kit is in the repository; NOTICE says whose they are', () => {
    expect(readdirSync(LINKEDIN_DIR).sort()).toEqual(['InBug-Black.png', 'InBug-White.png', 'LI-In-Bug.png', 'NOTICE']);
    for (const id of LINKEDIN_IDS) {
      const facts = LINKEDIN_FILES[id];
      const bytes = new Uint8Array(readFileSync(join(LINKEDIN_DIR, facts.file)));
      expect(sha256(bytes), facts.file).toBe(facts.sha256);
      expect(glyphById(id)!.art, id).toEqual({ width: facts.width, height: facts.height, sha256: facts.sha256 });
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
        '2026-12-17. They are used under those terms, only to draw the LinkedIn logo of the email signature tool',
        '(scripts/build-signature-icons.ts). The licence of this repository does not cover them.',
        '',
      ].join('\n'),
    );
  });

  it('LinkedIn renders: the file scaled (within 9 of a float area average), transparent right of the artwork, the registered mark kept', () => {
    for (const id of LINKEDIN_IDS) {
      const facts = LINKEDIN_FILES[id];
      const source = decode(new Uint8Array(readFileSync(join(LINKEDIN_DIR, facts.file))));
      const W = facts.width;
      const H = facts.height;
      for (const px of glyphSizes(glyphById(id)!)) {
        const image = decode(iconPng(id, facts.brand, px)!);
        const Hd = 2 * px;
        const scale = H / Hd; // source pixels per device pixel
        expect(image.width, `${id} ${px}`).toBe(2 * Math.ceil((px * W) / H));
        let worst = 0;
        for (let j = 0; j < Hd; j++) {
          for (let i = 0; i < image.width; i++) {
            const [x0, x1, y0, y1] = [i * scale, (i + 1) * scale, j * scale, (j + 1) * scale];
            let sum = 0;
            for (let y = Math.floor(y0); y < Math.min(H, Math.ceil(y1)); y++) {
              const wy = Math.min(y1, y + 1) - Math.max(y0, y);
              for (let x = Math.floor(x0); x < Math.min(W, Math.ceil(x1)); x++) sum += source.rgba[(y * W + x) * 4 + 3]! * wy * (Math.min(x1, x + 1) - Math.max(x0, x));
            }
            worst = Math.max(worst, Math.abs(image.rgba[(j * image.width + i) * 4 + 3]! - sum / (scale * scale)));
          }
        }
        expect(worst, `${id} ${px}`).toBeLessThanOrEqual(9);
        // The columns right of the artwork (under 2 device pixels) are transparent.
        for (let i = Math.ceil((Hd * W) / H); i < image.width; i++) {
          for (let j = 0; j < Hd; j++) expect(image.rgba[(j * image.width + i) * 4 + 3], `${id} ${px} column ${i}`).toBe(0);
        }
      }
      // At 40 px the registered mark (right of the [in] box) still has visible pixels.
      const image = decode(iconPng(id, facts.brand, 40)!);
      const s = 80 / H;
      let mark = 0;
      for (let j = Math.floor(facts.mark.y0 * s); j < Math.ceil(facts.mark.y1 * s); j++) {
        for (let i = Math.max(Math.floor(facts.mark.x0 * s), Math.ceil(facts.boxRight * s)); i < Math.ceil(facts.mark.x1 * s); i++) if (image.rgba[(j * image.width + i) * 4 + 3]! > 0) mark += 1;
      }
      expect(mark, id).toBeGreaterThan(3);
    }
  });

  it('a fresh rasterisation gives the palette indices the committed recipes inflate to (pixels, not zlib bytes)', async () => {
    for (const glyph of SIGNATURE_GLYPHS) {
      for (const px of glyphSizes(glyph)) {
        const fresh = await glyphIndices(glyph.id, px);
        expect(Buffer.from(recipeRows(ICON_RECIPES[glyph.id]![px]!)).equals(Buffer.from(fresh)), `${glyph.id} ${px}`).toBe(true);
      }
    }
  });

  it('the output of every s1 URL is pinned: every glyph, size and allowed colour of the pins, in the round 2 file or the round 3 file, never both', () => {
    // The round 2 file is byte for byte as at 8a00dc1: round 3 only adds a second file.
    expect(sha256(readFileSync(join(ROOT, 'tests/node/fixtures/signature/icons-s1-sha256.json')))).toBe('4192d68d8df4577becbc94922ad391ccebdfa23e83402e5c663648529b51c7cf');
    const now: Record<string, string> = {};
    for (const glyph of SIGNATURE_GLYPHS) {
      for (const px of glyphSizes(glyph)) {
        for (const hex of pinnedColours(glyph)) now[`${glyph.id}-${hex}-${px}`] = sha256(iconPng(glyph.id, hex, px)!);
      }
    }
    expect(Object.keys(ICON_PINS)).toHaveLength(138);
    expect(Object.keys(ICON_PINS_R3).filter((name) => name in ICON_PINS)).toEqual([]);
    expect(Object.keys(now).sort()).toEqual([...Object.keys(ICON_PINS), ...Object.keys(ICON_PINS_R3)].sort());
    // Round 3's file holds every LinkedIn render and every new size.
    for (const id of LINKEDIN_IDS) for (const px of glyphSizes(glyphById(id)!)) expect(ICON_PINS_R3, `${id} ${px}`).toHaveProperty(`${id}-${LINKEDIN_FILES[id].brand}-${px}`);
    expect(ICON_PINS_R3).toHaveProperty('x-000000-24');
    expect(ICON_PINS_R3).toHaveProperty('link-2563eb-17');
    // Each pinned name is a file name the URL pattern accepts, and gives back its glyph, colour and size (the one-letter
    // "x" included). That the route still serves every round 2 name with its pinned bytes is checked through the Worker
    // (tests/signature-icons-route.test.ts).
    for (const name of Object.keys(now)) {
      const match = ICON_FILE_PATTERN.exec(`${name}.png`);
      expect(match?.slice(1, 4).join('-'), name).toBe(name);
    }
    expect(ICON_FILE_PATTERN.exec('x-000000-36.png')?.[1]).toBe('x');
    for (const bad of ['Phone-2563eb-16.png', 'phone-2563EB-16.png', 'phone-#2563eb-16.png', 'phone-25e-16.png', 'phone-2563eb-6.png', '-2563eb-16.png', 'a/phone-2563eb-16.png']) {
      expect(ICON_FILE_PATTERN.test(bad), bad).toBe(false);
    }
    for (const [name, hash] of Object.entries({ ...ICON_PINS, ...ICON_PINS_R3 })) expect(now[name], name).toBe(hash);
    // The four the icon route's own test pins too (work order SERVER), and round 3's (spec-round3.md test A7).
    for (const name of ['phone-2563eb-16', 'facebook-0866ff-36', 'instagram-2563eb-30', 'link-ffffff-42', 'x-000000-42']) expect(ICON_PINS[name], name).toMatch(/^[0-9a-f]{64}$/);
    for (const name of ['x-000000-24', 'linkedin-2867b2-36', 'linkedinblack-000000-22', 'linkedinwhite-ffffff-40']) expect(ICON_PINS_R3[name], name).toMatch(/^[0-9a-f]{64}$/);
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

describe('the page module (site/public/assets/js/signature-icon-data.js)', () => {
  it('is the logo sizes and the LinkedIn switch, the catalogue with the bytes and CSS width of each PNG, the flags with their names and file sizes, and the calling codes', async () => {
    const { ICON_DATA } = await loadPageModule();
    expect(Object.isFrozen(ICON_DATA)).toBe(true);
    expect(ICON_DATA.iconSet).toBe(ICON_SET);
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
            minPx: glyphMinPx(glyph),
            clearRatio: glyphClearRatio(glyph),
            bytes: Object.fromEntries(glyphSizes(glyph).map((px) => [px, ICON_BYTES[glyph.id]![px]])),
            widths: Object.fromEntries(glyphSizes(glyph).map((px) => [px, glyphWidth(glyph, px)])),
          },
        ]),
      ),
    );
    const glyphs = ICON_DATA.glyphs as Record<string, { versions: object; bytes: object; widths: Record<number, number> }>;
    for (const glyph of Object.values(glyphs)) expect(Object.isFrozen(glyph) && Object.isFrozen(glyph.versions) && Object.isFrozen(glyph.bytes) && Object.isFrozen(glyph.widths)).toBe(true);
    expect(glyphs.linkedin!.widths[22]).toBe(26);
    expect(glyphs.linkedinblack!.widths[24]).toBe(26);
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

describe('round 3 licences (spec-round3.md 1.1 and 3.6, test A8)', () => {
  it('the served licence file holds section 3a (W-I71) after section 3, and README names LinkedIn\'s files and terms', () => {
    const text = read('site/public/assets/signature-licences.txt');
    const flat = text.replace(/\s+/g, ' ');
    expect(flat).toContain(
      "3a. LinkedIn logo The LinkedIn logo is LinkedIn's own artwork (the [in] logo files of LinkedIn's brand kit, in blue, black and white), scaled down by Link To Card and otherwise unchanged, as a link to the LinkedIn page entered by the person who makes the signature. It is LinkedIn's trademark, used under LinkedIn's brand terms. The licences in this file do not cover it.",
    );
    expect(text.indexOf('\n3. Network logos')).toBeLessThan(text.indexOf('\n3a. LinkedIn logo'));
    expect(text.indexOf('\n3a. LinkedIn logo')).toBeLessThan(text.indexOf('\n4. Calling codes'));
    const readme = read('README.md').replace(/\s+/g, ' ');
    expect(readme).toContain('LinkedIn logo: LinkedIn\'s own files');
    expect(readme).toContain('scripts/signature-icons/linkedin/NOTICE');
  });
});
