// Email signature tool, lane 1 (build spec 8.2): the findings of site/public/assets/js/signature-lint.js over hand-written
// SigModels (the shape of 7.3 that the HTML bundle's inspect() returns and analyse() completes). RULES holds exactly the
// sixteen rules of the table in 5.3; for each rule one model fires it and the clean model does not.
import { describe, expect, it } from 'vitest';
import { SIGNATURE } from '../../src/config';
// @ts-expect-error - a plain browser module without types
import * as lint from '../../site/public/assets/js/signature-lint.js';

const limits = SIGNATURE;
type Over = Record<string, unknown>;

const image = (over: Over = {}) => ({
  el: 1, kind: 'remote', src: 'https://example.com/logo.png', host: 'example.com', extension: 'png', mime: null, dataChars: 0,
  widthAttr: 64, heightAttr: 64, styleWidth: 64, styleHeight: 64, alt: 'Example Co', linked: true, hiddenByStyle: false,
  bytes: 4000, pixelWidth: 128, pixelHeight: 128, frames: 1, ...over,
});
const report = (over: Over = {}) => ({
  comments: 0, officeComments: 0, dropped: {}, unwrapped: {}, renamed: {}, attrsDropped: 0, styleDropped: 0, backgroundsDropped: 0,
  styleBlocks: 0, atRules: {}, rulesDropped: 0, linksDropped: [], imagesRemoved: [], lostText: [], lostTextTotal: 0, inserted: [], ...over,
});
const element = (i: number, tag: string, style: Array<[string, string]>, attrs: Record<string, string> = {}) => ({ i, parent: i === 0 ? -1 : 0, tag, attrs, style, hasText: tag === 'span' });
const ELEMENTS = [
  element(0, 'table', [['border-collapse', 'collapse']], { role: 'presentation' }),
  element(1, 'img', [['display', 'block'], ['width', '64px']], { src: 'https://example.com/logo.png', width: '64', height: '64', alt: 'Example Co' }),
  element(2, 'span', [['color', '#333333'], ['font-family', 'Arial,sans-serif']]),
];
const model = (over: Over = {}) => ({
  elements: ELEMENTS, images: [image()], links: ['https://example.com/'], text: 'Alex Example', chars: 600, dataUris: [], hasStyleBlock: false, styleRules: 0,
  savings: { copyResidueChars: 0, editorCssChars: 0, whitespaceChars: 0, emptyWrappers: 0, rgbColours: 0 }, report: report(), ...over,
});
const MEASUREMENT = {
  chars: 600, htmlBytes: 600, textBytes: 12, htmlWire: 640, textWire: 12, imageBytes: 4000, unmeasuredImages: 0, picturesInside: 0, picturesMaybe: 5800,
  minPerEmail: 652, maxPerEmail: 6452, mode: 'either', comparable: true, hiddenBytes: 0,
};
const run = (m: unknown, measurement: unknown = MEASUREMENT) => lint.lint(m, measurement, limits);
const only = (m: unknown, rule: string, measurement: unknown = MEASUREMENT) => run(m, measurement).filter((f: { rule: string }) => f.rule === rule);
const withStyle = (style: Array<[string, string]>) => model({ elements: [...ELEMENTS, element(3, 'span', style)] });

describe('signature-lint: the rules (5.3)', () => {
  it('RULES holds exactly the sixteen rules of version 1, in the order of the table, with their severity and fix', () => {
    expect(lint.RULES.map((r: { id: string; severity: string; fix: string | null }) => [r.id, r.severity, r.fix])).toEqual([
      ['L4', 'warn', 'images'], ['L5', 'error', null], ['L6', 'warn', null], ['L7', 'warn', 'colours'], ['L9', 'warn', 'cleanup'], ['L10', 'warn', null],
      ['L11', 'warn', null], ['L13', 'warn', null], ['L16', 'warn', 'images'], ['L17', 'warn', 'images'], ['L18', 'warn', null], ['L29', 'info', 'copy-residue'],
      ['L30', 'info', 'cleanup editor-css'], ['L32', 'info', 'whitespace spans colours'], ['L36', 'warn', null], ['T1', 'info', null],
    ]);
    expect(Object.isFrozen(lint.RULES) && Object.isFrozen(lint.RULES[0])).toBe(true);
  });

  it('finds nothing in a clean signature, and does not throw on an empty or partial model', () => {
    expect(run(model())).toEqual([]);
    expect(run({}, null)).toEqual([]);
    expect(run(null, undefined)).toEqual([]);
    expect(run({ images: [null, {}], elements: [null, { style: 'x' }], report: { dropped: null } })).toEqual(expect.any(Array));
  });

  it('L4: a picture stored in the code', () => {
    const m = model({ images: [image({ kind: 'data', src: 'data:image/png;base64,QUJD', host: null, extension: null, mime: 'image/png', dataChars: 26 })] });
    expect(only(m, 'L4')).toEqual([{ rule: 'L4', severity: 'warn', count: 1, sample: 'data:image/png', fix: 'images' }]);
    expect(only(model(), 'L4')).toEqual([]);
  });

  it('L5: an error for a picture the clean-up removed, a warning for an http: picture', () => {
    const removed = model({ report: report({ imagesRemoved: [{ reason: 'file', alt: 'Logo', name: 'logo.png', type: '', width: 64, height: 64 }, { reason: 'blob', alt: '', name: '', type: '', width: null, height: null }] }) });
    expect(only(removed, 'L5')).toEqual([{ rule: 'L5', severity: 'error', count: 2, sample: 'logo.png', fix: null }]);
    const http = model({ images: [image({ src: 'http://example.com/logo.png' }), image()] });
    expect(only(http, 'L5')).toEqual([{ rule: 'L5', severity: 'warn', count: 1, sample: 'http://example.com/logo.png', fix: null }]);
    const both = model({ images: [image({ src: 'HTTP://example.com/a.png' })], report: removed.report });
    expect(only(both, 'L5').map((f: { severity: string }) => f.severity)).toEqual(['error', 'warn']);
    expect(only(model(), 'L5')).toEqual([]);
  });

  it('L6: a removed data: picture of a risky type, or a kept picture whose path ends in one', () => {
    const m = model({ images: [image({ extension: 'webp', src: 'https://example.com/a.webp' }), image({ extension: '.TIFF' })], report: report({ imagesRemoved: [{ reason: 'unsafe-type', alt: '', name: '', type: 'svg', width: null, height: null }] }) });
    expect(only(m, 'L6')).toEqual([{ rule: 'L6', severity: 'warn', count: 3, sample: 'svg', fix: null }]);
    expect(only(model({ images: [image({ extension: 'jpg' })], report: report({ imagesRemoved: [{ reason: 'file', alt: '', name: 'a.png', type: '', width: null, height: null }] }) }), 'L6')).toEqual([]);
  });

  it('L7: a colour in a newer form; the colours step is the fix only for space-separated rgb()', () => {
    expect(only(withStyle([['color', 'rgb(0 0 0)']]), 'L7')).toEqual([{ rule: 'L7', severity: 'warn', count: 1, sample: 'color:rgb(0 0 0)', fix: 'colours' }]);
    expect(only(withStyle([['background-color', 'RGBA(10 20 30 / 50%)'], ['color', 'oklch(0.5 0.1 200)']]), 'L7')).toMatchObject([{ count: 2, fix: 'colours' }]);
    for (const value of ['hsl(200 50% 50%)', 'hwb(0 0% 0%)', 'lab(50% 0 0)', 'lch(50% 0 0)', 'oklab(0.5 0 0)', 'color(display-p3 1 0 0)', 'color-mix(in srgb, red, blue)', 'light-dark(#000000, #ffffff)']) {
      expect(only(withStyle([['color', value]]), 'L7'), value).toEqual([{ rule: 'L7', severity: 'warn', count: 1, sample: `color:${value}`, fix: null }]);
    }
    for (const value of ['rgb(0, 0, 0)', 'rgba(0,0,0,1)', '#000000', 'currentcolor', 'hsla(0, 0%, 0%, 1)']) expect(only(withStyle([['color', value]]), 'L7'), value).toEqual([]);
  });

  it('L9: parts the clean-up removed that Gmail and Outlook classic strip or ignore', () => {
    const m = model({ report: report({ dropped: { script: 1, iframe: 2, p: 4 }, unwrapped: { button: 1 } }) });
    expect(only(m, 'L9')).toEqual([{ rule: 'L9', severity: 'warn', count: 4, sample: 'script, iframe, button', fix: 'cleanup' }]);
    expect(only(model({ report: report({ dropped: { p: 4, style: 1 } }) }), 'L9')).toEqual([]);
  });

  it('L10: a style block remains and parts have a class but no style of their own', () => {
    const classOnly = [...ELEMENTS, element(3, 'td', [], { class: 'sig-name' }), element(4, 'td', [['color', '#000000']], { class: 'kept' })];
    expect(only(model({ hasStyleBlock: true, styleRules: 2, elements: classOnly }), 'L10')).toEqual([{ rule: 'L10', severity: 'warn', count: 1, sample: 'sig-name', fix: null }]);
    expect(only(model({ hasStyleBlock: false, elements: classOnly }), 'L10')).toEqual([]);
  });

  it('L11: a picture without whole-number width and height attributes', () => {
    expect(only(model({ images: [image({ widthAttr: null }), image({ heightAttr: 12.5 })] }), 'L11')).toMatchObject([{ rule: 'L11', severity: 'warn', count: 2, fix: null }]);
    expect(only(model(), 'L11')).toEqual([]);
  });

  it('L13: a picture without an alt attribute (an empty one is an alt attribute)', () => {
    expect(only(model({ images: [image({ alt: null })] }), 'L13')).toEqual([{ rule: 'L13', severity: 'warn', count: 1, sample: 'https://example.com/logo.png', fix: null }]);
    expect(only(model({ images: [image({ alt: '' })] }), 'L13')).toEqual([]);
  });

  it('L16: more than twice the pixels it is shown at, or fewer', () => {
    expect(only(model({ images: [image({ pixelWidth: 300, pixelHeight: 300 })] }), 'L16')).toMatchObject([{ count: 1, fix: 'images' }]);
    expect(only(model({ images: [image({ pixelWidth: 50, pixelHeight: 50 })] }), 'L16')).toMatchObject([{ count: 1 }]);
    for (const over of [{ pixelWidth: 128, pixelHeight: 128 }, { pixelWidth: 64, pixelHeight: 64 }, { pixelWidth: null, pixelHeight: null }, { widthAttr: null, pixelWidth: 900, pixelHeight: 900 }]) {
      expect(only(model({ images: [image(over)] }), 'L16'), JSON.stringify(over)).toEqual([]);
    }
  });

  it('L17: a picture heavier than the good band of our size guide', () => {
    expect(only(model({ images: [image({ bytes: SIGNATURE.imageGoodBytes + 1 }), image({ bytes: SIGNATURE.imageHeavyBytes + 1 })] }), 'L17')).toMatchObject([{ rule: 'L17', severity: 'warn', count: 2, fix: 'images' }]);
    expect(only(model({ images: [image({ bytes: SIGNATURE.imageGoodBytes }), image({ bytes: null })] }), 'L17')).toEqual([]);
  });

  it('L18: layout methods Word\'s engine does not support', () => {
    const m = withStyle([['display', 'flex'], ['float', 'left'], ['position', 'absolute'], ['gap', '4px'], ['display', 'inline-block !important']]);
    expect(only(m, 'L18')).toEqual([{ rule: 'L18', severity: 'warn', count: 5, sample: 'display:flex', fix: null }]);
    expect(only(withStyle([['display', 'block'], ['float', 'none'], ['position', 'static'], ['display', 'table-cell']]), 'L18')).toEqual([]);
  });

  it('L29: what a browser adds to a copied block', () => {
    expect(only(model({ savings: { ...model().savings, copyResidueChars: 230 } }), 'L29')).toEqual([{ rule: 'L29', severity: 'info', count: 230, sample: null, fix: 'copy-residue' }]);
    expect(only(model(), 'L29')).toEqual([]);
  });

  it('L30: hidden Office data, Mso classes or editor-only mso- settings', () => {
    expect(only(model(), 'L30', { ...MEASUREMENT, comparable: false, minPerEmail: null, maxPerEmail: null, hiddenBytes: 40_000 })).toEqual([{ rule: 'L30', severity: 'info', count: 40_000, sample: null, fix: 'cleanup' }]);
    const editorOnly = model({ elements: [...ELEMENTS, element(3, 'span', [['mso-style-name', 'Signature'], ['margin', '0cm']])], savings: { ...model().savings, editorCssChars: 500 } });
    expect(only(editorOnly, 'L30')).toEqual([{ rule: 'L30', severity: 'info', count: 500, sample: null, fix: 'editor-css' }]);
    // A unit tidy alone (mso-table-lspace:0pt and the like, which the tool's own layouts hold) is not Word residue (5.3).
    expect(only(model({ savings: { ...model().savings, editorCssChars: 500 } }), 'L30')).toEqual([]);
    expect(only(withStyle([['mso-table-lspace', '0pt'], ['mso-table-rspace', '0pt'], ['mso-line-height-rule', 'exactly']]), 'L30')).toEqual([]);
    const mso = model({ elements: [...ELEMENTS, element(3, 'p', [], { class: 'MsoNormal' })] });
    expect(only(mso, 'L30')).toEqual([{ rule: 'L30', severity: 'info', count: ' class="MsoNormal"'.length, sample: null, fix: null }]);
    expect(only(model({ report: report({ officeComments: 2 }) }), 'L30')).toMatchObject([{ fix: 'cleanup' }]);
    expect(only(model({ elements: [...ELEMENTS, element(3, 'p', [], { class: 'msonormal-like' })] }), 'L30')).toEqual([]);
  });

  it('L32: extra white space, empty wrappers and rgb() colours that could be hex, in about how many characters', () => {
    const m = model({ savings: { copyResidueChars: 0, editorCssChars: 0, whitespaceChars: 40, emptyWrappers: 2, rgbColours: 3 } });
    expect(only(m, 'L32')).toEqual([{ rule: 'L32', severity: 'info', count: 40 + 2 * '<span></span>'.length + 3 * 5, sample: null, fix: 'whitespace spans colours' }]);
    expect(only(model({ savings: { ...model().savings, rgbColours: 1 } }), 'L32')).toEqual([{ rule: 'L32', severity: 'info', count: 5, sample: null, fix: 'colours' }]);
    expect(only(model(), 'L32')).toEqual([]);
  });

  it('L36: a picture the page holds with more than one frame', () => {
    expect(only(model({ images: [image({ frames: 24 })] }), 'L36')).toEqual([{ rule: 'L36', severity: 'warn', count: 1, sample: 'https://example.com/logo.png', fix: null }]);
    expect(only(model({ images: [image({ frames: null })] }), 'L36')).toEqual([]);
  });

  it('T1: a remote picture of 0 or 1 pixel, or hidden by its style', () => {
    const m = model({ images: [image({ widthAttr: 1, heightAttr: 1, host: 'track.example' }), image({ hiddenByStyle: true, host: 'pixel.example' }), image({ widthAttr: 0, heightAttr: 0, host: 'track.example' })] });
    expect(only(m, 'T1')).toEqual([{ rule: 'T1', severity: 'info', count: 3, sample: 'track.example, pixel.example', fix: null }]);
    expect(only(model({ images: [image({ styleWidth: 1, styleHeight: 1, widthAttr: null, heightAttr: null, host: 's.example' })] }), 'T1')).toMatchObject([{ count: 1, sample: 's.example' }]);
    expect(only(model({ images: [image({ kind: 'data', widthAttr: 1, heightAttr: 1 }), image({ widthAttr: 1, heightAttr: 64 })] }), 'T1')).toEqual([]);
  });

  it('lists the findings in the order of RULES', () => {
    const m = model({
      images: [image({ kind: 'data', src: 'data:image/gif;base64,R0lG', mime: 'image/gif', host: null, alt: null, widthAttr: null, frames: 3, bytes: 50_000 })],
      savings: { copyResidueChars: 10, editorCssChars: 0, whitespaceChars: 5, emptyWrappers: 0, rgbColours: 0 },
      elements: [...ELEMENTS, element(3, 'span', [['display', 'grid']])],
    });
    expect(run(m).map((f: { rule: string }) => f.rule)).toEqual(['L4', 'L11', 'L13', 'L17', 'L18', 'L29', 'L32', 'L36']);
  });
});
