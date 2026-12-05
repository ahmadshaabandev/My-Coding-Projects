// Answers that do not say, on the AI tool pages (pre-existing items P1, P2 and P3 seen in the review of 2e45073), run in
// plain Node on the built pages (helpers/fake-dom.ts):
//   - P1, a paid POST (POST /api/ai/covers, POST /api/ai/qr) answered by a 4xx that is not our API's (no error code of
//     ours: a proxy's 408, a page of Cloudflare's edge): the Worker may have made and charged the image, so the page looks
//     for it (rule 3), as after no answer at all, instead of clearing the record and offering the paid button again.
//     Every error our API answers carries one of its own codes (src/lib/errors.ts), so its refusals still unlock at once.
//     The owner's test of it: a proxy's 408 page, a 502 page of Cloudflare's edge and a plain "error code: 502", on both
//     pages and in both modes, sampled every second of the request's window: one POST, looked up, every paid control
//     locked and the paid button never offered until the image is found (shown as after a 200) or the window is over.
//   - P2, GET /api/me with no answer that says when the page opens (no connection, a time limit, a 5xx; not a 401): with
//     a record of a paid request in the history entry, the record is looked up all the same, the paid controls locked,
//     and "Sign in to make the cover" (or "the code") is never offered meanwhile; without one, GET /api/me is asked again
//     a few times before the visitor is taken to be signed out. A 401 is signed out at once.
//   - P3, GET /api/config with no answer that says: asked again a few times; still none, the page shows the problem of
//     that answer, in words the pages already use, with its controls disabled, never "The AI image tools are not
//     switched on here yet."
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderSite } from '../../scripts/build-site';
import { AI } from '../../src/config';
import { ERROR_STATUS } from '../../src/lib/errors';
import { type FakeElement, type FakeHistory, type FakeStorage, type FetchAnswer, type FetchCall, FakePage, settle } from './helpers/fake-dom';
import { PRODUCTION_BUILD_ENV } from './helpers/production-switches';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const JS = join(ROOT, 'site/public/assets/js');
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8');
const NOW = new Date('2026-12-05T12:00:00Z');
const APP = 'https://linktocard.com';

interface Tools {
  API_ERROR_CODES: string[];
  OPEN_RETRY_WAITS_MS: number[];
  LOOK_TIMEOUT_MS: number;
  LOOKUP_LIMIT: number;
  paidRequestEnd(at: number): number;
  stillRunningUntil(at: number, now?: number): string;
  lookupWaits(at: number, now: number): number[];
  outcomeUnknown(answer: { ok: boolean; status: number; body: unknown }, made: (body: unknown) => boolean): boolean;
}
interface PageScript {
  start(main: FakeElement): Promise<void>;
  submitLabel(count: number, signedIn: boolean, made: boolean): string;
  LOOKING: { label: string };
  lookingNote(until: string): string;
  foundNote(count: number): string;
  lostProblem(count: number): { title: string };
}
// Imported before any test puts a document in place, so no script starts on its own (typeof document).
const tools = (await import(join(JS, 'ai-tools.js'))) as Tools;
const scripts = {
  cover: (await import(join(JS, 'ai-cover.js'))) as PageScript,
  qr: (await import(join(JS, 'ai-qr.js'))) as PageScript,
  bulk: (await import(join(JS, 'ai-bulk.js'))) as { start(main: FakeElement): Promise<void> },
};

// Production's build (no free previews), and the same build with them (what staging runs while it has Turnstile keys).
const paidOnly = renderSite({ env: { ...PRODUCTION_BUILD_ENV }, now: NOW });
const withPreviews = renderSite({ env: { ...PRODUCTION_BUILD_ENV, SITE_AI_FREE_PREVIEWS: 'on' }, now: NOW });

type Tool = keyof typeof scripts;
type PaidTool = 'cover' | 'qr';
const OUT: Record<Tool, string> = { cover: 'tools/og-image-generator.html', qr: 'tools/ai-qr-code-art.html', bulk: 'tools/bulk-blog-covers.html' };
const POST: Record<PaidTool, string> = { cover: '/api/ai/covers', qr: '/api/ai/qr' };
const ASSETS = `/api/ai/assets?limit=${tools.LOOKUP_LIMIT}`;
const ME = { user: { plan: 'starter', email: 'someone@example.com' }, usage: { remaining: 100, topup_remaining: 5 } };
const REF = 'a'.repeat(32);
const OFF = 'The AI image tools are not switched on here yet.';

function aiConfig(freePreviews: boolean, enabled = true): Record<string, unknown> {
  return {
    enabled,
    turnstile_site_key: null,
    free_previews: freePreviews,
    sizes: [{ id: 'cover', width: 1200, height: 630 }],
    credits_per_image: 1,
    free_plan_allowance: false,
    qr: { max_url_chars: 512, preview_side: 600, paid_side: 2048 },
    uploads: { types: ['image/png', 'image/jpeg'], logo: { max_bytes: 200_000, max_side: 1024 }, reference: null },
  };
}
const configAnswer = (freePreviews: boolean, enabled = true): FetchAnswer => ({ status: 200, body: { ai: aiConfig(freePreviews, enabled) } });
const signedIn = (): FetchAnswer => ({ status: 200, body: ME });
const signedOut = (): FetchAnswer => ({ status: 401, body: { error: { code: 'unauthorized', message: 'Sign in to continue.' } } });

/** The history entry and sessionStorage a reload brings back: a record of a paid request of `tool`, tapped at `at`. */
function entryWithRecord(tool: PaidTool, at: number): { history: FakeHistory; sessionStorage: FakeStorage } {
  const items = new Map<string, string>();
  return {
    history: { state: { ltcPaidRequest: { tool, ref: REF, at, title: 'A post' } }, replaceState() {}, replaced: 0, length: 1 },
    sessionStorage: { items, getItem: (key) => items.get(key) ?? null, setItem: (key, value) => void items.set(key, value), removeItem: (key) => void items.delete(key) },
  };
}

/** GET /api/ai/assets with the paid image of the request `ref` (and, for a QR code, its SVG). */
function listing(tool: PaidTool, ref: string): FetchAnswer {
  const id = 'c'.repeat(64);
  const side = tool === 'cover' ? { width: 1200, height: 630 } : { width: 2048, height: 2048 };
  const image = { id, kind: tool, url: `${APP}/i/ai/${id}.png`, ...side, request_ref: ref, credits_used: 1, charged_to: 'topup', created_at: NOW.toISOString(), expires_at: null };
  const svgId = 'e'.repeat(64);
  const svg = { id: svgId, kind: 'qr_svg', parent_id: id, url: `${APP}/i/ai/${svgId}.svg`, width: 2048, height: 2048, request_ref: null, credits_used: 0, charged_to: null, created_at: NOW.toISOString(), expires_at: null };
  return { status: 200, body: { assets: tool === 'qr' ? [image, svg] : [image] } };
}

interface Opened {
  page: FakePage;
  $: (id: string) => FakeElement;
  main: FakeElement;
  calls: (url: string) => FetchCall[];
}

/** The built page in a fake document, its globals in place, nothing started yet. */
function load(tool: Tool, { freePreviews = false, from }: { freePreviews?: boolean; from?: { history: FakeHistory; sessionStorage: FakeStorage } } = {}): Opened {
  const html = (freePreviews ? withPreviews : paidOnly).pages.find((entry) => entry.outPath === OUT[tool])?.html;
  if (!html) throw new Error(`${OUT[tool]} is not built`);
  const page = new FakePage(html, `${APP}/${OUT[tool].replace(/\.html$/, '')}`, from);
  page.answers.set(ASSETS, { status: 200, body: { assets: [] } });
  page.answers.set('/api/ai/presets', { status: 200, body: { presets: [] } });
  Object.assign(globalThis, { document: page.document, location: page.location, fetch: page.fetch, window: page.window, history: page.history, sessionStorage: page.sessionStorage });
  const $ = (id: string): FakeElement => {
    const found = page.document.getElementById(id);
    if (!found) throw new Error(`no #${id}`);
    return found;
  };
  const main = page.document.querySelector(`main[data-ai-tool="${tool}"]`);
  if (!main) throw new Error('no tool main');
  return { page, $, main, calls: (url) => page.fetchCalls.filter((call) => call.url === url) };
}

const held = (control: FakeElement): boolean => control.disabled || control.getAttribute('aria-disabled') === 'true';
const record = (opened: Opened): unknown => (opened.page.history.state as Record<string, unknown> | null)?.ltcPaidRequest ?? null;
const visible = (node: FakeElement): string => (node.hidden ? '' : node.textContent);

/** Every text a script gives `control`, with whether the control was locked (disabled or aria-disabled) just after, and when. */
function textWrites(control: FakeElement): Array<{ text: string; locked: boolean; at: number }> {
  const writes: Array<{ text: string; locked: boolean; at: number }> = [];
  const proto = Object.getPrototypeOf(control) as object;
  const own = Object.getOwnPropertyDescriptor(proto, 'textContent')!;
  Object.defineProperty(control, 'textContent', {
    configurable: true,
    get(this: FakeElement) {
      return own.get!.call(this) as string;
    },
    set(this: FakeElement, value: string) {
      own.set!.call(this, value);
      writes.push({ text: String(value), locked: held(this), at: Date.now() });
    },
  });
  return writes;
}

/** The next timer and what it started. */
async function step(): Promise<void> {
  vi.advanceTimersToNextTimer();
  await settle();
  await settle();
  await settle();
}
/** Timers run one by one until `done` (at most `max` of them). */
async function until(done: () => boolean, max = 200): Promise<void> {
  await settle();
  await settle();
  for (let index = 0; index < max && !done(); index += 1) await step();
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.setSystemTime(NOW);
});
afterEach(async () => {
  await settle();
  vi.clearAllTimers();
  vi.useRealTimers();
  for (const name of ['document', 'location', 'fetch', 'window', 'history', 'sessionStorage']) Reflect.deleteProperty(globalThis, name);
});

/* ------------------------------------------------------------------ P1 */

describe('P1: a paid POST answered by a 4xx that is not our API\'s does not say whether the image was made', () => {
  it('outcomeUnknown: every error of our API says (its own code), but internal_error; any other non-2xx answer does not', () => {
    const made = (body: unknown): boolean => typeof (body as { url?: unknown } | null)?.url === 'string';
    // Each code of our API, with the status src/lib/errors.ts gives it, in the JSON errorResponse writes.
    for (const [code, status] of Object.entries(ERROR_STATUS)) {
      const body = { error: { code, message: 'Server text.', docs: `${APP}/docs/api#errors` } };
      expect(tools.outcomeUnknown({ ok: false, status, body }, made), code).toBe(code === 'internal_error');
    }
    // A proxy's 408, a page of Cloudflare's edge (HTML, so no body here, or its own JSON), a captive portal: not ours.
    const foreign: unknown[] = [null, 'Request Timeout', { error: 'Forbidden' }, { message: 'Too many requests' }, { error: { code: 'request_timeout' } }, { error: { code: 1015 } }, { errors: [{ code: 10000 }] }, { title: 'Error 1015', status: 429 }];
    for (const status of [400, 401, 403, 404, 405, 408, 409, 413, 429, 451, 499, 500, 502, 503, 504, 520, 524]) {
      for (const body of foreign) expect(tools.outcomeUnknown({ ok: false, status, body }, made), `${status} ${JSON.stringify(body)}`).toBe(true);
    }
    expect(tools.outcomeUnknown({ ok: false, status: 0, body: null }, made)).toBe(true);
    expect(tools.outcomeUnknown({ ok: true, status: 200, body: { url: 'u' } }, made)).toBe(false);
  });

  it('a 409 that is not our error JSON (no error code of ours) is not taken for a refusal by a running request: it says nothing of what the Worker did, so the page looks for its own request', () => {
    const tools2 = tools as unknown as { refusedForRunning(answer: { status: number; body: unknown }, tool: string): unknown };
    const details = { reason: 'request_in_progress', tool: 'cover', request_ref: 'c'.repeat(32), running_ms: 1000 };
    for (const body of [null, { details }, { error: { details } }, { error: { code: 'request_in_progress', details } }, { error: { code: 409, details } }]) {
      expect(tools2.refusedForRunning({ status: 409, body }, 'cover'), JSON.stringify(body)).toBeNull();
      expect(tools.outcomeUnknown({ ok: false, status: 409, body }, () => false), JSON.stringify(body)).toBe(true);
    }
    // Ours, with its own code: a refusal by a running request (taken over), and a definite answer for outcomeUnknown.
    const ours = { error: { code: 'conflict', message: 'Server text.', details } };
    expect(tools2.refusedForRunning({ status: 409, body: ours }, 'cover')).toMatchObject({ tool: 'cover', ref: 'c'.repeat(32) });
    expect(tools.outcomeUnknown({ ok: false, status: 409, body: ours }, () => false)).toBe(false);
  });

  it('the pages know every error code of our API, and only those (src/lib/errors.ts ERROR_STATUS)', () => {
    expect([...tools.API_ERROR_CODES].sort()).toEqual(Object.keys(ERROR_STATUS).sort());
  });

  it('what the Worker answers on the paid routes: every error is an ApiError, written as our error JSON with its code', () => {
    const index = read('src/index.ts');
    // The app's onError (any throw: ApiError as it is, anything else internal_error) and its notFound.
    expect(index).toContain('if (error instanceof ApiError) return errorResponse(error, c.env.APP_URL);');
    expect(index).toContain("return errorResponse(new ApiError('internal_error', ");
    expect(index).toContain("return errorResponse(new ApiError('not_found', ");
    expect(read('src/lib/errors.ts')).toMatch(/error: \{\s*code: err\.code,\s*message: err\.message,/);
    // requireSameOrigin (403 forbidden) and requireSession (401 unauthorized, 403 account_suspended) throw ApiError.
    expect(read('src/auth/middleware.ts')).toContain('Failures throw ApiError');
    // The routes write no error of their own: no Response by hand, no 4xx or 5xx status passed to c.json.
    const routes = read('src/routes/ai.ts');
    expect(routes).not.toContain('new Response(');
    expect(routes).not.toMatch(/c\.(?:json|text|body)\([^;]*,\s*[45]\d\d\s*\)/);
  });

  for (const tool of ['cover', 'qr'] as const) {
    for (const [status, what] of [
      [408, "a proxy's 408 page"],
      [403, "a page of Cloudflare's edge"],
      [429, 'a rate limit of the network in front, with its own JSON'],
    ] as const) {
      it(`${tool}, production: ${what} (HTTP ${status}) to the paid POST is looked up, locked, the record kept; the image it made is shown, one POST`, async () => {
        const opened = load(tool);
        const { page, $ } = opened;
        page.answers.set('/api/config', configAnswer(false));
        page.answers.set('/api/me', signedIn);
        await scripts[tool].start(opened.main);
        if (tool === 'cover') $('ai-form').elements.title.value = 'A post';
        else $('ai-form').elements.url.value = 'https://example.com/menu';
        page.answers.set(POST[tool], status === 429 ? { status, body: { error: 'rate limited' } } : { status, badJson: true });
        const submit = $('ai-submit');
        void submit.click();
        await settle();
        await settle();
        expect(opened.calls(POST[tool])).toHaveLength(1);
        expect(held(submit)).toBe(true);
        expect(submit.textContent).toBe(scripts[tool].LOOKING.label);
        const ref = (JSON.parse(String(opened.calls(POST[tool])[0]!.init?.body)) as { request_ref: string }).request_ref;
        expect(record(opened)).toMatchObject({ tool, ref });
        expect(opened.calls(ASSETS).length).toBeGreaterThanOrEqual(1);
        expect(visible($('ai-error'))).toBe('');
        // The image of that request comes into the account: shown as found, charged once.
        page.answers.set(ASSETS, listing(tool, ref));
        await until(() => !held(submit));
        expect($('ai-result-title').textContent).toBe(tool === 'cover' ? 'Your cover' : 'Your QR code');
        expect($(tool === 'cover' ? 'ai-expires' : 'ai-verified').textContent.startsWith(scripts[tool].foundNote(1))).toBe(true);
        expect(opened.calls(POST[tool])).toHaveLength(1);
        expect(record(opened)).toBeNull();
      });
    }

    it(`${tool}, production: every refusal of ours these routes can send (its own code) still unlocks at once, with no lookup and no record`, async () => {
      const refusals: Array<[string, number]> = [
        ['invalid_request', 400],
        ['unauthorized', 401],
        ['quota_exceeded', 402],
        ['ai_credits_required', 402],
        ['forbidden', 403],
        ['account_suspended', 403],
        ['not_found', 404],
        ['payload_too_large', 413],
        ['content_flagged', 422],
        ['unclean_output', 422],
        ['url_refused', 422],
        ['rate_limited', 429],
        ['render_failed', 500],
        ['ai_unavailable', 502],
        ['ai_busy', 503],
        ['not_configured', 503],
        ['ai_timeout', 504],
      ];
      for (const [code, status] of refusals) {
        expect(ERROR_STATUS[code as keyof typeof ERROR_STATUS], code).toBe(status);
        const opened = load(tool);
        const { page, $ } = opened;
        page.answers.set('/api/config', configAnswer(false));
        page.answers.set('/api/me', signedIn);
        await scripts[tool].start(opened.main);
        if (tool === 'cover') $('ai-form').elements.title.value = 'A post';
        else $('ai-form').elements.url.value = 'https://example.com/menu';
        page.answers.set(POST[tool], { status, body: { error: { code, message: 'Server text.', docs: `${APP}/docs/api#errors` } } });
        await $('ai-submit').click();
        await settle();
        await settle();
        expect(opened.calls(ASSETS), code).toHaveLength(0);
        expect(record(opened), code).toBeNull();
        expect(held($('ai-submit')), code).toBe(false);
        expect(visible($('ai-error')), code).not.toBe('');
        await settle();
        vi.clearAllTimers();
      }
    });
  }
});

/* ------------------------------------------------------------------ P1, the owner's test */

// The owner asked for "a test where a 408 or 502 page that isn't ours sends the page to the lookup and never re-offers
// the paid button". What the Worker itself answers with a 5xx on POST /api/ai/covers and POST /api/ai/qr is always our
// error JSON, written by errorResponse from an ApiError (src/lib/errors.ts, src/index.ts onError): 500 render_failed or
// internal_error, 502 ai_unavailable, 503 ai_busy or not_configured, 504 ai_timeout. outcomeUnknown takes each as a
// definite answer but internal_error (a database error out of the charge batch, which may have committed), which is
// looked up. The answers below are none of those: pages of something in front of the Worker (a proxy, Cloudflare's
// edge), which say nothing of what the Worker did with the request.
const PROXY_408 = [
  '<!DOCTYPE html>',
  '<html><head><title>408 Request Timeout</title></head>',
  '<body><h1>Request Timeout</h1><p>The server timed out waiting for the request.</p><hr><address>a proxy</address></body></html>',
  '',
].join('\n');
const EDGE_502 = [
  '<!DOCTYPE html>',
  '<html class="no-js" lang="en-US"><head><title>linktocard.com | 502: Bad gateway</title><meta charset="UTF-8"></head>',
  '<body><div id="cf-wrapper"><div id="cf-error-details"><h1><span class="inline-block">Bad gateway</span>',
  '<span class="code-label">Error code 502</span></h1><p>Visit <a href="https://www.cloudflare.com/5xx-error-landing">cloudflare.com</a>',
  'for more information.</p><p>Cloudflare Ray ID: <strong>0000000000000000</strong></p></div></div></body></html>',
  '',
].join('\n');
const FOREIGN: Array<[string, FetchAnswer]> = [
  ["a proxy's 408 page (HTML)", { status: 408, text: PROXY_408, headers: { 'content-type': 'text/html' } }],
  ["a 502 page of Cloudflare's edge (HTML)", { status: 502, text: EDGE_502, headers: { 'content-type': 'text/html; charset=UTF-8', server: 'cloudflare' } }],
  ['a 502 in plain text, "error code: 502"', { status: 502, text: 'error code: 502', headers: { 'content-type': 'text/plain; charset=UTF-8', server: 'cloudflare' } }],
];

type Mode = 'production' | 'previews';
const modeOf = (freePreviews: boolean): Mode => (freePreviews ? 'previews' : 'production');
const MODE_NAME: Record<Mode, string> = { production: 'production mode', previews: 'free previews' };
const PREVIEW: Record<PaidTool, string> = { cover: '/api/tools/ai/cover-preview', qr: '/api/tools/ai/qr-preview' };
const IN_A_DAY = new Date(NOW.getTime() + 86_400_000).toISOString();

function previewAnswer(tool: PaidTool): FetchAnswer {
  const id = (tool === 'cover' ? '1' : '2').repeat(64);
  const common = { preview_id: id, image_url: `${APP}/i/ai/${id}.png`, expires_at: IN_A_DAY, background_id: '9'.repeat(64) };
  return { status: 200, body: tool === 'cover' ? { ...common, width: 600, height: 315 } : { ...common, width: 600, height: 600, verified: true, attempt: 1, encoded_url: 'https://example.com/menu' } };
}

/** A 200 to the paid POST: the image made (the same id and URL as listing's), its credit taken. */
function madeAnswer(tool: PaidTool): FetchAnswer {
  const id = 'c'.repeat(64);
  const usage = { remaining: 100, topup_remaining: 4 };
  return tool === 'cover'
    ? { status: 200, body: { id, url: `${APP}/i/ai/${id}.png`, width: 1200, height: 630, size: 'cover', background_id: '9'.repeat(64), credits_used: 1, meta_tags: `<meta property="og:image" content="${APP}/i/ai/${id}.png">`, created_at: NOW.toISOString(), usage } }
    : { status: 200, body: { id, png_url: `${APP}/i/ai/${id}.png`, svg_url: `${APP}/i/ai/${'e'.repeat(64)}.svg`, width: 2048, height: 2048, verified: true, attempt: 1, encoded_url: 'https://example.com/menu', credits_used: 1, usage } };
}

/**
 * When a paid request tapped at `tapped` can no longer be running (rule 3): the tap, AI.modelCreditHoldMs and 10 s for
 * the way to the server, rounded up to the whole minute. Worked out here from the rule, not taken from the page.
 */
const windowEnd = (tapped: number): number => Math.ceil((tapped + AI.modelCreditHoldMs + 10_000) / 60_000) * 60_000;
/** The controls of each page's lock: the form's button, "Get the …", "New cover" and "Another preview" / "Another picture". */
const LOCKED: Record<PaidTool, string[]> = { cover: ['ai-submit', 'ai-buy', 'ai-regenerate', 'ai-again'], qr: ['ai-submit', 'ai-buy', 'ai-again'] };
/** The paid button tapped in each mode, and what it says before the request. */
const PAID: Record<PaidTool, Record<Mode, { id: string; label: string }>> = {
  cover: { production: { id: 'ai-submit', label: 'Make the cover (1 credit)' }, previews: { id: 'ai-buy', label: 'Get the cover (1 credit)' } },
  qr: { production: { id: 'ai-submit', label: 'Make the code (1 credit)' }, previews: { id: 'ai-buy', label: 'Get the code (1 credit)' } },
};
/** The words of a paid button before a request (the printed "Get the cover" and "Get the code" too). */
const BEFORE_WORDS = /^(?:Make the cover|Make the code|Get the cover|Get the code)\b/;
/** The words of any paid button of the two pages. */
const PAID_WORDS = /^(?:Make the cover|Make the code|Get the cover|Get the code|Make another|New cover|Make it now)\b/;
/**
 * The paid buttons each page offers once an image is made, as after a 200: production's "Make another"; with free
 * previews the cover's "New cover", and on the QR page none (a new code starts from a new preview, which is free).
 */
const AFTER_MADE: Record<PaidTool, Record<Mode, string[]>> = {
  cover: { production: ['Make another (1 credit)'], previews: ['New cover (1 credit)'] },
  qr: { production: ['Make another (1 credit)'], previews: [] },
};
/** How far the fake clock moves between two samples. */
const STEP_MS = 1000;
/** The account lists the image of the request from this long after the tap (case a): past the first 40 s of looks. */
const FOUND_AFTER_MS = 150_000;

/** Whether a node is on screen: neither it nor any element around it is hidden. */
function shown(node: FakeElement): boolean {
  for (let at: FakeElement | null = node; at; at = at.parentElement) if (at.hidden) return false;
  return true;
}
/** The paid buttons on offer: on screen, enabled, with the words of a paid button. */
const offered = (opened: Opened): string[] => opened.main.querySelectorAll('button').filter((button) => shown(button) && !held(button) && PAID_WORDS.test(button.textContent)).map((button) => button.textContent);
/** The lock's controls as a visitor finds them: on screen, enabled, and their words. */
const controlsOf = (opened: Opened, tool: PaidTool): Array<{ id: string; shown: boolean; enabled: boolean; text: string }> =>
  LOCKED[tool].map((id) => ({ id, shown: shown(opened.$(id)), enabled: !held(opened.$(id)), text: opened.$(id).textContent }));
const refOf = (opened: Opened, tool: PaidTool): string => (JSON.parse(String(opened.calls(POST[tool])[0]!.init?.body)) as { request_ref: string }).request_ref;

/** The page signed in, its form filled in, and with free previews a preview made: the paid button is on offer. */
async function readyToPay(tool: PaidTool, freePreviews: boolean): Promise<Opened> {
  const opened = load(tool, { freePreviews });
  const { page, $ } = opened;
  page.answers.set('/api/config', configAnswer(freePreviews));
  page.answers.set('/api/me', signedIn);
  await scripts[tool].start(opened.main);
  if (tool === 'cover') $('ai-form').elements.title.value = 'A post';
  else $('ai-form').elements.url.value = 'https://example.com/menu';
  if (freePreviews) {
    page.answers.set(PREVIEW[tool], previewAnswer(tool));
    void $('ai-submit').click();
    await settle();
    await settle();
    expect($('ai-result-title').textContent).toBe('Preview');
  }
  const paid = PAID[tool][modeOf(freePreviews)];
  expect($(paid.id).textContent).toBe(paid.label);
  expect(shown($(paid.id)) && !held($(paid.id))).toBe(true);
  return opened;
}

interface Run {
  opened: Opened;
  tapped: number;
  end: number;
  /** What broke the lock while the window was open and the image was not on screen, at a step or at a look. */
  breaches: string[];
  /** When each look (GET /api/ai/assets) was made. */
  looks: number[];
  /** When the lock was released (the image found, or the window over); null if it never was. */
  released: number | null;
  /** The lock's controls and the paid buttons on offer right after the release. */
  atRelease: { controls: ReturnType<typeof controlsOf>; offered: string[] } | null;
  writes: Record<string, Array<{ text: string; locked: boolean; at: number }>>;
}

/**
 * The paid button tapped and `answer` to its POST, then the fake clock moved on by STEP_MS at a time to a minute past
 * the window, with a tap of the busy button and an Enter in the form now and then. At every step, and at every look the
 * page makes, while the window is open and the image is not on screen: every control of the lock disabled, the tapped
 * one saying "Looking for it…", no paid button on offer and no words of a paid button before a request on screen, the
 * record in the history entry, one paid POST, no problem shown. A breach is written down, not thrown (a throw in a
 * stubbed fetch would only fail that look). `foundAfter`: from this long after the tap the account lists the image of
 * the request (by its request_ref); null: never.
 */
async function unclearAnswer(tool: PaidTool, freePreviews: boolean, answer: FetchAnswer, foundAfter: number | null): Promise<Run> {
  const opened = await readyToPay(tool, freePreviews);
  const { page, $ } = opened;
  const paid = $(PAID[tool][modeOf(freePreviews)].id);
  const locked = LOCKED[tool].map((id) => [id, $(id)] as const);
  const boxes = [$('ai-error'), $('ai-result-error')];
  const foundLine = $(tool === 'cover' ? 'ai-expires' : 'ai-verified');
  // The image of the request on screen with the found line: from then on the page is no longer locked.
  const found = (): boolean => shown(foundLine) && foundLine.textContent.startsWith(scripts[tool].foundNote(1));
  const tapped = Date.now();
  const run: Run = { opened, tapped, end: windowEnd(tapped), breaches: [], looks: [], released: null, atRelease: null, writes: Object.fromEntries(locked.map(([id, control]) => [id, textWrites(control)])) };
  const sample = (when: string): void => {
    const now = Date.now();
    if (now >= run.end || found()) return;
    const at = `${when}, ${(now - tapped) / 1000} s after the tap`;
    for (const [id, control] of locked) if (!held(control)) run.breaches.push(`${at}: #${id} is enabled`);
    if (paid.textContent !== scripts[tool].LOOKING.label) run.breaches.push(`${at}: the tapped button says "${paid.textContent}"`);
    for (const button of opened.main.querySelectorAll('button')) {
      if (shown(button) && !held(button) && PAID_WORDS.test(button.textContent)) run.breaches.push(`${at}: "${button.textContent}" is offered`);
      if (shown(button) && BEFORE_WORDS.test(button.textContent)) run.breaches.push(`${at}: "${button.textContent}" is on screen`);
    }
    const kept = record(opened) as { tool?: unknown; ref?: unknown } | null;
    if (kept?.tool !== tool || kept.ref !== refOf(opened, tool)) run.breaches.push(`${at}: the record is ${JSON.stringify(kept)}`);
    if (opened.calls(POST[tool]).length !== 1) run.breaches.push(`${at}: ${opened.calls(POST[tool]).length} paid POSTs`);
    for (const box of boxes) if (visible(box) !== '') run.breaches.push(`${at}: "${box.textContent}" is shown`);
  };
  page.answers.set(ASSETS, () => {
    run.looks.push(Date.now());
    sample('a look');
    return foundAfter !== null && Date.now() >= tapped + foundAfter ? listing(tool, refOf(opened, tool)) : { status: 200, body: { assets: [] } };
  });
  page.answers.set(POST[tool], answer);
  void paid.click();
  await settle();
  await settle();
  sample('the answer');
  // At once: one POST, the lookup under way with the tapped button saying so, and the record kept for a reload.
  expect(opened.calls(POST[tool])).toHaveLength(1);
  expect(opened.calls(ASSETS).length).toBeGreaterThanOrEqual(1);
  expect(opened.calls(ASSETS)[0]!.init?.method).toBe('GET');
  expect(held(paid)).toBe(true);
  expect(paid.textContent).toBe(scripts[tool].LOOKING.label);
  expect(record(opened)).toMatchObject({ tool, ref: refOf(opened, tool) });
  for (let index = 0; Date.now() < run.end + 60_000; index += 1) {
    sample(`step ${index}`);
    if (index % 30 === 15 && run.released === null) {
      // A tap of the busy button and an Enter in the form while it looks: nothing is sent. Not awaited: a request they
      // started would wait on the fake clock, which only this loop moves.
      void paid.click();
      void $('ai-form').fire('submit');
      await settle();
      await settle();
      sample(`a tap and an Enter at step ${index}`);
    }
    vi.advanceTimersByTime(STEP_MS);
    await settle();
    await settle();
    await settle();
    if (run.released === null && !held(paid)) {
      run.released = Date.now();
      run.atRelease = { controls: controlsOf(opened, tool), offered: offered(opened) };
    }
  }
  return run;
}

describe('P1, the owner\'s test: a 408 or 502 page that is not ours sends the page to the lookup, and the paid button is not offered again while the request may run', () => {
  it('the three answers are pages of something in front of the Worker: not JSON, so no error code of our API, and outcomeUnknown leaves each open', () => {
    for (const [what, answer] of FOREIGN) {
      const { status, text } = answer as { status: number; text: string };
      expect(() => JSON.parse(text), what).toThrow(SyntaxError);
      // request() reads such a body as null (response.json() fails); the answer is open.
      expect(tools.outcomeUnknown({ ok: false, status, body: null }, () => false), what).toBe(true);
    }
    // The Worker's own 5xx codes, each in our JSON: a definite answer, but internal_error.
    const ours = Object.entries(ERROR_STATUS).filter(([, status]) => status >= 500);
    expect(ours.map(([code]) => code).sort()).toEqual(['ai_busy', 'ai_timeout', 'ai_unavailable', 'internal_error', 'not_configured', 'render_failed', 'render_timeout']);
    for (const [code, status] of ours) expect(tools.outcomeUnknown({ ok: false, status, body: { error: { code, message: 'Server text.' } } }, () => false), code).toBe(code === 'internal_error');
    // The page's window is the rule's.
    expect(tools.paidRequestEnd(NOW.getTime())).toBe(windowEnd(NOW.getTime()));
    expect(windowEnd(NOW.getTime()) - NOW.getTime()).toBe(6 * 60_000);
  });

  for (const tool of ['cover', 'qr'] as const) {
    for (const freePreviews of [false, true]) {
      const mode = modeOf(freePreviews);
      const paid = PAID[tool][mode];
      for (const [what, answer] of FOREIGN) {
        it(`${tool}, ${MODE_NAME[mode]}: ${what} to the paid POST, the image listed by its request_ref later: locked and looking until it is found, then shown as after a 200; one POST`, async () => {
          // What the page offers after a normal 200, to hold the found image's page to.
          const normal = await readyToPay(tool, freePreviews);
          normal.page.answers.set(POST[tool], madeAnswer(tool));
          void normal.$(paid.id).click();
          await settle();
          await settle();
          await settle();
          const afterMade = controlsOf(normal, tool);
          expect(offered(normal)).toEqual(AFTER_MADE[tool][mode]);
          await settle();
          vi.clearAllTimers();

          const run = await unclearAnswer(tool, freePreviews, answer, FOUND_AFTER_MS);
          const { opened } = run;
          const { $ } = opened;
          expect(run.breaches).toEqual([]);
          // Found on the first look once it is listed, well inside the window: the lock is released then, not before.
          expect(run.released).not.toBeNull();
          expect(run.released!).toBeGreaterThanOrEqual(run.tapped + FOUND_AFTER_MS);
          expect(run.released!).toBeLessThan(run.end);
          expect(run.looks.filter((at) => at >= run.tapped + FOUND_AFTER_MS)).toHaveLength(1);
          // The image and the existing found line.
          expect($('ai-result-title').textContent).toBe(tool === 'cover' ? 'Your cover' : 'Your QR code');
          expect($(tool === 'cover' ? 'ai-expires' : 'ai-verified').textContent.startsWith(scripts[tool].foundNote(1))).toBe(true);
          expect($(tool === 'cover' ? 'ai-open' : 'ai-png').getAttribute('href')).toBe(`${APP}/i/ai/${'c'.repeat(64)}.png`);
          // The paid buttons are those after a 200, from the release to a minute past the window: no other is offered.
          expect(run.atRelease).toEqual({ controls: afterMade, offered: AFTER_MADE[tool][mode] });
          expect(controlsOf(opened, tool)).toEqual(afterMade);
          expect(offered(opened)).toEqual(AFTER_MADE[tool][mode]);
          expect(visible($('ai-error'))).toBe('');
          expect(visible($('ai-result-error'))).toBe('');
          // Exactly one paid POST in the whole scenario; the record gone from the history entry; never in storage.
          expect(opened.calls(POST[tool])).toHaveLength(1);
          expect(record(opened)).toBeNull();
          expect([...opened.page.sessionStorage.items.values()].some((value) => value.includes(refOf(opened, tool)))).toBe(false);
        });

        it(`${tool}, ${MODE_NAME[mode]}: ${what} to the paid POST, nothing listed: locked and looking to the end of the window, then the "could not tell" problem and "${paid.label}" again; one POST`, async () => {
          const run = await unclearAnswer(tool, freePreviews, answer, null);
          const { opened } = run;
          const { $ } = opened;
          expect(run.breaches).toEqual([]);
          // Released once the request can no longer be running, on the last look, and not a step before.
          expect(run.released).not.toBeNull();
          expect(run.released!).toBeGreaterThanOrEqual(run.end);
          expect(run.released!).toBeLessThanOrEqual(run.end + STEP_MS);
          expect(run.looks.length).toBe(tools.lookupWaits(run.tapped, run.tapped).length);
          expect(run.looks.at(-1)!).toBeGreaterThanOrEqual(run.end);
          // No script gave any control of the lock the words of a paid button before a request while the window was open.
          for (const [id, writes] of Object.entries(run.writes)) expect(writes.filter((write) => write.at < run.end && BEFORE_WORDS.test(write.text)), id).toEqual([]);
          // Then the existing problem, where the tapped button's problems go, and the paid button back.
          const problem = scripts[tool].lostProblem(1) as { title: string; message: string; action: { text: string } };
          const box = $(freePreviews ? 'ai-result-error' : 'ai-error');
          expect(visible(box)).toBe(`${problem.title} ${problem.message} ${problem.action.text}`);
          expect($(paid.id).textContent).toBe(paid.label);
          expect(held($(paid.id))).toBe(false);
          expect(offered(opened)).toContain(paid.label);
          expect(opened.calls(POST[tool])).toHaveLength(1);
          expect(record(opened)).toBeNull();
          expect([...opened.page.sessionStorage.items.values()].some((value) => value.includes(refOf(opened, tool)))).toBe(false);
        });
      }

      it(`${tool}, ${MODE_NAME[mode]}: our own 5xx JSON is taken as the code intends: 502 ai_unavailable and 503 ai_busy unlock at once with their sentences; 500 internal_error is looked up`, async () => {
        const definite: Array<[string, number, string, string]> = [
          // src/ai/provider.ts and src/ai/budget.ts: the server's messages, under the page's titles (describeAiError).
          ['ai_unavailable', 502, 'The image model is not available right now. Nothing was charged; try again in a minute.', 'The image service did not answer.'],
          ['ai_busy', 503, 'AI images have reached their limit for today. Try again after 00:00 UTC. Nothing was charged.', 'AI images have reached their limit for today.'],
        ];
        expect(read('src/ai/provider.ts')).toContain(`'${definite[0]![2]}'`);
        expect(read('src/ai/budget.ts')).toContain(`'${definite[1]![2]}'`);
        for (const [code, status, message, title] of definite) {
          expect(ERROR_STATUS[code as keyof typeof ERROR_STATUS], code).toBe(status);
          const opened = await readyToPay(tool, freePreviews);
          const { page, $ } = opened;
          page.answers.set(POST[tool], { status, text: JSON.stringify({ error: { code, message, docs: `${APP}/docs/api#errors` } }), headers: { 'content-type': 'application/json; charset=utf-8' } });
          void $(paid.id).click();
          await settle();
          await settle();
          expect(opened.calls(ASSETS), code).toHaveLength(0);
          expect(record(opened), code).toBeNull();
          // The daily limit says its title once (the owner's decision of 2026-12-05): the server's message starts with it,
          // so the page puts its own message under it ("Try again after 00:00 UTC. Nothing was charged.").
          const shown = code === 'ai_busy' ? 'AI images have reached their limit for today. Try again after 00:00 UTC. Nothing was charged.' : `${title} ${message}`;
          expect(visible($(freePreviews ? 'ai-result-error' : 'ai-error')), code).toBe(shown);
          expect($(paid.id).textContent, code).toBe(paid.label);
          expect(held($(paid.id)), code).toBe(false);
          await settle();
          vi.clearAllTimers();
        }
        const opened = await readyToPay(tool, freePreviews);
        const { page, $ } = opened;
        page.answers.set(POST[tool], { status: 500, text: JSON.stringify({ error: { code: 'internal_error', message: 'The image could not be charged. Nothing was charged; try again.', docs: `${APP}/docs/api#errors` } }), headers: { 'content-type': 'application/json; charset=utf-8' } });
        void $(paid.id).click();
        await settle();
        await settle();
        expect(opened.calls(ASSETS).length).toBeGreaterThanOrEqual(1);
        expect(record(opened)).toMatchObject({ tool, ref: refOf(opened, tool) });
        expect(held($(paid.id))).toBe(true);
        expect($(paid.id).textContent).toBe(scripts[tool].LOOKING.label);
      });

      it(`${tool}, ${MODE_NAME[mode]}: our 402 quota_exceeded unlocks at once, with its sentence and no lookup`, async () => {
        const opened = await readyToPay(tool, freePreviews);
        const { page, $ } = opened;
        page.answers.set(POST[tool], { status: 402, text: JSON.stringify({ error: { code: 'quota_exceeded', message: 'Server text.', docs: `${APP}/docs/api#errors` } }), headers: { 'content-type': 'application/json; charset=utf-8' } });
        void $(paid.id).click();
        await settle();
        await settle();
        expect(opened.calls(POST[tool])).toHaveLength(1);
        expect(opened.calls(ASSETS)).toHaveLength(0);
        expect(record(opened)).toBeNull();
        expect(visible($(freePreviews ? 'ai-result-error' : 'ai-error'))).toBe('No images are left on your account. Buy a top-up or change your plan to make more. See top-ups and plans');
        expect($(paid.id).textContent).toBe(paid.label);
        expect(held($(paid.id))).toBe(false);
      });
    }
  }
});

/**
 * The fake clock moved on timer by timer until #ai-submit is released (a page opened with a record, looking for its
 * image), and checked at every step: while the request tapped at `tapped` could still be running (windowEnd), the
 * button locked and saying "Looking for it…" (LK-3). Returns the time of the release.
 */
async function lockedToTheEnd(opened: Opened, tool: PaidTool, tapped: number, max = 400): Promise<number> {
  const submit = opened.$('ai-submit');
  await settle();
  await settle();
  for (let index = 0; index < max && held(submit); index += 1) {
    if (Date.now() < windowEnd(tapped)) expect(submit.textContent, `${(Date.now() - tapped) / 1000} s after the tap`).toBe(scripts[tool].LOOKING.label);
    await step();
  }
  expect(held(submit), 'released').toBe(false);
  return Date.now();
}

/* ------------------------------------------------------------------ P2 */

describe('P2: GET /api/me with no answer that says when the page opens', () => {
  const failures: Array<[string, FetchAnswer]> = [
    ['no connection', new TypeError('Load failed')],
    ['a 503 page of the network in front', { status: 503, badJson: true }],
    ['an internal_error of ours', { status: 500, body: { error: { code: 'internal_error', message: 'Unexpected error.' } } }],
  ];

  for (const tool of ['cover', 'qr'] as const) {
    for (const freePreviews of [false, true]) {
      const mode = freePreviews ? 'free previews' : 'production mode';
      it(`${tool}, ${mode}: with a pending record, the record is looked up all the same, locked, never "Sign in to make the …"; the image found is shown`, async () => {
        for (const [what, failure] of failures) {
          const opened = load(tool, { freePreviews, from: entryWithRecord(tool, NOW.getTime()) });
          const { page, $ } = opened;
          const submit = $('ai-submit');
          const texts = textWrites(submit);
          page.answers.set('/api/config', configAnswer(freePreviews));
          // The first read fails; later ones answer (a moment without a connection).
          let reads = 0;
          page.answers.set('/api/me', () => (reads++ === 0 ? failure : signedIn()));
          let looks = 0;
          page.answers.set(ASSETS, () => (looks++ >= 1 ? listing(tool, REF) : { status: 200, body: { assets: [] } }));
          await scripts[tool].start(opened.main);
          await settle();
          expect(held(submit), what).toBe(true);
          expect(submit.textContent, what).toBe(scripts[tool].LOOKING.label);
          expect(opened.calls(ASSETS).length, what).toBe(1);
          expect(record(opened), what).toMatchObject({ tool, ref: REF });
          await until(() => !held(submit));
          expect($('ai-result-title').textContent, what).toBe(tool === 'cover' ? 'Your cover' : 'Your QR code');
          expect($(tool === 'cover' ? 'ai-expires' : 'ai-verified').textContent.startsWith(scripts[tool].foundNote(1)), what).toBe(true);
          expect(record(opened), what).toBeNull();
          // The account read once the lookup ended has answered.
          await settle();
          await settle();
          expect(texts.map((write) => write.text), what).not.toContain(scripts[tool].submitLabel(1, false, false));
          if (!freePreviews) expect(submit.textContent, what).toBe(scripts[tool].submitLabel(1, true, true));
          vi.clearAllTimers();
          // Clearing the timers puts the fake clock back to the real time the fake timers were installed at, which is
          // after NOW + the window once that time has passed (from 2026-12-05 12:06 UTC): the next failure's record, tapped
          // at NOW, would then be past its window. Each failure starts at NOW, as the first does.
          vi.setSystemTime(NOW);
        }
      });
    }

    it(`${tool}: with a pending record and a first GET /api/me that never answers, the page gives it up after its time limit and looks`, async () => {
      const opened = load(tool, { from: entryWithRecord(tool, NOW.getTime()) });
      const { page, $ } = opened;
      page.answers.set('/api/config', configAnswer(false));
      let reads = 0;
      page.answers.set('/api/me', () => (reads++ === 0 ? new Promise<FetchAnswer>(() => undefined) : signedIn()));
      void scripts[tool].start(opened.main);
      await settle();
      expect(opened.calls(ASSETS)).toHaveLength(0);
      vi.advanceTimersByTime(tools.LOOK_TIMEOUT_MS);
      await settle();
      await settle();
      await settle();
      expect(opened.calls(ASSETS).length).toBeGreaterThanOrEqual(1);
      expect(held($('ai-submit'))).toBe(true);
      expect($('ai-submit').textContent).toBe(scripts[tool].LOOKING.label);
    });

    it(`${tool}, production: with a pending record, GET /api/me failing throughout and nothing found: locked to the end of the window, then the dashboard problem, and still offered as to a signed-in visitor (PAGE-1, LK-3)`, async () => {
      const opened = load(tool, { from: entryWithRecord(tool, NOW.getTime()) });
      const { page, $ } = opened;
      const submit = $('ai-submit');
      const texts = textWrites(submit);
      page.answers.set('/api/config', configAnswer(false));
      page.answers.set('/api/me', new TypeError('Load failed'));
      await scripts[tool].start(opened.main);
      // Locked and looking at every step while the request could still run; released at the end of the window, not before.
      const released = await lockedToTheEnd(opened, tool, NOW.getTime());
      expect(released).toBeGreaterThanOrEqual(windowEnd(NOW.getTime()));
      expect(visible($('ai-error')).startsWith(scripts[tool].lostProblem(1).title)).toBe(true);
      // No try of GET /api/me answered: that is not "signed out" (rule 4). The paid button as to a signed-in visitor, with
      // no balance; a paid request is the server's to refuse (401). "Sign in to make the …" is never the button's.
      for (let index = 0; index < 20; index += 1) await step();
      const signIn = scripts[tool].submitLabel(1, false, false);
      expect(texts.map((write) => write.text)).not.toContain(signIn);
      expect(submit.textContent).toBe(scripts[tool].submitLabel(1, true, false));
      expect(held(submit)).toBe(false);
      expect(visible($('ai-charge-note'))).not.toContain('You have');
      // The reads of GET /api/me are bounded: each try of the page's own (when it opened, early, and once the lookup ended).
      const tries = 1 + tools.OPEN_RETRY_WAITS_MS.length;
      expect(opened.calls('/api/me').length).toBeLessThanOrEqual(1 + 2 * tries);
      expect(record(opened)).toBeNull();
    });

    it(`${tool}, production: with a pending record, GET /api/me failing when the page opens and answering 401 while it looks: locked to the end of the window all the same, then signed out (LK-3)`, async () => {
      const opened = load(tool, { from: entryWithRecord(tool, NOW.getTime()) });
      const { page, $ } = opened;
      const submit = $('ai-submit');
      page.answers.set('/api/config', configAnswer(false));
      let reads = 0;
      page.answers.set('/api/me', () => (reads++ === 0 ? new TypeError('Load failed') : signedOut()));
      await scripts[tool].start(opened.main);
      const released = await lockedToTheEnd(opened, tool, NOW.getTime());
      expect(released).toBeGreaterThanOrEqual(windowEnd(NOW.getTime()));
      expect(visible($('ai-error')).startsWith(scripts[tool].lostProblem(1).title)).toBe(true);
      expect(submit.textContent).toBe(scripts[tool].submitLabel(1, false, false));
      expect(opened.calls(POST[tool])).toHaveLength(0);
      expect(record(opened)).toBeNull();
    });

    for (const freePreviews of [false, true]) {
      it(`${tool}, ${freePreviews ? 'free previews' : 'production mode'}: with a pending record, the image found at the first look and GET /api/me failing for longer than its tries: still signed in, never "Sign in to …" (PAGE-1, rule 4)`, async () => {
        const opened = load(tool, { freePreviews, from: entryWithRecord(tool, NOW.getTime()) });
        const { page, $ } = opened;
        const submit = $('ai-submit');
        const texts = textWrites(submit);
        page.answers.set('/api/config', configAnswer(freePreviews));
        // A 503 page of the network in front for 6 s from the open (longer than the page's tries), then the account.
        page.answers.set('/api/me', () => (Date.now() < NOW.getTime() + 6000 ? { status: 503, badJson: true } : signedIn()));
        page.answers.set(ASSETS, listing(tool, REF));
        await scripts[tool].start(opened.main);
        await until(() => !held(submit));
        const foundLine = $(tool === 'cover' ? 'ai-expires' : 'ai-verified');
        expect(foundLine.textContent.startsWith(scripts[tool].foundNote(1))).toBe(true);
        // Every try of the reads asked meanwhile fails, and nothing else asks: then a minute passes.
        for (let index = 0; index < 20; index += 1) await step();
        vi.advanceTimersByTime(60_000);
        await settle();
        await settle();
        expect(Date.now()).toBeGreaterThan(NOW.getTime() + 60_000);
        const signIn = scripts[tool].submitLabel(1, false, false);
        expect(texts.map((write) => write.text)).not.toContain(signIn);
        expect(foundLine.textContent.startsWith(scripts[tool].foundNote(1))).toBe(true);
        if (!freePreviews) {
          expect(submit.textContent).toBe(scripts[tool].submitLabel(1, true, true));
          expect(held(submit)).toBe(false);
          return;
        }
        // With free previews, the next preview's line is the signed-in one (not "… needs an account …"), and the account
        // read it asks for, now answered, gives its balance.
        void $('ai-again').click();
        await settle();
        if (tool === 'cover') $('ai-form').elements.title.value = 'A post';
        else $('ai-form').elements.url.value = 'https://example.com/menu';
        page.answers.set(PREVIEW[tool], previewAnswer(tool));
        void submit.click();
        await settle();
        await settle();
        await settle();
        expect($('ai-result-title').textContent).toBe('Preview');
        expect($('ai-signin').hidden).toBe(true);
        expect($('ai-buy').hidden).toBe(false);
        expect(visible($('ai-credits'))).not.toContain('needs an account');
        expect(visible($('ai-credits'))).toContain('You have 105 credits for AI images.');
      });
    }

    it(`${tool}, production: no record, GET /api/me fails once then answers: signed in, not "Sign in to make the …"`, async () => {
      for (const [what, failure] of failures) {
        const opened = load(tool);
        const { page, $ } = opened;
        page.answers.set('/api/config', configAnswer(false));
        let reads = 0;
        page.answers.set('/api/me', () => (reads++ === 0 ? failure : signedIn()));
        const started = scripts[tool].start(opened.main);
        await until(() => opened.calls('/api/me').length >= 2, 10);
        await started;
        expect(opened.calls('/api/me'), what).toHaveLength(2);
        expect($('ai-submit').textContent, what).toBe(scripts[tool].submitLabel(1, true, false));
        expect($('ai-submit').disabled, what).toBe(false);
        expect(visible($('ai-charge-note')), what).not.toBe('');
      }
    });

    it(`${tool}, production: no record, GET /api/me fails every try: signed out after a few tries, no more`, async () => {
      const opened = load(tool);
      const { page, $ } = opened;
      page.answers.set('/api/config', configAnswer(false));
      page.answers.set('/api/me', { status: 503, badJson: true });
      const started = scripts[tool].start(opened.main);
      await until(() => opened.calls('/api/me').length >= 1 + tools.OPEN_RETRY_WAITS_MS.length, 10);
      await started;
      expect(tools.OPEN_RETRY_WAITS_MS.length).toBeGreaterThanOrEqual(1);
      expect(tools.OPEN_RETRY_WAITS_MS.length).toBeLessThanOrEqual(3);
      expect(opened.calls('/api/me')).toHaveLength(1 + tools.OPEN_RETRY_WAITS_MS.length);
      expect($('ai-submit').textContent).toBe(scripts[tool].submitLabel(1, false, false));
      expect($('ai-submit').disabled).toBe(false);
    });

    it(`${tool}: a 401 is signed out at once: one read, no lookup of a pending record`, async () => {
      const opened = load(tool, { from: entryWithRecord(tool, NOW.getTime()) });
      opened.page.answers.set('/api/config', configAnswer(false));
      opened.page.answers.set('/api/me', signedOut);
      await scripts[tool].start(opened.main);
      expect(opened.calls('/api/me')).toHaveLength(1);
      expect(opened.calls(ASSETS)).toHaveLength(0);
      expect(opened.$('ai-submit').textContent).toBe(scripts[tool].submitLabel(1, false, false));
      expect(record(opened)).toMatchObject({ tool });
    });
  }

  for (const tool of ['cover', 'qr'] as const) {
    it(`${tool}, production: signed in not known, a paid request made after the lookup: an account read asked before its answer gives no balance, a new one does`, async () => {
      // A request tapped 10 minutes ago, which cannot be running any more: one look, and no timer runs in this test, so no
      // read is given up for its time limit.
      const opened = load(tool, { from: entryWithRecord(tool, NOW.getTime() - 600_000) });
      const { page, $ } = opened;
      const submit = $('ai-submit');
      page.answers.set('/api/config', configAnswer(false));
      // The first read fails; every later one waits until the test answers it.
      const reads: Array<(answer: FetchAnswer) => void> = [];
      page.answers.set('/api/me', () => (reads.length === 0 ? (reads.push(() => undefined), new TypeError('Load failed')) : new Promise<FetchAnswer>((resolve) => reads.push(resolve))));
      await scripts[tool].start(opened.main);
      for (let index = 0; index < 6; index += 1) await settle();
      expect(opened.calls(ASSETS)).toHaveLength(1);
      expect(held(submit)).toBe(false);
      expect(visible($('ai-error')).startsWith(scripts[tool].lostProblem(1).title)).toBe(true);
      // Not known yet: offered as to a signed-in visitor, without a balance.
      expect(submit.textContent).toBe(scripts[tool].submitLabel(1, true, false));
      const before = reads.length;
      if (tool === 'cover') $('ai-form').elements.title.value = 'A post';
      else $('ai-form').elements.url.value = 'https://example.com/menu';
      const usage = { remaining: 0, topup_remaining: 0 };
      page.answers.set(POST[tool], () => {
        const ref = (JSON.parse(String(opened.calls(POST[tool])[0]!.init?.body)) as { request_ref: string }).request_ref;
        expect(ref).toMatch(/^[0-9a-f]{32}$/);
        const listed = listing(tool, ref) as { body: { assets: Array<Record<string, unknown>> } };
        const image = listed.body.assets[0]!;
        return tool === 'cover'
          ? { status: 200, body: { id: image.id, url: image.url, width: 1200, height: 630, credits_used: 1, meta_tags: '<meta property="og:image" content="x">', usage } }
          : { status: 200, body: { id: image.id, png_url: image.url, svg_url: `${APP}/i/ai/${'e'.repeat(64)}.svg`, width: 2048, height: 2048, encoded_url: 'https://example.com/menu', credits_used: 1, usage } };
      });
      await submit.click();
      await settle();
      await settle();
      expect($('ai-result-title').textContent).toBe(tool === 'cover' ? 'Your cover' : 'Your QR code');
      // A new read once the lock is released, after the charge.
      expect(reads.length).toBe(before + 1);
      // The read asked before the paid answer comes back with the balance from before its charge: dropped.
      reads[before - 1]!({ status: 200, body: { ...ME, user: { ...ME.user, plan: 'starter' }, usage: { remaining: 1, topup_remaining: 0 } } });
      await settle();
      await settle();
      expect(visible($('ai-charge-note'))).not.toContain('You have');
      reads[before]!({ status: 200, body: { ...ME, usage } });
      await settle();
      await settle();
      expect(visible($('ai-charge-note'))).toContain('You have 0 credits for AI images.');
      expect(submit.textContent).toBe(scripts[tool].submitLabel(1, true, true));
    });
  }

  for (const tool of ['cover', 'qr'] as const) {
    it(`${tool}, free previews: signed in not known, the account read once the lookup ends is asked again, and signed in when it answers`, async () => {
      // A request tapped 10 minutes ago: one look, nothing found, and the account read at once.
      const opened = load(tool, { freePreviews: true, from: entryWithRecord(tool, NOW.getTime() - 600_000) });
      opened.page.answers.set('/api/config', configAnswer(true));
      let reads = 0;
      opened.page.answers.set('/api/me', () => (reads++ < 2 ? new TypeError('Load failed') : signedIn()));
      await scripts[tool].start(opened.main);
      await until(() => opened.calls('/api/me').length >= 3, 10);
      await settle();
      expect(visible(opened.$('ai-error')).startsWith(scripts[tool].lostProblem(1).title)).toBe(true);
      // The open's read, the first try once the lookup ended, and the try after OPEN_RETRY_WAITS_MS[0], which answers.
      expect(opened.calls('/api/me')).toHaveLength(3);
      for (let index = 0; index < 5; index += 1) await step();
      expect(opened.calls('/api/me')).toHaveLength(3);
      // The cover's fields for a signed-in visitor show once the account is known.
      for (const node of opened.main.querySelectorAll('[data-ai-signed-in]')) expect(node.hidden).toBe(false);
    });

    it(`${tool}, production: signed in not known, a paid request answered 401 (ours): signed out, "Sign in to make the …"`, async () => {
      const opened = load(tool, { from: entryWithRecord(tool, NOW.getTime() - 600_000) });
      const { page, $ } = opened;
      page.answers.set('/api/config', configAnswer(false));
      let reads = 0;
      // The first read fails; later ones never answer (no timer runs here, so none is given up).
      page.answers.set('/api/me', () => (reads++ === 0 ? new TypeError('Load failed') : new Promise<FetchAnswer>(() => undefined)));
      await scripts[tool].start(opened.main);
      for (let index = 0; index < 6; index += 1) await settle();
      expect($('ai-submit').textContent).toBe(scripts[tool].submitLabel(1, true, false));
      if (tool === 'cover') $('ai-form').elements.title.value = 'A post';
      else $('ai-form').elements.url.value = 'https://example.com/menu';
      page.answers.set(POST[tool], signedOut);
      await $('ai-submit').click();
      await settle();
      expect(visible($('ai-error')).startsWith('You are signed out.')).toBe(true);
      expect($('ai-submit').textContent).toBe(scripts[tool].submitLabel(1, false, false));
      expect(opened.calls(ASSETS)).toHaveLength(1);
    });
  }

  it('cover with free previews: no record, GET /api/me fails once then answers: the signed-in fields (the logo) show', async () => {
    const opened = load('cover', { freePreviews: true });
    opened.page.answers.set('/api/config', configAnswer(true));
    let reads = 0;
    opened.page.answers.set('/api/me', () => (reads++ === 0 ? new TypeError('Load failed') : signedIn()));
    const started = scripts.cover.start(opened.main);
    await until(() => opened.calls('/api/me').length >= 2, 10);
    await started;
    for (const node of opened.main.querySelectorAll('[data-ai-signed-in]')) expect(node.hidden).toBe(false);
  });

  it('bulk: no record, GET /api/me fails once then answers: "Signed in as …", not "Making the covers needs an account."', async () => {
    const opened = load('bulk');
    opened.page.answers.set('/api/config', configAnswer(false));
    let reads = 0;
    opened.page.answers.set('/api/me', () => (reads++ === 0 ? { status: 502, badJson: true } : signedIn()));
    const started = scripts.bulk.start(opened.main);
    await until(() => opened.calls('/api/me').length >= 2, 10);
    await started;
    expect(opened.$('ai-account').textContent.startsWith('Signed in as someone@example.com.')).toBe(true);
  });
});

/* ------------------------------------------------------------------ P3 */

describe('P3: GET /api/config with no answer that says is not "switched off"', () => {
  const pages: Tool[] = ['cover', 'qr', 'bulk'];
  for (const tool of pages) {
    it(`${tool}: fails once, then answers: the page works, with no "switched off" notice`, async () => {
      for (const failure of [new TypeError('Load failed'), { status: 503, badJson: true }, { status: 200, badJson: true }] as FetchAnswer[]) {
        const opened = load(tool);
        let reads = 0;
        opened.page.answers.set('/api/config', () => (reads++ === 0 ? failure : configAnswer(false)));
        opened.page.answers.set('/api/me', signedIn);
        const started = scripts[tool].start(opened.main);
        await until(() => opened.calls('/api/config').length >= 2, 10);
        await started;
        expect(opened.calls('/api/config')).toHaveLength(2);
        expect(opened.$('ai-off').hidden).toBe(true);
        expect(opened.main.dataset.aiReady).toBe('true');
        expect(opened.$('ai-submit').disabled).toBe(false);
      }
    });

    it(`${tool}: fails every try: the problem of that answer in the page's own words, controls disabled, never "switched off"`, async () => {
      const cases: Array<[FetchAnswer, string]> = [
        [new TypeError('Load failed'), 'The server could not be reached. Check your connection and try again.'],
        [{ status: 503, badJson: true }, 'The server had a problem (HTTP 503). Wait a minute, then try again.'],
      ];
      for (const [failure, words] of cases) {
        const opened = load(tool);
        opened.page.answers.set('/api/config', failure);
        opened.page.answers.set('/api/me', signedIn);
        const started = scripts[tool].start(opened.main);
        await until(() => opened.calls('/api/config').length >= 1 + tools.OPEN_RETRY_WAITS_MS.length, 10);
        await started;
        expect(opened.calls('/api/config')).toHaveLength(1 + tools.OPEN_RETRY_WAITS_MS.length);
        expect(opened.$('ai-off').hidden).toBe(true);
        expect(visible(opened.$('ai-error'))).toBe(words);
        for (const control of opened.$('ai-form').elements) expect(control.disabled, control.name || control.id).toBe(true);
        expect(opened.main.dataset.aiReady).toBeUndefined();
      }
    });

    it(`${tool}: GET /api/config that never answers is given up after its time limit at each try: then its problem, controls disabled, never "switched off" (TEST-1)`, async () => {
      const opened = load(tool);
      opened.page.answers.set('/api/config', () => new Promise<FetchAnswer>(() => undefined));
      opened.page.answers.set('/api/me', signedIn);
      void scripts[tool].start(opened.main);
      await settle();
      const flush = async (ms: number): Promise<void> => {
        vi.advanceTimersByTime(ms);
        for (let index = 0; index < 4; index += 1) await settle();
      };
      expect(opened.calls('/api/config')).toHaveLength(1);
      for (const wait of tools.OPEN_RETRY_WAITS_MS) {
        // Nothing said while a try may still answer.
        await flush(tools.LOOK_TIMEOUT_MS - 1);
        expect(visible(opened.$('ai-error'))).toBe('');
        await flush(1);
        await flush(wait);
      }
      await flush(tools.LOOK_TIMEOUT_MS);
      expect(opened.calls('/api/config')).toHaveLength(1 + tools.OPEN_RETRY_WAITS_MS.length);
      expect(opened.$('ai-off').hidden).toBe(true);
      expect(visible(opened.$('ai-error'))).toBe('The server could not be reached. Check your connection and try again.');
      for (const control of opened.$('ai-form').elements) expect(control.disabled, control.name || control.id).toBe(true);
      expect(opened.main.dataset.aiReady).toBeUndefined();
    });

    it(`${tool}: switched off (ai.enabled false) is said at once, from one answer`, async () => {
      const opened = load(tool);
      opened.page.answers.set('/api/config', configAnswer(false, false));
      opened.page.answers.set('/api/me', signedIn);
      await scripts[tool].start(opened.main);
      expect(opened.calls('/api/config')).toHaveLength(1);
      expect(opened.$('ai-off').hidden).toBe(false);
      expect(opened.$('ai-off').textContent).toBe(OFF);
      expect(visible(opened.$('ai-error'))).toBe('');
    });
  }

  it('cover, a pending record and GET /api/config failing every try: no paid control is offered; the record stays', async () => {
    const opened = load('cover', { from: entryWithRecord('cover', NOW.getTime()) });
    opened.page.answers.set('/api/config', new TypeError('Load failed'));
    opened.page.answers.set('/api/me', signedIn);
    const started = scripts.cover.start(opened.main);
    await until(() => opened.calls('/api/config').length >= 1 + tools.OPEN_RETRY_WAITS_MS.length, 10);
    await started;
    expect(opened.$('ai-submit').disabled).toBe(true);
    expect(record(opened)).toMatchObject({ tool: 'cover', ref: REF });
  });
});

/* ------------------------------------------------------------------ the review of 05ae6a4 (final round) */

describe('LK-1: a link within the page followed while the page opens carries the record into the new entry', () => {
  for (const tool of ['cover', 'qr'] as const) {
    it(`${tool}: the skip link (#content) followed while GET /api/config is on its way: the new entry holds the record, and the page looks before it offers anything paid`, async () => {
      const opened = load(tool, { from: entryWithRecord(tool, NOW.getTime() - 5000) });
      const { page, $ } = opened;
      let answer!: (value: FetchAnswer) => void;
      page.answers.set('/api/config', () => new Promise<FetchAnswer>((resolve) => (answer = resolve)));
      page.answers.set('/api/me', signedIn);
      const started = scripts[tool].start(opened.main);
      await settle();
      expect(page.document.querySelector('a[href="#content"]')).not.toBeNull();
      await page.goToFragment('#content');
      expect(page.location.hash).toBe('#content');
      expect(record(opened)).toMatchObject({ tool, ref: REF });
      answer(configAnswer(false));
      await started;
      await settle();
      const submit = $('ai-submit');
      expect(submit.textContent).toBe(scripts[tool].LOOKING.label);
      expect(held(submit)).toBe(true);
      expect(opened.calls(ASSETS).length).toBeGreaterThanOrEqual(1);
      // A tap or an Enter meanwhile sends nothing.
      void submit.click();
      void $('ai-form').fire('submit');
      await settle();
      expect(opened.calls(POST[tool])).toHaveLength(0);
      // Back to the entry the request was sent from: its record is still that request's.
      await page.go(-1);
      expect(record(opened)).toMatchObject({ tool, ref: REF });
    });

    for (const [what, config, words] of [
      ['GET /api/config failing every try', new TypeError('Load failed'), 'The server could not be reached. Check your connection and try again.'],
      // WORD-1: a 200 whose body is not JSON (a page of the network in front) is a reply the page could not read.
      ['GET /api/config answering 200 with a body that is not JSON, every try', { status: 200, text: '<!doctype html><title>Sign in to the Wi-Fi</title>' }, 'The server sent a reply this page could not read. Reload the page and try again.'],
      ['the tools switched off', configAnswer(false, false), ''],
    ] as const) {
      it(`${tool}: ${what}, then the skip link, and that entry reloaded once the page can be used: the record is there, and the page looks`, async () => {
        const opened = load(tool, { from: entryWithRecord(tool, NOW.getTime() - 5000) });
        const { page, $ } = opened;
        page.answers.set('/api/config', config);
        page.answers.set('/api/me', signedIn);
        const started = scripts[tool].start(opened.main);
        await until(() => opened.calls('/api/config').length >= (words ? 1 + tools.OPEN_RETRY_WAITS_MS.length : 1), 10);
        await started;
        expect(visible($('ai-error'))).toBe(words);
        expect($('ai-off').hidden).toBe(words !== '');
        await page.goToFragment('#content');
        expect(record(opened)).toMatchObject({ tool, ref: REF });
        const reloaded = load(tool, { from: { history: page.history, sessionStorage: page.sessionStorage } });
        reloaded.page.answers.set('/api/config', configAnswer(false));
        reloaded.page.answers.set('/api/me', signedIn);
        await scripts[tool].start(reloaded.main);
        await settle();
        expect(reloaded.$('ai-submit').textContent).toBe(scripts[tool].LOOKING.label);
        expect(held(reloaded.$('ai-submit'))).toBe(true);
        expect(reloaded.calls(ASSETS).length).toBeGreaterThanOrEqual(1);
        expect(record(reloaded)).toMatchObject({ tool, ref: REF });
      });
    }
  }
});

describe('LK-4 (a): a record whose tap time is ahead of this browser\'s clock', () => {
  for (const tool of ['cover', 'qr'] as const) {
    it(`${tool}: the clock set back a day since the tap: the tap is taken as now, so the lock and the time the note names end with the window from now`, async () => {
      const opened = load(tool, { from: entryWithRecord(tool, NOW.getTime() + 86_400_000) });
      const { page, $ } = opened;
      page.answers.set('/api/config', configAnswer(false));
      page.answers.set('/api/me', signedIn);
      await scripts[tool].start(opened.main);
      await settle();
      expect(record(opened)).toMatchObject({ tool, ref: REF, at: NOW.getTime() });
      expect(visible($('ai-charge-note'))).toBe(scripts[tool].lookingNote(tools.stillRunningUntil(NOW.getTime(), NOW.getTime())));
      const released = await lockedToTheEnd(opened, tool, NOW.getTime());
      expect(released).toBeGreaterThanOrEqual(windowEnd(NOW.getTime()));
      expect(released).toBeLessThanOrEqual(windowEnd(NOW.getTime()) + tools.LOOK_TIMEOUT_MS);
      expect(visible($('ai-error')).startsWith(scripts[tool].lostProblem(1).title)).toBe(true);
    });
  }
});

describe('CHG-1 (a): the bulk page starts one batch per tap', () => {
  it('bulk: a second submit while a start runs (form.requestSubmit, a script) saves no second preset and sends no second POST /api/ai/batches', async () => {
    const opened = load('bulk');
    const { page, $ } = opened;
    page.answers.set('/api/config', configAnswer(false));
    page.answers.set('/api/me', signedIn);
    let saved!: (value: FetchAnswer) => void;
    page.answers.set('/api/ai/presets', (call) => (call.init?.method === 'POST' ? new Promise<FetchAnswer>((resolve) => (saved = resolve)) : { status: 200, body: { presets: [] } }));
    let started!: (value: FetchAnswer) => void;
    page.answers.set('/api/ai/batches', () => new Promise<FetchAnswer>((resolve) => (started = resolve)));
    await scripts.bulk.start(opened.main);
    const form = $('ai-form');
    const submit = $('ai-submit');
    form.elements.name.value = 'My blog';
    form.elements.rss_url.value = 'https://example.com/feed.xml';
    // Every save of the preset: the first a POST, then (the saved preset now picked) a PATCH of it.
    const presetSaves = (): FetchCall[] => [
      ...opened.calls('/api/ai/presets').filter((call) => call.init?.method === 'POST'),
      ...opened.calls('/api/ai/presets/aip_1').filter((call) => call.init?.method === 'PATCH'),
    ];
    void submit.click();
    await settle();
    await settle();
    expect(submit.textContent).toBe('Starting…');
    expect(presetSaves()).toHaveLength(1);
    // While the preset is saved: the form sent again by a script (its button is disabled, which requestSubmit ignores).
    void form.fire('submit');
    await settle();
    await settle();
    expect(presetSaves()).toHaveLength(1);
    saved({ status: 201, body: { preset: { id: 'aip_1', name: 'My blog' } } });
    await settle();
    await settle();
    expect(opened.calls('/api/ai/batches')).toHaveLength(1);
    // While the batch's POST is unanswered: again. The saved preset's PATCH is answered, as the server would: without
    // that answer a second start would stop at its save (the fake's 404) and never reach a second batch POST, so this
    // phase would pass with the guard released right after the save (RR1-1).
    page.answers.set('/api/ai/presets/aip_1', { status: 200, body: { preset: { id: 'aip_1', name: 'My blog' } } });
    void form.fire('submit');
    await settle();
    await settle();
    await settle();
    expect(opened.calls('/api/ai/batches')).toHaveLength(1);
    expect(presetSaves()).toHaveLength(1);
    started({ status: 201, body: { batch: { id: 'aib_1', status: 'queued', total: 12, counts: { done: 0, failed: 0 }, items: [] } } });
    await settle();
    await settle();
    expect($('ai-result-title').textContent).toBe('Progress');
    expect(submit.disabled).toBe(false);
    expect(submit.textContent).toBe('Make the covers');
    // Once that start has ended, a new tap starts a new batch: the guard holds only while a start runs.
    page.answers.set('/api/ai/batches', { status: 201, body: { batch: { id: 'aib_2', status: 'queued', total: 12, counts: { done: 0, failed: 0 }, items: [] } } });
    void submit.click();
    await settle();
    await settle();
    await settle();
    expect(presetSaves()).toHaveLength(2);
    expect(opened.calls('/api/ai/batches')).toHaveLength(2);
  });
});

describe('RR1-2 (open, pre-existing as in production): a lost start on the bulk page is named in the release\'s runbook', () => {
  // Not fixed in this release: closing it needs the owner's sentences for a batch whose start the page cannot tell, or
  // the server's idempotency on POST /api/ai/batches (README.md changelog, 2026-12-05 "The review of 869adf6"). Until
  // then GO-LIVE.md section 19, the runbook of this release, says so. Once the page keeps a record of a batch start or
  // looks one up, the first check fails: that paragraph and this test then change with the fix (RR2-1).
  it('GO-LIVE.md section 19 names it while ai-bulk.js keeps no record of a batch start and looks none up', () => {
    expect(read('site/public/assets/js/ai-bulk.js')).not.toMatch(/pendingPaid|history\.|findMadeImage|paidRequest/);
    const golive = read('GO-LIVE.md');
    const from = golive.indexOf('\n## 19. ');
    expect(from).toBeGreaterThan(-1);
    const to = golive.indexOf('\n## ', from + 1);
    const section = golive.slice(from, to === -1 ? undefined : to).replace(/\s+/g, ' ');
    expect(section).toContain('**Known open item, pre-existing as in production: a lost start on the bulk page.**');
    expect(section).toContain('a lost or unclear answer to `POST /api/ai/batches`');
    expect(section).toContain('offers "Make the covers" again at once');
    expect(section).toContain('a reload while that POST runs offers it too');
    expect(section).toContain('a second tap starts a second batch of the same posts, and each of its covers is made and charged');
    expect(section).toContain('`7c09065` has the same handler');
  });
});

describe('CHG-2 / LK-2: a paid POST that never answers', () => {
  for (const tool of ['cover', 'qr'] as const) {
    for (const freePreviews of [false, true]) {
      const mode = modeOf(freePreviews);
      for (const foundAfter of [20_000, null] as const) {
        it(`${tool}, ${MODE_NAME[mode]}: no answer at all, the image ${foundAfter === null ? 'never listed' : 'listed 20 s after the tap'}: locked to the end of the window, then looked up once and ${foundAfter === null ? 'the "could not tell" problem, the paid button back' : 'shown as after a 200'}; one POST`, async () => {
          const opened = await readyToPay(tool, freePreviews);
          const { page, $ } = opened;
          const paid = PAID[tool][mode];
          const tapped = Date.now();
          const end = windowEnd(tapped);
          const making = tool === 'cover' ? 'Making the cover…' : 'Making the code…';
          const looks: number[] = [];
          page.answers.set(ASSETS, () => {
            looks.push(Date.now());
            return foundAfter !== null && Date.now() >= tapped + foundAfter ? listing(tool, refOf(opened, tool)) : { status: 200, body: { assets: [] } };
          });
          // The connection stays open and never answers (a middlebox that holds it): the promise never settles.
          page.answers.set(POST[tool], () => new Promise<FetchAnswer>(() => undefined));
          void $(paid.id).click();
          await settle();
          await settle();
          let released: number | null = null;
          for (let index = 0; Date.now() < end + 60_000; index += 1) {
            if (Date.now() < end) {
              const at = `${(Date.now() - tapped) / 1000} s after the tap`;
              expect($(paid.id).textContent, at).toBe(making);
              for (const id of LOCKED[tool]) expect(held($(id)), `${at}: #${id}`).toBe(true);
              expect(offered(opened), at).toEqual([]);
              expect(looks, at).toEqual([]);
              expect(record(opened), at).toMatchObject({ tool, ref: refOf(opened, tool) });
            }
            if (index % 60 === 30 && released === null) {
              void $(paid.id).click();
              void $('ai-form').fire('submit');
              await settle();
            }
            vi.advanceTimersByTime(STEP_MS);
            await settle();
            await settle();
            await settle();
            if (released === null && !held($(paid.id))) released = Date.now();
          }
          expect(released).not.toBeNull();
          expect(released!).toBeGreaterThanOrEqual(end);
          expect(released!).toBeLessThanOrEqual(end + STEP_MS);
          expect(looks).toHaveLength(1);
          expect(looks[0]!).toBeGreaterThanOrEqual(end);
          expect(opened.calls(POST[tool])).toHaveLength(1);
          expect(record(opened)).toBeNull();
          if (foundAfter !== null) {
            expect($('ai-result-title').textContent).toBe(tool === 'cover' ? 'Your cover' : 'Your QR code');
            expect($(tool === 'cover' ? 'ai-expires' : 'ai-verified').textContent.startsWith(scripts[tool].foundNote(1))).toBe(true);
            expect(offered(opened)).toEqual(AFTER_MADE[tool][mode]);
          } else {
            const problem = scripts[tool].lostProblem(1) as { title: string; message: string; action: { text: string } };
            expect(visible($(freePreviews ? 'ai-result-error' : 'ai-error'))).toBe(`${problem.title} ${problem.message} ${problem.action.text}`);
            expect($(paid.id).textContent).toBe(paid.label);
            expect(held($(paid.id))).toBe(false);
          }
        });
      }
    }
  }
});
