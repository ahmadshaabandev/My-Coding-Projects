// Tool 3 (AI-SPEC.md section 6) through the real Worker app with the mock provider: the URL rules,
// Cloudflare's security resolver, Google Web Risk (only with WEB_RISK_API_KEY), our blocklist, the
// refusal log, the free QR preview and the paid PNG plus SVG, and the abuse report route.
import jsQR from 'jsqr';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockAi } from '../src/ai/mock';
import { checkQrTarget, hostAndParents, parseQrUrl } from '../src/ai/url-safety';
import { AI } from '../src/config';
import { all, first, run } from '../src/db/client';
import { ApiError } from '../src/lib/errors';
import type { Env } from '../src/types';
import { QR_PREVIEW, REPORT, freshIp, limited, mockOutbound, pathOf, postAccount, postTool, resetAi, type Outbound } from './ai-helpers';
import { apiKeyFor, bytesOf, call, createUser, errorOf, pngDimensions, sessionCookieFor, usageOf } from './app-helpers';
import { decodePng } from './helpers';

let outbound: Outbound;
beforeEach(() => {
  resetAi();
  outbound = mockOutbound();
});
afterEach(() => vi.restoreAllMocks());

function reasonOf(run: () => unknown): string | undefined {
  try {
    run();
  } catch (error) {
    if (error instanceof ApiError) return String(error.details?.reason ?? error.code);
    throw error;
  }
  return undefined;
}

async function decodeServed(url: string): Promise<string | null> {
  const raster = await decodePng(await bytesOf(await call(pathOf(url))));
  return jsQR(new Uint8ClampedArray(raster.pixels.buffer, raster.pixels.byteOffset, raster.pixels.byteLength), raster.width, raster.height)?.data ?? null;
}

const refusals = (target: string) => all<{ kind: string; reason: string; user_id: string | null }>(env.DB, "SELECT kind, reason, user_id FROM ai_abuse_log WHERE target = ?1 AND kind = 'refusal'", target);

describe('URL rules', () => {
  it('accepts http and https addresses with a public host name, normalised', () => {
    expect(parseQrUrl('https://Example.COM/Path?q=1#x').text).toBe('https://example.com/Path?q=1#x');
    expect(parseQrUrl('  http://shop.example.co.uk/a  ').text).toBe('http://shop.example.co.uk/a');
    expect(parseQrUrl('https://bücher.de/').text).toBe('https://xn--bcher-kva.de/');
    expect(reasonOf(() => parseQrUrl('https://test.example/'))).toBe('not_public_host');
  });

  it('refuses everything else with a reason', () => {
    const cases: [string, string][] = [
      ['ftp://example.com/file', 'not_http'],
      ['javascript:alert(1)', 'not_http'],
      ['mailto:someone@example.com', 'not_http'],
      ['example.com/no-scheme', 'not_http'],
      ['https://user:pass@example.com/', 'credentials'],
      ['https://user@example.com/', 'credentials'],
      ['http://192.168.1.10/', 'ip_address'],
      ['http://8.8.8.8/', 'ip_address'],
      ['http://[2001:db8::1]/', 'ip_address'],
      ['http://localhost:8080/', 'not_public_host'],
      ['https://printer.local/', 'not_public_host'],
      ['https://intranet/', 'not_public_host'],
      ['https://bit.ly/abc', 'shortener'],
      ['https://www.bit.ly/abc', 'shortener'],
      ['https://t.co/abc', 'shortener'],
      ['https://youtu.be/abc', 'shortener'],
      [`https://example.com/${'a'.repeat(AI.qr.maxUrlChars)}`, 'too_long'],
    ];
    for (const [url, reason] of cases) expect(reasonOf(() => parseQrUrl(url)), url).toBe(reason);
    expect(reasonOf(() => parseQrUrl(''))).toBe('invalid_request');
    expect(reasonOf(() => parseQrUrl(42))).toBe('invalid_request');
    expect(hostAndParents('a.b.example.com')).toEqual(['a.b.example.com', 'b.example.com', 'example.com']);
  });
});

describe('URL safety lookups', () => {
  it('Cloudflare security resolver: a blocked domain is refused and logged', async () => {
    outbound.blocked.add('malware.testcategory.com');
    const target = 'https://malware.testcategory.com/download';
    await expect(checkQrTarget(env, target, null, Date.now())).rejects.toMatchObject({ code: 'url_refused', details: { reason: 'blocked_domain', source: 'cloudflare' } });
    expect(outbound.resolved).toContain('malware.testcategory.com');
    expect(await refusals(target)).toEqual([{ kind: 'refusal', reason: 'blocked_domain:cloudflare', user_id: null }]);
  });

  it('a domain that does not exist is refused; a resolver that cannot answer is 502, never a pass', async () => {
    outbound.missing.add('no-such-place.example.org');
    await expect(checkQrTarget(env, 'https://no-such-place.example.org/', null, Date.now())).rejects.toMatchObject({ details: { reason: 'no_such_domain' } });
    outbound.resolverDown = true;
    await expect(checkQrTarget(env, 'https://fine.example.org/', null, Date.now())).rejects.toMatchObject({ code: 'ai_unavailable', status: 502 });
  });

  it('our blocklist blocks the host and every subdomain', async () => {
    await run(env.DB, 'INSERT INTO ai_url_blocklist (host, reason, created_at) VALUES (?1, ?2, ?3)', 'bad-example.com', 'reported phishing', Date.now());
    const target = 'https://login.bad-example.com/account';
    await expect(checkQrTarget(env, target, null, Date.now())).rejects.toMatchObject({ details: { reason: 'blocked_domain', source: 'blocklist' } });
    expect(outbound.resolved).not.toContain('login.bad-example.com');
    expect(await refusals(target)).toEqual([{ kind: 'refusal', reason: 'blocked_domain:blocklist', user_id: null }]);
    expect(await checkQrTarget(env, 'https://good-example.com/', null, Date.now())).toBe('https://good-example.com/');
  });

  it('Google Web Risk is asked only when WEB_RISK_API_KEY is set', async () => {
    const listed = 'https://phish.example.net/login';
    outbound.unsafe.add(listed);
    expect(await checkQrTarget(env, listed, null, Date.now())).toBe(listed);
    expect(outbound.webRisk).toEqual([]);
    const withKey: Env = { ...env, WEB_RISK_API_KEY: 'test-web-risk-key-not-real' };
    await expect(checkQrTarget(withKey, listed, null, Date.now())).rejects.toMatchObject({ details: { reason: 'blocked_url', source: 'web_risk' } });
    expect(outbound.webRisk).toEqual([listed]);
    expect(await checkQrTarget(withKey, 'https://safe.example.net/', null, Date.now())).toBe('https://safe.example.net/');
    expect((await refusals(listed)).map((row) => row.reason)).toEqual(['blocked_url:web_risk']);
  });

  it('logs rule refusals that concern safety, not typing mistakes', async () => {
    await expect(checkQrTarget(env, 'https://bit.ly/x1', null, Date.now())).rejects.toBeInstanceOf(ApiError);
    await expect(checkQrTarget(env, 'ftp://example.com/x1', null, Date.now())).rejects.toBeInstanceOf(ApiError);
    expect((await refusals('https://bit.ly/x1')).map((row) => row.reason)).toEqual(['shortener']);
    expect(await refusals('ftp://example.com/x1')).toEqual([]);
  });
});

describe('QR routes', () => {
  it('free preview: a verified, marked 600 x 600 PNG that decodes to the URL', async () => {
    const url = 'https://example.com/menu/today?table=12';
    const response = await postTool(QR_PREVIEW, { url, style: 'paper-cut', palette: ['#14532d', '#fde68a'], turnstile_token: 't' });
    expect(response.status, await response.clone().text()).toBe(200);
    const json = (await response.json()) as { image_url: string; verified: boolean; attempt: number; encoded_url: string; background_id: string };
    expect(json).toMatchObject({ verified: true, encoded_url: url });
    expect(json.attempt).toBeGreaterThanOrEqual(1);
    expect(pngDimensions(await bytesOf(await call(pathOf(json.image_url))))).toEqual({ width: 600, height: 600 });
    expect(await decodeServed(json.image_url)).toBe(url);
    expect(mockAi.prompts[0]).toContain(AI.qrLayout);
    const row = await first<{ meta: string }>(env.DB, "SELECT meta FROM ai_assets WHERE parent_id = ?1 AND kind = 'preview'", json.background_id);
    expect(JSON.parse(row!.meta)).toMatchObject({ tool: 'qr', attempt: json.attempt });
  });

  it('refuses a blocked domain before any model call or preview count, and logs it', async () => {
    outbound.blocked.add('phishing.testcategory.com');
    const target = 'https://phishing.testcategory.com/';
    const response = await postTool(QR_PREVIEW, { url: target, style: 'geometric', turnstile_token: 't' }, { bindings: limited });
    expect(response.status).toBe(422);
    expect(await errorOf(response)).toMatchObject({ code: 'url_refused', details: { reason: 'blocked_domain' } });
    expect(mockAi.generateCalls).toBe(0);
    expect((await refusals(target)).length).toBe(1);
    const shortener = await postTool(QR_PREVIEW, { url: 'https://tinyurl.com/abc', style: 'geometric', turnstile_token: 't' });
    expect((await errorOf(shortener)).details).toMatchObject({ reason: 'shortener' });
    // Without a token nothing is looked up.
    outbound.resolved.length = 0;
    expect((await postTool(QR_PREVIEW, { url: 'https://example.com/', style: 'geometric' })).status).toBe(403);
    expect(outbound.resolved).toEqual([]);
  });

  it('paid: 1 credit, a 2048 x 2048 PNG and the QR layer as SVG, both decoding to the URL; reuses the preview background', async () => {
    const url = 'https://example.com/event/2026';
    const shown = (await (await postTool(QR_PREVIEW, { url, style: 'watercolor', turnstile_token: 't' })).json()) as { background_id: string };
    mockAi.reset();
    const user = await createUser('starter');
    const cookie = await sessionCookieFor(user.id);
    const response = await postAccount({ cookie }, 'qr', { url, background_id: shown.background_id });
    expect(response.status, await response.clone().text()).toBe(200);
    const json = (await response.json()) as { id: string; png_url: string; svg_url: string; verified: boolean; credits_used: number; attempt: number };
    expect(json).toMatchObject({ verified: true, credits_used: 1 });
    expect(mockAi.generateCalls).toBe(0);
    expect((await usageOf(user.id)).used).toBe(1);
    expect(pngDimensions(await bytesOf(await call(pathOf(json.png_url))))).toEqual({ width: 2048, height: 2048 });
    expect(await decodeServed(json.png_url)).toBe(url);

    const svg = await call(pathOf(json.svg_url));
    expect(svg.status).toBe(200);
    expect(svg.headers.get('content-type')).toBe('image/svg+xml');
    expect(svg.headers.get('content-security-policy')).toContain("default-src 'none'");
    const svgText = await svg.text();
    expect(svgText.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(svgText).not.toContain('<image');
    const { rasterize } = await import('../src/render/engine');
    const layer = await rasterize(svgText, 600);
    expect(jsQR(new Uint8ClampedArray(layer.pixels.buffer, layer.pixels.byteOffset, layer.pixels.byteLength), layer.width, layer.height)?.data).toBe(url);

    // The API key route, with a new background; a Free account needs top-up credits.
    const key = await apiKeyFor(user.id);
    expect((await postAccount({ key: key.secret }, 'qr', { url, style: 'bold-flat' })).status).toBe(200);
    const free = await createUser('free');
    const refused = await postAccount({ cookie: await sessionCookieFor(free.id) }, 'qr', { url, style: 'bold-flat' });
    expect(refused.status).toBe(402);
    expect((await errorOf(refused)).code).toBe('ai_credits_required');
  });

  it('paid: a refused URL is never generated or charged, and the refusal names the account', async () => {
    outbound.blocked.add('malware.wicar.org');
    const user = await createUser('starter');
    const response = await postAccount({ cookie: await sessionCookieFor(user.id) }, 'qr', { url: 'http://malware.wicar.org/data/', style: 'geometric' });
    expect(response.status).toBe(422);
    expect(mockAi.generateCalls).toBe(0);
    expect((await usageOf(user.id)).used).toBe(0);
    expect(await refusals('http://malware.wicar.org/data/')).toEqual([{ kind: 'refusal', reason: 'blocked_domain:cloudflare', user_id: user.id }]);
  });
});

describe('abuse reports', () => {
  it('logs the report, emails support and answers 202', async () => {
    const response = await postTool(REPORT, { url_or_id: 'https://example.com/qr-target', reason: 'This code leads to a fake login page.', email: 'Reporter@Example.com' });
    expect(response.status).toBe(202);
    const row = await first<{ kind: string; reason: string; email: string }>(env.DB, "SELECT * FROM ai_abuse_log WHERE kind = 'report' AND target = ?1", 'https://example.com/qr-target');
    expect(row).toMatchObject({ kind: 'report', reason: 'This code leads to a fake login page.', email: 'reporter@example.com' });
    expect(outbound.emails).toHaveLength(1);
    expect(outbound.emails[0]).toMatchObject({ to: env.SUPPORT_EMAIL, subject: 'Link To Card: AI image abuse report' });
  });

  it('checks the fields and limits reports per client per day', async () => {
    expect((await postTool(REPORT, { url_or_id: 'x', reason: 'r', email: 'not an email' })).status).toBe(400);
    expect((await postTool(REPORT, { url_or_id: 'x' })).status).toBe(400);
    expect((await postTool(REPORT, { reason: 'r' })).status).toBe(400);
    expect((await postTool(REPORT, { url_or_id: 'x', reason: 'y'.repeat(AI.abuse.maxReasonChars + 1) })).status).toBe(400);
    const ip = freshIp();
    for (let i = 0; i < AI.abuse.reportsPerIpPerDay; i++) expect((await postTool(REPORT, { url_or_id: `t${i}`, reason: 'r' }, { ip, bindings: limited })).status).toBe(202);
    expect((await postTool(REPORT, { url_or_id: 'one more', reason: 'r' }, { ip, bindings: limited })).status).toBe(429);
  });
});
