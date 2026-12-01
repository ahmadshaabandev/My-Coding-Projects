// Helpers for the AI image tests (tests/ai-*.test.ts). They drive the real Worker app with the
// "mock" AI provider (AI_PROVIDER = "mock" in wrangler.toml's top-level [vars]): no model is
// called, mockAi (src/ai/mock.ts) counts the calls, keeps the prompts and takes queued failures.
// Outbound requests (Cloudflare's security resolver, Turnstile, Web Risk, Resend) are a mocked fetch.
import { env } from 'cloudflare:workers';
import { vi } from 'vitest';
import { mockAi } from '../src/ai/mock';
import { run } from '../src/db/client';
import { randomId, toHex } from '../src/lib/crypto';
import type { Env } from '../src/types';
import { ORIGIN, bearer, call } from './app-helpers';

export const RESEND_URL = 'https://api.resend.com/emails';
export const TURNSTILE_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
export const RESOLVER_HOST = 'security.cloudflare-dns.com';
export const WEB_RISK_HOST = 'webrisk.googleapis.com';

export interface Outbound {
  emails: { to: string; subject: string; text: string }[];
  resolved: string[];
  webRisk: string[];
  turnstile: number;
  /** Hosts the security resolver answers 0.0.0.0 / EDE(16) Censored for. */
  blocked: Set<string>;
  /** Hosts it answers NXDOMAIN for. */
  missing: Set<string>;
  /** URLs Web Risk lists. */
  unsafe: Set<string>;
  turnstilePasses: boolean;
  resolverDown: boolean;
}

/** Mocks every outbound request the AI routes make. Anything else fails the test. */
export function mockOutbound(): Outbound {
  const state: Outbound = { emails: [], resolved: [], webRisk: [], turnstile: 0, blocked: new Set(), missing: new Set(), unsafe: new Set(), turnstilePasses: true, resolverDown: false };
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    if (url.href === RESEND_URL) {
      const body = JSON.parse(String(init?.body)) as { to: string; subject: string; text: string };
      state.emails.push({ to: body.to, subject: body.subject, text: body.text });
      return Response.json({ id: `em_${state.emails.length}` });
    }
    if (url.href === TURNSTILE_URL) {
      state.turnstile++;
      return Response.json({ success: state.turnstilePasses });
    }
    if (url.host === RESOLVER_HOST) {
      const name = url.searchParams.get('name') ?? '';
      state.resolved.push(name);
      if (state.resolverDown) return new Response('down', { status: 503 });
      if (state.blocked.has(name)) {
        return Response.json({ Status: 0, Answer: [{ name, type: 1, TTL: 60, data: '0.0.0.0' }], Comment: ['EDE(16): Censored'] });
      }
      if (state.missing.has(name)) return Response.json({ Status: 3 });
      return Response.json({ Status: 0, Answer: [{ name, type: 1, TTL: 60, data: '93.184.216.34' }] });
    }
    if (url.host === WEB_RISK_HOST) {
      const uri = url.searchParams.get('uri') ?? '';
      state.webRisk.push(uri);
      return Response.json(state.unsafe.has(uri) ? { threat: { threatTypes: ['SOCIAL_ENGINEERING'], expireTime: '2026-12-01T00:00:00Z' } } : {});
    }
    throw new Error(`unexpected outbound request: ${url.href}`);
  });
  return state;
}

export function resetAi(): void {
  mockAi.reset();
}

/** Bindings with the per-client limits counted (the suite switches them off by default). */
export const limited: Env = { ...env, RATE_LIMITS_DISABLED: undefined };

/** A fresh client address per call, so the per-client daily limits of one test never meet another's. */
let ipSeq = 0;
export function freshIp(): string {
  ipSeq++;
  return `198.51.${Math.floor(ipSeq / 250) % 250}.${(ipSeq % 250) + 1}`;
}

/** A public JSON request the way the tool pages send it. */
export function postTool(path: string, body: unknown, options: { ip?: string; bindings?: Env; headers?: Record<string, string> } = {}): Promise<Response> {
  return call(
    path,
    {
      method: 'POST',
      headers: { origin: ORIGIN, 'content-type': 'application/json', 'cf-connecting-ip': options.ip ?? freshIp(), ...(options.headers ?? {}) },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    },
    options.bindings ?? env,
  );
}

export const COVER_PREVIEW = '/api/tools/ai/cover-preview';
export const QR_PREVIEW = '/api/tools/ai/qr-preview';
export const REPORT = '/api/tools/ai/report';

export const PREVIEW_BODY = { title: 'Ten ways to plan a garden', style: 'soft-gradient', turnstile_token: 'test-token' };

/** POST /api/ai/{path} with a session cookie, or /v1/ai/{path} with an API key. */
export function postAccount(auth: { cookie: string } | { key: string }, path: 'covers' | 'qr', body: unknown, bindings: Env = env): Promise<Response> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  let url: string;
  if ('cookie' in auth) {
    headers.cookie = auth.cookie;
    headers.origin = ORIGIN;
    url = `/api/ai/${path}`;
  } else {
    Object.assign(headers, bearer(auth.key));
    url = `/v1/ai/${path}`;
  }
  return call(url, { method: 'POST', headers, body: JSON.stringify(body) }, bindings);
}

/** A stored OG check (og_checks) as the preview checkers leave it, with this page text. */
export async function storeCheck(fields: { url: string; title?: string | null; description?: string | null; siteName?: string | null }, now = Date.now()): Promise<string> {
  const id = `chk_${toHex(crypto.getRandomValues(new Uint8Array(8)))}`;
  const host = new URL(fields.url).host;
  const result = {
    id,
    url: fields.url,
    final_url: fields.url,
    status: 200,
    fetched_at: new Date(now).toISOString(),
    response_ms: 10,
    cached: false,
    expires_at: new Date(now + 600_000).toISOString(),
    page: { title: fields.title ?? null, description: fields.description ?? null, canonical: null, favicon: null, theme_color: null },
    og: { title: fields.title ?? null, description: fields.description ?? null, image: null, image_alt: null, image_width: null, image_height: null, url: null, type: null, site_name: fields.siteName ?? null },
    twitter: {},
    image: null,
    robots: {},
    checks: [],
    preview: { title: fields.title ?? null, description: fields.description ?? null, domain: host, site_name: fields.siteName ?? null, image: null, favicon: null },
  };
  await run(env.DB, 'INSERT INTO og_checks (id, url_key, result, created_at, expires_at) VALUES (?1, ?2, ?3, ?4, ?5)', id, fields.url, JSON.stringify(result), now, now + 600_000);
  return id;
}

/** Gives the account a top-up of `images` images. */
export async function addTopup(userId: string, images: number, now = Date.now()): Promise<void> {
  await run(
    env.DB,
    'INSERT INTO topups (id, user_id, paddle_transaction_id, images, remaining, created_at, expires_at) VALUES (?1, ?2, ?3, ?4, ?4, ?5, ?6)',
    randomId('tu'),
    userId,
    randomId('txn'),
    images,
    now,
    now + 365 * 24 * 3600 * 1000,
  );
}

/** The path of an /i/ai/ URL the API answered with. */
export const pathOf = (url: string): string => new URL(url).pathname;

/*
 * env.DB as a request that stopped or stalled at one statement would see it (tests of stopped AI requests:
 * tests/ai-stopped-requests.test.ts). `matches(sql, values)` picks the statements; a batch() holding one of
 * them is affected as a whole, as D1 runs a batch as one transaction.
 */
type Matcher = (sql: string, values: unknown[]) => boolean;

/** Wraps `db` so that prepare(sql).bind(...values) returns `onMatch(statement)` for the matching statements. */
function proxyDb(db: D1Database, matches: Matcher, onMatch: (bound: D1PreparedStatement) => D1PreparedStatement, onBatch: (statements: D1PreparedStatement[], run: () => Promise<D1Result[]>) => Promise<D1Result[]>): D1Database {
  return new Proxy(db, {
    get(target, prop) {
      if (prop === 'prepare') {
        return (sql: string) => {
          const statement = target.prepare(sql);
          return new Proxy(statement, {
            get(real, name) {
              if (name !== 'bind') {
                const value = Reflect.get(real, name, real) as unknown;
                return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(real) : value;
              }
              return (...values: unknown[]) => (matches(sql, values) ? onMatch(real.bind(...values)) : real.bind(...values));
            },
          });
        };
      }
      if (prop === 'batch') return (statements: D1PreparedStatement[]) => onBatch(statements, () => target.batch(statements));
      const value = Reflect.get(target, prop, target) as unknown;
      return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
    },
  });
}

const stopped = (): Promise<never> => Promise.reject(new Error('D1_ERROR: the Worker stopped here (simulated)'));

/** The matching statements fail when they run, as a Worker that stopped there leaves things: run/first/all reject, and a batch() holding one rejects as a whole. */
export function failingDb(db: D1Database, matches: Matcher): D1Database {
  const broken = new WeakSet<object>();
  return proxyDb(
    db,
    matches,
    () => {
      const fake = { run: stopped, first: stopped, all: stopped, raw: stopped } as unknown as D1PreparedStatement;
      broken.add(fake);
      return fake;
    },
    (statements, run) => (statements.some((statement) => broken.has(statement)) ? stopped() : run()),
  );
}

/** A batch() holding a matching statement commits, and then its answer is lost: it rejects as if D1 had failed. */
export function lostAnswerDb(db: D1Database, matches: Matcher): D1Database {
  const marked = new WeakSet<object>();
  return proxyDb(
    db,
    matches,
    (bound) => {
      marked.add(bound);
      return bound;
    },
    async (statements, run) => {
      if (!statements.some((statement) => marked.has(statement))) return run();
      await run();
      return stopped();
    },
  );
}

/**
 * A matching statement's run() commits, and then its answer is lost: it rejects as if D1 had failed. For statements
 * run on their own (the 90% / 100% notice claims of src/lib/quota.ts); batch() is not affected.
 */
export function lostRunAnswerDb(db: D1Database, matches: Matcher): D1Database {
  return proxyDb(
    db,
    matches,
    (bound) =>
      ({
        run: async () => {
          await bound.run();
          return stopped();
        },
      }) as unknown as D1PreparedStatement,
    (_statements, run) => run(),
  );
}

/** A batch() holding a matching statement waits for release() before it runs; `reached` resolves when the first one gets there. */
export function gatedDb(db: D1Database, matches: Matcher): { db: D1Database; reached: Promise<void>; release: () => void } {
  const marked = new WeakSet<object>();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  let reach!: () => void;
  const reached = new Promise<void>((resolve) => (reach = resolve));
  const gated = proxyDb(
    db,
    matches,
    (bound) => {
      marked.add(bound);
      return bound;
    },
    async (statements, run) => {
      if (statements.some((statement) => marked.has(statement))) {
        reach();
        await gate;
      }
      return run();
    },
  );
  return { db: gated, reached, release };
}
