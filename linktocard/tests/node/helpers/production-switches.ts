/**
 * What production runs, switch by switch: the value of each Worker switch in wrangler.toml [env.production.vars], and
 * the site build of package.json "deploy:production". The tests that pin production read it from here, so a deploy
 * that turns a tool on changes its entry here, and the test of each page or text it publishes on purpose.
 *
 * The owner's rollout ("Approved: turn on all 12 staging tools in production, in three deploys", 2026-11-30):
 * deploy 1 sets LINK_CARDS_ENABLED and CHARTS_ENABLED to "true" and adds the site features linkcards, charts and
 * integrations (cards from links, chart images, the Zapier, Make and n8n docs page); deployed 2026-11-30.
 * Deploy 2 sets PDF_ENABLED, BATCH_ENABLED, PDF_TOOLKIT_ENABLED and EMAIL_FIELDS_ENABLED to "true" and adds the site
 * features pdf, batch, toolkit and email with SITE_PDF=on (HTML to PDF, the invoice and certificate generators, the PDF
 * toolkit API, bulk documents, email images); deployed 2026-11-30 (Worker 269d8f7f). Deploy 3 sets AI_ENABLED to "true"
 * and adds the site feature ai with SITE_AI_INDEX=on and SITE_AI_FREE_PREVIEWS=off (the OG image generator, bulk blog
 * covers and AI QR code art, every image with an account and a credit until the Turnstile keys are set;
 * "Deploy 3: numbers approved ... AI pages may be indexed.", 2026-11-30); deployed 2026-12-01: migration 0009_ai.sql
 * was applied to production right before it (GO-LIVE.md section 12).
 */
import { FEATURE_FLAGS } from '../../../src/config';

/** Every kill switch of FEATURE_FLAGS, and PDF_ENABLED, as [env.production.vars] sets it. */
export const PRODUCTION_SWITCHES = {
  PDF_ENABLED: 'true',
  EMAIL_FIELDS_ENABLED: 'true',
  BATCH_ENABLED: 'true',
  PDF_TOOLKIT_ENABLED: 'true',
  LINK_CARDS_ENABLED: 'true',
  CHARTS_ENABLED: 'true',
  AI_ENABLED: 'true',
  // Office files to PDF (round 3, 2026-12-10): off in production until the owner approves it; no container there.
  OFFICE_ENABLED: 'false',
} as const satisfies Record<(typeof FEATURE_FLAGS)[keyof typeof FEATURE_FLAGS] | 'PDF_ENABLED', 'true' | 'false'>;

/**
 * What "deploy:staging" publishes and "deploy:production" does not: office files to PDF (round 3, 2026-12-10), on
 * staging with its container, off in production (OFFICE_ENABLED "false", no container) until the owner approves it
 * (GO-LIVE.md section 21). The site feature, the tool of site/tools.catalog.ts behind it and its pages. A test that
 * compares staging with production leaves these out of staging (stagingAsProduction); tests/node/office-site.test.ts
 * tests them.
 */
export const STAGING_ONLY_SITE_FEATURES = ['office'] as const;
export const STAGING_ONLY_TOOLS = ['office-to-pdf'] as const;
export const STAGING_ONLY_PAGES = ['tools/excel-to-pdf.html', 'tools/powerpoint-to-pdf.html', 'tools/word-to-pdf.html'] as const;

/** A build's settings without the staging-only features: staging's build as production would publish it. */
export function stagingAsProduction(env: Readonly<Record<string, string>>): Record<string, string> {
  const features = (env.SITE_FEATURES ?? '').split(',').filter((feature) => feature !== '' && !(STAGING_ONLY_SITE_FEATURES as readonly string[]).includes(feature));
  return { ...env, SITE_FEATURES: features.join(',') };
}

/** The site features of "deploy:production", in the order its SITE_FEATURES lists them, with SITE_PDF=on. */
export const PRODUCTION_SITE_FEATURES = ['previews', 'localpdf', 'apidocs', 'whop', 'linkcards', 'charts', 'integrations', 'pdf', 'batch', 'toolkit', 'email', 'ai'] as const;

/**
 * The site build of "deploy:production", as the variables it sets in front of `npm run build:site`. Since deploy 3 it
 * sets the three build settings of "ai" itself (SITE_AI_INDEX=on: "AI pages may be indexed"; SITE_WEB_RISK=off: the
 * Worker has no WEB_RISK_API_KEY; SITE_AI_FREE_PREVIEWS=off: deploy 3 goes out without the Turnstile keys, so the
 * Worker makes no free AI preview and the site may not offer one), so a value left exported in the shell changes
 * nothing in production's build.
 */
export const PRODUCTION_BUILD_ENV = {
  SITE_FEATURES: PRODUCTION_SITE_FEATURES.join(','),
  SITE_PDF: 'on',
  SITE_AI_INDEX: 'on',
  SITE_WEB_RISK: 'off',
  SITE_AI_FREE_PREVIEWS: 'off',
} as const;

/** The site feature deploy 3 of the rollout adds to "deploy:production", with the build setting SITE_AI_INDEX=on. */
export const DEPLOY_3_SITE_FEATURES = ['ai'] as const;

/** The site build of "deploy:production" as deploy 2 deployed it (2026-11-30, Worker 269d8f7f): production before deploy 3. */
export const DEPLOY_2_BUILD_ENV = {
  SITE_FEATURES: PRODUCTION_SITE_FEATURES.filter((feature) => !(DEPLOY_3_SITE_FEATURES as readonly string[]).includes(feature)).join(','),
  SITE_PDF: 'on',
} as const;

/** The site features deploy 2 of the rollout added to "deploy:production" (with SITE_PDF=off -> on). */
export const DEPLOY_2_SITE_FEATURES = ['pdf', 'batch', 'toolkit', 'email'] as const;

/** The site build of "deploy:production" as deploy 1 deployed it (2026-11-30, Worker a94fefcc): production before deploy 2. */
export const DEPLOY_1_BUILD_ENV = {
  SITE_FEATURES: PRODUCTION_SITE_FEATURES.filter((feature) => ![...DEPLOY_2_SITE_FEATURES, ...DEPLOY_3_SITE_FEATURES].includes(feature as never)).join(','),
  SITE_PDF: 'off',
} as const;
