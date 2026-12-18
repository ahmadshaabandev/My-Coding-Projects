// The email signature tool's page (lane 3; build spec 7.5 and 8.5, reports/email-signature-tool/spec.md): the page
// file, the page script signature.js and its three helpers (clipboard, install guides, messages).
//
// The page is driven on FakePage (tests/node/helpers/fake-dom.ts, not edited) the way tests/node/ai-paid-flow.test.ts
// drives the AI pages: signature.js is imported first (it does nothing without a page), then the fake page's document
// and window are put in place and start(fakes) is called. What the fake cannot do (frames, canvas, files, the
// clipboard) goes through `deps`: the test passes fakes for the clipboard, the pictures (signature-images.js), the
// preview and look check (signature-look.js) and the SHRINK pipeline (signature-shrink.js), so it depends on none of
// lane 2b's modules. The core library (lane 1) is the real one.
//
// Round 2 (reports/email-signature-tool/spec-round2.md 3.6, work order PAGE) adds contact icons and labels, flags,
// logos, fonts, colour notes and plurals. Until the CORE order of round 2 is merged, the core library has none of its
// new exports: `roundTwoCore` stands in for the missing ones (small, of the same shape) and leaves every export the
// library has alone, so once CORE is merged these tests drive the real one. Expected values are always worked out
// through the same core object the page was given (`o.core`).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { SIGNATURE } from '../../src/config';
import { buildBrowserBundles } from '../../scripts/build-browser-bundles.mts';
import { SIGNATURE_HTML_BUNDLE, SIGNATURE_PNG_BUNDLE, renderSite } from '../../scripts/build-site';
import { FakePage, settle, type FakeElement } from './helpers/fake-dom';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const JS = join(ROOT, 'site/public/assets/js');
const PAGE_SOURCE = readFileSync(join(ROOT, 'site/pages/tools/email-signature-generator.html'), 'utf8');
const PAGE_URL = 'https://linktocard.com/tools/email-signature-generator';
const NOW = new Date('2026-12-16T12:00:00Z');

/* eslint-disable @typescript-eslint/no-explicit-any -- plain browser modules without types, loaded by path */
type Loose = any;
const load = async (name: string): Promise<Loose> => (await import(pathToFileURL(join(JS, name)).href)) as Loose;

let page: { start(deps?: Record<string, unknown>): unknown };
let core: Loose;
/** The core the page is given: the real library, with stand-ins for round 2 exports it does not have yet. */
let r2core: Loose;
let meter: Loose;
/** The real signature-look.js: its pure fitScale stands behind the fake look's. */
let lookReal: Loose;
let messages: {
  MESSAGES: Record<string, string>; CODE_IDS: Record<string, Record<string, string>>; message(id: string, values?: Record<string, unknown>): string;
  part(id: string, index: number, values?: Record<string, unknown>): string; counted(n: number, one: string, other: string, values?: Record<string, unknown>): string;
  bytesPart(bytes: number): string;
};
let guides: { GUIDES: Record<string, { name: string; paste: string[]; picture: string[]; source: string[]; notes: string[] }>; guideFor(app: string, delivery: string, limits: unknown, values?: Record<string, unknown>): { title: string; steps: string[]; notes: string[] } };
let clipboard: { copyRich(input: { html: string; text: string }, env?: unknown): Promise<string>; copyPlain(text: string, env?: unknown): Promise<string> };
let builtPage = '';

beforeAll(async () => {
  // The site build needs the two bundles (build outputs, not committed): `npm test` builds them first.
  if (![SIGNATURE_HTML_BUNDLE, SIGNATURE_PNG_BUNDLE].every((bundle) => existsSync(join(ROOT, 'site/public', bundle)))) await buildBrowserBundles();
  // Imported before any page is in place: the module must not start by itself in Node.
  page = await load('signature.js');
  core = await load('signature-core.js');
  meter = await load('signature-meter.js');
  lookReal = await load('signature-look.js');
  messages = await load('signature-messages.js');
  guides = await load('signature-guides.js');
  lintModule = await load('signature-lint.js');
  clipboard = await load('signature-clipboard.js');
  r2core = roundTwoCore(core);
  const site = renderSite({ env: { SITE_FEATURES: 'signature' }, now: NOW });
  builtPage = site.pages.find((entry) => entry.outPath === 'tools/email-signature-generator.html')?.html ?? '';
}, 120_000);

const say = (id: string, values?: Record<string, unknown>): string => messages.message(id, values);
/** "1 character", "1,234 characters": the count fragments the page writes (spec-round2.md 1.11). */
const chars = (n: number): string => messages.counted(n, 'W-N1', 'W-N2');
const ORIGIN = 'https://linktocard.com';

/* ------------------------------------------------------------------ round 2 stand-ins for the core (until CORE is merged) */

const STAND_IN_FLAGS = [{ cc: 'ca', name: 'Canada' }, { cc: 'fr', name: 'France' }, { cc: 'lb', name: 'Lebanon' }, { cc: 'us', name: 'United States' }];
const STAND_IN_CODES: Record<string, string[]> = { 1: ['us', 'ca'], 33: ['fr'], 961: ['lb'] };
const STAND_IN_LOGOS: Record<string, [string, string, boolean]> = { x: ['x', '000000', false], facebook: ['facebook', '0866ff', false], instagram: ['instagram', 'ff0069', true] };
const STAND_IN_GLYPHS = { company: 'office', phone: 'phone', mobile: 'mobile', whatsapp: 'chat', fax: 'fax', email: 'email', website: 'web', booking: 'calendar', address: 'pin' };

function roundTwoCore(real: Loose): Loose {
  if ('CONTACT_LINES' in real) return real;
  const lines = Object.keys(STAND_IN_GLYPHS);
  const options = (fields: Record<string, string>, base: Record<string, unknown>): Record<string, unknown> => ({
    ...base,
    socialStyle: fields.social_style || 'text', iconColour: fields.icon_colour || 'brand', iconHex: (fields.icon_hex || '#2563eb').toLowerCase(),
    contactMarks: fields.contact_marks || 'none', iconBase: fields.icon_base || ORIGIN, nameFont: fields.name_font || 'same', nameWeight: fields.name_weight || 'bold',
  });
  const wanted = (o: Record<string, string>): string => (o.iconColour === 'grey' ? '#767676' : o.iconColour === 'black' ? '#000000' : o.iconColour === 'white' ? '#ffffff' : o.iconColour === 'custom' ? o.iconHex! : o.accent!);
  const contrast = (a: string, b: string): number => real.contrastRatio(a, b);
  return {
    ...real,
    CONTACT_LINES: lines,
    CONTACT_GLYPHS: STAND_IN_GLYPHS,
    normalizeFields(fields: Record<string, string>, limits: unknown) {
      const norm = real.normalizeFields(fields, limits);
      const on = fields.flags === 'on';
      const flags = { phone: on && norm.data.phone ? fields.flag_phone || null : null, mobile: on && norm.data.mobile ? fields.flag_mobile || null : null, whatsapp: null, fax: null, address: null, name: null };
      return { ...norm, data: { ...norm.data, flags }, options: options(fields, norm.options) };
    },
    flagCountries: () => STAND_IN_FLAGS.map((entry) => ({ ...entry })),
    detectCountry(number: string) {
      const found = /^(?:\+|00)\s*(\d[\d\s()./-]*)$/.exec(String(number).trim());
      if (!found) return null;
      const digits = found[1]!.replace(/\D/g, '');
      for (let length = Math.min(3, digits.length); length >= 1; length -= 1) {
        const code = digits.slice(0, length);
        if (STAND_IN_CODES[code]) return { code, countries: [...STAND_IN_CODES[code]!] };
      }
      return null;
    },
    signaturePictures(data: Loose, o: Record<string, string>) {
      if (!data || !data.name) return [];
      const out: Array<{ src: string; bytes: number; type: string }> = [];
      const hex = wanted(o).slice(1);
      if (o.contactMarks === 'icons') for (const line of ['phone', 'mobile', 'email']) if (data[line]) out.push({ src: `${o.iconBase}/i/s3/${STAND_IN_GLYPHS[line as 'phone']}-${hex}-16.png`, bytes: 150 + out.length, type: 'icon' });
      if (data.flags && data.flags.phone) out.push({ src: `${o.iconBase}/assets/signature-flags/v1/${data.flags.phone}-16.png`, bytes: 120, type: 'flag' });
      if (o.socialStyle === 'icons' && o.template !== 'compact') {
        for (const item of data.social) {
          const logo = STAND_IN_LOGOS[item.id];
          if (logo) out.push({ src: `${o.iconBase}/i/s3/${logo[0]}-${o.iconColour === 'brand' || !logo[2] ? logo[1] : hex}-36.png`, bytes: 400, type: 'icon' });
        }
      }
      return out;
    },
    officialColourNetworks(data: Loose, o: Record<string, string>) {
      if (o.socialStyle !== 'icons' || o.iconColour === 'brand' || o.template === 'compact') return [];
      return data.social.filter((item: { id: string }) => STAND_IN_LOGOS[item.id] && !STAND_IN_LOGOS[item.id]![2]).map((item: { name: string }) => item.name);
    },
    iconColourCheck(o: Record<string, string>, limits: { iconContrastMin: number }) {
      const hex = o.iconColour === 'brand' ? o.accent! : wanted(o);
      const onLight = contrast(hex, '#ffffff');
      const onDark = contrast(hex, '#121212');
      return { hex, onLight, onDark, ok: onLight >= limits.iconContrastMin && onDark >= limits.iconContrastMin };
    },
  };
}

/* ------------------------------------------------------------------ the fakes */

const ENGINE = {
  looksLikeHtmlSource: (plain: string): boolean => /^\s*</.test(plain),
  decodeHtmlBytes: (bytes: Uint8Array): string => new TextDecoder().decode(bytes),
};

function report(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    comments: 0, officeComments: 0, dropped: { script: 1 }, unwrapped: {}, renamed: {}, attrsDropped: 0, styleDropped: 0, backgroundsDropped: 0,
    styleBlocks: 0, atRules: {}, rulesDropped: 0, linksDropped: [{ text: 'Click me', scheme: 'javascript:' }], imagesRemoved: [],
    lostText: ['secret words'], lostTextTotal: 12, inserted: [], ...extra,
  };
}
function model(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    elements: [{ i: 0, parent: -1, tag: 'table', attrs: {}, style: [], hasText: true }], images: [], links: ['https://example.com/'],
    text: 'Alex Example', chars: 46, dataUris: [], hasStyleBlock: false, styleRules: 0,
    savings: { copyResidueChars: 0, editorCssChars: 0, whitespaceChars: 12, emptyWrappers: 0, rgbColours: 0 }, report: report(), ...extra,
  };
}
const CLEAN = '<table><tr><td>Alex Example</td></tr></table>';
function analysis(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ok: true, input: { chars: 1200, bytes: 1300 }, sanitized: {}, model: model(), hiddenBytes: 0,
    weights: [{ id: 'office', bytes: 0 }, { id: 'comments', bytes: 0 }, { id: 'style-blocks', bytes: 0 }, { id: 'inline-styles', bytes: 200 }, { id: 'data-images', bytes: 0 }, { id: 'attributes', bytes: 50 }, { id: 'removed-elements', bytes: 100 }, { id: 'whitespace', bytes: 12 }, { id: 'text', bytes: 300 }, { id: 'markup', bytes: 638 }],
    baselineHtml: CLEAN, baselinePreview: CLEAN, baselineText: 'Alex Example', ...extra,
  };
}
function shrinkResult(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ok: true, sanitized: {}, html: CLEAN, previewHtml: CLEAN, text: 'Alex Example', model: model(),
    steps: [{ step: 'whitespace', applied: true, savedChars: 12, reason: null, diffs: [] }, { step: 'colours', applied: false, savedChars: 0, reason: 'not-applicable', diffs: [] }],
    pictures: [], ...extra,
  };
}

interface Fakes {
  core: Loose;
  meter: Loose;
  lint: Loose;
  origin: string;
  clipboard: { copyRich: ReturnType<typeof vi.fn>; copyPlain: ReturnType<typeof vi.fn>; download: ReturnType<typeof vi.fn> };
  images: { sniffImage: ReturnType<typeof vi.fn>; optimiseImage: ReturnType<typeof vi.fn>; bytesToDataUri: ReturnType<typeof vi.fn> };
  look: {
    previewDocument: ReturnType<typeof vi.fn>; mountPreview: ReturnType<typeof vi.fn>; frameContentSize: ReturnType<typeof vi.fn>; renderSnapshot: null;
    signatureWidth: ReturnType<typeof vi.fn>; innerWidth: ReturnType<typeof vi.fn>; fitScale: ReturnType<typeof vi.fn>; PREVIEW_MARGIN_PX: number;
    naturalWidth: ReturnType<typeof vi.fn>; lastRowCell: ReturnType<typeof vi.fn>; cellAboveMadeWith: ReturnType<typeof vi.fn>; wideTextBlocks: ReturnType<typeof vi.fn>;
  };
  shrink: { loadEngine: ReturnType<typeof vi.fn>; analyse: ReturnType<typeof vi.fn>; shrink: ReturnType<typeof vi.fn> };
  readFile: ReturnType<typeof vi.fn>;
  objectUrl: ReturnType<typeof vi.fn>;
  revokeUrl: ReturnType<typeof vi.fn>;
  later: (fn: () => void, ms: number) => number;
  cancel: (id: number) => void;
}

interface Opened {
  fake: FakePage;
  fakes: Fakes;
  /** The core the page was given, with normalizeFields, signaturePictures, measure and budget as spies. */
  core: Loose;
  frames: FakeElement[];
  $: (id: string) => FakeElement;
  form: FakeElement;
  /** Runs what the page put off (the preview, a paused re-read) until nothing is left, then lets promises settle. */
  flush: () => Promise<void>;
  set: (name: string, value: string, kind?: 'input' | 'change') => Promise<void>;
  choose: (name: string, value: string) => Promise<void>;
  pickPicture: () => Promise<void>;
}

const idle = async (): Promise<void> => {
  for (let i = 0; i < 12; i += 1) await settle();
};

function open(overrides: Partial<Fakes> = {}): Opened {
  expect(builtPage).toContain('id="sig-app"');
  const fake = new FakePage(builtPage, PAGE_URL);
  Object.assign(globalThis, { document: fake.document, window: fake.window });
  const queue: Array<(() => void) | null> = [];
  const frames: FakeElement[] = [];
  const fakes: Fakes = {
    core: { ...r2core, normalizeFields: vi.fn(r2core.normalizeFields), signaturePictures: vi.fn(r2core.signaturePictures) },
    meter: { ...meter, measure: vi.fn(meter.measure), budget: vi.fn(meter.budget) },
    lint: { lint: vi.fn((...args: unknown[]) => lintReal(...args)) },
    origin: ORIGIN,
    clipboard: { copyRich: vi.fn(async () => 'event'), copyPlain: vi.fn(async () => 'event'), download: vi.fn() },
    images: {
      sniffImage: vi.fn(() => ({ mime: 'image/png', width: 600, height: 200, frames: 1, orientation: 1, hasExif: false })),
      optimiseImage: vi.fn(async (_bytes: Uint8Array, options: { displayWidth: number; scale: number }) => ({
        bytes: new Uint8Array(3894), mime: 'image/png', pixelWidth: options.displayWidth * options.scale, pixelHeight: Math.round((options.displayWidth * options.scale) / 3),
        displayWidth: options.displayWidth, displayHeight: Math.round(options.displayWidth / 3), originalBytes: 27_868, kept: 'new', notes: ['resized', 'colours-256', 'metadata-removed'],
      })),
      bytesToDataUri: vi.fn(() => 'data:image/png;base64,iVBORw0KGgo='),
    },
    look: {
      previewDocument: vi.fn((html: string, background: string) => `<!doctype html><body class="${background}">${html}</body>`),
      mountPreview: vi.fn((container: FakeElement, _doc: string, title: string) => {
        const frame = fake.document.createElement('iframe');
        frame.setAttribute('sandbox', 'allow-same-origin');
        frame.setAttribute('title', title);
        container.replaceChildren(frame);
        frames.push(frame);
        return frame;
      }),
      frameContentSize: vi.fn(() => ({ width: 412, height: 140 })),
      renderSnapshot: null,
      // Round 3 (spec-round3.md 1.4): the signature's own width, the preview box's inner width, the real fitScale.
      signatureWidth: vi.fn(() => 412),
      // Round 6 (spec-round6.md 1.2): the page measures the natural width, its paragraphs found by these two.
      naturalWidth: vi.fn((_frame: unknown, _paragraphsOf: unknown, _keepLinesPx?: number) => ({ width: 412, held: false })),
      lastRowCell: vi.fn((_doc: unknown) => []),
      // The release of 2026-12-18 (spec-round6.md 2.14): the disclaimer above the "Made with Link To Card" line.
      cellAboveMadeWith: vi.fn((_doc: unknown) => []),
      wideTextBlocks: vi.fn((_doc: unknown, _minPx: number) => []),
      innerWidth: vi.fn(() => 600),
      fitScale: vi.fn((need: number, available: number) => lookReal.fitScale(need, available)),
      PREVIEW_MARGIN_PX: 12,
    },
    shrink: { loadEngine: vi.fn(async () => ENGINE), analyse: vi.fn(async () => analysis()), shrink: vi.fn(async () => shrinkResult()) },
    readFile: vi.fn(async (file: { bytes: Uint8Array }) => file.bytes),
    objectUrl: vi.fn(() => 'blob:https://linktocard.com/0b6e7c1a'),
    revokeUrl: vi.fn(),
    later: (fn) => queue.push(fn),
    cancel: (id) => {
      queue[id - 1] = null;
    },
    ...overrides,
  };
  page.start(fakes as unknown as Record<string, unknown>);
  const $ = (id: string): FakeElement => {
    const found = fake.document.getElementById(id);
    if (!found) throw new Error(`#${id} is not on the page`);
    return found;
  };
  const form = $('sig-form');
  const flush = async (): Promise<void> => {
    for (let i = 0; i < queue.length; i += 1) {
      const fn = queue[i];
      queue[i] = null;
      if (fn) fn();
    }
    await idle();
  };
  const set = async (name: string, value: string, kind: 'input' | 'change' = 'change'): Promise<void> => {
    const control = form.elements[name] ?? $('sig-shrink-form').elements[name];
    if (!control) throw new Error(`no control named ${name}`);
    control.value = value;
    const owner = control.closest('form');
    await owner?.fire('input', { target: control });
    if (kind === 'change') await owner?.fire('change', { target: control });
  };
  const choose = async (name: string, value: string): Promise<void> => {
    const inputs = fake.document.querySelectorAll(`input[name="${name}"]`);
    for (const input of inputs) input.checked = input.getAttribute('value') === value;
    const chosen = inputs.find((input) => input.getAttribute('value') === value);
    if (!chosen) throw new Error(`no ${name} = ${value}`);
    await chosen.closest('form')?.fire('change', { target: chosen });
  };
  const pickPicture = async (): Promise<void> => {
    const input = $('sig-image-input');
    Object.assign(input, { files: [{ name: 'logo.png', size: 27_868, bytes: new Uint8Array(27_868) }] });
    await input.fire('change');
    await idle();
  };
  return { fake, fakes, core: fakes.core, frames, $, form, flush, set, choose, pickPicture };
}
let lintModule: Loose = null;
const lintReal = (...args: unknown[]): unknown => lintModule.lint(...args);

afterEach(() => {
  delete (globalThis as Record<string, unknown>).document;
  delete (globalThis as Record<string, unknown>).window;
});

/** The default form values, as normalizeFields reads them (spec-round2.md 3.4: checkboxes as 'on' or 'off'). */
const FORM_DEFAULTS = {
  mail_app: 'any', template: 'side', font: 'arial', name_font: 'same', name_weight: 'bold', size: 'medium', accent: '#2563eb', text_colour: '#666666',
  muted_colour: '#767676', social_style: 'text', social_icon_px: String(SIGNATURE.logoDefaultPx), icon_colour: 'brand', icon_hex: '#2563eb', cta_style: 'link',
  contact_marks: 'none', whatsapp_show: 'social', flags: 'off', flag_place: 'none', flag_phone: '', flag_mobile: '', flag_whatsapp: '', flag_fax: '',
  flag_place_country: '', social_website: 'off', mark_company: 'on', mark_phone: 'on', mark_mobile: 'on', mark_whatsapp: 'on', mark_fax: 'on',
  mark_email: 'on', mark_website: 'on', mark_booking: 'on', mark_address: 'on', icon_base: ORIGIN,
  // The release of 2026-12-18 (spec-round6.md 2.14): the "Made with Link To Card" box, ticked by default.
  made_with: 'on',
  // Round 3 (spec-round3.md 3.6): the dark groups of the page at their defaults; a network without a group gives ''.
  // Round 5 (spec-round5.md 1.1): no logo_min_* field any more.
  logo_dark_linkedin: 'keep', logo_dark_x: 'keep', logo_dark_instagram: 'keep', logo_dark_github: 'keep', logo_dark_tiktok: 'keep', logo_dark_pinterest: 'keep',
  logo_dark_threads: 'keep', logo_dark_facebook: '', logo_dark_whatsapp: '', logo_dark_telegram: '',
};
const expected = (fields: Record<string, unknown>): { html: string; text: string; preview: string } => {
  const norm = r2core.normalizeFields({ ...FORM_DEFAULTS, ...fields }, SIGNATURE);
  return { html: r2core.buildSignature(norm.data, norm.options), text: r2core.buildPlainText(norm.data, norm.options), preview: r2core.buildPreview(norm.data, norm.options, '') };
};
/** The fields the page handed normalizeFields last. */
const lastFields = (o: Opened): Record<string, string> => o.core.normalizeFields.mock.calls.at(-1)![0];
const factRows = (o: Opened, id: string): Array<[string, string]> => {
  const children = o.$(id).children;
  const rows: Array<[string, string]> = [];
  for (let i = 0; i + 1 < children.length; i += 2) rows.push([children[i]!.textContent, children[i + 1]!.textContent]);
  return rows;
};

/* ================================================================== the page file */

describe('the page file', () => {
  const tags = (name: string): string[] => [...PAGE_SOURCE.matchAll(new RegExp(`<${name}\\b[^>]*>`, 'g'))].map((match) => match[0]);

  it('cannot send anything: every <button> is type="button"; both forms are method="dialog", autocomplete="off", with no action', () => {
    const buttons = tags('button');
    expect(buttons.length).toBeGreaterThan(10);
    for (const button of buttons) expect(button, button).toMatch(/\stype="button"/);
    const forms = tags('form');
    expect(forms).toHaveLength(2);
    for (const form of forms) {
      expect(form).toMatch(/\smethod="dialog"/);
      expect(form).toMatch(/\sautocomplete="off"/);
      expect(form).not.toMatch(/\saction=/);
    }
  });

  it('holds no script, handler, inline style, frame or anything from another origin', () => {
    expect(PAGE_SOURCE).not.toMatch(/<script\b|<style\b|<iframe\b|\son[a-z]+\s*=|<[a-z][^>]*\sstyle\s*=/i);
    expect(PAGE_SOURCE).not.toMatch(/\s(?:src|href|action|srcset|poster)="(?:https?:)?\/\//i);
    // The only feature block is feature:previews around the link to the hub, which exists only with previews.
    expect(PAGE_SOURCE.match(/<!--[^>]*feature:[^>]*-->/g)).toEqual(['<!-- feature:previews -->', '<!-- /feature:previews -->']);
    // No literal [[ other than tokens.
    expect(PAGE_SOURCE.replace(/\[\[signature\.[A-Za-z.]+\]\]/g, '')).not.toContain('[[');
  });

  it('every text box has a maxlength, and the yearly inputs have a min and a max', () => {
    const inputs = tags('input');
    for (const input of inputs) {
      const type = /\stype="([^"]+)"/.exec(input)?.[1] ?? 'text';
      if (['text', 'url', 'email', 'tel', 'search'].includes(type)) expect(input, input).toMatch(/\smaxlength="[^"]+"/);
    }
    for (const textarea of tags('textarea').filter((tag) => /\sname="/.test(tag))) expect(textarea, textarea).toMatch(/\smaxlength="/);
    for (const name of ['emails_per_day', 'days_per_year', 'mailbox_gb', 'shrink_emails_per_day', 'shrink_days_per_year', 'shrink_mailbox_gb', 'image_width']) {
      const input = inputs.find((tag) => tag.includes(`name="${name}"`)) ?? '';
      expect(input, name).toMatch(/\smin="[^"]+"/);
      expect(input, name).toMatch(/\smax="[^"]+"/);
    }
  });

  it('every number in a sentence that states a limit comes from a token; only measured examples hold literal numbers', () => {
    // The sentences that report a measured example (or define a unit) keep their numbers: W-M27, W-M42, W-B33, W-D7, W-F3, W-F5,
    // and W-I70 the name of a licence.
    const MEASURED = [
      '1 KB is 1,024 bytes.', // W-M27
      '(38% and 51% larger in our two tests in Chrome)', // W-M42
      'A name in a box adds about 410 to 600 characters of HTML; a name as a word adds about 200.', // W-B33 (round 2: + rel="noopener")
      "The contact icons are Google's Material Symbols (Apache License 2.0), the flags come from flag-icons (MIT licence) and the logos are drawn from Simple Icons (CC0), except LinkedIn's, which is LinkedIn's own artwork.", // W-I70 (round 3)
      'which takes about 37% more room than the file', // W-D7
      'in our test, a 2.0 MB test picture used as it was would add about 2.8 MB to every email, and a copy made at twice the size it was shown at was under 6 KB.', // W-D7
      'A logo shown 120 pixels wide needs a file 120 or 240 pixels wide. In our tests with two test pictures such files were 2 to 6 KB.', // W-F3
      'the seven files we measured were 43 to 71 KB', // W-F5
      'in 37 Outlook emails we measured', // W-F5
    ];
    let text = PAGE_SOURCE.replace(/^---[\s\S]*?\n---\n/, '').replace(/\[\[[^\]]+\]\]/g, '').replace(/<[^>]*>/g, ' ');
    for (const sentence of MEASURED) {
      expect(text, sentence).toContain(sentence);
      text = text.split(sentence).join(' ');
    }
    expect(text.match(/[^\s]*\d[^\s]*/g)).toBeNull();
    // The tokens print the limits of SIGNATURE.
    const count = (n: number): string => n.toLocaleString('en-US');
    expect(builtPage).toContain(`From ${count(SIGNATURE.imageMinWidthPx)} to ${count(SIGNATURE.imageMaxWidthPx)}. The height follows.`);
    expect(builtPage).toContain(`Up to ${count(SIGNATURE.maxDisclaimerChars)} characters.`);
    expect(builtPage).toContain(`up to ${SIGNATURE.maxImageFileBytes / (1024 * 1024)} MB.`);
    expect(builtPage).toContain(`${count(SIGNATURE.defaultDaysPerYear)} is our starting assumption for working days.`);
    expect(builtPage).toContain(`Use fewer colours (${SIGNATURE.pngFewColours} instead of ${SIGNATURE.pngColours})`);
    expect(builtPage).toContain(`maxlength="${SIGNATURE.maxNameChars}"`);
    expect(builtPage).toContain(`max="${SIGNATURE.maxEmailsPerDay}"`);
  });
});

/* ================================================================== the scripts */

const SCRIPTS = ['signature.js', 'signature-core.js', 'signature-meter.js', 'signature-lint.js', 'signature-images.js', 'signature-look.js', 'signature-shrink.js', 'signature-clipboard.js', 'signature-guides.js', 'signature-messages.js', 'signature-icon-data.js'];

describe('the eleven page scripts', () => {
  it.each(SCRIPTS)('%s sends nothing anywhere, stores nothing and never turns text into HTML', (name) => {
    const source = readFileSync(join(JS, name), 'utf8');
    expect(source).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|\.submit\s*\(|requestSubmit|postMessage|importScripts|RTCPeerConnection/);
    expect(source).not.toMatch(/window\.open|location\.assign\s*\(|location\.replace\s*\(|location\.href\s*=|new Image\s*\(/);
    expect(source).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie/);
    expect(source).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|DOMParser|createContextualFragment|eval\(|new Function/);
    expect(source).not.toMatch(/navigator\.(?!clipboard\b)/);
    if (name !== 'signature-look.js') expect(source).not.toMatch(/srcdoc/);
  });
});

describe('the wording', () => {
  it('message() has an entry for every id the scripts use, and no entry that nothing uses', () => {
    const used = new Set<string>();
    const literal = /'(W-[A-Z]+[0-9]*[a-z]?)'/g;
    for (const match of readFileSync(join(JS, 'signature.js'), 'utf8').matchAll(literal)) used.add(match[1]!);
    for (const group of Object.values(messages.CODE_IDS)) for (const id of Object.values(group)) used.add(id);
    // Round 2: no sentence of the script counts with a bare "{n} things"; the count words are W-N fragments.
    expect(used.has('W-N1') && used.has('W-N16') && used.has('W-N17') && used.has('W-N18')).toBe(true);
    expect([...used].sort()).toEqual(Object.keys(messages.MESSAGES).sort());
    for (const id of used) expect(() => say(id), id).not.toThrow();
    expect(() => say('W-NOPE')).toThrow();
    // Placeholders are filled; a list entry gives its parts.
    expect(say('W-B15', { max: '80' })).toBe('This is longer than 80 characters.');
    expect(messages.part('W-M3', 1)).toBe('Getting heavy');
  });

  it('PICTURE_MARKER is the sentence W-B41', () => {
    expect(core.PICTURE_MARKER).toBe(messages.MESSAGES['W-B41']);
  });

  it('no sentence of MESSAGES or GUIDES boasts', () => {
    const all = [...Object.values(messages.MESSAGES), ...Object.values(guides.GUIDES).flatMap((guide) => [guide.name, ...guide.paste, ...guide.picture, ...guide.source, ...guide.notes])];
    // "the first" as a claim; W-L36 describes an animation's first frame ("only the first frame"), which is not one.
    for (const text of all) expect(text, text).not.toMatch(/\bbest\b|number one|trusted by|the only|the first(?! frame)/i);
  });

  it('the sentences the script writes take every limit from `limits`: the only literal numbers are measured examples, a date and an example colour', () => {
    // W-L36 (and W-L36s), W-M13 and W-I55 (W-M13's sentences) report measured figures; W-M41 the date it was read; W-B82 an example colour; W-B16 the
    // "(0)" of a phone number written with a trunk prefix; W-B26, W-B27, W-B27b, W-I33 and W-I34 the "to 1" of a contrast
    // ratio (the thresholds are {min}); W-I10 and W-I60 an example number; W-I61 Telegram's username rule; W-I90 (round 3)
    // the "to 1" of a contrast ratio.
    const ALLOWED = ['W-L36', 'W-L36s', 'W-M13', 'W-I55', 'W-M41', 'W-B82', 'W-B16', 'W-B26', 'W-B27', 'W-B27b', 'W-I33', 'W-I34', 'W-I10', 'W-I60', 'W-I61', 'W-I90', 'W-I90s'];
    const bare = (text: string): string => text.replace(/\{[A-Za-z0-9]+\}/g, '');
    for (const [id, text] of Object.entries(messages.MESSAGES)) if (/\d/.test(bare(text))) expect(ALLOWED, `${id}: ${text}`).toContain(id);
    const guideNumbers = Object.values(guides.GUIDES).flatMap((guide) => [...guide.paste, ...guide.picture, ...guide.source, ...guide.notes]).filter((text) => /\d/.test(text));
    // W-G5 step 4: Microsoft's own article on screens scaled to 125% or 150%.
    expect(guideNumbers).toEqual([guides.GUIDES['outlook-classic']!.picture[3]]);
  });

  it('guideFor: the general steps for a mail app not yet verified, its own steps once verified, the iPhone\'s general steps, and W-G14 last', () => {
    const G14 = 'We have not been able to test this signature in every mail app. Send yourself an email and look at it on a computer and on a phone before you use it. If the test email shows the words [Put your picture here], the picture step was missed.';
    const gmail = guides.guideFor('gmail', 'mailapp', SIGNATURE);
    expect(SIGNATURE.verifiedGuides).not.toContain('gmail');
    expect(gmail.title).toBe('Gmail');
    expect(gmail.steps[0]).toBe('Copy the signature with the button above.');
    // The picture step comes right after the paste, before "Save." and the test email (the steps are numbered).
    expect(gmail.steps).toHaveLength(5);
    expect(gmail.steps[2]).toMatch(/^If you chose to add the picture in your mail app/);
    expect(gmail.steps.slice(3)).toEqual(['Save.', 'Send yourself an email to check it.']);
    expect(gmail.steps.join(' ')).not.toContain('See all settings');
    expect(guides.guideFor('gmail', 'hosted', SIGNATURE).steps).toHaveLength(4);
    const thunderbird = guides.guideFor('thunderbird', 'inline', SIGNATURE);
    expect(thunderbird.steps).toEqual(guides.GUIDES.thunderbird!.paste);
    expect(thunderbird.notes[0]).toMatch(/^A picture that is linked from a website/);
    const verifiedGmail = guides.guideFor('gmail', 'mailapp', { ...SIGNATURE, verifiedGuides: ['gmail'] });
    const gmailPaste = guides.GUIDES.gmail!.paste;
    expect(verifiedGmail.steps).toEqual([...gmailPaste.slice(0, 3), ...guides.GUIDES.gmail!.picture, ...gmailPaste.slice(3)]);
    const iphone = guides.guideFor('iphone', 'mailapp', SIGNATURE);
    expect(iphone.steps[0]).toBe('Set the signature up in a mail app on a computer first, with its picture.');
    expect(iphone.steps).toHaveLength(4);
    expect(guides.guideFor('nonsense', 'mailapp', SIGNATURE).title).toBe('Any mail app');
    const classic = guides.guideFor('outlook-classic', 'mailapp', { ...SIGNATURE, verifiedGuides: ['outlook-classic'] }, { w: '80' });
    expect(classic.steps.join(' ')).toContain('about 80 pixels wide');
    for (const guide of [gmail, thunderbird, verifiedGmail, iphone, classic]) expect(guide.notes.at(-1)).toBe(G14);
  });
});

/* ================================================================== BUILD on the fake page */

describe('BUILD, driven on the fake page', () => {
  it('starts empty: the buttons are off, the preview shows its empty state, and the first tab is selected', async () => {
    const o = open();
    expect(o.$('sig-copy-rendered').disabled).toBe(true);
    expect(o.$('sig-download-htm').disabled).toBe(true);
    expect(o.$('sig-action-note').textContent).toBe(say('W-A8'));
    expect(o.$('sig-preview-empty').hidden).toBe(false);
    expect(o.$('sig-meter').hidden).toBe(true);
    expect(o.$('sig-meter-more').hidden).toBe(true);
    expect(o.$('sig-tab-build').getAttribute('aria-selected')).toBe('true');
    expect(o.$('sig-panel-shrink').hidden).toBe(true);
    // A submit of either form is cancelled.
    const cancelled = vi.fn();
    await o.form.fire('submit', { preventDefault: cancelled });
    await o.$('sig-shrink-form').fire('submit', { preventDefault: cancelled });
    expect(cancelled).toHaveBeenCalledTimes(2);
  });

  it('the .htm download is email-signature.htm, typed text/html;charset=utf-8 (3.10)', async () => {
    const o = open();
    await o.set('name', 'Ada Lovelace', 'input');
    await o.$('sig-download-htm').click();
    expect(o.fakes.clipboard.download).toHaveBeenCalledWith(core.htmDocument(expected({ name: 'Ada Lovelace' }).html), 'text/html;charset=utf-8', 'email-signature.htm');
  });

  it('typing a name fills the HTML block with the builder\'s output, the meter at once and the preview after the pause', async () => {
    const o = open();
    await o.set('name', 'Ada Lovelace', 'input');
    const want = expected({ name: 'Ada Lovelace' });
    expect(o.$('sig-source-code').textContent).toBe(want.html);
    expect(o.$('sig-plain-code').textContent).toBe(want.text);
    expect(o.$('sig-meter').hidden).toBe(false);
    expect(o.$('sig-meter-more').hidden).toBe(false);
    expect(o.$('sig-meter-headline').textContent).toBe(say('W-M2', { chars: chars(want.html.length), htmlBytes: meter.formatBytes(meter.utf8Bytes(want.html)) }));
    expect(o.fakes.look.mountPreview).not.toHaveBeenCalled();
    await o.flush();
    expect(o.fakes.look.previewDocument).toHaveBeenLastCalledWith(want.preview, 'light');
    expect(o.fakes.look.mountPreview).toHaveBeenCalledTimes(1);
    expect(o.fakes.look.mountPreview.mock.calls[0]![2]).toBe(say('W-P3'));
    expect(o.$('sig-preview').hidden).toBe(false);
    expect(o.$('sig-preview-empty').hidden).toBe(true);
    expect(o.$('sig-copy-rendered').disabled).toBe(false);
    // The frame's load gives its height (capped) and the width row of the size guide.
    await o.frames[0]!.fire('load');
    expect(o.frames[0]!.getAttribute('height')).toBe('140');
    expect(o.$('sig-meter-budget').textContent).toContain(say('W-M35', { px: '412 pixels', maxWidthPx: meter.formatCount(SIGNATURE.maxWidthPx) }));
    // The dark background switch redraws the preview on #121212 paper.
    await o.choose('preview_bg', 'dark');
    await o.flush();
    expect(o.fakes.look.previewDocument).toHaveBeenLastCalledWith(want.preview, 'dark');
    expect(o.$('sig-preview').getAttribute('data-bg')).toBe('dark');
  });

  it('"Fill in an example" fills the example, and "Clear the form" empties it', async () => {
    const o = open();
    await o.$('sig-example').click();
    expect(o.form.elements.name!.value).toBe(core.EXAMPLE_FIELDS.name);
    expect(o.$('sig-source-code').textContent).toBe(expected({ ...core.EXAMPLE_FIELDS }).html);
    await o.choose('template', 'compact');
    await o.$('sig-clear').click();
    expect(o.form.elements.name!.value).toBe('');
    expect(o.form.elements.email!.value).toBe('');
    expect(o.form.querySelector('input[name="template"][value="side"]')!.checked).toBe(true);
    expect(o.form.elements.days_per_year!.value).toBe(String(SIGNATURE.defaultDaysPerYear));
    expect(o.$('sig-source-code').textContent).toBe('');
    expect(o.$('sig-copy-html').disabled).toBe(true);
    await o.flush();
    expect(o.$('sig-preview-empty').hidden).toBe(false);
  });

  it('an invalid website shows its error on change (not on every key), and the rest still builds', async () => {
    const o = open();
    await o.set('name', 'Ada Lovelace');
    await o.set('website', 'not a web address', 'input');
    expect(o.fake.document.getElementById('sig-error-website')?.hidden ?? true).toBe(true);
    await o.set('website', 'not a web address', 'change');
    const error = o.$('sig-error-website');
    expect(error.hidden).toBe(false);
    expect(error.textContent).toBe(say('W-B13'));
    expect(o.form.elements.website!.getAttribute('aria-invalid')).toBe('true');
    expect(o.form.elements.website!.getAttribute('aria-describedby')).toContain('sig-error-website');
    expect(o.$('sig-source-code').textContent).toBe(expected({ name: 'Ada Lovelace' }).html);
    // Fixed: the error goes as the visitor types.
    await o.set('website', 'example.com', 'input');
    expect(error.hidden).toBe(true);
    expect(o.form.elements.website!.hasAttribute('aria-invalid')).toBe(false);
  });

  it('a LinkedIn box with another site\'s address says so (W-B29), and the link is left out', async () => {
    const o = open();
    await o.set('name', 'Ada Lovelace');
    await o.set('social_linkedin', 'https://example.com/ada');
    expect(o.$('sig-error-social_linkedin').textContent).toBe(say('W-B29', { network: 'LinkedIn' }));
    expect(o.$('sig-source-code').textContent).not.toContain('example.com/ada');
    await o.set('social_linkedin', 'linkedin.com/in/ada');
    expect(o.$('sig-error-social_linkedin').hidden).toBe(true);
    expect(o.$('sig-social-total').textContent).toMatch(/^1 link: about \d+ characters of HTML\.$/);
    await o.set('social_x', 'x.com/ada');
    expect(o.$('sig-social-total').textContent).toMatch(/^2 links: about \d+ characters of HTML\.$/);
  });

  it('Thunderbird: "I add it in my mail app" is not offered, the picture goes inside the code, the status says why, and "Copy the signature" is off', async () => {
    const o = open();
    await o.set('name', 'Ada Lovelace');
    await o.set('mail_app', 'thunderbird');
    const mailapp = o.$('sig-delivery').querySelector('label[data-delivery="mailapp"]')!;
    expect(mailapp.hidden).toBe(true);
    expect(o.$('sig-delivery').querySelector('label[data-delivery="inline"]')!.hidden).toBe(false);
    expect(o.form.querySelector('input[name="image_delivery"][value="inline"]')!.checked).toBe(true);
    expect(o.$('sig-status').textContent).toBe(say('W-B79', { choice: "Inside the signature's code (Thunderbird)", mailApp: 'Thunderbird' }));
    expect(o.$('sig-copy-rendered').disabled).toBe(true);
    expect(o.$('sig-copy-html').disabled).toBe(false);
    expect(o.$('sig-action-note').textContent).toContain(say('W-A12'));
    expect(o.$('sig-action-note').textContent).toContain(say('W-B79', { choice: "Inside the signature's code (Thunderbird)", mailApp: 'Thunderbird' }));
    expect(o.$('sig-guide-title').textContent).toBe('Thunderbird');
    expect(o.$('sig-guide-steps').children[0]!.textContent).toBe('Open "Account Settings" and select your account.');
    // Back to Gmail: the default choice again, said once more.
    await o.set('mail_app', 'gmail');
    expect(o.form.querySelector('input[name="image_delivery"][value="mailapp"]')!.checked).toBe(true);
    expect(o.$('sig-status').textContent).toBe(say('W-B79', { choice: 'I add it in my mail app', mailApp: 'Gmail' }));
    expect(o.$('sig-action-note').textContent).toBe(say('W-B79', { choice: 'I add it in my mail app', mailApp: 'Gmail' }));
    expect(o.$('sig-meter-gmail').hidden).toBe(false);
  });

  it('a picture on a website: the copy buttons stay off until its address is https; the meter shows both cases for Gmail and one for Thunderbird', async () => {
    const o = open();
    await o.set('name', 'Ada Lovelace');
    await o.set('mail_app', 'gmail');
    await o.pickPicture();
    expect(o.fakes.images.optimiseImage).toHaveBeenCalledTimes(1);
    await o.choose('image_delivery', 'hosted');
    await o.flush();
    // Hosted pictures are made at twice the pixels.
    expect(o.fakes.images.optimiseImage.mock.calls.at(-1)![1]).toMatchObject({ displayWidth: SIGNATURE.imageDefaultWidthPx, scale: 2, firstFrameOnly: true });
    expect(o.$('sig-copy-rendered').disabled).toBe(true);
    expect(o.$('sig-copy-html').disabled).toBe(true);
    expect(o.$('sig-action-note').textContent).toBe(say('W-B70'));
    await o.set('image_url', 'http://example.com/logo.png');
    expect(o.$('sig-copy-html').disabled).toBe(true);
    expect(o.$('sig-error-image_url').textContent).toBe(say('W-B14'));
    await o.set('image_url', 'https://example.com/logo.png');
    expect(o.$('sig-copy-html').disabled).toBe(false);
    expect(o.$('sig-copy-rendered').disabled).toBe(false);
    expect(o.$('sig-source-code').textContent).toContain('src="https://example.com/logo.png"');
    const perEmail = (): string => factRows(o, 'sig-meter-facts').find(([label]) => label === messages.part('W-M4', 3))?.[1] ?? '';
    const figures = (text: string): string[] => text.match(/about \d[\d,.]* (?:bytes|KB|MB)/g) ?? [];
    expect(perEmail()).toMatch(/^If your mail app keeps the picture as a link: about /);
    expect(figures(perEmail())).toHaveLength(2);
    expect(factRows(o, 'sig-meter-facts').find(([label]) => label === messages.part('W-M4', 2))?.[1]).toMatch(/^\d+ x \d+ pixels\. The small copy this page made is /);
    await o.set('mail_app', 'thunderbird');
    expect(o.form.querySelector('input[name="image_delivery"][value="hosted"]')!.checked).toBe(true);
    expect(perEmail()).toMatch(/^About .* in each email\. Thunderbird keeps a picture from a website as a link/);
    expect(figures(perEmail())).toHaveLength(0);
    expect(perEmail().match(/About \d[\d,.]* (?:bytes|KB|MB)/g)).toHaveLength(1);
  });

  it('a picture added in the mail app: the steps box and the caption show, and after a copy the status says the picture is not in it (W-A11)', async () => {
    const o = open();
    await o.set('name', 'Ada Lovelace');
    expect(o.$('sig-steps').hidden).toBe(true);
    await o.pickPicture();
    expect(o.$('sig-image-result').hidden).toBe(false);
    expect(o.$('sig-image-detail').textContent).toContain(say('W-B40b'));
    expect(o.$('sig-image-detail').textContent).toContain('Your file: 27.2 KB, 600 x 200 pixels.');
    expect(o.form.elements.image_alt!.value).toBe('Ada Lovelace');
    expect(o.$('sig-steps').hidden).toBe(false);
    expect(o.$('sig-preview-note').textContent).toBe(say('W-P13'));
    const html = o.$('sig-source-code').textContent;
    expect(html).toContain(core.PICTURE_MARKER);
    await o.flush();
    expect(o.fakes.look.previewDocument.mock.calls.at(-1)![0]).toContain('src="blob:https://linktocard.com/0b6e7c1a"');
    await o.$('sig-copy-rendered').click();
    await idle();
    expect(o.fakes.clipboard.copyRich).toHaveBeenCalledWith({ html, text: o.$('sig-plain-code').textContent });
    const copied = say('W-A11', { chars: chars(html.length) });
    expect(o.$('sig-action-note').textContent).toBe(copied);
    expect(o.$('sig-status').textContent).toBe(copied);
    // The meter shows both cases for a picture added in the mail app.
    const perEmail = factRows(o, 'sig-meter-facts').find(([label]) => label === messages.part('W-M4', 3))?.[1] ?? '';
    expect(perEmail).toContain('If your mail app puts the picture inside each email');
    expect(perEmail).toContain(say('W-M11'));
    // The second download button gives the small picture.
    await o.$('sig-steps-download').click();
    expect(o.fakes.clipboard.download).toHaveBeenCalledWith(expect.any(Uint8Array), 'image/png', 'logo.png');
    // A copy the browser refuses selects the HTML and says so.
    o.fakes.clipboard.copyRich.mockResolvedValueOnce('failed');
    await o.$('sig-copy-rendered').click();
    await idle();
    expect(o.$('sig-error').hidden).toBe(false);
    expect(o.$('sig-error').textContent).toBe(say('W-A6'));
    expect(o.fake.activeElement).toBe(o.$('sig-error'));
    // "Remove the picture" hides its own row: the focus goes to the drop zone's file input, not to the page.
    await o.$('sig-image-remove').click();
    expect(o.$('sig-image-result').hidden).toBe(true);
    expect(o.fake.activeElement).toBe(o.$('sig-image-input'));
  });

  it('a picture this page cannot use is refused with its message', async () => {
    const o = open();
    o.fakes.images.sniffImage.mockReturnValueOnce(null);
    await o.pickPicture();
    expect(o.$('sig-image-error').textContent).toBe(say('W-B47'));
    o.fakes.images.optimiseImage.mockRejectedValueOnce(Object.assign(new Error('tall'), { code: 'output-too-large' }));
    await o.pickPicture();
    expect(o.$('sig-image-error').textContent).toBe(say('W-B80'));
    expect(o.$('sig-image-settings').hidden).toBe(false);
  });

  it('the meter\'s facts for a signature with no picture: HTML, plain text (an estimate) and one per-email line', async () => {
    const o = open();
    await o.set('name', 'Ada Lovelace');
    const want = expected({ name: 'Ada Lovelace' });
    const rows = factRows(o, 'sig-meter-facts');
    expect(rows.map(([label]) => label)).toEqual([messages.part('W-M4', 0), messages.part('W-M4', 1), messages.part('W-M4', 3)]);
    expect(rows[0]![1]).toBe(say('W-M5', { chars: chars(want.html.length), bytes: meter.formatBytes(meter.utf8Bytes(want.html)) }));
    expect(rows[1]![1]).toBe(`${say('W-M6', { bytes: meter.formatBytes(meter.utf8Bytes(want.text)) })} ${say('W-M9')}`);
    const m = meter.measure({ html: want.html, text: want.text, dataUris: [], hiddenBytes: 0, images: [] }, SIGNATURE);
    expect(rows[2]![1]).toBe(`${say('W-M10', { linked: meter.formatBytes(m.minPerEmail) })} ${say('W-M9')}`);
    expect(o.$('sig-meter-budget').children).toHaveLength(1);
    expect(o.$('sig-meter-budget').children[0]!.className).toBe('cl-item cl-pass');
    expect(o.$('sig-meter-limits').textContent).toContain('Gmail is reported to accept signatures of up to 10,000 characters');
  });

  it('the yearly line appears only once a number of emails is typed, and the share line only with a mailbox size', async () => {
    const o = open();
    await o.set('name', 'Ada Lovelace');
    expect(o.$('sig-meter-year').textContent).not.toContain('emails a day');
    expect(o.$('sig-meter-year').textContent).toContain(say('W-M23'));
    await o.set('emails_per_day', '20', 'input');
    expect(o.$('sig-meter-year').textContent).toContain(`At 20 emails a day on ${SIGNATURE.defaultDaysPerYear} days, this signature adds about `);
    expect(o.$('sig-meter-year').textContent).not.toContain('GB mailbox');
    await o.set('mailbox_gb', '15', 'input');
    expect(o.$('sig-meter-year').textContent).toMatch(/That is about [\d.]+% of a 15 GB mailbox\./);
    const range = say('W-M43', { maxEmails: meter.formatCount(SIGNATURE.maxEmailsPerDay), maxDays: meter.formatCount(SIGNATURE.maxDaysPerYear), maxGb: meter.formatCount(SIGNATURE.maxMailboxGb) });
    expect(o.$('sig-meter-year').textContent).not.toContain(range);
    await o.set('emails_per_day', String(SIGNATURE.maxEmailsPerDay + 1), 'input');
    expect(o.$('sig-meter-year').textContent).not.toContain('At 1');
    // The line does not vanish silently: the page says which numbers it needs.
    expect(o.$('sig-meter-year').textContent).toContain(range);
    await o.set('emails_per_day', '20', 'input');
    await o.set('days_per_year', '', 'input');
    expect(o.$('sig-meter-year').textContent).toContain(range);
    await o.set('days_per_year', String(SIGNATURE.maxDaysPerYear), 'input');
    expect(o.$('sig-meter-year').textContent).not.toContain(range);
    expect(o.$('sig-meter-year').textContent).toContain('At 20 emails a day');
  });

  it('the tabs follow the ARIA pattern: click, arrow keys, Home and End, with a roving tabindex', async () => {
    const o = open();
    await o.$('sig-tab-shrink').click();
    expect(o.$('sig-panel-shrink').hidden).toBe(false);
    expect(o.$('sig-panel-build').hidden).toBe(true);
    expect(o.$('sig-tab-shrink').getAttribute('tabindex')).toBe('0');
    expect(o.$('sig-tab-build').getAttribute('tabindex')).toBe('-1');
    await o.$('sig-tab-shrink').fire('keydown', { key: 'ArrowLeft' });
    expect(o.$('sig-tab-build').getAttribute('aria-selected')).toBe('true');
    expect(o.fake.activeElement).toBe(o.$('sig-tab-build'));
    await o.$('sig-tab-build').fire('keydown', { key: 'End' });
    expect(o.$('sig-tab-shrink').getAttribute('aria-selected')).toBe('true');
    await o.$('sig-tab-shrink').fire('keydown', { key: 'Home' });
    expect(o.$('sig-tab-build').getAttribute('aria-selected')).toBe('true');
  });
});

/* ================================================================== SHRINK on the fake page */

describe('SHRINK with a fake engine', () => {
  const paste = async (o: Opened, html: string, plain: string): Promise<ReturnType<typeof vi.fn>> => {
    const prevented = vi.fn();
    if (o.$('sig-panel-shrink').hidden) await o.$('sig-tab-shrink').click();
    await o.$('sig-shrink-input').fire('paste', { clipboardData: { getData: (type: string) => (type === 'text/html' ? html : plain) }, preventDefault: prevented });
    await idle();
    return prevented;
  };

  it('a rich paste calls analyse with the HTML flavour, then the steps; the report lists the lost words and the removed links', async () => {
    const o = open();
    const prevented = await paste(o, '<table><tr><td>Alex</td></tr></table>', 'Alex');
    expect(prevented).toHaveBeenCalled();
    expect(o.$('sig-shrink-input').value).toBe('<table><tr><td>Alex</td></tr></table>');
    expect(o.fakes.shrink.analyse).toHaveBeenCalledWith('<table><tr><td>Alex</td></tr></table>', { engine: ENGINE, limits: SIGNATURE, pictureMarker: core.PICTURE_MARKER, files: {}, iconHosts: ['linktocard.com'] });
    expect(o.fakes.shrink.shrink).toHaveBeenCalledTimes(1);
    expect(o.fakes.shrink.shrink.mock.calls[0]![1]).toMatchObject({ steps: { 'editor-css': false, 'copy-residue': true, images: true }, scale: 2, fewColours: false, flatten: false });
    expect(o.fakes.shrink.shrink.mock.calls[0]![2]).toMatchObject({ engine: ENGINE, limits: SIGNATURE, renderSnapshot: null });
    expect(o.$('sig-shrink-report').hidden).toBe(false);
    expect(o.$('sig-shrink-notice').textContent).toBe(say('W-S9', { chars: '37 characters', bytes: '37 bytes' }));
    const cleanup = o.$('sig-shrink-cleanup').textContent;
    expect(cleanup).toContain(say('W-S36', { text: 'secret words' }));
    expect(cleanup).toContain(say('W-S37', { text: 'Click me', scheme: 'javascript:' }));
    expect(cleanup).toContain(say('W-S33', { list: 'script' }));
    expect(cleanup).not.toContain(say('W-S30b'));
    expect(o.$('sig-shrink-weights-head').textContent).toBe(say('W-S10', { bytes: '1.3 KB' }));
    expect(factRows(o, 'sig-shrink-weights').map(([label]) => label)).toEqual([4, 6, 7, 8, 9, 10].map((n) => messages.part('W-S11', n - 1)));
    expect(o.$('sig-shrink-findings').textContent).toContain(say('W-L9', { list: 'script' }));
    expect(o.$('sig-shrink-steps').textContent).toContain(say('W-S58', { step: say('W-S73'), saved: '12 characters' }));
    expect(o.$('sig-shrink-steps').textContent).toContain(say('W-S52', { step: say('W-S72') }));
    expect(o.$('sig-shrink-result').textContent).toContain('What you gave: 1.3 KB. The result: ');
    expect(o.$('sig-shrink-result').textContent).toContain('Added to each email, before: about ');
    // The result line is said in the status region too, and the result's bar is named by its headline.
    expect(o.$('sig-status').textContent).toBe(o.$('sig-shrink-result').children[0]!.textContent);
    expect(o.$('sig-shrink-meter-headline')).toBeTruthy();
    expect(o.$('sig-shrink-meter').querySelector('progress')!.getAttribute('aria-labelledby')).toBe('sig-shrink-meter-headline');
    // Only the steps that can do something here are offered.
    expect(o.$('sig-shrink-options').querySelector('[data-step="whitespace"]')!.hidden).toBe(false);
    expect(o.$('sig-shrink-options').querySelector('[data-step="editor-css"]')!.hidden).toBe(true);
    expect(o.$('sig-shrink-options').querySelector('[data-step="images"]')!.hidden).toBe(true);
    // Two previews, and the result can be copied.
    expect(o.frames).toHaveLength(2);
    await o.$('sig-shrink-copy-rendered').click();
    await idle();
    expect(o.fakes.clipboard.copyRich).toHaveBeenCalledWith({ html: CLEAN, text: 'Alex Example' });
    expect(o.$('sig-shrink-note').textContent).toBe(say('W-A3', { chars: chars(CLEAN.length) }));
    // Ticking a step runs the pipeline again.
    const editor = o.$('sig-shrink-form').elements['opt_editor-css']!;
    editor.checked = true;
    await o.$('sig-shrink-form').fire('change', { target: editor });
    await idle();
    expect(o.fakes.shrink.shrink).toHaveBeenCalledTimes(2);
    expect(o.fakes.shrink.shrink.mock.calls[1]![1].steps['editor-css']).toBe(true);
  });

  it('HTML source pasted as plain text is read as the source', async () => {
    const o = open();
    await paste(o, '<pre style="color:red">&lt;table&gt;</pre>', '<table><tr><td>Source</td></tr></table>');
    expect(o.fakes.shrink.analyse.mock.calls[0]![0]).toBe('<table><tr><td>Source</td></tr></table>');
  });

  it('with hidden Word or Outlook data the result gives no "before" figure (W-S62b)', async () => {
    const o = open({
      shrink: {
        loadEngine: vi.fn(async () => ENGINE),
        analyse: vi.fn(async () => analysis({ hiddenBytes: 41_000, weights: [{ id: 'office', bytes: 41_000 }, { id: 'markup', bytes: 2_000 }], input: { chars: 43_000, bytes: 43_000 } })),
        shrink: vi.fn(async () => shrinkResult()),
      },
    });
    await paste(o, '<p>x</p>', 'x');
    const result = o.$('sig-shrink-result').textContent;
    const after = meter.measure({ html: CLEAN, text: 'Alex Example', dataUris: [], hiddenBytes: 0, images: [] }, SIGNATURE);
    expect(result).toContain(say('W-S62b', { after: meter.formatBytes(after.minPerEmail), hidden: '40.0 KB of this file is' }));
    expect(result).not.toContain('before: about');
    expect(o.$('sig-shrink-cleanup').textContent).toContain(say('W-S32', { bytes: '40.0 KB' }));
  });

  it('a style block whose rules were kept is not listed as removed (W-S33); dropped at-rules count as style rules not kept (W-S34)', async () => {
    const kept = report({ dropped: { script: 1, style: 1 }, atRules: { media: 2, 'font-face': 1 }, rulesDropped: 1 });
    const o = open({
      shrink: {
        loadEngine: vi.fn(async () => ENGINE),
        analyse: vi.fn(async () => analysis({ model: model({ hasStyleBlock: true, styleRules: 1, report: kept, savings: { copyResidueChars: 0, editorCssChars: 0, whitespaceChars: 12, emptyWrappers: 1, rgbColours: 1 } }) })),
        shrink: vi.fn(async () => shrinkResult()),
      },
    });
    await paste(o, '<p>x</p>', 'x');
    const cleanup = o.$('sig-shrink-cleanup').textContent;
    expect(cleanup).toContain(say('W-S33', { list: 'script' }));
    expect(cleanup).toContain(say('W-S34', { rules: '4 style rules' }));
    // A finding that several steps remove names them as several steps (W-S77b), one step as one (W-S77).
    const findings = o.$('sig-shrink-findings').textContent;
    expect(findings).toContain(say('W-S77b', { steps: [say('W-S73'), say('W-S74'), say('W-S72')].join(', ') }));
    expect(findings).not.toContain('The step "');
    // With no rule kept, the style block was removed.
    const gone = open({
      shrink: {
        loadEngine: vi.fn(async () => ENGINE),
        analyse: vi.fn(async () => analysis({ model: model({ report: report({ dropped: { script: 1, style: 1 }, atRules: { media: 1 } }) }) })),
        shrink: vi.fn(async () => shrinkResult()),
      },
    });
    await paste(gone, '<p>x</p>', 'x');
    expect(gone.$('sig-shrink-cleanup').textContent).toContain(say('W-S33', { list: 'script, style' }));
    expect(gone.$('sig-shrink-cleanup').textContent).toContain(say('W-S34', { rules: '1 style rule' }));
    expect(gone.$('sig-shrink-cleanup').textContent).toContain('1 style rule could not be kept.');
  });

  it('a refusal shows its message: too complex (W-S13), too large (W-S5), nothing in it (W-S7)', async () => {
    const answers = [{ ok: false, error: 'too-complex' }, { ok: false, error: 'too-large' }, { ok: false, error: 'empty' }];
    const o = open({ shrink: { loadEngine: vi.fn(async () => ENGINE), analyse: vi.fn(async () => answers.shift()), shrink: vi.fn(async () => shrinkResult()) } });
    await paste(o, '<p>a</p>', 'a');
    expect(o.$('sig-shrink-error').textContent).toBe(say('W-S13', { depth: meter.formatCount(SIGNATURE.maxDepth), elements: meter.formatCount(SIGNATURE.maxElements) }));
    expect(o.$('sig-shrink-report').hidden).toBe(true);
    expect(o.fake.activeElement).toBe(o.$('sig-shrink-error'));
    await paste(o, '<p>b</p>', 'b');
    expect(o.$('sig-shrink-error').textContent).toBe(say('W-S5', { maxInputMb: String(SIGNATURE.maxInputBytes / (1024 * 1024)) }));
    await paste(o, '<p>c</p>', 'c');
    expect(o.$('sig-shrink-error').textContent).toBe(say('W-S7'));
    expect(o.fakes.shrink.shrink).not.toHaveBeenCalled();
  });

  it('an engine that throws shows W-S14, and the page keeps working', async () => {
    const o = open({ shrink: { loadEngine: vi.fn(async () => ENGINE), analyse: vi.fn(async () => { throw new Error('boom'); }), shrink: vi.fn(async () => shrinkResult()) } });
    await paste(o, '<p>a</p>', 'a');
    expect(o.$('sig-shrink-error').hidden).toBe(false);
    expect(o.$('sig-shrink-error').textContent).toBe(say('W-S14'));
    const failing = open({ shrink: { loadEngine: vi.fn(async () => ENGINE), analyse: vi.fn(async () => analysis()), shrink: vi.fn(async () => { throw new Error('boom'); }) } });
    await paste(failing, '<p>a</p>', 'a');
    expect(failing.$('sig-shrink-error').textContent).toBe(say('W-S14'));
  });

  it('a file that is not text is refused (W-S6); typing is read after a pause', async () => {
    const o = open({
      shrink: { loadEngine: vi.fn(async () => ({ ...ENGINE, decodeHtmlBytes: () => null })), analyse: vi.fn(async () => analysis()), shrink: vi.fn(async () => shrinkResult()) },
    });
    const input = o.$('sig-shrink-file');
    Object.assign(input, { files: [{ name: 'x.htm', size: 10, bytes: new Uint8Array([0, 1, 2]) }] });
    await input.fire('change');
    await idle();
    expect(o.$('sig-shrink-error').textContent).toBe(say('W-S6'));
    expect(input.value).toBe('');
    // A refusal after a signature was read hides that signature's "Read: N characters" with its report.
    await paste(o, '<p>a</p>', 'a');
    expect(o.$('sig-shrink-notice').hidden).toBe(false);
    Object.assign(input, { files: [{ name: 'photo.jpg', size: 10, bytes: new Uint8Array([0xff, 0xd8, 0xff]) }] });
    await input.fire('change');
    await idle();
    expect(o.$('sig-shrink-error').textContent).toBe(say('W-S6'));
    expect(o.$('sig-shrink-notice').hidden).toBe(true);
    expect(o.$('sig-shrink-report').hidden).toBe(true);
    o.fakes.shrink.analyse.mockClear();
    o.$('sig-shrink-input').value = '<p>typed</p>';
    await o.$('sig-shrink-input').fire('input');
    expect(o.fakes.shrink.analyse).not.toHaveBeenCalled();
    await o.flush();
    expect(o.fakes.shrink.analyse.mock.calls[0]![0]).toBe('<p>typed</p>');
  });
});

/* ================================================================== round 2 on the fake page (spec-round2.md 3.6) */

const tick = async (o: Opened, name: string, on: boolean): Promise<void> => {
  const box = o.form.elements[name];
  if (!box) throw new Error(`no box named ${name}`);
  box.checked = on;
  await o.form.fire('change', { target: box });
};
const sum = (items: Array<{ bytes: number }>): number => items.reduce((total, item) => total + item.bytes, 0);
/** The icon, logo and flag pictures of what the page built last, worked out through the page's own core. */
const builtPictures = (o: Opened): Array<{ src: string; bytes: number; type: string }> => {
  const norm = o.core.normalizeFields(lastFields(o), SIGNATURE);
  return o.core.signaturePictures(norm.data, norm.options);
};

describe('round 2: the form hands the builder every new field', () => {
  it('the WhatsApp hint is W-I10; the defaults, tick boxes as "on" or "off" and the page\'s origin go to normalizeFields', async () => {
    const o = open();
    expect(o.$('sig-h-social_whatsapp').textContent).toBe(say('W-I10'));
    await o.set('name', 'Ada Lovelace');
    const fields = lastFields(o);
    for (const [name, wanted] of Object.entries(FORM_DEFAULTS)) expect(fields[name], name).toBe(wanted);
    await tick(o, 'social_website', true);
    await tick(o, 'mark_phone', false);
    await o.set('fax', '+1 555 0102');
    await o.set('booking', 'cal.example.com/ada');
    await o.set('social_telegram', '@ada_lovelace');
    await o.choose('name_weight', 'regular');
    await o.set('name_font', 'georgia');
    expect(lastFields(o)).toMatchObject({ social_website: 'on', mark_phone: 'off', mark_email: 'on', fax: '+1 555 0102', booking: 'cal.example.com/ada', social_telegram: '@ada_lovelace', name_weight: 'regular', name_font: 'georgia' });
    // What the builder gave is what the page shows.
    expect(o.$('sig-source-code').textContent).toBe(expected({ name: 'Ada Lovelace', social_website: 'on', mark_phone: 'off', fax: '+1 555 0102', booking: 'cal.example.com/ada', social_telegram: '@ada_lovelace', name_weight: 'regular', name_font: 'georgia' }).html);
  });

  it('each group shows only with the choice it belongs to', async () => {
    const o = open();
    const shown = (id: string): boolean => !o.$(id).hidden;
    const whatsappFlag = (): boolean => !o.form.elements.flag_whatsapp!.closest('.field')!.hidden;
    expect([shown('sig-marks-lines'), shown('sig-flags-pickers'), shown('sig-flag-place-country'), shown('sig-logo-options'), shown('sig-icon-hex-row'), whatsappFlag()]).toEqual([false, false, false, false, false, false]);
    await o.choose('contact_marks', 'icons');
    expect(shown('sig-marks-lines')).toBe(true);
    await o.choose('contact_marks', 'labels');
    expect(shown('sig-marks-lines')).toBe(true);
    await o.choose('contact_marks', 'none');
    expect(shown('sig-marks-lines')).toBe(false);
    await tick(o, 'flags', true);
    expect(shown('sig-flags-pickers')).toBe(true);
    await o.choose('whatsapp_show', 'both');
    expect(whatsappFlag()).toBe(true);
    await o.choose('flag_place', 'name');
    expect(shown('sig-flag-place-country')).toBe(true);
    await o.choose('social_style', 'icons');
    expect(shown('sig-logo-options')).toBe(true);
    await o.choose('icon_colour', 'custom');
    expect(shown('sig-icon-hex-row')).toBe(true);
    // The colour picker and the box stay in step, as for the other colours.
    await o.set('icon_hex', '#0F766E');
    expect(o.form.querySelector('input[data-colour-for="icon_hex"]')!.value).toBe('#0f766e');
    await o.choose('icon_colour', 'grey');
    expect(shown('sig-icon-hex-row')).toBe(false);
  });

  it('font notes: W-I43 for Helvetica, W-I44 for Segoe UI, W-I45 for the system font, under the list that chose it', async () => {
    const o = open();
    await o.set('name', 'Ada Lovelace');
    expect(o.$('sig-font-note').hidden).toBe(true);
    for (const [font, id] of [['helvetica', 'W-I43'], ['segoe', 'W-I44'], ['system', 'W-I45']] as const) {
      await o.set('font', font);
      expect(o.$('sig-font-note').textContent).toBe(say(id));
      expect(o.$('sig-font-note').hidden).toBe(false);
      expect(o.$('sig-name-font-note').hidden).toBe(true);
      await o.set('name_font', font);
      expect(o.$('sig-name-font-note').textContent).toBe(say(id));
      await o.set('name_font', 'same');
    }
    await o.set('font', 'georgia');
    await o.set('name_font', 'same');
    expect(o.$('sig-font-note').hidden).toBe(true);
    expect(o.$('sig-name-font-note').hidden).toBe(true);
    expect(lastFields(o).font).toBe('georgia');
  });
});

describe('round 2: flags (spec-round2.md 1.8)', () => {
  it('every list holds "No flag" and every country; a number\'s code picks its country (W-I15) until the visitor picks by hand', async () => {
    const o = open();
    await o.set('name', 'Ada Lovelace');
    const countries = o.core.flagCountries();
    for (const name of ['flag_phone', 'flag_mobile', 'flag_whatsapp', 'flag_fax', 'flag_place_country']) {
      const list = o.form.elements[name]!;
      expect(list.options.map((option) => option.getAttribute('value')), name).toEqual(['', ...countries.map((entry: { cc: string }) => entry.cc)]);
      expect(list.options[0]!.textContent).toBe('No flag');
      expect(list.value).toBe('');
    }
    const lebanon = countries.find((entry: { cc: string }) => entry.cc === 'lb').name;
    await o.set('phone', '+961 1 234 567', 'input');
    expect(o.form.elements.flag_phone!.value).toBe('lb');
    expect(o.$('sig-flag-note-phone').textContent).toBe(say('W-I15', { code: '961', country: lebanon }));
    expect(o.$('sig-flag-note-phone').hidden).toBe(false);
    // The flag goes to the builder only with the box ticked.
    expect(lastFields(o)).toMatchObject({ flags: 'off', flag_phone: 'lb' });
    await tick(o, 'flags', true);
    expect(lastFields(o)).toMatchObject({ flags: 'on', flag_phone: 'lb' });
    // A number without a calling code picks no flag.
    await o.set('phone', '01 23 45 67', 'input');
    expect(o.form.elements.flag_phone!.value).toBe('');
    expect(o.$('sig-flag-note-phone').hidden).toBe(true);
    // Chosen by hand: a new number no longer changes it, and no note claims it was taken from the number.
    await o.set('flag_phone', 'fr');
    await o.set('phone', '+961 1 234 567', 'input');
    expect(o.form.elements.flag_phone!.value).toBe('fr');
    expect(o.$('sig-flag-note-phone').hidden).toBe(true);
    expect(lastFields(o).flag_phone).toBe('fr');
    // "Clear the form" forgets the hand choice.
    await o.$('sig-clear').click();
    await o.set('name', 'Ada Lovelace');
    await o.set('phone', '+961 1 234 567', 'input');
    expect(o.form.elements.flag_phone!.value).toBe('lb');
  });

  it('a calling code several countries share picks none: they come first in the list, and W-I16 says so', async () => {
    const o = open();
    await o.set('name', 'Ada Lovelace');
    await o.set('mobile', '+1 555 0101', 'input');
    const shared = o.core.detectCountry('+1 555 0101').countries as string[];
    expect(shared.length).toBeGreaterThan(1);
    const list = o.form.elements.flag_mobile!;
    expect(list.value).toBe('');
    expect(list.options.slice(1, 1 + shared.length).map((option) => option.getAttribute('value'))).toEqual(shared);
    expect(list.options).toHaveLength(o.core.flagCountries().length + 1);
    expect(o.$('sig-flag-note-mobile').textContent).toBe(say('W-I16', { code: '1' }));
    // The visitor picks one: it stays, the note goes.
    await o.set('flag_mobile', shared[1]!);
    await o.set('mobile', '+1 555 0102', 'input');
    expect(list.value).toBe(shared[1]);
    expect(o.$('sig-flag-note-mobile').hidden).toBe(true);
    // A WhatsApp link gives its number's code too.
    await o.set('social_whatsapp', 'https://wa.me/9611234567', 'input');
    expect(o.form.elements.flag_whatsapp!.value).toBe('lb');
  });
});

describe('round 2: colour notes (spec-round2.md 1.4, 1.10)', () => {
  it('a text colour below the dark minimum says so on #121212 (W-B27); W-B27b says it once; W-B28 while all pass on white', async () => {
    const o = open();
    await o.set('name', 'Ada Lovelace');
    const ratio = (hex: string, paper: string): string => o.core.contrastRatio(hex, paper).toFixed(1);
    await o.set('text_colour', '#555555');
    expect(o.$('sig-note-text_colour').textContent).toBe(say('W-B27', { dark: '#121212', ratio: ratio('#555555', '#121212'), min: String(SIGNATURE.contrastDarkMin) }));
    const notes = o.$('sig-colour-note').children.map((child) => child.textContent);
    expect(notes).toEqual([say('W-B28'), say('W-B27b', { min: String(SIGNATURE.contrastDarkMin), dark: '#121212' })]);
    // Below the white minimum: W-B26, and no W-B28.
    await o.set('text_colour', '#bbbbbb');
    expect(o.$('sig-note-text_colour').textContent).toContain(say('W-B26', { ratio: ratio('#bbbbbb', '#ffffff'), min: String(SIGNATURE.contrastLightMin) }));
    expect(o.$('sig-colour-note').textContent).not.toContain(say('W-B28'));
    // With the round 2 minimum of 4.5 on dark, the starting greys (3.3 and 4.1 to 1) warn there, and #7d7d7d (4.55) does not.
    if (SIGNATURE.contrastDarkMin >= 4.5) {
      await o.set('text_colour', '#666666');
      expect(o.$('sig-note-text_colour').textContent).toBe(say('W-B27', { dark: '#121212', ratio: '3.3', min: '4.5' }));
      expect(o.$('sig-note-muted_colour').textContent).toBe(say('W-B27', { dark: '#121212', ratio: '4.1', min: '4.5' }));
      await o.set('muted_colour', '#7d7d7d');
      expect(o.$('sig-note-muted_colour').textContent).toBe(say('W-B26', { ratio: '4.1', min: '4.5' }));
      // A ratio just below the minimum is rounded down, never shown as the minimum itself (EMA-4): 4.488 and 4.478.
      // (No colour that passes on white comes near 4.5 on #121212, so #7c7c7c also warns on white.)
      await o.set('text_colour', '#7c7c7c');
      expect(o.$('sig-note-text_colour').textContent).toContain(say('W-B27', { dark: '#121212', ratio: '4.4', min: '4.5' }));
      await o.set('text_colour', '#777777');
      expect(o.$('sig-note-text_colour').textContent).toContain(say('W-B26', { ratio: '4.4', min: '4.5' }));
    }
  });

  it('icons in a colour below the icon minimum warn on white (W-I33) or on dark (W-I34), only while our icons are shown', async () => {
    const o = open();
    await o.set('name', 'Ada Lovelace');
    await o.set('phone', '+1 555 0100');
    await o.choose('icon_colour', 'custom');
    await o.set('icon_hex', '#ffffff');
    // No icon in the signature yet: nothing to warn about.
    expect(o.$('sig-icon-colour-note').children).toHaveLength(0);
    await o.choose('contact_marks', 'icons');
    expect(builtPictures(o).some((item) => item.type === 'icon')).toBe(true);
    const min = String(SIGNATURE.iconContrastMin);
    expect(o.$('sig-icon-colour-note').textContent).toBe(say('W-I33', { ratio: '1.0', min }));
    await o.set('icon_hex', '#121212');
    expect(o.$('sig-icon-colour-note').textContent).toBe(say('W-I34', { dark: '#121212', ratio: '1.0', min }));
    await o.set('icon_hex', '#0f766e');
    const check = o.core.iconColourCheck(o.core.normalizeFields(lastFields(o), SIGNATURE).options, SIGNATURE);
    expect(o.$('sig-icon-colour-note').children).toHaveLength((check.onLight < SIGNATURE.iconContrastMin ? 1 : 0) + (check.onDark < SIGNATURE.iconContrastMin ? 1 : 0));
  });

  it('logos drawn in the chosen colour rather than their brand colour are checked too, with no contact icon (ICO-2)', async () => {
    const o = open();
    await o.set('name', 'Ada Lovelace');
    await o.set('social_x', 'x.com/ada');
    await o.set('social_github', 'github.com/ada');
    await o.choose('social_style', 'icons');
    const min = String(SIGNATURE.iconContrastMin);
    // Brand colours: nothing to check.
    expect(o.$('sig-icon-colour-note').children).toHaveLength(0);
    // White X and GitHub are invisible on white paper.
    await o.choose('icon_colour', 'white');
    expect(builtPictures(o).map((item) => item.src).filter((src) => /-ffffff-/.test(src))).toHaveLength(2);
    expect(o.$('sig-icon-colour-note').textContent).toBe(say('W-I33', { ratio: '1.0', min }));
    // Black: X and GitHub stay in their (black) brand colours, which are not checked; a black Instagram is.
    await o.choose('icon_colour', 'black');
    expect(o.$('sig-icon-colour-note').children).toHaveLength(0);
    await o.set('social_instagram', 'instagram.com/ada');
    expect(o.$('sig-icon-colour-note').textContent).toBe(say('W-I34', { dark: '#121212', ratio: '1.1', min }));
    // A light colour of the visitor's own on Instagram.
    await o.choose('icon_colour', 'custom');
    await o.set('icon_hex', '#f4f4f4');
    expect(o.$('sig-icon-colour-note').textContent).toBe(say('W-I33', { ratio: '1.1', min }));
  });

  it('logos whose rules keep their colours are named under the colour choice (W-I32)', async () => {
    const o = open();
    await o.set('name', 'Ada Lovelace');
    await o.set('social_facebook', 'facebook.com/ada');
    await o.set('social_instagram', 'instagram.com/ada');
    await o.choose('social_style', 'icons');
    expect(o.$('sig-icon-kept-note').hidden).toBe(true);
    await o.choose('icon_colour', 'grey');
    const norm = o.core.normalizeFields(lastFields(o), SIGNATURE);
    const kept = o.core.officialColourNetworks(norm.data, norm.options) as string[];
    expect(kept).toContain('Facebook');
    expect(kept).not.toContain('Instagram');
    expect(o.$('sig-icon-kept-note').textContent).toBe(say('W-I32', { names: kept.join(', ') }));
    expect(o.$('sig-icon-kept-note').hidden).toBe(false);
    await o.choose('icon_colour', 'brand');
    expect(o.$('sig-icon-kept-note').hidden).toBe(true);
  });
});

describe('round 2: the meter counts our icons, logos and flags (spec-round2.md 1.15)', () => {
  it('each different picture once, with its bytes, as a linked picture: the facts row W-I20, W-I51 per email, and the size guide', async () => {
    const o = open();
    await o.set('name', 'Ada Lovelace');
    await o.set('phone', '+1 555 0100');
    await o.set('email', 'ada@example.com');
    await o.choose('contact_marks', 'icons');
    const pictures = builtPictures(o);
    expect(pictures.length).toBeGreaterThan(1);
    const bytes = sum(pictures);
    const kind = o.core.pictureKind('hosted', 'any', SIGNATURE);
    expect(o.fakes.meter.measure.mock.calls.at(-1)![0].images).toEqual(pictures.map((item) => ({ bytes: item.bytes, kind })));
    expect(o.fakes.meter.budget.mock.calls.at(-1)![1]).toMatchObject({ iconBytes: bytes, perImageBytes: [] });
    const rows = factRows(o, 'sig-meter-facts');
    expect(rows.map(([label]) => label)).toEqual([0, 1, 4, 3].map((index) => messages.part('W-M4', index)));
    expect(rows[2]![1]).toBe(say('W-I20', { pictures: messages.counted(pictures.length, 'W-N15', 'W-N16'), bytes: meter.formatBytes(bytes) }));
    expect(rows[3]![1]).toMatch(/^If your mail app keeps the pictures as links: about /);
    expect(rows[3]![1]).toContain(say('W-M11'));
    expect(o.$('sig-meter-headline').textContent).toMatch(new RegExp(`Pictures: ${meter.formatBytes(bytes).replace('.', '\\.')}\\.$`));
    // Outlook for Windows (classic) adds W-M13b; Thunderbird keeps them as links (W-I52).
    await o.set('mail_app', 'outlook-classic');
    expect(factRows(o, 'sig-meter-facts')[3]![1]).toContain(say('W-M13b'));
    await o.set('mail_app', 'thunderbird');
    expect(factRows(o, 'sig-meter-facts')[3]![1]).toMatch(/^About .* in each email\. Thunderbird keeps pictures from a website, such as these icons, as links/);
    expect(o.fakes.meter.measure.mock.calls.at(-1)![0].images[0].kind).toBe(o.core.pictureKind('hosted', 'thunderbird', SIGNATURE));
    // One picture: "1 picture", in the singular sentence (PAG-6).
    await o.set('email', '');
    expect(builtPictures(o)).toHaveLength(1);
    expect(factRows(o, 'sig-meter-facts')[2]![1]).toBe(say('W-I20s', { pictures: '1 picture', bytes: meter.formatBytes(sum(builtPictures(o))) }));
  });

  it('a picture in the code or added in the mail app keeps its own sentence next to the icons\' (PAG-8)', async () => {
    const o = open();
    await o.set('name', 'Ada Lovelace');
    await o.set('mail_app', 'thunderbird');
    await o.pickPicture();
    await o.choose('image_delivery', 'inline');
    await o.flush();
    const perEmail = (): string => factRows(o, 'sig-meter-facts').find(([label]) => label === messages.part('W-M4', 3))?.[1] ?? '';
    expect(perEmail()).toMatch(/^About .* in each email\. The picture is stored in the signature's code/);
    await o.set('phone', '+1 555 0100');
    await o.choose('contact_marks', 'icons');
    expect(builtPictures(o).length).toBeGreaterThan(0);
    expect(perEmail()).toMatch(/^About .* in each email\. The picture is stored in the signature's code/);
    expect(perEmail()).toContain(say('W-I54'));
    // Outlook for Windows (classic), the picture added in the mail app: W-I51, then W-M13's explanation (W-I55) and W-M13b.
    await o.set('mail_app', 'outlook-classic');
    await o.choose('image_delivery', 'mailapp');
    await o.flush();
    expect(perEmail()).toMatch(/^If your mail app keeps the pictures as links: about /);
    expect(perEmail()).toContain(say('W-I55'));
    expect(perEmail()).toContain(say('W-M13b'));
  });
});

describe('round 2: the form\'s layout reuses the site\'s classes', () => {
  it('every group of the form with more than its grid keeps its parts apart with the existing .stack (PAG-7)', () => {
    const groups = PAGE_SOURCE.split('<fieldset class="pdf-group">').slice(1).map((part) => part.replace(/^\s*<legend>[^<]*<\/legend>\s*/, ''));
    expect(groups.length).toBeGreaterThan(3);
    const contact = PAGE_SOURCE.split('<fieldset class="pdf-group">').find((part) => /^\s*<legend>Contact<\/legend>/.test(part))!;
    expect(contact).toMatch(/^\s*<legend>Contact<\/legend>\s*<div class="stack">\s*<div class="pdf-grid">/);
    for (const group of groups) if (/<fieldset class="field"/.test(group)) expect(group.startsWith('<div class="stack"'), group.slice(0, 80)).toBe(true);
  });
});

describe('round 2: errors and notes of the new fields', () => {
  it('bad-whatsapp (W-I60), bad-telegram (W-I61), whatsapp-no-number (W-I62); a too long number names the phone limit', async () => {
    const o = open();
    const extra: { errors: Array<{ field: string; code: string }>; notes: Array<{ field: string; code: string }> } = { errors: [], notes: [] };
    o.core.normalizeFields.mockImplementation((fields: unknown, limits: unknown) => {
      const norm = r2core.normalizeFields(fields, limits);
      // Given first, so they are the ones shown (the page shows the first error and the first note of a field).
      return { ...norm, errors: [...extra.errors, ...norm.errors], notes: [...extra.notes, ...norm.notes] };
    });
    await o.set('name', 'Ada Lovelace');
    extra.errors = [{ field: 'social_whatsapp', code: 'bad-whatsapp' }, { field: 'social_telegram', code: 'bad-telegram' }, { field: 'fax', code: 'too-long' }];
    await o.set('social_whatsapp', '555 0101');
    await o.set('social_telegram', '@abc');
    await o.set('fax', '+1 555 0102');
    expect(o.$('sig-error-social_whatsapp').textContent).toBe(say('W-I60'));
    expect(o.$('sig-error-social_telegram').textContent).toBe(say('W-I61'));
    expect(o.$('sig-error-fax').textContent).toBe(say('W-B15', { max: meter.formatCount(SIGNATURE.maxPhoneChars) }));
    extra.errors = [{ field: 'social_whatsapp', code: 'too-long' }];
    await o.set('social_whatsapp', '+1 555 0101');
    expect(o.$('sig-error-social_whatsapp').textContent).toBe(say('W-B15', { max: meter.formatCount(SIGNATURE.maxPhoneChars) }));
    await o.set('social_whatsapp', 'https://wa.me/message/ABC');
    expect(o.$('sig-error-social_whatsapp').textContent).toBe(say('W-B15', { max: meter.formatCount(SIGNATURE.maxUrlChars) }));
    extra.errors = [];
    extra.notes = [{ field: 'social_whatsapp', code: 'whatsapp-no-number' }];
    await o.set('social_whatsapp', 'https://wa.me/message/ABC');
    expect(o.$('sig-error-social_whatsapp').hidden).toBe(true);
    expect(o.$('sig-note-social_whatsapp').textContent).toBe(say('W-I62'));
  });

  it('every error and note code the core can give has a sentence on the page', () => {
    const source = readFileSync(join(JS, 'signature-core.js'), 'utf8');
    const page = readFileSync(join(JS, 'signature.js'), 'utf8');
    const fieldNames = new Set([...PAGE_SOURCE.matchAll(/\sname="([^"]+)"/g)].map((match) => match[1]!));
    const codes = new Set(['bad-whatsapp', 'bad-telegram', 'whatsapp-no-number']);
    for (const line of source.split('\n').filter((text) => /\bfail\(/.test(text))) {
      for (const match of line.slice(line.indexOf('fail(')).matchAll(/'([a-z]+(?:-[a-z]+)*)'/g)) if (!fieldNames.has(match[1]!)) codes.add(match[1]!);
    }
    for (const match of source.matchAll(/\bcode: '([a-z]+(?:-[a-z]+)*)'/g)) codes.add(match[1]!);
    expect(codes.size).toBeGreaterThan(8);
    for (const code of codes) expect(page, code).toMatch(new RegExp(`case '${code}':|note\\.code === '${code}'`));
  });
});

describe('round 2: SHRINK keeps our icons and flags in one row (spec-round2.md 1.15)', () => {
  const OURS = [
    { kind: 'remote', src: 'https://linktocard.com/i/s3/phone-0f766e-16.png', host: 'linktocard.com', bytes: 160, ours: 'icon', width: 16, height: 16, alt: 'Phone' },
    { kind: 'remote', src: 'https://linktocard.com/assets/signature-flags/v1/lb-16.png', host: 'linktocard.com', bytes: 300, ours: 'flag', width: 16, height: 12, alt: 'Lebanon' },
  ];
  const OTHER = { kind: 'remote', src: 'https://example.com/logo.png', host: 'example.com', width: 80, height: 40, alt: 'Logo' };
  const withImages = (images: unknown[], extra: Record<string, unknown> = {}): Partial<Fakes> => {
    const m = model({ images, ...extra });
    return {
      shrink: { loadEngine: vi.fn(async () => ENGINE), analyse: vi.fn(async () => analysis({ model: m })), shrink: vi.fn(async () => shrinkResult({ model: m })) },
      lint: { lint: vi.fn(() => []) },
    };
  };
  const pasteInto = async (o: Opened, html = '<p>x</p>'): Promise<void> => {
    await o.$('sig-tab-shrink').click();
    await o.$('sig-shrink-input').fire('paste', { clipboardData: { getData: (type: string) => (type === 'text/html' ? html : 'x') }, preventDefault: vi.fn() });
    await idle();
  };

  it('one row W-I53 for ours (no button), a row each for the others; the images step is not offered for ours alone', async () => {
    const o = open(withImages([...OURS, OTHER]));
    await pasteInto(o);
    const rows = o.$('sig-shrink-images').children;
    expect(rows).toHaveLength(2);
    expect(rows[0]!.textContent).toContain(say('W-I53', { pictures: '2 pictures', host: 'linktocard.com', bytes: meter.formatBytes(460) }));
    expect(rows[0]!.querySelectorAll('button')).toHaveLength(0);
    expect(rows[1]!.textContent).toContain(say('W-S23', { host: 'example.com' }));
    expect(rows[1]!.querySelectorAll('button')).toHaveLength(1);
    expect(o.$('sig-shrink-options').querySelector('[data-step="images"]')!.hidden).toBe(true);
    // The meter measures them (bytes known), and the size guide counts them in the totals with no row each.
    const budget = o.fakes.meter.budget.mock.calls.at(-1)!;
    expect(budget[1]).toMatchObject({ iconBytes: 460, perImageBytes: [null] });
    expect(o.fakes.meter.measure.mock.calls.at(-1)![0].images.slice(0, 2)).toEqual([{ bytes: 160, kind: 'either' }, { bytes: 300, kind: 'either' }]);
  });

  it('each of our pictures counts once per address, as in BUILD; one picture takes the singular (EMA-5, PAG-6)', async () => {
    const twice = { ...OURS[1]!, alt: 'Lebanon' };
    const o = open(withImages([OURS[0], OURS[1], twice, OTHER]));
    await pasteInto(o);
    expect(o.$('sig-shrink-images').children[0]!.textContent).toContain(say('W-I53', { pictures: '2 pictures', host: 'linktocard.com', bytes: meter.formatBytes(460) }));
    expect(o.fakes.meter.budget.mock.calls.at(-1)![1]).toMatchObject({ iconBytes: 460, perImageBytes: [null] });
    expect(o.fakes.meter.measure.mock.calls.at(-1)![0].images).toEqual([{ bytes: 160, kind: 'either' }, { bytes: 300, kind: 'either' }, { bytes: null, kind: 'either' }]);
    const one = open(withImages([OURS[1], twice]));
    await pasteInto(one);
    expect(one.$('sig-shrink-images').children[0]!.textContent).toContain(say('W-I53s', { pictures: '1 picture', host: 'linktocard.com', bytes: meter.formatBytes(300) }));
  });

  it('after the Word step, W-S80 says why a style block stays', async () => {
    const steps = [{ step: 'editor-css', applied: true, savedChars: 120, reason: null, diffs: [] }];
    const kept = withImages([], { hasStyleBlock: true });
    const o = open({ ...kept, shrink: { ...kept.shrink!, shrink: vi.fn(async () => shrinkResult({ steps, model: model({ hasStyleBlock: true }) })) } });
    await pasteInto(o);
    const lines = o.$('sig-shrink-steps').children.map((child) => child.textContent);
    expect(lines).toEqual([say('W-S58', { step: say('W-S70'), saved: '120 characters' }), say('W-S80')]);
    const gone = open({ ...kept, shrink: { ...kept.shrink!, shrink: vi.fn(async () => shrinkResult({ steps, model: model({ hasStyleBlock: false }) })) } });
    await pasteInto(gone);
    expect(gone.$('sig-shrink-steps').children.map((child) => child.textContent)).toEqual([say('W-S58', { step: say('W-S70'), saved: '120 characters' })]);
  });
});

describe('round 2: counts on the page take the form of their number (spec-round2.md 1.11)', () => {
  it('the year line: "At 1 email a day on 1 day", "At 2 emails a day on 2 days"', async () => {
    const o = open();
    await o.set('name', 'Ada Lovelace');
    await o.set('days_per_year', '1', 'input');
    await o.set('emails_per_day', '1', 'input');
    expect(o.$('sig-meter-year').textContent).toContain('At 1 email a day on 1 day, this signature adds about ');
    await o.set('days_per_year', '2', 'input');
    await o.set('emails_per_day', '2', 'input');
    expect(o.$('sig-meter-year').textContent).toContain('At 2 emails a day on 2 days, this signature adds about ');
  });

  it('pictures not measured: "1 picture is not measured", "2 pictures are not measured"', async () => {
    for (const n of [1, 2]) {
      const images = Array.from({ length: n }, (_, i) => ({ kind: 'remote', src: `https://example.com/${i}.png`, host: 'example.com' }));
      const m = model({ images });
      const o = open({ shrink: { loadEngine: vi.fn(async () => ENGINE), analyse: vi.fn(async () => analysis({ model: m })), shrink: vi.fn(async () => shrinkResult({ model: m })) }, lint: { lint: vi.fn(() => []) } });
      await o.$('sig-tab-shrink').click();
      await o.$('sig-shrink-input').fire('paste', { clipboardData: { getData: (type: string) => (type === 'text/html' ? '<p>x</p>' : 'x') }, preventDefault: vi.fn() });
      await idle();
      expect(o.$('sig-shrink-meter').textContent).toContain(n === 1 ? '1 picture is not measured, because this page does not have its file.' : '2 pictures are not measured, because this page does not have their files.');
    }
  });

  it('SHRINK: "Read: 1 character (1 byte)", "1 part would move by up to 1 pixel", "1 clickable area", the hidden data "is" or "are"', async () => {
    const steps = [{ step: 'spans', applied: false, savedChars: 0, reason: 'look', diffs: [{ kind: 'block-box', moved: 1, worstPx: 1 }, { kind: 'text-position', worstPx: 2 }] }];
    const one = report({ dropped: { area: 1 } });
    const o = open({
      shrink: {
        loadEngine: vi.fn(async () => ENGINE),
        analyse: vi.fn(async () => analysis({ hiddenBytes: 395, model: model({ report: one }) })),
        shrink: vi.fn(async () => shrinkResult({ steps })),
      },
      lint: { lint: vi.fn(() => []) },
    });
    await o.$('sig-tab-shrink').click();
    await o.$('sig-shrink-input').fire('paste', { clipboardData: { getData: (type: string) => (type === 'text/html' ? '' : 'x') }, preventDefault: vi.fn() });
    await idle();
    expect(o.$('sig-shrink-notice').textContent).toBe('Read: 1 character (1 byte).');
    expect(o.$('sig-shrink-steps').textContent).toContain('1 part would move by up to 1 pixel, some text would move by up to 2 pixels');
    expect(o.$('sig-shrink-cleanup').textContent).toContain('A picture had 1 clickable area. It was removed, so that link is gone.');
    expect(o.$('sig-shrink-result').textContent).toContain('395 bytes of this file are hidden data from Word or Outlook');
    const big = open({
      shrink: { loadEngine: vi.fn(async () => ENGINE), analyse: vi.fn(async () => analysis({ hiddenBytes: 1229, model: model({ report: report({ dropped: { area: 2 } }) }) })), shrink: vi.fn(async () => shrinkResult()) },
      lint: { lint: vi.fn(() => []) },
    });
    await big.$('sig-tab-shrink').click();
    await big.$('sig-shrink-input').fire('paste', { clipboardData: { getData: (type: string) => (type === 'text/html' ? '<p>xy</p>' : 'xy') }, preventDefault: vi.fn() });
    await idle();
    expect(big.$('sig-shrink-result').textContent).toContain('1.2 KB of this file is hidden data from Word or Outlook');
    expect(big.$('sig-shrink-cleanup').textContent).toContain('A picture had 2 clickable areas. They were removed, so those links are gone.');
  });

  it('every finding that counts, with 1 and with 2: the singular sentence for 1 (CODE_IDS.ruleOne), the plural for 2', async () => {
    const keys = [...Object.keys(messages.CODE_IDS.ruleOne!), 'L29', 'L30', 'L32'];
    for (const n of [1, 2]) {
      const findings = keys.map((key) => ({ rule: key === 'L5-warn' ? 'L5' : key, severity: key === 'L5-warn' ? 'warn' : 'error', count: n, sample: 'example.com', fix: '' }));
      const o = open({ lint: { lint: vi.fn(() => findings) } });
      await o.$('sig-tab-shrink').click();
      await o.$('sig-shrink-input').fire('paste', { clipboardData: { getData: (type: string) => (type === 'text/html' ? '<p>x</p>' : 'x') }, preventDefault: vi.fn() });
      await idle();
      const items = o.$('sig-shrink-findings').children.map((item) => item.querySelector('.cl-title')!.textContent);
      expect(items).toHaveLength(keys.length);
      keys.forEach((key, index) => {
        const id = messages.CODE_IDS.rule[key]!;
        const one = messages.CODE_IDS.ruleOne![key];
        const values = { chars: chars(n), list: 'example.com', hosts: 'example.com' };
        expect(items[index], `${key} ${n}`).toBe(one ? messages.counted(n, one, id, values) : say(id, values));
        if (one) expect(items[index]).toMatch(n === 1 ? /^1 (picture|style|part|tracking picture) / : /^2 (pictures|styles|parts|tracking pictures) /);
        else expect(items[index]).toContain(n === 1 ? 'about 1 character' : 'about 2 characters');
      });
    }
  });
});

/* ================================================================== the clipboard */

/* ================================================================== round 3 (reports/email-signature-tool/spec-round3.md, test B6) */

/** The round 3 drafts of reports/email-signature-tool/wording.md ("Round 3"), verbatim: what the page and the script show. */
const ROUND3 = {
  'W-I23': 'Logo size: {px}',
  'W-I80': 'The height of each logo, from {min} to {max} pixels. Contact icons follow the text size instead.',
  // W-I81 as changed in the round 3 review (OUT-4): "Round 3 review fixes" in wording.md.
  'W-I81': 'At this size, {names} would be smaller than the smallest sizes we use for them, which are based on their brand rules. Choose below how to show each one; the other logos keep your size.',
  'W-I82': '{name} (at least {px})',
  'W-I83': '{name} at this size',
  'W-I84': 'At its smallest size / As a word',
  'W-I90': "On a dark background ({dark}) these logos are hard to see: {names}. Their contrast with it is below {min} to 1. A signature cannot swap its pictures when a reader's mail app turns dark, so what you choose below is what every reader sees.",
  'W-I91': '{name} on a dark background',
  'W-I92': 'Keep it / Use the white logo / Show it as a word',
  'W-I93': 'A white logo cannot be seen on a white background. Choose it only if most of your readers see your emails on a dark background.',
  'W-I94': '{names}: their brand rules do not allow a shape around the logo, so we do not offer a light tile behind it.',
  'W-I95': '{names}: we found no rule that allows a tile behind the logo, so we do not offer one.',
  'W-I24': "Each logo is a small picture on our server and links to your page. YouTube, Snapchat and Discord are written as words in the row: they restrict how their logos may be used, and we have not cleared those uses. LinkedIn's logo is LinkedIn's own artwork, shown only in its blue, black or white version.",
  'W-D3-5': "It does not change the networks' logos beyond what their brand rules allow: a logo keeps its own colours unless the network allows another one, and LinkedIn's logo is only LinkedIn's own blue, black or white file. YouTube, Snapchat and Discord are written as words.",
  'W-F7': "Why are some networks written as words in the logo row? / YouTube, Snapchat and Discord restrict how their logos may be used, and we have not cleared those uses. Until then they are written as words. A logo is also written as a word when you choose that, below its smallest size or for a dark background. The other logos are the networks' own marks, unchanged, in their own colours unless a network allows another one, and they link only to your own page. LinkedIn's logo is LinkedIn's own file.",
  'W-I70': "The contact icons are Google's Material Symbols (Apache License 2.0), the flags come from flag-icons (MIT licence) and the logos are drawn from Simple Icons (CC0), except LinkedIn's, which is LinkedIn's own artwork. Licences of the icons and flags.",
  'W-I61': 'A Telegram username has 5 to 32 letters (a to z), digits or underscores, and it does not end with an underscore. Or paste your t.me link.',
  'W-P14': 'Shown at {percent} to fit this box. The signature itself keeps its size.',
  // "Round 3 review fixes" in wording.md: the singular forms (PAG-2) and Instagram's tile sentence (BRA-1, OUT-2).
  'W-I81s': 'At this size, {names} would be smaller than the smallest size we use for it, which is based on its brand rules. Choose below how to show it; the other logos keep your size.',
  'W-I90s': "On a dark background ({dark}) this logo is hard to see: {names}. Its contrast with that background is below {min} to 1. A signature cannot swap its pictures when a reader's mail app turns dark, so what you choose below is what every reader sees.",
  'W-I94s': '{names}: its brand rules do not allow a shape around the logo, so we do not offer a light tile behind it.',
  'W-I96': "{name}: its rules allow its logo on a tile in a row of icons. With the clear space they ask for around the logo, the tile would be {tile} tall at the logo's smallest size here, more than the largest logo size ({max}), so we do not offer one.",
} as const;
/** The round 4 drafts of wording.md ("Round 4"), verbatim: new, or replacing round 3's of the same id. */
const ROUND4 = {
  'W-I81': 'At this size, {names} would be smaller than the smallest sizes we use for them, which are based on their brand rules. Choose below how to show each one.',
  'W-I81s': 'At this size, {names} would be smaller than the smallest size we use for it, which is based on its brand rules. Choose below how to show it.',
  'W-I84': 'All logos at least {px} / As a word',
  'W-I85': 'So that every logo stays the same size, all logos are shown at {px} instead of {slider}. To keep {slider}, show these as words below: {names}.',
  'W-I85s': 'So that every logo stays the same size, all logos are shown at {px} instead of {slider}. To keep {slider}, show {names} as a word below.',
  'W-D3-5': "It does not change the networks' logos beyond what their brand rules allow: a logo keeps its own colours unless the network allows another one, and LinkedIn's logo is only the [in] square of LinkedIn's own blue, black or white file, without the small registered-trademark sign beside it, which cannot be read at signature sizes. YouTube, Snapchat and Discord are written as words.",
  'W-F7': "Why are some networks written as words in the logo row? / YouTube, Snapchat and Discord restrict how their logos may be used, and we have not cleared those uses. Until then they are written as words. A logo is also written as a word when you choose that, below its smallest size or for a dark background. Apart from LinkedIn's, the logos are the networks' own marks, unchanged, in their own colours unless a network allows another one, and they link only to your own page. LinkedIn's logo is the [in] square from LinkedIn's own file, without the small registered-trademark sign beside it, which cannot be read at these sizes.",
} as const;
/** The round 5 drafts of wording.md ("Round 5"), verbatim: the four changed ones (spec-round5.md 4). W-I71 is in the
 * served licence file, section 3a (heading / text). */
const ROUND5 = {
  'W-D3-5': "It does not reshape or recolour the networks' logos beyond what each network allows: a logo keeps its own colours unless the network allows another one, and LinkedIn's logo is only the [in] square of LinkedIn's own blue, black or white file, without the small registered-trademark sign beside it, which cannot be read at signature sizes. YouTube, Snapchat and Discord are written as words.",
  'W-F7': "Why are some networks written as words in the logo row? / YouTube, Snapchat and Discord restrict how their logos may be used, and we have not cleared those uses. Until then they are written as words. A logo is also written as a word when you choose that for a dark background. Apart from LinkedIn's, the logos are the networks' own marks, unchanged, in their own colours unless a network allows another one, and they link only to your own page. LinkedIn's logo is the [in] square from LinkedIn's own file, without the small registered-trademark sign beside it, which cannot be read at these sizes.",
  'W-I71': "3a. LinkedIn logo / The LinkedIn logo is LinkedIn's own artwork, from the [in] logo files of LinkedIn's brand kit (blue, black and white). Link To Card uses only the [in] square of each file: the registered-trademark sign beside it is cropped off, because it cannot be read at the sizes of an email signature. Nothing else is changed: the square keeps LinkedIn's shape, colour and proportions and is scaled down. It is a link to the LinkedIn page entered by the person who makes the signature. It is LinkedIn's trademark. The licences in this file do not cover it.",
  'W-I96': "{name}: its rules allow its logo on a tile in a row of icons, but we do not offer a tile behind it.",
} as const;
/** The round 6 draft of wording.md ("Round 6"), verbatim (spec-round6.md 1.3). */
const ROUND6 = {
  'W-M35b': 'Width: {px}, not counting text that wraps to fit the mail window, such as a disclaimer. Above {maxWidthPx} pixels a signature may not fit a mail window or a phone.',
} as const;
/** The round 6 part 2 drafts of wording.md ("Round 6 part 2: picture links"), verbatim, without the owner's VERIFY AT
 * SOURCE marks (spec-round6.md 2.6): the script's sentences, then the page file's (W-D5: the one changed sentence). */
const ROUND6B = {
  'W-B85': 'Recognised as a {service} link. The signature uses this address for the picture:',
  'W-B86': 'In Google Drive, share the file with "Anyone with the link".',
  'W-B87': 'In Dropbox, set the link so that anyone who has it can see the file.',
  'W-B88': 'Google does not document this address for pictures in emails, so it may stop working without notice.',
  // Changed in the review fixes (R6B-PW1): "can stop showing", as some mail apps keep their own copy (W-B62, W-M12).
  'W-B89': 'If you delete the file or stop sharing it, the picture can stop showing, also in emails you have already sent.',
  'W-B90': 'Upload the small picture from "Download the small picture" above, not your original file.',
  'W-B91': 'Open the picture address',
  'W-B92': 'and check it in a private window: if you see the picture there, anyone with the address can see it.',
  'W-B93': 'Mail apps cannot show pictures from {service} share links. Put the picture on your website, in Google Drive or in Dropbox, and paste its address here.',
  'W-B94': 'This is a {service} folder link. Open the picture itself in {service} and copy its link.',
  'W-B95': 'This link does not lead to a picture file in Google Drive. Open the picture itself in Google Drive and copy its link.',
  'W-B96': 'Google Drive / Dropbox / OneDrive / SharePoint / Google Photos / iCloud Drive / Box',
} as const;
const ROUND6B_PAGE = {
  'W-B61': 'It is on a website, in Google Drive or in Dropbox',
  'W-B62': 'Put the small picture on a website you control, in Google Drive or in Dropbox, and paste its address here. The signature then points to it. In mail apps that keep the link, the picture is not inside your emails and adds only its address. Some mail apps copy the picture into each email when you paste the signature; the meter shows both cases. Readers see a linked picture only if their mail app loads pictures from the web, and only while the file stays at that address.',
  'W-B62b': "Is your logo already on your own website? Open the site, right-click the logo, choose the entry that copies the picture's address, and paste it here. For a picture in Google Drive or Dropbox, paste its share link. Choose the same picture above too, so the signature gets the right width and height.",
  'W-D3-1': 'It does not host your picture. You add it in your mail app, or you give the address of a picture on your own website, in Google Drive or in Dropbox.',
  'W-D5': 'It leaves the page only when you copy or download it yourself, or open the picture address the page shows you.',
  'W-D8': 'LinkedIn, X, Facebook, Instagram, YouTube, GitHub, TikTok, WhatsApp, Telegram, Pinterest, Snapchat, Threads, Discord, Gmail, Outlook, Apple Mail, Thunderbird, Google Drive, Google Photos, Dropbox, OneDrive, SharePoint, iCloud Drive and Box are trademarks of their respective owners. Link To Card is not affiliated with them.',
} as const;
/** The install guide's sentence changed in the review fixes of round 6 part 2 (R6B-PW2): "a website", since a Google
 * Drive or Dropbox address is not the visitor's own website. */
const ROUND6B_GUIDES = {
  'W-G13': "A picture that is linked from a website stays a link unless you changed Thunderbird's settings. A picture inside the signature's code is sent by Thunderbird as an attachment in every message.",
} as const;
/** The sentence added at release (2026-12-18) to carry out round 6 decision 5 (spec-round6.md 2.13): wording.md, "Round 6
 * part 2", W-B97, verbatim, without its VERIFY AT SOURCE mark. */
const RELEASE = {
  'W-B97': 'This Dropbox address is not a share link, so the picture may not show in emails. Open the picture itself in Dropbox and copy its share link.',
} as const;
/** The round 6 part 2 sentences that wording.md marks VERIFY AT SOURCE: GO-LIVE.md's manual check 18 must name each. */
const ROUND6B_VERIFY = ['W-B61', 'W-B62', 'W-B62b', 'W-D3 item 1', 'W-B86', 'W-B87', 'W-B88', 'W-B89', 'W-B92', 'W-B93', 'W-B94', 'W-B95', 'W-B97'] as const;
/** Retired in round 5 (spec-round5.md 1.1): no longer in the page or its scripts. */
const RETIRED = ['W-I81', 'W-I81s', 'W-I82', 'W-I83', 'W-I84', 'W-I85', 'W-I85s'] as const;
type DraftId = Exclude<keyof typeof ROUND3 | keyof typeof ROUND4 | keyof typeof ROUND5, (typeof RETIRED)[number]>;
/** Every visitor-visible draft of rounds 3 to 5 at its latest version, without the retired ones. */
const LATEST = Object.fromEntries(Object.entries({ ...ROUND3, ...ROUND4, ...ROUND5 }).filter(([id]) => !(RETIRED as readonly string[]).includes(id))) as { readonly [K in DraftId]: string };
/** The page's text as a reader gets it: tags taken out (a link's words stay in their sentence), white space collapsed. */
const pageText = (html: string): string => html.replace(/^---[\s\S]*?\n---\n/, '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ');

describe('round 3: the page file (spec-round3.md 3.6, B6)', () => {
  type Glyph = { network: string | null; brand: string | null; anyColour: boolean; variants: Record<string, string>; versions: Record<string, string> };
  let ICON: { logos: { minPx: number; maxPx: number; defaultPx: number }; glyphs: Record<string, Glyph> };
  beforeAll(async () => {
    ICON = (await load('signature-icon-data.js')).ICON_DATA;
  });
  const networks = (): Array<{ id: string; name: string; logo: string | null }> => core.SOCIAL_NETWORKS;
  const groupIds = (kind: 'dark'): string[] => [...PAGE_SOURCE.matchAll(new RegExp(`id="sig-logo-${kind}-([a-z]+)"`, 'g'))].map((m) => m[1]!).filter((id) => id !== 'note');

  it('the slider: a native range from [[signature.raw.logoMinPx]] to [[signature.raw.logoMaxPx]], its value in an <output>, and the hint W-I80', () => {
    expect(PAGE_SOURCE).toContain('<div class="field"><label class="label" for="sig-f-social_icon_px">Logo size: <output id="sig-logo-px" for="sig-f-social_icon_px">[[signature.raw.logoDefaultPx]] pixels</output></label><input id="sig-f-social_icon_px" name="social_icon_px" type="range" min="[[signature.raw.logoMinPx]]" max="[[signature.raw.logoMaxPx]]" step="1" value="[[signature.raw.logoDefaultPx]]" aria-describedby="sig-h-social_icon_px"><p class="hint" id="sig-h-social_icon_px">The height of each logo, from [[signature.raw.logoMinPx]] to [[signature.raw.logoMaxPx]] pixels. Contact icons follow the text size instead.</p></div>');
    expect(builtPage).toContain(`type="range" min="${SIGNATURE.logoMinPx}" max="${SIGNATURE.logoMaxPx}" step="1" value="${SIGNATURE.logoDefaultPx}"`);
    expect([ICON.logos.minPx, ICON.logos.maxPx, ICON.logos.defaultPx]).toEqual([SIGNATURE.logoMinPx, SIGNATURE.logoMaxPx, SIGNATURE.logoDefaultPx]);
    expect(pageText(builtPage)).toContain(say('W-N12', { n: SIGNATURE.logoDefaultPx }).replace(/^/, 'Logo size: '));
    expect(pageText(builtPage)).toContain(ROUND3['W-I80'].replace('{min}', String(SIGNATURE.logoMinPx)).replace('{max}', String(SIGNATURE.logoMaxPx)));
    // Round 2's three sizes are gone from the form.
    expect(PAGE_SOURCE).not.toContain('social_icon_size');
    // The range has no class: the site has no slider style (layout only, in signature.css).
    expect(/<input id="sig-f-social_icon_px"[^>]*>/.exec(PAGE_SOURCE)![0]).not.toContain('class=');
    expect(readFileSync(join(ROOT, 'site/public/assets/css/signature.css'), 'utf8')).toMatch(/#sig-f-social_icon_px \{ width: 100%; \}\n\.sig-preview-fit \{ overflow: hidden; \}\n\.sig-preview-fit > \.sig-preview-frame \{ transform-origin: 0 0; \}/);
  });

  it('the groups are exactly the networks ICON_DATA says can be hard to see on #121212, in field order, each with its wording; no minimum note or choice (spec-round5.md 1.1)', () => {
    const colours = (glyph: Glyph): string[] => [glyph.brand!, ...Object.values(glyph.variants), ...Object.values(glyph.versions).map((id) => ICON.glyphs[id]!.brand!), ...(glyph.anyColour ? ['000000'] : [])];
    const dark = networks().filter((n) => n.logo && colours(ICON.glyphs[n.logo]!).some((hex) => core.contrastRatio(`#${hex}`, '#121212') < SIGNATURE.iconContrastMin)).map((n) => n.id);
    expect(dark).toEqual(['linkedin', 'x', 'instagram', 'github', 'tiktok', 'pinterest', 'threads']);
    expect(groupIds('dark')).toEqual(dark);
    const [keep, white, word] = ROUND3['W-I92'].split(' / ');
    // Round 5: no glyph has a smallest size of its own, and the page has no minimum note, choice or raise note (round 4's
    // #sig-logo-min block, W-I81 to W-I85s, is gone); the dark choice "Show it as a word" stays.
    for (const glyph of Object.values(ICON.glyphs)) expect('minPx' in glyph).toBe(false);
    for (const html of [PAGE_SOURCE, builtPage]) {
      expect(html).not.toMatch(/id="sig-logo-min/);
      expect(html).not.toContain('sig-logo-raise-note');
      expect(html).not.toMatch(/name="logo_min_/);
      expect(html).not.toContain('>As a word<');
      expect(html).not.toContain('logoNetworkMinPx');
      expect(pageText(html)).not.toMatch(/at this size|All logos at least/i);
    }
    expect(PAGE_SOURCE).toContain('<span>Show it as a word</span>');
    // The script's limits (data-config) have no network minimum either.
    const config = JSON.parse((/\sdata-config="([^"]*)"/.exec(builtPage)?.[1] ?? '').replace(/&quot;/g, '"').replace(/&amp;/g, '&')) as Record<string, unknown>;
    expect(config.logoMinPx).toBe(SIGNATURE.logoMinPx);
    expect('logoNetworkMinPx' in config).toBe(false);
    for (const id of dark) {
      const n = networks().find((item) => item.id === id)!;
      const whiteOption = core.whiteVersion(n.logo) !== null ? `<label><input type="radio" name="logo_dark_${id}" value="white"><span>${white}</span></label>` : '';
      expect(PAGE_SOURCE, id).toContain(`<fieldset class="field" id="sig-logo-dark-${id}" hidden><legend class="label">${ROUND3['W-I91'].replace('{name}', n.name)}</legend><div class="segmented"><label><input type="radio" name="logo_dark_${id}" value="keep" checked><span>${keep}</span></label>${whiteOption}<label><input type="radio" name="logo_dark_${id}" value="word"><span>${word}</span></label></div></fieldset>`);
    }
    // "Use the white logo" exactly where a white version exists: LinkedIn, X, Instagram, GitHub, TikTok.
    expect([...PAGE_SOURCE.matchAll(/name="logo_dark_([a-z]+)" value="white"/g)].map((m) => m[1])).toEqual(dark.filter((id) => core.whiteVersion(networks().find((n) => n.id === id)!.logo) !== null));
    expect(PAGE_SOURCE).toContain(`<p class="hint" id="sig-logo-white-note" hidden>${ROUND3['W-I93']}</p>`);
    // A fit note under each preview box (W-P14 is written there by the script).
    expect(PAGE_SOURCE).toContain('<div class="sig-preview" id="sig-preview" data-bg="light" hidden></div>\n<p class="hint" id="sig-preview-fit-note" hidden></p>');
    for (const side of ['before', 'after']) expect(PAGE_SOURCE).toContain(`<div class="sig-preview" id="sig-shrink-${side}" data-bg="light"></div><p class="hint" id="sig-shrink-${side}-fit-note" hidden></p>`);
  });

  it('the sentences that say LinkedIn is a logo are in the page only while SIGNATURE.linkedinLogo is on; every round 3 sentence is its draft', () => {
    const text = pageText(builtPage);
    const [question, answer] = LATEST['W-F7'].split(' / ');
    // Round 5 (spec-round5.md 3, C1 and C2): W-D3 item 5 and W-F7 are the round 5 drafts, verbatim; no sentence of the
    // page says that the logos follow a smallest size or the networks' brand rules on size.
    expect([LATEST['W-D3-5'], LATEST['W-F7']]).toEqual([ROUND5['W-D3-5'], ROUND5['W-F7']]);
    expect(text).not.toContain('smallest size');
    expect(text).not.toContain('brand rules allow');
    expect(PAGE_SOURCE).toContain(`<summary>${question}</summary><div><p>${answer}</p></div>`);
    expect(PAGE_SOURCE).toContain(`<li>${LATEST['W-D3-5']}</li>`);
    const linkedinSentences = [LATEST['W-I24'], LATEST['W-D3-5'], answer!, LATEST['W-I70']];
    for (const sentence of linkedinSentences) expect(text.includes(sentence), sentence).toBe(SIGNATURE.linkedinLogo);
    // Round 2's sentences that called LinkedIn a word are gone.
    expect(text).not.toMatch(/LinkedIn, YouTube, Snapchat and Discord/);
    expect(text).not.toContain('we keep them as the networks draw them');
    // The script's sentences are the drafts, verbatim.
    for (const id of ['W-I61', 'W-I90', 'W-I90s', 'W-I94', 'W-I94s', 'W-I95', 'W-I96', 'W-P14'] as const) expect(messages.MESSAGES[id], id).toBe(LATEST[id]);
    for (const id of RETIRED) {
      expect(messages.MESSAGES[id], id).toBeUndefined();
      expect(id in LATEST, id).toBe(false);
    }
    // W-I71 in the served licence file (order A), section 3a: the heading, then the text wrapped at the file's width.
    const [heading, licence] = ROUND5['W-I71'].split(' / ');
    const served = readFileSync(join(ROOT, 'site/public/assets/signature-licences.txt'), 'utf8').replace(/\s+/g, ' ');
    expect(served).toContain(`${heading} ${licence}`);
    // Round 3's "the other logos keep your size" is no longer true (spec-round4.md 1.2) and is gone.
    expect(Object.values(messages.MESSAGES).some((sentence) => /keep your size/.test(String(sentence)))).toBe(false);
    expect(text).not.toContain('At its smallest size');
  });
});

describe('round 3: the page script (spec-round3.md 3.5)', () => {
  const LOGOS = { name: 'Alex Example', social_linkedin: 'linkedin.com/in/alex', social_x: 'x.com/alex', social_instagram: 'instagram.com/alex' };
  const withLogos = async (o: Opened, fields: Record<string, string> = LOGOS): Promise<void> => {
    for (const [name, value] of Object.entries(fields)) await o.set(name, value);
    await o.choose('social_style', 'icons');
  };
  const shown = (o: Opened, id: string): boolean => !o.$(id).hidden;

  it('the slider sets the logos\' size, its <output> says it (W-N11/W-N12), and the HTML follows', async () => {
    const o = open();
    expect(o.$('sig-logo-px').textContent).toBe(say('W-N12', { n: SIGNATURE.logoDefaultPx }));
    await withLogos(o);
    await o.set('social_icon_px', '31', 'input');
    expect(lastFields(o).social_icon_px).toBe('31');
    expect(o.$('sig-logo-px').textContent).toBe('31 pixels');
    expect(o.$('sig-source-code').textContent).toContain('/i/s3/x-000000-31.png');
    expect(o.$('sig-source-code').textContent).toBe(expected({ ...LOGOS, social_style: 'icons', social_icon_px: '31' }).html);
    // The meter counts the files actually written: LinkedIn's [in] square at 31, X's at 31, Instagram's at 31.
    expect(builtPictures(o).map((p) => p.src.replace(`${ORIGIN}/i/s3/`, ''))).toEqual(['li-2867b2-31.png', 'x-000000-31.png', 'instagram-ff0069-31.png']);
    expect(o.$('sig-meter-facts').textContent).toContain(counted3(builtPictures(o)));
  });

  it('every logo follows the slider, LinkedIn and Instagram included, at 16, 24, 29 and 36: no minimum note, choice or raise (spec-round5.md 1.1)', async () => {
    const o = open();
    await withLogos(o);
    const html = (): string => o.$('sig-source-code').textContent;
    for (const px of [16, 24, 29, 36]) {
      await o.set('social_icon_px', String(px));
      expect([lastFields(o).social_icon_px, o.$('sig-logo-px').textContent], String(px)).toEqual([String(px), say('W-N12', { n: px })]);
      for (const file of [`li-2867b2-${px}`, `x-000000-${px}`, `instagram-ff0069-${px}`]) expect(html(), file).toContain(`/i/s3/${file}.png" width="${px}" height="${px}"`);
      expect(html(), String(px)).toBe(expected({ ...LOGOS, social_style: 'icons', social_icon_px: String(px) }).html);
      expect(builtPictures(o).map((p) => p.src.replace(`${ORIGIN}/i/s3/`, '')), String(px)).toEqual([`li-2867b2-${px}.png`, `x-000000-${px}.png`, `instagram-ff0069-${px}.png`]);
      // The form hands the builder no minimum choice, and the page has no element for one.
      expect(Object.keys(lastFields(o)).filter((name) => name.startsWith('logo_min_')), String(px)).toEqual([]);
      for (const id of ['sig-logo-min', 'sig-logo-min-note', 'sig-logo-raise-note', 'sig-logo-min-linkedin', 'sig-logo-min-instagram']) expect(o.fake.document.getElementById(id), id).toBeNull();
    }
    // Nothing is refused and no error is shown.
    expect(o.$('sig-copy-html').disabled).toBe(false);
  });

  it('only the dark choice "Show it as a word" makes a logo a word, at any slider size; the others stay at the slider\'s size (spec-round5.md 1.1)', async () => {
    const o = open();
    await withLogos(o);
    const html = (): string => o.$('sig-source-code').textContent;
    await o.choose('icon_colour', 'black');
    await o.choose('logo_dark_instagram', 'word');
    await o.set('social_icon_px', '24');
    expect(html()).toContain('/i/s3/liblack-000000-24.png" width="24" height="24"');
    expect(html()).toContain('/i/s3/x-000000-24.png" width="24" height="24"');
    expect(html()).toContain('>Instagram</span></a></td>');
    // Its dark group stays: that is where its choice is made.
    expect(shown(o, 'sig-logo-dark-instagram')).toBe(true);
    // At 16 LinkedIn (dark 'keep') is a logo at 16 (round 4 raised the row to 21).
    await o.set('social_icon_px', '16');
    expect(html()).toContain('/i/s3/liblack-000000-16.png" width="16" height="16"');
    expect(html()).toContain('/i/s3/x-000000-16.png" width="16" height="16"');
    // LinkedIn a word for the dark background too.
    await o.choose('logo_dark_linkedin', 'word');
    expect(html()).not.toMatch(/\/i\/s3\/li(?:black|white)?-/);
    expect(html()).toContain('>LinkedIn</span></a></td>');
    // Instagram's dark choice back to 'keep': its black logo at 16 (round 4 raised the row to 30).
    await o.choose('logo_dark_instagram', 'keep');
    expect(html()).toContain('/i/s3/instagram-000000-16.png" width="16" height="16"');
    expect(html()).toBe(expected({ ...LOGOS, social_style: 'icons', social_icon_px: '16', icon_colour: 'black', logo_dark_linkedin: 'word' }).html);
  });

  it('dark backgrounds: W-I90 names the logos below 3:1 on #121212, their groups show, W-I94/W-I95 say why no tile, W-I93 with a white logo', async () => {
    const o = open();
    await withLogos(o, { ...LOGOS, social_threads: 'threads.net/@alex', social_pinterest: 'pinterest.com/alex' });
    expect(shown(o, 'sig-logo-dark')).toBe(true);
    const darkNote = (names: string): string => say('W-I90', { dark: '#121212', names, min: String(SIGNATURE.iconContrastMin) });
    expect(o.$('sig-logo-dark-note').textContent).toBe(darkNote('X, Threads'));
    const groups = (): string[] => ['linkedin', 'x', 'instagram', 'github', 'tiktok', 'pinterest', 'threads'].filter((id) => shown(o, `sig-logo-dark-${id}`));
    expect(groups()).toEqual(['x', 'threads']);
    expect(o.$('sig-logo-tile-note').textContent).toBe(say('W-I95', { names: 'X, Threads' }));
    expect(shown(o, 'sig-logo-white-note')).toBe(false);
    // Black for icons and logos: LinkedIn's black file, Instagram and Pinterest join; LinkedIn and Pinterest forbid a tile.
    await o.choose('icon_colour', 'black');
    expect(o.$('sig-logo-dark-note').textContent).toBe(darkNote('LinkedIn, X, Instagram, Pinterest, Threads'));
    expect(groups()).toEqual(['linkedin', 'x', 'instagram', 'pinterest', 'threads']);
    // Instagram's rules allow its logo on a tile, and we do not offer one (W-I96, round 5: one sentence, no size; BRA-1).
    const instagramTile = say('W-I96', { name: 'Instagram' });
    expect(instagramTile).toBe(ROUND5['W-I96'].replace('{name}', 'Instagram'));
    expect(o.$('sig-logo-tile-note').textContent).toBe(`${say('W-I94', { names: 'LinkedIn, Pinterest' })} ${say('W-I95', { names: 'X, Threads' })} ${instagramTile}`);
    expect(o.$('sig-logo-tile-note').textContent).not.toMatch(/Instagram[^:]*: we found no rule/);
    // White for LinkedIn: its white file, W-I93, and no colour warning for it (it is not the Look colour).
    await o.choose('logo_dark_linkedin', 'white');
    expect(o.$('sig-source-code').textContent).toContain('/i/s3/liwhite-ffffff-36.png" width="36" height="36"');
    expect(shown(o, 'sig-logo-white-note')).toBe(true);
    await o.choose('logo_dark_x', 'word');
    expect(o.$('sig-source-code').textContent).toContain('>X</span></a></td>');
    // Back to Brand colours: LinkedIn's blue is not listed, its group hides and its white file goes; W-I93 goes with it.
    await o.choose('icon_colour', 'brand');
    expect(groups()).toEqual(['x', 'threads']);
    expect(o.$('sig-source-code').textContent).toContain('/i/s3/li-2867b2-36.png');
    expect(shown(o, 'sig-logo-white-note')).toBe(false);
    // No logo row: nothing of this shows.
    await o.choose('social_style', 'text');
    expect(shown(o, 'sig-logo-options')).toBe(false);
  });

  it('one network in a note: the singular sentence (W-I90s, W-I94s; PAG-2); two: the plural', async () => {
    const o = open();
    await withLogos(o, { name: 'Alex', social_x: 'x.com/alex' });
    const darkNote = (id: string, names: string): string => say(id, { dark: '#121212', names, min: String(SIGNATURE.iconContrastMin) });
    expect(o.$('sig-logo-dark-note').textContent).toBe(darkNote('W-I90s', 'X'));
    expect(o.$('sig-logo-dark-note').textContent).toMatch(/^On a dark background \(#121212\) this logo is hard to see: X\. Its contrast/);
    await o.set('social_github', 'github.com/alex');
    expect(o.$('sig-logo-dark-note').textContent).toBe(darkNote('W-I90', 'X, GitHub'));
    // Pinterest alone in Black: one network whose rules forbid a shape around the logo.
    const p = open();
    await withLogos(p, { name: 'Alex', social_pinterest: 'pinterest.com/alex' });
    await p.choose('icon_colour', 'black');
    expect(p.$('sig-logo-tile-note').textContent).toBe(say('W-I94s', { names: 'Pinterest' }));
    // Instagram alone in Black at 20: W-I90s and its own tile sentence (W-I96), and its logo at the slider's 20 (round 4
    // showed a minimum note and raised it to 30).
    const q = open();
    await withLogos(q, { name: 'Alex', social_instagram: 'instagram.com/alex' });
    await q.choose('icon_colour', 'black');
    await q.set('social_icon_px', '20');
    expect(q.$('sig-logo-dark-note').textContent).toBe(darkNote('W-I90s', 'Instagram'));
    expect(q.$('sig-logo-tile-note').textContent).toBe(say('W-I96', { name: 'Instagram' }));
    expect(q.$('sig-source-code').textContent).toContain('/i/s3/instagram-000000-20.png" width="20" height="20"');
  });

  it('a white logo chosen for the dark background is left out of the icon colour check (W-I33/W-I34)', async () => {
    const o = open();
    await withLogos(o, { name: 'Alex', social_x: 'x.com/alex' });
    await o.choose('logo_dark_x', 'white');
    expect(o.$('sig-source-code').textContent).toContain('/i/s3/x-ffffff-36.png');
    expect(o.$('sig-icon-colour-note').children).toHaveLength(0);
    // The same file chosen as the Look colour is checked: white on white warns.
    await o.choose('logo_dark_x', 'keep');
    await o.choose('icon_colour', 'white');
    expect(o.$('sig-icon-colour-note').textContent).toContain(say('W-I33', { ratio: '1.0', min: String(SIGNATURE.iconContrastMin) }));
  });

  it('the preview is scaled down to fit its box, with W-P14, and fitted again on a resize; the meter\'s width is the signature\'s own', async () => {
    const o = open();
    await o.set('name', 'Ada Lovelace');
    await o.flush();
    o.fakes.look.naturalWidth.mockReturnValue({ width: 500, held: false });
    o.fakes.look.innerWidth.mockReturnValue(327);
    const frame = o.frames.at(-1)!;
    await frame.fire('load');
    const wrapper = frame.parentElement!;
    expect(wrapper.className).toBe('sig-preview-fit');
    expect(wrapper.parentElement).toBe(o.$('sig-preview'));
    const scale = 327 / 524;
    expect(frame.style).toMatchObject({ width: '524px', transform: `scale(${scale})` });
    expect(wrapper.style).toMatchObject({ width: '327px', height: `${Math.ceil(140 * scale)}px` });
    expect(o.$('sig-preview-fit-note').textContent).toBe(say('W-P14', { percent: '62%' }));
    expect(shown(o, 'sig-preview-fit-note')).toBe(true);
    expect(o.fakes.look.innerWidth).toHaveBeenLastCalledWith(o.$('sig-preview'));
    // The size guide's width is the signature's own (500), not the frame's.
    expect(o.$('sig-meter-budget').textContent).toContain(say('W-M35', { px: '500 pixels', maxWidthPx: meter.formatCount(SIGNATURE.maxWidthPx) }));
    // A wider window: fitted again without a new frame; the note goes.
    o.fakes.look.innerWidth.mockReturnValue(700);
    const mounted = o.fakes.look.mountPreview.mock.calls.length;
    await o.fake.dispatch('window', 'resize', {});
    await o.flush();
    expect(o.fakes.look.mountPreview.mock.calls.length).toBe(mounted);
    expect(frame.style).toMatchObject({ width: '', transform: '' });
    expect(wrapper.style).toMatchObject({ width: '', height: '' });
    expect(shown(o, 'sig-preview-fit-note')).toBe(false);
    // Narrower again: scaled again.
    o.fakes.look.innerWidth.mockReturnValue(400);
    await o.fake.dispatch('window', 'resize', {});
    await o.flush();
    expect(o.$('sig-preview-fit-note').textContent).toBe(say('W-P14', { percent: '76%' }));
    // A tab switch fits the shown previews again (a frame that loaded in a hidden panel had no box to fit): 250 / 524.
    o.fakes.look.innerWidth.mockReturnValue(250);
    await o.$('sig-tab-shrink').click();
    await o.$('sig-tab-build').click();
    expect(o.$('sig-preview-fit-note').textContent).toBe(say('W-P14', { percent: '47%' }));
    // No style attribute is written: the sizes are CSSOM properties of the fake page.
    expect(frame.getAttribute('style')).toBeNull();
  });

  it('SHRINK\'s two previews are fitted the same way, each with its own note', async () => {
    const o = open();
    await o.$('sig-tab-shrink').click();
    o.fakes.look.naturalWidth.mockReturnValue({ width: 700, held: false });
    o.fakes.look.innerWidth.mockReturnValue(300);
    await o.$('sig-shrink-input').fire('paste', { clipboardData: { getData: (type: string) => (type === 'text/html' ? '<table><tr><td>Alex</td></tr></table>' : 'Alex') }, preventDefault: vi.fn() });
    await idle();
    expect(o.frames).toHaveLength(2);
    for (const frame of o.frames) await frame.fire('load');
    expect(o.$('sig-shrink-before-fit-note').textContent).toBe(say('W-P14', { percent: '41%' }));
    expect(o.$('sig-shrink-after-fit-note').textContent).toBe(say('W-P14', { percent: '41%' }));
    expect([shown(o, 'sig-shrink-before-fit-note'), shown(o, 'sig-shrink-after-fit-note')]).toEqual([true, true]);
    expect(o.frames.map((frame) => frame.parentElement!.parentElement!.id)).toEqual(['sig-shrink-before', 'sig-shrink-after']);
    // spec-round4.md 1.4 (R4): when both fit, both notes are hidden; narrower again, each shows its own percent.
    o.fakes.look.innerWidth.mockReturnValue(800);
    await o.fake.dispatch('window', 'resize', {});
    await o.flush();
    expect([shown(o, 'sig-shrink-before-fit-note'), shown(o, 'sig-shrink-after-fit-note')]).toEqual([false, false]);
    o.fakes.look.innerWidth.mockReturnValue(362);
    await o.fake.dispatch('window', 'resize', {});
    await o.flush();
    expect([o.$('sig-shrink-before-fit-note').textContent, o.$('sig-shrink-after-fit-note').textContent]).toEqual([say('W-P14', { percent: '50%' }), say('W-P14', { percent: '50%' })]);
    expect([shown(o, 'sig-shrink-before-fit-note'), shown(o, 'sig-shrink-after-fit-note')]).toEqual([true, true]);
  });

  it('Telegram: a username that ends with "_" or has another character gets W-I61 (changed)', async () => {
    const o = open();
    await o.set('name', 'Alex');
    for (const value of ['alex_', 'alex-x', 't.me/alex_']) {
      await o.set('social_telegram', value);
      expect(o.$('sig-error-social_telegram').textContent, value).toBe(ROUND3['W-I61']);
    }
    await o.set('social_telegram', '12345');
    expect(o.$('sig-error-social_telegram').hidden).toBe(true);
    expect(o.$('sig-source-code').textContent).toContain('https://t.me/12345');
  });
});

/** W-I20 for the pictures of the meter (the plural or the singular by their count). */
function counted3(pictures: Array<{ bytes: number }>): string {
  const total = pictures.reduce((sum, p) => sum + p.bytes, 0);
  return messages.counted(pictures.length, 'W-I20s', 'W-I20', { pictures: messages.counted(pictures.length, 'W-N15', 'W-N16'), bytes: meter.formatBytes(total) });
}

describe('copyRich and copyPlain', () => {
  type Listener = (event: unknown) => void;
  function fakeEnv({ execReturns = true, fires = true, item = false }: { execReturns?: boolean; fires?: boolean; item?: boolean } = {}) {
    const listeners: Listener[] = [];
    const setData: Array<[string, string]> = [];
    const written: unknown[] = [];
    const dispatchCopy = (): void => {
      for (const listener of [...listeners]) listener({ clipboardData: { setData: (type: string, data: string) => setData.push([type, data]) }, preventDefault: vi.fn() });
    };
    const document = {
      addEventListener: vi.fn((type: string, listener: Listener) => type === 'copy' && listeners.push(listener)),
      removeEventListener: vi.fn((type: string, listener: Listener) => {
        const at = listeners.indexOf(listener);
        if (type === 'copy' && at !== -1) listeners.splice(at, 1);
      }),
      execCommand: vi.fn(() => {
        if (fires) dispatchCopy();
        return execReturns;
      }),
      getElementById: vi.fn(() => ({ id: 'sig-copy-anchor' })),
      createRange: () => ({ selectNodeContents: vi.fn() }),
    };
    const selection = { rangeCount: 0, getRangeAt: vi.fn(), removeAllRanges: vi.fn(), addRange: vi.fn() };
    class FakeItem {
      constructor(readonly items: Record<string, Blob>) {}
    }
    const env = {
      document, window: { getSelection: () => selection }, URL, Blob,
      navigator: { clipboard: { write: vi.fn(async (items: unknown[]) => void written.push(...items)), writeText: vi.fn(async (text: string) => void written.push(text)) } },
      ClipboardItem: item ? FakeItem : undefined,
    };
    return { env, listeners, setData, written, dispatchCopy, selection };
  }

  it('the copy event path: both setData calls carry the exact strings, and the listener is removed afterwards', async () => {
    const fake = fakeEnv();
    const html = '<table role="presentation"><tr><td>Ada &amp; Co</td></tr></table>';
    const text = 'Ada & Co';
    await expect(clipboard.copyRich({ html, text }, fake.env)).resolves.toBe('event');
    expect(fake.setData).toEqual([['text/html', html], ['text/plain', text]]);
    expect(fake.env.document.execCommand).toHaveBeenCalledWith('copy');
    expect(fake.env.document.removeEventListener).toHaveBeenCalledWith('copy', fake.env.document.addEventListener.mock.calls[0]![1]);
    expect(fake.listeners).toEqual([]);
    // A later copy by hand is not taken over.
    fake.dispatchCopy();
    expect(fake.setData).toHaveLength(2);
    // The anchor was selected for the copy and the selection put back.
    expect(fake.selection.addRange).toHaveBeenCalledTimes(1);
    expect(fake.selection.removeAllRanges).toHaveBeenCalledTimes(2);
  });

  it('when the command does not copy and ClipboardItem exists, the second path writes both flavours', async () => {
    const fake = fakeEnv({ execReturns: false, item: true });
    await expect(clipboard.copyRich({ html: '<b>x</b>', text: 'x' }, fake.env)).resolves.toBe('item');
    expect(fake.env.navigator.clipboard.write).toHaveBeenCalledTimes(1);
    const [item] = fake.written as Array<{ items: Record<string, Blob> }>;
    expect(Object.keys(item!.items)).toEqual(['text/html', 'text/plain']);
    expect(await item!.items['text/html']!.text()).toBe('<b>x</b>');
    expect(fake.listeners).toEqual([]);
    // A command that returns true without running the listener is not a copy either.
    const silent = fakeEnv({ fires: false, item: true });
    await expect(clipboard.copyRich({ html: '<b>x</b>', text: 'x' }, silent.env)).resolves.toBe('item');
  });

  it('with neither way, "failed"', async () => {
    const fake = fakeEnv({ execReturns: false });
    await expect(clipboard.copyRich({ html: '<b>x</b>', text: 'x' }, fake.env)).resolves.toBe('failed');
    const throwing = fakeEnv({ item: true });
    throwing.env.document.execCommand.mockImplementation(() => {
      throw new Error('not allowed');
    });
    throwing.env.navigator.clipboard.write.mockRejectedValue(new Error('denied'));
    await expect(clipboard.copyRich({ html: '<b>x</b>', text: 'x' }, throwing.env)).resolves.toBe('failed');
    expect(throwing.listeners).toEqual([]);
  });

  it('copyPlain: the event path with text/plain only, then writeText, then "failed"', async () => {
    const fake = fakeEnv();
    await expect(clipboard.copyPlain('<b>x</b>', fake.env)).resolves.toBe('event');
    expect(fake.setData).toEqual([['text/plain', '<b>x</b>']]);
    const api = fakeEnv({ execReturns: false });
    await expect(clipboard.copyPlain('plain', api.env)).resolves.toBe('api');
    expect(api.written).toEqual(['plain']);
    const none = fakeEnv({ execReturns: false });
    (none.env.navigator as { clipboard: unknown }).clipboard = undefined;
    await expect(clipboard.copyPlain('plain', none.env)).resolves.toBe('failed');
  });
});

describe('round 6: the natural width (spec-round6.md 1.2)', () => {
  const shown = (o: Opened, id: string): boolean => !o.$(id).hidden;
  const width = (id: 'W-M35' | 'W-M35b', px: string): string => say(id, { px, maxWidthPx: meter.formatCount(SIGNATURE.maxWidthPx) });
  const paste = async (o: Opened): Promise<void> => {
    await o.$('sig-tab-shrink').click();
    await o.$('sig-shrink-input').fire('paste', { clipboardData: { getData: (type: string) => (type === 'text/html' ? '<table><tr><td>Alex</td></tr></table>' : 'Alex') }, preventDefault: vi.fn() });
    await idle();
    expect(o.frames).toHaveLength(2);
  };

  it('the preview and the meter use the natural width, not the squeezed one (spec-round6.md 1.2)', async () => {
    const o = open();
    await o.set('name', 'Ada Lovelace');
    await o.flush();
    // The squeezed width (the frame laid out at the box's width) is 412; the natural width 690.
    o.fakes.look.signatureWidth.mockReturnValue(412);
    o.fakes.look.naturalWidth.mockReturnValue({ width: 690, held: false });
    o.fakes.look.innerWidth.mockReturnValue(600);
    const frame = o.frames.at(-1)!;
    await frame.fire('load');
    expect(o.fakes.look.naturalWidth).toHaveBeenLastCalledWith(frame, null, 0);
    expect(frame.style).toMatchObject({ width: '714px', transform: `scale(${600 / 714})` });
    expect(o.$('sig-preview-fit-note').textContent).toBe(say('W-P14', { percent: '84%' }));
    expect(shown(o, 'sig-preview-fit-note')).toBe(true);
    expect(o.$('sig-meter-budget').textContent).toContain(width('W-M35', '690 pixels'));
    // The page itself no longer measures with signatureWidth (only naturalWidth does).
    expect(o.fakes.look.signatureWidth).not.toHaveBeenCalled();
  });

  it('BUILD holds the disclaimer whole, only when there is one (look.cellAboveMadeWith below the "Made with" line, look.lastRowCell without it); SHRINK holds text wider than maxWidthPx and keeps the other lines of its block (R6-W2)', async () => {
    const o = open();
    await o.set('name', 'Ada Lovelace');
    await o.flush();
    await o.frames.at(-1)!.fire('load');
    // The "Made with" line alone is not held: it counts with the rest of the signature (spec-round6.md 2.14).
    expect(o.fakes.look.naturalWidth.mock.calls.at(-1)!.slice(1)).toEqual([null, 0]);
    await o.set('disclaimer', 'This email is for the person it is addressed to.');
    await o.flush();
    let frame = o.frames.at(-1)!;
    await frame.fire('load');
    expect(o.fakes.look.naturalWidth).toHaveBeenLastCalledWith(frame, o.fakes.look.cellAboveMadeWith, 0);
    // Unticked: the disclaimer is the last row again.
    await tick(o, 'made_with', false);
    await o.flush();
    frame = o.frames.at(-1)!;
    await frame.fire('load');
    expect(o.fakes.look.naturalWidth).toHaveBeenLastCalledWith(frame, o.fakes.look.lastRowCell, 0);
    await o.set('disclaimer', '');
    await o.flush();
    await o.frames.at(-1)!.fire('load');
    expect(o.fakes.look.naturalWidth.mock.calls.at(-1)!.slice(1)).toEqual([null, 0]);

    const s = open();
    await paste(s);
    s.fakes.look.naturalWidth.mockClear();
    for (const shrinkFrame of s.frames) await shrinkFrame.fire('load');
    expect(s.fakes.look.naturalWidth.mock.calls.map((call) => call[0])).toEqual(s.frames);
    for (const call of s.fakes.look.naturalWidth.mock.calls) {
      const paragraphsOf = call[1] as (doc: unknown) => unknown;
      expect(typeof paragraphsOf).toBe('function');
      const doc = { body: {} };
      s.fakes.look.wideTextBlocks.mockReturnValueOnce(['found']);
      expect(paragraphsOf(doc)).toEqual(['found']);
      expect(s.fakes.look.wideTextBlocks).toHaveBeenLastCalledWith(doc, SIGNATURE.maxWidthPx);
      // keepLinesPx: the lines of a held block no wider than the guide count with the rest.
      expect(call[2]).toBe(SIGNATURE.maxWidthPx);
    }
  });

  it('held: W-M35b in BUILD\'s and in SHRINK\'s size guide; not held: W-M35', async () => {
    const o = open();
    await o.set('name', 'Ada Lovelace');
    await o.set('disclaimer', 'This email is for the person it is addressed to.');
    await o.flush();
    o.fakes.look.naturalWidth.mockReturnValue({ width: 480, held: true });
    await o.frames.at(-1)!.fire('load');
    expect(o.$('sig-meter-budget').textContent).toContain(width('W-M35b', '480 pixels'));
    expect(o.$('sig-meter-budget').textContent).not.toContain(width('W-M35', '480 pixels'));
    // The same width, no longer held: the meter is drawn again with W-M35.
    o.fakes.look.naturalWidth.mockReturnValue({ width: 480, held: false });
    await o.fake.dispatch('window', 'resize', {});
    await o.flush();
    expect(o.$('sig-meter-budget').textContent).toContain(width('W-M35', '480 pixels'));
    expect(o.$('sig-meter-budget').textContent).not.toContain(width('W-M35b', '480 pixels'));

    const s = open();
    s.fakes.look.naturalWidth.mockReturnValue({ width: 432, held: true });
    await paste(s);
    for (const frame of s.frames) await frame.fire('load');
    expect(s.$('sig-shrink-meter').textContent).toContain(width('W-M35b', '432 pixels'));
    s.fakes.look.naturalWidth.mockReturnValue({ width: 432, held: false });
    await s.fake.dispatch('window', 'resize', {});
    await s.flush();
    expect(s.$('sig-shrink-meter').textContent).toContain(width('W-M35', '432 pixels'));
    expect(s.$('sig-shrink-meter').textContent).not.toContain(width('W-M35b', '432 pixels'));
  });

  it('a resize measures again and fits again', async () => {
    const o = open();
    await o.set('name', 'Ada Lovelace');
    await o.flush();
    o.fakes.look.naturalWidth.mockReturnValue({ width: 500, held: false });
    o.fakes.look.innerWidth.mockReturnValue(800);
    const frame = o.frames.at(-1)!;
    await frame.fire('load');
    const calls = o.fakes.look.naturalWidth.mock.calls.length;
    expect(shown(o, 'sig-preview-fit-note')).toBe(false);
    // The signature is measured again (no cache): now wider than the box.
    o.fakes.look.naturalWidth.mockReturnValue({ width: 776, held: false });
    await o.fake.dispatch('window', 'resize', {});
    await o.flush();
    expect(o.fakes.look.naturalWidth.mock.calls.length).toBe(calls + 1);
    expect(o.$('sig-meter-budget').textContent).toContain(width('W-M35', '776 pixels'));
    // 776 and the margins (800) fit the box (800): the frame is as wide as the box, without a note.
    expect(frame.style).toMatchObject({ width: '', transform: '' });
    expect(shown(o, 'sig-preview-fit-note')).toBe(false);
    o.fakes.look.innerWidth.mockReturnValue(400);
    await o.fake.dispatch('window', 'resize', {});
    await o.flush();
    expect(o.fakes.look.naturalWidth.mock.calls.length).toBe(calls + 2);
    expect(frame.style).toMatchObject({ width: '800px', transform: `scale(${400 / 800})` });
    expect(o.$('sig-preview-fit-note').textContent).toBe(say('W-P14', { percent: '50%' }));
    expect(o.$('sig-meter-budget').textContent).toContain(width('W-M35', '776 pixels'));
  });

  it('W-M35b is the round 6 draft of wording.md, verbatim', () => {
    expect(messages.MESSAGES['W-M35b']).toBe(ROUND6['W-M35b']);
    expect(say('W-M35b', { px: '690 pixels', maxWidthPx: '600' })).toBe('Width: 690 pixels, not counting text that wraps to fit the mail window, such as a disclaimer. Above 600 pixels a signature may not fit a mail window or a phone.');
  });
});

describe('round 6: picture links (spec-round6.md 2.4)', () => {
  type LinkRow = { form: string; typed: string; kind: string; direct?: string; service?: string; reason?: string };
  const ROWS = JSON.parse(readFileSync(join(ROOT, 'tests/node/fixtures/signature/picture-links.json'), 'utf8')) as LinkRow[];
  const row = (id: string): LinkRow => ROWS.find((item) => item.form.split(' ')[0] === id)!;
  const escapeAttr = (text: string): string => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  const copyOff = (o: Opened): boolean[] => ['sig-copy-rendered', 'sig-copy-html', 'sig-copy-text', 'sig-download-htm'].map((id) => o.$(id).disabled);
  const note = (o: Opened): FakeElement => o.$('sig-image-link');
  const hostedWith = async (url: string): Promise<Opened> => {
    const o = open();
    await o.set('name', 'Ada Lovelace');
    await o.set('mail_app', 'gmail');
    await o.pickPicture();
    await o.choose('image_delivery', 'hosted');
    await o.flush();
    await o.set('image_url', url);
    await o.flush();
    return o;
  };
  const expectEmpty = (o: Opened): void => {
    expect(note(o).hidden).toBe(true);
    expect(note(o).children).toHaveLength(0);
    expect(note(o).textContent).toBe('');
  };

  it('a Google Drive link: the note names the service, shows the converted address, the warnings and the link to open it; every output uses that address; the field keeps what was typed', async () => {
    const d1 = row('D1');
    const o = await hostedWith(d1.typed);
    const direct = d1.direct!;
    expect(note(o).hidden).toBe(false);
    const paragraphs = note(o).children;
    expect(paragraphs.map((p) => `${p.tagName.toLowerCase()}.${p.className}`)).toEqual(['p.hint', 'p.hint', 'p.hint']);
    expect(paragraphs[0]!.textContent).toBe(`${say('W-B85', { service: 'Google Drive' })} ${direct}`);
    expect(paragraphs[0]!.querySelector('code')!.textContent).toBe(direct);
    expect(paragraphs[1]!.textContent).toBe(['W-B86', 'W-B88', 'W-B89', 'W-B90'].map((id) => say(id)).join(' '));
    expect(paragraphs[2]!.textContent).toBe(`${say('W-B91')} ${say('W-B92')}`);
    const link = paragraphs[2]!.querySelector('a')!;
    expect(link.textContent).toBe(say('W-B91'));
    expect([link.getAttribute('href'), link.getAttribute('target'), link.getAttribute('rel')]).toEqual([direct, '_blank', 'noopener noreferrer']);
    // The signature's code holds the converted address, never the typed link; the copy buttons are on.
    const html = o.$('sig-source-code').textContent;
    expect(html).toContain(`src="${direct}"`);
    expect(html).not.toContain(d1.typed);
    expect(html).not.toContain('drive.google.com');
    expect(copyOff(o)).toEqual([false, false, false, false]);
    expect(o.form.elements.image_url!.value).toBe(d1.typed);
    // No error: its slot under the field is never made, or stays hidden.
    expect(o.fake.document.getElementById('sig-error-image_url')?.hidden ?? true).toBe(true);
    // Copy the HTML and the .htm download hand over that HTML.
    await o.$('sig-copy-html').click();
    await idle();
    expect(o.fakes.clipboard.copyPlain).toHaveBeenLastCalledWith(html);
    await o.$('sig-download-htm').click();
    expect(o.fakes.clipboard.download).toHaveBeenLastCalledWith(core.htmDocument(html), 'text/html;charset=utf-8', 'email-signature.htm');
    expect(o.fakes.clipboard.download.mock.calls.at(-1)![0]).toContain(`src="${direct}"`);
    // The preview still draws the local picture, never the address.
    const preview = o.fakes.look.previewDocument.mock.calls.at(-1)![0] as string;
    expect(preview).toContain('src="blob:https://linktocard.com/0b6e7c1a"');
    expect(preview).not.toContain('googleusercontent');
  });

  it('a Dropbox link: "Dropbox" in the first line, its own warnings (no Drive sentences), the address with &amp; in the code', async () => {
    const x1 = row('X1');
    const o = await hostedWith(x1.typed);
    const paragraphs = note(o).children;
    expect(paragraphs).toHaveLength(3);
    expect(paragraphs[0]!.textContent).toBe(`${say('W-B85', { service: 'Dropbox' })} ${x1.direct}`);
    expect(paragraphs[0]!.querySelector('code')!.textContent).toBe(x1.direct);
    expect(paragraphs[1]!.textContent).toBe(['W-B87', 'W-B89', 'W-B90'].map((id) => say(id)).join(' '));
    expect(paragraphs[1]!.textContent).not.toContain(say('W-B86'));
    expect(paragraphs[1]!.textContent).not.toContain(say('W-B88'));
    expect(paragraphs[2]!.querySelector('a')!.getAttribute('href')).toBe(x1.direct);
    const html = o.$('sig-source-code').textContent;
    expect(html).toContain(`src="${escapeAttr(x1.direct!)}"`);
    expect(html).not.toContain('dl=0');
    expect(copyOff(o)).toEqual([false, false, false, false]);
    await o.$('sig-copy-html').click();
    await idle();
    expect(o.fakes.clipboard.copyPlain).toHaveBeenLastCalledWith(html);
  });

  it('a link that cannot show a picture: the field\'s error says why, no note, the copy buttons are off and the status line is W-B70', async () => {
    const cases: Array<[string, string]> = [
      ['R17', say('W-B93', { service: 'OneDrive' })], ['R1', say('W-B94', { service: 'Google Drive' })], ['R15', say('W-B94', { service: 'Dropbox' })], ['R5', say('W-B95')],
    ];
    for (const [id, error] of cases) {
      const o = await hostedWith(row(id).typed);
      expect(o.$('sig-error-image_url').hidden, id).toBe(false);
      expect(o.$('sig-error-image_url').textContent, id).toBe(error);
      expectEmpty(o);
      expect(copyOff(o), id).toEqual([true, true, true, true]);
      expect(o.$('sig-action-note').textContent, id).toBe(say('W-B70'));
      expect(o.$('sig-source-code').textContent, id).toContain(core.PICTURE_MARKER);
    }
    // While typing (no blur or change yet) the error waits, as for every field.
    const o = open();
    await o.set('name', 'Ada Lovelace');
    await o.pickPicture();
    await o.choose('image_delivery', 'hosted');
    await o.set('image_url', row('R17').typed, 'input');
    expect(o.$('sig-copy-html').disabled).toBe(true);
    expectEmpty(o);
  });

  it('round 6 decision 5 (spec-round6.md 2.13): a Dropbox address that is not a share link gets W-B97, no note, the copy buttons off; Dropbox\'s content host is kept', async () => {
    // A page of Dropbox's website (/home/, /preview/, /work/) and the short-lived address a raw=1 link redirects to.
    for (const id of ['R31', 'R32', 'R33', 'R34', 'R35']) {
      const o = await hostedWith(row(id).typed);
      expect(o.$('sig-error-image_url').hidden, id).toBe(false);
      expect(o.$('sig-error-image_url').textContent, id).toBe(RELEASE['W-B97']);
      expect(o.$('sig-error-image_url').textContent, id).toBe(say('W-B97'));
      expectEmpty(o);
      expect(copyOff(o), id).toEqual([true, true, true, true]);
      expect(o.$('sig-action-note').textContent, id).toBe(say('W-B70'));
      expect(o.$('sig-source-code').textContent, id).toContain(core.PICTURE_MARKER);
      expect(o.$('sig-source-code').textContent, id).not.toContain('dropbox');
      expect(o.form.elements.image_url!.value, id).toBe(row(id).typed);
    }
    // dl.dropboxusercontent.com without a uc prefix serves the picture itself: kept as typed, no error, no note.
    for (const id of ['O6', 'O13']) {
      const o = await hostedWith(row(id).typed);
      expect(o.fake.document.getElementById('sig-error-image_url')?.hidden ?? true, id).toBe(true);
      expectEmpty(o);
      expect(copyOff(o), id).toEqual([false, false, false, false]);
      expect(o.$('sig-source-code').textContent, id).toContain(`src="${escapeAttr(row(id).typed)}"`);
    }
    // A Dropbox share link still converts, with its note.
    const o = await hostedWith(row('R31').typed);
    await o.set('image_url', row('X1').typed);
    expect(o.$('sig-error-image_url').hidden).toBe(true);
    expect(note(o).hidden).toBe(false);
    expect(note(o).children[0]!.querySelector('code')!.textContent).toBe(row('X1').direct);
  });

  it('W-B97 is its wording.md text, verbatim', () => {
    for (const [id, text] of Object.entries(RELEASE)) expect(messages.MESSAGES[id], id).toBe(text);
  });

  it('any other address: no note, the code as today; back to "I add it in my mail app": the note is emptied and hidden', async () => {
    const o1 = row('O1');
    const o = await hostedWith(o1.typed);
    expectEmpty(o);
    expect(o.$('sig-source-code').textContent).toContain(`src="${o1.typed}"`);
    await o.set('image_url', row('D1').typed);
    expect(note(o).hidden).toBe(false);
    await o.set('image_url', o1.typed);
    expectEmpty(o);
    await o.set('image_url', row('X1').typed);
    expect(note(o).hidden).toBe(false);
    await o.choose('image_delivery', 'mailapp');
    await o.flush();
    expectEmpty(o);
  });

  it('typing in another field leaves the note as it is: it is built again only when the address changes', async () => {
    const o = await hostedWith(row('D1').typed);
    const first = note(o).children[0]!.node;
    await o.set('title', 'Engineer', 'input');
    await o.set('title', 'Engineer');
    await o.set('image_alt', 'Example Co');
    expect(note(o).children[0]!.node).toBe(first);
    // The same file with a resource key is another address: built again.
    await o.set('image_url', row('D21').typed);
    expect(note(o).children[0]!.node).not.toBe(first);
    expect(note(o).children[0]!.querySelector('code')!.textContent).toBe(row('D21').direct);
  });

  it('the page loads nothing from the address: no picture of another site in the page, no request', async () => {
    const o = await hostedWith(row('D1').typed);
    await o.set('image_url', row('X1').typed);
    await o.flush();
    for (const img of o.fake.document.querySelectorAll('img')) {
      const src = img.getAttribute('src') ?? '';
      expect(src, src).not.toMatch(/^(?:https?:)?\/\/(?!linktocard\.com\/)/i);
    }
    expect(o.fake.fetchCalls).toHaveLength(0);
    for (const call of o.fakes.look.previewDocument.mock.calls) expect(String(call[0])).not.toMatch(/googleusercontent|dropbox\.com/);
  });

  it('the page file: the changed sentences, the empty note container right after the field, the field described by both', () => {
    const text = pageText(PAGE_SOURCE);
    expect(PAGE_SOURCE).toContain(`<label data-delivery="hosted"><input type="radio" name="image_delivery" value="hosted"><span>${ROUND6B_PAGE['W-B61']}</span></label>`);
    expect(PAGE_SOURCE).toContain(`<div class="stack" data-delivery="hosted" hidden>\n<p class="hint">${ROUND6B_PAGE['W-B62']}</p>`);
    expect(PAGE_SOURCE).toContain(`<p class="hint" id="sig-h-image_url">${ROUND6B_PAGE['W-B62b']}</p></div>\n<div class="stack" id="sig-image-link" hidden></div>\n</div>`);
    expect(PAGE_SOURCE).toMatch(/<input class="input" id="sig-f-image_url" name="image_url" [^>]*aria-describedby="sig-h-image_url sig-image-link">/);
    expect(PAGE_SOURCE).toContain(`<li>${ROUND6B_PAGE['W-D3-1']}</li>`);
    expect(text).toContain(ROUND6B_PAGE['W-D5']);
    expect(text).not.toContain('It leaves the page only when you copy or download it yourself. ');
    expect(PAGE_SOURCE).toContain(`<p class="hint">${ROUND6B_PAGE['W-D8']}</p>`);
    expect(text).not.toContain('It is on a website: I have its address');
    // The built page holds the container too.
    expect(builtPage).toContain('<div class="stack" id="sig-image-link" hidden></div>');
  });

  it('W-B85 to W-B96 are the drafts of wording.md, verbatim', () => {
    for (const [id, draft] of Object.entries(ROUND6B)) expect(messages.MESSAGES[id], id).toBe(draft);
    expect(messages.part('W-B96', 0)).toBe('Google Drive');
    expect(messages.part('W-B96', 6)).toBe('Box');
  });

  it('W-G13 (changed): the Thunderbird note says "a website", which a Google Drive or Dropbox address also is', () => {
    expect(guides.GUIDES.thunderbird!.notes).toEqual([ROUND6B_GUIDES['W-G13']]);
    for (const delivery of ['hosted', 'inline', 'mailapp']) {
      const notes = guides.guideFor('thunderbird', delivery, SIGNATURE).notes;
      expect(notes[0], delivery).toBe(ROUND6B_GUIDES['W-G13']);
      expect(notes.join(' '), delivery).not.toContain('your website');
    }
  });

  it('GO-LIVE.md manual check 18 names every sentence of this part that wording.md marks VERIFY AT SOURCE', () => {
    const golive = readFileSync(join(ROOT, 'GO-LIVE.md'), 'utf8');
    const rows = golive.split('\n').filter((line) => line.startsWith('| 18. Picture links'));
    expect(rows).toHaveLength(1);
    // "W-B86 to W-B89" names W-B86, W-B87, W-B88 and W-B89.
    const named = rows[0]!.replace(/W-B(\d+) to W-B(\d+)/g, (_whole, from: string, to: string) => {
      const ids: string[] = [];
      for (let n = Number(from); n <= Number(to); n += 1) ids.push(`W-B${n}`);
      return ids.join(', ');
    });
    for (const id of ROUND6B_VERIFY) expect(named, id).toMatch(new RegExp(`${id.replace(/ /g, '\\s+')}(?![0-9a-z])`));
  });
});

/* ================================================================== the release of 2026-12-18 (spec-round6.md 2.14) */

/** The sentences added or changed at release on 2026-12-18, on the owner's go-ahead "Ok add it as you said" (wording.md,
 * "Release, 2026-12-18: the featured tool and the "Made with Link To Card" line"), verbatim. W-A7 says where the box
 * is (the last item of the Look group); W-A7b names the shrink step, since BUILD now adds the line. */
const RELEASE_LINE = {
  'W-A7': 'The signature ends with a small "Made with Link To Card" line that links to our website; to leave it out, untick the last box under Look. It has no tracking picture. Icons, logos and flags you add are small pictures on our server: the same file for everyone who picks the same icon, colour and size, or the same flag.',
  'W-A7b': 'Shrinking adds no link to us, no "made with" line and no tracking picture. What your signature already had stays.',
  'W-F11': "Only the \"Made with Link To Card\" line links to our website, and you can untick it. There is no tracker. A signature you build here holds what you typed, that line if you keep it, and, if you add icons, logos or flags, the addresses of those small pictures on our server. Readers' mail apps, or their providers' servers, load them from there (Apple Mail may do so when an email arrives, before it is opened); the addresses name only the icon, its colour and size, or a flag's country, and our code does not record these requests. A signature you shrink keeps what was in it; the page lists the tracking pictures it finds.",
  'W-B98': 'Add a "Made with Link To Card" line',
} as const;

describe('the release of 2026-12-18: the "Made with Link To Card" line (spec-round6.md 2.14)', () => {
  const LINE_HTML = '<a href="https://linktocard.com/" target="_blank" rel="noopener" style="color:#666666;text-decoration:none"><span style="color:#666666;text-decoration:none">Made with Link To Card</span></a>';
  const LINE_PREVIEW = '<a href="#" tabindex="-1" style="color:#666666;text-decoration:none"><span style="color:#666666;text-decoration:none">Made with Link To Card</span></a>';
  const LINE_TEXT = 'Made with Link To Card: https://linktocard.com/';
  /** The line's two rows (its spacer and its own row) at Arial and the medium size: what it adds to a one-column layout. */
  const LINE_ROWS = `<tr><td height="9" style="height:9px;font-size:1px;line-height:1px">&nbsp;</td></tr><tr><td style="padding:0;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:15px;mso-line-height-rule:exactly;color:#666666">${LINE_HTML}</td></tr>`;
  const BOX = `<label class="check"><input type="checkbox" name="made_with" checked> ${RELEASE_LINE['W-B98']}</label>`;
  /** What each output of BUILD holds now: the HTML and plain-text blocks, the meter's input and headline. */
  const shown = (o: Opened) => ({
    html: o.$('sig-source-code').textContent,
    text: o.$('sig-plain-code').textContent,
    measured: o.fakes.meter.measure.mock.calls.at(-1)![0] as { html: string; text: string },
    headline: o.$('sig-meter-headline').textContent,
  });
  /** Clicks both copy buttons, "Copy as plain text" and the download, and gives what each handed over. */
  const handed = async (o: Opened) => {
    await o.$('sig-copy-rendered').click();
    await idle();
    const rich = o.fakes.clipboard.copyRich.mock.calls.at(-1)![0] as { html: string; text: string };
    await o.$('sig-copy-html').click();
    await idle();
    const html = o.fakes.clipboard.copyPlain.mock.calls.at(-1)![0] as string;
    await o.$('sig-copy-text').click();
    await idle();
    const text = o.fakes.clipboard.copyPlain.mock.calls.at(-1)![0] as string;
    await o.$('sig-download-htm').click();
    const file = o.fakes.clipboard.download.mock.calls.at(-1)![0] as string;
    return { rich, html, text, file };
  };

  it('the page file: one tick box, ticked, styled like the other tick boxes (no new CSS), last in the Look group, in the built page too', () => {
    expect(PAGE_SOURCE.split(BOX)).toHaveLength(2);
    const look = PAGE_SOURCE.split('<fieldset class="pdf-group">').find((part) => /^\s*<legend>Look<\/legend>/.test(part))!;
    expect(look).toContain(`</fieldset>\n${BOX}\n</div>\n</fieldset>`);
    expect(builtPage.split(BOX)).toHaveLength(2);
    // The same markup as the page's other tick boxes ("Show a flag before each phone number", "Also show your website ...").
    expect(PAGE_SOURCE).toContain('<label class="check"><input type="checkbox" name="social_website"> Also show your website in this row</label>');
    expect(readFileSync(join(ROOT, 'site/public/assets/css/signature.css'), 'utf8')).not.toMatch(/made.?with/i);
  });

  it('the wording: W-A7, W-A7b and W-F11 changed, W-B98 new, each verbatim, and the old promises gone', () => {
    const text = pageText(PAGE_SOURCE);
    expect(PAGE_SOURCE).toContain(`<p class="hint">${RELEASE_LINE['W-A7']}</p>`);
    expect(PAGE_SOURCE).toContain(`<summary>Does the signature contain a link to you or a tracker?</summary><div><p>${RELEASE_LINE['W-F11']}</p></div>`);
    expect(text).not.toContain('The signature has no link to our website, no "made with" line');
    expect(text).not.toContain('No link to our website and no tracker.');
    // W-A7b, in the SHRINK panel: the step adds nothing of ours (the page as a whole now does, in BUILD).
    const shrinkPanel = PAGE_SOURCE.slice(PAGE_SOURCE.indexOf('<div id="sig-panel-shrink"'));
    expect(shrinkPanel).toContain(`<p class="hint">${RELEASE_LINE['W-A7b']}</p>`);
    expect(PAGE_SOURCE.split(RELEASE_LINE['W-A7b'])).toHaveLength(2);
    expect(text).not.toContain('This page adds no link to us');
    // W-A7 says where the box is: the last item of the Look group ("under Look", as W-I2 names the group).
    expect(RELEASE_LINE['W-A7']).toContain('untick the last box under Look');
    const look = PAGE_SOURCE.split('<fieldset class="pdf-group">').find((part) => /^\s*<legend>Look<\/legend>/.test(part))!;
    expect(look.slice(look.lastIndexOf('<label class="check">')).replace(/<\/label>[\s\S]*$/, '</label>')).toBe(BOX);
    expect(look.slice(look.indexOf(BOX) + BOX.length)).toMatch(/^\n<\/div>\n<\/fieldset>/);
    // The tile, the meta description and "Is it free?" say nothing of a line, a link or branding, before or after.
    expect(PAGE_SOURCE).toMatch(/^description: Make an HTML email signature for free, without an account\. See its size in characters and bytes, and shrink a signature you already use\. It runs in your browser: your name, numbers and links are not sent to us\.$/m);
    expect(PAGE_SOURCE).toContain('<summary>Is it free?</summary><div><p>Yes. No account, no payment, no limit on how often you use it.</p></div>');
  });

  it('ticked by default: the HTML and plain-text blocks, the preview, both copy buttons, "Copy as plain text" and the .htm file end with the line, and the meter counts it', async () => {
    const o = open();
    expect(o.form.elements.made_with!.checked).toBe(true);
    await o.set('name', 'Ada Lovelace');
    expect(lastFields(o).made_with).toBe('on');
    const want = expected({ name: 'Ada Lovelace' });
    expect(want.html.endsWith(`${LINE_ROWS}</table>`)).toBe(true);
    expect(want.html.split('linktocard.com')).toHaveLength(2);
    expect(want.text.endsWith(`\n\n${LINE_TEXT}`)).toBe(true);
    const now = shown(o);
    expect([now.html, now.text, now.measured.html, now.measured.text]).toEqual([want.html, want.text, want.html, want.text]);
    expect(now.headline).toBe(say('W-M2', { chars: chars(want.html.length), htmlBytes: meter.formatBytes(meter.utf8Bytes(want.html)) }));
    await o.flush();
    expect(o.fakes.look.previewDocument).toHaveBeenLastCalledWith(want.preview, 'light');
    expect(want.preview.endsWith(`${LINE_PREVIEW}</td></tr></table>`)).toBe(true);
    expect(want.preview).not.toContain('linktocard.com');
    const out = await handed(o);
    expect(out).toEqual({ rich: { html: want.html, text: want.text }, html: want.html, text: want.text, file: core.htmDocument(want.html) });
  });

  it('unticked: the line leaves the blocks, the preview, every copy and the file at once, and the meter drops by exactly its bytes; ticked again, it is back', async () => {
    const o = open();
    await o.set('name', 'Ada Lovelace');
    const on = expected({ name: 'Ada Lovelace' });
    const before = shown(o);
    await tick(o, 'made_with', false);
    expect(lastFields(o).made_with).toBe('off');
    const off = expected({ name: 'Ada Lovelace', made_with: 'off' });
    for (const output of [off.html, off.text, off.preview]) expect(output).not.toMatch(/made with|link to card|linktocard/i);
    // Unticked, the signature is the one of before the line, byte for byte: the line's two rows are all that go.
    expect(on.html.replace(LINE_ROWS, '')).toBe(off.html);
    expect(on.text).toBe(`${off.text}\n\n${LINE_TEXT}`);
    const now = shown(o);
    expect([now.html, now.text, now.measured.html, now.measured.text]).toEqual([off.html, off.text, off.html, off.text]);
    expect(now.headline).toBe(say('W-M2', { chars: chars(off.html.length), htmlBytes: meter.formatBytes(meter.utf8Bytes(off.html)) }));
    // The meter's numbers differ by exactly the line's bytes: 424 of HTML and 49 of plain text in this signature.
    const lineBytes = meter.utf8Bytes(LINE_ROWS);
    expect(lineBytes).toBe(424);
    const mOn = meter.measure({ html: before.measured.html, text: before.measured.text, dataUris: [], hiddenBytes: 0, images: [] }, SIGNATURE);
    const mOff = meter.measure({ html: now.measured.html, text: now.measured.text, dataUris: [], hiddenBytes: 0, images: [] }, SIGNATURE);
    expect([mOn.chars - mOff.chars, mOn.htmlBytes - mOff.htmlBytes, mOn.textBytes - mOff.textBytes]).toEqual([lineBytes, lineBytes, meter.utf8Bytes(`\n\n${LINE_TEXT}`)]);
    expect(meter.utf8Bytes(`\n\n${LINE_TEXT}`)).toBe(49);
    await o.flush();
    expect(o.fakes.look.previewDocument).toHaveBeenLastCalledWith(off.preview, 'light');
    expect(await handed(o)).toEqual({ rich: { html: off.html, text: off.text }, html: off.html, text: off.text, file: core.htmDocument(off.html) });
    await tick(o, 'made_with', true);
    expect(shown(o).html).toBe(on.html);
    expect(await handed(o)).toEqual({ rich: { html: on.html, text: on.text }, html: on.html, text: on.text, file: core.htmDocument(on.html) });
  });

  it('"Fill in an example" leaves the box as it is; "Clear the form" ticks it again (its default)', async () => {
    const o = open();
    await tick(o, 'made_with', false);
    await o.$('sig-example').click();
    expect(o.form.elements.made_with!.checked).toBe(false);
    expect(o.$('sig-source-code').textContent).toBe(expected({ ...core.EXAMPLE_FIELDS, made_with: 'off' }).html);
    await o.$('sig-clear').click();
    expect(o.form.elements.made_with!.checked).toBe(true);
    await o.set('name', 'Ada Lovelace');
    expect(o.$('sig-source-code').textContent).toBe(expected({ name: 'Ada Lovelace' }).html);
  });

  it('no saved form state: the page stores nothing, so every visit starts ticked; a form without the field keeps the line', () => {
    for (const name of ['signature.js', 'signature-core.js']) {
      expect(readFileSync(join(JS, name), 'utf8'), name).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie|pushState|replaceState|location\.(?:hash|search)/);
    }
    expect(core.normalizeFields({ name: 'Ada Lovelace' }, SIGNATURE).options.madeWith).toBe(true);
    expect(core.normalizeFields({ name: 'Ada Lovelace', made_with: 'on' }, SIGNATURE).options.madeWith).toBe(true);
    expect(core.normalizeFields({ name: 'Ada Lovelace', made_with: 'off' }, SIGNATURE).options.madeWith).toBe(false);
  });

  it('the tool has no other export of the whole signature: the copies, the plain text and the .htm file are all (no picture of the signature)', () => {
    const script = readFileSync(join(JS, 'signature.js'), 'utf8');
    // Every download the page offers: BUILD's small picture (the visitor's own picture) and .htm file, a picture of a pasted
    // signature in SHRINK and SHRINK's .htm file (the pasted signature, to which SHRINK adds no line).
    expect([...script.matchAll(/d\.clipboard\.download\(([^,]+),/g)].map((m) => m[1]!.trim())).toEqual(['result.bytes', 'file', 'bytes', 'file']);
    expect(script).not.toMatch(/toDataURL|toBlob|getContext\(/);
  });
});
