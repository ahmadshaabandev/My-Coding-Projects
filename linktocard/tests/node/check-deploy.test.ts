// scripts/check-deploy.mjs (npm run check:deploy), run as a real process against a fake deployment on
// 127.0.0.1 that answers the public routes the script reads. What is under test is the billing part:
//   - it prints whether checkout is open, and `--checkout open|closed` makes that a check;
//   - on a Whop deployment GET /api/config carries no Paddle settings and its `whop` block exactly while
//     checkout is open, and an unsigned POST /api/webhooks/whop answers 401 (WHOP_WEBHOOK_SECRET is set).
//     With checkout open and the webhook answering 503 (the secret missing), a buyer would be charged on
//     Whop and never get the plan: the check fails;
//   - a Paddle deployment is checked as before, and its Whop webhook is not called;
//   - office files to PDF (OFFICE_ENABLED): it prints whether the switch is on, read from one signed-out
//     POST /api/office/convert (401 while on, 503 while off; no file is sent, nothing is converted or charged), and
//     `--office on|off` makes that a check, with the three tool pages answering 200 (on) or 404 (off). Production runs
//     it with `--office on` since the ship of 2026-12-12 (GO-LIVE.md section 21).
// Nothing here reaches the network: the fake answers everything, and the script gets no API key.
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const SCRIPT = join(ROOT, 'scripts/check-deploy.mjs');
const source = readFileSync(SCRIPT, 'utf8');
/** The /terms sentences the script looks for, read from the script itself. */
const sentence = (name: string): string => {
  const found = new RegExp(`^const ${name} = '([^']+)'$`, 'm').exec(source)?.[1];
  if (!found) throw new Error(`no ${name} in scripts/check-deploy.mjs`);
  return found;
};
const WHOP_SENTENCE = sentence('WHOP_SENTENCE');
const PADDLE_SENTENCE = sentence('PADDLE_SENTENCE');

/** What the fake deployment answers: who sells, whether checkout is open, and what the Whop webhook says. */
interface Deployment {
  provider: 'whop' | 'paddle';
  checkoutOpen: boolean;
  whopBlock: boolean;
  webhook: 401 | 503;
  /** OFFICE_ENABLED and the site feature office: on (pages 200, signed-out convert 401) or off (pages 404, convert 503). */
  office?: 'on' | 'off';
}

/** The four states of the two Whop secrets on a Worker built before checkout needed the webhook secret too. */
const BOTH: Deployment = { provider: 'whop', checkoutOpen: true, whopBlock: true, webhook: 401 };
const KEY_ONLY: Deployment = { provider: 'whop', checkoutOpen: true, whopBlock: true, webhook: 503 };
const NEITHER: Deployment = { provider: 'whop', checkoutOpen: false, whopBlock: false, webhook: 503 };
const SECRET_ONLY: Deployment = { provider: 'whop', checkoutOpen: false, whopBlock: false, webhook: 401 };
const PADDLE: Deployment = { provider: 'paddle', checkoutOpen: false, whopBlock: false, webhook: 503 };

/** A PNG's signature and IHDR, which is all the script reads of a playground render. */
const png = (width: number, height: number): Buffer => {
  const bytes = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes, 0);
  bytes.writeUInt32BE(13, 8);
  bytes.write('IHDR', 12, 'latin1');
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes;
};

let deployment: Deployment = BOTH;
let webhookCalls = 0;
let officeCalls: string[] = [];
const OFFICE_PAGES = ['/tools/word-to-pdf', '/tools/excel-to-pdf', '/tools/powerpoint-to-pdf'];
const rendered = new Set<string>();
let server: Server;
let base = '';

function answer(request: IncomingMessage, response: ServerResponse): void {
  const url = new URL(request.url ?? '/', 'http://fake');
  const send = (status: number, type: string, body: string | Buffer, headers: Record<string, string> = {}): void => {
    response.writeHead(status, { 'content-type': type, ...headers });
    response.end(body);
  };
  const json = (status: number, body: unknown): void => send(status, 'application/json', JSON.stringify(body));
  if (request.method === 'POST' && url.pathname === '/api/webhooks/whop') {
    webhookCalls += 1;
    return deployment.webhook === 401
      ? json(401, { error: { code: 'unauthorized', message: 'Invalid Whop signature.' } })
      : json(503, { error: { code: 'not_configured', message: 'Whop webhooks are not configured.' } });
  }
  if (url.pathname === '/api/office/convert') {
    officeCalls.push(`${request.method} ${url.search} ${request.headers['x-file-type'] ?? ''} ${request.headers.cookie ?? ''}`.trim());
    // The Worker reads the switch first (503), then the session (401): the script sends no cookie.
    return deployment.office === 'on'
      ? json(401, { error: { code: 'unauthorized', message: 'Sign in to continue.' } })
      : json(503, { error: { code: 'not_configured', message: 'Office files to PDF are not enabled yet.' } });
  }
  if (OFFICE_PAGES.includes(url.pathname) && deployment.office !== 'on') return send(404, 'text/html', '<p>Not found</p>');
  if (url.pathname === '/api/config') {
    const whop = deployment.provider === 'whop';
    return json(200, {
      environment: 'production',
      paddle: whop ? null : { environment: 'production', client_token: 'live_not_a_real_token', prices: {} },
      billing: { provider: deployment.provider, checkout_open: deployment.checkoutOpen },
      whop: deployment.whopBlock ? { environment: 'production' } : null,
    });
  }
  if (url.pathname === '/healthz') return json(200, { ok: true });
  if (url.pathname === '/openapi.yaml') return send(200, 'text/yaml', 'openapi: 3.1.0\n');
  if (url.pathname === '/v1/usage') return json(401, { error: { code: 'unauthorized' } });
  if (url.pathname === '/playground/card.png') {
    const hit = rendered.has(url.search);
    rendered.add(url.search);
    return send(200, 'image/png', png(1200, 630), { 'x-ltc-cache': hit ? 'hit' : 'miss' });
  }
  if (url.pathname === '/no-such-page') return send(404, 'text/html', '<p>Not found</p>');
  const body =
    url.pathname === '/terms'
      ? `<p>${deployment.provider === 'whop' ? WHOP_SENTENCE : PADDLE_SENTENCE}</p>`
      : url.pathname === '/refund'
        ? '<p>Ask within 30 days.</p>'
        : '<p>A page.</p>';
  return send(200, 'text/html; charset=utf-8', body, url.pathname === '/' ? { 'content-security-policy': "default-src 'self'; script-src 'self'" } : {});
}

beforeAll(async () => {
  server = createServer(answer);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

/** Runs the script against the fake in `state`; never rejects. */
function run(state: Deployment, args: string[] = []): Promise<{ code: number; out: string }> {
  deployment = state;
  webhookCalls = 0;
  officeCalls = [];
  rendered.clear();
  const env = { ...process.env };
  for (const name of ['LTC_API_KEY', 'LTC_SITE_ID', 'LTC_SITE_SECRET']) delete env[name];
  // The fake is local: never through a proxy, whatever the environment configures.
  for (const name of ['NO_PROXY', 'no_proxy']) env[name] = [env[name], '127.0.0.1', 'localhost'].filter(Boolean).join(',');
  return new Promise((resolve) => {
    execFile(process.execPath, [SCRIPT, base, ...args], { env, timeout: 60_000 }, (error, stdout, stderr) => {
      const code = error ? (typeof error.code === 'number' ? error.code : 1) : 0;
      resolve({ code, out: `${stdout}${stderr}` });
    });
  });
}
const failures = (out: string): string[] => out.split('\n').filter((line) => line.startsWith('FAIL'));

describe('check:deploy on a Whop deployment', () => {
  it('passes with checkout open and the webhook secret set, and says so', async () => {
    const { code, out } = await run(BOTH, ['--checkout', 'open']);
    expect(failures(out)).toEqual([]);
    expect(code).toBe(0);
    for (const line of ['billing provider: whop', 'checkout: open', 'whop environment: production', 'whop webhook: secret set']) expect(out).toContain(`${line}\n`);
    expect(out).toContain('ok   checkout is open (billing.checkout_open)');
    expect(out).toContain('ok   POST /api/webhooks/whop unsigned -> 401 "Invalid Whop signature." (the secret is set: purchases reach their accounts)');
    expect(out).toContain('ok   /terms has the Whop payment-processor sentence verbatim');
    expect(out).toContain(`check:deploy OK (${base})`);
    expect(webhookCalls).toBe(1);
  });

  it('fails while checkout is open and the webhook answers 503: a purchase would be charged and not granted', async () => {
    for (const args of [[], ['--checkout', 'open']]) {
      const { code, out } = await run(KEY_ONLY, args);
      expect(code, args.join(' ')).toBe(1);
      expect(out).toContain('whop webhook: NOT configured (WHOP_WEBHOOK_SECRET missing)\n');
      expect(failures(out)).toEqual([expect.stringMatching(/^FAIL POST \/api\/webhooks\/whop unsigned -> 401 "Invalid Whop signature\." .*\[503 /)]);
      expect(out).not.toContain('check:deploy OK');
    }
  });

  it('fails `--checkout open` when the deployment shows "Coming soon", and passes `--checkout closed` there', async () => {
    for (const state of [NEITHER, SECRET_ONLY]) {
      const open = await run(state, ['--checkout', 'open']);
      expect(open.code).toBe(1);
      expect(open.out).toContain('checkout: closed\n');
      expect(failures(open.out)).toEqual([expect.stringMatching(/^FAIL checkout is open \(billing\.checkout_open\)/)]);
      const closed = await run(state, ['--checkout=closed']);
      expect(failures(closed.out)).toEqual([]);
      expect(closed.code).toBe(0);
      // Without an expectation a closed checkout is reported, not failed: staging after go-live is closed on purpose.
      const plain = await run(state);
      expect(plain.code).toBe(0);
      expect(plain.out).toContain('checkout: closed\n');
    }
  });

  it('fails when /api/config disagrees with itself: no whop block while open, or one while closed', async () => {
    const { code, out } = await run({ ...BOTH, whopBlock: false }, ['--checkout', 'open']);
    expect(code).toBe(1);
    expect(failures(out)).toEqual([expect.stringMatching(/^FAIL \/api\/config has whop block while checkout is open/)]);
    const stale = await run({ ...NEITHER, whopBlock: true });
    expect(stale.code).toBe(1);
    expect(failures(stale.out)).toEqual([expect.stringMatching(/^FAIL \/api\/config has no whop block while checkout is closed/)]);
  });
});

describe('check:deploy on a Paddle deployment', () => {
  it('checks the Paddle seller sentence as before and leaves the Whop webhook alone', async () => {
    const { code, out } = await run(PADDLE);
    expect(failures(out)).toEqual([]);
    expect(code).toBe(0);
    expect(out).toContain('billing provider: paddle\n');
    expect(out).toContain('checkout: closed\n');
    expect(out).toContain('ok   /terms has the Merchant of Record sentence verbatim');
    expect(out).not.toContain('whop webhook');
    expect(webhookCalls).toBe(0);
  });
});

describe('check:deploy and office files to PDF', () => {
  it('`--office on` passes where the switch is on and the three pages are published, and says so', async () => {
    const { code, out } = await run({ ...BOTH, office: 'on' }, ['--checkout', 'open', '--office', 'on']);
    expect(failures(out)).toEqual([]);
    expect(code).toBe(0);
    expect(out).toContain('office: on\n');
    expect(out).toContain('ok   POST /api/office/convert signed out -> 401 "Sign in to continue." (OFFICE_ENABLED is "true")');
    for (const path of OFFICE_PAGES) expect(out).toContain(`ok   GET ${path} -> 200 html, no cookie`);
    // One signed-out request with the page's type header and no file: nothing is converted or charged.
    expect(officeCalls).toEqual(['POST ?type=docx docx']);
  });

  it('`--office on` fails where the switch is off (503) and the pages are missing (404)', async () => {
    const { code, out } = await run({ ...BOTH, office: 'off' }, ['--office=on']);
    expect(code).toBe(1);
    expect(out).toContain('office: off\n');
    expect(failures(out)).toEqual([
      expect.stringMatching(/^FAIL POST \/api\/office\/convert signed out -> 401 "Sign in to continue\." \(OFFICE_ENABLED is "true"\)  \[503 /),
      ...OFFICE_PAGES.map((path) => expect.stringMatching(new RegExp(`^FAIL GET ${path} -> 200 html, no cookie  \\[404 `))),
    ]);
  });

  it('`--office off` passes where it is off and fails where it is on; without the option the state is only printed', async () => {
    const off = await run({ ...BOTH, office: 'off' }, ['--office', 'off']);
    expect(failures(off.out)).toEqual([]);
    expect(off.code).toBe(0);
    expect(off.out).toContain('ok   POST /api/office/convert -> 503 "Office files to PDF are not enabled yet." (OFFICE_ENABLED is not "true")');
    for (const path of OFFICE_PAGES) expect(off.out).toContain(`ok   GET ${path} -> 404`);
    const on = await run({ ...BOTH, office: 'on' }, ['--office', 'off']);
    expect(on.code).toBe(1);
    expect(failures(on.out)[0]).toMatch(/^FAIL POST \/api\/office\/convert -> 503/);
    for (const office of ['on', 'off'] as const) {
      const plain = await run({ ...BOTH, office });
      expect(failures(plain.out)).toEqual([]);
      expect(plain.code).toBe(0);
      expect(plain.out).toContain(`office: ${office}\n`);
    }
  });
});

describe('check:deploy arguments', () => {
  it('refuses an unknown --checkout or --office value, a second URL or no URL', async () => {
    for (const args of [['--checkout', 'maybe'], ['--checkout'], ['--office', 'yes'], ['--office'], ['https://example.invalid']]) {
      const { code, out } = await run(BOTH, args);
      expect(code, args.join(' ')).toBe(2);
      expect(out).toContain('usage: npm run check:deploy -- <base-url> [--checkout open|closed] [--office on|off]');
    }
    const none = await new Promise<number>((resolve) => execFile(process.execPath, [SCRIPT], (error) => resolve(error && typeof error.code === 'number' ? error.code : 0)));
    expect(none).toBe(2);
  });
});
