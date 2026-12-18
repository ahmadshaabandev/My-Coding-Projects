// The pipeline of "Shrink a signature you have" (spec 5.1, 5.5, 5.6, 8.4, lane 2b): site/public/assets/js/signature-shrink.js,
// imported as Node imports it, with the lane 2a HTML engine built in memory (as signature-html.test.ts builds it) and
// passed in as deps.engine. renderSnapshot and optimiseImage are null or fakes here: the rendered look check and the
// canvas run only in a browser.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { SIGNATURE } from '../../src/config';
import { BROWSER_BUNDLES, bundleBrowserCode } from '../../scripts/build-browser-bundles.mts';
import type * as EngineModule from '../../site/src-browser/signature-html';
// @ts-expect-error - a plain browser module without types
import * as pipeline from '../../site/public/assets/js/signature-shrink.js';
// @ts-expect-error - a plain browser module without types
import * as images from '../../site/public/assets/js/signature-images.js';
// @ts-expect-error - a plain browser module without types
import * as meter from '../../site/public/assets/js/signature-meter.js';
// @ts-expect-error - a plain browser module without types
import * as core from '../../site/public/assets/js/signature-core.js';
// @ts-expect-error - a plain browser module without types
import { ICON_DATA } from '../../site/public/assets/js/signature-icon-data.js';

type Engine = typeof EngineModule;
type Step = { step: string; applied: boolean; savedChars: number; reason: string | null; diffs: Array<{ kind: string; [key: string]: unknown }> };
type Picture = { imageIndex: number; name: string; mime: string; before: number; after: number; bytes: Uint8Array | null; replaced: boolean; notes: string[] };
type Analysis = { ok: boolean; error?: string; baselineHtml: string; baselinePreview: string; [key: string]: unknown };
type Result = { ok: boolean; error?: string; html: string; previewHtml: string; text: string; sanitized: EngineModule.Sanitized; model: EngineModule.SigModel; steps: Step[]; pictures: Picture[] };
type Snapshot = Record<string, unknown>;

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const LIMITS = SIGNATURE;
const MARKER = '[Put your picture here]';
const BUNDLE = BROWSER_BUNDLES.find((bundle) => bundle.out.endsWith('/signature-html.js'))!;
const scratch = mkdtempSync(join(tmpdir(), 'ltc-signature-shrink-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

let engine: Engine;
beforeAll(async () => {
  const built = await bundleBrowserCode(BUNDLE);
  const out = join(scratch, 'signature-html.js');
  writeFileSync(out, built.code);
  engine = (await import(pathToFileURL(out).href)) as Engine;
});

/* ------------------------------------------------------------------ helpers */

const concat = (...parts: Array<ArrayLike<number>>): Uint8Array => {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};
const u32be = (n: number): number[] => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const chunk = (type: string, data: Uint8Array): Uint8Array => {
  const body = concat(Buffer.from(type, 'latin1'), data);
  return concat(u32be(data.length), body, u32be(crc32(body)));
};
/** A whole RGBA PNG of noise, width x height. */
function png(width: number, height: number): Uint8Array {
  const raw = new Uint8Array((width * 4 + 1) * height);
  let seed = 99;
  for (let i = 0; i < raw.length; i += 1) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    raw[i] = i % (width * 4 + 1) === 0 ? 0 : seed & 255;
  }
  const ihdr = concat(u32be(width), u32be(height), [8, 6, 0, 0, 0]);
  return concat([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', new Uint8Array(0)));
}
const dataUri = (bytes: Uint8Array, mime = 'image/png'): string => `data:${mime};base64,${Buffer.from(bytes).toString('base64')}`;
const PHOTO = png(60, 20);
const SMALL_JPEG = concat([0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, 0, 10, 0, 30, 1, 1, 0x11, 0], [0xff, 0xd9]); // a frame header only: 30 x 10

const SIG = [
  '<table cellpadding="0" cellspacing="0" border="0">',
  ' <tr>',
  '  <td style="padding:0 12px 0 0"><img src="cid:image001.png@01D9" width="64" height="64" alt="logo"></td>',
  '  <td style="font-family:Arial,sans-serif;font-size:13px;color:#333333">',
  '   <span style="font-weight:bold;color:rgb(17, 17, 17)">Alex</span> <span style="color:#2563eb">Example</span><br>',
  '   <span style="font-variant-ligatures: normal; orphans: 2">Sales Manager,</span>',
  '   <span>Example Co</span>',
  '  </td>',
  ' </tr>',
  '</table>',
].join('\n');

const deps = (extra: Record<string, unknown> = {}) => ({ engine, limits: LIMITS, pictureMarker: MARKER, files: {}, ...extra });
const analyse = (html: string, extra: Record<string, unknown> = {}): Promise<Analysis> => pipeline.analyse(html, deps(extra));
const ALL = (): Record<string, boolean> => Object.fromEntries(engine.REDUCE_ORDER.map((id) => [id, true]));
const choices = (extra: Record<string, unknown> = {}) => ({ steps: ALL(), files: {}, scale: 2, fewColours: false, flatten: false, ...extra });
const shrinkDeps = (extra: Record<string, unknown> = {}) => ({ engine, limits: LIMITS, renderSnapshot: null, optimiseImage: null, ...extra });
const run = async (html: string, picked: Record<string, unknown>, extra: Record<string, unknown> = {}, analyseExtra: Record<string, unknown> = {}): Promise<{ analysis: Analysis; result: Result }> => {
  const analysis = await analyse(html, analyseExtra);
  expect(analysis.ok).toBe(true);
  const result = (await pipeline.shrink(analysis, choices(picked), shrinkDeps(extra))) as Result;
  return { analysis, result };
};
const stepOf = (result: Result, id: string): Step => result.steps.find((step) => step.step === id)!;

/** A snapshot that differs from another only where `mark` says (renderSnapshot fakes). */
const snapshotOf = (previewHtml: string): Snapshot => ({ text: 'same', runs: [], starts: [], blocks: [], images: (previewHtml.match(/<img/g) ?? []).map(() => [12, 12, 64, 64]), boxes: [], size: [600, previewHtml.includes('MOVED') ? 120 : 100] });

/** An optimiseImage fake that records its calls and answers with `answer(bytes, options)`. */
function fakeOptimise(answer: (bytes: Uint8Array, options: Record<string, unknown>) => unknown) {
  const calls: Array<{ bytes: Uint8Array; options: Record<string, unknown> }> = [];
  const fn = async (bytes: Uint8Array, options: Record<string, unknown>) => {
    calls.push({ bytes, options });
    const result = answer(bytes, options);
    if (result instanceof Error) throw result;
    return result;
  };
  return { fn, calls };
}
const made = (bytes: Uint8Array, mime: string, notes: string[] = ['resized']) => ({ bytes, mime, pixelWidth: 30, pixelHeight: 10, displayWidth: 30, displayHeight: 10, originalBytes: 0, kept: 'new', notes });

/* ------------------------------------------------------------------ analyse */

describe('analyse (5.1 to 5.3)', () => {
  it('loads the engine from ./vendor/signature-html.js', () => {
    expect(pipeline.HTML_ENGINE_URL).toBe('./vendor/signature-html.js');
    expect(typeof pipeline.loadEngine).toBe('function');
  });

  it('refuses more than maxInputBytes (counted in UTF-8 bytes), too complex, empty', async () => {
    expect(await analyse('a'.repeat(LIMITS.maxInputBytes + 1))).toEqual({ ok: false, error: 'too-large' });
    expect(await analyse('\u00e9'.repeat(LIMITS.maxInputBytes / 2 + 1))).toEqual({ ok: false, error: 'too-large' });
    expect(await analyse('<div>'.repeat(LIMITS.maxDepth + 1))).toEqual({ ok: false, error: 'too-complex' });
    for (const empty of ['', '   \n\t', '<!-- only a comment -->', '<script>alert(1)</script>', null]) expect(await analyse(empty as string), String(empty)).toEqual({ ok: false, error: 'empty' });
    expect((await analyse('<br>')).ok).toBe(true);
  });

  it('gives failed, and never throws, when the engine throws or deps are missing', async () => {
    const throwing = { ...engine, sanitize: () => { throw new Error('boom'); } };
    expect(await pipeline.analyse('<p>x</p>', deps({ engine: throwing }))).toEqual({ ok: false, error: 'failed' });
    const inspectThrows = { ...engine, inspect: () => { throw new TypeError('x'); } };
    expect(await pipeline.analyse('<p>x</p>', deps({ engine: inspectThrows }))).toEqual({ ok: false, error: 'failed' });
    await expect(pipeline.analyse('<p>x</p>', undefined)).resolves.toEqual({ ok: false, error: 'failed' });
    await expect(pipeline.analyse('<p>x</p>', { engine: null, limits: LIMITS })).resolves.toEqual({ ok: false, error: 'failed' });
  });

  it('returns the cleaned signature, its model, weights and the baseline forms', async () => {
    const a = (await analyse(SIG)) as Analysis & { input: { chars: number; bytes: number }; sanitized: EngineModule.Sanitized; model: EngineModule.SigModel; weights: Array<{ id: string; bytes: number }>; baselineHtml: string; baselinePreview: string; baselineText: string; hiddenBytes: number };
    expect(a.input).toEqual({ chars: SIG.length, bytes: Buffer.byteLength(SIG) });
    expect(a.baselineHtml).toBe(engine.serialize(a.sanitized));
    expect(a.baselinePreview).toBe(engine.serialize(a.sanitized, { preview: true, placeholderImages: [] }));
    expect(a.baselineText).toBe(pipeline.plainTextOf(engine, a.sanitized.tree));
    expect(a.weights.reduce((sum, row) => sum + row.bytes, 0)).toBe(Buffer.byteLength(SIG));
    expect(a.hiddenBytes).toBe(0);
    expect(a.model.images).toHaveLength(1);
    expect(a.model.images[0]).toMatchObject({ kind: 'cid', bytes: null, pixelWidth: null, pixelHeight: null, frames: null });
  });

  it('hiddenBytes equals the office row of weigh (a Word file)', async () => {
    const word = readFileSync(join(ROOT, 'tests/node/fixtures/signature/html/word-signature.htm'), 'utf8');
    const a = (await analyse(word)) as Analysis & { hiddenBytes: number; weights: Array<{ id: string; bytes: number }> };
    const office = engine.weigh(word, LIMITS).find((row) => row.id === 'office')!.bytes;
    expect(office).toBeGreaterThan(0);
    expect(a.hiddenBytes).toBe(office);
  });

  it('the "before" figure of the page counts a wrapped, mixed-case data: picture of the pasted source once (base64-photo fixture)', async () => {
    const source = readFileSync(join(ROOT, 'tests/node/fixtures/signature/html/base64-photo.html'), 'utf8');
    const a = (await analyse(source)) as Analysis & { model: EngineModule.SigModel; baselineText: string };
    expect(a.model.dataUris.some((uri) => source.includes(uri))).toBe(true);
    expect(a.model.dataUris.every((uri) => source.includes(uri))).toBe(false);
    // As the page measures "before" (signature.js renderResult): the raw source with the model's data: URIs.
    const m = meter.measure({ html: source, text: '', dataUris: a.model.dataUris, hiddenBytes: 0, images: [] }, LIMITS);
    const bare = source.replace(/src="[Dd]ata:[^"]*"/g, 'src=""');
    expect(bare).not.toMatch(/base64/i);
    expect(m.htmlWire).toBe(meter.qpBytes(bare));
  });

  it('fills the picture fields: a data: picture from its own bytes, another from the file chosen for it', async () => {
    const html = `<p><img src="${dataUri(PHOTO)}" width="60" height="20" alt="a"><img src="cid:logo@x" alt="b"><img src="https://example.com/c.gif" alt="c"></p>`;
    const a = (await analyse(html, { files: { 1: { bytes: SMALL_JPEG, name: 'logo.jpg' } } })) as Analysis & { model: EngineModule.SigModel; placeholderImages: number[] };
    expect(a.model.images.map((image) => [image.kind, image.bytes, image.pixelWidth, image.pixelHeight, image.frames])).toEqual([
      ['data', PHOTO.length, 60, 20, 1],
      ['cid', SMALL_JPEG.length, 30, 10, 1],
      ['remote', null, null, null, null],
    ]);
    expect(a.placeholderImages).toEqual([]);
  });

  it('a data: picture whose bytes are not a picture is shown as the placeholder in the preview', async () => {
    const garbage = `data:image/png;base64,${Buffer.from('not a picture at all').toString('base64')}`;
    const a = (await analyse(`<p><img src="${garbage}" alt="x" width="10" height="10"></p>`)) as Analysis & { placeholderImages: number[]; baselinePreview: string; model: EngineModule.SigModel };
    expect(a.placeholderImages).toEqual([0]);
    expect(a.baselinePreview).not.toContain(garbage.slice(22));
    expect(a.model.images[0]).toMatchObject({ bytes: 20, pixelWidth: null });
  });
});

/* ------------------------------------------------------------------ shrink: the tree steps */

describe('shrink: the steps and the look check (5.5)', () => {
  it('lists the ticked steps in REDUCE_ORDER; unticked steps are not run', async () => {
    const { result } = await run(SIG, {});
    expect(result.ok).toBe(true);
    expect(result.steps.map((step) => step.step)).toEqual([...engine.REDUCE_ORDER]);
    expect(stepOf(result, 'images')).toEqual({ step: 'images', applied: false, savedChars: 0, reason: 'not-applicable', diffs: [] });
    const some = await run(SIG, { steps: { colours: true, spans: false, 'copy-residue': true } });
    expect(some.result.steps.map((step) => step.step)).toEqual(['copy-residue', 'colours']);
    const none = await run(SIG, { steps: {} });
    expect(none.result.steps).toEqual([]);
    expect(none.result.html).toBe(engine.serialize(none.analysis.sanitized as EngineModule.Sanitized));
  });

  it('applies a step that makes the HTML shorter and reports the characters it saved', async () => {
    const { analysis, result } = await run(SIG, { steps: { 'copy-residue': true, colours: true } });
    const before = analysis.baselineHtml;
    const residue = stepOf(result, 'copy-residue');
    const colours = stepOf(result, 'colours');
    expect(residue).toMatchObject({ applied: true, reason: null, diffs: [] });
    expect(colours).toMatchObject({ applied: true, reason: null });
    expect(residue.savedChars + colours.savedChars).toBe(before.length - result.html.length);
    expect(result.html).not.toContain('orphans');
    expect(result.html).toContain('#111111');
    expect(result.text).toBe(pipeline.plainTextOf(engine, result.sanitized.tree));
    expect(result.previewHtml).toBe(engine.serialize(result.sanitized, { preview: true, placeholderImages: [] }));
  });

  it('the plain text to copy has no picture mark (U+FFFC) and no line left empty by a picture', async () => {
    const html = '<table><tr><td><img src="https://example.com/logo.png" width="80" height="20" alt="ACME"></td><td>Sam Doe<br>Director <img src="cid:x@y" alt="i"> Sales</td></tr></table>';
    const { analysis, result } = await run(html, { steps: {} });
    expect(engine.textOf(result.sanitized.tree)).toContain('\uFFFC');
    expect(result.text).toBe('Sam Doe\nDirector Sales');
    expect((analysis as Analysis & { baselineText: string }).baselineText).toBe('Sam Doe\nDirector Sales');
  });

  it('a step that changes something but saves nothing has reason no-saving; one with nothing to do, not-applicable', async () => {
    const { result } = await run('<p>Alex\nExample</p>', { steps: { whitespace: true, classes: true } });
    expect(engine.reduce(engine.sanitize('<p>Alex\nExample</p>', LIMITS), 'whitespace').changed).toBeGreaterThan(0);
    expect(stepOf(result, 'whitespace')).toEqual({ step: 'whitespace', applied: false, savedChars: 0, reason: 'no-saving', diffs: [] });
    expect(stepOf(result, 'classes')).toMatchObject({ applied: false, reason: 'not-applicable' });
    expect(result.html).toBe('<p>Alex\nExample</p>');
    const pre = await run('<style>p{white-space:pre-wrap}</style><p>a   b</p>', { steps: { whitespace: true } });
    expect(stepOf(pre.result, 'whitespace')).toMatchObject({ applied: false, reason: 'not-applicable' });
  });

  it('layer 1 alone (no renderSnapshot): a step that changes the words is not applied, with a text diff', async () => {
    const gluing = { ...engine, reduce: (s: EngineModule.Sanitized, option: EngineModule.ReduceOption) => (option === 'whitespace' ? { result: engine.sanitize('<p>AlexExample</p>', LIMITS), changed: 1, applicable: true } : engine.reduce(s, option)) };
    const analysis = await analyse('<p>Alex   Example</p>');
    const result = (await pipeline.shrink(analysis, choices({ steps: { whitespace: true } }), shrinkDeps({ engine: gluing }))) as Result;
    expect(stepOf(result, 'whitespace')).toMatchObject({ applied: false, reason: 'look', savedChars: 0 });
    expect(stepOf(result, 'whitespace').diffs).toEqual([{ kind: 'text', at: 4, before: 'Alex Example', after: 'AlexExample' }]);
    expect(result.html).toBe('<p>Alex   Example</p>');
  });

  it('a renderSnapshot that gives a different snapshot: reason look, the diffs, and the HTML as it was', async () => {
    const calls: Array<[string, number, number]> = [];
    const renderSnapshot = async (previewHtml: string, width: number, timeout: number) => {
      calls.push([previewHtml, width, timeout]);
      return snapshotOf(previewHtml.includes('orphans') ? previewHtml : `${previewHtml}MOVED`);
    };
    const { analysis, result } = await run(SIG, { steps: { 'copy-residue': true } }, { renderSnapshot });
    expect(stepOf(result, 'copy-residue')).toEqual({ step: 'copy-residue', applied: false, savedChars: 0, reason: 'look', diffs: [{ kind: 'size', before: [600, 100], after: [600, 120] }] });
    expect(result.html).toBe(analysis.baselineHtml);
    expect(calls).toHaveLength(2);
    expect(calls[0]).toEqual([analysis.baselinePreview, LIMITS.lookFrameWidthPx, LIMITS.lookTimeoutMs]);
  });

  it('the baseline is drawn once; a step with the same snapshot is applied', async () => {
    const calls: string[] = [];
    const renderSnapshot = async (previewHtml: string) => {
      calls.push(previewHtml);
      return snapshotOf(previewHtml);
    };
    const { analysis, result } = await run(SIG, { steps: { 'copy-residue': true, colours: true, spans: true } }, { renderSnapshot });
    expect(result.steps.map((step) => step.applied)).toEqual([true, true, true]);
    expect(calls.filter((html) => html === analysis.baselinePreview)).toHaveLength(1);
    expect(calls).toHaveLength(4);
  });

  it('a renderSnapshot that rejects, or never answers, gives look-unavailable and the step is not applied', async () => {
    const rejecting = async () => {
      throw new Error('no frame');
    };
    const { analysis, result } = await run(SIG, { steps: { 'copy-residue': true, colours: true } }, { renderSnapshot: rejecting });
    expect(result.steps.map((step) => step.reason)).toEqual(['look-unavailable', 'look-unavailable']);
    expect(result.html).toBe(analysis.baselineHtml);
    const silent = () => new Promise(() => {});
    const quick = { ...LIMITS, lookTimeoutMs: 10 };
    const late = (await pipeline.shrink(analysis, choices({ steps: { colours: true } }), shrinkDeps({ renderSnapshot: silent, limits: quick }))) as Result;
    expect(stepOf(late, 'colours')).toMatchObject({ applied: false, reason: 'look-unavailable' });
  });

  it('a throw inside a step gives ok: false; so does an analysis that is not ok; shrink never throws', async () => {
    const analysis = await analyse(SIG);
    const broken = { ...engine, reduce: () => { throw new Error('bug'); } };
    expect(await pipeline.shrink(analysis, choices(), shrinkDeps({ engine: broken }))).toEqual({ ok: false, error: 'failed' });
    expect(await pipeline.shrink({ ok: false, error: 'empty' }, choices(), shrinkDeps())).toEqual({ ok: false, error: 'failed' });
    await expect(pipeline.shrink(analysis, choices(), undefined)).resolves.toEqual({ ok: false, error: 'failed' });
    const replaceThrows = { ...engine, replaceImage: () => { throw new Error('bug'); } };
    const withPicture = await analyse(`<p><img src="${dataUri(PHOTO)}" width="30" height="10" alt="a"></p>`);
    const optimiseImage = fakeOptimise(() => made(SMALL_JPEG, 'image/jpeg')).fn;
    expect(await pipeline.shrink(withPicture, choices({ steps: { images: true } }), shrinkDeps({ engine: replaceThrows, optimiseImage }))).toEqual({ ok: false, error: 'failed' });
  });
});

/* ------------------------------------------------------------------ shrink: the pictures */

describe('shrink: the images step (5.4, 5.5)', () => {
  const PICTURES = `<p><img src="${dataUri(PHOTO)}" width="30" height="10" alt="d"> <img src="cid:image001.png@01D9" width="64" height="64" alt="c"> <img src="https://example.com/logo.png" width="120" height="40" alt="r"> <img src="sig_files/image002.jpg" width="50%" alt="p"></p>`;
  const FILES = { 1: { bytes: png(128, 128), name: 'image001.PNG' }, 2: { bytes: png(240, 80), name: 'logo.png' }, 3: { bytes: png(100, 100), name: 'C:\\fakepath\\image002.png' } };

  it('passes keepMime for every picture that is not data:, scale 2 for http(s) pictures whatever choices.scale is, and the displayed size', async () => {
    const fake = fakeOptimise((bytes) => made(bytes, 'image/png', []));
    await run(PICTURES, { steps: { images: true }, files: FILES, scale: 1, fewColours: true, flatten: true }, { optimiseImage: fake.fn });
    expect(fake.calls.map((call) => call.options)).toEqual([
      { displayWidth: 30, displayHeight: 10, scale: 1, fewColours: true, flatten: true, firstFrameOnly: false, keepMime: false },
      { displayWidth: 64, displayHeight: 64, scale: 1, fewColours: true, flatten: true, firstFrameOnly: false, keepMime: true },
      { displayWidth: 120, displayHeight: 40, scale: 2, fewColours: true, flatten: true, firstFrameOnly: false, keepMime: true },
      { displayWidth: null, displayHeight: null, scale: 1, fewColours: true, flatten: true, firstFrameOnly: false, keepMime: true },
    ]);
    expect(Buffer.from(fake.calls[0]!.bytes).equals(Buffer.from(PHOTO))).toBe(true);
    const sharp = fakeOptimise((bytes) => made(bytes, 'image/png', []));
    await run(PICTURES, { steps: { images: true }, files: FILES, scale: 2 }, { optimiseImage: sharp.fn });
    expect(sharp.calls.map((call) => call.options.scale)).toEqual([2, 2, 2, 2]);
  });

  it('the displayed size of a data: picture is its box in the baseline snapshot; sizes that disagree with the style are not used', async () => {
    const fake = fakeOptimise((bytes) => made(bytes, 'image/png', []));
    const renderSnapshot = async () => ({ text: '', runs: [], starts: [], blocks: [], images: [[12, 12, 45, 15]], boxes: [], size: [600, 50] });
    await run(`<p><img src="${dataUri(PHOTO)}" alt="d"></p>`, { steps: { images: true } }, { optimiseImage: fake.fn, renderSnapshot });
    expect(fake.calls[0]!.options).toMatchObject({ displayWidth: 45, displayHeight: 15 });
    const styled = fakeOptimise((bytes) => made(bytes, 'image/png', []));
    const { result } = await run(`<p><img src="${dataUri(PHOTO)}" width="30" height="10" style="width:60px" alt="d"></p>`, { steps: { images: true } }, { optimiseImage: styled.fn });
    expect(styled.calls[0]!.options).toMatchObject({ displayWidth: null, displayHeight: null });
    expect(result.pictures[0]!.notes).toContain('own-size');
  });

  it('writes a smaller data: picture back into the HTML, with the type of the new file', async () => {
    const fake = fakeOptimise(() => made(SMALL_JPEG, 'image/jpeg', ['resized', 'to-jpeg']));
    const { analysis, result } = await run(`<p><img src="${dataUri(PHOTO)}" width="30" height="10" alt="d"></p>`, { steps: { images: true } }, { optimiseImage: fake.fn });
    const step = stepOf(result, 'images');
    expect(step).toMatchObject({ applied: true, reason: null });
    expect(step.savedChars).toBe(analysis.baselineHtml.length - result.html.length);
    expect(result.html).toContain(dataUri(SMALL_JPEG, 'image/jpeg'));
    expect(result.html).not.toContain('image/png');
    expect(result.pictures).toEqual([{ imageIndex: 0, name: 'signature-picture-1.jpg', mime: 'image/jpeg', before: PHOTO.length, after: SMALL_JPEG.length, bytes: null, replaced: true, notes: ['resized', 'to-jpeg'] }]);
    expect(result.model.images[0]).toMatchObject({ kind: 'data', mime: 'image/jpeg', bytes: SMALL_JPEG.length, pixelWidth: 30, pixelHeight: 10 });
  });

  it('a picture that is not data: becomes a download named after the chosen file; the HTML is not changed', async () => {
    const smaller = png(8, 8);
    const fake = fakeOptimise(() => made(smaller, 'image/png', ['resized', 'colours-256']));
    const { analysis, result } = await run(SIG, { steps: { images: true }, files: { 0: { bytes: png(128, 128), name: 'C:\\fakepath\\image001.PNG' } } }, { optimiseImage: fake.fn });
    expect(stepOf(result, 'images')).toMatchObject({ applied: true, savedChars: 0, reason: null });
    expect(result.html).toBe(analysis.baselineHtml);
    expect(result.pictures).toHaveLength(1);
    expect(result.pictures[0]).toMatchObject({ imageIndex: 0, name: 'image001.PNG', mime: 'image/png', after: smaller.length, replaced: false });
    expect(Buffer.from(result.pictures[0]!.bytes!).equals(Buffer.from(smaller))).toBe(true);
    expect(result.model.images[0]).toMatchObject({ kind: 'cid', bytes: smaller.length, pixelWidth: 8, pixelHeight: 8 });
  });

  it('the copy keeps the chosen file\'s own name when its extension already says the type (logo.jpeg stays logo.jpeg)', async () => {
    const html = '<p><img src="sig_files/logo.jpeg" width="30" height="10" alt="l"></p>';
    const names = async (name: string): Promise<string> => {
      const fake = fakeOptimise(() => made(SMALL_JPEG.subarray(0, SMALL_JPEG.length), 'image/jpeg', ['resized']));
      const bigger = new Uint8Array(SMALL_JPEG.length + 500);
      bigger.set(SMALL_JPEG);
      const { result } = await run(html, { steps: { images: true }, files: { 0: { bytes: bigger, name } } }, { optimiseImage: fake.fn });
      return result.pictures[0]!.name;
    };
    expect(await names('logo.jpeg')).toBe('logo.jpeg');
    expect(await names('C:\\fakepath\\IMG.JPG')).toBe('IMG.JPG');
    expect(await names('logo.png')).toBe('logo.jpg');
  });

  it('a data: picture the previews draw as the placeholder is not saved at the placeholder\'s size', async () => {
    const webpAsPng = `data:image/png;base64,${Buffer.from('RIFF\u0000\u0000\u0000\u0000WEBPVP8 not really').toString('base64')}`;
    const fake = fakeOptimise((bytes) => made(bytes, 'image/png', []));
    const renderSnapshot = async () => ({ text: '', runs: [], starts: [], blocks: [], images: [[12, 12, 1, 1]], boxes: [], size: [600, 50] });
    const { analysis, result } = await run(`<p><img src="${webpAsPng}" alt="Logo"></p>`, { steps: { images: true } }, { optimiseImage: fake.fn, renderSnapshot });
    expect((analysis as Analysis & { placeholderImages: number[] }).placeholderImages).toEqual([0]);
    expect(fake.calls[0]!.options).toMatchObject({ displayWidth: null, displayHeight: null });
    expect(result.pictures[0]!.notes).toContain('own-size');
  });

  it('an optimiseImage that reports animated-kept (or type-kept) leaves the picture alone', async () => {
    for (const note of ['animated-kept', 'type-kept']) {
      const fake = fakeOptimise((bytes) => ({ ...made(bytes, 'image/gif', [note]), kept: 'original' }));
      const { analysis, result } = await run(`<p><img src="${dataUri(PHOTO)}" width="30" height="10" alt="d"></p>`, { steps: { images: true } }, { optimiseImage: fake.fn });
      expect(result.html).toBe(analysis.baselineHtml);
      expect(result.pictures).toEqual([{ imageIndex: 0, name: 'signature-picture-1.png', mime: 'image/png', before: PHOTO.length, after: PHOTO.length, bytes: null, replaced: false, notes: [note] }]);
      expect(stepOf(result, 'images')).toMatchObject({ applied: false, reason: 'not-applicable' });
    }
  });

  it('a picture whose new file is not smaller is left as it is (no-saving)', async () => {
    const fake = fakeOptimise((bytes) => made(concat(bytes, [0]), 'image/png'));
    const { analysis, result } = await run(`<p><img src="${dataUri(PHOTO)}" width="30" height="10" alt="d"></p>`, { steps: { images: true } }, { optimiseImage: fake.fn });
    expect(result.html).toBe(analysis.baselineHtml);
    expect(result.pictures[0]).toMatchObject({ replaced: false, bytes: null, after: PHOTO.length });
    expect(stepOf(result, 'images')).toMatchObject({ applied: false, reason: 'no-saving' });
    const same = fakeOptimise((bytes) => made(bytes, 'image/png'));
    const file = await run(SIG, { steps: { images: true }, files: { 0: { bytes: PHOTO, name: 'a.png' } } }, { optimiseImage: same.fn });
    expect(file.result.pictures[0]).toMatchObject({ bytes: null, after: PHOTO.length });
  });

  it('a refusal of optimiseImage leaves the picture alone, with its code among the notes', async () => {
    const coded = Object.assign(new Error('x'), { code: 'output-too-large' });
    const fake = fakeOptimise(() => coded);
    const { result } = await run(`<p><img src="${dataUri(PHOTO)}" alt="d"></p>`, { steps: { images: true } }, { optimiseImage: fake.fn });
    expect(result.ok).toBe(true);
    expect(result.pictures[0]).toMatchObject({ replaced: false, bytes: null, notes: ['own-size', 'output-too-large'] });
    expect(stepOf(result, 'images')).toMatchObject({ applied: false, reason: 'not-applicable' });
  });

  it('when the look check rejects the step, the data: picture goes back; a smaller file to download stays', async () => {
    const renderSnapshot = async (previewHtml: string) => snapshotOf(previewHtml.includes('/9j/') || previewHtml.includes(Buffer.from(SMALL_JPEG).toString('base64').slice(0, 8)) ? `${previewHtml}MOVED` : previewHtml);
    const fake = fakeOptimise((bytes) => made(bytes === PHOTO || bytes.length === PHOTO.length ? SMALL_JPEG : png(4, 4), bytes.length === PHOTO.length ? 'image/jpeg' : 'image/png'));
    const html = `<p><img src="${dataUri(PHOTO)}" width="30" height="10" alt="d"><img src="cid:x@y" width="64" height="64" alt="c"></p>`;
    const { analysis, result } = await run(html, { steps: { images: true }, files: { 1: { bytes: png(64, 64), name: 'x.png' } } }, { optimiseImage: fake.fn, renderSnapshot });
    expect(stepOf(result, 'images')).toMatchObject({ applied: false, reason: 'look' });
    expect(result.html).toBe(analysis.baselineHtml);
    expect(result.pictures[0]).toMatchObject({ imageIndex: 0, replaced: false, bytes: null, after: PHOTO.length, mime: 'image/png' });
    expect(result.pictures[1]).toMatchObject({ imageIndex: 1, replaced: false, name: 'x.png' });
    expect(result.pictures[1]!.bytes).not.toBeNull();
  });

  it('without optimiseImage the step is not applicable, and every picture whose bytes the page has is still listed', async () => {
    const { result } = await run(PICTURES, { steps: { images: true }, files: FILES });
    expect(stepOf(result, 'images')).toMatchObject({ applied: false, reason: 'not-applicable' });
    expect(result.pictures.map((picture) => [picture.imageIndex, picture.name, picture.before, picture.after, picture.bytes, picture.replaced])).toEqual([
      [0, 'signature-picture-1.png', PHOTO.length, PHOTO.length, null, false],
      [1, 'image001.PNG', FILES[1].bytes.length, FILES[1].bytes.length, null, false],
      [2, 'logo.png', FILES[2].bytes.length, FILES[2].bytes.length, null, false],
      [3, 'image002.png', FILES[3].bytes.length, FILES[3].bytes.length, null, false],
    ]);
    const unticked = await run(PICTURES, { steps: { colours: true } });
    expect(unticked.result.pictures.map((picture) => picture.imageIndex)).toEqual([0]);
  });

  it('works with the real sniffing of signature-images.js on the result', () => {
    expect(images.sniffImage(SMALL_JPEG)).toMatchObject({ mime: 'image/jpeg', width: 30, height: 10 });
    expect(images.sniffImage(PHOTO)).toMatchObject({ mime: 'image/png', width: 60, height: 20 });
  });
});

/* ------------------------------------------------------------------ round 2: icons, logos, flags and plain text */

describe('rounds 3 to 5: SHRINK recognises LinkedIn\'s [in] square and every size by ICON_DATA (spec-round3.md 1.6, spec-round5.md 5.2 item 11)', () => {
  it('a signature at 24 px: LinkedIn\'s [in] square, X and Instagram, all at the slider\'s 24, are ours, with their bytes; at 16 too; with the switch off LinkedIn\'s is not', async () => {
    const fields = {
      name: 'Alex Example', social_linkedin: 'linkedin.com/in/alex-example', social_x: 'x.com/alexexample', social_instagram: 'instagram.com/alexexample',
      social_style: 'icons', social_icon_px: '24',
    };
    const { data, options, errors } = core.normalizeFields(fields, LIMITS);
    expect(errors).toEqual([]);
    const html = core.buildSignature(data, options) as string;
    const oursIn = async (shrinkModule: typeof pipeline, source: string) => {
      const analysis = (await shrinkModule.analyse(source, deps({ iconHosts: ['linktocard.com'] }))) as Analysis & { model: EngineModule.SigModel };
      expect(analysis.ok).toBe(true);
      return (analysis.model.images as Array<EngineModule.SigImage & { ours?: string }>).map((image) => [image.src.replace('https://linktocard.com/i/s3/', ''), image.ours ?? null, image.bytes ?? null]);
    };
    const ours = (shrinkModule: typeof pipeline) => oursIn(shrinkModule, html);
    expect(await ours(pipeline)).toEqual([
      ['li-2867b2-24.png', 'icon', ICON_DATA.glyphs.li.bytes[24]], ['x-000000-24.png', 'icon', ICON_DATA.glyphs.x.bytes[24]],
      ['instagram-ff0069-24.png', 'icon', ICON_DATA.glyphs.instagram.bytes[24]],
    ]);
    // At 16 (round 4 raised it to 30): /i/s3/instagram-ff0069-16.png (411 bytes) and /i/s3/li-2867b2-16.png are ours; a
    // logo_min_* field of an old form changes nothing (spec-round5.md 1.2).
    const small = core.normalizeFields({ ...fields, social_icon_px: '16', logo_min_instagram: 'word' }, LIMITS);
    expect(await oursIn(pipeline, core.buildSignature(small.data, small.options))).toEqual([
      ['li-2867b2-16.png', 'icon', ICON_DATA.glyphs.li.bytes[16]], ['x-000000-16.png', 'icon', ICON_DATA.glyphs.x.bytes[16]],
      ['instagram-ff0069-16.png', 'icon', 411],
    ]);
    expect(ICON_DATA.glyphs.instagram.bytes[16]).toBe(411);
    // Round 3's addresses are not ours: s1 is retired, and LinkedIn's glyph ids changed (spec-round4.md 1.1, 1.5).
    const retired = html.replace('/i/s3/li-2867b2-24.png', '/i/s3/linkedin-2867b2-24.png').replace('/i/s3/x-000000-24.png', '/i/s1/x-000000-24.png');
    expect((await oursIn(pipeline, retired)).map((entry) => entry[1])).toEqual([null, null, 'icon']);
    // The same HTML with SIGNATURE.linkedinLogo off: LinkedIn's address is not ours (the route would not serve it).
    vi.resetModules();
    vi.doMock('../../site/public/assets/js/signature-icon-data.js', async (importOriginal) => {
      const real = (await importOriginal()) as { ICON_DATA: { logos: Record<string, unknown> } };
      return { ICON_DATA: Object.freeze({ ...real.ICON_DATA, logos: Object.freeze({ ...real.ICON_DATA.logos, linkedinLogo: false }) }) };
    });
    let off: typeof pipeline;
    try {
      off = await import('../../site/public/assets/js/signature-shrink.js' as string);
    } finally {
      vi.doUnmock('../../site/public/assets/js/signature-icon-data.js');
      vi.resetModules();
    }
    const offOurs = await ours(off);
    expect(offOurs[0]![1]).toBeNull();
    expect(offOurs.slice(1).map((entry) => entry[1])).toEqual(['icon', 'icon']);
  });
});

describe('our icons, logos and flags through SHRINK (spec-round2.md 1.12, 1.15)', () => {
  /** A BUILD signature with seven logos (LinkedIn's among them, spec-round3.md 1.1), the website icon, contact icons, phone and
   * address flags and a name flag. */
  function iconSignature(): { html: string; data: Record<string, unknown>; options: Record<string, unknown> } {
    const { data, options, errors } = core.normalizeFields({
      name: 'Alex Example', title: 'Sales Manager', company: 'Example Co', phone: '+961 1 234 567', mobile: '+1 555 0101', email: 'alex@example.com',
      website: 'example.com', address: '1 Example Street\nSpringfield', map_url: 'maps.example.com/?q=1',
      social_linkedin: 'linkedin.com/in/alex-example', social_x: 'x.com/alexexample', social_facebook: 'facebook.com/alexexample', social_instagram: 'instagram.com/alexexample',
      social_github: 'github.com/alexexample', social_tiktok: 'tiktok.com/@alexexample', social_telegram: '@alex_example', social_website: 'on',
      social_style: 'icons', contact_marks: 'icons', icon_colour: 'custom', icon_hex: '#0f766e', flags: 'on', flag_phone: 'lb', flag_mobile: 'us',
      flag_place: 'name', flag_place_country: 'lb', name_font: 'georgia', font: 'verdana',
    }, LIMITS);
    expect(errors).toEqual([]);
    // The form offers one more flag, after the name or before the address; this hand-made signature has both.
    data.flags.address = 'lb';
    return { html: core.buildSignature(data, options), data, options };
  }
  /** Every img with its attributes and the link around it. */
  const pictures = (html: string): Array<Record<string, string | null>> => {
    const doc = engine.sanitize(html, LIMITS);
    const out: Array<Record<string, string | null>> = [];
    const walk = (nodes: EngineModule.SNode[], link: Record<string, string> | null): void => {
      for (const node of nodes) {
        if (node.t !== 'el') continue;
        const attrs = Object.fromEntries(node.attrs);
        if (node.name === 'img') out.push({ src: attrs.src ?? null, width: attrs.width ?? null, height: attrs.height ?? null, alt: attrs.alt ?? null, border: attrs.border ?? null, href: link?.href ?? null, target: link?.target ?? null, rel: link?.rel ?? null });
        walk(node.children, node.name === 'a' ? attrs : link);
      }
    };
    walk(doc.tree, null);
    return out;
  };

  it('every step but images keeps every picture (src, width, height, alt, border) inside the same link with its rel', async () => {
    const { html, data, options } = iconSignature();
    const before = pictures(html);
    expect(before.length).toBe(18);
    expect(before.filter((p) => p.target === '_blank').every((p) => p.rel === 'noopener')).toBe(true);
    const ours = core.signaturePictures(data, options) as Array<{ src: string }>;
    expect(new Set(before.map((p) => p.src))).toEqual(new Set(ours.map((p) => p.src)));
    for (const step of engine.REDUCE_ORDER.filter((id) => id !== 'images')) {
      const { analysis, result } = await run(html, { steps: { [step]: true } }, {}, { iconHosts: ['linktocard.com'] });
      expect(result.ok, step).toBe(true);
      expect(pictures(result.html), step).toEqual(before);
      expect(engine.sameContent(analysis.sanitized as EngineModule.Sanitized, result.sanitized), step).toEqual([]);
    }
    const all = await run(html, { steps: Object.fromEntries(engine.REDUCE_ORDER.filter((id) => id !== 'images').map((id) => [id, true])) }, {}, { iconHosts: ['linktocard.com'] });
    expect(pictures(all.result.html)).toEqual(before);
    // The builder's own output is already in the sanitiser's form: no step finds anything to do.
    expect(all.result.html).toBe(html);
    // With the images step ticked too: our pictures have no file the page holds, so the step has nothing to do.
    const images = await run(html, {}, { optimiseImage: async () => { throw new Error('not called'); } }, { iconHosts: ['linktocard.com'] });
    expect(stepOf(images.result, 'images')).toMatchObject({ applied: false, reason: 'not-applicable' });
    expect(pictures(images.result.html)).toEqual(before);
  });

  it('analyse gives each of our pictures its file\'s bytes and pixel size, so that the meter measures them ("either")', async () => {
    const { html, data, options } = iconSignature();
    const analysis = (await analyse(html, { iconHosts: ['linktocard.com'] })) as Analysis & { model: EngineModule.SigModel; baselineHtml: string; baselineText: string };
    const images = analysis.model.images as Array<EngineModule.SigImage & { ours?: string }>;
    expect(images.length).toBe(18);
    for (const image of images) {
      const found = core.ourPicture(image.src, ['linktocard.com']);
      expect(found, image.src).not.toBeNull();
      expect(image.ours).toBe(found.type);
      expect(image.bytes).toBe(found.type === 'icon' ? ICON_DATA.glyphs[found.glyph].bytes[found.px] : ICON_DATA.flags[found.cc].bytes[found.width]);
      // Every picture of ours is twice its CSS size; LinkedIn's [in] square too (spec-round4.md 1.1: every glyph is square).
      expect([image.pixelWidth, image.pixelHeight]).toEqual([2 * image.widthAttr!, 2 * image.heightAttr!]);
    }
    const m = meter.measure({ html: analysis.baselineHtml, text: analysis.baselineText, dataUris: analysis.model.dataUris, hiddenBytes: analysis.hiddenBytes, images: images.map((image) => ({ bytes: image.bytes, kind: meter.meterKind(image.kind) })) }, LIMITS);
    expect(m.unmeasuredImages).toBe(0);
    expect(m.mode).toBe('either');
    expect(m.imageBytes).toBe(images.reduce((sum, image) => sum + image.bytes!, 0));
    // The same address twice (the flag before the phone and before the address) is two pictures in the HTML; BUILD's list counts it once.
    const distinct = (core.signaturePictures(data, options) as Array<{ bytes: number }>).reduce((sum, p) => sum + p.bytes, 0);
    expect(m.imageBytes).toBeGreaterThanOrEqual(distinct);
    // Without iconHosts, or on another host, they are remote pictures of unknown size, as in version 1.
    const plain = (await analyse(html)) as Analysis & { model: EngineModule.SigModel };
    expect(plain.model.images.every((image) => image.bytes === null && !('ours' in image))).toBe(true);
    const staging = (await analyse(html.split('https://linktocard.com/').join('https://staging.example.workers.dev/'), { iconHosts: ['staging.example.workers.dev', 'linktocard.com'] })) as Analysis & { model: EngineModule.SigModel };
    expect(staging.model.images.every((image) => typeof image.bytes === 'number')).toBe(true);
    // shrink's result model keeps them measured.
    const { result } = await run(html, { steps: { whitespace: true } }, {}, { iconHosts: ['linktocard.com'] });
    expect(result.model.images.map((image) => image.bytes)).toEqual(images.map((image) => image.bytes));
  });

  it('"Copy as plain text" writes each link with its address, the way BUILD does', async () => {
    const sep = '<span style="color:#767676">&nbsp;|&nbsp;</span>';
    const pasted = `<div>Alex Example<br>Sales Manager<br><a href="tel:+15550100">+1 555 0100</a>${sep}<a href="mailto:alex@example.com">alex@example.com</a><br><a href="https://example.com/">example.com</a><br><a href="https://www.linkedin.com/in/alex">LinkedIn</a>${sep}<a href="https://x.com/alex">X</a>${sep}<a href="https://instagram.com/alex">Instagram</a></div>`;
    const { analysis, result } = await run(pasted, { steps: {} });
    const expected = 'Alex Example\nSales Manager\n+1 555 0100 | alex@example.com\nhttps://example.com/\nLinkedIn: https://www.linkedin.com/in/alex\nX: https://x.com/alex\nInstagram: https://instagram.com/alex';
    expect((analysis as Analysis & { baselineText: string }).baselineText).toBe(expected.replace(' | ', '\u00a0|\u00a0'));
    expect(result.text).toBe((analysis as Analysis & { baselineText: string }).baselineText);
    // A BUILD signature with logos, read back: one "Name: address" line per logo, from the alt texts.
    const { html } = iconSignature();
    const text = ((await analyse(html, { iconHosts: ['linktocard.com'] })) as Analysis & { baselineText: string }).baselineText;
    for (const line of ['X: https://x.com/alexexample', 'Facebook: https://facebook.com/alexexample', 'Telegram: https://t.me/alex_example', 'LinkedIn: https://linkedin.com/in/alex-example', 'Website: https://example.com/']) {
      expect(text.split('\n'), line).toContain(line);
    }
    expect(text).not.toMatch(/\uFFFC/);
  });

  it('"Copy as plain text" of a BUILD signature with contact icons, labels or flags gives each address once, as BUILD does (ICO-1)', async () => {
    const read = async (extra: Record<string, string>): Promise<{ text: string; build: string }> => {
      const { data, options, errors } = core.normalizeFields({
        name: 'Ada Example', title: 'Sales', phone: '+961 1 234 567', mobile: '+1 555 0101', fax: '+1 555 0102', email: 'ada@example.com',
        website: 'example.com', booking: 'cal.com/ada', address: '1 Main St\nSpringfield', map_url: 'maps.example.com/x', social_whatsapp: '+1 555 0103', whatsapp_show: 'line',
        social_x: 'x.com/ada', social_instagram: 'instagram.com/ada', social_website: 'on', social_style: 'icons', flags: 'on', flag_phone: 'lb', flag_mobile: 'us',
        image: { delivery: 'hosted', url: 'https://example.com/ada.png', width: 80, height: 80, alt: 'Ada Example' },
        // The "Made with" line (spec-round6.md 2.14) unticked: its own test is below.
        made_with: 'off', ...extra,
      }, LIMITS);
      expect(errors).toEqual([]);
      const html = core.buildSignature(data, options);
      const { analysis, result } = await run(html, { steps: { whitespace: true } }, {}, { iconHosts: ['linktocard.com'] });
      const text = (analysis as Analysis & { baselineText: string }).baselineText;
      expect(result.text).toBe(text);
      return { text, build: core.buildPlainText(data, options) };
    };
    const icons = await read({ contact_marks: 'icons' });
    expect(icons.text).toBe([
      'Ada Example', 'Sales', 'Phone: +961 1 234 567', 'Mobile: +1 555 0101', 'WhatsApp: +1 555 0103', 'Fax: +1 555 0102', 'Email: ada@example.com',
      'Website: https://example.com/', 'Booking: https://cal.com/ada', '1 Main St, Springfield: https://maps.example.com/x', 'X: https://x.com/ada', 'Instagram: https://instagram.com/ada',
    ].join('\n'));
    // Every line of BUILD's own plain text is there, but the address (written with its map link instead).
    for (const line of icons.build.split('\n').filter((line) => !line.startsWith('Address: '))) expect(icons.text.split('\n'), line).toContain(line);
    const labels = await read({ contact_marks: 'labels' });
    expect(labels.text.split('\n').slice(2, 10)).toEqual(['T: +961 1 234 567', 'M: +1 555 0101', 'WA: +1 555 0103', 'F: +1 555 0102', 'E: ada@example.com', 'W: https://example.com/', 'B: https://cal.com/ada', 'A:']);
    for (const { text } of [icons, labels, await read({ contact_marks: 'none' })]) {
      // No flag gives its country, no address is written twice, and the photo and the Website logo add nothing.
      expect(text).not.toMatch(/Lebanon|United States|Ada Example:/);
      for (const address of ['+961 1 234 567', '+1 555 0101', '+1 555 0103', 'ada@example.com', 'https://example.com/', 'https://maps.example.com/x', 'https://x.com/ada']) {
        expect(text.split(address).length - 1, address).toBe(1);
      }
    }
  });
});

/* ------------------------------------------------------------------ the "Made with Link To Card" line (spec-round6.md 2.14) */

describe('SHRINK and the "Made with Link To Card" line of BUILD (spec-round6.md 2.14)', () => {
  const LINE = `<a href="${core.MADE_WITH.href}" target="_blank" rel="noopener" style="color:#666666;text-decoration:none"><span style="color:#666666;text-decoration:none">Made with Link To Card</span></a>`;
  const signature = (extra: Record<string, string>): { html: string; text: string } => {
    const { data, options, errors } = core.normalizeFields({ ...core.EXAMPLE_FIELDS, disclaimer: 'This email is confidential.', ...extra }, LIMITS);
    expect(errors).toEqual([]);
    return { html: core.buildSignature(data, options) as string, text: core.buildPlainText(data, options) as string };
  };

  it('a BUILD signature with the line comes back from every step with the line exactly as it was, and its plain text ends with it', async () => {
    for (const template of core.TEMPLATES as string[]) {
      const { html, text } = signature({ template });
      expect(html.split(LINE), template).toHaveLength(2);
      const { analysis, result } = await run(html, { steps: { 'copy-residue': true, colours: true, whitespace: true, spans: true, classes: true } }, {}, { iconHosts: ['linktocard.com'] });
      // The clean-up gives the tool's own signature back as it is, the line included; the optional steps keep the line
      // exactly, as the last row, and add nothing.
      expect(analysis.baselineHtml, template).toBe(html);
      expect(result.html.split(LINE), template).toHaveLength(2);
      expect(result.html.endsWith(`${LINE}</td></tr></table>`), template).toBe(true);
      const read = (analysis as Analysis & { baselineText: string }).baselineText;
      expect(read.split('\n').at(-1), template).toBe('Made with Link To Card: https://linktocard.com/');
      expect(text.split('\n').at(-1), template).toBe('Made with Link To Card: https://linktocard.com/');
    }
  });

  it('SHRINK adds no line of its own: a signature without the line, the tool\'s or a pasted one, comes out without it (W-A7b stays true)', async () => {
    const pasted = [
      ...['base64-photo.html', 'classes-style-block.html', 'icons-hotlinked.html', 'svg-icons.html', 'tracking-copy.html', 'word-signature.htm'].map((name) => readFileSync(join(ROOT, 'tests/node/fixtures/signature/html', name), 'utf8')),
      signature({ made_with: 'off' }).html,
    ];
    for (const html of pasted) {
      expect(html).not.toMatch(/made with|link to card/i);
      const { analysis, result } = await run(html, { steps: { 'copy-residue': true, colours: true, whitespace: true, spans: true, classes: true } }, {}, { iconHosts: ['linktocard.com'] });
      expect(analysis.ok).toBe(true);
      for (const out of [analysis.baselineHtml, result.html, result.text, (analysis as Analysis & { baselineText: string }).baselineText]) {
        expect(out).not.toMatch(/made with|link to card|href="https:\/\/linktocard\.com/i);
      }
    }
    // The pipeline has no word of the line, and the core's constant is not imported by it.
    expect(readFileSync(join(ROOT, 'site/public/assets/js/signature-shrink.js'), 'utf8')).not.toMatch(/made ?with|MADE_WITH/i);
  });
});

/* ------------------------------------------------------------------ the rules of 7.1 for these page scripts */

describe('the three lane 2b page scripts (7.1)', () => {
  const read = (name: string): string => readFileSync(join(ROOT, 'site/public/assets/js', name), 'utf8');
  const FILES = ['signature-images.js', 'signature-look.js', 'signature-shrink.js'];
  const FORBIDDEN = ['fetch(', 'XMLHttpRequest', 'sendBeacon', 'WebSocket', 'EventSource', '.submit(', 'requestSubmit', 'postMessage', 'importScripts', 'RTCPeerConnection', 'window.open', 'location.assign(', 'location.replace(', 'location.href =', 'new Image(', 'localStorage', 'sessionStorage', 'indexedDB', 'document.cookie', 'innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'DOMParser', 'createContextualFragment', 'eval(', 'new Function'];

  it('hold none of the forbidden names; srcdoc only in signature-look.js; no navigator; no feature marker; relative imports only', () => {
    for (const name of FILES) {
      const code = read(name);
      for (const word of FORBIDDEN) expect(code.includes(word), `${name}: ${word}`).toBe(false);
      expect(code.includes('navigator.'), name).toBe(false);
      expect(code.includes('srcdoc'), name).toBe(name === 'signature-look.js');
      expect(code, name).not.toMatch(/^\s*\/\/ feature:/m);
      for (const [, path] of code.matchAll(/^import [^;]*from '([^']+)';/gm)) expect(path!.startsWith('./'), `${name}: ${path}`).toBe(true);
    }
  });
});
