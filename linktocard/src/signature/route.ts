/**
 * GET|HEAD /i/s3/{glyph}-{rrggbb}-{px}.png - an email signature icon or network logo (spec-round2.md 1.1 and 3.3,
 * spec-round4.md 1.5), drawn from its recipe in the requested colour at 2x of a CSS size. Copied signatures point at
 * these URLs, so readers' mail apps (and the tool's preview, same-origin) load them.
 *
 * - On only while SIGNATURE_ICONS_ENABLED is "true" (development and staging; production "false" until the owner
 *   approves the tool). Off, or for anything that is not a valid s3 icon, the handler calls next(): the URL then gets
 *   exactly the answer of any unknown /i/{a}/{b}.png (404 "Image not found ..."), with no word about the tool.
 * - Strict: one canonical URL per image. Lower case only, six hex digits, a size the glyph has (glyphSizes: 16 to 40
 *   for every logo, the contact sizes for contact icons), a glyph from the catalogue that is served (LinkedIn's only
 *   while SIGNATURE.linkedinLogo is true), and a colour the glyph may be drawn in (a logo only in its brand colour or a
 *   variant its rules allow), so our server never hands out a recoloured mark, even for a hand-made URL. The query
 *   string is ignored.
 * - Permanent: what a URL under /i/s3/ returns never changes and is never removed (sent emails point at it); a redraw
 *   goes to /i/s4/. tests/node/fixtures/signature/icons-s3-sha256.json pins the bytes. s3 replaced s2 and s1 before
 *   production (s1 was only ever served on staging, s2 never): /i/s1/ and /i/s2/ are not registered and answer like any
 *   unknown image.
 * - Cached for a year everywhere (public, immutable) and in caches.default. No console output, no rate limit, no D1,
 *   R2 or KV access: our code records nothing about these requests. No Cross-Origin-Resource-Policy, which would
 *   block web mail.
 */
import type { MiddlewareHandler } from 'hono';
import { featureEnabled } from '../lib/features';
import { etagFor, matchesEtag, notModified } from '../lib/http';
import type { AppEnv } from '../types';
import { ICON_FILE_PATTERN, ICON_SET, colourAllowed, glyphById, glyphServed, glyphSizes } from './icon-catalog';
import { ICON_BYTES } from './icon-data';
import { iconPng } from './icon-png';

const CACHE_CONTROL = 'public, max-age=31536000, immutable';

/**
 * The glyph, colour ('rrggbb', lower case) and CSS size of a valid s3 file name; null for anything else. `switches`
 * defaults to src/config.ts (SIGNATURE.linkedinLogo); tests pass their own.
 */
export function parseIconFile(file: string, switches?: Readonly<{ linkedinLogo: boolean }>): { glyph: string; hex: string; px: number } | null {
  const match = ICON_FILE_PATTERN.exec(file);
  if (!match) return null;
  const [, id, hex, size] = match as unknown as [string, string, string, string];
  const glyph = glyphById(id);
  if (!glyph || !glyphServed(glyph, switches)) return null;
  const px = Number(size);
  if (!glyphSizes(glyph).includes(px)) return null;
  if (!colourAllowed(glyph, hex)) return null;
  return { glyph: glyph.id, hex, px };
}

/** The exact byte length of a glyph's PNG at a size, whatever the colour; undefined when there is no recipe. */
function byteLength(glyph: string, px: number): number | undefined {
  const sizes = Object.prototype.hasOwnProperty.call(ICON_BYTES, glyph) ? ICON_BYTES[glyph] : undefined;
  return sizes && Object.prototype.hasOwnProperty.call(sizes, px) ? sizes[px] : undefined;
}

/** The edge cache is an optimisation: when it is unavailable the icon is simply drawn. */
async function cached(key: string): Promise<Response | undefined> {
  try {
    return await caches.default.match(key);
  } catch {
    return undefined;
  }
}

/** Stores the copy after the answer; a failure is ignored without a word (nothing is logged). */
function keep(waitUntil: (work: Promise<unknown>) => void, key: string, copy: Response): void {
  const work = Promise.resolve()
    .then(() => caches.default.put(key, copy))
    .catch(() => undefined);
  try {
    waitUntil(work);
  } catch {
    // No ExecutionContext (a router called directly in a unit test): the promise still runs.
  }
}

/** GET|HEAD /i/s3/:file; calls next() when SIGNATURE_ICONS_ENABLED is not "true" or the file is not a valid s3 icon. */
export const signatureIconHandler: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!featureEnabled(c.env, 'signatureicons')) return next();
  const icon = parseIconFile(c.req.param('file') ?? '');
  if (!icon) return next();
  const length = byteLength(icon.glyph, icon.px);
  if (length === undefined) return next();

  const request = c.req.raw;
  const headers = new Headers({
    'content-type': 'image/png',
    'content-length': String(length),
    'cache-control': CACHE_CONTROL,
    etag: etagFor(`${ICON_SET}-${icon.glyph}-${icon.hex}-${icon.px}`),
  });
  if (matchesEtag(request, headers.get('etag')!)) return notModified(headers);
  if (request.method === 'HEAD') return new Response(null, { headers });

  // One cache entry per icon: origin and path, never the query string.
  const url = new URL(request.url);
  const key = `${url.origin}${url.pathname}`;
  const hit = await cached(key);
  if (hit?.ok && hit.body) return new Response(hit.body, { headers });

  const png = iconPng(icon.glyph, icon.hex, icon.px);
  if (!png || png.length !== length) return next();
  keep((work) => c.executionCtx.waitUntil(work), key, new Response(png, { headers: new Headers(headers) }));
  return new Response(png, { headers });
};
