// Helpers for the tests of the tool pages' one-use request reference and live hold (tests/ai-request-ref.test.ts,
// tests/ai-running-requests.test.ts; src/ai/runs.ts, src/ai/service.ts onePaidImagePerRef). Bucket names are written
// out here rather than imported, so the tests pin the stored shape.
import { env } from 'cloudflare:workers';
import { all, first } from '../src/db/client';
import { toHex } from '../src/lib/crypto';
import { gatedDb } from './ai-helpers';

/** A new request reference, as a tool page makes one per tap. */
export const newRef = (): string => toHex(crypto.getRandomValues(new Uint8Array(16)));

export const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** The approved 409 messages (owner, 2026-12-05). */
export const COVER_IN_PROGRESS =
  'Your earlier cover request may still be in progress. Nothing was charged for this one. If the cover is made, it is listed under Recent AI images in your dashboard.';
export const QR_IN_PROGRESS =
  'Your earlier QR code request may still be in progress. Nothing was charged for this one. If the QR code is made, it is listed under Recent AI images in your dashboard.';
export const REF_USED = 'This request reference was already used for another image. Nothing was charged. See Recent AI images in your dashboard.';

/** The account's run rows still in the table, live or not. */
export function runRows(userId: string): Promise<{ bucket: string; count: number; expires_at: number }[]> {
  return all(env.DB, 'SELECT bucket, count, expires_at FROM tool_usage WHERE bucket > ?1 AND bucket < ?2 ORDER BY bucket', `ai-run:${userId}:`, `ai-run:${userId};`);
}

/** The account's credit holds still in the table, live or not. */
export function holdRows(userId: string): Promise<{ bucket: string; expires_at: number }[]> {
  return all(env.DB, 'SELECT bucket, expires_at FROM tool_usage WHERE bucket > ?1 AND bucket < ?2', `ai-hold:${userId}:`, `ai-hold:${userId};`);
}

export const assetCount = async (userId: string, kind: string): Promise<number> =>
  (await first<{ n: number }>(env.DB, 'SELECT COUNT(*) AS n FROM ai_assets WHERE owner_id = ?1 AND kind = ?2', userId, kind))!.n;

/** The batch that takes a credit hold: the only statement that sums the counts of tool_usage rows. */
export const isHoldBatch = (sql: string): boolean => sql.includes('SELECT SUM(count) FROM tool_usage');
/** The take batch of an allowance charge (src/lib/quota.ts) and of a top-up charge. */
export const isAllowanceTake = (sql: string): boolean => sql.includes('SET used = used + 1');
export const isTopupTake = (sql: string): boolean => sql.includes('SET remaining = remaining - 1');
/** The claim of a run row (src/ai/runs.ts claimRun). */
export const isRunClaim = (sql: string, values: unknown[]): boolean => sql.includes('INSERT INTO tool_usage') && String(values[0]).startsWith('ai-run:');
/** The release of a run row (src/ai/runs.ts releaseRun). */
export const isRunRelease = (sql: string, values: unknown[]): boolean => sql.startsWith('DELETE FROM tool_usage WHERE bucket = ?1') && String(values[0]).startsWith('ai-run:');

/** Gates opened by a test, opened again after it (a failed expectation must not leave a request waiting forever). */
const open: (() => void)[] = [];

/** gatedDb (tests/ai-helpers.ts) whose gate is also opened after the test. */
export function gate(matches: (sql: string, values: unknown[]) => boolean, db: D1Database = env.DB): ReturnType<typeof gatedDb> {
  const gated = gatedDb(db, matches);
  open.push(gated.release);
  return gated;
}

export function openGates(): void {
  for (const release of open.splice(0)) release();
}

/** Resolves once `check` is true, polling every 20 ms for at most `ms`. */
export async function until(check: () => Promise<boolean> | boolean, ms = 10_000): Promise<void> {
  const deadline = Date.now() + ms;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error('until: timed out');
    await sleep(20);
  }
}
