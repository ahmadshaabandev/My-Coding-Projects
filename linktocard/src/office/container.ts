/**
 * The OfficeConverter Durable Object class: each instance owns one Cloudflare Container that runs Gotenberg with
 * LibreOffice: Gotenberg's "-libreoffice" image, pulled from Docker Hub as it is (wrangler.toml
 * [[env.staging.containers]], instance type standard-1). Its settings are passed as environment variables when the
 * container starts (GOTENBERG_ENV, src/office/gotenberg.ts).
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
import { GOTENBERG_CONVERT_PATH, GOTENBERG_ENV, GOTENBERG_HEALTH_PATH } from './gotenberg';

const CONTAINER_ORIGIN = 'http://container';
const READY_POLL_MS = 300;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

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

  /**
   * Polls Gotenberg's health route until it answers 200, or OFFICE.startTimeoutMs has passed. Each check ends at that
   * deadline too, so one that is accepted and never answered cannot make the wait longer (OFFICE.convertTimeoutMs
   * counts on it).
   */
  private async ready(port: Fetcher): Promise<boolean> {
    const deadline = Date.now() + OFFICE.startTimeoutMs;
    while (Date.now() < deadline) {
      try {
        const response = await port.fetch(`${CONTAINER_ORIGIN}${GOTENBERG_HEALTH_PATH}`, { signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())) });
        await response.body?.cancel().catch(() => undefined);
        if (response.ok) return true;
      } catch {
        // Not listening yet, or the check reached the deadline.
      }
      await sleep(Math.min(READY_POLL_MS, Math.max(0, deadline - Date.now())));
    }
    return false;
  }
}
