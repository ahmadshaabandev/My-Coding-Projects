// GET /auth/session through the real Worker: what the static pages' header asks to show "Dashboard" and
// "Sign out" (site/public/assets/js/session.js). Never cached, no D1 read without the session cookie, and
// the session checked like every signed-in route when there is one.
import { env } from 'cloudflare:workers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSession } from '../src/auth/session';
import { AUTH } from '../src/config';
import { all, run } from '../src/db/client';
import { ORIGIN, call, createUser, sessionCookieFor } from './app-helpers';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function session(cookie?: string): Promise<{ status: number; body: unknown; cacheControl: string | null; setCookie: string | null }> {
  const response = await call('/auth/session', cookie === undefined ? {} : { headers: { cookie } });
  return { status: response.status, body: await response.json(), cacheControl: response.headers.get('cache-control'), setCookie: response.headers.get('set-cookie') };
}

describe('GET /auth/session', () => {
  it('answers signed_in false without the session cookie, and reads nothing from D1', async () => {
    const statements = vi.spyOn(env.DB, 'prepare');
    const batches = vi.spyOn(env.DB, 'batch');
    for (const cookie of [undefined, '', 'theme=dark; other=1', `${AUTH.sessionCookie}=`, `${AUTH.sessionCookie}=not-a-session-id`]) {
      const answer = await session(cookie);
      expect(answer, String(cookie)).toEqual({ status: 200, body: { signed_in: false }, cacheControl: 'no-store', setCookie: null });
    }
    expect(statements).not.toHaveBeenCalled();
    expect(batches).not.toHaveBeenCalled();
  });

  it('answers signed_in true for a live session, never cached and without touching the cookie', async () => {
    const user = await createUser();
    const answer = await session(await sessionCookieFor(user.id));
    expect(answer).toEqual({ status: 200, body: { signed_in: true }, cacheControl: 'no-store', setCookie: null });
  });

  it('counts a suspended account as signed in: it can open the dashboard, which says why', async () => {
    const user = await createUser('starter');
    await run(env.DB, 'UPDATE users SET suspended_at = ?1 WHERE id = ?2', Date.now(), user.id);
    expect((await session(await sessionCookieFor(user.id))).body).toEqual({ signed_in: true });
  });

  it('answers false for an unknown session, an expired one (which it deletes) and a deleted account', async () => {
    const statements = vi.spyOn(env.DB, 'prepare');
    const unknown = await session(`${AUTH.sessionCookie}=${'A'.repeat(43)}`);
    expect(unknown).toEqual({ status: 200, body: { signed_in: false }, cacheControl: 'no-store', setCookie: null });
    // A cookie shaped like ours is looked up: one session read, nothing else.
    expect(statements.mock.calls.map(([sql]) => sql)).toEqual(['SELECT user_id, expires_at FROM sessions WHERE id_hash = ?']);

    const expiring = await createUser();
    const now = Date.now();
    const expired = await createSession(env.DB, expiring.id, now - AUTH.sessionTtlMs - 1);
    expect((await session(`${AUTH.sessionCookie}=${expired.id}`)).body).toEqual({ signed_in: false });
    expect(await all(env.DB, 'SELECT id_hash FROM sessions WHERE user_id = ?1', expiring.id)).toEqual([]);

    const gone = await createUser();
    const cookie = await sessionCookieFor(gone.id);
    await run(env.DB, 'DELETE FROM users WHERE id = ?1', gone.id);
    expect((await session(cookie)).body).toEqual({ signed_in: false });
  });

  it('turns false once the browser signs out with POST /auth/logout', async () => {
    const user = await createUser();
    const cookie = await sessionCookieFor(user.id);
    expect((await session(cookie)).body).toEqual({ signed_in: true });
    const logout = await call('/auth/logout', { method: 'POST', headers: { cookie, origin: ORIGIN, 'content-length': '0' } });
    expect(logout.status).toBe(200);
    expect((await session(cookie)).body).toEqual({ signed_in: false });
  });

  it('carries the security headers of every Worker answer, and is a GET: other methods are not routed', async () => {
    const response = await call('/auth/session');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('content-type')).toMatch(/^application\/json/);
    const post = await call('/auth/session', { method: 'POST', headers: { origin: ORIGIN, 'content-length': '0' } });
    expect(post.status).toBe(404);
  });
});
