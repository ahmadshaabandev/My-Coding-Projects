// Email signature tool, lane 1 (build spec 8.2): the size meter of site/public/assets/js/signature-meter.js, imported as
// Node imports it. Its numbers are exact arithmetic (UTF-8 bytes, quoted-printable, base64 as MIME carries it) or the
// visitor's own numbers; the per-email figures follow the table of 4.1, and a string with hidden Word or Outlook data
// gets no per-email and no yearly figure. Thresholds come from SIGNATURE (src/config.ts).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SIGNATURE } from '../../src/config';
// @ts-expect-error - a plain browser module without types
import * as meter from '../../site/public/assets/js/signature-meter.js';
// @ts-expect-error - a plain browser module without types
import * as core from '../../site/public/assets/js/signature-core.js';
// @ts-expect-error - a plain browser module without types
import { ICON_DATA } from '../../site/public/assets/js/signature-icon-data.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const fixture = (name: string): string => readFileSync(join(ROOT, 'tests/node/fixtures/signature/core', name), 'utf8');
const limits = SIGNATURE;
const P = SIGNATURE.mimeHeaderBytes;
const KB = 1024;

describe('signature-meter: bytes (4.1)', () => {
  it('utf8Bytes counts as TextEncoder does', () => {
    for (const text of ['', 'abc', '\u00E9', '\u20AC', '\u{1F600}', 'a\u00E9\u20AC\u{1F600}', String.fromCharCode(0xd800), `x${String.fromCharCode(0xdc00)}y`, 'x'.repeat(10_000)]) {
      expect(meter.utf8Bytes(text), JSON.stringify(text).slice(0, 20)).toBe(new TextEncoder().encode(text).length);
    }
    expect(meter.utf8Bytes('\u00E9')).toBe(2);
    expect(meter.utf8Bytes('\u20AC')).toBe(3);
    expect(meter.utf8Bytes('\u{1F600}')).toBe(4);
  });

  it('qpBytes gives the pinned values of 4.1 and the measured sizes of the two side fixtures', () => {
    expect(meter.qpBytes('a=b')).toBe(5);
    expect(meter.qpBytes('a'.repeat(75))).toBe(75);
    expect(meter.qpBytes('a'.repeat(76))).toBe(79);
    expect(meter.qpBytes('\u00E9')).toBe(6);
    expect(meter.qpBytes('ab \ncd')).toBe(9);
    expect(meter.qpBytes('ab\r\ncd')).toBe(6);
    expect(meter.qpBytes('')).toBe(0);
    // Round 4's structure (spec-round4.md 2, polish 1; polish 3: the boxes fixture has a disclaimer, so its layout is in
    // the one-column wrapper): 2,653 and 4,737 characters, "=" written as "=3D" and the soft line breaks.
    expect(meter.qpBytes(fixture('side.small.html'))).toBe(2873);
    expect(meter.qpBytes(fixture('side.boxes.html'))).toBe(5124);
  });

  it('base64WireBytes is base64 in lines of 76 characters with CR LF (research experiment c)', () => {
    expect(meter.base64WireBytes(40000)).toBe(54740);
    expect(meter.base64WireBytes(40960)).toBe(56054);
    expect(meter.base64WireBytes(0)).toBe(0);
    expect(meter.base64WireBytes(57)).toBe(78);
    expect(meter.base64WireBytes(58)).toBe(84);
  });

  it('dataUriBytes counts the decoded bytes of a base64 data: URI, white space ignored', () => {
    expect(meter.dataUriBytes('data:image/png;base64,QUJD')).toBe(3);
    expect(meter.dataUriBytes('data:image/png;base64,QUI=')).toBe(2);
    expect(meter.dataUriBytes('data:image/png;base64,QQ==')).toBe(1);
    expect(meter.dataUriBytes('data:image/png;base64,QUI')).toBe(2);
    expect(meter.dataUriBytes('DATA:image/JPEG;BASE64,QUJD\r\nREVG\n R0g=')).toBe(8);
    expect(meter.dataUriBytes('data:image/png;name=a.png;base64,')).toBe(0);
    const bytes = Uint8Array.from({ length: 4000 }, (_, i) => (i * 37) % 256);
    const base64 = Buffer.from(bytes).toString('base64').replace(/.{76}/g, '$&\n');
    expect(meter.dataUriBytes(`data:image/gif;base64,${base64}`)).toBe(4000);
    for (const refused of ['data:image/png,QUJD', 'data:image/png;base64,QU*D', 'data:image/png;base64,Q=UJ', 'https://example.com/a.png', '', null, 42]) {
      expect(meter.dataUriBytes(refused), String(refused)).toBeNull();
    }
  });

  it('meterKind: pictures inside the email are embedded, remote ones either', () => {
    expect(['data', 'cid', 'relative', 'remote'].map(meter.meterKind)).toEqual(['embedded', 'embedded', 'embedded', 'either']);
  });
});

describe('signature-meter: measure (4.1, 4.5)', () => {
  const html = fixture('side.small.html');
  const text = 'Alex Example\nSales Manager, Example Co';
  const base = meter.qpBytes(html) + meter.qpBytes(text);
  const wire = (n: number): number => meter.base64WireBytes(n) + P;

  it('no picture: one figure, mode none', () => {
    const m = meter.measure({ html, text, dataUris: [], hiddenBytes: 0, images: [] }, limits);
    expect(m).toEqual({
      chars: 2653, htmlBytes: 2653, textBytes: text.length, htmlWire: 2873, textWire: meter.qpBytes(text), imageBytes: 0, unmeasuredImages: 0,
      picturesInside: 0, picturesMaybe: 0, minPerEmail: base, maxPerEmail: base, mode: 'none', comparable: true, hiddenBytes: 0,
    });
  });

  it('the "Made with Link To Card" line (spec-round6.md 2.14): the meter measures it, and differs by exactly its bytes', () => {
    // The tool's example, as the page builds it: with the line (the default) and without it.
    const sides = ['on', 'off'].map((state) => {
      const norm = core.normalizeFields({ ...core.EXAMPLE_FIELDS, made_with: state }, limits);
      return { html: core.buildSignature(norm.data, norm.options) as string, text: core.buildPlainText(norm.data, norm.options) as string };
    });
    const [on, off] = sides as [{ html: string; text: string }, { html: string; text: string }];
    const rows = on.html.slice(off.html.length - '</table>'.length, -'</table>'.length);
    expect(off.html.slice(0, -'</table>'.length) + rows + '</table>').toBe(on.html);
    expect(rows).toContain('Made with Link To Card');
    const lineText = on.text.slice(off.text.length);
    expect(lineText).toBe('\n\nMade with Link To Card: https://linktocard.com/');
    const [mOn, mOff] = [on, off].map((s) => meter.measure({ html: s.html, text: s.text, dataUris: [], hiddenBytes: 0, images: [] }, limits));
    expect(mOn!.chars - mOff!.chars).toBe(rows.length);
    expect(mOn!.htmlBytes - mOff!.htmlBytes).toBe(meter.utf8Bytes(rows));
    expect(mOn!.textBytes - mOff!.textBytes).toBe(meter.utf8Bytes(lineText));
    // The default signature (side, Arial, medium, no picture): 424 bytes of HTML and 49 of plain text.
    expect([meter.utf8Bytes(rows), meter.utf8Bytes(lineText)]).toEqual([424, 49]);
    // On the wire each part is coded as quoted-printable, so the per-email figure grows by the line's coded size.
    expect(mOn!.minPerEmail - mOff!.minPerEmail).toBe(meter.qpBytes(on.html) - meter.qpBytes(off.html) + meter.qpBytes(on.text) - meter.qpBytes(off.text));
    expect(mOn!.mode).toBe(mOff!.mode);
  });

  it('BUILD, delivery mailapp or hosted outside Thunderbird (either): both figures', () => {
    const m = meter.measure({ html, text, dataUris: [], hiddenBytes: 0, images: [{ bytes: 3900, kind: 'either' }] }, limits);
    expect(m).toMatchObject({ imageBytes: 3900, picturesInside: 0, picturesMaybe: wire(3900), minPerEmail: base, maxPerEmail: base + wire(3900), mode: 'either' });
  });

  it('BUILD, hosted in Thunderbird (linked): one figure, no picture bytes in it', () => {
    const m = meter.measure({ html, text, dataUris: [], hiddenBytes: 0, images: [{ bytes: 3900, kind: 'linked' }] }, limits);
    expect(m).toMatchObject({ imageBytes: 3900, picturesInside: 0, picturesMaybe: 0, minPerEmail: base, maxPerEmail: base, mode: 'linked' });
  });

  it('BUILD inline and SHRINK data: (embedded): the data: URI is taken out of the HTML before quoted-printable, and counted once', () => {
    const uri = `data:image/png;base64,${'QUJD'.repeat(500)}`;
    const withPicture = html.replace('https://example.com/logo-128.png', uri);
    const m = meter.measure({ html: withPicture, text, dataUris: [uri], hiddenBytes: 0, images: [{ bytes: meter.dataUriBytes(uri), kind: 'embedded' }] }, limits);
    expect(m.chars).toBe(withPicture.length);
    expect(m.htmlWire).toBe(meter.qpBytes(withPicture.replace(uri, '')));
    expect(m).toMatchObject({ imageBytes: 1500, picturesInside: wire(1500), picturesMaybe: 0, mode: 'embedded' });
    expect(m.minPerEmail).toBe(m.htmlWire + m.textWire + wire(1500));
    expect(m.maxPerEmail).toBe(m.minPerEmail);
    // The same URI twice in the HTML is taken out twice.
    const twice = meter.measure({ html: withPicture + withPicture, text: '', dataUris: [uri, uri], hiddenBytes: 0, images: [] }, limits);
    expect(twice.htmlWire).toBe(meter.qpBytes((withPicture + withPicture).split(uri).join('')));
  });

  it('takes a data: URI out of a pasted source that spells it differently from dataUris (wrapped base64, mixed case)', () => {
    const payload = 'QUJD'.repeat(60);
    const uri = `data:image/png;base64,${payload}`;
    const wrapped = `Data:Image/PNG;Base64,${payload.slice(0, 76)}\r\n${payload.slice(76, 152)}\n ${payload.slice(152)}`;
    const source = `<p><img src="${wrapped}" width="60" alt="a"><img src=${uri} alt="b"><img src="data:image/gif;base64,R0lG" alt="c"></p>`;
    const m = meter.measure({ html: source, text: '', dataUris: [uri, uri], hiddenBytes: 0, images: [] }, limits);
    // Both pictures leave the HTML; a data: URI that is not one of dataUris stays.
    expect(m.htmlWire).toBe(meter.qpBytes('<p><img src="" width="60" alt="a"><img src= alt="b"><img src="data:image/gif;base64,R0lG" alt="c"></p>'));
  });

  it('SHRINK cid:, relative or remote without the file: counted as not measured and left out of the sums', () => {
    const m = meter.measure({ html, text, dataUris: [], hiddenBytes: 0, images: [{ bytes: null, kind: 'embedded' }, { bytes: null, kind: 'either' }] }, limits);
    expect(m).toMatchObject({ imageBytes: 0, unmeasuredImages: 2, picturesInside: 0, picturesMaybe: 0, minPerEmail: base, maxPerEmail: base, mode: 'either' });
  });

  it('mixtures: embedded and either add to their own sums; linked to neither', () => {
    const images = [{ bytes: 1000, kind: 'embedded' }, { bytes: 2000, kind: 'either' }, { bytes: 4000, kind: 'linked' }, { bytes: null, kind: 'embedded' }];
    const m = meter.measure({ html, text, dataUris: [], hiddenBytes: 0, images }, limits);
    expect(m).toMatchObject({ imageBytes: 7000, unmeasuredImages: 1, picturesInside: wire(1000), picturesMaybe: wire(2000), minPerEmail: base + wire(1000), maxPerEmail: base + wire(1000) + wire(2000), mode: 'either' });
    expect(meter.measure({ html, text, dataUris: [], hiddenBytes: 0, images: images.slice(0, 1).concat(images.slice(2)) }, limits).mode).toBe('embedded');
    // A kind the meter does not know is counted as either: never "no storage" by mistake.
    expect(meter.measure({ html, text, dataUris: [], hiddenBytes: 0, images: [{ bytes: 10, kind: 'hosted' }] }, limits)).toMatchObject({ mode: 'either', picturesMaybe: wire(10) });
  });

  it('hidden Word or Outlook data: not comparable, no per-email figure, so no yearly figure either', () => {
    const m = meter.measure({ html, text, dataUris: [], hiddenBytes: 40_000, images: [{ bytes: 3900, kind: 'embedded' }] }, limits);
    expect(m).toMatchObject({ comparable: false, minPerEmail: null, maxPerEmail: null, hiddenBytes: 40_000, picturesInside: wire(3900) });
    expect(meter.perYear(m.minPerEmail, 50, 230, limits)).toBeNull();
    expect(meter.perYear(m.maxPerEmail, 50, 230, limits)).toBeNull();
  });
});

describe('signature-meter: the year, the mailbox, the bands (4.2, 4.3)', () => {
  it('perYear and shareOfMailbox use the visitor\'s numbers only inside the limits', () => {
    expect(meter.perYear(2000, 50, 230, limits)).toBe(2000 * 50 * 230);
    expect(meter.perYear(2000, SIGNATURE.maxEmailsPerDay, SIGNATURE.maxDaysPerYear, limits)).toBe(2000 * SIGNATURE.maxEmailsPerDay * SIGNATURE.maxDaysPerYear);
    for (const [bytes, perDay, days] of [[2000, null, 230], [2000, 50, null], [null, 50, 230], [2000, 0, 230], [2000, SIGNATURE.maxEmailsPerDay + 1, 230], [2000, 50, SIGNATURE.maxDaysPerYear + 1], [2000, 50, 0], [-1, 50, 230], [2000, '50', 230], [2000, Number.NaN, 230]]) {
      expect(meter.perYear(bytes, perDay, days, limits), `${bytes} ${perDay} ${days}`).toBeNull();
    }
    expect(meter.shareOfMailbox(1024 ** 3, 1, limits)).toBe(1);
    expect(meter.shareOfMailbox(1024 ** 3, 4, limits)).toBe(0.25);
    for (const [bytes, gb] of [[1000, null], [1000, 0], [1000, SIGNATURE.maxMailboxGb + 1], [null, 15], [1000, '15']]) {
      expect(meter.shareOfMailbox(bytes, gb, limits), `${bytes} ${gb}`).toBeNull();
    }
  });

  it('band: good up to and including the first edge, warn up to and including the second, heavy above', () => {
    expect(meter.band(SIGNATURE.htmlGoodChars, SIGNATURE.htmlGoodChars, SIGNATURE.htmlHeavyChars)).toBe('good');
    expect(meter.band(SIGNATURE.htmlGoodChars + 1, SIGNATURE.htmlGoodChars, SIGNATURE.htmlHeavyChars)).toBe('warn');
    expect(meter.band(SIGNATURE.htmlHeavyChars, SIGNATURE.htmlGoodChars, SIGNATURE.htmlHeavyChars)).toBe('warn');
    expect(meter.band(SIGNATURE.htmlHeavyChars + 1, SIGNATURE.htmlGoodChars, SIGNATURE.htmlHeavyChars)).toBe('heavy');
    expect(meter.band(0, 10, 20)).toBe('good');
  });

  const measured = (images: Array<{ bytes: number | null; kind: string }>) => meter.measure({ html: 'x'.repeat(6000), text: '', dataUris: [], hiddenBytes: 0, images }, limits);

  it('budget without a picture: the HTML row and the width row only', () => {
    expect(meter.budget(measured([]), { widthPx: 274, perImageBytes: [] }, limits)).toEqual([
      { id: 'html', index: null, value: 6000, band: 'warn' },
      { id: 'width', index: null, value: 274, band: 'good' },
    ]);
    expect(meter.budget(measured([]), { widthPx: SIGNATURE.maxWidthPx + 1, perImageBytes: [] }, limits)[1]).toEqual({ id: 'width', index: null, value: SIGNATURE.maxWidthPx + 1, band: 'warn' });
    expect(meter.budget(measured([]), { widthPx: null, perImageBytes: [] }, limits)[1]).toEqual({ id: 'width', index: null, value: null, band: null });
  });

  it('budget with a picture inside each email (or maybe inside): picture rows and the per-email row', () => {
    const m = measured([{ bytes: 12 * KB, kind: 'embedded' }]);
    expect(meter.budget(m, { widthPx: 300, perImageBytes: [12 * KB] }, limits)).toEqual([
      { id: 'html', index: null, value: 6000, band: 'warn' },
      { id: 'image', index: 0, value: 12 * KB, band: 'warn' },
      { id: 'images', index: null, value: 12 * KB, band: 'good' },
      { id: 'per-email', index: null, value: m.maxPerEmail, band: 'good' },
      { id: 'width', index: null, value: 300, band: 'good' },
    ]);
    const heavy = measured([{ bytes: 90 * KB, kind: 'either' }, { bytes: 60 * KB, kind: 'either' }]);
    const rows = meter.budget(heavy, { widthPx: 300, perImageBytes: [90 * KB, 60 * KB] }, limits);
    expect(rows.map((r: { id: string; band: string }) => [r.id, r.band])).toEqual([['html', 'warn'], ['image', 'heavy'], ['image', 'heavy'], ['images', 'heavy'], ['per-email', 'heavy'], ['width', 'good']]);
  });

  it('budget with a linked picture: picture rows, no per-email row', () => {
    const m = measured([{ bytes: 4 * KB, kind: 'linked' }]);
    expect(meter.budget(m, { widthPx: 300, perImageBytes: [4 * KB] }, limits).map((r: { id: string }) => r.id)).toEqual(['html', 'image', 'images', 'width']);
  });

  it('budget with a picture that is not measured: value and band null, never good', () => {
    const m = measured([{ bytes: null, kind: 'either' }, { bytes: 4 * KB, kind: 'embedded' }]);
    expect(meter.budget(m, { widthPx: 300, perImageBytes: [null, 4 * KB] }, limits)).toEqual([
      { id: 'html', index: null, value: 6000, band: 'warn' },
      { id: 'image', index: 0, value: null, band: null },
      { id: 'image', index: 1, value: 4 * KB, band: 'good' },
      { id: 'images', index: null, value: null, band: null },
      { id: 'per-email', index: null, value: null, band: null },
      { id: 'width', index: null, value: 300, band: 'good' },
    ]);
    // Hidden data: no per-email figure, so no per-email row.
    const hidden = meter.measure({ html: 'x', text: '', dataUris: [], hiddenBytes: 10, images: [{ bytes: 100, kind: 'embedded' }] }, limits);
    expect(meter.budget(hidden, { widthPx: null, perImageBytes: [100] }, limits).map((r: { id: string }) => r.id)).toEqual(['html', 'image', 'images', 'width']);
  });
});

describe('signature-meter: icons, logos and flags (spec-round2.md 1.15)', () => {
  const sized = (images: Array<{ bytes: number | null; kind: string }>) => meter.measure({ html: 'x'.repeat(3000), text: 'x', dataUris: [], hiddenBytes: 0, images }, limits);

  it('budget counts iconBytes in "all pictures" without a row of its own; icons alone bring the total and per-email rows', () => {
    // Three icons (308, 240 and 959 bytes) as linked pictures the mail app may copy in ("either"), no picture of the visitor's.
    const icons = [{ bytes: 308, kind: 'either' }, { bytes: 240, kind: 'either' }, { bytes: 959, kind: 'either' }];
    const m = sized(icons);
    expect(m.imageBytes).toBe(308 + 240 + 959);
    expect(m.mode).toBe('either');
    expect(m.maxPerEmail - m.minPerEmail).toBe(icons.reduce((sum, icon) => sum + meter.base64WireBytes(icon.bytes) + limits.mimeHeaderBytes, 0));
    expect(meter.budget(m, { widthPx: 300, perImageBytes: [], iconBytes: 1507 }, limits)).toEqual([
      { id: 'html', index: null, value: 3000, band: 'good' },
      { id: 'images', index: null, value: 1507, band: 'good' },
      { id: 'per-email', index: null, value: m.maxPerEmail, band: 'good' },
      { id: 'width', index: null, value: 300, band: 'good' },
    ]);
    // With the visitor's picture: one row for it, the icons in the total.
    const both = sized([{ bytes: 12 * KB, kind: 'either' }, ...icons]);
    expect(meter.budget(both, { widthPx: 300, perImageBytes: [12 * KB], iconBytes: 1507 }, limits)).toEqual([
      { id: 'html', index: null, value: 3000, band: 'good' },
      { id: 'image', index: 0, value: 12 * KB, band: 'warn' },
      { id: 'images', index: null, value: 12 * KB + 1507, band: 'good' },
      { id: 'per-email', index: null, value: both.maxPerEmail, band: 'good' },
      { id: 'width', index: null, value: 300, band: 'good' },
    ]);
    // Thunderbird keeps linked pictures as links: no per-email row.
    const linked = sized(icons.map((icon) => ({ ...icon, kind: 'linked' })));
    expect(meter.budget(linked, { widthPx: 300, perImageBytes: [], iconBytes: 1507 }, limits).map((r: { id: string }) => r.id)).toEqual(['html', 'images', 'width']);
    // No icon bytes, or a value that is not a byte count: as before.
    for (const iconBytes of [0, -1, Number.NaN, '1507', undefined]) {
      expect(meter.budget(sized([]), { widthPx: 300, perImageBytes: [], iconBytes }, limits).map((r: { id: string }) => r.id), String(iconBytes)).toEqual(['html', 'width']);
    }
  });

  it('rounds 3 to 5: counts the logos actually written, at the slider\'s size E, LinkedIn\'s [in] square and a white version (spec-round5.md 1.1, B3)', () => {
    const data = {
      name: 'Alex', social: [
        { id: 'linkedin', name: 'LinkedIn', href: 'https://www.linkedin.com/in/alex' }, { id: 'x', name: 'X', href: 'https://x.com/alex' },
        { id: 'instagram', name: 'Instagram', href: 'https://www.instagram.com/alex' }, { id: 'github', name: 'GitHub', href: 'https://github.com/alex' },
      ],
    };
    const options = { socialStyle: 'icons', logoPx: 19, iconContrastMin: limits.iconContrastMin, logoDark: { x: 'white' } };
    // Every logo is drawn, and counted, at the slider's 19, LinkedIn's and Instagram's included (round 4 raised the row to 30).
    const pictures = core.signaturePictures(data, options) as Array<{ src: string; bytes: number }>;
    expect(pictures.map((p) => p.src.replace('https://linktocard.com/i/s3/', ''))).toEqual(['li-2867b2-19.png', 'x-ffffff-19.png', 'instagram-ff0069-19.png', 'github-181717-19.png']);
    const exact = ICON_DATA.glyphs.li.bytes[19] + ICON_DATA.glyphs.x.bytes[19] + ICON_DATA.glyphs.instagram.bytes[19] + ICON_DATA.glyphs.github.bytes[19];
    expect(pictures.every((p) => typeof p.bytes === 'number' && p.bytes > 0)).toBe(true);
    expect(pictures.reduce((sum, p) => sum + p.bytes, 0)).toBe(exact);
    const m = sized(pictures.map((p) => ({ bytes: p.bytes, kind: 'either' })));
    expect(m.imageBytes).toBe(exact);
    expect(m.unmeasuredImages).toBe(0);
    expect(m.maxPerEmail - m.minPerEmail).toBe(pictures.reduce((sum, p) => sum + meter.base64WireBytes(p.bytes) + limits.mimeHeaderBytes, 0));
    // Another size is another file with its own bytes.
    expect(core.signaturePictures(data, { ...options, logoPx: 40 }).map((p: { bytes: number }) => p.bytes)).toEqual([
      ICON_DATA.glyphs.li.bytes[40], ICON_DATA.glyphs.x.bytes[40], ICON_DATA.glyphs.instagram.bytes[40], ICON_DATA.glyphs.github.bytes[40],
    ]);
    // At the slider's 16: Instagram's logo is counted with its bytes (411, spec-round5.md 1.3), LinkedIn's [in] at 16 too;
    // a stray logoMin changes nothing (spec-round5.md 1.2).
    const at16 = core.signaturePictures(data, { ...options, logoPx: 16 }) as Array<{ src: string; bytes: number }>;
    expect(core.signaturePictures(data, { ...options, logoPx: 16, logoMin: { instagram: 'word' } })).toEqual(at16);
    expect(at16.map((p) => p.src.replace('https://linktocard.com/i/s3/', ''))).toEqual(['li-2867b2-16.png', 'x-ffffff-16.png', 'instagram-ff0069-16.png', 'github-181717-16.png']);
    expect(at16[2]!.bytes).toBe(411);
    expect(at16.map((p) => p.bytes)).toEqual([ICON_DATA.glyphs.li.bytes[16], ICON_DATA.glyphs.x.bytes[16], 411, ICON_DATA.glyphs.github.bytes[16]]);
    expect(sized(at16.map((p) => ({ bytes: p.bytes, kind: 'either' }))).imageBytes).toBe(ICON_DATA.glyphs.li.bytes[16] + ICON_DATA.glyphs.x.bytes[16] + 411 + ICON_DATA.glyphs.github.bytes[16]);
  });
});

describe('signature-meter: units (4.1)', () => {
  it('formatBytes: bytes under 1,024, KB with one decimal under 1,048,576, else MB', () => {
    const table: Array<[number, string]> = [
      [0, '0 bytes'], [1, '1 byte'], [1023, '1,023 bytes'], [1024, '1.0 KB'], [1536, '1.5 KB'], [55_026, '53.7 KB'], [1_048_575, '1.0 MB'],
      [1_048_576, '1.0 MB'], [15 * 1024 * 1024, '15.0 MB'], [1234.6, '1.2 KB'], [Number.NaN, '0 bytes'], [-5, '0 bytes'],
      [1500 * 1024 * 1024, '1,500.0 MB'],
    ];
    for (const [n, expected] of table) expect(meter.formatBytes(n), String(n)).toBe(expected);
  });

  it('formatCount: thousands separators', () => {
    expect(meter.formatCount(0)).toBe('0');
    expect(meter.formatCount(1798)).toBe('1,798');
    expect(meter.formatCount(10_000)).toBe('10,000');
    expect(meter.formatCount(1_234_567)).toBe('1,234,567');
  });

  it('formatPercent: the number of percent without the sign, never an exponent', () => {
    const table: Array<[number, string]> = [
      [0, '0'], [0.5, '50'], [0.123, '12'], [0.0123, '1.2'], [0.01, '1'], [0.0022, '0.22'], [0.000_004_23, '0.00042'], [1e-9, '0.0000001'], [12.5, '1,250'],
    ];
    for (const [fraction, expected] of table) expect(meter.formatPercent(fraction), String(fraction)).toBe(expected);
    expect(meter.formatPercent(Number.NaN)).toBe('');
  });
});
