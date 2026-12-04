// PDF renders at once per account (PDF.maxRendersInFlight, the owner's decision of 2026-12-01): /docs/pdf, /docs/bulk and
// openapi.yaml say what the Worker does (tests/pdf-inflight.test.ts), with the numbers of src/config.ts, in the deployed
// builds and in a build with PDFs and without bulk documents. The 429 message is the one src/pdf/guard.ts answers with.
// Builds are rendered in memory, so site/dist is left alone.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { listTokens, renderSite, type RenderedSite } from '../../scripts/build-site';
import { PLANS } from '../../src/billing/plans';
import { PDF } from '../../src/config';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const NOW = new Date('2026-12-01T12:00:00Z');
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8');
const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string> };

function buildEnv(script: string): Record<string, string> {
  const step = (pkg.scripts[script] ?? '').split('&&').map((part) => part.trim()).find((part) => part.endsWith('npm run build:site'));
  if (!step) throw new Error(`${script} does not run npm run build:site`);
  const env: Record<string, string> = {};
  for (const assignment of step.slice(0, -'npm run build:site'.length).trim().split(/\s+/).filter(Boolean)) {
    const match = /^([A-Z_]+)=(.*)$/.exec(assignment);
    if (!match) throw new Error(`${script}: "${assignment}" is not NAME=value`);
    env[match[1]!] = match[2]!;
  }
  return env;
}

const ENTITIES: Record<string, string> = { ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', ndash: '–', mdash: '—', hellip: '…', nbsp: ' ' };
const visible = (html: string): string =>
  html
    .replace(/<[^>]+>/g, '')
    .replace(/&(ldquo|rdquo|lsquo|rsquo|ndash|mdash|hellip|nbsp);/g, (_match, name: string) => ENTITIES[name] ?? '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
const page = (site: RenderedSite, outPath: string): string => {
  const found = site.pages.find((candidate) => candidate.outPath === outPath);
  if (!found) throw new Error(`no page ${outPath}`);
  return visible(found.html);
};

const { free, paid } = PDF.maxRendersInFlight;
const [FREE, STARTER, PRO] = [PLANS.free.name, PLANS.starter.name, PLANS.pro.name];
const STALE_MINUTES = 3;

/** The deadline on all of a PDF's images together (PDF.maxAssetDownloadMs) covers the renders that hold a place, not the free tools. */
const downloads = (bulk: boolean): string =>
  `For POST /v1/pdf${bulk ? ', bulk documents' : ''} and signed PDF links, all of a PDF's images together must finish downloading within ${PDF.maxAssetDownloadMs / 1000} seconds, counted from when the render starts; ` +
  'past that the request fails the same way, with the reason timeout, before printing, and nothing is counted.';

const bullet = (bulk: boolean): string =>
  `Renders at once. An account can have at most ${free} PDF renders running at the same time on ${FREE}, also while it holds top-up images, and ${paid} on ${STARTER} and ${PRO} ` +
  `(API${bulk ? ', bulk documents' : ''} and signed links together); more answer 429 rate_limited for a few seconds. Identical requests render once and do not use extra places. ` +
  'The answer has a Retry-After header and details { "limit", "retry_after_seconds" }, and nothing is counted or charged. ' +
  `A render takes its place before its remote images are downloaded and frees it when it ends, whatever the result, also when it stops before the browser (for example on an image that cannot be loaded); one that was cut off before it ended (see What counts) holds it for at most ${STALE_MINUTES} minutes.` +
  (bulk ? ' A bulk document that meets the limit waits in the queue and is tried again a few seconds later, without using one of its tries.' : '');

let production: RenderedSite;
let staging: RenderedSite;
let pdfOnly: RenderedSite;
beforeAll(() => {
  production = renderSite({ env: buildEnv('deploy:production'), now: NOW });
  staging = renderSite({ env: buildEnv('deploy:staging'), now: NOW });
  pdfOnly = renderSite({ env: { SITE_PDF: 'on' }, now: NOW });
});

describe('renders at once: the numbers', () => {
  it('come from src/config.ts through tokens, and the stale window repeats src/lib/quota.ts', () => {
    expect(PDF.maxRendersInFlight).toEqual({ free: 3, paid: 10 });
    const { tokens } = listTokens({ env: { SITE_PDF: 'on' }, now: NOW });
    expect(tokens['pdf.rendersInFlightFree']).toBe(String(free));
    expect(tokens['pdf.rendersInFlightPaid']).toBe(String(paid));
    expect(tokens['pdf.rendersInFlightStaleMinutes']).toBe(String(STALE_MINUTES));
    // src/lib/quota.ts does not load outside the Worker; the build repeats its value.
    expect(read('src/lib/quota.ts')).toContain('export const PDF_PENDING_STALE_MS = 180_000;');
    expect(read('scripts/build-site.ts')).toContain('const PDF_PENDING_STALE_MS = 180_000;');
    for (const source of ['site/content/docs/pdf.md', 'site/content/docs/bulk.md']) {
      expect(read(source), source).not.toMatch(/at most \d+ PDF renders|\d+ on Starter and Pro \(API/);
    }
  });

  it('the 429 is the one the Worker answers with', () => {
    expect(read('src/pdf/guard.ts')).toContain(
      '`${limit} PDF renders are already running for this account, the most that may run at once on your plan. Retry in a few seconds: a render that ends frees its place.`',
    );
    expect(read('src/pdf/guard.ts')).toContain("details: { limit, retry_after_seconds: IN_PROGRESS_RETRY_SECONDS }");
  });
});

describe('renders at once: /docs/pdf and /docs/bulk', () => {
  it('the deployed builds publish both pages, with bulk documents in the bullet, the limits table and the error table', () => {
    for (const site of [production, staging]) {
      expect([site.features.pdf, site.features.batch]).toEqual([true, true]);
      const text = page(site, 'docs/pdf.html');
      expect(text.split(bullet(true))).toHaveLength(2);
      expect(text.split(downloads(true))).toHaveLength(2);
      expect(text).toContain(
        `Renders at once (POST /v1/pdf, bulk documents and signed PDF links of an account together)${free} on ${FREE}, also with top-up images, and ${paid} on ${STARTER} and ${PRO}; more answer HTTP 429 for a few seconds (rows of a bulk document wait in the queue instead), and identical requests render once`,
      );
      expect(text).toContain(
        `the account already has as many renders at once as its plan allows (${free} on ${FREE}, ${paid} on ${STARTER} and ${PRO}; a Retry-After of a few seconds); or the renderer is busy for a moment.`,
      );
      expect(text).toContain('and the status of a remembered failure, for example 422. It does not check the limit on renders at once, which lasts only a few seconds.');
      const bulk = page(site, 'docs/bulk.html');
      expect(bulk).toContain(
        'Renders at once. The documents of your batches share your account\'s limit on PDF renders running at the same time with POST /v1/pdf and your signed PDF links (see PDF documents). ' +
          'A document that meets it waits in the queue and is tried again a few seconds later; that does not use one of its tries, and nothing is counted or charged.',
      );
      expect(bulk).toContain('only when the renderer was busy or failed (waiting while the account has as many PDF renders running at once as its plan allows does not use one)');
    }
  });

  it('a build without bulk documents names only the API and signed links', () => {
    expect([pdfOnly.features.pdf, pdfOnly.features.batch]).toEqual([true, false]);
    const text = page(pdfOnly, 'docs/pdf.html');
    expect(text.split(bullet(false))).toHaveLength(2);
    expect(text.split(downloads(false))).toHaveLength(2);
    expect(text).toContain(
      `Renders at once (POST /v1/pdf and signed PDF links of an account together)${free} on ${FREE}, also with top-up images, and ${paid} on ${STARTER} and ${PRO}; more answer HTTP 429 for a few seconds, and identical requests render once`,
    );
    expect(text).not.toContain('bulk document');
  });
});

describe('renders at once: openapi.yaml', () => {
  it('POST /v1/pdf, the signed link, the 429 and POST /v1/batches say it with the numbers of src/config.ts', () => {
    for (const site of [production, staging]) {
      const yaml = site.openapi.replace(/\s+/g, ' ');
      expect(yaml).toContain(
        `An account can have at most ${free} PDF renders running at the same time on the Free plan (also while it holds top-up images) and ${paid} on Starter and Pro, for this endpoint and its signed PDF links together; more answer 429 for a few seconds. Identical requests render once and do not use extra places.`,
      );
      expect(yaml).toContain('It does not check the limit on PDF renders at once (see POST /v1/pdf), which lasts only a few seconds.');
      expect(yaml).toContain(
        `the account's PDF renders at once, when as many are running as its plan allows (${free} on Free, also with top-up images, and ${paid} on Starter and Pro; Retry-After of a few seconds, details { limit, retry_after_seconds }); or the renderer busy for a moment.`,
      );
      expect(yaml).toContain(
        'Rows share the account\'s PDF renders at once with POST /v1/pdf and signed PDF links: a row that meets that limit waits in the queue and is tried again a few seconds later, without using one of its tries.',
      );
    }
    expect(pdfOnly.openapi).not.toContain('Rows share the account');
  });

  it('POST /v1/pdf names bulk documents only in a build that publishes them', () => {
    for (const site of [production, staging]) {
      expect(site.openapi.replace(/\s+/g, ' ')).toContain('Identical requests render once and do not use extra places. Bulk documents (POST /v1/batches) share the same limit; a row over it waits in the queue and is tried again a few seconds later. security:');
    }
    expect(pdfOnly.openapi.replace(/\s+/g, ' ')).toContain('Identical requests render once and do not use extra places. security:');
    expect(pdfOnly.openapi).not.toContain('Bulk documents (POST /v1/batches) share');
    // The blocks around the line leave no marker behind in either build.
    for (const site of [production, pdfOnly]) expect(site.openapi).not.toMatch(/#\s*\/?feature:/);
  });
});
