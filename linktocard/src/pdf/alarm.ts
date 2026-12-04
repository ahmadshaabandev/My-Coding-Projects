/**
 * Hourly alarm on Browser Run time, run by the hourly cron (src/index.ts scheduled(); hourly since the owner's
 * decision of 2026-12-01, daily at 03:17 UTC before): when the browser time of all PDF renders of the last 24 hours
 * is over the budget, SUPPORT_EMAIL gets one email, at most once every PDF.budgetAlarmEveryHours (6) hours (the
 * owner's decision of 2026-12-04; once per UTC hour before), that names the accounts that used the most of it
 * (account id, plan, minutes; no email address). The time of each attempt is the larger of
 * browser_usage.browser_ms (X-Browser-Ms-Used) and wall_ms (the measured length of the call).
 * Browser Run answers PDF quick actions with X-Browser-Ms-Used: 0 (seen on staging, 2026-11-25),
 * and reports nothing for timeouts and 5xx answers, so the measured length is what counts in
 * practice; it is an upper bound of the browser time.
 *
 * The budget is PDF_DAILY_BROWSER_MS_BUDGET (milliseconds) when it is set to a positive whole
 * number, otherwise PDF.dailyBrowserMsBudget. "Once every 6 hours" is one atomic D1 row (tool_usage, bucket
 * "pdf-budget-alarm", expires_at = the start of the UTC hour PDF.budgetAlarmEveryHours after the hour of the email
 * it allowed): a run claims it when there is no such row or it has expired; only the run that claims it, or a later
 * hourly run retrying that claim under its key (below), sends. Every retry first moves expires_at to 6 hours past its
 * own hour (and gives it back if it clearly did not go out), so after an email at 07:17 UTC the next can go at 13:17 UTC at the earliest, whatever the
 * cron's seconds of jitter. The row's count is the claim time in ms: negative while the email is not known to have
 * gone out, positive once it has. The Resend Idempotency-Key is "pdf-budget-<env>-<claim time>", one per claim. Resend
 * keeps a key for 24 hours; a request that repeats a key it has seen with another payload answers 409
 * invalid_idempotent_request, one whose key is still in flight 409 concurrent_idempotent_requests.
 *   - Resend took it (2xx): the row is confirmed.
 *   - Resend answers 409 invalid_idempotent_request (a retry, and an earlier attempt under the key went out): confirmed,
 *     nothing sent twice; the retry gives back the hour it took (it did not go out).
 *   - A clear refusal of a first try (a 4xx other than 409, including 429; or no RESEND_API_KEY): nothing was sent; the
 *     row is removed and the next hourly run claims again, under a new key. A retry that is refused gives back its hour
 *     and stays pending (an earlier attempt's outcome is still not known); the next hour tries again.
 *   - No clear answer (the 10 s timeout, a network error, a 5xx, 409 concurrent_idempotent_requests), or a Worker
 *     stopped between the claim and the send: the email may or may not have gone out. The row stays pending, and the
 *     next hourly run that finds the last 24 hours still over the budget retries under the claim's key, until the row
 *     expires (then a new claim). A retry first takes its hour by moving expires_at to 6 hours past it, only if the
 *     row still holds what it read (one retry at a time; another in the same hour only after a refused one gave its
 *     hour back); the row then outlasts the attempt by 6 hours unless its answer shows it did not go out. If an
 *     earlier attempt went out, Resend answers 409 and nothing arrives twice (within Resend's 24 hours: a claim whose
 *     retries get no clear answer for more than a day could deliver a second copy, at least 24 hours after the first);
 *     if none did, this one goes out. So no email is sent twice within 6 hours, an alert that stays due is retried
 *     every hour, and the next email waits 6 hours from the last attempt that may have gone out (an attempt without a
 *     clear answer counts as one that may have).
 */
import { DAY_MS, PDF } from '../config';
import { all, first, isMissingColumnError, isMissingTableError, run } from '../db/client';
import { sendEmail, type EmailContent } from '../lib/email';
import type { Env } from '../types';

export const PDF_BUDGET_ALARM_SUBJECT = 'Link To Card: PDF browser time over budget';
/** Accounts the email names, by browser time in the 24 hours. */
export const BUDGET_ALARM_TOP_ACCOUNTS = 5;
const HOUR_MS = 60 * 60 * 1000;
/** The one row that allows an email (see the header): it lasts until the hour the next email may go. */
const ALARM_BUCKET = 'pdf-budget-alarm';
/** ?1 bucket, ?2 now, ?3 until: inserted as pending (count -now), or taken over once expired; 1 change = this run may send. */
const CLAIM_ALARM_SQL =
  'INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, -?2, ?3) ON CONFLICT (bucket) DO UPDATE SET count = excluded.count, expires_at = excluded.expires_at WHERE tool_usage.expires_at <= ?2';
/** The claim's email went out (or Resend says its key was used): ?1 bucket, ?2 claim time, ?3 the row lasts at least until. */
const CONFIRM_ALARM_SQL = 'UPDATE tool_usage SET count = ?2, expires_at = MAX(expires_at, ?3) WHERE bucket = ?1 AND count = -?2';
/**
 * A retry takes its hour: ?1 bucket, ?2 claim time, ?3 6 hours past this hour, ?4 the hold this run read; 1 change =
 * this run retries. `expires_at = ?4` stops a run whose row changed since it read it (another run's retry moved it, or
 * gave its hour back), so a give-back below restores the hold before this retry and nothing else; `?4 < ?3` stops a run
 * that read the row after this hour's retry of another run had already taken it (that hour is taken).
 */
const RETRY_ALARM_SQL = 'UPDATE tool_usage SET expires_at = ?3 WHERE bucket = ?1 AND count = -?2 AND expires_at = ?4 AND ?4 < ?3';
/**
 * A retry that clearly did not go out (409 invalid_idempotent_request, or a clear refusal) gives back the hour it took:
 * ?1 bucket, ?2 claim time, ?3 the until it set, ?4 the hold before it, ?5 the new count (claim time to confirm, -claim
 * time to stay pending). The hold before it covers every earlier attempt that may have gone out.
 */
const GIVE_BACK_ALARM_SQL = 'UPDATE tool_usage SET count = ?5, expires_at = ?4 WHERE bucket = ?1 AND count = -?2 AND expires_at = ?3';

/** Browser time of the browser_usage rows a query selects: per row the larger of reported and measured. */
export const BROWSER_MS_SQL = 'COALESCE(SUM(MAX(COALESCE(browser_ms, 0), COALESCE(wall_ms, 0))), 0)';
/** Rows whose browser time Browser Run did not report (no header, or 0). */
export const UNREPORTED_SQL = 'COUNT(*) - COUNT(NULLIF(browser_ms, 0))';

export interface PdfBudgetReport {
  browserMs: number;
  budgetMs: number;
  /** Render attempts that reached the browser in the last 24 hours, and how many returned a PDF. */
  attempts: number;
  pdfs: number;
  /** Attempts Browser Run reported no time for (no header, or 0); their measured length counts. */
  unreported: number;
  /** The accounts with the most browser time in the 24 hours, most first: read only when an email is sent, null if that read failed. */
  topAccounts: AccountBrowserTime[] | null;
  /**
   * over the budget; sent = this run's email went out; alreadySent = the 6-hour row is held: an attempt that went out,
   * or may have (no clear answer), within PDF.budgetAlarmEveryHours hours (Resend may have said so with a 409), or a
   * claim or retry of this hour is pending;
   * retried = this run sent again, under its claim's key, an email whose outcome was not known.
   */
  over: boolean;
  sent: boolean;
  alreadySent: boolean;
  retried: boolean;
}

/** One account's browser time in the 24 hours, from browser_usage grouped by user_id. */
export interface AccountBrowserTime {
  userId: string;
  /** The plans recorded with its renders (browser_usage.plan; "free_topup" is Free while it held top-up images), comma-separated. */
  plan: string;
  browserMs: number;
  attempts: number;
}

/** PDF_DAILY_BROWSER_MS_BUDGET when it is a positive whole number, else the default. */
export function dailyBudgetMs(env: Pick<Env, 'PDF_DAILY_BROWSER_MS_BUDGET'>): number {
  const raw = env.PDF_DAILY_BROWSER_MS_BUDGET?.trim() ?? '';
  const value = /^\d+$/.test(raw) ? Number(raw) : 0;
  return value > 0 ? value : PDF.dailyBrowserMsBudget;
}

function minutes(ms: number): string {
  return `${(ms / 60_000).toFixed(1)} minutes`;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** "free with top-up images" for the internal browser_usage.plan value of a Free render made while the account held one. */
function planLabel(plans: string): string {
  return plans
    .split(',')
    .map((plan) => (plan === 'free_topup' ? 'free with top-up images' : plan))
    .join(' and ');
}

function topAccountsText(accounts: AccountBrowserTime[] | null): string {
  if (accounts === null) return 'The accounts with the most browser time could not be read this time; they are in the browser_usage table.';
  if (accounts.length === 0) return 'No account used browser time in these 24 hours: all of it was used without an account (the free tools, or accounts deleted since).';
  const lines = accounts.map(
    (account, i) => `${i + 1}. ${account.userId} (${planLabel(account.plan)}): ${minutes(account.browserMs)}, ${account.attempts} render ${account.attempts === 1 ? 'attempt' : 'attempts'}`,
  );
  return `The ${accounts.length === 1 ? 'account' : `${accounts.length} accounts`} with the most browser time in these 24 hours (account id, plan when the PDFs were made): ${lines.join('; ')}.`;
}

export function budgetAlarmEmail(
  report: Pick<PdfBudgetReport, 'browserMs' | 'budgetMs' | 'attempts' | 'pdfs'> & Partial<Pick<PdfBudgetReport, 'unreported' | 'topAccounts'>>,
  now: number,
  environment = '',
): EmailContent {
  const where = environment ? ` on ${environment}` : '';
  const unreported = report.unreported
    ? ` For ${report.unreported} of the attempts Browser Run reported no browser time (it reports 0 for PDFs, and nothing for timeouts and errors); the measured length of the call is counted instead.`
    : '';
  const paragraphs = [
    `In the 24 hours up to ${new Date(now).toISOString()}, PDF rendering${where} used ${minutes(report.browserMs)} of Browser Run time. The daily budget is ${minutes(report.budgetMs)}.`,
    `PDFs: ${report.pdfs} (from ${report.attempts} render attempts that reached the browser).${unreported}`,
    ...(report.topAccounts !== undefined ? [topAccountsText(report.topAccounts)] : []),
    `Per-account and per-source numbers are in the browser_usage table. The budget is the Worker variable PDF_DAILY_BROWSER_MS_BUDGET (milliseconds). This alert is checked every hour and sent at most once every ${PDF.budgetAlarmEveryHours} hours while the last 24 hours are over the budget.`,
  ];
  return {
    subject: PDF_BUDGET_ALARM_SUBJECT,
    text: `${paragraphs.join('\n\n')}\n`,
    html:
      '<!doctype html><html lang="en"><head><meta charset="utf-8"></head><body style="font-family:sans-serif;font-size:15px;line-height:1.5;color:#111827">' +
      paragraphs.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join('') +
      '</body></html>',
  };
}

// The accounts with the most browser time in the window (?1, ?2], from browser_usage grouped by user_id; rows without an
// account (the free tools, deleted accounts) are left out. The plan is the plans recorded with the rows (migration 0007),
// else "not recorded, now <the account's plan>"; the variant without the column has only the latter.
const topAccountsSql = (plan: string): string => `SELECT b.user_id AS user_id, ${plan} AS plan, ${BROWSER_MS_SQL} AS ms, COUNT(*) AS attempts
  FROM browser_usage AS b LEFT JOIN users AS u ON u.id = b.user_id
  WHERE b.created_at > ?1 AND b.created_at <= ?2 AND b.user_id IS NOT NULL
  GROUP BY b.user_id ORDER BY ms DESC, b.user_id LIMIT ?3`;
const TOP_ACCOUNTS_SQL = topAccountsSql("COALESCE(GROUP_CONCAT(DISTINCT b.plan), 'not recorded, now ' || u.plan, 'unknown')");
const TOP_ACCOUNTS_BEFORE_0007_SQL = topAccountsSql("COALESCE('not recorded, now ' || u.plan, 'unknown')");

/** The BUDGET_ALARM_TOP_ACCOUNTS accounts with the most browser time in the 24 hours up to `now`. */
export async function topBrowserAccounts(db: D1Database, now: number): Promise<AccountBrowserTime[]> {
  type Row = { user_id: string; plan: string; ms: number; attempts: number };
  const rows = await all<Row>(db, TOP_ACCOUNTS_SQL, now - DAY_MS, now, BUDGET_ALARM_TOP_ACCOUNTS).catch((error: unknown) => {
    if (!isMissingColumnError(error)) throw error;
    return all<Row>(db, TOP_ACCOUNTS_BEFORE_0007_SQL, now - DAY_MS, now, BUDGET_ALARM_TOP_ACCOUNTS);
  });
  return rows.map((row) => ({ userId: row.user_id, plan: row.plan, browserMs: row.ms, attempts: row.attempts }));
}

export async function runPdfBudgetAlarm(env: Env, now: number): Promise<PdfBudgetReport> {
  let totals: { ms: number; attempts: number; pdfs: number; unreported: number } | null;
  try {
    totals = await first<{ ms: number; attempts: number; pdfs: number; unreported: number }>(
      env.DB,
      `SELECT ${BROWSER_MS_SQL} AS ms, COUNT(*) AS attempts, COUNT(pages) AS pdfs, ${UNREPORTED_SQL} AS unreported
       FROM browser_usage WHERE created_at > ?1 AND created_at <= ?2`,
      now - DAY_MS,
      now,
    );
  } catch (error) {
    // Deployed before migration 0006: no PDF has been rendered, so there is nothing to report.
    if (!isMissingTableError(error)) throw error;
    console.error('browser_usage is missing: apply migration 0006_pdf.sql');
    totals = null;
  }
  const report: PdfBudgetReport = {
    browserMs: totals?.ms ?? 0,
    budgetMs: dailyBudgetMs(env),
    attempts: totals?.attempts ?? 0,
    pdfs: totals?.pdfs ?? 0,
    unreported: totals?.unreported ?? 0,
    topAccounts: [],
    over: false,
    sent: false,
    alreadySent: false,
    retried: false,
  };
  report.over = report.browserMs > report.budgetMs;
  if (!report.over) return report;

  const hour = Math.floor(now / HOUR_MS);
  const until = (hour + PDF.budgetAlarmEveryHours) * HOUR_MS;
  let claimAt = now;
  /** For a retry: the row's hold before this retry moved it. */
  let heldUntil = until;
  if ((await run(env.DB, CLAIM_ALARM_SQL, ALARM_BUCKET, now, until)) !== 1) {
    // Held. A claim of an earlier hour whose email is not known to have gone out is sent again under its key.
    const held = await first<{ count: number; expires_at: number }>(env.DB, 'SELECT count, expires_at FROM tool_usage WHERE bucket = ?1 AND expires_at > ?2', ALARM_BUCKET, now);
    if (!held || held.count >= 0 || Math.floor(-held.count / HOUR_MS) >= hour) return { ...report, alreadySent: true };
    claimAt = -held.count;
    heldUntil = held.expires_at;
    // Take this hour's retry: the row now lasts 6 hours past this attempt, which may go out. One run at a time.
    if ((await run(env.DB, RETRY_ALARM_SQL, ALARM_BUCKET, claimAt, until, heldUntil)) !== 1) return { ...report, alreadySent: true };
    report.retried = true;
  }

  report.topAccounts = await topBrowserAccounts(env.DB, now).catch((error: unknown) => {
    // The email still goes out with the totals, and says the accounts could not be read.
    console.error('reading the accounts with the most PDF browser time failed:', error);
    return null;
  });
  // The environment is part of the key: staging and production may send through one Resend team.
  const environment = env.ENVIRONMENT || 'unknown';
  const result = await sendEmail(env, {
    to: env.SUPPORT_EMAIL,
    ...budgetAlarmEmail(report, now, environment),
    idempotencyKey: `pdf-budget-${environment}-${claimAt}`,
  });
  if (result.ok) {
    // Sent by this run: the next email waits PDF.budgetAlarmEveryHours hours from this run's hour (a retry extends the row).
    await run(env.DB, CONFIRM_ALARM_SQL, ALARM_BUCKET, claimAt, until);
    return { ...report, sent: true };
  }
  if (result.status === 409 && result.error === 'invalid_idempotent_request') {
    // Resend has seen this key with another payload: an earlier attempt under it went out, this one did not. Nothing
    // sent twice; a retry gives back the hour it took, so the next email waits 6 hours from the earlier attempts.
    if (report.retried) await run(env.DB, GIVE_BACK_ALARM_SQL, ALARM_BUCKET, claimAt, until, heldUntil, claimAt);
    else await run(env.DB, CONFIRM_ALARM_SQL, ALARM_BUCKET, claimAt, 0);
    return { ...report, alreadySent: true };
  }
  // 409 concurrent_idempotent_requests (the key still in flight) is no clear answer, not a refusal.
  const refused = result.error === 'not_configured' || (result.status !== undefined && result.status >= 400 && result.status < 500 && result.status !== 409);
  if (refused && !report.retried) {
    // Not sent: the next hourly run claims again, under a new key.
    console.error(`PDF budget alarm email was not sent: ${result.error}`);
    await run(env.DB, 'DELETE FROM tool_usage WHERE bucket = ?1 AND count = -?2', ALARM_BUCKET, claimAt);
    return report;
  }
  if (refused) {
    // A refused retry did not go out: it gives back its hour and stays pending (an earlier attempt's outcome is unknown).
    console.error(`PDF budget alarm email retry was refused (${result.error}); the next hourly run tries again under the same key.`);
    await run(env.DB, GIVE_BACK_ALARM_SQL, ALARM_BUCKET, claimAt, until, heldUntil, -claimAt);
    return report;
  }
  // No clear answer: the email may have gone out, and this attempt's hour stays taken. The next hourly run tries again under this key.
  console.error(`PDF budget alarm email: no clear answer (${result.error}); the next hourly run sends it again under the same key.`);
  return report;
}
