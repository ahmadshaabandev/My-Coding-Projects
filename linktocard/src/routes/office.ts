/**
 * Office files to PDF for the website's tool pages (src/office/service.ts):
 *
 *   POST /api/office/convert?type=docx|xlsx|pptx   session cookie; the body is the file itself
 *
 * Headers: Content-Length (the file's size, at most OFFICE.maxInputBytes), and X-File-Name with the file's name,
 * URI-encoded (only for the PDF's name; optional). The answer is the PDF (application/pdf, attachment) with
 * X-Ltc-Pages, X-Ltc-Credits-Used and X-Ltc-Credits-Left, or the API's JSON error.
 *
 * Unless OFFICE_ENABLED is "true", every method and path below /api/office answers 503 not_configured first. Mounted
 * before the dashboard's /api routers: the body is a file, not JSON, so their same-origin rule (JSON bodies only) does
 * not apply here. Instead a request must come from the site's own origin (Origin, when sent, equal to APP_URL's), and
 * must carry X-File-Type, a header a cross-site form cannot send and a cross-site script cannot send without a CORS
 * preflight, which this Worker never answers.
 */
import { Hono } from 'hono';
import { requireSession } from '../auth/middleware';
import { OFFICE } from '../config';
import { ApiError } from '../lib/errors';
import { assertFeatureEnabled } from '../lib/features';
import { backgroundFor } from '../lib/http';
import { clientIp, enforceRateLimit } from '../lib/rate-limit';
import { checkOfficeRequest, convertOfficeFile } from '../office/service';
import type { AppEnv } from '../types';

export const officeRouter = new Hono<AppEnv>();

officeRouter.use('*', async (c, next) => {
  assertFeatureEnabled(c.env, 'office');
  await next();
});

officeRouter.use('*', async (c, next) => {
  await enforceRateLimit(c.env, 'RL_IP', clientIp(c.req.raw));
  await next();
});

officeRouter.post('/convert', requireSession, async (c) => {
  const origin = c.req.header('origin');
  if (origin !== undefined && origin !== new URL(c.env.APP_URL).origin) throw new ApiError('forbidden', 'Cross-site requests are not allowed.');
  const type = c.req.query('type');
  if (c.req.header('x-file-type') !== type) throw new ApiError('forbidden', 'Send the file from the tool page.');
  const lengthHeader = c.req.header('content-length');
  const bytes = lengthHeader !== undefined && /^\d+$/.test(lengthHeader) ? Number(lengthHeader) : null;
  const input = { type, bytes, hasBody: c.req.raw.body !== null };
  checkOfficeRequest(input);
  let filename: string | null = null;
  try {
    filename = decodeURIComponent(c.req.header('x-file-name') ?? '') || null;
  } catch {
    filename = null;
  }
  const result = await convertOfficeFile(c.env, backgroundFor(c), c.var.user, {
    type: input.type,
    body: c.req.raw.body!,
    bytes: input.bytes,
    filename,
  });
  return new Response(result.pdf, {
    status: 200,
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `attachment; filename="${result.filename}"`,
      'content-length': String(result.pdf.byteLength),
      'cache-control': 'no-store',
      'x-ltc-pages': String(result.pages),
      'x-ltc-credits-used': String(OFFICE.creditsPerFile),
      'x-ltc-credits-left': String(result.usage.total_remaining),
    },
  });
});
