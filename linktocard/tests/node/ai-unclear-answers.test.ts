// Answers that do not say, on the AI tool pages (pre-existing items P1, P2 and P3 seen in the review of 2e45073), run in
// plain Node on the built pages (helpers/fake-dom.ts):
//   - P1, a paid POST (POST /api/ai/covers, POST /api/ai/qr) answered by a 4xx that is not our API's (no error code of
//     ours: a proxy's 408, a page of Cloudflare's edge): the Worker may have made and charged the image, so the page looks
//     for it (rule 3), as after no answer at all, instead of clearing the record and offering the paid button again.
//     Every error our API answers carries one of its own codes (src/lib/errors.ts), so its refusals still unlock at once.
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
  outcomeUnknown(answer: { ok: boolean; status: number; body: unknown }, made: (body: unknown) => boolean): boolean;
}
interface PageScript {
  start(main: FakeElement): Promise<void>;
  submitLabel(count: number, signedIn: boolean, made: boolean): string;
  LOOKING: { label: string };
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

/** Every text a script gives `control`, with whether the control was locked (disabled or aria-disabled) just after. */
function textWrites(control: FakeElement): Array<{ text: string; locked: boolean }> {
  const writes: Array<{ text: string; locked: boolean }> = [];
  const proto = Object.getPrototypeOf(control) as object;
  const own = Object.getOwnPropertyDescriptor(proto, 'textContent')!;
  Object.defineProperty(control, 'textContent', {
    configurable: true,
    get(this: FakeElement) {
      return own.get!.call(this) as string;
    },
    set(this: FakeElement, value: string) {
      own.set!.call(this, value);
      writes.push({ text: String(value), locked: held(this) });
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

    it(`${tool}, production: with a pending record, GET /api/me failing throughout and nothing found: locked to the end, then the dashboard problem; signed out only after the tries`, async () => {
      const opened = load(tool, { from: entryWithRecord(tool, NOW.getTime()) });
      const { page, $ } = opened;
      const submit = $('ai-submit');
      const texts = textWrites(submit);
      page.answers.set('/api/config', configAnswer(false));
      page.answers.set('/api/me', new TypeError('Load failed'));
      await scripts[tool].start(opened.main);
      await until(() => !held(submit));
      expect(visible($('ai-error')).startsWith(scripts[tool].lostProblem(1).title)).toBe(true);
      // While the request could still run, the lock held, and "Sign in to make the …" was never the button's.
      const signIn = scripts[tool].submitLabel(1, false, false);
      expect(texts.filter((write) => write.locked).map((write) => write.text)).not.toContain(signIn);
      await until(() => submit.textContent === signIn, 20);
      // The reads of GET /api/me are bounded: each try of the page's own (when it opened, early, and once the lookup ended).
      const tries = 1 + tools.OPEN_RETRY_WAITS_MS.length;
      expect(opened.calls('/api/me').length).toBeLessThanOrEqual(1 + 2 * tries);
      expect(submit.textContent).toBe(signIn);
      expect(held(submit)).toBe(false);
      expect(record(opened)).toBeNull();
    });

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
