/**
 * Bulk covers (AI-SPEC.md section 5, Tool 2): one job turns a list of titles into covers made from
 * one brand preset. The list is an RSS or Atom feed (src/ai/feed.ts, first AI.maxFeedItems items),
 * a CSV of title[,description,url] (header optional) or a JSON list, at most AI.maxBulkItems.
 *
 *   create    the job (ai_batches, with a copy of the preset) and its items (ai_batch_items), all
 *             or nothing, refused at AI.maxActiveBatchesPerAccount unfinished jobs; then one message
 *             per item on the bulk-documents queue (BATCH_QUEUE, kind 'ai-cover')
 *   consume   src/batch/consumer.ts hands each 'ai-cover' message to handleAiBatchMessage: the item
 *             is claimed in D1 (at-least-once delivery: a finished item is never made again, one
 *             being made is left to its holder), its cover made by makePresetCover (src/ai/service.ts)
 *             and charged 1 credit when it is stored
 *   pause     an item that finds no credit (402 quota_exceeded / ai_credits_required) goes back to
 *             queued uncharged and the job becomes 'paused_no_credits'; messages of a paused job are
 *             acked without work. resumeAiBatch queues every unfinished item again. An item whose
 *             credits are only held by the account's other AI images (503 ai_busy, reason
 *             credits_held: they may still fail and give them back) does not pause the job and never
 *             fails: it waits (sendAgainLater below), and only an item still waiting after
 *             HELD_CREDITS_WAIT_MS pauses the job (paused_reason credits_held), resumable; the same
 *             for an item whose cover another attempt is still making (cover_in_progress)
 *   retry     only our side or the model failing (ai_unavailable, ai_timeout, internal errors) is
 *             retried, by the queue settings of bulk documents (BATCH: maxRowAttempts, the growing
 *             delay, never on a message's last delivery); the daily budget or the account's daily cap
 *             (ai_busy, rate_limited) waits for its Retry-After without using up an attempt, and so do
 *             an item whose credits are held (above) and an item whose cover another delivery is
 *             still making (ai_busy, reason cover_in_progress: makePresetCover never makes one cover
 *             id twice at once). On a message's last delivery such an item (credits held, or its cover
 *             in progress) is sent again as a new message instead (its delivery count starts again).
 *             A refused or unclean image fails the item at once. A failed item is never charged:
 *             an item about to fail whose cover is paid all the same (a take batch that committed and
 *             lost its answer, on the item's last attempt or the message's last delivery) is done
 *             with that charge instead (itemFailed)
 *   finish    done | partial | failed once no item is queued or running; the owner gets one email
 *   download  the finished covers as one ZIP (src/lib/zip.ts), read from R2 one at a time
 *
 * A cover's id is derived from the job and the item (batchCoverId), so an attempt that runs again
 * after a crash finds the cover the first one stored and charged, instead of charging another. One
 * that an earlier delivery stored but did not charge (its take batch failed, or its Worker stopped)
 * is charged by the next delivery, which takes over that delivery's 'pending' ledger claim at once:
 * while a delivery holds the item's claim no other attempt at the cover id is live
 * (PresetCoverJob.takeOverPendingBefore in src/ai/service.ts).
 * No text of an item reaches the model: the prompt is made from the preset's enums and colours.
 */
import { AI, AI_COVER_SIZES, BATCH, DAY_MS } from '../config';
import { all, first, getUserById, run } from '../db/client';
import { isLastDelivery, retryDecision } from '../batch/consumer';
import type { BatchQueueSettings } from '../batch/types';
import { hmacSha256Hex, randomId } from '../lib/crypto';
import { aiBatchFinishedEmail, sendEmail } from '../lib/email';
import { ApiError, isApiError, type ErrorCode } from '../lib/errors';
import { featureEnabled } from '../lib/features';
import { assertKnownFields, iso, isoOrNull, isJsonObject, type Background, type JsonObject } from '../lib/http';
import { dedupeZipNames, zipArchiveSize, zipStream, type ZipEntry } from '../lib/zip';
import type { AiBatchQueueMessage, Env, UserRow } from '../types';
import { fetchFeed } from './feed';
import { coverSettings, getPreset, presetNotFound, type PresetRow } from './presets';
import { assertCanPay, makePresetCover, paidPresetCover, textField, type CoverSettings } from './service';
import { aiAssetUrl, servedSql } from './storage';

export const AI_BATCH_STATUSES = ['queued', 'running', 'paused_no_credits', 'done', 'partial', 'failed', 'cancelled'] as const;
export type AiBatchStatus = (typeof AI_BATCH_STATUSES)[number];
export type AiItemStatus = 'queued' | 'running' | 'done' | 'failed' | 'cancelled';
export type AiBatchSource = 'rss' | 'csv' | 'items';

const BATCH_ID = /^aib_[0-9a-z]{1,64}$/;
const SOURCE_KEYS: Record<string, AiBatchSource> = { rss_url: 'rss', csv: 'csv', items: 'items' };
/** JSON sent per item insert statement, well under D1's limit on one bound value (as src/batch/store.ts). */
const INSERT_CHUNK_BYTES = 512 * 1024;
const encoder = new TextEncoder();

export function isAiBatchId(value: unknown): value is string {
  return typeof value === 'string' && BATCH_ID.test(value);
}

/* ------------------------------------------------------------------ */
/* Rows                                                                */
/* ------------------------------------------------------------------ */

export interface AiBatchRow {
  id: string;
  user_id: string;
  preset_id: string | null;
  preset: string;
  source: AiBatchSource;
  source_url: string | null;
  status: AiBatchStatus;
  paused_reason: string | null;
  total: number;
  done: number;
  failed: number;
  credits_used: number;
  created_at: number;
  started_at: number | null;
  finished_at: number | null;
  notified_at: number | null;
}

export interface AiBatchItemRow {
  batch_id: string;
  idx: number;
  status: AiItemStatus;
  title: string;
  description: string | null;
  url: string | null;
  attempts: number;
  claimed_at: number | null;
  asset_id: string | null;
  credits_used: number | null;
  error_code: string | null;
  error_message: string | null;
  updated_at: number | null;
}

/** The preset as the job keeps it (a copy: changing or deleting the preset later does not change the job). */
export interface BatchPreset {
  preset_id: string;
  name: string;
  style: string;
  palette: string[];
  motif: string;
  layout: string;
  size: string;
  logo_id: string | null;
  /** Drawn on every cover; the feed's own title for a feed unless the request names one. */
  site_name: string | null;
}

export function batchPreset(batch: Pick<AiBatchRow, 'preset'>): BatchPreset {
  return JSON.parse(batch.preset) as BatchPreset;
}

function settingsOf(preset: BatchPreset): CoverSettings {
  return coverSettings({ style: preset.style, palette: JSON.stringify(preset.palette), motif: preset.motif, layout: preset.layout, size: preset.size, logo_id: preset.logo_id });
}

/* ------------------------------------------------------------------ */
/* The list of covers                                                  */
/* ------------------------------------------------------------------ */

export interface BatchItemInput {
  title: string;
  description: string | null;
  url: string | null;
}

function invalid(message: string, details: Record<string, unknown>): ApiError {
  return new ApiError('invalid_request', message, { details });
}

function tooMany(count: number, field: string): ApiError {
  return invalid(`A bulk job may hold at most ${AI.maxBulkItems} covers; this one has ${count}.`, { field, max_items: AI.maxBulkItems });
}

/** One item's fields; `label` names it in messages ("Item 3", "Row 4"). */
function validateItem(raw: { title?: unknown; description?: unknown; url?: unknown }, index: number, label: string, field: string): BatchItemInput {
  const text = (value: unknown, name: string, max: number): string | null => {
    try {
      return textField(value, name, max);
    } catch (error) {
      if (isApiError(error)) throw invalid(`${label}: ${error.message}`, { field, item: index, item_field: name });
      throw error;
    }
  };
  const title = text(raw.title, 'title', AI.maxChars.title);
  if (!title) throw invalid(`${label}: "title" is required: the text drawn on the cover.`, { field, item: index, item_field: 'title' });
  const description = text(raw.description, 'description', AI.maxChars.description);
  let url: string | null = null;
  if (raw.url !== undefined && raw.url !== null && !(typeof raw.url === 'string' && raw.url.trim() === '')) {
    const bad = (): ApiError => invalid(`${label}: "url" must be an http(s) address of at most ${AI.maxItemUrlChars} characters.`, { field, item: index, item_field: 'url' });
    if (typeof raw.url !== 'string' || raw.url.trim().length > AI.maxItemUrlChars) throw bad();
    try {
      const parsed = new URL(raw.url.trim());
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('not http');
      url = parsed.href;
    } catch {
      throw bad();
    }
  }
  return { title, description, url };
}

/**
 * RFC 4180 CSV: comma-separated, fields in double quotes may hold commas, line breaks and doubled
 * quotes; CRLF or LF line ends; a leading byte order mark is ignored. Blank lines are skipped.
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let fieldStarted = false;
  const input = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const endRow = (): void => {
    row.push(field);
    if (row.some((cell) => cell.trim() !== '')) rows.push(row);
    row = [];
    field = '';
    fieldStarted = false;
  };
  for (let i = 0; i < input.length; i++) {
    const c = input[i]!;
    if (quoted) {
      if (c === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
      continue;
    }
    if (c === '"' && !fieldStarted) {
      quoted = true;
      fieldStarted = true;
    } else if (c === ',') {
      row.push(field);
      field = '';
      fieldStarted = false;
    } else if (c === '\r' || c === '\n') {
      if (c === '\r' && input[i + 1] === '\n') i++;
      endRow();
    } else {
      field += c;
      fieldStarted = true;
    }
  }
  if (quoted) throw invalid('The CSV has a quoted field that is never closed (a " without its closing ").', { field: 'source.csv' });
  if (field !== '' || row.length > 0) endRow();
  return rows;
}

const CSV_COLUMNS: Record<string, keyof BatchItemInput> = { title: 'title', description: 'description', url: 'url', link: 'url' };

/** The items of a CSV of title[,description,url]; a first row with a cell "title" is the header (any column order). */
export function csvItems(text: unknown): BatchItemInput[] {
  const field = 'source.csv';
  if (typeof text !== 'string') throw invalid('"source.csv" must be the CSV text: title[,description,url] per line.', { field });
  const rows = parseCsv(text);
  const first = rows[0]?.map((cell) => cell.trim().toLowerCase()) ?? [];
  // A header names the title column; its other cells must be column names too (checked below) or empty.
  const header = first.includes('title');
  let columns: (keyof BatchItemInput | null)[] = ['title', 'description', 'url'];
  if (header) {
    columns = first.map((name) => {
      if (name === '') return null;
      const column = CSV_COLUMNS[name];
      if (!column) throw invalid(`The CSV header has a column "${name}". The columns are title, description and url.`, { field });
      return column;
    });
    if (new Set(columns.filter(Boolean)).size !== columns.filter(Boolean).length) throw invalid('The CSV header names a column twice.', { field });
  }
  const data = header ? rows.slice(1) : rows;
  if (data.length === 0) throw invalid('The CSV has no rows with a title.', { field });
  if (data.length > AI.maxBulkItems) throw tooMany(data.length, field);
  return data.map((cells, index) => {
    const rowNumber = index + 1 + (header ? 1 : 0);
    let width = cells.length;
    while (width > 0 && cells[width - 1]!.trim() === '') width--;
    if (width > columns.length) {
      throw invalid(`Row ${rowNumber} has ${width} columns. ${header ? 'The header has' : 'A row has at most'} ${columns.length}: ${header ? columns.filter(Boolean).join(', ') : 'title, description, url'}.`, { field, item: index });
    }
    const raw: Record<string, string> = {};
    columns.forEach((column, at) => {
      if (column && cells[at] !== undefined) raw[column] = cells[at]!;
    });
    return validateItem(raw, index, `Row ${rowNumber}`, field);
  });
}

/** The items of a JSON list of { title, description?, url? }. */
export function jsonItems(value: unknown): BatchItemInput[] {
  const field = 'source.items';
  if (!Array.isArray(value) || value.length === 0) throw invalid('"source.items" must be a list of { "title", "description", "url" } objects.', { field });
  if (value.length > AI.maxBulkItems) throw tooMany(value.length, field);
  return value.map((item: unknown, index) => {
    if (!isJsonObject(item)) throw invalid(`Item ${index + 1} must be an object with "title" and, if wanted, "description" and "url".`, { field, item: index });
    const unknown = Object.keys(item).find((key) => !['title', 'description', 'url'].includes(key));
    if (unknown !== undefined) throw invalid(`Item ${index + 1} has an unknown field "${unknown}". The fields are title, description and url.`, { field, item: index });
    return validateItem(item, index, `Item ${index + 1}`, field);
  });
}

type SourceInput = { kind: 'rss'; url: unknown } | { kind: 'csv' | 'items'; items: BatchItemInput[] };

function parseSource(value: unknown): SourceInput {
  const keys = isJsonObject(value) ? Object.keys(value) : [];
  const kind = keys.length === 1 ? SOURCE_KEYS[keys[0]!] : undefined;
  if (!isJsonObject(value) || !kind) {
    throw invalid('"source" must be one of { "rss_url": "https://..." }, { "csv": "title,description,url ..." } or { "items": [ { "title": ... } ] }.', { field: 'source' });
  }
  if (kind === 'rss') return { kind, url: value.rss_url };
  return { kind, items: kind === 'csv' ? csvItems(value.csv) : jsonItems(value.items) };
}

/* ------------------------------------------------------------------ */
/* Create and queue                                                    */
/* ------------------------------------------------------------------ */

const BATCH_FIELDS = ['preset_id', 'source', 'site_name'] as const;

function queueOf(env: Env): Queue<AiBatchQueueMessage> {
  if (!env.BATCH_QUEUE) throw new ApiError('not_configured', 'Bulk covers are not available on this deployment: it has no queue.');
  return env.BATCH_QUEUE as Queue<AiBatchQueueMessage>;
}

function activeCapError(): ApiError {
  const max = AI.maxActiveBatchesPerAccount;
  return new ApiError('conflict', `You already have ${max} bulk cover jobs that are not finished, the most at once. Wait until one finishes, or cancel one, then send this one again.`, {
    details: { max_active_batches: max },
  });
}

const INSERT_BATCH_SQL = `INSERT INTO ai_batches (id, user_id, preset_id, preset, source, source_url, status, total, created_at)
  SELECT ?1, ?2, ?3, ?4, ?5, ?6, 'queued', ?7, ?8
  WHERE (SELECT COUNT(*) FROM ai_batches WHERE user_id = ?2 AND finished_at IS NULL) < ?9`;
const INSERT_ITEMS_SQL = `INSERT INTO ai_batch_items (batch_id, idx, status, title, description, url, updated_at)
  SELECT ?1, json_extract(value, '$.i'), 'queued', json_extract(value, '$.t'), json_extract(value, '$.d'), json_extract(value, '$.u'), ?3
  FROM json_each(?2) WHERE EXISTS (SELECT 1 FROM ai_batches WHERE id = ?1)`;

function itemInserts(db: D1Database, batchId: string, items: readonly BatchItemInput[], now: number): D1PreparedStatement[] {
  const statements: D1PreparedStatement[] = [];
  let chunk: string[] = [];
  let bytes = 0;
  const flush = (): void => {
    if (chunk.length === 0) return;
    statements.push(db.prepare(INSERT_ITEMS_SQL).bind(batchId, `[${chunk.join(',')}]`, now));
    chunk = [];
    bytes = 0;
  };
  items.forEach((item, index) => {
    const json = JSON.stringify({ i: index, t: item.title, d: item.description, u: item.url });
    const size = encoder.encode(json).length + 1;
    if (bytes + size > INSERT_CHUNK_BYTES) flush();
    chunk.push(json);
    bytes += size;
  });
  flush();
  return statements;
}

const ENQUEUE_FAILED: ItemError = { code: 'internal_error', message: 'This cover could not be queued. Nothing was charged for it; send it again in a new job.' };

/** One message per item, sent 100 at a time; a send that fails fails the items it and the later chunks carried. */
async function enqueueItems(env: Env, batchId: string, indexes: readonly number[], now: number): Promise<void> {
  const queue = queueOf(env);
  for (let start = 0; start < indexes.length; start += BATCH.sendBatchChunk) {
    const chunk = indexes.slice(start, start + BATCH.sendBatchChunk);
    try {
      await queue.sendBatch(chunk.map((item) => ({ body: { kind: 'ai-cover', batchId, item } })));
    } catch (error) {
      console.error(`queueing AI batch ${batchId} failed after ${start} of ${indexes.length} items:`, error);
      const unsent = indexes.slice(start);
      await env.DB.batch([
        env.DB
          .prepare(
            `UPDATE ai_batch_items SET status = 'failed', error_code = ?2, error_message = ?3, updated_at = ?4
             WHERE batch_id = ?1 AND status = 'queued' AND idx IN (SELECT value FROM json_each(?5))`,
          )
          .bind(batchId, ENQUEUE_FAILED.code, ENQUEUE_FAILED.message, now, JSON.stringify(unsent)),
        ...bookkeeping(env.DB, batchId, now),
      ]);
      return;
    }
  }
}

/**
 * POST .../ai/batches: { preset_id, source: { rss_url } | { csv } | { items }, site_name? }.
 * Everything is checked before anything is stored: the preset, every item, that the account can
 * pay at least one cover (402 otherwise), then the feed is fetched. 409 conflict at the cap of
 * unfinished jobs. Answers the stored job.
 */
export async function createAiBatch(env: Env, user: UserRow, body: JsonObject, now: number): Promise<AiBatchRow> {
  assertKnownFields(body, BATCH_FIELDS);
  queueOf(env);
  if (body.preset_id === undefined) throw invalid('"preset_id" is required: the brand preset every cover is made from.', { field: 'preset_id' });
  const preset = await getPreset(env.DB, user.id, body.preset_id);
  if (!preset) throw presetNotFound();
  const siteName = body.site_name !== undefined ? textField(body.site_name, 'site_name', AI.maxChars.siteName) : undefined;
  const source = parseSource(body.source);
  await assertCanPay(env, user, now);
  const unfinished = await first<{ n: number }>(env.DB, 'SELECT COUNT(*) AS n FROM ai_batches WHERE user_id = ?1 AND finished_at IS NULL', user.id);
  if ((unfinished?.n ?? 0) >= AI.maxActiveBatchesPerAccount) throw activeCapError();

  let items: BatchItemInput[];
  let sourceUrl: string | null = null;
  let feedTitle: string | null = null;
  if (source.kind === 'rss') {
    const feed = await fetchFeed(env, source.url);
    items = feed.items;
    sourceUrl = feed.url;
    feedTitle = feed.title;
  } else {
    items = source.items;
  }
  const copy: BatchPreset = { ...presetCopy(preset), site_name: siteName === undefined ? feedTitle : siteName };

  const id = randomId('aib');
  const [inserted] = await env.DB.batch([
    env.DB.prepare(INSERT_BATCH_SQL).bind(id, user.id, preset.id, JSON.stringify(copy), source.kind, sourceUrl, items.length, now, AI.maxActiveBatchesPerAccount),
    ...itemInserts(env.DB, id, items, now),
  ]);
  if ((inserted?.meta.changes ?? 0) !== 1) throw activeCapError();
  await enqueueItems(env, id, items.map((_, index) => index), now);
  return (await getAiBatch(env.DB, user.id, id))!;
}

function presetCopy(row: PresetRow): Omit<BatchPreset, 'site_name'> {
  const settings = coverSettings(row);
  return { preset_id: row.id, name: row.name, style: settings.style, palette: settings.palette, motif: settings.motif, layout: settings.layout, size: settings.size, logo_id: settings.logoId };
}

/* ------------------------------------------------------------------ */
/* Read                                                                */
/* ------------------------------------------------------------------ */

export function getAiBatch(db: D1Database, userId: string, id: unknown): Promise<AiBatchRow | null> {
  if (!isAiBatchId(id)) return Promise.resolve(null);
  return first<AiBatchRow>(db, 'SELECT * FROM ai_batches WHERE id = ?1 AND user_id = ?2', id, userId);
}

export function listAiBatchItems(db: D1Database, batchId: string): Promise<AiBatchItemRow[]> {
  return all<AiBatchItemRow>(db, 'SELECT * FROM ai_batch_items WHERE batch_id = ?1 ORDER BY idx', batchId);
}

export type ItemCounts = Record<AiItemStatus, number>;

async function countsFor(db: D1Database, batchIds: readonly string[]): Promise<Map<string, ItemCounts>> {
  const counts = new Map<string, ItemCounts>();
  for (const id of batchIds) counts.set(id, { queued: 0, running: 0, done: 0, failed: 0, cancelled: 0 });
  if (batchIds.length === 0) return counts;
  const rows = await all<{ batch_id: string; status: AiItemStatus; n: number }>(
    db,
    'SELECT batch_id, status, COUNT(*) AS n FROM ai_batch_items WHERE batch_id IN (SELECT value FROM json_each(?1)) GROUP BY batch_id, status',
    JSON.stringify(batchIds),
  );
  for (const row of rows) counts.get(row.batch_id)![row.status] = row.n;
  return counts;
}

export async function listAiBatches(db: D1Database, userId: string, limit: number): Promise<{ batch: AiBatchRow; counts: ItemCounts }[]> {
  const rows = await all<AiBatchRow>(db, 'SELECT * FROM ai_batches WHERE user_id = ?1 ORDER BY created_at DESC, id DESC LIMIT ?2', userId, limit);
  const counts = await countsFor(db, rows.map((row) => row.id));
  return rows.map((batch) => ({ batch, counts: counts.get(batch.id)! }));
}

export async function batchCountsOf(db: D1Database, batchId: string): Promise<ItemCounts> {
  return (await countsFor(db, [batchId])).get(batchId)!;
}

const PAUSED_MESSAGE = 'Paused: the account has no credits left for AI images. Add credits (a top-up, or a Starter or Pro plan), then resume the job. Covers already made are kept.';
/** paused_reason credits_held (waitForHeldCredits): the credits are there, held by the account's other AI images. */
const PAUSED_FOR_HELD_CREDITS_MESSAGE = `Paused: the account's remaining credits stayed held by its other AI images for longer than this job waits for them. Nothing was charged for the covers not made yet, and covers already made are kept. Resume the job: held credits are free again at the latest ${AI.modelCreditHoldMs / 60_000} minutes after the request that holds them started.`;

/** paused_reason cover_in_progress (sendAgainLater): a cover of the job stayed in progress in another attempt for that long. */
const PAUSED_FOR_COVER_IN_PROGRESS_MESSAGE =
  'Paused: one of this job\'s covers was still being made by an earlier attempt, or that attempt had just failed, for longer than this job waits for it. Nothing was charged for the covers not made yet, and covers already made are kept. Resume the job: that cover is then made, or charged once if it was made already.';

function pausedMessage(reason: string | null): string {
  if (reason === HELD_CREDITS) return PAUSED_FOR_HELD_CREDITS_MESSAGE;
  if (reason === COVER_IN_PROGRESS) return PAUSED_FOR_COVER_IN_PROGRESS_MESSAGE;
  return PAUSED_MESSAGE;
}

/** The JSON of a job; `prefix` is the surface that answered (/api/ai/batches or /v1/ai/batches). */
export function aiBatchJson(env: Pick<Env, 'APP_URL'>, prefix: string, batch: AiBatchRow, counts: ItemCounts, items: AiBatchItemRow[] | null): Record<string, unknown> {
  const preset = batchPreset(batch);
  const size = preset.size === 'header' ? 'header' : 'cover';
  const dimensions = AI_COVER_SIZES[size];
  const base = `${env.APP_URL.replace(/\/+$/, '')}${prefix}/${batch.id}`;
  return {
    id: batch.id,
    status: batch.status,
    paused: batch.status === 'paused_no_credits' ? { reason: batch.paused_reason, message: pausedMessage(batch.paused_reason), resume_url: `${base}/resume` } : null,
    preset_id: batch.preset_id,
    preset: { name: preset.name, style: preset.style, palette: preset.palette, motif: preset.motif, layout: preset.layout, size, width: dimensions.width, height: dimensions.height, logo: preset.logo_id !== null },
    site_name: preset.site_name,
    source: batch.source,
    source_url: batch.source_url,
    total: batch.total,
    counts,
    credits_used: batch.credits_used,
    created_at: iso(batch.created_at),
    started_at: isoOrNull(batch.started_at),
    finished_at: isoOrNull(batch.finished_at),
    zip_url: counts.done > 0 ? `${base}/zip` : null,
    ...(items
      ? {
          items: items.map((item) => ({
            index: item.idx,
            status: item.status,
            title: item.title,
            description: item.description,
            url: item.url,
            cover: item.status === 'done' && item.asset_id ? { id: item.asset_id, url: aiAssetUrl(env, item.asset_id, 'image/png'), width: dimensions.width, height: dimensions.height } : null,
            credits_used: item.credits_used ?? 0,
            attempts: item.attempts,
            error: item.error_code ? { code: item.error_code, message: item.error_message ?? '' } : null,
          })),
        }
      : {}),
  };
}

/* ------------------------------------------------------------------ */
/* Bookkeeping                                                         */
/* ------------------------------------------------------------------ */

/** The job's counters, from its items. */
const COUNTERS_SQL = `UPDATE ai_batches SET
    done = (SELECT COUNT(*) FROM ai_batch_items WHERE batch_id = ?1 AND status = 'done'),
    failed = (SELECT COUNT(*) FROM ai_batch_items WHERE batch_id = ?1 AND status = 'failed'),
    credits_used = (SELECT COALESCE(SUM(credits_used), 0) FROM ai_batch_items WHERE batch_id = ?1)
  WHERE id = ?1`;

/**
 * The final status once no item is queued or running (a paused job always has a queued item, so it
 * is never finished here): done when every item is, failed when none is, partial otherwise; a
 * cancelled job stays cancelled. Idempotent (finished_at IS NULL).
 */
const FINALIZE_SQL = `UPDATE ai_batches SET
    status = CASE
      WHEN status = 'cancelled' THEN 'cancelled'
      WHEN NOT EXISTS (SELECT 1 FROM ai_batch_items i WHERE i.batch_id = ?1 AND i.status <> 'done') THEN 'done'
      WHEN EXISTS (SELECT 1 FROM ai_batch_items i WHERE i.batch_id = ?1 AND i.status = 'done') THEN 'partial'
      ELSE 'failed' END,
    paused_reason = NULL,
    finished_at = ?2
  WHERE id = ?1 AND finished_at IS NULL AND status IN ('queued', 'running', 'cancelled')
    AND NOT EXISTS (SELECT 1 FROM ai_batch_items i WHERE i.batch_id = ?1 AND i.status IN ('queued', 'running'))`;

function bookkeeping(db: D1Database, batchId: string, now: number): D1PreparedStatement[] {
  return [db.prepare(COUNTERS_SQL).bind(batchId), db.prepare(FINALIZE_SQL).bind(batchId, now)];
}

/** Sends the "finished" email once per job (claimed by notified_at), in the background. */
async function notifyIfFinished(env: Env, background: Background, batchId: string, now: number): Promise<void> {
  const batch = await first<AiBatchRow>(
    env.DB,
    `UPDATE ai_batches SET notified_at = ?2 WHERE id = ?1 AND notified_at IS NULL AND finished_at IS NOT NULL AND status IN ('done', 'partial', 'failed') RETURNING *`,
    batchId,
    now,
  );
  if (!batch) return;
  const user = await getUserById(env.DB, batch.user_id);
  if (!user) return;
  const content = aiBatchFinishedEmail({
    status: batch.status as 'done' | 'partial' | 'failed',
    total: batch.total,
    done: batch.done,
    failed: batch.failed,
    creditsUsed: batch.credits_used,
    appUrl: env.APP_URL,
  });
  background(
    sendEmail(env, { to: user.email, ...content, idempotencyKey: `ai-batch-${batch.id}` }).then((result) => {
      if (!result.ok) console.error(`AI batch ${batch.id} finished email was not sent: ${result.error}`);
    }),
  );
}

/* ------------------------------------------------------------------ */
/* Resume and cancel                                                   */
/* ------------------------------------------------------------------ */

function notFound(): ApiError {
  return new ApiError('not_found', 'No bulk cover job with this id on your account.');
}

/**
 * A job paused for credits runs again: 402 while the account still cannot pay one cover, 409 for a
 * job that is not paused. Every unfinished item (and one whose claim timed out) is queued again.
 */
export async function resumeAiBatch(env: Env, user: UserRow, id: string, now: number): Promise<AiBatchRow> {
  const batch = await getAiBatch(env.DB, user.id, id);
  if (!batch) throw notFound();
  if (batch.status !== 'paused_no_credits') throw new ApiError('conflict', `Only a job paused for credits can be resumed. This one is ${batch.status.replace(/_/g, ' ')}.`, { details: { status: batch.status } });
  queueOf(env);
  await assertCanPay(env, user, now);
  const [resumed] = await env.DB.batch([
    env.DB.prepare("UPDATE ai_batches SET status = 'running', paused_reason = NULL WHERE id = ?1 AND user_id = ?2 AND status = 'paused_no_credits'").bind(id, user.id),
    env.DB
      .prepare(
        `UPDATE ai_batch_items SET status = 'queued', claimed_at = NULL, updated_at = ?3
         WHERE batch_id = ?1 AND status = 'running' AND claimed_at <= ?2 AND EXISTS (SELECT 1 FROM ai_batches WHERE id = ?1 AND status = 'running')`,
      )
      .bind(id, now - BATCH.claimTimeoutMinutes * 60_000, now),
  ]);
  if ((resumed?.meta.changes ?? 0) === 1) {
    const queued = await all<{ idx: number }>(env.DB, "SELECT idx FROM ai_batch_items WHERE batch_id = ?1 AND status = 'queued' ORDER BY idx", id);
    await enqueueItems(env, id, queued.map((row) => row.idx), now);
  }
  return (await getAiBatch(env.DB, user.id, id))!;
}

/** Cancels the items not started (and any whose claim timed out); items being made finish and are charged. */
export async function cancelAiBatch(env: Env, user: UserRow, id: string, now: number): Promise<AiBatchRow> {
  const batch = await getAiBatch(env.DB, user.id, id);
  if (!batch) throw notFound();
  if (batch.finished_at === null) {
    await env.DB.batch([
      env.DB.prepare("UPDATE ai_batches SET status = 'cancelled', paused_reason = NULL WHERE id = ?1 AND user_id = ?2 AND finished_at IS NULL AND status IN ('queued', 'running', 'paused_no_credits')").bind(id, user.id),
      env.DB
        .prepare(
          `UPDATE ai_batch_items SET status = 'cancelled', claimed_at = NULL, updated_at = ?2
           WHERE batch_id = ?1 AND (status = 'queued' OR (status = 'running' AND claimed_at <= ?3)) AND EXISTS (SELECT 1 FROM ai_batches WHERE id = ?1 AND status = 'cancelled')`,
        )
        .bind(id, now, now - BATCH.claimTimeoutMinutes * 60_000),
      ...bookkeeping(env.DB, id, now),
    ]);
  }
  return (await getAiBatch(env.DB, user.id, id))!;
}

/* ------------------------------------------------------------------ */
/* The queue consumer's part                                           */
/* ------------------------------------------------------------------ */

interface ItemError {
  code: ErrorCode;
  message: string;
}

interface ItemKey {
  batchId: string;
  index: number;
  /** The claim's number (the item's attempts after the claim): only its holder may finish the item. */
  attempt: number;
}

type ItemClaim =
  | { kind: 'claimed'; batch: AiBatchRow; item: AiBatchItemRow }
  /** Done, failed or cancelled. */
  | { kind: 'finished' }
  /** Being made under a claim that has not timed out. */
  | { kind: 'held'; claimedAt: number }
  /** Queued in a job that is paused or cancelled: nothing to do until it is resumed. */
  | { kind: 'waiting' }
  | { kind: 'missing' };

async function claimItem(db: D1Database, batchId: string, index: number, now: number, timeoutMs: number): Promise<ItemClaim> {
  const [claimed, , itemResult, batchResult] = await db.batch([
    db
      .prepare(
        `UPDATE ai_batch_items SET status = 'running', claimed_at = ?3, attempts = attempts + 1, updated_at = ?3
         WHERE batch_id = ?1 AND idx = ?2 AND (status = 'queued' OR (status = 'running' AND claimed_at <= ?4))
           AND EXISTS (SELECT 1 FROM ai_batches WHERE id = ?1 AND status IN ('queued', 'running'))`,
      )
      .bind(batchId, index, now, now - timeoutMs),
    db
      .prepare(
        `UPDATE ai_batches SET status = 'running', started_at = COALESCE(started_at, ?2)
         WHERE id = ?1 AND status = 'queued' AND EXISTS (SELECT 1 FROM ai_batch_items WHERE batch_id = ?1 AND status = 'running')`,
      )
      .bind(batchId, now),
    db.prepare('SELECT * FROM ai_batch_items WHERE batch_id = ?1 AND idx = ?2').bind(batchId, index),
    db.prepare('SELECT * FROM ai_batches WHERE id = ?1').bind(batchId),
  ]);
  const item = (itemResult?.results as AiBatchItemRow[] | undefined)?.[0];
  const batch = (batchResult?.results as AiBatchRow[] | undefined)?.[0];
  if (!item || !batch) return { kind: 'missing' };
  if ((claimed?.meta.changes ?? 0) === 1) return { kind: 'claimed', batch, item };
  if (item.status === 'done' || item.status === 'failed' || item.status === 'cancelled') return { kind: 'finished' };
  if (batch.status !== 'queued' && batch.status !== 'running') return { kind: 'waiting' };
  return { kind: 'held', claimedAt: item.claimed_at ?? now };
}

/** Runs a finish of one claimed item and the job's bookkeeping; false when the claim was no longer held. */
async function finishItem(db: D1Database, key: ItemKey, sql: string, params: unknown[], now: number, extra: D1PreparedStatement[] = []): Promise<boolean> {
  const [changed] = await db.batch([
    db.prepare(`${sql} WHERE batch_id = ?1 AND idx = ?2 AND status = 'running' AND attempts = ?3`).bind(key.batchId, key.index, key.attempt, ...params),
    ...extra,
    ...bookkeeping(db, key.batchId, now),
  ]);
  return (changed?.meta.changes ?? 0) === 1;
}

function completeItem(db: D1Database, key: ItemKey, assetId: string, credits: number, now: number): Promise<boolean> {
  return finishItem(
    db,
    key,
    "UPDATE ai_batch_items SET status = 'done', claimed_at = NULL, asset_id = ?4, credits_used = ?5, error_code = NULL, error_message = NULL, updated_at = ?6",
    [assetId, credits, now],
    now,
  );
}

function failItem(db: D1Database, key: ItemKey, error: ItemError, now: number): Promise<boolean> {
  return finishItem(db, key, "UPDATE ai_batch_items SET status = 'failed', claimed_at = NULL, error_code = ?4, error_message = ?5, updated_at = ?6", [error.code, error.message, now], now);
}

/** Back to queued, with the reason as its last error; `uncount` gives the claim back (a wait, not a failed attempt). */
function releaseItem(db: D1Database, key: ItemKey, error: ItemError, uncount: boolean, now: number, extra: D1PreparedStatement[] = []): Promise<boolean> {
  return finishItem(
    db,
    key,
    "UPDATE ai_batch_items SET status = 'queued', claimed_at = NULL, attempts = attempts - ?6, error_code = ?4, error_message = ?5, updated_at = ?7",
    [error.code, error.message, uncount ? 1 : 0, now],
    now,
    extra,
  );
}

/** The item waits uncharged and the job pauses until the owner resumes it; `reason` is its paused_reason (the error code, HELD_CREDITS or COVER_IN_PROGRESS). */
function pauseForCredits(db: D1Database, key: ItemKey, error: ItemError, now: number, reason: string = error.code): Promise<boolean> {
  return releaseItem(db, key, error, true, now, [
    db.prepare("UPDATE ai_batches SET status = 'paused_no_credits', paused_reason = ?2 WHERE id = ?1 AND status IN ('queued', 'running')").bind(key.batchId, reason),
  ]);
}

export const AI_SWITCHED_OFF: ItemError = { code: 'not_configured', message: 'AI images were switched off before this cover was made. Nothing was charged for it.' };
const ACCOUNT_UNAVAILABLE: ItemError = { code: 'account_suspended', message: 'The account is suspended or being deleted, so this cover was not made. Nothing was charged for it.' };
const INTERNAL: ItemError = { code: 'internal_error', message: 'Something went wrong on our side while making this cover. Nothing was charged for it.' };
/** A job whose items cannot be delivered any more (src/lib/cleanup.ts): its queued items fail. */
export const STALE_ITEM: ItemError = { code: 'internal_error', message: 'This cover was not made in time: its queue message was lost. Nothing was charged for it; send it again in a new job.' };

type AiCause = 'quota' | 'busy' | 'provider' | 'stop' | 'document';

/** What a failed cover means: everything an ApiError does not name here is the item's own (no retry). */
const CAUSE_BY_CODE: Partial<Record<ErrorCode, AiCause>> = {
  quota_exceeded: 'quota',
  ai_credits_required: 'quota',
  // The daily neuron budget, and the account's daily cap of AI images: both reset at 00:00 UTC. Also the
  // credits held by the account's other AI images (credits_held) and a cover being made (cover_in_progress).
  ai_busy: 'busy',
  rate_limited: 'busy',
  ai_unavailable: 'provider',
  ai_timeout: 'provider',
  internal_error: 'provider',
  render_failed: 'provider',
  not_configured: 'stop',
};

function classify(thrown: unknown): { cause: AiCause; error: ItemError; retryAfterSeconds: number | null } {
  if (!isApiError(thrown)) {
    console.error('AI batch item failed unexpectedly:', thrown);
    return { cause: 'provider', error: INTERNAL, retryAfterSeconds: null };
  }
  const detail = thrown.details?.retry_after_seconds;
  const seconds = typeof detail === 'number' ? detail : Number(thrown.headers?.['retry-after'] ?? Number.NaN);
  return { cause: CAUSE_BY_CODE[thrown.code] ?? 'document', error: { code: thrown.code, message: thrown.message }, retryAfterSeconds: Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : null };
}

/** Longest delay Queues accepts for a retry: 24 hours. */
const clampDelay = (seconds: number): number => Math.min(86_400, Math.max(1, Math.ceil(seconds)));

export type AiBatchOutcome = { kind: 'ack' } | { kind: 'retry'; delaySeconds: number };

export interface AiBatchContext {
  env: Env;
  background: Background;
  /** Message.attempts of this delivery (from 1). */
  messageAttempts: number;
  settings: Pick<BatchQueueSettings, 'maxRowAttempts' | 'queueMaxRetries' | 'retryDelaySeconds' | 'claimTimeoutMinutes'>;
  now: () => number;
}

export function isAiBatchMessage(body: unknown): body is AiBatchQueueMessage {
  if (typeof body !== 'object' || body === null) return false;
  const { kind, batchId, item } = body as Partial<AiBatchQueueMessage>;
  return kind === 'ai-cover' && isAiBatchId(batchId) && Number.isSafeInteger(item) && item! >= 0;
}

/**
 * An 'ai-cover' message that the consumer sent again itself, on a last delivery, for an item whose
 * credits are held by the account's other AI images or whose cover another attempt is still making
 * (sendAgainLater). ai_batch_items has no column to count these waits in (each one has a meaning the
 * job's JSON and counters read, and 0009_ai.sql is fixed), so the message carries them.
 */
export interface AiHeldCreditsMessage extends AiBatchQueueMessage {
  /** How many times the item was sent again (for held credits or a cover being made). */
  heldResends: number;
  /** When it was first sent again (epoch ms): the waits end HELD_CREDITS_WAIT_MS after this. */
  heldSince: number;
}

/** paused_reason of a job that waited too long for credits held by the account's other AI images. */
const HELD_CREDITS = 'credits_held';
/** paused_reason of a job one of whose covers another attempt was still making, or had just failed to, for that long (sendAgainLater). */
const COVER_IN_PROGRESS = 'cover_in_progress';
/** How long, after it was first sent again, an item waits for held credits or a cover being made before its job pauses (AI.bulkHeldCreditsWaitMs). */
export const HELD_CREDITS_WAIT_MS = AI.bulkHeldCreditsWaitMs;

/** The waits a message carries (AiHeldCreditsMessage); none for a message the job's own enqueue sent. */
function heldWaitsOf(message: AiBatchQueueMessage): { resends: number; since: number | null } {
  const { heldResends, heldSince } = message as Partial<AiHeldCreditsMessage>;
  return {
    resends: Number.isSafeInteger(heldResends) && heldResends! > 0 ? heldResends! : 0,
    since: Number.isSafeInteger(heldSince) && heldSince! > 0 ? heldSince! : null,
  };
}

function isCreditsHeld(thrown: unknown): thrown is ApiError {
  return isApiError(thrown) && thrown.code === 'ai_busy' && thrown.details?.reason === HELD_CREDITS;
}

/** 503 ai_busy cover_in_progress (src/ai/service.ts coverInProgressError): another attempt is making this item's cover, or has just failed to. */
function isCoverInProgress(thrown: unknown): thrown is ApiError {
  return isApiError(thrown) && thrown.code === 'ai_busy' && thrown.details?.reason === COVER_IN_PROGRESS;
}

/** details.held_until of a credits_held answer (src/ai/service.ts creditsHeldError): when the first blocking hold expires, or null. */
function heldUntilOf(thrown: ApiError): number | null {
  const at = thrown.details?.held_until;
  const ms = typeof at === 'string' ? Date.parse(at) : Number.NaN;
  return Number.isFinite(ms) ? ms : null;
}

/** The id of an item's cover: secret-keyed, so it cannot be guessed from the job id. */
export async function batchCoverId(env: Pick<Env, 'SIGNING_MASTER_SECRET'>, batchId: string, index: number): Promise<string> {
  if (!env.SIGNING_MASTER_SECRET) throw new ApiError('not_configured', 'AI covers cannot be stored on this deployment (no signing key).');
  return hmacSha256Hex(env.SIGNING_MASTER_SECRET, JSON.stringify(['ltc-ai-batch-cover-v1', batchId, index]));
}

/**
 * One 'ai-cover' message: claim the item, make its cover (charged when stored), record it. Never
 * throws for a cover that failed; a D1 failure reaches the consumer, which retries the message
 * (the item stays claimed until its claim times out, then the cover stored meanwhile is found).
 */
export async function handleAiBatchMessage(message: AiBatchQueueMessage, ctx: AiBatchContext): Promise<AiBatchOutcome> {
  const { env, settings } = ctx;
  const timeoutMs = settings.claimTimeoutMinutes * 60_000;
  const claimedAt = ctx.now();
  const claim = await claimItem(env.DB, message.batchId, message.item, claimedAt, timeoutMs);
  if (claim.kind === 'missing' || claim.kind === 'finished' || claim.kind === 'waiting') return { kind: 'ack' };
  if (claim.kind === 'held') {
    if (isLastDelivery(ctx.messageAttempts, settings)) return { kind: 'ack' };
    return { kind: 'retry', delaySeconds: clampDelay((claim.claimedAt + timeoutMs - claimedAt) / 1000 + 1) };
  }
  const { batch, item } = claim;
  const key: ItemKey = { batchId: batch.id, index: item.idx, attempt: item.attempts };
  const finished = async (): Promise<AiBatchOutcome> => {
    await notifyIfFinished(env, ctx.background, batch.id, ctx.now());
    return { kind: 'ack' };
  };
  // The kill switch stops spending: the item fails uncharged, like a PDF row with its switch off.
  if (!featureEnabled(env, 'ai')) {
    await failItem(env.DB, key, AI_SWITCHED_OFF, ctx.now());
    return finished();
  }
  const user = await getUserById(env.DB, batch.user_id);
  if (!user || user.suspended_at !== null || user.deletion_requested_at !== null) {
    await failItem(env.DB, key, ACCOUNT_UNAVAILABLE, ctx.now());
    return finished();
  }

  const preset = batchPreset(batch);
  let made: Awaited<ReturnType<typeof makePresetCover>>;
  let cover: ItemCover | null = null;
  try {
    cover = { userId: user.id, id: await batchCoverId(env, batch.id, item.idx) };
    made = await makePresetCover(
      env,
      ctx.background,
      {
        user,
        settings: settingsOf(preset),
        text: { title: item.title, description: item.description, siteName: preset.site_name },
        id: cover.id,
        meta: { batch_id: batch.id, item: item.idx },
        // This delivery holds the item's claim, so no other attempt at its cover id is live: a pending charge
        // an earlier delivery left (its take batch failed, or its Worker stopped) is taken over at once.
        takeOverPendingBefore: claimedAt,
      },
      ctx.now(),
      // The consumer's invocation has a 15-minute wall clock: an item that waited for another delivery's claim in vain makes the cover itself.
      { takeOver: true },
    );
  } catch (thrown) {
    return itemFailed(ctx, message, key, item, cover, thrown, finished);
  }
  if (!(await completeItem(env.DB, key, made.row.id, made.creditsUsed, ctx.now()))) {
    console.error(`AI batch ${batch.id} item ${item.idx}: claim ${key.attempt} was lost before the item was marked done`);
  }
  return finished();
}

/** The item's cover: its account and its fixed id (batchCoverId); null when the id could not be derived. */
interface ItemCover {
  userId: string;
  id: string;
}

async function itemFailed(
  ctx: AiBatchContext,
  message: AiBatchQueueMessage,
  key: ItemKey,
  item: AiBatchItemRow,
  cover: ItemCover | null,
  thrown: unknown,
  finished: () => Promise<AiBatchOutcome>,
): Promise<AiBatchOutcome> {
  const { env, settings } = ctx;
  const { cause, error, retryAfterSeconds } = classify(thrown);
  if (cause === 'quota') {
    await pauseForCredits(env.DB, key, error, ctx.now());
    return { kind: 'ack' };
  }
  const lastDelivery = isLastDelivery(ctx.messageAttempts, settings);
  if (cause === 'busy' && !lastDelivery) {
    // A limit that resets at 00:00 UTC, credits held by images being made, or a cover being made:
    // wait it out without using up one of the item's attempts.
    if (await releaseItem(env.DB, key, error, true, ctx.now())) return { kind: 'retry', delaySeconds: clampDelay(Math.max(settings.retryDelaySeconds, retryAfterSeconds ?? 0)) };
  }
  // Held credits are still there, and a cover being made is not the item's failure: neither fails the item,
  // also on the message's last delivery.
  if (lastDelivery && (isCreditsHeld(thrown) || isCoverInProgress(thrown))) return sendAgainLater(ctx, message, key, error, thrown);
  if (cause === 'provider') {
    const decision = retryDecision('provider', item.attempts, ctx.messageAttempts, settings, retryAfterSeconds);
    if (decision.retry && (await releaseItem(env.DB, key, error, false, ctx.now()))) return { kind: 'retry', delaySeconds: decision.delaySeconds };
  }
  // Never failed while its cover is paid for: a take batch that committed and whose answer was then lost (a D1
  // error after the commit, src/lib/quota.ts chargeRender) took the credit and marked the cover paid in that
  // commit, and with no delivery left to find it, the item is done with that charge here. Nothing is charged here.
  const paid = cover ? await paidPresetCover(env, cover.userId, cover.id, ctx.now()) : null;
  if (paid) {
    if (!(await completeItem(env.DB, key, paid.row.id, paid.creditsUsed, ctx.now()))) {
      console.error(`AI batch ${key.batchId} item ${key.index}: claim ${key.attempt} was lost before the item was marked done`);
    }
    return finished();
  }
  await failItem(env.DB, key, error, ctx.now());
  return finished();
}

/**
 * On its message's last delivery, where a retry() would end the message, an item that must wait but
 * has not failed: its credits are held by the account's other AI images (503 ai_busy credits_held;
 * this was waitForHeldCredits), or its cover is still being made by another attempt (503 ai_busy
 * cover_in_progress; a backstop: a bulk delivery takes over a charge an earlier one left, so in
 * practice only a claim on the cover id that outlived its holder can still answer it). The item goes
 * back to queued uncharged, without using an attempt, and is sent again as a new message
 * (BATCH_QUEUE, its own delivery count) delayed by at least BATCH.retryDelaySeconds, and for held
 * credits until the first of those holds expires at the latest (details.held_until). An item that
 * would still be waiting HELD_CREDITS_WAIT_MS after it was first sent again (for either reason: the
 * message counts both), or whose message cannot be sent, pauses the job instead (paused_no_credits,
 * paused_reason credits_held or cover_in_progress), which the owner resumes. Either way the item is
 * not failed.
 */
async function sendAgainLater(ctx: AiBatchContext, message: AiBatchQueueMessage, key: ItemKey, error: ItemError, thrown: ApiError): Promise<AiBatchOutcome> {
  const { env, settings } = ctx;
  const now = ctx.now();
  const reason = isCreditsHeld(thrown) ? HELD_CREDITS : COVER_IN_PROGRESS;
  const waits = heldWaitsOf(message);
  const since = waits.since ?? now;
  const heldUntil = reason === HELD_CREDITS ? heldUntilOf(thrown) : null;
  const delaySeconds = clampDelay(Math.max(settings.retryDelaySeconds, heldUntil === null ? 0 : (heldUntil - now) / 1000));
  if (now + delaySeconds * 1000 - since > HELD_CREDITS_WAIT_MS) {
    await pauseForCredits(env.DB, key, error, now, reason);
    return { kind: 'ack' };
  }
  const again: AiHeldCreditsMessage = { kind: 'ai-cover', batchId: key.batchId, item: key.index, heldResends: waits.resends + 1, heldSince: since };
  try {
    await queueOf(env).send(again, { delaySeconds });
  } catch (sendError) {
    console.error(`AI batch ${key.batchId} item ${key.index}: could not be sent again to wait (${reason}); the job pauses`, sendError);
    await pauseForCredits(env.DB, key, error, now, reason);
    return { kind: 'ack' };
  }
  // Sent first: the new message comes at least retryDelaySeconds later, after this release.
  await releaseItem(env.DB, key, error, true, now);
  return { kind: 'ack' };
}

/**
 * The daily cleanup: items still queued or running in a job that is not paused and was made before
 * `createdBefore` can no longer get a message (the queue keeps messages 4 days); they fail
 * uncharged and their jobs finish. At most `limit` jobs per run.
 */
export async function failStaleAiItems(db: D1Database, createdBefore: number, now: number, limit: number): Promise<number> {
  const stale = await all<{ id: string }>(
    db,
    `SELECT id FROM ai_batches WHERE finished_at IS NULL AND status IN ('queued', 'running', 'cancelled') AND created_at <= ?1 ORDER BY created_at LIMIT ?2`,
    createdBefore,
    limit,
  );
  let failed = 0;
  for (const { id } of stale) {
    const [changed] = await db.batch([
      db
        .prepare(`UPDATE ai_batch_items SET status = 'failed', claimed_at = NULL, error_code = ?2, error_message = ?3, updated_at = ?4 WHERE batch_id = ?1 AND status IN ('queued', 'running')`)
        .bind(id, STALE_ITEM.code, STALE_ITEM.message, now),
      ...bookkeeping(db, id, now),
    ]);
    failed += changed?.meta.changes ?? 0;
  }
  return failed;
}

/* ------------------------------------------------------------------ */
/* ZIP                                                                 */
/* ------------------------------------------------------------------ */

/** "Ten ways to plan a garden" -> "ten-ways-to-plan-a-garden"; "cover" when nothing is left. */
export function coverSlug(title: string): string {
  const slug = title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
  return slug === '' ? 'cover' : slug;
}

interface ZipCover {
  idx: number;
  title: string;
  r2_key: string;
  bytes: number;
}

/**
 * GET .../ai/batches/{id}/zip: the finished covers, "001-<title>.png" in item order. The length is
 * computed up front and sent as Content-Length; a cover missing from R2 then stops the download
 * (logged) instead of producing an archive that does not match. 404 while none is finished.
 */
export async function aiBatchZipResponse(env: Env, batch: AiBatchRow, now: number): Promise<Response> {
  const covers = await all<ZipCover>(
    env.DB,
    // A done item's cover is paid (handleAiBatchMessage marks an item done only once its cover is charged); served as /i/ai/ serves it.
    `SELECT i.idx, i.title, a.r2_key, a.bytes FROM ai_batch_items i JOIN ai_assets a ON a.id = i.asset_id AND a.owner_id = ?2
     WHERE i.batch_id = ?1 AND i.status = 'done' AND ${servedSql('a', '?3')} ORDER BY i.idx`,
    batch.id,
    batch.user_id,
    now,
  );
  if (covers.length === 0) throw new ApiError('not_found', 'This job has no finished covers to download yet.');
  const width = Math.max(3, String(batch.total).length);
  const names = dedupeZipNames(covers.map((cover) => `${String(cover.idx + 1).padStart(width, '0')}-${coverSlug(cover.title)}.png`));
  const entries = covers.map((cover, at) => ({ name: names[at]!, size: cover.bytes, key: cover.r2_key }));
  const length = zipArchiveSize(entries);
  async function* data(): AsyncGenerator<ZipEntry> {
    for (const entry of entries) {
      const object = await env.BUCKET.get(entry.key);
      if (!object || object.size !== entry.size) throw new Error(`AI batch ${batch.id} zip: ${entry.key} should have ${entry.size} bytes, R2 has ${object ? object.size : 'nothing'}`);
      yield { name: entry.name, size: entry.size, data: object.body as ReadableStream<Uint8Array> };
    }
  }
  const fixed = new FixedLengthStream(length);
  zipStream(data(), { modified: new Date(now) })
    .pipeTo(fixed.writable)
    .catch((error: unknown) => console.error(`AI batch ${batch.id} zip stopped:`, error));
  return new Response(fixed.readable, {
    status: 200,
    headers: {
      'content-type': 'application/zip',
      'content-length': String(length),
      'content-disposition': `attachment; filename="${batch.id}.zip"`,
      'cache-control': 'private, no-store',
    },
  });
}

/** Jobs older than this with items still queued or running are swept by the daily cleanup (as bulk documents). */
export const AI_BATCH_STALE_MS = BATCH.staleAfterDays * DAY_MS;
