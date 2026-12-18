/**
 * Remote images of a PDF document, fetched before the browser runs and written into the
 * document as data: URIs, so the browser itself never needs the network (and is not allowed
 * it: see allowRequestPattern in src/pdf/render.ts).
 *
 * Every download goes through the SSRF-guarded fetcher of the image renderer
 * (src/render/proxy.ts: http(s) only, default ports, public addresses checked over DNS on
 * every redirect hop, type, size and pixel limits, a timeout). On top of that:
 *   - Link To Card's own hosts are refused, so a document cannot reach our internal paths;
 *   - all images of one document together may be at most PDF.maxAssetBytes, and the downloads
 *     in flight at once never read more than that together;
 *   - at most PDF.maxRemoteAssets distinct URLs (src/pdf/template.ts counts them);
 *   - for a render with an account, all of them end by one deadline (PDF.maxAssetDownloadMs after the
 *     render's reservation), so it reaches the browser while its claim and places are still presumed
 *     alive. The free tools pass no deadline: each of their images has only its own timeout.
 */
import { LIMITS, PDF } from '../config';
import { ApiError } from '../lib/errors';
import { fetchRemoteImage, type ImageFetchOptions } from '../render/proxy';

/** Our production and staging hosts (and their subdomains), refused besides APP_URL's host. */
const OWN_HOSTS: readonly string[] = ['linktocard.com', 'linktocard-staging.names-on-base.workers.dev'];
/** Downloads in flight at once for one document. */
const CONCURRENCY = 4;
/**
 * What one of those downloads may read. Together they stay within PDF.maxAssetBytes, so a
 * document's images never hold more than the budget in memory at once; an image larger than
 * its slot is downloaded again on its own afterwards, with all of the budget that is left.
 */
const SLOT_BYTES = Math.floor(PDF.maxAssetBytes / CONCURRENCY);

export interface AssetOptions {
  /** This deployment's origin; its host is refused like OWN_HOSTS. */
  appUrl: string;
  /**
   * When every download must have ended, in ms since the epoch: PDF.maxAssetDownloadMs after the render's reservation
   * (src/pdf/service.ts reserveAndPrint). Without it (the free tools, which hold no place), there is no deadline for
   * the downloads together; each still stops at its own timeout.
   */
  deadline?: number;
  /** Test hooks, passed to the guarded fetcher. */
  fetchOptions?: Pick<ImageFetchOptions, 'fetchImpl' | 'resolveHost' | 'timeoutMs'>;
}

function hostOf(url: string): string {
  return new URL(url).hostname.toLowerCase().replace(/\.$/, '');
}

/** True for one of Link To Card's own hosts or a subdomain of one. */
export function isOwnHost(hostname: string, appUrl: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  const own = [...OWN_HOSTS, hostOf(appUrl)];
  return own.some((candidate) => host === candidate || host.endsWith(`.${candidate}`));
}

function ownHostError(url: string): ApiError {
  return new ApiError(
    'image_fetch_failed',
    `Images cannot be loaded from Link To Card's own addresses (${hostOf(url)}). Host the image elsewhere or embed it as a data: URI.`,
    { details: { reason: 'blocked_host', url } },
  );
}

/** The shared fetcher's pixel message ends with a hint about card sizes, which is wrong for a PDF. */
function forPdf(error: unknown): unknown {
  if (!(error instanceof ApiError) || error.details?.reason !== 'too_many_pixels') return error;
  const message = error.message.replace(/ Resize it \(a card is at most [^)]*\)\.$/, ' Resize it before using it in a PDF.');
  return new ApiError(error.code, message, { details: error.details });
}

function totalTooLarge(): ApiError {
  return new ApiError(
    'template_error',
    `The images in this document add up to more than ${PDF.maxAssetBytes / (1024 * 1024)} MB. Use smaller or fewer images.`,
    { details: { limit: PDF.maxAssetBytes } },
  );
}

/** The document's downloads did not all end by the deadline; `url` was still downloading or not yet started. */
function downloadsTooSlow(url: string): ApiError {
  return new ApiError(
    'image_fetch_failed',
    `The images in this document did not finish downloading within ${PDF.maxAssetDownloadMs / 1000} s together. Use faster hosts, or fewer or smaller images.`,
    { details: { reason: 'timeout', url } },
  );
}

/** The guarded fetcher's fetch, refusing our own hosts on every hop (a redirect included). */
function refusingOwnHosts(appUrl: string, base: typeof fetch): typeof fetch {
  return (input, init) => {
    const target = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (isOwnHost(hostOf(target), appUrl)) return Promise.reject(ownHostError(target));
    return base(input, init);
  };
}

/**
 * Downloads every URL and returns url -> data: URI. Throws the first failure:
 * ApiError('image_fetch_failed') for an image that cannot be used (with details.reason and
 * url), ApiError('template_error') when the images together are over the cap.
 */
export async function inlineRemoteAssets(urls: readonly string[], options: AssetOptions): Promise<Map<string, string>> {
  const inlined = new Map<string, string>();
  if (urls.length === 0) return inlined;
  for (const url of urls) if (isOwnHost(hostOf(url), options.appUrl)) throw ownHostError(url);

  // Read the global at call time and call it unbound (workerd's fetch throws "Illegal invocation"
  // as a method of another object); tests replace it with vi.spyOn.
  const base = options.fetchOptions?.fetchImpl ?? ((input, init) => fetch(input, init));
  const fetchImpl = refusingOwnHosts(options.appUrl, base);
  const deadline = options.deadline ?? Number.POSITIVE_INFINITY;
  const perImageMs = options.fetchOptions?.timeoutMs ?? LIMITS.imageFetchTimeoutMs;
  // Each download stops at its own timeout or at the document's deadline, whichever comes first, so the downloads
  // (the one-at-a-time pass for large images included) never run past the deadline.
  const fetchOne = async (url: string, maxBytes: number) => {
    const left = deadline - Date.now();
    if (left <= 0) throw downloadsTooSlow(url);
    const timeoutMs = Math.min(perImageMs, left);
    let image: Awaited<ReturnType<typeof fetchRemoteImage>>;
    try {
      image = await fetchRemoteImage(url, { ...options.fetchOptions, fetchImpl, maxBytes, timeoutMs });
    } catch (error) {
      if (timeoutMs < perImageMs && error instanceof ApiError && error.details?.reason === 'timeout') throw downloadsTooSlow(url);
      throw forPdf(error);
    }
    if (Date.now() > deadline) throw downloadsTooSlow(url);
    return image;
  };
  const tooLarge = (error: unknown): boolean => error instanceof ApiError && error.details?.reason === 'too_large';
  let next = 0;
  /** Bytes of the images downloaded so far. */
  let used = 0;
  /** Caps handed to the downloads in flight: used + reserved never passes the budget. */
  let reserved = 0;
  let failed = false;
  /** Images too large for a shared slot: downloaded one at a time afterwards, with all that is left. */
  const large: string[] = [];

  const worker = async (): Promise<void> => {
    while (!failed && next < urls.length) {
      const url = urls[next++]!;
      if (used >= PDF.maxAssetBytes) throw totalTooLarge();
      const cap = Math.min(SLOT_BYTES, PDF.maxAssetBytes - used - reserved);
      if (cap <= 0) {
        large.push(url);
        continue;
      }
      reserved += cap;
      try {
        const image = await fetchOne(url, cap);
        used += image.bytes;
        if (used > PDF.maxAssetBytes) throw totalTooLarge();
        inlined.set(url, image.dataUri);
      } catch (error) {
        // Over its slot but perhaps within what is left of the budget: try it again on its own.
        if (tooLarge(error) && cap < PDF.maxAssetBytes - used) {
          large.push(url);
          continue;
        }
        failed = true;
        if (tooLarge(error)) throw totalTooLarge();
        throw error;
      } finally {
        reserved -= cap;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, urls.length) }, worker));

  for (const url of large) {
    const left = PDF.maxAssetBytes - used;
    if (left <= 0) throw totalTooLarge();
    try {
      const image = await fetchOne(url, left);
      used += image.bytes;
      inlined.set(url, image.dataUri);
    } catch (error) {
      // It may use everything that is left, so "too large" means the total is over the budget.
      if (tooLarge(error)) throw totalTooLarge();
      throw error;
    }
  }
  return inlined;
}
