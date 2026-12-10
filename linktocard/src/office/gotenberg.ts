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
 * Gotenberg's flags as environment variables of the container (Gotenberg 9 reads each flag from the variable of its
 * name in upper case, "-" as "_"): its port (OFFICE.port), its own timeout of one request, under the Worker's
 * OFFICE.convertTimeoutMs so that Gotenberg answers first, LibreOffice started with the container so the first
 * conversion does not wait for it, and warnings only in the logs.
 */
export const GOTENBERG_ENV: Readonly<Record<string, string>> = {
  API_PORT: String(OFFICE.port),
  API_TIMEOUT: `${Math.floor((OFFICE.convertTimeoutMs - 10_000) / 1000)}s`,
  LIBREOFFICE_AUTO_START: 'true',
  LOG_LEVEL: 'warn',
};
