// The email signature tool's page (lane 3; build spec 7.5 and 8.5, reports/email-signature-tool/spec.md): the page
// file, the page script signature.js and its three helpers (clipboard, install guides, messages).
//
// The page is driven on FakePage (tests/node/helpers/fake-dom.ts, not edited) the way tests/node/ai-paid-flow.test.ts
// drives the AI pages: signature.js is imported first (it does nothing without a page), then the fake page's document
// and window are put in place and start(fakes) is called. What the fake cannot do (frames, canvas, files, the
// clipboard) goes through `deps`: the test passes fakes for the clipboard, the pictures (signature-images.js), the
// preview and look check (signature-look.js) and the SHRINK pipeline (signature-shrink.js), so it depends on none of
// lane 2b's modules. The core library (lane 1) is the real one.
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
let meter: Loose;
let messages: { MESSAGES: Record<string, string>; CODE_IDS: Record<string, Record<string, string>>; message(id: string, values?: Record<string, unknown>): string; part(id: string, index: number, values?: Record<string, unknown>): string };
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
  messages = await load('signature-messages.js');
  guides = await load('signature-guides.js');
  clipboard = await load('signature-clipboard.js');
  const site = renderSite({ env: { SITE_FEATURES: 'signature' }, now: NOW });
  builtPage = site.pages.find((entry) => entry.outPath === 'tools/email-signature-generator.html')?.html ?? '';
}, 120_000);

const say = (id: string, values?: Record<string, unknown>): string => messages.message(id, values);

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
  clipboard: { copyRich: ReturnType<typeof vi.fn>; copyPlain: ReturnType<typeof vi.fn>; download: ReturnType<typeof vi.fn> };
  images: { sniffImage: ReturnType<typeof vi.fn>; optimiseImage: ReturnType<typeof vi.fn>; bytesToDataUri: ReturnType<typeof vi.fn> };
  look: { previewDocument: ReturnType<typeof vi.fn>; mountPreview: ReturnType<typeof vi.fn>; frameContentSize: ReturnType<typeof vi.fn>; renderSnapshot: null };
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
  return { fake, fakes, frames, $, form, flush, set, choose, pickPicture };
}

afterEach(() => {
  delete (globalThis as Record<string, unknown>).document;
  delete (globalThis as Record<string, unknown>).window;
});

/** The default form values, as normalizeFields reads them. */
const FORM_DEFAULTS = { mail_app: 'any', template: 'side', font: 'arial', size: 'medium', accent: '#2563eb', text_colour: '#666666', muted_colour: '#767676', social_style: 'text', cta_style: 'link' };
const expected = (fields: Record<string, unknown>): { html: string; text: string; preview: string } => {
  const norm = core.normalizeFields({ ...FORM_DEFAULTS, ...fields }, SIGNATURE);
  return { html: core.buildSignature(norm.data, norm.options), text: core.buildPlainText(norm.data), preview: core.buildPreview(norm.data, norm.options, '') };
};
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
    // The sentences that report a measured example (or define a unit) keep their numbers: W-M27, W-M42, W-B33, W-D7, W-F3, W-F5.
    const MEASURED = [
      '1 KB is 1,024 bytes.', // W-M27
      '(38% and 51% larger in our two tests in Chrome)', // W-M42
      'A name in a box adds about 400 to 580 characters of HTML; a name as a word adds about 200.', // W-B33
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
    // W-L36 and W-M13 report measured figures; W-M41 the date it was read; W-B82 an example colour; W-B16 the "(0)" of a
    // phone number written with a trunk prefix; W-B26 and W-B27 the "to 1" of a contrast ratio (the thresholds are {min}).
    const ALLOWED = ['W-L36', 'W-M13', 'W-M41', 'W-B82', 'W-B16', 'W-B26', 'W-B27'];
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
    expect(thunderbird.notes[0]).toMatch(/^A picture that is linked from your website/);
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
    expect(o.$('sig-meter-headline').textContent).toBe(say('W-M2', { chars: meter.formatCount(want.html.length), htmlBytes: meter.formatBytes(meter.utf8Bytes(want.html)) }));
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
    expect(o.$('sig-meter-budget').textContent).toContain(say('W-M35', { px: '412', maxWidthPx: meter.formatCount(SIGNATURE.maxWidthPx) }));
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
    expect(o.$('sig-social-total').textContent).toMatch(/^1 links: about \d+ characters of HTML\.$/);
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
    const copied = say('W-A11', { chars: meter.formatCount(html.length) });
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
    expect(rows[0]![1]).toBe(say('W-M5', { chars: meter.formatCount(want.html.length), bytes: meter.formatBytes(meter.utf8Bytes(want.html)) }));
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
    expect(o.fakes.shrink.analyse).toHaveBeenCalledWith('<table><tr><td>Alex</td></tr></table>', { engine: ENGINE, limits: SIGNATURE, pictureMarker: core.PICTURE_MARKER, files: {} });
    expect(o.fakes.shrink.shrink).toHaveBeenCalledTimes(1);
    expect(o.fakes.shrink.shrink.mock.calls[0]![1]).toMatchObject({ steps: { 'editor-css': false, 'copy-residue': true, images: true }, scale: 2, fewColours: false, flatten: false });
    expect(o.fakes.shrink.shrink.mock.calls[0]![2]).toMatchObject({ engine: ENGINE, limits: SIGNATURE, renderSnapshot: null });
    expect(o.$('sig-shrink-report').hidden).toBe(false);
    expect(o.$('sig-shrink-notice').textContent).toBe(say('W-S9', { chars: '37', bytes: '37 bytes' }));
    const cleanup = o.$('sig-shrink-cleanup').textContent;
    expect(cleanup).toContain(say('W-S36', { text: 'secret words' }));
    expect(cleanup).toContain(say('W-S37', { text: 'Click me', scheme: 'javascript:' }));
    expect(cleanup).toContain(say('W-S33', { list: 'script' }));
    expect(cleanup).not.toContain(say('W-S30b'));
    expect(o.$('sig-shrink-weights-head').textContent).toBe(say('W-S10', { bytes: '1.3 KB' }));
    expect(factRows(o, 'sig-shrink-weights').map(([label]) => label)).toEqual([4, 6, 7, 8, 9, 10].map((n) => messages.part('W-S11', n - 1)));
    expect(o.$('sig-shrink-findings').textContent).toContain(say('W-L9', { list: 'script' }));
    expect(o.$('sig-shrink-steps').textContent).toContain(say('W-S58', { step: say('W-S73'), saved: '12' }));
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
    expect(o.$('sig-shrink-note').textContent).toBe(say('W-A3', { chars: String(CLEAN.length) }));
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
    expect(result).toContain(say('W-S62b', { after: meter.formatBytes(after.minPerEmail), hidden: '40.0 KB' }));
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
    expect(cleanup).toContain(say('W-S34', { n: '4' }));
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
    expect(gone.$('sig-shrink-cleanup').textContent).toContain(say('W-S34', { n: '1' }));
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

/* ================================================================== the clipboard */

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
