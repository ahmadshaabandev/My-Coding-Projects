/**
 * The free PDF tools' allowances (POST /api/tools/pdf), per client (IPv4 address or IPv6 /64):
 * PDF.toolPdfsPerHour per clock hour and PDF.toolPdfsPerDay per UTC day, counted in D1 (tool_usage,
 * the OG checker's table) so they hold across isolates and locations. The hour's bucket
 * ("pdft:<client>:<hour>") expires at the end of its hour and the day's ("pdftd:<client>:<day>") at
 * 00:00 UTC; the daily cleanup deletes expired rows (src/lib/cleanup.ts). When TURNSTILE_SECRET_KEY
 * is set, a Turnstile token is required after the first PDF.toolTurnstileAfterPdfs PDFs of the hour,
 * the same rule as the OG checker. The RL_TOOLS_PDF binding limits bursts on top of this.
 *
 * Callers count right before the work that costs something (downloading images, the
 * browser), after the request has been validated, so a typo in the HTML does not use up a PDF.
 * A PDF counted here stays counted in both buckets whatever happens next: a print that fails
 * (in the browser or in Browser Run) used the allowance like one that worked.
 */
import { DAY_MS, PDF } from '../config';
import { ApiError } from '../lib/errors';
import { bumpCounter, limitsDisabled, peekCounter, verifyTurnstile } from '../inspect/limits';
import { run } from '../db/client';
import type { Env } from '../types';

const HOUR_MS = 60 * 60 * 1000;

function windowOf(now: number, size: number): { index: number; end: number; retryAfter: number } {
  const index = Math.floor(now / size);
  const end = (index + 1) * size;
  return { index, end, retryAfter: Math.max(1, Math.ceil((end - now) / 1000)) };
}

function minutes(seconds: number): string {
  const value = Math.ceil(seconds / 60);
  return value === 1 ? '1 minute' : `${value} minutes`;
}

/** "25 minutes", "1 hour", "4 hours 10 minutes": the wait until a window ends, in whole minutes. */
function duration(seconds: number): string {
  const total = Math.ceil(seconds / 60);
  const hours = Math.floor(total / 60);
  const rest = total - hours * 60;
  if (hours === 0) return minutes(seconds);
  const h = hours === 1 ? '1 hour' : `${hours} hours`;
  return rest === 0 ? h : `${h} ${rest === 1 ? '1 minute' : `${rest} minutes`}`;
}

export async function enforceToolPdfLimit(env: Env, client: string, remoteIp: string | null, token: string | null, now: number): Promise<void> {
  if (limitsDisabled(env)) return;
  const hour = windowOf(now, HOUR_MS);
  const day = windowOf(now, DAY_MS);
  const hourBucket = `pdft:${client}:${hour.index}`;
  const dayBucket = `pdftd:${client}:${day.index}`;
  const hourLimit = PDF.toolPdfsPerHour;
  const dayLimit = PDF.toolPdfsPerDay;
  const hourly = (): ApiError =>
    new ApiError('rate_limited', `You have made the ${hourLimit} free PDFs for this hour. Try again in ${minutes(hour.retryAfter)}, or use POST /v1/pdf with an API key.`, {
      headers: { 'retry-after': String(hour.retryAfter) },
      details: { limit: hourLimit, period_seconds: HOUR_MS / 1000 },
    });
  const daily = (): ApiError =>
    new ApiError(
      'rate_limited',
      `You have made the ${dayLimit} free PDFs for today, the daily limit of the free PDF tools (days end at 00:00 UTC). Try again in ${duration(day.retryAfter)}, or use POST /v1/pdf with an API key.`,
      {
        headers: { 'retry-after': String(day.retryAfter) },
        details: { limit: dayLimit, period_seconds: DAY_MS / 1000 },
      },
    );
  const verificationRequired = (): ApiError =>
    new ApiError('verification_required', 'Please complete the quick check that you are not a bot, then try again.', {
      details: { site_key: env.TURNSTILE_SITE_KEY || null },
    });

  const [used, usedToday] = await Promise.all([peekCounter(env.DB, hourBucket), peekCounter(env.DB, dayBucket)]);
  // With both used up, the day's answer, whose Retry-After (00:00 UTC) is the real wait.
  if (usedToday >= dayLimit) throw daily();
  if (used >= hourLimit) throw hourly();
  const secret = env.TURNSTILE_SECRET_KEY;
  let verified = false;
  if (secret && used >= PDF.toolTurnstileAfterPdfs) {
    if (!token || !(await verifyTurnstile(secret, token, remoteIp))) throw verificationRequired();
    verified = true;
  }
  // Requests sent together all pass the peek with the same count; the atomic count decides
  // both the limit and whether this one needed Turnstile after all.
  const count = await bumpCounter(env.DB, hourBucket, hour.end);
  // The hour filled up after the look above. When the PDF that took its last place also took the
  // day's last place, the day's answer, as above: its Retry-After is the real wait. (A request
  // whose day count is still on its way leaves the day short here: the hour's answer, then the
  // day's once the hour is over. Only the message differs; the counts are the same.)
  if (count > hourLimit) throw (await peekCounter(env.DB, dayBucket)) >= dayLimit ? daily() : hourly();
  if (secret && !verified && count > PDF.toolTurnstileAfterPdfs) {
    await run(env.DB, 'UPDATE tool_usage SET count = count - 1 WHERE bucket = ?1 AND count > 0', hourBucket);
    throw verificationRequired();
  }
  // The day is counted only for a PDF the hour let through, atomically like the hour. A request
  // the day refuses here keeps its place in the hour's count; that changes nothing, because the
  // day stays used up until 00:00 UTC, which also ends the hour.
  if ((await bumpCounter(env.DB, dayBucket, day.end)) > dayLimit) throw daily();
}
