// The paid buttons of the cover tool (/tools/og-image-generator) and the QR tool (/tools/ai-qr-code-art), run in plain
// Node: the built pages' own markup in a small fake document (helpers/fake-dom.ts), the page scripts imported as
// modules with that document's globals, fetch stubbed. The owner's production test of 2026-12-04 found that (2) after
// "The cover is ready" the form still offered "Make the full cover (1 credit)", which makes and charges a new cover,
// and nothing said when the credit is taken; and (3) "Your cover" looked blank on an iPhone although the PNG is served.
//   - the words: beside the paid button, when the credit is used and that opening or downloading is free; once an
//     image is made, "Make another" and what that costs; never two paid buttons that do the same thing; every label
//     fits the form card on a 320 px phone
//   - one lock: two taps at once, or Enter while a request runs, send one request
//   - a paid request whose outcome is open (no answer, or one that does not say): the image of that request, found by
//     the request_ref it was sent with, is shown, never another one; else the visitor is sent to the dashboard, with no
//     claim that nothing was charged
//   - a reload, or Back to the page, while a paid request runs: the page looks for that request's image before it
//     offers the paid button again (the record in the history entry), so one more tap cannot take a second credit
//   - the frame: a line while the image loads, one more try after an error, a direct link when it does not load
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderSite } from '../../scripts/build-site';
import { AI } from '../../src/config';
import { type FakeElement, type FakeHistory, type FakeStorage, type FetchAnswer, type FetchCall, FakePage, settle } from './helpers/fake-dom';
import { PRODUCTION_BUILD_ENV } from './helpers/production-switches';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const JS = join(ROOT, 'site/public/assets/js');
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8');

interface Problem {
  title: string;
  message: string;
  action?: { text: string; href: string };
}
interface Frame {
  show(src: string, alt: string, width: number, height: number): void;
}
interface ToolsModule {
  imageFrame(image: FakeElement, line: FakeElement, options?: { announce?: (text: string) => void }): Frame;
  outcomeUnknown(answer: { ok: boolean; status: number; body: unknown }, made: (body: unknown) => boolean): boolean;
  newRequestRef(): string;
  IMAGE_RETRY_MS: number;
  IMAGE_STALL_MS: number;
  LOOKUP_WAITS_MS: number[];
  PAID_REQUEST_MAX_MS: number;
}
interface ToolScript {
  start(main: FakeElement): Promise<void>;
  chargeNote(count: number, made: boolean, other?: boolean): string;
  submitLabel(count: number, signedIn: boolean, made: boolean): string;
  foundNote(count: number): string;
  lostProblem(count: number): Problem;
  LOOKING: { label: string; note: string };
}
// Imported before any test puts a document in place, so neither script starts on its own (typeof document).
const tools = (await import(join(JS, 'ai-tools.js'))) as ToolsModule;
const coverScript = (await import(join(JS, 'ai-cover.js'))) as ToolScript & { coverMetaTags(url: string, width: number, height: number, alt: string): string };
const qrScript = (await import(join(JS, 'ai-qr.js'))) as ToolScript;

const NOW = new Date('2026-12-04T12:00:00Z');
// Production's build (no free previews), and the same build with them (what staging runs while it has Turnstile keys).
const paidOnly = renderSite({ env: { ...PRODUCTION_BUILD_ENV }, now: NOW });
const withPreviews = renderSite({ env: { ...PRODUCTION_BUILD_ENV, SITE_AI_FREE_PREVIEWS: 'on' }, now: NOW });

type Tool = 'cover' | 'qr';
const OUT: Record<Tool, string> = { cover: 'tools/og-image-generator.html', qr: 'tools/ai-qr-code-art.html' };
const PAGE_URL: Record<Tool, string> = { cover: 'https://linktocard.com/tools/og-image-generator', qr: 'https://linktocard.com/tools/ai-qr-code-art' };
const POST: Record<Tool, string> = { cover: '/api/ai/covers', qr: '/api/ai/qr' };
const STATE_KEY: Record<Tool, string> = { cover: 'ltc-ai-cover', qr: 'ltc-ai-qr' };
const ASSETS = '/api/ai/assets?limit=20';
const APP = 'https://linktocard.com';
const TITLE = 'Shipping a zero-downtime Postgres migration';

/** Made-up ids (64 hex, as the server's): no real image. */
const hexId = (char: string): string => char.repeat(64);
const at = (offsetMs: number): string => new Date(NOW.getTime() + offsetMs).toISOString();

function asset(id: string, kind: 'cover' | 'qr' | 'qr_svg', createdAt: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  const svg = kind === 'qr_svg';
  return {
    id,
    kind,
    url: `${APP}/i/ai/${id}.${svg ? 'svg' : 'png'}`,
    mime: svg ? 'image/svg+xml' : 'image/png',
    width: kind === 'cover' ? 1200 : svg ? 41 : 2048,
    height: kind === 'cover' ? 630 : svg ? 41 : 2048,
    bytes: 365_000,
    parent_id: hexId('9'),
    tool: kind === 'cover' ? 'cover' : 'qr',
    request_ref: null,
    credits_used: svg ? 0 : 1,
    charged_to: svg ? null : 'topup',
    created_at: createdAt,
    expires_at: null,
    ...extra,
  };
}

function aiConfig(freePreviews: boolean, credits: number): Record<string, unknown> {
  return {
    enabled: true,
    turnstile_site_key: null,
    free_previews: freePreviews,
    sizes: [{ id: 'cover', width: 1200, height: 630 }],
    credits_per_image: credits,
    free_plan_allowance: false,
    qr: { max_url_chars: AI.qr.maxUrlChars, preview_side: AI.qrPreviewSide, paid_side: AI.qrPaidSide },
    uploads: { types: ['image/png', 'image/jpeg'], logo: { max_bytes: 200_000, max_side: 1024 }, reference: null },
  };
}

const ME = { user: { plan: 'free' }, usage: { remaining: 100, topup_remaining: 5 } };
const USAGE_AFTER = { remaining: 100, topup_remaining: 4 };

interface Opened {
  tool: Tool;
  page: FakePage;
  $: (id: string) => FakeElement;
  posts: () => FetchCall[];
  lookups: () => FetchCall[];
  /** The request_ref the nth paid POST was sent with. */
  refOf: (n?: number) => string;
}

interface OpenOptions {
  freePreviews?: boolean;
  signedIn?: boolean;
  credits?: number;
  /** The query of the page's address (?resume=1). */
  search?: string;
  /** The history entry and sessionStorage of the page before a reload or Back (reopen). */
  from?: { history: FakeHistory; sessionStorage: FakeStorage };
  /** What the tab's sessionStorage holds before the page opens. */
  storage?: Record<string, unknown>;
  /** The form is left as the browser restored it (a reload): not filled in. */
  blank?: boolean;
  /** Answers set before the script starts (a reloaded page looks up at once). */
  answers?: Array<[string, FetchAnswer | ((call: FetchCall) => FetchAnswer | Promise<FetchAnswer>)]>;
}

async function open(tool: Tool, { freePreviews = false, signedIn = true, credits = 1, search = '', from, storage, blank = false, answers = [] }: OpenOptions = {}): Promise<Opened> {
  const html = (freePreviews ? withPreviews : paidOnly).pages.find((entry) => entry.outPath === OUT[tool])?.html;
  if (!html) throw new Error(`${OUT[tool]} is not built`);
  const page = new FakePage(html, `${PAGE_URL[tool]}${search}`, from);
  for (const [key, value] of Object.entries(storage ?? {})) page.sessionStorage.setItem(key, JSON.stringify(value));
  page.answers.set('/api/config', { status: 200, body: { ai: aiConfig(freePreviews, credits) } });
  page.answers.set('/api/me', signedIn ? { status: 200, body: ME } : { status: 401, body: { error: { code: 'unauthorized', message: 'Sign in.' } } });
  // No Date header: the lookups compare request_ref only, so they do not depend on one (wrangler dev sends none).
  page.answers.set(ASSETS, { status: 200, body: { assets: [] } });
  for (const [path, answer] of answers) page.answers.set(path, answer);
  Object.assign(globalThis, { document: page.document, location: page.location, fetch: page.fetch, window: page.window, history: page.history, sessionStorage: page.sessionStorage });
  const main = page.document.querySelector(`main[data-ai-tool="${tool}"]`);
  if (!main) throw new Error('no tool main');
  await (tool === 'cover' ? coverScript : qrScript).start(main);
  const $ = (id: string): FakeElement => {
    const found = page.document.getElementById(id);
    if (!found) throw new Error(`no #${id}`);
    return found;
  };
  const form = $('ai-form');
  if (!blank) {
    if (tool === 'cover') form.elements.title.value = TITLE;
    else form.elements.url.value = 'https://example.com/menu';
  }
  const posts = (): FetchCall[] => page.fetchCalls.filter((call) => call.url === POST[tool]);
  return {
    tool,
    page,
    $,
    posts,
    lookups: () => page.fetchCalls.filter((call) => call.url === ASSETS),
    refOf: (n = 0) => String((JSON.parse(String(posts()[n]?.init?.body)) as { request_ref?: unknown }).request_ref),
  };
}

/** The same page opened again from its history entry: a reload, or Back to it. The answers of the old page are gone. */
const reopen = (before: Opened, options: Omit<OpenOptions, 'from'> = {}): Promise<Opened> =>
  open(before.tool, { blank: true, search: before.page.location.search, ...options, from: { history: before.page.history, sessionStorage: before.page.sessionStorage } });

const later = <T>(): { promise: Promise<T>; resolve: (value: T) => void } => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
};

const COVER_ID = hexId('c');
const coverAnswer = (id = COVER_ID): FetchAnswer => ({
  status: 200,
  body: { id, url: `${APP}/i/ai/${id}.png`, width: 1200, height: 630, size: 'cover', background_id: hexId('9'), credits_used: 1, meta_tags: `<meta property="og:image" content="${APP}/i/ai/${id}.png">`, created_at: at(500), usage: USAGE_AFTER },
});
const QR_ID = hexId('d');
const qrAnswer = (): FetchAnswer => ({
  status: 200,
  body: { id: QR_ID, png_url: `${APP}/i/ai/${QR_ID}.png`, svg_url: `${APP}/i/ai/${hexId('e')}.svg`, width: 2048, height: 2048, verified: true, attempt: 1, encoded_url: 'https://example.com/menu', credits_used: 1, usage: USAGE_AFTER },
});
const coverPreview = (backgroundId = hexId('9')): FetchAnswer => ({
  status: 200,
  body: { preview_id: hexId('1'), image_url: `${APP}/i/ai/${hexId('1')}.png`, width: 600, height: 315, expires_at: at(86_400_000), background_id: backgroundId },
});
/** A preview as the cover page keeps it across the sign-in (tabMemory STATE_KEY). */
const savedCoverPreview = () => ({
  preview: { preview_id: hexId('1'), image_url: `${APP}/i/ai/${hexId('1')}.png`, width: 600, height: 315, expires_at: new Date(Date.now() + 86_400_000).toISOString(), background_id: hexId('7'), values: { title: TITLE, style: 'editorial', layout: 'left', palette: [] } },
});

/**
 * A tap, then whatever it started that needs no timer. Not awaited to its end: a request whose outcome is open waits on
 * timers (LOOKUP_WAITS_MS), which the test moves on with passLookups.
 */
async function tap(control: FakeElement): Promise<void> {
  void control.click();
  await settle();
  await settle();
}
const tapSubmit = (opened: Opened): Promise<void> => tap(opened.$('ai-submit'));

/**
 * Lets the lookups after a lost answer (or on a reloaded page) run: each wait of LOOKUP_WAITS_MS, then whatever they
 * started, until the lock is released (the form's button is enabled again), so no later timer (the frame's) runs.
 */
async function passLookups(opened: Opened): Promise<void> {
  await settle();
  await settle();
  for (const wait of tools.LOOKUP_WAITS_MS) {
    if (!opened.$('ai-submit').disabled) return;
    vi.advanceTimersByTime(wait);
    await settle();
    await settle();
    await settle();
  }
}

const visibleText = (node: FakeElement): string => (node.hidden ? '' : node.textContent);
const record = (opened: Opened): unknown => (opened.page.history.state as Record<string, unknown> | null)?.ltcPaidRequest ?? null;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});
afterEach(() => {
  vi.useRealTimers();
  for (const name of ['document', 'location', 'fetch', 'window', 'history', 'sessionStorage']) Reflect.deleteProperty(globalThis, name);
});

describe('the words beside the paid button (finding 2)', () => {
  it('the sentences, with the count from config and singular or plural right', () => {
    expect(coverScript.chargeNote(1, false)).toBe('1 credit is used once the full cover is made. Opening or downloading it is free.');
    expect(coverScript.chargeNote(1, true)).toBe('Your cover is made and 1 credit was used. Opening or downloading it is free. Each new cover uses 1 more credit.');
    expect(coverScript.chargeNote(1, true, true)).toBe('Your cover is made and 1 credit was used. Opening or downloading it is free. A new background makes a new cover and uses 1 more credit.');
    expect(coverScript.chargeNote(2, false)).toBe('2 credits are used once the full cover is made. Opening or downloading it is free.');
    expect(coverScript.chargeNote(2, true)).toBe('Your cover is made and 2 credits were used. Opening or downloading it is free. Each new cover uses 2 more credits.');
    expect(qrScript.chargeNote(1, false)).toBe('1 credit is used once the PNG and SVG are made, for both together. Downloading them is free.');
    expect(qrScript.chargeNote(1, true)).toBe('Your QR code is made and 1 credit was used, for the PNG and SVG together. Downloading them is free. Each new QR code uses 1 more credit.');
    expect(qrScript.chargeNote(1, true, true)).toBe('Your QR code is made and 1 credit was used, for the PNG and SVG together. Downloading them is free. Previews stay free; each new PNG and SVG uses 1 more credit.');
    expect(qrScript.chargeNote(2, true)).toBe('Your QR code is made and 2 credits were used, for the PNG and SVG together. Downloading them is free. Each new QR code uses 2 more credits.');
    expect(coverScript.LOOKING).toEqual({ label: 'Looking for it…', note: 'Looking in your account for a cover from your last request.' });
    expect(qrScript.LOOKING).toEqual({ label: 'Looking for it…', note: 'Looking in your account for a QR code from your last request.' });
    expect(AI.creditsPerImage).toBe(1);
  });

  it('every label of the paid form fits the form card on a 320 px phone (W320)', () => {
    // Measured in Chromium at 320 px with the self-hosted Inter (rollout/aifix/fix3/w320.cjs): the form card's content
    // box is 236 px; a .btn does not wrap, and a wider one stretches the fields past the card (the page scrolled 14 px
    // sideways with "Make the PNG and SVG (1 credit)", 292 px). Widths: "Make the cover (1 credit)" 231, "Make another
    // (1 credit)" 218, "Make the code (1 credit)" 226, "Sign in to make the cover" 235, "Sign in to make the code" 230;
    // with the busy spinner (24 px): "Making the cover…" 213, "Making the code…" 209, "Looking for it…" 182,
    // "Making the preview…" 230. The character counts below hold each to those words: a longer label is measured again.
    const labels = {
      cover: [coverScript.submitLabel(1, true, false), coverScript.submitLabel(1, true, true), coverScript.submitLabel(1, false, false)],
      qr: [qrScript.submitLabel(1, true, false), qrScript.submitLabel(1, true, true), qrScript.submitLabel(1, false, false)],
    };
    expect(labels).toEqual({
      cover: ['Make the cover (1 credit)', 'Make another (1 credit)', 'Sign in to make the cover'],
      qr: ['Make the code (1 credit)', 'Make another (1 credit)', 'Sign in to make the code'],
    });
    for (const label of [...labels.cover, ...labels.qr]) expect(label.length, label).toBeLessThanOrEqual(25);
    for (const file of ['ai-cover.js', 'ai-qr.js']) {
      const source = read(`site/public/assets/js/${file}`);
      const busy = [...source.matchAll(/lock\.take\((?:control|submit), '([^']+)'\)/g)].map((match) => match[1]!);
      expect(busy.length, file).toBeGreaterThanOrEqual(2);
      for (const label of [...busy, coverScript.LOOKING.label]) expect(label.length, `${file}: ${label}`).toBeLessThanOrEqual(19);
      expect(source, file).not.toContain('Drawing a new background');
    }
  });

  it('what the words rest on: the credit is taken after the image is stored, the SVG has no charge of its own, and /i/ai/ never charges', () => {
    const service = read('src/ai/service.ts');
    for (const [name, end] of [['async function paidCover(', '/* Tool 2'], ['async function paidQr(', '/* Uploads']] as const) {
      const body = service.slice(service.indexOf(name), service.indexOf(end, service.indexOf(name)));
      const stored = body.lastIndexOf('await storeAsset(');
      const charged = body.indexOf('await chargeAiImage(');
      expect(stored, name).toBeGreaterThan(0);
      expect(charged, name).toBeGreaterThan(stored);
      // After the charge only the answer is built: nothing awaited but the hold's release, which never throws.
      expect(body.slice(charged).match(/await /g), name).toHaveLength(2);
    }
    expect(service).toContain("await chargeAiImage(env, background, user, png, 'ai-qr', now, { extra: [svg], hold: hold.bucket });");
    const images = read('src/routes/images.ts');
    const route = images.slice(images.indexOf("imagesRouter.get('/ai/:file'"), images.indexOf("imagesRouter.get('/:userId/:file'"));
    expect(route).not.toMatch(/charge|quota|usage/i);
  });

  it('cover, production build, signed in: "Make the cover (1 credit)" and the note; after the cover, "Make another (1 credit)", and no second paid button', async () => {
    const opened = await open('cover');
    const { $ } = opened;
    const submit = $('ai-submit');
    const note = $('ai-charge-note');
    expect(submit.textContent).toBe('Make the cover (1 credit)');
    expect(visibleText(note)).toBe(coverScript.chargeNote(1, false));
    expect(submit.getAttribute('aria-describedby')).toBe('ai-charge-note');
    // The note stands right after the button's row, inside the form.
    expect(note.parentElement?.id).toBe('ai-form');

    opened.page.answers.set(POST.cover, coverAnswer());
    await tapSubmit(opened);
    expect(opened.posts()).toHaveLength(1);
    expect($('ai-status').textContent).toBe('The cover is ready.');
    expect($('ai-result-title').textContent).toBe('Your cover');
    expect(submit.textContent).toBe('Make another (1 credit)');
    expect(visibleText(note)).toBe(coverScript.chargeNote(1, true));
    // "New background" would make the same request as the form's button: it is not shown.
    expect($('ai-regenerate').hidden).toBe(true);
    expect($('ai-final-note').hidden).toBe(true);
    expect(submit.disabled).toBe(false);
    // An answer that says what happened: no record is left for a reload to look up.
    expect(record(opened)).toBeNull();
  });

  it('cover with 2 credits an image: the button and the note in the plural', async () => {
    const opened = await open('cover', { credits: 2 });
    expect(opened.$('ai-submit').textContent).toBe('Make the cover (2 credits)');
    expect(visibleText(opened.$('ai-charge-note'))).toBe('2 credits are used once the full cover is made. Opening or downloading it is free.');
    opened.page.answers.set(POST.cover, coverAnswer());
    await tapSubmit(opened);
    expect(opened.$('ai-submit').textContent).toBe('Make another (2 credits)');
  });

  it('cover signed out: the button leads to the sign-in, with no note', async () => {
    const opened = await open('cover', { signedIn: false });
    expect(opened.$('ai-submit').textContent).toBe('Sign in to make the cover');
    expect(opened.$('ai-charge-note').hidden).toBe(true);
    expect(opened.$('ai-submit').hasAttribute('aria-describedby')).toBe(false);
  });

  it('QR, production build: "Make the code (1 credit)" and the note; after the code, "Make another (1 credit)"', async () => {
    const opened = await open('qr');
    const submit = opened.$('ai-submit');
    expect(submit.textContent).toBe('Make the code (1 credit)');
    expect(visibleText(opened.$('ai-charge-note'))).toBe(qrScript.chargeNote(1, false));
    opened.page.answers.set(POST.qr, qrAnswer());
    await tapSubmit(opened);
    expect(opened.posts()).toHaveLength(1);
    expect(opened.$('ai-status').textContent).toBe('The QR code is ready.');
    expect(submit.textContent).toBe('Make another (1 credit)');
    expect(visibleText(opened.$('ai-charge-note'))).toBe(qrScript.chargeNote(1, true));
    expect(opened.$('ai-png').getAttribute('href')).toBe(`${APP}/i/ai/${QR_ID}.png`);
    expect(opened.$('ai-svg').hidden).toBe(false);
    expect(opened.$('ai-final-note').hidden).toBe(true);
    expect(record(opened)).toBeNull();
    const signedOut = await open('qr', { signedIn: false });
    expect(signedOut.$('ai-submit').textContent).toBe('Sign in to make the code');
  });

  it('with free previews: the preview button keeps its words, and the facts stand beside the paid buttons of the result', async () => {
    const opened = await open('cover', { freePreviews: true });
    const { $, page } = opened;
    expect($('ai-submit').textContent).toBe('Make a free preview');
    expect($('ai-charge-note').hidden).toBe(true);
    page.answers.set('/api/tools/ai/cover-preview', coverPreview());
    await tapSubmit(opened);
    expect($('ai-result-title').textContent).toBe('Preview');
    expect($('ai-credits').textContent).toBe(`${coverScript.chargeNote(1, false)} You have 5 credits for AI images. On the Free plan, top-up images pay for them; the monthly images do not.`);
    expect($('ai-buy').textContent).toBe('Get the full cover (1 credit)');
    page.answers.set(POST.cover, coverAnswer());
    await tap($('ai-buy'));
    expect(opened.posts()).toHaveLength(1);
    expect(JSON.parse(String(opened.posts()[0]?.init?.body)).background_id).toBe(hexId('9'));
    expect($('ai-regenerate').hidden).toBe(false);
    expect($('ai-regenerate').textContent).toBe('New background (1 credit)');
    expect(visibleText($('ai-final-note'))).toBe(coverScript.chargeNote(1, true, true));
    expect($('ai-submit').textContent).toBe('Make a free preview');
    expect($('ai-charge-note').hidden).toBe(true);
  });

  it('QR with free previews: the facts beside "Get the PNG and SVG", and after the code beside its downloads, saying previews stay free', async () => {
    const opened = await open('qr', { freePreviews: true });
    const { $, page } = opened;
    page.answers.set('/api/tools/ai/qr-preview', {
      status: 200,
      body: { preview_id: hexId('2'), image_url: `${APP}/i/ai/${hexId('2')}.png`, width: 600, height: 600, verified: true, attempt: 1, encoded_url: 'https://example.com/menu', expires_at: at(86_400_000), background_id: hexId('9') },
    });
    await tapSubmit(opened);
    expect($('ai-credits').textContent.startsWith(`${qrScript.chargeNote(1, false)} You have 5 credits for AI images.`)).toBe(true);
    page.answers.set(POST.qr, qrAnswer());
    await tap($('ai-buy'));
    expect(visibleText($('ai-final-note'))).toBe(qrScript.chargeNote(1, true, true));
    expect($('ai-submit').textContent).toBe('Make a free preview');
  });

  it('with free previews and no Turnstile site key (a local server): the empty box of the check stays hidden', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const opened = await open(tool, { freePreviews: true });
      expect(opened.$('ai-verify').hidden, tool).toBe(true);
      expect(opened.$('ai-submit').textContent, tool).toBe('Make a free preview');
    }
  });
});

describe('one lock for every make, preview and paid control (finding 2)', () => {
  it('cover: two taps at once, then Enter while the request runs, send one paid request', async () => {
    const opened = await open('cover');
    const { $, page } = opened;
    const answer = later<FetchAnswer>();
    page.answers.set(POST.cover, () => answer.promise);
    const form = $('ai-form');
    // Two taps in the same moment: both submit events come before the first request has gone out.
    void form.fire('submit');
    void form.fire('submit');
    await settle();
    expect(opened.posts()).toHaveLength(1);
    expect($('ai-submit').disabled).toBe(true);
    expect($('ai-submit').textContent).toBe('Making the cover…');
    // Enter in the title while it runs: the browser may send the form's submit event; it does nothing.
    const calls = page.fetchCalls.length;
    await form.fire('submit');
    await settle();
    expect(page.fetchCalls).toHaveLength(calls);
    expect($('ai-error').hidden).toBe(true);
    answer.resolve(coverAnswer());
    await settle();
    expect(opened.posts()).toHaveLength(1);
    expect($('ai-submit').disabled).toBe(false);
    expect($('ai-submit').textContent).toBe('Make another (1 credit)');
    // The next tap is a new cover, on purpose: one more request, with a reference of its own.
    page.answers.set(POST.cover, coverAnswer(hexId('f')));
    await tapSubmit(opened);
    expect(opened.posts()).toHaveLength(2);
    expect(opened.refOf(1)).not.toBe(opened.refOf(0));
  });

  it('cover with free previews: while "New background" runs, no other control and no Enter starts anything', async () => {
    const opened = await open('cover', { freePreviews: true });
    const { $, page } = opened;
    page.answers.set('/api/tools/ai/cover-preview', coverPreview());
    await tapSubmit(opened);
    page.answers.set(POST.cover, coverAnswer());
    await tap($('ai-buy'));
    const answer = later<FetchAnswer>();
    page.answers.set(POST.cover, () => answer.promise);
    void $('ai-regenerate').click();
    void $('ai-regenerate').click();
    void $('ai-submit').click();
    void $('ai-form').fire('submit');
    await settle();
    expect(opened.posts()).toHaveLength(2);
    expect($('ai-regenerate').textContent).toBe('Making the cover…');
    expect(page.fetchCalls.filter((call) => call.url === '/api/tools/ai/cover-preview')).toHaveLength(1);
    for (const id of ['ai-submit', 'ai-buy', 'ai-regenerate']) expect($(id).disabled, id).toBe(true);
    answer.resolve(coverAnswer(hexId('f')));
    await settle();
    for (const id of ['ai-submit', 'ai-buy', 'ai-regenerate']) expect($(id).disabled, id).toBe(false);
  });

  it('QR: two taps at once, then Enter while the request runs, send one paid request', async () => {
    const opened = await open('qr');
    const { $, page } = opened;
    const answer = later<FetchAnswer>();
    page.answers.set(POST.qr, () => answer.promise);
    void $('ai-form').fire('submit');
    void $('ai-form').fire('submit');
    await settle();
    expect(opened.posts()).toHaveLength(1);
    expect($('ai-submit').textContent).toBe('Making the code…');
    const calls = page.fetchCalls.length;
    await $('ai-form').fire('submit');
    await settle();
    expect(page.fetchCalls).toHaveLength(calls);
    answer.resolve(qrAnswer());
    await settle();
    expect(opened.posts()).toHaveLength(1);
    expect($('ai-submit').disabled).toBe(false);
  });

  it('is taken before any await and released in a finally, in both scripts', () => {
    for (const file of ['ai-cover.js', 'ai-qr.js']) {
      const source = read(`site/public/assets/js/${file}`);
      expect(source, file).toContain("form.addEventListener('submit', async () => {\n    // While a request runs, Enter in a text field (or any other way of sending the form) does nothing.\n    if (lock.held) return;");
      // The preview, the paid request and the lookup on a reloaded page.
      expect(source.match(/finally \{\n\s+lock\.release\(\);\n\s+labelSubmit\(\);\n\s+\}/g)?.length, file).toBe(3);
      expect(source, file).not.toMatch(/setBusy\((control|submit|buy|regenerate), true/);
    }
  });

  it('bulk covers: one paid start control, disabled at once by its own tap (no other control starts a batch), so ai-bulk.js is unchanged', () => {
    const bulk = read('site/public/assets/js/ai-bulk.js');
    expect(bulk.match(/request\(API\.batches, \{ method: 'POST'/g)).toHaveLength(1);
    const handler = bulk.slice(bulk.indexOf("form.addEventListener('submit', async () => {"), bulk.indexOf('setBusy(submit, true'));
    expect(handler).not.toContain('await');
  });
});

describe('a paid request whose outcome is open (finding 2: never a second charge for the same image)', () => {
  it('outcomeUnknown: only no answer, an answer that is not ours, internal_error or an unreadable 2xx leave it open', () => {
    const made = (body: unknown): boolean => typeof (body as { url?: unknown } | null)?.url === 'string';
    expect(tools.outcomeUnknown({ ok: false, status: 0, body: null }, made)).toBe(true);
    for (const status of [502, 503, 504, 520, 524]) expect(tools.outcomeUnknown({ ok: false, status, body: null }, made), String(status)).toBe(true);
    expect(tools.outcomeUnknown({ ok: false, status: 500, body: { error: { code: 'internal_error', message: 'Unexpected error.' } } }, made)).toBe(true);
    expect(tools.outcomeUnknown({ ok: true, status: 200, body: null }, made)).toBe(true);
    expect(tools.outcomeUnknown({ ok: true, status: 200, body: { url: 'u' } }, made)).toBe(false);
    for (const code of ['ai_timeout', 'ai_unavailable', 'ai_busy', 'content_flagged', 'unclean_output', 'render_failed', 'ai_credits_required', 'quota_exceeded', 'rate_limited', 'invalid_request', 'not_found', 'not_configured']) {
      expect(tools.outcomeUnknown({ ok: false, status: 503, body: { error: { code } } }, made), code).toBe(false);
    }
    // A 4xx that is not ours (a firewall page) came before the Worker: nothing was made.
    expect(tools.outcomeUnknown({ ok: false, status: 403, body: null }, made)).toBe(false);
  });

  it('the server side of it: only a database error out of the charge batch can follow a taken credit, and it answers internal_error', () => {
    const quota = read('src/lib/quota.ts');
    expect(quota).toContain('If D1 fails after the ledger row is claimed the error propagates');
    expect(read('src/index.ts')).toContain("return errorResponse(new ApiError('internal_error', 'Unexpected error. Try again; if it keeps happening, contact support.'), c.env.APP_URL);");
    // The cover's mark is in the take batch: served and listed as soon as the answer could go out.
    expect(read('src/ai/service.ts')).toContain('// Marked paid with the take, never after it: an image is served and listed only once it is paid.');
    // The page's reference of its request is kept with the image and listed (tests/ai-assets-listing.test.ts runs it).
    expect(read('src/routes/ai.ts')).toContain("request_ref: typeof meta.request_ref === 'string' ? meta.request_ref : null,");
    // The lookups need no Date header of the server: nothing reads one.
    expect(read('site/public/assets/js/ai-tools.js')).not.toMatch(/get\('date'\)/i);
    expect(tools.PAID_REQUEST_MAX_MS).toBe(AI.modelCreditHoldMs);
  });

  it('every paid POST carries a new reference of 32 hex characters, and the page records it before the POST in its history entry, not in storage', async () => {
    const opened = await open('cover');
    const answer = later<FetchAnswer>();
    opened.page.answers.set(POST.cover, () => answer.promise);
    await tapSubmit(opened);
    const ref = opened.refOf();
    expect(ref).toMatch(/^[0-9a-f]{32}$/);
    expect(tools.newRequestRef()).toMatch(/^[0-9a-f]{32}$/);
    expect(tools.newRequestRef()).not.toBe(tools.newRequestRef());
    expect(record(opened)).toEqual({ tool: 'cover', ref, at: expect.any(Number), title: TITLE });
    // No web storage holds it: the tab's sessionStorage has nothing (no preview was made here).
    expect([...opened.page.sessionStorage.items.keys()]).toEqual([]);
    answer.resolve(coverAnswer());
    await settle();
    expect(record(opened)).toBeNull();
    for (const file of ['ai-tools.js', 'ai-cover.js', 'ai-qr.js']) {
      const source = read(`site/public/assets/js/${file}`);
      expect(source, file).not.toMatch(/localStorage|document\.cookie/);
      // sessionStorage only through tabMemory, as before (and the comments that name it).
      expect(source.replace(/^\s*\/\/.*$/gm, '').replace(/^\s*\*.*$/gm, '').match(/sessionStorage\./g)?.length ?? 0, file).toBe(file === 'ai-tools.js' ? 3 : 0);
    }
  });

  it('cover, no answer at all: the cover of this request (its request_ref) is found in the account and shown, charged once; one POST', async () => {
    const opened = await open('cover');
    const { $, page } = opened;
    const old = asset(hexId('a'), 'cover', at(-3_600_000));
    let look = 0;
    page.answers.set(ASSETS, () => ({ status: 200, body: { assets: look++ < 1 ? [old] : [asset(hexId('b'), 'cover', at(1_250), { request_ref: opened.refOf() }), old] } }));
    page.answers.set(POST.cover, new TypeError('Load failed'));
    await tapSubmit(opened);
    // While it looks: the tapped button and the note say so; the hidden status line too.
    expect($('ai-submit').disabled).toBe(true);
    expect($('ai-submit').textContent).toBe(coverScript.LOOKING.label);
    expect(visibleText($('ai-charge-note'))).toBe(coverScript.LOOKING.note);
    expect($('ai-status').textContent).toBe('Checking whether the cover was made.');
    await passLookups(opened);
    expect(opened.posts()).toHaveLength(1);
    // Two looks (the second finds it), and no read before the request.
    expect(opened.lookups()).toHaveLength(2);
    const made = `${APP}/i/ai/${hexId('b')}.png`;
    expect($('ai-error').hidden).toBe(true);
    expect($('ai-result').hidden).toBe(false);
    expect($('ai-result-title').textContent).toBe('Your cover');
    expect(($('ai-image') as unknown as { src: string }).src).toBe(made);
    expect($('ai-expires').textContent).toBe(`${coverScript.foundNote(1)} 1200 × 630 PNG. It is kept until you delete it in the dashboard. On the Free plan it carries the corner mark.`);
    expect(coverScript.foundNote(1)).toBe('Your request ended without a clear answer, so we looked in your account: this cover was made and charged once (1 credit).');
    expect($('ai-open').getAttribute('href')).toBe(made);
    expect($('ai-meta-code').textContent).toBe(coverScript.coverMetaTags(made, 1200, 630, TITLE));
    expect($('ai-submit').textContent).toBe('Make another (1 credit)');
    expect(visibleText($('ai-charge-note'))).toBe(coverScript.chargeNote(1, true));
    expect($('ai-submit').disabled).toBe(false);
    expect(record(opened)).toBeNull();
  });

  it('cover: a POST the browser stops (AbortError) is looked up like a lost one, never answered "Try again"', async () => {
    const opened = await open('cover');
    opened.page.answers.set(ASSETS, () => ({ status: 200, body: { assets: [asset(hexId('b'), 'cover', at(1_000), { request_ref: opened.refOf() })] } }));
    opened.page.answers.set(POST.cover, new DOMException('The operation was aborted.', 'AbortError'));
    await tapSubmit(opened);
    await passLookups(opened);
    expect(opened.$('ai-error').hidden).toBe(true);
    expect(opened.$('ai-result-title').textContent).toBe('Your cover');
    expect(opened.$('ai-expires').textContent.startsWith(coverScript.foundNote(1))).toBe(true);
    expect(opened.lookups()).toHaveLength(1);
  });

  it('the meta tags of a found cover are the server\'s, character for character', () => {
    const url = `${APP}/i/ai/${hexId('b')}.png`;
    expect(coverScript.coverMetaTags(url, 1200, 630, 'Tom & "Jerry" <3')).toBe(
      [
        `<meta property="og:image" content="${url}">`,
        '<meta property="og:image:width" content="1200">',
        '<meta property="og:image:height" content="630">',
        '<meta property="og:image:alt" content="Tom &amp; &quot;Jerry&quot; &lt;3">',
        '<meta name="twitter:card" content="summary_large_image">',
        `<meta name="twitter:image" content="${url}">`,
      ].join('\n'),
    );
    const service = read('src/ai/service.ts');
    expect(service).toContain("return text.replace(/&/g, '&amp;').replace(/\"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');");
    for (const line of ['`<meta property="og:image" content="${image}">`', '`<meta property="og:image:alt" content="${escapeAttribute(alt)}">`', "'<meta name=\"twitter:card\" content=\"summary_large_image\">'", '`<meta name="twitter:image" content="${image}">`']) expect(service).toContain(line);
  });

  it('cover, a 502 that is not ours and nothing found: the visitor is sent to Recent AI images, with no claim that nothing was charged', async () => {
    const opened = await open('cover');
    const { $, page } = opened;
    page.answers.set(ASSETS, { status: 200, body: { assets: [asset(hexId('a'), 'cover', at(-3_600_000))] } });
    page.answers.set(POST.cover, { status: 502, badJson: true });
    await tapSubmit(opened);
    await passLookups(opened);
    expect(opened.posts()).toHaveLength(1);
    expect(opened.lookups()).toHaveLength(tools.LOOKUP_WAITS_MS.length);
    const error = $('ai-error');
    expect(error.hidden).toBe(false);
    const problem = coverScript.lostProblem(1);
    expect(problem).toEqual({
      title: 'We could not tell whether your cover was made.',
      message: 'If it was, 1 credit was used and it is listed under Recent AI images in your dashboard, which can take a few minutes. Look there before you try again.',
      action: { text: 'Open Recent AI images', href: '/dashboard#ai' },
    });
    expect(error.textContent).toBe(`${problem.title} ${problem.message} ${problem.action?.text}`);
    expect(error.querySelector('a')?.getAttribute('href')).toBe('/dashboard#ai');
    expect(error.textContent).not.toMatch(/nothing was charged|try again in|wait a minute/i);
    expect($('ai-status').textContent).toBe(problem.title);
    expect($('ai-result').hidden).toBe(true);
    // Not made as far as the page knows: the button still makes the first cover, and the note is the charge note again.
    expect($('ai-submit').textContent).toBe('Make the cover (1 credit)');
    expect(visibleText($('ai-charge-note'))).toBe(coverScript.chargeNote(1, false));
    // The request may still be running: its record stays, so a reload looks again.
    expect(record(opened)).toMatchObject({ tool: 'cover', ref: opened.refOf() });
  });

  it('cover: another paid cover in the window is never shown as this one (a bulk cover, a signed cover URL\'s, one from the API or another tab)', async () => {
    const opened = await open('cover');
    // Exactly one of each, made after the tap and paid: the old lookup took any one such cover for this request's.
    const others = [
      asset(hexId('a'), 'cover', at(1_000)),
      asset(hexId('b'), 'cover', at(2_000), { request_ref: 'f'.repeat(32) }),
      asset(hexId('c'), 'qr', at(2_000), { request_ref: null }),
    ];
    for (const one of others) {
      opened.page.answers.set(ASSETS, { status: 200, body: { assets: [one] } });
      opened.page.answers.set(POST.cover, { status: 500, body: { error: { code: 'internal_error', message: 'Unexpected error. Try again; if it keeps happening, contact support.' } } });
      await tapSubmit(opened);
      await passLookups(opened);
      expect(opened.$('ai-result').hidden, String(one.id)).toBe(true);
      expect(opened.$('ai-error').textContent.startsWith(coverScript.lostProblem(1).title), String(one.id)).toBe(true);
      expect(opened.$('ai-error').textContent).not.toContain('Unexpected error. Try again');
    }
  });

  it('cover: this request\'s reference on an image of another kind, or on one not paid, is not it', async () => {
    const opened = await open('cover');
    const { page } = opened;
    page.answers.set(ASSETS, () => {
      const ref = opened.refOf();
      return {
        status: 200,
        body: {
          assets: [
            asset(hexId('a'), 'qr', at(1_000), { request_ref: ref }),
            asset(hexId('b'), 'cover', at(1_000), { request_ref: ref, charged_to: null, credits_used: 1 }),
            asset(hexId('c'), 'cover', at(1_000), { request_ref: ref, charged_to: 'topup', credits_used: 0 }),
            asset(hexId('d'), 'cover', at(1_000), { request_ref: ref, url: null }),
          ],
        },
      };
    });
    page.answers.set(POST.cover, { status: 504, badJson: true });
    await tapSubmit(opened);
    await passLookups(opened);
    expect(opened.$('ai-result').hidden).toBe(true);
    expect(opened.$('ai-error').textContent.startsWith(coverScript.lostProblem(1).title)).toBe(true);
  });

  it('cover: an answer of ours that says nothing was made is shown as it is, with no lookup, and leaves no record', async () => {
    const opened = await open('cover');
    opened.page.answers.set(POST.cover, { status: 504, body: { error: { code: 'ai_timeout', message: 'The image model did not answer in time. Nothing was charged; try again.' } } });
    await tapSubmit(opened);
    await passLookups(opened);
    expect(opened.lookups()).toHaveLength(0);
    expect(opened.$('ai-error').textContent).toBe('The picture took too long to draw. The image model did not answer in time. Nothing was charged; try again.');
    expect(record(opened)).toBeNull();
  });

  it('cover: after a first cover, a problem of "Make another" shows under that button, not at the end of the result card', async () => {
    const opened = await open('cover');
    opened.page.answers.set(POST.cover, coverAnswer());
    await tapSubmit(opened);
    opened.page.answers.set(POST.cover, { status: 402, body: { error: { code: 'ai_credits_required', message: 'm' } } });
    await tapSubmit(opened);
    expect(opened.$('ai-error').hidden).toBe(false);
    expect(opened.$('ai-error').textContent.startsWith('The Free plan’s monthly images do not pay for AI images.')).toBe(true);
    expect(opened.$('ai-result-error').hidden).toBe(true);
    // The cover made before stays on screen, and the button still makes another one.
    expect(opened.$('ai-result-title').textContent).toBe('Your cover');
    expect(opened.$('ai-submit').textContent).toBe('Make another (1 credit)');
  });

  it('QR: after a first code, a problem of "Make another" shows under that button, not at the end of the result card', async () => {
    const opened = await open('qr');
    opened.page.answers.set(POST.qr, qrAnswer());
    await tapSubmit(opened);
    opened.page.answers.set(POST.qr, { status: 402, body: { error: { code: 'ai_credits_required', message: 'm' } } });
    await tapSubmit(opened);
    expect(opened.$('ai-error').hidden).toBe(false);
    expect(opened.$('ai-error').textContent.startsWith('The Free plan’s monthly images do not pay for AI images.')).toBe(true);
    expect(opened.$('ai-result-error').hidden).toBe(true);
    expect(opened.$('ai-result-title').textContent).toBe('Your QR code');
    // A refusal says nothing was made: nothing is left for a reload to look up.
    expect(record(opened)).toBeNull();
  });

  it('cover: a 200 whose body was cut off is looked up too', async () => {
    const opened = await open('cover');
    opened.page.answers.set(ASSETS, () => ({ status: 200, body: { assets: [asset(hexId('b'), 'cover', at(900), { request_ref: opened.refOf() })] } }));
    opened.page.answers.set(POST.cover, { status: 200, badJson: true });
    await tapSubmit(opened);
    await passLookups(opened);
    expect(opened.$('ai-result-title').textContent).toBe('Your cover');
    expect(opened.$('ai-expires').textContent.startsWith(coverScript.foundNote(1))).toBe(true);
    expect(opened.lookups()).toHaveLength(1);
  });

  it('QR, no answer: the code and its own SVG are found and shown, charged once; nothing found sends the visitor to the dashboard', async () => {
    const opened = await open('qr');
    const { $, page } = opened;
    const png = asset(hexId('b'), 'qr', at(2_000));
    const svg = asset(hexId('e'), 'qr_svg', at(2_000), { parent_id: hexId('b') });
    // An older code and its SVG, listed first: its SVG is not this code's.
    const olderPng = asset(hexId('a'), 'qr', at(-60_000));
    const olderSvg = asset(hexId('f'), 'qr_svg', at(-60_000), { parent_id: hexId('a') });
    let look = 0;
    page.answers.set(ASSETS, () => ({ status: 200, body: { assets: look++ < 1 ? [olderSvg, olderPng] : [olderSvg, { ...png, request_ref: opened.refOf() }, svg, olderPng] } }));
    page.answers.set(POST.qr, new TypeError('Load failed'));
    await tapSubmit(opened);
    expect($('ai-submit').textContent).toBe(qrScript.LOOKING.label);
    expect(visibleText($('ai-charge-note'))).toBe(qrScript.LOOKING.note);
    await passLookups(opened);
    expect(opened.posts()).toHaveLength(1);
    expect($('ai-result-title').textContent).toBe('Your QR code');
    expect($('ai-verified').textContent).toBe(`${qrScript.foundNote(1)} 2048 × 2048 PNG, kept until you delete it in the dashboard. On the Free plan it carries the corner mark.`);
    expect(qrScript.foundNote(1)).toBe('Your request ended without a clear answer, so we looked in your account: this QR code was made and charged once (1 credit, for the PNG and SVG together).');
    expect($('ai-png').getAttribute('href')).toBe(png.url);
    expect($('ai-svg').getAttribute('href')).toBe(svg.url);
    expect($('ai-submit').textContent).toBe('Make another (1 credit)');

    const lost = await open('qr');
    // A code of another request (another tab, the API) is not this one's.
    lost.page.answers.set(ASSETS, { status: 200, body: { assets: [asset(hexId('b'), 'qr', at(2_000), { request_ref: '0'.repeat(32) }), asset(hexId('c'), 'qr', at(2_000))] } });
    lost.page.answers.set(POST.qr, { status: 503, badJson: true });
    await tapSubmit(lost);
    await passLookups(lost);
    expect(lost.lookups()).toHaveLength(tools.LOOKUP_WAITS_MS.length);
    expect(qrScript.lostProblem(1).title).toBe('We could not tell whether your QR code was made.');
    expect(lost.$('ai-error').textContent).toBe(`${qrScript.lostProblem(1).title} ${qrScript.lostProblem(1).message} Open Recent AI images`);
    expect(lost.$('ai-submit').textContent).toBe('Make the code (1 credit)');
    expect(lost.$('ai-submit').disabled).toBe(false);
  });
});

describe('a reload, or Back to the page, while a paid request runs (RELOAD-DOUBLE-CHARGE)', () => {
  it('cover: the page opened again looks for that request\'s cover before it offers the paid button; one POST, one charge', async () => {
    const first = await open('cover');
    // The server makes and charges the cover whatever the page does (untilSettled); this page never gets the answer.
    first.page.answers.set(POST.cover, () => later<FetchAnswer>().promise);
    await tapSubmit(first);
    expect(first.posts()).toHaveLength(1);
    const ref = first.refOf();

    let look = 0;
    const made = asset(hexId('b'), 'cover', at(4_000), { request_ref: ref });
    const second = await reopen(first, { answers: [[ASSETS, () => ({ status: 200, body: { assets: look++ < 1 ? [] : [made] } })]] });
    const submit = second.$('ai-submit');
    // Before anything is known: no paid button to tap; it and the note say what the page does.
    expect(submit.disabled).toBe(true);
    expect(submit.textContent).toBe(coverScript.LOOKING.label);
    expect(visibleText(second.$('ai-charge-note'))).toBe(coverScript.LOOKING.note);
    // The impatient tap, and Enter: nothing.
    second.$('ai-form').elements.title.value = TITLE;
    await tap(submit);
    void second.$('ai-form').fire('submit');
    await passLookups(second);
    expect(second.posts()).toHaveLength(0);
    expect(second.lookups()).toHaveLength(2);
    expect(second.$('ai-result-title').textContent).toBe('Your cover');
    expect(second.$('ai-expires').textContent.startsWith(coverScript.foundNote(1))).toBe(true);
    expect(second.$('ai-meta-code').textContent).toBe(coverScript.coverMetaTags(String(made.url), 1200, 630, TITLE));
    expect(submit.textContent).toBe('Make another (1 credit)');
    expect(visibleText(second.$('ai-charge-note'))).toBe(coverScript.chargeNote(1, true));
    expect(record(second)).toBeNull();
  });

  it('QR: the same, with the code\'s own SVG', async () => {
    const first = await open('qr');
    first.page.answers.set(POST.qr, () => later<FetchAnswer>().promise);
    await tapSubmit(first);
    const ref = first.refOf();
    const png = asset(hexId('b'), 'qr', at(4_000), { request_ref: ref });
    const svg = asset(hexId('e'), 'qr_svg', at(4_000), { parent_id: hexId('b') });
    const second = await reopen(first, { answers: [[ASSETS, { status: 200, body: { assets: [svg, png] } }]] });
    expect(second.$('ai-submit').textContent).toBe(qrScript.LOOKING.label);
    await passLookups(second);
    expect(second.posts()).toHaveLength(0);
    expect(second.$('ai-result-title').textContent).toBe('Your QR code');
    expect(second.$('ai-png').getAttribute('href')).toBe(png.url);
    expect(second.$('ai-svg').getAttribute('href')).toBe(svg.url);
    expect(second.$('ai-submit').textContent).toBe('Make another (1 credit)');
    expect(record(second)).toBeNull();
  });

  it('not found while the request may still run: the visitor is sent to the dashboard, the record stays, and the next reload looks again and finds it', async () => {
    const first = await open('cover');
    first.page.answers.set(POST.cover, () => later<FetchAnswer>().promise);
    await tapSubmit(first);
    const ref = first.refOf();
    const second = await reopen(first);
    await passLookups(second);
    expect(second.lookups()).toHaveLength(tools.LOOKUP_WAITS_MS.length);
    expect(second.$('ai-error').textContent.startsWith(coverScript.lostProblem(1).title)).toBe(true);
    expect(second.$('ai-submit').disabled).toBe(false);
    expect(second.$('ai-submit').textContent).toBe('Make the cover (1 credit)');
    expect(record(second)).toMatchObject({ ref });
    const third = await reopen(second, { answers: [[ASSETS, { status: 200, body: { assets: [asset(hexId('b'), 'cover', at(70_000), { request_ref: ref })] } }]] });
    await passLookups(third);
    expect(third.$('ai-result-title').textContent).toBe('Your cover');
    expect(record(third)).toBeNull();
    expect([first, second, third].flatMap((opened) => opened.posts())).toHaveLength(1);
  });

  it('a request that cannot be running any more and is not listed: one look, the dashboard problem, and the record goes', async () => {
    const first = await open('cover');
    first.page.answers.set(POST.cover, () => later<FetchAnswer>().promise);
    await tapSubmit(first);
    const state = first.page.history.state as { ltcPaidRequest: { at: number } };
    first.page.history.replaceState({ ltcPaidRequest: { ...state.ltcPaidRequest, at: Date.now() - tools.PAID_REQUEST_MAX_MS - 1_000 } }, '');
    const second = await reopen(first);
    await passLookups(second);
    expect(second.lookups()).toHaveLength(1);
    expect(second.$('ai-error').textContent.startsWith(coverScript.lostProblem(1).title)).toBe(true);
    expect(record(second)).toBeNull();
    expect(second.$('ai-submit').textContent).toBe('Make the cover (1 credit)');
  });

  it('signed out when the page opens again: no lookup, and the record stays for a signed-in visit', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const first = await open(tool);
      first.page.answers.set(POST[tool], () => later<FetchAnswer>().promise);
      await tapSubmit(first);
      const second = await reopen(first, { signedIn: false });
      await passLookups(second);
      expect(second.lookups(), tool).toHaveLength(0);
      expect(second.$('ai-submit').textContent, tool).toBe(tool === 'qr' ? 'Sign in to make the code' : 'Sign in to make the cover');
      expect(record(second), tool).toMatchObject({ tool });
      // The other tool's page does not take it for its own.
      const other = await open(tool === 'qr' ? 'cover' : 'qr', { from: { history: second.page.history, sessionStorage: second.page.sessionStorage } });
      expect(other.lookups(), tool).toHaveLength(0);
      expect(other.$('ai-submit').disabled, tool).toBe(false);
    }
  });

  it('a resumed preview (?resume=1) being bought is not offered again after a reload; a definite refusal puts it back', async () => {
    const first = await open('cover', { freePreviews: true, search: '?resume=1', storage: { [STATE_KEY.cover]: savedCoverPreview() } });
    expect(first.$('ai-result-title').textContent).toBe('Preview');
    first.page.answers.set(POST.cover, () => later<FetchAnswer>().promise);
    await tap(first.$('ai-buy'));
    expect(JSON.parse(String(first.posts()[0]?.init?.body)).background_id).toBe(hexId('7'));
    // The preview is gone from the tab's memory while it is being bought.
    expect(first.page.sessionStorage.getItem(STATE_KEY.cover)).toBeNull();
    const ref = first.refOf();
    const second = await reopen(first, { freePreviews: true, answers: [[ASSETS, { status: 200, body: { assets: [asset(hexId('b'), 'cover', at(3_000), { request_ref: ref, parent_id: hexId('7') })] } }]] });
    // Not the preview again ("Get the full cover"): the lookup, and then the cover it bought.
    expect(second.$('ai-buy').hidden).toBe(true);
    await passLookups(second);
    expect(second.$('ai-result-title').textContent).toBe('Your cover');
    expect(second.page.sessionStorage.getItem(STATE_KEY.cover)).toBeNull();
    expect([first, second].flatMap((opened) => opened.posts())).toHaveLength(1);

    // Made and answered: nothing to resume either.
    const bought = await open('cover', { freePreviews: true, search: '?resume=1', storage: { [STATE_KEY.cover]: savedCoverPreview() } });
    bought.page.answers.set(POST.cover, coverAnswer());
    await tap(bought.$('ai-buy'));
    expect(bought.page.sessionStorage.getItem(STATE_KEY.cover)).toBeNull();
    expect(record(bought)).toBeNull();

    // Refused (nothing made): the preview is kept for the next try, and nothing is left to look up.
    const refused = await open('cover', { freePreviews: true, search: '?resume=1', storage: { [STATE_KEY.cover]: savedCoverPreview() } });
    refused.page.answers.set(POST.cover, { status: 402, body: { error: { code: 'ai_credits_required', message: 'm' } } });
    await tap(refused.$('ai-buy'));
    const kept = JSON.parse(String(refused.page.sessionStorage.getItem(STATE_KEY.cover))) as { preview?: { background_id?: string; values?: { title?: string } } };
    expect(kept.preview?.background_id).toBe(hexId('7'));
    expect(kept.preview?.values?.title).toBe(TITLE);
    expect(record(refused)).toBeNull();
    const again = await reopen(refused, { freePreviews: true });
    expect(again.$('ai-result-title').textContent).toBe('Preview');
    expect(again.$('ai-buy').textContent).toBe('Get the full cover (1 credit)');
    expect(again.lookups()).toHaveLength(0);
  });
});

describe('the image frame is never blank (finding 3)', () => {
  function frameOf(tool: Tool, build = paidOnly, announce?: (text: string) => void): { image: FakeElement & { src?: string; onload?: () => void; onerror?: () => void }; line: FakeElement; frame: Frame } {
    const html = build.pages.find((entry) => entry.outPath === OUT[tool])?.html ?? '';
    const page = new FakePage(html, PAGE_URL[tool]);
    Object.assign(globalThis, { document: page.document });
    const image = page.document.getElementById('ai-image') as FakeElement & { src?: string; onload?: () => void; onerror?: () => void };
    const line = page.document.getElementById('ai-image-status') as FakeElement;
    return { image, line, frame: tools.imageFrame(image, line, { announce }) };
  }
  const SRC = `${APP}/i/ai/${hexId('c')}.png`;

  it('the line is in the frame of both tools, in both builds, hidden until a script shows it', () => {
    for (const build of [paidOnly, withPreviews]) {
      for (const tool of ['cover', 'qr'] as const) {
        const html = build.pages.find((entry) => entry.outPath === OUT[tool])?.html ?? '';
        expect(html, tool).toMatch(/<div class="ai-frame ai-frame-(cover|square)"><img id="ai-image" alt="" hidden><p class="hint" id="ai-image-status" hidden><\/p><\/div>/);
      }
    }
    // No style change: the frame's rules are as they were.
    const css = read('site/public/assets/css/ai-tools.css');
    expect(css).toContain('.ai-frame { display: grid; place-items: center; overflow: hidden; border: 2px solid var(--ink); border-radius: 0.75rem; background: var(--paper-2); }');
    expect(css).not.toContain('ai-image-status');
  });

  it('loading, then loaded: the line from the first moment, the image and no line on load', () => {
    const { image, line, frame } = frameOf('cover');
    frame.show(SRC, 'Your cover', 1200, 630);
    expect(image.hidden).toBe(true);
    expect(line.hidden).toBe(false);
    expect(line.textContent).toBe('Loading the image…');
    expect(image.src).toBe(SRC);
    image.onload?.();
    expect(image.hidden).toBe(false);
    expect(line.hidden).toBe(true);
    // The stall timer is gone with the load.
    vi.advanceTimersByTime(tools.IMAGE_STALL_MS * 2);
    expect(line.hidden).toBe(true);
  });

  it('an error: one more try after a short pause with a query /i/ai/ ignores, then a direct link to the file, said out loud too', () => {
    const said: string[] = [];
    const { image, line, frame } = frameOf('qr', paidOnly, (text) => said.push(text));
    frame.show(SRC, 'Your QR code', 2048, 2048);
    image.onerror?.();
    expect(line.textContent).toBe('Loading the image…');
    vi.advanceTimersByTime(tools.IMAGE_RETRY_MS - 1);
    expect(image.src).toBe(SRC);
    vi.advanceTimersByTime(1);
    expect(image.src).toBe(`${SRC}?retry=1`);
    expect(said).toEqual([]);
    image.onerror?.();
    expect(line.hidden).toBe(false);
    expect(line.textContent).toBe('The image did not load. Open the image');
    expect(line.querySelector('a')?.getAttribute('href')).toBe(SRC);
    expect(image.hidden).toBe(true);
    expect(said).toEqual(['The image did not load.']);
    // The route reads the file name from the path only, so the query changes nothing on the server.
    const route = read('src/routes/images.ts');
    expect(route).toContain("const served = await findServedAsset(c.env, c.req.param('file'), Date.now(), !head && !conditional);");
  });

  it('an error, then the second try loads: the image shows', () => {
    const { image, line, frame } = frameOf('cover');
    frame.show(SRC, 'Your cover', 1200, 630);
    image.onerror?.();
    vi.advanceTimersByTime(tools.IMAGE_RETRY_MS);
    image.onload?.();
    expect(image.hidden).toBe(false);
    expect(line.hidden).toBe(true);
  });

  it('a stall: neither load nor error within 20 s puts the direct link in the line, said out loud; a late load still shows the image', () => {
    const said: string[] = [];
    const { image, line, frame } = frameOf('cover', paidOnly, (text) => said.push(text));
    expect(tools.IMAGE_STALL_MS).toBe(20_000);
    frame.show(SRC, 'Your cover', 1200, 630);
    vi.advanceTimersByTime(tools.IMAGE_STALL_MS - 1);
    expect(line.textContent).toBe('Loading the image…');
    vi.advanceTimersByTime(1);
    expect(line.textContent).toBe('The image is slow to load. Open the image');
    expect(line.querySelector('a')?.getAttribute('href')).toBe(SRC);
    expect(said).toEqual(['The image is slow to load.']);
    image.onload?.();
    expect(image.hidden).toBe(false);
    expect(line.hidden).toBe(true);
  });

  it('a new image replaces the one before: the old one\'s events and timers change nothing', () => {
    const { image, line, frame } = frameOf('cover');
    frame.show(`${APP}/i/ai/${hexId('1')}.png`, 'Preview', 600, 315);
    const oldLoad = image.onload;
    const oldError = image.onerror;
    frame.show(SRC, 'Your cover', 1200, 630);
    oldLoad?.();
    oldError?.();
    expect(image.hidden).toBe(true);
    expect(line.textContent).toBe('Loading the image…');
    vi.advanceTimersByTime(tools.IMAGE_RETRY_MS);
    expect(image.src).toBe(SRC);
  });

  it('on the page: the cover shows "Loading the image…" in its frame until it loads, previews too; a failure reaches the role=status line', async () => {
    const opened = await open('cover');
    opened.page.answers.set(POST.cover, coverAnswer());
    await tapSubmit(opened);
    const image = opened.$('ai-image') as FakeElement & { onload?: () => void; onerror?: () => void };
    expect(image.hidden).toBe(true);
    expect(visibleText(opened.$('ai-image-status'))).toBe('Loading the image…');
    expect(opened.$('ai-status').textContent).toBe('The cover is ready.');
    image.onerror?.();
    vi.advanceTimersByTime(tools.IMAGE_RETRY_MS);
    image.onerror?.();
    expect(opened.$('ai-status').getAttribute('role')).toBe('status');
    expect(opened.$('ai-status').textContent).toBe('The image did not load.');
    image.onload?.();
    expect(image.hidden).toBe(false);
    expect(opened.$('ai-image-status').hidden).toBe(true);

    const previews = await open('qr', { freePreviews: true });
    previews.page.answers.set('/api/tools/ai/qr-preview', {
      status: 200,
      body: { preview_id: hexId('2'), image_url: `${APP}/i/ai/${hexId('2')}.png`, width: 600, height: 600, verified: true, attempt: 1, encoded_url: 'https://example.com/menu', expires_at: at(86_400_000), background_id: hexId('9') },
    });
    await tapSubmit(previews);
    expect(previews.$('ai-result-title').textContent).toBe('Preview');
    expect(visibleText(previews.$('ai-image-status'))).toBe('Loading the image…');
  });
});
