// The production site, audited (owner decision of 2026-11-27). Built with the exact environment that
// `npm run deploy:production` gives `npm run build:site`, it must publish the old production site (the
// build with every feature off, SITE_FEATURES= SITE_PDF=off; since go-live on 2026-11-29 with the Whop
// wording, SITE_FEATURES=whop, as production sells through Whop: GO-LIVE-WHOP.md step 4 and
// tests/node/whop-site.test.ts) plus exactly the approved pages:
//   - the tool hub /tools and the five one-app preview checkers (previews);
//   - /tools/merge-pdf and /tools/image-to-pdf, which run in the browser (localpdf);
//   - deploy 1 of the owner's rollout ("Approved: turn on all 12 staging tools in production, in three
//     deploys", 2026-11-30, deployed that day): cards from links (linkcards: /docs/link-cards, now
//     without its notice), chart images (charts: the four chart maker pages and /docs/charts) and the Zapier,
//     Make and n8n docs page (integrations: /docs/integrations);
//   - deploy 2 of the same rollout (2026-11-30, deployed that day): PDF documents (pdf: /docs/pdf, HTML to PDF, the invoice
//     and certificate generators and three PDF guides), bulk documents (batch: /docs/bulk), the PDF toolkit API
//     (toolkit: /docs/pdf-tools) and email images (email: /docs/email-images and its guide). The three docs pages
//     production published with a "not switched on yet" notice since 2026-11-27 (apidocs) lose it;
//   - deploy 3 of the same rollout (approved 2026-11-30, deployed 2026-12-01): the AI image tools (ai: the OG image
//     generator, bulk blog covers, AI QR code art and /docs/ai-images), indexed (SITE_AI_INDEX=on: "AI pages may be
//     indexed"), on staging since 2026-11-28 (tests/node/ai-site.test.ts), without free previews
//     (SITE_AI_FREE_PREVIEWS=off: it goes out before the Turnstile keys, so every AI image needs an account and a credit);
//   - the ship of 2026-12-12 ("Approved for production, Office ON", the owner): office files to PDF (office: its three
//     tool pages, their script and stylesheet, the home page tiles (one per page since the owner's report of
//     2026-12-12) and the feature's text), on staging since 2026-12-10;
//   - the ship of 2026-12-18 ("Everything looks ok, deploy it", the owner): the free email signature tool (signature: its
//     page, its fifteen files, its 504 flags and their cache rule in _headers, the home page tile, the /tools block and
//     the sitemap entry), on staging since 2026-12-16, with its icon route's Worker switch SIGNATURE_ICONS_ENABLED;
// with what those features add to old pages (the list is pinned below; the legal text in
// tests/node/legal-pages.test.ts).
// Nothing else may change: apart from the features of deploys 1, 2 and 3 and of the ships of 2026-12-12 and 2026-12-18, every old page reads as before except the
// footer's tool links and the pricing page's two free-tool lines, and no link is broken. With deploy 3 production
// publishes every site feature, so it is the staging site, page for page, as staging prints it without free AI previews,
// but for the four AI pages, which it lets search engines index; no page of it offers a free AI preview. The production Worker switches (wrangler.toml) are checked to be off for every API
// whose site feature is off, and on for every API whose site feature is on. Production as deploy 1 left it
// (DEPLOY_1_BUILD_ENV) is built too, for what deploy 2 changes, and as deploy 2 left it (DEPLOY_2_BUILD_ENV), for
// what deploy 3 changes: before deploy 3 the AI image tools left no trace (no page said they were available). Production
// as it was before the ship of 2026-12-12 (BEFORE_OFFICE_BUILD_ENV) is built for what office files to PDF change, and as
// it was before the ship of 2026-12-18 (BEFORE_SIGNATURE_BUILD_ENV) for what the email signature tool changes.
// Builds go to temp directories, so site/dist is left alone.
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AI, PDF } from '../../src/config';
import { aiSiteTokens } from '../../scripts/ai-site-tokens';
import { FEATURES, FOOTER_ASSET, LOCAL_PDF_BUNDLE, buildSite, type Feature, type RenderedSite } from '../../scripts/build-site';
import {
  BEFORE_OFFICE_BUILD_ENV,
  BEFORE_SIGNATURE_BUILD_ENV,
  DEPLOY_1_BUILD_ENV,
  DEPLOY_2_BUILD_ENV,
  DEPLOY_2_SITE_FEATURES,
  DEPLOY_3_SITE_FEATURES,
  OFFICE_FILES,
  OFFICE_PAGES,
  OFFICE_SITE_FEATURES,
  PRODUCTION_BUILD_ENV,
  PRODUCTION_SWITCHES,
  SIGNATURE_FILES,
  SIGNATURE_FLAG_FILES,
  SIGNATURE_PAGES,
  SIGNATURE_SITE_FEATURES,
  STAGING_ONLY_PAGES,
  STAGING_ONLY_SITE_FEATURES,
  stagingAsProduction,
} from './helpers/production-switches';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const NOW = new Date('2026-11-27T12:00:00Z');
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8');
const temp = mkdtempSync(join(tmpdir(), 'ltc-production-'));
afterAll(() => rmSync(temp, { recursive: true, force: true }));

/** The pages the owner approved for production that are free tools (indexed, in sitemap.xml). */
const FREE_PAGES = [
  'tools.html',
  'tools/x-card-validator.html',
  'tools/linkedin-post-preview.html',
  'tools/slack-link-preview.html',
  'tools/discord-embed-preview.html',
  'tools/whatsapp-link-preview.html',
  'tools/merge-pdf.html',
  'tools/image-to-pdf.html',
] as const;

/**
 * The docs pages production published with a notice from 2026-11-27 until deploy 2 (apidocs), with the site feature
 * of the API each documents. Deploy 2 turns those APIs on: the pages lose the notice (DEPLOY_2_PAGES).
 */
const API_DOCS: Readonly<Record<string, Feature>> = {
  'docs/bulk.html': 'batch',
  'docs/pdf-tools.html': 'toolkit',
  'docs/email-images.html': 'email',
};

/**
 * The pages deploy 1 of the rollout publishes (2026-11-30), with their site feature: indexed, in sitemap.xml and
 * without a notice. /docs/link-cards was an apidocs page with a notice before.
 */
const DEPLOY_1_PAGES: Readonly<Record<string, Feature>> = {
  'tools/chart-maker.html': 'charts',
  'tools/pie-chart-maker.html': 'charts',
  'tools/bar-graph-maker.html': 'charts',
  'tools/line-graph-maker.html': 'charts',
  'docs/charts.html': 'charts',
  'docs/link-cards.html': 'linkcards',
  'docs/integrations.html': 'integrations',
};
/** The site features deploy 1 added to deploy:production. */
const DEPLOY_1_FEATURES = ['linkcards', 'charts', 'integrations'] as const;
/**
 * The pages deploy 2 of the rollout publishes (2026-11-30), with their site feature: indexed, in sitemap.xml and
 * without a notice. The three API_DOCS pages were apidocs pages with a notice before.
 */
const DEPLOY_2_PAGES: Readonly<Record<string, Feature>> = {
  'docs/pdf.html': 'pdf',
  'tools/html-to-pdf.html': 'pdf',
  'tools/invoice-generator.html': 'pdf',
  'tools/certificate-generator.html': 'pdf',
  'guides/html-to-pdf-n8n.html': 'pdf',
  'guides/html-to-pdf-zapier-webhooks.html': 'pdf',
  'guides/invoice-pdf-from-stripe-webhook.html': 'pdf',
  ...API_DOCS,
  'guides/personalized-email-images.html': 'email',
};
/**
 * The pages deploy 3 of the rollout publishes (deployed 2026-12-01), with their site feature: indexed (SITE_AI_INDEX=on),
 * in sitemap.xml, the three tool pages and /docs/ai-images. None was in production before.
 */
const DEPLOY_3_PAGES: Readonly<Record<string, Feature>> = {
  'tools/og-image-generator.html': 'ai',
  'tools/bulk-blog-covers.html': 'ai',
  'tools/ai-qr-code-art.html': 'ai',
  'docs/ai-images.html': 'ai',
};
/**
 * Round 1 of 2026-12-10 (game images, branch game-thumbs; owner-approved scope, not deployed, its sentences not approved
 * yet): two more pages of the feature "ai", built, indexed and in sitemap.xml exactly as deploy 3's tool pages, and
 * their one script. Production's build has them from the moment this branch is deployed.
 */
const GAME_PAGES: Readonly<Record<string, Feature>> = {
  'tools/roblox-thumbnail-maker.html': 'ai',
  'tools/fortnite-thumbnail-maker.html': 'ai',
};
const GAME_FILES = ['assets/js/ai-game.js'];
/**
 * Round 2 of 2026-12-10 (the Roblox clothing maker, branch roblox-clothing; owner-approved scope, not deployed, its
 * sentences approved by the owner on 2026-12-10, and those of its fixes on 2026-12-12): the maker and its free page of
 * blank templates, both of "ai", built, indexed and in
 * sitemap.xml as the game pages, with the maker's script and the two template PNGs.
 */
const CLOTHING_PAGES: Readonly<Record<string, Feature>> = {
  'tools/roblox-clothing-maker.html': 'ai',
  'tools/roblox-shirt-template.html': 'ai',
};
const CLOTHING_FILES = ['assets/js/ai-clothing.js', 'assets/img/roblox/shirt-template.png', 'assets/img/roblox/pants-template.png'];
/** The pages of "ai" in production's build now: deploy 3's, round 1's and round 2's. */
const AI_PAGES_NOW: Readonly<Record<string, Feature>> = { ...DEPLOY_3_PAGES, ...GAME_PAGES, ...CLOTHING_PAGES };
const APPROVED = [...FREE_PAGES, ...Object.keys(DEPLOY_1_PAGES), ...Object.keys(DEPLOY_2_PAGES), ...Object.keys(AI_PAGES_NOW), ...OFFICE_PAGES, ...SIGNATURE_PAGES].sort();
/** Files deploy 2 adds besides its pages: the free PDF tools' script and the dashboard's Bulk documents tab. */
const DEPLOY_2_FILES = ['assets/js/pdf-tools.js', 'assets/css/dashboard-bulk.css', 'assets/js/dashboard/bulk.js', 'assets/js/dashboard/bulk-helpers.js', 'assets/js/dashboard/csv.js'];
/** Files deploy 3 adds besides its pages: the AI tools' scripts and stylesheet, the dashboard's AI images tab, and the example images. */
const DEPLOY_3_FILES = [
  'assets/css/ai-tools.css',
  'assets/css/dashboard-ai.css',
  'assets/js/ai-bulk.js',
  'assets/js/ai-cover.js',
  'assets/js/ai-qr.js',
  'assets/js/ai-tools.js',
  'assets/js/dashboard/ai.js',
  'assets/img/ai/cover-circuits.jpg',
  'assets/img/ai/cover-prisms.jpg',
  'assets/img/ai/cover-tiles.jpg',
  'assets/img/ai/cover-watercolor.jpg',
  'assets/img/ai/header-coastal.jpg',
  'assets/img/ai/header-garlic.jpg',
  'assets/img/ai/header-snow.jpg',
  'assets/img/ai/qr-docs.jpg',
  'assets/img/ai/qr-pricing.jpg',
  'assets/img/ai/qr-tools.jpg',
];
/** The old pages (every build has them) that the feature "ai" changes outside the footer. */
const DEPLOY_3_CHANGED_OLD_PAGES = [
  'compare/bannerbear.html',
  'dashboard.html',
  'docs.html',
  'docs/api.html',
  'docs/frameworks.html',
  'docs/html-css-templates.html',
  'docs/limits.html',
  'docs/quickstart.html',
  'docs/signed-urls.html',
  'index.html',
  'pricing.html',
  'privacy.html',
  'terms.html',
  'tools/og-checker.html',
  // The share card builder (the home page's playground and its sections until 2026-11-30): its "What is it, and what
  // is it not?" answer has an ai block, as the home page had before.
  'tools/share-card-builder.html',
];
/**
 * The pages of production as deploy 2 left it that deploy 3 changes: those above, every docs page (its navigation
 * lists /docs/ai-images) and the five one-app preview checkers ("Generate a cover"). /tools lists free tools: without
 * free previews (SITE_AI_FREE_PREVIEWS=off) the AI image tools are not among them, but since round 2 of 2026-12-10 the
 * free page of blank Roblox clothing templates (feature "ai") is.
 */
const DEPLOY_3_CHANGED_PRODUCTION_PAGES = [
  'compare/bannerbear.html',
  'dashboard.html',
  'docs.html',
  'docs/api.html',
  'docs/bulk.html',
  'docs/charts.html',
  'docs/email-images.html',
  'docs/frameworks.html',
  'docs/html-css-templates.html',
  'docs/integrations.html',
  'docs/limits.html',
  'docs/link-cards.html',
  'docs/pdf-tools.html',
  'docs/pdf.html',
  'docs/quickstart.html',
  'docs/signed-urls.html',
  'index.html',
  'pricing.html',
  'privacy.html',
  'terms.html',
  'tools/discord-embed-preview.html',
  'tools/linkedin-post-preview.html',
  'tools/og-checker.html',
  'tools/share-card-builder.html',
  'tools/slack-link-preview.html',
  'tools/whatsapp-link-preview.html',
  'tools/x-card-validator.html',
  'tools.html',
].sort();

/**
 * The old pages (every build has them) that office files to PDF change (the ship of 2026-12-12): the home page's tile, the
 * Terms paragraph, the privacy rows, and the counting rule of site/partials/counting-rules.html (/pricing, /docs/api and
 * /docs/limits).
 */
const OFFICE_CHANGED_OLD_PAGES = ['docs/api.html', 'docs/limits.html', 'index.html', 'pricing.html', 'privacy.html', 'terms.html'];

/**
 * The old pages (every build has them) that the email signature tool changes (the ship of 2026-12-18): the home page's
 * tile only. Its Terms and Privacy drafts (W-X1, W-X2) are not approved and not on the site (GO-LIVE.md section 22).
 */
const SIGNATURE_CHANGED_OLD_PAGES = ['index.html'];
/** The files of the ship of 2026-12-18 besides its page: the tool's fifteen files and its 504 flags. */
const SIGNATURE_ALL_FILES = [...SIGNATURE_FILES, ...SIGNATURE_FLAG_FILES];

/** Files the free pages need, and the chart maker's two of deploy 1: the non-page files production adds before deploy 2. */
const FREE_PAGE_FILES = [
  'assets/css/og-platform.css',
  'assets/js/og-platform.js',
  'assets/js/local-files.js',
  'assets/js/merge-pdf.js',
  'assets/js/image-to-pdf.js',
  LOCAL_PDF_BUNDLE,
  'assets/js/chart-maker.js',
  'assets/css/chart-maker.css',
];

/** Each API's site feature and its Worker switch in wrangler.toml. */
const API_SWITCHES: Readonly<Record<string, string>> = {
  pdf: 'PDF_ENABLED',
  batch: 'BATCH_ENABLED',
  toolkit: 'PDF_TOOLKIT_ENABLED',
  linkcards: 'LINK_CARDS_ENABLED',
  email: 'EMAIL_FIELDS_ENABLED',
  charts: 'CHARTS_ENABLED',
  ai: 'AI_ENABLED',
  office: 'OFFICE_ENABLED',
  // The email signature tool runs in the browser; its icon route (round 2, 2026-12-16) is the Worker part.
  signature: 'SIGNATURE_ICONS_ENABLED',
};

/**
 * What staging's pages say about the free AI preview (SITE_AI_FREE_PREVIEWS=on), each where it says it. Production
 * goes out without the Turnstile keys, so it makes no free preview: none of it may be in its pages, in the visible text
 * or in a meta description.
 */
const FREE_PREVIEW_CLAIMS: Readonly<Record<string, readonly string[]>> = {
  'tools/og-image-generator.html': ['Free preview without an account.', 'Free preview, then credits', 'The preview is free and needs no account.', 'Free preview:', 'What is the free preview?', 'Make a free preview', 'Previews are free.'],
  'tools/ai-qr-code-art.html': ['Free preview without an account.', 'Free preview, then credits', 'Free preview:', 'What is the free preview?', 'Make a free preview', 'Previews are free.'],
  'tools/bulk-blog-covers.html': ['Free preview, then credits', 'Is there a free preview?', 'a free preview, after a quick check', 'Previews are free.'],
  'tools/og-checker.html': ['The preview is free.'],
  'tools/x-card-validator.html': ['The preview is free.'],
  'tools/linkedin-post-preview.html': ['The preview is free.'],
  'tools/slack-link-preview.html': ['The preview is free.'],
  'tools/discord-embed-preview.html': ['The preview is free.'],
  'tools/whatsapp-link-preview.html': ['The preview is free.'],
  'tools.html': ['Free previews; full-size images use credits.'],
  'docs/ai-images.html': ['the free pages, with a preview that needs no account', 'the free preview,', 'The free preview', 'Previews are free.', 'free previews of the day'],
  'docs/api.html': ['failed on a free AI image page'],
};
/**
 * The privacy policy's sentences about free AI previews: they say what is kept when someone makes one, and are true
 * without one too. Legal wording changes only through the drafts of GO-LIVE.md (draft 12, approved on 2026-11-30, reworded the third one;
 * draft 16, approved on 2026-12-01, added the last one, a refused free preview keeps no account ID); they are
 * pinned here word for word, so that no other free-preview sentence reaches production unseen.
 */
const PRIVACY_FREE_PREVIEW_SENTENCES = [
  'Free AI previews and reports : a count of free previews per IP address (IPv6: per /64 network) and per page or QR link, and a count of abuse reports per IP address or network, for the current day (UTC) Created when you make a free preview or send a report on an AI tool page.',
  'Counts of free AI previews and of abuse reports per IP address or network: until the end of the next day (UTC); the daily clean-up then deletes them.',
  'The AI image pages set no cookie either. Before each free preview they show the Turnstile check described below; while that check is not set up on the website, they make no free previews.',
  'Refused QR links and abuse reports : a QR link the service refused and why, with your account ID if it came from a full-size QR code request, signed in or with an API key (removed when your account is deleted; a refused free preview keeps no account ID), and what a report says, with the email address if you give one Created when a link is refused, or when you send a report from an AI tool page or by email.',
];
/** The words of a free AI preview, of a free AI page or of an AI image without an account. */
const FREE_PREVIEW_WORDS = /free (AI )?previews?|previews? (is|are) free|free AI image page|free page|needs? no account|without an account|no account\./i;

/**
 * Words that say the AI image tools are there. They were off in production until deploy 3 (AI_ENABLED "false", site
 * feature "ai" left out), which turns them on: production as deploy 2 left it is checked with them, and with deploy 3
 * no production tool is off any more. Cards from links, chart images and the integrations page are on since deploy 1;
 * PDF documents, bulk documents, the PDF toolkit and email images since deploy 2 (OFF_BEFORE_DEPLOY_2).
 */
const OFF_BEFORE_DEPLOY_3 = [
  // AI image tools were off in production before deploy 3 (AI_ENABLED "false", site feature "ai" left out).
  '/v1/ai/',
  '/api/ai/',
  '/api/tools/ai/',
  'AI image',
  'AI QR',
  'QR code art',
  'OG image generator',
  'Bulk blog covers',
  'bulk blog covers',
  'blog cover',
  'brand preset',
  'FLUX',
  'Black Forest Labs',
  'Workers AI',
  'Web Risk',
  'background picture',
];
/** The words of the tools deploy 2 turns on, which production as deploy 1 left it may not use outside API_DOCS. */
const OFF_BEFORE_DEPLOY_2 = [
  '/v1/pdf',
  '/v1/batches',
  '/v1/certificates',
  'PDF toolkit',
  'Bulk documents',
  'bulk documents',
  'verification page',
  'open field',
  'Open field',
  'email image',
  'Email image',
  'Browser Run',
  'HTML to PDF',
  'Invoice generator',
  'Certificate generator',
  'PDF documents',
  'PDF starter',
  PDF.freeMark,
  'Automate this with the API',
];

/**
 * Sentences of deploy 1's pages that name a switched-off tool only to say what a published one does not accept,
 * allowed as they are (each must be there, word for word).
 */
const ALLOWED_MENTIONS: Readonly<Record<string, readonly string[]>> = {
  'docs/link-cards.html': ['open (the open fields of email images) is not accepted on link URLs: sign every parameter.'],
};

const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string> };

/** The variables a deploy script sets in front of `npm run build:site`, e.g. { SITE_FEATURES: 'previews', SITE_PDF: 'off' }. */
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

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? walk(join(dir, entry.name)).map((file) => `${entry.name}/${file}`) : [entry.name]));
}

const ENTITIES: Record<string, string> = { ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', ndash: '–', mdash: '—', middot: '·', times: '×', hellip: '…', nbsp: ' ', copy: '©' };
const unescapeHtml = (html: string): string =>
  html
    .replace(/&(ldquo|rdquo|lsquo|rsquo|ndash|mdash|middot|times|hellip|nbsp|copy);/g, (_match, name: string) => ENTITIES[name] ?? '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const text = (html: string): string => unescapeHtml(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');

const footerOf = (html: string): string => html.slice(html.indexOf('<footer'), html.indexOf('</footer>') + '</footer>'.length);
const withoutFooter = (html: string): string => html.replace(footerOf(html), '');
const docsNavOf = (html: string): string => {
  const start = html.indexOf('<nav class="docs-nav"');
  return start < 0 ? '' : html.slice(start, html.indexOf('</nav>', start));
};

interface Built {
  site: RenderedSite;
  dir: string;
  files: string[];
  /** Output path -> HTML of every page, read back from the output directory. */
  html: Map<string, string>;
}

function build(name: string, env: Record<string, string>): Built {
  const dir = join(temp, name);
  const site = buildSite({ outDir: dir, env, now: NOW });
  const files = walk(dir).sort();
  return { site, dir, files, html: new Map(site.pages.map((page) => [page.outPath, readFileSync(join(dir, page.outPath), 'utf8')])) };
}

let production: Built;
let old: Built;
let oldDeploy1: Built;
let oldDeploys: Built;
let oldDeploys3: Built;
let oldShip1212: Built;
let oldShip1218: Built;
let beforeDeploy1: Built;
let beforeDeploy2: Built;
let beforeDeploy3: Built;
let beforeShip1212: Built;
let beforeShip1218: Built;
let oldPaddle: Built;
let staging: Built;
let stagingWithoutFreePreviews: Built;
let stagingShared: Built;
beforeAll(() => {
  production = build('production', buildEnv('deploy:production'));
  // The old production site as it sells through Whop: every feature off but "whop". The byte comparisons use it.
  old = build('old-production', { SITE_FEATURES: 'whop', SITE_PDF: 'off' });
  // The same with the features of deploy 1, and with those of deploys 1 and 2: what the free pages are compared with.
  oldDeploy1 = build('old-production-deploy-1', { SITE_FEATURES: ['whop', ...DEPLOY_1_FEATURES].join(','), SITE_PDF: 'off' });
  oldDeploys = build('old-production-deploys-1-2', { SITE_FEATURES: ['whop', ...DEPLOY_1_FEATURES, ...DEPLOY_2_SITE_FEATURES].join(','), SITE_PDF: 'on' });
  // ... and with those of deploys 1, 2 and 3 (the AI pages indexed, as production builds them).
  oldDeploys3 = build('old-production-deploys-1-3', { SITE_FEATURES: ['whop', ...DEPLOY_1_FEATURES, ...DEPLOY_2_SITE_FEATURES, ...DEPLOY_3_SITE_FEATURES].join(','), SITE_PDF: 'on', SITE_AI_INDEX: 'on', SITE_AI_FREE_PREVIEWS: 'off' });
  // ... and with office files to PDF too (the ship of 2026-12-12).
  oldShip1212 = build('old-production-ship-1212', {
    SITE_FEATURES: ['whop', ...DEPLOY_1_FEATURES, ...DEPLOY_2_SITE_FEATURES, ...DEPLOY_3_SITE_FEATURES, ...OFFICE_SITE_FEATURES].join(','),
    SITE_PDF: 'on',
    SITE_AI_INDEX: 'on',
    SITE_AI_FREE_PREVIEWS: 'off',
  });
  // ... and with the email signature tool too (the ship of 2026-12-18).
  oldShip1218 = build('old-production-ship-1218', {
    SITE_FEATURES: ['whop', ...DEPLOY_1_FEATURES, ...DEPLOY_2_SITE_FEATURES, ...DEPLOY_3_SITE_FEATURES, ...OFFICE_SITE_FEATURES, ...SIGNATURE_SITE_FEATURES].join(','),
    SITE_PDF: 'on',
    SITE_AI_INDEX: 'on',
    SITE_AI_FREE_PREVIEWS: 'off',
  });
  // Production as it was deployed before deploy 1 (the production Worker of 2026-11-30, README.md "Status, stated plainly").
  beforeDeploy1 = build('production-before-deploy-1', { SITE_FEATURES: 'previews,localpdf,apidocs,whop', SITE_PDF: 'off' });
  // Production as deploy 1 left it (Worker a94fefcc, 2026-11-30): what deploy 2 changes.
  beforeDeploy2 = build('production-before-deploy-2', { ...DEPLOY_1_BUILD_ENV });
  // Production as deploy 2 left it (Worker 269d8f7f, 2026-11-30): what deploy 3 changes, and the way back from it.
  beforeDeploy3 = build('production-before-deploy-3', { ...DEPLOY_2_BUILD_ENV });
  // Production before the ship of 2026-12-12 (deploy 3's build, rounds 1 and 2 of 2026-12-10 included): what office
  // files to PDF change, and the build of its way back (OFFICE_ENABLED "false" and office out of deploy:production).
  beforeShip1212 = build('production-before-ship-1212', { ...BEFORE_OFFICE_BUILD_ENV });
  // Production before the ship of 2026-12-18 (the ship of 2026-12-12's build): what the email signature tool changes,
  // and the build of its way back (signature out of deploy:production; SIGNATURE_ICONS_ENABLED stays "true").
  beforeShip1218 = build('production-before-ship-1218', { ...BEFORE_SIGNATURE_BUILD_ENV });
  // The old production site as it was live before go-live, every feature off. The switched-off-tool phrases are
  // looked for against it, so that the Whop text (in `old` too) earns no exemption: it is checked like new text.
  oldPaddle = build('old-production-paddle', { SITE_FEATURES: '', SITE_PDF: 'off' });
  staging = build('staging', buildEnv('deploy:staging'));
  // Staging without the features only staging publishes (STAGING_ONLY_SITE_FEATURES: none since the ship of 2026-12-18).
  stagingShared = build('staging-as-production', stagingAsProduction(buildEnv('deploy:staging')));
  // ... and as it would print without free AI previews: production's wording, page for page.
  stagingWithoutFreePreviews = build('staging-without-free-previews', stagingAsProduction({ ...buildEnv('deploy:staging'), SITE_AI_FREE_PREVIEWS: 'off' }));
});

const pagesOf = (built: Built): string[] => built.site.pages.map((page) => page.outPath).sort();
const html = (built: Built, outPath: string): string => {
  const found = built.html.get(outPath);
  if (found === undefined) throw new Error(`no page ${outPath}`);
  return found;
};

describe('the production build', () => {
  it('is built with previews, localpdf, apidocs and whop, plus deploy 1\'s linkcards, charts and integrations, deploy 2\'s pdf, batch, toolkit and email, deploy 3\'s ai with SITE_AI_INDEX=on, the ship of 2026-12-12\'s office and the ship of 2026-12-18\'s signature: every feature', () => {
    expect(buildEnv('deploy:production')).toEqual(PRODUCTION_BUILD_ENV);
    expect(PRODUCTION_BUILD_ENV).toEqual({ SITE_FEATURES: 'previews,localpdf,apidocs,whop,linkcards,charts,integrations,pdf,batch,toolkit,email,ai,office,signature', SITE_PDF: 'on', SITE_AI_INDEX: 'on', SITE_WEB_RISK: 'off', SITE_AI_FREE_PREVIEWS: 'off' });
    expect(BEFORE_SIGNATURE_BUILD_ENV).toEqual({ SITE_FEATURES: 'previews,localpdf,apidocs,whop,linkcards,charts,integrations,pdf,batch,toolkit,email,ai,office', SITE_PDF: 'on', SITE_AI_INDEX: 'on', SITE_WEB_RISK: 'off', SITE_AI_FREE_PREVIEWS: 'off' });
    expect(BEFORE_OFFICE_BUILD_ENV).toEqual({ SITE_FEATURES: 'previews,localpdf,apidocs,whop,linkcards,charts,integrations,pdf,batch,toolkit,email,ai', SITE_PDF: 'on', SITE_AI_INDEX: 'on', SITE_WEB_RISK: 'off', SITE_AI_FREE_PREVIEWS: 'off' });
    expect(DEPLOY_2_BUILD_ENV).toEqual({ SITE_FEATURES: 'previews,localpdf,apidocs,whop,linkcards,charts,integrations,pdf,batch,toolkit,email', SITE_PDF: 'on' });
    expect(DEPLOY_1_BUILD_ENV).toEqual({ SITE_FEATURES: 'previews,localpdf,apidocs,whop,linkcards,charts,integrations', SITE_PDF: 'off' });
    const on = FEATURES.filter((feature) => production.site.features[feature]);
    expect(on).toEqual(['pdf', 'batch', 'toolkit', 'linkcards', 'email', 'previews', 'integrations', 'localpdf', 'apidocs', 'charts', 'ai', 'whop', 'office', 'signature']);
    // Deploy 3 adds the AI images, and lets search engines index their pages ("AI pages may be indexed"); Web Risk stays
    // off, and so do free AI previews (no Turnstile keys yet). Office files to PDF (round 3, 2026-12-10) was staging's
    // only until the ship of 2026-12-12 put it in production (GO-LIVE.md section 21). The free email signature tool
    // (site feature "signature", 2026-12-16) was staging's only until the ship of 2026-12-18 put it in production
    // (GO-LIVE.md section 22): every earlier production build lacks it.
    expect(STAGING_ONLY_SITE_FEATURES).toEqual([]);
    expect(FEATURES.filter((feature) => !production.site.features[feature])).toEqual([]);
    expect(FEATURES.filter((feature) => !beforeShip1218.site.features[feature])).toEqual(['signature']);
    expect(FEATURES.filter((feature) => !beforeShip1212.site.features[feature])).toEqual(['office', 'signature']);
    expect(production.site.settings).toEqual({ 'ai-index': true, webrisk: false, 'ai-free-previews': false });
    expect(staging.site.settings['ai-free-previews']).toBe(true);
    expect(FEATURES.filter((feature) => !beforeDeploy3.site.features[feature])).toEqual(['ai', 'office', 'signature']);
    expect(FEATURES.filter((feature) => !beforeDeploy2.site.features[feature])).toEqual(['pdf', 'batch', 'toolkit', 'email', 'ai', 'office', 'signature']);
    // The old site it is compared with below sells through Whop as well; the one before go-live has no feature.
    expect(FEATURES.filter((feature) => old.site.features[feature])).toEqual(['whop']);
    expect(FEATURES.filter((feature) => oldPaddle.site.features[feature])).toEqual([]);
    expect(pagesOf(oldPaddle)).toEqual(pagesOf(old));
    // Staging keeps every feature.
    expect(FEATURES.filter((feature) => !staging.site.features[feature])).toEqual([]);
  });

  it('switches off in production every API whose site feature it leaves out, and on every API whose site feature it publishes', () => {
    const toml = read('wrangler.toml');
    const vars = toml.slice(toml.search(/^\[env\.production\.vars\]/m));
    const section = vars.slice(0, vars.slice(1).search(/^\[/m) + 1 || undefined);
    for (const [feature, name] of Object.entries(API_SWITCHES)) {
      const value = new RegExp(`^${name} = "([^"]*)"$`, 'm').exec(section)?.[1];
      expect(value, name).toBeDefined();
      expect(value, name).toBe(PRODUCTION_SWITCHES[name as keyof typeof PRODUCTION_SWITCHES]);
      if (!production.site.features[feature as Feature]) expect(value, `${name} is on in production but the site leaves "${feature}" out`).toBe('false');
      else expect(value, `the site publishes "${feature}" but ${name} is off in production`).toBe('true');
    }
  });

  it('publishes the old production pages plus exactly the approved pages', () => {
    const added = pagesOf(production).filter((page) => !pagesOf(old).includes(page));
    expect(added).toEqual(APPROVED);
    expect(pagesOf(old).filter((page) => !pagesOf(production).includes(page))).toEqual([]);
    expect(pagesOf(production)).toHaveLength(pagesOf(old).length + 30 + Object.keys(GAME_PAGES).length + Object.keys(CLOTHING_PAGES).length + OFFICE_PAGES.length + SIGNATURE_PAGES.length);
    // Deploy 3 adds exactly four pages to production as deploy 2 left it, and round 1 of 2026-12-10 the two game pages;
    // the ship of 2026-12-12 the three office pages; the ship of 2026-12-18 the email signature page.
    expect(pagesOf(production).filter((page) => !pagesOf(beforeDeploy3).includes(page))).toEqual([...Object.keys(AI_PAGES_NOW), ...OFFICE_PAGES, ...SIGNATURE_PAGES].sort());
    expect(pagesOf(production).filter((page) => !pagesOf(beforeShip1212).includes(page))).toEqual([...OFFICE_PAGES, ...SIGNATURE_PAGES].sort());
    expect(pagesOf(beforeShip1212).filter((page) => !pagesOf(production).includes(page))).toEqual([]);
    expect(pagesOf(production).filter((page) => !pagesOf(beforeShip1218).includes(page))).toEqual([...SIGNATURE_PAGES]);
    expect(pagesOf(beforeShip1218).filter((page) => !pagesOf(production).includes(page))).toEqual([]);
    expect(pagesOf(beforeDeploy3).filter((page) => !pagesOf(production).includes(page))).toEqual([]);
    // Deploy 2 added exactly eight pages to production as deploy 1 left it (its three docs pages were there, with their notice).
    expect(pagesOf(beforeDeploy3).filter((page) => !pagesOf(beforeDeploy2).includes(page))).toEqual(Object.keys(DEPLOY_2_PAGES).filter((page) => !(page in API_DOCS)).sort());
    expect(pagesOf(beforeDeploy2).filter((page) => !pagesOf(beforeDeploy3).includes(page))).toEqual([]);
    // The connectors page is published since deploy 1 (site feature "integrations"), as on staging.
    expect(pagesOf(production)).toContain('docs/integrations.html');
    expect(pagesOf(staging)).toContain('docs/integrations.html');
    // Deploy 1 added exactly six pages to production as it was deployed before (/docs/link-cards was there, with its notice).
    expect(pagesOf(beforeDeploy2).filter((page) => !pagesOf(beforeDeploy1).includes(page))).toEqual(Object.keys(DEPLOY_1_PAGES).filter((page) => page !== 'docs/link-cards.html').sort());
    expect(pagesOf(beforeDeploy1).filter((page) => !pagesOf(production).includes(page))).toEqual([]);
    // The same holds for every published file: the approved pages, the scripts the free tools load, and the files of deploys 2 and 3.
    const addedFiles = production.files.filter((file) => !old.files.includes(file));
    expect(addedFiles.sort()).toEqual([...APPROVED, ...FREE_PAGE_FILES, ...DEPLOY_2_FILES, ...DEPLOY_3_FILES, ...GAME_FILES, ...CLOTHING_FILES, ...OFFICE_FILES, ...SIGNATURE_ALL_FILES].sort());
    expect(old.files.filter((file) => !production.files.includes(file))).toEqual([]);
    expect(production.files.filter((file) => !beforeDeploy3.files.includes(file)).sort()).toEqual(
      [...Object.keys(AI_PAGES_NOW), ...DEPLOY_3_FILES, ...GAME_FILES, ...CLOTHING_FILES, ...OFFICE_PAGES, ...OFFICE_FILES, ...SIGNATURE_PAGES, ...SIGNATURE_ALL_FILES].sort(),
    );
    expect(production.files.filter((file) => !beforeShip1212.files.includes(file)).sort()).toEqual([...OFFICE_PAGES, ...OFFICE_FILES, ...SIGNATURE_PAGES, ...SIGNATURE_ALL_FILES].sort());
    expect(beforeShip1212.files.filter((file) => !production.files.includes(file))).toEqual([]);
    // The ship of 2026-12-18 adds the email signature page, its fifteen files and its 504 flags, and nothing else.
    expect(production.files.filter((file) => !beforeShip1218.files.includes(file)).sort()).toEqual([...SIGNATURE_PAGES, ...SIGNATURE_ALL_FILES].sort());
    expect(beforeShip1218.files.filter((file) => !production.files.includes(file))).toEqual([]);
    expect(beforeDeploy3.files.filter((file) => !production.files.includes(file))).toEqual([]);
    expect(beforeDeploy3.files.filter((file) => !beforeDeploy2.files.includes(file)).sort()).toEqual(
      [...Object.keys(DEPLOY_2_PAGES).filter((page) => !(page in API_DOCS)), ...DEPLOY_2_FILES].sort(),
    );
    expect(beforeDeploy2.files.filter((file) => !beforeDeploy3.files.includes(file))).toEqual([]);
  });

  it('changes no old page beyond the features of deploys 1, 2 and 3 and the ships of 2026-12-12 and 2026-12-18, except the footer\'s tool links, the pricing page\'s free-tool lines and the home page\'s tool grid', () => {
    const freeToolLines = [
      '<p class="section-foot">The same goes for the one-app link preview checkers among the <a href="/tools">free tools</a>.</p>\n',
      '<p class="section-foot">The free <a href="/tools/merge-pdf">Merge PDF</a> and <a href="/tools/image-to-pdf">Image to PDF</a> tools run in your browser: no account, the files are not uploaded, and nothing is counted.</p>\n',
    ];
    const footerLinks = ['<li><a href="/tools/merge-pdf">Merge PDF</a></li>\n', '<li><a href="/tools/image-to-pdf">Image to PDF</a></li>\n', '<li><a href="/tools">All free tools</a></li>\n'];
    const changed: string[] = [];
    for (const outPath of pagesOf(old)) {
      let page = withoutFooter(html(production, outPath));
      if (outPath === 'pricing.html') {
        for (const line of freeToolLines) {
          expect(page, line).toContain(line);
          page = page.replace(line, '');
        }
      }
      // Compared with the old site plus the features of deploys 1, 2 and 3 and of the ships of 2026-12-12 and 2026-12-18:
      // what those add to old pages is pinned in the next tests.
      let before = withoutFooter(html(oldShip1218, outPath));
      if (outPath === 'index.html') {
        // The home page lists the tools of its build: its description, the chips' counts and the tiles follow the
        // features (tests/node/home-tools.test.ts says which tiles). Everything else on it is the same, byte for byte.
        // The tiles of the groups; the "Featured" column repeats one of them (tests/node/home-tools.test.ts).
        const toolIds = (text: string): string[] =>
          [...text.replace(/<section class="tool-col" data-col="featured"[\s\S]*?<\/section>/, '').matchAll(/ data-tool="([a-z-]+)"/g)].map((match) => match[1]!);
        expect(toolIds(withoutFooter(html(old, outPath)))).toEqual(['og-checker', 'card-builder', 'api', 'signed-urls']);
        expect(toolIds(withoutFooter(html(oldDeploy1, outPath)))).toEqual(['og-checker', 'card-builder', 'link-cards', 'chart-images', 'api', 'signed-urls', 'workflows']);
        expect(toolIds(withoutFooter(html(oldDeploys, outPath)))).toEqual([
          'og-checker',
          'card-builder',
          'link-cards',
          'email-images',
          'chart-images',
          'pdf-toolkit',
          'html-to-pdf',
          'invoice-generator',
          'certificate-generator',
          'bulk-documents',
          'api',
          'signed-urls',
          'workflows',
        ]);
        // Deploy 3 adds the three AI image tools, in their own AI images column.
        expect(toolIds(before)).toEqual([
          'og-checker',
          'card-builder',
          'link-cards',
          'email-images',
          'chart-images',
          // Round 2 of 2026-12-10: the free page of blank Roblox clothing templates, at the end of Images & previews; since
          // the owner's choice of 2026-12-12 ("let both tabs point to same page that have shirts and pants") a second tile
          // of it, the Roblox pants template (#pants).
          'roblox-shirt-template',
          'roblox-pants-template',
          // The ship of 2026-12-12: office files to PDF, in PDF & documents; a tile per file type since the owner's report
          // of 2026-12-12 (one "Office to PDF" tile before).
          'word-to-pdf',
          'excel-to-pdf',
          'powerpoint-to-pdf',
          'pdf-toolkit',
          'html-to-pdf',
          'invoice-generator',
          'certificate-generator',
          'bulk-documents',
          // The ship of 2026-12-18: the free email signature tool, last in PDF & documents.
          'email-signature',
          'og-image-generator',
          'bulk-blog-covers',
          'ai-qr-code-art',
          // Round 1 of 2026-12-10: the game pages, in the same AI images column; round 2 the Roblox clothing maker.
          'roblox-thumbnail-maker',
          'fortnite-thumbnail-maker',
          'roblox-clothing-maker',
          'api',
          'signed-urls',
          'workflows',
        ]);
        expect(toolIds(page).filter((id) => !toolIds(before).includes(id))).toEqual([
          'x-card-validator',
          'linkedin-post-preview',
          'slack-link-preview',
          'discord-embed-preview',
          'whatsapp-link-preview',
          'merge-pdf',
          'image-to-pdf',
        ]);
        const withoutTools = (text: string): string =>
          text
            .replace(/<meta (?:name="description"|property="og:description") content="[^"]*">/g, '')
            .replace(/<div class="tool-chips"[\s\S]*?<\/div>/, '')
            .replace(/<div class="tool-grid[\s\S]*?<\/div>\n<script type="application\/ld\+json">[^<]*<\/script>\n(?=<p class="visually-hidden" id="tool-status")/, '');
        expect(withoutTools(page)).not.toContain('tool-tile');
        page = withoutTools(page);
        before = withoutTools(before);
      }
      if (page !== before) changed.push(outPath);
      let footer = footerOf(html(production, outPath));
      for (const line of footerLinks) {
        expect(footer, `${outPath}: ${line}`).toContain(line);
        footer = footer.replace(line, '');
      }
      expect(footer, outPath).toBe(footerOf(html(oldShip1218, outPath)));
      // The email signature tool (the ship of 2026-12-18) adds nothing to the footer, nor do office files to PDF (the
      // ship of 2026-12-12) and deploy 3.
      expect(footerOf(html(oldShip1218, outPath)), outPath).toBe(footerOf(html(oldShip1212, outPath)));
      expect(footerOf(html(oldShip1212, outPath)), outPath).toBe(footerOf(html(oldDeploys3, outPath)));
      expect(footerOf(html(oldDeploys3, outPath)), outPath).toBe(footerOf(html(oldDeploys, outPath)));
      // Deploy 1 adds nothing to the footer; deploy 2 (pdf) names the Open Graph checker and links the three free PDF tools.
      expect(footerOf(html(oldDeploy1, outPath)), outPath).toBe(footerOf(html(old, outPath)));
      expect(footerOf(html(oldDeploys, outPath)), outPath).toBe(
        footerOf(html(old, outPath)).replace(
          '<li><a href="/tools/og-checker">Tools</a></li>\n',
          '<li><a href="/tools/og-checker">Open Graph checker</a></li>\n<li><a href="/tools/html-to-pdf">HTML to PDF</a></li>\n<li><a href="/tools/invoice-generator">Invoice generator</a></li>\n<li><a href="/tools/certificate-generator">Certificate generator</a></li>\n',
        ),
      );
    }
    expect(changed).toEqual([]);
    for (const file of ['openapi.yaml', 'robots.txt', '_headers', '_redirects']) {
      expect(readFileSync(join(production.dir, file), 'utf8'), file).toBe(readFileSync(join(oldShip1218.dir, file), 'utf8'));
      expect(readFileSync(join(oldShip1212.dir, file), 'utf8'), file).toBe(readFileSync(join(oldDeploys3.dir, file), 'utf8'));
    }
    for (const file of ['openapi.yaml', 'robots.txt', '_redirects']) {
      expect(readFileSync(join(oldShip1218.dir, file), 'utf8'), file).toBe(readFileSync(join(oldShip1212.dir, file), 'utf8'));
    }
    for (const file of ['robots.txt', '_redirects']) {
      expect(readFileSync(join(production.dir, file), 'utf8'), file).toBe(readFileSync(join(old.dir, file), 'utf8'));
    }
    // _headers gains one rule with the ship of 2026-12-18, the cache rule of the email signature tool's flags (its
    // "# feature:signature" block); the policy and every other rule are as before.
    const headers = readFileSync(join(production.dir, '_headers'), 'utf8');
    const flagRule = '/assets/signature-flags/*\n  Cache-Control: public, max-age=31536000, immutable\n';
    expect(headers).toContain(flagRule);
    expect(readFileSync(join(old.dir, '_headers'), 'utf8')).not.toContain('signature');
    expect(readFileSync(join(beforeShip1218.dir, '_headers'), 'utf8')).toBe(readFileSync(join(old.dir, '_headers'), 'utf8'));
    expect(headers.split('\n').filter((line) => !readFileSync(join(old.dir, '_headers'), 'utf8').split('\n').includes(line))).toEqual([
      '# The flags of the email signature tool, which sent emails point at: a file under v1 never changes and is never removed,',
      '# so it may be cached for a year. No other rule here sets Cache-Control for these paths.',
      '/assets/signature-flags/*',
      '  Cache-Control: public, max-age=31536000, immutable',
    ]);
  });

  it('changes, with deploy 1\'s features, exactly these old pages and the OpenAPI paths of cards from links and chart images', () => {
    // Each feature's text in the pages that every build has: the docs index and navigation, the API, limits and
    // signed-URL docs, the pricing page's counting rules, the home page's tiles, and the terms and privacy blocks
    // of cards from links and the chart maker (pinned in tests/node/legal-pages.test.ts).
    const changed = pagesOf(old).filter((outPath) => html(old, outPath) !== html(oldDeploy1, outPath));
    expect(changed).toEqual([
      'docs.html',
      'docs/api.html',
      'docs/frameworks.html',
      'docs/html-css-templates.html',
      'docs/limits.html',
      'docs/quickstart.html',
      'docs/signed-urls.html',
      'index.html',
      'pricing.html',
      'privacy.html',
      'terms.html',
    ]);
    const paths = (built: Built): string[] => [...readFileSync(join(built.dir, 'openapi.yaml'), 'utf8').matchAll(/^ {2}(\/[^:\s]+):$/gm)].map((match) => match[1]!);
    expect(paths(beforeDeploy2).filter((path) => !paths(old).includes(path)).sort()).toEqual(['/v1/cards/from-url', '/v1/chart/{site_id}.{ext}', '/v1/charts', '/v1/link/{site_id}/{template}.{ext}'].sort());
    expect(paths(old).filter((path) => !paths(beforeDeploy2).includes(path))).toEqual([]);
    expect(paths(oldDeploy1)).toEqual(paths(beforeDeploy2));
    // The PDF, bulk, toolkit, email and AI paths stay out of deploy 1's build.
    for (const path of paths(oldDeploy1)) expect(path, path).not.toMatch(/^\/v1\/(pdf|batches|certificates|ai)\b/);
  });

  it('changes, with deploy 2\'s features, exactly these old pages outside the footer, and adds the OpenAPI paths of PDFs, bulk documents and the toolkit', () => {
    // Each feature's text in the pages that every build has: the docs index and navigation, the API, limits and
    // signed-URL docs, the pricing page's counting rules, the home page's tiles, the dashboard's Bulk documents tab,
    // the comparison with Bannerbear, and the terms and privacy blocks of the four features (pinned in
    // tests/node/legal-pages.test.ts). The footer changes on every page (the test above).
    const changed = pagesOf(old).filter((outPath) => withoutFooter(html(oldDeploy1, outPath)) !== withoutFooter(html(oldDeploys, outPath)));
    expect(changed).toEqual([
      'compare/bannerbear.html',
      'dashboard.html',
      'docs.html',
      'docs/api.html',
      'docs/frameworks.html',
      'docs/html-css-templates.html',
      'docs/limits.html',
      'docs/quickstart.html',
      'docs/signed-urls.html',
      'index.html',
      'pricing.html',
      'privacy.html',
      'terms.html',
      // The share card builder's PDF lines (the home page's before 2026-11-30): "How does it work?" and the FAQ.
      'tools/share-card-builder.html',
    ]);
    const paths = (built: Built): string[] => [...readFileSync(join(built.dir, 'openapi.yaml'), 'utf8').matchAll(/^ {2}(\/[^:\s]+):$/gm)].map((match) => match[1]!);
    expect(paths(beforeDeploy3).filter((path) => !paths(beforeDeploy2).includes(path)).sort()).toEqual(
      [
        '/v1/pdf',
        '/v1/pdf/{site_id}/{template}.pdf',
        '/i/{account_id}/{id}.pdf',
        '/v1/batches',
        '/v1/batches/{batch_id}',
        '/v1/batches/{batch_id}/zip',
        '/v1/batches/{batch_id}/cancel',
        '/v1/certificates/{certificate_id}/revoke',
        '/v/{certificate_id}',
        '/v/{certificate_id}.json',
        '/v1/pdf-tools/merge',
        '/v1/pdf-tools/split',
        '/v1/pdf-tools/stamp',
        '/v1/pdf-tools/fill',
        '/v1/pdf-tools/fields',
        '/v1/pdf-tools/from-images',
        '/v1/pdf-tools/protect',
      ].sort(),
    );
    expect(paths(beforeDeploy2).filter((path) => !paths(beforeDeploy3).includes(path))).toEqual([]);
    // The AI paths stayed out of deploy 2's build.
    for (const path of paths(beforeDeploy3)) expect(path, path).not.toMatch(/^\/v1\/ai\b/);
  });

  it('changes, with deploy 3\'s feature, exactly these old pages outside the footer, and adds the OpenAPI paths of the AI image tools', () => {
    // The AI text in the pages that every build has: the docs index and navigation (/docs/ai-images), the API, limits,
    // signed-URL and framework docs, the home page's tiles and its "no AI" sentence, the dashboard's AI images tab, the
    // Open Graph checker's "Generate a cover", the comparison with Bannerbear, and the terms and privacy blocks of "ai"
    // with drafts 8 and 9 (pinned in tests/node/legal-pages.test.ts), and the AI rule of the counting rules (the pricing
    // page, the home page, /docs/api and /docs/limits). The footer does not change.
    const changed = pagesOf(old).filter((outPath) => withoutFooter(html(oldDeploys, outPath)) !== withoutFooter(html(oldDeploys3, outPath)));
    expect(changed).toEqual(DEPLOY_3_CHANGED_OLD_PAGES);
    const paths = (built: Built): string[] => [...readFileSync(join(built.dir, 'openapi.yaml'), 'utf8').matchAll(/^ {2}(\/[^:\s]+):$/gm)].map((match) => match[1]!);
    expect(paths(beforeShip1212).filter((path) => !paths(beforeDeploy3).includes(path)).sort()).toEqual(
      [
        '/v1/ai/covers',
        '/v1/ai/qr',
        '/v1/ai/presets',
        '/v1/ai/presets/{preset_id}',
        '/v1/ai/batches',
        '/v1/ai/batches/{batch_id}',
        '/v1/ai/batches/{batch_id}/zip',
        '/v1/ai/batches/{batch_id}/resume',
        '/v1/ai/batches/{batch_id}/cancel',
        '/v1/ai/cover/{site_id}.png',
      ].sort(),
    );
    expect(paths(beforeDeploy3).filter((path) => !paths(beforeShip1212).includes(path))).toEqual([]);
    // Production as deploy 2 left it, page for page: what deploy 3 changes outside its own four pages (production before
    // the ship of 2026-12-12, whose office files to PDF are the next test's).
    expect(pagesOf(beforeDeploy3).filter((outPath) => html(beforeDeploy3, outPath) !== html(beforeShip1212, outPath))).toEqual(DEPLOY_3_CHANGED_PRODUCTION_PAGES);
  });

  it('changes, with the ship of 2026-12-12 (office files to PDF), exactly these old pages, adds its three pages and two files, and leaves the OpenAPI file as it was', () => {
    // The office text in pages every build has: the home page's tile, the Terms paragraph (section 6), the privacy rows
    // and the counting rule of /pricing, /docs/api and /docs/limits (tests/node/office-site.test.ts and legal-pages.test.ts).
    const changed = pagesOf(old).filter((outPath) => withoutFooter(html(oldDeploys3, outPath)) !== withoutFooter(html(oldShip1212, outPath)));
    expect(changed).toEqual(OFFICE_CHANGED_OLD_PAGES);
    // Production before it, page for page: the same pages, and the same OpenAPI file (production before the ship of
    // 2026-12-18, whose email signature tool is the next test's).
    expect(pagesOf(beforeShip1212).filter((outPath) => html(beforeShip1212, outPath) !== html(beforeShip1218, outPath))).toEqual(OFFICE_CHANGED_OLD_PAGES);
    expect(readFileSync(join(beforeShip1218.dir, 'openapi.yaml'), 'utf8')).toBe(readFileSync(join(beforeShip1212.dir, 'openapi.yaml'), 'utf8'));
  });

  it('changes, with the ship of 2026-12-18 (the email signature tool), exactly these old pages, adds its page, its files and flags and their cache rule, and leaves the OpenAPI file as it was', () => {
    // The signature text in pages every build has: the home page's tile only (no Terms or Privacy text: W-X1 and W-X2
    // are not approved; no footer line, no pricing line: decision 5 of the owner's approval page).
    const changed = pagesOf(old).filter((outPath) => withoutFooter(html(oldShip1212, outPath)) !== withoutFooter(html(oldShip1218, outPath)));
    expect(changed).toEqual(SIGNATURE_CHANGED_OLD_PAGES);
    // Production before it, page for page: those pages and the hub of free tools (/tools, which lists the tool last).
    expect(pagesOf(beforeShip1218).filter((outPath) => html(beforeShip1218, outPath) !== html(production, outPath))).toEqual([...SIGNATURE_CHANGED_OLD_PAGES, 'tools.html'].sort());
    for (const page of ['privacy.html', 'terms.html', 'pricing.html']) expect(html(production, page), page).not.toMatch(/signature generator|signature maker|email signature/i);
    expect(readFileSync(join(production.dir, 'openapi.yaml'), 'utf8')).toBe(readFileSync(join(beforeShip1218.dir, 'openapi.yaml'), 'utf8'));
    expect(production.site.openapi).not.toMatch(/\/i\/s3\/|signature-flags/);
  });

  it('is, with deploy 3, the staging site page for page without free previews, but for the four AI pages, which it lets search engines index; since the ship of 2026-12-12 with the office pages too, and since the ship of 2026-12-18 with the email signature tool', () => {
    // Staging publishes nothing production does not: the free email signature tool (site feature "signature",
    // 2026-12-16), staging's only until then, went to production on 2026-12-18 with its page, its fifteen files and its
    // 504 flags, as office files to PDF (staging's only from 2026-12-10) did on 2026-12-12.
    expect(STAGING_ONLY_PAGES).toEqual([]);
    expect(SIGNATURE_FILES).toHaveLength(15);
    expect(SIGNATURE_FLAG_FILES).toHaveLength(504);
    expect(pagesOf(staging)).toEqual(pagesOf(stagingShared));
    expect(staging.files).toEqual(stagingShared.files);
    for (const outPath of [...OFFICE_PAGES, ...SIGNATURE_PAGES]) expect(pagesOf(production), outPath).toContain(outPath);
    for (const file of SIGNATURE_ALL_FILES) expect(production.files, file).toContain(file);
    expect(pagesOf(production)).toEqual(pagesOf(stagingShared));
    expect(production.files).toEqual(stagingShared.files);
    const robots = '<meta name="robots" content="noindex">\n';
    for (const outPath of pagesOf(production)) {
      if (outPath in AI_PAGES_NOW) {
        // Staging builds without SITE_AI_INDEX: its AI pages carry noindex, production's do not.
        expect(html(stagingWithoutFreePreviews, outPath), outPath).toContain(robots);
        expect(html(production, outPath), outPath).toBe(html(stagingWithoutFreePreviews, outPath).replace(robots, ''));
      } else {
        expect(html(production, outPath), outPath).toBe(html(stagingWithoutFreePreviews, outPath));
      }
    }
    // SITE_AI_FREE_PREVIEWS changes exactly the pages that speak of the free preview, and the home page's AI tiles.
    expect(pagesOf(stagingShared).filter((outPath) => html(stagingShared, outPath) !== html(stagingWithoutFreePreviews, outPath))).toEqual(
      [...Object.keys(FREE_PREVIEW_CLAIMS), 'index.html'].sort(),
    );
    const urls = (built: Built): string[] => [...built.site.sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]!);
    const url = (page: string): string => `${production.site.config.url}/${page.replace(/\.html$/, '')}`;
    expect(urls(production).filter((entry) => !urls(stagingShared).includes(entry)).sort()).toEqual(Object.keys(AI_PAGES_NOW).map(url).sort());
    expect(urls(stagingShared).filter((entry) => !urls(production).includes(entry))).toEqual([]);
  });

  it('lists the free pages and the pages of deploys 1, 2 and 3 in sitemap.xml; deploy 1\'s build left out the docs pages of APIs that were off', () => {
    const urls = (built: Built): string[] => [...built.site.sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]!);
    const url = (page: string): string => `${production.site.config.url}/${page.replace(/\.html$/, '')}`;
    const added = urls(production).filter((entry) => !urls(old).includes(entry));
    expect(added.sort()).toEqual([...FREE_PAGES, ...Object.keys(DEPLOY_1_PAGES), ...Object.keys(DEPLOY_2_PAGES), ...Object.keys(AI_PAGES_NOW), ...OFFICE_PAGES, ...SIGNATURE_PAGES].map(url).sort());
    expect(urls(old).filter((entry) => !urls(production).includes(entry))).toEqual([]);
    for (const page of Object.keys(API_DOCS)) {
      expect(urls(production), page).toContain(url(page));
      expect(urls(beforeDeploy2), page).not.toContain(url(page));
    }
    // What deploy 1 added to the sitemap of production as it was deployed before, what deploy 2 added to deploy 1's,
    // what deploy 3 adds to deploy 2's (its four pages, indexed: SITE_AI_INDEX=on), what the ship of 2026-12-12 adds (the
    // three office pages) and what the ship of 2026-12-18 adds (the email signature page).
    expect(urls(beforeDeploy2).filter((entry) => !urls(beforeDeploy1).includes(entry)).sort()).toEqual(Object.keys(DEPLOY_1_PAGES).map(url).sort());
    expect(urls(beforeDeploy3).filter((entry) => !urls(beforeDeploy2).includes(entry)).sort()).toEqual(Object.keys(DEPLOY_2_PAGES).map(url).sort());
    expect(urls(beforeDeploy2).filter((entry) => !urls(beforeDeploy3).includes(entry))).toEqual([]);
    expect(urls(production).filter((entry) => !urls(beforeDeploy3).includes(entry)).sort()).toEqual([...Object.keys(AI_PAGES_NOW), ...OFFICE_PAGES, ...SIGNATURE_PAGES].map(url).sort());
    expect(urls(beforeDeploy3).filter((entry) => !urls(production).includes(entry))).toEqual([]);
    expect(urls(production).filter((entry) => !urls(beforeShip1212).includes(entry)).sort()).toEqual([...OFFICE_PAGES, ...SIGNATURE_PAGES].map(url).sort());
    expect(urls(production).filter((entry) => !urls(beforeShip1218).includes(entry))).toEqual(SIGNATURE_PAGES.map(url));
    expect(urls(beforeShip1218).filter((entry) => !urls(production).includes(entry))).toEqual([]);
  });

  it('has no broken internal link or anchor', () => {
    const files = new Set(production.files);
    const exists = (path: string): boolean => path === '/' || files.has(path.slice(1)) || files.has(`${path.slice(1)}.html`);
    const broken: string[] = [];
    let links = 0;
    for (const [outPath, page] of production.html) {
      for (const match of page.matchAll(/\s(?:href|src|action)="(\/[^"#?]*)(?:\?[^"#]*)?(?:#([^"]*))?"/g)) {
        links += 1;
        const path = match[1] ?? '';
        // Worker routes: the API, sign-in, the playground, stored files and verification pages.
        if (/^\/(v1|api|auth|playground|webhooks|i|v)\//.test(path)) continue;
        if (!exists(path)) {
          broken.push(`${outPath} -> ${path}`);
          continue;
        }
        const anchor = match[2];
        const target = path === '/' ? 'index.html' : `${path.slice(1)}.html`;
        if (anchor && production.html.has(target) && !html(production, target).includes(` id="${anchor}"`)) broken.push(`${outPath} -> ${path}#${anchor}`);
      }
      // Same-page anchors.
      for (const match of page.matchAll(/\shref="#([^"]+)"/g)) {
        if (!page.includes(` id="${match[1]}"`)) broken.push(`${outPath} -> #${match[1]}`);
      }
    }
    expect(links).toBeGreaterThan(1000);
    expect(broken).toEqual([]);
  });

  it('has, with deploy 3, no switched-off tool and no page with a notice; its home page and docs link the AI image tools', () => {
    expect([...production.html]).toHaveLength(
      pagesOf(old).length + FREE_PAGES.length + Object.keys(DEPLOY_1_PAGES).length + Object.keys(DEPLOY_2_PAGES).length + Object.keys(AI_PAGES_NOW).length + OFFICE_PAGES.length + SIGNATURE_PAGES.length,
    );
    // Every API whose site feature production publishes is on (the switches test above), and since the ship of
    // 2026-12-18 it publishes every feature, office files to PDF and the email signature tool included: every switch is
    // on, the icon route's SIGNATURE_ICONS_ENABLED too (the page always offers icons, logos and flags).
    expect(Object.entries(PRODUCTION_SWITCHES).filter(([, value]) => value !== 'true')).toEqual([]);
    for (const [outPath, page] of production.html) expect(page, outPath).not.toContain('id="not-switched-on"');
    // The pages of the AI image tools are linked: the home page's tiles and the docs navigation. The hub of free tools
    // does not list them while they have no free preview (SITE_AI_FREE_PREVIEWS=off), but staging's does.
    expect(html(production, 'index.html')).toContain('href="/tools/og-image-generator"');
    expect(html(production, 'tools.html')).not.toContain('href="/tools/og-image-generator"');
    expect(html(staging, 'tools.html')).toContain('href="/tools/og-image-generator"');
    expect(docsNavOf(html(production, 'docs.html'))).toContain('href="/docs/ai-images"');
    // The free page of blank Roblox clothing templates (round 2) runs no AI tool: two static PNGs, no script.
    for (const outPath of Object.keys(AI_PAGES_NOW).filter((page) => page.startsWith('tools/') && page !== 'tools/roblox-shirt-template.html')) {
      expect(html(production, outPath), outPath).toContain('data-ai-tool=');
    }
    expect(html(production, 'tools/roblox-shirt-template.html')).not.toContain('data-ai-tool=');
  });

  it('said nowhere before deploy 3 that the AI image tools were available, and had no page with a notice', () => {
    // Production as deploy 2 left it (Worker 269d8f7f), and as a way back from deploy 3 that takes "ai" out again.
    const outside = [...beforeDeploy3.html];
    expect(outside).toHaveLength(pagesOf(old).length + FREE_PAGES.length + Object.keys(DEPLOY_1_PAGES).length + Object.keys(DEPLOY_2_PAGES).length);
    const found: string[] = [];
    for (const [outPath, page] of outside) {
      let visible = text(page);
      for (const sentence of ALLOWED_MENTIONS[outPath] ?? []) {
        expect(visible, `${outPath}: ${sentence}`).toContain(sentence);
        visible = visible.replace(sentence, '');
      }
      // An old page may keep what the old production page said (compare/bannerbear.html names Zapier as
      // Bannerbear's, and says we offer nothing of the kind); the test above proves it says nothing new.
      // "Old" is the page before go-live (no "whop"): a phrase inside the Whop text counts as new.
      const before = oldPaddle.html.has(outPath) ? text(html(oldPaddle, outPath)) : '';
      for (const phrase of OFF_BEFORE_DEPLOY_3) if (visible.includes(phrase) && !before.includes(phrase)) found.push(`${outPath}: ${phrase}`);
      // No page links to a page of the AI image tools or loads their script.
      for (const match of page.matchAll(/(?:href|src)="(\/(?:docs\/ai-images|tools\/(?:og-image-generator|bulk-blog-covers|ai-qr-code-art)|assets\/(?:js|css)\/ai-tools\.(?:js|css)))[#"]/g)) found.push(`${outPath} links to ${match[1]}`);
      expect(page, outPath).not.toContain('data-ai-tool');
      expect(page, outPath).not.toContain('id="not-switched-on"');
    }
    expect(found).toEqual([]);
    // The in-browser tools say what they are, and the hub lists only what this build publishes.
    const hubOf = (built: Built): string[] => {
      const hub = html(built, 'tools.html');
      const main = hub.slice(hub.indexOf('<main'), hub.indexOf('</main>'));
      return [...main.matchAll(/<dt><a href="([^"]+)"/g)].map((match) => match[1]!);
    };
    const charts = ['/tools/chart-maker', '/tools/bar-graph-maker', '/tools/line-graph-maker', '/tools/pie-chart-maker'];
    const previews = FREE_PAGES.filter((page) => page.startsWith('tools/') && !page.includes('-pdf')).map((page) => `/${page.replace(/\.html$/, '')}`);
    expect(hubOf(beforeDeploy3)).toEqual([
      '/tools/og-checker',
      ...previews,
      '/tools/share-card-builder#playground',
      ...charts,
      '/tools/html-to-pdf',
      '/tools/invoice-generator',
      '/tools/certificate-generator',
      '/tools/merge-pdf',
      '/tools/image-to-pdf',
    ]);
    expect(hubOf(beforeDeploy2)).toEqual(['/tools/og-checker', ...previews, '/tools/share-card-builder#playground', ...charts, '/tools/merge-pdf', '/tools/image-to-pdf']);
    // Deploy 3 leaves the hub of free tools as it was: without free previews the AI image tools are not free. Staging,
    // with free previews, lists them after the chart makers. Round 2 of 2026-12-10 adds the free page of blank Roblox
    // clothing templates (feature "ai") after them, in both. Both hubs end with the free email signature tool (feature
    // "signature": staging's only from 2026-12-16, in production since the ship of 2026-12-18).
    expect(hubOf(production)).toEqual([...hubOf(beforeDeploy3).slice(0, -5), '/tools/roblox-shirt-template', ...hubOf(beforeDeploy3).slice(-5), '/tools/email-signature-generator']);
    expect(hubOf(beforeShip1218)).toEqual(hubOf(production).slice(0, -1));
    expect(hubOf(staging)).toEqual([
      '/tools/og-checker',
      ...previews,
      '/tools/share-card-builder#playground',
      ...charts,
      '/tools/og-image-generator',
      '/tools/bulk-blog-covers',
      '/tools/ai-qr-code-art',
      '/tools/roblox-shirt-template',
      '/tools/html-to-pdf',
      '/tools/invoice-generator',
      '/tools/certificate-generator',
      '/tools/merge-pdf',
      '/tools/image-to-pdf',
      '/tools/email-signature-generator',
    ]);
  });

  it('said nowhere before deploy 2, outside the three docs pages with a notice, that one of deploy 2\'s tools was available', () => {
    // Production as deploy 1 left it, and as a way back from deploy 2 that takes its site features out again.
    const outside = [...beforeDeploy2.html].filter(([outPath]) => !(outPath in API_DOCS));
    expect(outside).toHaveLength(pagesOf(old).length + FREE_PAGES.length + Object.keys(DEPLOY_1_PAGES).length);
    const found: string[] = [];
    for (const [outPath, page] of outside) {
      let visible = text(page);
      for (const sentence of ALLOWED_MENTIONS[outPath] ?? []) visible = visible.replace(sentence, '');
      const before = oldPaddle.html.has(outPath) ? text(html(oldPaddle, outPath)) : '';
      for (const phrase of [...OFF_BEFORE_DEPLOY_2, ...OFF_BEFORE_DEPLOY_3]) if (visible.includes(phrase) && !before.includes(phrase)) found.push(`${outPath}: ${phrase}`);
      // (review EXP-1: the in-browser tools sent "Automate this with the API" to /docs/pdf-tools.)
      for (const match of page.matchAll(/href="(\/docs\/(?:bulk|pdf-tools|email-images))[#"]/g)) found.push(`${outPath} links to ${match[1]}`);
      expect(page, outPath).not.toContain('id="not-switched-on"');
    }
    expect(found).toEqual([]);
  });

  it('opened each apidocs page with its notice before deploy 2, noindex and out of the docs navigation', () => {
    for (const [outPath, feature] of Object.entries(API_DOCS)) {
      const page = html(beforeDeploy2, outPath);
      const article = page.slice(page.indexOf('<article class="prose">'), page.indexOf('</article>'));
      // Right under the heading, before anything else the page says.
      expect(article, outPath).toMatch(/^<article class="prose">\n<h1>[^<]+<\/h1>\n<p class="alert alert-warn" id="not-switched-on" role="note"><strong>/);
      const notice = text(/<p class="alert alert-warn" id="not-switched-on" role="note">([\s\S]*?)<\/p>/.exec(page)?.[1] ?? '').trim();
      expect(notice, outPath).toMatch(/^Not switched on yet on linktocard\.com\. /);
      expect(notice, outPath).toContain(feature === 'email' ? '403 invalid_signature' : '503 not_configured');
      expect(page, outPath).toContain('<meta name="robots" content="noindex">');
      expect(beforeDeploy2.site.pages.find((built) => built.outPath === outPath)?.indexed, outPath).toBe(false);
      // In the full build (staging) the same page has no notice, is indexed and is in the navigation.
      expect(html(staging, outPath), outPath).not.toContain('id="not-switched-on"');
      expect(docsNavOf(html(staging, 'docs.html')), outPath).toContain(`href="/${outPath.replace(/\.html$/, '')}"`);
    }
    for (const [outPath, page] of beforeDeploy2.html) {
      for (const docs of Object.keys(API_DOCS)) expect(docsNavOf(page), `${outPath} lists ${docs}`).not.toContain(`href="/${docs.replace(/\.html$/, '')}"`);
    }
    // A docs page has no previous/next pager when it is not in the navigation.
    for (const outPath of Object.keys(API_DOCS)) expect(html(beforeDeploy2, outPath), outPath).not.toContain('class="pager"');
  });

  it('publishes the pages of deploys 1, 2 and 3 without a notice, indexed, and their docs pages in the docs navigation', () => {
    for (const outPath of [...Object.keys(DEPLOY_1_PAGES), ...Object.keys(DEPLOY_2_PAGES), ...Object.keys(DEPLOY_3_PAGES)]) {
      const page = html(production, outPath);
      expect(page, outPath).not.toContain('id="not-switched-on"');
      expect(page, outPath).not.toContain('<meta name="robots" content="noindex">');
      expect(production.site.pages.find((built) => built.outPath === outPath)?.indexed, outPath).toBe(true);
      if (outPath.startsWith('docs/')) expect(docsNavOf(html(production, 'docs.html')), outPath).toContain(`href="/${outPath.replace(/\.html$/, '')}"`);
    }
    // The AI pages ("AI pages may be indexed"): no noindex in production, which staging's build still has; none before deploy 3.
    for (const outPath of Object.keys(DEPLOY_3_PAGES)) {
      expect(html(staging, outPath), outPath).toContain('<meta name="robots" content="noindex">');
      expect(beforeDeploy3.html.has(outPath), outPath).toBe(false);
    }
    // /docs/link-cards opened with the notice before deploy 1, the three API_DOCS pages before deploy 2.
    expect(html(beforeDeploy1, 'docs/link-cards.html')).toContain('id="not-switched-on"');
    for (const outPath of Object.keys(API_DOCS)) {
      expect(html(beforeDeploy2, outPath), outPath).toContain('id="not-switched-on"');
      // In the navigation, with its pager, as on staging.
      expect(html(production, outPath), outPath).toContain('class="pager"');
      expect(withoutFooter(html(production, outPath)), outPath).toBe(withoutFooter(html(staging, outPath)).replace(docsNavOf(html(staging, outPath)), docsNavOf(html(production, outPath))));
    }
  });

  it('prints links to pages it does not publish as their text (deploy 1\'s build), and links them once it publishes them', () => {
    // /docs/bulk links POST /v1/pdf to /docs/pdf (a PDF page) in the full build and in production since deploy 2;
    // deploy 1's build kept the words.
    for (const built of [staging, production]) expect(html(built, 'docs/bulk.html')).toContain('<a href="/docs/pdf#post-v1-pdf"><code>POST /v1/pdf</code></a>');
    expect(html(beforeDeploy2, 'docs/bulk.html')).not.toContain('href="/docs/pdf');
    expect(html(beforeDeploy2, 'docs/bulk.html')).toContain('exactly like a <code>POST /v1/pdf</code> request');
    // The email page's guide is an email-feature page: named, not linked, while "email" is off (its notice says so, see the next test).
    for (const built of [staging, production]) expect(html(built, 'docs/email-images.html')).toContain('href="/guides/personalized-email-images"');
    expect(html(beforeDeploy2, 'docs/email-images.html')).not.toContain('href="/guides/');
    // Links among the approved pages stay links.
    for (const built of [beforeDeploy2, production]) expect(html(built, 'docs/pdf-tools.html')).toContain('<a href="/tools/merge-pdf">Merge PDF</a>');
  });

  it('sends no reader to a page it does not publish without saying so (review EXP-5)', () => {
    // A link to an unpublished page becomes its text, so a sentence that says where to read more
    // would point at nothing on linktocard.com. In bulk and pdf-tools those sentences are feature
    // blocks of their target. The two email pages may carry no feature blocks
    // (tests/node/email-content-draft.test.ts), so the email page's notice says that the guide it
    // refers to is not published yet, as the bulk and toolkit notices say of PDF documents.
    // Checked on deploy 1's build, where those pages had their notice; production publishes every target since deploy 2.
    const references = ['PDF documents lists', 'described in PDF documents', 'the one in PDF documents', 'the mark of PDF documents'];
    // The docs pages of deploy 1 too (/docs/link-cards was an apidocs page before).
    for (const outPath of [...Object.keys(API_DOCS), ...Object.keys(DEPLOY_1_PAGES).filter((page) => page.startsWith('docs/'))]) {
      const visible = text(html(beforeDeploy2, outPath));
      for (const phrase of references) expect(visible, `${outPath}: ${phrase}`).not.toContain(phrase);
      if (outPath !== 'docs/email-images.html') for (const phrase of ['see the guide', 'The guide lists']) expect(visible, `${outPath}: ${phrase}`).not.toContain(phrase);
    }
    const emailNotice = text(/<p class="alert alert-warn" id="not-switched-on" role="note">([\s\S]*?)<\/p>/.exec(html(beforeDeploy2, 'docs/email-images.html'))?.[1] ?? '');
    expect(emailNotice).toContain('The guide this page refers to, Personalized email images, is not published here yet either.');
    // The guide is the only page the email page's own text links to that deploy 1's build does not publish; production publishes it.
    const targetsMissingFrom = (built: Built): string[] => {
      const published = new Set(built.site.pages.map((page) => page.url));
      return [...new Set([...read('site/content/docs/email-images.md').matchAll(/\]\((\/[^)#?\s]*)/g)].map((match) => match[1]!).filter((path) => !path.startsWith('/v1/') && !published.has(path)))];
    };
    expect(targetsMissingFrom(beforeDeploy2)).toEqual(['/guides/personalized-email-images']);
    expect(targetsMissingFrom(production)).toEqual([]);
    // What deploy 1's build says instead, where the sentence needs an ending.
    expect(text(html(beforeDeploy2, 'docs/bulk.html'))).toContain('Every other limit of a PDF, such as its HTML size and its images, is the one of a POST /v1/pdf request.');
    expect(text(html(beforeDeploy2, 'docs/bulk.html'))).toContain('line. The per-minute limit');
    expect(text(html(beforeDeploy2, 'docs/pdf-tools.html'))).toContain('on a white background of its own. It is part of the page');
    // The full build, and production since deploy 2, keep every reference, linked, and have no notice.
    for (const built of [staging, production]) {
      expect(html(built, 'docs/email-images.html')).toContain('see the guide <a href="/guides/personalized-email-images">Personalized email images</a>.');
      expect(html(built, 'docs/email-images.html')).toContain('The <a href="/guides/personalized-email-images#merge-tags-by-platform">guide</a> lists the platforms');
      expect(html(built, 'docs/bulk.html')).toContain('<a href="/docs/pdf#starter-templates">PDF documents</a> lists the keys of every starter template.');
      expect(html(built, 'docs/bulk.html')).toContain('line, as described in <a href="/docs/pdf#the-free-footer-mark">PDF documents</a>.');
      expect(html(built, 'docs/bulk.html')).toContain('is the one in <a href="/docs/pdf#limits">PDF documents</a>.');
      expect(html(built, 'docs/pdf-tools.html')).toContain('like the mark of <a href="/docs/pdf#the-free-footer-mark">PDF documents</a>.');
    }
  });

  it('publishes the footer of its pages for the pages the Worker renders', () => {
    for (const built of [production, old, staging]) {
      const asset = readFileSync(join(built.dir, FOOTER_ASSET), 'utf8');
      expect(asset).toBe(built.site.footer);
      for (const [outPath, page] of built.html) expect(footerOf(page), outPath).toBe(asset);
    }
    const asset = readFileSync(join(production.dir, FOOTER_ASSET), 'utf8');
    for (const href of ['/tools', '/tools/merge-pdf', '/tools/image-to-pdf', '/tools/html-to-pdf', '/tools/invoice-generator', '/tools/certificate-generator']) expect(asset).toContain(`<a href="${href}">`);
    // Kept out of search results (site/public/_headers).
    expect(read('site/public/_headers')).toMatch(/^\/assets\/partials\/\*\n {2}X-Robots-Tag: noindex$/m);
  });
});

describe('free AI previews in production (SITE_AI_FREE_PREVIEWS=off, review SITE-1)', () => {
  // Deploy 3 goes out without TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY: every free preview would answer 503
  // (src/ai/limits.ts freePreviewsReady), so no page may say that one exists, or that an AI image needs no account.
  const metaOf = (page: string): string => [...page.matchAll(/<meta (?:name|property)="(?:description|og:description|twitter:description)" content="([^"]*)"/g)].map((match) => unescapeHtml(match[1]!)).join(' ');

  it('says nowhere that a free AI preview exists or that an AI image needs no account', () => {
    const found: string[] = [];
    for (const [outPath, page] of production.html) {
      let visible = `${text(page)} ${metaOf(page)}`;
      for (const claim of FREE_PREVIEW_CLAIMS[outPath] ?? []) if (visible.includes(claim)) found.push(`${outPath}: ${claim}`);
      if (outPath === 'privacy.html') {
        for (const sentence of PRIVACY_FREE_PREVIEW_SENTENCES) {
          expect(visible, sentence).toContain(sentence);
          visible = visible.replace(sentence, '');
        }
      }
      // The AI pages, and any sentence elsewhere that names AI, previews of AI images or covers. A block ends a sentence too.
      // (The privacy policy is read without the sentences pinned above, which span its table cells.)
      const blocks = outPath === 'privacy.html' ? visible : `${text(page.replace(/<\/(p|dd|dt|li|td|th|h[1-6]|summary|button|a)>/g, '$& \u00b6 '))} \u00b6 ${metaOf(page)}`;
      const sentences = blocks.split(/(?<=[.!?])\s+|\s\u00b6\s/).filter((sentence) => FREE_PREVIEW_WORDS.test(sentence));
      const aiPage = outPath in DEPLOY_3_PAGES;
      for (const sentence of sentences) if (aiPage || /\bAI\b|cover|QR/.test(sentence)) found.push(`${outPath}: ${sentence.trim()}`);
    }
    expect(found).toEqual([]);
  });

  it('nor does openapi.yaml: its AI paths and schemas name no free preview', () => {
    const lines = production.site.openapi.split('\n').filter((line) => /free (AI |QR )?previews?|free AI pages?/i.test(line));
    expect(lines).toEqual([]);
    expect(production.site.openapi).toContain('/v1/ai/covers');
  });

  it('prints each of those claims in the staging build, which has free previews', () => {
    for (const [outPath, claims] of Object.entries(FREE_PREVIEW_CLAIMS)) {
      const page = html(staging, outPath);
      const visible = `${text(page)} ${metaOf(page)}`;
      for (const claim of claims) expect(visible, `${outPath}: ${claim}`).toContain(claim);
    }
  });

  it('says instead that every AI image needs an account and a credit, paid from the images that pay for AI images', () => {
    const credit = `${AI.creditsPerImage} credit${AI.creditsPerImage === 1 ? '' : 's'}`;
    const paidBy = aiSiteTokens()['ai.paidByText']!;
    for (const outPath of ['tools/og-image-generator.html', 'tools/bulk-blog-covers.html', 'tools/ai-qr-code-art.html']) {
      const visible = text(html(production, outPath));
      expect(visible, outPath).toContain(paidBy);
      expect(visible, outPath).toMatch(new RegExp(`needs an account(, and each (finished cover|one) costs| and costs|: the [0-9]+ × [0-9]+ image costs) ${credit}`));
      // No notice about free previews that this build never offers.
      expect(html(production, outPath), outPath).not.toContain('id="ai-no-free"');
    }
    expect(paidBy).toContain('do not pay for AI images');
    expect(metaOf(html(production, 'tools/og-image-generator.html'))).toContain(`Each image needs an account and costs ${credit}.`);
    expect(metaOf(html(production, 'tools/ai-qr-code-art.html'))).toContain(`Each code needs an account and costs ${credit}.`);
    for (const outPath of Object.keys(FREE_PREVIEW_CLAIMS).filter((page) => page.startsWith('tools/') && !(page in DEPLOY_3_PAGES))) {
      expect(text(html(production, outPath)), outPath).toContain(`with the page’s title set on top as real text. It needs an account and costs ${credit}.`);
    }
    expect(text(html(production, 'docs/ai-images.html'))).toContain(`where every image costs ${credit} like one made through the API`);
  });

  it('labels the AI image tools "Credits" on the home page, so that "Free only" leaves them out', () => {
    const home = html(production, 'index.html');
    const tile = (page: string, id: string): string => new RegExp(`<a class="tool-tile"[^>]*data-tool="${id}"[^>]*>[\\s\\S]*?</a>`).exec(page)?.[0] ?? '';
    const freeCount = (page: string): number => Number(/data-filter="free"[^>]*>Free only <span class="tool-chip-n">(\d+)/.exec(page)?.[1]);
    for (const id of ['og-image-generator', 'bulk-blog-covers', 'ai-qr-code-art']) {
      expect(tile(home, id), id).not.toContain('data-free');
      expect(tile(home, id), id).toContain('data-label="credits"');
      expect(tile(html(staging, 'index.html'), id), id).toContain('data-free');
      expect(tile(html(staging, 'index.html'), id), id).toContain('data-label="both"');
    }
    // Counted on the groups' tiles: the "Featured" column repeats one of them.
    expect(freeCount(home)).toBe((home.replace(/<section class="tool-col" data-col="featured"[\s\S]*?<\/section>/, '').match(/<a class="tool-tile"[^>]* data-free /g) ?? []).length);
    // Round 2 of 2026-12-10 adds one free tile with "ai": the blank Roblox clothing templates; the owner's choice of
    // 2026-12-12 a second one, the Roblox pants template (the same page, at #pants); the ship of 2026-12-18 a third, the
    // free email signature tool.
    expect(freeCount(home)).toBe(freeCount(html(beforeDeploy3, 'index.html')) + 3);
    expect(freeCount(home)).toBe(freeCount(html(beforeShip1218, 'index.html')) + 1);
    // Staging: the three AI image tools with free previews.
    expect(freeCount(html(staging, 'index.html'))).toBe(freeCount(home) + 3);
  });

  it('features the email signature maker, since the release of 2026-12-18 (the owner: "Make the signature the featured tool"); production before it featured the share card builder', () => {
    const featured = (page: string): string[] => [...(/<section class="tool-col" data-col="featured"[\s\S]*?<\/section>/.exec(page)?.[0] ?? '').matchAll(/<a class="tool-tile" href="([^"]+)" data-tool="([a-z0-9-]+)"/g)].map((match) => `${match[2]} ${match[1]}`);
    expect(featured(html(production, 'index.html'))).toEqual(['email-signature /tools/email-signature-generator']);
    expect(featured(html(staging, 'index.html'))).toEqual(['email-signature /tools/email-signature-generator']);
    // Production's build before the release has no signature tool: as a build that is not a deploy build, it shows the
    // default, as production did.
    expect(featured(html(beforeShip1218, 'index.html'))).toEqual(['card-builder /tools/share-card-builder#playground']);
  });

  it('publishes the cover link script that follows GET /api/config ai.free_previews', () => {
    const script = readFileSync(join(production.dir, 'assets/js/og-checker.js'), 'utf8');
    expect(script).toContain('export async function matchCoverCta(box, load = loadAiConfig)');
    expect(script).toContain('if (href !== null) void matchCoverCta(box);');
    // As deploy 2 left it, without "ai", the script is published as it was.
    expect(readFileSync(join(beforeDeploy3.dir, 'assets/js/og-checker.js'), 'utf8')).not.toContain('matchCoverCta');
  });
});

describe('what production publishes about held credits, slow or abandoned requests and reused QR backgrounds (review round 3)', () => {
  // The files deploy:production writes (docs, the published openapi.yaml), read back from its output directory: they
  // must say what the Worker does since round 3, in production's own words (no free preview), with config's numbers.
  const minutes = (count: number): string => `${count} minute${count === 1 ? '' : 's'}`;
  const flat = (page: string): string => text(page).replace(/ ([.,:;)])/g, '$1').replace(/\( /g, '(');

  it('in /docs/ai-images, /docs/api and openapi.yaml', () => {
    const holdMax = minutes(Math.max(AI.modelCreditHoldMs, AI.creditHoldMs) / 60_000);
    const requestMax = minutes(Math.ceil(AI.modelRequestMs / 60_000));
    const docs = flat(readFileSync(join(production.dir, 'docs/ai-images.html'), 'utf8'));
    expect(docs).toContain(`An answer can take up to ${requestMax}`);
    expect(docs).toContain('A request does not stop when its client disconnects or times out');
    expect(docs).toContain('You find it in the AI images tab of your dashboard');
    expect(docs).toContain(`holds its credit until at most ${holdMax} after it started`);
    expect(docs).toContain('paused.reason credits_held');
    expect(docs).toContain(`background_id (optional) names a QR background drawn for your account in the last ${AI.backgroundTtlMs / 3_600_000} hours`);
    expect(docs).toContain('the waiting views do not make it themselves');
    expect(docs).not.toMatch(/being made at that moment|Time to draw one background|one of the waiting views makes it instead/);
    const api = flat(readFileSync(join(production.dir, 'docs/api.html'), 'utf8'));
    expect(api).toContain('With details.reason credits_held, your credits are held by your other AI image requests');
    expect(api).toContain('With details.reason cover_in_progress, another request is making the same cover');
    const yaml = readFileSync(join(production.dir, 'openapi.yaml'), 'utf8').replace(/\n\s+/g, ' ');
    expect(yaml).toContain(`Allow up to ${requestMax} for an answer.`);
    expect(yaml).toContain('details.held_until');
    // Round 4: a batch also pauses for a cover still in progress (src/ai/batches.ts COVER_IN_PROGRESS).
    expect(yaml).toContain('enum: [quota_exceeded, ai_credits_required, credits_held, cover_in_progress]');
    expect(yaml).toContain(`maxItems: ${AI.maxBulkItems}`);
    expect(yaml).not.toContain('held by its other AI images being made at that moment');
    // The QR FAQ no longer promises that the page can reuse the picture: it points to the API that can.
    // Round 4 (nit-2): only for a code made through the API, whose answer carries the id; this page shows none.
    const qrFaq = flat(html(production, 'tools/ai-qr-code-art.html'));
    expect(qrFaq).toContain('This page does not show the picture’s id, so a picture drawn here is not used again. A code made through the QR code API comes with the id of its picture, its background_id, with which the API can set another code on that picture until it is deleted.');
    expect(qrFaq).not.toContain('In that time, the QR code API can set another code on it');
    expect(qrFaq).not.toContain('so that you can make another code on it');
  });
});

describe('what production publishes about unpaid images, a stopped cover maker, reused backgrounds and a batch waiting for a cover (review round 4)', () => {
  // Since round 4 (the money lane) a cover or QR code is served from /i/ai/ and listed only once it is paid
  // (src/ai/storage.ts servedSql), and a batch also waits for, then pauses on, a cover still in progress
  // (src/ai/batches.ts COVER_IN_PROGRESS). The files deploy:production writes must say so, in production's words.
  const minutes = (count: number): string => `${count} minute${count === 1 ? '' : 's'}`;
  const flat = (page: string): string => text(page).replace(/ ([.,:;)])/g, '$1').replace(/\( /g, '(');

  it('in /docs/ai-images, the cover page FAQ and openapi.yaml', () => {
    const holdMax = minutes(Math.max(AI.modelCreditHoldMs, AI.creditHoldMs) / 60_000);
    const bulkWait = minutes(AI.bulkHeldCreditsWaitMs / 60_000);
    const hours = AI.backgroundTtlMs / 3_600_000;
    const docs = flat(readFileSync(join(production.dir, 'docs/ai-images.html'), 'utf8'));
    expect(docs).not.toContain('A cover is never served without its charge.');
    expect(docs).toContain('A cover is served, from this URL and from its /i/ai/ address, only once it is paid for: until then its /i/ai/ address answers 404 and the AI images tab of your dashboard does not list it.');
    expect(docs).toContain('A cover or QR code is served from its /i/ai/ address, and listed in the AI images tab of your dashboard, only once it is paid for.');
    expect(docs).toContain(`views get that 503 until at most ${holdMax} after that request started, and the credit it held stays held until then; the next view after that makes the cover, and it is charged once.`);
    expect(docs).toContain(`A cover that has waited this way for longer than about ${bulkWait} pauses the batch: paused_no_credits with paused.reason cover_in_progress`);
    expect(docs).toContain(`background_id (the background it shows; you can send it again until ${hours} hours after that background was first drawn: a background that is reused keeps the expiry it was drawn with)`);
    expect(docs).not.toMatch(/reusable for \d+ hours|free preview it came from/);
    const coverFaq = flat(html(production, 'tools/og-image-generator.html'));
    expect(coverFaq).toContain('This page does not show the background’s id, so a background drawn here is not used again.');
    expect(coverFaq).not.toContain('In that time, the cover API can make another cover on it');
    const yaml = readFileSync(join(production.dir, 'openapi.yaml'), 'utf8').replace(/\n\s+/g, ' ');
    expect(yaml).not.toContain('A cover is never served without its charge.');
    expect(yaml).toContain('A cover is served, here and at its /i/ai/ address, only once it is paid for: until then its /i/ai/ address answers 404 and the dashboard does not list it.');
    expect(yaml).toContain('paused.reason cover_in_progress');
    expect(yaml).not.toMatch(/reusable for \d+ hours|within \d+ hours to set another code/);
  });
});
