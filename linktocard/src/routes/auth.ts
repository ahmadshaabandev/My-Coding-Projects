/**
 * Sign-in routes, mounted at /auth:
 *
 *   POST /auth/magic-link  { email, next? }  -> { ok: true }            (mails a link)
 *   POST /auth/verify      { token, next? }  -> { ok: true, redirect }  (sets the session cookie)
 *   POST /auth/logout                        -> { ok: true }            (clears it)
 *   GET  /auth/session                       -> { signed_in }           (no-store; the static pages' header)
 *
 * Verifying is a POST on purpose: mail scanners pre-fetch GET links and would
 * burn the single-use token. The emailed link opens the static /login/verify
 * page, which POSTs the token (and the next path from its own URL) when the
 * human clicks a button.
 */
import { Hono, type Context } from 'hono';
import {
  DEFAULT_REDIRECT,
  clientAtMagicLinkCap,
  consumeMagicLink,
  issueMagicLink,
  safeNextPath,
} from '../auth/magic-link';
import { requireSameOrigin } from '../auth/middleware';
import {
  clearedSessionCookie,
  createSession,
  destroySession,
  getSessionUser,
  readSessionId,
  sessionCookie,
} from '../auth/session';
import { findOrCreateUserByEmail, normalizeEmail } from '../db/client';
import { isLocalEnvironment } from '../lib/email';
import { ApiError } from '../lib/errors';
import { readBodyBytes } from '../lib/http';
import { clientIp, enforceRateLimit } from '../lib/rate-limit';
import type { AppEnv } from '../types';

/** These bodies hold an email address or a token; anything bigger is not a sign-in request. */
const MAX_BODY_BYTES = 4096;

async function readJsonObject(c: Context<AppEnv>): Promise<Record<string, unknown>> {
  // Capped while reading: these routes are public, and a body without Content-Length
  // must not be buffered whole before it is refused.
  const raw = new TextDecoder().decode(await readBodyBytes(c.req.raw, MAX_BODY_BYTES));
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new ApiError('invalid_request', 'The request body must be a JSON object.');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new ApiError('invalid_request', 'The request body must be a JSON object.');
  }
  return parsed as Record<string, unknown>;
}

export const authRouter = new Hono<AppEnv>();

// Also covers the routes that set the cookie: without it a hostile page could
// sign a visitor in to the attacker's account (login CSRF).
authRouter.use('*', requireSameOrigin);
authRouter.use('*', async (c, next) => {
  await next();
  c.header('Cache-Control', 'no-store');
});

authRouter.post('/magic-link', async (c) => {
  const ip = clientIp(c.req.raw);
  await enforceRateLimit(c.env, 'RL_AUTH', ip);
  const body = await readJsonObject(c);
  const email = normalizeEmail(body.email);
  if (!email) throw new ApiError('invalid_request', 'Enter a valid email address.');
  const now = Date.now();
  // Depends only on the client, never on the address, so it reveals nothing about an account.
  if (await clientAtMagicLinkCap(c.env.DB, ip, now)) {
    throw new ApiError('rate_limited', 'Too many sign-in emails were requested from your network in the last hour. Try again later.', {
      headers: { 'retry-after': '3600' },
    });
  }

  // The answer is the same whether or not an account exists, a link was sent or
  // the hourly cap was hit: it must not reveal anything about the address.
  const issued = await issueMagicLink(c.env, { email, next: safeNextPath(body.next), ip, now });
  // Local development works without a mail provider: the link that could not be mailed is handed back.
  const unsent = issued !== null && !issued.delivery.ok && issued.delivery.error === 'not_configured';
  const devLink = unsent && isLocalEnvironment(c.env) ? issued.link : null;
  return c.json({ ok: true, ...(devLink ? { dev_link: devLink } : {}) });
});

authRouter.post('/verify', async (c) => {
  // Same limiter, separate counter: a sign-in must not be blocked by link requests from the same IP.
  await enforceRateLimit(c.env, 'RL_AUTH', `verify:${clientIp(c.req.raw)}`);
  const body = await readJsonObject(c);
  const now = Date.now();
  const email = await consumeMagicLink(c.env.DB, body.token, now);
  if (!email) {
    throw new ApiError(
      'invalid_request',
      'This sign-in link is not valid: it has expired, was already used or is incomplete. Request a new one.',
    );
  }
  const { user } = await findOrCreateUserByEmail(c.env.DB, email, now);
  const session = await createSession(c.env.DB, user.id, now);
  c.header('Set-Cookie', sessionCookie(c.env, session.id));
  return c.json({ ok: true, redirect: safeNextPath(body.next) ?? DEFAULT_REDIRECT });
});

/**
 * Whether this browser is signed in, for the header of the static pages (site/public/assets/js/session.js):
 * the pages are the same cached HTML for everyone, so the header asks here. Without our cookie the
 * answer is false and D1 is not read; with one, the session is checked as for any signed-in route
 * (getSessionUser: an expired session is deleted). A suspended account is signed in: it can open the
 * dashboard, which tells it why nothing else works. The cookie is never cleared here: a request sent
 * with an old cookie must not sign out a session that another tab has just started.
 */
authRouter.get('/session', async (c) => {
  if (readSessionId(c.req.raw) === null) return c.json({ signed_in: false });
  return c.json({ signed_in: (await getSessionUser(c, c.env)) !== null });
});

authRouter.post('/logout', async (c) => {
  const sessionId = readSessionId(c.req.raw);
  if (sessionId) await destroySession(c.env.DB, sessionId);
  c.header('Set-Cookie', clearedSessionCookie(c.env));
  return c.json({ ok: true });
});
