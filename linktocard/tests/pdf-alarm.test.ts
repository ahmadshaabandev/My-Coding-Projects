// The Browser Run budget alarm (src/pdf/alarm.ts): checked hourly since the owner's decision of 2026-12-01, at most one
// email every PDF.budgetAlarmEveryHours (6) hours since that of 2026-12-04, naming the accounts with the most browser time; its place in the hourly cron, which runs the
// daily jobs on its 03:17 UTC run only; and the cleanup of browser_usage rows.
import { createExecutionContext, createScheduledController, waitOnExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DAY_MS, PDF } from '../src/config';
import { all, first, run } from '../src/db/client';
import worker from '../src/index';
import { runCleanup } from '../src/lib/cleanup';
import { PDF_BUDGET_ALARM_SUBJECT, dailyBudgetMs, runPdfBudgetAlarm } from '../src/pdf/alarm';
import type { Env } from '../src/types';

const RESEND_URL = 'https://api.resend.com/emails';
/** 25 Nov 2026 03:17 UTC, when the daily cron runs. */
const NOW = Date.UTC(2026, 10, 25, 3, 17);
const HOUR = 3_600_000;

interface Sent {
  to: string;
  subject: string;
  text: string;
  idempotencyKey: string | null;
}

function mockResend(status = 200): Sent[] {
  const sent: Sent[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url !== RESEND_URL) throw new Error(`unexpected outbound request: ${url}`);
    const body = JSON.parse(String(init?.body)) as { to: string; subject: string; text: string };
    sent.push({ to: body.to, subject: body.subject, text: body.text, idempotencyKey: new Headers(init?.headers).get('idempotency-key') });
    return status === 200 ? Response.json({ id: `em_${sent.length}` }) : Response.json({ name: status === 429 ? 'rate_limit_exceeded' : 'validation_error', message: 'nope' }, { status });
  });
  return sent;
}

/**
 * What one request to Resend does: 'ok'; 'timeout' or 500 before Resend acted (nothing sent); 'took-then-timeout' or
 * 'took-then-500' (Resend sent it, the Worker saw no clear answer); a 4xx refusal (nothing sent).
 */
type ResendStep = 'ok' | 'timeout' | 500 | 'took-then-timeout' | 'took-then-500' | 'in-flight' | 'key-used' | 422 | 429 | (() => Promise<Response>);

/**
 * Resend with its idempotency keys (resend.com/docs/dashboard/emails/idempotency-keys): a key is kept 24 hours; a
 * request that repeats a seen key with another payload answers 409 invalid_idempotent_request, with the same payload
 * the first answer. `delivered` is what reached the inbox; `requests` every request the Worker made.
 */
function resendServer(steps: ResendStep[]): { delivered: Sent[]; requests: Sent[] } {
  const seen = new Map<string, string>();
  const delivered: Sent[] = [];
  const requests: Sent[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url !== RESEND_URL) throw new Error(`unexpected outbound request: ${url}`);
    const raw = String(init?.body);
    const body = JSON.parse(raw) as { to: string; subject: string; text: string };
    const key = new Headers(init?.headers).get('idempotency-key');
    const message = { to: body.to, subject: body.subject, text: body.text, idempotencyKey: key };
    requests.push(message);
    const step = steps.shift() ?? 'ok';
    if (typeof step === 'function') return step();
    // Resend has seen this key with another payload (as if an earlier request under it had gone out).
    if (step === 'key-used') return Response.json({ name: 'invalid_idempotent_request', message: 'key used with another payload' }, { status: 409 });
    if (step === 'timeout') throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    if (step === 500) return Response.json({ name: 'application_error', message: 'try later' }, { status: 500 });
    // Another request with this key is still being processed: nothing stored for this one.
    if (step === 'in-flight') return Response.json({ name: 'concurrent_idempotent_requests', message: 'in progress' }, { status: 409 });
    if (step === 422 || step === 429) return Response.json({ name: step === 429 ? 'rate_limit_exceeded' : 'validation_error', message: 'no' }, { status: step });
    if (key !== null && seen.has(key)) {
      if (seen.get(key) !== raw) return Response.json({ name: 'invalid_idempotent_request', message: 'key used with another payload' }, { status: 409 });
      return Response.json({ id: 'em_first' });
    }
    if (key !== null) seen.set(key, raw);
    delivered.push(message);
    if (step === 'took-then-timeout') throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    if (step === 'took-then-500') return Response.json({ name: 'application_error', message: 'oops' }, { status: 500 });
    return Response.json({ id: `em_${delivered.length}` });
  });
  return { delivered, requests };
}

let rowSeq = 0;
async function usage(createdAt: number, browserMs: number | null, pages: number | null = 1): Promise<void> {
  await run(
    env.DB,
    'INSERT INTO browser_usage (id, user_id, source, status, browser_ms, pages, created_at) VALUES (?1, NULL, ?2, ?3, ?4, ?5, ?6)',
    `bu_test${++rowSeq}`,
    'tool',
    pages === null ? 500 : 200,
    browserMs,
    pages,
    createdAt,
  );
}

beforeEach(async () => {
  await run(env.DB, 'DELETE FROM browser_usage');
  await run(env.DB, "DELETE FROM tool_usage WHERE bucket = 'pdf-budget-alarm' OR bucket LIKE 'pdf-budget-alarm:%'");
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('runPdfBudgetAlarm', () => {
  it('sends nothing while the last 24 hours stay within the budget', async () => {
    const sent = mockResend();
    await usage(NOW - 1000, PDF.dailyBrowserMsBudget);
    await usage(NOW - DAY_MS - 1, PDF.dailyBrowserMsBudget * 5); // older than 24 h: not counted
    const report = await runPdfBudgetAlarm(env, NOW);
    expect(report).toMatchObject({ browserMs: PDF.dailyBrowserMsBudget, budgetMs: PDF.dailyBrowserMsBudget, attempts: 1, over: false, sent: false });
    expect(sent).toEqual([]);
  });

  it(`emails SUPPORT_EMAIL at most once every ${PDF.budgetAlarmEveryHours} hours when over the budget, with minutes, budget and PDFs`, async () => {
    const sent = mockResend();
    await usage(NOW - 60_000, 15 * 60_000, 3);
    await usage(NOW - 120_000, 6 * 60_000, 1);
    await usage(NOW - 180_000, 30_000, null); // an attempt without a PDF: its time counts, it is not a PDF
    const report = await runPdfBudgetAlarm(env, NOW);
    expect(report).toMatchObject({ browserMs: 21.5 * 60_000, attempts: 3, pdfs: 2, over: true, sent: true });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: env.SUPPORT_EMAIL, subject: PDF_BUDGET_ALARM_SUBJECT, idempotencyKey: `pdf-budget-${env.ENVIRONMENT}-${NOW}` });
    expect(sent[0]!.subject).toBe('Link To Card: PDF browser time over budget');
    expect(sent[0]!.text).toContain('used 21.5 minutes of Browser Run time');
    expect(sent[0]!.text).toContain(`The daily budget is ${(PDF.dailyBrowserMsBudget / 60_000).toFixed(1)} minutes`);
    expect(sent[0]!.text).toContain('PDFs: 2 (from 3 render attempts');

    expect(PDF.budgetAlarmEveryHours).toBe(6);
    expect(sent[0]!.text).toContain('This alert is checked every hour and sent at most once every 6 hours while the last 24 hours are over the budget.');

    // Later the same UTC hour and each of the next 5 hourly runs, still over: no second email. The run 6 hours after
    // the email's hour sends one more, also when the cron fires a few seconds earlier in its minute than before.
    const hour = Math.floor(NOW / HOUR);
    expect(await runPdfBudgetAlarm(env, NOW + 40 * 60_000)).toMatchObject({ over: true, sent: false, alreadySent: true });
    for (let later = 1; later < PDF.budgetAlarmEveryHours; later++) {
      expect(await runPdfBudgetAlarm(env, (hour + later) * HOUR + 17 * 60_000), `hour +${later}`).toMatchObject({ over: true, sent: false, alreadySent: true });
    }
    expect(sent).toHaveLength(1);
    const sixHoursOn = (hour + PDF.budgetAlarmEveryHours) * HOUR + 5_000;
    expect(await runPdfBudgetAlarm(env, sixHoursOn)).toMatchObject({ over: true, sent: true });
    expect(sent).toHaveLength(2);
    expect(sent[1]!.idempotencyKey).toBe(`pdf-budget-${env.ENVIRONMENT}-${sixHoursOn}`);
    // The same holds from that email on: the next can go 6 hours after its hour, not before.
    expect(await runPdfBudgetAlarm(env, (hour + 2 * PDF.budgetAlarmEveryHours) * HOUR - 1)).toMatchObject({ sent: false, alreadySent: true });
    expect(await runPdfBudgetAlarm(env, (hour + 2 * PDF.budgetAlarmEveryHours) * HOUR + 17 * 60_000)).toMatchObject({ sent: true });
    expect(sent).toHaveLength(3);
    // At most 4 a day.
    expect(Math.floor(24 / PDF.budgetAlarmEveryHours)).toBe(4);
  });

  it('counts attempts Browser Run reported no time for (timeouts, 5xx) at their measured length', async () => {
    const sent = mockResend();
    await usage(NOW - 60_000, 60_000, 1);
    for (let i = 0; i < 3; i++) {
      await run(
        env.DB,
        "INSERT INTO browser_usage (id, user_id, source, status, browser_ms, wall_ms, pages, created_at) VALUES (?1, NULL, 'api', 500, NULL, ?2, NULL, ?3)",
        `bu_wall${i}`,
        PDF.dailyBrowserMsBudget / 2,
        NOW - 120_000,
      );
    }
    const report = await runPdfBudgetAlarm(env, NOW);
    expect(report).toMatchObject({ browserMs: 60_000 + 1.5 * PDF.dailyBrowserMsBudget, attempts: 4, pdfs: 1, unreported: 3, over: true, sent: true });
    expect(sent[0]!.text).toContain('For 3 of the attempts Browser Run reported no browser time');
    expect(sent[0]!.text).toContain(`PDF rendering on ${env.ENVIRONMENT} used`);
  });

  it('counts the measured length when Browser Run reports 0 (what it sends for PDF quick actions)', async () => {
    const sent = mockResend();
    const insert = (id: string, browserMs: number | null, wallMs: number | null) =>
      run(
        env.DB,
        "INSERT INTO browser_usage (id, user_id, source, status, browser_ms, wall_ms, pages, created_at) VALUES (?1, NULL, 'api', 200, ?2, ?3, 1, ?4)",
        id,
        browserMs,
        wallMs,
        NOW - 30_000,
      );
    await insert('bu_zero', 0, PDF.dailyBrowserMsBudget);
    await insert('bu_larger_reported', 2_000, 1_000);
    await insert('bu_none', null, null);
    const report = await runPdfBudgetAlarm(env, NOW);
    expect(report).toMatchObject({ browserMs: PDF.dailyBrowserMsBudget + 2_000, attempts: 3, pdfs: 3, unreported: 2, over: true, sent: true });
    expect(sent).toHaveLength(1);
  });

  it('sends again on the next UTC day if the usage is still over', async () => {
    const sent = mockResend();
    await usage(NOW - 60_000, PDF.dailyBrowserMsBudget + 1);
    await runPdfBudgetAlarm(env, NOW);
    await usage(NOW + DAY_MS - 60_000, PDF.dailyBrowserMsBudget + 1);
    expect(await runPdfBudgetAlarm(env, NOW + DAY_MS)).toMatchObject({ sent: true });
    expect(sent).toHaveLength(2);
  });

  it('two runs at the same moment send one email', async () => {
    const sent = mockResend();
    await usage(NOW - 60_000, PDF.dailyBrowserMsBudget * 2);
    const reports = await Promise.all([runPdfBudgetAlarm(env, NOW), runPdfBudgetAlarm(env, NOW)]);
    expect(reports.filter((report) => report.sent)).toHaveLength(1);
    expect(sent).toHaveLength(1);
  });

  it('lets a later run retry when the email could not be sent', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mockResend(422);
    await usage(NOW - 60_000, PDF.dailyBrowserMsBudget * 2);
    expect(await runPdfBudgetAlarm(env, NOW)).toMatchObject({ over: true, sent: false, alreadySent: false });
    vi.restoreAllMocks();
    const sent = mockResend();
    expect(await runPdfBudgetAlarm(env, NOW + 1000)).toMatchObject({ sent: true });
    expect(sent).toHaveLength(1);
  });

  const hourOf = (time: number): number => Math.floor(time / HOUR);
  const atHour = (hours: number): number => (hourOf(NOW) + hours) * HOUR + 17 * 60_000;
  const quiet = () => vi.spyOn(console, 'error').mockImplementation(() => undefined);

  it.each(['took-then-timeout', 'took-then-500'] as const)(
    'a send Resend took but answered unclearly (%s) is sent again the next hour under the same key: Resend answers 409, nothing arrives twice, and the next email waits 6 hours from the one that went out',
    async (step) => {
      quiet();
      const { delivered, requests } = resendServer([step]);
      await usage(NOW - 60_000, PDF.dailyBrowserMsBudget * 2);
      expect(await runPdfBudgetAlarm(env, NOW)).toMatchObject({ over: true, sent: false, alreadySent: false, retried: false });
      expect(await runPdfBudgetAlarm(env, atHour(1))).toMatchObject({ sent: false, alreadySent: true, retried: true });
      expect(requests.map((request) => request.idempotencyKey)).toEqual([`pdf-budget-${env.ENVIRONMENT}-${NOW}`, `pdf-budget-${env.ENVIRONMENT}-${NOW}`]);
      // The retry at hour +1 did not go out (409), so it gave back the hour it took: 6 hours from hour 0's email.
      for (let later = 2; later < PDF.budgetAlarmEveryHours; later++) {
        expect(await runPdfBudgetAlarm(env, atHour(later)), `hour +${later}`).toMatchObject({ sent: false, alreadySent: true, retried: false });
      }
      expect(requests).toHaveLength(2);
      expect(delivered).toHaveLength(1);
      expect(await runPdfBudgetAlarm(env, atHour(PDF.budgetAlarmEveryHours))).toMatchObject({ sent: true, retried: false });
      expect(delivered).toHaveLength(2);
    },
  );

  it.each(['timeout', 500] as const)(
    'a send that never reached Resend (%s) is not lost: the next hour sends it under the same key, and the next email waits 6 hours from then',
    async (step) => {
      quiet();
      const { delivered, requests } = resendServer([step]);
      await usage(NOW - 60_000, PDF.dailyBrowserMsBudget * 2);
      expect(await runPdfBudgetAlarm(env, NOW)).toMatchObject({ sent: false });
      expect(delivered).toHaveLength(0);
      expect(await runPdfBudgetAlarm(env, atHour(1))).toMatchObject({ sent: true, retried: true });
      expect(delivered.map((message) => message.idempotencyKey)).toEqual([`pdf-budget-${env.ENVIRONMENT}-${NOW}`]);
      for (let later = 2; later <= PDF.budgetAlarmEveryHours; later++) {
        expect(await runPdfBudgetAlarm(env, atHour(later)), `hour +${later}`).toMatchObject({ sent: false, alreadySent: true });
      }
      expect(await runPdfBudgetAlarm(env, atHour(1 + PDF.budgetAlarmEveryHours))).toMatchObject({ sent: true });
      expect(delivered).toHaveLength(2);
      expect(requests).toHaveLength(3);
    },
  );

  it('a Worker stopped between the claim and the send: the next hour sends it under the claim\'s key', async () => {
    const { delivered } = resendServer([]);
    await usage(NOW - 60_000, PDF.dailyBrowserMsBudget * 2);
    // What a claim leaves when the run stops before Resend answers: pending (count = -claim time) for 6 hours.
    await run(env.DB, 'INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, ?2, ?3)', 'pdf-budget-alarm', -NOW, (hourOf(NOW) + PDF.budgetAlarmEveryHours) * HOUR);
    expect(await runPdfBudgetAlarm(env, NOW + 60_000)).toMatchObject({ sent: false, alreadySent: true });
    expect(await runPdfBudgetAlarm(env, atHour(1))).toMatchObject({ sent: true, retried: true });
    expect(delivered.map((message) => message.idempotencyKey)).toEqual([`pdf-budget-${env.ENVIRONMENT}-${NOW}`]);
  });

  it.each([422, 429, 'no RESEND_API_KEY'] as const)('a clear refusal of a first try (%s) frees the row: the next hour claims again under a new key and sends', async (refusal) => {
    quiet();
    await usage(NOW - 60_000, PDF.dailyBrowserMsBudget * 2);
    if (refusal === 'no RESEND_API_KEY') {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      expect(await runPdfBudgetAlarm({ ...env, RESEND_API_KEY: '' }, NOW)).toMatchObject({ sent: false, alreadySent: false });
    } else {
      resendServer([refusal]);
      expect(await runPdfBudgetAlarm(env, NOW)).toMatchObject({ sent: false, alreadySent: false });
    }
    vi.restoreAllMocks();
    const { delivered } = resendServer([]);
    expect(await runPdfBudgetAlarm(env, atHour(1))).toMatchObject({ sent: true, retried: false });
    expect(delivered.map((message) => message.idempotencyKey)).toEqual([`pdf-budget-${env.ENVIRONMENT}-${atHour(1)}`]);
  });

  it('a retry that went out without a clear answer starts the 6 hours: a later 409 confirms it, and no fresh claim sends within 6 hours of that retry', async () => {
    quiet();
    // Hours 0 to 4: nothing reaches Resend. Hour 5: the retry is sent, the answer is a 500. Hour 6: 409.
    const { delivered } = resendServer(['timeout', 'timeout', 'timeout', 'timeout', 'timeout', 'took-then-500']);
    await usage(NOW - 60_000, PDF.dailyBrowserMsBudget * 2);
    const sentAt: number[] = [];
    for (let later = 0; later <= 6 + PDF.budgetAlarmEveryHours; later++) {
      const before = delivered.length;
      await runPdfBudgetAlarm(env, later === 0 ? NOW : atHour(later));
      if (delivered.length > before) sentAt.push(later);
    }
    // Hour 6's retry was answered 409 (it did not go out) and gave back its hour: the next email comes 6 hours after
    // hour 5's, never within them.
    expect(sentAt).toEqual([5, 5 + PDF.budgetAlarmEveryHours]);
  });

  it('a retry answered 409 after hours under the budget gives back its hour: the next email comes 6 hours after the one that went out', async () => {
    quiet();
    // Hour 0: Resend takes the email, the answer times out. Hours 1 to 3: under the budget, no retry. Hour 4: over
    // again, the retry gets 409 (hour 0's email went out). Hour 6: 6 hours after it, the next email goes.
    const { delivered } = resendServer(['took-then-timeout']);
    await usage(NOW - 60_000, PDF.dailyBrowserMsBudget * 2);
    await runPdfBudgetAlarm(env, NOW);
    await run(env.DB, 'DELETE FROM browser_usage');
    for (let later = 1; later <= 3; later++) expect(await runPdfBudgetAlarm(env, atHour(later))).toMatchObject({ over: false, sent: false });
    await usage(atHour(4) - 60_000, PDF.dailyBrowserMsBudget * 2);
    expect(await runPdfBudgetAlarm(env, atHour(4))).toMatchObject({ sent: false, alreadySent: true, retried: true });
    expect(await runPdfBudgetAlarm(env, atHour(5))).toMatchObject({ sent: false, alreadySent: true });
    expect(await runPdfBudgetAlarm(env, atHour(PDF.budgetAlarmEveryHours))).toMatchObject({ sent: true });
    expect(delivered).toHaveLength(2);
  });

  it('a refused retry gives back its hour too: after a 429 and then a 409, the next email comes 6 hours after the one that went out', async () => {
    quiet();
    const { delivered } = resendServer(['took-then-timeout', 429]);
    await usage(NOW - 60_000, PDF.dailyBrowserMsBudget * 2);
    await runPdfBudgetAlarm(env, NOW);
    expect(await runPdfBudgetAlarm(env, atHour(1))).toMatchObject({ sent: false, retried: true });
    expect(await runPdfBudgetAlarm(env, atHour(2))).toMatchObject({ sent: false, alreadySent: true, retried: true });
    for (let later = 3; later < PDF.budgetAlarmEveryHours; later++) expect(await runPdfBudgetAlarm(env, atHour(later))).toMatchObject({ sent: false, alreadySent: true });
    expect(await runPdfBudgetAlarm(env, atHour(PDF.budgetAlarmEveryHours))).toMatchObject({ sent: true });
    expect(delivered).toHaveLength(2);
  });

  it('a first try answered 409 invalid_idempotent_request is confirmed and keeps its 6 hours', async () => {
    const { requests } = resendServer(['key-used']);
    await usage(NOW - 60_000, PDF.dailyBrowserMsBudget * 2);
    expect(await runPdfBudgetAlarm(env, NOW)).toMatchObject({ sent: false, alreadySent: true });
    for (let later = 1; later < PDF.budgetAlarmEveryHours; later++) expect(await runPdfBudgetAlarm(env, atHour(later))).toMatchObject({ alreadySent: true, retried: false });
    expect(requests).toHaveLength(1);
    expect(await runPdfBudgetAlarm(env, atHour(PDF.budgetAlarmEveryHours))).toMatchObject({ sent: true });
  });

  it('an earlier retry still in flight while the next hour retries, then refused, does not give back the later hour', async () => {
    quiet();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const refusedLate = async (): Promise<Response> => {
      await gate;
      return Response.json({ name: 'rate_limit_exceeded', message: 'slow down' }, { status: 429 });
    };
    // Hour 0: nothing reaches Resend. Hour 1: A's retry hangs. Hour 2: B's retry is sent (no clear answer). Then A is
    // refused. B's email went out at hour 2, so no email may follow before hour 8.
    const { delivered, requests } = resendServer(['timeout', refusedLate, 'took-then-timeout']);
    await usage(NOW - 60_000, PDF.dailyBrowserMsBudget * 2);
    await runPdfBudgetAlarm(env, NOW);
    const a = runPdfBudgetAlarm(env, atHour(1));
    for (let i = 0; i < 200 && requests.length < 2; i++) await new Promise((resolve) => setTimeout(resolve, 5));
    expect(await runPdfBudgetAlarm(env, atHour(2))).toMatchObject({ retried: true, sent: false });
    release();
    expect(await a).toMatchObject({ retried: true, sent: false });
    const sentAt: number[] = [2];
    for (let later = 3; later <= 2 + PDF.budgetAlarmEveryHours; later++) {
      const before = delivered.length;
      await runPdfBudgetAlarm(env, atHour(later));
      if (delivered.length > before) sentAt.push(later);
    }
    expect(sentAt).toEqual([2, 2 + PDF.budgetAlarmEveryHours]);
  });

  it('a run that read the row while another run\'s retry of the same hour was in flight does not keep that retry\'s hour after it was given back', async () => {
    quiet();
    // Hour 0: Resend takes the email, no clear answer. A retry under its key would get 409 (the stand-in remembers it).
    const { delivered } = resendServer(['took-then-timeout']);
    await usage(NOW - 60_000, PDF.dailyBrowserMsBudget * 2);
    await runPdfBudgetAlarm(env, NOW);
    await run(env.DB, 'DELETE FROM browser_usage');
    await usage(atHour(5) - 60_000, PDF.dailyBrowserMsBudget * 2);
    const hold = (hours: number): Promise<number> =>
      run(env.DB, "UPDATE tool_usage SET expires_at = ?1 WHERE bucket = 'pdf-budget-alarm'", (hourOf(NOW) + hours) * HOUR);
    // B reads the row while run A's retry of hour 5 holds it (until hour 11); A is then refused and gives it back (hour
    // 6) before B moves the row.
    const db = new Proxy(env.DB, {
      get(target, prop) {
        if (prop !== 'prepare') {
          const value = Reflect.get(target, prop) as unknown;
          return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
        }
        return (sql: string) => {
          const statement = target.prepare(sql);
          if (!sql.startsWith('SELECT count, expires_at FROM tool_usage')) return statement;
          return {
            bind: (...params: unknown[]) => {
              const bound = statement.bind(...params);
              return {
                first: async <T,>() => {
                  await hold(5 + PDF.budgetAlarmEveryHours);
                  const row = await bound.first<T>();
                  await hold(PDF.budgetAlarmEveryHours);
                  return row;
                },
              };
            },
          };
        };
      },
    }) as D1Database;
    expect(await runPdfBudgetAlarm({ ...env, DB: db }, atHour(5))).toMatchObject({ sent: false, alreadySent: true, retried: false });
    // Hour 0's email went out; nothing went out at hour 5: the next email is due 6 hours after hour 0.
    expect(await runPdfBudgetAlarm(env, atHour(PDF.budgetAlarmEveryHours))).toMatchObject({ sent: true });
    expect(delivered).toHaveLength(2);
  });

  it('a second run of the same hour that reads the row after the first run\'s retry moved it does not retry, also when that retry is refused late', async () => {
    quiet();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const refusedLate = async (): Promise<Response> => {
      await gate;
      return Response.json({ name: 'rate_limit_exceeded', message: 'slow down' }, { status: 429 });
    };
    // Hour 0: nothing reaches Resend. Hour 1: X's retry hangs, then is refused. Y runs in hour 1 while X hangs: the row
    // holds X's hour (what Y reads), so Y must not retry (its hour is taken). A retry Y made could go out unseen and
    // X's give-back would then let a fresh claim follow it within 6 hours.
    const { delivered, requests } = resendServer(['timeout', refusedLate, 'took-then-timeout']);
    await usage(NOW - 60_000, PDF.dailyBrowserMsBudget * 2);
    await runPdfBudgetAlarm(env, NOW);
    const x = runPdfBudgetAlarm(env, atHour(1));
    for (let i = 0; i < 200 && requests.length < 2; i++) await new Promise((resolve) => setTimeout(resolve, 5));
    expect(await runPdfBudgetAlarm(env, atHour(1) + 60_000)).toMatchObject({ retried: false, alreadySent: true });
    release();
    expect(await x).toMatchObject({ retried: true, sent: false });
    const sentAt: number[] = [];
    for (let later = 2; later <= 2 + PDF.budgetAlarmEveryHours; later++) {
      const before = delivered.length;
      await runPdfBudgetAlarm(env, atHour(later));
      if (delivered.length > before) sentAt.push(later);
    }
    expect(sentAt).toEqual([2, 2 + PDF.budgetAlarmEveryHours]);
  });

  it('two runs retrying in the same hour: one retries, the other waits (one retry per hour)', async () => {
    quiet();
    const { requests } = resendServer(['timeout']);
    await usage(NOW - 60_000, PDF.dailyBrowserMsBudget * 2);
    await runPdfBudgetAlarm(env, NOW);
    const reports = await Promise.all([runPdfBudgetAlarm(env, atHour(1)), runPdfBudgetAlarm(env, atHour(1))]);
    expect(reports.filter((report) => report.retried)).toHaveLength(1);
    expect(reports.filter((report) => report.alreadySent)).toHaveLength(1);
    expect(requests).toHaveLength(2);
  });

  it('409 concurrent_idempotent_requests (the key still in flight) is no clear answer: the row stays pending and the next hour retries', async () => {
    quiet();
    const { delivered } = resendServer(['timeout', 'in-flight']);
    await usage(NOW - 60_000, PDF.dailyBrowserMsBudget * 2);
    await runPdfBudgetAlarm(env, NOW);
    expect(await runPdfBudgetAlarm(env, atHour(1))).toMatchObject({ sent: false, alreadySent: false, retried: true });
    expect(await runPdfBudgetAlarm(env, atHour(2))).toMatchObject({ sent: true, retried: true });
    expect(delivered).toHaveLength(1);
    // The same answer to a first try is no refusal either: the row is not freed for a new key.
    await run(env.DB, "DELETE FROM tool_usage WHERE bucket = 'pdf-budget-alarm'");
    vi.restoreAllMocks();
    quiet();
    const second = resendServer(['in-flight']);
    expect(await runPdfBudgetAlarm(env, atHour(20))).toMatchObject({ sent: false, alreadySent: false, retried: false });
    expect(await runPdfBudgetAlarm(env, atHour(21))).toMatchObject({ sent: true, retried: true });
    expect(second.delivered.map((message) => message.idempotencyKey)).toEqual([`pdf-budget-${env.ENVIRONMENT}-${atHour(20)}`]);
  });

  it('a retry that is refused stays pending and is tried again the next hour, under the same key', async () => {
    quiet();
    const { delivered, requests } = resendServer(['timeout', 429]);
    await usage(NOW - 60_000, PDF.dailyBrowserMsBudget * 2);
    await runPdfBudgetAlarm(env, NOW);
    expect(await runPdfBudgetAlarm(env, atHour(1))).toMatchObject({ sent: false, retried: true });
    expect(await runPdfBudgetAlarm(env, atHour(2))).toMatchObject({ sent: true, retried: true });
    expect(new Set(requests.map((request) => request.idempotencyKey))).toEqual(new Set([`pdf-budget-${env.ENVIRONMENT}-${NOW}`]));
    expect(delivered).toHaveLength(1);
  });

  it('uses PDF_DAILY_BROWSER_MS_BUDGET when it is a positive whole number', async () => {
    expect(dailyBudgetMs({ PDF_DAILY_BROWSER_MS_BUDGET: '60000' })).toBe(60_000);
    for (const value of [undefined, '', '0', '-5', '1.5', 'lots']) expect(dailyBudgetMs({ PDF_DAILY_BROWSER_MS_BUDGET: value })).toBe(PDF.dailyBrowserMsBudget);
    const sent = mockResend();
    await usage(NOW - 60_000, 61_000);
    const bindings: Env = { ...env, PDF_DAILY_BROWSER_MS_BUDGET: '60000' };
    expect(await runPdfBudgetAlarm(bindings, NOW)).toMatchObject({ budgetMs: 60_000, over: true, sent: true });
    expect(sent[0]!.text).toContain('The daily budget is 1.0 minutes');
  });

  it('names the top accounts by browser time in the 24 hours: id, plan and minutes, no email address', async () => {
    const sent = mockResend();
    const accounts = ['heavy', 'second', 'third', 'fourth', 'fifth', 'sixth'].map((name) => `u_alarm_${name}${++rowSeq}`);
    for (const [i, userId] of accounts.entries()) {
      await run(env.DB, "INSERT INTO users (id, email, created_at, plan) VALUES (?1, ?2, 1, 'pro')", userId, `${userId}@example.test`);
      // 60, 50, 40, 30, 20 and 10 minutes, in two rows each; the heaviest also has a row older than 24 hours.
      for (const part of [0, 1]) {
        await run(
          env.DB,
          "INSERT INTO browser_usage (id, user_id, source, status, browser_ms, wall_ms, pages, created_at, plan) VALUES (?1, ?2, 'api', 500, 0, ?3, NULL, ?4, ?5)",
          `bu_top${++rowSeq}`,
          userId,
          ((6 - i) * 10 * 60_000) / 2,
          NOW - (part + 1) * 60_000,
          i === 4 ? 'free_topup' : 'pro',
        );
      }
    }
    await run(env.DB, "INSERT INTO browser_usage (id, user_id, source, status, browser_ms, wall_ms, pages, created_at, plan) VALUES ('bu_top_old', ?1, 'api', 500, 0, ?2, NULL, ?3, 'pro')", accounts[5], 999 * 60_000, NOW - DAY_MS - 1);
    // The free tools (no account) count in the total but are no account.
    await usage(NOW - 60_000, 5 * 60_000);
    const report = await runPdfBudgetAlarm(env, NOW);
    expect(report).toMatchObject({ over: true, sent: true });
    expect(report.topAccounts).toEqual([
      { userId: accounts[0], plan: 'pro', browserMs: 60 * 60_000, attempts: 2 },
      { userId: accounts[1], plan: 'pro', browserMs: 50 * 60_000, attempts: 2 },
      { userId: accounts[2], plan: 'pro', browserMs: 40 * 60_000, attempts: 2 },
      { userId: accounts[3], plan: 'pro', browserMs: 30 * 60_000, attempts: 2 },
      { userId: accounts[4], plan: 'free_topup', browserMs: 20 * 60_000, attempts: 2 },
    ]);
    const { text } = sent[0]!;
    expect(text).toContain(
      `The 5 accounts with the most browser time in these 24 hours (account id, plan when the PDFs were made): 1. ${accounts[0]} (pro): 60.0 minutes, 2 render attempts; 2. ${accounts[1]} (pro): 50.0 minutes, 2 render attempts;`,
    );
    expect(text).toContain(`5. ${accounts[4]} (free with top-up images): 20.0 minutes, 2 render attempts.`);
    expect(text).not.toContain(accounts[5]!);
    expect(text).not.toContain('@');
  });

  it('says so when no account used browser time (all of it the free tools)', async () => {
    const sent = mockResend();
    await usage(NOW - 60_000, PDF.dailyBrowserMsBudget * 2);
    expect(await runPdfBudgetAlarm(env, NOW)).toMatchObject({ sent: true, topAccounts: [] });
    expect(sent[0]!.text).toContain('No account used browser time in these 24 hours');
  });
});

describe('the hourly cron', () => {
  const runAt = async (scheduledTime: number): Promise<string[]> => {
    const logs: string[] = [];
    const log = vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => void logs.push(String(args[0])));
    const ctx = createExecutionContext();
    await worker.scheduled(createScheduledController({ scheduledTime, cron: '17 * * * *' }), env, ctx);
    await waitOnExecutionContext(ctx);
    log.mockRestore();
    return logs;
  };
  const today = Math.floor(Date.now() / DAY_MS) * DAY_MS;

  it('runs the alarm on every hourly run, and the daily jobs (cleanup, Whop retries) only on the 03:17 UTC run', async () => {
    const sent = mockResend();
    await usage(Date.now() - 60_000, PDF.dailyBrowserMsBudget * 3);
    const labels: string[][] = [];
    for (let hour = 0; hour < 24; hour++) labels.push(await runAt(today + hour * HOUR + 17 * 60_000));
    // The alarm read the budget on every run; the cleanup ran once, on the 03:17 run.
    expect(labels.map((run) => run.filter((label) => label === 'pdf budget:').length)).toEqual(Array.from({ length: 24 }, () => 1));
    expect(labels.map((run) => run.includes('cleanup:'))).toEqual(Array.from({ length: 24 }, (_, hour) => hour === 3));
    // One email: the first run claimed the 6-hour pdf-budget-alarm row, which stops the rest.
    expect(sent.map((message) => message.subject)).toEqual([PDF_BUDGET_ALARM_SUBJECT]);
  });
});

describe('cleanup of browser_usage', () => {
  it(`keeps ${PDF.browserUsageRetentionDays} days and deletes what is older`, async () => {
    const cutoff = NOW - PDF.browserUsageRetentionDays * DAY_MS;
    await usage(cutoff - 1, 100);
    await usage(cutoff, 100);
    await usage(cutoff + 1, 100);
    await usage(NOW - 1000, 100);
    const report = await runCleanup(env, NOW);
    expect(report.browserUsage).toBe(2);
    const left = await all<{ created_at: number }>(env.DB, 'SELECT created_at FROM browser_usage ORDER BY created_at');
    expect(left.map((row) => row.created_at)).toEqual([cutoff + 1, NOW - 1000]);
    // Nothing to delete: the report leaves the key out, like the other optional counts.
    expect(await runCleanup(env, NOW)).not.toHaveProperty('browserUsage');
  });

  it('removes an expired stored PDF and its ledger row like an image', async () => {
    const userId = `u_pdfclean${++rowSeq}`;
    await run(env.DB, "INSERT INTO users (id, email, created_at, plan) VALUES (?1, ?2, 1, 'free')", userId, `${userId}@example.test`);
    const key = `r/${userId}/${'c'.repeat(64)}.pdf`;
    await env.BUCKET.put(key, new Uint8Array([37, 80, 68, 70]));
    await run(
      env.DB,
      "INSERT INTO renders (cache_key, user_id, site_id, source, template, width, height, format, bytes, r2_key, charged_to, period_start, created_at, expires_at) VALUES (?1, ?2, NULL, 'api', 'invoice', 0, 0, 'pdf', 4, ?3, 'plan', 0, 1, ?4)",
      'c'.repeat(64),
      userId,
      key,
      NOW - 1,
    );
    await runCleanup(env, NOW);
    expect(await env.BUCKET.head(key)).toBeNull();
    expect(await first(env.DB, 'SELECT cache_key FROM renders WHERE user_id = ?1', userId)).toBeNull();
  });

  it('purges an account marked for deletion with its PDF counts and stored PDFs; its browser time stays, without the id', async () => {
    const userId = `u_pdfpurge${++rowSeq}`;
    await run(env.DB, "INSERT INTO users (id, email, created_at, plan, deletion_requested_at) VALUES (?1, ?2, 1, 'free', 1)", userId, `${userId}@example.test`);
    await run(env.DB, 'INSERT INTO pdf_usage (user_id, period_start, pdfs, units) VALUES (?1, 0, 2, 5)', userId);
    await run(env.DB, "INSERT INTO browser_usage (id, user_id, source, status, browser_ms, pages, created_at) VALUES (?1, ?2, 'api', 200, 7, 3, ?3)", `bu_${userId}`, userId, NOW);
    const key = `r/${userId}/${'d'.repeat(64)}.pdf`;
    await env.BUCKET.put(key, new Uint8Array([37, 80, 68, 70]));

    expect((await runCleanup(env, NOW)).deletedAccounts).toBeGreaterThanOrEqual(1);
    expect(await first(env.DB, 'SELECT id FROM users WHERE id = ?1', userId)).toBeNull();
    expect(await first(env.DB, 'SELECT pdfs FROM pdf_usage WHERE user_id = ?1', userId)).toBeNull();
    expect(await first(env.DB, 'SELECT user_id, browser_ms FROM browser_usage WHERE id = ?1', `bu_${userId}`)).toEqual({ user_id: null, browser_ms: 7 });
    expect(await env.BUCKET.head(key)).toBeNull();
  });

  it('keeps the rows of a deleted account for the cost totals, without the account id', async () => {
    const userId = `u_pdfgone${++rowSeq}`;
    await run(env.DB, "INSERT INTO users (id, email, created_at, plan) VALUES (?1, ?2, 1, 'free')", userId, `${userId}@example.test`);
    await run(env.DB, "INSERT INTO browser_usage (id, user_id, source, status, browser_ms, pages, created_at) VALUES ('bu_gone', ?1, 'api', 200, 5, 1, ?2)", userId, NOW);
    await run(env.DB, 'DELETE FROM users WHERE id = ?1', userId);
    expect(await first(env.DB, "SELECT user_id, browser_ms FROM browser_usage WHERE id = 'bu_gone'")).toEqual({ user_id: null, browser_ms: 5 });
  });
});
