/**
 * Static-site build: site/pages + site/content -> site/dist, as flat .html files.
 *
 *   npm run build:site                     build site/dist
 *   SITE_PDF=on npm run build:site         the same, with the PDF pages and blocks (staging)
 *   SITE_FEATURES=pdf,toolkit npm run build:site   the same, with any list of features (FEATURES)
 *   npm run build:site -- --tokens         print every [[token]] and partial
 *   npm run build:site -- --check-golive   exit 1 while placeholders remain, while the production
 *                                          billing provider and its site wording disagree (goLiveBillingProblems),
 *                                          while wrangler would read wrangler.toml otherwise than these checks
 *                                          (wranglerConfigFileProblems, goLiveWranglerReadProblems), or while
 *                                          production has a Turnstile test site key (goLiveTurnstileProblems)
 *
 * No framework and no bundler: token expansion, marked and four small layouts.
 * Every number on the site comes from src/billing/plans.ts and src/config.ts,
 * so published prices and limits cannot drift from the enforced ones.
 *
 * Feature switches (FEATURES: pdf, batch, toolkit, linkcards, email, previews, integrations,
 * localpdf, apidocs, charts, ai, whop, office, signature), so a feature can be published on staging before production. SITE_FEATURES
 * is a comma list of the features to publish; SITE_PDF=on is the older spelling of "pdf". SITE_PDF must be "on", "off" or unset (= off), and SITE_FEATURES may
 * name only known features; anything else stops the build, so a typo cannot silently publish
 * the wrong site. "batch" and "toolkit" need "pdf" (their documents are PDFs, and their legal text
 * builds on that of PDFs), and "localpdf" needs "toolkit" or "apidocs" (siteFeatures()). "signature"
 * (the free email signature tool, which runs in the visitor's browser) needs no other feature and no
 * Worker switch; it is in deploy:staging, and in deploy:production since the ship of 2026-12-18.
 *   - Build settings (SETTINGS: ai-index from SITE_AI_INDEX, webrisk from SITE_WEB_RISK, ai-free-previews
 *     from SITE_AI_FREE_PREVIEWS) are "on" or off like SITE_PDF, take effect only together with the "ai"
 *     feature, and switch blocks and front matter like a feature: <!-- feature:webrisk --> ...
 *     <!-- /feature:webrisk -->, `updated.webrisk: ...`. Each is off when unset. deploy:staging sets
 *     SITE_AI_FREE_PREVIEWS=on (staging has its Turnstile keys); deploy:production sets all three itself.
 *     npm run build:site, npm run dev and npm test build without "ai" unless SITE_FEATURES is exported, so
 *     the settings change nothing there; a local build with "ai" and without SITE_AI_FREE_PREVIEWS=on prints
 *     the wording without free previews. The tests in tests/node build each deployment with the settings
 *     of its package.json script.
 *   - Since a setting is off in every build without "ai", a no-ai-free-previews block in a page that every
 *     build publishes would print in those builds too. Wording for "ai on, free previews off" there goes in
 *     a partial (site/partials/ai-cover-cta.html, ...) that the page includes inside its feature:ai block:
 *     a partial's own blocks are applied when it is loaded, so its no-ai-free-previews block holds only
 *     where the page's feature:ai block keeps the include. The AI pages themselves (`feature: ai` in front
 *     matter) use both kinds of block directly, front matter lines included.
 *   - `noindex: true` in front matter keeps a page out of sitemap.xml and marks it noindex in every
 *     build; `noindex: <switch>` does so in the builds where that switch holds, so the AI tool pages
 *     and /docs/ai-images carry `noindex: no-ai-index` (noindex until SITE_AI_INDEX=on).
 *   - A page or Markdown file with `feature: pdf` in its front matter is built only when
 *     SITE_PDF is "on" (`feature: no-pdf`: only when it is off). A page that is not built is
 *     also absent from sitemap.xml and the docs navigation, which are made from built pages.
 *   - In any page, Markdown file, partial or layout, <!-- feature:pdf --> ... <!-- /feature:pdf -->
 *     is kept only when on, <!-- feature:no-pdf --> ... <!-- /feature:no-pdf --> only when off.
 *     The markers never reach the output. A marker alone on its line takes the line with it,
 *     so a block can sit between Markdown table rows or list items. Blocks do not nest.
 *   - openapi.yaml uses the same blocks as YAML comment lines (# feature:pdf ... # /feature:pdf):
 *     the copy in the repository describes everything, the published copy only what is switched on.
 *   - site/public files listed in FEATURE_PUBLIC_FILES are copied only when their feature is on.
 *   - The browser scripts (every .js file under site/public/assets/js, except the generated vendor/ bundles) use the
 *     same blocks as whole comment lines: a line "// feature:whop" opens one and "// /feature:whop" closes
 *     it (publishedPublicFile()). As in YAML, a marker takes its line with it, so a script with only
 *     whole-line blocks is published byte for byte as it was before the blocks were added. The
 *     repository copy must stay a working module with every block in it, because tests/node imports it
 *     as it is: write only positive blocks (feature:x) that add whole lines, never no-x blocks, which
 *     would put both versions of a line into that copy. Page links hash the published bytes
 *     (versionAssetLinks()), so each build's ?v= follows its own copy of a script.
 *   - `image: /assets/img/<name>.png` in a page's front matter is the page's social image (og:image and
 *     twitter:image, the {{image}} slot of site/layouts/base.html) instead of /assets/img/og.png, the
 *     image of every other page. The file must be in site/public; the home page has its own (og-home.png,
 *     rendered by scripts/render-samples.mjs like og.png).
 *   - `styles: name` in a page's front matter adds /assets/css/name.css (comma list) at the start of
 *     the page's body, for a stylesheet that only that feature's pages load, so it can stay out of
 *     other builds. It is not in <head> because site/layouts/base.html is copied by the Worker's own
 *     pages (src/batch/verify-page.ts); a stylesheet link in the body is valid HTML and blocks
 *     rendering of what follows it, so the page does not flash unstyled.
 *   - A docs page whose front matter also has `unlaunched: <notice>` documents an API that may not be
 *     switched on yet. It is built with its own feature as usual, and also with "apidocs" while its
 *     feature is off: then the notice (inline Markdown, [[tokens]] allowed) opens the page, the page is
 *     noindex, out of sitemap.xml and out of the docs navigation, and every link of the page to a page
 *     this build does not publish, or to an anchor the target does not have, is printed as plain text.
 *   - assets/partials/footer.html is the footer of this build as every page prints it, for pages the
 *     Worker renders (src/batch/verify-page.ts reads it through env.ASSETS).
 *   - The home page's tool grid ([[> tool-grid]], [[> tool-chips]]) is made from site/tools.catalog.ts by
 *     scripts/tools-site.ts: a tile for each tool whose features are on and whose page this build
 *     publishes as launched (launchedUrls()), so never for a page built only through "apidocs". Its
 *     "Featured" slot shows the tool named by "featuredTool" in site.config.json (default "card-builder").
 *     A deploy build (the feature set of deploy:staging or deploy:production, isDeployBuild()) stops when
 *     that is not a tool it lists; any other build shows the default instead, with a note, and stops only
 *     on an id that is no tool at all. [[> tool-itemlist]] is the schema.org ItemList (JSON-LD) of the
 *     same tiles; [[> tool-pdf-word]] and [[> tool-pdfs-word]] name PDFs where a PDF tile is printed.
 *
 * Legal pages print "Last updated" from legalUpdated in site.config.json. A legal page whose wording
 * changed later than that can say when in its front matter: `updated: YYYY-MM-DD` for its text in
 * every build, and `updated.<feature>: YYYY-MM-DD` (`updated.batch`, `updated.no-pdf`, ...) for text
 * that only a build with that feature switch prints. The page's "Last updated" line and its
 * [[legal.updated]] / [[legal.updatedIso]] tokens show the latest of legalUpdated and the dates that
 * apply to this build, so raising legalUpdated (GO-LIVE.md sections 10 and 11c) dates every legal page
 * on its own and needs no change here. Each date must be a real day and each feature a known one,
 * on a `layout: legal` page only; anything else stops the build.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Marked, Renderer, type Tokens } from 'marked';
import { PLANS, PLAN_ORDER, TOPUP, formatCount, formatUsd, type Plan } from '../src/billing/plans';
import { AUTH, BATCH, CHARTS, DAY_MS, EMAIL_FIELDS, FORMATS, HTTP_CACHE, LIMITS, LOCAL_PDF, OFFICE, PDF, RATE_LIMITS, SIZES, pdfUnits, type PdfFormat, type RateLimitName } from '../src/config';
import { PDF_TEMPLATES, type PdfStarterTemplate } from '../src/pdf/templates';
import { STARTER_TEMPLATES as RENDER_TEMPLATES } from '../src/render/templates';
import { aiPartials, aiSiteTokens } from './ai-site-tokens';
import { chartsSiteTokens } from './charts-site-tokens';
import { tomlStringAssignment, tomlTableName, unreadVarProblems, wranglerConfigFileProblems, wranglerVarProblems } from './deploy3-guard';
import { emailSiteTokens } from './email-site-tokens';
import { previewsSiteTokens } from './previews-site-tokens';
import { signatureSiteTokens } from './signature-site-tokens';
import { DEFAULT_FEATURED_TOOL, toolPartials } from './tools-site';
import { rateLimitText, v3SiteTokens } from './v3-site-tokens';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const KB = 1024;
const MB = 1024 * 1024;

export interface BuildOptions {
  /** Holds site.config.json, layouts/, partials/, pages/ and public/. Default: <repo>/site. */
  siteDir?: string;
  /** Markdown root. Default: <siteDir>/content. */
  contentDir?: string;
  /** Default: <siteDir>/dist. */
  outDir?: string;
  /** Source of SITE_URL / SITE_LEGAL_NAME / SITE_LEGAL_ADDRESS. Default: process.env. */
  env?: Record<string, string | undefined>;
  /** Build date (footer year). Default: now. */
  now?: Date;
}

export interface SiteConfig {
  name: string;
  url: string;
  supportEmail: string;
  legalName: string;
  legalAddress: string;
  /** Town, district and country, for the one-line seller notice in the footer. */
  legalLocality: string;
  legalUpdated: string;
  governingLaw: string;
  /**
   * The id of the tool in the home page's "Featured" slot (site/tools.catalog.ts). Optional in
   * site.config.json, default "card-builder" (DEFAULT_FEATURED_TOOL). A deploy build stops unless it is a
   * tool that build lists; any other build shows the default instead (scripts/tools-site.ts featuredToolFor(),
   * isDeployBuild()). Changing it takes an edit and a redeploy.
   */
  featuredTool: string;
}

export interface RenderedPage {
  /** Repo-relative source file, for error messages and reports. */
  source: string;
  /** Path inside the output directory, e.g. "docs/quickstart.html". */
  outPath: string;
  /** Extensionless public path, e.g. "/docs/quickstart" ("/" for the landing page). */
  url: string;
  /** False for pages kept out of sitemap.xml and marked noindex. */
  indexed: boolean;
  html: string;
}

export interface RenderedSite {
  config: SiteConfig;
  /** The feature switches this build was made with. */
  features: SiteFeatures;
  /** The build settings this build was made with (SETTINGS), each already false without the "ai" feature. */
  settings: SiteSettings;
  pages: RenderedPage[];
  sitemap: string;
  /** openapi.yaml as published: the repository copy with the feature blocks applied. */
  openapi: string;
  /**
   * The site footer exactly as every page of this build prints it (site/partials/footer.html with
   * this build's feature blocks and tokens), published as FOOTER_ASSET for pages the Worker renders.
   * Null when the site has no footer partial.
   */
  footer: string | null;
}

/** Where the build publishes the footer of its pages; src/batch/verify-page.ts reads it from env.ASSETS. */
export const FOOTER_ASSET = 'assets/partials/footer.html';

export interface TokenListing {
  tokens: Record<string, string>;
  partials: string[];
}

export interface Placeholder {
  value: string;
  /** Output files that display it. */
  pages: string[];
}

type Layout = 'site' | 'page' | 'doc' | 'legal';

interface Paths {
  siteDir: string;
  contentDir: string;
  outDir: string;
}

interface TokenContext {
  tokens: Record<string, string>;
  /** legalUpdated of site.config.json: the date legal pages show unless their front matter has a later one. */
  legalUpdated: string;
  /** Token names whose value is still a config placeholder. */
  placeholders: Set<string>;
  /** Partial name -> source (file partials may contain tokens and other partials). */
  partials: Record<string, string>;
  features: SiteFeatures;
  /** The features and the build settings together: what feature blocks, `updated.<x>` and `noindex: <x>` read. */
  switches: SiteSwitches;
}

interface PageSource {
  source: string;
  outPath: string;
  url: string;
  layout: Layout;
  title: string;
  description: string;
  nav: string;
  order: number;
  indexed: boolean;
  scripts: string[];
  /** Extra stylesheets (front matter `styles:`), loaded after site.css. */
  styles: string[];
  /** The social image's path (front matter `image:`; DEFAULT_SOCIAL_IMAGE when it has none). */
  image: string;
  content: string;
  /** The page's "Last updated" date in this build, YYYY-MM-DD: legalUpdated, or a later one of its front matter (pageUpdated()). */
  updated: string;
  /**
   * True for a page with an `unlaunched` notice that this build publishes only through "apidocs",
   * its own feature being off: the notice opens it, and it stays out of the sitemap and docs navigation.
   */
  unlaunched: boolean;
}

// ------------------------------------------------------------------ config

const CONFIG_KEYS = ['name', 'url', 'supportEmail', 'legalName', 'legalAddress', 'legalLocality', 'legalUpdated', 'governingLaw'] as const;

const ENV_OVERRIDES: Partial<Record<keyof SiteConfig, string>> = {
  url: 'SITE_URL',
  legalName: 'SITE_LEGAL_NAME',
  legalAddress: 'SITE_LEGAL_ADDRESS',
  legalLocality: 'SITE_LEGAL_LOCALITY',
};

/** A real calendar date written YYYY-MM-DD (not 2026-02-30). */
function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
}

/** LEGAL_NAME, LEGAL_ADDRESS, ...: an ALL_CAPS_WITH_UNDERSCORES value has not been filled in. */
const isPlaceholder = (value: string): boolean => /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+$/.test(value);

function resolvePaths(options: BuildOptions): Paths {
  const siteDir = options.siteDir ?? join(ROOT, 'site');
  return {
    siteDir,
    contentDir: options.contentDir ?? join(siteDir, 'content'),
    outDir: options.outDir ?? join(siteDir, 'dist'),
  };
}

const display = (file: string): string => relative(ROOT, file).split('\\').join('/');

function loadConfig(file: string, env: Record<string, string | undefined>): SiteConfig {
  const raw = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  const config = {} as SiteConfig;
  for (const key of CONFIG_KEYS) {
    const envName = ENV_OVERRIDES[key];
    const value = (envName ? env[envName]?.trim() : '') || raw[key];
    if (typeof value !== 'string' || value.trim() === '') {
      throw new Error(`${display(file)}: "${key}" must be a non-empty string`);
    }
    config[key] = value.trim();
  }
  if (!isIsoDate(config.legalUpdated)) {
    throw new Error(`${display(file)}: "legalUpdated" must be a YYYY-MM-DD date`);
  }
  const featured = raw.featuredTool ?? DEFAULT_FEATURED_TOOL;
  if (typeof featured !== 'string' || featured.trim() === '') throw new Error(`${display(file)}: "featuredTool" must be the id of a tool (site/tools.catalog.ts), or left out`);
  config.featuredTool = featured.trim();
  // Origin only: every page appends its own path.
  config.url = new URL(config.url).origin;
  return config;
}

// ------------------------------------------------------------------ feature switches

/**
 * pdf: PDFs (POST /v1/pdf, the PDF tools). batch: bulk documents and certificate verification.
 * toolkit: the PDF toolkit API (and what the in-browser pages say about it). linkcards: cards
 * from links. email: personalized email images. previews: the one-app link preview pages and the
 * tool hub. integrations: the Zapier, Make and n8n docs page. localpdf: the in-browser Merge PDF and
 * Image to PDF pages, which need no server feature. apidocs: the docs pages with an `unlaunched`
 * notice, published with that notice while their own feature is off. charts: chart images, the four
 * free chart maker pages and /docs/charts (Worker switch CHARTS_ENABLED); it has no `unlaunched`
 * page, so a build without it has no trace of charts. ai: the AI image tools (/tools/og-image-generator,
 * /tools/bulk-blog-covers, /tools/ai-qr-code-art, the game pages /tools/roblox-thumbnail-maker and
 * /tools/fortnite-thumbnail-maker, the Roblox clothing maker /tools/roblox-clothing-maker and its free page of blank
 * templates /tools/roblox-shirt-template), /docs/ai-images and their legal text (Worker switch
 * AI_ENABLED); it has no `unlaunched` page either, so a build without it has no trace of the AI tools.
 * whop: the deployment sells through Whop (Worker setting BILLING_PROVIDER "whop"): the pricing page,
 * home page, footer, terms, privacy and refund policies name Whop as the payment processor instead of
 * Paddle as the Merchant of Record, and the browser scripts carry the Whop checkout (their
 * `// feature:whop` lines). A build without it is the Paddle site, byte for byte as before the switch
 * existed; tests/node/whop-site.test.ts checks that each deployment's build matches its
 * BILLING_PROVIDER in wrangler.toml.
 * office: office files to PDF (Worker switch OFFICE_ENABLED, src/office): the three tool pages /tools/word-to-pdf,
 * /tools/excel-to-pdf and /tools/powerpoint-to-pdf with their one page script and stylesheet, their home page tiles (one
 * per page since the owner's report of 2026-12-12) and their privacy text. In deploy:staging since 2026-12-10 and in deploy:production since the ship of 2026-12-12 (the
 * owner: "Approved for production, Office ON"); a build without it has no trace of them.
 * signature: the free email signature tool /tools/email-signature-generator, which runs in the visitor's browser and
 * needs no server feature (no Worker switch, no route): its page, its ten page scripts, its stylesheet and its two
 * browser bundles (SIGNATURE_HTML_BUNDLE, SIGNATURE_PNG_BUNDLE), its home page tile and, in a build that also has
 * "previews", its entry on the tool hub. It depends on no other feature. In deploy:staging, and in deploy:production
 * since the ship of 2026-12-18 (the owner: "Everything looks ok, deploy it"); a build without it has no trace of the tool.
 */
export const FEATURES = ['pdf', 'batch', 'toolkit', 'linkcards', 'email', 'previews', 'integrations', 'localpdf', 'apidocs', 'charts', 'ai', 'whop', 'office', 'signature'] as const;
export type Feature = (typeof FEATURES)[number];
export type SiteFeatures = Record<Feature, boolean>;

/**
 * Build settings that are not features, each read from its environment variable: "on" turns it on,
 * "off" or unset leaves it off, anything else stops the build. All three belong to the AI tools and count
 * only in a build with the "ai" feature (siteSettings()), so a value left exported in the shell
 * changes nothing in a build without them.
 *   ai-index  SITE_AI_INDEX: the three AI tool pages and /docs/ai-images are indexed and listed in
 *             sitemap.xml. Off (the default): they carry noindex and stay out of the sitemap (their
 *             `noindex: no-ai-index`).
 *   webrisk   SITE_WEB_RISK: the privacy policy says that QR code destinations are also checked with
 *             Google Web Risk (its feature:webrisk blocks). Turn it on only when the Worker has
 *             WEB_RISK_API_KEY, which is what makes the Worker ask Web Risk.
 *   ai-free-previews  SITE_AI_FREE_PREVIEWS: the site offers free AI previews without an account (the
 *             feature:ai-free-previews blocks), and the three AI tools are labelled "Free + credits" on the
 *             home page (site/tools.catalog.ts `freeNeeds`). Turn it on only when the Worker has both
 *             TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY: without them every free preview answers 503
 *             (src/ai/limits.ts freePreviewsReady). Off (the default): every AI image is described as
 *             needing an account and a credit (the feature:no-ai-free-previews blocks), and the AI tools
 *             are labelled "Credits", so the "Free only" chip leaves them out. On the pages, the browser
 *             scripts also follow GET /api/config ai.free_previews, for a deployment built with it on
 *             whose Turnstile keys are missing.
 */
export const SETTINGS = { 'ai-index': 'SITE_AI_INDEX', webrisk: 'SITE_WEB_RISK', 'ai-free-previews': 'SITE_AI_FREE_PREVIEWS' } as const;
export type Setting = keyof typeof SETTINGS;
export type SiteSettings = Record<Setting, boolean>;
/** Everything a feature block, an `updated.<x>` date or a `noindex: <x>` can name. */
export type SiteSwitches = SiteFeatures & SiteSettings;
const SWITCH_NAMES: readonly string[] = [...FEATURES, ...Object.keys(SETTINGS)];

/** The build settings (SETTINGS) of this build. Each is false in a build without the "ai" feature. */
export function siteSettings(env: Record<string, string | undefined>, features: SiteFeatures): SiteSettings {
  const settings = {} as SiteSettings;
  for (const [setting, variable] of Object.entries(SETTINGS) as Array<[Setting, string]>) {
    const value = (env[variable] ?? '').trim();
    if (value !== '' && value !== 'on' && value !== 'off') throw new Error(`${variable} must be "on" or "off" (or unset), not "${value}"`);
    settings[setting] = value === 'on' && features.ai;
  }
  return settings;
}

/** The in-browser PDF engine, written by scripts/build-browser-bundles.mts before this build runs. */
export const LOCAL_PDF_BUNDLE = 'assets/js/vendor/pdf-local.js';
/**
 * The two engines of the email signature tool, written by scripts/build-browser-bundles.mts like the one above: the
 * one that reads and cleans the HTML of an existing signature, and the one that writes smaller PNG pictures. The page
 * loads each with import() only when it is first needed.
 */
export const SIGNATURE_HTML_BUNDLE = 'assets/js/vendor/signature-html.js';
export const SIGNATURE_PNG_BUNDLE = 'assets/js/vendor/signature-png.js';

/** site/public files that exist only for a feature (everything else is always copied). */
const FEATURE_PUBLIC_FILES: Readonly<Record<string, Feature>> = {
  'assets/js/pdf-tools.js': 'pdf',
  // The three office-to-PDF pages share one script and one stylesheet.
  'assets/js/office-pdf.js': 'office',
  'assets/css/office-pdf.css': 'office',
  // /tools/merge-pdf and /tools/image-to-pdf: they run in the browser and need no API, so they
  // have their own feature; what they say about the PDF toolkit API sits in toolkit blocks.
  'assets/js/local-files.js': 'localpdf',
  'assets/js/merge-pdf.js': 'localpdf',
  'assets/js/image-to-pdf.js': 'localpdf',
  [LOCAL_PDF_BUNDLE]: 'localpdf',
  // The one-app link preview pages.
  'assets/js/og-platform.js': 'previews',
  'assets/css/og-platform.css': 'previews',
  // The dashboard's Bulk documents tab: the dashboard imports it only when the API says batches are on.
  'assets/js/dashboard/bulk.js': 'batch',
  'assets/js/dashboard/bulk-helpers.js': 'batch',
  'assets/js/dashboard/csv.js': 'batch',
  'assets/css/dashboard-bulk.css': 'batch',
  // The four chart maker pages (/tools/chart-maker and the pie, bar and line pages).
  'assets/js/chart-maker.js': 'charts',
  'assets/css/chart-maker.css': 'charts',
  // The AI image tool pages: the shared module and one script per page (ai-game.js: both game pages).
  'assets/js/ai-tools.js': 'ai',
  'assets/js/ai-cover.js': 'ai',
  'assets/js/ai-qr.js': 'ai',
  'assets/js/ai-bulk.js': 'ai',
  'assets/js/ai-game.js': 'ai',
  // The Roblox clothing maker (round 2 of 2026-12-10) and the blank templates of its free page.
  'assets/js/ai-clothing.js': 'ai',
  'assets/img/roblox/shirt-template.png': 'ai',
  'assets/img/roblox/pants-template.png': 'ai',
  'assets/css/ai-tools.css': 'ai',
  // The dashboard's AI images tab: the dashboard imports it only when the API says AI images are on.
  'assets/js/dashboard/ai.js': 'ai',
  'assets/css/dashboard-ai.css': 'ai',
  // Real outputs made on staging on 28 Nov 2026, shown in the examples of the three AI tool pages.
  'assets/img/ai/cover-circuits.jpg': 'ai',
  'assets/img/ai/cover-prisms.jpg': 'ai',
  'assets/img/ai/cover-watercolor.jpg': 'ai',
  'assets/img/ai/cover-tiles.jpg': 'ai',
  'assets/img/ai/header-garlic.jpg': 'ai',
  'assets/img/ai/header-coastal.jpg': 'ai',
  'assets/img/ai/header-snow.jpg': 'ai',
  'assets/img/ai/qr-tools.jpg': 'ai',
  'assets/img/ai/qr-pricing.jpg': 'ai',
  'assets/img/ai/qr-docs.jpg': 'ai',
  // The email signature tool (/tools/email-signature-generator): its page script and the modules it imports (the
  // generated icon data among them), its stylesheet, its two browser bundles and the licences of its icons and flags.
  // Fifteen files, and its flags (FEATURE_PUBLIC_PREFIXES); none is in a build without the feature.
  'assets/js/signature.js': 'signature',
  'assets/js/signature-core.js': 'signature',
  'assets/js/signature-meter.js': 'signature',
  'assets/js/signature-lint.js': 'signature',
  'assets/js/signature-images.js': 'signature',
  'assets/js/signature-look.js': 'signature',
  'assets/js/signature-shrink.js': 'signature',
  'assets/js/signature-clipboard.js': 'signature',
  'assets/js/signature-guides.js': 'signature',
  'assets/js/signature-messages.js': 'signature',
  'assets/js/signature-icon-data.js': 'signature',
  'assets/css/signature.css': 'signature',
  [SIGNATURE_HTML_BUNDLE]: 'signature',
  [SIGNATURE_PNG_BUNDLE]: 'signature',
  'assets/signature-licences.txt': 'signature',
};

/** site/public folders that exist only for a feature: every file under the prefix, unless FEATURE_PUBLIC_FILES names it. */
const FEATURE_PUBLIC_PREFIXES: ReadonlyArray<[string, Feature]> = [
  // The flags of the email signature tool (scripts/build-signature-icons.ts): 2x PNGs that sent emails point at, so a
  // file under a version folder never changes once published (spec-round2.md 1.1).
  ['assets/signature-flags/', 'signature'],
];

/** The feature a site/public file is published with, or undefined when every build publishes it. */
export function publicFileFeature(file: string): Feature | undefined {
  return FEATURE_PUBLIC_FILES[file] ?? FEATURE_PUBLIC_PREFIXES.find(([prefix]) => file.startsWith(prefix))?.[1];
}

/**
 * Which features this build publishes: the names in SITE_FEATURES ("pdf,toolkit"), and "pdf"
 * also for SITE_PDF=on. Anything but "on", "off" or unset in SITE_PDF, an unknown name in
 * SITE_FEATURES, "batch" or "toolkit" without "pdf", or "localpdf" without "toolkit" or
 * "apidocs", stops the build.
 */
export function siteFeatures(env: Record<string, string | undefined>): SiteFeatures {
  const features = Object.fromEntries(FEATURES.map((feature) => [feature, false])) as SiteFeatures;
  const pdf = (env.SITE_PDF ?? '').trim();
  if (pdf !== '' && pdf !== 'on' && pdf !== 'off') throw new Error(`SITE_PDF must be "on" or "off" (or unset), not "${pdf}"`);
  if (pdf === 'on') features.pdf = true;
  for (const name of (env.SITE_FEATURES ?? '').split(',').map((part) => part.trim()).filter(Boolean)) {
    if (!(FEATURES as readonly string[]).includes(name)) throw new Error(`SITE_FEATURES names an unknown feature "${name}" (known: ${FEATURES.join(', ')})`);
    features[name as Feature] = true;
  }
  // Bulk documents and the PDF toolkit make PDF documents, and their text builds on that of PDFs:
  // the terms' section 4a hands a reported record to the counterfeit rule of section 4, and the
  // toolkit's results "stored like your other documents" lean on section 5's "images and other
  // files", both PDF text. GO-LIVE.md section 11c ("Needs first") turns them on only after PDFs.
  for (const feature of ['batch', 'toolkit'] as const) {
    if (features[feature] && !features.pdf) {
      throw new Error(`SITE_FEATURES: "${feature}" needs "pdf" too (SITE_PDF=on, or "pdf" in SITE_FEATURES): it makes PDFs, and GO-LIVE.md section 11c ("Needs first") turns it on only after PDF documents`);
    }
  }
  // The in-browser tools are published together with /docs/pdf-tools, the docs of the API that does
  // the same (and links back to them), which only these publish.
  if (features.localpdf && !features.toolkit && !features.apidocs) {
    throw new Error('SITE_FEATURES: "localpdf" needs "toolkit" or "apidocs" too, which publish /docs/pdf-tools, the docs of the API the in-browser tools stand for');
  }
  return features;
}

interface FeatureSwitch {
  /** A feature, or a build setting (SETTINGS). */
  feature: Feature | Setting;
  /** true for "pdf" (kept when on), false for "no-pdf" (kept when off). */
  when: boolean;
}

function parseSwitch(name: string, where: string): FeatureSwitch {
  const negated = name.startsWith('no-');
  const feature = negated ? name.slice('no-'.length) : name;
  if (!SWITCH_NAMES.includes(feature)) {
    throw new Error(`${where}: unknown feature "${name}" (known: ${SWITCH_NAMES.flatMap((known) => [known, `no-${known}`]).join(', ')})`);
  }
  return { feature: feature as Feature | Setting, when: !negated };
}

/** Switches a caller leaves out (a build setting, when only features are given) are off. */
type Switches = Readonly<Partial<SiteSwitches>>;

const switchedOn = (rule: FeatureSwitch, switches: Switches): boolean => (switches[rule.feature] ?? false) === rule.when;

/**
 * A marker: <!-- feature:x --> or <!-- /feature:x --> in HTML and Markdown; a whole "# feature:x" comment
 * line in YAML; a whole "// feature:x" comment line in a browser script.
 */
const FEATURE_MARKERS = {
  html: /<!--[ \t]*(\/?)feature:([a-z][a-z0-9-]*)[ \t]*-->/g,
  yaml: /^[ \t]*#[ \t]*(\/?)feature:([a-z][a-z0-9-]*)[ \t]*\r?$/gm,
  js: /^[ \t]*\/\/[ \t]*(\/?)feature:([a-z][a-z0-9-]*)[ \t]*\r?$/gm,
} as const;

/** Anything that still looks like a marker after the real ones are gone is a typo, not a comment to publish. */
const STRAY_MARKERS = {
  html: /<!--[^>]*?\bfeature\s*:/,
  yaml: /^[ \t]*#[ \t]*\/?feature\s*:/m,
  js: /^[ \t]*\/\/[ \t]*\/?feature\s*:/m,
} as const;

type BlockSyntax = keyof typeof FEATURE_MARKERS;

const lineOf = (text: string, index: number): number => text.slice(0, index).split('\n').length;

/** Removes [start, end); when that leaves its line blank, the whole line goes, so no empty line splits a Markdown block. */
function removeRange(text: string, start: number, end: number): string {
  const lineStart = text.lastIndexOf('\n', start - 1) + 1;
  const newline = text.indexOf('\n', end);
  const lineEnd = newline < 0 ? text.length : newline;
  const blank = text.slice(lineStart, start).trim() === '' && text.slice(end, lineEnd).trim() === '';
  return blank ? text.slice(0, lineStart) + text.slice(newline < 0 ? text.length : newline + 1) : text.slice(0, start) + text.slice(end);
}

/**
 * Keeps or drops the feature blocks of one source file (see the header of this file).
 * Throws, naming the file and line, on an unknown feature, a nested, unclosed or
 * mismatched block, and on anything left over that looks like a marker.
 */
export function applyFeatureBlocks(text: string, features: Switches, file: string, syntax: BlockSyntax = 'html'): string {
  // Real markers blanked out (positions kept), whatever still looks like one is a typo.
  const masked = text.replace(FEATURE_MARKERS[syntax], (marker) => ' '.repeat(marker.length));
  const stray = STRAY_MARKERS[syntax].exec(masked);
  if (stray) throw new Error(`${file}:${lineOf(text, stray.index)}: malformed feature marker (write <!-- feature:pdf -->, # feature:pdf or // feature:pdf exactly)`);

  const ranges: Array<[start: number, end: number]> = [];
  let open: { name: string; rule: FeatureSwitch; start: number; end: number } | null = null;
  for (const match of text.matchAll(FEATURE_MARKERS[syntax])) {
    const name = match[2] ?? '';
    const start = match.index;
    const end = start + match[0].length;
    const where = `${file}:${lineOf(text, start)}`;
    if (match[1] !== '/') {
      if (open) throw new Error(`${where}: feature:${name} opens inside feature:${open.name}; feature blocks do not nest`);
      const rule = parseSwitch(name, where);
      // The repository copy of a script runs with every block in it (see the header of this file).
      if (syntax === 'js' && !rule.when) throw new Error(`${where}: a browser script takes only feature:x blocks that add lines, not feature:${name}`);
      open = { name, rule, start, end };
      continue;
    }
    if (!open) throw new Error(`${where}: /feature:${name} closes a block that was never opened`);
    if (open.name !== name) throw new Error(`${where}: /feature:${name} closes feature:${open.name}`);
    if (switchedOn(open.rule, features)) ranges.push([open.start, open.end], [start, end]);
    else ranges.push([open.start, end]);
    open = null;
  }
  if (open) throw new Error(`${file}:${lineOf(text, open.start)}: feature:${open.name} is never closed`);
  // From the end, so every earlier position stays valid.
  let out = text;
  for (const [start, end] of ranges.reverse()) out = removeRange(out, start, end);
  return out;
}

// ------------------------------------------------------------------ tokens

const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const longDate = (iso: string): string =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

function planTokens(plan: Plan): Record<string, string> {
  const prefix = `plan.${plan.id}`;
  return {
    [`${prefix}.name`]: plan.name,
    [`${prefix}.price`]: formatUsd(plan.priceUsd),
    [`${prefix}.images`]: formatCount(plan.monthlyImages),
    [`${prefix}.cacheDays`]: String(plan.cacheDays),
    [`${prefix}.fontFiles`]: String(plan.fonts.maxFiles),
    [`${prefix}.fontMb`]: String(plan.fonts.maxBytesPerFile / MB),
    [`${prefix}.support`]: plan.support,
    // Free has no Paddle product; say so instead of leaving the token undefined.
    [`${prefix}.paddleName`]: plan.paddleProductName ?? '(no Paddle product)',
  };
}

/** "Free", "Starter and Pro", "Free, Starter and Pro". */
const nameList = (names: string[]): string => (names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/**
 * Who can buy the top-up and what it does not change, in words, from `topUps` and `watermark` of
 * each plan (src/billing/plans.ts). The pages print these tokens instead of naming plans by hand,
 * so the site follows a change of the plans:
 *   topup.plans          "every plan, Free included" when every plan can buy one, otherwise the
 *                        names of the plans that can ("Starter and Pro"). Reads after "On" and "on".
 *   topup.keepsPlan      a top-up adds images and does not change the plan; names the plans whose
 *                        output keeps its watermark (the Free plan). With `pdf` it names the one
 *                        exception the owner approved on 2026-12-01 (option B): while the account
 *                        holds top-up images, its PDFs are not paused by the free brake
 *                        (src/pdf/service.ts preRenderChecks). A build without PDFs does not mention them. With
 *                        `batch` it also names the "Preview row 1" check of the Bulk documents tab, which the free PDF
 *                        tool makes and so stays under the brake (the owner's wording of 2026-12-04, matching the
 *                        terms' Top-up line); a build without bulk documents prints the sentence without it. With
 *                        `ai` it says that a Roblox shirt or pants template has no watermark (the owner's decision 1 of
 *                        2026-12-10: no mark on clothing; src/ai/compose.ts composeClothing).
 *   topup.keepsPlanShort the same in one short sentence (approved on 2026-12-01 too).
 */
function topUpTokens(pdf: boolean, batch: boolean, ai: boolean): Record<string, string> {
  const plans = PLAN_ORDER.map((id) => PLANS[id]);
  const buyers = plans.filter((plan) => plan.topUps);
  if (buyers.length === 0) throw new Error('src/billing/plans.ts: no plan can buy the top-up, but the site describes one');
  const free = buyers.filter((plan) => plan.priceUsd === 0).map((plan) => plan.name);
  const everyPlan = free.length > 0 ? `every plan, ${nameList(free)} included` : 'every plan';
  const marked = nameList(buyers.filter((plan) => plan.watermark).map((plan) => plan.name));
  const adds = 'A top-up adds images: it is not a subscription and it does not change your plan.';
  const stays = "the plan's cache time, fonts and other limits stay the same";
  const bulkPreview = ', apart from the "Preview row 1" check in the Bulk documents tab of your dashboard, which the free PDF tool makes';
  const brakeException = `, except one: while you hold top-up images, your PDFs are not paused by the daily brake on free PDF rendering${batch ? bulkPreview : ''}`;
  return {
    'topup.plans': buyers.length === plans.length ? everyPlan : nameList(buyers.map((plan) => plan.name)),
    'topup.keepsPlan': marked
      ? `${adds} On ${marked}, what you make with top-up images still carries the watermark${ai ? ' (a Roblox shirt or pants template has none)' : ''}, and ${stays}${pdf ? brakeException : ''}.`
      : adds,
    'topup.keepsPlanShort': marked
      ? `A top-up adds images: it does not change your plan, and on ${marked} the watermark stays.`
      : 'A top-up adds images: it does not change your plan.',
  };
}

/** A byte limit in KB or MB as the site prints it: "256", "1.5". */
const inUnits = (bytes: number, unit: number): string => String(Math.round((bytes / unit) * 100) / 100);

/** A template's sample as one JSON value, for the free tools' "Fill in an example" button. */
function pdfSampleJson(id: PdfStarterTemplate['id']): string {
  const template = PDF_TEMPLATES.find((candidate) => candidate.id === id);
  if (!template) throw new Error(`src/pdf/templates exports no "${id}" template`);
  return JSON.stringify(template.sample);
}

/**
 * How long a PDF request waits for an identical one that is making the same PDF:
 * PDF_DUPLICATE_WAIT_MS in src/pdf/service.ts, one browser call (CALL_TIMEOUT_MS in
 * src/pdf/render.ts) plus 15 s. Those modules do not load outside the Worker, so the formula is
 * repeated here; tests/node/pdf-site.test.ts checks that both still read this way.
 */
function pdfDuplicateWaitMs(): number {
  return pdfCallTimeoutMs() + 15_000;
}

/**
 * The longest a browser call is waited for, CALL_TIMEOUT_MS in src/pdf/render.ts, repeated here like
 * pdfDuplicateWaitMs: what a render holds of the day's PDF browser time while it runs (src/pdf/guard.ts).
 */
function pdfCallTimeoutMs(): number {
  return 2 * PDF.renderTimeoutMs + 15_000;
}

/**
 * The day's PDF browser time in words (PDF.maxBrowserMsPerDay, the owner's decision of 2026-12-01): "15 minutes on Free
 * (also with top-up images), 60 on Starter and 180 on Pro".
 */
export function browserMinutesPerDayText(budget: { readonly free: number; readonly starter: number; readonly pro: number }): string {
  const minutes = (ms: number): string => formatCount(ms / 60_000);
  return `${minutes(budget.free)} minutes on ${PLANS.free.name} (also with top-up images), ${minutes(budget.starter)} on ${PLANS.starter.name} and ${minutes(budget.pro)} on ${PLANS.pro.name}`;
}

/** The same for the signed links of all of an account's sites (PDF.maxSignedBrowserMsPerDay): "15 minutes on Free and 60 on Starter and Pro". */
export function signedBrowserMinutesPerDayText(budget: { readonly free: number; readonly paid: number }): string {
  const minutes = (ms: number): string => formatCount(ms / 60_000);
  if (budget.free === budget.paid) return `${minutes(budget.free)} minutes on every plan`;
  return `${minutes(budget.free)} minutes on ${PLANS.free.name} and ${minutes(budget.paid)} on ${PLANS.starter.name} and ${PLANS.pro.name}`;
}

/**
 * How long a render that was cut off before it ended keeps its place among the account's renders at once:
 * PDF_PENDING_STALE_MS in src/lib/quota.ts (180_000), which does not load outside the Worker, so it is repeated here;
 * tests/node/pdf-inflight-site.test.ts checks that both still read this way.
 */
const PDF_PENDING_STALE_MS = 180_000;

/** The in-browser PDF tools (LOCAL_PDF). The toolkit numbers they point to come from scripts/v3-site-tokens.ts. */
function localPdfTokens(): Record<string, string> {
  return {
    'localPdf.maxFiles': String(LOCAL_PDF.maxFiles),
    'localPdf.maxTotalMb': inUnits(LOCAL_PDF.maxTotalBytes, MB),
    'localPdf.maxPages': formatCount(LOCAL_PDF.maxPages),
    'localPdf.maxImageMegapixels': inUnits(LOCAL_PDF.maxImagePixels, 1_000_000),
    // Unformatted, for the data-max-* attributes the page scripts read.
    'localPdf.raw.maxFiles': String(LOCAL_PDF.maxFiles),
    'localPdf.raw.maxTotalBytes': String(LOCAL_PDF.maxTotalBytes),
    'localPdf.raw.maxPages': String(LOCAL_PDF.maxPages),
    'localPdf.raw.maxImagePixels': String(LOCAL_PDF.maxImagePixels),
  };
}

/** Office files to PDF (OFFICE in src/config.ts). */
function officeTokens(): Record<string, string> {
  return {
    'office.maxMb': inUnits(OFFICE.maxInputBytes, MB),
    'office.maxPages': formatCount(OFFICE.maxPages),
    'office.credits': String(OFFICE.creditsPerFile),
    'office.creditsImages': `${formatCount(OFFICE.creditsPerFile)} ${OFFICE.creditsPerFile === 1 ? 'image' : 'images'}`,
    'office.maxUnchargedPerDay': formatCount(OFFICE.maxUnchargedPerDay),
    'office.ledgerDays': String(OFFICE.ledgerTtlMs / DAY_MS),
    // Unformatted, for the data-max-* attributes the page script reads.
    'office.raw.maxBytes': String(OFFICE.maxInputBytes),
  };
}

/**
 * A daily cap on failed PDF renders (PDF.maxFailedRendersPerDay or maxFailedSignedRendersPerDay) in
 * words: "20 per UTC day on every plan" while Free and the paid plans have the same number (the owner's
 * caps of 2026-11-30), otherwise "20 per UTC day on Free and 200 on Starter and Pro".
 */
export function failedRendersPerDayText(cap: { readonly free: number; readonly paid: number }): string {
  if (cap.free === cap.paid) return `${cap.free} per UTC day on every plan`;
  return `${cap.free} per UTC day on ${PLANS.free.name} and ${cap.paid} on ${PLANS.starter.name} and ${PLANS.pro.name}`;
}

/**
 * [[pdf.*]]: every PDF number the pages print, from PDF and pdfUnits() in src/config.ts and
 * the starter list in src/pdf/templates. Pages never type a PDF number themselves.
 */
function pdfTokens(): Record<string, string> {
  return {
    'pdf.maxPages': String(PDF.maxPages),
    'pdf.basePages': String(PDF.basePages),
    'pdf.baseUnits': String(PDF.baseUnits),
    'pdf.extraPagesPerUnit': String(PDF.extraPagesPerUnit),
    'pdf.maxUnits': String(pdfUnits(PDF.maxPages)),
    'pdf.maxHtmlKb': formatCount(PDF.maxHtmlBytes / KB),
    'pdf.maxHtmlMb': inUnits(PDF.maxHtmlBytes, MB),
    'pdf.maxCssKb': inUnits(PDF.maxCssBytes, KB),
    'pdf.maxAssetMb': inUnits(PDF.maxAssetBytes, MB),
    'pdf.maxRequestBodyMb': inUnits(PDF.maxRequestBodyBytes, MB),
    'pdf.maxPdfMb': inUnits(PDF.maxPdfBytes, MB),
    'pdf.failedRenderMemoryMinutes': String(PDF.failedRenderMemoryMs / 60_000),
    'pdf.duplicateWaitSeconds': String(pdfDuplicateWaitMs() / 1000),
    'pdf.maxHeaderFooterKb': inUnits(PDF.maxHeaderFooterBytes, KB),
    'pdf.renderTimeoutSeconds': String(PDF.renderTimeoutMs / 1000),
    'pdf.maxMarginMm': String(PDF.maxMarginMm),
    'pdf.defaultMarginMm': String(PDF.defaultMarginMm),
    'pdf.maxDataKeys': String(PDF.maxDataKeys),
    'pdf.maxDataValueChars': formatCount(PDF.maxDataValueChars),
    'pdf.maxItems': String(PDF.maxItems),
    'pdf.maxItemFields': String(PDF.maxItemFields),
    'pdf.maxItemValueChars': formatCount(PDF.maxItemValueChars),
    'pdf.maxElements': formatCount(PDF.maxElements),
    'pdf.maxDepth': String(PDF.maxDepth),
    'pdf.maxRemoteAssets': String(PDF.maxRemoteAssets),
    'pdf.maxAssetDownloadSeconds': String(PDF.maxAssetDownloadMs / 1000),
    'pdf.maxFilenameChars': String(PDF.maxFilenameChars),
    'pdf.freeMark': PDF.freeMark,
    'pdf.freeMarkMinBottomMm': String(PDF.freeMarkMinBottomMm),
    'pdf.toolPdfsPerHour': String(PDF.toolPdfsPerHour),
    'pdf.toolPdfsPerDay': String(PDF.toolPdfsPerDay),
    'pdf.toolTurnstileAfterPdfs': String(PDF.toolTurnstileAfterPdfs),
    'pdf.maxFailedRendersPerDayFree': String(PDF.maxFailedRendersPerDay.free),
    'pdf.maxFailedRendersPerDayPaid': String(PDF.maxFailedRendersPerDay.paid),
    'pdf.maxFailedSignedRendersPerDayFree': String(PDF.maxFailedSignedRendersPerDay.free),
    'pdf.maxFailedSignedRendersPerDayPaid': String(PDF.maxFailedSignedRendersPerDay.paid),
    // The caps on failed renders in words, as the plans have them: "20 per UTC day on every plan".
    'pdf.failedRendersPerDay': failedRendersPerDayText(PDF.maxFailedRendersPerDay),
    'pdf.failedSignedRendersPerDay': failedRendersPerDayText(PDF.maxFailedSignedRendersPerDay),
    'pdf.failedRendersPerSite': PDF.maxFailedRendersPerDay.free === PDF.maxFailedRendersPerDay.paid ? String(PDF.maxFailedRendersPerDay.free) : `${PDF.maxFailedRendersPerDay.free} or ${PDF.maxFailedRendersPerDay.paid}`,
    // Renders at once (PDF.maxRendersInFlight); a render cut off before it ended holds its place until PDF_PENDING_STALE_MS.
    'pdf.rendersInFlightFree': String(PDF.maxRendersInFlight.free),
    'pdf.rendersInFlightPaid': String(PDF.maxRendersInFlight.paid),
    'pdf.rendersInFlightStaleMinutes': String(PDF_PENDING_STALE_MS / 60_000),
    'pdf.browserUsageRetentionDays': String(PDF.browserUsageRetentionDays),
    // The day's PDF browser time (PDF.maxBrowserMsPerDay, maxSignedBrowserMsPerDay) and what a running render holds of it.
    'pdf.browserMinutesPerDay': browserMinutesPerDayText(PDF.maxBrowserMsPerDay),
    'pdf.signedBrowserMinutesPerDay': signedBrowserMinutesPerDayText(PDF.maxSignedBrowserMsPerDay),
    'pdf.callTimeoutSeconds': String(pdfCallTimeoutMs() / 1000),
    'pdf.formats': PDF.formats.join(', '),
    'pdf.defaultFormat': PDF.defaultFormat,
    'pdf.templateIds': PDF_TEMPLATES.map((template) => template.id).join(', '),
    'pdf.templateCount': String(PDF_TEMPLATES.length),
    'pdf.sample.invoice': pdfSampleJson('invoice'),
    'pdf.sample.certificate': pdfSampleJson('certificate'),
    // Unformatted, for attributes such as maxlength="..." and data-max-items="...".
    'pdf.raw.maxDataValueChars': String(PDF.maxDataValueChars),
    'pdf.raw.maxItems': String(PDF.maxItems),
    'pdf.raw.maxItemValueChars': String(PDF.maxItemValueChars),
  };
}

function buildTokens(config: SiteConfig, now: Date, features: SiteFeatures): Record<string, string> {
  const tokens: Record<string, string> = {
    'site.name': config.name,
    'site.url': config.url,
    'site.host': new URL(config.url).host,
    'site.supportEmail': config.supportEmail,
    'site.year': String(now.getUTCFullYear()),
    'legal.name': config.legalName,
    'legal.address': config.legalAddress,
    'legal.locality': config.legalLocality,
    'legal.updated': longDate(config.legalUpdated),
    'legal.updatedIso': config.legalUpdated,
    'legal.governingLaw': config.governingLaw,
    'topup.price': formatUsd(TOPUP.priceUsd),
    'topup.images': formatCount(TOPUP.images),
    'topup.validDays': String(TOPUP.validDays),
    'topup.paddleName': TOPUP.paddleProductName,
    ...topUpTokens(features.pdf, features.batch, features.ai),
    'limit.maxHtmlKb': String(LIMITS.maxHtmlBytes / KB),
    'limit.maxCssKb': String(LIMITS.maxCssBytes / KB),
    'limit.maxNodes': formatCount(LIMITS.maxNodes),
    'limit.maxDepth': String(LIMITS.maxDepth),
    'limit.maxTextChars': formatCount(LIMITS.maxTextChars),
    'limit.maxDataKeys': String(LIMITS.maxDataKeys),
    'limit.maxDataValueChars': formatCount(LIMITS.maxDataValueChars),
    'limit.maxImages': String(LIMITS.maxImagesPerRender),
    'limit.maxImageMb': String(LIMITS.maxImageBytes / MB),
    'limit.maxImageMegapixels': String(LIMITS.maxImagePixels / 1_000_000),
    'limit.maxBlurPx': String(LIMITS.maxBlurRadiusPx),
    'limit.maxFilters': String(LIMITS.maxFilterEffects),
    'limit.renderTimeoutSeconds': String(LIMITS.renderTimeoutMs / 1000),
    'limit.maxTemplates': String(LIMITS.maxTemplatesPerUser),
    'limit.maxSites': String(LIMITS.maxSitesPerUser),
    'limit.maxApiKeys': String(LIMITS.maxApiKeysPerUser),
    'limit.maxRequestBodyKb': String(LIMITS.maxRequestBodyBytes / KB),
    'limit.maxSignedUrlChars': formatCount(LIMITS.maxSignedUrlChars),
    'auth.magicLinkMinutes': String(AUTH.magicLinkTtlMs / 60_000),
    'auth.sessionDays': String(AUTH.sessionTtlMs / DAY_MS),
    'http.imageMaxAgeSeconds': String(HTTP_CACHE.imageMaxAgeSeconds),
  };
  for (const id of PLAN_ORDER) Object.assign(tokens, planTokens(PLANS[id]));
  // The v3 modules print the numbers of their own pages; no token name is defined twice.
  for (const extra of [pdfTokens(), localPdfTokens(), officeTokens(), v3SiteTokens(), previewsSiteTokens(), emailSiteTokens(), chartsSiteTokens(), aiSiteTokens(), signatureSiteTokens()]) {
    for (const [name, value] of Object.entries(extra)) {
      if (Object.hasOwn(tokens, name)) throw new Error(`token [[${name}]] is defined twice`);
      tokens[name] = value;
    }
  }
  for (const size of Object.values(SIZES)) {
    tokens[`size.${size.id}.width`] = String(size.width);
    tokens[`size.${size.id}.height`] = String(size.height);
  }
  const start = playgroundStart();
  Object.assign(tokens, {
    'playground.title': start.values.title,
    'playground.description': start.values.description,
    'playground.author': start.values.author,
    'playground.slug': linkSlug(start.values.title),
    'playground.snippet': metaTagSnippet(config.url, start.template, start.values),
  });
  return tokens;
}

/** Tokens that print a config value which is still a placeholder. */
function placeholderTokens(config: SiteConfig): Set<string> {
  const byToken: Record<string, string> = {
    'site.name': config.name,
    'site.supportEmail': config.supportEmail,
    'legal.name': config.legalName,
    'legal.address': config.legalAddress,
    'legal.locality': config.legalLocality,
    'legal.governingLaw': config.governingLaw,
  };
  return new Set(Object.keys(byToken).filter((name) => isPlaceholder(byToken[name] ?? '')));
}

// A leading backslash (\[[name]]) prints the brackets literally.
const TOKEN_RE = /(\\?)\[\[(?:>\s*([a-z][a-z0-9-]*)\s*|([a-zA-Z][\w.]*))\]\]/g;
const MAX_PARTIAL_DEPTH = 8;

/** Markdown would split an HTML block at a blank line, so included partials have none. */
const squeeze = (html: string): string => html.trim().replace(/\n\s*\n/g, '\n');

/**
 * Replaces [[name]] tokens and [[> partial]] includes. `html` mode escapes
 * values and highlights placeholders; `text` mode (front matter) returns the
 * raw value because the layout escapes it later.
 */
function expand(source: string, ctx: TokenContext, file: string, mode: 'html' | 'text', depth = 0): string {
  return source.replace(TOKEN_RE, (match: string, escaped: string, partial?: string, name?: string): string => {
    if (escaped) return match.slice(1);
    if (partial !== undefined) {
      const body = ctx.partials[partial];
      if (body === undefined) throw new Error(`${file}: unknown partial [[> ${partial}]]`);
      if (depth >= MAX_PARTIAL_DEPTH) throw new Error(`${file}: partial [[> ${partial}]] includes itself`);
      return squeeze(expand(body, ctx, file, mode, depth + 1));
    }
    const value = ctx.tokens[name ?? ''];
    if (value === undefined) throw new Error(`${file}: unknown token [[${name}]]`);
    if (mode === 'text') return value;
    const safe = escapeHtml(value);
    return ctx.placeholders.has(name ?? '') ? `<mark class="placeholder">${safe}</mark>` : safe;
  });
}

// ------------------------------------------------------------------ generated partials

/** Form fields of the share card builder's playground (/tools/share-card-builder), in the order playground.js puts them in a URL. */
const PLAYGROUND_FIELDS = ['title', 'description', 'author', 'theme'] as const;
type PlaygroundValues = Record<(typeof PLAYGROUND_FIELDS)[number], string>;

/** A starter template's own sample, cut down to what the playground form can send. */
function playgroundValues(sample: Readonly<Record<string, string>>): PlaygroundValues {
  return {
    title: sample.title ?? '',
    description: sample.description ?? '',
    author: sample.author ?? '',
    theme: sample.theme === 'dark' ? 'dark' : 'light',
  };
}

/** The playground opens on the first starter template with its sample text, so the pre-rendered image matches the form. */
function playgroundStart(): { template: string; values: PlaygroundValues } {
  const first = RENDER_TEMPLATES[0];
  if (!first) throw new Error('src/render/templates exports no starter template');
  return { template: first.id, values: playgroundValues(first.sample) };
}

/** Same output as linkSlug() in site/public/assets/js/playground.js (tests/node/site.test.ts compares them). */
function linkSlug(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48).replace(/-+$/, '') || 'your-page';
}

/** Same output as metaTagSnippet() in playground.js for the form's starting values (compared by the same test). */
function metaTagSnippet(origin: string, template: string, values: PlaygroundValues): string {
  const params = new URLSearchParams();
  for (const name of PLAYGROUND_FIELDS) {
    if (values[name]) params.set(name, values[name]);
  }
  params.set('sig', 'YOUR_SIGNATURE');
  const content = `${origin}/v1/og/YOUR_SITE_ID/${template}.png?${params}`.replace(/&/g, '&amp;');
  return [
    `<meta property="og:image" content="${content}">`,
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:image" content="${content}">`,
  ].join('\n');
}

const samplePath = (id: string): string => `assets/img/samples/${id}.png`;
const hasSample = (siteDir: string, id: string): boolean => existsSync(join(siteDir, 'public', samplePath(id)));

const plural = (n: number, word: string): string => `${formatCount(n)} ${word}${n === 1 ? '' : 's'}`;

const fontAllowance = (plan: Plan): string =>
  plan.fonts.maxFiles === 0
    ? 'Bundled fonts only'
    : `${plural(plan.fonts.maxFiles, 'custom font file')}, up to ${plan.fonts.maxBytesPerFile / MB} MB each`;

/**
 * Checkout is a switch of the Worker (CHECKOUT_ENABLED), not of this build, so a page cannot know
 * at build time whether anything can be bought. An element with this attribute ships hidden and
 * site/public/assets/js/site.js shows it while GET /api/config reports no checkout configuration
 * (no `paddle` block, and in a build with "whop" no `whop` block either).
 * It marks the sentences that say a top-up can be bought: any account can buy one, the Free plan
 * included, and Free accounts exist while checkout is still closed.
 */
export const CLOSED_NOTE_ATTR = 'data-checkout-closed';

/** [[> topup-closed-note]]: put after a sentence that says a top-up can be bought. */
export const TOPUP_CLOSED_NOTE = `<span ${CLOSED_NOTE_ATTR} hidden>Top-ups are not on sale yet.</span>`;

const topUpAllowance = (plan: Plan): string =>
  plan.topUps ? `${formatUsd(TOPUP.priceUsd)} per ${formatCount(TOPUP.images)} images` : 'Not available';

/**
 * The top-up line of a plan card. On a plan whose images carry the watermark it says that a
 * top-up does not take it away. Right after the price sits a note that only shows while checkout
 * is closed (CLOSED_NOTE_ATTR), so the card of a plan that is open now does not promise a purchase
 * that cannot be made yet: "Top-ups: $8 per 1,000 images (coming soon); the watermark stays".
 */
function topUpCardLine(plan: Plan): string {
  if (!plan.topUps) return escapeHtml('No top-ups: a hard stop at the limit');
  const closed = `<span ${CLOSED_NOTE_ATTR} hidden> (coming soon)</span>`;
  return `${escapeHtml(`Top-ups: ${topUpAllowance(plan)}`)}${closed}${plan.watermark ? escapeHtml('; the watermark stays') : ''}`;
}

/** What a plan's PDFs look like: the Free plan prints the mark in every page's footer (src/pdf/service.ts planMark). */
const pdfMarkLine = (plan: Plan): string => (plan.watermark ? `PDFs carry a “${PDF.freeMark}” footer line` : 'PDFs without a footer mark');

/** "Start free" is the one primary action on the site, so the paid plans get the quieter button. */
function planCard(plan: Plan, site: SiteFeatures): string {
  const paid = plan.paddleProductName !== null;
  // Each entry is HTML: plain text is escaped here, the top-up line brings its own note.
  const features = [
    `Rendered images cached for ${plan.cacheDays} days`,
    plan.watermark ? 'Small watermark in one corner' : 'No watermark',
    ...(site.pdf ? [pdfMarkLine(plan)] : []),
    fontAllowance(plan),
  ]
    .map(escapeHtml)
    .concat(topUpCardLine(plan), escapeHtml(plan.support));
  const action = paid
    ? `<a class="btn btn-secondary btn-block" href="/pricing?checkout=${plan.id}" data-checkout="${plan.id}">Choose ${escapeHtml(plan.name)}</a>`
    : '<a class="btn btn-primary btn-block" href="/login">Start free</a>';
  // Whop: no product name, because the names of the Whop products are not known here (only their plan ids).
  const smallPrint = !paid ? 'No card required.' : site.whop ? 'Billed monthly through Whop.' : `Billed by Paddle as &ldquo;${escapeHtml(plan.paddleProductName ?? '')}&rdquo;.`;
  return `<article class="plan" data-plan="${plan.id}">
<h3 class="plan-name">${escapeHtml(plan.name)}</h3>
<p class="plan-price"><span class="plan-amount">${formatUsd(plan.priceUsd)}</span> <span class="plan-period">per month</span></p>
<p class="plan-quota"><strong>${formatCount(plan.monthlyImages)}</strong> images per month</p>
<ul class="plan-features">
${features.map((feature) => `<li>${feature}</li>`).join('\n')}
</ul>
${action}
<p class="plan-billing">${smallPrint}</p>
</article>`;
}

const pricingTable = (site: SiteFeatures): string => `<div class="plans">\n${PLAN_ORDER.map((id) => planCard(PLANS[id], site)).join('\n')}\n</div>`;

function htmlTable(head: string[], rows: string[][]): string {
  const cells = (tag: 'th' | 'td', values: string[], rowHeader: boolean): string =>
    values
      .map((value, i) => (rowHeader && i === 0 ? `<th scope="row">${escapeHtml(value)}</th>` : `<${tag}>${escapeHtml(value)}</${tag}>`))
      .join('');
  return `<div class="table-wrap"><table class="table">
<thead><tr>${cells('th', head, false)}</tr></thead>
<tbody>
${rows.map((row) => `<tr>${cells('td', row, true)}</tr>`).join('\n')}
</tbody>
</table></div>`;
}

function limitsTable(site: SiteFeatures): string {
  const plans = PLAN_ORDER.map((id) => PLANS[id]);
  const perPlan = (label: string, value: (plan: Plan) => string): string[] => [label, ...plans.map(value)];
  const planRows = [
    perPlan('Price per month', (plan) => formatUsd(plan.priceUsd)),
    perPlan('Images per month', (plan) => formatCount(plan.monthlyImages)),
    perPlan('Rendered image cached for', (plan) => `${plan.cacheDays} days`),
    perPlan('Watermark', (plan) => (plan.watermark ? 'Small corner mark' : 'None')),
    perPlan('Custom fonts', (plan) => (plan.fonts.maxFiles === 0 ? 'Not available' : fontAllowance(plan))),
    perPlan('Top-up', topUpAllowance),
    // The per-plan limits of build v3 tools, published with their features (src/config.ts BATCH, EMAIL_FIELDS).
    ...(site.batch ? [perPlan('Rows per bulk-documents batch', (plan) => formatCount(BATCH.maxRows[plan.id]))] : []),
    ...(site.email ? [perPlan('New personalized email images per site per day', (plan) => formatCount(EMAIL_FIELDS.maxUniqueRendersPerDay[plan.id]))] : []),
    // The day's PDF browser time (src/config.ts PDF, the owner's decision of 2026-12-01), published with the PDF pages.
    ...(site.pdf
      ? [
          perPlan(
            'PDF browser time per day',
            (plan) =>
              `${formatCount(PDF.maxBrowserMsPerDay[plan.id] / 60_000)} minutes for the API${site.batch ? ' and bulk documents' : ''}, ` +
              `${formatCount((plan.id === 'free' ? PDF.maxSignedBrowserMsPerDay.free : PDF.maxSignedBrowserMsPerDay.paid) / 60_000)} for signed PDF links`,
          ),
        ]
      : []),
    perPlan('Support', (plan) => plan.support),
  ];
  const sizes = Object.values(SIZES).map((size) => `${size.width} x ${size.height} (${size.id})`).join(', ');
  const sharedRows = [
    ['Output sizes', sizes],
    ['Output formats', FORMATS.join(', ')],
    ['Template HTML', `${LIMITS.maxHtmlBytes / KB} KB`],
    ['Template CSS', `${LIMITS.maxCssBytes / KB} KB`],
    ['Elements per template', formatCount(LIMITS.maxNodes)],
    ['Nesting depth', String(LIMITS.maxDepth)],
    ['Visible text per card', `${formatCount(LIMITS.maxTextChars)} characters`],
    ['Data values per request', `${LIMITS.maxDataKeys} keys, ${formatCount(LIMITS.maxDataValueChars)} characters each`],
    ['Remote images per render', `${LIMITS.maxImagesPerRender}, up to ${LIMITS.maxImageBytes / MB} MB and ${LIMITS.maxImagePixels / 1_000_000} megapixels each`],
    ['Blur radius', `${LIMITS.maxBlurRadiusPx} px for box-shadow and text-shadow; ${LIMITS.maxBlurRadiusPx / 2} px for filter: blur(), drop-shadow() and backdrop-filter`],
    ['Shadow and filter effects per card', String(LIMITS.maxFilterEffects)],
    ['Render time', `${LIMITS.renderTimeoutMs / 1000} seconds`],
    ['Request body', `${LIMITS.maxRequestBodyBytes / KB} KB`],
    ['Signed URL length', `${formatCount(LIMITS.maxSignedUrlChars)} characters`],
    ['Templates per account', String(LIMITS.maxTemplatesPerUser)],
    ['Sites per account', String(LIMITS.maxSitesPerUser)],
    ['API keys per account', String(LIMITS.maxApiKeysPerUser)],
  ];
  return `${htmlTable(['', ...plans.map((plan) => plan.name)], planRows)}
<p class="table-caption">The same on every plan:</p>
${htmlTable(['Limit', 'Value'], sharedRows)}`;
}

/**
 * The feature a limiter belongs to, or null for one that is always published: RL_PDF_TOOLS (the
 * PDF toolkit) is published with "toolkit", the other PDF limiters (RL_PDF_KEY, RL_PDF_FREE,
 * RL_TOOLS_PDF) with "pdf", and RL_AI_LIST (the list of AI images, which names the cover and QR
 * tools) with "ai".
 */
export function rateLimitFeature(name: RateLimitName): Feature | null {
  if (name === 'RL_PDF_TOOLS') return 'toolkit';
  if (name === 'RL_AI_LIST') return 'ai';
  return /_PDF(?:_|$)/.test(name) ? 'pdf' : null;
}

/** The limiters published only with the PDF pages. */
export const isPdfRateLimit = (name: RateLimitName): boolean => rateLimitFeature(name) === 'pdf';

/** What a Whop build adds to RL_AUTH's published scope: each checkout started counts against it, per account. */
export const WHOP_CHECKOUT_RATE_LIMIT_SCOPE = 'starting a checkout (per account, counted separately)';

/**
 * A limiter's scope as published: RATE_LIMITS' text, plus the routes of published features that
 * count against it too (review CC-2). With no v3 feature published the text is RATE_LIMITS' own.
 */
export function rateLimitScope(name: RateLimitName, site: SiteFeatures): string {
  const scope = RATE_LIMITS[name].scope;
  if (name === 'RL_KEY') {
    const also = [
      ...(site.linkcards ? ['POST /v1/cards/from-url'] : []),
      ...(site.batch ? ['every /v1/batches request', 'POST /v1/certificates/{id}/revoke'] : []),
    ];
    const withRoutes = also.length === 0 ? scope : scope.replace('(POST /v1/images)', `(POST /v1/images, ${also.join(', ')})`);
    return site.charts ? `${withRoutes}; also ${CHARTS.rateLimitScopes.RL_KEY}` : withRoutes;
  }
  if (name === 'RL_IP' && site.batch) return `${scope}; also GET /v/{id} and /v/{id}.json`;
  // The chart maker's previews have their own counter in the playground's limiter (src/routes/charts.ts).
  if (name === 'RL_PLAYGROUND' && site.charts) return `${scope}; also ${CHARTS.rateLimitScopes.RL_PLAYGROUND}`;
  // A Whop checkout is created by the Worker (POST /api/billing/checkout), counted per account (src/routes/dashboard.ts).
  if (name === 'RL_AUTH' && site.whop) return `${scope}; also ${WHOP_CHECKOUT_RATE_LIMIT_SCOPE}`;
  return scope;
}

function rateLimitsTable(site: SiteFeatures): string {
  const names = (Object.keys(RATE_LIMITS) as RateLimitName[]).filter((name) => {
    const feature = rateLimitFeature(name);
    return feature === null || site[feature];
  });
  const rows = names.map((name) => {
    const text = rateLimitScope(name, site);
    const scope = text.charAt(0).toUpperCase() + text.slice(1);
    // The same words as the [[toolkit.rateLimit]] token, which states one limit on its own page.
    return [scope, rateLimitText(name)];
  });
  return htmlTable(['Applies to', 'Limit'], rows);
}

/** "1-10 pages" -> 2 images, "11-20 pages" -> 3, ...: every page count from 1 to PDF.maxPages, grouped by pdfUnits(). */
export function pdfUnitRows(): Array<{ from: number; to: number; units: number }> {
  const rows: Array<{ from: number; to: number; units: number }> = [];
  for (let pages = 1; pages <= PDF.maxPages; pages++) {
    const units = pdfUnits(pages);
    const last = rows.at(-1);
    if (last && last.units === units) last.to = pages;
    else rows.push({ from: pages, to: pages, units });
  }
  return rows;
}

function pdfUnitsTable(): string {
  const range = ({ from, to }: { from: number; to: number }): string => (from === to ? `${from} ${from === 1 ? 'page' : 'pages'}` : `${from}-${to} pages`);
  return htmlTable(
    ['PDF length', 'Counts as'],
    pdfUnitRows().map((row) => [range(row), plural(row.units, 'image')]),
  );
}

function pdfLimitsTable(site: SiteFeatures): string {
  const formats = PDF.formats.map((format) => (format === PDF.defaultFormat ? `${format} (default)` : format)).join(', ');
  return htmlTable(
    ['Limit', 'Value'],
    [
      ['Pages per PDF', `${PDF.maxPages}; a longer document is refused (HTTP 422) and not charged`],
      ['PDF size', `${inUnits(PDF.maxPdfBytes, MB)} MB; a larger PDF is refused (HTTP 422) and not charged`],
      ['Paper formats', `${formats}; portrait or landscape`],
      ['Page margins', `Up to ${PDF.maxMarginMm} mm on each side; ${PDF.defaultMarginMm} mm when neither the request nor the template sets one`],
      ['Template HTML, after placeholders are filled in', `${inUnits(PDF.maxHtmlBytes, MB)} MB`],
      [
        'Template saved in the dashboard',
        `${LIMITS.maxHtmlBytes / KB} KB HTML, ${LIMITS.maxCssBytes / KB} KB CSS, ${formatCount(LIMITS.maxNodes)} elements nested at most ${LIMITS.maxDepth} deep (the card template limits); send larger documents inline`,
      ],
      ['Template CSS', `${inUnits(PDF.maxCssBytes, KB)} KB`],
      ['Header or footer template', `${inUnits(PDF.maxHeaderFooterBytes, KB)} KB each`],
      ['Elements after sections are repeated', `${formatCount(PDF.maxElements)}, nested at most ${PDF.maxDepth} deep`],
      ['Remote images per PDF', `${PDF.maxRemoteAssets} different URLs, ${inUnits(PDF.maxAssetBytes, MB)} MB together`],
      ['Data values', `${PDF.maxDataKeys} keys, ${formatCount(PDF.maxDataValueChars)} characters each`],
      ['List items (items)', `${PDF.maxItems} entries, ${PDF.maxItemFields} fields each, ${formatCount(PDF.maxItemValueChars)} characters per field`],
      ['Render time', `${PDF.renderTimeoutMs / 1000} seconds for loading and ${PDF.renderTimeoutMs / 1000} seconds for printing`],
      [
        'Failed renders (the document failed in the browser, or needed more images than were left)',
        `${failedRendersPerDayText(PDF.maxFailedRendersPerDay)}, ` +
          'per account for POST /v1/pdf and per site for signed PDF links; then new PDFs there answer HTTP 429 until 00:00 UTC. ' +
          `Signed PDF links of all of an account's sites together: ${failedRendersPerDayText(PDF.maxFailedSignedRendersPerDay)}`,
      ],
      [
        'Browser time per day (every render that reaches the browser, whatever its result)',
        `${browserMinutesPerDayText(PDF.maxBrowserMsPerDay)}, per account for POST /v1/pdf${site.batch ? ' and bulk documents together' : ''}; ` +
          `${signedBrowserMinutesPerDayText(PDF.maxSignedBrowserMsPerDay)} for the signed PDF links of all of an account's sites together. ` +
          `A render holds ${pdfCallTimeoutMs() / 1000} seconds of it while it runs; once less than that is left, new PDFs there answer HTTP 429 until 00:00 UTC`,
      ],
      [
        `Renders at once (${site.batch ? 'POST /v1/pdf, bulk documents and signed PDF links' : 'POST /v1/pdf and signed PDF links'} of an account together)`,
        `${PDF.maxRendersInFlight.free} on ${PLANS.free.name}, also with top-up images, and ${PDF.maxRendersInFlight.paid} on ${PLANS.starter.name} and ${PLANS.pro.name}; ` +
          `more answer HTTP 429 for a few seconds${site.batch ? ' (rows of a bulk document wait in the queue instead)' : ''}, and identical requests render once`,
      ],
      ['A failed document sent again', `the same answer, without rendering or counting, for ${PDF.failedRenderMemoryMs / 60_000} minutes`],
      ['Request body', `${inUnits(PDF.maxRequestBodyBytes, MB)} MB`],
      ['File name', `${PDF.maxFilenameChars} characters, ending in .pdf`],
    ],
  );
}

/** Paper sizes as the tool pages name them; a format added to PDF.formats fails the type check until it has a label. */
const PAPER_LABELS: Record<PdfFormat, string> = {
  a4: 'A4 (210 x 297 mm)',
  letter: 'US Letter (8.5 x 11 in)',
  a5: 'A5 (148 x 210 mm)',
};

/** The <option>s of a paper-size <select>, with the default format selected. */
function pdfFormatOptions(): string {
  return PDF.formats.map((format) => `<option value="${format}"${format === PDF.defaultFormat ? ' selected' : ''}>${escapeHtml(PAPER_LABELS[format])}</option>`).join('');
}

/**
 * The PDF starter templates for /docs/pdf: description, page setup and every data key, with
 * the list fields of `items`. Generated from src/pdf/templates, so the docs list exactly the
 * keys the templates use.
 */
function pdfTemplateList(): string {
  const sections = PDF_TEMPLATES.map((template) => {
    const { format, landscape } = template.defaultPdf;
    const rows = template.fields.map((field) => {
      const key = field.kind === 'items' ? `<code>${field.key}</code>: a list; each entry has ${(field.itemFields ?? []).map((name) => `<code>${name}</code>`).join(', ')}` : `<code>${field.key}</code>`;
      return `<tr><td>${key}</td><td>${escapeHtml(field.label)}</td><td>${field.required ? 'Yes' : ''}</td></tr>`;
    });
    return `<h3 id="template-${template.id}"><code>${template.id}</code>: ${escapeHtml(template.name)}</h3>
<p>${escapeHtml(template.description)} ${format.toUpperCase()}, ${landscape ? 'landscape' : 'portrait'}.</p>
<div class="table-wrap"><table class="table">
<thead><tr><th>Key</th><th>What it is</th><th>Required</th></tr></thead>
<tbody>
${rows.join('\n')}
</tbody>
</table></div>`;
  });
  return sections.join('\n');
}

/**
 * The playground's template choice: five thumbnails. Each radio carries its
 * template's sample text, so browsing templates swaps in a pre-rendered image
 * and its matching text without calling the API.
 */
function templatePicker(siteDir: string): string {
  const options = RENDER_TEMPLATES.map(({ id, sample }, i) => {
    const values = playgroundValues(sample);
    const data = PLAYGROUND_FIELDS.map((name) => ` data-${name}="${escapeHtml(values[name])}"`).join('');
    const picture = hasSample(siteDir, id)
      ? `<img src="/${samplePath(id)}" alt="" width="1200" height="630">`
      : '<span class="thumb-blank" aria-hidden="true"></span>';
    return `<label class="thumb"><input type="radio" name="template" value="${id}"${i === 0 ? ' checked' : ''}${data}>${picture}<span>${id}</span></label>`;
  });
  return `<div class="thumbs" role="radiogroup" aria-label="Template">\n${options.join('\n')}\n</div>`;
}

/** First paint of the playground: the pre-rendered sample. Without one, playground.js renders through the API on load. */
function playgroundImage(siteDir: string): string {
  const { template } = playgroundStart();
  const source = hasSample(siteDir, template) ? ` src="/${samplePath(template)}"` : ' hidden';
  return `<img id="pg-image"${source} alt="Live preview of the share card" width="1200" height="630">`;
}

/** The starter templates as printed cards. A sample PNG that does not exist yet renders as a neutral box. */
function templateGallery(siteDir: string): string {
  const figures = RENDER_TEMPLATES.map(({ id, name }) => {
    const frame = hasSample(siteDir, id)
      ? `<img src="/${samplePath(id)}" alt="Sample card made with the ${id} template" width="1200" height="630" loading="lazy">`
      : `<div class="sample-missing" role="img" aria-label="Sample for the ${id} template is not available yet">${id}</div>`;
    return `<figure class="sample">
<div class="sample-frame">${frame}</div>
<figcaption><code>${id}</code> <span>${escapeHtml(name)}</span></figcaption>
</figure>`;
  });
  return `<div class="gallery">\n${figures.join('\n')}\n</div>\n`;
}

// ------------------------------------------------------------------ sources

/** Files under dir as sorted, "/"-separated relative paths. */
function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) files.push(...walk(join(dir, entry.name)).map((file) => `${entry.name}/${file}`));
    else files.push(entry.name);
  }
  return files.sort();
}

/**
 * The URL of every page this build publishes as launched: the page has no feature, or its feature
 * is on. A docs page built only through "apidocs", under its "not switched on yet" notice, is not
 * in the set, and neither is a page the build leaves out. The home page's tool grid prints a tile
 * only for a tool whose page is in it (scripts/tools-site.ts).
 */
function launchedUrls(paths: Paths, features: SiteSwitches): Set<string> {
  const urls = new Set<string>();
  const add = (root: string, extension: string): void => {
    for (const rel of walk(root).filter((file) => file.endsWith(extension))) {
      const source = display(join(root, rel));
      const { data } = parseFrontMatter(applyFeatureBlocks(readFileSync(join(root, rel), 'utf8'), features, source), source);
      if (data.feature === undefined || switchedOn(parseSwitch(data.feature, source), features)) urls.add(urlOf(rel));
    }
  };
  add(join(paths.siteDir, 'pages'), '.html');
  add(paths.contentDir, '.md');
  return urls;
}

function loadPartials(paths: Paths, features: SiteSwitches, config: SiteConfig): Record<string, string> {
  const partials: Record<string, string> = {
    // The home page's tool grid with its "Featured" slot, its filter chips, its ItemList structured data and the
    // labels of its legend (site/tools.catalog.ts). A deploy build throws when config.featuredTool is not a tool it lists.
    ...toolPartials(features, launchedUrls(paths, features), {
      siteUrl: config.url,
      siteName: config.name,
      featuredTool: config.featuredTool,
      strictFeatured: isDeployBuild(features, packageScripts()),
    }),
    'topup-closed-note': TOPUP_CLOSED_NOTE,
    'pricing-table': pricingTable(features),
    'limits-table': limitsTable(features),
    'rate-limits-table': rateLimitsTable(features),
    'template-picker': templatePicker(paths.siteDir),
    'playground-image': playgroundImage(paths.siteDir),
    'template-gallery': templateGallery(paths.siteDir),
    // Used only by `feature: pdf` pages; harmless to build when the feature is off.
    'pdf-units-table': pdfUnitsTable(),
    'pdf-limits-table': pdfLimitsTable(features),
    'pdf-templates': pdfTemplateList(),
    'pdf-format-options': pdfFormatOptions(),
    // The style and motif <option>s of the AI image pages (scripts/ai-site-tokens.ts).
    ...aiPartials(),
  };
  const dir = join(paths.siteDir, 'partials');
  for (const file of walk(dir).filter((name) => name.endsWith('.html'))) {
    const name = file.slice(0, -'.html'.length);
    if (partials[name] !== undefined) throw new Error(`${display(join(dir, file))}: "${name}" is a generated partial`);
    partials[name] = applyFeatureBlocks(readFileSync(join(dir, file), 'utf8'), features, display(join(dir, file)));
  }
  return partials;
}

function tokenContext(paths: Paths, options: BuildOptions): { config: SiteConfig; ctx: TokenContext } {
  const env = options.env ?? process.env;
  const config = loadConfig(join(paths.siteDir, 'site.config.json'), env);
  const features = siteFeatures(env);
  const switches: SiteSwitches = { ...features, ...siteSettings(env, features) };
  const ctx: TokenContext = {
    tokens: buildTokens(config, options.now ?? new Date(), features),
    legalUpdated: config.legalUpdated,
    placeholders: placeholderTokens(config),
    partials: loadPartials(paths, switches, config),
    features,
    switches,
  };
  return { config, ctx };
}

function parseFrontMatter(source: string, file: string): { data: Record<string, string>; body: string } {
  const match = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(source);
  if (!match) throw new Error(`${file}: missing front matter (a "---" block with title and description)`);
  const data: Record<string, string> = {};
  for (const line of (match[1] ?? '').split(/\r?\n/)) {
    if (line.trim() === '' || line.trimStart().startsWith('#')) continue;
    const colon = line.indexOf(':');
    if (colon < 1) throw new Error(`${file}: front matter line is not "key: value": ${line}`);
    const value = line.slice(colon + 1).trim();
    const quoted = /^(["'])(.*)\1$/.exec(value);
    data[line.slice(0, colon).trim()] = quoted ? (quoted[2] ?? '') : value;
  }
  return { data, body: source.slice(match[0].length) };
}

function slugify(text: string, used: Map<string, number>): string {
  const base = text.toLowerCase().replace(/&[a-z0-9#]+;/g, ' ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'section';
  const seen = used.get(base) ?? 0;
  used.set(base, seen + 1);
  return seen === 0 ? base : `${base}-${seen}`;
}

/** GitHub-flavoured Markdown with heading anchors, copyable code blocks and scrollable tables. */
function renderMarkdown(markdown: string): string {
  const used = new Map<string, number>();
  const marked = new Marked({ gfm: true });
  marked.use({
    renderer: {
      heading({ tokens, depth }: Tokens.Heading): string {
        const inner = this.parser.parseInline(tokens);
        const id = slugify(inner.replace(/<[^>]+>/g, ''), used);
        const anchor = depth > 1 ? ` <a class="anchor" href="#${id}" aria-label="Link to this section">#</a>` : '';
        return `<h${depth} id="${id}">${inner}${anchor}</h${depth}>\n`;
      },
      code({ text, lang, escaped }: Tokens.Code): string {
        const language = /^[\w+#.-]+/.exec(lang ?? '')?.[0] ?? '';
        const attrs = language ? ` data-lang="${language}"` : '';
        const cls = language ? ` class="language-${language}"` : '';
        const body = escaped ? text : escapeHtml(text);
        return `<div class="code-block"${attrs}><button class="copy-btn" type="button" data-copy>Copy</button><pre><code${cls}>${body}</code></pre></div>\n`;
      },
      table(token: Tokens.Table): string {
        return `<div class="table-wrap">${Renderer.prototype.table.call(this, token)}</div>\n`;
      },
    },
  });
  return marked.parse(markdown, { async: false });
}

const LAYOUTS: readonly Layout[] = ['site', 'page', 'doc', 'legal'];

/** The public path of a source file: "docs/bulk.md" -> "/docs/bulk", "index.html" -> "/". */
const urlOf = (rel: string): string => {
  const stem = rel.replace(/\.(md|html)$/, '');
  return stem === 'index' ? '/' : `/${stem}`;
};

/**
 * The notice that opens a page published through "apidocs" while its own feature is off: the
 * front matter's `unlaunched` text as inline Markdown, after [[tokens]] are filled in.
 */
function unlaunchedNotice(text: string, ctx: TokenContext, source: string): string {
  const inline = new Marked({ gfm: true }).parseInline(expand(text, ctx, source, 'text'), { async: false });
  return `<p class="alert alert-warn" id="not-switched-on" role="note">${inline}</p>\n`;
}

/**
 * The "Last updated" date of a page in this build (see the header of this file): the latest of
 * legalUpdated, its `updated` front matter and each `updated.<feature>` whose switch holds here.
 * Throws, naming the file and key, on such a key on a page that is not a legal page, a date that
 * is not a real YYYY-MM-DD day, and an unknown feature.
 */
function pageUpdated(data: Record<string, string>, layout: Layout, ctx: TokenContext, source: string): string {
  let latest = ctx.legalUpdated;
  for (const [key, value] of Object.entries(data)) {
    const match = /^updated(?:\.(.*))?$/.exec(key);
    if (!match) continue;
    if (layout !== 'legal') throw new Error(`${source}: "${key}" is only for legal pages (layout: legal), which print a "Last updated" date`);
    if (!isIsoDate(value)) throw new Error(`${source}: "${key}" must be a YYYY-MM-DD date, not "${value}"`);
    const rule = match[1] === undefined ? null : parseSwitch(match[1], `${source}: "${key}"`);
    if ((rule === null || switchedOn(rule, ctx.switches)) && value > latest) latest = value;
  }
  return latest;
}

/** The social image of every page without an `image:` of its own (site/layouts/base.html, {{image}}). */
const DEFAULT_SOCIAL_IMAGE = '/assets/img/og.png';

/** A page, or null when its front matter names a feature this build leaves out. */
function loadPage(root: string, rel: string, kind: 'content' | 'page', ctx: TokenContext): PageSource | null {
  const source = display(join(root, rel));
  const outPath = rel.replace(/\.(md|html)$/, '.html');
  if (/(^|\/)index\.html$/.test(outPath) && !(kind === 'page' && outPath === 'index.html')) {
    throw new Error(`${source}: would emit ${outPath}; pages are flat files (write docs.md, not docs/index.md)`);
  }
  const text = applyFeatureBlocks(readFileSync(join(root, rel), 'utf8'), ctx.switches, source);
  const { data, body } = parseFrontMatter(text, source);
  const rule = data.feature === undefined ? null : parseSwitch(data.feature, source);
  if (data.unlaunched !== undefined) {
    // Only a page of a feature that can be off needs the notice, and "apidocs" cannot publish itself.
    if (rule === null || !rule.when || rule.feature === 'apidocs') throw new Error(`${source}: "unlaunched" needs a "feature" (not no-..., not apidocs) to stand for`);
    if (data.unlaunched.trim() === '') throw new Error(`${source}: "unlaunched" must say what is not switched on`);
  }
  const ownFeature = rule === null || switchedOn(rule, ctx.switches);
  const unlaunched = !ownFeature && data.unlaunched !== undefined && ctx.features.apidocs;
  if (!ownFeature && !unlaunched) return null;
  const layout = (data.layout ?? (kind === 'content' ? 'page' : 'site')) as Layout;
  // A legal page with a date of its own prints it in its [[legal.updated]] tokens as well as in the layout.
  const updated = pageUpdated(data, layout, ctx, source);
  const pageCtx: TokenContext = updated === ctx.legalUpdated ? ctx : { ...ctx, tokens: { ...ctx.tokens, 'legal.updated': longDate(updated), 'legal.updatedIso': updated } };
  const field = (key: string): string => expand(data[key] ?? '', pageCtx, source, 'text');
  const title = field('title');
  const description = field('description');
  if (!title || !description) throw new Error(`${source}: front matter needs both "title" and "description"`);
  if (!LAYOUTS.includes(layout)) throw new Error(`${source}: unknown layout "${layout}" (use ${LAYOUTS.join(', ')})`);
  const order = data.order === undefined ? Number.MAX_SAFE_INTEGER : Number(data.order);
  if (Number.isNaN(order)) throw new Error(`${source}: "order" must be a number`);
  // `noindex: true` in every build, `noindex: <switch>` (no-ai-index, ...) in the builds where the switch holds.
  const noindex = data.noindex === undefined ? false : data.noindex === 'true' || switchedOn(parseSwitch(data.noindex, `${source}: "noindex"`), ctx.switches);
  const image = data.image ?? DEFAULT_SOCIAL_IMAGE;
  if (!/^\/assets\/img\/[a-z0-9][a-z0-9-]*\.png$/.test(image)) throw new Error(`${source}: "image" must be a PNG of /assets/img/, such as /assets/img/og.png, not "${image}"`);
  const expanded = expand(body, pageCtx, source, 'html');
  const content = kind === 'content' ? renderMarkdown(expanded) : expanded;
  return {
    source,
    outPath,
    url: urlOf(rel),
    layout,
    title,
    description,
    nav: field('nav') || title,
    order,
    // Not advertised while the API it documents is off: no sitemap entry, noindex.
    indexed: !noindex && !unlaunched,
    scripts: (data.scripts ?? '').split(',').map((name) => name.trim()).filter(Boolean),
    styles: (data.styles ?? '').split(',').map((name) => name.trim()).filter(Boolean),
    image,
    content: unlaunched ? unlaunchedNotice(data.unlaunched ?? '', pageCtx, source) + content : content,
    updated,
    unlaunched,
  };
}

/**
 * A page published through "apidocs" keeps only the links this build can serve: a link to a page
 * of the site that is not built, or to an anchor that the built target does not have, becomes its
 * text. Everything else (files, API paths, other sites, anchors of the page itself) stays as it is.
 */
function unlinkUnpublished(page: PageSource, built: ReadonlyMap<string, PageSource>, sourceUrls: ReadonlySet<string>): string {
  return page.content.replace(/<a\b[^>]*?\shref="(\/[^"#?]*)(?:\?[^"#]*)?(?:#([^"]*))?"[^>]*>([\s\S]*?)<\/a>/g, (link: string, path: string, anchor: string | undefined, inner: string): string => {
    const target = built.get(path);
    if (!target) return sourceUrls.has(path) ? inner : link;
    if (anchor && !target.content.includes(` id="${anchor}"`)) return inner;
    return link;
  });
}

function loadPages(paths: Paths, ctx: TokenContext): PageSource[] {
  const pagesDir = join(paths.siteDir, 'pages');
  const pageFiles = walk(pagesDir).filter((file) => file.endsWith('.html'));
  const contentFiles = walk(paths.contentDir).filter((file) => file.endsWith('.md'));
  const pages = [
    ...pageFiles.map((file) => loadPage(pagesDir, file, 'page', ctx)),
    ...contentFiles.map((file) => loadPage(paths.contentDir, file, 'content', ctx)),
  ].filter((page): page is PageSource => page !== null);
  const seen = new Map<string, string>();
  for (const page of pages) {
    const other = seen.get(page.outPath);
    if (other) throw new Error(`${page.source}: writes ${page.outPath}, which ${other} already writes`);
    seen.set(page.outPath, page.source);
    if (page.image !== DEFAULT_SOCIAL_IMAGE && !existsSync(join(paths.siteDir, 'public', page.image))) {
      throw new Error(`${page.source}: its "image" ${page.image} is not in site/public`);
    }
  }
  // Every page the sources can make, built or not, so that only links to the site's own pages are unlinked.
  const sourceUrls = new Set([...pageFiles, ...contentFiles].map(urlOf));
  const built = new Map(pages.map((page) => [page.url, page]));
  const contents = pages.map((page) => (page.unlaunched ? unlinkUnpublished(page, built, sourceUrls) : page.content));
  pages.forEach((page, i) => {
    page.content = contents[i] ?? page.content;
  });
  return pages;
}

// ------------------------------------------------------------------ layouts

/** Fills {{slot}} markers in a layout. Inserted values are never re-scanned, so content may contain "{{...}}". */
function fill(template: string, slots: Record<string, string>, file: string): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_match: string, key: string): string => {
    const value = slots[key];
    if (value === undefined) throw new Error(`${file}: unknown slot {{${key}}}`);
    return value;
  });
}

function docsSidebar(docs: PageSource[], current: PageSource): string {
  const items = docs.map((doc) => {
    const active = doc === current ? ' aria-current="page"' : '';
    return `<li><a href="${doc.url}"${active}>${escapeHtml(doc.nav)}</a></li>`;
  });
  return `<nav class="docs-nav" aria-label="Documentation">\n<ul>\n${items.join('\n')}\n</ul>\n</nav>`;
}

function docsPager(docs: PageSource[], current: PageSource): string {
  const at = docs.indexOf(current);
  // A page outside the navigation (published through "apidocs") has no place in the sequence.
  if (at < 0) return '';
  const link = (doc: PageSource | undefined, rel: 'prev' | 'next', label: string): string =>
    doc ? `<a class="pager-${rel}" rel="${rel}" href="${doc.url}"><span>${label}</span>${escapeHtml(doc.nav)}</a>` : '<span></span>';
  return `<nav class="pager" aria-label="Previous and next page">${link(docs[at - 1], 'prev', 'Previous')}${link(docs[at + 1], 'next', 'Next')}</nav>`;
}

function renderPage(page: PageSource, layouts: Record<Layout | 'base', string>, docs: PageSource[], config: SiteConfig): string {
  // Authors may or may not write their own <h1> and "Last updated" line; the layout supplies whichever is missing.
  const heading = /<h1[\s>]/.test(page.content) ? '' : `<h1>${escapeHtml(page.title)}</h1>`;
  const updated = /last updated/i.test(page.content)
    ? ''
    : `<p class="eyebrow">Last updated <time datetime="${page.updated}">${longDate(page.updated)}</time></p>`;
  const styles = page.styles.map((name) => `<link rel="stylesheet" href="/assets/css/${name}.css">\n`).join('');
  const body =
    styles +
    (page.layout === 'site'
      ? page.content
      : fill(
          layouts[page.layout],
          { heading, updated, content: page.content, sidebar: docsSidebar(docs, page), pager: docsPager(docs, page) },
          `site/layouts/${page.layout}.html`,
        ));
  const title = page.title.includes(config.name) ? page.title : `${page.title} - ${config.name}`;
  return fill(
    layouts.base,
    {
      title: escapeHtml(title),
      description: escapeHtml(page.description),
      canonical: `${config.url}${page.url}`,
      image: page.image,
      robots: page.indexed ? '' : '<meta name="robots" content="noindex">\n',
      body,
      scripts: page.scripts.map((name) => `<script type="module" src="/assets/js/${name}.js"></script>`).join('\n'),
    },
    'site/layouts/base.html',
  );
}

function renderSitemap(pages: PageSource[], config: SiteConfig): string {
  const urls = pages.filter((page) => page.indexed).map((page) => `  <url><loc>${escapeHtml(config.url + page.url)}</loc></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.sort().join('\n')}\n</urlset>\n`;
}

// ------------------------------------------------------------------ public API

/** Every [[token]] with its value and every [[> partial]] name, without rendering any page. */
export function listTokens(options: BuildOptions = {}): TokenListing {
  const { ctx } = tokenContext(resolvePaths(options), options);
  return { tokens: ctx.tokens, partials: Object.keys(ctx.partials).sort() };
}

/** openapi.yaml as published: the paths and schemas of features that are off are left out. */
function renderOpenapi(features: SiteSwitches): string {
  return applyFeatureBlocks(readFileSync(join(ROOT, 'openapi.yaml'), 'utf8'), features, 'openapi.yaml', 'yaml');
}

function renderWith(paths: Paths, config: SiteConfig, ctx: TokenContext): RenderedSite {
  const layoutFile = (name: string): string => join(paths.siteDir, 'layouts', `${name}.html`);
  const layout = (name: string): string => {
    const file = display(layoutFile(name));
    return expand(applyFeatureBlocks(readFileSync(layoutFile(name), 'utf8'), ctx.switches, file), ctx, file, 'html');
  };
  const layouts = { base: layout('base'), site: '', page: layout('page'), doc: layout('doc'), legal: layout('legal') };
  const sources = loadPages(paths, ctx);
  // Pages published through "apidocs" are left out: the navigation says only what this build switches on.
  const docs = sources
    .filter((page) => page.layout === 'doc' && !page.unlaunched)
    .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
  const pages = sources.map((page) => ({
    source: page.source,
    outPath: page.outPath,
    url: page.url,
    indexed: page.indexed,
    html: renderPage(page, layouts, docs, config),
  }));
  // The same expansion as [[> footer]] in site/layouts/base.html, so the asset is byte for byte the pages' footer.
  const footerFile = display(join(paths.siteDir, 'partials', 'footer.html'));
  const footer = ctx.partials.footer === undefined ? null : expand('[[> footer]]', ctx, footerFile, 'html');
  const settings = Object.fromEntries(Object.keys(SETTINGS).map((setting) => [setting, ctx.switches[setting as Setting]])) as SiteSettings;
  return { config, features: ctx.features, settings, pages, sitemap: renderSitemap(sources, config), openapi: renderOpenapi(ctx.switches), footer };
}

/** Renders every page in memory. Throws (naming the file) on an unknown token, partial or layout. */
/**
 * Adds ?v=<first 10 hex digits of the file's SHA-256> to every stylesheet <link> and <script> of a page that points at
 * a file of site/public/assets (the module scripts, and session.js, the one classic script, in <head>). Pages are
 * revalidated on every load and assets are not (site/public/_headers), so without it a browser that cached
 * /assets/css/site.css before a deploy paired the new page with the old stylesheet for up to an hour (seen on iOS
 * Safari on 2026-11-28: the new tool grid unstyled). Plain <a> links to an asset are left as they are. A file that does
 * not exist (a test fixture site) keeps its plain URL. Applied by buildSite to the files it writes; renderSite returns
 * the pages without it. The hash is of the bytes this build publishes: `publish` turns a file's repository bytes into
 * those (buildSite passes publishedPublicFile, which applies a script's feature blocks); by default they are the
 * repository bytes.
 */
export function versionAssetLinks(html: string, publicDir: string, publish: (path: string, data: Buffer) => Buffer = (_path, data) => data): string {
  const version = new Map<string, string | null>();
  const of = (path: string): string | null => {
    if (!version.has(path)) {
      const file = join(publicDir, path);
      version.set(path, existsSync(file) ? createHash('sha256').update(publish(path, readFileSync(file))).digest('hex').slice(0, 10) : null);
    }
    return version.get(path) ?? null;
  };
  return html.replace(/<(link|script)\b[^>]*>/g, (tag, name: string) => {
    const attr = name === 'link' ? 'href' : 'src';
    if (name === 'link' && !/\brel="stylesheet"/.test(tag)) return tag;
    return tag.replace(new RegExp(`\\b${attr}="(/assets/[^"?#]+\\.(?:css|js))"`), (whole, path: string) => {
      const v = of(path.slice(1));
      return v === null ? whole : `${attr}="${path}?v=${v}"`;
    });
  });
}

export function renderSite(options: BuildOptions = {}): RenderedSite {
  const paths = resolvePaths(options);
  const { config, ctx } = tokenContext(paths, options);
  return renderWith(paths, config, ctx);
}

const VENDOR_FILES: ReadonlyArray<{ from: string; to: string }> = [
  ...[400, 500, 600, 700].map((weight) => ({
    from: `@fontsource/inter/files/inter-latin-${weight}-normal.woff2`,
    to: `assets/fonts/inter-latin-${weight}-normal.woff2`,
  })),
  { from: '@fontsource/inter/LICENSE', to: 'assets/fonts/inter-LICENSE.txt' },
  { from: '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2', to: 'assets/fonts/jetbrains-mono-latin-400-normal.woff2' },
  { from: '@fontsource/jetbrains-mono/LICENSE', to: 'assets/fonts/jetbrains-mono-LICENSE.txt' },
  ...['normal', 'italic'].map((style) => ({
    from: `@fontsource/source-serif-4/files/source-serif-4-latin-900-${style}.woff2`,
    to: `assets/fonts/source-serif-4-latin-900-${style}.woff2`,
  })),
  { from: '@fontsource/source-serif-4/LICENSE', to: 'assets/fonts/source-serif-4-LICENSE.txt' },
  { from: '@twemoji/svg/license', to: '_emoji/LICENSE.txt' },
];

/** Public files that carry [[tokens]]; everything else in site/public is copied byte for byte, except the browser scripts' feature blocks. */
const TOKENIZED_PUBLIC_FILES = new Set(['robots.txt']);

/** A browser script whose `// feature:x` lines the build applies: under assets/js, not a generated vendor/ bundle. */
export const hasScriptBlocks = (file: string): boolean => file.startsWith('assets/js/') && file.endsWith('.js') && !file.startsWith('assets/js/vendor/');

/**
 * A site/public file (path relative to site/public) as a build with these switches publishes it: a browser
 * script with its feature blocks applied (see the header of this file), _headers with its "# feature:x" blocks
 * applied (the rules of a feature's own files), anything else as it is. A file without blocks comes back as the
 * very same bytes.
 */
export function publishedPublicFile(file: string, data: Buffer, switches: Readonly<Partial<SiteSwitches>>, source: string = `site/public/${file}`): Buffer {
  const syntax = file === '_headers' ? 'yaml' : hasScriptBlocks(file) ? 'js' : null;
  if (syntax === null) return data;
  const text = data.toString('utf8');
  const published = applyFeatureBlocks(text, switches, source, syntax);
  return published === text ? data : Buffer.from(published, 'utf8');
}

/**
 * Renders the site and writes the output directory: pages, sitemap.xml,
 * site/public, self-hosted fonts and the Twemoji SVGs the renderer loads from
 * /_emoji/. Files are overwritten in place and stale ones removed afterwards,
 * so a running `wrangler dev` never sees an empty directory.
 */
export function buildSite(options: BuildOptions = {}): RenderedSite & { outDir: string } {
  const paths = resolvePaths(options);
  // Stale files are deleted from the output directory, so it must never be a source directory.
  if (['package.json', 'site.config.json', '.git'].some((name) => existsSync(join(paths.outDir, name)))) {
    throw new Error(`${paths.outDir}: refusing to build into a source directory`);
  }
  const { config, ctx } = tokenContext(paths, options);
  const site = renderWith(paths, config, ctx);
  const publicDir = join(paths.siteDir, 'public');
  // Without the engine the in-browser tools would load and then fail on the first file.
  if (site.features.localpdf && !existsSync(join(publicDir, LOCAL_PDF_BUNDLE))) {
    throw new Error(`${display(join(publicDir, LOCAL_PDF_BUNDLE))} is missing: run "npm run build:browser" first (npm run build:site does)`);
  }
  // The same for the email signature tool: without its engines, shrinking a signature or a PNG picture would fail.
  for (const bundle of site.features.signature ? [SIGNATURE_HTML_BUNDLE, SIGNATURE_PNG_BUNDLE] : []) {
    if (!existsSync(join(publicDir, bundle))) {
      throw new Error(`${display(join(publicDir, bundle))} is missing: run "npm run build:browser" first (npm run build:site does)`);
    }
  }
  const written = new Set<string>();
  const emit = (rel: string, data: string | Buffer): void => {
    const target = join(paths.outDir, rel);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, data);
    written.add(rel);
  };

  // The written pages link their stylesheets and scripts with ?v=<content hash>; renderSite's pages do not.
  const publish = (file: string, data: Buffer): Buffer => publishedPublicFile(file, data, ctx.switches, display(join(publicDir, file)));
  for (const page of site.pages) emit(page.outPath, versionAssetLinks(page.html, publicDir, publish));
  emit('sitemap.xml', site.sitemap);
  if (site.footer !== null) emit(FOOTER_ASSET, site.footer);

  for (const file of walk(publicDir)) {
    const feature = publicFileFeature(file);
    if (feature !== undefined && !site.features[feature]) continue;
    const data = readFileSync(join(publicDir, file));
    emit(file, TOKENIZED_PUBLIC_FILES.has(file) ? expand(data.toString('utf8'), ctx, display(join(publicDir, file)), 'text') : publish(file, data));
  }

  const modules = join(ROOT, 'node_modules');
  for (const { from, to } of VENDOR_FILES) emit(to, readFileSync(join(modules, from)));
  // The API description the docs link to; kept at the repository root so tools find it there too.
  // The root copy describes every feature; the published one only those this build switches on.
  emit('openapi.yaml', site.openapi);
  const emojiDir = join(modules, '@twemoji/svg');
  for (const file of readdirSync(emojiDir).filter((name) => name.endsWith('.svg'))) {
    emit(`_emoji/${file}`, readFileSync(join(emojiDir, file)));
  }

  for (const file of walk(paths.outDir)) {
    if (!written.has(file)) rmSync(join(paths.outDir, file));
  }
  return { ...site, outDir: paths.outDir };
}

/** Placeholders still visible to visitors: unfilled config values and any <mark class="placeholder"> in a page. */
export function findPlaceholders(site: RenderedSite): Placeholder[] {
  const found = new Map<string, Set<string>>();
  for (const key of CONFIG_KEYS) {
    if (isPlaceholder(site.config[key])) found.set(site.config[key], new Set());
  }
  for (const page of site.pages) {
    for (const match of page.html.matchAll(/<mark class="placeholder">([^<]*)<\/mark>/g)) {
      const value = match[1] ?? '';
      found.set(value, (found.get(value) ?? new Set()).add(page.outPath));
    }
  }
  return [...found].map(([value, pages]) => ({ value, pages: [...pages].sort() }));
}

// ------------------------------------------------------------------ billing provider and site wording

/**
 * The `NAME = "value"` (or `NAME = 'value'`) lines of one table of wrangler.toml, by its header without
 * brackets: "vars" (local development and the tests), "env.staging.vars" or "env.production.vars". Only one-line
 * string values are read (tomlStringAssignment of scripts/deploy3-guard.ts); comment lines and other keys are
 * skipped. The variables the deploy checks need are refused in any other form (unreadVarProblems there), and
 * wherever wrangler itself reads another value of them for production (wranglerVarProblems there), so for those
 * variables this line reader and `wrangler deploy --env production` agree whenever check:golive passes.
 * Throws when the table is missing.
 */
export function wranglerVars(toml: string, table: string): Record<string, string> {
  const lines = toml.split(/\r?\n/);
  const start = lines.findIndex((line) => tomlTableName(line) === table);
  if (start < 0) throw new Error(`wrangler.toml has no [${table}] table`);
  const vars: Record<string, string> = {};
  for (const line of lines.slice(start + 1)) {
    if (tomlTableName(line) !== null) break;
    const assignment = tomlStringAssignment(line);
    if (assignment && /^[A-Z][A-Z0-9_]*$/.test(assignment.key)) vars[assignment.key] = assignment.value;
  }
  return vars;
}

/**
 * The variables a package.json script sets in front of its `npm run build:site` step, e.g.
 * { SITE_FEATURES: 'previews,localpdf,apidocs', SITE_PDF: 'off' } for deploy:production. Throws when the
 * script does not run that step, or sets something that is not NAME=value.
 */
export function deployBuildEnv(scripts: Readonly<Record<string, string>>, script: string): Record<string, string> {
  const step = (scripts[script] ?? '').split('&&').map((part) => part.trim()).find((part) => part.endsWith('npm run build:site'));
  if (!step) throw new Error(`package.json "${script}" does not run npm run build:site`);
  const env: Record<string, string> = {};
  for (const assignment of step.slice(0, -'npm run build:site'.length).trim().split(/\s+/).filter(Boolean)) {
    const match = /^([A-Z_]+)=(.*)$/.exec(assignment);
    if (!match) throw new Error(`package.json "${script}": "${assignment}" is not NAME=value`);
    env[match[1]!] = match[2]!;
  }
  return env;
}

/** The scripts of package.json. */
const packageScripts = (): Record<string, string> =>
  (JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { scripts?: Record<string, string> }).scripts ?? {};

/** The package.json scripts that deploy the site. */
export const DEPLOY_SCRIPTS = ['deploy:staging', 'deploy:production'] as const;

/**
 * Whether a build publishes exactly the features that the build:site step of a deploy script (DEPLOY_SCRIPTS)
 * sets: the builds that go out. Only those stop on a "featuredTool" they do not list. Every other build (the
 * plain build of npm run dev, npm test and npm run smoke, check:golive's, a test's feature set) is never
 * deployed and shows the default featured tool instead (scripts/tools-site.ts featuredToolFor()), so featuring a
 * tool that production lists and the plain build does not keeps those gates green (review finding BEHAVIOUR-0-1).
 */
export function isDeployBuild(features: Readonly<Partial<Record<Feature, boolean>>>, scripts: Readonly<Record<string, string>>): boolean {
  return DEPLOY_SCRIPTS.some((script) => {
    let deploy: SiteFeatures;
    try {
      deploy = siteFeatures(deployBuildEnv(scripts, script));
    } catch {
      return false;
    }
    return FEATURES.every((feature) => deploy[feature] === (features[feature] ?? false));
  });
}

/** The Whop values production needs before it sells through Whop, with the prefix each kind of Whop id has. */
const WHOP_PRODUCTION_IDS: ReadonlyArray<[name: string, prefix: string]> = [
  ['WHOP_COMPANY_ID', 'biz_'],
  ['WHOP_PLAN_STARTER', 'plan_'],
  ['WHOP_PLAN_PRO', 'plan_'],
  ['WHOP_PLAN_TOPUP', 'plan_'],
];

/**
 * Why production may not be deployed as it stands, as far as billing goes (empty when it may). The site
 * must name the provider the Worker bills with: BILLING_PROVIDER "whop" in [env.production.vars] needs the
 * "whop" site feature in deploy:production and the Whop company and plan ids, and any other provider
 * (Paddle) must not publish the Whop wording. Read by `--check-golive`, which deploy:production runs.
 */
export function goLiveBillingProblems(toml: string, scripts: Readonly<Record<string, string>>): string[] {
  const vars = wranglerVars(toml, 'env.production.vars');
  const features = siteFeatures(deployBuildEnv(scripts, 'deploy:production'));
  const problems: string[] = [];
  if (vars.BILLING_PROVIDER === 'whop') {
    for (const [name, prefix] of WHOP_PRODUCTION_IDS) {
      const value = (vars[name] ?? '').trim();
      if (value === '') problems.push(`BILLING_PROVIDER is "whop" in [env.production.vars], but ${name} is empty there.`);
      else if (!value.startsWith(prefix)) problems.push(`${name} in [env.production.vars] is "${value}", which is not a Whop id (it starts with "${prefix}").`);
    }
    if (!features.whop) problems.push('BILLING_PROVIDER is "whop" in [env.production.vars], but deploy:production does not publish the "whop" site feature (add it to its SITE_FEATURES): the site would still name Paddle.');
  } else if (features.whop) {
    problems.push('deploy:production publishes the "whop" site feature, but BILLING_PROVIDER in [env.production.vars] is not "whop": the site would name Whop while the Worker bills through Paddle.');
  }
  return problems;
}

// ------------------------------------------------------------------ how wrangler.toml is read, and the Turnstile site key

/**
 * Why check:golive may not pass as far as reading wrangler.toml goes (empty when it may): a variable the deploy checks
 * read (WATCHED_VARS of scripts/deploy3-guard.ts: AI_ENABLED, TURNSTILE_SITE_KEY and the daily AI budgets) written in a
 * form the line reader does not read (unreadVarProblems), or read by wrangler for `--env production` as another value
 * (wranglerVarProblems: wrangler's own reading, local, no network). goLiveTurnstileProblems reads only the line form,
 * so without this a TURNSTILE_SITE_KEY that wrangler reads otherwise (a quoted key with an escape) would pass.
 * Until deploy 3 went out (2026-12-01) checkGoLive also ran the deploy 3 hold; the commit that recorded deploy 3 took
 * the hold out and kept this check (GO-LIVE.md section 12, "After the deploy").
 */
export function goLiveWranglerReadProblems(toml: string): string[] {
  return [...unreadVarProblems(toml), ...wranglerVarProblems(toml)];
}

/**
 * Cloudflare's Turnstile test site keys (1x00000000000000000000AA, 2x00000000000000000000AB, 1x00000000000000000000BB,
 * 2x00000000000000000000BB, 3x00000000000000000000FF): their widget checks nobody. Their tokens pass with the
 * always-pass test secret, which would let every visitor through the free tools' checks and the free AI previews,
 * and fail with a real secret, which would stop every visitor. Staging uses one; production never may.
 */
const TURNSTILE_TEST_SITE_KEY = /^[123]x0+[A-Za-z]{2}$/;

/**
 * Why production may not be deployed as it stands, as far as Turnstile goes (empty when it may): a test site key as
 * TURNSTILE_SITE_KEY under [env.production.vars]. No key at all is fine: the free AI previews then fail closed
 * (src/ai/limits.ts freePreviewsReady). The secret is not in wrangler.toml, so it cannot be checked here.
 */
export function goLiveTurnstileProblems(toml: string): string[] {
  const key = (wranglerVars(toml, 'env.production.vars').TURNSTILE_SITE_KEY ?? '').trim();
  if (!TURNSTILE_TEST_SITE_KEY.test(key)) return [];
  return [
    `TURNSTILE_SITE_KEY in [env.production.vars] is "${key}", one of Cloudflare's Turnstile test site keys, which check nobody. Put the site key of the production widget for linktocard.com there (GO-LIVE.md section 9b).`,
  ];
}

// ------------------------------------------------------------------ command line

function printTokens(): void {
  const { tokens, partials } = listTokens();
  const width = Math.max(...Object.keys(tokens).map((name) => name.length)) + 4;
  for (const name of Object.keys(tokens).sort()) console.log(`${`[[${name}]]`.padEnd(width)}  ${tokens[name]}`);
  console.log('\nPartials:');
  for (const name of partials) console.log(`[[> ${name}]]`);
}

function checkGoLive(): number {
  const placeholders = findPlaceholders(renderSite());
  const scripts = (JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { scripts?: Record<string, string> }).scripts ?? {};
  const toml = readFileSync(join(ROOT, 'wrangler.toml'), 'utf8');
  const configFile = wranglerConfigFileProblems(ROOT);
  const billing = goLiveBillingProblems(toml, scripts);
  const wranglerRead = goLiveWranglerReadProblems(toml);
  const turnstile = goLiveTurnstileProblems(toml);
  if (configFile.length === 0 && placeholders.length === 0 && billing.length === 0 && wranglerRead.length === 0 && turnstile.length === 0) {
    console.log('Go-live check passed: no placeholders remain on the site.');
    return 0;
  }
  if (placeholders.length > 0) {
    console.error(`Go-live check FAILED: ${placeholders.length} placeholder(s) remain.`);
    for (const { value, pages } of placeholders) {
      console.error(`  ${value}  (shown on ${pages.length} page(s)${pages.length ? `: ${pages.slice(0, 4).join(', ')}${pages.length > 4 ? ', ...' : ''}` : ''})`);
    }
    console.error('Set the real values in site/site.config.json (or SITE_LEGAL_NAME / SITE_LEGAL_ADDRESS) and rebuild.');
  }
  if (configFile.length > 0) {
    console.error('Go-live check FAILED: wrangler deploy would not read wrangler.toml, the file this check reads.');
    for (const problem of configFile) console.error(`  ${problem}`);
  }
  if (wranglerRead.length > 0) {
    console.error('Go-live check FAILED: wrangler.toml sets a variable these checks read in a form they do not read, or wrangler deploy would read another value of it.');
    for (const problem of wranglerRead) console.error(`  ${problem}`);
  }
  if (billing.length > 0) {
    console.error(`Go-live check FAILED: the production billing provider and the site disagree (${billing.length} problem(s)).`);
    for (const problem of billing) console.error(`  ${problem}`);
    console.error('See GO-LIVE-WHOP.md: wrangler.toml [env.production.vars] and package.json deploy:production change together.');
  }
  if (turnstile.length > 0) {
    console.error('Go-live check FAILED: production would get a Turnstile test key.');
    for (const problem of turnstile) console.error(`  ${problem}`);
  }
  return 1;
}

function main(argv: string[]): number {
  if (argv.includes('--tokens')) {
    printTokens();
    return 0;
  }
  if (argv.includes('--check-golive')) return checkGoLive();
  const site = buildSite();
  const switches = FEATURES.map((feature) => `${feature} ${site.features[feature] ? 'on' : 'off'}`).join(', ');
  const settings = (Object.keys(SETTINGS) as Setting[]).map((setting) => `${setting} ${site.settings[setting] ? 'on' : 'off'}`).join(', ');
  console.log(`Built ${site.pages.length} pages into ${display(site.outDir)} (${site.config.url}; features: ${switches}; settings: ${settings})`);
  const placeholders = findPlaceholders(site);
  if (placeholders.length > 0) {
    console.warn(`Note: placeholders remain (${placeholders.map(({ value }) => value).join(', ')}). Run "npm run build:site -- --check-golive" before go-live.`);
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(`Site build failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
