// The production site, audited (owner decision of 2026-11-27). Built with the exact environment that
// `npm run deploy:production` gives `npm run build:site`, it must publish the old production site (the
// build with every feature off, SITE_FEATURES= SITE_PDF=off; since go-live on 2026-11-29 with the Whop
// wording, SITE_FEATURES=whop, as production sells through Whop: GO-LIVE-WHOP.md step 4 and
// tests/node/whop-site.test.ts) plus exactly the approved pages:
//   - the tool hub /tools and the five one-app preview checkers (previews);
//   - /tools/merge-pdf and /tools/image-to-pdf, which run in the browser (localpdf);
//   - the docs pages /docs/bulk, /docs/pdf-tools and /docs/email-images (apidocs), each opening with a
//     notice that its API is not switched on yet;
//   - deploy 1 of the owner's rollout ("Approved: turn on all 12 staging tools in production, in three
//     deploys", 2026-11-30; prepared, not deployed yet): cards from links (linkcards: /docs/link-cards, now
//     without its notice), chart images (charts: the four chart maker pages and /docs/charts) and the Zapier,
//     Make and n8n docs page (integrations: /docs/integrations), with what those three features add to old
//     pages (the list is pinned below; the legal text in tests/node/legal-pages.test.ts).
// Nothing else may change: apart from deploy 1's features, every old page reads as before except the
// footer's tool links and the pricing page's two free-tool lines, no link is broken, and no page outside
// the three docs pages with a notice says that bulk documents, the PDF toolkit API, email images or PDF
// documents are available. The AI image tools (site feature "ai", staging only since 2026-11-28;
// tests/node/ai-site.test.ts) leave no trace. The production Worker switches (wrangler.toml) are checked to
// be off for every API whose site feature is off, and on for every API whose site feature is on. Builds go
// to temp directories, so site/dist is left alone.
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PDF } from '../../src/config';
import { FEATURES, FOOTER_ASSET, LOCAL_PDF_BUNDLE, buildSite, type Feature, type RenderedSite } from '../../scripts/build-site';
import { PRODUCTION_BUILD_ENV, PRODUCTION_SWITCHES } from './helpers/production-switches';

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

/** The approved docs pages with a notice, with the site feature of the API each documents (off in production). */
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
const APPROVED = [...FREE_PAGES, ...Object.keys(API_DOCS), ...Object.keys(DEPLOY_1_PAGES)].sort();

/** Files the free pages need, and the only non-page files production adds: the chart maker's two since deploy 1. */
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
};

/**
 * Words that say one of the switched-off tools is there. None may appear outside the three docs pages with a
 * notice. Cards from links, chart images and the integrations page are on since deploy 1: their words
 * ('/v1/cards', '/v1/link', 'Cards from links', 'chart maker', 'Zapier', 'n8n', 'being prepared for listing', ...)
 * are no longer in this list.
 */
const OFF_TOOL_PHRASES = [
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
  // The PDF toolkit's API is off: nothing outside its docs page may offer to automate a PDF tool.
  'Automate this with the API',
  // AI image tools are off in production (AI_ENABLED "false", site feature "ai" left out).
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
let beforeDeploy1: Built;
let oldPaddle: Built;
let staging: Built;
beforeAll(() => {
  production = build('production', buildEnv('deploy:production'));
  // The old production site as it sells through Whop: every feature off but "whop". The byte comparisons use it.
  old = build('old-production', { SITE_FEATURES: 'whop', SITE_PDF: 'off' });
  // The same with the features of deploy 1: what the free pages and the apidocs notices are compared with.
  oldDeploy1 = build('old-production-deploy-1', { SITE_FEATURES: ['whop', ...DEPLOY_1_FEATURES].join(','), SITE_PDF: 'off' });
  // Production as it was deployed before deploy 1 (the production Worker of 2026-11-30, README.md "Status, stated plainly").
  beforeDeploy1 = build('production-before-deploy-1', { SITE_FEATURES: 'previews,localpdf,apidocs,whop', SITE_PDF: 'off' });
  // The old production site as it was live before go-live, every feature off. The switched-off-tool phrases are
  // looked for against it, so that the Whop text (in `old` too) earns no exemption: it is checked like new text.
  oldPaddle = build('old-production-paddle', { SITE_FEATURES: '', SITE_PDF: 'off' });
  staging = build('staging', buildEnv('deploy:staging'));
});

const pagesOf = (built: Built): string[] => built.site.pages.map((page) => page.outPath).sort();
const html = (built: Built, outPath: string): string => {
  const found = built.html.get(outPath);
  if (found === undefined) throw new Error(`no page ${outPath}`);
  return found;
};

describe('the production build', () => {
  it('is built with previews, localpdf, apidocs and whop, plus linkcards, charts and integrations since deploy 1, and no other API feature', () => {
    expect(buildEnv('deploy:production')).toEqual(PRODUCTION_BUILD_ENV);
    expect(PRODUCTION_BUILD_ENV).toEqual({ SITE_FEATURES: 'previews,localpdf,apidocs,whop,linkcards,charts,integrations', SITE_PDF: 'off' });
    const on = FEATURES.filter((feature) => production.site.features[feature]);
    expect(on).toEqual(['linkcards', 'previews', 'integrations', 'localpdf', 'apidocs', 'charts', 'whop']);
    // PDFs, bulk documents, the PDF toolkit, email images and AI images stay out until deploys 2 and 3.
    expect(FEATURES.filter((feature) => !production.site.features[feature])).toEqual(['pdf', 'batch', 'toolkit', 'email', 'ai']);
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
    expect(pagesOf(production)).toHaveLength(pagesOf(old).length + 18);
    // The connectors page is published since deploy 1 (site feature "integrations"), as on staging.
    expect(pagesOf(production)).toContain('docs/integrations.html');
    expect(pagesOf(staging)).toContain('docs/integrations.html');
    // Deploy 1 adds exactly six pages to production as it was deployed before (/docs/link-cards was there, with its notice).
    expect(pagesOf(production).filter((page) => !pagesOf(beforeDeploy1).includes(page))).toEqual(Object.keys(DEPLOY_1_PAGES).filter((page) => page !== 'docs/link-cards.html').sort());
    expect(pagesOf(beforeDeploy1).filter((page) => !pagesOf(production).includes(page))).toEqual([]);
    // The same holds for every published file: the approved pages and the scripts the free tools load.
    const addedFiles = production.files.filter((file) => !old.files.includes(file));
    expect(addedFiles.sort()).toEqual([...APPROVED, ...FREE_PAGE_FILES].sort());
    expect(old.files.filter((file) => !production.files.includes(file))).toEqual([]);
  });

  it('changes no old page beyond deploy 1\'s features, except the footer\'s tool links, the pricing page\'s free-tool lines and the home page\'s tool grid', () => {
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
      // Compared with the old site plus deploy 1's features: what those add to old pages is pinned in the next test.
      let before = withoutFooter(html(oldDeploy1, outPath));
      if (outPath === 'index.html') {
        // The home page lists the tools of its build: its description, the chips' counts and the tiles follow the
        // features (tests/node/home-tools.test.ts says which tiles). Everything else on it is the same, byte for byte.
        const toolIds = (text: string): string[] => [...text.matchAll(/ data-tool="([a-z-]+)"/g)].map((match) => match[1]!);
        expect(toolIds(withoutFooter(html(old, outPath)))).toEqual(['og-checker', 'card-builder', 'api', 'signed-urls']);
        expect(toolIds(before)).toEqual(['og-checker', 'card-builder', 'link-cards', 'chart-images', 'api', 'signed-urls', 'workflows']);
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
            .replace(/<div class="tool-grid[\s\S]*?<\/div>\n(?=<p class="visually-hidden" id="tool-status")/, '');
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
      expect(footer, outPath).toBe(footerOf(html(old, outPath)));
      // Deploy 1 adds nothing to the footer.
      expect(footerOf(html(oldDeploy1, outPath)), outPath).toBe(footerOf(html(old, outPath)));
    }
    expect(changed).toEqual([]);
    for (const file of ['openapi.yaml', 'robots.txt', '_headers', '_redirects']) {
      expect(readFileSync(join(production.dir, file), 'utf8'), file).toBe(readFileSync(join(oldDeploy1.dir, file), 'utf8'));
    }
    for (const file of ['robots.txt', '_headers', '_redirects']) {
      expect(readFileSync(join(production.dir, file), 'utf8'), file).toBe(readFileSync(join(old.dir, file), 'utf8'));
    }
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
    expect(paths(production).filter((path) => !paths(old).includes(path)).sort()).toEqual(['/v1/cards/from-url', '/v1/chart/{site_id}.{ext}', '/v1/charts', '/v1/link/{site_id}/{template}.{ext}'].sort());
    expect(paths(old).filter((path) => !paths(production).includes(path))).toEqual([]);
    // The PDF, bulk, toolkit, email and AI paths stay out.
    for (const path of paths(production)) expect(path, path).not.toMatch(/^\/v1\/(pdf|batches|certificates|ai)\b/);
  });

  it('lists the free pages and deploy 1\'s pages in sitemap.xml, and not the docs pages of APIs that are off', () => {
    const urls = (built: Built): string[] => [...built.site.sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]!);
    const url = (page: string): string => `${production.site.config.url}/${page.replace(/\.html$/, '')}`;
    const added = urls(production).filter((entry) => !urls(old).includes(entry));
    expect(added.sort()).toEqual([...FREE_PAGES, ...Object.keys(DEPLOY_1_PAGES)].map(url).sort());
    expect(urls(old).filter((entry) => !urls(production).includes(entry))).toEqual([]);
    for (const page of Object.keys(API_DOCS)) expect(urls(production), page).not.toContain(url(page));
    // What deploy 1 adds to the sitemap of production as it was deployed before.
    expect(urls(production).filter((entry) => !urls(beforeDeploy1).includes(entry)).sort()).toEqual(Object.keys(DEPLOY_1_PAGES).map(url).sort());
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

  it('says nowhere outside the three docs pages with a notice that a switched-off tool is available', () => {
    const outside = [...production.html].filter(([outPath]) => !(outPath in API_DOCS));
    expect(outside).toHaveLength(pagesOf(old).length + FREE_PAGES.length + Object.keys(DEPLOY_1_PAGES).length);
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
      for (const phrase of OFF_TOOL_PHRASES) if (visible.includes(phrase) && !before.includes(phrase)) found.push(`${outPath}: ${phrase}`);
      // No page outside the approved docs pages links to one: they document tools that are off
      // (review EXP-1: the in-browser tools sent "Automate this with the API" to /docs/pdf-tools).
      for (const match of page.matchAll(/href="(\/docs\/(?:bulk|pdf-tools|email-images))[#"]/g)) found.push(`${outPath} links to ${match[1]}`);
      for (const match of page.matchAll(/(?:href|src)="(\/(?:docs\/ai-images|tools\/(?:og-image-generator|bulk-blog-covers|ai-qr-code-art)|assets\/(?:js|css)\/ai-tools\.(?:js|css)))[#"]/g)) found.push(`${outPath} links to ${match[1]}`);
      expect(page, outPath).not.toContain('data-ai-tool');
      expect(page, outPath).not.toContain('id="not-switched-on"');
    }
    expect(found).toEqual([]);
    // The in-browser tools say what they are, and the hub lists only what this build publishes.
    const hub = html(production, 'tools.html');
    const main = hub.slice(hub.indexOf('<main'), hub.indexOf('</main>'));
    const listed = [...main.matchAll(/<dt><a href="([^"]+)"/g)].map((match) => match[1]!);
    expect(listed).toEqual([
      '/tools/og-checker',
      ...FREE_PAGES.filter((page) => page.startsWith('tools/') && !page.includes('-pdf')).map((page) => `/${page.replace(/\.html$/, '')}`),
      '/#playground',
      '/tools/chart-maker',
      '/tools/bar-graph-maker',
      '/tools/line-graph-maker',
      '/tools/pie-chart-maker',
      '/tools/merge-pdf',
      '/tools/image-to-pdf',
    ]);
  });

  it('opens each approved docs page with its notice, keeps it noindex and out of the docs navigation', () => {
    for (const [outPath, feature] of Object.entries(API_DOCS)) {
      const page = html(production, outPath);
      const article = page.slice(page.indexOf('<article class="prose">'), page.indexOf('</article>'));
      // Right under the heading, before anything else the page says.
      expect(article, outPath).toMatch(/^<article class="prose">\n<h1>[^<]+<\/h1>\n<p class="alert alert-warn" id="not-switched-on" role="note"><strong>/);
      const notice = text(/<p class="alert alert-warn" id="not-switched-on" role="note">([\s\S]*?)<\/p>/.exec(page)?.[1] ?? '').trim();
      expect(notice, outPath).toMatch(/^Not switched on yet on linktocard\.com\. /);
      expect(notice, outPath).toContain(feature === 'email' ? '403 invalid_signature' : '503 not_configured');
      expect(page, outPath).toContain('<meta name="robots" content="noindex">');
      expect(production.site.pages.find((built) => built.outPath === outPath)?.indexed, outPath).toBe(false);
      // In the full build (staging) the same page has no notice, is indexed and is in the navigation.
      expect(html(staging, outPath), outPath).not.toContain('id="not-switched-on"');
      expect(docsNavOf(html(staging, 'docs.html')), outPath).toContain(`href="/${outPath.replace(/\.html$/, '')}"`);
    }
    for (const [outPath, page] of production.html) {
      for (const docs of Object.keys(API_DOCS)) expect(docsNavOf(page), `${outPath} lists ${docs}`).not.toContain(`href="/${docs.replace(/\.html$/, '')}"`);
    }
    // A docs page has no previous/next pager when it is not in the navigation.
    for (const outPath of Object.keys(API_DOCS)) expect(html(production, outPath), outPath).not.toContain('class="pager"');
  });

  it('publishes deploy 1\'s pages without a notice, indexed, and its docs pages in the docs navigation', () => {
    for (const outPath of Object.keys(DEPLOY_1_PAGES)) {
      const page = html(production, outPath);
      expect(page, outPath).not.toContain('id="not-switched-on"');
      expect(page, outPath).not.toContain('<meta name="robots" content="noindex">');
      expect(production.site.pages.find((built) => built.outPath === outPath)?.indexed, outPath).toBe(true);
      if (outPath.startsWith('docs/')) expect(docsNavOf(html(production, 'docs.html')), outPath).toContain(`href="/${outPath.replace(/\.html$/, '')}"`);
    }
    // /docs/link-cards opened with the notice before deploy 1.
    expect(html(beforeDeploy1, 'docs/link-cards.html')).toContain('id="not-switched-on"');
  });

  it('prints links to pages it does not publish as their text', () => {
    // /docs/bulk links POST /v1/pdf to /docs/pdf (a PDF page) in the full build; production keeps the words.
    expect(html(staging, 'docs/bulk.html')).toContain('<a href="/docs/pdf#post-v1-pdf"><code>POST /v1/pdf</code></a>');
    expect(html(production, 'docs/bulk.html')).not.toContain('href="/docs/pdf');
    expect(html(production, 'docs/bulk.html')).toContain('exactly like a <code>POST /v1/pdf</code> request');
    // The email page's guide is an email-feature page: named, not linked (its notice says so, see the next test).
    expect(html(staging, 'docs/email-images.html')).toContain('href="/guides/personalized-email-images"');
    expect(html(production, 'docs/email-images.html')).not.toContain('href="/guides/');
    // Links among the approved pages stay links.
    expect(html(production, 'docs/pdf-tools.html')).toContain('<a href="/tools/merge-pdf">Merge PDF</a>');
  });

  it('sends no reader to a page it does not publish without saying so (review EXP-5)', () => {
    // A link to an unpublished page becomes its text, so a sentence that says where to read more
    // would point at nothing on linktocard.com. In bulk and pdf-tools those sentences are feature
    // blocks of their target. The two email pages may carry no feature blocks
    // (tests/node/email-content-draft.test.ts), so the email page's notice says that the guide it
    // refers to is not published yet, as the bulk and toolkit notices say of PDF documents.
    const references = ['PDF documents lists', 'described in PDF documents', 'the one in PDF documents', 'the mark of PDF documents'];
    // The docs pages of deploy 1 too (/docs/link-cards was an apidocs page before).
    for (const outPath of [...Object.keys(API_DOCS), ...Object.keys(DEPLOY_1_PAGES).filter((page) => page.startsWith('docs/'))]) {
      const visible = text(html(production, outPath));
      for (const phrase of references) expect(visible, `${outPath}: ${phrase}`).not.toContain(phrase);
      if (outPath !== 'docs/email-images.html') for (const phrase of ['see the guide', 'The guide lists']) expect(visible, `${outPath}: ${phrase}`).not.toContain(phrase);
    }
    const emailNotice = text(/<p class="alert alert-warn" id="not-switched-on" role="note">([\s\S]*?)<\/p>/.exec(html(production, 'docs/email-images.html'))?.[1] ?? '');
    expect(emailNotice).toContain('The guide this page refers to, Personalized email images, is not published here yet either.');
    // The guide is the only page the email page's own text links to that production does not publish.
    const published = new Set(production.site.pages.map((page) => page.url));
    const emailTargets = [...read('site/content/docs/email-images.md').matchAll(/\]\((\/[^)#?\s]*)/g)].map((match) => match[1]!).filter((path) => !path.startsWith('/v1/') && !published.has(path));
    expect([...new Set(emailTargets)]).toEqual(['/guides/personalized-email-images']);
    // What production says instead, where the sentence needs an ending.
    expect(text(html(production, 'docs/bulk.html'))).toContain('Every other limit of a PDF, such as its HTML size and its images, is the one of a POST /v1/pdf request.');
    expect(text(html(production, 'docs/bulk.html'))).toContain('line. The per-minute limit');
    expect(text(html(production, 'docs/pdf-tools.html'))).toContain('on a white background of its own. It is part of the page');
    // The full build keeps every reference, linked, and has no notice.
    expect(html(staging, 'docs/email-images.html')).toContain('see the guide <a href="/guides/personalized-email-images">Personalized email images</a>.');
    expect(html(staging, 'docs/email-images.html')).toContain('The <a href="/guides/personalized-email-images#merge-tags-by-platform">guide</a> lists the platforms');
    expect(html(staging, 'docs/bulk.html')).toContain('<a href="/docs/pdf#starter-templates">PDF documents</a> lists the keys of every starter template.');
    expect(html(staging, 'docs/bulk.html')).toContain('line, as described in <a href="/docs/pdf#the-free-footer-mark">PDF documents</a>.');
    expect(html(staging, 'docs/bulk.html')).toContain('is the one in <a href="/docs/pdf#limits">PDF documents</a>.');
    expect(html(staging, 'docs/pdf-tools.html')).toContain('like the mark of <a href="/docs/pdf#the-free-footer-mark">PDF documents</a>.');
  });

  it('publishes the footer of its pages for the pages the Worker renders', () => {
    for (const built of [production, old, staging]) {
      const asset = readFileSync(join(built.dir, FOOTER_ASSET), 'utf8');
      expect(asset).toBe(built.site.footer);
      for (const [outPath, page] of built.html) expect(footerOf(page), outPath).toBe(asset);
    }
    const asset = readFileSync(join(production.dir, FOOTER_ASSET), 'utf8');
    for (const href of ['/tools', '/tools/merge-pdf', '/tools/image-to-pdf']) expect(asset).toContain(`<a href="${href}">`);
    // Kept out of search results (site/public/_headers).
    expect(read('site/public/_headers')).toMatch(/^\/assets\/partials\/\*\n {2}X-Robots-Tag: noindex$/m);
  });
});
