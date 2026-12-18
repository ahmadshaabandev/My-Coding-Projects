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
 *
 * Office files to PDF (round 3 of 2026-12-10, on staging since that day): "Approved for production, Office ON. Ship from
 * 4f7ded1" (the owner, 2026-12-12). The ship of 2026-12-12 sets OFFICE_ENABLED to "true", declares the OfficeConverter
 * class, its OFFICE binding and its container for production (GO-LIVE.md section 21) and adds the site feature office.
 *
 * The free email signature tool (site feature "signature", on staging since 2026-12-16; its icon route's Worker switch
 * SIGNATURE_ICONS_ENABLED since round 2): "Everything looks ok, deploy it" (the owner, 2026-12-18, after looking at it
 * on staging). The ship of 2026-12-18 adds the site feature signature and sets SIGNATURE_ICONS_ENABLED to "true", the
 * two together because the page always offers icons, logos and flags (GO-LIVE.md section 22).
 */
import { readFileSync } from 'node:fs';
import { FEATURE_FLAGS, SIGNATURE } from '../../../src/config';

/** Every kill switch of FEATURE_FLAGS, and PDF_ENABLED, as [env.production.vars] sets it. */
export const PRODUCTION_SWITCHES = {
  PDF_ENABLED: 'true',
  EMAIL_FIELDS_ENABLED: 'true',
  BATCH_ENABLED: 'true',
  PDF_TOOLKIT_ENABLED: 'true',
  LINK_CARDS_ENABLED: 'true',
  CHARTS_ENABLED: 'true',
  AI_ENABLED: 'true',
  // Office files to PDF (round 3, 2026-12-10): on in production with its container since the ship of 2026-12-12.
  OFFICE_ENABLED: 'true',
  // The email signature tool's icon route (round 2, 2026-12-16): on in production with the tool's page since the ship of
  // 2026-12-18; once production signatures point at /i/s3/ it stays "true" for ever (GO-LIVE.md section 22).
  SIGNATURE_ICONS_ENABLED: 'true',
} as const satisfies Record<(typeof FEATURE_FLAGS)[keyof typeof FEATURE_FLAGS] | 'PDF_ENABLED', 'true' | 'false'>;

/**
 * What "deploy:staging" publishes and "deploy:production" does not: the site features, the tools of
 * site/tools.catalog.ts behind them and their pages. None since the ship of 2026-12-18, which put the free email
 * signature tool (staging's only one from 2026-12-16: site feature "signature", tool "email-signature", page
 * tools/email-signature-generator.html) in production. There was none from the ship of 2026-12-12, which put office
 * files to PDF (staging's only one from 2026-12-10) in production, until 2026-12-16 either. A test that compares
 * staging with production leaves these out of staging (stagingAsProduction), so a feature published on staging first
 * goes here until production gets it.
 */
export const STAGING_ONLY_SITE_FEATURES: readonly string[] = [];
export const STAGING_ONLY_TOOLS: readonly string[] = [];
export const STAGING_ONLY_PAGES: readonly string[] = [];

/**
 * The files of the site feature signature (tests/node/signature-site.test.ts), its page and its flags aside: the page
 * script and the ten modules it imports (the icon data that scripts/build-signature-icons.ts writes among them), the
 * stylesheet, the two browser bundles scripts/build-browser-bundles.mts writes, and the licences of its icons and flags.
 */
export const SIGNATURE_FILES = [
  'assets/css/signature.css',
  'assets/js/signature-clipboard.js',
  'assets/js/signature-core.js',
  'assets/js/signature-guides.js',
  'assets/js/signature-icon-data.js',
  'assets/js/signature-images.js',
  'assets/js/signature-lint.js',
  'assets/js/signature-look.js',
  'assets/js/signature-messages.js',
  'assets/js/signature-meter.js',
  'assets/js/signature-shrink.js',
  'assets/js/signature.js',
  'assets/js/vendor/signature-html.js',
  'assets/js/vendor/signature-png.js',
  'assets/signature-licences.txt',
] as const;

/**
 * The flags of the site feature signature (spec-round2.md 1.8): one 2x PNG per country and flag width, sorted. The
 * countries are those of scripts/signature-icons/flags.json, which are ICON_DATA.flags (tests/node/signature-icons.test.ts).
 */
const FLAG_COUNTRIES = Object.keys(JSON.parse(readFileSync(new URL('../../../scripts/signature-icons/flags.json', import.meta.url), 'utf8')) as Record<string, string>);
export const SIGNATURE_FLAG_FILES: readonly string[] = FLAG_COUNTRIES
  .flatMap((cc) => SIGNATURE.flagPx.map((width) => `assets/signature-flags/v1/${cc}-${width}.png`))
  .sort();

/** A build's settings without the staging-only features: staging's build as production would publish it. */
export function stagingAsProduction(env: Readonly<Record<string, string>>): Record<string, string> {
  const features = (env.SITE_FEATURES ?? '').split(',').filter((feature) => feature !== '' && !STAGING_ONLY_SITE_FEATURES.includes(feature));
  return { ...env, SITE_FEATURES: features.join(',') };
}

/** The site features of "deploy:production", in the order its SITE_FEATURES lists them, with SITE_PDF=on. */
export const PRODUCTION_SITE_FEATURES = ['previews', 'localpdf', 'apidocs', 'whop', 'linkcards', 'charts', 'integrations', 'pdf', 'batch', 'toolkit', 'email', 'ai', 'office', 'signature'] as const;

/**
 * The site feature the ship of 2026-12-12 adds to "deploy:production" (office files to PDF: its three tool pages, their
 * script and stylesheet, the home page tiles (one per page since the owner's report of 2026-12-12) and the feature's
 * text), with the Worker switch OFFICE_ENABLED "true".
 */
export const OFFICE_SITE_FEATURES = ['office'] as const;
/** The pages and files of the site feature office (tests/node/office-site.test.ts). */
export const OFFICE_PAGES = ['tools/excel-to-pdf.html', 'tools/powerpoint-to-pdf.html', 'tools/word-to-pdf.html'] as const;
export const OFFICE_FILES = ['assets/css/office-pdf.css', 'assets/js/office-pdf.js'] as const;

/**
 * The site feature the ship of 2026-12-18 adds to "deploy:production" (the free email signature tool: its page, its
 * files and flags, the home page tile, the /tools block and its sitemap entry), with the Worker switch
 * SIGNATURE_ICONS_ENABLED "true".
 */
export const SIGNATURE_SITE_FEATURES = ['signature'] as const;
/** The page of the site feature signature (tests/node/signature-site.test.ts). */
export const SIGNATURE_PAGES = ['tools/email-signature-generator.html'] as const;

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

/**
 * The site build of "deploy:production" before the ship of 2026-12-18: the ship of 2026-12-12's, without the email
 * signature tool. The build production ran from 2026-12-12 to the ship of 2026-12-18.
 */
export const BEFORE_SIGNATURE_BUILD_ENV = {
  ...PRODUCTION_BUILD_ENV,
  SITE_FEATURES: PRODUCTION_SITE_FEATURES.filter((feature) => !(SIGNATURE_SITE_FEATURES as readonly string[]).includes(feature)).join(','),
} as const;

/**
 * The site build of "deploy:production" before the ship of 2026-12-12: deploy 3's, without office files to PDF (nor
 * the email signature tool, which came later). The build production ran from deploy 3 (2026-12-01) to round 2 of
 * 2026-12-10, the last before the OfficeConverter class.
 */
export const BEFORE_OFFICE_BUILD_ENV = {
  ...PRODUCTION_BUILD_ENV,
  SITE_FEATURES: PRODUCTION_SITE_FEATURES.filter((feature) => ![...OFFICE_SITE_FEATURES, ...SIGNATURE_SITE_FEATURES].includes(feature as never)).join(','),
} as const;

/** The site feature deploy 3 of the rollout adds to "deploy:production", with the build setting SITE_AI_INDEX=on. */
export const DEPLOY_3_SITE_FEATURES = ['ai'] as const;

/** The site build of "deploy:production" as deploy 2 deployed it (2026-11-30, Worker 269d8f7f): production before deploy 3. */
export const DEPLOY_2_BUILD_ENV = {
  SITE_FEATURES: PRODUCTION_SITE_FEATURES.filter((feature) => ![...DEPLOY_3_SITE_FEATURES, ...OFFICE_SITE_FEATURES, ...SIGNATURE_SITE_FEATURES].includes(feature as never)).join(','),
  SITE_PDF: 'on',
} as const;

/** The site features deploy 2 of the rollout added to "deploy:production" (with SITE_PDF=off -> on). */
export const DEPLOY_2_SITE_FEATURES = ['pdf', 'batch', 'toolkit', 'email'] as const;

/** The site build of "deploy:production" as deploy 1 deployed it (2026-11-30, Worker a94fefcc): production before deploy 2. */
export const DEPLOY_1_BUILD_ENV = {
  SITE_FEATURES: PRODUCTION_SITE_FEATURES.filter((feature) => ![...DEPLOY_2_SITE_FEATURES, ...DEPLOY_3_SITE_FEATURES, ...OFFICE_SITE_FEATURES, ...SIGNATURE_SITE_FEATURES].includes(feature as never)).join(','),
  SITE_PDF: 'off',
} as const;
