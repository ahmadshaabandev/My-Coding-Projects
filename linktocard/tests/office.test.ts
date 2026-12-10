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
import { OfficeConverter } from '../src/office/container';
import { GOTENBERG_CONVERT_PATH, GOTENBERG_ENV, GOTENBERG_HEALTH_PATH } from '../src/office/gotenberg';
import { claimOfficeRun, officeFailBucket, officeFormStream, officePdfName, officeRunBucket, readAtMost } from '../src/office/service';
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

  it('charges OFFICE.creditsPerFile, whatever it is set to (1 to MAX_IMAGE_BLOCK): one block from the allowance, or whole from one top-up', async () => {
    // OFFICE.creditsPerFile is 1 today; a changed number must change what is taken, not only the header and the pages.
    const config = OFFICE as unknown as { creditsPerFile: number };
    const configured = config.creditsPerFile;
    config.creditsPerFile = 3;
    try {
      const { id, cookie } = await account('starter');
      const before = await usageOf(id);
      const response = await convert(cookie, officeEnv(mockOffice(pdfAnswer(2)).namespace));
      expect(response.status).toBe(200);
      expect(response.headers.get('x-ltc-credits-used')).toBe('3');
      const after = await usageOf(id);
      expect(after.used).toBe(before.used + 3);
      expect(response.headers.get('x-ltc-credits-left')).toBe(String(after.total_remaining));

      const user = await createUser('free');
      await setUsed(user, PLANS.free.monthlyImages);
      await addTopup(user.id, 5);
      const fromTopup = await convert(await sessionCookieFor(user.id), officeEnv(mockOffice(pdfAnswer(1)).namespace));
      expect(fromTopup.status).toBe(200);
      expect((await usageOf(user.id)).topup_remaining).toBe(2);
      expect((await officeLedger(user.id))[0]!.charged_to).toBe('topup');
    } finally {
      config.creditsPerFile = configured;
    }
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

  it('402 before any container call when no one place holds OFFICE.creditsPerFile: the allowance and the top-ups are not added up', async () => {
    // The charge takes the credits as one block, whole from the allowance or whole from one top-up (chargeRender), so
    // the check before the container asks the same, and a conversion that could never be charged uses no container time.
    const config = OFFICE as unknown as { creditsPerFile: number };
    const configured = config.creditsPerFile;
    config.creditsPerFile = 3;
    try {
      const user = await createUser('starter');
      const cookie = await sessionCookieFor(user.id);
      await setUsed(user, PLANS.starter.monthlyImages - 1);
      await addTopup(user.id, 2);
      expect((await usageOf(user.id)).total_remaining).toBe(3);
      const office = mockOffice(pdfAnswer(1));
      const response = await convert(cookie, officeEnv(office.namespace));
      expect(response.status).toBe(402);
      expect((await errorOf(response)).code).toBe('quota_exceeded');
      expect(office.calls).toHaveLength(0);
      const after = await usageOf(user.id);
      expect([after.used, after.topup_remaining]).toEqual([PLANS.starter.monthlyImages - 1, 2]);
      // Refused before the container: not one of the day's uncharged conversions.
      const day = Math.floor(Date.now() / DAY_MS);
      expect(await all(env.DB, 'SELECT count FROM tool_usage WHERE bucket = ?1', officeFailBucket(user.id, day))).toEqual([]);
    } finally {
      config.creditsPerFile = configured;
    }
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


describe('office files to PDF: the PDF read back from the container', () => {
  /**
   * A body of `count` chunks of `size` bytes that reuses ONE buffer, rewritten for each chunk when it is read
   * (highWaterMark 0: a chunk is made only for a read waiting for it). A reader that keeps the chunks and joins them
   * at the end, holding the PDF twice, ends up with the last chunk's bytes everywhere; one that copies each chunk into
   * its buffer as it arrives reads the body right.
   */
  function reusedChunks(count: number, size: number): { body: ReadableStream<Uint8Array>; expected: Uint8Array } {
    const shared = new Uint8Array(size);
    const expected = new Uint8Array(count * size);
    for (let i = 0; i < count; i++) expected.fill(i + 1, i * size, (i + 1) * size);
    let sent = 0;
    const body = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          if (sent === count) {
            controller.close();
            return;
          }
          sent += 1;
          shared.fill(sent);
          controller.enqueue(shared);
        },
      },
      { highWaterMark: 0 },
    );
    return { body, expected };
  }
  const answer = (body: ReadableStream<Uint8Array> | null, length?: number): Response =>
    ({ headers: new Headers(length === undefined ? {} : { 'content-length': String(length) }), body }) as unknown as Response;

  it('copies each chunk into one buffer as it arrives and keeps none: one copy of the PDF in memory, not two', async () => {
    for (const declared of [true, false]) {
      const { body, expected } = reusedChunks(6, 1000);
      const out = await readAtMost(answer(body, declared ? expected.byteLength : undefined), 10_000);
      expect(out, `Content-Length: ${declared}`).toBeInstanceOf(Uint8Array);
      expect(Array.from(out as Uint8Array), `Content-Length: ${declared}`).toEqual(Array.from(expected));
      // With Content-Length (Gotenberg sends one), the one buffer is exactly that size, allocated once.
      if (declared) expect((out as Uint8Array).buffer.byteLength).toBe(expected.byteLength);
    }
  });

  it('refuses a PDF over the limit, by its Content-Length before reading it or as soon as the body passes it', async () => {
    let read = 0;
    const counting = new ReadableStream<Uint8Array>({
      pull(controller) {
        read += 1;
        controller.enqueue(new Uint8Array(400));
      },
    });
    expect(await readAtMost(answer(counting, 10_001), 10_000)).toBe('too_large');
    expect(read).toBeLessThanOrEqual(1);
    expect(await readAtMost(answer(reusedChunks(30, 400).body), 10_000)).toBe('too_large');
  });

  it('refuses a body longer or shorter than its Content-Length as a broken answer', async () => {
    expect(await readAtMost(answer(reusedChunks(3, 100).body, 250), 10_000)).toBe('broken');
    expect(await readAtMost(answer(reusedChunks(3, 100).body, 350), 10_000)).toBe('broken');
    const failing = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.error(new Error('connection reset'));
      },
    });
    expect(await readAtMost(answer(failing, 100), 10_000)).toBe('broken');
  });

  it(`the configured limit leaves room in a 128 MB isolate: ${OFFICE.maxPdfBytes / (1024 * 1024)} MB, one copy`, () => {
    expect(OFFICE.maxPdfBytes).toBeLessThanOrEqual(32 * 1024 * 1024);
    expect(OFFICE.maxPdfBytes).toBeGreaterThanOrEqual(OFFICE.maxInputBytes);
  });

  it('a PDF over the limit is refused with its size and charges nothing', async () => {
    const { id, cookie } = await account('free');
    const big = new Uint8Array(OFFICE.maxPdfBytes + 1);
    const office = mockOffice(() => new Response(big));
    const response = await convert(cookie, officeEnv(office.namespace));
    expect(response.status).toBe(422);
    const error = await errorOf(response);
    expect(error.details).toMatchObject({ reason: 'pdf_too_large', max_bytes: OFFICE.maxPdfBytes });
    expect(error.message).toBe(`The PDF of this file would be larger than ${OFFICE.maxPdfBytes / (1024 * 1024)} MB. Nothing was charged.`);
    expect((await usageOf(id)).used).toBe(0);
  });
});

describe('office files to PDF: a daily cap on conversions that are not charged', () => {
  const failingOffice = (): ReturnType<typeof mockOffice> => {
    let calls = 0;
    // Alternately a PDF over the page limit and Gotenberg's timeout: both reach the container and charge nothing.
    return mockOffice(async () => {
      calls += 1;
      return calls % 2 === 1 ? new Response(await pdfOf(OFFICE.maxPages + 1)) : new Response('timeout', { status: 503 });
    });
  };

  it(`refuses the next conversion with 429, before the container, once ${OFFICE.maxUnchargedPerDay} of the day were not charged`, async () => {
    const { id, cookie } = await account('free');
    const office = failingOffice();
    for (let i = 0; i < OFFICE.maxUnchargedPerDay; i++) {
      const response = await convert(cookie, officeEnv(office.namespace));
      expect([422, 504], `conversion ${i + 1}`).toContain(response.status);
    }
    const refused = await convert(cookie, officeEnv(office.namespace));
    expect(refused.status).toBe(429);
    const error = await errorOf(refused);
    expect(error.code).toBe('rate_limited');
    expect(error.details).toMatchObject({ reason: 'daily_uncharged_limit', limit: OFFICE.maxUnchargedPerDay, period_seconds: DAY_MS / 1000 });
    expect(error.message).toMatch(
      new RegExp(
        `^This account has had ${OFFICE.maxUnchargedPerDay} files today that were not converted or whose PDF was refused\\. Files can be converted again after 00:00 UTC \\(in (\\d+ h )?\\d+ min\\)\\. Nothing was charged\\.$`,
      ),
    );
    const retryAfter = Number(refused.headers.get('retry-after'));
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(DAY_MS / 1000);
    // Every conversion of the day reached the container; the refused one did not, and nothing was charged.
    expect(office.calls).toHaveLength(OFFICE.maxUnchargedPerDay);
    expect((await usageOf(id)).used).toBe(0);
    // Another account is not held up by it.
    const other = await account('free');
    expect((await convert(other.cookie, officeEnv(mockOffice(pdfAnswer(1)).namespace))).status).toBe(200);
  });

  it('counts only conversions that reached the container and were not charged; a charged one and a refusal before it count nothing', async () => {
    const user = await createUser('free');
    const cookie = await sessionCookieFor(user.id);
    const day = Math.floor(Date.now() / DAY_MS);
    const counted = async (): Promise<number> =>
      (await all<{ count: number }>(env.DB, 'SELECT count FROM tool_usage WHERE bucket = ?1', officeFailBucket(user.id, day)))[0]?.count ?? 0;
    expect((await convert(cookie, officeEnv(mockOffice(pdfAnswer(1)).namespace))).status).toBe(200);
    expect((await convert(cookie, officeEnv(mockOffice(pdfAnswer(1)).namespace), { type: 'doc' })).status).toBe(400);
    expect((await convert(cookie, officeEnv(mockOffice(pdfAnswer(1)).namespace), { body: officeBytes(OFFICE.maxInputBytes + 1) })).status).toBe(413);
    expect(await counted()).toBe(0);
    expect((await convert(cookie, officeEnv(mockOffice(() => new Response('boom', { status: 400 })).namespace))).status).toBe(422);
    expect((await convert(cookie, officeEnv(mockOffice(() => new Response('boom', { status: 500 })).namespace))).status).toBe(500);
    expect(await counted()).toBe(2);
    // No credit left: 402 before the container, not counted.
    await setUsed(user, PLANS.free.monthlyImages);
    expect((await convert(cookie, officeEnv(mockOffice(pdfAnswer(1)).namespace))).status).toBe(402);
    expect(await counted()).toBe(2);
    // The counter ends with its UTC day, and the clean-up deletes it.
    const row = (await all<{ expires_at: number }>(env.DB, 'SELECT expires_at FROM tool_usage WHERE bucket = ?1', officeFailBucket(user.id, day)))[0];
    expect(row?.expires_at).toBe((day + 1) * DAY_MS);
  });

  it("yesterday's count does not hold today's conversions", async () => {
    const { id, cookie } = await account('free');
    const day = Math.floor(Date.now() / DAY_MS);
    await run(env.DB, 'INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, ?2, ?3)', officeFailBucket(id, day - 1), OFFICE.maxUnchargedPerDay, (day + 1) * DAY_MS);
    expect((await convert(cookie, officeEnv(mockOffice(pdfAnswer(1)).namespace))).status).toBe(200);
  });
});

describe('office files to PDF: the OfficeConverter class and its container', () => {
  /** A stand-in of ctx.container: records what the class asks of it; Gotenberg answers on OFFICE.port. */
  function fakeContainer(options: { running: boolean; readyAfter?: number }) {
    const log: string[] = [];
    let healthChecks = 0;
    const port: Pick<Fetcher, 'fetch'> = {
      async fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
        const request = new Request(input, init);
        const path = new URL(request.url).pathname;
        if (path === GOTENBERG_HEALTH_PATH) {
          healthChecks += 1;
          log.push('health');
          return new Response('{}', { status: healthChecks > (options.readyAfter ?? 0) ? 200 : 503 });
        }
        log.push(`${request.method} ${path} ${request.headers.get('content-type')} ${(await request.arrayBuffer()).byteLength}`);
        return new Response(await pdfOf(1), { headers: { 'content-type': 'application/pdf' } });
      },
    };
    const container = {
      running: options.running,
      start(startOptions: unknown) {
        log.push(`start ${JSON.stringify(startOptions)}`);
        container.running = true;
      },
      monitor: () => new Promise<void>(() => undefined),
      async setInactivityTimeout(ms: number) {
        log.push(`sleep after ${ms}`);
      },
      getTcpPort(number: number) {
        log.push(`port ${number}`);
        return port;
      },
    };
    return { container, log };
  }

  const form = (): Request => new Request('https://office.internal/convert', { method: 'POST', headers: { 'content-type': 'multipart/form-data; boundary=x' }, body: 'form' });

  it('starts a stopped container without internet and with Gotenberg\'s settings, waits for its health route, then forwards the form', async () => {
    const { container, log } = fakeContainer({ running: false, readyAfter: 1 });
    const converter = new OfficeConverter({ container } as unknown as DurableObjectState, {});
    const response = await converter.fetch(form());
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/pdf');
    expect(log).toEqual([
      `start ${JSON.stringify({ enableInternet: false, env: GOTENBERG_ENV })}`,
      `sleep after ${OFFICE.sleepAfterMs}`,
      `port ${OFFICE.port}`,
      'health',
      'health',
      `POST ${GOTENBERG_CONVERT_PATH} multipart/form-data; boundary=x 4`,
    ]);
    expect(GOTENBERG_ENV).toMatchObject({ API_PORT: String(OFFICE.port), LIBREOFFICE_AUTO_START: 'true' });
  });

  it('stops waiting for the start at OFFICE.startTimeoutMs even when a health check never answers', async () => {
    // The Worker's OFFICE.convertTimeoutMs counts on the start taking at most OFFICE.startTimeoutMs: a check that hangs
    // must end at that deadline too. Set short here, so the test does not wait a minute.
    const config = OFFICE as unknown as { startTimeoutMs: number };
    const configured = config.startTimeoutMs;
    config.startTimeoutMs = 200;
    const forwarded: string[] = [];
    let checks = 0;
    const port: Pick<Fetcher, 'fetch'> = {
      fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
        const path = new URL(new Request(input).url).pathname;
        if (path !== GOTENBERG_HEALTH_PATH) {
          forwarded.push(path);
          return Promise.resolve(new Response('converted'));
        }
        checks += 1;
        // Accepted and never answered, until the caller gives up.
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal!.reason));
        });
      },
    };
    const container = {
      running: true,
      start: () => undefined,
      monitor: () => new Promise<void>(() => undefined),
      setInactivityTimeout: async () => undefined,
      getTcpPort: () => port,
    };
    try {
      const started = Date.now();
      const response = await new OfficeConverter({ container } as unknown as DurableObjectState, {}).fetch(form());
      expect(response.status).toBe(503);
      expect(await response.text()).toBe('The converter did not start in time.');
      expect(Date.now() - started).toBeLessThan(5_000);
      expect(checks).toBeGreaterThanOrEqual(1);
      expect(forwarded).toEqual([]);
    } finally {
      config.startTimeoutMs = configured;
    }
  });

  it('does not start a running container again, and answers 503 without a container and 405 for anything but POST', async () => {
    const { container, log } = fakeContainer({ running: true });
    const converter = new OfficeConverter({ container } as unknown as DurableObjectState, {});
    expect((await converter.fetch(form())).status).toBe(200);
    expect(log.some((line) => line.startsWith('start'))).toBe(false);
    expect((await converter.fetch(new Request('https://office.internal/convert'))).status).toBe(405);
    expect((await new OfficeConverter({} as unknown as DurableObjectState, {}).fetch(form())).status).toBe(503);
  });
});
