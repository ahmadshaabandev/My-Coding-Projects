/**
 * What the Worker tells Gotenberg (the converter in the OfficeConverter container, src/office/container.ts), checked
 * against Gotenberg 9.13.0, the pinned image of wrangler.toml [[env.staging.containers]]. No Workers types here, so the
 * Node tests import it too.
 */
import { OFFICE } from '../config';

/** Gotenberg's route for LibreOffice conversions, and its health route. */
export const GOTENBERG_CONVERT_PATH = '/forms/libreoffice/convert';
export const GOTENBERG_HEALTH_PATH = '/health';

/**
 * How much later than its own timeout Gotenberg 9.13.0 answers at the latest: its hard timeout of a route is the
 * timeout plus 5 s (pkg/modules/api/api.go). At the timeout itself it kills LibreOffice (pkg/modules/libreoffice/api).
 */
export const GOTENBERG_HARD_TIMEOUT_EXTRA_MS = 5_000;

/**
 * Gotenberg's flags as environment variables of the container (Gotenberg 9 reads each flag from the variable of its
 * name in upper case, "-" as "_"): its port (OFFICE.port); its own timeout of one request, OFFICE.gotenbergTimeoutMs,
 * whose timer starts when the request reaches Gotenberg (the upload is read within it), that is after the container's
 * start, which the Durable Object waits for up to OFFICE.startTimeoutMs; the Worker's OFFICE.convertTimeoutMs covers
 * both, the hard timeout and a margin, so Gotenberg answers first even on a cold start; LibreOffice started with the
 * container so the first conversion does not wait for it; and warnings only in the logs.
 */
export const GOTENBERG_ENV: Readonly<Record<string, string>> = {
  API_PORT: String(OFFICE.port),
  API_TIMEOUT: `${OFFICE.gotenbergTimeoutMs / 1000}s`,
  LIBREOFFICE_AUTO_START: 'true',
  LOG_LEVEL: 'warn',
};
