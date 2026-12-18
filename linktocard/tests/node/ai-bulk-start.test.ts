// The bulk page's batch start (/tools/bulk-blog-covers, site/public/assets/js/ai-bulk.js), run in plain Node on the
// built page (helpers/fake-dom.ts): Part 2 of docs/proposals/2026-12-next-change-plan.md, items 1 to 9 (item 10, a time
// limit on the preset save, is left out), with the owner's choices of 2026-12-05: 3, a send whose answer is lost or
// unclear is sent again, the same body and request reference, after 3, 5, 7, 10 and 15 s, each send waited for 15 s
// and aborted then; 6, the page looks until the cover window ends (paidRequestEnd of the last send); 7, no takeover of
// a running start when the page opens; 9.
//
// Every state and transition: a lost answer and then the batch found (by a re-send, by a look); a re-send that creates
// it; same_covers (feed and CSV); another start of the account running (409, item 2), alone and mixed with an unclear
// answer; "could not tell" with and without an earlier batch shown, by the end and by the early stop; the refusals,
// final on the first send, on a re-send only when no earlier send is still unanswered; the rollback answer (item 8); a
// reload that only looks (also with GET /api/me failing, and signed out); the clock set forward and back; the record
// { tool: 'bulk', ref, at } in history.state only; "Make the covers" and "Preview the first title" locked while the page
// looks; #ai-expires hidden and cleared at every tap; no request left open.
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
  LOOK_TIMEOUT_MS: number;
  paidRequestEnd(at: number): number;
  stillRunningUntil(at: number, now?: number): string;
  describeAiError(status: number, body: unknown): { title: string; message: string };
}
interface Bulk {
  start(main: FakeElement): Promise<void>;
  BULK_TOOL: string;
  BULK_LOOKING: { label: string; note: string; status: string };
  bulkLookingNote(until: string): string;
  BULK_FOUND: string;
  sameCoversLine(feed: boolean, count: number): string;
  batchLostProblem(count: number, earlier?: boolean): { title: string; message: string; action: { text: string; href: string } };
  OLD_SERVER_PROBLEM: { title: string; message: string };
  START_SEND_WAITS_MS: number[];
  START_SEND_LIMIT_MS: number;
  START_SEND_BYTES_PER_SECOND: number;
  startSendLimit(bytes: number): number;
}
// Imported before any test puts a document in place, so no script starts on its own (typeof document).
const tools = (await import(join(JS, 'ai-tools.js'))) as Tools;
const bulk = (await import(join(JS, 'ai-bulk.js'))) as Bulk;

// Production's build (no free previews), and the same build with them (what staging runs while it has Turnstile keys).
const paidOnly = renderSite({ env: { ...PRODUCTION_BUILD_ENV }, now: NOW });
const withPreviews = renderSite({ env: { ...PRODUCTION_BUILD_ENV, SITE_AI_FREE_PREVIEWS: 'on' }, now: NOW });
const OUT = 'tools/bulk-blog-covers.html';
const BATCHES = '/api/ai/batches';
const FEED = 'https://example.com/feed.xml';
const ME = { user: { plan: 'starter', email: 'someone@example.com' }, usage: { remaining: 100, topup_remaining: 5 } };
const REF = 'a'.repeat(32);
const OTHER_REF = 'b'.repeat(32);
const STEP_MS = 500;

/** The approved words, verbatim (Part 2 of the plan, approved by the owner on 2026-12-05). */
const WORDS = {
  makeCovers: 'Make the covers',
  starting: 'Starting…',
  saving: 'Saving the preset and starting the batch.',
  signedIn: 'Signed in as someone@example.com. Each finished cover costs 1 credit, taken when it is stored.',
  lookingLabel: 'Looking for it…',
  lookingNote: 'Looking in your account for a batch from your last request.',
  lookingStatus: 'Checking whether the batch was created.',
  until: (time: string) => ` This page keeps looking until ${time} (your time) at the latest.`,
  found: 'We looked in your account for the batch of your last request: this is it, and it was created once.',
  sameFeed:
    'A batch you asked for earlier, with the same feed address, site name, size, style, motif, text layout, colours and logo, had not finished. So no new batch was created, and nothing was charged for this request. Each finished cover of that batch costs 1 credit, taken when it is stored.',
  sameCsv:
    'A batch you asked for earlier, with the same posts, site name, size, style, motif, text layout, colours and logo, had not finished. So no new batch was created, and nothing was charged for this request. Each finished cover of that batch costs 1 credit, taken when it is stored.',
  lostTitle: 'We could not tell whether your batch was created.',
  lostMessage:
    'If it was, leaving this page does not stop it, and each finished cover costs 1 credit, taken when it is stored. Look under Batches in the AI images tab of your dashboard before you try again.',
  earlier: ' The batch shown on this page is from an earlier request.',
  openBatches: 'Open your batches',
  refusedTitle: 'This request was refused.',
  refusedMessage: 'Reload the page and try again.',
  didNotWork: 'That did not work.',
  s1: 'Your earlier request to start a batch still counts as running, for at most 5 minutes after it arrived. Nothing was created or charged for this one. See Batches in the AI images tab of your dashboard.',
  s2: 'This request reference was already used for another batch. Nothing was created or charged for this request. See Batches in the AI images tab of your dashboard.',
};

function aiConfig(freePreviews: boolean): Record<string, unknown> {
  return {
    enabled: true,
    turnstile_site_key: null,
    free_previews: freePreviews,
    sizes: [{ id: 'cover', width: 1200, height: 630 }],
    credits_per_image: 1,
    free_plan_allowance: false,
    qr: { max_url_chars: 512, preview_side: 600, paid_side: 2048 },
    uploads: { types: ['image/png', 'image/jpeg'], logo: { max_bytes: 200_000, max_side: 1024 }, reference: null },
  };
}

/* ------------------------------------------------------------------ answers */

const batchOf = (id = 'aib_1', extra: Record<string, unknown> = {}): Record<string, unknown> => ({ id, status: 'queued', total: 3, counts: { done: 0, failed: 0 }, source: 'rss', source_url: FEED, items: [], ...extra });
const created = (batch = batchOf()): FetchAnswer => ({ status: 202, body: batch });
const replayed = (by: 'request_ref' | 'same_covers', batch = batchOf()): FetchAnswer => ({ status: 200, body: { ...batch, replayed_by: by } });
/**
 * The server's 409 for a bulk start of the account that runs, as src/ai/runs.ts requestInProgressError answers it
 * (src/lib/errors.ts errorBody), with its message S1. (runs.ts itself needs the Workers types, which this Node project
 * does not have: its S1 is checked against its source below.)
 */
function inProgress(ref: string): FetchAnswer {
  const details = { reason: 'request_in_progress', tool: 'bulk', request_ref: ref, started_at: NOW.toISOString(), ends_at: new Date(NOW.getTime() + AI.modelCreditHoldMs).toISOString(), running_ms: 2000, retry_after_seconds: AI.busyRetryAfterSeconds };
  return { status: ERROR_STATUS.conflict, body: { error: { code: 'conflict', message: WORDS.s1, docs: `${APP}/docs/api#errors`, details } }, headers: { 'retry-after': String(AI.busyRetryAfterSeconds) } };
}
const refUsed: FetchAnswer = { status: 409, body: { error: { code: 'conflict', message: WORDS.s2, details: { reason: 'request_ref_used' } } } };
/** A server from before this change (the rollback target): request_ref is an unknown field (src/lib/http.ts). */
const unknownRef: FetchAnswer = { status: 400, body: { error: { code: 'invalid_request', message: 'Unknown field: "request_ref".', details: { unknown_fields: ['request_ref'] } } } };
const ourError = (code: string, status: number, message: string, details?: Record<string, unknown>): FetchAnswer => ({ status, body: { error: { code, message, ...(details ? { details } : {}) } } });
const noCredits = ourError('quota_exceeded', 402, 'No images are left on your account.');
const edge502: FetchAnswer = { status: 502, text: 'error code: 502' };
const lostConnection = (): FetchAnswer => new TypeError('Load failed');
const never = (): Promise<FetchAnswer> => new Promise<FetchAnswer>(() => undefined);
const lookAnswer = (batches: unknown[], running: unknown[] = [], matched = false): FetchAnswer => ({ status: 200, body: { batches, running, matched } });
const runningEntry = (ref: string): Record<string, unknown> => ({ tool: 'bulk', request_ref: ref, started_at: NOW.toISOString(), ends_at: NOW.toISOString(), running_ms: 1000 });

/* ------------------------------------------------------------------ the page */

interface Opened {
  page: FakePage;
  $: (id: string) => FakeElement;
  main: FakeElement;
  posts: () => FetchCall[];
  calls: (url: string) => FetchCall[];
}

/** The built page in a fake document, its globals in place, nothing started yet. */
function load({ freePreviews = false, from }: { freePreviews?: boolean; from?: { history: FakeHistory; sessionStorage: FakeStorage } } = {}): Opened {
  const html = (freePreviews ? withPreviews : paidOnly).pages.find((entry) => entry.outPath === OUT)?.html;
  if (!html) throw new Error(`${OUT} is not built`);
  const page = new FakePage(html, `${APP}/tools/bulk-blog-covers`, from);
  page.answers.set('/api/config', { status: 200, body: { ai: aiConfig(freePreviews) } });
  page.answers.set('/api/me', { status: 200, body: ME });
  page.answers.set('/api/ai/presets', (call) => (call.init?.method === 'POST' ? { status: 201, body: { preset: { id: 'aip_1', name: 'My blog' } } } : { status: 200, body: { presets: [] } }));
  page.answers.set('/api/ai/presets/aip_1', { status: 200, body: { preset: { id: 'aip_1', name: 'My blog' } } });
  Object.assign(globalThis, { document: page.document, location: page.location, fetch: page.fetch, window: page.window, history: page.history, sessionStorage: page.sessionStorage });
  const $ = (id: string): FakeElement => {
    const found = page.document.getElementById(id);
    if (!found) throw new Error(`no #${id}`);
    return found;
  };
  const main = page.document.querySelector('main[data-ai-tool="bulk"]');
  if (!main) throw new Error('no tool main');
  const calls = (url: string): FetchCall[] => page.fetchCalls.filter((call) => call.url === url);
  return { page, $, main, calls, posts: () => calls(BATCHES).filter((call) => call.init?.method === 'POST') };
}

/** The page started, signed in, with the form filled for a feed (or a CSV file). */
async function ready({ freePreviews = false, csv }: { freePreviews?: boolean; csv?: string } = {}): Promise<Opened> {
  const opened = load({ freePreviews });
  await bulk.start(opened.main);
  const form = opened.$('ai-form');
  form.elements.name.value = 'My blog';
  if (csv === undefined) form.elements.rss_url.value = FEED;
  else Object.defineProperty(form.elements.csv, 'files', { configurable: true, value: [{ text: async () => csv }] });
  return opened;
}

/** The answers of the batch POSTs, one per send in order (the last one repeated), each an answer or a function of the call. */
function sends(opened: Opened, answers: Array<FetchAnswer | ((call: FetchCall) => FetchAnswer | Promise<FetchAnswer>)>): number[] {
  const times: number[] = [];
  opened.page.answers.set(BATCHES, (call) => {
    times.push(Date.now());
    const answer = answers[Math.min(times.length - 1, answers.length - 1)]!;
    return typeof answer === 'function' ? answer(call) : answer;
  });
  return times;
}

/** The answers of the looks for the batch of `ref`, decided per look (`index`: 0 for the first). */
function looks(opened: Opened, ref: string, answer: (index: number) => FetchAnswer): number[] {
  const times: number[] = [];
  opened.page.answers.set(`${BATCHES}?request_ref=${ref}`, () => {
    times.push(Date.now());
    return answer(times.length - 1);
  });
  return times;
}

const bodyOf = (call: FetchCall): Record<string, unknown> => JSON.parse(String(call.init?.body)) as Record<string, unknown>;
const refOf = (opened: Opened): string => String(bodyOf(opened.posts()[0]!).request_ref);
const record = (opened: Opened): unknown => (opened.page.history.state as Record<string, unknown> | null)?.ltcPaidRequest ?? null;
const visible = (node: FakeElement): string => (node.hidden ? '' : node.textContent);
const held = (control: FakeElement): boolean => control.disabled || control.getAttribute('aria-disabled') === 'true';
const signalOf = (call: FetchCall): AbortSignal | undefined => call.init?.signal as AbortSignal | undefined;

async function flush(): Promise<void> {
  for (let index = 0; index < 4; index += 1) await settle();
}
/** The clock moved on by `ms` in steps, each timer due run with what it started. */
async function runFor(ms: number): Promise<void> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    vi.advanceTimersByTime(Math.min(STEP_MS, end - Date.now()));
    await flush();
  }
}
/** The clock moved on in steps until `done` (at most `max` ms). */
async function runUntil(done: () => boolean, max = 15 * 60_000): Promise<void> {
  const end = Date.now() + max;
  await flush();
  while (!done() && Date.now() < end) {
    vi.advanceTimersByTime(STEP_MS);
    await flush();
  }
}

async function tap(opened: Opened): Promise<void> {
  void opened.$('ai-submit').click();
  await flush();
}

/** Item 1's words on the page: the button, the note (with the time in the look phase) and the status line. */
function expectLooking(opened: Opened, until: string | null): void {
  const { $ } = opened;
  expect($('ai-submit').textContent).toBe(WORDS.lookingLabel);
  expect(held($('ai-submit'))).toBe(true);
  expect(held($('ai-try'))).toBe(true);
  expect($('ai-account').textContent).toBe(until ? `${WORDS.lookingNote}${WORDS.until(until)}` : WORDS.lookingNote);
  expect($('ai-status').textContent).toBe(WORDS.lookingStatus);
}

/** The state after a tap is settled: the button and the note back, the record gone. */
function expectSettled(opened: Opened, { freePreviews = false } = {}): void {
  const { $ } = opened;
  expect($('ai-submit').textContent).toBe(WORDS.makeCovers);
  expect(held($('ai-submit'))).toBe(false);
  if (freePreviews) expect(held($('ai-try'))).toBe(false);
  expect($('ai-account').textContent).toBe(WORDS.signedIn);
  expect(record(opened)).toBeNull();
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

/* ------------------------------------------------------------------ the words */

describe('the bulk page\'s words for a batch start (Part 2 of the plan, approved 2026-12-05)', () => {
  it('are the approved sentences, verbatim, with "1 credit" from the config number', () => {
    expect(bulk.BULK_LOOKING).toEqual({ label: WORDS.lookingLabel, note: WORDS.lookingNote, status: WORDS.lookingStatus });
    expect(bulk.bulkLookingNote('Dec 5, 2026, 12:06 PM')).toBe(`${WORDS.lookingNote}${WORDS.until('Dec 5, 2026, 12:06 PM')}`);
    expect(bulk.bulkLookingNote('')).toBe(WORDS.lookingNote);
    expect(bulk.BULK_FOUND).toBe(WORDS.found);
    expect(bulk.sameCoversLine(true, 1)).toBe(WORDS.sameFeed);
    expect(bulk.sameCoversLine(false, 1)).toBe(WORDS.sameCsv);
    expect(bulk.sameCoversLine(true, 2)).toContain('Each finished cover of that batch costs 2 credits, taken when it is stored.');
    expect(bulk.batchLostProblem(1)).toEqual({ title: WORDS.lostTitle, message: WORDS.lostMessage, action: { text: WORDS.openBatches, href: '/dashboard#ai' } });
    expect(bulk.batchLostProblem(1, true).message).toBe(`${WORDS.lostMessage}${WORDS.earlier}`);
    expect(bulk.batchLostProblem(2).message).toContain('each finished cover costs 2 credits, taken when it is stored.');
    expect(bulk.OLD_SERVER_PROBLEM).toEqual({ title: WORDS.refusedTitle, message: WORDS.refusedMessage });
  });

  it('S1 and S2 are the server\'s messages, as the page shows them', () => {
    // S1's minutes come from the run row's length (AI.modelCreditHoldMs), 5.
    expect(AI.modelCreditHoldMs / 60_000).toBe(5);
    const runs = read('src/ai/runs.ts');
    expect(runs).toContain(`bulk: \`${WORDS.s1.replace('at most 5 minutes', 'at most ${AI.modelCreditHoldMs / 60_000} minutes')}\``);
    expect(read('src/ai/batches.ts')).toContain(WORDS.s2);
  });

  it('the re-send schedule and the limit of each send are the owner\'s numbers (choice 3)', () => {
    expect(bulk.START_SEND_WAITS_MS).toEqual([0, 3000, 5000, 7000, 10_000, 15_000]);
    expect(bulk.START_SEND_LIMIT_MS).toBe(15_000);
    // A send's limit grows with its body, so that an upload still sending is not cut off: 15 s plus 1 s per started 32 KB.
    expect(bulk.startSendLimit(0)).toBe(15_000);
    expect(bulk.startSendLimit(1)).toBe(16_000);
    expect(bulk.startSendLimit(32 * 1024)).toBe(16_000);
    expect(bulk.startSendLimit(2 * 1024 * 1024)).toBe(79_000);
  });
});

/* ------------------------------------------------------------------ a clear answer */

describe('a batch start answered at once', () => {
  it('202: one POST with a new request_ref; the record { tool, ref, at } in history.state while it runs, gone after; "Progress" with no line', async () => {
    const opened = await ready();
    const { $ } = opened;
    let atPost: unknown = null;
    opened.page.answers.set(BATCHES, () => {
      atPost = record(opened);
      return created();
    });
    await tap(opened);
    expect(opened.posts()).toHaveLength(1);
    const body = bodyOf(opened.posts()[0]!);
    expect(body.request_ref).toMatch(/^[0-9a-f]{32}$/);
    expect(body).toEqual({ preset_id: 'aip_1', source: { rss_url: FEED }, request_ref: body.request_ref });
    expect(atPost).toEqual({ tool: 'bulk', ref: body.request_ref, at: NOW.getTime() });
    expect($('ai-result-title').textContent).toBe('Progress');
    expect($('ai-progress').textContent).toBe('Waiting to start. 0 of 3 covers made.');
    expect($('ai-expires').hidden).toBe(true);
    expectSettled(opened);
    // Nothing kept anywhere else: no web storage.
    expect([...opened.page.sessionStorage.items.keys()]).toEqual([]);
  });

  it('each tap gets a new reference; the re-sends of one tap keep it', async () => {
    const opened = await ready();
    sends(opened, [lostConnection, created()]);
    await tap(opened);
    await runFor(3000);
    expect(opened.posts()).toHaveLength(2);
    const [first, second] = opened.posts().map(bodyOf);
    expect(second).toEqual(first);
    await tap(opened);
    expect(opened.posts()).toHaveLength(3);
    expect(bodyOf(opened.posts()[2]!).request_ref).not.toBe(first!.request_ref);
  });
});

/* ------------------------------------------------------------------ item 1 and item 3 */

describe('item 1, then item 3: a lost answer, then the batch of this tap found', () => {
  it('no connection, then a re-send after 3 s answered replayed_by request_ref: "Looking for it…" with both buttons locked, then the found line', async () => {
    const opened = await ready({ freePreviews: true });
    const { $ } = opened;
    const times = sends(opened, [lostConnection, replayed('request_ref')]);
    await tap(opened);
    expect(opened.posts()).toHaveLength(1);
    // Item 1, during the re-sends: no time in the note.
    expectLooking(opened, null);
    expect(record(opened)).toEqual({ tool: 'bulk', ref: refOf(opened), at: NOW.getTime() });
    await runFor(2500);
    expect(opened.posts()).toHaveLength(1);
    await runFor(500);
    expect(opened.posts()).toHaveLength(2);
    expect(times).toEqual([NOW.getTime(), NOW.getTime() + 3000]);
    expect(bodyOf(opened.posts()[1]!)).toEqual(bodyOf(opened.posts()[0]!));
    expect($('ai-result-title').textContent).toBe('Progress');
    expect(visible($('ai-expires'))).toBe(WORDS.found);
    expect($('ai-status').textContent).toBe(WORDS.found);
    expectSettled(opened, { freePreviews: true });
  });

  it('no answer at all to any send: each aborted at its limit (15 s plus 1 s per 32 KB of body), the re-sends due at 3, 5, 7, 10 and 15 s after the tap each going as soon as the send before it ends, then looked for until the end of the last send\'s window; found by a look', async () => {
    const opened = await ready();
    const { $ } = opened;
    const times = sends(opened, [never]);
    await tap(opened);
    const ref = refOf(opened);
    let foundFrom = Number.POSITIVE_INFINITY;
    const lookTimes = looks(opened, ref, () => (Date.now() >= foundFrom ? lookAnswer([batchOf('aib_found')]) : lookAnswer([])));
    // The sends: at 0, then each re-send (due at a fixed time from the tap, long passed) as soon as the send before it
    // is aborted at its limit: 16 s for this small body (15 s plus 1 s per started 32 KB).
    await runUntil(() => times.length === 6 && lookTimes.length > 0, 200_000);
    const offsets = times.map((time) => time - NOW.getTime());
    // Each re-send goes when the send before it is aborted (at its limit, seen at the test's step), never earlier.
    expect(offsets[0]).toBe(0);
    for (let index = 1; index < 6; index += 1) {
      const gap = offsets[index]! - offsets[index - 1]!;
      expect(gap).toBeGreaterThanOrEqual(bulk.startSendLimit(1));
      expect(gap).toBeLessThanOrEqual(bulk.startSendLimit(1) + STEP_MS);
    }
    const limit = bulk.startSendLimit(1);
    // No request left open: every send was aborted at its limit.
    for (const call of opened.posts()) expect(signalOf(call)?.aborted).toBe(true);
    // The look phase: the record's time is the last send's, and the note names the end of its window.
    const last = NOW.getTime() + offsets[5]!;
    expect(record(opened)).toEqual({ tool: 'bulk', ref, at: last });
    // The look starts once the last send is aborted at its limit (seen at the test's step).
    expect(lookTimes[0]! - last).toBeGreaterThanOrEqual(limit);
    expect(lookTimes[0]! - last).toBeLessThanOrEqual(limit + STEP_MS);
    expectLooking(opened, tools.stillRunningUntil(last, Date.now()));
    expect(tools.stillRunningUntil(last, Date.now())).not.toBe('');
    foundFrom = Date.now() + 20_000;
    await runUntil(() => !held($('ai-submit')));
    expect(opened.posts()).toHaveLength(6);
    expect(visible($('ai-expires'))).toBe(WORDS.found);
    expect($('ai-status').textContent).toBe(WORDS.found);
    expect($('ai-progress').textContent).toBe('Waiting to start. 0 of 3 covers made.');
    expectSettled(opened);
  });

  it('every unclear answer leads to item 1: no answer, status 0, a page of the network in front, internal_error, a 2xx without a batch, a 409 naming this tap\'s own reference', async () => {
    const unclear: Array<[string, FetchAnswer | ((call: FetchCall) => FetchAnswer)]> = [
      ['status 0', lostConnection],
      ['a proxy\'s 408 page', { status: 408, text: '<html>Request Timeout</html>' }],
      ['an edge 502', edge502],
      ['an edge 504 with JSON that is not ours', { status: 504, body: { message: 'Gateway Timeout' } }],
      ['internal_error', ourError('internal_error', 500, 'Unexpected error.')],
      ['a 2xx without a batch', { status: 202, body: { ok: true } }],
      ['an unreadable 2xx', { status: 200, text: '<html>Sign in to the Wi-Fi</html>' }],
      ['a 409 naming this reference', (call) => inProgress(String(bodyOf(call).request_ref))],
    ];
    for (const [name, answer] of unclear) {
      const opened = await ready();
      sends(opened, [answer, replayed('request_ref')]);
      await tap(opened);
      expect(opened.$('ai-submit').textContent, name).toBe(WORDS.lookingLabel);
      expect(opened.$('ai-account').textContent, name).toBe(WORDS.lookingNote);
      expect(opened.$('ai-error').hidden, name).toBe(true);
      await runFor(3000);
      expect(visible(opened.$('ai-expires')), name).toBe(WORDS.found);
      vi.clearAllTimers();
    }
  });

  it('a look counts only if its answer carries `running`', async () => {
    const opened = load({ from: entry(NOW.getTime()) });
    const lookTimes = looks(opened, REF, (index) => (index < 2 ? { status: 200, body: { batches: [batchOf()] } } : lookAnswer([batchOf()])));
    void bulk.start(opened.main);
    await runUntil(() => lookTimes.length >= 2, 60_000);
    expect(opened.$('ai-submit').textContent).toBe(WORDS.lookingLabel);
    await runUntil(() => !held(opened.$('ai-submit')), 60_000);
    expect(lookTimes).toHaveLength(3);
    expect(visible(opened.$('ai-expires'))).toBe(WORDS.found);
  });
});

/* ------------------------------------------------------------------ item 4 */

describe('item 4: a re-send created the batch', () => {
  it('a 502 of the edge, then a re-send answered 202: "Progress", #ai-expires hidden, the status emptied', async () => {
    const opened = await ready();
    const { $ } = opened;
    sends(opened, [edge502, created(batchOf('aib_2'))]);
    await tap(opened);
    expectLooking(opened, null);
    await runFor(3000);
    expect(opened.posts()).toHaveLength(2);
    expect($('ai-result-title').textContent).toBe('Progress');
    expect($('ai-expires').hidden).toBe(true);
    expect($('ai-expires').textContent).toBe('');
    expect($('ai-status').textContent).toBe('');
    expectSettled(opened);
  });

  it('after item 2 (another start ran), a re-send answered 202: the same', async () => {
    const opened = await ready();
    sends(opened, [inProgress(OTHER_REF), created()]);
    await tap(opened);
    await runFor(3000);
    expect(opened.$('ai-result-title').textContent).toBe('Progress');
    expect(opened.$('ai-expires').hidden).toBe(true);
    expect(opened.$('ai-status').textContent).toBe('');
    expectSettled(opened);
  });
});

/* ------------------------------------------------------------------ item 5 */

describe('item 5: an unfinished batch of the same covers answered', () => {
  it('a feed: the first send answered replayed_by same_covers: the feed line, in #ai-expires and the status line', async () => {
    const opened = await ready();
    sends(opened, [replayed('same_covers', batchOf('aib_earlier', { status: 'running', counts: { done: 1, failed: 0 } }))]);
    await tap(opened);
    expect(opened.$('ai-result-title').textContent).toBe('Progress');
    expect(visible(opened.$('ai-expires'))).toBe(WORDS.sameFeed);
    expect(opened.$('ai-status').textContent).toBe(WORDS.sameFeed);
    expect(opened.$('ai-progress').textContent).toBe('Making the covers: 1 of 3 covers made.');
    expectSettled(opened);
  });

  it('a CSV file: the CSV line ("the same posts"), after a lost first answer', async () => {
    const opened = await ready({ csv: 'title\nA post\nAnother post\n' });
    sends(opened, [lostConnection, replayed('same_covers', batchOf('aib_earlier', { source: 'csv', source_url: null }))]);
    await tap(opened);
    // The CSV's text as batchRequest sends it (trimmed).
    expect(bodyOf(opened.posts()[0]!).source).toEqual({ csv: 'title\nA post\nAnother post' });
    await runFor(3000);
    expect(visible(opened.$('ai-expires'))).toBe(WORDS.sameCsv);
    expect(opened.$('ai-status').textContent).toBe(WORDS.sameCsv);
    expectSettled(opened);
  });

  it('a look answered matched: the line of item 5, never item 3\'s', async () => {
    const opened = await ready();
    sends(opened, [lostConnection]);
    await tap(opened);
    looks(opened, refOf(opened), () => lookAnswer([batchOf('aib_earlier')], [], true));
    await runUntil(() => !held(opened.$('ai-submit')));
    expect(visible(opened.$('ai-expires'))).toBe(WORDS.sameFeed);
  });
});

/* ------------------------------------------------------------------ item 2 */

describe('item 2: another start of the account is running', () => {
  it('every send gets the 409 naming another reference: "Starting…" throughout, the status emptied at the first re-send; then "That did not work." with S1', async () => {
    const opened = await ready();
    const { $ } = opened;
    const times = sends(opened, [inProgress(OTHER_REF)]);
    await tap(opened);
    expect($('ai-submit').textContent).toBe(WORDS.starting);
    expect($('ai-status').textContent).toBe(WORDS.saving);
    expect($('ai-account').textContent).toBe(WORDS.signedIn);
    await runFor(3000);
    expect(times).toHaveLength(2);
    expect($('ai-status').textContent).toBe('');
    while (times.length < 6) {
      expect($('ai-submit').textContent).toBe(WORDS.starting);
      expect(held($('ai-submit'))).toBe(true);
      expect($('ai-account').textContent).toBe(WORDS.signedIn);
      expect($('ai-error').hidden).toBe(true);
      await runFor(STEP_MS);
    }
    await flush();
    // Fixed times from the tap (the owner's choice of 2026-12-05).
    expect(times.map((time) => time - NOW.getTime())).toEqual([0, 3000, 5000, 7000, 10_000, 15_000]);
    expect(visible($('ai-error'))).toBe(`${WORDS.didNotWork} ${WORDS.s1}`);
    expect($('ai-status').textContent).toBe(WORDS.didNotWork);
    expectSettled(opened);
    // No look: no send ran, and none is on its way.
    expect(opened.page.fetchCalls.some((call) => call.url.startsWith(`${BATCHES}?request_ref=`))).toBe(false);
  });

  it('a send with an unclear answer turns it into item 1, whose words stay when later sends get the 409 again; then the look', async () => {
    const opened = await ready();
    const { $ } = opened;
    const times = sends(opened, [inProgress(OTHER_REF), lostConnection, inProgress(OTHER_REF)]);
    await tap(opened);
    expect($('ai-submit').textContent).toBe(WORDS.starting);
    await runFor(3000);
    expectLooking(opened, null);
    let found = false;
    const lookTimes = looks(opened, refOf(opened), () => lookAnswer(found ? [batchOf()] : []));
    // The later sends get the 409 naming another reference again: item 1's words stay.
    while (times.length < 6) {
      expectLooking(opened, null);
      await runFor(STEP_MS);
    }
    await flush();
    expect(lookTimes).toHaveLength(1);
    expectLooking(opened, tools.stillRunningUntil(times[5]!, Date.now()));
    found = true;
    await runUntil(() => !held($('ai-submit')));
    expect(visible($('ai-expires'))).toBe(WORDS.found);
  });
});

/* ------------------------------------------------------------------ item 6 */

describe('item 6: nothing could be confirmed', () => {
  async function lostToTheEnd(opened: Opened, { earlier = false } = {}): Promise<void> {
    const { $ } = opened;
    const times = sends(opened, [lostConnection]);
    await tap(opened);
    looks(opened, refOf(opened), () => lookAnswer([]));
    await runUntil(() => times.length === 6);
    const last = times[5]!;
    const end = tools.paidRequestEnd(last);
    await runUntil(() => Date.now() >= end - STEP_MS);
    expectLooking(opened, tools.stillRunningUntil(last, Date.now()));
    await runUntil(() => !held($('ai-submit')));
    expect(Date.now()).toBeGreaterThanOrEqual(end);
    expect(Date.now()).toBeLessThanOrEqual(end + tools.LOOK_TIMEOUT_MS);
    expect(visible($('ai-error'))).toBe(`${WORDS.lostTitle} ${WORDS.lostMessage}${earlier ? WORDS.earlier : ''} ${WORDS.openBatches}`);
    expect($('ai-error').querySelector('a')?.getAttribute('href')).toBe('/dashboard#ai');
    expect($('ai-status').textContent).toBe(WORDS.lostTitle);
    expectSettled(opened);
  }

  it('no send and no look settled the tap by the time it named: "We could not tell…", the record gone, no earlier batch named', async () => {
    const opened = await ready();
    await lostToTheEnd(opened);
    expect(opened.$('ai-result').hidden).toBe(true);
  });

  it('the same while the Progress view shows a batch of an earlier tap: "The batch shown on this page is from an earlier request."', async () => {
    const opened = await ready();
    sends(opened, [created(batchOf('aib_earlier', { status: 'running', counts: { done: 1, failed: 0 } }))]);
    opened.page.answers.set(`${BATCHES}/aib_earlier`, { status: 200, body: batchOf('aib_earlier', { status: 'running', counts: { done: 1, failed: 0 } }) });
    await tap(opened);
    expect(opened.$('ai-result-title').textContent).toBe('Progress');
    await lostToTheEnd(opened, { earlier: true });
    // The earlier batch is still followed: a true view.
    expect(opened.$('ai-progress').textContent).toBe('Making the covers: 1 of 3 covers made.');
  });

  it('the early stop: a send named this reference running (409), and a look then shows it neither running nor with a batch', async () => {
    const opened = await ready();
    const { $ } = opened;
    sends(opened, [(call) => inProgress(String(bodyOf(call).request_ref))]);
    await tap(opened);
    const lookTimes = looks(opened, refOf(opened), () => lookAnswer([]));
    await runUntil(() => !held($('ai-submit')));
    expect(opened.posts()).toHaveLength(6);
    expect(lookTimes).toHaveLength(1);
    expect(Date.now()).toBeLessThan(tools.paidRequestEnd(NOW.getTime()) - 60_000);
    expect(visible($('ai-error')).startsWith(WORDS.lostTitle)).toBe(true);
    expectSettled(opened);
  });

  it('the early stop after a look listed the reference running', async () => {
    const opened = load({ from: entry(NOW.getTime()) });
    const lookTimes = looks(opened, REF, (index) => (index === 0 ? lookAnswer([], [runningEntry(REF)]) : lookAnswer([], [runningEntry(OTHER_REF)])));
    void bulk.start(opened.main);
    await runUntil(() => !held(opened.$('ai-submit')));
    expect(lookTimes).toHaveLength(2);
    expect(visible(opened.$('ai-error')).startsWith(WORDS.lostTitle)).toBe(true);
  });

  it('not before the start was seen running: a reference never listed running is looked for to the end', async () => {
    const opened = load({ from: entry(NOW.getTime()) });
    const lookTimes = looks(opened, REF, () => lookAnswer([], [runningEntry(OTHER_REF)]));
    void bulk.start(opened.main);
    await runUntil(() => !held(opened.$('ai-submit')));
    expect(Date.now()).toBeGreaterThanOrEqual(tools.paidRequestEnd(NOW.getTime()));
    expect(lookTimes.length).toBeGreaterThan(5);
  });

  it('a 409 request_ref_used, on the first send or a re-send: at once', async () => {
    for (const answers of [[refUsed], [lostConnection, refUsed]]) {
      const opened = await ready();
      sends(opened, answers);
      await tap(opened);
      await runFor(3000);
      expect(opened.posts()).toHaveLength(answers.length);
      expect(visible(opened.$('ai-error'))).toBe(`${WORDS.lostTitle} ${WORDS.lostMessage} ${WORDS.openBatches}`);
      expectSettled(opened);
      vi.clearAllTimers();
    }
  });

  it('a re-send\'s 400 naming request_ref as an unknown field (a rollback while the tap re-sends): at once', async () => {
    const opened = await ready();
    sends(opened, [lostConnection, unknownRef]);
    await tap(opened);
    await runFor(3000);
    expect(visible(opened.$('ai-error'))).toBe(`${WORDS.lostTitle} ${WORDS.lostMessage} ${WORDS.openBatches}`);
    expectSettled(opened);
  });
});

/* ------------------------------------------------------------------ items 7 and 8 */

describe('items 7 and 8: definite refusals', () => {
  it('item 8: the first send\'s 400 naming request_ref as an unknown field: "This request was refused. Reload the page and try again."', async () => {
    const opened = await ready();
    sends(opened, [unknownRef]);
    await tap(opened);
    await runFor(20_000);
    expect(opened.posts()).toHaveLength(1);
    expect(visible(opened.$('ai-error'))).toBe(`${WORDS.refusedTitle} ${WORDS.refusedMessage}`);
    expect(opened.$('ai-status').textContent).toBe(WORDS.refusedTitle);
    expectSettled(opened);
  });

  const anySend: Array<[string, FetchAnswer]> = [
    ['402', noCredits],
    ['the cap\'s 409', ourError('conflict', 409, 'You already have 2 bulk cover jobs that are not finished, the most at once. Wait until one finishes, or cancel one, then send this one again.', { max_active_batches: 2 })],
    ['"Preset not found."', ourError('not_found', 404, 'Preset not found.')],
    ['a 400', ourError('invalid_request', 400, '"source" needs one of rss_url, csv or items.', { field: 'source' })],
    ['413', ourError('payload_too_large', 413, 'The request body is too large.')],
    ['403 forbidden', ourError('forbidden', 403, 'Cross-site request refused.')],
    ['the feed\'s 422', ourError('page_fetch_failed', 422, 'The feed could not be read. It answered HTTP 404.', { field: 'source.rss_url' })],
    ['the feed\'s 403', ourError('forbidden', 403, 'This feed address is not allowed.', { field: 'source.rss_url' })],
  ];
  const firstOnly: Array<[string, FetchAnswer]> = [
    ['401', ourError('unauthorized', 401, 'Sign in to continue.')],
    ['403 account_suspended', ourError('account_suspended', 403, 'This account is suspended.')],
    ['429', ourError('rate_limited', 429, 'Too many requests.')],
    ['503 not_configured', ourError('not_configured', 503, 'AI images are not switched on.')],
  ];

  for (const [name, answer] of [...anySend, ...firstOnly]) {
    it(`on the first send, ${name}: final, with its existing words; one POST, the record gone`, async () => {
      const opened = await ready();
      sends(opened, [answer]);
      await tap(opened);
      await runFor(20_000);
      expect(opened.posts()).toHaveLength(1);
      const problem = tools.describeAiError((answer as { status: number }).status, (answer as { body: unknown }).body) as { title: string; message: string; action?: { text: string } };
      expect(visible(opened.$('ai-error'))).toBe(`${problem.title} ${problem.message}${problem.action ? ` ${problem.action.text}` : ''}`);
      expect(opened.$('ai-status').textContent).toBe(problem.title);
      expectSettled(opened);
    });
  }

  for (const [name, answer] of anySend.slice(0, 3)) {
    it(`on a re-send after an answer that was not "no answer", ${name}: final (no earlier send is unanswered)`, async () => {
      const opened = await ready();
      sends(opened, [lostConnection, answer]);
      await tap(opened);
      await runFor(3000);
      expect(opened.posts()).toHaveLength(2);
      expect(visible(opened.$('ai-error')).startsWith(tools.describeAiError((answer as { status: number }).status, (answer as { body: unknown }).body).title)).toBe(true);
      expectSettled(opened);
    });
  }

  for (const [name, answer] of firstOnly) {
    it(`on a re-send, ${name}: not final, item 1 goes on (an earlier send may have started the batch)`, async () => {
      const opened = await ready();
      const times = sends(opened, [lostConnection, answer, replayed('request_ref')]);
      await tap(opened);
      await runFor(3000);
      expect(times).toHaveLength(2);
      expectLooking(opened, null);
      expect(opened.$('ai-error').hidden).toBe(true);
      await runFor(5000);
      expect(times).toHaveLength(3);
      expect(visible(opened.$('ai-expires'))).toBe(WORDS.found);
    });
  }

  it('a refusal while an earlier send is still unanswered (no answer within its 15 s) is not final: item 1, the re-sends, the look, then "could not tell"', async () => {
    const opened = await ready();
    const { $ } = opened;
    const times = sends(opened, [never, noCredits]);
    await tap(opened);
    looks(opened, refOf(opened), () => lookAnswer([]));
    // The first send is aborted at its limit (16 s for this body); the re-sends are due already, so they go at once.
    await runFor(bulk.startSendLimit(1) + STEP_MS);
    expect(times.length).toBeGreaterThanOrEqual(2);
    // The 402 came, but the first send may still reach the server: not final.
    expectLooking(opened, null);
    expect($('ai-error').hidden).toBe(true);
    expect(record(opened)).toMatchObject({ tool: 'bulk', ref: refOf(opened) });
    await runUntil(() => !held($('ai-submit')));
    expect(times).toHaveLength(6);
    expect(visible($('ai-error')).startsWith(WORDS.lostTitle)).toBe(true);
    expect(visible($('ai-error'))).not.toContain('No images are left');
    expectSettled(opened);
  });
});

/* ------------------------------------------------------------------ the record, a reload */

/** The history entry and sessionStorage a reload brings back: the record of a batch start tapped at `at`. */
function entry(at: number, ref = REF): { history: FakeHistory; sessionStorage: FakeStorage } {
  const items = new Map<string, string>();
  return {
    history: { state: { ltcPaidRequest: { tool: 'bulk', ref, at } }, replaceState() {}, replaced: 0, length: 1 },
    sessionStorage: { items, getItem: (key) => items.get(key) ?? null, setItem: (key, value) => void items.set(key, value), removeItem: (key) => void items.delete(key) },
  };
}

describe('a reload (or Back or Forward) of the entry that holds the record: the page only looks', () => {
  it('no POST; item 1 with the time at once, both buttons locked; found: item 3, the record gone', async () => {
    const at = NOW.getTime() - 60_000;
    const opened = load({ freePreviews: true, from: entry(at) });
    const lookTimes = looks(opened, REF, (index) => (index < 2 ? lookAnswer([], [runningEntry(REF)]) : lookAnswer([batchOf()])));
    void bulk.start(opened.main);
    await flush();
    expect(lookTimes).toHaveLength(1);
    expectLooking(opened, tools.stillRunningUntil(at, Date.now()));
    expect(opened.posts()).toHaveLength(0);
    // The form sent again, or the preview asked for, while it looks: nothing.
    void opened.$('ai-form').fire('submit');
    void opened.$('ai-try').fire('click');
    await flush();
    expect(opened.posts()).toHaveLength(0);
    expect(opened.calls('/api/tools/ai/cover-preview')).toHaveLength(0);
    await runUntil(() => !held(opened.$('ai-submit')));
    expect(lookTimes).toHaveLength(3);
    expect(opened.posts()).toHaveLength(0);
    expect(visible(opened.$('ai-expires'))).toBe(WORDS.found);
    expectSettled(opened, { freePreviews: true });
  });

  it('matched: item 5, its words from the batch\'s own source (a CSV, a feed)', async () => {
    for (const [source, words] of [['csv', WORDS.sameCsv], ['rss', WORDS.sameFeed]] as const) {
      const opened = load({ from: entry(NOW.getTime()) });
      looks(opened, REF, () => lookAnswer([batchOf('aib_earlier', { source })], [], true));
      await bulk.start(opened.main);
      await flush();
      expect(visible(opened.$('ai-expires')), source).toBe(words);
      expectSettled(opened);
    }
  });

  it('a record whose window has passed: one look, then "could not tell"', async () => {
    const opened = load({ from: entry(NOW.getTime() - 3_600_000) });
    const lookTimes = looks(opened, REF, () => lookAnswer([]));
    void bulk.start(opened.main);
    await runUntil(() => !held(opened.$('ai-submit')), 30_000);
    expect(lookTimes).toHaveLength(1);
    expect(visible(opened.$('ai-error')).startsWith(WORDS.lostTitle)).toBe(true);
  });

  it('GET /api/me with no answer that says: the page looks all the same; the note is empty until the account is read', async () => {
    const opened = load({ from: entry(NOW.getTime()) });
    let reads = 0;
    opened.page.answers.set('/api/me', () => (reads++ < 2 ? { status: 503, badJson: true } : { status: 200, body: ME }));
    const lookTimes = looks(opened, REF, () => lookAnswer([batchOf()]));
    void bulk.start(opened.main);
    await flush();
    expect(lookTimes).toHaveLength(1);
    await runUntil(() => !held(opened.$('ai-submit')), 30_000);
    expect(visible(opened.$('ai-expires'))).toBe(WORDS.found);
    expect(opened.$('ai-account').textContent).toBe('');
    await runUntil(() => opened.$('ai-account').textContent !== '', 10_000);
    expect(opened.$('ai-account').textContent).toBe(WORDS.signedIn);
  });

  it('GET /api/me never says: the note stays empty, never "Making the covers needs an account."', async () => {
    const opened = load({ from: entry(NOW.getTime()) });
    opened.page.answers.set('/api/me', () => new TypeError('Load failed'));
    looks(opened, REF, () => lookAnswer([batchOf()]));
    void bulk.start(opened.main);
    await runUntil(() => opened.calls('/api/me').length >= 4, 20_000);
    await runFor(5000);
    expect(opened.$('ai-account').textContent).toBe('');
    expect(held(opened.$('ai-submit'))).toBe(false);
  });

  it('signed out (401): no look, "Make the covers" offered with the sign-in note; the record is left in the entry', async () => {
    const opened = load({ from: entry(NOW.getTime()) });
    opened.page.answers.set('/api/me', { status: 401, body: { error: { code: 'unauthorized', message: 'Sign in.' } } });
    await bulk.start(opened.main);
    expect(opened.page.fetchCalls.some((call) => call.url.startsWith(`${BATCHES}?`))).toBe(false);
    expect(held(opened.$('ai-submit'))).toBe(false);
    expect(opened.$('ai-account').textContent).toBe('Making the covers needs an account. Sign in');
    expect(record(opened)).toMatchObject({ tool: 'bulk', ref: REF });
  });

  it('no record: no look, no takeover of a running start (choice 7)', async () => {
    const opened = load();
    opened.page.answers.set('/api/me', { status: 200, body: { ...ME, ai_running: [{ tool: 'bulk', request_ref: OTHER_REF, running_ms: 1000 }] } });
    await bulk.start(opened.main);
    expect(opened.page.fetchCalls.some((call) => call.url.startsWith(`${BATCHES}?`))).toBe(false);
    expect(opened.$('ai-submit').textContent).toBe(WORDS.makeCovers);
    expect(held(opened.$('ai-submit'))).toBe(false);
    expect(record(opened)).toBeNull();
  });

  it('a record of the other tools is not the bulk page\'s', async () => {
    const from = entry(NOW.getTime());
    (from.history as { state: unknown }).state = { ltcPaidRequest: { tool: 'cover', ref: REF, at: NOW.getTime() } };
    const opened = load({ from });
    await bulk.start(opened.main);
    expect(opened.page.fetchCalls.some((call) => call.url.startsWith(`${BATCHES}?`))).toBe(false);
    expect(held(opened.$('ai-submit'))).toBe(false);
  });
});

/* ------------------------------------------------------------------ the clock */

describe('the clock set forward or back while the page looks', () => {
  it('set forward past the window: the page stops early ("could not tell"); a new tap gets a new reference, and the server answers the first start\'s batch (same_covers): no second batch', async () => {
    const opened = load({ from: entry(NOW.getTime()) });
    opened.$('ai-form').elements.name.value = 'My blog';
    opened.$('ai-form').elements.rss_url.value = FEED;
    const lookTimes = looks(opened, REF, () => lookAnswer([]));
    void bulk.start(opened.main);
    await runFor(10_000);
    expect(held(opened.$('ai-submit'))).toBe(true);
    vi.setSystemTime(Date.now() + 7 * 60_000);
    await runUntil(() => !held(opened.$('ai-submit')), 60_000);
    expect(lookTimes.length).toBeLessThan(8);
    expect(visible(opened.$('ai-error')).startsWith(WORDS.lostTitle)).toBe(true);
    expect(record(opened)).toBeNull();
    // The paid button is back early, while the first start may have run: the server's reference closes it.
    sends(opened, [replayed('same_covers', batchOf('aib_first'))]);
    await tap(opened);
    expect(opened.posts()).toHaveLength(1);
    expect(bodyOf(opened.posts()[0]!).request_ref).not.toBe(REF);
    expect(visible(opened.$('ai-expires'))).toBe(WORDS.sameFeed);
    expect(opened.$('ai-progress').textContent).toBe('Waiting to start. 0 of 3 covers made.');
  });

  it('set back: the looks do not last longer than the window in real time', async () => {
    const opened = load({ from: entry(NOW.getTime()) });
    looks(opened, REF, () => lookAnswer([]));
    const started = Date.now();
    void bulk.start(opened.main);
    await runFor(30_000);
    vi.setSystemTime(Date.now() - 10 * 60_000);
    let elapsed = 30_000;
    while (held(opened.$('ai-submit')) && elapsed < 20 * 60_000) {
      vi.advanceTimersByTime(STEP_MS);
      elapsed += STEP_MS;
      await flush();
    }
    expect(elapsed).toBeLessThanOrEqual(tools.paidRequestEnd(started) - started + tools.LOOK_TIMEOUT_MS);
    expect(visible(opened.$('ai-error')).startsWith(WORDS.lostTitle)).toBe(true);
  });
});

/* ------------------------------------------------------------------ the page rules */

describe('the page rules of Part 2 (design line 12)', () => {
  it('#ai-expires is hidden and cleared at every tap, also one that sends nothing', async () => {
    const opened = await ready();
    const { $ } = opened;
    sends(opened, [replayed('request_ref')]);
    await tap(opened);
    expect(visible($('ai-expires'))).toBe(WORDS.found);
    $('ai-form').elements.rss_url.value = '';
    await tap(opened);
    expect(visible($('ai-error'))).toBe('Add your posts. Give a feed address or choose a CSV file.');
    expect($('ai-expires').hidden).toBe(true);
    expect($('ai-expires').textContent).toBe('');
    $('ai-form').elements.rss_url.value = FEED;
    sends(opened, [never]);
    await tap(opened);
    expect($('ai-expires').hidden).toBe(true);
  });

  it('while the page re-sends and looks, the form sent again by a script and the preview\'s click send nothing', async () => {
    const opened = await ready({ freePreviews: true });
    const times = sends(opened, [lostConnection]);
    await tap(opened);
    looks(opened, refOf(opened), () => lookAnswer([]));
    for (let index = 0; index < 10; index += 1) {
      void opened.$('ai-form').fire('submit');
      void opened.$('ai-try').fire('click');
      await runFor(10_000);
    }
    expect(times).toHaveLength(6);
    expect(new Set(opened.posts().map((call) => bodyOf(call).request_ref)).size).toBe(1);
    expect(opened.calls('/api/tools/ai/cover-preview')).toHaveLength(0);
    expect(opened.calls('/api/ai/presets').filter((call) => call.init?.method === 'POST')).toHaveLength(1);
  });

  it('the record\'s time is the last send\'s, written before each send', async () => {
    const opened = await ready();
    const seen: unknown[] = [];
    sends(opened, [
      () => {
        seen.push(record(opened));
        return lostConnection();
      },
      () => {
        seen.push(record(opened));
        return replayed('request_ref');
      },
    ]);
    await tap(opened);
    await runFor(3000);
    const ref = refOf(opened);
    expect(seen).toEqual([
      { tool: 'bulk', ref, at: NOW.getTime() },
      { tool: 'bulk', ref, at: NOW.getTime() + 3000 },
    ]);
  });

  it('each look is given up after 15 s (no request left open)', async () => {
    const opened = load({ from: entry(NOW.getTime()) });
    let index = 0;
    opened.page.answers.set(`${BATCHES}?request_ref=${REF}`, () => (index++ === 0 ? never() : lookAnswer([batchOf()])));
    void bulk.start(opened.main);
    await flush();
    const first = opened.calls(`${BATCHES}?request_ref=${REF}`)[0]!;
    await runFor(14_500);
    expect(signalOf(first)?.aborted).toBe(false);
    await runFor(500);
    expect(signalOf(first)?.aborted).toBe(true);
    await runUntil(() => !held(opened.$('ai-submit')), 60_000);
    expect(visible(opened.$('ai-expires'))).toBe(WORDS.found);
  });

  it('an earlier batch followed on the page keeps its view while a later tap looks, and its end does not take the status line', async () => {
    const opened = await ready();
    const { $ } = opened;
    const running = batchOf('aib_earlier', { status: 'running', counts: { done: 1, failed: 0 } });
    sends(opened, [created(running)]);
    let polls = 0;
    opened.page.answers.set(`${BATCHES}/aib_earlier`, () => (polls++ === 0 ? { status: 200, body: running } : { status: 200, body: batchOf('aib_earlier', { status: 'done', counts: { done: 3, failed: 0 } }) }));
    await tap(opened);
    sends(opened, [lostConnection]);
    await tap(opened);
    expectLooking(opened, null);
    await runFor(7000);
    expect($('ai-progress').textContent).toBe('Finished: 3 of 3 covers made.');
    expect($('ai-status').textContent).toBe(WORDS.lookingStatus);
  });
});
