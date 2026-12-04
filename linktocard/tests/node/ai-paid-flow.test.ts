// The paid buttons of the cover tool (/tools/og-image-generator) and the QR tool (/tools/ai-qr-code-art), run in plain
// Node: the built pages' own markup in a small fake document (helpers/fake-dom.ts), the page scripts imported as
// modules with that document's globals, fetch stubbed. The owner's production test of 2026-12-04 found that (2) after
// "The cover is ready" the form still offered "Make the full cover (1 credit)", which makes and charges a new cover,
// and nothing said when the credit is taken; and (3) "Your cover" looked blank on an iPhone although the PNG is served.
//   - the words: beside the paid button, when the credit is used and that opening or downloading is free; once an
//     image is made, "Make another ..." and what that costs; never two paid buttons that do the same thing
//   - one lock: two taps at once, or Enter while a request runs, send one request
//   - a paid request whose outcome is open (no answer, or one that does not say): the image it made is found in the
//     account and shown, never one made before the tap; else the visitor is sent to the dashboard, with no claim that
//     nothing was charged
//   - the frame: a line while the image loads, one more try after an error, a direct link when it does not load
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderSite } from '../../scripts/build-site';
import { AI } from '../../src/config';
import { type FakeElement, type FetchAnswer, type FetchCall, FakePage, settle } from './helpers/fake-dom';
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
  imageFrame(image: FakeElement, line: FakeElement): Frame;
  outcomeUnknown(answer: { ok: boolean; status: number; body: unknown }, made: (body: unknown) => boolean): boolean;
  IMAGE_RETRY_MS: number;
  IMAGE_STALL_MS: number;
  LOOKUP_WAITS_MS: number[];
}
interface ToolScript {
  start(main: FakeElement): Promise<void>;
  chargeNote(count: number, made: boolean, next?: string): string;
  foundNote(count: number): string;
  lostProblem(count: number): Problem;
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
const ASSETS = '/api/ai/assets?limit=20';
const APP = 'https://linktocard.com';

/** Made-up ids (64 hex, as the server's): no real image. */
const hexId = (char: string): string => char.repeat(64);
/** The server's Date of the read before the paid request: the comparison is against server times only. */
const BEFORE_DATE = 'Fri, 04 Dec 2026 12:00:00 GMT';
const BEFORE_MS = Date.parse(BEFORE_DATE);
const at = (offsetMs: number): string => new Date(BEFORE_MS + offsetMs).toISOString();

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
  page: FakePage;
  $: (id: string) => FakeElement;
  posts: () => FetchCall[];
  lookups: () => FetchCall[];
}

async function open(tool: Tool, { freePreviews = false, signedIn = true, credits = 1 } = {}): Promise<Opened> {
  const html = (freePreviews ? withPreviews : paidOnly).pages.find((entry) => entry.outPath === OUT[tool])?.html;
  if (!html) throw new Error(`${OUT[tool]} is not built`);
  const page = new FakePage(html, PAGE_URL[tool]);
  page.answers.set('/api/config', { status: 200, body: { ai: aiConfig(freePreviews, credits) } });
  page.answers.set('/api/me', signedIn ? { status: 200, body: ME } : { status: 401, body: { error: { code: 'unauthorized', message: 'Sign in.' } } });
  page.answers.set(ASSETS, { status: 200, headers: { date: BEFORE_DATE }, body: { assets: [] } });
  Object.assign(globalThis, { document: page.document, location: page.location, fetch: page.fetch, window: page.window });
  const main = page.document.querySelector(`main[data-ai-tool="${tool}"]`);
  if (!main) throw new Error('no tool main');
  await (tool === 'cover' ? coverScript : qrScript).start(main);
  const $ = (id: string): FakeElement => {
    const found = page.document.getElementById(id);
    if (!found) throw new Error(`no #${id}`);
    return found;
  };
  const form = $('ai-form');
  if (tool === 'cover') form.elements.title.value = 'Shipping a zero-downtime Postgres migration';
  else form.elements.url.value = 'https://example.com/menu';
  return {
    page,
    $,
    posts: () => page.fetchCalls.filter((call) => call.url === POST[tool]),
    lookups: () => page.fetchCalls.filter((call) => call.url === ASSETS),
  };
}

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

/**
 * A tap on the form's submit button, then whatever it started that needs no timer. Not awaited to its end: a request
 * whose outcome is open waits on timers (LOOKUP_WAITS_MS), which the test moves on with passLookups.
 */
async function tap(control: FakeElement): Promise<void> {
  void control.click();
  await settle();
  await settle();
}
const tapSubmit = (opened: Opened): Promise<void> => tap(opened.$('ai-submit'));

/** Lets the lookups after a lost answer run: each wait of LOOKUP_WAITS_MS, then whatever they started. */
async function passLookups(): Promise<void> {
  await settle();
  for (const wait of tools.LOOKUP_WAITS_MS) {
    vi.advanceTimersByTime(wait);
    await settle();
    await settle();
  }
}

const visibleText = (node: FakeElement): string => (node.hidden ? '' : node.textContent);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});
afterEach(() => {
  vi.useRealTimers();
  for (const name of ['document', 'location', 'fetch', 'window']) Reflect.deleteProperty(globalThis, name);
});

describe('the words beside the paid button (finding 2)', () => {
  it('the sentences, with the count from config and singular or plural right', () => {
    expect(coverScript.chargeNote(1, false)).toBe('1 credit is used once the full cover is made. Opening or downloading it is free.');
    expect(coverScript.chargeNote(1, true)).toBe('Your cover is made and 1 credit was used. Opening or downloading it is free. Making another makes a new cover and uses 1 more credit.');
    expect(coverScript.chargeNote(1, true, 'A new background')).toBe('Your cover is made and 1 credit was used. Opening or downloading it is free. A new background makes a new cover and uses 1 more credit.');
    expect(coverScript.chargeNote(2, false)).toBe('2 credits are used once the full cover is made. Opening or downloading it is free.');
    expect(coverScript.chargeNote(2, true)).toBe('Your cover is made and 2 credits were used. Opening or downloading it is free. Making another makes a new cover and uses 2 more credits.');
    expect(qrScript.chargeNote(1, false)).toBe('1 credit is used once the PNG and SVG are made, for both together. Downloading them is free.');
    expect(qrScript.chargeNote(1, true)).toBe('Your QR code is made and 1 credit was used, for the PNG and SVG together. Downloading them is free. Making another makes a new QR code and uses 1 more credit.');
    expect(qrScript.chargeNote(2, true)).toBe('Your QR code is made and 2 credits were used, for the PNG and SVG together. Downloading them is free. Making another makes a new QR code and uses 2 more credits.');
    expect(AI.creditsPerImage).toBe(1);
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

  it('cover, production build, signed in: "Make the full cover (1 credit)" and the note; after the cover, "Make another cover (1 credit)", and no second paid button', async () => {
    const opened = await open('cover');
    const { $ } = opened;
    const submit = $('ai-submit');
    const note = $('ai-charge-note');
    expect(submit.textContent).toBe('Make the full cover (1 credit)');
    expect(visibleText(note)).toBe(coverScript.chargeNote(1, false));
    expect(submit.getAttribute('aria-describedby')).toBe('ai-charge-note');
    // The note stands right after the button's row, inside the form.
    expect(note.parentElement?.id).toBe('ai-form');

    opened.page.answers.set(POST.cover, coverAnswer());
    await tapSubmit(opened);
    expect(opened.posts()).toHaveLength(1);
    expect($('ai-status').textContent).toBe('The cover is ready.');
    expect($('ai-result-title').textContent).toBe('Your cover');
    expect(submit.textContent).toBe('Make another cover (1 credit)');
    expect(visibleText(note)).toBe(coverScript.chargeNote(1, true));
    // "New background" would make the same request as the form's button: it is not shown.
    expect($('ai-regenerate').hidden).toBe(true);
    expect($('ai-final-note').hidden).toBe(true);
    expect(submit.disabled).toBe(false);
  });

  it('cover with 2 credits an image: the button and the note in the plural', async () => {
    const opened = await open('cover', { credits: 2 });
    expect(opened.$('ai-submit').textContent).toBe('Make the full cover (2 credits)');
    expect(visibleText(opened.$('ai-charge-note'))).toBe('2 credits are used once the full cover is made. Opening or downloading it is free.');
    opened.page.answers.set(POST.cover, coverAnswer());
    await tapSubmit(opened);
    expect(opened.$('ai-submit').textContent).toBe('Make another cover (2 credits)');
  });

  it('cover signed out: the button leads to the sign-in, with no note', async () => {
    const opened = await open('cover', { signedIn: false });
    expect(opened.$('ai-submit').textContent).toBe('Sign in to make the full cover');
    expect(opened.$('ai-charge-note').hidden).toBe(true);
    expect(opened.$('ai-submit').hasAttribute('aria-describedby')).toBe(false);
  });

  it('QR, production build: "Make the PNG and SVG (1 credit)" and the note; after the code, "Make another QR code (1 credit)"', async () => {
    const opened = await open('qr');
    const submit = opened.$('ai-submit');
    expect(submit.textContent).toBe('Make the PNG and SVG (1 credit)');
    expect(visibleText(opened.$('ai-charge-note'))).toBe(qrScript.chargeNote(1, false));
    opened.page.answers.set(POST.qr, qrAnswer());
    await tapSubmit(opened);
    expect(opened.posts()).toHaveLength(1);
    expect(opened.$('ai-status').textContent).toBe('The QR code is ready.');
    expect(submit.textContent).toBe('Make another QR code (1 credit)');
    expect(visibleText(opened.$('ai-charge-note'))).toBe(qrScript.chargeNote(1, true));
    expect(opened.$('ai-png').getAttribute('href')).toBe(`${APP}/i/ai/${QR_ID}.png`);
    expect(opened.$('ai-svg').hidden).toBe(false);
    expect(opened.$('ai-final-note').hidden).toBe(true);
  });

  it('with free previews: the preview button keeps its words, and the facts stand beside the paid buttons of the result', async () => {
    const opened = await open('cover', { freePreviews: true });
    const { $, page } = opened;
    expect($('ai-submit').textContent).toBe('Make a free preview');
    expect($('ai-charge-note').hidden).toBe(true);
    page.answers.set('/api/tools/ai/cover-preview', {
      status: 200,
      body: { preview_id: hexId('1'), image_url: `${APP}/i/ai/${hexId('1')}.png`, width: 600, height: 315, expires_at: at(86_400_000), background_id: hexId('9') },
    });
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
    expect(visibleText($('ai-final-note'))).toBe(coverScript.chargeNote(1, true, 'A new background'));
    expect($('ai-submit').textContent).toBe('Make a free preview');
    expect($('ai-charge-note').hidden).toBe(true);
  });

  it('QR with free previews: the facts beside "Get the PNG and SVG", and after the code beside its downloads', async () => {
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
    expect(visibleText($('ai-final-note'))).toBe(qrScript.chargeNote(1, true));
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
    expect($('ai-submit').textContent).toBe('Drawing a new background…');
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
    expect($('ai-submit').textContent).toBe('Make another cover (1 credit)');
    // The next tap is a new cover, on purpose: one more request.
    page.answers.set(POST.cover, coverAnswer(hexId('f')));
    await tapSubmit(opened);
    expect(opened.posts()).toHaveLength(2);
  });

  it('cover with free previews: while "New background" runs, no other control and no Enter starts anything', async () => {
    const opened = await open('cover', { freePreviews: true });
    const { $, page } = opened;
    page.answers.set('/api/tools/ai/cover-preview', {
      status: 200,
      body: { preview_id: hexId('1'), image_url: `${APP}/i/ai/${hexId('1')}.png`, width: 600, height: 315, expires_at: at(86_400_000), background_id: hexId('9') },
    });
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
      expect(source.match(/finally \{\n\s+lock\.release\(\);\n\s+labelSubmit\(\);\n\s+\}/g)?.length, file).toBe(2);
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
  });

  it('cover, no answer at all: the cover the request made is found in the account and shown, charged once; one POST', async () => {
    const opened = await open('cover');
    const { $, page } = opened;
    const old = asset(hexId('a'), 'cover', at(-3_600_000));
    const made = asset(hexId('b'), 'cover', at(1_250));
    let lookup = 0;
    page.answers.set(ASSETS, () => ({ status: 200, headers: { date: BEFORE_DATE }, body: { assets: lookup++ < 2 ? [old] : [made, old] } }));
    page.answers.set(POST.cover, new TypeError('Load failed'));
    await tapSubmit(opened);
    await passLookups();
    expect(opened.posts()).toHaveLength(1);
    // The read before the request, then two looks (the second finds it).
    expect(opened.lookups()).toHaveLength(3);
    expect($('ai-error').hidden).toBe(true);
    expect($('ai-result').hidden).toBe(false);
    expect($('ai-result-title').textContent).toBe('Your cover');
    expect(($('ai-image') as unknown as { src: string }).src).toBe(made.url);
    expect($('ai-expires').textContent).toBe(`${coverScript.foundNote(1)} 1200 × 630 PNG. It is kept until you delete it in the dashboard. On the Free plan it carries the corner mark.`);
    expect(coverScript.foundNote(1)).toBe('Your request ended without a clear answer, so we looked in your account: this cover was made and charged once (1 credit).');
    expect($('ai-open').getAttribute('href')).toBe(made.url);
    expect($('ai-meta-code').textContent).toBe(coverScript.coverMetaTags(String(made.url), 1200, 630, 'Shipping a zero-downtime Postgres migration'));
    expect($('ai-submit').textContent).toBe('Make another cover (1 credit)');
    expect(visibleText($('ai-charge-note'))).toBe(coverScript.chargeNote(1, true));
    expect($('ai-submit').disabled).toBe(false);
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
    const old = asset(hexId('a'), 'cover', at(-3_600_000));
    page.answers.set(ASSETS, { status: 200, headers: { date: BEFORE_DATE }, body: { assets: [old] } });
    page.answers.set(POST.cover, { status: 502, badJson: true });
    await tapSubmit(opened);
    await passLookups();
    expect(opened.posts()).toHaveLength(1);
    expect(opened.lookups()).toHaveLength(1 + tools.LOOKUP_WAITS_MS.length);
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
    // Not made as far as the page knows: the button still makes the first cover.
    expect($('ai-submit').textContent).toBe('Make the full cover (1 credit)');
  });

  it('cover, internal_error: an image whose request started before the tap is never shown as this one, even if it became paid only now', async () => {
    const opened = await open('cover');
    const { $, page } = opened;
    // Not in the read before (not paid yet then), and paid now: but its request started 300 ms before that read.
    const earlier = asset(hexId('a'), 'cover', at(-300));
    let lookup = 0;
    page.answers.set(ASSETS, () => ({ status: 200, headers: { date: BEFORE_DATE }, body: { assets: lookup++ === 0 ? [] : [earlier] } }));
    page.answers.set(POST.cover, { status: 500, body: { error: { code: 'internal_error', message: 'Unexpected error. Try again; if it keeps happening, contact support.' } } });
    await tapSubmit(opened);
    await passLookups();
    expect($('ai-result').hidden).toBe(true);
    expect($('ai-error').textContent.startsWith(coverScript.lostProblem(1).title)).toBe(true);
    expect($('ai-error').textContent).not.toContain('Unexpected error. Try again');
  });

  it('cover: an image the read before already held is never shown as this one, nor one of two new ones', async () => {
    for (const assets of [
      // Held before (its request started in the second the Date header names, so the time alone would let it through).
      [asset(hexId('a'), 'cover', at(200))],
      // Two new covers (another tab, a bulk batch): only one can be this request's, so neither is shown.
      [asset(hexId('a'), 'cover', at(1_000)), asset(hexId('b'), 'cover', at(2_000))],
    ]) {
      const opened = await open('cover');
      const before = assets.length === 1 ? assets : [];
      opened.page.answers.set(ASSETS, (call) => ({ status: 200, headers: { date: BEFORE_DATE }, body: { assets: opened.lookups().indexOf(call) === 0 ? before : assets } }));
      opened.page.answers.set(POST.cover, new TypeError('Load failed'));
      await tapSubmit(opened);
      await passLookups();
      expect(opened.$('ai-result').hidden, String(assets.length)).toBe(true);
      expect(opened.$('ai-error').textContent.startsWith(coverScript.lostProblem(1).title), String(assets.length)).toBe(true);
    }
  });

  it('cover: a cover of another kind or another background, or not paid, is not this one; without the server\'s Date nothing is', async () => {
    const opened = await open('cover', { freePreviews: true });
    const { $, page } = opened;
    page.answers.set('/api/tools/ai/cover-preview', {
      status: 200,
      body: { preview_id: hexId('1'), image_url: `${APP}/i/ai/${hexId('1')}.png`, width: 600, height: 315, expires_at: at(86_400_000), background_id: hexId('7') },
    });
    await tapSubmit(opened);
    const wrong = [asset(hexId('a'), 'qr', at(1_000)), asset(hexId('b'), 'cover', at(1_000), { parent_id: hexId('8') }), asset(hexId('c'), 'cover', at(1_000), { parent_id: hexId('7'), charged_to: null, credits_used: 0 })];
    page.answers.set(ASSETS, (call) => ({ status: 200, headers: { date: BEFORE_DATE }, body: { assets: opened.lookups().indexOf(call) === 0 ? [] : wrong } }));
    page.answers.set(POST.cover, { status: 504, badJson: true });
    await tap($('ai-buy'));
    await passLookups();
    expect($('ai-result-error').textContent.startsWith(coverScript.lostProblem(1).title)).toBe(true);
    expect($('ai-result-title').textContent).toBe('Preview');

    const noDate = await open('cover');
    const right = asset(hexId('b'), 'cover', at(1_000));
    noDate.page.answers.set(ASSETS, (call) => ({ status: 200, body: { assets: noDate.lookups().indexOf(call) === 0 ? [] : [right] } }));
    noDate.page.answers.set(POST.cover, new TypeError('Load failed'));
    await tapSubmit(noDate);
    await passLookups();
    expect(noDate.$('ai-result').hidden).toBe(true);
    expect(noDate.lookups()).toHaveLength(1);
  });

  it('cover: an answer of ours that says nothing was made is shown as it is, with no lookup', async () => {
    const opened = await open('cover');
    opened.page.answers.set(POST.cover, { status: 504, body: { error: { code: 'ai_timeout', message: 'The image model did not answer in time. Nothing was charged; try again.' } } });
    await tapSubmit(opened);
    await passLookups();
    expect(opened.lookups()).toHaveLength(1);
    expect(opened.$('ai-error').textContent).toBe('The picture took too long to draw. The image model did not answer in time. Nothing was charged; try again.');
  });

  it('cover: after a first cover, a problem of "Make another cover" shows under that button, not at the end of the result card', async () => {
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
    expect(opened.$('ai-submit').textContent).toBe('Make another cover (1 credit)');
  });

  it('cover: a 200 whose body was cut off is looked up too', async () => {
    const opened = await open('cover');
    const made = asset(hexId('b'), 'cover', at(900));
    opened.page.answers.set(ASSETS, (call) => ({ status: 200, headers: { date: BEFORE_DATE }, body: { assets: opened.lookups().indexOf(call) === 0 ? [] : [made] } }));
    opened.page.answers.set(POST.cover, { status: 200, badJson: true });
    await tapSubmit(opened);
    await passLookups();
    expect(opened.$('ai-result-title').textContent).toBe('Your cover');
    expect(opened.$('ai-expires').textContent.startsWith(coverScript.foundNote(1))).toBe(true);
    expect(opened.lookups()).toHaveLength(2);
  });

  it('QR, no answer: the code and its SVG are found and shown, charged once; nothing found sends the visitor to the dashboard', async () => {
    const opened = await open('qr');
    const { $, page } = opened;
    const png = asset(hexId('b'), 'qr', at(2_000));
    const svg = asset(hexId('e'), 'qr_svg', at(2_000), { parent_id: hexId('b') });
    page.answers.set(ASSETS, (call) => ({ status: 200, headers: { date: BEFORE_DATE }, body: { assets: opened.lookups().indexOf(call) === 0 ? [] : [svg, png] } }));
    page.answers.set(POST.qr, new TypeError('Load failed'));
    await tapSubmit(opened);
    await passLookups();
    expect(opened.posts()).toHaveLength(1);
    expect($('ai-result-title').textContent).toBe('Your QR code');
    expect($('ai-verified').textContent).toBe(`${qrScript.foundNote(1)} 2048 × 2048 PNG, kept until you delete it in the dashboard. On the Free plan it carries the corner mark.`);
    expect(qrScript.foundNote(1)).toBe('Your request ended without a clear answer, so we looked in your account: this QR code was made and charged once (1 credit, for the PNG and SVG together).');
    expect($('ai-png').getAttribute('href')).toBe(png.url);
    expect($('ai-svg').getAttribute('href')).toBe(svg.url);
    expect($('ai-submit').textContent).toBe('Make another QR code (1 credit)');

    const lost = await open('qr');
    lost.page.answers.set(POST.qr, { status: 503, badJson: true });
    await tapSubmit(lost);
    await passLookups();
    expect(lost.lookups()).toHaveLength(1 + tools.LOOKUP_WAITS_MS.length);
    expect(qrScript.lostProblem(1).title).toBe('We could not tell whether your QR code was made.');
    expect(lost.$('ai-error').textContent).toBe(`${qrScript.lostProblem(1).title} ${qrScript.lostProblem(1).message} Open Recent AI images`);
    expect(lost.$('ai-submit').textContent).toBe('Make the PNG and SVG (1 credit)');
    expect(lost.$('ai-submit').disabled).toBe(false);
  });
});

describe('the image frame is never blank (finding 3)', () => {
  function frameOf(tool: Tool, build = paidOnly): { image: FakeElement & { src?: string; onload?: () => void; onerror?: () => void }; line: FakeElement; frame: Frame } {
    const html = build.pages.find((entry) => entry.outPath === OUT[tool])?.html ?? '';
    const page = new FakePage(html, PAGE_URL[tool]);
    Object.assign(globalThis, { document: page.document });
    const image = page.document.getElementById('ai-image') as FakeElement & { src?: string; onload?: () => void; onerror?: () => void };
    const line = page.document.getElementById('ai-image-status') as FakeElement;
    return { image, line, frame: tools.imageFrame(image, line) };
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

  it('an error: one more try after a short pause with a query /i/ai/ ignores, then a direct link to the file', () => {
    const { image, line, frame } = frameOf('qr');
    frame.show(SRC, 'Your QR code', 2048, 2048);
    image.onerror?.();
    expect(line.textContent).toBe('Loading the image…');
    vi.advanceTimersByTime(tools.IMAGE_RETRY_MS - 1);
    expect(image.src).toBe(SRC);
    vi.advanceTimersByTime(1);
    expect(image.src).toBe(`${SRC}?retry=1`);
    image.onerror?.();
    expect(line.hidden).toBe(false);
    expect(line.textContent).toBe('The image did not load. Open the image');
    expect(line.querySelector('a')?.getAttribute('href')).toBe(SRC);
    expect(image.hidden).toBe(true);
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

  it('a stall: neither load nor error within 20 s puts the direct link in the line; a late load still shows the image', () => {
    const { image, line, frame } = frameOf('cover');
    expect(tools.IMAGE_STALL_MS).toBe(20_000);
    frame.show(SRC, 'Your cover', 1200, 630);
    vi.advanceTimersByTime(tools.IMAGE_STALL_MS - 1);
    expect(line.textContent).toBe('Loading the image…');
    vi.advanceTimersByTime(1);
    expect(line.textContent).toBe('The image is slow to load. Open the image');
    expect(line.querySelector('a')?.getAttribute('href')).toBe(SRC);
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

  it('on the page: the cover shows "Loading the image…" in its frame until it loads, previews too', async () => {
    const opened = await open('cover');
    opened.page.answers.set(POST.cover, coverAnswer());
    await tapSubmit(opened);
    const image = opened.$('ai-image') as FakeElement & { onload?: () => void };
    expect(image.hidden).toBe(true);
    expect(visibleText(opened.$('ai-image-status'))).toBe('Loading the image…');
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
