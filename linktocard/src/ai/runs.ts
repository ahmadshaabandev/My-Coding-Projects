/**
 * The live hold of the tool pages (docs/proposals/2026-12-live-hold.md, option C, with the owner's decisions of
 * 2026-12-05): for one account, at most one paid request from a tool page runs per tool at a time (POST /api/ai/covers
 * and POST /api/ai/qr with the session), and no two such requests with the same request_ref run at the same time,
 * whatever their tool. The /v1 routes, bulk items and signed cover URLs take no run row and are never refused by one.
 *
 * The run row: tool_usage bucket `ai-run:{account}:{tool}:{ref}`, whose count is the holder's random token and whose
 * expiry is the request's start plus AI.modelCreditHoldMs (the length of a model credit hold, and of the page's own
 * lookup window). It is taken first, before the body checks, the URL checks, the credit hold and the model
 * (src/ai/service.ts onePaidImagePerRef), in one D1 batch that also reads what is running (claimRun), and released by
 * its own holder in a finally once the work has ended, after the charge batch committed (releaseRun). A Worker killed
 * mid-request leaves it behind: it then stops counting at its expiry, and the daily cleanup deletes expired rows.
 *
 * `ai-run:` sorts outside every range the code sums (the credit holds `ai-hold:{account}:…;`, the charge records
 * `emailpaid:…`, the PDF and open-field ranges): a run row never counts as a hold. Account ids hold neither ":" nor ";".
 *
 * A request refused by a live row gets 409 conflict, details.reason request_in_progress (requestInProgressError): it
 * names the running request (tool, request_ref, started_at, ends_at, running_ms on the server's clock), with
 * Retry-After AI.busyRetryAfterSeconds. GET /api/me (ai_running), GET /api/ai/assets (running) and the 503
 * credits_held (details.running) list the account's running tool-page requests (runningAiRequests).
 *
 * The bulk page's batch start (POST /api/ai/batches with the session, src/ai/batches.ts startPageBatch;
 * docs/proposals/2026-12-next-change-plan.md, Part 2, design line 9) takes a run row of its own, tool "bulk": one bulk
 * start per account at a time, lasting AI.modelCreditHoldMs and released in a finally, and a second one gets the 409
 * with the bulk message (S1). A bulk start holds no credits and makes no image, so its row is listed only by
 * GET /api/ai/batches?request_ref= (runningBulkStatement), never with the cover and QR requests above.
 */
import { AI } from '../config';
import { all } from '../db/client';
import { toHex } from '../lib/crypto';
import { ApiError } from '../lib/errors';
import { iso } from '../lib/http';

/**
 * The tools whose page requests take a run row and are listed as the account's running tool-page requests: the cover
 * and QR pages, the game pages' two sizes (AI_GAME_SIZES, src/ai/service.ts createGameImage) and the clothing maker's two
 * types (AI_CLOTHING, src/ai/service.ts createClothingImage), each a tool of its own, so that a running request names
 * what it makes and what it costs.
 */
export const RUN_TOOLS = ['cover', 'qr', 'icon', 'thumbnail', 'shirt', 'pants'] as const;
export type RunTool = (typeof RUN_TOOLS)[number];
/** The bulk page's batch start: a run row of its own, one per account, listed apart (runningBulkStatement). */
export const BULK_RUN = 'bulk';
/** Every tool that takes a run row. */
export type RunName = RunTool | typeof BULK_RUN;
const BULK_ONLY: readonly RunName[] = [BULK_RUN];

/** A tool page's request reference (src/routes/ai.ts takeRequestRef): 32 lowercase hexadecimal characters. */
export const REQUEST_REF = /^[0-9a-f]{32}$/;

/** A reference made by the server for a tool-page request that came without one (an older page, a hand-made call). */
export function newRequestRef(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(16)));
}

/**
 * Every run row of one account (or of one of its tools) lies strictly between these two (";" follows ":"; account
 * ids and tool names hold neither).
 */
export function aiRunRange(userId: string, tool?: RunName): { from: string; to: string } {
  const base = tool === undefined ? `ai-run:${userId}` : `ai-run:${userId}:${tool}`;
  return { from: `${base}:`, to: `${base};` };
}

export function runBucket(userId: string, tool: RunName, ref: string): string {
  return `ai-run:${userId}:${tool}:${ref}`;
}

/**
 * The tools whose requests share their references with `tool`: every other tool of RUN_TOOLS. A reference pays for one
 * image, whatever its tool (src/ai/service.ts onePaidImagePerRef), so two requests of different tools with the same
 * reference never run at once.
 */
const sharesRefs = (tool: RunTool): RunTool[] => RUN_TOOLS.filter((other) => other !== tool);
const OTHER_TOOLS = RUN_TOOLS.length - 1;

/**
 * One running tool-page request, as GET /api/me, GET /api/ai/assets, the 409 and the 503 credits_held name it (tool
 * cover, qr, icon, thumbnail, shirt or pants), or one running bulk start, as GET /api/ai/batches?request_ref= and its 409 name it (tool bulk).
 */
export interface RunningRequest {
  tool: RunName;
  request_ref: string;
  /** When the request started, on the server's clock (its run row's expiry minus AI.modelCreditHoldMs). */
  started_at: string;
  /** When its run row expires: the request cannot be running after this (AI.modelCreditHoldMs after its start). */
  ends_at: string;
  /** How long it has been running, on the server's clock, so the page needs no clock agreement; never negative. */
  running_ms: number;
}

interface RunRow {
  bucket: string;
  expires_at: number;
}

/** The running request of a live run row of this account and one of `tools`, or null for a bucket of another shape or tool. */
function runningOf(userId: string, row: RunRow, now: number, tools: readonly RunName[] = RUN_TOOLS): RunningRequest | null {
  const { from } = aiRunRange(userId);
  if (!row.bucket.startsWith(from)) return null;
  const [tool, ref, ...rest] = row.bucket.slice(from.length).split(':');
  if (rest.length > 0 || !(tools as readonly string[]).includes(tool ?? '') || !REQUEST_REF.test(ref ?? '')) return null;
  const startedAt = row.expires_at - AI.modelCreditHoldMs;
  return { tool: tool as RunName, request_ref: ref!, started_at: iso(startedAt), ends_at: iso(row.expires_at), running_ms: Math.max(0, now - startedAt) };
}

// ?1 the account's run range from, ?2 to, ?3 now. Newest first; a few more than the tools, for rows of other shapes.
const LIVE_RUNS_SQL = 'SELECT bucket, expires_at FROM tool_usage WHERE bucket > ?1 AND bucket < ?2 AND expires_at > ?3 ORDER BY expires_at DESC, bucket LIMIT 12';

/** The read of runningAiRequests, for a caller that runs it in a batch with other reads (GET /api/ai/assets). */
export function runningStatement(db: D1Database, userId: string, now: number): D1PreparedStatement {
  const { from, to } = aiRunRange(userId);
  return db.prepare(LIVE_RUNS_SQL).bind(from, to, now);
}

/**
 * The account's running tool-page requests from the rows runningStatement read: newest first, at most one per tool,
 * without rows of another shape, and without `except` (the bucket of the caller's own run row).
 */
export function runningFromRows(userId: string, rows: readonly RunRow[], now: number, except?: string): RunningRequest[] {
  // A bulk start's row is left out (runningOf reads RUN_TOOLS only): it holds no credits and makes no image.
  const seen = new Set<RunName>();
  const running: RunningRequest[] = [];
  for (const row of rows) {
    if (row.bucket === except) continue;
    const request = runningOf(userId, row, now);
    if (!request || seen.has(request.tool)) continue;
    seen.add(request.tool);
    running.push(request);
  }
  return running;
}

/**
 * The read of the account's running bulk starts (its live run rows of tool bulk; at most one), for GET
 * /api/ai/batches?request_ref=, which runs it in one batch with the look of the reference (src/ai/batches.ts
 * lookPageBatch): a bulk start's row is released only after its job was stored and its messages sent.
 */
export function runningBulkStatement(db: D1Database, userId: string, now: number): D1PreparedStatement {
  const { from, to } = aiRunRange(userId, BULK_RUN);
  return db.prepare(LIVE_RUNS_SQL).bind(from, to, now);
}

/** The account's running bulk starts from the rows runningBulkStatement read. */
export function runningBulkFromRows(userId: string, rows: readonly RunRow[], now: number): RunningRequest[] {
  return rows.flatMap((row) => runningOf(userId, row, now, BULK_ONLY) ?? []).slice(0, 1);
}

/** The account's running tool-page requests (its live run rows): one primary-key range read. */
export async function runningAiRequests(db: D1Database, userId: string, now: number, except?: string): Promise<RunningRequest[]> {
  const { from, to } = aiRunRange(userId);
  return runningFromRows(userId, await all<RunRow>(db, LIVE_RUNS_SQL, from, to, now), now, except);
}

/*
 * The claim, one statement: inserts the run row, or takes over an expired row of the same bucket, unless a live row
 * exists for this account and tool (?4..?5, which holds the same bucket too) or for this reference under one of the
 * tools it shares references with (?7 and on, one per other tool; for a bulk start, which shares its references with no
 * tool, its own bucket in each, which ?4..?5 already covers). The INSERT … SELECT … WHERE … ON CONFLICT shape is the one
 * CLAIM_PDF_LEDGER_SQL (src/lib/quota.ts) uses on D1.
 *   ?1 bucket, ?2 token, ?3 expiry, ?4 the tool's range from, ?5 to, ?6 now, ?7… the same reference's buckets of the other tools
 */
const SAME_REF = Array.from({ length: OTHER_TOOLS }, (_, index) => `?${7 + index}`).join(', ');
const CLAIM_RUN_SQL = `INSERT INTO tool_usage (bucket, count, expires_at)
  SELECT ?1, ?2, ?3
   WHERE NOT EXISTS (SELECT 1 FROM tool_usage WHERE bucket > ?4 AND bucket < ?5 AND expires_at > ?6)
     AND NOT EXISTS (SELECT 1 FROM tool_usage WHERE bucket IN (${SAME_REF}) AND expires_at > ?6)
  ON CONFLICT (bucket) DO UPDATE SET count = excluded.count, expires_at = excluded.expires_at
   WHERE tool_usage.expires_at <= ?6`;
/**
 * In the claim's batch: this request's own row when the claim went in, else the live row that refused it (this tool's
 * first). ?1 the tool's range from, ?2 to, ?3 now, ?4… the same reference's buckets of the other tools.
 */
const OTHER_REFS = Array.from({ length: OTHER_TOOLS }, (_, index) => `?${4 + index}`).join(', ');
const RUNNING_NOW_SQL = `SELECT bucket, expires_at FROM tool_usage
  WHERE ((bucket > ?1 AND bucket < ?2) OR bucket IN (${OTHER_REFS})) AND expires_at > ?3
  ORDER BY bucket IN (${OTHER_REFS}), expires_at DESC LIMIT 1`;
const RELEASE_RUN_SQL = 'DELETE FROM tool_usage WHERE bucket = ?1 AND count = ?2';

export type RunClaim = { held: true; bucket: string; token: number } | { held: false; running: RunningRequest };

/**
 * Takes the run row of a tool-page request of `tool` with reference `ref`, started at `now`: `held` with the token
 * that releases it, or the running request that refused it. One D1 batch, so the claim and the answer read one state.
 */
export async function claimRun(db: D1Database, userId: string, tool: RunName, ref: string, now: number): Promise<RunClaim> {
  const bucket = runBucket(userId, tool, ref);
  const token = (crypto.getRandomValues(new Uint32Array(1))[0]! & 0x7fffffff) + 1;
  const { from, to } = aiRunRange(userId, tool);
  const sameRef = tool === BULK_RUN ? Array.from({ length: OTHER_TOOLS }, () => bucket) : sharesRefs(tool).map((other) => runBucket(userId, other, ref));
  const [claimed, current] = await db.batch<RunRow>([
    db.prepare(CLAIM_RUN_SQL).bind(bucket, token, now + AI.modelCreditHoldMs, from, to, now, ...sameRef),
    db.prepare(RUNNING_NOW_SQL).bind(from, to, now, ...sameRef),
  ]);
  if ((claimed?.meta.changes ?? 0) === 1) return { held: true, bucket, token };
  const row = current?.results?.[0];
  const running = row ? runningOf(userId, row, now, tool === BULK_RUN ? BULK_ONLY : RUN_TOOLS) : null;
  // Within one transaction a refused claim always reads the live row that refused it.
  if (!running) throw new Error(`the run row ${bucket} was refused, but no live run row was read`);
  return { held: false, running };
}

/** Releases a run row this request holds. Never throws: a row that stays stops counting at its expiry. */
export async function releaseRun(db: D1Database, claim: { bucket: string; token: number }): Promise<void> {
  await db
    .prepare(RELEASE_RUN_SQL)
    .bind(claim.bucket, claim.token)
    .run()
    .catch((error: unknown) => console.error('A tool page\'s run row was not released; it stops counting when it expires:', error));
}

/**
 * The 409's message, by the running request's tool (approved by the owner on 2026-12-05: cover and QR, choice 5.2 (b);
 * bulk, server message S1 of docs/proposals/2026-12-next-change-plan.md, item 11, with its minutes from the run row's
 * length, AI.modelCreditHoldMs).
 */
const IN_PROGRESS_MESSAGES: Record<RunName, string> = {
  cover: 'Your earlier cover request may still be in progress. Nothing was charged for this one. If the cover is made, it is listed under Recent AI images in your dashboard.',
  qr: 'Your earlier QR code request may still be in progress. Nothing was charged for this one. If the QR code is made, it is listed under Recent AI images in your dashboard.',
  // The game sizes (round 1 of 2026-12-10): the cover's sentence with the size's own noun. Not approved yet.
  icon: 'Your earlier icon request may still be in progress. Nothing was charged for this one. If the icon is made, it is listed under Recent AI images in your dashboard.',
  thumbnail: 'Your earlier thumbnail request may still be in progress. Nothing was charged for this one. If the thumbnail is made, it is listed under Recent AI images in your dashboard.',
  // The clothing maker's types (round 2 of 2026-12-10): the cover's sentence with the type's noun (AI_CLOTHING). Not approved yet.
  shirt: 'Your earlier shirt template request may still be in progress. Nothing was charged for this one. If the shirt template is made, it is listed under Recent AI images in your dashboard.',
  pants: 'Your earlier pants template request may still be in progress. Nothing was charged for this one. If the pants template is made, it is listed under Recent AI images in your dashboard.',
  bulk: `Your earlier request to start a batch still counts as running, for at most ${AI.modelCreditHoldMs / 60_000} minutes after it arrived. Nothing was created or charged for this one. See Batches in the AI images tab of your dashboard.`,
};

/**
 * 409 conflict (details.reason request_in_progress): a tool-page request of this account and tool, or with this
 * reference, is running (or its row was left behind, for at most AI.modelCreditHoldMs after it started); or, for the
 * bulk page, another bulk start of the account. Nothing was made, created, checked or charged for this request. Not
 * 503 ai_busy: a page reads that as "nothing happened, try again".
 */
export function requestInProgressError(running: RunningRequest): ApiError {
  const retryAfter = AI.busyRetryAfterSeconds;
  return new ApiError('conflict', IN_PROGRESS_MESSAGES[running.tool], {
    headers: { 'retry-after': String(retryAfter) },
    details: { reason: 'request_in_progress', ...running, retry_after_seconds: retryAfter },
  });
}
