// The pictures of the email signature tool (round 2, 2026-12-16; reports/email-signature-tool/spec-round2.md 1.1 to 1.8,
// 3.2, work order ICONS): the glyph catalogue (src/signature/icon-catalog.ts), the recipes the icon route assembles a PNG
// from (src/signature/icon-data.ts, src/signature/icon-png.ts), the static flags (site/public/assets/signature-flags/v1),
// and the page module that tells the page their sizes (site/public/assets/js/signature-icon-data.js).
//
// Sent emails point at these files for years, so what an "s1" icon URL or a "v1" flag file gives never changes: every
// byte is pinned by sha256 (fixtures/signature/icons-s1-sha256.json and flags-v1-sha256.json). A failing pin means a
// drawing, the rasteriser or the assembler changed: that belongs in a new set ("s2", "v2"), not in an edit of the pins.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import UPNG from '@pdf-lib/upng';
import { describe, expect, it } from 'vitest';
import { SIGNATURE } from '../../src/config';
import { FLAG_SET, ICON_FILE_PATTERN, ICON_SET, SIGNATURE_GLYPHS, colourAllowed, glyphById, glyphSizes, type SignatureGlyph } from '../../src/signature/icon-catalog';
import { ICON_BYTES, ICON_RECIPES } from '../../src/signature/icon-data';
import { iconPng } from '../../src/signature/icon-png';
import { check, flagOrder, glyphIndices, rasterGlyph, readCallingCodes, readFlags, recipeRows } from '../../scripts/build-signature-icons';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8');
const json = <T>(path: string): T => JSON.parse(read(path)) as T;
const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
const FLAG_DIR = join(ROOT, 'site/public/assets/signature-flags/v1');
const ICON_PINS = json<Record<string, string>>('tests/node/fixtures/signature/icons-s1-sha256.json');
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

describe('the glyph catalogue (spec-round2.md 1.2 and 1.3)', () => {
  it('has the 19 glyphs, in order, with their kinds, brand colours, variants and plates', () => {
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
    ]);
    for (const glyph of SIGNATURE_GLYPHS) {
      expect(glyph.id, glyph.id).toMatch(/^[a-z][a-z0-9]{0,15}$/);
      expect(glyphById(glyph.id)).toBe(glyph);
      expect(Object.isFrozen(glyph) && Object.isFrozen(glyph.variants) && Object.isFrozen(glyph.source), glyph.id).toBe(true);
    }
    expect(glyphById('nope')).toBeUndefined();
    expect(glyphById('constructor')).toBeUndefined();
    expect([ICON_SET, FLAG_SET]).toEqual(['s1', 'v1']);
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
    });
    for (const glyph of SIGNATURE_GLYPHS) expect(existsSync(join(ROOT, 'scripts/signature-icons', glyph.source.set, glyph.source.file.split('/').pop()!)), glyph.id).toBe(true);
    for (const licence of ['simple-icons/LICENSE.md', 'material-symbols/LICENSE', 'flag-icons/LICENSE', 'libphonenumber-js/LICENSE', 'libphonenumber-js/LICENSE.Apache', 'SOURCES.md']) {
      expect(existsSync(join(ROOT, 'scripts/signature-icons', licence)), licence).toBe(true);
    }
    // An MIT notice is kept as written: the vendored file is libphonenumber-js 1.13.18's LICENSE byte for byte
    // (author's address included), and the served licence file carries the same text, indented by three spaces.
    const mit = read('scripts/signature-icons/libphonenumber-js/LICENSE');
    expect(createHash('sha256').update(mit).digest('hex')).toBe('ea6fc5fe0f905c5fdedd8f160f1dd73ce739004fc5f35656b35258aea126dbde');
    const indented = mit.split('\n').map((line) => (line ? `   ${line}` : '')).join('\n');
    expect(read('site/public/assets/signature-licences.txt')).toContain(indented);
  });

  it('sizes: contact glyphs follow the text size, the logos and our link icon the logo size; a colour is allowed by policy only', () => {
    expect(SIGNATURE.contactIconPx).toEqual([14, 16, 18]);
    expect(SIGNATURE.socialIconPx).toEqual([30, 36, 42]);
    expect(SIGNATURE.flagPx).toEqual([16, 20]);
    expect(SIGNATURE.iconContrastMin).toBe(3);
    // Instagram's minimum is 29 px: no logo size is smaller.
    expect(Math.min(...SIGNATURE.socialIconPx)).toBeGreaterThanOrEqual(29);
    for (const glyph of SIGNATURE_GLYPHS) expect(glyphSizes(glyph), glyph.id).toEqual(glyph.kind === 'contact' ? SIGNATURE.contactIconPx : SIGNATURE.socialIconPx);
    const g = (id: string): SignatureGlyph => glyphById(id)!;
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
  it('there is a recipe for every glyph and size, and nothing else; ICON_BYTES is the length of the PNG in any colour', () => {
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

  it('each PNG decodes to 2x its size; every visible pixel is exactly the colour (two-tone: the colour mixed with white); alpha is within 8 of the drawing', async () => {
    const mix = (c: number, w: number): number => Math.round((c * (255 - w)) / 255 + w);
    for (const glyph of SIGNATURE_GLYPHS) {
      for (const px of glyphSizes(glyph)) {
        const raster = await rasterGlyph(glyph.id, px);
        for (const hex of ['0f766e', glyph.brand ?? '767676']) {
          const rgb = [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16));
          const allowed = new Set((glyph.plate === null ? [0] : [0, 85, 170, 255]).map((w) => rgb.map((c) => mix(c, w)).join(',')));
          const image = decode(iconPng(glyph.id, hex, px)!);
          expect([image.width, image.height], `${glyph.id} ${px}`).toEqual([px * 2, px * 2]);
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

  it('a fresh rasterisation gives the palette indices the committed recipes inflate to (pixels, not zlib bytes)', async () => {
    for (const glyph of SIGNATURE_GLYPHS) {
      for (const px of glyphSizes(glyph)) {
        const fresh = await glyphIndices(glyph.id, px);
        expect(Buffer.from(recipeRows(ICON_RECIPES[glyph.id]![px]!)).equals(Buffer.from(fresh)), `${glyph.id} ${px}`).toBe(true);
      }
    }
  });

  it('the output of every s1 URL is pinned: every glyph, size and allowed colour of the pins, and nothing else in the file', () => {
    const now: Record<string, string> = {};
    for (const glyph of SIGNATURE_GLYPHS) {
      for (const px of glyphSizes(glyph)) {
        for (const hex of pinnedColours(glyph)) now[`${glyph.id}-${hex}-${px}`] = sha256(iconPng(glyph.id, hex, px)!);
      }
    }
    expect(Object.keys(now).sort()).toEqual(Object.keys(ICON_PINS).sort());
    // Each pinned name is a file name the URL pattern accepts, and gives back its glyph, colour and size (the one-letter
    // "x" included).
    for (const name of Object.keys(now)) {
      const match = ICON_FILE_PATTERN.exec(`${name}.png`);
      expect(match?.slice(1, 4).join('-'), name).toBe(name);
    }
    expect(ICON_FILE_PATTERN.exec('x-000000-36.png')?.[1]).toBe('x');
    for (const bad of ['Phone-2563eb-16.png', 'phone-2563EB-16.png', 'phone-#2563eb-16.png', 'phone-25e-16.png', 'phone-2563eb-6.png', '-2563eb-16.png', 'a/phone-2563eb-16.png']) {
      expect(ICON_FILE_PATTERN.test(bad), bad).toBe(false);
    }
    for (const [name, hash] of Object.entries(ICON_PINS)) expect(now[name], name).toBe(hash);
    // The four the icon route's own test pins too (work order SERVER).
    for (const name of ['phone-2563eb-16', 'facebook-0866ff-36', 'instagram-2563eb-30', 'link-ffffff-42']) expect(ICON_PINS[name], name).toMatch(/^[0-9a-f]{64}$/);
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
  it('is the catalogue with the bytes of each PNG, the flags with their names and file sizes, and the calling codes', async () => {
    const { ICON_DATA } = await loadPageModule();
    expect(Object.isFrozen(ICON_DATA)).toBe(true);
    expect(ICON_DATA.iconSet).toBe(ICON_SET);
    expect(ICON_DATA.flagSet).toBe(FLAG_SET);
    expect(ICON_DATA.glyphs).toEqual(
      Object.fromEntries(
        SIGNATURE_GLYPHS.map((glyph) => [
          glyph.id,
          { kind: glyph.kind, anyColour: glyph.anyColour, brand: glyph.brand, variants: { ...glyph.variants }, bytes: Object.fromEntries(glyphSizes(glyph).map((px) => [px, ICON_BYTES[glyph.id]![px]])) },
        ]),
      ),
    );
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
