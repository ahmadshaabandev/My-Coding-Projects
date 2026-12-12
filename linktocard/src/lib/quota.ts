/**
 * Quota: the hard stop.
 *
 * One image = one successful, uncached render of one size. Failed renders and
 * cache hits never count; unused monthly quota does not roll over. An image is
 * taken from the plan's monthly allowance first and, once that is exhausted,
 * from purchased top-ups (oldest expiry first). When neither has an image left
 * the caller answers HTTP 402.
 *
 * D1 has no interactive transactions, so every counter change is a single
 * conditional statement or one atomic db.batch(), and a charge runs in this
 * order:
 *
 *   1. claim the ledger row for the cache key, unpaid ('pending')   (stops double charging)
 *   2. take one image from the allowance, else from a top-up, and label the
 *      row 'plan' or 'topup' in the same batch   (atomic)
 *   3. if nothing was left, release the ledger row
 *
 * An AI image (RenderCharge.markAsset) is taken in step 2 only while the exact ai_assets row the charge read is still
 * stored (AI_ASSET_STORED below): one that the daily cleanup deleted meanwhile is never charged.
 *
 * A crash or D1 error after step 1 leaves a 'pending' ledger row with no counter
 * change: the customer keeps a cached image they were never charged for. That is
 * the deliberate direction of failure - this module can under-count in rare
 * failures but can never over-count. Only a 'plan' or 'topup' row says that an
 * image was paid for; a 'pending' row never does (AI images, src/ai/service.ts,
 * charge an image whose pending row is older than any live charge, taking that
 * row over: chargeRender's takeOverPendingBefore).
 *
 * PDFs (chargePdf) follow the same three steps with one difference: a PDF counts
 * as pdfUnits(pages) images (src/config.ts) and is charged as ONE block. The
 * block is taken whole from the monthly allowance when it fits there, otherwise
 * whole from the one top-up (oldest expiry first) that has enough left,
 * otherwise nothing is taken and the caller answers 402. A block is never split
 * between the allowance and a top-up or between two top-ups, so no counter can
 * go past its limit.
 *
 * A PDF's ledger row is claimed as charged_to = 'pending' BEFORE the PDF is
 * rendered (claimPdf) and becomes 'plan' or 'topup' in the same batch that takes
 * the block (chargeClaimedPdf), so a row that says it is paid always is. An
 * identical request that finds a pending row renders nothing and is not served:
 * the block may not fit, and the row may be released a moment later
 * (src/pdf/service.ts waits for the row to be paid or gone).
 */
import { effectivePlanId, getPlan, PLANS, TOPUP, type PlanId } from '../billing/plans';
import { DAY_MS, type ImageFormat } from '../config';
import { all, first, isMissingTableError, run } from '../db/client';
import type { RenderRow, UsageSummary, UserRow } from '../types';
import { randomId } from './crypto';

export interface Period {
  start: number;
  end: number;
}

/**
 * The columns of a user row that quota depends on (a full UserRow fits).
 * `cancel_at` is optional only so that a hand-built row still type-checks;
 * every row read from the database carries it.
 */
export type QuotaUser = Pick<UserRow, 'id' | 'plan' | 'period_start' | 'period_end'> & { cancel_at?: number | null };

/** A successful render about to be cached; cacheKey must already be scoped to the account. */
export interface RenderCharge {
  cacheKey: string;
  siteId: string | null;
  source: 'og' | 'api';
  template: string;
  width: number;
  height: number;
  /** 'pdf' only for a converted office file (src/office/service.ts), which is charged like one image and stored nowhere. */
  format: ImageFormat | 'pdf';
  bytes: number;
  /** '' when nothing is stored (an office file's PDF): the daily cleanup then deletes the ledger row alone. */
  r2Key: string;
  /** How long the image stays cached, i.e. how long the same cache key is not charged again. */
  ttlMs: number;
  /**
   * Charge once (email images, charts): the tool_usage row that remembers this image was paid for
   * (chargeRecordBucket below), kept ttlMs from the charge. It is written in the
   * batch that takes the image, guarded by the take's own condition, so it exists if and only if
   * the image was taken; see CHARGE_RECORD_* below.
   */
  chargeRecord?: { bucket: string; ttlMs: number };
  /**
   * The bucket of a credit hold (holdCredits below) that this charge settles: deleted in the batch
   * that takes the image, guarded by the take's own condition like chargeRecord, so the image is
   * never counted twice (held and taken) or not at all (released and not yet taken). When nothing is
   * taken the hold stays; its holder releases it (releaseCreditHold).
   */
  releaseHold?: string;
  /**
   * AI images (src/ai/service.ts takeAiCredit): the image's ai_assets row, marked paid (charged_to
   * 'plan' or 'topup', credits_used) in the batch that takes the image, guarded by the take's own
   * condition like chargeRecord, so a stored AI image is marked paid if and only if it was taken.
   * src/ai/storage.ts serves and lists an AI cover or QR code only when it is paid.
   * The take also requires that exact row (this id, this account, and `r2Key` above: the object the
   * charge read) to be stored still (LABEL_LEDGER_PLAN_AI_SQL): an image deleted meanwhile (the daily
   * cleanup of unpaid images, src/ai/storage.ts deleteUnpaidAiImages) is never charged.
   * `credits` is also what the charge takes: one image, or for a game thumbnail (AI_GAME_SIZES) a block of that many
   * images, whole from the allowance or from one top-up (takeSqlFor).
   */
  markAsset?: { id: string; credits: number };
  /**
   * Credits this charge takes when it has no markAsset (whose `credits` count then): a converted office file
   * (src/office/service.ts, OFFICE.creditsPerFile), taken as one block of that many images like an AI image of more
   * credits (takeSqlFor). Unset: one image, as every card, chart and email image.
   */
  credits?: number;
}

/** A rendered PDF about to be stored; charged as one block of `units` images (pdfUnits(pages)). */
export interface PdfCharge {
  cacheKey: string;
  siteId: string | null;
  source: 'api' | 'signed' | 'batch' | 'toolkit';
  template: string;
  bytes: number;
  r2Key: string;
  ttlMs: number;
  units: number;
}

/** A ledger row as the dashboard lists it: images only (a PDF row has format 'pdf'). */
export type ImageRenderRow = RenderRow & { format: ImageFormat };

export type ChargeResult =
  | {
      status: 'charged';
      chargedTo: 'plan' | 'topup';
      usage: UsageSummary;
      /** Thresholds of the monthly allowance crossed by THIS image; each fires once per period and allowance. */
      crossed90: boolean;
      crossed100: boolean;
    }
  | { status: 'duplicate' }
  | { status: 'quota_exceeded'; usage: UsageSummary };

export interface TopupCredit {
  userId: string;
  /** The payment's id, the idempotency key: a Paddle transaction (txn_...) or a Whop payment (pay_...). */
  transactionId: string;
  images: number;
  now: number;
}

interface Counters {
  used: number;
  /** usage_periods.allowance_adjust: set by a plan change inside the period. */
  adjust: number;
  topup_remaining: number;
}

interface AllowanceRow {
  used: number;
  /** The period's allowance: the plan's monthly images plus the adjustment. */
  allowance: number;
  notified_90: number;
  notified_100: number;
}

const MAX_RECENT_RENDERS = 100;

/* SQL. Shared convention: ?1 = user id, ?2 = now (epoch ms). */

/**
 * A top-up the account can use now: not refunded or revoked (refunded_at), not used up, not expired. `userId` and
 * `now` are SQL expressions; here ?1 and ?2. pdfCapacity's holdsTopup (LARGEST_TOPUP_SQL below) applies this rule when
 * each render is checked: such a Free render skips the free brake and is recorded as 'free_topup' (browser_usage.plan,
 * src/pdf/service.ts browserUsagePlan), which never counts toward it. The brake's sum (src/pdf/guard.ts) applies the
 * rule to the account of a browser_usage row only for rows without a recorded plan, and, on a database before
 * migration 0007, to every row of an account now on Free. So "holds top-up images" means the same thing in both places.
 */
export const usableTopupWhere = (userId: string, now: string): string => `user_id = ${userId} AND refunded_at IS NULL AND remaining > 0 AND expires_at > ${now}`;
const USABLE_TOPUP = usableTopupWhere('?1', '?2');
const NEXT_TOPUP = `SELECT id FROM topups WHERE ${USABLE_TOPUP} ORDER BY expires_at, created_at, id LIMIT 1`;

const COUNTERS_SQL = `SELECT
  COALESCE((SELECT used FROM usage_periods WHERE user_id = ?1 AND period_start = ?3), 0) AS used,
  COALESCE((SELECT allowance_adjust FROM usage_periods WHERE user_id = ?1 AND period_start = ?3), 0) AS adjust,
  COALESCE((SELECT SUM(remaining) FROM topups WHERE ${USABLE_TOPUP}), 0) AS topup_remaining`;

// Inserts the ledger row unpaid ('pending'), or takes over an expired one, or (only when ?14 is
// not NULL) a 'pending' one claimed before ?14, whose claimant stopped before its take. Returns no
// row when another unexpired row exists: this cached image has already been paid for, or another
// request is charging it right now.
const CLAIM_LEDGER_SQL = `INSERT INTO renders
    (cache_key, user_id, site_id, source, template, width, height, format, bytes, r2_key, charged_to, period_start, created_at, expires_at)
  VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, 'pending', ?11, ?12, ?13)
  ON CONFLICT (cache_key) DO UPDATE SET
    user_id = excluded.user_id, site_id = excluded.site_id, source = excluded.source, template = excluded.template,
    width = excluded.width, height = excluded.height, format = excluded.format, bytes = excluded.bytes,
    r2_key = excluded.r2_key, charged_to = excluded.charged_to, period_start = excluded.period_start,
    created_at = excluded.created_at, expires_at = excluded.expires_at
  WHERE renders.expires_at <= excluded.created_at
     OR (renders.charged_to = 'pending' AND renders.created_at < ?14)
  RETURNING cache_key`;

// Only this claim's own row, still unpaid: a row another request took over (CLAIM_LEDGER_SQL's ?14) is not ours.
const RELEASE_LEDGER_SQL = "DELETE FROM renders WHERE cache_key = ?1 AND user_id = ?2 AND created_at = ?3 AND charged_to = 'pending'";

const OPEN_PERIOD_SQL =
  'INSERT INTO usage_periods (user_id, period_start, period_end) VALUES (?1, ?2, ?3) ON CONFLICT (user_id, period_start) DO NOTHING';

/**
 * The image's ledger row as this charge claimed it (cache key `key`, claim time `at`, account ?1),
 * with the label `label`. Every counting statement of the take batches requires its row labelled
 * by the statement before it in the same batch, so a take never counts for a row that another
 * request took over, and the label, the count and the take apply together or not at all.
 */
const OUR_LEDGER_ROW = (label: 'plan' | 'topup', key: string, at: string): string =>
  `EXISTS (SELECT 1 FROM renders WHERE cache_key = ${key} AND user_id = ?1 AND created_at = ${at} AND charged_to = '${label}')`;

// Allowance batch: ?1 user, ?2 period start, ?3 plan monthly images (the period's allowance adds
// allowance_adjust), ?4 cache key, ?5 claim time. The label runs first, under the take's condition.
const ALLOWANCE_LEFT = 'user_id = ?1 AND period_start = ?2 AND used < MAX(0, ?3 + allowance_adjust)';
const LABEL_LEDGER_PLAN_SQL = `UPDATE renders SET charged_to = 'plan'
  WHERE cache_key = ?4 AND user_id = ?1 AND created_at = ?5 AND charged_to = 'pending'
    AND EXISTS (SELECT 1 FROM usage_periods WHERE ${ALLOWANCE_LEFT})`;
/*
 * The guard of an AI charge (RenderCharge.markAsset; the owner's decision of 2026-12-01: "Delete them after 7 days, with
 * the charge-code guard so a deleted image can never be charged"): the label statement of the take batches also
 * requires the exact ai_assets row the charge read, its id (?X) of this account (?1) with the R2 key (?Y) it read.
 * Every other statement of the batch requires the row that the label wrote (OUR_LEDGER_ROW), so when the image was
 * deleted after its charge read it (src/ai/storage.ts deleteUnpaidAiImages deletes rows before their objects), nothing
 * is labelled, taken, recorded, released or marked. Used only for a charge with markAsset: every other image charge
 * (cards, email images, charts) runs LABEL_LEDGER_PLAN_SQL and LABEL_LEDGER_TOPUP_SQL as they are, with no ai_assets
 * read; PDFs (chargeClaimedPdf) have statements of their own.
 */
const AI_ASSET_STORED = (id: string, r2Key: string): string => `EXISTS (SELECT 1 FROM ai_assets WHERE id = ${id} AND owner_id = ?1 AND r2_key = ${r2Key})`;
// LABEL_LEDGER_PLAN_SQL's ?1 to ?5, and ?6 asset id, ?7 its R2 key.
const LABEL_LEDGER_PLAN_AI_SQL = `${LABEL_LEDGER_PLAN_SQL}
    AND ${AI_ASSET_STORED('?6', '?7')}`;
const TAKE_FROM_ALLOWANCE_SQL = `UPDATE usage_periods SET used = used + 1
  WHERE ${ALLOWANCE_LEFT} AND ${OUR_LEDGER_ROW('plan', '?4', '?5')}
  RETURNING used, MAX(0, ?3 + allowance_adjust) AS allowance, notified_90, notified_100`;

// notified_* hold the allowance (?3) the notice was sent for, 0 = not sent. A
// plan change inside one period keeps the counter, so after an upgrade the
// customer must be warned again at 90% and 100% of the larger allowance.
const CLAIM_NOTIFIED_90_SQL =
  'UPDATE usage_periods SET notified_90 = ?3 WHERE user_id = ?1 AND period_start = ?2 AND notified_90 < ?3';
const CLAIM_NOTIFIED_100_SQL =
  'UPDATE usage_periods SET notified_100 = ?3 WHERE user_id = ?1 AND period_start = ?2 AND notified_100 < ?3';

// A scheduled cancellation has taken effect: the row returns to Free without
// waiting for Paddle's final event. subscription_event_at is left alone so a
// later event (a renewal after an un-cancel we never heard of) still applies.
const SETTLE_ENDED_PLAN_SQL = `UPDATE users SET
    plan = 'free', subscription_status = 'canceled', period_start = NULL, period_end = NULL, cancel_at = NULL
  WHERE id = ?1 AND plan <> 'free' AND cancel_at IS NOT NULL AND cancel_at <= ?2`;

// The three top-up statements run in one batch: ?1 user, ?2 now (the claim time), ?3 cache key,
// ?4 period start. The label is guarded by the same "a usable top-up exists" test that the take
// acts on, and the count and the take also require the row it labelled (OUR_LEDGER_ROW); all of
// them run before the take changes anything, so inside the batch either all three apply or none does.
const LABEL_LEDGER_TOPUP_SQL = `UPDATE renders SET charged_to = 'topup'
  WHERE cache_key = ?3 AND user_id = ?1 AND created_at = ?2 AND charged_to = 'pending' AND EXISTS (${NEXT_TOPUP})`;
// LABEL_LEDGER_TOPUP_SQL's ?1 to ?3, and ?4 asset id, ?5 its R2 key (AI_ASSET_STORED above).
const LABEL_LEDGER_TOPUP_AI_SQL = `${LABEL_LEDGER_TOPUP_SQL}
    AND ${AI_ASSET_STORED('?4', '?5')}`;
// Last in an AI charge's top-up batch, after the take: whether the image the charge read is still stored (?1 account,
// ?2 asset id, ?3 its R2 key). When nothing was taken it tells a deleted image (answered 'duplicate') from no credit.
const AI_ASSET_STORED_SQL = `SELECT ${AI_ASSET_STORED('?2', '?3')} AS stored`;
const COUNT_TOPUP_USE_SQL = `UPDATE usage_periods SET topup_used = topup_used + 1
  WHERE user_id = ?1 AND period_start = ?4 AND EXISTS (${NEXT_TOPUP}) AND ${OUR_LEDGER_ROW('topup', '?3', '?2')}`;
const TAKE_FROM_TOPUP_SQL = `UPDATE topups SET remaining = remaining - 1 WHERE id = (${NEXT_TOPUP}) AND ${OUR_LEDGER_ROW('topup', '?3', '?2')}`;

/*
 * Charge once (email images, and charts: src/charts/service.ts): the record that an image was paid for. An image's ledger row says
 * 'pending' from its claim, before anything is taken, and is deleted again when nothing was left;
 * the record is never written from a ledger row. It is written only here, inside the batch that
 * takes the image: placed before the take and guarded by exactly the take's condition (and the row
 * the batch labelled), like COUNT_TOPUP_USE_SQL, so inside the batch (one transaction) the record and
 * the take apply together or not at all. An unexpired record is kept as it is (its time is the first
 * charge); an expired one the cleanup has not removed yet is replaced.
 */
const CHARGE_RECORD_PREFIX = 'emailpaid:';

/**
 * tool_usage bucket of the record that one image of an account was charged. `imageKey` is a
 * sha256 over the account and the image (an email image's cache key, a chart's charge key from
 * src/charts/service.ts): a one-way hash, no text of the image. Email images were the first to be
 * charged once, hence the prefix; it stays, because the stored records carry it.
 */
export function chargeRecordBucket(userId: string, imageKey: string): string {
  return `${CHARGE_RECORD_PREFIX}${userId}:${imageKey}`;
}

/** chargeRecordBucket in SQL, of the SQL expressions `userSql` and `keySql` (src/ai/storage.ts reads signed covers' records so). */
export function chargeRecordBucketSql(userSql: string, keySql: string): string {
  return `'${CHARGE_RECORD_PREFIX}' || ${userSql} || ':' || ${keySql}`;
}

/** Every charge record of one account lies strictly between these two (";" follows ":"; ids hold neither). */
export function chargeRecordRange(userId: string): { from: string; to: string } {
  return { from: `${CHARGE_RECORD_PREFIX}${userId}:`, to: `${CHARGE_RECORD_PREFIX}${userId};` };
}

/** True while the account's charge for this image is remembered: drawing it again now is free. */
export async function hasChargeRecord(db: D1Database, userId: string, imageKey: string, now: number): Promise<boolean> {
  const row = await db.prepare('SELECT 1 AS paid FROM tool_usage WHERE bucket = ?1 AND expires_at > ?2').bind(chargeRecordBucket(userId, imageKey), now).first<{ paid: number }>();
  return row !== null;
}

// Allowance batch: ?1 user, ?2 period start, ?3 plan monthly images, ?4 bucket, ?5 record expiry, ?6 now (the claim time), ?7 cache key.
const CHARGE_RECORD_ALLOWANCE_SQL = `INSERT INTO tool_usage (bucket, count, expires_at)
  SELECT ?4, 1, ?5 WHERE EXISTS (SELECT 1 FROM usage_periods WHERE ${ALLOWANCE_LEFT}) AND ${OUR_LEDGER_ROW('plan', '?7', '?6')}
  ON CONFLICT (bucket) DO UPDATE SET count = excluded.count, expires_at = excluded.expires_at
  WHERE tool_usage.expires_at <= ?6`;
// Top-up batch: ?1 user, ?2 now (the claim time), ?3 bucket, ?4 record expiry, ?5 cache key.
const CHARGE_RECORD_TOPUP_SQL = `INSERT INTO tool_usage (bucket, count, expires_at)
  SELECT ?3, 1, ?4 WHERE EXISTS (${NEXT_TOPUP}) AND ${OUR_LEDGER_ROW('topup', '?5', '?2')}
  ON CONFLICT (bucket) DO UPDATE SET count = excluded.count, expires_at = excluded.expires_at
  WHERE tool_usage.expires_at <= ?2`;

/*
 * Credit holds (AI images, src/ai/service.ts holdAiCredit): before a request spends money on an image
 * it will charge for, it holds the credits that will pay for it. A hold is one tool_usage row of the
 * account (count = the credits held, expires_at = when it stops counting), inserted by ONE statement
 * only while every live hold of the account, this one included, fits in what the charge could take
 * now: the allowance left (when it pays) plus the usable top-ups. Parallel requests therefore cannot
 * all pass with credits for one. The charge deletes the hold in the batch that takes the image
 * (RELEASE_HOLD_*, guarded by the take's condition); a request that charges nothing deletes it itself.
 *
 * ?1 user, ?2 now, ?3 period start, ?4 the hold's bucket, ?5 credits, ?6 its expiry, ?7 and ?8 the
 * account's holds lie strictly between these, ?9 1 when the monthly allowance pays (0: top-ups
 * only), ?10 the plan's monthly images.
 */
const HOLD_CREDITS_SQL = `INSERT INTO tool_usage (bucket, count, expires_at)
  SELECT ?4, ?5, ?6
  WHERE COALESCE((SELECT SUM(count) FROM tool_usage WHERE bucket > ?7 AND bucket < ?8 AND expires_at > ?2), 0) + ?5
    <= ?9 * MAX(0, MAX(0, ?10 + COALESCE((SELECT allowance_adjust FROM usage_periods WHERE user_id = ?1 AND period_start = ?3), 0))
                   - COALESCE((SELECT used FROM usage_periods WHERE user_id = ?1 AND period_start = ?3), 0))
     + COALESCE((SELECT SUM(remaining) FROM topups WHERE ${USABLE_TOPUP}), 0)`;
/*
 * A hold of more than one credit (a block, see takeSqlFor below) is inserted only when the block also fits one place
 * the charge can take it from: the allowance left (when it pays), or one usable top-up with the whole block left. For
 * one credit this adds nothing (credits that fit the sum fit one place), so a hold of one credit runs HOLD_CREDITS_SQL
 * as it is. The other holds are not set against one place: with the credits spread over several places, parallel holds
 * can still pass whose blocks do not all fit, and the charge of the last one then finds no place (402, its image
 * deleted, nothing taken), the same direction of failure as above.
 */
const HOLD_BLOCK_SQL = `${HOLD_CREDITS_SQL}
    AND (?9 * MAX(0, MAX(0, ?10 + COALESCE((SELECT allowance_adjust FROM usage_periods WHERE user_id = ?1 AND period_start = ?3), 0))
                   - COALESCE((SELECT used FROM usage_periods WHERE user_id = ?1 AND period_start = ?3), 0)) >= ?5
      OR EXISTS (SELECT 1 FROM topups WHERE user_id = ?1 AND refunded_at IS NULL AND remaining >= ?5 AND expires_at > ?2))`;
// Allowance batch: ?1 user, ?2 period start, ?3 plan monthly images, ?4 the hold's bucket, ?5 cache key, ?6 claim time.
const RELEASE_HOLD_ALLOWANCE_SQL = `DELETE FROM tool_usage
  WHERE bucket = ?4 AND EXISTS (SELECT 1 FROM usage_periods WHERE ${ALLOWANCE_LEFT}) AND ${OUR_LEDGER_ROW('plan', '?5', '?6')}`;
// Top-up batch: ?1 user, ?2 now (the claim time), ?3 the hold's bucket, ?4 cache key.
const RELEASE_HOLD_TOPUP_SQL = `DELETE FROM tool_usage WHERE bucket = ?3 AND EXISTS (${NEXT_TOPUP}) AND ${OUR_LEDGER_ROW('topup', '?4', '?2')}`;

/*
 * The paid mark of an AI image (RenderCharge.markAsset): its ai_assets row says what paid for it in the
 * batch that takes it, guarded by the take's condition and the row the batch labelled, like the
 * charge record and the hold release, so the mark and the take apply together or not at all.
 */
// Allowance batch: ?1 user, ?2 period start, ?3 plan monthly images, ?4 asset id, ?5 credits, ?6 cache key, ?7 claim time, ?8 its R2 key.
const MARK_ASSET_ALLOWANCE_SQL = `UPDATE ai_assets SET credits_used = ?5, charged_to = 'plan'
  WHERE id = ?4 AND owner_id = ?1 AND r2_key = ?8 AND EXISTS (SELECT 1 FROM usage_periods WHERE ${ALLOWANCE_LEFT}) AND ${OUR_LEDGER_ROW('plan', '?6', '?7')}`;
// Top-up batch: ?1 user, ?2 now (the claim time), ?3 asset id, ?4 credits, ?5 cache key, ?6 its R2 key.
const MARK_ASSET_TOPUP_SQL = `UPDATE ai_assets SET credits_used = ?4, charged_to = 'topup'
  WHERE id = ?3 AND owner_id = ?1 AND r2_key = ?6 AND EXISTS (${NEXT_TOPUP}) AND ${OUR_LEDGER_ROW('topup', '?5', '?2')}`;

/*
 * An AI image of more than one credit (a game thumbnail, AI_GAME_SIZES in src/config.ts: RenderCharge.markAsset.credits)
 * is taken as ONE block of that many images, by the PDF rule (chargeClaimedPdf): whole from the monthly allowance when
 * the block fits there, otherwise whole from the one usable top-up (oldest expiry first) that has the whole block left,
 * otherwise nothing is taken (402). It is never split between the allowance and a top-up or between two top-ups. Every
 * statement of the two take batches above is the same with the block's size in place of 1: the label, the take, the
 * count, the charge record, the hold release and the mark all test that the block fits, so they apply together or not
 * at all. A charge of one image (every card, chart and email image, and every other AI image) runs the statements above
 * exactly as they are (takeSqlFor(1)).
 */
interface TakeSql {
  labelPlan: string;
  labelPlanAi: string;
  takeAllowance: string;
  recordAllowance: string;
  releaseHoldAllowance: string;
  markAllowance: string;
  labelTopup: string;
  labelTopupAi: string;
  countTopup: string;
  recordTopup: string;
  releaseHoldTopup: string;
  markTopup: string;
  takeTopup: string;
}

const ONE_IMAGE_SQL: TakeSql = {
  labelPlan: LABEL_LEDGER_PLAN_SQL,
  labelPlanAi: LABEL_LEDGER_PLAN_AI_SQL,
  takeAllowance: TAKE_FROM_ALLOWANCE_SQL,
  recordAllowance: CHARGE_RECORD_ALLOWANCE_SQL,
  releaseHoldAllowance: RELEASE_HOLD_ALLOWANCE_SQL,
  markAllowance: MARK_ASSET_ALLOWANCE_SQL,
  labelTopup: LABEL_LEDGER_TOPUP_SQL,
  labelTopupAi: LABEL_LEDGER_TOPUP_AI_SQL,
  countTopup: COUNT_TOPUP_USE_SQL,
  recordTopup: CHARGE_RECORD_TOPUP_SQL,
  releaseHoldTopup: RELEASE_HOLD_TOPUP_SQL,
  markTopup: MARK_ASSET_TOPUP_SQL,
  takeTopup: TAKE_FROM_TOPUP_SQL,
};

/** The largest block an AI image is charged as (AI_GAME_SIZES' credits are 1 and 2). */
export const MAX_IMAGE_BLOCK = 10;
const blockSql = new Map<number, TakeSql>([[1, ONE_IMAGE_SQL]]);

/** The statements of a take of `units` images as one block (units 1: the statements above, unchanged). */
function takeSqlFor(units: number): TakeSql {
  if (!Number.isInteger(units) || units < 1 || units > MAX_IMAGE_BLOCK) throw new RangeError(`an image is charged 1 to ${MAX_IMAGE_BLOCK} images, not ${units}`);
  const known = blockSql.get(units);
  if (known) return known;
  // The block fits the allowance left (?1 user, ?2 period start, ?3 plan monthly images), or a top-up has it whole (?1 user, ?2 now).
  const fits = `user_id = ?1 AND period_start = ?2 AND used + ${units} <= MAX(0, ?3 + allowance_adjust)`;
  const next = `SELECT id FROM topups WHERE user_id = ?1 AND refunded_at IS NULL AND remaining >= ${units} AND expires_at > ?2 ORDER BY expires_at, created_at, id LIMIT 1`;
  const labelPlan = `UPDATE renders SET charged_to = 'plan'
  WHERE cache_key = ?4 AND user_id = ?1 AND created_at = ?5 AND charged_to = 'pending'
    AND EXISTS (SELECT 1 FROM usage_periods WHERE ${fits})`;
  const labelTopup = `UPDATE renders SET charged_to = 'topup'
  WHERE cache_key = ?3 AND user_id = ?1 AND created_at = ?2 AND charged_to = 'pending' AND EXISTS (${next})`;
  const sql: TakeSql = {
    labelPlan,
    labelPlanAi: `${labelPlan}
    AND ${AI_ASSET_STORED('?6', '?7')}`,
    takeAllowance: `UPDATE usage_periods SET used = used + ${units}
  WHERE ${fits} AND ${OUR_LEDGER_ROW('plan', '?4', '?5')}
  RETURNING used, MAX(0, ?3 + allowance_adjust) AS allowance, notified_90, notified_100`,
    recordAllowance: `INSERT INTO tool_usage (bucket, count, expires_at)
  SELECT ?4, 1, ?5 WHERE EXISTS (SELECT 1 FROM usage_periods WHERE ${fits}) AND ${OUR_LEDGER_ROW('plan', '?7', '?6')}
  ON CONFLICT (bucket) DO UPDATE SET count = excluded.count, expires_at = excluded.expires_at
  WHERE tool_usage.expires_at <= ?6`,
    releaseHoldAllowance: `DELETE FROM tool_usage
  WHERE bucket = ?4 AND EXISTS (SELECT 1 FROM usage_periods WHERE ${fits}) AND ${OUR_LEDGER_ROW('plan', '?5', '?6')}`,
    markAllowance: `UPDATE ai_assets SET credits_used = ?5, charged_to = 'plan'
  WHERE id = ?4 AND owner_id = ?1 AND r2_key = ?8 AND EXISTS (SELECT 1 FROM usage_periods WHERE ${fits}) AND ${OUR_LEDGER_ROW('plan', '?6', '?7')}`,
    labelTopup,
    labelTopupAi: `${labelTopup}
    AND ${AI_ASSET_STORED('?4', '?5')}`,
    countTopup: `UPDATE usage_periods SET topup_used = topup_used + ${units}
  WHERE user_id = ?1 AND period_start = ?4 AND EXISTS (${next}) AND ${OUR_LEDGER_ROW('topup', '?3', '?2')}`,
    recordTopup: `INSERT INTO tool_usage (bucket, count, expires_at)
  SELECT ?3, 1, ?4 WHERE EXISTS (${next}) AND ${OUR_LEDGER_ROW('topup', '?5', '?2')}
  ON CONFLICT (bucket) DO UPDATE SET count = excluded.count, expires_at = excluded.expires_at
  WHERE tool_usage.expires_at <= ?2`,
    releaseHoldTopup: `DELETE FROM tool_usage WHERE bucket = ?3 AND EXISTS (${next}) AND ${OUR_LEDGER_ROW('topup', '?4', '?2')}`,
    markTopup: `UPDATE ai_assets SET credits_used = ?4, charged_to = 'topup'
  WHERE id = ?3 AND owner_id = ?1 AND r2_key = ?6 AND EXISTS (${next}) AND ${OUR_LEDGER_ROW('topup', '?5', '?2')}`,
    takeTopup: `UPDATE topups SET remaining = remaining - ${units} WHERE id = (${next}) AND ${OUR_LEDGER_ROW('topup', '?3', '?2')}`,
  };
  blockSql.set(units, sql);
  return sql;
}

/*
 * PDFs: a block of ?4 images. In each batch the statements that label the ledger row and count
 * the PDF run before the statement that takes the block and test exactly its condition, so
 * inside the batch (one transaction) either all of them apply or none does - the same rule as
 * the image top-up batch above.
 */

// ?1 user, ?2 period start, ?3 plan monthly images, ?4 units.
const PDF_FITS_ALLOWANCE = 'user_id = ?1 AND period_start = ?2 AND used + ?4 <= MAX(0, ?3 + allowance_adjust)';

// ?1 user, ?2 now, ?4 units. Only a top-up with the whole block left qualifies.
const NEXT_TOPUP_FOR_BLOCK = `SELECT id FROM topups
  WHERE user_id = ?1 AND refunded_at IS NULL AND remaining >= ?4 AND expires_at > ?2
  ORDER BY expires_at, created_at, id LIMIT 1`;

/*
 * The PDF ledger row. It is claimed unpaid ('pending') before the PDF is rendered, so identical
 * requests wait for that one render instead of making their own (src/pdf/service.ts). A claim
 * takes over an expired row or a pending row whose claimant has been gone for
 * PDF_PENDING_STALE_MS, and is refused while the cache key's failure is remembered (a live
 * tool_usage row with ?14 < bucket < ?15, src/pdf/guard.ts). It is labelled 'plan' or 'topup'
 * inside the batch that takes the block. The counting statements of each batch also require
 * that label, so a block is never taken for a row this request does not hold.
 *
 * PDF_PENDING_STALE_MS is measured from the claim (created_at is the time of the claim, also
 * for a request that claims after waiting for another one) and must be longer than anything a
 * live claimant does between its claim and its charge: its remote images (all of them within
 * PDF.maxAssetDownloadMs, 60 s, of its reservation, src/pdf/assets.ts; without that deadline
 * images too large for a shared slot are downloaded again one at a time, which could take
 * minutes), the browser call (at most 75 s, CALL_TIMEOUT_MS in src/pdf/render.ts) and a few D1
 * round trips (tests/pdf-inflight.test.ts pins the sum). Taking over a live claimant only costs
 * it its charge (its batches no longer match), never a double charge.
 */
export const PDF_PENDING_STALE_MS = 180_000;
const PDF_LEDGER_STATE_SQL = 'SELECT charged_to, created_at, expires_at FROM renders WHERE cache_key = ?1';
const PDF_REMEMBERED_SQL =
  'SELECT bucket, count, expires_at FROM tool_usage WHERE bucket > ?1 AND bucket < ?2 AND expires_at > ?3 ORDER BY expires_at DESC LIMIT 1';
const CLAIM_PDF_LEDGER_SQL = `INSERT INTO renders
    (cache_key, user_id, site_id, source, template, width, height, format, bytes, r2_key, charged_to, period_start, created_at, expires_at)
  SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, 'pending', ?11, ?12, ?13
  WHERE NOT EXISTS (SELECT 1 FROM tool_usage WHERE bucket > ?14 AND bucket < ?15 AND expires_at > ?12)
  ON CONFLICT (cache_key) DO UPDATE SET
    user_id = excluded.user_id, site_id = excluded.site_id, source = excluded.source, template = excluded.template,
    width = excluded.width, height = excluded.height, format = excluded.format, bytes = excluded.bytes,
    r2_key = excluded.r2_key, charged_to = excluded.charged_to, period_start = excluded.period_start,
    created_at = excluded.created_at, expires_at = excluded.expires_at
  WHERE renders.expires_at <= excluded.created_at
     OR (renders.charged_to = 'pending' AND renders.created_at < excluded.created_at - ${PDF_PENDING_STALE_MS})
  RETURNING cache_key`;
// Releasing a claim. A row this claim inserted is deleted. A row that replaced an older one is
// expired instead (expires_at 0): the older row's PDF may still be in R2 at the same r2_key, and
// the daily cleanup removes the row and that object together. An object is never left behind
// without a row that points at it.
const RELEASE_PDF_LEDGER_SQL = "DELETE FROM renders WHERE cache_key = ?1 AND user_id = ?2 AND created_at = ?3 AND charged_to = 'pending'";
const EXPIRE_PDF_LEDGER_SQL = "UPDATE renders SET expires_at = 0 WHERE cache_key = ?1 AND user_id = ?2 AND created_at = ?3 AND charged_to = 'pending'";
// Remembers why a PDF failed; written only while this request still holds its claim, in the
// batch that then releases it, so an identical request sees either the claim or the note.
const NOTE_PDF_FAILURE_SQL = `INSERT INTO tool_usage (bucket, count, expires_at)
  SELECT ?1, ?2, ?3 WHERE EXISTS (SELECT 1 FROM renders WHERE cache_key = ?4 AND user_id = ?5 AND created_at = ?6 AND charged_to = 'pending')
  ON CONFLICT (bucket) DO UPDATE SET count = excluded.count, expires_at = excluded.expires_at`;

// Allowance batch: ?1 user, ?2 period start, ?3 plan monthly images, ?4 units, ?5 cache key, ?6 claim time, ?7 bytes.
const OUR_PDF_ROW = (label: 'plan' | 'topup', key: string, at: string): string =>
  `EXISTS (SELECT 1 FROM renders WHERE cache_key = ${key} AND user_id = ?1 AND created_at = ${at} AND charged_to = '${label}')`;
const LABEL_PDF_LEDGER_PLAN_SQL = `UPDATE renders SET charged_to = 'plan', bytes = ?7
  WHERE cache_key = ?5 AND user_id = ?1 AND created_at = ?6 AND charged_to = 'pending'
    AND EXISTS (SELECT 1 FROM usage_periods WHERE ${PDF_FITS_ALLOWANCE})`;
const COUNT_PAID_PDF_IN_ALLOWANCE_SQL = `INSERT INTO pdf_usage (user_id, period_start, pdfs, units)
  SELECT ?1, ?2, 1, ?4 WHERE EXISTS (SELECT 1 FROM usage_periods WHERE ${PDF_FITS_ALLOWANCE}) AND ${OUR_PDF_ROW('plan', '?5', '?6')}
  ON CONFLICT (user_id, period_start) DO UPDATE SET pdfs = pdfs + 1, units = units + excluded.units`;
const TAKE_PAID_BLOCK_FROM_ALLOWANCE_SQL = `UPDATE usage_periods SET used = used + ?4
  WHERE ${PDF_FITS_ALLOWANCE} AND ${OUR_PDF_ROW('plan', '?5', '?6')}
  RETURNING used, MAX(0, ?3 + allowance_adjust) AS allowance, notified_90, notified_100`;

// Top-up batch: ?1 user, ?2 now (the claim time), ?3 period start, ?4 units, ?5 cache key, ?6 bytes.
const LABEL_PDF_LEDGER_TOPUP_PAID_SQL = `UPDATE renders SET charged_to = 'topup', bytes = ?6
  WHERE cache_key = ?5 AND user_id = ?1 AND created_at = ?2 AND charged_to = 'pending' AND EXISTS (${NEXT_TOPUP_FOR_BLOCK})`;
const COUNT_PAID_BLOCK_TOPUP_USE_SQL = `UPDATE usage_periods SET topup_used = topup_used + ?4
  WHERE user_id = ?1 AND period_start = ?3 AND EXISTS (${NEXT_TOPUP_FOR_BLOCK}) AND ${OUR_PDF_ROW('topup', '?5', '?2')}`;
const COUNT_PAID_PDF_FROM_TOPUP_SQL = `INSERT INTO pdf_usage (user_id, period_start, pdfs, units)
  SELECT ?1, ?3, 1, ?4 WHERE EXISTS (${NEXT_TOPUP_FOR_BLOCK}) AND ${OUR_PDF_ROW('topup', '?5', '?2')}
  ON CONFLICT (user_id, period_start) DO UPDATE SET pdfs = pdfs + 1, units = units + excluded.units`;
const TAKE_PAID_BLOCK_FROM_TOPUP_SQL = `UPDATE topups SET remaining = remaining - ?4
  WHERE id = (${NEXT_TOPUP_FOR_BLOCK}) AND ${OUR_PDF_ROW('topup', '?5', '?2')}`;

/*
 * The further files of one PDF result that is paid as one block: a PDF toolkit split makes
 * several files and charges them all on the claim of the first (src/routes/pdf-toolkit.ts). Each
 * further file has a ledger row of its own, so the daily cleanup removes its R2 object and pdf_id
 * finds it. The rows are claimed 'pending' with the paying claim's time and period, and take the
 * paying row's label once it is paid; they never move a counter themselves.
 */
// ?1 cache key, ?2 user, ?3 source, ?4 template, ?5 bytes, ?6 r2 key, ?7 period start, ?8 claim time, ?9 expiry.
const CLAIM_PDF_PART_SQL = `INSERT INTO renders
    (cache_key, user_id, site_id, source, template, width, height, format, bytes, r2_key, charged_to, period_start, created_at, expires_at)
  VALUES (?1, ?2, NULL, ?3, ?4, 0, 0, 'pdf', ?5, ?6, 'pending', ?7, ?8, ?9)
  ON CONFLICT (cache_key) DO NOTHING
  RETURNING cache_key`;
// ?1 user, ?2 claim time, ?3 the paying row's cache key, ?4 this file's cache key.
const LABEL_PDF_PART_SQL = `UPDATE renders SET charged_to = (SELECT charged_to FROM renders WHERE cache_key = ?3 AND user_id = ?1 AND created_at = ?2)
  WHERE cache_key = ?4 AND user_id = ?1 AND created_at = ?2 AND charged_to = 'pending'
    AND EXISTS (SELECT 1 FROM renders WHERE cache_key = ?3 AND user_id = ?1 AND created_at = ?2 AND charged_to IN ('plan', 'topup'))`;

const LARGEST_TOPUP_SQL = `SELECT COALESCE(MAX(remaining), 0) AS largest FROM topups WHERE ${USABLE_TOPUP}`;
/** The credits held by the live holds of one account: ?1 range.from, ?2 range.to, ?3 now (as HOLD_CREDITS_SQL counts them). */
const HELD_UNITS_SQL = 'SELECT COALESCE(SUM(count), 0) AS held FROM tool_usage WHERE bucket > ?1 AND bucket < ?2 AND expires_at > ?3';

/**
 * A paid account inside its Paddle billing period uses that period. Everyone
 * else - Free (including a paid row whose scheduled cancellation has taken
 * effect), or a paid row whose period is stale because a renewal webhook has
 * not arrived yet - uses the UTC calendar month containing `now`.
 */
export function currentPeriod(user: Pick<QuotaUser, 'plan' | 'period_start' | 'period_end' | 'cancel_at'>, now: number): Period {
  const { period_start: start, period_end: end } = user;
  if (effectivePlanId(user, now) !== 'free' && start !== null && end !== null && start <= now && now < end) return { start, end };
  const date = new Date(now);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  return { start: Date.UTC(year, month, 1), end: Date.UTC(year, month + 1, 1) };
}

function summarize(planId: PlanId, period: Period, counters: Counters): UsageSummary {
  const plan = PLANS[planId];
  const limit = Math.max(0, plan.monthlyImages + counters.adjust);
  const remaining = Math.max(0, limit - counters.used);
  return {
    plan: plan.id,
    period_start: period.start,
    period_end: period.end,
    limit,
    used: counters.used,
    remaining,
    topup_remaining: counters.topup_remaining,
    total_remaining: remaining + counters.topup_remaining,
    cache_days: plan.cacheDays,
    watermark: plan.watermark,
  };
}

function countersStatement(db: D1Database, userId: string, period: Period, now: number): D1PreparedStatement {
  return db.prepare(COUNTERS_SQL).bind(userId, now, period.start);
}

function rowsOf<T>(results: D1Result[], index: number): T[] {
  return (results[index]?.results ?? []) as T[];
}

/** The counters query is a SELECT without FROM: it always yields exactly one row. */
function countersFrom(results: D1Result[], index: number): Counters {
  const row = rowsOf<Counters>(results, index)[0];
  if (!row) throw new Error('usage counters query returned no row');
  return row;
}

/**
 * The plan to count against at `now`. When a scheduled cancellation has taken
 * effect and Paddle's final event has not arrived, this also writes the return
 * to Free into the row, so that everything else that reads users.plan
 * (watermark, cache period, fonts, dashboard) agrees from the next request on.
 */
async function planInForce(db: D1Database, user: QuotaUser, now: number): Promise<PlanId> {
  const planId = effectivePlanId(user, now);
  if (planId === 'free' && getPlan(user.plan).id !== 'free') await run(db, SETTLE_ENDED_PLAN_SQL, user.id, now);
  return planId;
}

export async function getUsage(db: D1Database, user: QuotaUser, now: number): Promise<UsageSummary> {
  const planId = await planInForce(db, user, now);
  const period = currentPeriod(user, now);
  const result = await countersStatement(db, user.id, period, now).all<Counters>();
  return summarize(planId, period, countersFrom([result], 0));
}

export interface CreditHold {
  /** The hold's own tool_usage bucket: unique per request, strictly between range.from and range.to. */
  bucket: string;
  /** Every hold of the account lies strictly between these two. */
  range: { from: string; to: string };
  /** Credits held: 1, or the block of an AI image of more credits (HOLD_BLOCK_SQL). */
  units: number;
  /** When the hold stops counting, if nothing deletes it before. */
  expiresAt: number;
  /** false: only top-ups may pay (AI images on the Free plan), as chargeRender's option. */
  fromAllowance: boolean;
}

/**
 * Holds `hold.units` credits of the account until a charge with releaseHold takes them or
 * releaseCreditHold gives them back (HOLD_CREDITS_SQL: one statement, so parallel holds and charges
 * are decided one after the other). held false: the live holds and this one do not fit in what the
 * account could pay now, and nothing was held. The usage is read in the same batch.
 * For a block (units > 1) the batch also reads the largest usable top-up and `heldUnits`, the credits of the account's
 * live holds after the insert (without this one when it was refused), so that a refusal can tell how many are held.
 */
export async function holdCredits(
  db: D1Database,
  user: QuotaUser,
  hold: CreditHold,
  now: number,
): Promise<{ held: boolean; usage: UsageSummary; largestTopup?: number; heldUnits?: number }> {
  if (!Number.isInteger(hold.units) || hold.units < 1 || hold.units > MAX_IMAGE_BLOCK) throw new RangeError(`a hold is of 1 to ${MAX_IMAGE_BLOCK} credits, not ${hold.units}`);
  const planId = await planInForce(db, user, now);
  const period = currentPeriod(user, now);
  // A block (units > 1) must also fit one place (HOLD_BLOCK_SQL); the largest usable top-up is read with it, so that a
  // refused hold can tell credits held by other requests from a block that fits nowhere.
  const block = hold.units > 1;
  const results = await db.batch([
    db
      .prepare(block ? HOLD_BLOCK_SQL : HOLD_CREDITS_SQL)
      .bind(user.id, now, period.start, hold.bucket, hold.units, hold.expiresAt, hold.range.from, hold.range.to, hold.fromAllowance ? 1 : 0, PLANS[planId].monthlyImages),
    countersStatement(db, user.id, period, now),
    ...(block ? [db.prepare(LARGEST_TOPUP_SQL).bind(user.id, now), db.prepare(HELD_UNITS_SQL).bind(hold.range.from, hold.range.to, now)] : []),
  ]);
  const usage = summarize(planId, period, countersFrom(results, 1));
  if (!block) return { held: results[0]?.meta.changes === 1, usage };
  return {
    held: results[0]?.meta.changes === 1,
    usage,
    largestTopup: rowsOf<{ largest: number }>(results, 2)[0]?.largest ?? 0,
    heldUnits: rowsOf<{ held: number }>(results, 3)[0]?.held ?? 0,
  };
}

/** Gives a credit hold back (nothing happens when a charge already took it). */
export async function releaseCreditHold(db: D1Database, bucket: string): Promise<void> {
  await run(db, 'DELETE FROM tool_usage WHERE bucket = ?1', bucket);
}

/** Cheap pre-check before spending CPU on a render. chargeRender remains the authority. */
export async function hasQuota(db: D1Database, user: QuotaUser, now: number): Promise<boolean> {
  return (await getUsage(db, user, now)).total_remaining > 0;
}

/**
 * What a PDF can be charged against right now: the usage summary and the largest block that
 * fits in one place (the allowance left, or the fullest usable top-up). A PDF counts as at
 * least PDF.baseUnits images, so it is not rendered when the largest block is smaller.
 * `holdsTopup`: the account holds at least one usable top-up image (USABLE_TOPUP, remaining >= 1),
 * which exempts a Free account from the free brake (src/pdf/service.ts preRenderChecks).
 */
export async function pdfCapacity(db: D1Database, user: QuotaUser, now: number): Promise<{ usage: UsageSummary; largestBlock: number; holdsTopup: boolean }> {
  const usage = await getUsage(db, user, now);
  const largestTopup = (await first<{ largest: number }>(db, LARGEST_TOPUP_SQL, user.id, now))?.largest ?? 0;
  return { usage, largestBlock: Math.max(usage.remaining, largestTopup), holdsTopup: largestTopup >= 1 };
}

/**
 * PDFs charged in the current period and the images they counted as (GET /api/me usage.pdf).
 * Zero when the pdf_usage table does not exist yet (this code deployed before migration 0006):
 * the dashboard must not break over a PDF number while PDFs are off.
 */
export async function getPdfUsage(db: D1Database, user: QuotaUser, now: number): Promise<{ count: number; images: number }> {
  const period = currentPeriod(user, now);
  let row: { pdfs: number; units: number } | null;
  try {
    row = await first<{ pdfs: number; units: number }>(db, 'SELECT pdfs, units FROM pdf_usage WHERE user_id = ?1 AND period_start = ?2', user.id, period.start);
  } catch (error) {
    if (!isMissingTableError(error)) throw error;
    console.error('pdf_usage is missing: apply migration 0006_pdf.sql');
    row = null;
  }
  return { count: row?.pdfs ?? 0, images: row?.units ?? 0 };
}

type LedgerEntry = Pick<RenderCharge, 'cacheKey' | 'siteId' | 'template' | 'bytes' | 'r2Key' | 'ttlMs'> & {
  source: RenderRow['source'];
  width: number;
  height: number;
  format: RenderRow['format'];
};

/** Claims the ledger row 'pending' (CLAIM_LEDGER_SQL); `takeOverPendingBefore` null takes over no pending row. */
async function claimLedgerRow(db: D1Database, userId: string, period: Period, render: LedgerEntry, now: number, takeOverPendingBefore: number | null): Promise<boolean> {
  const claimed = await first<{ cache_key: string }>(
    db,
    CLAIM_LEDGER_SQL,
    render.cacheKey,
    userId,
    render.siteId,
    render.source,
    render.template,
    render.width,
    render.height,
    render.format,
    render.bytes,
    render.r2Key,
    period.start,
    now,
    now + render.ttlMs,
    takeOverPendingBefore,
  );
  return claimed !== null;
}

/** RenderCharge.markAsset with the R2 key the charge read (RenderCharge.r2Key): the take requires that exact row (AI_ASSET_STORED). */
type GuardedAsset = NonNullable<RenderCharge['markAsset']> & { r2Key: string };

/** `now` is the claim time: the claimed row's created_at. */
async function takeFromAllowance(
  db: D1Database,
  userId: string,
  period: Period,
  limit: number,
  cacheKey: string,
  now: number,
  record: RenderCharge['chargeRecord'],
  hold: RenderCharge['releaseHold'],
  asset: GuardedAsset | undefined,
  sql: TakeSql,
): Promise<{ taken: AllowanceRow | null; counters: Counters }> {
  const recording = record ? [db.prepare(sql.recordAllowance).bind(userId, period.start, limit, record.bucket, now + record.ttlMs, now, cacheKey)] : [];
  const releasing = hold ? [db.prepare(sql.releaseHoldAllowance).bind(userId, period.start, limit, hold, cacheKey, now)] : [];
  const marking = asset ? [db.prepare(sql.markAllowance).bind(userId, period.start, limit, asset.id, asset.credits, cacheKey, now, asset.r2Key)] : [];
  const take = 2 + recording.length + releasing.length + marking.length;
  const results = await db.batch([
    db.prepare(OPEN_PERIOD_SQL).bind(userId, period.start, period.end),
    asset
      ? db.prepare(sql.labelPlanAi).bind(userId, period.start, limit, cacheKey, now, asset.id, asset.r2Key)
      : db.prepare(sql.labelPlan).bind(userId, period.start, limit, cacheKey, now),
    ...recording,
    ...releasing,
    ...marking,
    db.prepare(sql.takeAllowance).bind(userId, period.start, limit, cacheKey, now),
    countersStatement(db, userId, period, now),
  ]);
  return { taken: rowsOf<AllowanceRow>(results, take)[0] ?? null, counters: countersFrom(results, take + 1) };
}

/** `now` is the claim time: the claimed row's created_at. */
async function takeFromTopup(
  db: D1Database,
  userId: string,
  period: Period,
  cacheKey: string,
  now: number,
  record: RenderCharge['chargeRecord'],
  hold: RenderCharge['releaseHold'],
  asset: GuardedAsset | undefined,
  sql: TakeSql,
): Promise<{ taken: boolean; counters: Counters; assetGone: boolean }> {
  const recording = record ? [db.prepare(sql.recordTopup).bind(userId, now, record.bucket, now + record.ttlMs, cacheKey)] : [];
  const releasing = hold ? [db.prepare(sql.releaseHoldTopup).bind(userId, now, hold, cacheKey)] : [];
  const marking = asset ? [db.prepare(sql.markTopup).bind(userId, now, asset.id, asset.credits, cacheKey, asset.r2Key)] : [];
  const take = 2 + recording.length + releasing.length + marking.length;
  const results = await db.batch([
    asset ? db.prepare(sql.labelTopupAi).bind(userId, now, cacheKey, asset.id, asset.r2Key) : db.prepare(sql.labelTopup).bind(userId, now, cacheKey),
    db.prepare(sql.countTopup).bind(userId, now, cacheKey, period.start),
    ...recording,
    ...releasing,
    ...marking,
    db.prepare(sql.takeTopup).bind(userId, now, cacheKey),
    countersStatement(db, userId, period, now),
    ...(asset ? [db.prepare(AI_ASSET_STORED_SQL).bind(userId, asset.id, asset.r2Key)] : []),
  ]);
  const assetGone = asset !== undefined && rowsOf<{ stored: number }>(results, take + 2)[0]?.stored !== 1;
  return { taken: results[take]?.meta.changes === 1, counters: countersFrom(results, take + 1), assetGone };
}

/** Records that a notice was sent for this allowance; true for exactly one caller per period and allowance. */
async function claimFlag(db: D1Database, sql: string, userId: string, period: Period, limit: number): Promise<boolean> {
  return (await run(db, sql, userId, period.start, limit)) === 1;
}

/**
 * claimFlag for the 90% / 100% notice, run after a committed take: the image is already charged (counted, its ledger
 * row paid, an AI image marked paid), so a D1 error here must not fail the request that paid for it. The error is
 * logged and read as "not crossed": no notice now. If the claim failed before it was written, notified_* stays below
 * the allowance, so the next take from the allowance that is still past the threshold claims it again, and the notice
 * goes out then. If the claim was written and only its answer was lost, notified_* already holds the allowance, so no
 * later take claims it and that period's notice is not sent. The claim is the only thing that sends a notice, so it is
 * never sent twice. A claim that fails on the allowance's last image has no next take from that allowance (top-ups do
 * not claim), so that period's notice is not sent either. That is always so for the 100% notice (crossed100 needs
 * used >= allowance, and no allowance take goes past the allowance) and for a 90% claim on the last image, and the log
 * line says which case it is (`lastImage`). (The take itself still throws on a D1 error: see chargeRender.)
 */
async function claimNotice(db: D1Database, sql: string, threshold: 90 | 100, userId: string, period: Period, limit: number, lastImage: boolean): Promise<boolean> {
  try {
    return await claimFlag(db, sql, userId, period, limit);
  } catch (error) {
    const after = lastImage
      ? "this charge used the allowance's last image, so no later charge tries again: if it was not claimed, it is not sent for this allowance"
      : 'if it was not, the next charge from the allowance past it tries again';
    console.error(`quota_notice_claim_failed: the ${threshold}% notice of user ${userId} may not have been claimed; ${after}:`, error instanceof Error ? error.message : error);
    return false;
  }
}

/**
 * Claims the notices a committed take made due (crossedThresholds), each with claimNotice, so nothing here throws.
 * When both are due, the 100% notice is the one that goes out (the callers pick 100 over 90). If the 100% claim does
 * not succeed then, crossed90 is reported false too: no notice now, rather than the 90% one ("You are close to your
 * image allowance") when the allowance is used up.
 */
async function claimNotices(db: D1Database, userId: string, period: Period, due: { crossed90: boolean; crossed100: boolean; limit: number; used: number }): Promise<{ crossed90: boolean; crossed100: boolean }> {
  // No allowance take goes past the allowance, so a take that reached it was the allowance's last one.
  const lastImage = due.used >= due.limit;
  const claimed90 = due.crossed90 && (await claimNotice(db, CLAIM_NOTIFIED_90_SQL, 90, userId, period, due.limit, lastImage));
  const crossed100 = due.crossed100 && (await claimNotice(db, CLAIM_NOTIFIED_100_SQL, 100, userId, period, due.limit, lastImage));
  return { crossed90: claimed90 && (crossed100 || !due.crossed100), crossed100 };
}

/**
 * Charges one image for a render that has just succeeded (an AI image of more credits, or an office file of
 * render.credits: one block of that many images, whole from the allowance or from one top-up, takeSqlFor).
 *
 *   charged         one image was taken from the allowance or a top-up and the ledger row labelled
 *                   'plan' or 'topup' (and render.chargeRecord, when given, was written,
 *                   render.releaseHold deleted and render.markAsset marked in the same batch)
 *   duplicate       an unexpired ledger row already covers this cache key (paid, or another
 *                   request's 'pending' claim), or another request took this claim over before
 *                   its take (options.takeOverPendingBefore): no charge, no record. Also an AI
 *                   image (render.markAsset) whose row, as the charge read it (id, account,
 *                   render.r2Key), is no longer stored when it is taken (deleted meanwhile,
 *                   AI_ASSET_STORED): nothing taken, the ledger row released, no record; the
 *                   caller looks at the image again and finds none
 *   quota_exceeded  nothing left; the ledger row was released again, no record
 *
 * If D1 fails after the ledger row is claimed the error propagates and the row
 * is intentionally left in place, 'pending': we cannot know whether the charge
 * committed, and removing the row could charge the customer twice for one image.
 * After a committed take only the 90% / 100% notice claims run, and a D1 error
 * there is logged, not thrown (claimNotice): the request stays 'charged'.
 *
 * options.takeOverPendingBefore (AI images with a fixed id, src/ai/service.ts): a 'pending' row
 * claimed before this time belongs to a charge that stopped before its take, and is taken over.
 * Without it (every other image) a pending row is a duplicate until it expires, as before.
 */
export async function chargeRender(
  db: D1Database,
  user: QuotaUser,
  render: RenderCharge,
  now: number,
  options: { fromAllowance?: boolean; takeOverPendingBefore?: number } = {},
): Promise<ChargeResult> {
  const planId = await planInForce(db, user, now);
  const period = currentPeriod(user, now);
  if (!(await claimLedgerRow(db, user.id, period, render, now, options.takeOverPendingBefore ?? null))) return { status: 'duplicate' };

  // fromAllowance false (AI images on the Free plan, src/ai/service.ts): only a top-up may pay.
  const asset: GuardedAsset | undefined = render.markAsset ? { ...render.markAsset, r2Key: render.r2Key } : undefined;
  // An AI image of more than one credit, or an office file (render.credits), is taken as one block of that many images
  // (takeSqlFor); every other charge, one.
  const sql = takeSqlFor(asset ? asset.credits : (render.credits ?? 1));
  if (options.fromAllowance !== false) {
    const allowance = await takeFromAllowance(db, user.id, period, PLANS[planId].monthlyImages, render.cacheKey, now, render.chargeRecord, render.releaseHold, asset, sql);
    if (allowance.taken) {
      // The take committed: from here on nothing may throw (claimNotices logs a failed claim and carries on).
      const { crossed90, crossed100 } = await claimNotices(db, user.id, period, crossedThresholds(allowance.taken));
      return { status: 'charged', chargedTo: 'plan', usage: summarize(planId, period, allowance.counters), crossed90, crossed100 };
    }
  } else {
    // The period's row holds the top-up counter (topup_used) that the take below adds to.
    await run(db, OPEN_PERIOD_SQL, user.id, period.start, period.end);
  }

  const topup = await takeFromTopup(db, user.id, period, render.cacheKey, now, render.chargeRecord, render.releaseHold, asset, sql);
  const usage = summarize(planId, period, topup.counters);
  if (topup.taken) return { status: 'charged', chargedTo: 'topup', usage, crossed90: false, crossed100: false };

  // Nothing taken. The row is still this claim's (released: nothing was left), or another request
  // took it over (only with takeOverPendingBefore) and is charging the image itself.
  if ((await run(db, RELEASE_LEDGER_SQL, render.cacheKey, user.id, now)) === 0) return { status: 'duplicate' };
  // An AI image deleted after this charge read it (AI_ASSET_STORED): not a lack of credit, so no 402 (which would
  // delete the image and tell the customer to buy credits). The caller looks again, finds no image and makes a new one.
  if (topup.assetGone) return { status: 'duplicate' };
  return { status: 'quota_exceeded', usage };
}

/*
 * Charge once (email images, src/lib/images.ts): an image that was charged once and whose stored
 * copy expired is rendered and stored again without a new charge while that charge is remembered
 * (EMAIL_FIELDS.chargeMemoryDays, written by chargeRender's take batches from
 * RenderCharge.chargeRecord, read by src/lib/open-fields.ts hasEmailCharge). The copy still gets a ledger row, so
 * the daily cleanup deletes its R2 object with the row and an identical request meanwhile is a
 * duplicate, but with charged_to 'none' and without moving any counter. It is claimed by the
 * same rule as CLAIM_LEDGER_SQL: a new row, or the takeover of an expired one.
 */
const CLAIM_UNCHARGED_LEDGER_SQL = `INSERT INTO renders
    (cache_key, user_id, site_id, source, template, width, height, format, bytes, r2_key, charged_to, period_start, created_at, expires_at)
  VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, 'none', ?11, ?12, ?13)
  ON CONFLICT (cache_key) DO UPDATE SET
    user_id = excluded.user_id, site_id = excluded.site_id, source = excluded.source, template = excluded.template,
    width = excluded.width, height = excluded.height, format = excluded.format, bytes = excluded.bytes,
    r2_key = excluded.r2_key, charged_to = excluded.charged_to, period_start = excluded.period_start,
    created_at = excluded.created_at, expires_at = excluded.expires_at
  WHERE renders.expires_at <= excluded.created_at
  RETURNING cache_key`;

/**
 * Records a render that is not charged because the image was paid for before (see above).
 *
 *   recorded   the ledger row is this render's: store the image, nothing was taken
 *   duplicate  an unexpired ledger row already covers this cache key, as for chargeRender
 */
export async function recordUnchargedRender(db: D1Database, user: QuotaUser, render: RenderCharge, now: number): Promise<'recorded' | 'duplicate'> {
  const period = currentPeriod(user, now);
  const claimed = await first<{ cache_key: string }>(
    db,
    CLAIM_UNCHARGED_LEDGER_SQL,
    render.cacheKey,
    user.id,
    render.siteId,
    render.source,
    render.template,
    render.width,
    render.height,
    render.format,
    render.bytes,
    render.r2Key,
    period.start,
    now,
    now + render.ttlMs,
  );
  return claimed !== null ? 'recorded' : 'duplicate';
}

function crossedThresholds(taken: AllowanceRow): { crossed90: boolean; crossed100: boolean; limit: number; used: number } {
  const { used, allowance: limit, notified_90: notified90, notified_100: notified100 } = taken;
  return { crossed90: notified90 < limit && used * 10 >= limit * 9, crossed100: notified100 < limit && used >= limit, limit, used };
}

/** What a PDF claim records before the PDF exists; the bytes are filled in when it is paid. */
export type PdfClaimInput = Omit<PdfCharge, 'bytes' | 'units'> & { bytes?: number };

/** A ledger row this request holds 'pending', created at the request's time. */
export interface PdfClaim {
  cacheKey: string;
  userId: string;
  createdAt: number;
  planId: PlanId;
  period: Period;
  /** The claim replaced an older row (expired, or pending and abandoned): releasing it expires it instead of deleting it. */
  tookOver: boolean;
}

/** The ledger row of a PDF as a claim sees it: whether it is paid, and for how long. */
export interface PdfLedgerState {
  charged_to: 'plan' | 'topup' | 'pending';
  created_at: number;
  expires_at: number;
}

/** A tool_usage row that remembers why a PDF failed (written by releasePdfClaim; meaning in src/pdf/guard.ts). */
export interface PdfFailureNote {
  bucket: string;
  count: number;
  expiresAt: number;
}

/** The tool_usage buckets strictly between `from` and `to`: one cache key's remembered failure. */
export interface PdfFailureRange {
  from: string;
  to: string;
}

export interface PdfRememberedRow {
  bucket: string;
  count: number;
  expires_at: number;
}

export type PdfClaimResult =
  | { status: 'claimed'; claim: PdfClaim }
  /** Another request holds the cache key: the row is paid, or pending and its claimant not gone. */
  | { status: 'held'; ledger: PdfLedgerState }
  /** The cache key's failure is remembered (a live row in the range): nothing is claimed while it lasts. */
  | { status: 'remembered'; row: PdfRememberedRow };

const NO_RANGE: PdfFailureRange = { from: '', to: '' };

/** True when this row keeps a claim at `now` from taking it over (the complement of the claim's ON CONFLICT ... WHERE). */
function holdsCacheKey(row: PdfLedgerState, now: number): boolean {
  return row.expires_at > now && (row.charged_to !== 'pending' || row.created_at >= now - PDF_PENDING_STALE_MS);
}

/**
 * Claims the ledger row of a PDF before it is rendered (see the module comment). The state
 * before the claim, the remembered failure and the claim itself are one batch, so they see one
 * snapshot: an identical request finds either this claim, the PDF paid, or the failure note
 * that the claimant wrote when it released the row.
 */
export async function claimPdf(
  db: D1Database,
  user: QuotaUser,
  pdf: PdfClaimInput,
  now: number,
  unlessRemembered: PdfFailureRange = NO_RANGE,
): Promise<PdfClaimResult> {
  const planId = await planInForce(db, user, now);
  const period = currentPeriod(user, now);
  const { from, to } = unlessRemembered;
  const results = await db.batch([
    db.prepare(PDF_LEDGER_STATE_SQL).bind(pdf.cacheKey),
    db.prepare(PDF_REMEMBERED_SQL).bind(from, to, now),
    db
      .prepare(CLAIM_PDF_LEDGER_SQL)
      .bind(pdf.cacheKey, user.id, pdf.siteId, pdf.source, pdf.template, 0, 0, 'pdf', pdf.bytes ?? 0, pdf.r2Key, period.start, now, now + pdf.ttlMs, from, to),
  ]);
  const before = rowsOf<PdfLedgerState>(results, 0)[0] ?? null;
  const remembered = rowsOf<PdfRememberedRow>(results, 1)[0] ?? null;
  if (rowsOf(results, 2).length === 1) {
    return { status: 'claimed', claim: { cacheKey: pdf.cacheKey, userId: user.id, createdAt: now, planId, period, tookOver: before !== null } };
  }
  if (before !== null && holdsCacheKey(before, now)) return { status: 'held', ledger: before };
  if (remembered !== null) return { status: 'remembered', row: remembered };
  throw new Error(`PDF ledger claim of ${pdf.cacheKey}: neither claimed, held nor remembered`);
}

/**
 * What a claim would find, read only: another request holds the cache key, its failure is
 * remembered, or it can be claimed ('free'). Requests that wait for an identical request look
 * with this and send the claim (a write) only when it can succeed.
 */
export async function peekPdfClaim(
  db: D1Database,
  cacheKey: string,
  now: number,
  unlessRemembered: PdfFailureRange = NO_RANGE,
): Promise<Exclude<PdfClaimResult, { status: 'claimed' }> | { status: 'free' }> {
  const results = await db.batch([db.prepare(PDF_LEDGER_STATE_SQL).bind(cacheKey), db.prepare(PDF_REMEMBERED_SQL).bind(unlessRemembered.from, unlessRemembered.to, now)]);
  const ledger = rowsOf<PdfLedgerState>(results, 0)[0] ?? null;
  const remembered = rowsOf<PdfRememberedRow>(results, 1)[0] ?? null;
  if (ledger !== null && holdsCacheKey(ledger, now)) return { status: 'held', ledger };
  if (remembered !== null) return { status: 'remembered', row: remembered };
  return { status: 'free' };
}

/**
 * Releases a claim that ends without a paid PDF, optionally remembering why (the note is
 * written only if the claim is still this request's, in the same batch). True when the claim
 * was still held; false when another request had taken it over.
 */
export async function releasePdfClaim(db: D1Database, claim: PdfClaim, note?: PdfFailureNote): Promise<boolean> {
  const release = db.prepare(claim.tookOver ? EXPIRE_PDF_LEDGER_SQL : RELEASE_PDF_LEDGER_SQL).bind(claim.cacheKey, claim.userId, claim.createdAt);
  const statements = note
    ? [db.prepare(NOTE_PDF_FAILURE_SQL).bind(note.bucket, note.count, note.expiresAt, claim.cacheKey, claim.userId, claim.createdAt), release]
    : [release];
  const results = await db.batch(statements);
  return results[statements.length - 1]?.meta.changes === 1;
}

export type PdfChargeResult = Exclude<ChargeResult, { status: 'duplicate' }> | { status: 'lost' };

/**
 * Charges a claimed PDF that has just been rendered, as one block of `pdf.units` images (see
 * the module comment):
 *
 *   charged         the block was taken from the allowance or from one top-up; the row is paid
 *   quota_exceeded  no single place has the whole block left; nothing was taken, the claim is
 *                   released and `onExceeded` remembered
 *   lost            the claim had been taken over by another request (this one took longer than
 *                   PDF_PENDING_STALE_MS); nothing was taken
 */
export async function chargeClaimedPdf(
  db: D1Database,
  claim: PdfClaim,
  pdf: { units: number; bytes: number },
  onExceeded?: PdfFailureNote,
): Promise<PdfChargeResult> {
  if (!Number.isInteger(pdf.units) || pdf.units < 1) throw new RangeError('a PDF must be charged a positive whole number of images');
  const { userId, period, planId, cacheKey, createdAt: now } = claim;
  const limit = PLANS[planId].monthlyImages;
  const allowance = await db.batch([
    db.prepare(OPEN_PERIOD_SQL).bind(userId, period.start, period.end),
    db.prepare(LABEL_PDF_LEDGER_PLAN_SQL).bind(userId, period.start, limit, pdf.units, cacheKey, now, pdf.bytes),
    db.prepare(COUNT_PAID_PDF_IN_ALLOWANCE_SQL).bind(userId, period.start, limit, pdf.units, cacheKey, now),
    db.prepare(TAKE_PAID_BLOCK_FROM_ALLOWANCE_SQL).bind(userId, period.start, limit, pdf.units, cacheKey, now),
    countersStatement(db, userId, period, now),
  ]);
  const taken = rowsOf<AllowanceRow>(allowance, 3)[0];
  if (taken) {
    // The block is paid: a failed notice claim is logged and does not fail the PDF (claimNotices).
    const { crossed90, crossed100 } = await claimNotices(db, userId, period, crossedThresholds(taken));
    return { status: 'charged', chargedTo: 'plan', usage: summarize(planId, period, countersFrom(allowance, 4)), crossed90, crossed100 };
  }

  const topup = await db.batch([
    db.prepare(LABEL_PDF_LEDGER_TOPUP_PAID_SQL).bind(userId, now, period.start, pdf.units, cacheKey, pdf.bytes),
    db.prepare(COUNT_PAID_BLOCK_TOPUP_USE_SQL).bind(userId, now, period.start, pdf.units, cacheKey),
    db.prepare(COUNT_PAID_PDF_FROM_TOPUP_SQL).bind(userId, now, period.start, pdf.units, cacheKey),
    db.prepare(TAKE_PAID_BLOCK_FROM_TOPUP_SQL).bind(userId, now, period.start, pdf.units, cacheKey),
    countersStatement(db, userId, period, now),
  ]);
  const usage = summarize(planId, period, countersFrom(topup, 4));
  if (topup[3]?.meta.changes === 1) return { status: 'charged', chargedTo: 'topup', usage, crossed90: false, crossed100: false };

  return (await releasePdfClaim(db, claim, onExceeded)) ? { status: 'quota_exceeded', usage } : { status: 'lost' };
}

/**
 * Claims and charges a PDF in one go, as one block of `pdf.units` images. Same results and the
 * same ledger guarantees as chargeRender:
 *
 *   charged         the block was taken from the allowance or from one top-up
 *   duplicate       a ledger row already covers this cache key (paid, or another request's
 *                   pending claim): no charge
 *   quota_exceeded  no single place has the whole block left; nothing was taken
 *
 * src/pdf/service.ts claims before rendering instead (claimPdf, then chargeClaimedPdf).
 */
export async function chargePdf(db: D1Database, user: QuotaUser, pdf: PdfCharge, now: number): Promise<ChargeResult> {
  if (!Number.isInteger(pdf.units) || pdf.units < 1) throw new RangeError('a PDF must be charged a positive whole number of images');
  const claimed = await claimPdf(db, user, pdf, now);
  if (claimed.status !== 'claimed') return { status: 'duplicate' };
  const result = await chargeClaimedPdf(db, claimed.claim, pdf);
  return result.status === 'lost' ? { status: 'duplicate' } : result;
}

/** A further file of a result paid on another claim (see CLAIM_PDF_PART_SQL). */
export type PdfPart = Pick<PdfCharge, 'cacheKey' | 'source' | 'template' | 'bytes' | 'r2Key' | 'ttlMs'>;

/**
 * Claims the ledger rows of the further files of `claim`'s result, 'pending', in one batch.
 * Throws when a row of that cache key exists already (the rows that were inserted stay pending
 * for releasePdfParts).
 */
export async function claimPdfParts(db: D1Database, claim: PdfClaim, parts: readonly PdfPart[]): Promise<void> {
  if (parts.length === 0) return;
  const results = await db.batch(
    parts.map((part) =>
      db
        .prepare(CLAIM_PDF_PART_SQL)
        .bind(part.cacheKey, claim.userId, part.source, part.template, part.bytes, part.r2Key, claim.period.start, claim.createdAt, claim.createdAt + part.ttlMs),
    ),
  );
  const claimed = results.filter((result) => (result.results ?? []).length === 1).length;
  if (claimed !== parts.length) throw new Error(`PDF ledger: ${parts.length - claimed} of ${parts.length} further files of ${claim.cacheKey} were not claimed`);
}

/** After `claim` was paid: its further files take its label. Returns how many did (none when it is not paid). */
export async function labelPdfParts(db: D1Database, claim: PdfClaim, cacheKeys: readonly string[]): Promise<number> {
  if (cacheKeys.length === 0) return 0;
  const results = await db.batch(cacheKeys.map((key) => db.prepare(LABEL_PDF_PART_SQL).bind(claim.userId, claim.createdAt, claim.cacheKey, key)));
  return results.reduce((total, result) => total + (result.meta.changes ?? 0), 0);
}

/** Deletes the still-pending rows of further files whose result was not paid. */
export async function releasePdfParts(db: D1Database, claim: PdfClaim, cacheKeys: readonly string[]): Promise<void> {
  if (cacheKeys.length === 0) return;
  await db.batch(cacheKeys.map((key) => db.prepare(RELEASE_PDF_LEDGER_SQL).bind(key, claim.userId, claim.createdAt)));
}

export function readPdfLedger(db: D1Database, userId: string, cacheKey: string): Promise<PdfLedgerState | null> {
  return first<PdfLedgerState>(db, 'SELECT charged_to, created_at, expires_at FROM renders WHERE cache_key = ?1 AND user_id = ?2', cacheKey, userId);
}

/**
 * Records a purchased top-up. Idempotent on the payment id, so a redelivered
 * webhook cannot credit twice. False when it already existed. `transactionId` is
 * a Paddle transaction (txn_...) or a Whop payment (pay_...); the column keeps its
 * name topups.paddle_transaction_id for both (src/types.ts TopupRow).
 */
export async function creditTopup(db: D1Database, credit: TopupCredit): Promise<boolean> {
  if (!Number.isInteger(credit.images) || credit.images <= 0) {
    throw new RangeError('top-up images must be a positive integer');
  }
  const inserted = await first<{ id: string }>(
    db,
    `INSERT INTO topups (id, user_id, paddle_transaction_id, images, remaining, created_at, expires_at)
     VALUES (?1, ?2, ?3, ?4, ?4, ?5, ?6)
     ON CONFLICT (paddle_transaction_id) DO NOTHING
     RETURNING id`,
    randomId('tu'),
    credit.userId,
    credit.transactionId,
    credit.images,
    credit.now,
    credit.now + TOPUP.validDays * DAY_MS,
  );
  return inserted !== null;
}

/**
 * Records a purchased top-up that was refunded (or lost to a dispute) before its payment was
 * credited: Whop does not deliver in order, so a refund can come first. The row is born with
 * refunded_at set, so it is never usable, and it holds the payment id, so a redelivered payment
 * still cannot credit it. False when the payment already has a top-up. Whop only (src/billing/whop.ts).
 */
export async function creditRefundedTopup(db: D1Database, credit: TopupCredit): Promise<boolean> {
  if (!Number.isInteger(credit.images) || credit.images <= 0) {
    throw new RangeError('top-up images must be a positive integer');
  }
  const inserted = await first<{ id: string }>(
    db,
    `INSERT INTO topups (id, user_id, paddle_transaction_id, images, remaining, created_at, expires_at, refunded_at)
     VALUES (?1, ?2, ?3, ?4, ?4, ?5, ?6, ?5)
     ON CONFLICT (paddle_transaction_id) DO NOTHING
     RETURNING id`,
    randomId('tu'),
    credit.userId,
    credit.transactionId,
    credit.images,
    credit.now,
    credit.now + TOPUP.validDays * DAY_MS,
  );
  return inserted !== null;
}

/**
 * Stops a refunded top-up from being used. `remaining` is kept as the audit trail. False if unknown
 * or already refunded. `transactionId` is the payment id the top-up was credited under (txn_... or pay_...).
 */
export async function markTopupRefunded(db: D1Database, transactionId: string, now: number): Promise<boolean> {
  const changes = await run(
    db,
    'UPDATE topups SET refunded_at = ?1 WHERE paddle_transaction_id = ?2 AND refunded_at IS NULL',
    now,
    transactionId,
  );
  return changes === 1;
}

/**
 * Stored images, newest first; `limit` is clamped to 1..100. Stored PDFs are not listed, nor an AI
 * image whose charge has not completed (its row still 'pending'): /i/ai/ does not serve it
 * (src/ai/storage.ts servedSql), and it is listed once it is charged. Every other image as before.
 */
export function listRecentRenders(db: D1Database, userId: string, limit: number): Promise<ImageRenderRow[]> {
  const capped = Math.min(Math.max(Math.trunc(limit) || 1, 1), MAX_RECENT_RENDERS);
  return all<ImageRenderRow>(
    db,
    "SELECT * FROM renders WHERE user_id = ?1 AND format <> 'pdf' AND NOT (charged_to = 'pending' AND r2_key LIKE 'ai/%') ORDER BY created_at DESC, cache_key LIMIT ?2",
    userId,
    capped,
  );
}
