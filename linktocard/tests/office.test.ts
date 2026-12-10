// Office files to PDF (src/office/service.ts, POST /api/office/convert), with the container mocked: the OFFICE
// Durable Object namespace is a stand-in whose fetch reads Gotenberg's multipart form and answers a PDF made with
// pdf-lib (or an error). The owner's scope of round 3 (2026-12-10): 1 credit per file, charged once and only after a
// successful conversion; the Free plan's monthly images pay; 25 MB per file; 100 pages per PDF, a PDF over that
// refused and not charged; nothing stored (no R2 object, no D1 row with the file); one conversion per account at a time.
import { PDFDocument } from '@cantoo/pdf-lib';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { PLANS } from '../src/billing/plans';
import { DAY_MS, OFFICE } from '../src/config';
import { all, run } from '../src/db/client';
import { runCleanup } from '../src/lib/cleanup';
import { claimOfficeRun, officeFormStream, officePdfName, officeRunBucket } from '../src/office/service';
import type { Env } from '../src/types';
import { ORIGIN, call, createUser, errorOf, sessionCookieFor, setUsed, usageOf } from './app-helpers';
import { addTopup } from './ai-helpers';

/** A file that starts like a ZIP file, as .docx, .xlsx and .pptx files do. */
function officeBytes(size = 2048): Uint8Array {
  const bytes = new Uint8Array(size);
  bytes.set([0x50, 0x4b, 0x03, 0x04]);
  for (let i = 4; i < size; i++) bytes[i] = i % 251;
  return bytes;
}

async function pdfOf(pages: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage([200, 200]);
  return doc.save({ useObjectStreams: false });
}

interface ContainerCall {
  instance: string;
  fileName: string | null;
  fileType: string | null;
  bytes: number;
  fields: string[];
}

type Answer = (form: FormData) => Promise<Response> | Response;

/** The OFFICE namespace stand-in: records each call and answers with `answer`. */
function mockOffice(answer: Answer): { namespace: DurableObjectNamespace; calls: ContainerCall[] } {
  const calls: ContainerCall[] = [];
  const namespace = {
    getByName(instance: string) {
      return {
        async fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
          const request = new Request(input, init);
          const form = await request.formData();
          const file = form.get('files');
          calls.push({
            instance,
            fileName: file instanceof File ? file.name : null,
            fileType: file instanceof File ? file.type : null,
            bytes: file instanceof File ? file.size : -1,
            fields: [...form.keys()],
          });
          return answer(form);
        },
      };
    },
  } as unknown as DurableObjectNamespace;
  return { namespace, calls };
}

const pdfAnswer = (pages: number): Answer => async () => new Response(await pdfOf(pages), { headers: { 'content-type': 'application/pdf' } });

function officeEnv(namespace: DurableObjectNamespace, extra: Partial<Env> = {}): Env {
  return { ...env, OFFICE_ENABLED: 'true', OFFICE: namespace, ...extra } as Env;
}

function convert(
  cookie: string | null,
  bindings: Env,
  options: { type?: string; body?: Uint8Array; name?: string; headers?: Record<string, string> } = {},
): Promise<Response> {
  const type = options.type ?? 'docx';
  const body = options.body ?? officeBytes();
  return call(
    `/api/office/convert?type=${type}`,
    {
      method: 'POST',
      headers: {
        ...(cookie ? { cookie } : {}),
        origin: ORIGIN,
        'content-type': 'application/octet-stream',
        'content-length': String(body.byteLength),
        'x-file-type': type,
        'x-file-name': encodeURIComponent(options.name ?? `Quarterly report.${type}`),
        ...(options.headers ?? {}),
      },
      body,
    },
    bindings,
  );
}

async function officeLedger(userId: string): Promise<Array<{ format: string; r2_key: string; template: string; charged_to: string; expires_at: number; created_at: number }>> {
  return all(env.DB, 'SELECT format, r2_key, template, charged_to, expires_at, created_at FROM renders WHERE user_id = ?1', userId);
}

async function account(plan: 'free' | 'starter' | 'pro' = 'free'): Promise<{ id: string; cookie: string }> {
  const user = await createUser(plan);
  return { id: user.id, cookie: await sessionCookieFor(user.id) };
}

describe('office files to PDF: a successful conversion', () => {
  it('converts a Word file on the Free plan, paid from its monthly images, once', async () => {
    const { id, cookie } = await account('free');
    const office = mockOffice(pdfAnswer(3));
    const before = await usageOf(id);
    const response = await convert(cookie, officeEnv(office.namespace));
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/pdf');
    expect(response.headers.get('content-disposition')).toBe('attachment; filename="Quarterly report.pdf"');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('x-ltc-pages')).toBe('3');
    expect(response.headers.get('x-ltc-credits-used')).toBe('1');
    const pdf = new Uint8Array(await response.arrayBuffer());
    expect(new TextDecoder().decode(pdf.subarray(0, 5))).toBe('%PDF-');
    const after = await usageOf(id);
    expect(after.used).toBe(before.used + OFFICE.creditsPerFile);
    expect(after.limit).toBe(PLANS.free.monthlyImages);
    expect(response.headers.get('x-ltc-credits-left')).toBe(String(after.total_remaining));
    expect(office.calls).toHaveLength(1);
  });

  it('sends the container the file as "document.docx", never the customer\'s file name, and nothing else', async () => {
    const { cookie } = await account('starter');
    const office = mockOffice(pdfAnswer(1));
    const body = officeBytes(5000);
    const response = await convert(cookie, officeEnv(office.namespace), { body, name: 'Secret plan.docx' });
    expect(response.status).toBe(200);
    expect(office.calls[0]).toMatchObject({ fileName: 'document.docx', fileType: OFFICE.types.docx.mime, bytes: 5000, fields: ['files'] });
    expect(office.calls[0]!.instance).toMatch(/^office-[0-2]$/);
  });

  it('converts Excel and PowerPoint files too, each with its own type', async () => {
    const { cookie } = await account('pro');
    for (const type of ['xlsx', 'pptx'] as const) {
      const office = mockOffice(pdfAnswer(2));
      const response = await convert(cookie, officeEnv(office.namespace), { type });
      expect(response.status).toBe(200);
      expect(office.calls[0]!.fileName).toBe(`document.${type}`);
      expect(office.calls[0]!.fileType).toBe(OFFICE.types[type].mime);
    }
  });

  it('stores nothing: no R2 object, and one ledger row without the file, its name or an object', async () => {
    const { id, cookie } = await account('free');
    const objectsBefore = (await env.BUCKET.list()).objects.length;
    const office = mockOffice(pdfAnswer(4));
    const now = Date.now();
    const response = await convert(cookie, officeEnv(office.namespace), { name: 'Payroll.xlsx', type: 'xlsx' });
    expect(response.status).toBe(200);
    expect((await env.BUCKET.list()).objects.length).toBe(objectsBefore);
    const ledger = await officeLedger(id);
    expect(ledger).toHaveLength(1);
    expect(ledger[0]).toMatchObject({ format: 'pdf', r2_key: '', template: 'office-xlsx', charged_to: 'plan' });
    expect(JSON.stringify(ledger)).not.toContain('Payroll');
    expect(ledger[0]!.expires_at - ledger[0]!.created_at).toBe(OFFICE.ledgerTtlMs);
    expect(ledger[0]!.created_at).toBeGreaterThanOrEqual(now);
    // No tool_usage row is left behind: the run row was released.
    expect(await all(env.DB, 'SELECT bucket FROM tool_usage WHERE bucket = ?1', officeRunBucket(id))).toEqual([]);
  });

  it('the daily cleanup deletes the expired ledger row and calls R2 with no key for it', async () => {
    const { id, cookie } = await account('free');
    const office = mockOffice(pdfAnswer(1));
    expect((await convert(cookie, officeEnv(office.namespace))).status).toBe(200);
    const later = Date.now() + OFFICE.ledgerTtlMs + DAY_MS;
    const deletes: unknown[] = [];
    const bucket = new Proxy(env.BUCKET, {
      get(target, prop) {
        if (prop === 'delete') {
          return (keys: unknown) => {
            deletes.push(keys);
            return target.delete(keys as string[]);
          };
        }
        const value = Reflect.get(target, prop) as unknown;
        return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
      },
    });
    await runCleanup({ ...env, BUCKET: bucket } as Env, later);
    expect(await officeLedger(id)).toEqual([]);
    expect(deletes.flat()).not.toContain('');
  });

  it('pays from a top-up when the monthly images are used up', async () => {
    const user = await createUser('free');
    const cookie = await sessionCookieFor(user.id);
    await setUsed(user, PLANS.free.monthlyImages);
    await addTopup(user.id, 5);
    const office = mockOffice(pdfAnswer(2));
    const response = await convert(cookie, officeEnv(office.namespace));
    expect(response.status).toBe(200);
    const usage = await usageOf(user.id);
    expect(usage.topup_remaining).toBe(4);
    expect((await officeLedger(user.id))[0]!.charged_to).toBe('topup');
  });

  it('accepts exactly 100 pages and exactly 25 MB', async () => {
    const { id, cookie } = await account('starter');
    const office = mockOffice(pdfAnswer(OFFICE.maxPages));
    const response = await convert(cookie, officeEnv(office.namespace), { body: officeBytes(OFFICE.maxInputBytes) });
    expect(response.status).toBe(200);
    expect(response.headers.get('x-ltc-pages')).toBe(String(OFFICE.maxPages));
    expect(office.calls[0]!.bytes).toBe(OFFICE.maxInputBytes);
    expect((await usageOf(id)).used).toBe(1);
  });
});

describe('office files to PDF: refusals charge nothing', () => {
  it('refuses a PDF over 100 pages, and charges nothing', async () => {
    const { id, cookie } = await account('free');
    const office = mockOffice(pdfAnswer(OFFICE.maxPages + 1));
    const response = await convert(cookie, officeEnv(office.namespace));
    expect(response.status).toBe(422);
    const error = await errorOf(response);
    expect(error.code).toBe('upload_refused');
    expect(error.details).toMatchObject({ reason: 'too_many_pages', pages: 101, max_pages: 100 });
    expect(error.message).toBe('The PDF would have 101 pages; at most 100 pages can be converted. Nothing was charged.');
    expect((await usageOf(id)).used).toBe(0);
    expect(await officeLedger(id)).toEqual([]);
  });

  it('refuses a file over 25 MB before the container is called', async () => {
    const { id, cookie } = await account('pro');
    const office = mockOffice(pdfAnswer(1));
    const response = await convert(cookie, officeEnv(office.namespace), { body: officeBytes(OFFICE.maxInputBytes + 1) });
    expect(response.status).toBe(413);
    const error = await errorOf(response);
    expect(error.code).toBe('payload_too_large');
    expect(error.message).toBe('The file is larger than 25 MB. Files up to 25 MB can be converted.');
    expect(office.calls).toHaveLength(0);
    expect((await usageOf(id)).used).toBe(0);
  });

  it('stops the stream at 25 MB when the declared size is smaller than the body', async () => {
    const big = officeBytes(OFFICE.maxInputBytes + 10);
    const upload = new Blob([big]).stream();
    const form = officeFormStream(upload, 'docx', OFFICE.maxInputBytes);
    await expect(new Response(form.body).arrayBuffer()).rejects.toThrow();
    expect(form.problem()).toBe('too_large');
  });

  it('refuses a file that is not a ZIP file (a .docx, .xlsx or .pptx), and charges nothing', async () => {
    const { id, cookie } = await account('free');
    const office = mockOffice(pdfAnswer(1));
    const body = new TextEncoder().encode('%PDF-1.7 not an office file at all');
    const response = await convert(cookie, officeEnv(office.namespace), { body });
    expect(response.status).toBe(422);
    const error = await errorOf(response);
    expect(error.code).toBe('upload_refused');
    expect(error.details).toMatchObject({ reason: 'unreadable' });
    expect((await usageOf(id)).used).toBe(0);
    expect(await officeLedger(id)).toEqual([]);
  });

  it('a file LibreOffice cannot read (Gotenberg 400) is refused, and charges nothing', async () => {
    const { id, cookie } = await account('free');
    const office = mockOffice(() => new Response('{"message":"cannot convert"}', { status: 400 }));
    const response = await convert(cookie, officeEnv(office.namespace), { type: 'pptx' });
    expect(response.status).toBe(422);
    const error = await errorOf(response);
    expect(error.message).toBe(
      'This file could not be converted. It may be damaged, protected by a password, or not a real PowerPoint (.pptx) file. Nothing was charged.',
    );
    expect((await usageOf(id)).used).toBe(0);
  });

  it('a failed or timed-out conversion charges nothing', async () => {
    const { id, cookie } = await account('free');
    const failed = await convert(cookie, officeEnv(mockOffice(() => new Response('boom', { status: 500 })).namespace));
    expect(failed.status).toBe(500);
    expect((await errorOf(failed)).code).toBe('render_failed');
    const timedOut = await convert(cookie, officeEnv(mockOffice(() => new Response('timeout', { status: 503 })).namespace));
    expect(timedOut.status).toBe(504);
    expect((await errorOf(timedOut)).code).toBe('render_timeout');
    const notPdf = await convert(cookie, officeEnv(mockOffice(() => new Response('not a pdf', { status: 200 })).namespace));
    expect(notPdf.status).toBe(500);
    const thrown = await convert(
      cookie,
      officeEnv(
        mockOffice(() => {
          throw new Error('container gone');
        }).namespace,
      ),
    );
    expect(thrown.status).toBe(500);
    expect((await usageOf(id)).used).toBe(0);
    expect(await officeLedger(id)).toEqual([]);
  });

  it('402 before any container call when the account has no credit left', async () => {
    const user = await createUser('free');
    const cookie = await sessionCookieFor(user.id);
    await setUsed(user, PLANS.free.monthlyImages);
    const office = mockOffice(pdfAnswer(1));
    const response = await convert(cookie, officeEnv(office.namespace));
    expect(response.status).toBe(402);
    expect((await errorOf(response)).code).toBe('quota_exceeded');
    expect(office.calls).toHaveLength(0);
  });

  it('402 and no PDF when the last credit was taken while the file was being converted', async () => {
    const user = await createUser('free');
    const cookie = await sessionCookieFor(user.id);
    await setUsed(user, PLANS.free.monthlyImages - 1);
    const office = mockOffice(async () => {
      await setUsed(user, PLANS.free.monthlyImages);
      return new Response(await pdfOf(1));
    });
    const response = await convert(cookie, officeEnv(office.namespace));
    expect(response.status).toBe(402);
    expect(response.headers.get('content-type')).toContain('application/json');
    expect(await officeLedger(user.id)).toEqual([]);
  });
});

describe('office files to PDF: one conversion per account at a time', () => {
  it('a second conversion while one runs gets 409, and the first is charged once', async () => {
    const { id, cookie } = await account('starter');
    let second: Response | null = null;
    const office = mockOffice(async () => {
      second = await convert(cookie, officeEnv(mockOffice(pdfAnswer(1)).namespace));
      return new Response(await pdfOf(2));
    });
    const first = await convert(cookie, officeEnv(office.namespace));
    expect(first.status).toBe(200);
    expect(second!.status).toBe(409);
    const error = await errorOf(second!);
    expect(error.code).toBe('conflict');
    expect(error.details).toMatchObject({ reason: 'conversion_in_progress' });
    expect(second!.headers.get('retry-after')).toBe(String(OFFICE.busyRetryAfterSeconds));
    expect((await usageOf(id)).used).toBe(1);
    // Released: the next one runs.
    expect((await convert(cookie, officeEnv(mockOffice(pdfAnswer(1)).namespace))).status).toBe(200);
    expect((await usageOf(id)).used).toBe(2);
  });

  it('another account is not held up', async () => {
    const a = await account('free');
    const b = await account('free');
    let other: Response | null = null;
    const office = mockOffice(async () => {
      other = await convert(b.cookie, officeEnv(mockOffice(pdfAnswer(1)).namespace));
      return new Response(await pdfOf(1));
    });
    expect((await convert(a.cookie, officeEnv(office.namespace))).status).toBe(200);
    expect(other!.status).toBe(200);
  });

  it('a run row left by a stopped request stops counting at its expiry', async () => {
    const { id, cookie } = await account('free');
    const now = Date.now();
    const claim = await claimOfficeRun(env.DB, id, now - OFFICE.runHoldMs - 1);
    expect(claim.held).toBe(true);
    expect((await convert(cookie, officeEnv(mockOffice(pdfAnswer(1)).namespace))).status).toBe(200);
    // A live one refuses.
    await run(env.DB, 'INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, 7, ?2)', officeRunBucket(id), Date.now() + 60_000);
    expect((await convert(cookie, officeEnv(mockOffice(pdfAnswer(1)).namespace))).status).toBe(409);
  });
});

describe('office files to PDF: the route', () => {
  it('503 not_configured while OFFICE_ENABLED is not "true"', async () => {
    const { cookie } = await account('free');
    const office = mockOffice(pdfAnswer(1));
    const response = await convert(cookie, officeEnv(office.namespace, { OFFICE_ENABLED: 'false' }));
    expect(response.status).toBe(503);
    expect((await errorOf(response)).message).toBe('Office files to PDF are not enabled yet.');
    expect(office.calls).toHaveLength(0);
  });

  it('503 not_configured without the OFFICE binding', async () => {
    const { cookie } = await account('free');
    const response = await convert(cookie, { ...env, OFFICE_ENABLED: 'true' } as Env);
    expect(response.status).toBe(503);
    expect((await errorOf(response)).code).toBe('not_configured');
  });

  it('needs a session, the site\'s origin and the tool page\'s header', async () => {
    const { cookie } = await account('free');
    const office = mockOffice(pdfAnswer(1));
    expect((await convert(null, officeEnv(office.namespace))).status).toBe(401);
    expect((await convert(cookie, officeEnv(office.namespace), { headers: { origin: 'https://evil.example' } })).status).toBe(403);
    expect((await convert(cookie, officeEnv(office.namespace), { headers: { 'x-file-type': '' } })).status).toBe(403);
    expect(office.calls).toHaveLength(0);
  });

  it('400 for an unknown type and for an empty file', async () => {
    const { cookie } = await account('free');
    const office = mockOffice(pdfAnswer(1));
    const unknown = await convert(cookie, officeEnv(office.namespace), { type: 'doc' });
    expect(unknown.status).toBe(400);
    expect((await errorOf(unknown)).message).toBe('Choose a Word (.docx), Excel (.xlsx) or PowerPoint (.pptx) file.');
    const empty = await convert(cookie, officeEnv(office.namespace), { body: new Uint8Array(0) });
    expect(empty.status).toBe(400);
    expect(office.calls).toHaveLength(0);
  });

  it('names the PDF after the file, sanitised', () => {
    expect(officePdfName('Report Q3.docx', 'docx')).toBe('Report Q3.pdf');
    expect(officePdfName('../../etc/passwd.xlsx', 'xlsx')).toBe('etc-passwd.pdf');
    expect(officePdfName(null, 'pptx')).toBe('document.pdf');
    expect(officePdfName('"quoted"\r\nname.pptx', 'pptx')).not.toMatch(/["\r\n]/);
  });
});
