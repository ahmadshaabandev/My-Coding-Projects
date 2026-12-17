// The email signature tool's invariants that need more than one lane (spec 8.5, the finishing step): the builder of
// lane 1 against the HTML engine of lane 2a, the preview of lanes 1 and 2b, and the page's sentences of lane 3 against
// the codes of lanes 1 and 2b. The HTML engine is built in memory, as signature-html.test.ts builds it.
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SIGNATURE } from '../../src/config';
import { BROWSER_BUNDLES, bundleBrowserCode } from '../../scripts/build-browser-bundles.mts';
import type * as EngineModule from '../../site/src-browser/signature-html';
import { SIGNATURE_FILES } from './helpers/production-switches';
// @ts-expect-error - a plain browser module without types
import * as core from '../../site/public/assets/js/signature-core.js';
// @ts-expect-error - a plain browser module without types
import * as meter from '../../site/public/assets/js/signature-meter.js';
// @ts-expect-error - a plain browser module without types
import * as lint from '../../site/public/assets/js/signature-lint.js';
// @ts-expect-error - a plain browser module without types
import * as pipeline from '../../site/public/assets/js/signature-shrink.js';
// @ts-expect-error - a plain browser module without types
import * as look from '../../site/public/assets/js/signature-look.js';
// @ts-expect-error - a plain browser module without types
import { CODE_IDS, MESSAGES } from '../../site/public/assets/js/signature-messages.js';

type Engine = typeof EngineModule;
type Finding = { rule: string; severity: 'error' | 'warn' | 'info'; count: number; fix: string | null };

const ROOT = join(__dirname, '..', '..');
const JS = join(ROOT, 'site', 'public', 'assets', 'js');
const LIMITS = SIGNATURE;
const HTML_BUNDLE = BROWSER_BUNDLES.find((bundle) => bundle.out.endsWith('/signature-html.js'))!;
const PNG_BUNDLE = BROWSER_BUNDLES.find((bundle) => bundle.out.endsWith('/signature-png.js'))!;
const scratch = mkdtempSync(join(tmpdir(), 'ltc-signature-invariants-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

let engine: Engine;
const bundles: Record<string, string> = {};
beforeAll(async () => {
  for (const bundle of [HTML_BUNDLE, PNG_BUNDLE]) bundles[bundle.out] = (await bundleBrowserCode(bundle)).code;
  const out = join(scratch, 'signature-html.js');
  writeFileSync(out, bundles[HTML_BUNDLE.out]);
  engine = (await import(pathToFileURL(out).href)) as Engine;
});

const u32be = (n: number): number[] => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const chunk = (type: string, data: Uint8Array): Buffer => {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  return Buffer.concat([Buffer.from(u32be(data.length)), body, Buffer.from(u32be(crc32(body)))]);
};
/** A flat RGBA PNG of width x height as a data: URI: twice the 64 x 32 it is shown at. */
function flatPng(width: number, height: number): string {
  const raw = new Uint8Array((width * 4 + 1) * height);
  const ihdr = new Uint8Array([...u32be(width), ...u32be(height), 8, 6, 0, 0, 0]);
  const bytes = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', new Uint8Array(0))]);
  return `data:image/png;base64,${bytes.toString('base64')}`;
}
const INLINE_PNG = flatPng(128, 64);

/** Every field filled, with fictional values; the https addresses are what the preview must not keep. */
const FULL: Record<string, string> = {
  ...core.EXAMPLE_FIELDS, extra: 'Mon to Fri, 9 to 5', phone_label: 'T', mobile_label: 'M', mobile: '+1 555 0101',
  website: 'https://example.com/', address: '1 Example Street\nSpringfield', map_url: 'https://maps.example.com/?q=1',
  social_linkedin: 'https://linkedin.com/in/alex-example', social_x: 'x.com/alexexample', social_github: 'github.com/alexexample',
  social_instagram: 'instagram.com/alexexample', social_whatsapp: '+961 3 123 456', whatsapp_show: 'both', social_telegram: '@alex_example',
  social_pinterest: 'pinterest.com/alexexample', social_snapchat: 'snapchat.com/add/alexexample', social_website: 'on', fax: '+1 555 0199', booking: 'https://cal.example.com/alex',
  social_custom_label: 'Blog', social_custom_url: 'https://blog.example.com', cta_text: 'Book a call', cta_url: 'https://example.com/call',
  disclaimer: 'This email is for the person it is addressed to.\nExample Co, registered in Springfield.', name_font: 'georgia', font: 'system',
};
/** Flags before the numbers and after the name (spec-round2.md 1.8), or none. */
const FLAGS: Record<string, Record<string, string>> = {
  off: {},
  on: { flags: 'on', flag_phone: 'us', flag_mobile: 'ca', flag_whatsapp: 'lb', flag_fax: 'us', flag_place: 'name', flag_place_country: 'lb' },
};
const SOCIAL_STYLES = ['text', 'boxes', 'icons'];
const CONTACT_MARKS = ['none', 'labels', 'icons'];
const DELIVERIES: Record<string, { mailApp: string; image: null | Record<string, unknown> }> = {
  none: { mailApp: 'any', image: null },
  hosted: { mailApp: 'any', image: { delivery: 'hosted', url: 'https://example.com/logo-128.png', dataUri: '', width: 64, height: 32, alt: 'Example Co' } },
  mailapp: { mailApp: 'gmail', image: { delivery: 'mailapp', url: '', dataUri: '', width: 64, height: 32, alt: 'Example Co' } },
  inline: { mailApp: 'thunderbird', image: { delivery: 'inline', url: '', dataUri: INLINE_PNG, width: 64, height: 32, alt: 'Example Co' } },
};

function built(fields: Record<string, string>, template: string, socialStyle: string, delivery: string, cta = 'link', marks = 'none', flags = 'off') {
  const { mailApp, image } = DELIVERIES[delivery];
  const { data, options, errors } = core.normalizeFields({ ...fields, ...FLAGS[flags], mail_app: mailApp, template, social_style: socialStyle, contact_marks: marks, cta_style: cta, image }, LIMITS);
  expect(errors, `${template} ${socialStyle} ${delivery}`).toEqual([]);
  return { data, options, html: core.buildSignature(data, options) as string };
}

/** What the page reports for a signature: analyse(), the meter, then lint() (5.3). */
async function findings(html: string): Promise<Finding[]> {
  const analysis = await pipeline.analyse(html, { engine, limits: LIMITS, pictureMarker: core.PICTURE_MARKER, files: {}, iconHosts: ['linktocard.com'] });
  expect(analysis.ok).toBe(true);
  const model = analysis.model as EngineModule.SigModel;
  const measurement = meter.measure({
    html: analysis.baselineHtml, text: analysis.baselineText, dataUris: model.dataUris, hiddenBytes: analysis.hiddenBytes,
    images: model.images.map((image) => ({ bytes: image.bytes, kind: meter.meterKind(image.kind) })),
  }, LIMITS);
  return lint.lint(model, measurement, LIMITS) as Finding[];
}

const source = (file: string): string => readFileSync(join(JS, file), 'utf8');
/** Every quoted code ('kebab-case') on the lines of `text` that match `line`. */
function literals(text: string, line: RegExp): string[] {
  const found = new Set<string>();
  for (const row of text.split('\n').filter((r) => line.test(r))) {
    for (const match of row.matchAll(/'([a-z0-9-]+)'/g)) found.add(match[1]);
  }
  return [...found].sort();
}
const hasMessage = (id: string): boolean => Object.prototype.hasOwnProperty.call(MESSAGES, id);

describe('signature tool: the builder invariant (8.5)', () => {
  it('serialize(sanitize(buildSignature(...))) is the builder output, for every layout, social style, delivery, contact mark and flag choice', () => {
    let checked = 0;
    for (const [fields, marksList, flagsList] of [[{ ...core.EXAMPLE_FIELDS }, ['none'], ['off']], [FULL, CONTACT_MARKS, Object.keys(FLAGS)]] as const) {
      for (const template of core.TEMPLATES as string[]) {
        for (const socialStyle of SOCIAL_STYLES) {
          for (const cta of ['link', 'button']) {
            for (const delivery of Object.keys(DELIVERIES)) {
              for (const marks of marksList) {
                for (const flags of flagsList) {
                  const { html } = built(fields, template, socialStyle, delivery, cta, marks, flags);
                  expect(html.length).toBeGreaterThan(0);
                  const sanitized = engine.sanitize(html, LIMITS, { pictureMarker: core.PICTURE_MARKER });
                  expect(engine.serialize(sanitized), `${template} ${socialStyle} ${cta} ${delivery} ${marks} ${flags}`).toBe(html);
                  checked += 1;
                }
              }
            }
          }
        }
      }
    }
    // The example: 5 layouts x 3 social styles x 2 calls to action x 4 deliveries; FULL also x 3 contact marks x flags on and off.
    expect(checked).toBe(5 * 3 * 2 * 4 + 5 * 3 * 2 * 4 * 3 * 2);
  });

  it('a font change is not a content difference (layer 1), and every font gives the builder invariant (spec-round2.md 1.15)', () => {
    const base = built(FULL, 'side', 'icons', 'hosted', 'link', 'icons', 'on');
    const clean = (html: string) => engine.sanitize(html, LIMITS, { pictureMarker: core.PICTURE_MARKER });
    for (const font of Object.keys(core.FONTS)) {
      for (const nameFont of ['same', 'times']) {
        const html = core.buildSignature(base.data, { ...base.options, font, nameFont, nameWeight: 'regular' }) as string;
        expect(engine.serialize(clean(html)), `${font} ${nameFont}`).toBe(html);
        // Layer 1 compares words, links and pictures: a font change passes it, and layer 2 (the rendered runs) catches it.
        expect(engine.sameContent(clean(base.html), clean(html)), `${font} ${nameFont}`).toEqual([]);
      }
    }
  });

  it('lint finds nothing above "info" in the example and the full data with delivery hosted and mailapp, and exactly L4 with inline', async () => {
    let checked = 0;
    for (const [fields, marksList] of [[{ ...core.EXAMPLE_FIELDS }, ['none']], [FULL, CONTACT_MARKS]] as const) {
      for (const template of core.TEMPLATES as string[]) {
        for (const socialStyle of SOCIAL_STYLES) {
          for (const delivery of ['hosted', 'mailapp', 'inline']) {
            for (const marks of marksList) {
              const { html } = built(fields, template, socialStyle, delivery, 'link', marks, fields === FULL ? 'on' : 'off');
              const serious = (await findings(html)).filter((f) => f.severity !== 'info').map((f) => f.rule);
              // The compact layout has no picture slot (3.3), so its inline signature holds no data: picture.
              const expected = delivery === 'inline' && template !== 'compact' ? ['L4'] : [];
              expect(serious, `${template} ${socialStyle} ${delivery} ${marks}`).toEqual(expected);
              checked += 1;
            }
          }
        }
      }
    }
    expect(checked).toBe(5 * 3 * 3 + 5 * 3 * 3 * 3);
  });

  it('rounds 3 to 5: the invariant holds and lint finds nothing above "info" at the slider\'s ends and an odd size, with LinkedIn\'s [in] square, every logo at the slider\'s size, stray minimum choices and dark choices (spec-round3.md 1.6, spec-round5.md 1.1)', async () => {
    const LOGOS = { ...FULL, social_threads: 'threads.net/@alexexample', social_tiktok: 'tiktok.com/@alexexample' };
    const CONTACT = new Set(Object.values(core.CONTACT_GLYPHS as Record<string, string>));
    // The second set holds round 4's minimum choices as an old form might still send them: they change nothing (spec-round5.md 1.2).
    const CHOICES: Array<Record<string, string>> = [
      {},
      { logo_min_instagram: 'word', logo_min_linkedin: 'word', logo_dark_x: 'white', logo_dark_linkedin: 'white', logo_dark_instagram: 'white', logo_dark_tiktok: 'white' },
      { logo_dark_x: 'word', logo_dark_threads: 'word', logo_dark_pinterest: 'word', logo_dark_github: 'white' },
    ];
    let checked = 0;
    for (const template of core.TEMPLATES as string[]) {
      for (const px of ['16', '23', '40']) {
        for (const colour of ['brand', 'black']) {
          for (const choices of CHOICES) {
            const { html } = built({ ...LOGOS, social_icon_px: px, icon_colour: colour, ...choices }, template, 'icons', 'hosted', 'link', 'icons', 'on');
            const where = `${template} ${px} ${colour} ${JSON.stringify(choices)}`;
            // Every logo at the slider's size E, LinkedIn's and Instagram's included (spec-round5.md 1.1): read from the
            // logo pictures (every picture of ours that is not a contact icon).
            const sizes = [...html.matchAll(/\/i\/s3\/([a-z]+)-[0-9a-f]{6}-(\d+)\.png/g)].filter((m) => !CONTACT.has(m[1]!)).map((m) => Number(m[2]));
            expect([...new Set(sizes)], where).toEqual(template === 'compact' ? [] : [Number(px)]);
            if (template !== 'compact') expect(html, where).toMatch(new RegExp(`/i/s3/instagram-[0-9a-f]{6}-${px}\\.png`));
            // The logo_min_* fields change nothing, byte for byte.
            const without = Object.fromEntries(Object.entries(choices).filter(([name]) => !name.startsWith('logo_min_')));
            if (Object.keys(without).length < Object.keys(choices).length) {
              expect(html, where).toBe(built({ ...LOGOS, social_icon_px: px, icon_colour: colour, ...without }, template, 'icons', 'hosted', 'link', 'icons', 'on').html);
            }
            expect(engine.serialize(engine.sanitize(html, LIMITS, { pictureMarker: core.PICTURE_MARKER })), where).toBe(html);
            if (px !== '23' || colour !== 'black') continue;
            expect((await findings(html)).filter((f) => f.severity !== 'info').map((f) => f.rule), where).toEqual([]);
            checked += 1;
          }
        }
      }
    }
    expect(checked).toBe(5 * CHOICES.length);
  });
});

describe('signature tool: the preview makes no request to another origin (5.2, 8.5, spec-round2.md 1.1)', () => {
  const HTTP = /https?:/i;
  it('previewDocument(buildPreview(...)) holds no http address, whatever the fields and the picture hold; our pictures are root-relative', () => {
    const sources = [INLINE_PNG, 'https://example.com/logo-128.png', 'http://example.com/logo.png', '//example.com/logo.png', '', null];
    for (const template of core.TEMPLATES as string[]) {
      for (const socialStyle of SOCIAL_STYLES) {
        for (const cta of ['link', 'button']) {
          for (const delivery of Object.keys(DELIVERIES)) {
            const { data, options, html } = built(FULL, template, socialStyle, delivery, cta, template === 'compact' ? 'labels' : 'icons', 'on');
            expect(html).toMatch(HTTP); // the signature itself does link to the fields' addresses
            for (const src of sources) {
              for (const background of ['#ffffff', '#121212']) {
                const doc = look.previewDocument(core.buildPreview(data, options, src), background) as string;
                const where = `${template} ${socialStyle} ${cta} ${delivery} ${String(src).slice(0, 30)} ${background}`;
                expect(doc, where).toMatch(/^<!doctype html>/);
                expect(doc, where).not.toMatch(HTTP);
                expect(doc, where).not.toMatch(/(?:src|href)="\/\//i);
                for (const [, src] of doc.matchAll(/src="([^"]*)"/g)) expect(src, where).toMatch(/^(?:blob:|data:image\/|\/i\/s3\/|\/assets\/signature-flags\/v1\/)/);
              }
            }
          }
        }
      }
    }
  });

  it('a blob: picture is the only address in the preview, and it is local', () => {
    const { data, options } = built(FULL, 'side', 'boxes', 'mailapp', 'button');
    const blob = 'blob:https://linktocard.com/0b6f6a52-6d2c-4c8e-9a51-1f3c1d3c0a11';
    const doc = look.previewDocument(core.buildPreview(data, options, blob), '#ffffff') as string;
    expect(doc).toContain(`src="${blob}"`);
    expect(doc.split(blob).join('')).not.toMatch(HTTP);
    for (const match of doc.matchAll(/href="([^"]*)"/g)) expect(match[1]).toBe('#');
  });

  it('the pasted signature preview of SHRINK holds no http address either', async () => {
    const pasted = `<div><a href="https://example.com/">Alex Example</a><img src="https://tracker.example.net/p.gif" width="1" height="1">`
      + `<img src="http://example.com/logo.png" width="64" height="32"><span style="background:url(https://example.com/bg.png)">x</span></div>`;
    const analysis = await pipeline.analyse(pasted, { engine, limits: LIMITS, pictureMarker: core.PICTURE_MARKER, files: {} });
    expect(analysis.ok).toBe(true);
    expect(analysis.baselineHtml).toMatch(HTTP);
    const doc = look.previewDocument(analysis.baselinePreview, '#ffffff') as string;
    expect(doc).not.toMatch(HTTP);
  });
});

describe('signature tool: a sentence for every code (8.5)', () => {
  it('MESSAGES has W-L<id> for every rule of RULES (and W-L5b for the warning of L5)', () => {
    const ids = (lint.RULES as Array<{ id: string }>).map((rule) => rule.id);
    expect(ids.length).toBe(16);
    // W-L<id>: L4 is W-L4, T1 is W-LT1.
    const wordingId = (id: string): string => (id.startsWith('L') ? `W-${id}` : `W-L${id}`);
    for (const id of ids) expect(hasMessage(wordingId(id)), wordingId(id)).toBe(true);
    expect(hasMessage('W-L5b')).toBe(true);
    expect(hasMessage('W-L0')).toBe(true);
    for (const [rule, id] of Object.entries(CODE_IDS.rule as Record<string, string>)) {
      expect(id, rule).toBe(rule === 'L5-warn' ? 'W-L5b' : wordingId(rule));
    }
  });

  it('MESSAGES has a sentence for every step id of REDUCE_ORDER', () => {
    expect([...engine.REDUCE_ORDER]).toEqual(['editor-css', 'copy-residue', 'colours', 'whitespace', 'spans', 'classes', 'images']);
    for (const step of engine.REDUCE_ORDER) {
      const id = (CODE_IDS.step as Record<string, string>)[step];
      expect(id, step).toBeTruthy();
      expect(hasMessage(id), `${step} ${id}`).toBe(true);
    }
  });

  it('MESSAGES has a sentence for every refusal code of analyse() and of the page', () => {
    const emitted = literals(source('signature-shrink.js'), /ok: false, error: /).concat(['not-text']);
    expect(emitted).toEqual(['empty', 'failed', 'too-complex', 'too-large', 'not-text']);
    for (const code of emitted) {
      const id = (CODE_IDS.refusal as Record<string, string>)[code];
      expect(id, code).toBeTruthy();
      expect(hasMessage(id), `${code} ${id}`).toBe(true);
    }
  });

  it('MESSAGES has a sentence for every reason a step is not applied', () => {
    const emitted = literals(source('signature-shrink.js'), /\.reason = /);
    expect(emitted).toEqual(['look', 'look-unavailable', 'no-saving', 'not-applicable']);
    for (const code of emitted) {
      const id = (CODE_IDS.reason as Record<string, string>)[code];
      expect(id, code).toBeTruthy();
      expect(hasMessage(id), `${code} ${id}`).toBe(true);
    }
  });

  it('MESSAGES has a sentence for every picture error code of optimiseImage()', () => {
    const emitted = [...new Set([...source('signature-images.js').matchAll(/coded\('([a-z0-9-]+)'\)/g)].map((match) => match[1]))].sort();
    expect(emitted).toEqual(['decode-failed', 'encode-failed', 'not-image', 'output-too-large', 'too-large', 'too-many-pixels']);
    for (const code of emitted) {
      const id = (CODE_IDS.imageError as Record<string, string>)[code];
      expect(id, code).toBeTruthy();
      expect(hasMessage(id), `${code} ${id}`).toBe(true);
    }
  });

  it('every picture note of 5.4 step 9 (and SHRINK\'s own-size) is told by a sentence of MESSAGES', () => {
    // Notes without a sentence of their own are told by the result line: W-B39 gives the new size in pixels, the
    // format and the bytes (resized, to-jpeg, colours-256, colours-64, flattened), W-B40 that the original is used.
    const toldBy: Record<string, string> = {
      resized: 'W-B39', 'to-jpeg': 'W-B39', 'colours-256': 'W-B39', 'colours-64': 'W-B39', flattened: 'W-B39', 'kept-original': 'W-B40',
      ...(CODE_IDS.pictureNote as Record<string, string>),
    };
    const pushed = (text: string): string[] => [...text.matchAll(/notes\.push\('([a-z0-9-]+)'\)/g)].map((match) => match[1]);
    const emitted = [...new Set([...pushed(source('signature-images.js')), ...pushed(source('signature-shrink.js'))])].sort();
    const spec = ['resized', 'to-jpeg', 'colours-256', 'colours-64', 'flattened', 'first-frame-only', 'animated-kept', 'alpha-photo', 'kept-original', 'metadata-removed', 'type-kept'];
    expect(emitted).toEqual(expect.arrayContaining(spec.filter((note) => note !== 'animated-kept' && note !== 'type-kept')));
    for (const note of [...new Set([...spec, ...emitted, 'own-size'])]) {
      expect(toldBy[note], note).toBeTruthy();
      expect(hasMessage(toldBy[note]), `${note} ${toldBy[note]}`).toBe(true);
    }
  });
});

describe('signature tool: nothing of the scaffold is left (8.5)', () => {
  it('no published signature file still contains "signature: not built yet"', () => {
    const files: Array<[string, string]> = [];
    for (const file of SIGNATURE_FILES) {
      const bundle = BROWSER_BUNDLES.find((b) => b.out.endsWith(`/${file.split('/').pop()}`) && file.includes('/vendor/'));
      if (bundle) files.push([file, bundles[bundle.out]]);
      else files.push([file, readFileSync(join(ROOT, 'site', 'public', file), 'utf8')]);
    }
    files.push(['site/pages/tools/email-signature-generator.html', readFileSync(join(ROOT, 'site', 'pages', 'tools', 'email-signature-generator.html'), 'utf8')]);
    for (const name of readdirSync(join(ROOT, 'site', 'src-browser')).filter((n) => n.startsWith('signature-'))) {
      files.push([`site/src-browser/${name}`, readFileSync(join(ROOT, 'site', 'src-browser', name), 'utf8')]);
    }
    for (const file of SIGNATURE_FILES.filter((f) => f.includes('/vendor/'))) {
      const onDisk = join(ROOT, 'site', 'public', file);
      if (existsSync(onDisk)) files.push([`${file} (on disk)`, readFileSync(onDisk, 'utf8')]);
    }
    expect(files.length).toBeGreaterThanOrEqual(SIGNATURE_FILES.length + 3);
    for (const [name, text] of files) {
      expect(text.length, name).toBeGreaterThan(0);
      expect(text.includes('not built yet'), name).toBe(false);
    }
  });
});
