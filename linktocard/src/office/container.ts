/**
 * The OfficeConverter Durable Object class: each instance owns one Cloudflare Container that runs Gotenberg with
 * LibreOffice: Gotenberg's "-libreoffice" image, pulled from Docker Hub as it is (wrangler.toml
 * [[env.staging.containers]], instance type standard-1). Its settings are passed as environment variables when the
 * container starts (GOTENBERG_ENV: Gotenberg reads each flag from the variable of the same name, upper case).
 * src/office/service.ts sends it one conversion per request, as Gotenberg's multipart form, and reads the PDF back.
 *
 * Per request: start the container when it is not running (no internet: it needs none), wait until Gotenberg's
 * health route answers (OFFICE.startTimeoutMs at most), set the container to sleep after OFFICE.sleepAfterMs without a
 * request, and pass the form to POST /forms/libreoffice/convert. Gotenberg removes the request's working files
 * (the upload and the PDF) when the request ends; the container keeps nothing between conversions.
 *
 * A plain class with fetch() (no import of cloudflare:workers), so Node can type-check and import src/index.ts.
 */
import { OFFICE } from '../config';

const CONTAINER_ORIGIN = 'http://container';
/** Gotenberg's route for LibreOffice conversions (Gotenberg 8 and 9; check against the pinned image's docs). */
export const GOTENBERG_CONVERT_PATH = '/forms/libreoffice/convert';
export const GOTENBERG_HEALTH_PATH = '/health';
const READY_POLL_MS = 300;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Gotenberg's flags as environment variables (Gotenberg 9: each flag's name upper case, "-" as "_"): its port
 * (OFFICE.port), its own timeout of one request, under the Worker's OFFICE.convertTimeoutMs so that Gotenberg answers
 * first, LibreOffice started with the container so the first conversion does not wait for it, and warnings only in
 * the logs (no file names).
 */
export const GOTENBERG_ENV: Readonly<Record<string, string>> = {
  API_PORT: String(OFFICE.port),
  API_TIMEOUT: `${Math.floor((OFFICE.convertTimeoutMs - 10_000) / 1000)}s`,
  LIBREOFFICE_AUTO_START: 'true',
  LOG_LEVEL: 'warn',
};

export class OfficeConverter {
  private readonly ctx: DurableObjectState;

  constructor(ctx: DurableObjectState, _env: unknown) {
    this.ctx = ctx;
  }

  async fetch(request: Request): Promise<Response> {
    const container = this.ctx.container;
    if (!container) return new Response('This Durable Object has no container.', { status: 503 });
    if (request.method !== 'POST') return new Response('Method not allowed.', { status: 405 });
    if (!container.running) {
      container.start({ enableInternet: false, env: { ...GOTENBERG_ENV } });
      // A container that exits is started again by the next request.
      container.monitor().catch((error: unknown) => console.error('office container stopped:', error));
    }
    await container.setInactivityTimeout(OFFICE.sleepAfterMs);
    const port = container.getTcpPort(OFFICE.port);
    if (!(await this.ready(port))) return new Response('The converter did not start in time.', { status: 503 });
    return port.fetch(`${CONTAINER_ORIGIN}${GOTENBERG_CONVERT_PATH}`, {
      method: 'POST',
      headers: { 'content-type': request.headers.get('content-type') ?? '' },
      body: request.body,
    });
  }

  /** Polls Gotenberg's health route until it answers 200, or OFFICE.startTimeoutMs has passed. */
  private async ready(port: Fetcher): Promise<boolean> {
    const deadline = Date.now() + OFFICE.startTimeoutMs;
    while (Date.now() < deadline) {
      try {
        const response = await port.fetch(`${CONTAINER_ORIGIN}${GOTENBERG_HEALTH_PATH}`);
        await response.body?.cancel().catch(() => undefined);
        if (response.ok) return true;
      } catch {
        // Not listening yet.
      }
      await sleep(READY_POLL_MS);
    }
    return false;
  }
}
