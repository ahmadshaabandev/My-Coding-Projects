// POST /api/tools/pdf, the free PDF tools: always marked, never stored, limited per client.
import { env } from 'cloudflare:workers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PDF, RATE_LIMITS } from '../src/config';
import { all, first, run } from '../src/db/client';
import { enforceToolPdfLimit } from '../src/pdf/limits';
import type { BrowserUsageRow, Env, RateLimitBinding } from '../src/types';
import { dohAnswer, errorOf, requestUrl } from './app-helpers';
import { browserErrorResponse, footerOf, mockBrowser, pdfEnv, pdfResponse, postTool, type MockBrowser } from './pdf-helpers';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

let ipSeq = 0;
/** A fresh client address per test, so the hourly counters never meet. */
const nextIp = (): string => `203.0.113.${++ipSeq}`;
const allow: RateLimitBinding = { limit: () => Promise.resolve({ success: true }) };
const limited = (browser: MockBrowser, overrides: Partial<Env> = {}): Env => pdfEnv(browser, { RATE_LIMITS_DISABLED: '0', RL_TOOLS_PDF: allow, ...overrides });

describe('POST /api/tools/pdf: one image used many times', () => {
  it('counts every use of an inlined image against the image budget, before the document is built', async () => {
    // A real 1x1 PNG padded to 1 MB: one download, but 200 copies of its data: URI in the document.
    const png = new Uint8Array(1024 * 1024);
    png.set(Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0)));
    const fetched: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = requestUrl(input);
      if (url.hostname === 'cloudflare-dns.com') return dohAnswer(url);
      fetched.push(url.href);
      return new Response(png.slice(), { headers: { 'content-type': 'image/png' } });
    });
    const browser = mockBrowser();
    const items = Array.from({ length: 200 }, (_, i) => ({ n: String(i) }));
    const response = await postTool(
      { tool: 'html-to-pdf', html: '{{#items}}<img src="https://img.example.org/a.png">{{/items}}', data: { items } },
      pdfEnv(browser),
      { 'cf-connecting-ip': nextIp() },
    );
    expect(response.status).toBe(422);
    expect(await errorOf(response)).toMatchObject({ code: 'template_error', details: { limit: PDF.maxAssetBytes } });
    expect(fetched).toEqual(['https://img.example.org/a.png']);
    expect(browser.calls).toEqual([]);

    // The same image a few times is fine.
    const few = await postTool(
      { tool: 'html-to-pdf', html: '{{#items}}<img src="https://img.example.org/a.png">{{/items}}', data: { items: items.slice(0, 3) } },
      pdfEnv(browser),
      { 'cf-connecting-ip': nextIp() },
    );
    expect(few.status).toBe(200);
    expect(browser.calls).toHaveLength(1);
  });
});

describe('POST /api/tools/pdf', () => {
  it('html-to-pdf: the PDF as a download, marked on every page, never stored, browser time recorded without an account', async () => {
    const browser = mockBrowser(() => pdfResponse('3-pages', 777));
    const marker = `tool-${Date.now()}`;
    const response = await postTool({ tool: 'html-to-pdf', html: `<h1>${marker}</h1>`, css: 'h1 { color: red }', pdf: { format: 'letter', landscape: true } }, pdfEnv(browser));
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/pdf');
    expect(response.headers.get('content-disposition')).toBe('attachment; filename="html-to-pdf.pdf"');
    expect(response.headers.get('x-ltc-pages')).toBe('3');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(String.fromCharCode(...new Uint8Array(await response.arrayBuffer()).subarray(0, 5))).toBe('%PDF-');

    const { options } = browser.calls[0]!;
    expect(options).toMatchObject({ setJavaScriptEnabled: false, allowRequestPattern: ['^data:'], cacheTTL: 0 });
    expect(options.pdfOptions).toMatchObject({ format: 'letter', landscape: true, displayHeaderFooter: true });
    expect(footerOf(options)).toContain(PDF.freeMark);
    expect((options as { html: string }).html).toContain(marker);

    const rows = await all<BrowserUsageRow>(env.DB, "SELECT * FROM browser_usage WHERE source = 'tool' AND browser_ms = 777");
    expect(rows).toMatchObject([{ user_id: null, status: 200, pages: 3 }]);
    expect((await env.BUCKET.list({ prefix: 'r/' })).objects.filter((object) => object.key.endsWith('.pdf'))).toEqual([]);
    expect((await first<{ n: number }>(env.DB, "SELECT COUNT(*) AS n FROM renders WHERE format = 'pdf'"))!.n).toBe(0);
  });

  it('invoice and certificate use the starter template with the data; the PDF is always marked', async () => {
    const browser = mockBrowser();
    const invoice = await postTool({ tool: 'invoice', data: { seller_name: 'Fernhill Studio', items: [{ description: 'Tool item', amount: '5.00' }] } }, pdfEnv(browser));
    expect(invoice.status).toBe(200);
    expect(invoice.headers.get('content-disposition')).toBe('attachment; filename="invoice.pdf"');
    expect((browser.calls[0]!.options as { html: string }).html).toContain('Tool item');

    const certificate = await postTool({ tool: 'certificate', data: { recipient_name: 'Mira Okafor' } }, pdfEnv(browser));
    expect(certificate.status).toBe(200);
    expect(browser.calls[1]!.options.pdfOptions).toMatchObject({ landscape: true });
    for (const call of browser.calls) {
      expect(footerOf(call.options)).toContain(PDF.freeMark);
      expect(Number.parseFloat(call.options.pdfOptions!.margin!.bottom as string)).toBeGreaterThanOrEqual(PDF.freeMarkMinBottomMm);
    }
  });

  it.each([
    ['an unknown tool', { tool: 'payslip' }, '"tool" must be one of'],
    ['html-to-pdf without html', { tool: 'html-to-pdf' }, '"html" is required'],
    ['html for the invoice tool', { tool: 'invoice', html: '<p>x</p>' }, 'send "data", not "html"'],
    ['margins (not offered by the tools)', { tool: 'invoice', pdf: { margin: { top: '1mm' } } }, 'Unknown field "pdf.margin"'],
    ['an unknown field', { tool: 'invoice', filename: 'x.pdf' }, 'Unknown field "filename"'],
    ['bad data', { tool: 'invoice', data: { items: 'x' } }, '"items" must be a list'],
  ])('refuses %s with 400 and renders nothing', async (_label, body, message) => {
    const browser = mockBrowser();
    const response = await postTool(body, pdfEnv(browser), { 'cf-connecting-ip': nextIp() });
    expect(response.status).toBe(400);
    expect((await errorOf(response)).message).toContain(message);
    expect(browser.calls).toEqual([]);
  });

  it('refuses cross-site requests', async () => {
    const response = await postTool({ tool: 'invoice' }, pdfEnv(mockBrowser()), { origin: 'https://evil.example' });
    expect(response.status).toBe(403);
    expect((await errorOf(response)).code).toBe('forbidden');
  });
});

describe('POST /api/tools/pdf: limits', () => {
  it(`allows ${PDF.toolPdfsPerHour} PDFs per client and hour, then 429 with Retry-After to the next hour`, async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-25T10:15:00Z'));
    const browser = mockBrowser();
    const ip = nextIp();
    for (let i = 1; i <= PDF.toolPdfsPerHour; i++) {
      expect((await postTool({ tool: 'html-to-pdf', html: `<p>${i}</p>` }, limited(browser), { 'cf-connecting-ip': ip })).status, `PDF ${i}`).toBe(200);
    }
    const refused = await postTool({ tool: 'html-to-pdf', html: '<p>one more</p>' }, limited(browser), { 'cf-connecting-ip': ip });
    expect(refused.status).toBe(429);
    expect(refused.headers.get('retry-after')).toBe(String(45 * 60));
    expect(await errorOf(refused)).toMatchObject({ code: 'rate_limited', details: { limit: PDF.toolPdfsPerHour } });
    expect(browser.calls).toHaveLength(PDF.toolPdfsPerHour);
    // Another client is not affected; the next hour starts afresh.
    expect((await postTool({ tool: 'html-to-pdf', html: '<p>x</p>' }, limited(browser), { 'cf-connecting-ip': nextIp() })).status).toBe(200);
    vi.setSystemTime(new Date('2026-11-25T11:00:00Z'));
    expect((await postTool({ tool: 'html-to-pdf', html: '<p>x</p>' }, limited(browser), { 'cf-connecting-ip': ip })).status).toBe(200);
  });

  it('does not count a request the template rules refuse', async () => {
    const ip = nextIp();
    const browser = mockBrowser();
    for (let i = 0; i < PDF.toolPdfsPerHour + 2; i++) {
      expect((await postTool({ tool: 'html-to-pdf', html: '<style>@import "x.css";</style>' }, limited(browser), { 'cf-connecting-ip': ip })).status).toBe(422);
    }
    expect((await postTool({ tool: 'html-to-pdf', html: '<p>ok</p>' }, limited(browser), { 'cf-connecting-ip': ip })).status).toBe(200);
  });

  it('answers 429 when the RL_TOOLS_PDF burst limiter says no', async () => {
    const keys: string[] = [];
    const deny: RateLimitBinding = { limit: ({ key }) => (keys.push(key), Promise.resolve({ success: false })) };
    const ip = nextIp();
    const browser = mockBrowser();
    const response = await postTool({ tool: 'html-to-pdf', html: '<p>x</p>' }, limited(browser, { RL_TOOLS_PDF: deny }), { 'cf-connecting-ip': ip });
    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after')).toBe(String(RATE_LIMITS.RL_TOOLS_PDF.periodSeconds));
    expect(keys).toEqual([ip]);
    expect(browser.calls).toEqual([]);
  });

  it(`asks for Turnstile after ${PDF.toolTurnstileAfterPdfs} PDFs in the hour when TURNSTILE_SECRET_KEY is set`, async () => {
    const verified: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = requestUrl(input);
      if (url.hostname !== 'challenges.cloudflare.com') throw new Error(`unexpected request ${url.href}`);
      const token = (init?.body as FormData).get('response') as string;
      verified.push(token);
      return Response.json({ success: token === 'good-token' });
    });
    const browser = mockBrowser();
    const bindings = limited(browser, { TURNSTILE_SECRET_KEY: 'secret-not-real', TURNSTILE_SITE_KEY: '0x4AAAAAAAsitekey' });
    const ip = nextIp();
    for (let i = 0; i < PDF.toolTurnstileAfterPdfs; i++) {
      expect((await postTool({ tool: 'html-to-pdf', html: `<p>${i}</p>` }, bindings, { 'cf-connecting-ip': ip })).status).toBe(200);
    }
    const challenged = await postTool({ tool: 'html-to-pdf', html: '<p>next</p>' }, bindings, { 'cf-connecting-ip': ip });
    expect(challenged.status).toBe(403);
    expect(await errorOf(challenged)).toMatchObject({ code: 'verification_required', details: { site_key: '0x4AAAAAAAsitekey' } });
    expect((await postTool({ tool: 'html-to-pdf', html: '<p>next</p>', turnstile: 'bad-token' }, bindings, { 'cf-connecting-ip': ip })).status).toBe(403);
    expect((await postTool({ tool: 'html-to-pdf', html: '<p>next</p>', turnstile: 'good-token' }, bindings, { 'cf-connecting-ip': ip })).status).toBe(200);
    expect(verified).toEqual(['bad-token', 'good-token']);
    expect(browser.calls).toHaveLength(PDF.toolTurnstileAfterPdfs + 1);
  });

  it('never asks for Turnstile without TURNSTILE_SECRET_KEY', async () => {
    const ip = nextIp();
    const browser = mockBrowser();
    for (let i = 0; i < PDF.toolPdfsPerHour; i++) {
      expect((await postTool({ tool: 'html-to-pdf', html: `<p>${i}</p>` }, limited(browser), { 'cf-connecting-ip': ip })).status).toBe(200);
    }
  });
});

describe('POST /api/tools/pdf: the daily cap per network (the owner\'s caps of 2026-11-30)', () => {
  const DAY_LIMIT_MESSAGE = (wait: string): string =>
    `You have made the ${PDF.toolPdfsPerDay} free PDFs for today, the daily limit of the free PDF tools (days end at 00:00 UTC). Try again in ${wait}, or use POST /v1/pdf with an API key.`;
  const counter = async (bucket: string): Promise<number> => (await first<{ count: number }>(env.DB, 'SELECT count FROM tool_usage WHERE bucket = ?1', bucket))?.count ?? 0;
  const hourIndex = (iso: string): number => Math.floor(Date.parse(iso) / 3_600_000);
  const dayIndex = (iso: string): number => Math.floor(Date.parse(iso) / 86_400_000);
  let netSeq = 0;
  /** Two addresses of one fresh IPv6 /64, which the limits count as one client, and the client key they share. */
  const nextNetwork = (): { a: string; b: string; key: string } => {
    const n = (++netSeq).toString(16);
    return { a: `2001:db8:d2:${n}::1`, b: `2001:db8:d2:${n}:ffff::2`, key: `2001:db8:d2:${n}::/64` };
  };
  /** Makes `count` PDFs from `ip`, at most toolPdfsPerHour in each hour from `firstHour` (UTC) of 2026-11-25 on; returns the next hour. */
  const fill = async (browser: MockBrowser, ip: string, count: number, firstHour: number): Promise<number> => {
    let hour = firstHour;
    let made = 0;
    while (made < count) {
      vi.setSystemTime(new Date(Date.UTC(2026, 10, 25, hour, 5)));
      for (let i = 0; i < PDF.toolPdfsPerHour && made < count; i++, made++) {
        expect((await postTool({ tool: 'invoice', data: { seller_name: `Seller ${made}` } }, limited(browser), { 'cf-connecting-ip': ip })).status, `PDF ${made + 1}`).toBe(200);
      }
      hour++;
    }
    return hour;
  };

  it('is more than the hourly limit, so it takes more than one hour to reach', () => {
    expect(PDF.toolPdfsPerDay).toBeGreaterThan(PDF.toolPdfsPerHour);
  });

  it(`refuses the ${PDF.toolPdfsPerDay + 1}th PDF of a UTC day from one network with 429, the day's message and Retry-After to 00:00 UTC, while the hour has room`, async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const browser = mockBrowser();
    const net = nextNetwork();
    const next = await fill(browser, net.a, PDF.toolPdfsPerDay, 9);
    expect(browser.calls).toHaveLength(PDF.toolPdfsPerDay);
    // A new hour of the same day: nothing made in it yet, but the day is used up, for both addresses of the /64.
    vi.setSystemTime(new Date(Date.UTC(2026, 10, 25, next, 20)));
    const at = new Date(Date.now()).toISOString();
    expect(await counter(`pdft:${net.key}:${hourIndex(at)}`)).toBe(0);
    for (const ip of [net.a, net.b]) {
      const refused = await postTool({ tool: 'certificate', data: { recipient_name: 'One More' } }, limited(browser), { 'cf-connecting-ip': ip });
      expect(refused.status).toBe(429);
      const wait = Date.UTC(2026, 10, 26) - Date.now();
      expect(refused.headers.get('retry-after')).toBe(String(wait / 1000));
      expect(await errorOf(refused)).toMatchObject({
        code: 'rate_limited',
        message: DAY_LIMIT_MESSAGE(`${Math.floor(wait / 3_600_000)} hours 40 minutes`),
        details: { limit: PDF.toolPdfsPerDay, period_seconds: 86_400 },
      });
    }
    expect(browser.calls).toHaveLength(PDF.toolPdfsPerDay);
    // Refused before anything was counted: the hour stays empty and the day at its limit.
    expect(await counter(`pdft:${net.key}:${hourIndex(at)}`)).toBe(0);
    expect(await counter(`pdftd:${net.key}:${dayIndex(at)}`)).toBe(PDF.toolPdfsPerDay);
    // Another network is not affected.
    expect((await postTool({ tool: 'html-to-pdf', html: '<p>other network</p>' }, limited(browser), { 'cf-connecting-ip': nextNetwork().a })).status).toBe(200);
    expect((await postTool({ tool: 'html-to-pdf', html: '<p>other address</p>' }, limited(browser), { 'cf-connecting-ip': nextIp() })).status).toBe(200);
    // The next UTC day allows again, from its first second.
    vi.setSystemTime(new Date('2026-11-26T00:00:00Z'));
    expect((await postTool({ tool: 'html-to-pdf', html: '<p>tomorrow</p>' }, limited(browser), { 'cf-connecting-ip': net.b })).status).toBe(200);
    expect(await counter(`pdftd:${net.key}:${dayIndex('2026-11-26T00:00:00Z')}`)).toBe(1);
  });

  it('says how long until 00:00 UTC in minutes in the last hour of the day', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const browser = mockBrowser();
    const ip = nextIp();
    await fill(browser, ip, PDF.toolPdfsPerDay, 20);
    vi.setSystemTime(new Date('2026-11-25T23:35:00Z'));
    const refused = await postTool({ tool: 'html-to-pdf', html: '<p>late</p>' }, limited(browser), { 'cf-connecting-ip': ip });
    expect(refused.status).toBe(429);
    expect(refused.headers.get('retry-after')).toBe(String(25 * 60));
    expect((await errorOf(refused)).message).toBe(DAY_LIMIT_MESSAGE('25 minutes'));
  });

  it('leaves the hourly limit first: past it the answer is the hour\'s, and a PDF the hour refuses uses nothing of the day', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-25T14:15:00Z'));
    const browser = mockBrowser();
    const ip = nextIp();
    for (let i = 0; i < PDF.toolPdfsPerHour; i++) {
      expect((await postTool({ tool: 'html-to-pdf', html: `<p>${i}</p>` }, limited(browser), { 'cf-connecting-ip': ip })).status).toBe(200);
    }
    for (let i = 0; i < 3; i++) {
      const refused = await postTool({ tool: 'html-to-pdf', html: '<p>over the hour</p>' }, limited(browser), { 'cf-connecting-ip': ip });
      expect(refused.status).toBe(429);
      expect(refused.headers.get('retry-after')).toBe(String(45 * 60));
      expect(await errorOf(refused)).toMatchObject({
        code: 'rate_limited',
        message: `You have made the ${PDF.toolPdfsPerHour} free PDFs for this hour. Try again in 45 minutes, or use POST /v1/pdf with an API key.`,
        details: { limit: PDF.toolPdfsPerHour, period_seconds: 3600 },
      });
    }
    expect(await counter(`pdftd:${ip}:${dayIndex('2026-11-25T14:15:00Z')}`)).toBe(PDF.toolPdfsPerHour);
    // The rest of the day's PDFs in the following hours: every one of them is made.
    const next = await fill(browser, ip, PDF.toolPdfsPerDay - PDF.toolPdfsPerHour, 15);
    expect(browser.calls).toHaveLength(PDF.toolPdfsPerDay);
    // With the hour and the day both used up, the answer is the day's: its Retry-After is the real wait.
    vi.setSystemTime(new Date(Date.UTC(2026, 10, 25, next - 1, 30)));
    const both = await postTool({ tool: 'html-to-pdf', html: '<p>both</p>' }, limited(browser), { 'cf-connecting-ip': ip });
    expect(both.status).toBe(429);
    expect(both.headers.get('retry-after')).toBe(String((Date.UTC(2026, 10, 26) - Date.now()) / 1000));
    expect(await errorOf(both)).toMatchObject({ details: { limit: PDF.toolPdfsPerDay, period_seconds: 86_400 } });
  });

  it('counts a failed print toward the day exactly as toward the hour: both keep it', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // Browser Run's own failure (500) and a document the browser refuses (422): neither gives the count back.
    let call = 0;
    const browser = mockBrowser(() => (++call % 2 === 1 ? browserErrorResponse(500, 'Internal error') : browserErrorResponse(422, 'Document could not be printed')));
    const ip = nextIp();
    const day = `pdftd:${ip}:${dayIndex('2026-11-25T09:10:00Z')}`;
    const statuses: number[] = [];
    // Two hours of failed prints: as many as the day allows.
    expect(2 * PDF.toolPdfsPerHour).toBe(PDF.toolPdfsPerDay);
    for (const hour of [9, 10]) {
      vi.setSystemTime(new Date(Date.UTC(2026, 10, 25, hour, 10)));
      for (let i = 0; i < PDF.toolPdfsPerHour; i++) {
        const before = { hour: await counter(`pdft:${ip}:${hourIndex(new Date(Date.now()).toISOString())}`), day: await counter(day) };
        const response = await postTool({ tool: 'html-to-pdf', html: `<p>${hour}-${i}</p>` }, limited(browser), { 'cf-connecting-ip': ip });
        statuses.push(response.status);
        // Each failed print stays counted, once in the hour and once in the day.
        expect(await counter(`pdft:${ip}:${hourIndex(new Date(Date.now()).toISOString())}`)).toBe(before.hour + 1);
        expect(await counter(day)).toBe(before.day + 1);
      }
      if (hour === 9) {
        // The hour kept every failed print: its next request is refused by the hour, the day still has room.
        const refused = await postTool({ tool: 'html-to-pdf', html: '<p>x</p>' }, limited(browser), { 'cf-connecting-ip': ip });
        expect(refused.status).toBe(429);
        expect((await errorOf(refused)).details).toEqual({ limit: PDF.toolPdfsPerHour, period_seconds: 3600 });
      }
    }
    expect(new Set(statuses)).toEqual(new Set([500, 422]));
    expect(browser.calls).toHaveLength(PDF.toolPdfsPerDay);
    // The day kept them too: in the next hour, with nothing made in it, the day refuses.
    vi.setSystemTime(new Date('2026-11-25T11:10:00Z'));
    const refused = await postTool({ tool: 'html-to-pdf', html: '<p>after failures</p>' }, limited(mockBrowser()), { 'cf-connecting-ip': ip });
    expect(refused.status).toBe(429);
    expect((await errorOf(refused)).details).toEqual({ limit: PDF.toolPdfsPerDay, period_seconds: 86_400 });
  });

  it('asks for Turnstile by the hour\'s count and does not count the day for a request it sends back', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = requestUrl(input);
      if (url.hostname !== 'challenges.cloudflare.com') throw new Error(`unexpected request ${url.href}`);
      return Response.json({ success: false });
    });
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-25T16:10:00Z'));
    const browser = mockBrowser();
    const bindings = limited(browser, { TURNSTILE_SECRET_KEY: 'secret-not-real', TURNSTILE_SITE_KEY: '0x4AAAAAAAsitekey' });
    const ip = nextIp();
    for (let i = 0; i < PDF.toolTurnstileAfterPdfs; i++) {
      expect((await postTool({ tool: 'html-to-pdf', html: `<p>${i}</p>` }, bindings, { 'cf-connecting-ip': ip })).status).toBe(200);
    }
    for (let i = 0; i < 3; i++) expect((await postTool({ tool: 'html-to-pdf', html: '<p>no check</p>' }, bindings, { 'cf-connecting-ip': ip })).status).toBe(403);
    expect(await counter(`pdftd:${ip}:${dayIndex('2026-11-25T16:10:00Z')}`)).toBe(PDF.toolTurnstileAfterPdfs);
    expect(await counter(`pdft:${ip}:${hourIndex('2026-11-25T16:10:00Z')}`)).toBe(PDF.toolTurnstileAfterPdfs);
  });

  /** Sets a client's hour and day counts at `iso`, as earlier PDFs would have left them. */
  const seed = async (client: string, iso: string, hourCount: number, dayCount: number): Promise<void> => {
    await run(env.DB, 'INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, ?2, ?3)', `pdft:${client}:${hourIndex(iso)}`, hourCount, (hourIndex(iso) + 1) * 3_600_000);
    await run(env.DB, 'INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, ?2, ?3)', `pdftd:${client}:${dayIndex(iso)}`, dayCount, (dayIndex(iso) + 1) * 86_400_000);
  };
  const limitedEnv = (): Env => ({ ...env, RATE_LIMITS_DISABLED: '0', TURNSTILE_SECRET_KEY: undefined }) as Env;

  it('lets exactly one of several requests sent together take the day\'s last PDF', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-25T13:20:00Z'));
    const browser = mockBrowser();
    const ip = nextIp();
    await seed(ip, '2026-11-25T13:20:00Z', 0, PDF.toolPdfsPerDay - 1);
    const responses = await Promise.all(Array.from({ length: 4 }, (_, i) => postTool({ tool: 'html-to-pdf', html: `<p>together ${i}</p>` }, limited(browser), { 'cf-connecting-ip': ip })));
    expect(responses.map((response) => response.status).sort()).toEqual([200, 429, 429, 429]);
    expect(browser.calls).toHaveLength(1);
    for (const refused of responses.filter((response) => response.status === 429)) {
      expect(refused.headers.get('retry-after')).toBe(String((Date.UTC(2026, 10, 26) - Date.now()) / 1000));
      expect(await errorOf(refused)).toMatchObject({ code: 'rate_limited', details: { limit: PDF.toolPdfsPerDay, period_seconds: 86_400 } });
    }
    // The same through the limit itself, five at once: one passes, and the last millisecond of the day is still refused.
    const client = '2001:db8:d2:ffff::/64';
    await seed(client, '2026-11-25T13:20:00Z', 0, PDF.toolPdfsPerDay - 1);
    const now = Date.parse('2026-11-25T13:20:00Z');
    const settled = await Promise.allSettled(Array.from({ length: 5 }, () => enforceToolPdfLimit(limitedEnv(), client, null, null, now)));
    expect(settled.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    for (const result of settled) if (result.status === 'rejected') expect(result.reason).toMatchObject({ code: 'rate_limited', details: { limit: PDF.toolPdfsPerDay } });
    const late = await enforceToolPdfLimit(limitedEnv(), client, null, null, Date.parse('2026-11-25T23:59:59.999Z')).catch((error: unknown) => error);
    expect(late).toMatchObject({ code: 'rate_limited', headers: { 'retry-after': '1' }, details: { limit: PDF.toolPdfsPerDay } });
    expect((late as Error).message).toBe(DAY_LIMIT_MESSAGE('1 minute'));
    await expect(enforceToolPdfLimit(limitedEnv(), client, null, null, Date.parse('2026-11-26T00:00:00.000Z'))).resolves.toBeUndefined();
  });

  it('answers with the day when the PDF that fills the hour also fills the day while another request waits', async () => {
    const iso = '2026-11-25T17:40:00Z';
    const now = Date.parse(iso);
    const client = '2001:db8:d2:fffe::/64';
    await seed(client, iso, PDF.toolPdfsPerHour - 1, PDF.toolPdfsPerDay - 1);
    // This request looks first and sees room in both; another one then takes the last PDF of the hour and of
    // the day before this one counts.
    let raced = false;
    const db = {
      prepare(sql: string) {
        const statement = env.DB.prepare(sql);
        if (raced || !sql.startsWith('INSERT INTO tool_usage')) return statement;
        raced = true;
        return {
          bind: (...params: unknown[]) => ({
            first: async <T>() => {
              await enforceToolPdfLimit(limitedEnv(), client, null, null, now);
              return statement.bind(...params).first<T>();
            },
          }),
        };
      },
    } as unknown as D1Database;
    const refused = await enforceToolPdfLimit({ ...limitedEnv(), DB: db }, client, null, null, now).catch((error: unknown) => error);
    expect(raced).toBe(true);
    expect(refused).toMatchObject({ code: 'rate_limited', headers: { 'retry-after': String((Date.UTC(2026, 10, 26) - now) / 1000) }, details: { limit: PDF.toolPdfsPerDay, period_seconds: 86_400 } });
    // The counts are those of the hourly refusal: this request kept its place in the hour, none in the day.
    expect(await counter(`pdft:${client}:${hourIndex(iso)}`)).toBe(PDF.toolPdfsPerHour + 1);
    expect(await counter(`pdftd:${client}:${dayIndex(iso)}`)).toBe(PDF.toolPdfsPerDay);
  });

  it('expires the day\'s count at 00:00 UTC, so the daily cleanup removes it like the hour\'s', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-25T18:42:00Z'));
    const ip = nextIp();
    expect((await postTool({ tool: 'html-to-pdf', html: '<p>one</p>' }, limited(mockBrowser()), { 'cf-connecting-ip': ip })).status).toBe(200);
    const rows = await all<{ bucket: string; count: number; expires_at: number }>(env.DB, 'SELECT bucket, count, expires_at FROM tool_usage WHERE bucket IN (?1, ?2) ORDER BY bucket', `pdft:${ip}:${hourIndex('2026-11-25T18:42:00Z')}`, `pdftd:${ip}:${dayIndex('2026-11-25T18:42:00Z')}`);
    expect(rows).toEqual([
      { bucket: `pdft:${ip}:${hourIndex('2026-11-25T18:42:00Z')}`, count: 1, expires_at: Date.parse('2026-11-25T19:00:00Z') },
      { bucket: `pdftd:${ip}:${dayIndex('2026-11-25T18:42:00Z')}`, count: 1, expires_at: Date.parse('2026-11-26T00:00:00Z') },
    ]);
  });
});

