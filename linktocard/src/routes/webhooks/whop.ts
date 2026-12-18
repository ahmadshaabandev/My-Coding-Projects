/**
 * POST /api/webhooks/whop - the only way Whop billing state enters the database.
 *
 * Contract with Whop (Standard Webhooks): a 2xx within 5 seconds marks the
 * delivery as done; any other status, a timeout or a redirect (Whop does not
 * follow redirects) is a failure, retried about 12 times over about 3 days. So:
 *   200  applied, a duplicate, or understood and deliberately ignored
 *   400  signed by Whop but not an event envelope
 *   401  missing, malformed or wrong signature headers, or a timestamp more than
 *        5 minutes away from now
 *   413  larger than any Whop event: refused before it is read or hashed
 *   500  processing failed - Whop retries and the event is applied then
 *   503  no signing secret configured - Whop retries
 *
 * The webhook is pinned to api_version_date WHOP_API_VERSION_DATE (2026-11-25); a delivery
 * on another version, or on none, is applied all the same and logged with console.warn.
 *
 * The route answers whatever BILLING_PROVIDER says: a configured secret means
 * "accept Whop events", so Whop subscribers keep syncing after a switch back to
 * Paddle. Mounted before every router that reads a body or asks for a session or
 * an Origin (src/index.ts); there is no trailing-slash redirect.
 *
 * Responses are built here instead of thrown so the router answers the same
 * way no matter what error handler the app it is mounted on has.
 *
 * Once the result is recorded, an ignored: or error: result of a payment or membership event of
 * one of our plans emails the owner (alertWhopOutcome, src/billing/whop.ts "Alerts"), in waitUntil:
 * it never changes or delays the answer, and whatever it meets is caught and logged.
 */
import { Hono, type Context } from 'hono';
import {
  WHOP_API_VERSION_DATE,
  alertWhopOutcome,
  applyWhopEvent,
  parseWhopEvent,
  parseWhopTime,
  verifyWhopSignature,
  whopWebhookSecrets,
  type WhopAlertInput,
  type WhopEvent,
} from '../../billing/whop';
import { first, run } from '../../db/client';
import { ApiError, errorResponse, type ErrorCode } from '../../lib/errors';
import { readBodyBytes } from '../../lib/http';
import type { AppEnv } from '../../types';

export const whopWebhookRouter = new Hono<AppEnv>();

const RESULT_MAX_CHARS = 300;
/**
 * Whop's events are a few kilobytes. The endpoint is public and the body is read
 * and hashed before the sender is known, so anything far beyond that is cut off unread.
 */
const MAX_BODY_BYTES = 1024 * 1024;

/**
 * Claims the delivery's webhook-id ("Each retry of a delivery has the same
 * webhook-id. Store the webhook-id and ignore duplicates."). Returns false only
 * when the event was already applied: a row without processed_at belongs to an
 * attempt that died (or failed) and must be processed again.
 */
async function claimEvent(db: D1Database, eventId: string, event: WhopEvent, now: number): Promise<boolean> {
  const inserted = await run(
    db,
    `INSERT INTO webhook_events (event_id, event_type, occurred_at, received_at)
     VALUES (?1, ?2, ?3, ?4)
     ON CONFLICT (event_id) DO NOTHING`,
    eventId,
    event.type,
    parseWhopTime(event.timestamp),
    now,
  );
  if (inserted === 1) return true;
  const existing = await first<{ processed_at: number | null }>(db, 'SELECT processed_at FROM webhook_events WHERE event_id = ?1', eventId);
  return existing === null || existing.processed_at === null;
}

/**
 * Runs the owner's alert for this delivery after the response, in the request's waitUntil. It cannot
 * throw into the handler or hold the response: it starts on a later microtask, and every failure is
 * caught and logged with the event id. Without an ExecutionContext (the router called directly, as
 * unit tests do) nothing is sent: work that outlives a response needs waitUntil.
 */
function alertAfterResponse(c: Context<AppEnv>, input: WhopAlertInput, now: number): void {
  try {
    // Hono's getter throws when the request came without one.
    const ctx = c.executionCtx;
    const env = c.env;
    ctx.waitUntil(
      Promise.resolve()
        .then(() => alertWhopOutcome(env, input, now))
        .then(
          () => undefined,
          (error: unknown) => console.error(`whop alert for ${input.eventId} (${input.event.type}) failed: ${error instanceof Error ? error.message : String(error)}`),
        ),
    );
  } catch {
    // No ExecutionContext: nothing is sent. Nothing here may reach the response.
  }
}

whopWebhookRouter.post('/whop', async (c) => {
  const fail = (code: ErrorCode, message: string): Response => errorResponse(new ApiError(code, message), c.env.APP_URL);

  const secrets = whopWebhookSecrets(c.env);
  if (secrets.length === 0) return fail('not_configured', 'Whop webhooks are not configured.');

  // The signature covers the exact bytes Whop sent, so verify them before decoding or parsing anything.
  let rawBytes: Uint8Array;
  try {
    rawBytes = await readBodyBytes(c.req.raw, MAX_BODY_BYTES);
  } catch (error) {
    if (error instanceof ApiError) return errorResponse(error, c.env.APP_URL);
    throw error;
  }
  const now = Date.now();
  const headers = {
    id: c.req.header('webhook-id'),
    timestamp: c.req.header('webhook-timestamp'),
    signature: c.req.header('webhook-signature'),
  };
  const verdict = await verifyWhopSignature(rawBytes, headers, secrets, now);
  if (verdict !== 'valid' || !headers.id) return fail('unauthorized', 'Invalid Whop signature.');

  const event = parseWhopEvent(new TextDecoder().decode(rawBytes));
  if (!event) return fail('invalid_request', 'The request body is not a Whop event.');

  // Idempotency is keyed on the signed webhook-id header. Whop sets the envelope id to
  // the same value; should the two ever differ, the header still wins and the event is processed.
  const eventId = headers.id;
  const db = c.env.DB;
  try {
    if (!(await claimEvent(db, eventId, event, now))) return c.json({ ok: true, duplicate: true });
    // The webhook is pinned to the version the Worker reads (WHOP_API_VERSION_DATE). Another version, or
    // none (an unpinned webhook gets the legacy shapes), is still applied through the fallback readers,
    // never refused (a non-2xx is retried and can disable the webhook), but the operator is told.
    if (event.apiVersionDate !== WHOP_API_VERSION_DATE) {
      console.warn(
        `whop webhook ${eventId} (${event.type}): api_version_date ${event.apiVersionDate ?? 'none'}, expected ${WHOP_API_VERSION_DATE}; set the webhook's API version to ${WHOP_API_VERSION_DATE} in the Whop dashboard (scripts/setup-whop.md section 3)`,
      );
    }
    const outcome = await applyWhopEvent(c.env, db, event, now);
    await run(
      db,
      'UPDATE webhook_events SET processed_at = ?1, user_id = ?2, result = ?3 WHERE event_id = ?4',
      now,
      outcome.userId ?? null,
      outcome.result.slice(0, RESULT_MAX_CHARS),
      eventId,
    );
    alertAfterResponse(c, { eventId, event, result: outcome.result, userId: outcome.userId ?? null, expected: outcome.expected === true }, now);
    return c.json({ ok: true, result: outcome.result });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`whop webhook ${eventId} (${event.type}) failed: ${message}`);
    // Best effort: the audit note must not hide the failure from Whop.
    await run(
      db,
      'UPDATE webhook_events SET result = ?1 WHERE event_id = ?2 AND processed_at IS NULL',
      `error:${message}`.slice(0, RESULT_MAX_CHARS),
      eventId,
    ).catch(() => 0);
    alertAfterResponse(c, { eventId, event, result: `error:${message}`.slice(0, RESULT_MAX_CHARS), userId: null, expected: false }, now);
    return fail('internal_error', 'The event could not be processed. Whop will retry it.');
  }
});
