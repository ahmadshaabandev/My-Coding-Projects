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
 * The 5 s past its own timeout that the budget leaves Gotenberg 9.13.0 (OFFICE.convertTimeoutMs). What bounds a request
 * is its timeout, in two places: a deadline on the request's context, set before the upload is read
 * (pkg/modules/api/context.go newContext), and the server's ReadTimeout of the same length, which caps the upload's
 * read (pkg/modules/api/api.go). At that deadline Gotenberg kills LibreOffice, waits at most 5 s for it to exit
 * (reapTimeout, pkg/modules/libreoffice/api/libreoffice.go) and answers 503. That is its normal path, and the budget
 * counts on it. Its hard timeout, also the timeout plus 5 s (pkg/modules/api/api.go), is only a backstop for a handler
 * that ignores the deadline: its clock starts after the upload has been read (pkg/modules/api/middlewares.go), so it
 * bounds nothing from the request's start, and such a handler can outlive the request. The budget does not cover that.
 */
export const GOTENBERG_HARD_TIMEOUT_EXTRA_MS = 5_000;

/**
 * Gotenberg's flags as environment variables of the container (Gotenberg 9 reads each flag from the variable of its
 * name in upper case, "-" as "_"): its port (OFFICE.port); its own timeout of one request, OFFICE.gotenbergTimeoutMs,
 * which starts when Gotenberg begins to handle the request, before the upload is read (GOTENBERG_HARD_TIMEOUT_EXTRA_MS),
 * that is after the container's start, which the Durable Object waits for up to OFFICE.startTimeoutMs; the Worker's
 * OFFICE.convertTimeoutMs covers both, the 5 s after the timeout and a margin, so on Gotenberg's normal path it answers
 * first even on a cold start; LibreOffice started with the container so the first conversion does not wait for it; and
 * warnings only in the logs.
 */
export const GOTENBERG_ENV: Readonly<Record<string, string>> = {
  API_PORT: String(OFFICE.port),
  API_TIMEOUT: `${OFFICE.gotenbergTimeoutMs / 1000}s`,
  LIBREOFFICE_AUTO_START: 'true',
  LOG_LEVEL: 'warn',
};
