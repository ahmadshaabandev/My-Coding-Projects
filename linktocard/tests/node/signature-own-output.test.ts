// The tool's own signatures, read back by "Shrink a signature you have" (spec 5.3, 5.5): what buildSignature writes for
// each of the five layouts goes through analyse() (signature-shrink.js, with the lane 2a HTML engine built in memory as
// signature-html.test.ts builds it) and then lint(), as the page does. The layouts hold mso-table-lspace:0pt,
// mso-table-rspace:0pt and mso-line-height-rule:exactly on purpose (Outlook for Windows reads them), so neither the
// editor-css step's unit tidy nor L30 may treat them as Word residue; and no other warning or error may fire.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SIGNATURE } from '../../src/config';
import { BROWSER_BUNDLES, bundleBrowserCode } from '../../scripts/build-browser-bundles.mts';
import type * as EngineModule from '../../site/src-browser/signature-html';
// @ts-expect-error - a plain browser module without types
import * as core from '../../site/public/assets/js/signature-core.js';
// @ts-expect-error - a plain browser module without types
import * as meter from '../../site/public/assets/js/signature-meter.js';
// @ts-expect-error - a plain browser module without types
import * as lint from '../../site/public/assets/js/signature-lint.js';
// @ts-expect-error - a plain browser module without types
import * as pipeline from '../../site/public/assets/js/signature-shrink.js';

type Engine = typeof EngineModule;
type Finding = { rule: string; severity: 'error' | 'warn' | 'info'; count: number; fix: string | null };

const LIMITS = SIGNATURE;
const BUNDLE = BROWSER_BUNDLES.find((bundle) => bundle.out.endsWith('/signature-html.js'))!;
const scratch = mkdtempSync(join(tmpdir(), 'ltc-signature-own-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

let engine: Engine;
beforeAll(async () => {
  const built = await bundleBrowserCode(BUNDLE);
  const out = join(scratch, 'signature-html.js');
  writeFileSync(out, built.code);
  engine = (await import(pathToFileURL(out).href)) as Engine;
});

const u32be = (n: number): number[] => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const chunk = (type: string, data: Uint8Array): Buffer => {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  return Buffer.concat([Buffer.from(u32be(data.length)), body, Buffer.from(u32be(crc32(body)))]);
};
/** A flat RGBA PNG, width x height: twice the 64 x 32 it is shown at, and small. */
function flatPng(width: number, height: number): string {
  const raw = new Uint8Array((width * 4 + 1) * height);
  const ihdr = new Uint8Array([...u32be(width), ...u32be(height), 8, 6, 0, 0, 0]);
  const bytes = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', new Uint8Array(0))]);
  return `data:image/png;base64,${bytes.toString('base64')}`;
}

/** Every field filled with fictional values. */
const FIELDS: Record<string, string> = {
  name: 'Alex Example', title: 'Sales Manager', company: 'Example Co', extra: 'Mon to Fri, 9 to 5',
  phone_label: 'T', phone: '+1 555 0100', mobile_label: 'M', mobile: '+1 555 0101', email: 'alex@example.com', website: 'example.com',
  address: '1 Example Street\nSpringfield', map_url: 'maps.example.com/?q=1', social_linkedin: 'linkedin.com/in/alex-example', social_x: 'x.com/alexexample',
  social_github: 'github.com/alexexample', social_custom_label: 'Blog', social_custom_url: 'blog.example.com', cta_text: 'Book a call', cta_url: 'example.com/call',
  disclaimer: 'This email is for the person it is addressed to.\nExample Co, registered in Springfield.',
  // Round 2: every new field, the logos, the website entry and flags (spec-round2.md 1.3, 1.7, 1.8).
  social_facebook: 'facebook.com/alexexample', social_youtube: 'youtube.com/@alexexample', social_whatsapp: '+961 3 123 456', whatsapp_show: 'both',
  social_telegram: '@alex_example', social_threads: 'threads.net/@alexexample', social_discord: 'discord.gg/example', social_website: 'on',
  fax: '+1 555 0199', booking: 'cal.example.com/alex', flags: 'on', flag_phone: 'us', flag_whatsapp: 'lb', flag_place: 'address', flag_place_country: 'us',
  font: 'segoe', name_font: 'trebuchet', name_weight: 'regular',
};
const PICTURES: Record<string, null | Record<string, unknown>> = {
  none: null,
  hosted: { delivery: 'hosted', url: 'https://example.com/logo-128.png', dataUri: '', width: 64, height: 32, alt: 'Example Co' },
  mailapp: { delivery: 'mailapp', url: '', dataUri: '', width: 64, height: 32, alt: 'Example Co' },
  inline: { delivery: 'inline', url: '', dataUri: flatPng(128, 64), width: 64, height: 32, alt: 'Example Co' },
};

/** What the page shows for a signature it is given: analyse(), then lint() over its model and measurement (5.3). */
async function findings(html: string): Promise<{ findings: Finding[]; editorCssChars: number; editorCssChanged: number }> {
  const analysis = await pipeline.analyse(html, { engine, limits: LIMITS, pictureMarker: core.PICTURE_MARKER, files: {}, iconHosts: ['linktocard.com'] });
  expect(analysis.ok).toBe(true);
  const model = analysis.model as EngineModule.SigModel;
  const measurement = meter.measure({
    html: analysis.baselineHtml, text: analysis.baselineText, dataUris: model.dataUris, hiddenBytes: analysis.hiddenBytes,
    images: model.images.map((image) => ({ bytes: image.bytes, kind: meter.meterKind(image.kind) })),
  }, LIMITS);
  return {
    findings: lint.lint(model, measurement, LIMITS),
    editorCssChars: model.savings.editorCssChars,
    editorCssChanged: engine.reduce(analysis.sanitized, 'editor-css').changed,
  };
}

describe('signature tool: its own signatures, read back by SHRINK (5.3, 5.5)', () => {
  it('the editor-css unit tidy leaves mso-table-lspace, mso-table-rspace and mso-line-height-rule as they are', () => {
    const html = '<table style="mso-table-lspace:0pt;mso-table-rspace:0pt;margin:0cm"><tr><td style="font-size:11.0pt;line-height:18px;mso-line-height-rule:exactly">Alex</td></tr></table>';
    const reduced = engine.reduce(engine.sanitize(html, LIMITS), 'editor-css');
    const out = engine.serialize(reduced.result);
    expect(out).toContain('mso-table-lspace:0pt');
    expect(out).toContain('mso-table-rspace:0pt');
    expect(out).toContain('mso-line-height-rule:exactly');
    expect(out).toContain('margin:0');
    expect(out).not.toContain('0cm');
    expect(out).toContain('font-size:11pt');
    expect(reduced.changed).toBe(2);
  });

  it('gives no L30 and no warning or error on buildSignature output, for all five layouts', async () => {
    let checked = 0;
    for (const template of core.TEMPLATES as string[]) {
      for (const socialStyle of ['text', 'boxes', 'icons']) {
        for (const cta of ['link', 'button']) {
          for (const [delivery, picture] of Object.entries(PICTURES)) {
            for (const marks of ['none', 'labels', 'icons']) {
            const mailApp = delivery === 'inline' ? 'thunderbird' : 'any';
            const { data, options, errors } = core.normalizeFields({ ...FIELDS, mail_app: mailApp, template, social_style: socialStyle, contact_marks: marks, cta_style: cta, image: picture }, LIMITS);
            expect(errors).toEqual([]);
            const html = core.buildSignature(data, options);
            expect(html).toContain('mso-table-lspace:0pt');
            const where = `${template} ${socialStyle} ${cta} ${delivery} ${marks}`;
            const result = await findings(html);
            expect(result.findings.filter((f) => f.rule === 'L30'), where).toEqual([]);
            expect([result.editorCssChars, result.editorCssChanged], where).toEqual([0, 0]);
            // A picture inside the email (Thunderbird's delivery) is a data: picture, and L4 says so by design.
            const allowed = delivery === 'inline' && template !== 'compact' ? ['L4'] : [];
            const serious = result.findings.filter((f) => f.severity !== 'info').map((f) => f.rule);
            expect(serious, where).toEqual(allowed);
            checked += 1;
            }
          }
        }
      }
    }
    expect(checked).toBe(5 * 3 * 2 * 4 * 3);
  });

  it('still gives L30 on a pasted signature that really holds hidden Word or Outlook data', async () => {
    // The Word fixture holds Office conditional comments, MsoNormal classes and mso-style- settings.
    const html = readFileSync(new URL('./fixtures/signature/html/word-signature.htm', import.meta.url), 'utf8');
    expect(html).toContain('<!--[if gte mso 9]>');
    expect(html).toContain('class=MsoNormal');
    const result = await findings(html);
    const l30 = result.findings.filter((f) => f.rule === 'L30');
    expect(l30.length).toBeGreaterThan(0);
    expect(l30.every((f) => f.count > 0)).toBe(true);
    // L30 counts what the editor-css step removes, round 2's removals included (spec-round2.md 1.14 items 1 to 4):
    // editorCssChars is the length the step saves, and the step now drops the rules that match nothing.
    const sanitized = engine.sanitize(html, LIMITS, { pictureMarker: core.PICTURE_MARKER });
    const reduced = engine.serialize(engine.reduce(sanitized, 'editor-css').result);
    expect(result.editorCssChars).toBe(engine.serialize(sanitized).length - reduced.length);
    expect(reduced).not.toMatch(/MsoChpDefault|li\.MsoNormal|span\.MsoHyperlink|page:WordSection1|mso-bidi-font-family/);
    expect(l30[0]!.count).toBeGreaterThanOrEqual(result.editorCssChars);
  });
});
