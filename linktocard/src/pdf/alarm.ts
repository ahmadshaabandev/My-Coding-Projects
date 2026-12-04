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
 * it allowed): a run claims it when there is no such row or it has expired, and only the run that claims it sends.
 * So after an email at 07:17 UTC the next can go at 13:17 UTC at the earliest, whatever the cron's seconds of
 * jitter. A send Resend clearly refused (a 4xx answer, or no RESEND_API_KEY) removes the row again so the next hourly
 * run retries. A send that may have gone out all the same (no answer within the timeout, a network error, a 5xx)
 * keeps it: a retry would carry the next hour's Resend key, which Resend cannot match to the first, so the email
 * could arrive twice within the 6 hours; the next email waits for the row to expire instead.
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
/** ?1 bucket, ?2 now, ?3 until: inserted, or taken over once expired; 1 change = this run may send. */
const CLAIM_ALARM_SQL =
  'INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, ?2, ?3) ON CONFLICT (bucket) DO UPDATE SET count = excluded.count, expires_at = excluded.expires_at WHERE tool_usage.expires_at <= ?2';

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
  /** over the budget; sent = this run sent the email; alreadySent = an earlier run sent one within PDF.budgetAlarmEveryHours hours. */
  over: boolean;
  sent: boolean;
  alreadySent: boolean;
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
  };
  report.over = report.browserMs > report.budgetMs;
  if (!report.over) return report;

  const hour = Math.floor(now / HOUR_MS);
  const claimed = await run(env.DB, CLAIM_ALARM_SQL, ALARM_BUCKET, now, (hour + PDF.budgetAlarmEveryHours) * HOUR_MS);
  if (claimed !== 1) return { ...report, alreadySent: true };

  report.topAccounts = await topBrowserAccounts(env.DB, now).catch((error: unknown) => {
    // The email still goes out with the totals, and says the accounts could not be read.
    console.error('reading the accounts with the most PDF browser time failed:', error);
    return null;
  });
  // The environment is part of the key: staging and production may send through one Resend team.
  const environment = env.ENVIRONMENT || 'unknown';
  const result = await sendEmail(env, { to: env.SUPPORT_EMAIL, ...budgetAlarmEmail(report, now, environment), idempotencyKey: `pdf-budget-${environment}-h${hour}` });
  if (!result.ok) {
    console.error(`PDF budget alarm email was not sent: ${result.error}`);
    // Refused (4xx, or not configured): not sent, so the next hourly run may retry. Otherwise it may have gone out.
    const refused = result.error === 'not_configured' || (result.status !== undefined && result.status >= 400 && result.status < 500);
    if (refused) await run(env.DB, 'DELETE FROM tool_usage WHERE bucket = ?1', ALARM_BUCKET);
    else console.error(`The PDF budget alarm email may have been sent all the same; the next one waits ${PDF.budgetAlarmEveryHours} hours.`);
    return report;
  }
  return { ...report, sent: true };
}
