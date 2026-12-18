/**
 * GET /i/{userId}/{cacheKey}.{ext} - a stored image, as returned in `url` by
 * POST /v1/images. The 256-bit cache key in the path is the capability; there
 * is nothing to sign. Never renders, never counts.
 *
 * GET /i/{userId}/{cacheKey}.pdf - a stored PDF (POST /v1/pdf `url`), shown inline under the
 * file name it was rendered with (R2 metadata). Like every PDF endpoint it answers 503 while
 * PDFs are switched off.
 *
 * GET /i/ai/{id}.{png|jpg|svg} - an AI image (a cover, a QR code and its SVG, a free preview),
 * read from R2 through its ai_assets row (src/ai/storage.ts). The 256-bit id is the capability.
 * GET /i/ai/{id}-display.jpg - the JPEG display copy of a paid cover or QR code, under exactly its checks, with an
 * ETag of its own; the tool pages and the dashboard show it (preview_url).
 * It is served whatever AI_ENABLED says: a cover that pages use in their meta tags must not go
 * offline with the switch (there are none in production while the switch has always been off).
 *
 * GET /i/s3/{glyph}-{rrggbb}-{px}.png - an email signature icon or network logo, drawn in the requested colour
 * (src/signature/route.ts; SIGNATURE_ICONS_ENABLED). Off, or for any file that is not a valid s3 icon, it falls
 * through to the stored-image handler below and answers like any unknown image. "s3" is never a user id (u_ + 16
 * base36 characters). /i/s1/ (round 2 and 3, staging only) and /i/s2/ (round 4 before polish 3, never served) are not
 * registered (spec-round4.md 1.5).
 */
import { Hono } from 'hono';
import { getUserById } from '../db/client';
import { ApiError } from '../lib/errors';
import { etagFor, matchesEtag, notModified } from '../lib/http';
import { parseImageFile, readStoredImage, storedImageHeaders } from '../lib/images';
import { aiFileEtag, findServedAsset } from '../ai/storage';
import { assertPdfEnabled } from '../pdf/render';
import { parsePdfFile, readStoredPdf, storedPdfHeaders } from '../pdf/service';
import { signatureIconHandler } from '../signature/route';
import type { AppEnv } from '../types';

const USER_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export const imagesRouter = new Hono<AppEnv>();

imagesRouter.get('/ai/:file', async (c) => {
  const request = c.req.raw;
  const head = request.method === 'HEAD';
  const etag = aiFileEtag(c.req.param('file'));
  const conditional = etag !== null && matchesEtag(request, etag);
  const served = await findServedAsset(c.env, c.req.param('file'), Date.now(), !head && !conditional);
  if (!served) throw new ApiError('not_found', 'Image not found. It was deleted, or it has expired.');
  if (conditional) return notModified(served.headers);
  return new Response(head ? null : served.body, { headers: served.headers });
});

// Before /:userId/:file, which answers when this one calls next() (switch off, or not a valid s3 icon).
imagesRouter.get('/s3/:file', signatureIconHandler);

imagesRouter.get('/:userId/:file', async (c, next) => {
  if (!c.req.param('file').endsWith('.pdf')) return next();
  assertPdfEnabled(c.env);
  const request = c.req.raw;
  const userId = c.req.param('userId');
  const cacheKey = parsePdfFile(c.req.param('file'));
  const now = Date.now();
  const head = request.method === 'HEAD';
  const conditional = cacheKey !== null && matchesEtag(request, etagFor(cacheKey));

  const owner = cacheKey && USER_ID_RE.test(userId) ? await getUserById(c.env.DB, userId) : null;
  if (owner && owner.suspended_at !== null) {
    throw new ApiError('account_suspended', `This account is suspended. Contact ${c.env.SUPPORT_EMAIL}.`);
  }
  const stored = owner && cacheKey ? await readStoredPdf(c.env.BUCKET, owner.id, cacheKey, now, !head && !conditional) : null;
  if (!stored) throw new ApiError('not_found', 'PDF not found. It may have expired: render it again to get a fresh URL.');

  const headers = storedPdfHeaders(stored.pdf, 'hit', now);
  if (conditional) return notModified(headers);
  if (head) headers.set('content-length', String(stored.pdf.bytes));
  return new Response(stored.body, { headers });
});

imagesRouter.get('/:userId/:file', async (c) => {
  const request = c.req.raw;
  const userId = c.req.param('userId');
  const file = parseImageFile(c.req.param('file'));
  const now = Date.now();
  const head = request.method === 'HEAD';
  const conditional = file !== null && matchesEtag(request, etagFor(file.cacheKey));

  // Suspending an account must also take its stored images offline, so the owner is looked up first.
  const owner = file && USER_ID_RE.test(userId) ? await getUserById(c.env.DB, userId) : null;
  if (owner && owner.suspended_at !== null) {
    throw new ApiError('account_suspended', `This account is suspended. Contact ${c.env.SUPPORT_EMAIL}.`);
  }
  const stored = owner && file ? await readStoredImage(c.env.BUCKET, owner.id, file.cacheKey, file.format, now, !head && !conditional) : null;
  if (!stored) throw new ApiError('not_found', 'Image not found. It may have expired: render it again to get a fresh URL.');

  const headers = storedImageHeaders(stored.image, 'hit', now);
  if (conditional) return notModified(headers);
  if (head) headers.set('content-length', String(stored.image.bytes));
  return new Response(stored.body, { headers });
});
