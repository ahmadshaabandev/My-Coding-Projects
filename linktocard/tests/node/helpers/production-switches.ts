/**
 * What production runs, switch by switch: the value of each Worker switch in wrangler.toml [env.production.vars], and
 * the site build of package.json "deploy:production". The tests that pin production read it from here, so a deploy
 * that turns a tool on changes its entry here, and the test of each page or text it publishes on purpose.
 *
 * The owner's rollout ("Approved: turn on all 12 staging tools in production, in three deploys", 2026-11-30):
 * deploy 1 sets LINK_CARDS_ENABLED and CHARTS_ENABLED to "true" and adds the site features linkcards, charts and
 * integrations (cards from links, chart images, the Zapier, Make and n8n docs page); prepared, not deployed yet.
 * Deploys 2 and 3 change the other entries. The invoice and certificate generators are not in deploy 1: they render
 * PDFs with Browser Run and share PDF_ENABLED (site feature "pdf") with HTML to PDF, so they come with deploy 2.
 */
import { FEATURE_FLAGS } from '../../../src/config';

/** Every kill switch of FEATURE_FLAGS, and PDF_ENABLED, as [env.production.vars] sets it. */
export const PRODUCTION_SWITCHES = {
  PDF_ENABLED: 'false',
  EMAIL_FIELDS_ENABLED: 'false',
  BATCH_ENABLED: 'false',
  PDF_TOOLKIT_ENABLED: 'false',
  LINK_CARDS_ENABLED: 'true',
  CHARTS_ENABLED: 'true',
  AI_ENABLED: 'false',
} as const satisfies Record<(typeof FEATURE_FLAGS)[keyof typeof FEATURE_FLAGS] | 'PDF_ENABLED', 'true' | 'false'>;

/** The site features of "deploy:production", in the order its SITE_FEATURES lists them, with SITE_PDF=off. */
export const PRODUCTION_SITE_FEATURES = ['previews', 'localpdf', 'apidocs', 'whop', 'linkcards', 'charts', 'integrations'] as const;

/** The site build of "deploy:production", as the variables it sets in front of `npm run build:site`. */
export const PRODUCTION_BUILD_ENV = { SITE_FEATURES: PRODUCTION_SITE_FEATURES.join(','), SITE_PDF: 'off' } as const;
