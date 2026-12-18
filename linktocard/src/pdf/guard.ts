/**
 * Bounds on Browser Run time that request rate limits alone do not give.
 *
 * A render that reaches the browser and ends without a charged PDF because of the document
 * (more than PDF.maxPages pages, a PDF over PDF.maxPdfBytes, a timeout, a document the browser
 * cannot render, a page count that cannot be read) or because the account cannot pay for it
 * (402 after rendering) uses browser time and charges nothing, by design. Without a bound, one
 * caller could repeat such renders all day. So:
 *
 *   failed-render cap  PDF.maxFailedRendersPerDay renders like that per UTC day and scope, by
 *                      the owner's plan. The scope is the account for POST /v1/pdf and
 *                      bulk-document rows ("pdff:<user id>:<day>"), and for signed links both the site
 *                      ("pdffs:<site id>:<day>") and all sites of its owner together
 *                      ("pdffo:<user id>:<day>", PDF.maxFailedSignedRendersPerDay). Visitors of
 *                      failing signed links can so stop new signed PDFs (of one site, or of two
 *                      or more sites together), never the owner's API; and a site deleted and
 *                      created again starts no new count for its owner. Before it starts, a render
 *                      takes a place under every cap of its scope: a row "<counter>:r:<id>" whose
 *                      count is the time until which it is presumed alive. Kept failures, places
 *                      of renders running and places of renders cut off (alive time over, never
 *                      ended) together stay under the limit, decided in one batch, so concurrent
 *                      renders cannot pass the cap together. Refused: 429 until 00:00 UTC when
 *                      kept failures and cut-off renders fill the cap, otherwise 429 for a few
 *                      seconds ("renders still running"). A place is freed when the render turns
 *                      out to be a charged PDF, a PDF already paid for, or a failure of Browser
 *                      Run itself (5xx, unreachable, busy), and turned into a kept failure when
 *                      the document failed or the PDF did not fit. A render cut off before it ends
 *                      (the runtime stops a request about 30 s after its client went away) keeps
 *                      its place for the day: its browser time is unknown and unrecorded, so it
 *                      must not be free. Stored PDFs are still served: a cache hit never gets
 *                      this far.
 *   renders at once    PDF.maxRendersInFlight renders per account at the same time, by the
 *                      owner's plan (Free, top-up holders included: 3; Starter and Pro: 10; the
 *                      owner's decision of 2026-12-01), for POST /v1/pdf, bulk rows and the signed
 *                      links of all of the account's sites together. A render takes a place
 *                      "pdfc:<user id>:r:<id>" in the batch that takes its failed-render places
 *                      and its browser time (and only with them), before the Free render rate
 *                      limit, the template and the image downloads, and frees it on every way out
 *                      once the render has ended, whatever the result, or when it stops before the
 *                      browser (a template or an image that fails, the Free render rate limit).
 *                      So the place also bounds an account's image downloads at once. Unlike a
 *                      failed-render place it has no daily part: only places still alive count,
 *                      so a render cut off before it ends frees its place after
 *                      PDF_PENDING_STALE_MS, counted from the reservation. A render still running
 *                      always holds it: its images must be downloaded within PDF.maxAssetDownloadMs
 *                      of the reservation (src/pdf/assets.ts), and that plus the browser call's
 *                      CALL_TIMEOUT_MS fits inside PDF_PENDING_STALE_MS. Refused: 429 for a few
 *                      seconds, before the Free render rate limit (no request of it used) and
 *                      before any download; the bulk consumer puts the row back in the queue
 *                      without using one of its tries (src/batch/consumer.ts). Identical requests
 *                      wait for the one that renders (src/pdf/service.ts) and take no place; HEAD
 *                      never takes one.
 *   failure memory     a document failure and a 402 after rendering are remembered for
 *                      PDF.failedRenderMemoryMs by cache key (tool_usage, bucket
 *                      "pdfm:<cache key>:<JSON of the answer>", count = the images a 402 needed).
 *                      The identical request gets the same answer without rendering and without
 *                      being counted again; a remembered 402 is checked again against what is
 *                      left now, so a top-up bought in the meantime renders normally. Failures of
 *                      Browser Run itself are never remembered.
 *   free brake         while the free tools and Free accounts used more than
 *                      PDF.freeBrakeBudgetMultiple daily budgets of browser time in the last 24
 *                      hours (the alarm's budget, src/pdf/alarm.ts; one budget, 20 minutes by
 *                      default, since the owner's caps of 2026-11-30), Free-plan renders and the
 *                      free tools answer 429. Starter and Pro keep rendering, and so do Free
 *                      accounts that hold a usable top-up image (option B, approved 2026-12-01;
 *                      src/pdf/service.ts preRenderChecks). Whether a render counts is decided
 *                      when it is made and recorded with it (browser_usage.plan): the API, signed
 *                      and bulk renders of Starter and Pro, and those a Free account made while it
 *                      held a usable top-up image (FREE_TOPUP_USAGE_PLAN), never count, also after
 *                      it stops holding one; those a Free account made while it held none always
 *                      count, also after it buys one. The free tools, the dashboard's Bulk preview
 *                      included (POST /api/tools/pdf on every plan), stay braked for everyone, and
 *                      their time always counts. Read at most once per BRAKE_CHECK_MS per isolate.
 *   browser time       PDF.maxBrowserMsPerDay of browser time per UTC day for an account's POST /v1/pdf and
 *                      bulk-document rows ("pdfbt:<user id>:<day>", count = ms), by the owner's plan (a Free account
 *                      that holds top-up images has the Free value), and PDF.maxSignedBrowserMsPerDay for the signed
 *                      links of all of its sites together ("pdfbto:<user id>:<day>"); the owner's decision of
 *                      2026-12-01. Every render that reaches the browser uses it, whatever its result: a PDF, a
 *                      failure of the document, of Browser Run itself, or Browser Run busy. Before it starts, a
 *                      render takes a place "<counter>:r:<id>" that holds CALL_TIMEOUT_MS (75 s, the longest a call
 *                      is waited for) of the day's time, last in the batch that takes its failed-render places and
 *                      its place among the renders at once, so concurrent renders cannot pass the budget together:
 *                      kept ms + (places + 1) x CALL_TIMEOUT_MS <= limit. Once the browser call is over, the place is replaced by the measured time (the
 *                      larger of X-Browser-Ms-Used and the call's measured length, as browser_usage records it); a
 *                      render that never reached the browser gives it back whole, and one cut off before it ends
 *                      keeps the 75 s. Refused: 429 until 00:00 UTC when kept time and cut-off renders leave less than
 *                      75 s, otherwise 429 for a few seconds (renders still running hold the rest). An identical
 *                      request that waits for another one takes nothing; the free tools (the dashboard's Bulk preview
 *                      included) never get here; HEAD of a signed link only reads it (assertBrowserTimeAllowance).
 *
 * Browser time is X-Browser-Ms-Used, or the measured wall time of the call when the browser did
 * not report it (in practice always: Browser Run reports 0 for PDF quick actions).
 *
 * Every tool_usage row here expires and is removed by the daily cleanup (src/lib/cleanup.ts).
 */
import { DAY_MS, PDF } from '../config';
import { first, isMissingColumnError, run } from '../db/client';
import { randomId } from '../lib/crypto';
import { ApiError, ERROR_STATUS, type ErrorCode } from '../lib/errors';
import { PDF_PENDING_STALE_MS, usableTopupWhere, type PdfFailureNote, type PdfFailureRange } from '../lib/quota';
import { limitsDisabled } from '../inspect/limits';
import type { Env } from '../types';
import { BROWSER_MS_SQL, dailyBudgetMs } from './alarm';
import { CALL_TIMEOUT_MS } from './render';

const BRAKE_CHECK_MS = 60_000;
const BRAKE_RETRY_SECONDS = 3600;
/** Retry-After when renders still running hold the last places under a cap. */
const IN_PROGRESS_RETRY_SECONDS = 5;
/** Longest message kept in the failure memory; a browser's own message is at most 300 characters. */
const MEMORY_MESSAGE_CHARS = 1000;

/* ------------------------------------------------------------------ */
/* Failed-render cap                                                   */
/* ------------------------------------------------------------------ */

/** Whose cap a render counts against: the account (POST /v1/pdf), or a site and all of its owner's sites (signed links). */
export type FailureScope = { kind: 'account'; id: string } | { kind: 'site'; id: string; ownerId: string };

/** One counter a render takes a place under: the account, one site, or all sites of an account. */
type CapKind = 'account' | 'site' | 'sites';

interface Cap {
  kind: CapKind;
  /** Kept failures: "pdff:<user id>:<day>", "pdffs:<site id>:<day>", "pdffo:<user id>:<day>". */
  counter: string;
  limit: number;
}

/**
 * The places one render holds while it runs: a tool_usage row "<counter>:r:<random>" per cap,
 * whose count is the time until which the render is presumed alive (PDF_PENDING_STALE_MS after
 * it started), its place among the account's renders at once (`inFlight`, the same shape under
 * "pdfc:<user id>") and its hold on the day's browser time (`browserTime`). null when limits are
 * off.
 */
export type FailedRenderReservation = { rows: Array<{ counter: string; row: string }>; inFlight: string; day: number; browserTime?: BrowserTimeHold } | null;

const COUNTER_PREFIX: Record<CapKind, string> = { account: 'pdff', site: 'pdffs', sites: 'pdffo' };

/** PDF renders an account may have in the browser at once, for a plan id: Free (top-up holders included) or paid. */
export function rendersInFlightLimit(planId: string): number {
  return planId === 'free' ? PDF.maxRendersInFlight.free : PDF.maxRendersInFlight.paid;
}

/** The account's renders at once: "pdfc:<user id>", with no day (its places are never kept). */
const inFlightCounter = (scope: FailureScope): string => `pdfc:${scope.kind === 'account' ? scope.id : scope.ownerId}`;

/** The day's allowance of failed renders for a plan id ('free', 'starter', 'pro'). */
export function failedRendersPerDay(planId: string): number {
  return planId === 'free' ? PDF.maxFailedRendersPerDay.free : PDF.maxFailedRendersPerDay.paid;
}

function capsOf(scope: FailureScope, planId: string, day: number): Cap[] {
  const cap = (kind: CapKind, id: string, limit: number): Cap => ({ kind, counter: `${COUNTER_PREFIX[kind]}:${id}:${day}`, limit });
  if (scope.kind === 'account') return [cap('account', scope.id, failedRendersPerDay(planId))];
  const sites = planId === 'free' ? PDF.maxFailedSignedRendersPerDay.free : PDF.maxFailedSignedRendersPerDay.paid;
  return [cap('site', scope.id, failedRendersPerDay(planId)), cap('sites', scope.ownerId, sites)];
}

/** The rows of renders in progress (or cut off) under one counter: strictly between these two buckets. */
const placesFrom = (counter: string): string => `${counter}:r:`;
const placesTo = (counter: string): string => `${counter}:r;`;

/** "15 h 4 min", "12 min": how long until a Retry-After (also src/office/service.ts). */
export function untilText(seconds: number): string {
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

function capReached(cap: Cap, day: number, now: number): ApiError {
  const { limit } = cap;
  const retryAfter = Math.max(1, Math.ceil(((day + 1) * DAY_MS - now) / 1000));
  const causes =
    `more than ${PDF.maxPages} pages, a PDF over ${PDF.maxPdfBytes / (1024 * 1024)} MB, a timeout, a document the browser could not render, ` +
    'a render cut off before it ended, or a PDF that needed more images than were left';
  const when = `after 00:00 UTC (in ${untilText(retryAfter)})`;
  const messages: Record<CapKind, string> = {
    account: `This account has had ${limit} PDF renders today that produced no PDF (${causes}). New PDFs can be made again ${when}; stored PDFs keep working. Signed PDF links are counted separately.`,
    site: `The signed PDF links of this site have had ${limit} renders today that produced no PDF (${causes}). New signed PDFs of this site can be made again ${when}; stored PDFs keep working, and POST /v1/pdf is not affected.`,
    sites: `The signed PDF links of this account's sites together have had ${limit} renders today that produced no PDF (${causes}). New signed PDFs can be made again ${when}; stored PDFs keep working, and POST /v1/pdf is not affected.`,
  };
  return new ApiError('rate_limited', messages[cap.kind], {
    headers: { 'retry-after': String(retryAfter) },
    details: { limit, scope: cap.kind, period_seconds: DAY_MS / 1000, retry_after_seconds: retryAfter },
  });
}

/** The 429s of the limit on renders at once (src/batch/consumer.ts puts such a row back without using a try). */
const rendersAtOnceErrors = new WeakSet<ApiError>();

/** True for the 429 of the limit on renders at once (PDF.maxRendersInFlight). */
export function isRendersAtOnceLimit(error: unknown): boolean {
  return error instanceof ApiError && rendersAtOnceErrors.has(error);
}

/** The account's renders at once fill PDF.maxRendersInFlight: a short wait, nothing counted. */
function rendersAtOnce(limit: number): ApiError {
  const error = new ApiError(
    'rate_limited',
    `${limit} PDF renders are already running for this account, the most that may run at once on your plan. Retry in a few seconds: a render that ends frees its place.`,
    { headers: { 'retry-after': String(IN_PROGRESS_RETRY_SECONDS) }, details: { limit, retry_after_seconds: IN_PROGRESS_RETRY_SECONDS } },
  );
  rendersAtOnceErrors.add(error);
  return error;
}

/** Renders still running take the last places: a short wait, not the day's end. */
function placesInUse(cap: Cap, running: number): ApiError {
  const whose = cap.kind === 'account' ? 'this account' : cap.kind === 'site' ? "this site's signed links" : "this account's signed links";
  return new ApiError(
    'rate_limited',
    `${running} PDF ${running === 1 ? 'render is' : 'renders are'} still running for ${whose}. Together with today's renders that produced no PDF they hold all ${cap.limit} places ` +
      `of the daily cap on failed renders, because each of them could still fail. Retry in ${IN_PROGRESS_RETRY_SECONDS} s: a render that ends with a PDF frees its place.`,
    {
      headers: { 'retry-after': String(IN_PROGRESS_RETRY_SECONDS) },
      details: { limit: cap.limit, scope: cap.kind, running, retry_after_seconds: IN_PROGRESS_RETRY_SECONDS },
    },
  );
}

const CAP_STATE_SQL = `SELECT COALESCE((SELECT count FROM tool_usage WHERE bucket = ?1), 0) AS failed,
    (SELECT COUNT(*) FROM tool_usage WHERE bucket > ?2 AND bucket < ?3 AND count <= ?4) AS cut_off,
    (SELECT COUNT(*) FROM tool_usage WHERE bucket > ?2 AND bucket < ?3 AND count > ?4) AS running`;

/** Kept failures (with renders that were cut off and never ended) and renders running now, under one counter. */
async function capState(db: D1Database, cap: Cap, now: number): Promise<{ used: number; running: number }> {
  const row = await first<{ failed: number; cut_off: number; running: number }>(db, CAP_STATE_SQL, cap.counter, placesFrom(cap.counter), placesTo(cap.counter), now);
  return { used: (row?.failed ?? 0) + (row?.cut_off ?? 0), running: row?.running ?? 0 };
}

/**
 * 429 when the scope already used its failed renders for this UTC day. Reads only (HEAD,
 * pre-checks): renders still running do not count here, renders cut off before they ended do.
 */
export async function assertFailedRenderAllowance(env: Env, scope: FailureScope, planId: string, now: number): Promise<void> {
  if (limitsDisabled(env)) return;
  const day = Math.floor(now / DAY_MS);
  for (const cap of capsOf(scope, planId, day)) {
    if ((await capState(env.DB, cap, now)).used >= cap.limit) throw capReached(cap, day, now);
  }
}

// Takes a place: ?1 the new row, ?2 alive until, ?3 expiry, ?4 counter, ?5/?6 its places, ?7 limit, ?8 the previous row of this reservation ('' for the first).
const TAKE_PLACE_SQL = `INSERT INTO tool_usage (bucket, count, expires_at)
  SELECT ?1, ?2, ?3
  WHERE COALESCE((SELECT count FROM tool_usage WHERE bucket = ?4), 0) + (SELECT COUNT(*) FROM tool_usage WHERE bucket > ?5 AND bucket < ?6) < ?7
    AND (?8 = '' OR EXISTS (SELECT 1 FROM tool_usage WHERE bucket = ?8))
  RETURNING bucket`;
// Takes a place among the account's renders at once: only places still alive count (no kept part). ?1 the new row,
// ?2 alive until (also its expiry), ?3/?4 the account's places, ?5 the time of the reservation, ?6 limit, ?7 the previous
// row of this reservation.
const TAKE_IN_FLIGHT_SQL = `INSERT INTO tool_usage (bucket, count, expires_at)
  SELECT ?1, ?2, ?2
  WHERE (SELECT COUNT(*) FROM tool_usage WHERE bucket > ?3 AND bucket < ?4 AND count > ?5) < ?6
    AND EXISTS (SELECT 1 FROM tool_usage WHERE bucket = ?7)
  RETURNING bucket`;
// Undoes the earlier places of a reservation whose last place was not free.
const UNDO_PLACE_SQL = 'DELETE FROM tool_usage WHERE bucket = ?1 AND NOT EXISTS (SELECT 1 FROM tool_usage WHERE bucket = ?2)';

/**
 * Takes, in one batch (one transaction), every bound a render holds while it runs: a place under
 * every failed-render cap of the scope (kept failures, renders cut off and renders running
 * together stay under the limit), then a place among the account's renders at once
 * (PDF.maxRendersInFlight; only renders still alive count), then the render's hold on the day's
 * browser time (takeBrowserTime; settled with settleBrowserTime). Each statement runs only when
 * the one before it took its place, and the places are undone unless the last one was taken, so
 * concurrent renders can never pass a cap or a limit together and a refused render holds nothing.
 * src/pdf/service.ts calls it before the Free render rate limit, the template and the image
 * downloads. Refused: 429 for a few seconds when the account already has its renders at once;
 * otherwise 429 until 00:00 UTC when kept failures fill a cap or the day's browser time is spent,
 * or a 429 of a few seconds when renders still running hold the rest. `now` is the render's time
 * (its claim's), which sets the day and how long its failed-render places and its browser time
 * are presumed alive; `at` is the time of this reservation: a place among the renders at once
 * counts while it is alive at `at` and stays alive PDF_PENDING_STALE_MS after it.
 */
export async function reserveFailedRender(env: Env, scope: FailureScope, planId: string, now: number, at: number = now): Promise<FailedRenderReservation> {
  if (limitsDisabled(env)) return null;
  const day = Math.floor(now / DAY_MS);
  const caps = capsOf(scope, planId, day);
  const id = randomId('r');
  const rows = caps.map((cap) => ({ counter: cap.counter, row: `${placesFrom(cap.counter)}${id}` }));
  const inFlightOf = inFlightCounter(scope);
  const inFlight = `${placesFrom(inFlightOf)}${id}`;
  const inFlightLimit = rendersInFlightLimit(planId);
  const aliveUntil = now + PDF_PENDING_STALE_MS;
  const inFlightAliveUntil = at + PDF_PENDING_STALE_MS;
  const expiresAt = (day + 2) * DAY_MS;
  // The day's browser time is taken last, after every failed-render place and the place among the renders at once
  // ("Browser time per day" below); the places before it are undone unless it was taken.
  const time = browserTimeHold(scope, planId, day, id);
  const last = time.hold.row;
  const results = await env.DB.batch([
    ...caps.map((cap, i) =>
      env.DB.prepare(TAKE_PLACE_SQL).bind(rows[i]!.row, aliveUntil, expiresAt, cap.counter, placesFrom(cap.counter), placesTo(cap.counter), cap.limit, i === 0 ? '' : rows[i - 1]!.row),
    ),
    // Taken only when every failed-render place was.
    env.DB.prepare(TAKE_IN_FLIGHT_SQL).bind(inFlight, inFlightAliveUntil, placesFrom(inFlightOf), placesTo(inFlightOf), at, inFlightLimit, rows[rows.length - 1]!.row),
    // Taken only when the place among the renders at once was.
    takeBrowserTime(env.DB, time, aliveUntil, expiresAt, inFlight),
    ...[...rows.map(({ row }) => row), inFlight].map((row) => env.DB.prepare(UNDO_PLACE_SQL).bind(row, last)),
  ]);
  const taken = (i: number): boolean => (results[i]?.results ?? []).length === 1;
  if (taken(caps.length + 1)) return { rows, inFlight, day, browserTime: time.hold };
  // Every failed-render place was taken, the place among the renders at once was not: the account already has its
  // renders at once (a short wait; nothing about the day's caps or time needs to be read).
  if (caps.every((_cap, i) => taken(i)) && !taken(caps.length)) throw rendersAtOnce(inFlightLimit);
  // A cap that is full for the day says so first; otherwise renders still running hold the places.
  const states = await Promise.all(caps.map((cap) => capState(env.DB, cap, now)));
  caps.forEach((cap, i) => {
    if (states[i]!.used >= cap.limit) throw capReached(cap, day, now);
  });
  await assertBrowserTimeLeft(env.DB, time.cap, day, now, false);
  caps.forEach((cap, i) => {
    if (states[i]!.used + states[i]!.running >= cap.limit) throw placesInUse(cap, states[i]!.running);
  });
  await assertBrowserTimeLeft(env.DB, time.cap, day, now, true);
  // The places were freed in the meantime.
  throw placesInUse(caps[0]!, 0);
}

/**
 * Returns the places, its place among the renders at once included: the render produced a PDF, or failed for a reason
 * that is not the document's. Never throws.
 */
export async function giveBackFailedRender(env: Env, reservation: FailedRenderReservation): Promise<void> {
  if (reservation === null) return;
  try {
    await env.DB.batch([...reservation.rows.map(({ row }) => row), reservation.inFlight].map((row) => env.DB.prepare('DELETE FROM tool_usage WHERE bucket = ?1').bind(row)));
  } catch (error) {
    console.error('returning a failed-render place failed:', error);
  }
}

// Keeps a failure: counted under its counter, in the batch that frees the place (only while the place is still held).
const KEEP_FAILURE_SQL = `INSERT INTO tool_usage (bucket, count, expires_at)
  SELECT ?1, 1, ?2 WHERE EXISTS (SELECT 1 FROM tool_usage WHERE bucket = ?3)
  ON CONFLICT (bucket) DO UPDATE SET count = count + 1`;

/**
 * The render failed because of the document, or needed more images than were left: it counts. Its place among the
 * renders at once is freed (the render has ended). Never throws.
 */
export async function keepFailedRender(env: Env, reservation: FailedRenderReservation): Promise<void> {
  if (reservation === null) return;
  const expiresAt = (reservation.day + 2) * DAY_MS;
  try {
    await env.DB.batch([
      ...reservation.rows.flatMap(({ counter, row }) => [
        env.DB.prepare(KEEP_FAILURE_SQL).bind(counter, expiresAt, row),
        env.DB.prepare('DELETE FROM tool_usage WHERE bucket = ?1').bind(row),
      ]),
      env.DB.prepare('DELETE FROM tool_usage WHERE bucket = ?1').bind(reservation.inFlight),
    ]);
  } catch (error) {
    // The places stay taken: once their time is up the failed-render ones count as a render that was cut off, and the
    // one among the renders at once stops counting.
    console.error('counting a failed render failed:', error);
  }
}

/* ------------------------------------------------------------------ */
/* Browser time per day                                                */
/* ------------------------------------------------------------------ */

/** Whose browser time a render uses: the account (POST /v1/pdf and bulk rows), or all sites of its owner (signed links). */
type TimeKind = 'account' | 'sites';

interface TimeCap {
  kind: TimeKind;
  /** Browser time kept, in ms: "pdfbt:<user id>:<day>" (account), "pdfbto:<user id>:<day>" (signed links of all sites). */
  counter: string;
  limitMs: number;
}

/** The place a render holds under its scope's browser time: "<counter>:r:<id>", worth CALL_TIMEOUT_MS while it exists. */
export interface BrowserTimeHold {
  counter: string;
  row: string;
  day: number;
}

const TIME_PREFIX: Record<TimeKind, string> = { account: 'pdfbt', sites: 'pdfbto' };

/** The day's browser time, in ms, for a scope and a plan id ('free', 'starter', 'pro'); a top-up changes nothing. */
export function browserMsPerDay(scope: FailureScope, planId: string): number {
  if (scope.kind === 'site') return planId === 'free' ? PDF.maxSignedBrowserMsPerDay.free : PDF.maxSignedBrowserMsPerDay.paid;
  if (planId === 'pro') return PDF.maxBrowserMsPerDay.pro;
  return planId === 'starter' ? PDF.maxBrowserMsPerDay.starter : PDF.maxBrowserMsPerDay.free;
}

function timeCapOf(scope: FailureScope, planId: string, day: number): TimeCap {
  const kind: TimeKind = scope.kind === 'site' ? 'sites' : 'account';
  const owner = scope.kind === 'site' ? scope.ownerId : scope.id;
  return { kind, counter: `${TIME_PREFIX[kind]}:${owner}:${day}`, limitMs: browserMsPerDay(scope, planId) };
}

function browserTimeHold(scope: FailureScope, planId: string, day: number, id: string): { cap: TimeCap; hold: BrowserTimeHold } {
  const cap = timeCapOf(scope, planId, day);
  return { cap, hold: { counter: cap.counter, row: `${placesFrom(cap.counter)}${id}`, day } };
}

// Takes a render's browser time: ?1 its place, ?2 alive until, ?3 expiry, ?4 counter (ms kept), ?5/?6 its places, ?7 the
// ms each place holds (CALL_TIMEOUT_MS), ?8 the day's limit in ms, ?9 the place this batch took just before (the place among
// the renders at once), so the browser time is taken only when every place before it was.
const TAKE_TIME_SQL = `INSERT INTO tool_usage (bucket, count, expires_at)
  SELECT ?1, ?2, ?3
  WHERE COALESCE((SELECT count FROM tool_usage WHERE bucket = ?4), 0) + ((SELECT COUNT(*) FROM tool_usage WHERE bucket > ?5 AND bucket < ?6) + 1) * ?7 <= ?8
    AND EXISTS (SELECT 1 FROM tool_usage WHERE bucket = ?9)
  RETURNING bucket`;

/** The statement of reserveFailedRender's batch that takes the render's browser time, after the place `after`. */
function takeBrowserTime(db: D1Database, time: { cap: TimeCap; hold: BrowserTimeHold }, aliveUntil: number, expiresAt: number, after: string): D1PreparedStatement {
  const { cap, hold } = time;
  return db.prepare(TAKE_TIME_SQL).bind(hold.row, aliveUntil, expiresAt, cap.counter, placesFrom(cap.counter), placesTo(cap.counter), CALL_TIMEOUT_MS, cap.limitMs, after);
}

/** Browser time kept (with CALL_TIMEOUT_MS for each render cut off before it ended), and renders running now, of one scope. */
async function timeState(db: D1Database, cap: TimeCap, now: number): Promise<{ usedMs: number; running: number }> {
  const row = await first<{ failed: number; cut_off: number; running: number }>(db, CAP_STATE_SQL, cap.counter, placesFrom(cap.counter), placesTo(cap.counter), now);
  return { usedMs: (row?.failed ?? 0) + (row?.cut_off ?? 0) * CALL_TIMEOUT_MS, running: row?.running ?? 0 };
}

const CALL_SECONDS = CALL_TIMEOUT_MS / 1000;

function browserTimeSpent(cap: TimeCap, day: number, now: number): ApiError {
  const minutes = cap.limitMs / 60_000;
  const retryAfter = Math.max(1, Math.ceil(((day + 1) * DAY_MS - now) / 1000));
  const when = `after 00:00 UTC (in ${untilText(retryAfter)})`;
  const messages: Record<TimeKind, string> = {
    account:
      `This account has used its ${minutes} minutes of PDF browser time for today, or has less than the ${CALL_SECONDS} seconds left that a new render holds while it runs. ` +
      `Renders that made a PDF and renders that failed both count, including failures of the renderer. New PDFs can be made again ${when}; stored PDFs keep working. Signed PDF links are counted separately.`,
    sites:
      `The signed PDF links of this account's sites together have used their ${minutes} minutes of browser time for today, or have less than the ${CALL_SECONDS} seconds left that a new render holds while it runs. ` +
      `New signed PDFs can be made again ${when}; stored PDFs keep working, and POST /v1/pdf is not affected.`,
  };
  return new ApiError('rate_limited', messages[cap.kind], {
    headers: { 'retry-after': String(retryAfter) },
    details: { limit_ms: cap.limitMs, scope: cap.kind, period_seconds: DAY_MS / 1000, retry_after_seconds: retryAfter },
  });
}

/** Renders still running hold the rest of the day's browser time: a short wait, not the day's end. */
function browserTimeInUse(cap: TimeCap, running: number): ApiError {
  const whose = cap.kind === 'account' ? 'this account' : "this account's signed links";
  return new ApiError(
    'rate_limited',
    `${running} PDF ${running === 1 ? 'render is' : 'renders are'} still running for ${whose}. Each holds ${CALL_SECONDS} seconds of today's ${cap.limitMs / 60_000} minutes ` +
      `of PDF browser time until it ends, and with the time already used they leave less than the ${CALL_SECONDS} seconds a new render holds. ` +
      `Retry in ${IN_PROGRESS_RETRY_SECONDS} s: a render that ends keeps only the time it used.`,
    {
      headers: { 'retry-after': String(IN_PROGRESS_RETRY_SECONDS) },
      details: { limit_ms: cap.limitMs, scope: cap.kind, running, retry_after_seconds: IN_PROGRESS_RETRY_SECONDS },
    },
  );
}

/** After a refused reservation: 429 when the day's time is spent, or (withRunning) when renders running hold the rest. */
async function assertBrowserTimeLeft(db: D1Database, cap: TimeCap, day: number, now: number, withRunning: boolean): Promise<void> {
  const { usedMs, running } = await timeState(db, cap, now);
  if (usedMs + CALL_TIMEOUT_MS > cap.limitMs) throw browserTimeSpent(cap, day, now);
  if (withRunning && running > 0 && usedMs + (running + 1) * CALL_TIMEOUT_MS > cap.limitMs) throw browserTimeInUse(cap, running);
}

/**
 * 429 when the scope has less browser time left today than a render holds (CALL_TIMEOUT_MS). Reads only (HEAD,
 * pre-checks): renders still running do not count here, renders cut off before they ended do.
 */
export async function assertBrowserTimeAllowance(env: Env, scope: FailureScope, planId: string, now: number): Promise<void> {
  if (limitsDisabled(env)) return;
  const day = Math.floor(now / DAY_MS);
  const cap = timeCapOf(scope, planId, day);
  const { usedMs } = await timeState(env.DB, cap, now);
  if (usedMs + CALL_TIMEOUT_MS > cap.limitMs) throw browserTimeSpent(cap, day, now);
}

// Keeps a render's measured browser time: added to its counter in the batch that frees its place, only while the place is held.
const KEEP_TIME_SQL = `INSERT INTO tool_usage (bucket, count, expires_at)
  SELECT ?1, ?2, ?3 WHERE EXISTS (SELECT 1 FROM tool_usage WHERE bucket = ?4)
  ON CONFLICT (bucket) DO UPDATE SET count = count + excluded.count`;

/**
 * Replaces the CALL_TIMEOUT_MS a render held with the browser time it used (0 when it never reached the browser): the
 * larger of X-Browser-Ms-Used and the measured length of the call. Never throws: if this fails, the place keeps its
 * CALL_TIMEOUT_MS for the day, like a render cut off.
 */
export async function settleBrowserTime(env: Env, reservation: FailedRenderReservation, browserMs: number): Promise<void> {
  const hold = reservation?.browserTime;
  if (!hold) return;
  const ms = Number.isFinite(browserMs) ? Math.max(0, Math.ceil(browserMs)) : CALL_TIMEOUT_MS;
  try {
    await env.DB.batch([
      ...(ms > 0 ? [env.DB.prepare(KEEP_TIME_SQL).bind(hold.counter, ms, (hold.day + 2) * DAY_MS, hold.row)] : []),
      env.DB.prepare('DELETE FROM tool_usage WHERE bucket = ?1').bind(hold.row),
    ]);
  } catch (error) {
    console.error('settling the browser time of a PDF render failed:', error);
  }
}

/* ------------------------------------------------------------------ */
/* Failure memory                                                      */
/* ------------------------------------------------------------------ */

/** What the identical request is answered with, without rendering, while it is remembered. */
export type RememberedFailure =
  | { kind: 'quota'; units: number; at: number; until: number }
  | { kind: 'document'; error: ApiError; at: number; until: number };

interface StoredAnswer {
  code: ErrorCode;
  message?: string;
  details?: Record<string, unknown>;
}

const memoryPrefix = (cacheKey: string): string => `pdfm:${cacheKey}:`;

/** The tool_usage buckets that hold the remembered failure of one cache key (':' + 1 is ';'). */
export function failureRange(cacheKey: string): PdfFailureRange {
  return { from: memoryPrefix(cacheKey), to: `pdfm:${cacheKey};` };
}

function note(cacheKey: string, answer: StoredAnswer, count: number, now: number): PdfFailureNote {
  return { bucket: `${memoryPrefix(cacheKey)}${JSON.stringify(answer)}`, count, expiresAt: now + PDF.failedRenderMemoryMs };
}

/** The row that remembers a document failure (the error as it was answered). */
export function documentFailureNote(cacheKey: string, error: ApiError, now: number): PdfFailureNote {
  const message = error.message.length > MEMORY_MESSAGE_CHARS ? `${error.message.slice(0, MEMORY_MESSAGE_CHARS - 3)}...` : error.message;
  return note(cacheKey, { code: error.code, message, ...(error.details ? { details: error.details } : {}) }, 0, now);
}

/** The row that remembers a 402 after rendering, with the images the PDF needed. */
export function quotaFailureNote(cacheKey: string, units: number, now: number): PdfFailureNote {
  return note(cacheKey, { code: 'quota_exceeded' }, units, now);
}

const clock = (ms: number): string => `${new Date(ms).toISOString().slice(11, 19)} UTC`;

/** Decodes a remembered row; null for one this code cannot read (it is then forgotten). */
export function recallFailure(cacheKey: string, row: { bucket: string; count: number; expires_at: number }): RememberedFailure | null {
  const prefix = memoryPrefix(cacheKey);
  if (!row.bucket.startsWith(prefix)) return null;
  let answer: StoredAnswer;
  try {
    answer = JSON.parse(row.bucket.slice(prefix.length)) as StoredAnswer;
  } catch {
    return null;
  }
  const until = row.expires_at;
  const at = until - PDF.failedRenderMemoryMs;
  if (answer.code === 'quota_exceeded') {
    return Number.isInteger(row.count) && row.count >= 1 ? { kind: 'quota', units: row.count, at, until } : null;
  }
  if (typeof answer.code !== 'string' || !(answer.code in ERROR_STATUS) || typeof answer.message !== 'string') return null;
  const message = `${answer.message} (An identical request failed like this at ${clock(at)}; until ${clock(until)} it gets this answer without being rendered again.)`;
  return { kind: 'document', error: new ApiError(answer.code, message, answer.details ? { details: answer.details } : {}), at, until };
}

const MEMORY_SQL = 'SELECT bucket, count, expires_at FROM tool_usage WHERE bucket > ?1 AND bucket < ?2 AND expires_at > ?3 ORDER BY expires_at DESC LIMIT 1';

/** The remembered failure of a cache key, if any (HEAD of a signed link; renders read it while claiming). */
export async function readRememberedFailure(db: D1Database, cacheKey: string, now: number): Promise<RememberedFailure | null> {
  const range = failureRange(cacheKey);
  const row = await first<{ bucket: string; count: number; expires_at: number }>(db, MEMORY_SQL, range.from, range.to, now);
  return row ? recallFailure(cacheKey, row) : null;
}

/** Forgets a cache key's failure: a remembered 402 that fits now, or a row this code cannot read. */
export async function forgetFailure(db: D1Database, cacheKey: string): Promise<void> {
  const range = failureRange(cacheKey);
  await run(db, 'DELETE FROM tool_usage WHERE bucket > ?1 AND bucket < ?2', range.from, range.to);
}

/* ------------------------------------------------------------------ */
/* Free brake                                                          */
/* ------------------------------------------------------------------ */

let brake: { checkedAt: number; engaged: boolean } | null = null;

/** The brake's 429: who is paused (the free tools on every plan, Free accounts without top-up images) and who is not. */
export const BRAKE_MESSAGE =
  "PDF rendering is paused in the free tools, the dashboard's Bulk preview included, and on the Free plan for accounts that hold no top-up images: " +
  'the free tools and the Free-plan PDFs made while their accounts held no top-up images together used their daily allowance of browser time in the last 24 hours. ' +
  'It resumes on its own as that use ages out of the 24-hour window, at the latest 24 hours after it stopped. ' +
  'Other PDFs (Starter, Pro, and Free accounts that hold top-up images) are not paused, and stored PDFs keep working.';

/** Tests only: forget the isolate's last reading of the brake. */
export function resetFreeBrake(): void {
  brake = null;
}

/**
 * browser_usage.plan of a render made on the Free plan by an account that held a usable top-up image (src/lib/quota.ts
 * USABLE_TOPUP) when preRenderChecks (src/pdf/service.ts) checked it: such a render was not braked, so its browser time
 * never counts toward the brake, whatever happens to the top-up later (used up, expired, refunded or revoked). Not a
 * plan id: nothing maps it through PLANS, and the brake's sum below is the only reader of browser_usage.plan.
 * The column has no constraint (migration 0007, whose comment predates this value), so no migration is needed.
 */
export const FREE_TOPUP_USAGE_PLAN = 'free_topup';

// Browser time of the free tools and of renders made on the Free plan without a usable top-up image, by the plan
// recorded with the render (migration 0007): 'free' counts, also after the account buys a top-up; FREE_TOPUP_USAGE_PLAN
// never counts, also after the account stops holding one; a paid plan never counts, also after the account moved to
// Free. The decision is made when the render is (its holder status is the one preRenderChecks used for it), so a holder
// that stops holding does not bring its last 24 hours back into the sum. Rows without a recorded plan (written before
// migration 0007, or by the insert without the column) keep the rule from before: by the account's plan today, left out
// while the account holds a usable top-up image now (?2: the same rule as src/lib/quota.ts USABLE_TOPUP, through
// idx_topups_user). The variant for a database without the column has only that rule. The free tools' rows
// (source 'tool', no account) always count.
const NOT_A_TOPUP_HOLDER_NOW = `NOT EXISTS (SELECT 1 FROM topups WHERE ${usableTopupWhere('b.user_id', '?2')})`;
const FREE_BROWSER_MS_SQL = `SELECT ${BROWSER_MS_SQL} AS ms
  FROM browser_usage AS b LEFT JOIN users AS u ON u.id = b.user_id
  WHERE b.created_at > ?1 AND b.created_at <= ?2
    AND (b.source = 'tool' OR b.plan = 'free' OR (b.plan IS NULL AND u.plan = 'free' AND ${NOT_A_TOPUP_HOLDER_NOW}))`;
const FREE_BROWSER_MS_BEFORE_0007_SQL = `SELECT ${BROWSER_MS_SQL} AS ms
  FROM browser_usage AS b LEFT JOIN users AS u ON u.id = b.user_id
  WHERE b.created_at > ?1 AND b.created_at <= ?2 AND (b.source = 'tool' OR (u.plan = 'free' AND ${NOT_A_TOPUP_HOLDER_NOW}))`;

/** Tests only: the brake's sum, as deployed (migration 0007) and as before it; ?1 = now - 24 h, ?2 = now. */
export const FREE_BRAKE_SQL = { current: FREE_BROWSER_MS_SQL, before0007: FREE_BROWSER_MS_BEFORE_0007_SQL } as const;

/**
 * 429 for the free tools and Free-plan renders while their browser time of the last 24 hours is too high. Callers:
 * POST /api/tools/pdf for everyone, and preRenderChecks for a Free account that holds no usable top-up image.
 */
export async function assertFreeBrowserCapacity(env: Env, now: number): Promise<void> {
  if (limitsDisabled(env)) return;
  if (brake === null || now - brake.checkedAt >= BRAKE_CHECK_MS || now < brake.checkedAt) {
    const row = await first<{ ms: number }>(env.DB, FREE_BROWSER_MS_SQL, now - DAY_MS, now).catch((error: unknown) => {
      if (!isMissingColumnError(error)) throw error;
      console.error('browser_usage.plan is missing: apply migration 0007_browser_usage_plan.sql');
      return first<{ ms: number }>(env.DB, FREE_BROWSER_MS_BEFORE_0007_SQL, now - DAY_MS, now);
    });
    brake = { checkedAt: now, engaged: (row?.ms ?? 0) > PDF.freeBrakeBudgetMultiple * dailyBudgetMs(env) };
  }
  if (!brake.engaged) return;
  throw new ApiError(
    'rate_limited',
    BRAKE_MESSAGE,
    { headers: { 'retry-after': String(BRAKE_RETRY_SECONDS) }, details: { retry_after_seconds: BRAKE_RETRY_SECONDS } },
  );
}
