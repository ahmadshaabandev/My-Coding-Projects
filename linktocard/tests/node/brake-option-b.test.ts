// Option B of the free brake (owner's decision of 2026-12-01, its own deploy right after deploy 3): a Free account that
// holds top-up images is not paused by the free brake. The approved wording (the terms' Top-up line, topup.keepsPlan and
// topup.keepsPlanShort) is pinned in tests/node/topup-site.test.ts and tests/node/legal-pages.test.ts for the production
// and staging builds and a build without PDFs; this file pins the texts approved "to match": the brake's 429 message,
// /docs/pdf, openapi.yaml and the dashboard's Bulk preview, in the builds that publish them, and that no page of a
// deployed build still says what option B made untrue. The behaviour itself: tests/pdf-brake-topup.test.ts.
// Builds are rendered in memory, so site/dist is left alone.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { renderSite, type RenderedSite } from '../../scripts/build-site';
import { PLANS } from '../../src/billing/plans';
import { PDF } from '../../src/config';
import { PRODUCTION_BUILD_ENV } from './helpers/production-switches';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const NOW = new Date('2026-12-01T12:00:00Z');
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8');
const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string> };

/** The variables a deploy script sets in front of `npm run build:site` (as tests/node/production-site.test.ts reads them). */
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
  return found.html;
};

const FREE = PLANS.free.name;
const STARTER = PLANS.starter.name;
const PRO = PLANS.pro.name;
/** What a render holds of the day's PDF browser time (CALL_TIMEOUT_MS in src/pdf/render.ts), in seconds. */
const CALL_SECONDS = (2 * PDF.renderTimeoutMs + 15_000) / 1000;
/** /docs/pdf, "Limits", in a build with bulk documents (both deployed builds). */
const BRAKE_DOCS_BATCH =
  `When the free tools and the PDFs made on the ${FREE} plan while their accounts held no top-up images have together used their daily allowance of browser time in the last 24 hours, ` +
  `new PDFs in the free tools (the dashboard's Bulk preview included: the free PDF tool makes it, on every plan) and on the ${FREE} plan answer 429 rate_limited, with a Retry-After of an hour. ` +
  'It lifts by itself as that use ages out of the last 24 hours, so it can last up to 24 hours after the use stopped. Only that browser time counts toward this brake. ' +
  `While a ${FREE} account holds top-up images, its PDFs through the API, signed links and bulk documents are not paused, and neither are those of ${STARTER} and ${PRO}. Stored PDFs keep working.`;
/** The same in a build with PDFs and without bulk documents. */
const BRAKE_DOCS_NO_BATCH =
  `When the free tools and the PDFs made on the ${FREE} plan while their accounts held no top-up images have together used their daily allowance of browser time in the last 24 hours, ` +
  `new PDFs in the free tools and on the ${FREE} plan answer 429 rate_limited, with a Retry-After of an hour. ` +
  'It lifts by itself as that use ages out of the last 24 hours, so it can last up to 24 hours after the use stopped. Only that browser time counts toward this brake. ' +
  `While a ${FREE} account holds top-up images, its PDFs through the API and signed links are not paused, and neither are those of ${STARTER} and ${PRO}. Stored PDFs keep working.`;
const BULK_PREVIEW_HINT =
  "The preview is made by the free PDF tool, so it carries that tool's mark. It is not stored and uses none of your images. The free tool makes a few PDFs per hour and per day from one network. " +
  'While PDF rendering in the free tools is paused by the daily limit on free PDF rendering, the preview is paused too, on every plan, and its browser time counts toward that limit.';
/** What option B made untrue, in any page of a deployed build. */
const UNTRUE = [
  'never engage it',
  'Starter and Pro are not affected',
  `${STARTER} and ${PRO} are not affected`,
  'A top-up adds images only',
  'A top-up adds images and nothing else',
  'top-up holders on Free included',
  'the pause of the Free plan',
  `the pause of the ${FREE} plan`,
  // Review of round 2: whether a PDF counts is decided when it is made, so the counting rule cannot be by whether the
  // account holds top-up images now.
  'by accounts that hold no top-up images have together used',
  'while they used their daily allowance',
];

let production: RenderedSite;
let staging: RenderedSite;
beforeAll(() => {
  production = renderSite({ env: buildEnv('deploy:production'), now: NOW });
  staging = renderSite({ env: buildEnv('deploy:staging'), now: NOW });
});

describe('option B: the texts that match the approved wording', () => {
  it('the deployed builds are the ones pinned here, and both publish PDFs and bulk documents', () => {
    expect(buildEnv('deploy:production')).toEqual({ ...PRODUCTION_BUILD_ENV });
    for (const site of [production, staging]) expect([site.features.pdf, site.features.batch]).toEqual([true, true]);
  });

  it('/docs/pdf says who the brake pauses and who it does not, the Bulk preview included', () => {
    for (const site of [production, staging]) {
      const text = visible(page(site, 'docs/pdf.html'));
      expect(text.split(BRAKE_DOCS_BATCH)).toHaveLength(2);
      // Since the browser-time cap (2026-12-01) HEAD also names the signed links' browser time for the day.
      expect(text).toContain(`429 when the site's daily cap on failed renders is reached (or that of all your sites together), when your signed PDF links have less than ${CALL_SECONDS} seconds of their browser time for the day left, or, for a ${FREE} account that holds no top-up images, the brake is on`);
      expect(text).toContain(`the brake on the free tools and on ${FREE} accounts that hold no top-up images is on (Retry-After of an hour, see Limits)`);
    }
    const pdfOnly = renderSite({ env: { SITE_PDF: 'on' }, now: NOW });
    expect(pdfOnly.features.batch).toBe(false);
    const text = visible(page(pdfOnly, 'docs/pdf.html'));
    expect(text.split(BRAKE_DOCS_NO_BATCH)).toHaveLength(2);
    expect(text).not.toContain('Bulk');
  });

  it('openapi.yaml says the same of the 429 and of HEAD', () => {
    for (const site of [production, staging]) {
      const yaml = site.openapi.replace(/\s+/g, ' ');
      expect(yaml).toContain('the brake on the free tools and on Free accounts that hold no top-up images, once the free tools and the Free-plan PDFs made while their accounts held no top-up images have together used their daily allowance of browser time in the last 24 hours (Retry-After 3600; it lifts as that use ages out of the 24-hour window)');
      expect(yaml).toContain(`429 when the site's daily cap on failed renders is reached, when the signed links of the account's sites have less than ${CALL_SECONDS} seconds of their browser time for the day left or, for a Free account that holds no top-up images, the free brake is on, and the status of a remembered failure (for example 422).`);
      expect(yaml).not.toContain('for a Free account, the free brake is on');
    }
  });

  it("the dashboard's Bulk preview says that it is paused with the free tools on every plan", () => {
    const bulk = read('site/public/assets/js/dashboard/bulk.js').replace(/\\'/g, "'");
    expect(bulk).toContain(BULK_PREVIEW_HINT);
    // The preview really is the free tool's endpoint, on every plan (what makes the sentence true).
    expect(read('site/public/assets/js/dashboard/bulk.js')).toContain("const PREVIEW_PATH = '/api/tools/pdf';");
    expect(read('src/routes/tools-pdf.ts')).toContain('await assertFreeBrowserCapacity(c.env, now);');
  });

  it('the brake message is the one the Worker answers with, and the dashboard and the quota emails no longer say "images only"', () => {
    const guard = read('src/pdf/guard.ts');
    expect(guard).toContain("\"PDF rendering is paused in the free tools, the dashboard's Bulk preview included, and on the Free plan for accounts that hold no top-up images: \" +");
    expect(guard).toContain("'Other PDFs (Starter, Pro, and Free accounts that hold top-up images) are not paused, and stored PDFs keep working.';");
    expect(guard).not.toContain('Starter and Pro are not affected');
    // What counts is decided when each PDF is made: "together they used" read as the accounts that hold none now.
    expect(guard).not.toContain('together they used');
    expect(read('site/public/assets/js/dashboard/billing.js')).toContain("' A top-up adds images: the mark stays.'");
    expect(read('src/lib/email.ts')).toContain('A top-up adds images. You stay on the ${plan.name} plan');
    expect(read('src/pdf/service.ts')).toContain("if (plan === 'free' && !capacity.holdsTopup) await assertFreeBrowserCapacity(env, now);");
  });

  it('no page of a deployed build keeps what option B made untrue', () => {
    for (const [name, site] of [['production', production], ['staging', staging]] as const) {
      for (const built of site.pages) {
        const text = visible(built.html);
        for (const phrase of UNTRUE) expect(text.includes(phrase), `${name} ${built.outPath}: "${phrase}"`).toBe(false);
      }
      for (const phrase of UNTRUE) expect(site.openapi.includes(phrase), `${name} openapi: "${phrase}"`).toBe(false);
    }
  });

  it('the runbook, the README and the code comments no longer say what option B made untrue (review round 1)', () => {
    // Line breaks and comment markers removed, so a phrase that wraps is still found.
    const flat = (path: string): string => read(path).replace(/\s*\n\s*(?:\*(?!\/)|\/\/)?\s*/g, ' ');
    const STALE: Array<[string, string]> = [
      ['GO-LIVE.md', 'their own browser time never engages it'],
      ['GO-LIVE.md', 'While it is on, Free-plan and free-tool PDFs on staging answer 429'],
      ['GO-LIVE.md', "a paid account's PDF does not."],
      ['README.md', 'It adds images and nothing else'],
      ['src/config.ts', 'Paid plans keep rendering, and their browser time does not count here'],
      ['src/billing/plans.ts', 'A top-up adds images and nothing else'],
      // Review round 2: a holder's time is decided when it renders, so "never engage it" for holders is now true only as
      // "never counts"; the brake does not bound all free use; a paid account's Bulk preview counts.
      ['GO-LIVE.md', 'keep rendering and never engage it'],
      ['GO-LIVE.md', '20 minutes in 24 hours for all free use together'],
      ['GO-LIVE.md', 'while it holds one its own browser time does not count'],
      ['GO-LIVE.md', "so one account's failures stay below"],
      ['GO-LIVE.md', 'Nothing new is recorded, so the privacy policy does not change.'],
      ['GO-LIVE.md', 'No migration and no new data, so a rollback is clean'],
      ['README.md', 'renders made on a paid plan never engage it'],
      ['README.md', 'decided when the sum is read'],
      ['README.md', 'while it holds one its own browser time does not count'],
      ['src/pdf/guard.ts', 'both never engage it'],
      ['src/pdf/service.ts', 'and its browser time does not count toward it'],
      // Round 2 review, round 1: a holder's renders are recorded as `free_topup`; the brake re-checks the account only
      // for rows without a recorded plan.
      ['README.md', 'nothing new is recorded (the privacy policy is unchanged)'],
      ['src/lib/quota.ts', 'applies the same rule to the account of each browser_usage row'],
    ];
    for (const [path, phrase] of STALE) expect(flat(path).includes(phrase), `${path}: "${phrase}"`).toBe(false);
    // What they say instead: the holder exception and the Bulk preview.
    expect(flat('GO-LIVE.md')).toContain(
      'The API, signed and bulk PDFs of Starter and Pro keep rendering and their browser time never counts toward it. Since option B (section 13) the same PDFs of a Free account that holds a top-up image keep rendering, and the browser time of those it makes while it holds one (checked once per request, before it renders or waits) never counts, also after it stops holding one',
    );
    expect(flat('README.md')).toContain('and a render it makes while it holds one (checked once per request, before it renders or waits) is recorded as such (`browser_usage.plan` `free_topup`) and never counts');
    expect(flat('src/config.ts')).toContain("the free tools (the dashboard's Bulk preview included, on every plan) and the PDF renders made on the Free plan while the account held no usable top-up image (decided when each is made, browser_usage.plan)");
  });

  it('each "20 + 40 browser calls in flight" bound says it doubles for a few minutes after 00:00 UTC (the places are counted per UTC day)', () => {
    const flat = (path: string): string => read(path).replace(/\s*\n\s*/g, ' ');
    for (const path of ['GO-LIVE.md', 'README.md']) {
      const text = flat(path);
      const at = [...text.matchAll(/20 \+ 40 browser calls in flight/g)].map((match) => match.index);
      expect(at.length, path).toBeGreaterThan(0);
      for (const index of at) expect(text.slice(index, index + 400), `${path} at ${index}`).toMatch(/up to twice that/);
    }
    expect(read('src/pdf/guard.ts')).toContain('`${COUNTER_PREFIX[kind]}:${id}:${day}`');
  });
});

describe('the Bulk helpers keep each doc comment directly above its own function', () => {
  it('no two doc comments are back to back, and previewRequest and previewLimitNote each have their own', () => {
    const source = read('site/public/assets/js/dashboard/bulk-helpers.js');
    // A doc comment (/** ... */) followed by nothing but white space and another one.
    expect(source).not.toMatch(/\/\*\*(?:(?!\*\/)[\s\S])*\*\/\s*\/\*\*/);
    const docAbove = (fn: string): string => {
      const match = new RegExp(`/\\*\\*((?:(?!\\*/)[\\s\\S])*)\\*/\\nexport function ${fn}\\(`).exec(source);
      return match?.[1] ?? '';
    };
    expect(docAbove('previewRequest')).toContain('The body of POST /api/tools/pdf that previews one row');
    expect(docAbove('previewLimitNote')).toContain('What follows the message of a 429 from the preview');
  });
});

describe("option B, review round 2: the Bulk preview's 429 note is true for each plan it can be shown on", () => {
  type Helpers = { previewLimitNote(planId: string): string };
  const OPTIONAL = 'The preview is optional: you can still start the batch.';

  it('on Starter and Pro the batch is held back by none of the limits a preview can hit; on Free it says when its rows are paused too', async () => {
    const helpers = (await import(pathToFileURL(join(ROOT, 'site/public/assets/js/dashboard/bulk-helpers.js')).href)) as Helpers;
    for (const plan of Object.keys(PLANS).filter((id) => id !== 'free')) expect(helpers.previewLimitNote(plan)).toBe(OPTIONAL);
    expect(helpers.previewLimitNote('free')).toBe(
      `${OPTIONAL} On the Free plan, while you hold no top-up images and the daily limit on free PDF rendering is reached, its rows are paused too: such a row fails and uses none of your images.`,
    );
    // The note follows every 429 of the preview, with the account's plan in force (/api/me usage.plan: the brake and the
    // batch go by it, and it is Free as soon as a cancellation has taken effect, before user.plan follows).
    expect(read('site/public/assets/js/dashboard/bulk.js')).toContain("error.code === 'rate_limited' ? `${message} ${previewLimitNote(ctx.me.usage?.plan ?? ctx.me.user.plan)}` : message");
    // What makes the Free sentence true: a batch row of a Free account without a usable top-up image passes the brake
    // check before anything is charged, and a brake 429 (an hour) is longer than a row's whole retry budget, so it fails at once.
    expect(read('src/pdf/service.ts')).toContain("if (plan === 'free' && !capacity.holdsTopup) await assertFreeBrowserCapacity(env, now);");
    expect(read('src/batch/consumer.ts')).toContain('if ((retryAfterSeconds ?? 0) > settings.maxRowAttempts * settings.retryDelaySeconds) return { retry: false };');
  });
});
