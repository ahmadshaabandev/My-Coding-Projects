/**
 * Office files to PDF: one Word, Excel or PowerPoint file in, its PDF out, converted by LibreOffice in Gotenberg on a
 * Cloudflare Container (src/office/container.ts). The owner's scope of round 3 (2026-12-10), as OFFICE in src/config.ts
 * states it: 1 credit per file from any plan's monthly images (the Free plan's included) or a top-up, 25 MB per file,
 * 100 pages per PDF, the PDF answered directly and nothing stored.
 *
 * Order of one conversion (convertOfficeFile):
 *   1. the request's checks (type, size), no D1 and no container
 *   2. the account's run row (claimOfficeRun): one running conversion per account, else 409 conflict
 *   3. a credit pre-check (getUsage): 402 before any container time when the account has no credit left
 *   4. the upload, streamed to the container as Gotenberg's multipart form, never read whole into the Worker
 *      (its first bytes are checked to be a ZIP file, which .docx, .xlsx and .pptx are)
 *   5. the PDF read back (at most OFFICE.maxPdfBytes) and its pages counted (src/pdf/count.ts); over OFFICE.maxPages,
 *      or unreadable, refused: nothing charged
 *   6. the charge, ONCE, after the success (chargeRender with a new random ledger key, format 'pdf', r2_key ''):
 *      taken from the monthly allowance, else from a top-up, in one D1 batch with the ledger label. A charge that
 *      finds nothing left (another request took the last credit meanwhile) answers 402 and the PDF is dropped
 *   7. the run row released in a finally (its holder's token), whatever happened
 *
 * Nothing is stored: no R2 object and no D1 row holds the file, its name or its text. The ledger row of step 6 says
 * only that one file was charged (its type in `template`, the PDF's size in bytes, the time) and is deleted
 * OFFICE.ledgerTtlMs after the charge by the daily cleanup (src/lib/cleanup.ts skips its empty r2_key). Gotenberg
 * writes the upload to a working directory of the request and removes it when the request ends.
 */
import { OFFICE, type OfficeType } from '../config';
import { toHex } from '../lib/crypto';
import { ApiError } from '../lib/errors';
import { iso, type Background } from '../lib/http';
import { quotaExceededError, sendQuotaEmail } from '../lib/images';
import { chargeRender, getUsage } from '../lib/quota';
import { countPdfPages } from '../pdf/count';
import { sanitizeFilename } from '../pdf/page';
import type { Env, UsageSummary, UserRow } from '../types';

export const OFFICE_TYPES = Object.keys(OFFICE.types) as OfficeType[];

export function isOfficeType(value: unknown): value is OfficeType {
  return typeof value === 'string' && (OFFICE_TYPES as string[]).includes(value);
}

const megabytes = (bytes: number): string => `${Math.round(bytes / (1024 * 1024))} MB`;

/** "Word (.docx), Excel (.xlsx) or PowerPoint (.pptx)", from OFFICE.types. */
export function officeTypesText(): string {
  const names = OFFICE_TYPES.map((type) => `${OFFICE.types[type].label} (.${type})`);
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}` : (names[0] ?? '');
}

/* ------------------------------------------------------------------ */
/* The account's running conversion                                    */
/* ------------------------------------------------------------------ */

/**
 * The run row: tool_usage bucket `office-run:{account}`, whose count is its holder's random token and whose expiry is
 * the start plus OFFICE.runHoldMs. It sorts outside every range the quota code sums (the AI holds and runs, the
 * charge records, the PDF and open-field ranges), so it never counts as a hold. One statement takes it, or takes over
 * an expired one; a live row of another request refuses it.
 */
export function officeRunBucket(userId: string): string {
  return `office-run:${userId}`;
}

const CLAIM_RUN_SQL = `INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, ?2, ?3)
  ON CONFLICT (bucket) DO UPDATE SET count = excluded.count, expires_at = excluded.expires_at
   WHERE tool_usage.expires_at <= ?4`;
const RUN_ROW_SQL = 'SELECT count, expires_at FROM tool_usage WHERE bucket = ?1';
const RELEASE_RUN_SQL = 'DELETE FROM tool_usage WHERE bucket = ?1 AND count = ?2';

export type OfficeRunClaim = { held: true; bucket: string; token: number } | { held: false; startedAt: number; endsAt: number };

export async function claimOfficeRun(db: D1Database, userId: string, now: number): Promise<OfficeRunClaim> {
  const bucket = officeRunBucket(userId);
  const token = (crypto.getRandomValues(new Uint32Array(1))[0]! & 0x7fffffff) + 1;
  const [claimed, row] = await db.batch<{ count: number; expires_at: number }>([
    db.prepare(CLAIM_RUN_SQL).bind(bucket, token, now + OFFICE.runHoldMs, now),
    db.prepare(RUN_ROW_SQL).bind(bucket),
  ]);
  if ((claimed?.meta.changes ?? 0) === 1) return { held: true, bucket, token };
  const live = row?.results?.[0];
  const endsAt = live?.expires_at ?? now + OFFICE.runHoldMs;
  return { held: false, startedAt: endsAt - OFFICE.runHoldMs, endsAt };
}

/** Releases the run row this request holds. Never throws: a row that stays stops counting at its expiry. */
export async function releaseOfficeRun(db: D1Database, claim: { bucket: string; token: number }): Promise<void> {
  await db
    .prepare(RELEASE_RUN_SQL)
    .bind(claim.bucket, claim.token)
    .run()
    .then(
      () => undefined,
      (error: unknown) => console.error('An office conversion\'s run row was not released; it stops counting when it expires:', error),
    );
}

function runningError(running: { startedAt: number; endsAt: number }, now: number): ApiError {
  return new ApiError('conflict', 'Another file of your account is being converted. Try again when it is finished. Nothing was charged.', {
    headers: { 'retry-after': String(OFFICE.busyRetryAfterSeconds) },
    details: {
      reason: 'conversion_in_progress',
      started_at: iso(running.startedAt),
      ends_at: iso(running.endsAt),
      running_ms: Math.max(0, now - running.startedAt),
      retry_after_seconds: OFFICE.busyRetryAfterSeconds,
    },
  });
}

/* ------------------------------------------------------------------ */
/* The upload, streamed as Gotenberg's multipart form                  */
/* ------------------------------------------------------------------ */

/** The upload's first bytes: a .docx, .xlsx or .pptx file is a ZIP file, whose local file header starts "PK\x03\x04". */
const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04] as const;

class UploadTooLarge extends Error {}
class NotAnOfficeFile extends Error {}

const encoder = new TextEncoder();

/**
 * Gotenberg's form for one file (field "files"), as a stream that reads the upload chunk by chunk: the Worker holds
 * one chunk at a time, never the whole file. The file's name in the form is "document.{type}" (Gotenberg chooses the
 * converter by the extension), never the customer's. More than `maxBytes` bytes errors the stream (UploadTooLarge),
 * and so does a first chunk that does not start like a ZIP file (NotAnOfficeFile), before anything reaches LibreOffice.
 */
export function officeFormStream(
  upload: ReadableStream<Uint8Array>,
  type: OfficeType,
  maxBytes: number,
): { body: ReadableStream<Uint8Array>; contentType: string; problem: () => 'too_large' | 'not_office' | null } {
  const boundary = `----ltc${toHex(crypto.getRandomValues(new Uint8Array(12)))}`;
  const head = encoder.encode(
    `--${boundary}\r\nContent-Disposition: form-data; name="files"; filename="document.${type}"\r\nContent-Type: ${OFFICE.types[type].mime}\r\n\r\n`,
  );
  const tail = encoder.encode(`\r\n--${boundary}--\r\n`);
  const reader = upload.getReader();
  let total = 0;
  let checked = new Uint8Array(0);
  let problem: 'too_large' | 'not_office' | null = null;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(head);
    },
    async pull(controller) {
      const { done, value } = await reader.read();
      if (done) {
        if (total === 0 || checked.length < ZIP_MAGIC.length) {
          problem = 'not_office';
          controller.error(new NotAnOfficeFile());
          return;
        }
        controller.enqueue(tail);
        controller.close();
        return;
      }
      total += value.byteLength;
      if (total > maxBytes) {
        problem = 'too_large';
        controller.error(new UploadTooLarge());
        await reader.cancel().catch(() => undefined);
        return;
      }
      if (checked.length < ZIP_MAGIC.length) {
        const joined = new Uint8Array(checked.length + Math.min(value.byteLength, ZIP_MAGIC.length));
        joined.set(checked);
        joined.set(value.subarray(0, ZIP_MAGIC.length - checked.length), checked.length);
        checked = joined;
        if (!ZIP_MAGIC.slice(0, checked.length).every((byte, index) => checked[index] === byte)) {
          problem = 'not_office';
          controller.error(new NotAnOfficeFile());
          await reader.cancel().catch(() => undefined);
          return;
        }
      }
      controller.enqueue(value);
    },
    async cancel(reason) {
      await reader.cancel(reason).catch(() => undefined);
    },
  });
  // Whether the stream was stopped by the upload itself: the container call then fails or answers early, and the
  // workerd error it surfaces need not be ours, so the caller asks this first.
  return { body, contentType: `multipart/form-data; boundary=${boundary}`, problem: () => problem };
}

/* ------------------------------------------------------------------ */
/* The conversion                                                      */
/* ------------------------------------------------------------------ */

export interface OfficeRequest {
  type: OfficeType;
  /** The upload as its bytes arrive. */
  body: ReadableStream<Uint8Array>;
  /** The declared size (Content-Length), checked against OFFICE.maxInputBytes before anything else. */
  bytes: number;
  /** The customer's file name, for the PDF's name only (never sent to the container, never stored). */
  filename: string | null;
}

export interface OfficeResult {
  pdf: Uint8Array;
  pages: number;
  filename: string;
  usage: UsageSummary;
  chargedTo: 'plan' | 'topup';
}

function unreadable(type: OfficeType): ApiError {
  return new ApiError(
    'upload_refused',
    `This file could not be converted. It may be damaged, protected by a password, or not a real ${OFFICE.types[type].label} (.${type}) file. Nothing was charged.`,
    { details: { reason: 'unreadable' } },
  );
}

function conversionFailed(): ApiError {
  return new ApiError('render_failed', 'The conversion failed. Nothing was charged; try again in a minute.', { details: { reason: 'conversion_failed' } });
}

function tooLarge(): ApiError {
  return new ApiError('payload_too_large', `The file is larger than ${megabytes(OFFICE.maxInputBytes)}. Files up to ${megabytes(OFFICE.maxInputBytes)} can be converted.`, {
    details: { reason: 'file_too_large', max_bytes: OFFICE.maxInputBytes },
  });
}

/** The 400/413 checks of a request, before the run row, D1 or the container. */
export function checkOfficeRequest(input: { type: unknown; bytes: number | null; hasBody: boolean }): asserts input is { type: OfficeType; bytes: number; hasBody: true } {
  if (!isOfficeType(input.type)) {
    throw new ApiError('invalid_request', `Choose a ${officeTypesText()} file.`, { details: { reason: 'unsupported_type', types: OFFICE_TYPES } });
  }
  if (input.bytes === null) throw new ApiError('invalid_request', 'Send the file as the request body, with its size (Content-Length).', { details: { reason: 'length_required' } });
  if (input.bytes > OFFICE.maxInputBytes) throw tooLarge();
  if (input.bytes === 0 || !input.hasBody) throw new ApiError('invalid_request', 'The file is empty.', { details: { reason: 'empty_file' } });
}

/** The PDF's name: the customer's file name without its extension, sanitised like every PDF name, ".pdf" added. */
export function officePdfName(filename: string | null, type: OfficeType): string {
  const base = (filename ?? '').replace(new RegExp(`\\.${type}\\s*$`, 'i'), '');
  return sanitizeFilename(base, 'document.pdf');
}

/** The container instance of one conversion: spread at random over OFFICE.instances. */
function officeStub(namespace: DurableObjectNamespace): DurableObjectStub {
  const index = crypto.getRandomValues(new Uint32Array(1))[0]! % OFFICE.instances;
  return namespace.getByName(`office-${index}`);
}

/** Reads at most `max` bytes of a response body; null when it is longer. */
async function readAtMost(response: Response, max: number): Promise<Uint8Array | null> {
  const declared = Number(response.headers.get('content-length') ?? '');
  if (Number.isFinite(declared) && declared > max) {
    await response.body?.cancel().catch(() => undefined);
    return null;
  }
  if (!response.body) return new Uint8Array(0);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/**
 * Converts one file and charges it once (see the header for the order). Throws ApiError for every refusal; on any
 * refusal nothing is charged. The caller has checked the request (checkOfficeRequest) and the feature switch.
 */
export async function convertOfficeFile(env: Env, background: Background, user: UserRow, request: OfficeRequest, now: number = Date.now()): Promise<OfficeResult> {
  if (!env.OFFICE) throw new ApiError('not_configured', 'Office files to PDF are not set up on this server yet.');
  const run = await claimOfficeRun(env.DB, user.id, now);
  if (!run.held) throw runningError(run, now);
  try {
    const before = await getUsage(env.DB, user, now);
    if (before.total_remaining < OFFICE.creditsPerFile) throw quotaExceededError(env, before);

    const form = officeFormStream(request.body, request.type, OFFICE.maxInputBytes);
    let response: Response;
    try {
      response = await officeStub(env.OFFICE).fetch('https://office.internal/convert', {
        method: 'POST',
        headers: { 'content-type': form.contentType },
        body: form.body,
        signal: AbortSignal.timeout(OFFICE.convertTimeoutMs),
      });
    } catch (error) {
      if (form.problem() === 'too_large' || error instanceof UploadTooLarge) throw tooLarge();
      if (form.problem() === 'not_office' || error instanceof NotAnOfficeFile) throw unreadable(request.type);
      if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
        throw new ApiError('render_timeout', 'The conversion took too long and was stopped. Nothing was charged.', { details: { reason: 'conversion_timeout' } });
      }
      console.error('office conversion: the container call failed:', error);
      throw conversionFailed();
    }
    if (!response.ok || form.problem() !== null) {
      await response.body?.cancel().catch(() => undefined);
      if (form.problem() === 'too_large') throw tooLarge();
      if (form.problem() === 'not_office') throw unreadable(request.type);
      // Gotenberg: 400 for a file LibreOffice cannot read; 503 for its own timeout; anything else is ours.
      if (response.status === 400 || response.status === 422) throw unreadable(request.type);
      if (response.status === 503 || response.status === 504) {
        throw new ApiError('render_timeout', 'The conversion took too long and was stopped. Nothing was charged.', { details: { reason: 'conversion_timeout' } });
      }
      console.error(`office conversion: the container answered ${response.status}`);
      throw conversionFailed();
    }
    const pdf = await readAtMost(response, OFFICE.maxPdfBytes);
    if (pdf === null) {
      throw new ApiError('upload_refused', `The PDF of this file would be larger than ${megabytes(OFFICE.maxPdfBytes)}. Nothing was charged.`, {
        details: { reason: 'pdf_too_large', max_bytes: OFFICE.maxPdfBytes },
      });
    }
    const pages = countPdfPages(pdf);
    if (pages === null) {
      console.error(`office conversion: the container answered ${pdf.byteLength} bytes that are not a readable PDF`);
      throw conversionFailed();
    }
    if (pages > OFFICE.maxPages) {
      throw new ApiError('upload_refused', `The PDF would have ${pages} pages; at most ${OFFICE.maxPages} pages can be converted. Nothing was charged.`, {
        details: { reason: 'too_many_pages', pages, max_pages: OFFICE.maxPages },
      });
    }

    // The one charge: a new random ledger key, so this conversion is charged once and no other request can share it.
    const chargedAt = Date.now();
    const charge = await chargeRender(
      env.DB,
      user,
      {
        cacheKey: `office-${toHex(crypto.getRandomValues(new Uint8Array(16)))}`,
        siteId: null,
        source: 'api',
        template: `office-${request.type}`,
        width: 0,
        height: 0,
        format: 'pdf',
        bytes: pdf.byteLength,
        r2Key: '',
        ttlMs: OFFICE.ledgerTtlMs,
      },
      chargedAt,
    );
    if (charge.status === 'quota_exceeded') throw quotaExceededError(env, charge.usage);
    if (charge.status !== 'charged') throw new Error('office conversion: a new ledger key was refused as a duplicate');
    const percent = charge.crossed100 ? 100 : charge.crossed90 ? 90 : null;
    if (percent !== null) background(sendQuotaEmail(env, user, percent, charge.usage));
    return { pdf, pages, filename: officePdfName(request.filename, request.type), usage: charge.usage, chargedTo: charge.chargedTo };
  } finally {
    await releaseOfficeRun(env.DB, run);
  }
}
