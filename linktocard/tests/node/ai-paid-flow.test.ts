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
//   - a reload of the entry the paid request was sent from, or Back or Forward to that entry, while the request runs:
//     the page looks for that request's image before it offers the paid button again (the record in the history entry),
//     so one more tap cannot take a second credit; a link to #report or the skip link while it runs does not lose the
//     record (the new entry gets it). Another entry of the page, or another tab, does not have it (CHARGING-1: a server
//     change, proposed separately)
//   - the lookup lasts until the request cannot be running any more (the hold's 5 minutes after the request reaches the
//     server, with 10 s for the way there, to the whole minute): no paid button is offered while it may still make and
//     charge an image, and no note says an image "is made" meanwhile
//   - the review of 821a2de: the lookup runs by the clock (a page whose timers slept stops on time, looks at once when
//     shown again, and its note drops a time that has passed), no request it makes can hold it for good, the image found
//     is shown before anything else, each look reads the 100 newest rows, two images of one request are said as two,
//     a cleared record does not come back from an earlier entry, and a new request takes the found line's claim away
//   - the frame: a line while the image loads, one more try after an error, a direct link when it does not load
//   - with free previews (owner's review of 2026-12-04): "Another preview" and "Another picture" are locked while the
//     page looks, so the button that says "Looking for it…" and the words beside it stay on the page; a lookup that
//     gets 429 rate_limited from GET /api/ai/assets (RL_AI_LIST) keeps the lock and looks again on its schedule
//   - dates and times in the dashboard's style; the address a QR code opens breaks only at its natural points
//   - the review of a725d25 (delta round 1): every lookup ends with a read of the account, and no sentence states the
//     balance until it answers (a free preview does not drop that read; a failed one is asked again); linkParts with no
//     lookbehind, at the same points; "Make it now"'s outcome replaces its alert; the tapped control keeps the focus
//   - the review of c5ed42e (delta round 2): no sentence states the balance while the page looks either ("Make it now"
//     with a preview on screen, a page opened again with its kept preview), and the account is read only once the
//     lookup ends; the Free plan's rule goes with the balance; a 401 sends the focus to the sign-in that takes the paid
//     button's place; parts of round 1's fixes that no test held (a failed read asked again in production, the QR
//     form button's description while it looks, a paid answer's balance, the pricing link, a superseded read)
//   - the review of 4c7fc4f and 37d0722 (R1-PAID-1): no sentence states the balance from the moment the paid request is
//     sent either, while its answer is on its way or stalled (the server may have charged it by then); the busy button
//     keeps its words, no account is read meanwhile, and a clear answer or a refusal brings the balance back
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
  show(src: string, alt: string, width: number, height: number, options?: { open?: string }): void;
}
interface Lock {
  readonly held: boolean;
  add(control: FakeElement): void;
  take(control: FakeElement | null, label?: string): boolean;
  say(label: string): void;
  release(): void;
}
interface ToolsModule {
  imageFrame(image: FakeElement, line: FakeElement, options?: { status?: FakeElement }): Frame;
  refusedForRunning(answer: { status: number; body: unknown }, tool: string, now?: number): { tool: string; ref: string; at: number } | null;
  runningRecord(entry: unknown, tool: string, now?: number): { tool: string; ref: string; at: number } | null;
  describeAiError(status: number, body: unknown): { code: string | null; title: string; message: string; heldUntil?: string };
  heldUntilText(heldUntil: unknown): string;
  paidRequest(path: string, json: unknown, at?: number): Promise<{ ok: boolean; status: number; body: unknown }>;
  outcomeUnknown(answer: { ok: boolean; status: number; body: unknown }, made: (body: unknown) => boolean): boolean;
  newRequestRef(): string;
  pageLock(controls: FakeElement[]): Lock;
  lookupWaits(at: number, now: number): number[];
  paidRequestEnd(at: number): number;
  stillRunningUntil(at: number, now?: number): string;
  localTime(iso: string, timeZone?: string): string;
  linkParts(address: string): Array<FakeElement | string>;
  IMAGE_RETRY_MS: number;
  IMAGE_SLOW_MS: number;
  IMAGE_GIVE_UP_MS: number;
  LOOKUP_WAITS_MS: number[];
  LOOKUP_EVERY_MS: number;
  LOOKUP_LIMIT: number;
  LOOK_TIMEOUT_MS: number;
  PAID_REQUEST_MAX_MS: number;
  PAID_REQUEST_REACH_MS: number;
}
interface ToolScript {
  start(main: FakeElement): Promise<void>;
  chargeNote(count: number, made: boolean, other?: boolean): string;
  submitLabel(count: number, signedIn: boolean, made: boolean): string;
  foundNote(count: number): string;
  lostProblem(count: number, earlier?: boolean): Problem;
  severalProblem(images: Array<{ credits_used: number }>, earlier?: boolean): Problem;
  lookingNote(until: string, why?: 'open' | 'refused' | null): string;
  readyStatus(count: number): string;
  LOOKING: { label: string; note: string };
  EARLIER: { open: string; refused: string };
  earlierFoundNote(count: number): string;
}
// Imported before any test puts a document in place, so neither script starts on its own (typeof document).
const tools = (await import(join(JS, 'ai-tools.js'))) as ToolsModule;
const coverScript = (await import(join(JS, 'ai-cover.js'))) as ToolScript & {
  coverMetaTags(url: string, width: number, height: number, alt: string): string;
  coverTitleProblem(freePreviews: boolean): Problem;
  resultLabels(count: number): { buy: string; regenerate: string; direct: string };
};
const qrScript = (await import(join(JS, 'ai-qr.js'))) as ToolScript & { buyLabel(count: number): string };
const dashboardHelpers = (await import(join(JS, 'dashboard/helpers.js'))) as { formatDateTime(iso: string, timeZone?: string): string };

const NOW = new Date('2026-12-04T12:00:00Z');
// Production's build (no free previews), and the same build with them (what staging runs while it has Turnstile keys).
const paidOnly = renderSite({ env: { ...PRODUCTION_BUILD_ENV }, now: NOW });
const withPreviews = renderSite({ env: { ...PRODUCTION_BUILD_ENV, SITE_AI_FREE_PREVIEWS: 'on' }, now: NOW });

type Tool = 'cover' | 'qr';
const OUT: Record<Tool, string> = { cover: 'tools/og-image-generator.html', qr: 'tools/ai-qr-code-art.html' };
const PAGE_URL: Record<Tool, string> = { cover: 'https://linktocard.com/tools/og-image-generator', qr: 'https://linktocard.com/tools/ai-qr-code-art' };
const POST: Record<Tool, string> = { cover: '/api/ai/covers', qr: '/api/ai/qr' };
const STATE_KEY: Record<Tool, string> = { cover: 'ltc-ai-cover', qr: 'ltc-ai-qr' };
// Each look reads the most rows the server gives (LOOKUP-5, CHARGING-2): src/ai/storage.ts listAccountAssets clamps to 100.
const ASSETS = '/api/ai/assets?limit=100';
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

function aiConfig(freePreviews: boolean, credits: number, siteKey: string | null = null): Record<string, unknown> {
  return {
    enabled: true,
    turnstile_site_key: siteKey,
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
  from?: { history: FakeHistory; sessionStorage: FakeStorage; siblings?: boolean };
  /** What the tab's sessionStorage holds before the page opens. */
  storage?: Record<string, unknown>;
  /** The form is left as the browser restored it (a reload): not filled in. */
  blank?: boolean;
  /** Answers set before the script starts (a reloaded page looks up at once). */
  answers?: Array<[string, FetchAnswer | ((call: FetchCall) => FetchAnswer | Promise<FetchAnswer>)]>;
  /** What GET /api/me answers signed in (ME when not given). */
  me?: unknown;
  /** A stand-in for Cloudflare's Turnstile script (window.turnstile), with a site key in the config: the widget is drawn. */
  turnstile?: { render(slot: unknown, options: Record<string, unknown>): string; reset(id: string): void };
}

async function open(tool: Tool, { freePreviews = false, signedIn = true, credits = 1, search = '', from, storage, blank = false, answers = [], me = ME, turnstile }: OpenOptions = {}): Promise<Opened> {
  const html = (freePreviews ? withPreviews : paidOnly).pages.find((entry) => entry.outPath === OUT[tool])?.html;
  if (!html) throw new Error(`${OUT[tool]} is not built`);
  // The page before is gone (a reload, or another page): its timers (a lookup that lasts minutes, a frame's stall
  // check) go with it, as a browser drops them with the document, so they never reach this page's fetch.
  await settle();
  const now = Date.now();
  vi.clearAllTimers();
  // Clearing the timers also puts the fake clock back to where it started: the time goes on from where it was.
  vi.setSystemTime(now);
  const page = new FakePage(html, `${PAGE_URL[tool]}${search}`, from);
  for (const [key, value] of Object.entries(storage ?? {})) page.sessionStorage.setItem(key, JSON.stringify(value));
  page.answers.set('/api/config', { status: 200, body: { ai: aiConfig(freePreviews, credits, turnstile ? 'test-site-key' : null) } });
  if (turnstile) Object.assign(page.window, { turnstile });
  page.answers.set('/api/me', signedIn ? { status: 200, body: me } : { status: 401, body: { error: { code: 'unauthorized', message: 'Sign in.' } } });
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
const qrPreview = (backgroundId = hexId('9')): FetchAnswer => ({
  status: 200,
  body: { preview_id: hexId('2'), image_url: `${APP}/i/ai/${hexId('2')}.png`, width: 600, height: 600, verified: true, attempt: 1, encoded_url: 'https://example.com/menu', expires_at: at(86_400_000), background_id: backgroundId },
});
const PREVIEW: Record<Tool, string> = { cover: '/api/tools/ai/cover-preview', qr: '/api/tools/ai/qr-preview' };
const previewAnswer = (tool: Tool, backgroundId?: string): FetchAnswer => (tool === 'cover' ? coverPreview(backgroundId) : qrPreview(backgroundId));
const resultTitleOf = (tool: Tool): string => (tool === 'cover' ? 'Your cover' : 'Your QR code');
const scriptOf = (tool: Tool): ToolScript => (tool === 'cover' ? coverScript : qrScript);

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

/** Whether the lock holds a control: disabled, or, when it was tapped with the focus on it, aria-disabled (D1-PAGE-6). */
const held = (control: FakeElement): boolean => control.disabled || control.getAttribute('aria-disabled') === 'true';

/**
 * Lets the lookups after a lost answer (or on a reloaded page) run: each next timer, then whatever it started, until
 * the lock is released (the form's button is enabled again). The lookup lasts until the request cannot be running any
 * more (tools.lookupWaits), so this can pass about 6 minutes of fake time.
 */
async function passLookups(opened: Opened): Promise<void> {
  await settle();
  await settle();
  for (let step = 0; step < 100 && held(opened.$('ai-submit')); step += 1) {
    vi.advanceTimersToNextTimer();
    await settle();
    await settle();
    await settle();
  }
}

/** Lets only the first looks run (LOOKUP_WAITS_MS, 40 s), where the lookup used to end: the request may still be running. */
async function passFirstLooks(): Promise<void> {
  await settle();
  await settle();
  for (const wait of tools.LOOKUP_WAITS_MS) {
    vi.advanceTimersByTime(wait);
    await settle();
    await settle();
    await settle();
  }
}

/**
 * The number of looks of a whole lookup for a request tapped on a whole minute, as each test's first tap is (Date is
 * faked from NOW, a whole minute, and moves only with the fake timers).
 */
const LOOKS = tools.lookupWaits(NOW.getTime(), NOW.getTime()).length;
/** The number of looks of the whole lookup of the request recorded in the page's history entry. */
const looksOf = (opened: Opened): number => {
  const tapped = (record(opened) as { at: number }).at;
  return tools.lookupWaits(tapped, tapped).length;
};

const visibleText = (node: FakeElement): string => (node.hidden ? '' : node.textContent);
const record = (opened: Opened): unknown => (opened.page.history.state as Record<string, unknown> | null)?.ltcPaidRequest ?? null;
/** The note the page shows while it looks, for the request recorded in the page's history entry. */
const lookingNoteOf = (opened: Opened, script: ToolScript): string => script.lookingNote(tools.stillRunningUntil((record(opened) as { at: number }).at));

beforeEach(() => {
  // Date too, from a whole minute: the lookup's schedule (tools.lookupWaits) then depends on nothing but the test.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
  for (const name of ['document', 'location', 'fetch', 'window', 'history', 'sessionStorage']) Reflect.deleteProperty(globalThis, name);
});

describe('the words beside the paid button (finding 2)', () => {
  it('the sentences, with the count from config and singular or plural right', () => {
    // Without free previews (beside the form's button) there is no preview, so no "full" cover (FULL-COVER-PROD).
    expect(coverScript.chargeNote(1, false)).toBe('1 credit is used once the cover is made. Opening or downloading it is free.');
    expect(coverScript.chargeNote(1, false, true)).toBe('1 credit is used once the full cover is made. Opening or downloading it is free.');
    expect(coverScript.chargeNote(1, true)).toBe('Your cover is made and 1 credit was used. Opening or downloading it is free. Each new cover uses 1 more credit.');
    expect(coverScript.chargeNote(1, true, true)).toBe('Your cover is made and 1 credit was used. Opening or downloading it is free. A new cover gets a new background and uses 1 more credit.');
    expect(coverScript.chargeNote(2, false)).toBe('2 credits are used once the cover is made. Opening or downloading it is free.');
    expect(coverScript.chargeNote(2, true)).toBe('Your cover is made and 2 credits were used. Opening or downloading it is free. Each new cover uses 2 more credits.');
    expect(qrScript.chargeNote(1, false)).toBe('1 credit is used once the PNG and SVG are made, for both together. Downloading them is free.');
    expect(qrScript.chargeNote(1, true)).toBe('Your QR code is made and 1 credit was used, for the PNG and SVG together. Downloading them is free. Each new QR code uses 1 more credit.');
    expect(qrScript.chargeNote(1, true, true)).toBe('Your QR code is made and 1 credit was used, for the PNG and SVG together. Downloading them is free. Previews stay free; each new PNG and SVG uses 1 more credit.');
    expect(qrScript.chargeNote(2, true)).toBe('Your QR code is made and 2 credits were used, for the PNG and SVG together. Downloading them is free. Each new QR code uses 2 more credits.');
    expect(coverScript.LOOKING).toEqual({ label: 'Looking for it…', note: 'Looking in your account for a cover from your last request.' });
    expect(qrScript.LOOKING).toEqual({ label: 'Looking for it…', note: 'Looking in your account for a QR code from your last request.' });
    // The time in the dashboard's style (localTime, formatDateTime).
    // "At the latest" (the owner's choice of 2026-12-05, design line 19): the page may stop earlier (the early stop).
    expect(coverScript.lookingNote('Dec 4, 2026, 12:05 PM')).toBe('Looking in your account for a cover from your last request. It can still be made until Dec 4, 2026, 12:05 PM (your time), and this page keeps looking until then at the latest.');
    expect(qrScript.lookingNote('Dec 4, 2026, 12:05 PM')).toBe('Looking in your account for a QR code from your last request. It can still be made until Dec 4, 2026, 12:05 PM (your time), and this page keeps looking until then at the latest.');
    // A request that cannot be running any more: no time.
    expect(coverScript.lookingNote('')).toBe(coverScript.LOOKING.note);
    expect(qrScript.lookingNote('')).toBe(qrScript.LOOKING.note);
    expect(coverScript.foundNote(1)).toBe('We looked in your account for the cover of your last request: it was made and charged once (1 credit).');
    expect(qrScript.foundNote(1)).toBe('We looked in your account for the QR code of your last request: it was made and charged once (1 credit, for the PNG and SVG together).');
    expect(coverScript.foundNote(2)).toBe('We looked in your account for the cover of your last request: it was made and charged once (2 credits).');
    expect(coverScript.lostProblem(1)).toEqual({
      title: 'We could not tell whether your cover was made.',
      message: 'If it was, 1 credit was used and it is listed under Recent AI images in your dashboard. Look there before you try again.',
      action: { text: 'Open Recent AI images', href: '/dashboard#ai' },
    });
    expect(coverScript.lostProblem(1, true).message).toBe('If it was, 1 credit was used and it is listed under Recent AI images in your dashboard. Look there before you try again. The cover shown on this page is from an earlier request.');
    expect(qrScript.lostProblem(1, true)).toEqual({
      title: 'We could not tell whether your QR code was made.',
      message: 'If it was, 1 credit was used and it is listed under Recent AI images in your dashboard. Look there before you try again. The QR code shown on this page is from an earlier request.',
      action: { text: 'Open Recent AI images', href: '/dashboard#ai' },
    });
    // Two paid images with the reference of the last request (CHARGING-3, LOOKUP-4): the count and the credits they used.
    const two = [{ credits_used: 1 }, { credits_used: 1 }];
    expect(coverScript.severalProblem(two)).toEqual({
      title: 'Your last request made 2 covers.',
      message: 'Each was charged once: 2 credits in all. They are listed under Recent AI images in your dashboard.',
      action: { text: 'Open Recent AI images', href: '/dashboard#ai' },
    });
    expect(coverScript.severalProblem([{ credits_used: 1 }, { credits_used: 2 }, { credits_used: 1 }], true).message).toBe(
      'Each was charged once: 4 credits in all. They are listed under Recent AI images in your dashboard. The cover shown on this page is from an earlier request.',
    );
    expect(qrScript.severalProblem(two, true)).toEqual({
      title: 'Your last request made 2 QR codes.',
      message: 'Each was charged once, for its PNG and SVG together: 2 credits in all. They are listed under Recent AI images in your dashboard. The QR code shown on this page is from an earlier request.',
      action: { text: 'Open Recent AI images', href: '/dashboard#ai' },
    });
    // The plural (R14).
    expect(coverScript.lostProblem(2).message.startsWith('If it was, 2 credits were used and')).toBe(true);
    expect(qrScript.lostProblem(2).message.startsWith('If it was, 2 credits were used and')).toBe(true);
    expect(coverScript.readyStatus(1)).toBe('The cover is ready. 1 credit was used.');
    expect(coverScript.readyStatus(2)).toBe('The cover is ready. 2 credits were used.');
    expect(qrScript.readyStatus(1)).toBe('The QR code is ready. 1 credit was used, for the PNG and SVG together.');
    expect(coverScript.resultLabels(1)).toEqual({ buy: 'Get the cover (1 credit)', regenerate: 'New cover (1 credit)', direct: 'Make it now (1 credit)' });
    expect(qrScript.buyLabel(1)).toBe('Get the code (1 credit)');
    // The plural of the QR labels (R13).
    expect(qrScript.submitLabel(2, true, false)).toBe('Make the code (2 credits)');
    expect(qrScript.submitLabel(2, true, true)).toBe('Make another (2 credits)');
    expect(qrScript.buyLabel(2)).toBe('Get the code (2 credits)');
    expect(coverScript.coverTitleProblem(false)).toEqual({ title: 'Type the title for the cover.', message: 'The cover needs the title in the form.' });
    expect(AI.creditsPerImage).toBe(1);
  });

  it('every label of the paid form fits the form card on a 320 px phone (W320)', () => {
    // Measured in Chromium at 320 px with the self-hosted Inter (rollout/aifix/fix3/w320.cjs): the form card's content
    // box is 236 px; a .btn does not wrap, and a wider one stretches the fields past the card (the page scrolled 14 px
    // sideways with "Make the PNG and SVG (1 credit)", 292 px). Widths: "Make the cover (1 credit)" 231, "Make another
    // (1 credit)" 218, "Make the code (1 credit)" 226, "Sign in to make the cover" 235, "Sign in to make the code" 230;
    // with the busy spinner (24 px): "Making the cover…" 213, "Making the code…" 209, "Looking for it…" 182,
    // "Making the preview…" 230. The character counts below hold each to those words: a longer label is measured again.
    // The count is the one the pages get (GET /api/config credits_per_image is AI.creditsPerImage), so a change to it fails
    // here and is measured again: with 2 credits "Make the cover (2 credits)" is 26 characters, 243 px, 5 px past the box
    // (HOLD-7; rollout/r821/verify-hold/out/v7-320.txt).
    const cost = AI.creditsPerImage;
    const labels = {
      cover: [coverScript.submitLabel(cost, true, false), coverScript.submitLabel(cost, true, true), coverScript.submitLabel(cost, false, false)],
      qr: [qrScript.submitLabel(cost, true, false), qrScript.submitLabel(cost, true, true), qrScript.submitLabel(cost, false, false)],
    };
    expect(labels).toEqual({
      cover: ['Make the cover (1 credit)', 'Make another (1 credit)', 'Sign in to make the cover'],
      qr: ['Make the code (1 credit)', 'Make another (1 credit)', 'Sign in to make the code'],
    });
    for (const label of [...labels.cover, ...labels.qr]) expect(label.length, label).toBeLessThanOrEqual(25);
    // The paid buttons of the result card (free previews: staging, and production once it has Turnstile keys), whose
    // content box is 236 px at 320 px too (W320-RESULT-CARD; rollout/aifix/fx/labels.cjs): before, "Get the PNG and SVG
    // (1 credit)" (277 px) and "Sign in to get the PNG and SVG" (280 px) widened the QR result past its border and the
    // page scrolled sideways; "Get the full cover (1 credit)" 244, "New background (1 credit)" 244 and "Sign in to get
    // the full cover" 247 ran into the card's padding. Now: "Get the cover (1 credit)" 216, "New cover (1 credit)" 195,
    // "Sign in to get the cover" 218, "Get the code (1 credit)" 211, "Sign in to get the code" 213; with 2 credits
    // "Get the cover (2 credits)" 228. The rate-limited button is a .btn-sm in the alert (194 px there): "Make the full
    // cover without a preview (1 credit)" was 343 px and the page 427 px wide; "Make it now (1 credit)" is 172.
    const result = [coverScript.resultLabels(cost).buy, coverScript.resultLabels(cost).regenerate, qrScript.buyLabel(cost)];
    expect(result).toEqual(['Get the cover (1 credit)', 'New cover (1 credit)', 'Get the code (1 credit)']);
    for (const label of result) expect(label.length, label).toBeLessThanOrEqual(24);
    expect(coverScript.resultLabels(cost).direct).toBe('Make it now (1 credit)');
    expect(coverScript.resultLabels(cost).direct.length).toBeLessThanOrEqual(22);
    for (const build of [paidOnly, withPreviews]) {
      const html = (tool: Tool): string => build.pages.find((entry) => entry.outPath === OUT[tool])?.html ?? '';
      expect(html('cover')).toContain('<a class="btn btn-primary" id="ai-signin" href="/login">Sign in to get the cover</a>');
      expect(html('cover')).toContain('<button class="btn btn-primary" id="ai-buy" type="button" aria-describedby="ai-credits" hidden autocomplete="off">Get the cover</button>');
      expect(html('cover')).toContain('<button class="btn btn-secondary" id="ai-regenerate" type="button" aria-describedby="ai-final-note" autocomplete="off">New cover</button>');
      expect(html('qr')).toContain('<a class="btn btn-primary" id="ai-signin" href="/login">Sign in to get the code</a>');
      expect(html('qr')).toContain('<button class="btn btn-primary" id="ai-buy" type="button" aria-describedby="ai-credits" hidden autocomplete="off">Get the code</button>');
    }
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
    for (const [name, end] of [['async function paidCover(', '/* Game images'], ['async function paidGame(', 'async function replayedGame('], ['async function paidQr(', '/* Uploads']] as const) {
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
    // The status line says the credit too (A11Y-LOOKUP-END).
    expect($('ai-status').textContent).toBe('The cover is ready. 1 credit was used.');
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
    expect(visibleText(opened.$('ai-charge-note'))).toBe('2 credits are used once the cover is made. Opening or downloading it is free.');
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
    // The note describes the paid button for a screen reader (R3b).
    expect(submit.getAttribute('aria-describedby')).toBe('ai-charge-note');
    opened.page.answers.set(POST.qr, qrAnswer());
    await tapSubmit(opened);
    expect(opened.posts()).toHaveLength(1);
    expect(opened.$('ai-status').textContent).toBe('The QR code is ready. 1 credit was used, for the PNG and SVG together.');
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
    expect($('ai-credits').textContent).toBe('1 credit is used once the full cover is made. Opening or downloading it is free. You have 5 credits for AI images. On the Free plan, top-up images pay for them; the monthly images do not.');
    expect($('ai-buy').textContent).toBe('Get the cover (1 credit)');
    // Each paid button of the result is described by the note beside it (A11Y-LOOKUP-END).
    expect($('ai-buy').getAttribute('aria-describedby')).toBe('ai-credits');
    page.answers.set(POST.cover, coverAnswer());
    await tap($('ai-buy'));
    expect(opened.posts()).toHaveLength(1);
    expect(JSON.parse(String(opened.posts()[0]?.init?.body)).background_id).toBe(hexId('9'));
    expect($('ai-status').textContent).toBe('The cover is ready. 1 credit was used.');
    expect($('ai-regenerate').hidden).toBe(false);
    expect($('ai-regenerate').textContent).toBe('New cover (1 credit)');
    expect($('ai-regenerate').getAttribute('aria-describedby')).toBe('ai-final-note');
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
    expect($('ai-buy').textContent).toBe('Get the code (1 credit)');
    expect($('ai-buy').getAttribute('aria-describedby')).toBe('ai-credits');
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
    // The busy control says so to a screen reader (L13), and the status line says what is made (FULL-COVER-PROD).
    expect($('ai-submit').getAttribute('aria-busy')).toBe('true');
    expect($('ai-status').textContent).toBe('Making the cover.');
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
    expect($('ai-submit').hasAttribute('aria-busy')).toBe(false);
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
    expect($('ai-regenerate').getAttribute('aria-busy')).toBe('true');
    expect($('ai-status').textContent).toBe('Making the full cover.');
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
    expect($('ai-submit').getAttribute('aria-busy')).toBe('true');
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
      // The preview, the paid request and the lookup on a reloaded page (the last two give focus back after a problem);
      // the cover page then shows a problem of the check that came while the lock was held (released()). Each puts back
      // every line that states the balance (accountShown: the form's note, and the preview's line if it is on screen).
      expect(source.match(/finally \{\n\s+lock\.release\(\);\n\s+accountShown\(\);\n(\s+released\(\);\n)?(\s+refocus\?\.focus\(\);\n)?\s+\}/g)?.length, file).toBe(3);
      expect(source, file).not.toMatch(/setBusy\((control|submit|buy|regenerate), true/);
    }
  });

  it('bulk covers: one paid start control, disabled at once by its own tap (no other control starts a batch), and the form sent again while a start runs does nothing (CHG-1)', () => {
    const bulk = read('site/public/assets/js/ai-bulk.js');
    expect(bulk.match(/request\(API\.batches, \{ method: 'POST'/g)).toHaveLength(1);
    const handler = bulk.slice(bulk.indexOf("form.addEventListener('submit', async () => {"), bulk.indexOf('setBusy(submit, true'));
    expect(handler).not.toContain('await');
    expect(handler).toContain('if (starting) return;');
    expect(handler.indexOf('if (starting) return;')).toBeLessThan(handler.indexOf('errorBox.hidden = true;'));
    expect(handler).toContain('starting = true;');
  });
});

describe('a paid request whose outcome is open (finding 2: never a second charge for the same image)', () => {
  it('outcomeUnknown: only no answer, an answer that is not ours, internal_error or an unreadable 2xx leave it open', () => {
    const made = (body: unknown): boolean => typeof (body as { url?: unknown } | null)?.url === 'string';
    expect(tools.outcomeUnknown({ ok: false, status: 0, body: null }, made)).toBe(true);
    for (const status of [502, 503, 504, 520, 524]) expect(tools.outcomeUnknown({ ok: false, status, body: null }, made), String(status)).toBe(true);
    expect(tools.outcomeUnknown({ ok: false, status: 500, body: { error: { code: 'internal_error', message: 'Unexpected error.' } } }, made)).toBe(true);
    // A 500 without our error code (a page of the network in front, such as a Cloudflare error page): open too (F8).
    expect(tools.outcomeUnknown({ ok: false, status: 500, body: null }, made)).toBe(true);
    expect(tools.outcomeUnknown({ ok: false, status: 500, body: { message: 'not ours' } }, made)).toBe(true);
    expect(tools.outcomeUnknown({ ok: true, status: 200, body: null }, made)).toBe(true);
    // A readable 2xx without the image (a proxy's, or one cut short) is open too, not a cover with no address (F9).
    expect(tools.outcomeUnknown({ ok: true, status: 200, body: {} }, made)).toBe(true);
    expect(tools.outcomeUnknown({ ok: true, status: 200, body: { url: 'u' } }, made)).toBe(false);
    for (const code of ['ai_timeout', 'ai_unavailable', 'ai_busy', 'content_flagged', 'unclean_output', 'render_failed', 'ai_credits_required', 'quota_exceeded', 'rate_limited', 'invalid_request', 'not_found', 'not_configured']) {
      expect(tools.outcomeUnknown({ ok: false, status: 503, body: { error: { code } } }, made), code).toBe(false);
    }
    // A 4xx that is not ours (a proxy's 408, a page of Cloudflare's edge) says nothing of what the Worker did: open too
    // (P1, review of 2e45073; tests/node/ai-unclear-answers.test.ts).
    expect(tools.outcomeUnknown({ ok: false, status: 403, body: null }, made)).toBe(true);
    expect(tools.outcomeUnknown({ ok: false, status: 408, body: null }, made)).toBe(true);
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
    // While it looks: the tapped button and the note say so, with the time until which the request can still run;
    // the hidden status line too.
    expect($('ai-submit').disabled).toBe(true);
    expect($('ai-submit').textContent).toBe(coverScript.LOOKING.label);
    const tappedAt = (record(opened) as { at: number }).at;
    expect(tools.stillRunningUntil(tappedAt)).toBe(tools.localTime(new Date(tools.paidRequestEnd(tappedAt)).toISOString()));
    expect(visibleText($('ai-charge-note'))).toBe(coverScript.lookingNote(tools.stillRunningUntil(tappedAt)));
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
    // The status line says it is ready and what it took (R12).
    expect($('ai-status').textContent).toBe('The cover is ready. 1 credit was used.');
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

  it('cover, a 502 that is not ours and nothing found: no paid button while the request may still run; then the visitor is sent to Recent AI images, with no claim that nothing was charged', async () => {
    const opened = await open('cover');
    const { $, page } = opened;
    page.answers.set(ASSETS, { status: 200, body: { assets: [asset(hexId('a'), 'cover', at(-3_600_000))] } });
    page.answers.set(POST.cover, { status: 502, badJson: true });
    await tapSubmit(opened);
    // 40 s on, where the lookup used to give up and offer "Make the cover (1 credit)" again (RETAP-WHILE-PENDING): the
    // request can still run for minutes and be charged, so the page keeps looking, every paid control locked.
    await passFirstLooks();
    expect(opened.lookups()).toHaveLength(tools.LOOKUP_WAITS_MS.length);
    expect($('ai-submit').disabled).toBe(true);
    expect($('ai-submit').textContent).toBe(coverScript.LOOKING.label);
    expect(visibleText($('ai-charge-note'))).toBe(lookingNoteOf(opened, coverScript));
    expect($('ai-error').hidden).toBe(true);
    expect(record(opened)).toMatchObject({ tool: 'cover', ref: opened.refOf() });
    await passLookups(opened);
    expect(opened.posts()).toHaveLength(1);
    expect(opened.lookups()).toHaveLength(LOOKS);
    const error = $('ai-error');
    expect(error.hidden).toBe(false);
    const problem = coverScript.lostProblem(1);
    expect(error.textContent).toBe(`${problem.title} ${problem.message} ${problem.action?.text}`);
    expect(error.querySelector('a')?.getAttribute('href')).toBe('/dashboard#ai');
    expect(error.textContent).not.toMatch(/nothing was charged|try again in|wait a minute|few minutes/i);
    // The role=alert box says it; the status line does not say it twice (A11Y-LOOKUP-END).
    expect(error.getAttribute('role')).toBe('alert');
    expect($('ai-status').textContent).toBe('');
    expect($('ai-result').hidden).toBe(true);
    // Not made as far as the page knows: the button makes the first cover, and the note is the charge note again.
    expect($('ai-submit').textContent).toBe('Make the cover (1 credit)');
    expect($('ai-submit').disabled).toBe(false);
    expect(visibleText($('ai-charge-note'))).toBe(coverScript.chargeNote(1, false));
    // Focus goes back to the button that was tapped (it was disabled while the page looked).
    expect(page.activeElement).toBe($('ai-submit'));
    // The request cannot be running any more: its record goes.
    expect(record(opened)).toBeNull();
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
    expect(visibleText($('ai-charge-note'))).toBe(lookingNoteOf(opened, qrScript));
    // The hidden status line says what the page does (R10).
    expect($('ai-status').textContent).toBe('Checking whether the QR code was made.');
    await passLookups(opened);
    expect(opened.posts()).toHaveLength(1);
    expect($('ai-result-title').textContent).toBe('Your QR code');
    expect($('ai-verified').textContent).toBe(`${qrScript.foundNote(1)} 2048 × 2048 PNG, kept until you delete it in the dashboard. On the Free plan it carries the corner mark.`);
    expect($('ai-status').textContent).toBe('The QR code is ready. 1 credit was used, for the PNG and SVG together.');
    expect($('ai-png').getAttribute('href')).toBe(png.url);
    expect($('ai-svg').getAttribute('href')).toBe(svg.url);
    expect($('ai-submit').textContent).toBe('Make another (1 credit)');

    const lost = await open('qr');
    // A code of another request (another tab, the API) is not this one's.
    lost.page.answers.set(ASSETS, { status: 200, body: { assets: [asset(hexId('b'), 'qr', at(2_000), { request_ref: '0'.repeat(32) }), asset(hexId('c'), 'qr', at(2_000))] } });
    lost.page.answers.set(POST.qr, { status: 503, badJson: true });
    await tapSubmit(lost);
    const lostLooks = looksOf(lost);
    // Nothing found in the first 40 s: the request may still be running, so the record stays and nothing paid is
    // offered (P15, RETAP-WHILE-PENDING).
    await passFirstLooks();
    expect(record(lost)).toMatchObject({ tool: 'qr', ref: lost.refOf() });
    expect(lost.$('ai-submit').disabled).toBe(true);
    expect(lost.$('ai-submit').textContent).toBe(qrScript.LOOKING.label);
    await passLookups(lost);
    expect(lost.lookups()).toHaveLength(lostLooks);
    expect(qrScript.lostProblem(1).title).toBe('We could not tell whether your QR code was made.');
    expect(lost.$('ai-error').textContent).toBe(`${qrScript.lostProblem(1).title} ${qrScript.lostProblem(1).message} Open Recent AI images`);
    expect(lost.$('ai-status').textContent).toBe('');
    expect(lost.$('ai-submit').textContent).toBe('Make the code (1 credit)');
    expect(lost.$('ai-submit').disabled).toBe(false);
    expect(lost.page.activeElement).toBe(lost.$('ai-submit'));
    expect(record(lost)).toBeNull();
  });
});

describe('a reload of the entry, or Back or Forward to it, while a paid request runs (RELOAD-DOUBLE-CHARGE)', () => {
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
    expect(visibleText(second.$('ai-charge-note'))).toBe(lookingNoteOf(second, coverScript));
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

  it('not found while the request may still run: the page keeps looking with no paid button, the record stays, and the next reload looks again and finds it', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const script = tool === 'cover' ? coverScript : qrScript;
      const first = await open(tool);
      first.page.answers.set(POST[tool], () => later<FetchAnswer>().promise);
      await tapSubmit(first);
      const ref = first.refOf();
      const second = await reopen(first);
      await passFirstLooks();
      expect(second.lookups(), tool).toHaveLength(tools.LOOKUP_WAITS_MS.length);
      expect(second.$('ai-submit').disabled, tool).toBe(true);
      expect(second.$('ai-submit').textContent, tool).toBe(script.LOOKING.label);
      expect(second.$('ai-error').hidden, tool).toBe(true);
      expect(record(second), tool).toMatchObject({ ref });
      // Reloaded again while it still looks: the same lookup, and this time the image is listed (charged to the plan's
      // monthly images, as a Starter or Pro account's are: F1-PLAN-ROW-NEVER-TESTED).
      const png = asset(hexId('b'), tool, at(70_000), { request_ref: ref, charged_to: 'plan', credits_used: 1 });
      const third = await reopen(second, { answers: [[ASSETS, { status: 200, body: { assets: [png] } }]] });
      await passLookups(third);
      expect(third.$('ai-result-title').textContent, tool).toBe(tool === 'cover' ? 'Your cover' : 'Your QR code');
      expect((tool === 'cover' ? third.$('ai-expires') : third.$('ai-verified')).textContent.startsWith(script.foundNote(1)), tool).toBe(true);
      expect(record(third), tool).toBeNull();
      expect([first, second, third].flatMap((opened) => opened.posts()), tool).toHaveLength(1);
    }
  });

  it('a reloaded page that finds nothing by the time the request cannot be running: the dashboard problem, then the paid button (P23)', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const script = tool === 'cover' ? coverScript : qrScript;
      const first = await open(tool);
      first.page.answers.set(POST[tool], () => later<FetchAnswer>().promise);
      await tapSubmit(first);
      const second = await reopen(first);
      const looks = looksOf(second);
      await passLookups(second);
      expect(second.lookups(), tool).toHaveLength(looks);
      const problem = script.lostProblem(1);
      expect(second.$('ai-error').textContent, tool).toBe(`${problem.title} ${problem.message} ${problem.action?.text}`);
      expect(second.$('ai-status').textContent, tool).toBe('');
      expect(second.page.activeElement, tool).toBe(second.$('ai-submit'));
      expect(second.$('ai-submit').disabled, tool).toBe(false);
      expect(second.$('ai-submit').textContent, tool).toBe(tool === 'cover' ? 'Make the cover (1 credit)' : 'Make the code (1 credit)');
      expect(visibleText(second.$('ai-charge-note')), tool).toBe(script.chargeNote(1, false));
      expect(record(second), tool).toBeNull();
    }
  });

  it('a request that cannot be running any more and is not listed: one look, the dashboard problem, and the record goes (cover, and QR: P13, P17)', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const script = tool === 'cover' ? coverScript : qrScript;
      const first = await open(tool);
      first.page.answers.set(POST[tool], () => later<FetchAnswer>().promise);
      await tapSubmit(first);
      const state = first.page.history.state as { ltcPaidRequest: { at: number } };
      // Tapped so long ago that the window, rounded up to the minute, has passed.
      first.page.history.replaceState({ ltcPaidRequest: { ...state.ltcPaidRequest, at: Date.now() - tools.PAID_REQUEST_MAX_MS - tools.PAID_REQUEST_REACH_MS - 60_000 } }, '');
      const second = await reopen(first);
      // No time in the note: the request cannot be running any more.
      expect(visibleText(second.$('ai-charge-note')), tool).toBe(script.LOOKING.note);
      await passLookups(second);
      expect(second.lookups(), tool).toHaveLength(1);
      expect(second.$('ai-error').textContent.startsWith(script.lostProblem(1).title), tool).toBe(true);
      expect(record(second), tool).toBeNull();
      expect(second.$('ai-submit').textContent, tool).toBe(tool === 'cover' ? 'Make the cover (1 credit)' : 'Make the code (1 credit)');
    }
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
    expect(again.$('ai-buy').textContent).toBe('Get the cover (1 credit)');
    expect(again.lookups()).toHaveLength(0);
  });

  it('QR: a resumed preview (?resume=1) being bought is not offered again after a reload; a definite refusal puts it back (P19, P20)', async () => {
    const savedQrPreview = () => ({
      preview: { preview_id: hexId('2'), image_url: `${APP}/i/ai/${hexId('2')}.png`, width: 600, height: 600, verified: true, attempt: 1, encoded_url: 'https://example.com/menu', expires_at: new Date(Date.now() + 86_400_000).toISOString(), background_id: hexId('7'), values: { url: 'https://example.com/menu', style: 'editorial', palette: [] } },
    });
    const first = await open('qr', { freePreviews: true, search: '?resume=1', storage: { [STATE_KEY.qr]: savedQrPreview() } });
    expect(first.$('ai-result-title').textContent).toBe('Preview');
    first.page.answers.set(POST.qr, () => later<FetchAnswer>().promise);
    await tap(first.$('ai-buy'));
    expect(JSON.parse(String(first.posts()[0]?.init?.body)).background_id).toBe(hexId('7'));
    // The preview is gone from the tab's memory while it is being bought.
    expect(first.page.sessionStorage.getItem(STATE_KEY.qr)).toBeNull();
    // Reloaded while it runs, and nothing found by the time it cannot be running: the preview is not offered again.
    const second = await reopen(first, { freePreviews: true });
    expect(second.$('ai-buy').hidden).toBe(true);
    await passLookups(second);
    expect(second.$('ai-error').textContent.startsWith(qrScript.lostProblem(1).title)).toBe(true);
    expect(second.$('ai-result').hidden).toBe(true);
    expect(second.page.sessionStorage.getItem(STATE_KEY.qr)).toBeNull();

    // Refused (nothing made): the preview is kept for the next try, and nothing is left to look up.
    const refused = await open('qr', { freePreviews: true, search: '?resume=1', storage: { [STATE_KEY.qr]: savedQrPreview() } });
    refused.page.answers.set(POST.qr, { status: 402, body: { error: { code: 'ai_credits_required', message: 'm' } } });
    await tap(refused.$('ai-buy'));
    const kept = JSON.parse(String(refused.page.sessionStorage.getItem(STATE_KEY.qr))) as { preview?: { background_id?: string; values?: { url?: string } } };
    expect(kept.preview?.background_id).toBe(hexId('7'));
    expect(kept.preview?.values?.url).toBe('https://example.com/menu');
    expect(record(refused)).toBeNull();
    const again = await reopen(refused, { freePreviews: true });
    expect(again.$('ai-result-title').textContent).toBe('Preview');
    expect(again.$('ai-buy').textContent).toBe('Get the code (1 credit)');
    expect(again.lookups()).toHaveLength(0);
  });
});

describe('the image frame is never blank (finding 3), and never waits on a stuck download (production test of 2026-12-05)', () => {
  type FrameImage = FakeElement & { onload?: () => void; onerror?: () => void };
  function frameOf(tool: Tool, build = paidOnly): { image: FrameImage; line: FakeElement; status: FakeElement; frame: Frame } {
    const html = build.pages.find((entry) => entry.outPath === OUT[tool])?.html ?? '';
    const page = new FakePage(html, PAGE_URL[tool]);
    Object.assign(globalThis, { document: page.document });
    const image = page.document.getElementById('ai-image') as FrameImage;
    const line = page.document.getElementById('ai-image-status') as FakeElement;
    const status = page.document.getElementById('ai-status') as FakeElement;
    // What the page's role=status line says when the frame shows its image (the page sets it: readyStatus).
    status.textContent = 'The cover is ready. 1 credit was used.';
    return { image, line, status, frame: tools.imageFrame(image, line, { status }) };
  }
  const SRC = `${APP}/i/ai/${hexId('c')}.png`;
  const SLOW = 'The image is slow to load. Load it again Open the image';
  const FAILED = 'The image did not load. Load it again Open the image';
  const button = (line: FakeElement): FakeElement | null => line.querySelector('button');
  const link = (line: FakeElement): FakeElement | null => line.querySelector('a');
  // The frame's own timers only: every test starts with none (an earlier test's frame is gone with its page).
  beforeEach(() => vi.clearAllTimers());

  it('the line is in the frame of both tools, in both builds, hidden until a script shows it; the only style change lays it over the image', () => {
    for (const build of [paidOnly, withPreviews]) {
      for (const tool of ['cover', 'qr'] as const) {
        const html = build.pages.find((entry) => entry.outPath === OUT[tool])?.html ?? '';
        expect(html, tool).toMatch(/<div class="ai-frame ai-frame-(cover|square)"><img id="ai-image" alt="" hidden><p class="hint" id="ai-image-status" hidden><\/p><\/div>/);
      }
    }
    const css = read('site/public/assets/css/ai-tools.css');
    // The frame's rules are as they were.
    expect(css).toContain('.ai-frame { display: grid; place-items: center; overflow: hidden; border: 2px solid var(--ink); border-radius: 0.75rem; background: var(--paper-2); }');
    expect(css).toContain('.ai-frame img { display: block; width: 100%; height: auto; }');
    expect(css).toContain('.ai-frame-cover { aspect-ratio: 1200 / 630; }');
    expect(css).toContain('.ai-frame-square { aspect-ratio: 1; max-width: 32rem; }');
    // The overlay: the image and the line share the frame's one cell, and the line over a shown image gets a surface to
    // be read on. A frame with no image shown (the line alone) looks as it did.
    expect(css).toContain('.ai-frame > img, .ai-frame > .hint { grid-area: 1 / 1; }');
    expect(css).toContain('.ai-frame > img:not([hidden]) + .hint { margin: var(--space-3); padding: var(--space-2) var(--space-3); border-radius: 0.5rem; background: var(--surface); }');
    expect(css).not.toContain('ai-image-status');
  });

  it('the times are those of the plan: one more try 1.5 s after an error, "slow" at 8 s, the download cancelled at 30 s', () => {
    expect(tools.IMAGE_RETRY_MS).toBe(1500);
    expect(tools.IMAGE_SLOW_MS).toBe(8000);
    expect(tools.IMAGE_GIVE_UP_MS).toBe(30_000);
  });

  it('loading: the image shows as it arrives, with "Loading the image…" laid over it; on load the line goes and no timer is left', () => {
    const { image, line, status, frame } = frameOf('cover');
    frame.show(SRC, 'Your cover', 1200, 630);
    expect(image.hidden).toBe(false);
    expect(image.src).toBe(SRC);
    expect(line.hidden).toBe(false);
    expect(line.textContent).toBe('Loading the image…');
    expect(button(line)).toBeNull();
    // The page's own words stay in the role=status line: the frame says nothing while it simply loads.
    expect(status.textContent).toBe('The cover is ready. 1 credit was used.');
    expect(vi.getTimerCount()).toBe(2);
    image.onload?.();
    expect(image.hidden).toBe(false);
    expect(line.hidden).toBe(true);
    expect(line.textContent).toBe('');
    expect(status.textContent).toBe('The cover is ready. 1 credit was used.');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('no controls at 7,999 ms; at 8,000 ms "slow", with "Load it again" and "Open the image", said out loud; the download goes on, and a late load clears both', () => {
    const { image, line, status, frame } = frameOf('qr');
    frame.show(SRC, 'Your QR code', 2048, 2048);
    vi.advanceTimersByTime(tools.IMAGE_SLOW_MS - 1);
    expect(line.textContent).toBe('Loading the image…');
    expect(button(line)).toBeNull();
    expect(link(line)).toBeNull();
    expect(status.textContent).toBe('The cover is ready. 1 credit was used.');
    vi.advanceTimersByTime(1);
    expect(line.textContent).toBe(SLOW);
    expect(button(line)?.getAttribute('type')).toBe('button');
    expect(button(line)?.textContent).toBe('Load it again');
    // A fresh query, so that the link never joins the download that is slow (the route reads the path only).
    expect(link(line)?.getAttribute('href')).toBe(`${SRC}?open=1`);
    expect(status.textContent).toBe('The image is slow to load.');
    // Not cancelled: a 1.6 MB QR code takes 12 s at 1 Mbit/s.
    expect(image.src).toBe(SRC);
    expect(image.hidden).toBe(false);
    image.onload?.();
    expect(line.hidden).toBe(true);
    expect(image.hidden).toBe(false);
    // "slow" is no longer true once the image is there: the status line the frame wrote is emptied.
    expect(status.textContent).toBe('');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('at 30,000 ms the download is cancelled (the src attribute removed), and the line says it did not load, with both controls; a stray event of it changes nothing', () => {
    const { image, line, status, frame } = frameOf('cover');
    frame.show(SRC, 'Your cover', 1200, 630);
    vi.advanceTimersByTime(tools.IMAGE_GIVE_UP_MS - 1);
    expect(line.textContent).toBe(SLOW);
    expect(image.getAttribute('src')).toBe(SRC);
    vi.advanceTimersByTime(1);
    expect(image.getAttribute('src')).toBeNull();
    expect(image.src).toBe('');
    expect(image.hidden).toBe(true);
    expect(line.textContent).toBe(FAILED);
    expect(link(line)?.getAttribute('href')).toBe(`${SRC}?open=2`);
    expect(status.textContent).toBe('The image did not load.');
    expect(vi.getTimerCount()).toBe(0);
    image.onerror?.();
    image.onload?.();
    expect(image.hidden).toBe(true);
    expect(line.textContent).toBe(FAILED);
    expect(status.textContent).toBe('The image did not load.');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('an error: one more try 1.5 s later with ?retry=1; a second error at once says it did not load, with both controls, out loud, and leaves no timer', () => {
    const { image, line, status, frame } = frameOf('qr');
    frame.show(SRC, 'Your QR code', 2048, 2048);
    image.onerror?.();
    // The broken image is not shown while the next try waits.
    expect(image.hidden).toBe(true);
    expect(line.textContent).toBe('Loading the image…');
    vi.advanceTimersByTime(tools.IMAGE_RETRY_MS - 1);
    expect(image.src).toBe(SRC);
    vi.advanceTimersByTime(1);
    expect(image.src).toBe(`${SRC}?retry=1`);
    expect(image.hidden).toBe(false);
    expect(status.textContent).toBe('The cover is ready. 1 credit was used.');
    image.onerror?.();
    expect(line.hidden).toBe(false);
    expect(line.textContent).toBe(FAILED);
    expect(link(line)?.getAttribute('href')).toBe(`${SRC}?open=1`);
    expect(image.hidden).toBe(true);
    expect(status.textContent).toBe('The image did not load.');
    expect(vi.getTimerCount()).toBe(0);
    // A failure is final until the visitor asks again: 30 s later nothing has changed (I1).
    vi.advanceTimersByTime(tools.IMAGE_GIVE_UP_MS);
    expect(line.textContent).toBe(FAILED);
    expect(status.textContent).toBe('The image did not load.');
    // The route reads the file name from the path only, so the queries change nothing on the server.
    const route = read('src/routes/images.ts');
    expect(route).toContain("const served = await findServedAsset(c.env, c.req.param('file'), Date.now(), !head && !conditional);");
  });

  it('an error, then the second try loads: the image shows, the line goes, no timer is left', () => {
    const { image, line, frame } = frameOf('cover');
    frame.show(SRC, 'Your cover', 1200, 630);
    image.onerror?.();
    vi.advanceTimersByTime(tools.IMAGE_RETRY_MS);
    image.onload?.();
    expect(image.hidden).toBe(false);
    expect(line.hidden).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('"Load it again" starts over: the download is cancelled, a fresh ?retry=N is loaded, and the times run from the tap, with one more automatic try', () => {
    const { image, line, status, frame } = frameOf('cover');
    frame.show(SRC, 'Your cover', 1200, 630);
    vi.advanceTimersByTime(tools.IMAGE_SLOW_MS);
    expect(line.textContent).toBe(SLOW);
    const removed: string[] = [];
    const original = image.removeAttribute.bind(image);
    image.removeAttribute = (name: string) => {
      removed.push(`${name}:${image.getAttribute(name)}`);
      original(name);
    };
    void button(line)?.click();
    // The slow download is cancelled before the new one starts.
    expect(removed).toEqual([`src:${SRC}`]);
    expect(image.src).toBe(`${SRC}?retry=1`);
    expect(image.hidden).toBe(false);
    expect(line.textContent).toBe('Loading the image…');
    expect(button(line)).toBeNull();
    // What the status line said ("slow") is no longer so: it says what the line says.
    expect(status.textContent).toBe('Loading the image…');
    // The times from the tap: no controls at 7,999 ms, "slow" at 8,000 ms, the cancel at 30,000 ms.
    vi.advanceTimersByTime(tools.IMAGE_SLOW_MS - 1);
    expect(line.textContent).toBe('Loading the image…');
    vi.advanceTimersByTime(1);
    expect(line.textContent).toBe(SLOW);
    expect(link(line)?.getAttribute('href')).toBe(`${SRC}?open=2`);
    vi.advanceTimersByTime(tools.IMAGE_GIVE_UP_MS - tools.IMAGE_SLOW_MS - 1);
    expect(image.src).toBe(`${SRC}?retry=1`);
    vi.advanceTimersByTime(1);
    expect(image.getAttribute('src')).toBeNull();
    expect(line.textContent).toBe(FAILED);
    expect(vi.getTimerCount()).toBe(0);
    // Again, from the failure: a first error gets its one more try (with a query not used before), a second fails.
    void button(line)?.click();
    expect(image.src).toBe(`${SRC}?retry=2`);
    image.onerror?.();
    vi.advanceTimersByTime(tools.IMAGE_RETRY_MS);
    expect(image.src).toBe(`${SRC}?retry=3`);
    image.onerror?.();
    expect(line.textContent).toBe(FAILED);
    expect(vi.getTimerCount()).toBe(0);
    // And once more, which loads: the line goes, the status line the frame wrote is emptied, no timer is left.
    void button(line)?.click();
    expect(image.src).toBe(`${SRC}?retry=4`);
    image.onload?.();
    expect(line.hidden).toBe(true);
    expect(image.hidden).toBe(false);
    expect(status.textContent).toBe('');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('"Open the image" never joins an earlier download: a new ?open=N each time it is drawn, and each time it is followed', () => {
    const { image, line, frame } = frameOf('qr');
    frame.show(SRC, 'Your QR code', 2048, 2048);
    vi.advanceTimersByTime(tools.IMAGE_SLOW_MS);
    expect(link(line)?.getAttribute('href')).toBe(`${SRC}?open=1`);
    void link(line)?.fire('click');
    expect(link(line)?.getAttribute('href')).toBe(`${SRC}?open=2`);
    void link(line)?.fire('click');
    expect(link(line)?.getAttribute('href')).toBe(`${SRC}?open=3`);
    vi.advanceTimersByTime(tools.IMAGE_GIVE_UP_MS - tools.IMAGE_SLOW_MS);
    expect(link(line)?.getAttribute('href')).toBe(`${SRC}?open=4`);
    // The image being shown keeps its own address.
    expect(image.getAttribute('src')).toBeNull();
  });

  it('a page whose status line has said something else since: the frame does not empty it', () => {
    const { image, line, status, frame } = frameOf('cover');
    frame.show(SRC, 'Your cover', 1200, 630);
    vi.advanceTimersByTime(tools.IMAGE_SLOW_MS);
    expect(status.textContent).toBe('The image is slow to load.');
    status.textContent = 'Making the cover…';
    image.onload?.();
    expect(line.hidden).toBe(true);
    expect(status.textContent).toBe('Making the cover…');
  });

  it('a second image into a frame that shows one: the shown one is taken away at once, the line says it loads, and "slow" links the new file (I10)', () => {
    const { image, line, status, frame } = frameOf('cover');
    frame.show(`${APP}/i/ai/${hexId('1')}.png`, 'Your cover', 1200, 630);
    image.onload?.();
    expect(image.hidden).toBe(false);
    // "Make another", or the full cover after a preview: the frame shows a loaded image when the next one comes.
    const removed: string[] = [];
    const original = image.removeAttribute.bind(image);
    image.removeAttribute = (name: string) => {
      removed.push(`${name}:${image.getAttribute(name)}`);
      original(name);
    };
    frame.show(SRC, 'Your cover', 1200, 630);
    expect(removed).toEqual([`src:${APP}/i/ai/${hexId('1')}.png`]);
    expect(image.src).toBe(SRC);
    expect(visibleText(line)).toBe('Loading the image…');
    vi.advanceTimersByTime(tools.IMAGE_SLOW_MS);
    expect(line.textContent).toBe(SLOW);
    expect(link(line)?.getAttribute('href')).toBe(`${SRC}?open=1`);
    expect(status.textContent).toBe('The image is slow to load.');
  });

  it("a new image replaces the one before: the old one's events and timers change nothing", () => {
    const { image, line, frame } = frameOf('cover');
    frame.show(`${APP}/i/ai/${hexId('1')}.png`, 'Preview', 600, 315);
    const oldLoad = image.onload;
    const oldError = image.onerror;
    vi.advanceTimersByTime(tools.IMAGE_SLOW_MS - 1000);
    frame.show(SRC, 'Your cover', 1200, 630);
    oldLoad?.();
    oldError?.();
    expect(line.textContent).toBe('Loading the image…');
    expect(line.hidden).toBe(false);
    vi.advanceTimersByTime(tools.IMAGE_RETRY_MS);
    expect(image.src).toBe(SRC);
    // The old show's "slow" would have come 1 s after the new show: only the new one's, 8 s after it, comes.
    vi.advanceTimersByTime(tools.IMAGE_SLOW_MS - tools.IMAGE_RETRY_MS - 1);
    expect(line.textContent).toBe('Loading the image…');
    expect(vi.getTimerCount()).toBe(2);
  });

  it('on the page: the cover shows as it arrives under "Loading the image…", previews too; a failure reaches the role=status line, and "Load it again" works there', async () => {
    const opened = await open('cover');
    opened.page.answers.set(POST.cover, coverAnswer());
    await tapSubmit(opened);
    const image = opened.$('ai-image') as FrameImage;
    expect(image.hidden).toBe(false);
    expect(image.src).toBe(`${APP}/i/ai/${COVER_ID}.png`);
    expect(visibleText(opened.$('ai-image-status'))).toBe('Loading the image…');
    expect(opened.$('ai-status').textContent).toBe('The cover is ready. 1 credit was used.');
    image.onerror?.();
    vi.advanceTimersByTime(tools.IMAGE_RETRY_MS);
    image.onerror?.();
    expect(opened.$('ai-status').getAttribute('role')).toBe('status');
    expect(opened.$('ai-status').textContent).toBe('The image did not load.');
    expect(visibleText(opened.$('ai-image-status'))).toBe(FAILED);
    void opened.$('ai-image-status').querySelector('button')?.click();
    expect(image.src).toBe(`${APP}/i/ai/${COVER_ID}.png?retry=2`);
    expect(opened.$('ai-status').textContent).toBe('Loading the image…');
    image.onload?.();
    expect(image.hidden).toBe(false);
    expect(opened.$('ai-image-status').hidden).toBe(true);
    expect(opened.$('ai-status').textContent).toBe('');

    const previews = await open('qr', { freePreviews: true });
    previews.page.answers.set('/api/tools/ai/qr-preview', {
      status: 200,
      body: { preview_id: hexId('2'), image_url: `${APP}/i/ai/${hexId('2')}.png`, width: 600, height: 600, verified: true, attempt: 1, encoded_url: 'https://example.com/menu', expires_at: at(86_400_000), background_id: hexId('9') },
    });
    await tapSubmit(previews);
    expect(previews.$('ai-result-title').textContent).toBe('Preview');
    expect(visibleText(previews.$('ai-image-status'))).toBe('Loading the image…');

    // The QR page passes the frame's words to its role=status line too (I5).
    const qr = await open('qr');
    qr.page.answers.set(POST.qr, qrAnswer());
    await tapSubmit(qr);
    const png = qr.$('ai-image') as FrameImage;
    expect(qr.$('ai-status').textContent).toBe('The QR code is ready. 1 credit was used, for the PNG and SVG together.');
    png.onerror?.();
    vi.advanceTimersByTime(tools.IMAGE_RETRY_MS);
    png.onerror?.();
    expect(qr.$('ai-status').getAttribute('role')).toBe('status');
    expect(qr.$('ai-status').textContent).toBe('The image did not load.');
  });
});

describe('the lookup itself (F3, F7, F15, F1-PLAN-ROW-NEVER-TESTED)', () => {
  it('its timing: at 0, 3, 8, 15, 25 and 40 s, then every 20 s until the request cannot be running (5 minutes after it reaches the server), then one last look', () => {
    expect(tools.LOOKUP_WAITS_MS).toEqual([0, 3000, 5000, 7000, 10_000, 15_000]);
    expect(tools.LOOKUP_EVERY_MS).toBe(20_000);
    // The window: the hold's 5 minutes, plus 10 s for the POST to reach the server (HOLD-5), up to the whole minute.
    expect(tools.PAID_REQUEST_REACH_MS).toBe(10_000);
    const end = tools.paidRequestEnd(0);
    expect(end).toBe(360_000);
    const waits = tools.lookupWaits(0, 0);
    expect(waits.slice(0, 6)).toEqual(tools.LOOKUP_WAITS_MS);
    expect(waits.slice(6).every((wait) => wait === 20_000)).toBe(true);
    expect(waits.reduce((sum, wait) => sum + wait, 0)).toBe(end);
    expect(waits).toHaveLength(22);
    expect(LOOKS).toBe(22);
    // A tap between two minutes: the lookup ends on the next whole minute after it, the time the page names.
    expect(tools.paidRequestEnd(1_000)).toBe(360_000);
    expect(tools.paidRequestEnd(50_000)).toBe(360_000);
    expect(tools.paidRequestEnd(50_001)).toBe(420_000);
    expect(tools.lookupWaits(1_000, 1_000).reduce((sum, wait) => sum + wait, 0)).toBe(359_000);
    expect(tools.stillRunningUntil(1_000, 1_000)).toBe(tools.localTime(new Date(360_000).toISOString()));
    // A page opened again 100 s after the tap: the rest of it, to the same end.
    const rest = tools.lookupWaits(0, 100_000);
    expect(rest.slice(0, 6)).toEqual(tools.LOOKUP_WAITS_MS);
    expect(rest.reduce((sum, wait) => sum + wait, 0)).toBe(end - 100_000);
    // 330 s after: the first waits that fit, then the end.
    expect(tools.lookupWaits(0, 330_000)).toEqual([0, 3000, 5000, 7000, 10_000, 5000]);
    // Past it: one look, and no time to give.
    expect(tools.lookupWaits(0, end)).toEqual([0]);
    expect(tools.stillRunningUntil(0, end)).toBe('');
    expect(tools.stillRunningUntil(0, 0)).toBe(tools.localTime(new Date(end).toISOString()));
  });

  it('a cover listed only on the sixth look (40 s), or only on the very last one (5 minutes), is found', async () => {
    for (const last of [false, true]) {
      const opened = await open('cover');
      let look = 0;
      let lookNo = 6;
      opened.page.answers.set(ASSETS, () => ({ status: 200, body: { assets: ++look < lookNo ? [] : [asset(hexId('b'), 'cover', at(1_000), { request_ref: opened.refOf() })] } }));
      opened.page.answers.set(POST.cover, { status: 504, badJson: true });
      await tapSubmit(opened);
      if (last) lookNo = looksOf(opened);
      await passLookups(opened);
      expect(opened.lookups(), String(lookNo)).toHaveLength(lookNo);
      expect(opened.$('ai-result-title').textContent, String(lookNo)).toBe('Your cover');
      expect(opened.$('ai-error').hidden, String(lookNo)).toBe(true);
      expect(opened.posts(), String(lookNo)).toHaveLength(1);
    }
  });

  it('a look that fails (the network still down, or a 503 page in front) is not the end: a later look finds it (F15)', async () => {
    for (const failure of [new TypeError('Load failed'), { status: 503, badJson: true } as FetchAnswer]) {
      const opened = await open('cover');
      let look = 0;
      opened.page.answers.set(ASSETS, () => (look++ < 1 ? failure : { status: 200, body: { assets: [asset(hexId('b'), 'cover', at(1_000), { request_ref: opened.refOf() })] } }));
      opened.page.answers.set(POST.cover, new TypeError('Load failed'));
      await tapSubmit(opened);
      await passLookups(opened);
      expect(opened.lookups()).toHaveLength(2);
      expect(opened.$('ai-result-title').textContent).toBe('Your cover');
    }
  });

  it('an image charged to the plan\'s monthly images (a Starter or Pro account) is found like one charged to a top-up (F1-PLAN-ROW-NEVER-TESTED)', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const opened = await open(tool);
      opened.page.answers.set(ASSETS, () => ({ status: 200, body: { assets: [asset(hexId('b'), tool, at(1_000), { request_ref: opened.refOf(), charged_to: 'plan', credits_used: 1 })] } }));
      opened.page.answers.set(POST[tool], new TypeError('Load failed'));
      await tapSubmit(opened);
      await passLookups(opened);
      expect(opened.$('ai-result-title').textContent, tool).toBe(resultTitleOf(tool));
      expect(opened.lookups(), tool).toHaveLength(1);
    }
  });

  it('two paid images with this request\'s reference (the same body delivered twice by the network) are not shown as its image, and the problem says what was made and used (F3, CHARGING-3, LOOKUP-4)', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const script = scriptOf(tool);
      const opened = await open(tool);
      const both = (): Array<Record<string, unknown>> => [asset(hexId('b'), tool, at(2_000), { request_ref: opened.refOf() }), asset(hexId('c'), tool, at(1_000), { request_ref: opened.refOf() })];
      opened.page.answers.set(ASSETS, () => ({ status: 200, body: { assets: both() } }));
      opened.page.answers.set(POST[tool], { status: 502, badJson: true });
      await tapSubmit(opened);
      // Another may still be on its way: every paid control stays locked to the end, as for any lookup.
      await passFirstLooks();
      expect(opened.$('ai-submit').disabled, tool).toBe(true);
      expect(opened.$('ai-submit').textContent, tool).toBe(script.LOOKING.label);
      await passLookups(opened);
      expect(opened.lookups(), tool).toHaveLength(LOOKS);
      expect(opened.$('ai-result').hidden, tool).toBe(true);
      // Not "could not tell" with "1 credit was used": two were made and 2 credits used, and the page saw both.
      const problem = script.severalProblem(both() as Array<{ credits_used: number }>);
      expect(problem.title, tool).toBe(tool === 'cover' ? 'Your last request made 2 covers.' : 'Your last request made 2 QR codes.');
      expect(opened.$('ai-error').textContent, tool).toBe(`${problem.title} ${problem.message} ${problem.action?.text}`);
      expect(opened.$('ai-error').textContent, tool).toContain('2 credits in all');
      expect(opened.$('ai-error').textContent, tool).not.toMatch(/could not tell|1 credit was used|charged once \(/);
      expect(opened.$('ai-error').querySelector('a')?.getAttribute('href'), tool).toBe('/dashboard#ai');
      expect(record(opened), tool).toBeNull();
      expect(opened.$('ai-submit').disabled, tool).toBe(false);
      expect(opened.$('ai-submit').textContent, tool).toBe(tool === 'cover' ? 'Make the cover (1 credit)' : 'Make the code (1 credit)');
    }
  });

  it('two matches on an early look and none on the last (one deleted meanwhile): the last look decides, as for any lookup', async () => {
    const opened = await open('cover');
    let look = 0;
    opened.page.answers.set(ASSETS, () => ({ status: 200, body: { assets: look++ < 2 ? [asset(hexId('b'), 'cover', at(2_000), { request_ref: opened.refOf() }), asset(hexId('c'), 'cover', at(1_000), { request_ref: opened.refOf() })] : [] } }));
    opened.page.answers.set(POST.cover, { status: 502, badJson: true });
    await tapSubmit(opened);
    await passLookups(opened);
    const problem = coverScript.lostProblem(1);
    expect(opened.$('ai-error').textContent).toBe(`${problem.title} ${problem.message} ${problem.action?.text}`);
  });
});

describe('a link to another part of the page while a paid request runs (F1, F2)', () => {
  it('QR: "Report a QR code" (#report) while "Make another" runs, then a reload: the record is in the new entry, so the page looks before it offers the paid button', async () => {
    const opened = await open('qr');
    opened.page.answers.set(POST.qr, qrAnswer());
    await tapSubmit(opened);
    // The second code: its POST is still running (the server makes and charges it whatever the page does).
    opened.page.answers.set(POST.qr, () => later<FetchAnswer>().promise);
    await tapSubmit(opened);
    const ref = opened.refOf(1);
    expect(record(opened)).toMatchObject({ tool: 'qr', ref });
    // The link sits in the result card, in view while it runs.
    expect(opened.$('ai-result').querySelector('a[href="#report"]')).not.toBeNull();
    await opened.page.goToFragment('#report');
    expect(opened.page.history.length).toBe(2);
    expect(opened.page.location.hash).toBe('#report');
    expect(record(opened)).toMatchObject({ tool: 'qr', ref });
    const png = asset(hexId('b'), 'qr', at(4_000), { request_ref: ref });
    const reloaded = await reopen(opened, { answers: [[ASSETS, { status: 200, body: { assets: [png] } }]] });
    expect(reloaded.$('ai-submit').disabled).toBe(true);
    expect(reloaded.$('ai-submit').textContent).toBe(qrScript.LOOKING.label);
    await passLookups(reloaded);
    expect(reloaded.lookups()).toHaveLength(1);
    expect(reloaded.$('ai-verified').textContent.startsWith(qrScript.foundNote(1))).toBe(true);
    expect([opened, reloaded].flatMap((each) => each.posts())).toHaveLength(2);
  });

  it('cover: the skip link (#content) while the cover is made, and again on the page opened from that entry while it looks: each reload looks first', async () => {
    const opened = await open('cover');
    opened.page.answers.set(POST.cover, () => later<FetchAnswer>().promise);
    await tapSubmit(opened);
    const ref = opened.refOf();
    expect(opened.page.document.querySelector('a[href="#content"]')).not.toBeNull();
    await opened.page.goToFragment('#content');
    expect(record(opened)).toMatchObject({ tool: 'cover', ref });
    const reloaded = await reopen(opened);
    expect(reloaded.$('ai-submit').textContent).toBe(coverScript.LOOKING.label);
    expect(reloaded.lookups()).toHaveLength(1);
    // The reloaded page keeps the record it found: a fragment link there carries it on too.
    await reloaded.page.goToFragment('#content');
    expect(record(reloaded)).toMatchObject({ tool: 'cover', ref });
    // Back to the entry before, and Forward again: still there.
    await reloaded.page.go(-1);
    await reloaded.page.go(1);
    expect(record(reloaded)).toMatchObject({ tool: 'cover', ref });
    const third = await reopen(reloaded, { answers: [[ASSETS, { status: 200, body: { assets: [asset(hexId('b'), 'cover', at(4_000), { request_ref: ref })] } }]] });
    await passLookups(third);
    expect(third.$('ai-result-title').textContent).toBe('Your cover');
    expect([opened, reloaded, third].flatMap((each) => each.posts())).toHaveLength(1);
  });

  it('an answer that says what happened, while the page is on #report: the record goes there, and from the entry before once the page goes Back to it (F2)', async () => {
    const refusal: FetchAnswer = { status: 503, body: { error: { code: 'content_flagged', message: 'Refused. Nothing was charged.' } } };
    for (const answerOf of [qrAnswer, () => refusal]) {
      const opened = await open('qr');
      opened.page.answers.set(POST.qr, qrAnswer());
      await tapSubmit(opened);
      const answer = later<FetchAnswer>();
      opened.page.answers.set(POST.qr, () => answer.promise);
      await tapSubmit(opened);
      await opened.page.goToFragment('#report');
      answer.resolve(answerOf());
      await settle();
      await settle();
      expect(opened.$('ai-submit').disabled).toBe(false);
      expect(record(opened)).toBeNull();
      // Back to the entry the request was sent from (the same document): its copy of the record leaves it too.
      await opened.page.go(-1);
      expect(opened.page.location.hash).toBe('');
      expect(record(opened)).toBeNull();
      const reloaded = await reopen(opened);
      await settle();
      expect(reloaded.lookups()).toHaveLength(0);
      expect(reloaded.$('ai-submit').disabled).toBe(false);
      expect(reloaded.$('ai-submit').textContent).toBe('Make the code (1 credit)');
    }
  });

  it('an answer that comes after Back from #report: the record goes from that entry, and from the #report entry once the page goes Forward to it', async () => {
    const opened = await open('cover');
    const answer = later<FetchAnswer>();
    opened.page.answers.set(POST.cover, () => answer.promise);
    await tapSubmit(opened);
    await opened.page.goToFragment('#content');
    await opened.page.go(-1);
    answer.resolve(coverAnswer());
    await settle();
    expect(record(opened)).toBeNull();
    await opened.page.go(1);
    expect(opened.page.location.hash).toBe('#content');
    expect(record(opened)).toBeNull();
  });
});

describe('after a lost answer: nothing paid while the request may still run, and no note saying an image "is made" (RETAP-WHILE-PENDING, LOST-NOTE-CONTRADICTS)', () => {
  it('production, after a first image: "Make another" whose answer is lost', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const script = scriptOf(tool);
      const opened = await open(tool);
      const { $, page } = opened;
      page.answers.set(POST[tool], tool === 'cover' ? coverAnswer() : qrAnswer());
      await tapSubmit(opened);
      expect(visibleText($('ai-charge-note')), tool).toBe(script.chargeNote(1, true));
      page.answers.set(POST[tool], { status: 504, badJson: true });
      await tapSubmit(opened);
      // While it looks: beside the busy button only the lookup's words, not "Your … is made".
      expect($('ai-submit').textContent, tool).toBe(script.LOOKING.label);
      expect(visibleText($('ai-charge-note')), tool).toBe(lookingNoteOf(opened, script));
      expect($('ai-charge-note').textContent, tool).not.toContain('is made');
      // 40 s on: a tap and Enter do nothing.
      await passFirstLooks();
      await tap($('ai-submit'));
      await $('ai-form').fire('submit');
      expect(opened.posts(), tool).toHaveLength(2);
      expect($('ai-submit').disabled, tool).toBe(true);
      await passLookups(opened);
      // Not found by the time it cannot be running: the problem says the image shown is the earlier one, and the note
      // beside the button no longer says one is made.
      const problem = script.lostProblem(1, true);
      expect($('ai-error').textContent, tool).toBe(`${problem.title} ${problem.message} ${problem.action?.text}`);
      expect($('ai-result-title').textContent, tool).toBe(resultTitleOf(tool));
      expect(visibleText($('ai-charge-note')), tool).toBe(script.chargeNote(1, false));
      expect($('ai-submit').textContent, tool).toBe(tool === 'cover' ? 'Make the cover (1 credit)' : 'Make the code (1 credit)');
      // Only now is the next tap a new request, on purpose.
      page.answers.set(POST[tool], tool === 'cover' ? coverAnswer(hexId('f')) : qrAnswer());
      await tapSubmit(opened);
      expect(opened.posts(), tool).toHaveLength(3);
      expect(visibleText($('ai-charge-note')), tool).toBe(script.chargeNote(1, true));
    }
  });

  it('cover with free previews: "New cover" whose answer is lost: the lookup\'s words beside it, then no "made" words', async () => {
    const opened = await open('cover', { freePreviews: true });
    const { $, page } = opened;
    page.answers.set(PREVIEW.cover, coverPreview());
    await tapSubmit(opened);
    page.answers.set(POST.cover, coverAnswer());
    await tap($('ai-buy'));
    page.answers.set(POST.cover, new TypeError('Load failed'));
    await tap($('ai-regenerate'));
    expect($('ai-regenerate').textContent).toBe(coverScript.LOOKING.label);
    expect(visibleText($('ai-final-note'))).toBe(lookingNoteOf(opened, coverScript));
    expect($('ai-charge-note').hidden).toBe(true);
    await passLookups(opened);
    const problem = coverScript.lostProblem(1, true);
    expect($('ai-result-error').textContent).toBe(`${problem.title} ${problem.message} ${problem.action?.text}`);
    expect($('ai-error').hidden).toBe(true);
    expect(visibleText($('ai-final-note'))).toBe(coverScript.chargeNote(1, false, true));
    expect($('ai-regenerate').textContent).toBe('New cover (1 credit)');
    expect(page.activeElement).toBe($('ai-regenerate'));
  });

  it('with free previews: "Get the cover" or "Get the code" whose answer is lost: the lookup\'s words in the line beside it, and the line back after', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const script = scriptOf(tool);
      const opened = await open(tool, { freePreviews: true });
      const { $, page } = opened;
      page.answers.set(PREVIEW[tool], previewAnswer(tool));
      await tapSubmit(opened);
      const before = $('ai-credits').textContent;
      page.answers.set(POST[tool], { status: 502, badJson: true });
      await tap($('ai-buy'));
      expect($('ai-buy').textContent, tool).toBe(script.LOOKING.label);
      expect($('ai-credits').textContent, tool).toBe(lookingNoteOf(opened, script));
      await passLookups(opened);
      expect($('ai-result-error').textContent.startsWith(script.lostProblem(1).title), tool).toBe(true);
      // The preview is shown, not an image made before: the problem says nothing of an earlier one.
      expect($('ai-result-error').textContent, tool).not.toContain('earlier request');
      expect($('ai-credits').textContent, tool).toBe(before);
      expect($('ai-buy').textContent, tool).toBe(tool === 'cover' ? 'Get the cover (1 credit)' : 'Get the code (1 credit)');
      expect(page.activeElement, tool).toBe($('ai-buy'));
    }
  });
});

describe('production, an account that cannot pay for an AI image (PROD-NO-BALANCE)', () => {
  it('the note beside the paid button gives the balance, the Free plan rule and the way to more credits', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const script = scriptOf(tool);
      const free = await open(tool, { me: { user: { plan: 'free' }, usage: { remaining: 100, topup_remaining: 0 } } });
      const note = free.$('ai-charge-note');
      expect(visibleText(note), tool).toBe(`${script.chargeNote(1, false)} You have 0 credits for AI images. On the Free plan, top-up images pay for them; the monthly images do not. See top-ups and plans`);
      expect(note.querySelector('a')?.getAttribute('href'), tool).toBe('/pricing');
      // A Starter account without images left: the balance and the link; the Free plan's rule is not its own.
      const starter = await open(tool, { me: { user: { plan: 'starter' }, usage: { remaining: 0, topup_remaining: 0 } } });
      expect(visibleText(starter.$('ai-charge-note')), tool).toBe(`${script.chargeNote(1, false)} You have 0 credits for AI images. See top-ups and plans`);
      // One that can pay: the note alone, as before.
      const paying = await open(tool);
      expect(visibleText(paying.$('ai-charge-note')), tool).toBe(script.chargeNote(1, false));
      expect(paying.$('ai-charge-note').querySelector('a'), tool).toBeNull();
    }
  });

  it('after the last credit: the note beside "Make another" says so', async () => {
    const opened = await open('cover', { me: { user: { plan: 'free' }, usage: { remaining: 100, topup_remaining: 1 } } });
    expect(visibleText(opened.$('ai-charge-note'))).toBe(coverScript.chargeNote(1, false));
    const answer = coverAnswer() as { status: number; body: Record<string, unknown> };
    opened.page.answers.set(POST.cover, { ...answer, body: { ...answer.body, usage: { remaining: 100, topup_remaining: 0 } } });
    await tapSubmit(opened);
    expect(opened.$('ai-submit').textContent).toBe('Make another (1 credit)');
    expect(visibleText(opened.$('ai-charge-note'))).toBe(`${coverScript.chargeNote(1, true)} You have 0 credits for AI images. On the Free plan, top-up images pay for them; the monthly images do not. See top-ups and plans`);
  });
});

describe('the lock with free previews, and the lock\'s own guards (L9, L10, L6, L8, L1, L4, L5)', () => {
  it('a preview being made: a second tap or Enter sends nothing, and every paid button of the result is disabled until it ends', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const opened = await open(tool, { freePreviews: true });
      const { $, page } = opened;
      page.answers.set(PREVIEW[tool], previewAnswer(tool));
      await tapSubmit(opened);
      const answer = later<FetchAnswer>();
      page.answers.set(PREVIEW[tool], () => answer.promise);
      void $('ai-form').fire('submit');
      void $('ai-form').fire('submit');
      await settle();
      expect(page.fetchCalls.filter((call) => call.url === PREVIEW[tool]), tool).toHaveLength(2);
      expect($('ai-submit').textContent, tool).toBe('Making the preview…');
      const ids = tool === 'cover' ? ['ai-submit', 'ai-buy', 'ai-regenerate'] : ['ai-submit', 'ai-buy'];
      for (const id of ids) expect($(id).disabled, `${tool} ${id}`).toBe(true);
      await tap($('ai-buy'));
      expect(opened.posts(), tool).toHaveLength(0);
      answer.resolve(previewAnswer(tool, hexId('8')));
      await settle();
      await settle();
      for (const id of ids) expect($(id).disabled, `${tool} ${id}`).toBe(false);
    }
  });

  it('cover, free previews used up (429 rate_limited), signed in: "Make it now (1 credit)" with its charge note, in the lock, one POST (L8, R5)', async () => {
    const opened = await open('cover', { freePreviews: true });
    const { $, page } = opened;
    const limited: FetchAnswer = { status: 429, body: { error: { code: 'rate_limited', message: 'Limit.' } } };
    page.answers.set(PREVIEW.cover, limited);
    await tapSubmit(opened);
    const box = $('ai-error');
    const direct = box.querySelector('button');
    expect(direct?.textContent).toBe('Make it now (1 credit)');
    expect(box.textContent).toBe(`Limit reached. Free previews start again after 00:00 UTC. Signed in, you can make the full cover without one. Make it now (1 credit) ${coverScript.chargeNote(1, false, true)}`);
    expect($('ai-status').textContent).toBe('');
    // Another preview being made: the button is in the lock.
    const answer = later<FetchAnswer>();
    page.answers.set(PREVIEW.cover, () => answer.promise);
    void $('ai-form').fire('submit');
    await settle();
    expect(direct?.disabled).toBe(true);
    answer.resolve(limited);
    await settle();
    await settle();
    // The new alert has its own button: two taps make one cover.
    const again = $('ai-error').querySelector('button');
    expect(again?.disabled).toBe(false);
    page.answers.set(POST.cover, coverAnswer());
    void again?.click();
    void again?.click();
    await settle();
    await settle();
    expect(opened.posts()).toHaveLength(1);
    expect($('ai-result-title').textContent).toBe('Your cover');
  });

  it('"Make it now" whose answer is lost while an earlier cover is shown: no "made" words beside "New cover" while it looks; the outcome replaces the rate-limited alert, and focus goes to the form\'s button (D1-PAGE-4)', async () => {
    const opened = await open('cover', { freePreviews: true });
    const { $, page } = opened;
    page.answers.set(PREVIEW.cover, coverPreview());
    await tapSubmit(opened);
    page.answers.set(POST.cover, coverAnswer());
    await tap($('ai-buy'));
    expect(visibleText($('ai-final-note'))).toBe(coverScript.chargeNote(1, true, true));
    page.answers.set(PREVIEW.cover, { status: 429, body: { error: { code: 'rate_limited', message: 'Limit.' } } });
    await tapSubmit(opened);
    const direct = $('ai-error').querySelector('button');
    page.answers.set(POST.cover, new TypeError('Load failed'));
    await tap(direct!);
    expect(direct?.textContent).toBe(coverScript.LOOKING.label);
    expect(visibleText($('ai-charge-note'))).toBe(lookingNoteOf(opened, coverScript));
    // The lookup's words are the button's description while it looks: it has no note of its own.
    expect(direct?.getAttribute('aria-describedby')).toBe('ai-charge-note');
    expect(visibleText($('ai-final-note'))).toBe(coverScript.chargeNote(1, false, true));
    await passLookups(opened);
    // Under the button that was tapped: the outcome takes the place of "Limit reached ..." and its button, above the
    // cover; nothing goes to the end of the result card, below the cover.
    const problem = coverScript.lostProblem(1, true);
    expect($('ai-error').textContent).toBe(`${problem.title} ${problem.message} ${problem.action?.text}`);
    expect($('ai-error').textContent).toContain('The cover shown on this page is from an earlier request.');
    expect($('ai-error').textContent).not.toContain('Limit reached.');
    expect(direct?.isConnected).toBe(false);
    expect($('ai-result-error').hidden).toBe(true);
    expect(visibleText($('ai-final-note'))).toBe(coverScript.chargeNote(1, false, true));
    expect(page.activeElement).toBe($('ai-submit'));

    // With no result on screen the problem goes into the alert that held the button, which goes with it: focus to the
    // form's button.
    const bare = await open('cover', { freePreviews: true });
    bare.page.answers.set(PREVIEW.cover, { status: 429, body: { error: { code: 'rate_limited', message: 'Limit.' } } });
    await tapSubmit(bare);
    const gone = bare.$('ai-error').querySelector('button');
    bare.page.answers.set(POST.cover, { status: 402, body: { error: { code: 'ai_credits_required', message: 'm' } } });
    await tap(gone!);
    expect(bare.$('ai-error').textContent.startsWith('The Free plan’s monthly images do not pay for AI images.')).toBe(true);
    expect(gone?.isConnected).toBe(false);
    expect(bare.page.activeElement).toBe(bare.$('ai-submit'));
  });

  it('pageLock: a second take() while held is refused, add() while held disables, release() gives back the words and enables', () => {
    const page = new FakePage('<main><button id="a">A</button><button id="b">B</button><button id="c">C</button></main>', 'https://linktocard.com/');
    Object.assign(globalThis, { document: page.document });
    const [a, b, c] = ['a', 'b', 'c'].map((id) => page.document.getElementById(id) as FakeElement);
    const lock = tools.pageLock([a!, b!]);
    expect(lock.take(a!, 'Busy…')).toBe(true);
    expect(lock.held).toBe(true);
    expect(a!.textContent).toBe('Busy…');
    expect(a!.getAttribute('aria-busy')).toBe('true');
    expect(b!.disabled).toBe(true);
    expect(lock.take(b!, 'Other…')).toBe(false);
    expect(b!.textContent).toBe('B');
    lock.add(c!);
    expect(c!.disabled).toBe(true);
    lock.say('Still busy…');
    expect(a!.textContent).toBe('Still busy…');
    lock.release();
    expect(lock.held).toBe(false);
    expect([a!.textContent, b!.textContent, c!.textContent]).toEqual(['A', 'B', 'C']);
    expect([a!.disabled, b!.disabled, c!.disabled]).toEqual([false, false, false]);
    expect(a!.hasAttribute('aria-busy')).toBe(false);
  });

  it('a paid button\'s click listener reached while a request holds the lock (which a browser would not fire) sends nothing', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const opened = await open(tool, { freePreviews: true });
      const { $, page } = opened;
      page.answers.set(PREVIEW[tool], previewAnswer(tool));
      await tapSubmit(opened);
      const answer = later<FetchAnswer>();
      page.answers.set(POST[tool], () => answer.promise);
      await tap($('ai-buy'));
      expect(opened.posts(), tool).toHaveLength(1);
      await $('ai-buy').fire('click');
      await settle();
      expect(opened.posts(), tool).toHaveLength(1);
      answer.resolve(tool === 'cover' ? coverAnswer() : qrAnswer());
      await settle();
    }
  });
});

describe('with free previews, the result\'s paid button (R6, R7, F17)', () => {
  it('a refusal shows under that button (#ai-result-error), not at the top of the form, and focus goes back to it', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const opened = await open(tool, { freePreviews: true });
      const { $, page } = opened;
      page.answers.set(PREVIEW[tool], previewAnswer(tool));
      await tapSubmit(opened);
      page.answers.set(POST[tool], { status: 402, body: { error: { code: 'ai_credits_required', message: 'm' } } });
      await tap($('ai-buy'));
      expect($('ai-result-error').hidden, tool).toBe(false);
      expect($('ai-result-error').textContent.startsWith('The Free plan’s monthly images do not pay for AI images.'), tool).toBe(true);
      expect($('ai-error').hidden, tool).toBe(true);
      expect($('ai-status').textContent, tool).toBe('');
      expect(page.activeElement, tool).toBe($('ai-buy'));
    }
  });

  it('QR: after a code is found in the account, the next preview\'s credit line counts from the account as it is now (F17)', async () => {
    const opened = await open('qr', { freePreviews: true });
    const { $, page } = opened;
    page.answers.set(PREVIEW.qr, qrPreview());
    await tapSubmit(opened);
    expect($('ai-credits').textContent).toContain('You have 5 credits for AI images.');
    page.answers.set(ASSETS, () => ({ status: 200, body: { assets: [asset(hexId('b'), 'qr', at(2_000), { request_ref: opened.refOf() })] } }));
    page.answers.set(POST.qr, new TypeError('Load failed'));
    // The account as the server has it once the code is charged (and a second one elsewhere).
    page.answers.set('/api/me', { status: 200, body: { user: { plan: 'free' }, usage: { remaining: 100, topup_remaining: 2 } } });
    await tap($('ai-buy'));
    await passLookups(opened);
    expect($('ai-result-title').textContent).toBe('Your QR code');
    page.answers.set(PREVIEW.qr, qrPreview(hexId('8')));
    await tapSubmit(opened);
    expect($('ai-result-title').textContent).toBe('Preview');
    expect($('ai-credits').textContent).toContain('You have 2 credits for AI images.');
  });
});

describe('with free previews, nothing takes the lookup off the page (owner\'s review of 2026-12-04)', () => {
  /** The paid button of the result says it looks, and the line beside it says what for, in the result card on screen. */
  const looking = (opened: Opened, label: string): void => {
    const { $, tool } = opened;
    expect($('ai-result').hidden, label).toBe(false);
    expect($('ai-next').hidden, label).toBe(false);
    expect($('ai-buy').textContent, label).toBe(scriptOf(tool).LOOKING.label);
    expect($('ai-buy').disabled, label).toBe(true);
    expect(visibleText($('ai-credits')), label).toBe(lookingNoteOf(opened, scriptOf(tool)));
  };

  it('"Another preview" and "Another picture" are locked while "Get the cover" or "Get the code" looks: the busy button and its words stay until the image shows', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const opened = await open(tool, { freePreviews: true });
      const { $, page } = opened;
      page.answers.set(PREVIEW[tool], previewAnswer(tool));
      await tapSubmit(opened);
      expect($('ai-again').textContent, tool).toBe(tool === 'cover' ? 'Another preview' : 'Another picture');
      expect($('ai-again').disabled, tool).toBe(false);
      let look = 0;
      page.answers.set(ASSETS, () => ({ status: 200, body: { assets: look++ < 2 ? [] : [asset(hexId('b'), tool, at(9_000), { request_ref: opened.refOf() })] } }));
      page.answers.set(POST[tool], { status: 502, badJson: true });
      await tap($('ai-buy'));
      looking(opened, `${tool}: first look`);
      expect($('ai-again').disabled, tool).toBe(true);
      // A tap (a browser delivers none to a disabled button), and the listener reached any other way: nothing changes.
      await tap($('ai-again'));
      await $('ai-again').fire('click');
      looking(opened, `${tool}: after "${$('ai-again').textContent}"`);
      vi.advanceTimersByTime(tools.LOOKUP_WAITS_MS[1]!);
      await settle();
      await settle();
      await $('ai-again').fire('click');
      looking(opened, `${tool}: second look`);
      expect(opened.lookups(), tool).toHaveLength(2);
      await passLookups(opened);
      expect($('ai-result-title').textContent, tool).toBe(resultTitleOf(tool));
      expect(opened.lookups(), tool).toHaveLength(3);
      expect(opened.posts(), tool).toHaveLength(1);
      expect($('ai-again').disabled, tool).toBe(false);
    }
  });

  it('nothing found by the time the request cannot be running: "Another preview" and "Another picture" are locked to the end, then work again', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const opened = await open(tool, { freePreviews: true });
      const { $, page } = opened;
      page.answers.set(PREVIEW[tool], previewAnswer(tool));
      await tapSubmit(opened);
      page.answers.set(POST[tool], new TypeError('Load failed'));
      await tap($('ai-buy'));
      // Every look but the last: still looking, still locked.
      for (let step = 0; step < LOOKS - 1; step += 1) {
        vi.advanceTimersToNextTimer();
        await settle();
        await settle();
        await settle();
        await $('ai-again').fire('click');
        looking(opened, `${tool}: look ${step + 2}`);
      }
      await passLookups(opened);
      expect(opened.lookups(), tool).toHaveLength(LOOKS);
      expect($('ai-result-error').textContent.startsWith(scriptOf(tool).lostProblem(1).title), tool).toBe(true);
      expect($('ai-again').disabled, tool).toBe(false);
      await tap($('ai-again'));
      expect($('ai-result').hidden, tool).toBe(true);
    }
  });

  it('a reloaded page that shows the kept preview (?resume=1) while it looks for the last request\'s image: "Another preview" and "Another picture" are locked too', async () => {
    const savedQr = () => ({
      preview: { preview_id: hexId('2'), image_url: `${APP}/i/ai/${hexId('2')}.png`, width: 600, height: 600, verified: true, attempt: 1, encoded_url: 'https://example.com/menu', expires_at: new Date(Date.now() + 86_400_000).toISOString(), background_id: hexId('7'), values: { url: 'https://example.com/menu', style: 'editorial', palette: [] } },
    });
    for (const tool of ['cover', 'qr'] as const) {
      const ref = 'f'.repeat(32);
      // The entry and the tab as a reload finds them: the record of a paid request (one that drew a new background, so
      // the kept preview was not being bought), and the preview kept across the sign-in.
      const from = {
        history: { state: { ltcPaidRequest: { tool, ref, at: Date.now(), title: TITLE } } } as unknown as FakeHistory,
        sessionStorage: { items: new Map([[STATE_KEY[tool], JSON.stringify(tool === 'cover' ? savedCoverPreview() : savedQr())]]) } as unknown as FakeStorage,
      };
      let look = 0;
      const opened = await open(tool, { freePreviews: true, blank: true, search: '?resume=1', from, answers: [[ASSETS, () => ({ status: 200, body: { assets: look++ < 1 ? [] : [asset(hexId('b'), tool, at(9_000), { request_ref: ref })] } })]] });
      const { $ } = opened;
      expect($('ai-result-title').textContent, tool).toBe('Preview');
      expect($('ai-submit').textContent, tool).toBe(scriptOf(tool).LOOKING.label);
      expect(visibleText($('ai-charge-note')), tool).toBe(lookingNoteOf(opened, scriptOf(tool)));
      expect($('ai-again').disabled, tool).toBe(true);
      await tap($('ai-again'));
      await $('ai-again').fire('click');
      expect($('ai-result').hidden, tool).toBe(false);
      expect($('ai-submit').textContent, tool).toBe(scriptOf(tool).LOOKING.label);
      expect(visibleText($('ai-charge-note')), tool).toBe(lookingNoteOf(opened, scriptOf(tool)));
      await passLookups(opened);
      expect($('ai-result-title').textContent, tool).toBe(resultTitleOf(tool));
      expect(opened.posts(), tool).toHaveLength(0);
    }
  });

  it('cover, "Make it now" while it looks: an error of the check that you are a person waits, so the button saying "Looking for it…" stays; shown once the cover is found', async () => {
    const widgets: Array<Record<string, unknown>> = [];
    const turnstile = { render: (_slot: unknown, options: Record<string, unknown>) => String(widgets.push(options)), reset: () => undefined };
    const opened = await open('cover', { freePreviews: true, turnstile });
    const { $, page } = opened;
    await settle();
    expect(widgets).toHaveLength(1);
    const widget = widgets[0]!;
    (widget.callback as (token: string) => void)('token-1');
    page.answers.set(PREVIEW.cover, { status: 429, body: { error: { code: 'rate_limited', message: 'Limit.' } } });
    await tapSubmit(opened);
    const direct = $('ai-error').querySelector('button')!;
    expect(direct.textContent).toBe('Make it now (1 credit)');
    let look = 0;
    page.answers.set(ASSETS, () => ({ status: 200, body: { assets: look++ < 1 ? [] : [asset(hexId('b'), 'cover', at(9_000), { request_ref: opened.refOf() })] } }));
    page.answers.set(POST.cover, new TypeError('Load failed'));
    await tap(direct);
    expect(direct.textContent).toBe(coverScript.LOOKING.label);
    // The widget fails while the page looks (its script lost the network, say).
    (widget['error-callback'] as () => void)();
    expect($('ai-error').hidden).toBe(false);
    expect($('ai-error').querySelector('button')).toBe(direct);
    expect(direct.textContent).toBe(coverScript.LOOKING.label);
    expect(visibleText($('ai-charge-note'))).toBe(lookingNoteOf(opened, coverScript));
    await passLookups(opened);
    expect($('ai-result-title').textContent).toBe('Your cover');
    // Now the problem of the check is shown, where nothing else is.
    expect(visibleText($('ai-error'))).toBe('The check that you are a person did not work. Reload the page and try again. Browser extensions that block scripts can stop it.');
    // Without a request running it is shown at once, as before.
    (widget['error-callback'] as () => void)();
    expect(visibleText($('ai-error')).startsWith('The check that you are a person did not work.')).toBe(true);
  });
});

describe('a look that gets 429 rate_limited (GET /api/ai/assets, RL_AI_LIST per account)', () => {
  it('is a failed look like any other: the lock stays, the page looks again on its schedule and shows the image it finds', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const opened = await open(tool);
      const { $, page } = opened;
      const limited: FetchAnswer = { status: 429, body: { error: { code: 'rate_limited', message: 'Too many requests. Limit: 30 per 60 seconds. Retry shortly.', details: { limit: 30, period_seconds: 60 } } }, headers: { 'retry-after': '60' } };
      let look = 0;
      page.answers.set(ASSETS, () => (look++ < 2 ? limited : { status: 200, body: { assets: [asset(hexId('b'), tool, at(9_000), { request_ref: opened.refOf() })] } }));
      page.answers.set(POST[tool], { status: 502, badJson: true });
      await tapSubmit(opened);
      vi.advanceTimersByTime(tools.LOOKUP_WAITS_MS[1]!);
      await settle();
      await settle();
      // Two looks refused: still looking, the paid button locked, the record kept, no problem shown.
      expect(opened.lookups(), tool).toHaveLength(2);
      expect($('ai-submit').disabled, tool).toBe(true);
      expect($('ai-submit').textContent, tool).toBe(scriptOf(tool).LOOKING.label);
      expect(visibleText($('ai-charge-note')), tool).toBe(lookingNoteOf(opened, scriptOf(tool)));
      expect($('ai-error').hidden, tool).toBe(true);
      expect(record(opened), tool).toMatchObject({ ref: opened.refOf() });
      await tap($('ai-submit'));
      expect(opened.posts(), tool).toHaveLength(1);
      await passLookups(opened);
      expect(opened.lookups(), tool).toHaveLength(3);
      expect($('ai-result-title').textContent, tool).toBe(resultTitleOf(tool));
      expect(opened.posts(), tool).toHaveLength(1);
      expect(record(opened), tool).toBeNull();
    }
  });

  it('refused on every look, the last one included: the dashboard problem at the end, with no claim either way, and only then the paid button', async () => {
    const opened = await open('cover');
    const { $, page } = opened;
    page.answers.set(ASSETS, { status: 429, body: { error: { code: 'rate_limited', message: 'Too many requests.' } } });
    page.answers.set(POST.cover, new TypeError('Load failed'));
    await tapSubmit(opened);
    await passLookups(opened);
    expect(opened.lookups()).toHaveLength(LOOKS);
    const problem = coverScript.lostProblem(1);
    expect($('ai-error').textContent).toBe(`${problem.title} ${problem.message} ${problem.action?.text}`);
    expect($('ai-submit').disabled).toBe(false);
  });
});

describe('dates and times in the dashboard\'s style (owner\'s review of 2026-12-04)', () => {
  it('localTime is dashboard/helpers.js formatDateTime: "Dec 4, 2026, 7:27 PM", in the visitor\'s own time zone', () => {
    const times = ['2026-12-04T19:27:00.000Z', '2026-12-05T00:05:00.000Z', '2027-01-31T09:14:00.000Z', '2026-06-01T12:00:00.000Z'];
    for (const iso of times) {
      expect(tools.localTime(iso), iso).toBe(dashboardHelpers.formatDateTime(iso));
      for (const zone of ['UTC', 'Asia/Dubai', 'America/Los_Angeles']) expect(tools.localTime(iso, zone), `${iso} ${zone}`).toBe(dashboardHelpers.formatDateTime(iso, zone));
    }
    expect(tools.localTime('2026-12-04T19:27:00.000Z', 'UTC')).toMatch(/^Dec 4, 2026, 7:27\sPM$/);
    expect(tools.localTime('2026-12-04T19:27:00.000Z', 'Asia/Dubai')).toMatch(/^Dec 4, 2026, 11:27\sPM$/);
    expect(tools.localTime('2026-12-05T00:05:00.000Z', 'UTC')).toMatch(/^Dec 5, 2026, 12:05\sAM$/);
    for (const bad of ['', 'not a time']) expect(tools.localTime(bad)).toBe('');
    // No other style is left in the tool pages' scripts or the dashboard's AI tab.
    for (const file of ['ai-tools.js', 'ai-cover.js', 'ai-qr.js', 'dashboard/ai.js']) expect(read(`site/public/assets/js/${file}`), file).not.toMatch(/en-GB|date\.toLocaleString|toLocaleDateString|toLocaleTimeString/);
  });

  it('the pages say it so: the lookup note\'s time, and a preview\'s "kept until"', async () => {
    const opened = await open('cover', { freePreviews: true });
    const { $, page } = opened;
    page.answers.set(PREVIEW.cover, coverPreview());
    await tapSubmit(opened);
    expect($('ai-expires').textContent).toBe(`Free preview, 600 × 315 pixels, with a corner mark. Kept until ${dashboardHelpers.formatDateTime(at(86_400_000))}.`);
    page.answers.set(POST.cover, new TypeError('Load failed'));
    await tap($('ai-buy'));
    const until = dashboardHelpers.formatDateTime(new Date(tools.paidRequestEnd((record(opened) as { at: number }).at)).toISOString());
    expect($('ai-credits').textContent).toBe(coverScript.lookingNote(until));
    expect($('ai-credits').textContent).toContain(`It can still be made until ${until} (your time)`);
    const qr = await open('qr', { freePreviews: true });
    qr.page.answers.set(PREVIEW.qr, qrPreview());
    await tapSubmit(qr);
    expect(qr.$('ai-verified').textContent).toBe(`Read back by our server: the code opens https://example.com/menu. Free preview with a corner mark, kept until ${dashboardHelpers.formatDateTime(at(86_400_000))}.`);
  });
});

describe('the address a QR code opens breaks only at its natural points (owner\'s review of 2026-12-04)', () => {
  const LONG = 'https://www.example-restaurant.com/menus/seasonal-dinner-menu?table=12&utm_source=qr#top';
  const parts = (nodes: Array<FakeElement | string>): string[] => nodes.map((node) => (typeof node === 'string' ? node : `<${node.tagName.toLowerCase()}>`));

  it('linkParts: a <wbr> after each run of "/" or "-" and before ". ? # & = _ ~ % + , ;", built as elements, the text the address exactly', () => {
    const page = new FakePage('<!doctype html><html><body></body></html>', `${APP}/tools/ai-qr-code-art`);
    Object.assign(globalThis, { document: page.document });
    expect(parts(tools.linkParts(LONG)).join('|')).toBe(
      'https://|<wbr>|www|<wbr>|.example-|<wbr>|restaurant|<wbr>|.com/|<wbr>|menus/|<wbr>|seasonal-|<wbr>|dinner-|<wbr>|menu|<wbr>|?table|<wbr>|=12|<wbr>|&utm|<wbr>|_source|<wbr>|=qr|<wbr>|#top',
    );
    expect(parts(tools.linkParts('https://example.com/menu')).join('|')).toBe('https://|<wbr>|example|<wbr>|.com/|<wbr>|menu');
    expect(parts(tools.linkParts('http://a.b/c//d')).join('|')).toBe('http://|<wbr>|a|<wbr>|.b/|<wbr>|c//|<wbr>|d');
    expect(parts(tools.linkParts('https://x.com/a~b%20c+d,e;f')).join('|')).toBe('https://|<wbr>|x|<wbr>|.com/|<wbr>|a|<wbr>|~b|<wbr>|%20c|<wbr>|+d|<wbr>|,e|<wbr>|;f');
    // A run of hyphens is one point, after it; so is "-/".
    expect(parts(tools.linkParts('https://a--b.c/x-/y')).join('|')).toBe('https://|<wbr>|a--|<wbr>|b|<wbr>|.c/|<wbr>|x-/|<wbr>|y');
    // Nothing to break: the text alone; nothing at all: nothing.
    expect(parts(tools.linkParts('menu'))).toEqual(['menu']);
    expect(tools.linkParts('')).toEqual([]);
    for (const address of [LONG, 'https://example.com/', 'http://a.b/c//d']) expect(tools.linkParts(address).filter((node) => typeof node === 'string').join('')).toBe(address);
    // Never parsed as HTML.
    for (const file of ['ai-tools.js', 'ai-qr.js', 'dashboard/ai.js']) expect(read(`site/public/assets/js/${file}`), file).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML/);
  });

  it('linkParts splits without a lookbehind (Safari before 16.4 cannot parse one: D1-PAID-2), exactly where the regular expression it replaced did', () => {
    const page = new FakePage('<!doctype html><html><body></body></html>', `${APP}/tools/ai-qr-code-art`);
    Object.assign(globalThis, { document: page.document });
    // The expression linkParts used before, built here at run time: Node parses a lookbehind.
    const before = new RegExp('(?<=[/-])(?![/-])|(?=[.?#&=_~%+,;])');
    const oldParts = (text: string): string[] => text.split(before).filter((part) => part !== '');
    const strings = (text: string): string[] => tools.linkParts(text).filter((node): node is string => typeof node === 'string');
    const addresses = [LONG, 'https://example.com/menu', 'http://a.b/c//d', 'https://a--b.c/x-/y', '-/a', '/-', '.', '..a', 'a.', 'a-', '//', '-', 'a/-/b-c', 'https://x.com/a~b%20c+d,e;f', 'https://ex.com/é/日本-語?q=😀&r=1', ''];
    // And 2,000 made-up ones from the characters that matter, with a fixed seed so a failure can be run again.
    let seed = 7;
    const random = (): number => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647;
    const alphabet = 'ab/-.?#&=_~%+,;:9';
    for (let n = 0; n < 2000; n += 1) addresses.push(Array.from({ length: 1 + Math.floor(random() * 14) }, () => alphabet[Math.floor(random() * alphabet.length)]).join(''));
    for (const address of addresses) {
      expect(strings(address), address).toEqual(oldParts(address));
      expect(strings(address).join(''), address).toBe(address);
    }
    expect(read('site/public/assets/js/ai-tools.js')).not.toMatch(/\(\?<[=!]/);
  });

  it('the QR page: "the code opens" holds the address with its <wbr> elements, and word-break set back to normal on it, for a preview and a paid code', async () => {
    const opened = await open('qr', { freePreviews: true });
    const { $, page } = opened;
    page.answers.set(PREVIEW.qr, { status: 200, body: { ...(qrPreview() as { body: Record<string, unknown> }).body, encoded_url: LONG } });
    await tapSubmit(opened);
    const check = (label: string): void => {
      const code = $('ai-verified').querySelector('code')!;
      expect(code.textContent, label).toBe(LONG);
      expect(code.querySelectorAll('wbr'), label).toHaveLength(14);
      expect(code.style.wordBreak, label).toBe('normal');
      expect($('ai-verified').textContent.startsWith(`Read back by our server: the code opens ${LONG}. `), label).toBe(true);
    };
    check('preview');
    page.answers.set(POST.qr, { status: 200, body: { ...(qrAnswer() as { body: Record<string, unknown> }).body, encoded_url: LONG } });
    await tap($('ai-buy'));
    expect($('ai-result-title').textContent).toBe('Your QR code');
    check('paid code');
  });
});

/** Moves the fake clock on by `ms`, firing the timers due, and lets what they started run. */
async function advance(ms: number): Promise<void> {
  vi.advanceTimersByTime(ms);
  await settle();
  await settle();
  await settle();
}

/** The next timer only, and what it started. */
async function nextTimer(): Promise<void> {
  vi.advanceTimersToNextTimer();
  await settle();
  await settle();
  await settle();
}

/** The line over a full image: the cover's #ai-expires, the QR code's #ai-verified. */
const imageLine = (opened: Opened): FakeElement => opened.$(opened.tool === 'cover' ? 'ai-expires' : 'ai-verified');
/** That line for a found image, without the found words (the account is on the Free plan). */
const PLAIN_LINE: Record<Tool, string> = {
  cover: '1200 × 630 PNG. It is kept until you delete it in the dashboard. On the Free plan it carries the corner mark.',
  qr: '2048 × 2048 PNG, kept until you delete it in the dashboard. On the Free plan it carries the corner mark.',
};
const firstLabel = (tool: Tool): string => (tool === 'cover' ? 'Make the cover (1 credit)' : 'Make the code (1 credit)');

describe('a page whose timers slept during the lookup (review of 821a2de: HOLD-1, LOOKUP-2)', () => {
  it('the clock moves on while the timers are held (a locked phone, a laptop asleep): the timer that comes next ends the lookup with one last look, not every pause after the time named', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const script = scriptOf(tool);
      const opened = await open(tool);
      const { $, page } = opened;
      page.answers.set(POST[tool], { status: 502, badJson: true });
      await tapSubmit(opened);
      await advance(3000);
      await advance(5000);
      expect(opened.lookups(), tool).toHaveLength(3);
      const end = tools.paidRequestEnd((record(opened) as { at: number }).at);
      // 10 minutes asleep: the date moves, no timer fires (vi.setSystemTime keeps the timers where they were).
      vi.setSystemTime(Date.now() + 600_000);
      const woke = Date.now();
      expect(woke, tool).toBeGreaterThan(end);
      // Still asleep as far as the page knows: its note is what it was; nothing has run.
      expect($('ai-submit').disabled, tool).toBe(true);
      // Awake: the pause that was running ends (7 s left of it), and the page does its last look and stops.
      await nextTimer();
      expect(opened.lookups(), tool).toHaveLength(4);
      expect(Date.now() - woke, tool).toBeLessThanOrEqual(tools.LOOKUP_WAITS_MS[3]!);
      const problem = script.lostProblem(1);
      expect($('ai-error').textContent, tool).toBe(`${problem.title} ${problem.message} ${problem.action?.text}`);
      expect($('ai-submit').disabled, tool).toBe(false);
      expect($('ai-submit').textContent, tool).toBe(firstLabel(tool));
      expect(record(opened), tool).toBeNull();
      expect(opened.posts(), tool).toHaveLength(1);
    }
  });

  it('shown again after the time it named (visibilitychange; pageshow from the back-forward cache): it looks at once, its note no longer names that time, and it stops after that look', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const script = scriptOf(tool);
      const opened = await open(tool);
      const { $, page } = opened;
      const lastLook = later<FetchAnswer>();
      let look = 0;
      page.answers.set(ASSETS, () => (look++ < 3 ? { status: 200, body: { assets: [] } } : lastLook.promise));
      page.answers.set(POST[tool], { status: 502, badJson: true });
      await tapSubmit(opened);
      await advance(3000);
      await advance(5000);
      expect(opened.lookups(), tool).toHaveLength(3);
      const named = lookingNoteOf(opened, script);
      expect(visibleText($('ai-charge-note')), tool).toBe(named);
      // The tab goes to the background (nothing happens), and comes back 10 minutes later.
      page.document.visibilityState = 'hidden';
      await page.dispatch('document', 'visibilitychange', {});
      expect(opened.lookups(), tool).toHaveLength(3);
      vi.setSystemTime(Date.now() + 600_000);
      page.document.visibilityState = 'visible';
      if (tool === 'cover') await page.dispatch('document', 'visibilitychange', {});
      else await page.dispatch('window', 'pageshow', { persisted: true });
      await settle();
      // The look at once, with no timer run; while it runs the note says what the page does, with no time gone by.
      expect(opened.lookups(), tool).toHaveLength(4);
      expect($('ai-submit').textContent, tool).toBe(script.LOOKING.label);
      expect($('ai-submit').disabled, tool).toBe(true);
      expect(visibleText($('ai-charge-note')), tool).toBe(script.LOOKING.note);
      lastLook.resolve({ status: 200, body: { assets: [] } });
      await settle();
      await settle();
      await settle();
      expect(opened.lookups(), tool).toHaveLength(4);
      expect($('ai-error').textContent.startsWith(script.lostProblem(1).title), tool).toBe(true);
      expect($('ai-submit').disabled, tool).toBe(false);
    }
  });

  it('shown again while the request may still run: it looks at once and shows the image it finds; shown again right after a look, it makes no extra one', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const opened = await open(tool);
      const { $, page } = opened;
      let listed = false;
      page.answers.set(ASSETS, () => ({ status: 200, body: { assets: listed ? [asset(hexId('b'), tool, at(30_000), { request_ref: opened.refOf() })] : [] } }));
      page.answers.set(POST[tool], new TypeError('Load failed'));
      await tapSubmit(opened);
      expect(opened.lookups(), tool).toHaveLength(1);
      // Shown again a moment after that look: no second look so soon (at most one every 3 s).
      await page.dispatch('document', 'visibilitychange', {});
      expect(opened.lookups(), tool).toHaveLength(1);
      // Asleep for a minute, while the server made and charged the image; shown again.
      vi.setSystemTime(Date.now() + 60_000);
      listed = true;
      await page.dispatch('document', 'visibilitychange', {});
      await settle();
      await settle();
      expect(opened.lookups(), tool).toHaveLength(2);
      expect($('ai-result-title').textContent, tool).toBe(resultTitleOf(tool));
      expect(imageLine(opened).textContent.startsWith(scriptOf(tool).foundNote(1)), tool).toBe(true);
      expect(record(opened), tool).toBeNull();
      expect($('ai-submit').disabled, tool).toBe(false);
    }
  });
  it('the clock set back an hour during the lookup does not make the page wait an hour longer', async () => {
    const opened = await open('cover');
    opened.page.answers.set(POST.cover, { status: 502, badJson: true });
    await tapSubmit(opened);
    const tappedAt = (record(opened) as { at: number }).at;
    await advance(3000);
    vi.setSystemTime(Date.now() - 3_600_000);
    await passLookups(opened);
    expect(opened.$('ai-submit').disabled).toBe(false);
    expect(opened.lookups()).toHaveLength(LOOKS);
    // The time that passed: to the end the page named, and at most the one wait in which the clock was set back more
    // (here the 5 s left of the wait for the look at 8 s, which the page cannot tell from the hour taken away).
    const passed = Date.now() + 3_600_000 - tappedAt;
    expect(passed).toBeGreaterThanOrEqual(tools.paidRequestEnd(tappedAt) - tappedAt);
    expect(passed).toBeLessThanOrEqual(tools.paidRequestEnd(tappedAt) - tappedAt + tools.LOOKUP_EVERY_MS);
  });
});

describe('requests of the lookup that never answer (review of 821a2de: HOLD-4, LOOKUP-2)', () => {
  it('a look with no answer is a failed look after 15 s, and the lookup still ends at the time it named', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const opened = await open(tool);
      const { $, page } = opened;
      let look = 0;
      // The fourth look (15 s) never answers: a dead connection that never fails.
      page.answers.set(ASSETS, () => (++look === 4 ? later<FetchAnswer>().promise : { status: 200, body: { assets: [] } }));
      page.answers.set(POST[tool], { status: 502, badJson: true });
      await tapSubmit(opened);
      const end = tools.paidRequestEnd((record(opened) as { at: number }).at);
      expect(tools.LOOK_TIMEOUT_MS).toBe(15_000);
      await passLookups(opened);
      expect($('ai-submit').disabled, tool).toBe(false);
      expect(Date.now(), tool).toBe(end);
      // The look at 25 s fell inside the wait for the silent one and is not made up: the rest kept their times.
      expect(opened.lookups(), tool).toHaveLength(LOOKS - 1);
      expect($('ai-error').textContent.startsWith(scriptOf(tool).lostProblem(1).title), tool).toBe(true);
      // Each look carried a signal that ends it.
      expect(opened.lookups().every((call) => call.init?.signal instanceof AbortSignal), tool).toBe(true);
    }
  });

  it('no look ever answers: the paid button is back at most 15 s after the time named, with the dashboard problem', async () => {
    const opened = await open('cover');
    opened.page.answers.set(ASSETS, () => later<FetchAnswer>().promise);
    opened.page.answers.set(POST.cover, new TypeError('Load failed'));
    await tapSubmit(opened);
    const end = tools.paidRequestEnd((record(opened) as { at: number }).at);
    await passLookups(opened);
    expect(opened.$('ai-submit').disabled).toBe(false);
    expect(Date.now()).toBeGreaterThanOrEqual(end);
    expect(Date.now()).toBeLessThanOrEqual(end + tools.LOOK_TIMEOUT_MS);
    const problem = coverScript.lostProblem(1);
    expect(opened.$('ai-error').textContent).toBe(`${problem.title} ${problem.message} ${problem.action?.text}`);
  });

  it('found, and the account read after it answers late or never: the image is shown and the record goes first, the lock ends at once, and a late answer only updates the balance', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const script = scriptOf(tool);
      const opened = await open(tool);
      const { $, page } = opened;
      page.answers.set(ASSETS, () => ({ status: 200, body: { assets: [asset(hexId('b'), tool, at(1_000), { request_ref: opened.refOf() })] } }));
      page.answers.set(POST[tool], new TypeError('Load failed'));
      // GET /api/me of the page's start answered; the one after the image is found does not, yet.
      const me = later<FetchAnswer>();
      page.answers.set('/api/me', () => me.promise);
      await tapSubmit(opened);
      await settle();
      expect(opened.lookups(), tool).toHaveLength(1);
      // Shown, with its line, and the record gone: a reload now could not offer the paid button with the image unseen.
      expect($('ai-result').hidden, tool).toBe(false);
      expect($('ai-result-title').textContent, tool).toBe(resultTitleOf(tool));
      expect(imageLine(opened).textContent.startsWith(script.foundNote(1)), tool).toBe(true);
      expect(record(opened), tool).toBeNull();
      // Nothing waits for the account: the lock is released at once, with the account as the page had it.
      expect($('ai-submit').disabled, tool).toBe(false);
      expect($('ai-submit').textContent, tool).toBe('Make another (1 credit)');
      expect(visibleText($('ai-charge-note')), tool).toBe(script.chargeNote(1, true));
      // The answer comes: the found image used the last credit, and the note beside the button says so.
      me.resolve({ status: 200, body: { user: { plan: 'free' }, usage: { remaining: 100, topup_remaining: 0 } } });
      await settle();
      await settle();
      expect(visibleText($('ai-charge-note')), tool).toBe(`${script.chargeNote(1, true)} You have 0 credits for AI images. On the Free plan, top-up images pay for them; the monthly images do not. See top-ups and plans`);

      // Never an answer: nothing changes, 15 s on or later (the read is given up after LOOK_TIMEOUT_MS).
      const silent = await open(tool);
      silent.page.answers.set(ASSETS, () => ({ status: 200, body: { assets: [asset(hexId('b'), tool, at(1_000), { request_ref: silent.refOf() })] } }));
      silent.page.answers.set(POST[tool], new TypeError('Load failed'));
      silent.page.answers.set('/api/me', () => later<FetchAnswer>().promise);
      await tapSubmit(silent);
      await settle();
      expect(silent.$('ai-result-title').textContent, tool).toBe(resultTitleOf(tool));
      expect(silent.$('ai-submit').disabled, tool).toBe(false);
      await advance(tools.LOOK_TIMEOUT_MS);
      expect(silent.$('ai-submit').disabled, tool).toBe(false);
      expect(visibleText(silent.$('ai-charge-note')), tool).toBe(script.chargeNote(1, true));
      expect(silent.page.fetchCalls.filter((call) => call.url === '/api/me').at(-1)?.init?.signal, tool).toBeInstanceOf(AbortSignal);

      // A late answer after a new request started is dropped: that request's own answer brings the account as it is then.
      const raced = await open(tool);
      raced.page.answers.set(ASSETS, () => ({ status: 200, body: { assets: [asset(hexId('b'), tool, at(1_000), { request_ref: raced.refOf() })] } }));
      raced.page.answers.set(POST[tool], new TypeError('Load failed'));
      const stale = later<FetchAnswer>();
      raced.page.answers.set('/api/me', () => stale.promise);
      await tapSubmit(raced);
      await settle();
      const answer = tool === 'cover' ? (coverAnswer(hexId('f')) as { status: number; body: Record<string, unknown> }) : (qrAnswer() as { status: number; body: Record<string, unknown> });
      raced.page.answers.set(POST[tool], { ...answer, body: { ...answer.body, usage: { remaining: 100, topup_remaining: 3 } } });
      await tapSubmit(raced);
      stale.resolve({ status: 200, body: { user: { plan: 'free' }, usage: { remaining: 100, topup_remaining: 0 } } });
      await settle();
      await settle();
      expect(visibleText(raced.$('ai-charge-note')), tool).toBe(script.chargeNote(1, true));
    }
  });
});

describe('the window does not end before the server\'s hold (review of 821a2de: HOLD-5)', () => {
  it('whenever in the minute the tap falls, the page\'s end is at least 10 s after the hold of a request that arrived at once', () => {
    for (let offset = 0; offset < 60_000; offset += 100) {
      const tappedAt = NOW.getTime() + offset;
      expect(tools.paidRequestEnd(tappedAt) - (tappedAt + AI.modelCreditHoldMs), String(offset)).toBeGreaterThanOrEqual(tools.PAID_REQUEST_REACH_MS);
      // The lock lasts 5 min 10 s to 6 min 10 s: "up to about 6 minutes".
      expect(tools.paidRequestEnd(tappedAt) - tappedAt, String(offset)).toBeLessThanOrEqual(370_000);
    }
    // The finding's case: tapped at 12:00:59.900, the POST reaching the Worker 2.5 s later, whose hold ends at 12:06:02.400.
    const tappedAt = Date.parse('2026-12-04T12:00:59.900Z');
    expect(tools.paidRequestEnd(tappedAt)).toBeGreaterThanOrEqual(tappedAt + 2_500 + AI.modelCreditHoldMs);
    expect(new Date(tools.paidRequestEnd(tappedAt)).toISOString()).toBe('2026-12-04T12:07:00.000Z');
    // The server's hold: from the request's arrival, AI.modelCreditHoldMs for a model request.
    const service = read('src/ai/service.ts');
    expect(service).toContain('const HOLD_KINDS = { model: AI.modelCreditHoldMs, reuse: AI.creditHoldMs } as const;');
    expect(service).toContain('const expiresAt = now + HOLD_KINDS[kind];');
  });
});

describe('each look reads the account\'s 100 newest rows (review of 821a2de: LOOKUP-5, CHARGING-2)', () => {
  it('the image of the request is found behind 99 images of the account started after it; 20 rows would not hold it', async () => {
    expect(tools.LOOKUP_LIMIT).toBe(100);
    // The most the server gives (src/ai/storage.ts listAccountAssets clamps the query's limit to 1..100).
    expect(read('src/ai/storage.ts')).toContain('Math.min(Math.max(1, Math.trunc(limit) || 1), 100)');
    for (const tool of ['cover', 'qr'] as const) {
      const opened = await open(tool);
      const { $, page } = opened;
      const rowId = (n: number): string => n.toString(16).padStart(64, '0');
      // Newest first: 99 rows of the account started after the request (covers, QR codes and their SVGs, logos)...
      const newer = Array.from({ length: 99 }, (_, n) =>
        n % 3 === 0 ? asset(rowId(n + 1), 'cover', at(5_000 + n)) : n % 3 === 1 ? asset(rowId(n + 1), 'qr_svg', at(5_000 + n), { parent_id: rowId(n + 1) }) : asset(rowId(n + 1), 'qr', at(5_000 + n)),
      );
      const listing = (): Array<Record<string, unknown>> => [...newer, asset(hexId('b'), tool, at(1_000), { request_ref: opened.refOf() })];
      // ...then the request's own. A query for fewer rows gets the newest that many, as the server answers it.
      page.answers.set(ASSETS, () => ({ status: 200, body: { assets: listing() } }));
      page.answers.set('/api/ai/assets?limit=20', () => ({ status: 200, body: { assets: listing().slice(0, 20) } }));
      page.answers.set(POST[tool], new TypeError('Load failed'));
      await tapSubmit(opened);
      await passLookups(opened);
      expect(opened.lookups(), tool).toHaveLength(1);
      expect(page.fetchCalls.filter((call) => call.url.startsWith('/api/ai/assets?') && call.url !== ASSETS), tool).toHaveLength(0);
      expect($('ai-result-title').textContent, tool).toBe(resultTitleOf(tool));
    }
  });
});

describe('after an image found in the account, a new request (review of 821a2de: HOLD-3)', () => {
  it('takes "your last request: it was made and charged once" off the line over that image, from the tap on, whatever the new request\'s answer', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      for (const second of ['lost', 'refused', 'preview'] as const) {
        const label = `${tool} ${second}`;
        const script = scriptOf(tool);
        const opened = await open(tool, { freePreviews: second === 'preview' });
        const { $, page } = opened;
        if (second === 'preview') {
          page.answers.set(PREVIEW[tool], previewAnswer(tool));
          await tapSubmit(opened);
        }
        // The first request's answer is lost, and its image is found by its reference.
        page.answers.set(ASSETS, () => ({ status: 200, body: { assets: [asset(hexId('b'), tool, at(1_000), { request_ref: opened.refOf(0) })] } }));
        page.answers.set(POST[tool], new TypeError('Load failed'));
        await tap(second === 'preview' ? $('ai-buy') : $('ai-submit'));
        await passLookups(opened);
        expect(imageLine(opened).textContent, label).toBe(`${script.foundNote(1)} ${PLAIN_LINE[tool]}`);
        if (second === 'lost') {
          // "Make another": its answer is lost too, and nothing of it is listed.
          page.answers.set(POST[tool], { status: 502, badJson: true });
          await tapSubmit(opened);
          expect($('ai-submit').textContent, label).toBe(script.LOOKING.label);
          expect(visibleText($('ai-charge-note')), label).toBe(lookingNoteOf(opened, script));
          expect(imageLine(opened).textContent, label).toBe(PLAIN_LINE[tool]);
          await passLookups(opened);
          const problem = script.lostProblem(1, true);
          expect($('ai-error').textContent, label).toBe(`${problem.title} ${problem.message} ${problem.action?.text}`);
        } else if (second === 'refused') {
          // "Make another" refused: the found image used the last credit.
          page.answers.set(POST[tool], { status: 402, body: { error: { code: 'quota_exceeded', message: 'm' } } });
          await tapSubmit(opened);
          expect($('ai-error').textContent.startsWith('No images are left on your account.'), label).toBe(true);
        } else {
          // A free preview that fails (the day's previews used up): no paid request, but the line no longer says "last".
          page.answers.set(PREVIEW[tool], { status: 429, body: { error: { code: 'rate_limited', message: 'Limit.' } } });
          await tapSubmit(opened);
          expect($('ai-error').hidden, label).toBe(false);
        }
        expect($('ai-result-title').textContent, label).toBe(resultTitleOf(tool));
        expect(imageLine(opened).textContent, label).toBe(PLAIN_LINE[tool]);
        expect(imageLine(opened).textContent, label).not.toContain('your last request');
      }
    }
  });
});

describe('a record cleared while the page was on another entry (review of 821a2de: LOOKUP-6)', () => {
  it('QR: "Make another", then "Report this QR code" (#report) while it runs, a refusal there, another page and Back: the entry before #report holds the record no more, and a reload there offers the paid button', async () => {
    const opened = await open('qr');
    opened.page.answers.set(POST.qr, qrAnswer());
    await tapSubmit(opened);
    const answer = later<FetchAnswer>();
    opened.page.answers.set(POST.qr, () => answer.promise);
    await tapSubmit(opened);
    const ref = opened.refOf(1);
    expect(record(opened)).toMatchObject({ tool: 'qr', ref });
    await opened.page.goToFragment('#report');
    answer.resolve({ status: 402, body: { error: { code: 'quota_exceeded', message: 'm' } } });
    await settle();
    await settle();
    expect(record(opened)).toBeNull();
    // The entry the request was sent from still holds the record: this document never went Back to it. The visitor taps
    // "See top-ups and plans" (another page) and comes Back: #report opens in a new document, which keeps the entry before
    // it as its own (the same document's).
    const back = await open('qr', { blank: true, search: '#report', from: { history: opened.page.history, sessionStorage: opened.page.sessionStorage, siblings: true } });
    expect(back.page.history.length).toBe(2);
    expect(back.lookups()).toHaveLength(0);
    expect(back.$('ai-submit').disabled).toBe(false);
    await back.page.go(-1);
    expect(back.page.location.hash).toBe('');
    expect(record(back)).toBeNull();
    // Kept in the entry's state, no cookie or web storage: the references of the records cleared (the first code's too).
    expect((back.page.history.state as { ltcPaidCleared?: unknown }).ltcPaidCleared).toEqual([opened.refOf(0), ref]);
    expect([...back.page.sessionStorage.items.keys()]).toEqual([]);
    const reloaded = await reopen(back);
    await settle();
    expect(reloaded.lookups()).toHaveLength(0);
    expect(reloaded.$('ai-submit').disabled).toBe(false);
    expect(reloaded.$('ai-submit').textContent).toBe('Make the code (1 credit)');
  });

  it('a record whose reference its own entry lists as cleared is not looked up (a page opened on such an entry)', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const ref = 'e'.repeat(32);
      const from = {
        history: { state: { ltcPaidRequest: { tool, ref, at: Date.now(), title: TITLE }, ltcPaidCleared: [ref] } } as unknown as FakeHistory,
        sessionStorage: { items: new Map() } as unknown as FakeStorage,
      };
      const opened = await open(tool, { blank: true, from });
      expect(opened.lookups(), tool).toHaveLength(0);
      expect(opened.$('ai-submit').disabled, tool).toBe(false);
      expect(record(opened), tool).toBeNull();
    }
  });
});

describe('with free previews, the lock and the problem box from the paid tap on (review of 821a2de: CHARGING-4, LOOKUP-3, HOLD-2)', () => {
  it('"Another preview" and "Another picture" are disabled while the paid POST itself runs, not only while the page looks; a refusal then shows in the result card on screen', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const opened = await open(tool, { freePreviews: true });
      const { $, page } = opened;
      page.answers.set(PREVIEW[tool], previewAnswer(tool));
      await tapSubmit(opened);
      const answer = later<FetchAnswer>();
      page.answers.set(POST[tool], () => answer.promise);
      await tap($('ai-buy'));
      expect(opened.posts(), tool).toHaveLength(1);
      expect($('ai-again').disabled, tool).toBe(true);
      await tap($('ai-again'));
      expect($('ai-result').hidden, tool).toBe(false);
      answer.resolve({ status: 402, body: { error: { code: 'quota_exceeded', message: 'm' } } });
      await settle();
      await settle();
      expect($('ai-result').hidden, tool).toBe(false);
      expect($('ai-result-error').hidden, tool).toBe(false);
      expect($('ai-result-error').textContent.startsWith('No images are left on your account.'), tool).toBe(true);
      expect($('ai-again').disabled, tool).toBe(false);
    }
  });

  it('a problem is never written into a hidden result card: the box is chosen when the problem is shown', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      for (const ending of ['refused', 'lost'] as const) {
        const label = `${tool} ${ending}`;
        const opened = await open(tool, { freePreviews: true });
        const { $, page } = opened;
        page.answers.set(PREVIEW[tool], previewAnswer(tool));
        await tapSubmit(opened);
        const answer = later<FetchAnswer>();
        page.answers.set(POST[tool], () => answer.promise);
        await tap($('ai-buy'));
        // The result card goes while the request runs (no control of the page does that now; any other way would).
        $('ai-result').hidden = true;
        answer.resolve(ending === 'refused' ? { status: 402, body: { error: { code: 'quota_exceeded', message: 'm' } } } : { status: 502, badJson: true });
        await passLookups(opened);
        expect($('ai-error').hidden, label).toBe(false);
        expect($('ai-error').textContent.startsWith(ending === 'refused' ? 'No images are left on your account.' : scriptOf(tool).lostProblem(1).title), label).toBe(true);
        expect($('ai-result-error').hidden, label).toBe(true);
      }
    }
  });
});

describe('what the record of a paid request covers, said as it is (review of 821a2de: CHARGING-1, LOOKUP-1)', () => {
  it('the history entry the request was sent from, and the entries its document moves to; not "Back to the page", and the limit is named', () => {
    for (const file of ['ai-tools.js', 'ai-cover.js', 'ai-qr.js']) {
      const source = read(`site/public/assets/js/${file}`);
      expect(source, file).not.toMatch(/Back to the page|Back or Forward to the page|or Back or Forward to it\)/);
    }
    // Since the live hold (docs/proposals/2026-12-live-hold.md): the other entries learn of the request from the server,
    // and what is still not covered is named.
    const toolsSource = read('site/public/assets/js/ai-tools.js');
    expect(toolsSource).toContain('Any other entry of the tool page (an earlier one reached by Back or Forward from another page, a new one opened from');
    expect(toolsSource).toContain('What is still not covered: a link within the page followed');
    expect(read('site/public/assets/js/ai-cover.js')).toContain('Another entry of the page (opened from a link, or an');
    expect(read('site/public/assets/js/ai-qr.js')).toContain('Another entry of the page (opened from a');
    const readme = read('README.md');
    expect(readme).toContain('**What the record covers, and what it does not (CHARGING-1, LOOKUP-1).**');
  });
});

/** The account as GET /api/me answers it, with `left` top-up credits (the Free plan: its monthly images do not pay). */
const meWith = (left: number): FetchAnswer => ({ status: 200, body: { user: { plan: 'free' }, usage: { remaining: 100, topup_remaining: left } } });
const FREE_PLAN_RULE = 'On the Free plan, top-up images pay for them; the monthly images do not.';
/**
 * The line beside "Get the cover" or "Get the code": with the balance, or (null) without it while the balance is not
 * known, and then without the Free plan's rule either, whose "them" is the AI images of the balance's sentence (D2-PAGE-2).
 */
const previewLine = (tool: Tool, left: number | null): string => {
  const charge = tool === 'cover' ? coverScript.chargeNote(1, false, true) : qrScript.chargeNote(1, false);
  if (left === null) return charge;
  return `${charge} You have ${left} ${left === 1 ? 'credit' : 'credits'} for AI images. ${FREE_PLAN_RULE}${left < 1 ? ' See top-ups and plans' : ''}`;
};

describe('the balance once a lookup ends (delta round 1: D1-PAID-1, D1-PAGE-1, D1-PAGE-2)', () => {
  it('found, with free previews: a free preview made while the account is read again states no balance, then the one the read brings (D1-PAID-1)', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const opened = await open(tool, { freePreviews: true });
      const { $, page } = opened;
      page.answers.set(PREVIEW[tool], previewAnswer(tool));
      await tapSubmit(opened);
      expect(visibleText($('ai-credits')), tool).toBe(previewLine(tool, 5));
      page.answers.set(ASSETS, () => ({ status: 200, body: { assets: [asset(hexId('b'), tool, at(2_000), { request_ref: opened.refOf() })] } }));
      page.answers.set(POST[tool], new TypeError('Load failed'));
      // The read after the find is slow, as it may well be on the connection that just lost an answer.
      const me = later<FetchAnswer>();
      page.answers.set('/api/me', () => me.promise);
      await tap($('ai-buy'));
      await settle();
      expect(imageLine(opened).textContent.startsWith(scriptOf(tool).foundNote(1)), tool).toBe(true);
      expect($('ai-submit').disabled, tool).toBe(false);
      // A new free preview meanwhile (the form's button: "Another preview" is not in the result card of an image): its
      // answer carries no account, so the line cannot say the balance yet.
      page.answers.set(PREVIEW[tool], previewAnswer(tool, hexId('8')));
      await tapSubmit(opened);
      expect($('ai-result-title').textContent, tool).toBe('Preview');
      expect(visibleText($('ai-credits')), tool).toBe(previewLine(tool, null));
      // The read answers: the found image used one of the 5 credits, and the line on screen says so at once.
      me.resolve(meWith(4));
      await settle();
      await settle();
      expect(visibleText($('ai-credits')), tool).toBe(previewLine(tool, 4));
      // The next preview keeps it.
      page.answers.set(PREVIEW[tool], previewAnswer(tool, hexId('7')));
      await tapSubmit(opened);
      expect(visibleText($('ai-credits')), tool).toBe(previewLine(tool, 4));
    }
  });

  it('found, and the account read after it fails: the next preview states no old balance and reads the account again (D1-PAGE-2)', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const opened = await open(tool, { freePreviews: true });
      const { $, page } = opened;
      page.answers.set(PREVIEW[tool], previewAnswer(tool));
      await tapSubmit(opened);
      page.answers.set(ASSETS, () => ({ status: 200, body: { assets: [asset(hexId('b'), tool, at(2_000), { request_ref: opened.refOf() })] } }));
      page.answers.set(POST[tool], new TypeError('Load failed'));
      page.answers.set('/api/me', new TypeError('Load failed'));
      await tap($('ai-buy'));
      await settle();
      expect($('ai-result-title').textContent, tool).toBe(resultTitleOf(tool));
      const reads = (): number => page.fetchCalls.filter((call) => call.url === '/api/me').length;
      expect(reads(), tool).toBe(2);
      // The network is back; a new preview reads the account again before it states a balance.
      const me = later<FetchAnswer>();
      page.answers.set('/api/me', () => me.promise);
      page.answers.set(PREVIEW[tool], previewAnswer(tool, hexId('8')));
      await tapSubmit(opened);
      expect(reads(), tool).toBe(3);
      expect(visibleText($('ai-credits')), tool).toBe(previewLine(tool, null));
      me.resolve(meWith(4));
      await settle();
      await settle();
      expect(visibleText($('ai-credits')), tool).toBe(previewLine(tool, 4));
    }
  });

  it('two images made, with free previews: the line beside the paid button states no balance until the account is read again, then the one it reads (D1-PAGE-1)', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const script = scriptOf(tool);
      const opened = await open(tool, { freePreviews: true });
      const { $, page } = opened;
      page.answers.set(PREVIEW[tool], previewAnswer(tool));
      await tapSubmit(opened);
      const both = (): Array<Record<string, unknown>> => [asset(hexId('b'), tool, at(2_000), { request_ref: opened.refOf() }), asset(hexId('c'), tool, at(1_000), { request_ref: opened.refOf() })];
      page.answers.set(ASSETS, () => ({ status: 200, body: { assets: opened.posts().length > 0 ? both() : [] } }));
      page.answers.set(POST[tool], { status: 502, badJson: true });
      const me = later<FetchAnswer>();
      page.answers.set('/api/me', () => me.promise);
      await tap($('ai-buy'));
      await passLookups(opened);
      const problem = script.severalProblem(both() as Array<{ credits_used: number }>);
      expect($('ai-result-error').textContent, tool).toBe(`${problem.title} ${problem.message} ${problem.action?.text}`);
      // Not "You have 5 credits" beside "2 credits in all": no balance until the account is read again.
      expect(visibleText($('ai-credits')), tool).toBe(previewLine(tool, null));
      expect($('ai-buy').disabled, tool).toBe(false);
      me.resolve(meWith(3));
      await settle();
      await settle();
      expect(visibleText($('ai-credits')), tool).toBe(previewLine(tool, 3));
    }
  });

  it('every look refused, with free previews: the balance is not stated as a fact the page does not know, and the read brings it (D1-PAGE-1)', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const opened = await open(tool, { freePreviews: true });
      const { $, page } = opened;
      page.answers.set(PREVIEW[tool], previewAnswer(tool));
      await tapSubmit(opened);
      page.answers.set(ASSETS, { status: 429, body: { error: { code: 'rate_limited', message: 'Too many requests.' } } });
      page.answers.set(POST[tool], new TypeError('Load failed'));
      const me = later<FetchAnswer>();
      page.answers.set('/api/me', () => me.promise);
      await tap($('ai-buy'));
      await passLookups(opened);
      expect($('ai-result-error').textContent.startsWith(scriptOf(tool).lostProblem(1).title), tool).toBe(true);
      expect(visibleText($('ai-credits')), tool).toBe(previewLine(tool, null));
      me.resolve(meWith(4));
      await settle();
      await settle();
      expect(visibleText($('ai-credits')), tool).toBe(previewLine(tool, 4));
    }
  });

  it('two images made, production: the note beside the paid button gives the balance the account has now, the last credits used (D1-PAGE-1)', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const script = scriptOf(tool);
      const opened = await open(tool, { me: (meWith(2) as { body: unknown }).body });
      const { $, page } = opened;
      expect(visibleText($('ai-charge-note')), tool).toBe(script.chargeNote(1, false));
      const both = (): Array<Record<string, unknown>> => [asset(hexId('b'), tool, at(2_000), { request_ref: opened.refOf() }), asset(hexId('c'), tool, at(1_000), { request_ref: opened.refOf() })];
      page.answers.set(ASSETS, () => ({ status: 200, body: { assets: both() } }));
      page.answers.set(POST[tool], { status: 502, badJson: true });
      const me = later<FetchAnswer>();
      page.answers.set('/api/me', () => me.promise);
      await tapSubmit(opened);
      await passLookups(opened);
      expect($('ai-error').textContent.startsWith(script.severalProblem(both() as Array<{ credits_used: number }>).title), tool).toBe(true);
      expect(visibleText($('ai-charge-note')), tool).toBe(script.chargeNote(1, false));
      me.resolve(meWith(0));
      await settle();
      await settle();
      expect(visibleText($('ai-charge-note')), tool).toBe(`${script.chargeNote(1, false)} You have 0 credits for AI images. ${FREE_PLAN_RULE} See top-ups and plans`);
    }
  });
});

describe('the balance once a lookup ends, more cases (delta round 1: D1-PAID-1, D1-PAGE-1)', () => {
  it('production, credits bought in another tab after the page read 0: the note does not say "You have 0 credits" while the account is read again', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const script = scriptOf(tool);
      const opened = await open(tool, { me: (meWith(0) as { body: unknown }).body });
      const { $, page } = opened;
      expect(visibleText($('ai-charge-note')), tool).toBe(`${script.chargeNote(1, false)} You have 0 credits for AI images. ${FREE_PLAN_RULE} See top-ups and plans`);
      page.answers.set(ASSETS, () => ({ status: 200, body: { assets: [asset(hexId('b'), tool, at(2_000), { request_ref: opened.refOf() })] } }));
      page.answers.set(POST[tool], new TypeError('Load failed'));
      const me = later<FetchAnswer>();
      page.answers.set('/api/me', () => me.promise);
      await tapSubmit(opened);
      await settle();
      expect($('ai-result-title').textContent, tool).toBe(resultTitleOf(tool));
      // The image was made and charged, so the account could pay: the 0 it was read with is not the balance now.
      expect(visibleText($('ai-charge-note')), tool).toBe(script.chargeNote(1, true));
      me.resolve(meWith(2));
      await settle();
      await settle();
      expect(visibleText($('ai-charge-note')), tool).toBe(script.chargeNote(1, true));
    }
  });

  it('with free previews, the account read answers while the next paid request holds the lock, and that request is refused: the line gets the balance once the lock is released', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const opened = await open(tool, { freePreviews: true });
      const { $, page } = opened;
      page.answers.set(PREVIEW[tool], previewAnswer(tool));
      await tapSubmit(opened);
      page.answers.set(ASSETS, () => ({ status: 200, body: { assets: [asset(hexId('b'), tool, at(2_000), { request_ref: opened.refOf() })] } }));
      page.answers.set(POST[tool], new TypeError('Load failed'));
      const me = later<FetchAnswer>();
      page.answers.set('/api/me', () => me.promise);
      await tap($('ai-buy'));
      await settle();
      page.answers.set(PREVIEW[tool], previewAnswer(tool, hexId('8')));
      await tapSubmit(opened);
      expect(visibleText($('ai-credits')), tool).toBe(previewLine(tool, null));
      const refused = later<FetchAnswer>();
      page.answers.set(POST[tool], () => refused.promise);
      await tap($('ai-buy'));
      me.resolve(meWith(4));
      await settle();
      await settle();
      // The lock holds: the line is left as it is until the request ends.
      expect(visibleText($('ai-credits')), tool).toBe(previewLine(tool, null));
      refused.resolve({ status: 503, body: { error: { code: 'ai_unavailable', message: 'The image service did not answer. Nothing was charged.' } } });
      await settle();
      await settle();
      expect($('ai-result-error').textContent.startsWith('The image service did not answer.'), tool).toBe(true);
      expect(visibleText($('ai-credits')), tool).toBe(previewLine(tool, 4));
    }
  });
});

describe('the tapped control keeps the focus while the lock holds it (delta round 1: D1-PAGE-6)', () => {
  it('pageLock: a tapped control with the focus is aria-disabled, not disabled, so it keeps the focus; one without it is disabled as before', () => {
    const page = new FakePage('<main><button id="a">A</button><button id="b">B</button></main>', 'https://linktocard.com/');
    Object.assign(globalThis, { document: page.document });
    const [a, b] = ['a', 'b'].map((id) => page.document.getElementById(id) as FakeElement);
    const lock = tools.pageLock([a!, b!]);
    a!.focus();
    expect(lock.take(a!, 'Busy…')).toBe(true);
    expect(page.activeElement).toBe(a);
    expect(a!.getAttribute('aria-disabled')).toBe('true');
    expect(a!.disabled).toBe(false);
    expect(a!.getAttribute('aria-busy')).toBe('true');
    expect(a!.textContent).toBe('Busy…');
    expect(b!.disabled).toBe(true);
    expect(lock.take(a!, 'Again')).toBe(false);
    lock.release();
    expect(a!.hasAttribute('aria-disabled')).toBe(false);
    expect([a!.disabled, b!.disabled]).toEqual([false, false]);
    expect(a!.textContent).toBe('A');
    // Tapped without the focus (a tap on a phone does not focus a button): disabled, as before.
    page.activeElement = null;
    lock.take(b!, 'Busy…');
    expect(b!.disabled).toBe(true);
    expect(b!.hasAttribute('aria-disabled')).toBe(false);
    lock.release();
  });

  it('production: the paid button pressed from the keyboard keeps the focus through the request and the lookup; a tap or Enter on it meanwhile sends nothing', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const script = scriptOf(tool);
      const opened = await open(tool);
      const { $, page } = opened;
      let look = 0;
      page.answers.set(ASSETS, () => ({ status: 200, body: { assets: look++ < 2 ? [] : [asset(hexId('b'), tool, at(9_000), { request_ref: opened.refOf() })] } }));
      page.answers.set(POST[tool], { status: 502, badJson: true });
      $('ai-submit').focus();
      await tapSubmit(opened);
      expect($('ai-submit').textContent, tool).toBe(script.LOOKING.label);
      expect(page.activeElement, tool).toBe($('ai-submit'));
      expect(held($('ai-submit')), tool).toBe(true);
      expect($('ai-submit').disabled, tool).toBe(false);
      // A tap, and Enter in the form (its submit event), while it looks: no second request.
      await tap($('ai-submit'));
      void $('ai-form').fire('submit');
      await settle();
      expect(opened.posts(), tool).toHaveLength(1);
      vi.advanceTimersByTime(tools.LOOKUP_WAITS_MS[1]!);
      await settle();
      await settle();
      expect(page.activeElement, tool).toBe($('ai-submit'));
      await passLookups(opened);
      expect($('ai-result-title').textContent, tool).toBe(resultTitleOf(tool));
      expect(opened.posts(), tool).toHaveLength(1);
      expect($('ai-submit').hasAttribute('aria-disabled'), tool).toBe(false);
      expect(page.activeElement, tool).toBe($('ai-result-title'));
    }
  });

  it('with free previews: "Get the cover" or "Get the code" pressed from the keyboard keeps the focus; "Another preview" or "Another picture" is disabled meanwhile', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const opened = await open(tool, { freePreviews: true });
      const { $, page } = opened;
      page.answers.set(PREVIEW[tool], previewAnswer(tool));
      await tapSubmit(opened);
      page.answers.set(POST[tool], new TypeError('Load failed'));
      $('ai-buy').focus();
      await tap($('ai-buy'));
      expect(page.activeElement, tool).toBe($('ai-buy'));
      expect($('ai-buy').getAttribute('aria-disabled'), tool).toBe('true');
      expect($('ai-again').disabled, tool).toBe(true);
      expect($('ai-submit').disabled, tool).toBe(true);
      await tap($('ai-buy'));
      expect(opened.posts(), tool).toHaveLength(1);
      await passLookups(opened);
      expect(opened.posts(), tool).toHaveLength(1);
      expect($('ai-buy').hasAttribute('aria-disabled'), tool).toBe(false);
      expect(page.activeElement, tool).toBe($('ai-buy'));
    }
  });
});

describe('no balance while the page looks, and the balance after (delta round 2: D2-PAID-1, D2-PAGE-1, D2-PAGE-2, D2-PAGE-5)', () => {
  const meReads = (opened: Opened): number => opened.page.fetchCalls.filter((call) => call.url === '/api/me').length;
  const limited: FetchAnswer = { status: 429, body: { error: { code: 'rate_limited', message: 'Limit.' } } };

  it('cover, "Make it now" with a preview on screen and its answer lost: the line beside "Get the cover" states no balance while the page looks, and the account is read only once the lookup ends (D2-PAID-1)', async () => {
    for (const outcome of ['found', 'not found'] as const) {
      const opened = await open('cover', { freePreviews: true });
      const { $, page } = opened;
      page.answers.set(PREVIEW.cover, coverPreview());
      await tapSubmit(opened);
      // The next preview is refused: the day's free previews are used up. The preview stays, with its line.
      page.answers.set(PREVIEW.cover, limited);
      await tapSubmit(opened);
      expect($('ai-result-title').textContent, outcome).toBe('Preview');
      expect(visibleText($('ai-credits')), outcome).toBe(previewLine('cover', 5));
      const direct = $('ai-error').querySelector('button')!;
      expect(direct.textContent, outcome).toBe('Make it now (1 credit)');
      // The server makes and charges the cover by the first look (4 credits left); it is listed from the third look on.
      let look = 0;
      let charged = false;
      page.answers.set(ASSETS, () => {
        look += 1;
        charged = true;
        return { status: 200, body: { assets: outcome === 'found' && look >= 3 ? [asset(hexId('b'), 'cover', at(9_000), { request_ref: opened.refOf() })] : [] } };
      });
      page.answers.set('/api/me', () => meWith(charged ? 4 : 5));
      page.answers.set(POST.cover, new TypeError('Load failed'));
      const reads = meReads(opened);
      await tap(direct);
      expect(direct.textContent, outcome).toBe(coverScript.LOOKING.label);
      expect(visibleText($('ai-charge-note')), outcome).toBe(lookingNoteOf(opened, coverScript));
      expect($('ai-buy').textContent, outcome).toBe('Get the cover (1 credit)');
      expect(held($('ai-buy')), outcome).toBe(true);
      // When the credit is used, and no balance: the 5 read before the request is not the balance while it may be charged.
      expect(visibleText($('ai-credits')), outcome).toBe(previewLine('cover', null));
      vi.advanceTimersByTime(tools.LOOKUP_WAITS_MS[1]!);
      await settle();
      await settle();
      expect(opened.lookups(), outcome).toHaveLength(2);
      expect(visibleText($('ai-credits')), outcome).toBe(previewLine('cover', null));
      expect(meReads(opened), outcome).toBe(reads);
      await passLookups(opened);
      expect(meReads(opened), outcome).toBe(reads + 1);
      if (outcome === 'found') {
        expect($('ai-result-title').textContent).toBe('Your cover');
        expect($('ai-expires').textContent.startsWith(coverScript.foundNote(1))).toBe(true);
      } else {
        expect($('ai-error').textContent.startsWith(coverScript.lostProblem(1).title)).toBe(true);
        // The read once the lookup ended has answered: the balance the account has now.
        expect(visibleText($('ai-credits'))).toBe(previewLine('cover', 4));
        expect(held($('ai-buy'))).toBe(false);
      }
    }
  });

  it('a page opened again (?resume=1) on the entry of a paid request, with the kept preview: its line states no balance while the page looks, and the form\'s button is described by the lookup\'s words (D2-PAID-1, D2-PAGE-5: M7)', async () => {
    const savedQr = () => ({
      preview: { preview_id: hexId('2'), image_url: `${APP}/i/ai/${hexId('2')}.png`, width: 600, height: 600, verified: true, attempt: 1, encoded_url: 'https://example.com/menu', expires_at: new Date(Date.now() + 86_400_000).toISOString(), background_id: hexId('7'), values: { url: 'https://example.com/menu', style: 'editorial', palette: [] } },
    });
    for (const tool of ['cover', 'qr'] as const) {
      const ref = 'e'.repeat(32);
      // The cover page gets here through "Make it now" (a new background, so the preview kept across the sign-in stays in
      // the tab) and a reload while it runs. The QR page's paid button takes its kept preview out, so it does not get here
      // today; the same guard covers it.
      const from = {
        history: { state: { ltcPaidRequest: { tool, ref, at: Date.now(), title: TITLE } } } as unknown as FakeHistory,
        sessionStorage: { items: new Map([[STATE_KEY[tool], JSON.stringify(tool === 'cover' ? savedCoverPreview() : savedQr())]]) } as unknown as FakeStorage,
      };
      let look = 0;
      let charged = false;
      const answers: OpenOptions['answers'] = [
        // The account as it was when the page loaded, then charged by the request (4 left) from the first look on.
        ['/api/me', () => meWith(charged ? 4 : 5)],
        [ASSETS, () => {
          look += 1;
          charged = true;
          return { status: 200, body: { assets: look >= 3 ? [asset(hexId('b'), tool, at(9_000), { request_ref: ref })] : [] } };
        }],
      ];
      const opened = await open(tool, { freePreviews: true, blank: true, search: '?resume=1', from, answers });
      const { $ } = opened;
      expect($('ai-result-title').textContent, tool).toBe('Preview');
      expect($('ai-submit').textContent, tool).toBe(scriptOf(tool).LOOKING.label);
      expect($('ai-submit').getAttribute('aria-describedby'), tool).toBe('ai-charge-note');
      expect(visibleText($('ai-charge-note')), tool).toBe(lookingNoteOf(opened, scriptOf(tool)));
      expect(visibleText($('ai-credits')), tool).toBe(previewLine(tool, null));
      const reads = meReads(opened);
      expect(reads, tool).toBe(1);
      vi.advanceTimersByTime(tools.LOOKUP_WAITS_MS[1]!);
      await settle();
      await settle();
      expect(visibleText($('ai-credits')), tool).toBe(previewLine(tool, null));
      expect(meReads(opened), tool).toBe(reads);
      await passLookups(opened);
      expect($('ai-result-title').textContent, tool).toBe(resultTitleOf(tool));
      expect(opened.posts(), tool).toHaveLength(0);
      expect(meReads(opened), tool).toBe(reads + 1);
      // With free previews the form's button has no note of its own once the lock is released.
      expect($('ai-submit').hasAttribute('aria-describedby'), tool).toBe(false);
    }
  });

  it('production: found, the account read after it fails, then "Make another" refused 402: the note reads the account again and states its balance (D2-PAGE-5: M5, M6)', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const script = scriptOf(tool);
      const opened = await open(tool);
      const { $, page } = opened;
      page.answers.set(ASSETS, () => ({ status: 200, body: { assets: [asset(hexId('b'), tool, at(2_000), { request_ref: opened.refOf() })] } }));
      page.answers.set(POST[tool], new TypeError('Load failed'));
      page.answers.set('/api/me', new TypeError('Load failed'));
      await tapSubmit(opened);
      await settle();
      expect($('ai-result-title').textContent, tool).toBe(resultTitleOf(tool));
      expect(visibleText($('ai-charge-note')), tool).toBe(script.chargeNote(1, true));
      const reads = meReads(opened);
      // The found image used the last credit, so "Make another" is refused; the network is back.
      page.answers.set('/api/me', meWith(0));
      page.answers.set(POST[tool], { status: 402, body: { error: { code: 'ai_credits_required', message: 'No credits.' } } });
      await tapSubmit(opened);
      await settle();
      expect(opened.posts(), tool).toHaveLength(2);
      expect(meReads(opened), tool).toBe(reads + 1);
      expect(visibleText($('ai-charge-note')), tool).toBe(`${script.chargeNote(1, true)} You have 0 credits for AI images. ${FREE_PLAN_RULE} See top-ups and plans`);
    }
  });

  it('with free previews, a paid answer while the account read after a lookup is still on its way: the balance that answer gives is stated at once (D2-PAGE-5: M9, M10)', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const opened = await open(tool, { freePreviews: true });
      const { $, page } = opened;
      page.answers.set(PREVIEW[tool], previewAnswer(tool));
      await tapSubmit(opened);
      page.answers.set(ASSETS, () => ({ status: 200, body: { assets: [asset(hexId('b'), tool, at(2_000), { request_ref: opened.refOf() })] } }));
      page.answers.set(POST[tool], new TypeError('Load failed'));
      // The read after the find does not answer (it is given up after 15 s, which this test does not reach).
      page.answers.set('/api/me', () => new Promise<FetchAnswer>(() => undefined));
      await tap($('ai-buy'));
      await settle();
      expect($('ai-result-title').textContent, tool).toBe(resultTitleOf(tool));
      page.answers.set(PREVIEW[tool], previewAnswer(tool, hexId('8')));
      await tapSubmit(opened);
      expect(visibleText($('ai-credits')), tool).toBe(previewLine(tool, null));
      // "Get the cover" or "Get the code" answered: its usage is the account now (USAGE_AFTER, 4 left).
      page.answers.set(POST[tool], tool === 'cover' ? coverAnswer(hexId('a')) : qrAnswer());
      await tap($('ai-buy'));
      expect($('ai-result-title').textContent, tool).toBe(resultTitleOf(tool));
      const reads = meReads(opened);
      page.answers.set(PREVIEW[tool], previewAnswer(tool, hexId('7')));
      await tapSubmit(opened);
      expect(visibleText($('ai-credits')), tool).toBe(previewLine(tool, 4));
      expect(meReads(opened), tool).toBe(reads);
    }
  });

  it('with free previews, the page read 0 credits and the balance is not known: no "See top-ups and plans" beside a balance it does not state (D2-PAGE-5: M20, M21)', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const opened = await open(tool, { freePreviews: true, me: (meWith(0) as { body: unknown }).body });
      const { $, page } = opened;
      page.answers.set(PREVIEW[tool], previewAnswer(tool));
      await tapSubmit(opened);
      expect(visibleText($('ai-credits')), tool).toBe(previewLine(tool, 0));
      // Credits bought in another tab: the paid request is made and charged, and its answer lost.
      page.answers.set(ASSETS, () => ({ status: 200, body: { assets: [asset(hexId('b'), tool, at(2_000), { request_ref: opened.refOf() })] } }));
      page.answers.set(POST[tool], new TypeError('Load failed'));
      const me = later<FetchAnswer>();
      page.answers.set('/api/me', () => me.promise);
      await tap($('ai-buy'));
      await settle();
      page.answers.set(PREVIEW[tool], previewAnswer(tool, hexId('8')));
      await tapSubmit(opened);
      expect(visibleText($('ai-credits')), tool).toBe(previewLine(tool, null));
      expect($('ai-credits').querySelector('a'), tool).toBeNull();
      me.resolve(meWith(2));
      await settle();
      await settle();
      expect(visibleText($('ai-credits')), tool).toBe(previewLine(tool, 2));
    }
  });

  it('with free previews, the account read after one lookup answers after the read of the next lookup was asked: its older balance is dropped (D2-PAGE-5: M3, M4)', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const opened = await open(tool, { freePreviews: true });
      const { $, page } = opened;
      page.answers.set(PREVIEW[tool], previewAnswer(tool));
      await tapSubmit(opened);
      // Each paid request makes its image, charged, and every answer is lost; each lookup finds its image at once.
      page.answers.set(ASSETS, () => ({ status: 200, body: { assets: opened.posts().map((_, n) => asset(hexId(n === 0 ? 'b' : 'a'), tool, at(2_000 + n), { request_ref: opened.refOf(n) })) } }));
      page.answers.set(POST[tool], new TypeError('Load failed'));
      const first = later<FetchAnswer>();
      page.answers.set('/api/me', () => first.promise);
      await tap($('ai-buy'));
      await settle();
      expect($('ai-result-title').textContent, tool).toBe(resultTitleOf(tool));
      page.answers.set(PREVIEW[tool], previewAnswer(tool, hexId('8')));
      await tapSubmit(opened);
      const second = later<FetchAnswer>();
      page.answers.set('/api/me', () => second.promise);
      await tap($('ai-buy'));
      await settle();
      expect(opened.posts(), tool).toHaveLength(2);
      expect($('ai-result-title').textContent, tool).toBe(resultTitleOf(tool));
      // The first read answers now, with the balance from before the second image was charged.
      first.resolve(meWith(4));
      await settle();
      await settle();
      page.answers.set(PREVIEW[tool], previewAnswer(tool, hexId('7')));
      await tapSubmit(opened);
      expect(visibleText($('ai-credits')), tool).toBe(previewLine(tool, null));
      second.resolve(meWith(3));
      await settle();
      await settle();
      expect(visibleText($('ai-credits')), tool).toBe(previewLine(tool, 3));
    }
  });
});

describe('a 401 on the result\'s paid button pressed from the keyboard (delta round 2: D2-PAGE-3)', () => {
  it('focus goes to "Sign in to get the cover" or "Sign in to get the code", which takes the hidden paid button\'s place; in production it stays on the form\'s button', async () => {
    const unauthorized: FetchAnswer = { status: 401, body: { error: { code: 'unauthorized', message: 'Sign in.' } } };
    for (const tool of ['cover', 'qr'] as const) {
      const opened = await open(tool, { freePreviews: true });
      const { $, page } = opened;
      page.answers.set(PREVIEW[tool], previewAnswer(tool));
      await tapSubmit(opened);
      page.answers.set(POST[tool], unauthorized);
      $('ai-buy').focus();
      await tap($('ai-buy'));
      expect($('ai-result-error').textContent.startsWith('You are signed out.'), tool).toBe(true);
      expect($('ai-buy').hidden, tool).toBe(true);
      expect($('ai-signin').hidden, tool).toBe(false);
      expect($('ai-signin').textContent, tool).toBe(tool === 'cover' ? 'Sign in to get the cover' : 'Sign in to get the code');
      expect(page.activeElement, tool).toBe($('ai-signin'));

      const paid = await open(tool);
      paid.page.answers.set(POST[tool], unauthorized);
      paid.$('ai-submit').focus();
      await tapSubmit(paid);
      expect(paid.$('ai-error').textContent.startsWith('You are signed out.'), tool).toBe(true);
      expect(paid.$('ai-submit').textContent, tool).toBe(tool === 'cover' ? 'Sign in to make the cover' : 'Sign in to make the code');
      expect(paid.page.activeElement, tool).toBe(paid.$('ai-submit'));
    }
  });

  it('the cover page\'s 401 problem: "Sign in again to get the cover." in production, which makes no preview; "… the full cover." with free previews (W3, P4)', async () => {
    const unauthorized: FetchAnswer = { status: 401, body: { error: { code: 'unauthorized', message: 'Sign in.' } } };
    // The title in bold, then the message, then the link to sign in that comes back to the page (showProblem).
    const said = (box: FakeElement): [string, string, string | null] => [box.querySelector('strong')?.textContent ?? '', box.textContent, box.querySelector('a')?.getAttribute('href') ?? null];
    // Production: the form's button, before and after a first cover ("Make the cover", "Make another").
    for (const first of [false, true]) {
      const opened = await open('cover');
      const { $, page } = opened;
      if (first) {
        page.answers.set(POST.cover, coverAnswer());
        await tapSubmit(opened);
        expect($('ai-submit').textContent).toBe('Make another (1 credit)');
      }
      page.answers.set(POST.cover, unauthorized);
      await tapSubmit(opened);
      expect(said($('ai-error')), `production, first cover ${first}`).toEqual(['You are signed out. ', 'You are signed out. Sign in again to get the cover. Sign in', '/login?next=%2Ftools%2Fog-image-generator%3Fresume%3D1']);
    }
    // Free previews: "Get the cover" on a preview, and "New cover" after a full cover.
    for (const control of ['ai-buy', 'ai-regenerate'] as const) {
      const opened = await open('cover', { freePreviews: true });
      const { $, page } = opened;
      page.answers.set(PREVIEW.cover, coverPreview());
      await tapSubmit(opened);
      if (control === 'ai-regenerate') {
        page.answers.set(POST.cover, coverAnswer());
        await tap($('ai-buy'));
        expect($('ai-regenerate').hidden).toBe(false);
      }
      page.answers.set(POST.cover, unauthorized);
      await tap($(control));
      expect(said($('ai-result-error')), control).toEqual(['You are signed out. ', 'You are signed out. Sign in again to get the full cover. Sign in', '/login?next=%2Ftools%2Fog-image-generator%3Fresume%3D1']);
    }
    // The QR page's 401 problem is the same in both modes.
    for (const freePreviews of [false, true]) {
      const opened = await open('qr', { freePreviews });
      const { $, page } = opened;
      if (freePreviews) {
        page.answers.set(PREVIEW.qr, qrPreview());
        await tapSubmit(opened);
      }
      page.answers.set(POST.qr, unauthorized);
      await tap($(freePreviews ? 'ai-buy' : 'ai-submit'));
      expect($(freePreviews ? 'ai-result-error' : 'ai-error').textContent, String(freePreviews)).toBe('You are signed out. Sign in again to get the PNG and SVG. Sign in');
    }
  });
});

describe('no balance while the paid request itself runs (review of 4c7fc4f and 37d0722: R1-PAID-1)', () => {
  const meReads = (opened: Opened): number => opened.page.fetchCalls.filter((call) => call.url === '/api/me').length;
  const making = (tool: Tool): string => (tool === 'cover' ? 'Making the cover…' : 'Making the code…');
  const buyLabel = (tool: Tool): string => (tool === 'cover' ? coverScript.resultLabels(1).buy : qrScript.buyLabel(1));
  const unavailable: FetchAnswer = { status: 503, body: { error: { code: 'ai_unavailable', message: 'The image service did not answer. Nothing was charged.' } } };

  it('with free previews, "Get the cover" or "Get the code" whose answer is held up: the line beside it states no balance from the tap on, the button keeps saying what it does, and no account is read meanwhile', async () => {
    for (const outcome of ['refused', 'made'] as const) {
      for (const tool of ['cover', 'qr'] as const) {
        const where = `${tool}, ${outcome}`;
        const opened = await open(tool, { freePreviews: true });
        const { $, page } = opened;
        page.answers.set(PREVIEW[tool], previewAnswer(tool));
        await tapSubmit(opened);
        expect(visibleText($('ai-credits')), where).toBe(previewLine(tool, 5));
        // The server makes the image and takes the credit (4 left), but its answer is held up on the way back.
        const stalled = later<FetchAnswer>();
        page.answers.set(POST[tool], () => stalled.promise);
        page.answers.set('/api/me', () => meWith(outcome === 'made' ? 4 : 5));
        const reads = meReads(opened);
        await tap($('ai-buy'));
        expect(opened.posts(), where).toHaveLength(1);
        expect($('ai-buy').textContent, where).toBe(making(tool));
        expect(visibleText($('ai-credits')), where).toBe(previewLine(tool, null));
        // A stalled answer: still no balance, and no account read, which could answer from before the charge.
        vi.advanceTimersByTime(20_000);
        await settle();
        await settle();
        expect(visibleText($('ai-credits')), where).toBe(previewLine(tool, null));
        expect($('ai-buy').textContent, where).toBe(making(tool));
        expect(meReads(opened), where).toBe(reads);
        if (outcome === 'refused') {
          // Nothing was charged: the account is read once the lock is released, and the line states its balance again.
          stalled.resolve(unavailable);
          await settle();
          await settle();
          await settle();
          expect($('ai-result-error').textContent.startsWith('The image service did not answer.'), where).toBe(true);
          expect($('ai-buy').textContent, where).toBe(buyLabel(tool));
          expect(meReads(opened), where).toBe(reads + 1);
          expect(visibleText($('ai-credits')), where).toBe(previewLine(tool, 5));
        } else {
          // The answer gives the balance (its usage): the next preview's line states it with no account read.
          stalled.resolve(tool === 'cover' ? coverAnswer() : qrAnswer());
          await settle();
          await settle();
          expect($('ai-result-title').textContent, where).toBe(resultTitleOf(tool));
          page.answers.set(PREVIEW[tool], previewAnswer(tool, hexId('8')));
          await tapSubmit(opened);
          expect($('ai-result-title').textContent, where).toBe('Preview');
          expect(visibleText($('ai-credits')), where).toBe(previewLine(tool, 4));
          expect(meReads(opened), where).toBe(reads);
        }
      }
    }
  });

  it('cover with free previews, "Make it now" whose answer is held up while a preview is on screen: the line beside the locked "Get the cover" states no balance', async () => {
    const opened = await open('cover', { freePreviews: true });
    const { $, page } = opened;
    page.answers.set(PREVIEW.cover, coverPreview());
    await tapSubmit(opened);
    page.answers.set(PREVIEW.cover, { status: 429, body: { error: { code: 'rate_limited', message: 'Limit.' } } });
    await tapSubmit(opened);
    expect(visibleText($('ai-credits'))).toBe(previewLine('cover', 5));
    const direct = $('ai-error').querySelector('button')!;
    expect(direct.textContent).toBe('Make it now (1 credit)');
    const stalled = later<FetchAnswer>();
    page.answers.set(POST.cover, () => stalled.promise);
    page.answers.set('/api/me', () => meWith(4));
    const reads = meReads(opened);
    await tap(direct);
    expect(direct.textContent).toBe('Making the cover…');
    expect($('ai-buy').textContent).toBe('Get the cover (1 credit)');
    expect(held($('ai-buy'))).toBe(true);
    expect(visibleText($('ai-credits'))).toBe(previewLine('cover', null));
    vi.advanceTimersByTime(20_000);
    await settle();
    await settle();
    expect(visibleText($('ai-credits'))).toBe(previewLine('cover', null));
    expect(meReads(opened)).toBe(reads);
    stalled.resolve(coverAnswer());
    await settle();
    await settle();
    expect($('ai-result-title').textContent).toBe('Your cover');
    expect(opened.posts()).toHaveLength(1);
  });

  it('production: the note beside the busy button is left as it is while the request runs (it states a balance only when the account cannot pay, and then nothing is charged), and a refusal brings the balance back', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const script = scriptOf(tool);
      const opened = await open(tool, { me: (meWith(0) as { body: unknown }).body });
      const { $, page } = opened;
      const short = `${script.chargeNote(1, false)} You have 0 credits for AI images. ${FREE_PLAN_RULE} See top-ups and plans`;
      expect(visibleText($('ai-charge-note')), tool).toBe(short);
      const stalled = later<FetchAnswer>();
      page.answers.set(POST[tool], () => stalled.promise);
      page.answers.set('/api/me', () => meWith(0));
      await tapSubmit(opened);
      expect($('ai-submit').textContent, tool).toBe(making(tool));
      expect(visibleText($('ai-charge-note')), tool).toBe(short);
      stalled.resolve({ status: 402, body: { error: { code: 'ai_credits_required', message: 'No credits.' } } });
      await settle();
      await settle();
      await settle();
      expect($('ai-submit').textContent, tool).toBe(script.submitLabel(1, true, false));
      expect(visibleText($('ai-charge-note')), tool).toBe(short);
    }
  });
});

describe('the printed labels (production test of 2026-12-05, plan item E)', () => {
  const PRINTED = /<button class="btn btn-primary" id="ai-submit" type="submit" data-preview-label="Make a preview" disabled autocomplete="off">([^<]*)<\/button>/;

  it('production prints the paid button with its price: the words the script gives a signed-in visitor, so they do not change; signed out they change once, to the sign-in', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const html = paidOnly.pages.find((entry) => entry.outPath === OUT[tool])?.html ?? '';
      const printed = PRINTED.exec(html)?.[1];
      // From the one number in src/config.ts (the site token ai.creditsPerImageText), as the script's from GET /api/config.
      expect(printed, tool).toBe(scriptOf(tool).submitLabel(AI.creditsPerImage, true, false));
      expect(printed, tool).toBe(`${tool === 'cover' ? 'Make the cover' : 'Make the code'} (${AI.creditsPerImage} credit${AI.creditsPerImage === 1 ? '' : 's'})`);
      const signedIn = await open(tool, { credits: AI.creditsPerImage });
      expect(signedIn.$('ai-submit').textContent, tool).toBe(printed);
      const signedOut = await open(tool, { signedIn: false });
      expect(signedOut.$('ai-submit').textContent, tool).toBe(tool === 'cover' ? 'Sign in to make the cover' : 'Sign in to make the code');
    }
  });

  it('the build with free previews is unchanged: its button prints "Make a free preview"', () => {
    for (const tool of ['cover', 'qr'] as const) {
      const html = withPreviews.pages.find((entry) => entry.outPath === OUT[tool])?.html ?? '';
      expect(html, tool).toContain('<button class="btn btn-primary" id="ai-submit" type="submit" disabled autocomplete="off">Make a free preview</button>');
      expect(PRINTED.test(html), tool).toBe(false);
    }
  });
});

/* ------------------------------------------------------------------ the live hold and the request reference */

// The cover and QR pages' side of docs/proposals/2026-12-live-hold.md (option C: one running paid request per account and
// tool, announced) and 2026-12-request-ref.md (one image per request reference), as the owner approved them on
// 2026-12-05 (the sentences of choice 5.2 (b), sentence 8 on a refused tap and on a takeover, the early stop, "at the
// latest"), with the display copy (preview_url) and the paid POST aborted at its deadline (plan of 2026-12-05, item D).
const SERVER_409: Record<Tool, string> = {
  cover: 'Your earlier cover request may still be in progress. Nothing was charged for this one. If the cover is made, it is listed under Recent AI images in your dashboard.',
  qr: 'Your earlier QR code request may still be in progress. Nothing was charged for this one. If the QR code is made, it is listed under Recent AI images in your dashboard.',
};
const REF_USED = 'This request reference was already used for another image. Nothing was charged. See Recent AI images in your dashboard.';
const OTHER_REF = '7'.repeat(32);
const FOUND_ID = hexId('b');
const PNG_OF = (id: string): string => `${APP}/i/ai/${id}.png`;
const JPG_OF = (id: string): string => `${APP}/i/ai/${id}-display.jpg`;

/** A running request as the server names it (src/ai/runs.ts RunningRequest), `runningMs` into its run. */
const runningEntry = (tool: Tool, ref: string, runningMs: number): Record<string, unknown> => ({
  tool,
  request_ref: ref,
  started_at: new Date(Date.now() - runningMs).toISOString(),
  ends_at: new Date(Date.now() - runningMs + AI.modelCreditHoldMs).toISOString(),
  running_ms: runningMs,
});
/** The 409 a paid POST gets while a request of its tool runs (src/ai/runs.ts requestInProgressError). */
const inProgress = (tool: Tool, ref: string, runningMs = 12_000, of: Tool = tool): FetchAnswer => ({
  status: 409,
  headers: { 'retry-after': '10' },
  body: { error: { code: 'conflict', message: SERVER_409[of], details: { reason: 'request_in_progress', ...runningEntry(of, ref, runningMs), retry_after_seconds: 10 } } },
});
/** A paid image of `tool` with reference `ref`, as GET /api/ai/assets lists it, with its display copy. */
const foundAsset = (tool: Tool, ref: string, extra: Record<string, unknown> = {}): Record<string, unknown> =>
  asset(FOUND_ID, tool, at(1_000), { request_ref: ref, preview_url: JPG_OF(FOUND_ID), ...extra });
const svgOf = (parent: string): Record<string, unknown> => asset(hexId('e'), 'qr_svg', at(1_000), { parent_id: parent });
/** A listing: the images, and the running requests read with them (src/routes/ai.ts GET /api/ai/assets). */
const listing = (assets: unknown[], running?: unknown[]): FetchAnswer => ({ status: 200, body: running === undefined ? { assets } : { assets, running } });
const imageOf = (opened: Opened): { src: string; alt: string } => opened.$('ai-image') as unknown as { src: string; alt: string };
const sizeLine = (tool: Tool): string => (tool === 'cover' ? '1200 × 630 PNG. It is kept until you delete it in the dashboard. On the Free plan it carries the corner mark.' : '2048 × 2048 PNG, kept until you delete it in the dashboard. On the Free plan it carries the corner mark.');
const STATUS_LOOKING: Record<Tool, string> = { cover: 'Checking whether the cover was made.', qr: 'Checking whether the QR code was made.' };

describe('the live hold and the request reference: the words (owner\'s approval of 2026-12-05)', () => {
  it('the notes of a request taken over, sentence 8, and "at the latest", exactly as approved', () => {
    expect(coverScript.EARLIER).toEqual({
      open: 'A cover you asked for earlier may still be in progress. Looking in your account for it.',
      refused: 'A cover you asked for earlier may still be in progress, so nothing was made or charged just now. Looking in your account for that cover.',
    });
    expect(qrScript.EARLIER).toEqual({
      open: 'A QR code you asked for earlier may still be in progress. Looking in your account for it.',
      refused: 'A QR code you asked for earlier may still be in progress, so nothing was made or charged just now. Looking in your account for that QR code.',
    });
    const time = 'Dec 5, 2026, 12:06 PM';
    const tail = ` It can still be made until ${time} (your time), and this page keeps looking until then at the latest.`;
    for (const script of [coverScript, qrScript]) {
      expect(script.lookingNote(time, 'open')).toBe(`${script.EARLIER.open}${tail}`);
      expect(script.lookingNote(time, 'refused')).toBe(`${script.EARLIER.refused}${tail}`);
      expect(script.lookingNote(time)).toBe(`${script.LOOKING.note}${tail}`);
      expect(script.lookingNote(time, null)).toBe(`${script.LOOKING.note}${tail}`);
      // Past the time: the note alone.
      expect(script.lookingNote('', 'open')).toBe(script.EARLIER.open);
      expect(script.lookingNote('', 'refused')).toBe(script.EARLIER.refused);
    }
    expect(coverScript.earlierFoundNote(1)).toBe('We looked in your account for the cover you asked for earlier: it was made and charged once (1 credit).');
    expect(qrScript.earlierFoundNote(1)).toBe('We looked in your account for the QR code you asked for earlier: it was made and charged once (1 credit, for the PNG and SVG together).');
    // "1 credit" is the count the page is given (GET /api/config credits_per_image, AI.creditsPerImage): never hard-coded.
    expect(coverScript.earlierFoundNote(2)).toBe('We looked in your account for the cover you asked for earlier: it was made and charged once (2 credits).');
    expect(qrScript.earlierFoundNote(2)).toBe('We looked in your account for the QR code you asked for earlier: it was made and charged once (2 credits, for the PNG and SVG together).');
    // The server's own sentences, which the pages show only when they meet an answer they do not take over.
    const runs = read('src/ai/runs.ts');
    expect(runs).toContain(`cover: '${SERVER_409.cover}',`);
    expect(runs).toContain(`qr: '${SERVER_409.qr}',`);
    expect(read('src/ai/service.ts')).toContain(`'${REF_USED}'`);
  });

  it('refusedForRunning and runningRecord: only a 409 request_in_progress (or a credits_held that may be a running request) of this tool, with a ref and a running time', () => {
    const now = Date.parse('2026-12-05T12:00:00Z');
    const body = (details: Record<string, unknown>, code = 'conflict'): unknown => ({ error: { code, message: 'x', details } });
    const good = { reason: 'request_in_progress', tool: 'cover', request_ref: OTHER_REF, running_ms: 12_000 };
    expect(tools.refusedForRunning({ status: 409, body: body(good) }, 'cover', now)).toEqual({ tool: 'cover', ref: OTHER_REF, at: now - 12_000 });
    // Another tool, another reason, another code or status, or no details: not a refusal by a running request of this tool.
    expect(tools.refusedForRunning({ status: 409, body: body(good) }, 'qr', now)).toBeNull();
    expect(tools.refusedForRunning({ status: 409, body: body({ ...good, reason: 'request_ref_used' }) }, 'cover', now)).toBeNull();
    expect(tools.refusedForRunning({ status: 409, body: body({ reason: 'request_ref_used' }) }, 'cover', now)).toBeNull();
    expect(tools.refusedForRunning({ status: 409, body: body(good, 'ai_busy') }, 'cover', now)).toBeNull();
    expect(tools.refusedForRunning({ status: 503, body: body(good) }, 'cover', now)).toBeNull();
    expect(tools.refusedForRunning({ status: 409, body: { error: { code: 'conflict', message: 'x' } } }, 'cover', now)).toBeNull();
    expect(tools.refusedForRunning({ status: 409, body: null }, 'cover', now)).toBeNull();
    // A malformed running request: not one.
    for (const bad of [{ request_ref: 'A'.repeat(32) }, { request_ref: 'a'.repeat(31) }, { request_ref: 42 }, { running_ms: -1 }, { running_ms: '12' }, { running_ms: Number.NaN }, { running_ms: undefined }, { running_ms: AI.modelCreditHoldMs + 1 }]) {
      expect(tools.refusedForRunning({ status: 409, body: body({ ...good, ...bad }) }, 'cover', now), JSON.stringify(bad)).toBeNull();
    }
    expect(tools.runningRecord({ tool: 'qr', request_ref: OTHER_REF, running_ms: 0 }, 'qr', now)).toEqual({ tool: 'qr', ref: OTHER_REF, at: now });
    expect(tools.runningRecord({ tool: 'qr', request_ref: OTHER_REF, running_ms: AI.modelCreditHoldMs }, 'qr', now)).toEqual({ tool: 'qr', ref: OTHER_REF, at: now - AI.modelCreditHoldMs });
    expect(tools.runningRecord(null, 'qr', now)).toBeNull();
    // credits_held: held by a request that may still be running, which the server names (details.running): only one of
    // this tool, and never when every hold is one of a request that stopped.
    const held = (extra: Record<string, unknown>): unknown => body({ reason: 'credits_held', holds: 1, stopped_requests: 0, running: [{ tool: 'cover', request_ref: OTHER_REF, running_ms: 5000 }], ...extra }, 'ai_busy');
    expect(tools.refusedForRunning({ status: 503, body: held({}) }, 'cover', now)).toEqual({ tool: 'cover', ref: OTHER_REF, at: now - 5000 });
    expect(tools.refusedForRunning({ status: 503, body: held({}) }, 'qr', now)).toBeNull();
    expect(tools.refusedForRunning({ status: 503, body: held({ stopped_requests: 1 }) }, 'cover', now)).toBeNull();
    expect(tools.refusedForRunning({ status: 503, body: held({ running: [] }) }, 'cover', now)).toBeNull();
  });
});

describe('the page opens while a paid request of its tool runs (GET /api/me ai_running: another entry, tab or device)', () => {
  for (const tool of ['cover', 'qr'] as const) {
    it(`${tool}: it takes the request over (its own entry's record, no title), locked, with the "opens" note; the image found is shown with sentence 8, its display copy in the frame`, async () => {
      const me = { ...ME, ai_running: [runningEntry(tool, OTHER_REF, 20_000)] };
      let look = 0;
      const opened = await open(tool, {
        me,
        answers: [[ASSETS, () => (look++ < 1 ? listing([], [runningEntry(tool, OTHER_REF, 21_000)]) : listing(tool === 'qr' ? [svgOf(FOUND_ID), foundAsset(tool, OTHER_REF)] : [foundAsset(tool, OTHER_REF)], []))]],
      });
      const { $ } = opened;
      const takenAt = Date.now() - 20_000;
      // Locked from the start, with the lookup's words: no paid button while that request may still make and charge.
      expect(held($('ai-submit')), tool).toBe(true);
      expect($('ai-submit').textContent, tool).toBe(scriptOf(tool).LOOKING.label);
      expect(record(opened), tool).toEqual({ tool, ref: OTHER_REF, at: takenAt });
      expect(visibleText($('ai-charge-note')), tool).toBe(scriptOf(tool).lookingNote(tools.stillRunningUntil(takenAt), 'open'));
      expect($('ai-status').textContent, tool).toBe(STATUS_LOOKING[tool]);
      await passLookups(opened);
      expect(opened.posts(), tool).toHaveLength(0);
      expect(opened.lookups(), tool).toHaveLength(2);
      expect($('ai-result-title').textContent, tool).toBe(resultTitleOf(tool));
      expect(imageLine(opened).textContent, tool).toBe(`${scriptOf(tool).earlierFoundNote(1)} ${sizeLine(tool)}`);
      // The frame shows the display copy; the links keep the PNG; the alt is the heading's words (no title is known).
      expect(imageOf(opened).src, tool).toBe(JPG_OF(FOUND_ID));
      expect(imageOf(opened).alt, tool).toBe(resultTitleOf(tool));
      if (tool === 'cover') {
        expect($('ai-open').getAttribute('href')).toBe(PNG_OF(FOUND_ID));
        expect($('ai-meta-code').textContent).toBe(coverScript.coverMetaTags(PNG_OF(FOUND_ID), 1200, 630, ''));
        expect($('ai-meta-code').textContent).not.toContain('og:image:alt');
        expect($('ai-meta-code').textContent).toContain(`<meta property="og:image" content="${PNG_OF(FOUND_ID)}">`);
      } else {
        expect($('ai-png').getAttribute('href')).toBe(PNG_OF(FOUND_ID));
        expect($('ai-svg').getAttribute('href')).toBe(`${APP}/i/ai/${hexId('e')}.svg`);
        expect($('ai-svg').hidden).toBe(false);
      }
      expect($('ai-status').textContent, tool).toBe(scriptOf(tool).readyStatus(1));
      expect(record(opened), tool).toBeNull();
      expect($('ai-submit').disabled, tool).toBe(false);
      expect($('ai-submit').textContent, tool).toBe('Make another (1 credit)');
      expect($('ai-error').hidden, tool).toBe(true);
    });

    it(`${tool}: nothing running of this tool (the other tool's, none, a server without the field, or a malformed entry): the paid button is offered, nothing looked up`, async () => {
      const other: Tool = tool === 'cover' ? 'qr' : 'cover';
      const cases: Array<[string, unknown]> = [
        ['the other tool', [runningEntry(other, OTHER_REF, 5000)]],
        ['none', []],
        ['an older server', undefined],
        ['not a list', { tool }],
        ['a bad ref', [{ ...runningEntry(tool, OTHER_REF, 5000), request_ref: 'nope' }]],
        ['a negative time', [{ ...runningEntry(tool, OTHER_REF, 5000), running_ms: -5 }]],
        ['no time', [{ tool, request_ref: OTHER_REF }]],
        ['longer than any request runs', [runningEntry(tool, OTHER_REF, AI.modelCreditHoldMs + 1000)]],
      ];
      for (const [label, list] of cases) {
        const me = list === undefined ? ME : { ...ME, ai_running: list };
        const opened = await open(tool, { me });
        await settle();
        expect(opened.$('ai-submit').disabled, `${tool}, ${label}`).toBe(false);
        expect(opened.$('ai-submit').textContent, `${tool}, ${label}`).toBe(scriptOf(tool).submitLabel(1, true, false));
        expect(opened.lookups(), `${tool}, ${label}`).toHaveLength(0);
        expect(record(opened), `${tool}, ${label}`).toBeNull();
      }
    });

    it(`${tool}: an entry with a record of its own looks up its own request, whatever ai_running names (today's path)`, async () => {
      const first = await open(tool);
      first.page.answers.set(POST[tool], () => new Promise<FetchAnswer>(() => undefined));
      await tapSubmit(first);
      const own = first.refOf();
      const again = await reopen(first, { me: { ...ME, ai_running: [runningEntry(tool, OTHER_REF, 3000)] } });
      expect(record(again), tool).toMatchObject({ tool, ref: own });
      expect(visibleText(again.$('ai-charge-note')), tool).toBe(lookingNoteOf(again, scriptOf(tool)));
      expect(visibleText(again.$('ai-charge-note')), tool).toContain(scriptOf(tool).LOOKING.note);
    });

    it(`${tool}: a reference this tab has cleared is not taken over again (its row may outlive its answer for a moment)`, async () => {
      const first = await open(tool);
      first.page.answers.set(POST[tool], tool === 'cover' ? coverAnswer() : qrAnswer());
      await tapSubmit(first);
      const ref = first.refOf();
      expect(record(first), tool).toBeNull();
      const again = await reopen(first, { me: { ...ME, ai_running: [runningEntry(tool, ref, 4000)] } });
      await settle();
      expect(again.$('ai-submit').disabled, tool).toBe(false);
      expect(again.lookups(), tool).toHaveLength(0);
      expect(record(again), tool).toBeNull();
    });

    it(`${tool}: not found by the end of its window: the "could not tell" problem, and only then the paid button`, async () => {
      const opened = await open(tool, { me: { ...ME, ai_running: [runningEntry(tool, OTHER_REF, 60_000)] } });
      const takenAt = Date.now() - 60_000;
      await passFirstLooks();
      expect(held(opened.$('ai-submit')), tool).toBe(true);
      await passLookups(opened);
      expect(opened.lookups(), tool).toHaveLength(tools.lookupWaits(takenAt, takenAt + 60_000).length);
      const problem = scriptOf(tool).lostProblem(1);
      expect(opened.$('ai-error').textContent, tool).toBe(`${problem.title} ${problem.message} ${problem.action?.text}`);
      expect(opened.$('ai-submit').disabled, tool).toBe(false);
      expect(record(opened), tool).toBeNull();
    });

    it(`${tool}: a reload of the entry that took a request over goes on with the lookup`, async () => {
      const opened = await open(tool, { me: { ...ME, ai_running: [runningEntry(tool, OTHER_REF, 20_000)] } });
      const taken = record(opened);
      const again = await reopen(opened, { me: { ...ME, ai_running: [] } });
      expect(record(again), tool).toEqual(taken);
      expect(held(again.$('ai-submit')), tool).toBe(true);
      expect(again.lookups().length, tool).toBeGreaterThan(0);
      again.page.answers.set(ASSETS, listing(tool === 'qr' ? [svgOf(FOUND_ID), foundAsset(tool, OTHER_REF)] : [foundAsset(tool, OTHER_REF)]));
      await passLookups(again);
      expect(again.$('ai-result-title').textContent, tool).toBe(resultTitleOf(tool));
      expect(record(again), tool).toBeNull();
    });
  }

  it('with free previews: a preview kept for after the sign-in stays when the image found is of a request taken over; the page\'s own request\'s still clears it', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const kept = tool === 'cover' ? savedCoverPreview() : { preview: { ...savedCoverPreview().preview, image_url: `${APP}/i/ai/${hexId('2')}.png`, width: 600, height: 600, encoded_url: 'https://example.com/menu', values: { url: 'https://example.com/menu', style: 'editorial', palette: [] } } };
      const opened = await open(tool, {
        freePreviews: true,
        search: '?resume=1',
        storage: { [STATE_KEY[tool]]: kept },
        me: { ...ME, ai_running: [runningEntry(tool, OTHER_REF, 10_000)] },
        answers: [[ASSETS, listing(tool === 'qr' ? [svgOf(FOUND_ID), foundAsset(tool, OTHER_REF)] : [foundAsset(tool, OTHER_REF)])]],
      });
      await passLookups(opened);
      expect(imageLine(opened).textContent.startsWith(scriptOf(tool).earlierFoundNote(1)), tool).toBe(true);
      expect(opened.page.sessionStorage.getItem(STATE_KEY[tool]), tool).not.toBeNull();
    }
  });
});

describe('a tap the server refuses because a request of its tool runs (409 request_in_progress)', () => {
  for (const tool of ['cover', 'qr'] as const) {
    it(`${tool}: another request named: one POST, the record replaced by it (no title), still locked, the "refused" note; found: sentence 8`, async () => {
      const opened = await open(tool);
      const { $, page } = opened;
      let look = 0;
      page.answers.set(ASSETS, () => (look++ < 2 ? listing([], [runningEntry(tool, OTHER_REF, 15_000)]) : listing(tool === 'qr' ? [svgOf(FOUND_ID), foundAsset(tool, OTHER_REF)] : [foundAsset(tool, OTHER_REF)], [])));
      page.answers.set(POST[tool], inProgress(tool, OTHER_REF, 12_000));
      await tapSubmit(opened);
      const refusedAt = Date.now() - 12_000;
      expect(opened.posts(), tool).toHaveLength(1);
      expect(opened.refOf(), tool).not.toBe(OTHER_REF);
      expect(record(opened), tool).toEqual({ tool, ref: OTHER_REF, at: refusedAt });
      expect(held($('ai-submit')), tool).toBe(true);
      expect($('ai-submit').textContent, tool).toBe(scriptOf(tool).LOOKING.label);
      expect(visibleText($('ai-charge-note')), tool).toBe(scriptOf(tool).lookingNote(tools.stillRunningUntil(refusedAt), 'refused'));
      expect($('ai-status').textContent, tool).toBe(STATUS_LOOKING[tool]);
      expect($('ai-error').hidden, tool).toBe(true);
      // The page's own reference got its answer (refused): another entry holding it drops it.
      expect((page.history.state as { ltcPaidCleared?: string[] }).ltcPaidCleared, tool).toContain(opened.refOf());
      await passLookups(opened);
      expect(opened.posts(), tool).toHaveLength(1);
      expect(imageLine(opened).textContent, tool).toBe(`${scriptOf(tool).earlierFoundNote(1)} ${sizeLine(tool)}`);
      expect(imageOf(opened).alt, tool).toBe(resultTitleOf(tool));
      expect(imageOf(opened).src, tool).toBe(JPG_OF(FOUND_ID));
      if (tool === 'cover') expect($('ai-meta-code').textContent).not.toContain('og:image:alt');
      expect(record(opened), tool).toBeNull();
      expect($('ai-submit').disabled, tool).toBe(false);
    });

    it(`${tool}: another request named and not found by the end: the "could not tell" problem, then the paid button`, async () => {
      const opened = await open(tool);
      opened.page.answers.set(POST[tool], inProgress(tool, OTHER_REF, 90_000));
      await tapSubmit(opened);
      const refusedAt = Date.now() - 90_000;
      await passLookups(opened);
      expect(opened.lookups(), tool).toHaveLength(tools.lookupWaits(refusedAt, refusedAt + 90_000).length);
      const problem = scriptOf(tool).lostProblem(1);
      expect(opened.$('ai-error').textContent, tool).toBe(`${problem.title} ${problem.message} ${problem.action?.text}`);
      expect(opened.$('ai-submit').disabled, tool).toBe(false);
      expect(opened.$('ai-submit').textContent, tool).toBe(scriptOf(tool).submitLabel(1, true, false));
      expect(record(opened), tool).toBeNull();
    });

    it(`${tool}: the early stop: once a look shows the request it was refused for neither running nor made, the lookup ends`, async () => {
      const opened = await open(tool);
      let look = 0;
      opened.page.answers.set(ASSETS, () => (look++ < 1 ? listing([], [runningEntry(tool, OTHER_REF, 15_000)]) : listing([asset(hexId('a'), tool, at(-3_600_000))], [])));
      opened.page.answers.set(POST[tool], inProgress(tool, OTHER_REF));
      await tapSubmit(opened);
      await passLookups(opened);
      expect(opened.lookups(), tool).toHaveLength(2);
      const problem = scriptOf(tool).lostProblem(1);
      expect(opened.$('ai-error').textContent, tool).toBe(`${problem.title} ${problem.message} ${problem.action?.text}`);
      expect(opened.$('ai-submit').disabled, tool).toBe(false);
      expect(record(opened), tool).toBeNull();
    });

    it(`${tool}: the 409 names this page's own reference (its request delivered twice): the lookup of its own request, its own note and found line`, async () => {
      const opened = await open(tool);
      let ref = '';
      let look = 0;
      opened.page.answers.set(POST[tool], (call) => {
        ref = (JSON.parse(String(call.init?.body)) as { request_ref: string }).request_ref;
        return inProgress(tool, ref, 2000);
      });
      opened.page.answers.set(ASSETS, () => (look++ < 1 ? listing([], [runningEntry(tool, ref, 3000)]) : listing(tool === 'qr' ? [svgOf(FOUND_ID), foundAsset(tool, ref)] : [foundAsset(tool, ref)], [])));
      await tapSubmit(opened);
      expect(record(opened), tool).toMatchObject({ tool, ref });
      expect(visibleText(opened.$('ai-charge-note')), tool).toBe(lookingNoteOf(opened, scriptOf(tool)));
      await passLookups(opened);
      expect(imageLine(opened).textContent, tool).toBe(`${scriptOf(tool).foundNote(1)} ${sizeLine(tool)}`);
      expect(record(opened), tool).toBeNull();
    });

    it(`${tool}: the 409 names this page's own reference, and the first look shows it neither running nor made: stopped at once (it was named running)`, async () => {
      const opened = await open(tool);
      opened.page.answers.set(POST[tool], (call) => inProgress(tool, (JSON.parse(String(call.init?.body)) as { request_ref: string }).request_ref, 2000));
      opened.page.answers.set(ASSETS, listing([], []));
      await tapSubmit(opened);
      await passLookups(opened);
      expect(opened.lookups(), tool).toHaveLength(1);
      expect(opened.$('ai-error').textContent.startsWith(scriptOf(tool).lostProblem(1).title), tool).toBe(true);
    });

    it(`${tool}: a 409 that names the other tool, or a conflict for another reason: the server's words under "That did not work.", the record cleared, unlocked, nothing looked up`, async () => {
      const other: Tool = tool === 'cover' ? 'qr' : 'cover';
      for (const [label, answer, message] of [
        ['the other tool', inProgress(tool, OTHER_REF, 5000, other), SERVER_409[other]],
        ['another reason', { status: 409, body: { error: { code: 'conflict', message: 'Another conflict.', details: { reason: 'something_else' } } } }, 'Another conflict.'],
        ['request_ref_used', { status: 409, body: { error: { code: 'conflict', message: REF_USED, details: { reason: 'request_ref_used' } } } }, REF_USED],
      ] as Array<[string, FetchAnswer, string]>) {
        const opened = await open(tool);
        opened.page.answers.set(POST[tool], answer);
        await tapSubmit(opened);
        expect(opened.posts(), `${tool}, ${label}`).toHaveLength(1);
        expect(opened.lookups(), `${tool}, ${label}`).toHaveLength(0);
        expect(opened.$('ai-error').textContent, `${tool}, ${label}`).toBe(`That did not work. ${message}`);
        expect(record(opened), `${tool}, ${label}`).toBeNull();
        expect(opened.$('ai-submit').disabled, `${tool}, ${label}`).toBe(false);
        expect(opened.$('ai-submit').textContent, `${tool}, ${label}`).toBe(scriptOf(tool).submitLabel(1, true, false));
      }
    });

    it(`${tool}: a reload while it looks for the request it was refused for goes on with that lookup`, async () => {
      const opened = await open(tool);
      opened.page.answers.set(POST[tool], inProgress(tool, OTHER_REF, 12_000));
      await tapSubmit(opened);
      const taken = record(opened);
      const again = await reopen(opened);
      expect(record(again), tool).toEqual(taken);
      expect(held(again.$('ai-submit')), tool).toBe(true);
      expect(again.posts(), tool).toHaveLength(0);
    });
  }

  it('the owner\'s clock-jump case (CHG-3): a clock set forward ends the window early and the paid button comes back; the tap is refused for the first request, which the page then looks for again, also after a reload', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const opened = await open(tool);
      opened.page.answers.set(POST[tool], new TypeError('Load failed'));
      await tapSubmit(opened);
      const first = opened.refOf();
      // The device's clock jumps 6 minutes ahead while the page looks: its window ends at the next look.
      vi.setSystemTime(Date.now() + 6 * 60_000);
      await passLookups(opened);
      expect(opened.$('ai-submit').disabled, tool).toBe(false);
      expect(record(opened), tool).toBeNull();
      // The first request is still running on the server (10 s in): the second tap is refused for it, nothing charged.
      opened.page.answers.set(POST[tool], inProgress(tool, first, 10_000));
      await tapSubmit(opened);
      expect(opened.posts(), tool).toHaveLength(2);
      expect(record(opened), tool).toEqual({ tool, ref: first, at: Date.now() - 10_000 });
      expect(visibleText(opened.$('ai-charge-note')), tool).toBe(scriptOf(tool).lookingNote(tools.stillRunningUntil(Date.now() - 10_000), 'refused'));
      expect(held(opened.$('ai-submit')), tool).toBe(true);
      // This tab had cleared that reference when its window ended; named running again, a reload keeps looking for it.
      const again = await reopen(opened);
      expect(record(again), tool).toMatchObject({ tool, ref: first });
      expect(held(again.$('ai-submit')), tool).toBe(true);
      expect(again.posts(), tool).toHaveLength(0);
    }
  });

  it('with free previews: the preview the refused tap would have bought is kept again for after the sign-in, and stays when the cover asked for earlier is found', async () => {
    const opened = await open('cover', { freePreviews: true });
    const { $, page } = opened;
    page.answers.set(PREVIEW.cover, coverPreview());
    await tapSubmit(opened);
    expect(page.sessionStorage.getItem(STATE_KEY.cover)).not.toBeNull();
    page.answers.set(POST.cover, inProgress('cover', OTHER_REF));
    page.answers.set(ASSETS, listing([foundAsset('cover', OTHER_REF)]));
    await tap($('ai-buy'));
    await passLookups(opened);
    expect(imageLine(opened).textContent.startsWith(coverScript.earlierFoundNote(1))).toBe(true);
    expect(page.sessionStorage.getItem(STATE_KEY.cover)).not.toBeNull();
  });

  it('the server\'s order makes the takeover the only path: the run row is taken before the credit hold, so a credits_held never names a request of the tapped tool', () => {
    const service = read('src/ai/service.ts');
    const body = service.slice(service.indexOf('async function onePaidImagePerRef('));
    expect(body.indexOf('await claimRun(')).toBeGreaterThan(0);
    expect(body.indexOf('await claimRun(')).toBeLessThan(body.indexOf('return await make('));
    // The caller's own run row is left out of the credits_held answer's running list.
    expect(service).toContain('running: runningFromRows(userId, runRows?.results ?? [], now, ownRun),');
  });
});

describe('the early stop for the page\'s own request (2026-12-live-hold.md section 12, part 1)', () => {
  for (const tool of ['cover', 'qr'] as const) {
    it(`${tool}: never before the request was seen running; once seen, a look that lists it neither running nor made ends the lookup`, async () => {
      const opened = await open(tool);
      let look = 0;
      opened.page.answers.set(POST[tool], new TypeError('Load failed'));
      opened.page.answers.set(ASSETS, () => {
        look += 1;
        // Look 1: not running yet (it may not have reached the server): no stop. Look 2: running. Look 3: ended, nothing made.
        return listing([], look === 2 ? [runningEntry(tool, opened.refOf(), 4000)] : []);
      });
      await tapSubmit(opened);
      await passLookups(opened);
      expect(opened.lookups(), tool).toHaveLength(3);
      expect(opened.$('ai-error').textContent.startsWith(scriptOf(tool).lostProblem(1).title), tool).toBe(true);
      expect(record(opened), tool).toBeNull();
      expect(opened.$('ai-submit').disabled, tool).toBe(false);
    });

    it(`${tool}: a listing without "running" (an older server) never stops it early`, async () => {
      const opened = await open(tool);
      let look = 0;
      opened.page.answers.set(POST[tool], new TypeError('Load failed'));
      opened.page.answers.set(ASSETS, () => (look++ === 0 ? listing([], [runningEntry(tool, opened.refOf(), 1000)]) : listing([])));
      await tapSubmit(opened);
      await passLookups(opened);
      expect(opened.lookups(), tool).toHaveLength(LOOKS);
    });

    it(`${tool}: running, then made: found as before, with the page's own found line`, async () => {
      const opened = await open(tool);
      let look = 0;
      opened.page.answers.set(POST[tool], new TypeError('Load failed'));
      opened.page.answers.set(ASSETS, () => (look++ < 2 ? listing([], [runningEntry(tool, opened.refOf(), 1000)]) : listing(tool === 'qr' ? [svgOf(FOUND_ID), foundAsset(tool, opened.refOf())] : [foundAsset(tool, opened.refOf())], [])));
      await tapSubmit(opened);
      await passLookups(opened);
      expect(opened.lookups(), tool).toHaveLength(3);
      expect(imageLine(opened).textContent, tool).toBe(`${scriptOf(tool).foundNote(1)} ${sizeLine(tool)}`);
    });
  }
});

describe('a repeat the server answers with the image its reference already paid for ("replayed")', () => {
  it('cover: shown as found (the page\'s own found line), meta tags from this request\'s title, the record cleared, no lookup, the balance from the answer', async () => {
    const opened = await open('cover');
    const { $, page } = opened;
    const body = { id: FOUND_ID, url: PNG_OF(FOUND_ID), preview_url: JPG_OF(FOUND_ID), width: 1200, height: 630, size: 'cover', background_id: hexId('9'), credits_used: 1, created_at: at(-60_000), usage: { remaining: 100, topup_remaining: 0 }, replayed: true };
    page.answers.set(POST.cover, { status: 200, body });
    await tapSubmit(opened);
    expect(opened.lookups()).toHaveLength(0);
    expect($('ai-expires').textContent).toBe(`${coverScript.foundNote(1)} ${sizeLine('cover')}`);
    expect($('ai-meta-code').textContent).toBe(coverScript.coverMetaTags(PNG_OF(FOUND_ID), 1200, 630, TITLE));
    expect(imageOf(opened).src).toBe(JPG_OF(FOUND_ID));
    expect(imageOf(opened).alt).toBe(TITLE);
    expect($('ai-open').getAttribute('href')).toBe(PNG_OF(FOUND_ID));
    expect($('ai-status').textContent).toBe(coverScript.readyStatus(1));
    expect(record(opened)).toBeNull();
    // The balance the answer gives: 0 left, so the note beside "Make another" says so.
    expect(visibleText($('ai-charge-note'))).toContain('You have 0 credits for AI images.');
  });

  it('QR: shown as found, with its SVG link and the alt of a found code (the address is not in the answer)', async () => {
    const opened = await open('qr');
    const { $, page } = opened;
    const body = { id: FOUND_ID, png_url: PNG_OF(FOUND_ID), svg_url: `${APP}/i/ai/${hexId('e')}.svg`, preview_url: JPG_OF(FOUND_ID), width: 2048, height: 2048, verified: true, attempt: 1, background_id: hexId('9'), credits_used: 1, created_at: at(-60_000), usage: USAGE_AFTER, replayed: true };
    page.answers.set(POST.qr, { status: 200, body });
    await tapSubmit(opened);
    expect(opened.lookups()).toHaveLength(0);
    expect($('ai-verified').textContent).toBe(`${qrScript.foundNote(1)} ${sizeLine('qr')}`);
    expect($('ai-verified').textContent).not.toContain('undefined');
    expect(imageOf(opened).alt).toBe('Your QR code');
    expect(imageOf(opened).src).toBe(JPG_OF(FOUND_ID));
    expect($('ai-png').getAttribute('href')).toBe(PNG_OF(FOUND_ID));
    expect($('ai-svg').getAttribute('href')).toBe(`${APP}/i/ai/${hexId('e')}.svg`);
    expect(record(opened)).toBeNull();
  });
});

describe('the display copy: the frame shows preview_url, the links keep the PNG', () => {
  it('a fresh answer with preview_url: the frame loads the JPEG; "Open the PNG", the meta tags, the downloads and the frame\'s "Open the image" are the PNG; "Load it again" loads the JPEG again', async () => {
    for (const tool of ['cover', 'qr'] as const) {
      const opened = await open(tool);
      const { $, page } = opened;
      const answer = tool === 'cover' ? coverAnswer(FOUND_ID) : qrAnswer();
      const body = { ...(answer as { body: Record<string, unknown> }).body, preview_url: JPG_OF(FOUND_ID) };
      const png = tool === 'cover' ? PNG_OF(FOUND_ID) : PNG_OF(QR_ID);
      if (tool === 'qr') body.preview_url = JPG_OF(QR_ID);
      page.answers.set(POST[tool], { status: 200, body });
      await tapSubmit(opened);
      const jpg = tool === 'cover' ? JPG_OF(FOUND_ID) : JPG_OF(QR_ID);
      expect(imageOf(opened).src, tool).toBe(jpg);
      if (tool === 'cover') {
        expect($('ai-open').getAttribute('href')).toBe(png);
        expect($('ai-meta-code').textContent).not.toContain('.jpg');
      } else {
        expect($('ai-png').getAttribute('href')).toBe(png);
      }
      vi.advanceTimersByTime(tools.IMAGE_SLOW_MS);
      const line = $('ai-image-status');
      expect(line.querySelector('a')?.getAttribute('href'), tool).toBe(`${png}?open=1`);
      void line.querySelector('button')?.fire('click');
      expect(imageOf(opened).src, tool).toBe(`${jpg}?retry=1`);
    }
  });

  it('without preview_url (an image stored before the change, or a copy that could not be made): the PNG, as before', async () => {
    const opened = await open('cover');
    opened.page.answers.set(POST.cover, coverAnswer(FOUND_ID));
    await tapSubmit(opened);
    expect(imageOf(opened).src).toBe(PNG_OF(FOUND_ID));
    vi.advanceTimersByTime(tools.IMAGE_SLOW_MS);
    expect(opened.$('ai-image-status').querySelector('a')?.getAttribute('href')).toBe(`${PNG_OF(FOUND_ID)}?open=1`);
  });

  it('imageFrame: show(src, alt, w, h, { open }) links "Open the image" to `open` with a fresh query at "slow" and at the cancel; without it, to src', () => {
    const html = paidOnly.pages.find((entry) => entry.outPath === OUT.cover)?.html ?? '';
    const page = new FakePage(html, PAGE_URL.cover);
    Object.assign(globalThis, { document: page.document });
    const image = page.document.getElementById('ai-image') as FakeElement;
    const line = page.document.getElementById('ai-image-status') as FakeElement;
    vi.clearAllTimers();
    const frame = tools.imageFrame(image, line);
    frame.show(JPG_OF(FOUND_ID), 'Your cover', 1200, 630, { open: PNG_OF(FOUND_ID) });
    expect(image.src).toBe(JPG_OF(FOUND_ID));
    vi.advanceTimersByTime(tools.IMAGE_SLOW_MS);
    expect(line.querySelector('a')?.getAttribute('href')).toBe(`${PNG_OF(FOUND_ID)}?open=1`);
    vi.advanceTimersByTime(tools.IMAGE_GIVE_UP_MS - tools.IMAGE_SLOW_MS);
    expect(line.textContent).toBe('The image did not load. Load it again Open the image');
    expect(line.querySelector('a')?.getAttribute('href')).toBe(`${PNG_OF(FOUND_ID)}?open=2`);
    void line.querySelector('button')?.fire('click');
    expect(image.src).toBe(`${JPG_OF(FOUND_ID)}?retry=1`);
    vi.advanceTimersByTime(tools.IMAGE_SLOW_MS);
    expect(line.querySelector('a')?.getAttribute('href')).toBe(`${PNG_OF(FOUND_ID)}?open=3`);
    vi.clearAllTimers();
  });
});

describe('the paid POST is aborted at its deadline (no request left open: plan of 2026-12-05, item D)', () => {
  for (const tool of ['cover', 'qr'] as const) {
    it(`${tool}: a POST that never answers is aborted once the request cannot be running any more, and the page looks then; not a moment before`, async () => {
      const opened = await open(tool);
      opened.page.answers.set(POST[tool], () => new Promise<FetchAnswer>(() => undefined));
      await tapSubmit(opened);
      const signal = opened.posts()[0]?.init?.signal as AbortSignal | undefined;
      expect(signal, tool).toBeInstanceOf(AbortSignal);
      const tapped = (record(opened) as { at: number }).at;
      vi.advanceTimersByTime(tools.paidRequestEnd(tapped) - Date.now() - 1);
      await settle();
      expect(signal?.aborted, tool).toBe(false);
      expect(opened.lookups(), tool).toHaveLength(0);
      vi.advanceTimersByTime(1);
      await settle();
      await settle();
      expect(signal?.aborted, tool).toBe(true);
      // Taken as no answer: one look, the last one (the request cannot be running any more).
      await passLookups(opened);
      expect(opened.lookups(), tool).toHaveLength(1);
      expect(opened.$('ai-error').textContent.startsWith(scriptOf(tool).lostProblem(1).title), tool).toBe(true);
    });

    it(`${tool}: a POST that answers is not aborted later`, async () => {
      const opened = await open(tool);
      opened.page.answers.set(POST[tool], tool === 'cover' ? coverAnswer() : qrAnswer());
      await tapSubmit(opened);
      const signal = opened.posts()[0]?.init?.signal as AbortSignal | undefined;
      expect(signal?.aborted, tool).toBe(false);
      vi.advanceTimersByTime(AI.modelCreditHoldMs * 2);
      expect(signal?.aborted, tool).toBe(false);
    });
  }
});

describe('credits held (503 ai_busy credits_held), on the page (the owner\'s decision of 2026-12-05)', () => {
  const heldAnswer = (details: Record<string, unknown>, message: string): FetchAnswer => ({ status: 503, headers: { 'retry-after': '120' }, body: { error: { code: 'ai_busy', message, details: { reason: 'credits_held', retry_after_seconds: 120, usage: {}, ...details } } } });
  const HELD_UNTIL = '2026-12-04T12:03:20.000Z';
  const STOPPED_ONE = 'Your remaining credits are held by an AI image request that stopped before it finished. Nothing was charged.';
  const STOPPED_MANY = 'Your remaining credits are held by AI image requests that stopped before they finished. Nothing was charged.';
  const RUNNING_SERVER = 'Your remaining credits are held by AI images that are still being made. Nothing was charged; try again when they are finished.';
  const RUNNING_ONE = 'Your remaining credits are held by another AI image request that may still be in progress. Nothing was charged.';

  for (const tool of ['cover', 'qr'] as const) {
    it(`${tool}: held only by requests that stopped: the owner's sentence with no title, then the time in the visitor's own time only; one or several`, async () => {
      for (const [holds, words] of [[1, STOPPED_ONE], [2, STOPPED_MANY], [3, STOPPED_MANY]] as const) {
        const opened = await open(tool);
        const server = `Your remaining credits are held until 12:04 UTC by ${holds === 1 ? 'an AI image request that stopped before it finished' : 'AI image requests that stopped before they finished'}. Nothing was charged.`;
        opened.page.answers.set(POST[tool], heldAnswer({ held_until: HELD_UNTIL, holds, stopped_requests: holds, running: [] }, server));
        await tapSubmit(opened);
        const box = opened.$('ai-error');
        expect(box.textContent, `${tool} ${holds}`).toBe(`${words} ${tools.heldUntilText(HELD_UNTIL)}`);
        expect(box.textContent, `${tool} ${holds}`).not.toContain('UTC');
        expect(box.querySelector('strong'), `${tool} ${holds}`).toBeNull();
        expect(record(opened), `${tool} ${holds}`).toBeNull();
        expect(opened.$('ai-submit').disabled, `${tool} ${holds}`).toBe(false);
      }
    });

    it(`${tool}: a hold that may belong to a request still running, of another tool or not from a tool page: the owner's sentence of 2026-12-05, no title, then the time`, async () => {
      const other: Tool = tool === 'cover' ? 'qr' : 'cover';
      for (const details of [
        { held_until: HELD_UNTIL, holds: 1, stopped_requests: 0, running: [runningEntry(other, OTHER_REF, 5000)] },
        { held_until: HELD_UNTIL, holds: 2, stopped_requests: 1, running: [] },
        { held_until: HELD_UNTIL, holds: 1, stopped_requests: 0, running: [] },
      ]) {
        const opened = await open(tool);
        opened.page.answers.set(POST[tool], heldAnswer(details, RUNNING_SERVER));
        await tapSubmit(opened);
        expect(opened.$('ai-error').textContent, JSON.stringify(details)).toBe(`${RUNNING_ONE} ${tools.heldUntilText(HELD_UNTIL)}`);
        expect(opened.$('ai-error').querySelector('strong'), JSON.stringify(details)).toBeNull();
        expect(opened.lookups(), JSON.stringify(details)).toHaveLength(0);
        expect(opened.$('ai-submit').disabled).toBe(false);
      }
    });

    it(`${tool}: a hold that may belong to a running request of this page's own tool, which the answer names: that tool's "refused" note, no credits_held words, and the lookup (not sent by today's server, whose run row comes first)`, async () => {
      const opened = await open(tool);
      opened.page.answers.set(POST[tool], heldAnswer({ held_until: HELD_UNTIL, holds: 1, stopped_requests: 0, running: [runningEntry(tool, OTHER_REF, 5000)] }, RUNNING_SERVER));
      opened.page.answers.set(ASSETS, listing(tool === 'qr' ? [svgOf(FOUND_ID), foundAsset(tool, OTHER_REF)] : [foundAsset(tool, OTHER_REF)]));
      await tapSubmit(opened);
      await passLookups(opened);
      expect(imageLine(opened).textContent.startsWith(scriptOf(tool).earlierFoundNote(1)), tool).toBe(true);
      expect(opened.$('ai-error').hidden, tool).toBe(true);
    });
  }

  it('describeAiError: the stopped wording only with the counts of today\'s server; an older server\'s answer keeps its title and words', () => {
    const stopped = tools.describeAiError(503, { error: { code: 'ai_busy', message: 'Server text.', details: { reason: 'credits_held', held_until: HELD_UNTIL, holds: 1, stopped_requests: 1 } } });
    expect(stopped.title).toBe('');
    expect(stopped.message).toBe(`${STOPPED_ONE} ${tools.heldUntilText(HELD_UNTIL)}`);
    expect(stopped.heldUntil).toBe(HELD_UNTIL);
    const noTime = tools.describeAiError(503, { error: { code: 'ai_busy', message: 'Server text.', details: { reason: 'credits_held', holds: 2, stopped_requests: 2 } } });
    expect(noTime).toMatchObject({ title: '', message: STOPPED_MANY });
    for (const details of [{ held_until: HELD_UNTIL }, { held_until: HELD_UNTIL, holds: 0, stopped_requests: 0 }, { held_until: HELD_UNTIL, holds: 1.5, stopped_requests: 1.5 }, { held_until: HELD_UNTIL, holds: '1', stopped_requests: '1' }]) {
      const old = tools.describeAiError(503, { error: { code: 'ai_busy', message: 'Server text.', details: { reason: 'credits_held', ...details } } });
      expect(old.title, JSON.stringify(details)).toBe('Your credits are held by your other AI image requests.');
      expect(old.message, JSON.stringify(details)).toBe(`Server text. ${tools.heldUntilText(HELD_UNTIL)}`);
    }
  });
});
