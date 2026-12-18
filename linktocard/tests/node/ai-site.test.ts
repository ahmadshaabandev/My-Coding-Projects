// AI image tools on the site (site feature "ai", owner's build request of 2026-11-28: "Staging only until
// I approve."): the three tool pages, /docs/ai-images, their tiles and /tools block, the AI rows of the
// API reference and of openapi.yaml, and the AI text of the terms and the privacy policy. All of it is
// published only with the feature: `deploy:staging` has it since 2026-11-28, and `deploy:production` since deploy 3 of
// the owner's rollout (approved 2026-11-30, deployed 2026-12-01: "Deploy 3: numbers approved ... AI pages may be indexed."),
// with SITE_AI_INDEX=on and SITE_AI_FREE_PREVIEWS=off (it goes out without the Turnstile keys, so it offers no free
// preview; staging, which has them, builds with SITE_AI_FREE_PREVIEWS=on). Production as deploy 2 left it
// (DEPLOY_2_BUILD_ENV, `beforeDeploy3` here) has no trace of it; tests/node/production-site.test.ts checks both page by
// page. This file checks what the pages say against the code (AI in src/config.ts, ERROR_STATUS, the interface contract
// of AI-SPEC section 9), the build settings SITE_AI_INDEX, SITE_WEB_RISK and SITE_AI_FREE_PREVIEWS, the page script's
// request builders, and GO-LIVE-AI.md.
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { PLANS, formatCount } from '../../src/billing/plans';
import { AI, AI_MOTIFS, AI_STYLES, BATCH, FEATURE_FLAGS } from '../../src/config';
import { ERROR_STATUS } from '../../src/lib/errors';
import { aiSiteTokens, qrLinkOfLength, qrPngModuleFraction, qrPrintFloors, qrSvgModuleFraction } from '../../scripts/ai-site-tokens';
import { CANVAS, QR_LADDER, checkGrid, placement, plateModules, qrMatrix } from '../../src/ai/qr-layout';
import { FEATURES, SETTINGS, buildSite, renderSite, siteFeatures, siteSettings, type RenderedSite } from '../../scripts/build-site';
import { TOOLS, TOOL_LABELS } from '../../site/tools.catalog';
import { DEPLOY_2_BUILD_ENV, PRODUCTION_BUILD_ENV, PRODUCTION_SWITCHES, stagingAsProduction } from './helpers/production-switches';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const NOW = new Date('2026-11-28T12:00:00Z');
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8');
const temp = mkdtempSync(join(tmpdir(), 'ltc-ai-site-'));
afterAll(() => rmSync(temp, { recursive: true, force: true }));
const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string> };

/** The variables a deploy script sets in front of `npm run build:site`. */
function deployEnv(script: 'deploy:staging' | 'deploy:production'): Record<string, string> {
  const step = (pkg.scripts[script] ?? '').split('&&').map((part) => part.trim()).find((part) => part.endsWith('npm run build:site'));
  if (!step) throw new Error(`${script} does not run npm run build:site`);
  return Object.fromEntries(step.slice(0, -'npm run build:site'.length).trim().split(/\s+/).filter(Boolean).map((assignment) => assignment.split('=') as [string, string]));
}

const build = (env: Record<string, string>): RenderedSite => renderSite({ env, now: NOW });
// Staging's build without the features only staging publishes (STAGING_ONLY_SITE_FEATURES: none since the ship of
// 2026-12-18, which put the email signature tool in production; office files to PDF went there on 2026-12-12), so that
// its terms and privacy policy compare with production's; tests/node/office-site.test.ts tests the office text.
const stagingEnv = stagingAsProduction(deployEnv('deploy:staging'));
const productionEnv = deployEnv('deploy:production');
const staging = build(stagingEnv);
const indexed = build({ ...stagingEnv, SITE_AI_INDEX: 'on' });
const webRisk = build({ ...stagingEnv, SITE_WEB_RISK: 'on' });
const production = build(productionEnv);
// Staging's build without free previews: what each page says where the Worker has no Turnstile keys (production).
const stagingWithoutFreePreviews = build({ ...stagingEnv, SITE_AI_FREE_PREVIEWS: 'off' });
// Production as deploy 2 left it (Worker 269d8f7f): every feature but "ai". What deploy 3 changes, and a way back from it.
const beforeDeploy3 = build({ ...DEPLOY_2_BUILD_ENV });
// A value left exported in the shell changes nothing in a build without "ai" ...
const beforeDeploy3Exported = build({ SITE_AI_INDEX: 'on', SITE_WEB_RISK: 'on', SITE_AI_FREE_PREVIEWS: 'on', ...DEPLOY_2_BUILD_ENV });
// ... nor in production's build since deploy 3, whose script sets all three settings itself (its own value wins over the shell's).
const productionExported = build({ SITE_AI_INDEX: 'off', SITE_WEB_RISK: 'on', SITE_AI_FREE_PREVIEWS: 'on', ...productionEnv });
const aiOnly = build({ SITE_FEATURES: 'ai' });
const plain = build({});

const page = (site: RenderedSite, outPath: string): string => {
  const found = site.pages.find((entry) => entry.outPath === outPath);
  if (!found) throw new Error(`${outPath} is not built`);
  return found.html;
};
const ENTITIES: Record<string, string> = { ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', ndash: '–', mdash: '—', times: '×', nbsp: ' ', hellip: '…' };
const text = (html: string): string =>
  html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(ldquo|rdquo|lsquo|rsquo|ndash|mdash|times|nbsp|hellip);/g, (_match, name: string) => ENTITIES[name] ?? '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
const mainOf = (html: string): string => html.slice(html.indexOf('<main'), html.indexOf('</main>'));
const sitemapUrls = (site: RenderedSite): string[] => [...site.sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]!);

const TOOL_PAGES = { 'tools/og-image-generator.html': 'cover', 'tools/bulk-blog-covers.html': 'bulk', 'tools/ai-qr-code-art.html': 'qr' } as const;
/** Each tool page loads its own script, which imports the shared ai-tools.js. */
const TOOL_SCRIPTS = { 'tools/og-image-generator.html': 'ai-cover', 'tools/bulk-blog-covers.html': 'ai-bulk', 'tools/ai-qr-code-art.html': 'ai-qr' } as const;
/** site/public files published only with the feature (scripts/build-site.ts FEATURE_PUBLIC_FILES). */
const AI_FILES = ['assets/js/ai-tools.js', 'assets/js/ai-cover.js', 'assets/js/ai-qr.js', 'assets/js/ai-bulk.js', 'assets/css/ai-tools.css', 'assets/js/dashboard/ai.js', 'assets/css/dashboard-ai.css'];
type ToolPage = keyof typeof TOOL_PAGES;
const TOOL_PATHS = Object.keys(TOOL_PAGES) as ToolPage[];
/** The game pages (round 1 of 2026-12-10, tests/node/ai-game-site.test.ts): AI pages too, with their own form. */
const GAME_PAGES = ['tools/roblox-thumbnail-maker.html', 'tools/fortnite-thumbnail-maker.html'];
/** The Roblox clothing pages (round 2 of 2026-12-10, tests/node/roblox-clothing-site.test.ts): the maker and its free page of blank templates. */
const CLOTHING_PAGES = ['tools/roblox-clothing-maker.html', 'tools/roblox-shirt-template.html'];
const AI_PAGES = [...TOOL_PATHS, ...GAME_PAGES, ...CLOTHING_PAGES, 'docs/ai-images.html'];
const urlOf = (outPath: string): string => `/${outPath.replace(/\.html$/, '')}`;
const AI_ERROR_CODES = ['ai_credits_required', 'turnstile_failed', 'content_flagged', 'unclean_output', 'upload_refused', 'url_refused', 'ai_unavailable', 'ai_busy', 'ai_timeout'] as const;
const hours = (ms: number): number => ms / 3_600_000;
const minutes = (count: number): string => `${count} minute${count === 1 ? '' : 's'}`;
const credits = `${AI.creditsPerImage} credit${AI.creditsPerImage === 1 ? '' : 's'}`;

describe('the site feature "ai" and its three build settings', () => {
  it('is published by deploy:staging, and by deploy:production since deploy 3 with SITE_AI_INDEX=on, SITE_WEB_RISK=off and SITE_AI_FREE_PREVIEWS=off', () => {
    expect(FEATURES).toContain('ai');
    expect(stagingEnv.SITE_FEATURES?.split(',')).toContain('ai');
    // Deploy 3 of the rollout adds "ai" to production's list ("AI pages may be indexed"); deploy 2's build left it out.
    expect(productionEnv).toEqual(PRODUCTION_BUILD_ENV);
    expect(productionEnv.SITE_FEATURES?.split(',')).toContain('ai');
    expect(DEPLOY_2_BUILD_ENV.SITE_FEATURES.split(',')).not.toContain('ai');
    expect(staging.features.ai).toBe(true);
    expect(production.features.ai).toBe(true);
    expect(beforeDeploy3.features.ai).toBe(false);
    // Staging sets neither SITE_AI_INDEX nor SITE_WEB_RISK (both off by default: its AI pages stay noindex), and
    // SITE_AI_FREE_PREVIEWS=on (its Worker has both Turnstile keys). Production sets all three itself: SITE_AI_INDEX=on
    // (the owner's words), SITE_WEB_RISK=off (no WEB_RISK_API_KEY on the production Worker), SITE_AI_FREE_PREVIEWS=off
    // (deploy 3 goes out before the Turnstile keys, GO-LIVE.md section 12).
    expect(pkg.scripts['deploy:staging']).not.toMatch(/SITE_AI_INDEX|SITE_WEB_RISK/);
    expect(pkg.scripts['deploy:staging']).toContain(' SITE_AI_FREE_PREVIEWS=on npm run build:site ');
    expect(pkg.scripts['deploy:production']).toContain(' SITE_AI_INDEX=on SITE_WEB_RISK=off SITE_AI_FREE_PREVIEWS=off npm run build:site ');
    expect(productionEnv).toMatchObject({ SITE_AI_INDEX: 'on', SITE_WEB_RISK: 'off', SITE_AI_FREE_PREVIEWS: 'off' });
    expect(staging.settings).toEqual({ 'ai-index': false, webrisk: false, 'ai-free-previews': true });
    expect(production.settings).toEqual({ 'ai-index': true, webrisk: false, 'ai-free-previews': false });
    // Its Worker switch is on in production since deploy 3 (tests/node/forbidden-deps.test.ts checks wrangler.toml against this map).
    expect(FEATURE_FLAGS.ai).toBe('AI_ENABLED');
    expect(PRODUCTION_SWITCHES.AI_ENABLED).toBe('true');
    expect(read('wrangler.toml')).not.toMatch(/^WEB_RISK_API_KEY/m);
  });

  it('reads SITE_AI_INDEX, SITE_WEB_RISK and SITE_AI_FREE_PREVIEWS as "on" or off, and only in a build with "ai"', () => {
    expect(SETTINGS).toEqual({ 'ai-index': 'SITE_AI_INDEX', webrisk: 'SITE_WEB_RISK', 'ai-free-previews': 'SITE_AI_FREE_PREVIEWS' });
    const ai = siteFeatures({ SITE_FEATURES: 'ai' });
    const off = siteFeatures({});
    const none = { 'ai-index': false, webrisk: false, 'ai-free-previews': false };
    expect(siteSettings({}, ai)).toEqual(none);
    expect(siteSettings({ SITE_AI_INDEX: 'off', SITE_WEB_RISK: ' off ', SITE_AI_FREE_PREVIEWS: 'off' }, ai)).toEqual(none);
    expect(siteSettings({ SITE_AI_INDEX: 'on' }, ai)).toEqual({ ...none, 'ai-index': true });
    expect(siteSettings({ SITE_WEB_RISK: 'on' }, ai)).toEqual({ ...none, webrisk: true });
    expect(siteSettings({ SITE_AI_FREE_PREVIEWS: ' on ' }, ai)).toEqual({ ...none, 'ai-free-previews': true });
    expect(siteSettings({ SITE_AI_INDEX: 'on', SITE_WEB_RISK: 'on', SITE_AI_FREE_PREVIEWS: 'on' }, off)).toEqual(none);
    for (const value of ['true', '1', 'yes', 'ON', 'of']) {
      expect(() => siteSettings({ SITE_AI_INDEX: value }, ai), value).toThrow(/SITE_AI_INDEX must be "on" or "off"/);
      expect(() => siteSettings({ SITE_WEB_RISK: value }, off), value).toThrow(/SITE_WEB_RISK must be "on" or "off"/);
      expect(() => siteSettings({ SITE_AI_FREE_PREVIEWS: value }, ai), value).toThrow(/SITE_AI_FREE_PREVIEWS must be "on" or "off"/);
    }
    expect(indexed.settings).toEqual({ 'ai-index': true, webrisk: false, 'ai-free-previews': true });
    expect(webRisk.settings).toEqual({ 'ai-index': false, webrisk: true, 'ai-free-previews': true });
    expect(stagingWithoutFreePreviews.settings).toEqual(none);
    expect(aiOnly.settings).toEqual(none);
    expect(beforeDeploy3Exported.settings).toEqual(none);
    expect(productionExported.settings).toEqual({ 'ai-index': true, webrisk: false, 'ai-free-previews': false });
  });

  it('leaves the production build exactly as it is when the settings are exported in the shell (and deploy 2\'s build, which has no "ai")', () => {
    for (const [exported, built] of [
      [productionExported, production],
      [beforeDeploy3Exported, beforeDeploy3],
    ] as const) {
      expect(exported.pages.map((entry) => [entry.outPath, entry.html])).toEqual(built.pages.map((entry) => [entry.outPath, entry.html]));
      expect(exported.sitemap).toBe(built.sitemap);
      expect(exported.openapi).toBe(built.openapi);
    }
  });

  it('publishes the pages, the script and the stylesheet with the feature only', () => {
    for (const outPath of AI_PAGES) {
      for (const site of [staging, production, aiOnly]) expect(site.pages.some((entry) => entry.outPath === outPath), outPath).toBe(true);
      for (const site of [beforeDeploy3, plain]) expect(site.pages.some((entry) => entry.outPath === outPath), outPath).toBe(false);
    }
    const files = (env: Record<string, string>, name: string): string[] => {
      const dir = join(temp, name);
      buildSite({ outDir: dir, env, now: NOW });
      return AI_FILES.filter((file) => existsSync(join(dir, file)));
    };
    expect(files({ SITE_FEATURES: 'ai' }, 'with-ai')).toEqual(AI_FILES);
    expect(files({}, 'without-ai')).toEqual([]);
  });
});

describe('indexing (SITE_AI_INDEX)', () => {
  it('keeps the three tool pages and /docs/ai-images noindex and out of sitemap.xml while it is off', () => {
    for (const site of [staging, aiOnly, webRisk]) {
      for (const outPath of AI_PAGES) {
        const entry = site.pages.find((candidate) => candidate.outPath === outPath)!;
        expect(entry.indexed, outPath).toBe(false);
        expect(entry.html, outPath).toContain('<meta name="robots" content="noindex">');
        expect(sitemapUrls(site), outPath).not.toContain(`${site.config.url}${urlOf(outPath)}`);
      }
    }
  });

  it('lets them be indexed and lists them in sitemap.xml when it is "on"', () => {
    for (const outPath of AI_PAGES) {
      const entry = indexed.pages.find((candidate) => candidate.outPath === outPath)!;
      expect(entry.indexed, outPath).toBe(true);
      expect(entry.html, outPath).not.toContain('name="robots"');
      expect(sitemapUrls(indexed), outPath).toContain(`${indexed.config.url}${urlOf(outPath)}`);
    }
    // Nothing else changes with it.
    const others = (site: RenderedSite): Array<[string, string]> => site.pages.filter((entry) => !AI_PAGES.includes(entry.outPath)).map((entry) => [entry.outPath, entry.html]);
    expect(others(indexed)).toEqual(others(staging));
    expect(sitemapUrls(indexed).filter((url) => !AI_PAGES.some((outPath) => url.endsWith(urlOf(outPath))))).toEqual(sitemapUrls(staging));
  });

  it('holds back /docs/ai-images like the tool pages (owner decision of 2026-11-28), while it stays in the docs navigation', () => {
    expect(read('site/content/docs/ai-images.md').split('\n---\n')[0]!.split('\n')).toContain('noindex: no-ai-index');
    const docs = staging.pages.find((entry) => entry.outPath === 'docs/ai-images.html')!;
    expect(docs.indexed).toBe(false);
    expect(sitemapUrls(staging)).not.toContain(`${staging.config.url}/docs/ai-images`);
    expect(sitemapUrls(indexed)).toContain(`${indexed.config.url}/docs/ai-images`);
    expect(page(staging, 'docs.html')).toMatch(/<nav class="docs-nav"[\s\S]*?href="\/docs\/ai-images"[\s\S]*?<\/nav>/);
    expect(page(beforeDeploy3, 'docs.html')).not.toContain('/docs/ai-images');
    expect(beforeDeploy3.pages.some((entry) => entry.outPath === 'docs/ai-images.html')).toBe(false);
  });

  it('lets production index the three tool pages and /docs/ai-images since deploy 3 ("AI pages may be indexed"), in sitemap.xml and the docs navigation', () => {
    for (const outPath of AI_PAGES) {
      const entry = production.pages.find((candidate) => candidate.outPath === outPath)!;
      expect(entry.indexed, outPath).toBe(true);
      expect(entry.html, outPath).not.toContain('name="robots"');
      expect(sitemapUrls(production), outPath).toContain(`${production.config.url}${urlOf(outPath)}`);
      // Staging's page without its noindex line, byte for byte, as staging prints it without free previews.
      expect(entry.html, outPath).toBe(page(stagingWithoutFreePreviews, outPath).replace('<meta name="robots" content="noindex">\n', ''));
    }
    expect(page(production, 'docs.html')).toMatch(/<nav class="docs-nav"[\s\S]*?href="\/docs\/ai-images"[\s\S]*?<\/nav>/);
  });

  it('reads `noindex: <switch>` like a feature block, and refuses an unknown switch', () => {
    const siteDir = join(temp, 'noindex-site');
    mkdirSync(siteDir, { recursive: true });
    for (const part of ['layouts', 'partials', 'pages']) cpSync(join(ROOT, 'site', part), join(siteDir, part), { recursive: true });
    symlinkSync(join(ROOT, 'site/public'), join(siteDir, 'public'));
    cpSync(join(ROOT, 'site/site.config.json'), join(siteDir, 'site.config.json'));
    const withPage = (noindex: string, env: Record<string, string>): boolean => {
      writeFileSync(join(siteDir, 'pages', 'zz-noindex.html'), `---\ntitle: Test\ndescription: A test page.\nnoindex: ${noindex}\n---\n<main><p>Test.</p></main>\n`);
      const site = renderSite({ siteDir, contentDir: join(ROOT, 'site/content'), env, now: NOW });
      return site.pages.find((entry) => entry.outPath === 'zz-noindex.html')!.indexed;
    };
    expect(withPage('true', { SITE_FEATURES: 'ai', SITE_AI_INDEX: 'on' })).toBe(false);
    expect(withPage('no-ai-index', { SITE_FEATURES: 'ai' })).toBe(false);
    expect(withPage('no-ai-index', { SITE_FEATURES: 'ai', SITE_AI_INDEX: 'on' })).toBe(true);
    // Without "ai" the setting is off, so `no-ai-index` holds.
    expect(withPage('no-ai-index', { SITE_AI_INDEX: 'on' })).toBe(false);
    expect(withPage('charts', { SITE_FEATURES: 'charts' })).toBe(false);
    expect(withPage('charts', {})).toBe(true);
    expect(() => withPage('no-ai-indx', {})).toThrow(/zz-noindex\.html: "noindex": unknown feature "no-ai-indx"/);
    rmSync(join(siteDir, 'pages', 'zz-noindex.html'));
  });
});

describe('the three tool pages', () => {
  it('have their own title, description, Open Graph tags, one h1 and the tool marker', () => {
    const titles = new Set<string>();
    for (const outPath of TOOL_PATHS) {
      const html = page(staging, outPath);
      const title = /<title>([^<]+)<\/title>/.exec(html)?.[1] ?? '';
      const description = /<meta name="description" content="([^"]+)">/.exec(html)?.[1] ?? '';
      expect(title.length, outPath).toBeGreaterThan(20);
      expect(title.length, outPath).toBeLessThan(110);
      expect(description.length, outPath).toBeGreaterThan(80);
      expect(description.length, outPath).toBeLessThan(260);
      titles.add(title);
      expect(html, outPath).toContain(`<meta property="og:title" content="${title}">`);
      expect(html, outPath).toContain(`<meta property="og:description" content="${description}">`);
      expect(html, outPath).toContain(`<meta property="og:url" content="${staging.config.url}${urlOf(outPath)}">`);
      expect(html, outPath).toContain(`<link rel="canonical" href="${staging.config.url}${urlOf(outPath)}">`);
      expect(html.match(/<h1[ >]/g), outPath).toHaveLength(1);
      expect(html, outPath).toContain(`<main class="tool ai-tool" data-ai-tool="${TOOL_PAGES[outPath]}">`);
      expect(html, outPath).toContain(`<script type="module" src="/assets/js/${TOOL_SCRIPTS[outPath]}.js"></script>`);
      expect(html, outPath).toContain('href="/assets/css/ai-tools.css"');
    }
    expect(titles.size).toBe(3);
  });

  it('carry the form fields of the contract, a Turnstile container and a result area', () => {
    const fields: Record<ToolPage, string[]> = {
      'tools/og-image-generator.html': ['title', 'description', 'site_name', 'url', 'check_id', 'style', 'motif', 'layout', 'logo', 'rights'],
      'tools/bulk-blog-covers.html': ['name', 'size', 'style', 'motif', 'layout', 'logo', 'references', 'rights', 'rss_url', 'csv', 'site_name', 'preview_title'],
      'tools/ai-qr-code-art.html': ['url', 'style'],
    };
    for (const outPath of TOOL_PATHS) {
      const html = page(staging, outPath);
      const form = html.slice(html.indexOf('<form class="card card-pop ai-form" id="ai-form"'), html.indexOf('</form>'));
      const names = [...new Set([...form.matchAll(/ name="([a-z_]+)"/g)].map((match) => match[1]))];
      expect(names, outPath).toEqual(fields[outPath]);
      expect(form, outPath).toContain('data-max-palette="' + AI.maxPaletteColours + '"');
      expect(form, outPath).toContain('id="ai-palette"');
      expect(form, outPath).toContain('<div class="tool-widget" id="ai-widget" data-ai-turnstile></div>');
      expect(form, outPath).toContain('id="ai-submit"');
      expect(html, outPath).toMatch(/<section class="card ai-result" id="ai-result"[^>]* hidden>/);
      expect(html, outPath).toContain('<p class="alert alert-info" id="ai-off" hidden>');
      // The style and motif choices are the enums of src/config.ts, nothing else.
      const options = (name: string): string[] => [...(new RegExp(`<select class="select" name="${name}">([\\s\\S]*?)</select>`).exec(form)?.[1] ?? '').matchAll(/<option value="([^"]+)"/g)].map((match) => match[1]!);
      expect(options('style'), outPath).toEqual([...AI_STYLES]);
      if (fields[outPath].includes('motif')) expect(options('motif'), outPath).toEqual(['auto', ...AI_MOTIFS]);
    }
    const cover = page(staging, 'tools/og-image-generator.html');
    expect(cover).toContain(`name="title" required maxlength="${AI.maxChars.title}"`);
    expect(cover).toContain(`name="description" rows="2" maxlength="${AI.maxChars.description}"`);
    expect(cover).toContain(`name="site_name" maxlength="${AI.maxChars.siteName}"`);
    expect(cover).toContain(`maxlength="${AI.qr.maxUrlChars}"`);
    // Reference images are experimental and off (AI.referencesEnabled); the field is hidden until the script shows it.
    expect(page(staging, 'tools/bulk-blog-covers.html')).toContain('<label class="field" data-ai-references hidden>');
    expect(AI.referencesEnabled).toBe(false);
    // The QR page's report form sends POST /api/tools/ai/report.
    const qr = page(staging, 'tools/ai-qr-code-art.html');
    const report = qr.slice(qr.indexOf('<form class="card ai-report"'), qr.indexOf('</form>', qr.indexOf('<form class="card ai-report"')));
    expect([...report.matchAll(/ name="([a-z_]+)"/g)].map((match) => match[1])).toEqual(['url_or_id', 'reason', 'email']);
    expect(report).toContain(`maxlength="${AI.abuse.maxTargetChars}"`);
    expect(report).toContain(`maxlength="${AI.abuse.maxReasonChars}"`);
    expect(qr).toContain('<section class="section" id="report">');
  });

  it('show no example until the lead adds real ones: an empty examples section is hidden', () => {
    for (const outPath of TOOL_PATHS) {
      const html = page(staging, outPath);
      const start = html.indexOf('<section class="section section-alt ai-examples" id="examples"');
      expect(start, outPath).toBeGreaterThan(0);
      const section = html.slice(start, html.indexOf('</section>', start));
      const open = section.slice(0, section.indexOf('>') + 1);
      expect(section, outPath).toContain('EXAMPLES PLACEHOLDER (for the lead)');
      const figures = [...section.matchAll(/<figure class="ai-example">[\s\S]*?<\/figure>/g)].map((match) => match[0]);
      if (figures.length === 0) {
        expect(open, outPath).toMatch(/ hidden>$/);
        expect(section, outPath).not.toMatch(/<img\b/);
      } else {
        // Filled: shown, and every image is a real file of the site with its size and alt text.
        expect(open, outPath).not.toContain(' hidden');
        for (const figure of figures) {
          const src = /<img src="(\/assets\/img\/ai\/[^"]+)"/.exec(figure)?.[1];
          expect(src, outPath).toBeDefined();
          expect(existsSync(join(ROOT, 'site/public', src!)), `${outPath}: ${src}`).toBe(true);
          expect(figure, outPath).toMatch(/ alt="[^"]{10,}"/);
          expect(figure, outPath).toMatch(/ width="\d+" height="\d+"/);
          expect(figure, outPath).toContain('<figcaption>');
        }
      }
    }
  });

  it('answer in their FAQ what the tools do not do', () => {
    const faq: Record<ToolPage, string[]> = {
      'tools/og-image-generator.html': ['Does the AI see my text?', 'What exactly does the AI draw?', 'Can it draw people, faces or logos?', 'What is the free preview?', 'What costs a credit?', 'What is kept, and for how long?', 'Can I add my logo?'],
      'tools/bulk-blog-covers.html': ['Does the AI see my text?', 'What exactly does the AI draw?', 'Can it draw people, faces or logos?', 'Is there a free preview?', 'What costs a credit?', 'What is kept, and for how long?', 'How many covers can I make?', 'Can I add my logo?'],
      'tools/ai-qr-code-art.html': ['Is the QR code part of the picture?', 'Will every phone read it?', 'Can I change the link later?', 'Does the AI see my link?', 'Can it draw people, faces or logos?', 'Which links are refused?', 'What is the free preview?', 'What costs a credit?', 'What is kept, and for how long?'],
    };
    for (const outPath of TOOL_PATHS) {
      const html = page(staging, outPath);
      const faqHtml = html.slice(html.indexOf('<section class="section section-alt" id="faq">'), html.indexOf('</section>', html.indexOf('id="faq"')));
      expect([...faqHtml.matchAll(/<summary>([^<]+)<\/summary>/g)].map((match) => text(match[1]!).trim()), outPath).toEqual(faq[outPath]);
      const visible = text(faqHtml);
      // No user text in the prompt, no people, nothing charged for a refusal, the model named as it is.
      expect(visible, outPath).toMatch(/never part of it/);
      expect(visible, outPath).toContain('There is no way to ask for a particular person, a face swap, an avatar or a likeness');
      expect(visible, outPath).toContain('Nothing is charged for a refused picture.');
      expect(visible, outPath).toContain(`Each full-size image costs ${credits}`);
      expect(visible, outPath).toContain(PLAN_PAID_BY);
      expect(visible, outPath).toMatch(/kept for \d+ hours/);
    }
    const cover = text(page(staging, 'tools/og-image-generator.html'));
    expect(cover).toContain("Black Forest Labs’ FLUX.2 [klein] model, run by Cloudflare Workers AI");
    expect(cover).toContain('The text, the shade behind it for contrast and your logo are drawn by our card renderer');
  });

  it('say on the QR page that the code sits on a solid plate, not blended into the picture, and is checked', () => {
    const qr = text(mainOf(page(staging, 'tools/ai-qr-code-art.html')));
    expect(qr).toContain('a real QR code for your link is placed on a solid light plate in the middle of it. The code is not blended into the picture: the plain plate around it is what lets phones read it.');
    expect(qr).toContain('The code sits on a solid light plate over the picture');
    expect(qr).toContain('Every code is decoded by our server before you see it');
    expect(qr).toContain('no check covers every phone camera');
    expect(qr).toContain('The codes are static');
    expect(qr).toContain('A code that still does not read back is never shown or charged.');
  });

  it('print every number from AI in src/config.ts', () => {
    const cover = text(mainOf(page(staging, 'tools/og-image-generator.html')));
    expect(cover).toContain(`up to ${AI.maxPaletteColours} colours`);
    expect(cover).toContain(`The full-size ${AI.coverSizes.cover.width} × ${AI.coverSizes.cover.height} image costs ${credits}.`);
    expect(cover).toContain(`${AI.previewCover.width} × ${AI.previewCover.height} PNG with a small corner mark, kept for ${hours(AI.freePreviewTtlMs)} hours`);
    expect(cover).toContain(`${AI.freePreviewsPerPagePerIpPerDay} preview${AI.freePreviewsPerPagePerIpPerDay === 1 ? '' : 's'} per page a day, and at most ${AI.freePreviewsPerIpPerDay} previews a day in all`);
    expect(cover).toContain(`A logo you upload is kept for ${hours(AI.uploadTtlMs)} hours`);
    expect(cover).toContain(`at most ${AI.uploads.maxLogoBytes / 1024} KB and ${formatCount(AI.uploads.maxLogoSide)} × ${formatCount(AI.uploads.maxLogoSide)} pixels`);
    const bulk = text(mainOf(page(staging, 'tools/bulk-blog-covers.html')));
    expect(bulk).toContain(`${AI.coverSizes.cover.width} × ${AI.coverSizes.cover.height} for link previews, or ${AI.coverSizes.header.width} × ${AI.coverSizes.header.height} for newsletter headers`);
    expect(bulk).toContain(`At most ${formatCount(AI.maxImagesPerAccountPerDay)} AI images per account per UTC day`);
    expect(bulk).toContain(`up to ${AI.uploads.maxReferences} pictures`);
    const qr = text(mainOf(page(staging, 'tools/ai-qr-code-art.html')));
    expect(qr).toContain(`error correction level ${AI.qr.ecc}`);
    expect(qr).toContain(`a quiet border of ${AI.qr.quietZoneModules} modules`);
    expect(qr).toContain(`a contrast of at least ${AI.qr.minContrast}:1`);
    expect(qr).toContain(`at least ${Math.round(AI.qr.minWidthFraction * 100)}% of the image width`);
    expect(qr).toContain(`${AI.qrPreviewSide} × ${AI.qrPreviewSide} PNG with a small corner mark`);
    expect(qr).toContain(`${AI.qrPaidSide} × ${AI.qrPaidSide} PNG, plus the QR code alone as an SVG file, for ${credits}`);
    expect(qr).toContain(`up to ${AI.qr.maxUrlChars} characters`);
    expect(qr).toContain(`kept for ${AI.abuse.retentionDays} days`);
    expect(AI.qr.verifyScale).toBe(1 / 3);
    expect(qr).toContain('at full size and at one third of the size');
  });
});

/** "AI images are paid from ...", built from AI.freePlanAllowance and the plans (scripts/ai-site-tokens.ts). */
const PLAN_PAID_BY = aiSiteTokens()['ai.paidByText']!;

describe('the words of the AI pages', () => {
  const SOURCES = [
    'site/pages/tools/og-image-generator.html',
    'site/pages/tools/bulk-blog-covers.html',
    'site/pages/tools/ai-qr-code-art.html',
    ...readdirSync(join(ROOT, 'site/partials')).filter((name) => name.startsWith('ai-')).map((name) => `site/partials/${name}`),
    'site/content/docs/ai-images.md',
  ];

  it('type no number themselves: every count, size and time is a [[token]]', () => {
    // What is left after tokens, tags, comments, code and link targets: only these words with digits.
    const allowed = ['FLUX.2', '00:00 UTC', 'IPv4', 'IPv6 /64', '1. Brand preset', '2. Posts'];
    const statuses = new Set([...Object.values(ERROR_STATUS), 200, 202].map(String));
    for (const file of SOURCES) {
      let source = read(file)
        .replace(/^---\n[\s\S]*?\n---\n/, '')
        .replace(/<!--[\s\S]*?-->/g, ' ')
        .replace(/<code>[\s\S]*?<\/code>/g, ' ')
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/`[^`\n]*`/g, ' ')
        // A ratio after a token ("[[ai.qrMinContrast]]:1") is notation, not a number of its own.
        .replace(/\]\]:1\b/g, ']]')
        // A colour code ("#0f172a" in the examples' captions) is notation, not a number of its own.
        .replace(/#[0-9a-f]{6}\b/gi, ' ')
        .replace(/\[\[[^\]]*\]\]/g, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\]\([^)]*\)/g, ']');
      for (const words of allowed) source = source.split(words).join(' ');
      // HTTP statuses of the error tables and the sentences that name one.
      source = source.replace(/(^|[\s(|])(\d{3})(?=[\s,)|])/g, (match, before: string, status: string) => (statuses.has(status) ? before : match));
      expect(source.match(/.{0,30}\d.{0,10}/g), file).toBeNull();
    }
  });

  it('use plain words: no exclamation mark, no superlative, no testimonial', () => {
    for (const outPath of AI_PAGES) {
      const visible = text(mainOf(page(staging, outPath)));
      expect(visible, outPath).not.toContain('!');
      expect(visible, outPath).not.toMatch(/\b(best|fastest|cheapest|amazing|stunning|revolutionary|world-class|testimonial|loved by|trusted by)\b/i);
    }
  });

  it('resolve every token: aiSiteTokens are the numbers of AI', () => {
    const tokens = aiSiteTokens();
    expect(tokens['ai.creditsPerImage']).toBe(String(AI.creditsPerImage));
    expect(tokens['ai.creditsPerImageText']).toBe(credits);
    expect(tokens['ai.previewHours']).toBe(String(hours(AI.freePreviewTtlMs)));
    expect(tokens['ai.backgroundHours']).toBe(String(hours(AI.backgroundTtlMs)));
    expect(tokens['ai.uploadHours']).toBe(String(hours(AI.uploadTtlMs)));
    expect(tokens['ai.freePreviewsPerDay']).toBe(String(AI.freePreviewsPerIpPerDay));
    expect(tokens['ai.timeoutSeconds']).toBe(String(AI.timeoutMs / 1000));
    expect(tokens['ai.abuseRetentionDays']).toBe(String(AI.abuse.retentionDays));
    // Draft 8 (deploy 3): how long the charge of a signed cover URL is remembered, from AI.signedCover.chargeMemoryDays.
    expect(tokens['ai.signedCoverChargeDays']).toBe(String(AI.signedCover.chargeMemoryDays));
    expect(AI.signedCover.chargeMemoryDays).toBe(400);
    expect(tokens['ai.styleCount']).toBe(String(AI_STYLES.length));
    // The Free plan's monthly images do not pay for AI images (AI.freePlanAllowance false, the owner's choice to confirm).
    expect(AI.freePlanAllowance).toBe(false);
    expect(PLAN_PAID_BY).toContain(`The monthly images of the ${PLANS.free.name} plan do not pay for AI images.`);
    for (const outPath of AI_PAGES) expect(page(staging, outPath), outPath).not.toMatch(/\[\[|\]\]/);
  });
});

describe('/docs/ai-images', () => {
  const docs = page(staging, 'docs/ai-images.html');
  const visible = text(mainOf(docs));

  it('documents the API, credits, the free preview, limits, errors, content rules and retention', () => {
    const headings = [...docs.matchAll(/<h2 id="([^"]+)">/g)].map((match) => match[1]);
    expect(headings).toEqual(['what-the-ai-does-and-what-it-does-not', 'styles-motifs-and-colours', 'covers', 'the-free-preview', 'brand-presets', 'batches', 'signed-cover-urls', 'qr-codes', 'what-counts', 'limits', 'errors', 'when-new-ai-images-are-paused', 'content-rules', 'what-is-kept']);
    for (const path of ['POST /v1/ai/covers', 'POST /v1/ai/qr', 'POST /v1/ai/batches', 'GET /v1/ai/batches', 'GET /v1/ai/batches/{id}', 'GET /v1/ai/batches/{id}/zip', 'GET /v1/ai/presets', 'POST /api/ai/covers', 'POST /api/ai/qr']) expect(visible, path).toContain(path);
    expect(visible).toContain('/v1/ai/cover/YOUR_SITE_ID.png?preset=YOUR_PRESET_ID&title=');
    expect(visible).toContain('A signed cover is made and charged once; later views are served from storage and cost nothing.');
    expect(visible).toContain(`\`credits_used\``.replace(/`/g, '') + ' (always ' + AI.creditsPerImage + ')');
    // Round 3 (SITE-H2): "a timeout" named the 504 answer only; a client that times out is no longer one of these.
    expect(visible).toContain('Previews are free. A refused, flagged or failed request, one that answers 504 because the model took too long, and a QR code that does not read back are never charged.');
    expect(visible).not.toContain('a timeout, and a QR code');
    expect(visible).toContain(PLAN_PAID_BY);
    expect(visible).toContain(`${AI.maxImagesPerAccountPerDay.toLocaleString('en-US')} per UTC day, every background drawn counted, redrawn ones included`);
    expect(visible).toContain(`Logo uploads per account ${AI.maxUploadsPerAccountPerDay.toLocaleString('en-US')} per UTC day, refused ones included`);
    expect(visible).toContain(aiSiteTokens()['ai.uploadNeedsText']!);
    expect(visible).toContain('Uploading a logo needs a Starter or Pro plan, or top-up images. An upload costs no credit.');
    // Round 3 (SITE-H2): the limit is per model call, and a whole request can take longer (AI.modelRequestMs).
    expect(visible).toContain(`One call to the model (a drawing or a check) ${AI.timeoutMs / 1000} seconds; a longer call ends the request with 504, not charged`);
    expect(visible).toContain(`One request, until its answer Up to ${minutes(Math.ceil(AI.modelRequestMs / 60_000))}: a background that fails the check is drawn once more, and each drawing is checked`);
    expect(visible).not.toContain('Time to draw one background');
    expect(visible).toContain('The model never sees your text.');
    expect(visible).toContain('Reference images, which a model may follow for the look of a background, are experimental.');
    // Every style and motif of src/config.ts, in its order.
    expect(docs).toContain(AI_STYLES.map((style) => `<code>${style}</code>`).join(', '));
    expect(docs).toContain(AI_MOTIFS.map((motif) => `<code>${motif}</code>`).join(', '));
  });

  it('says what stops and what keeps working while new AI images are paused (src/routes/ai.ts WHILE_OFF)', () => {
    const paused = text(docs.slice(docs.indexOf('<h2 id="when-new-ai-images-are-paused">'), docs.indexOf('<h2 id="content-rules">'))).replace(/ ([,.:;])/g, '$1');
    expect(paused).toContain('Then only new AI images stop');
    expect(paused).toContain('A signed cover URL whose cover was already made and paid for keeps showing that cover, to GET and HEAD, at no charge. Any other signed cover URL answers 503 not_configured');
    for (const path of ['GET /v1/ai/presets', 'DELETE /v1/ai/presets/{id}', 'GET /v1/ai/batches', 'GET /v1/ai/batches/{id}', 'GET /v1/ai/batches/{id}/zip', 'POST /v1/ai/batches/{id}/cancel', 'GET /api/ai/assets', 'DELETE /api/ai/assets/{id}']) expect(paused, path).toContain(path);
    expect(paused).toContain('New AI images are paused.');
    expect(paused).toContain('After a change of plan, the cover keeps the mark it was made with until new AI images are back.');
    expect(paused).toContain('The form that reports a QR code keeps working too.');
    expect(paused.replace(/\( /g, '(').replace(/ \)/g, ')')).toContain('These answer 503 not_configured: everything that would make, check or upload an image (the free previews, covers, QR codes, logo uploads, new batches and resume), and creating or changing a preset (POST and PATCH).');
    // The routes' own list says the same (one entry per kept method and path), and the report form's path.
    const routes = read('src/routes/ai.ts');
    expect(routes.match(/^  \['(GET|DELETE|POST)', \/\^/gm)).toHaveLength(7);
    expect(routes).toContain("export const REPORT_WHILE_OFF = ['POST', '/api/tools/ai/report'] as const;");
  });

  it('lists each AI error code with the status the Worker answers', () => {
    const errors = docs.slice(docs.indexOf('<h2 id="errors">'), docs.indexOf('<h2 id="content-rules">'));
    const rows = [...errors.matchAll(/<td>(\d{3})<\/td>\s*<td><code>([a-z_]+)<\/code><\/td>/g)].map((match) => [match[2]!, Number(match[1])] as const);
    for (const [code, status] of rows) expect(ERROR_STATUS[code as keyof typeof ERROR_STATUS], code).toBe(status);
    for (const code of AI_ERROR_CODES) expect(rows.map(([row]) => row), code).toContain(code);
  });

  it('adds the AI codes to the error table of /docs/api in a build with "ai"', () => {
    const rowsOf = (site: RenderedSite): Array<[string | undefined, number]> => {
      const api = page(site, 'docs/api.html');
      const start = api.indexOf('<h2 id="errors">');
      const errors = api.slice(start, api.indexOf('<h2 ', start + 1));
      return [...errors.matchAll(/<td>(\d{3})<\/td>\s*<td><code>([a-z_]+)<\/code><\/td>/g)].map((match) => [match[2], Number(match[1])]);
    };
    expect(rowsOf(build({ SITE_FEATURES: 'ai', SITE_AI_FREE_PREVIEWS: 'on' }))).toEqual(Object.entries(ERROR_STATUS));
    // turnstile_failed comes only from a free preview, which a build without free previews does not offer.
    expect(rowsOf(aiOnly)).toEqual(Object.entries(ERROR_STATUS).filter(([code]) => code !== 'turnstile_failed'));
    for (const code of AI_ERROR_CODES) expect(page(plain, 'docs/api.html'), code).not.toContain(`<code>${code}</code>`);
  });

  it('is listed on /docs only with the feature', () => {
    expect(page(staging, 'docs.html')).toContain('<a href="/docs/ai-images">AI images</a>: covers, newsletter headers and QR codes');
    expect(text(mainOf(page(plain, 'docs.html')))).toContain('No AI. Nothing is generated; the card shows exactly the text and images you send.');
    expect(text(mainOf(page(staging, 'docs.html')))).not.toContain('No AI. Nothing is generated');
  });
});

describe('the terms and the privacy policy', () => {
  const terms = text(mainOf(page(staging, 'terms.html')));
  const privacy = text(mainOf(page(staging, 'privacy.html')));

  it('carry the AI content rules, the upload promise, refusal and suspension, reports, the QR caveat and the model in terms section 4b', () => {
    expect(page(staging, 'terms.html')).toContain('<h2 id="4b-ai-images">4b. AI images <a class="anchor" href="#4b-ai-images"');
    for (const phrase of [
      "The outputs of the AI image tools are made by Black Forest Labs' FLUX.2 [klein] model, run by Cloudflare Workers AI.",
      'nudity or sexual content;',
      'the face of a real person, a face swap, an avatar or any other likeness of a person;',
      'the logo or mark of a brand that you do not own or may not use;',
      'documents, identity documents or anything that resembles a verification document',
      'anything that impersonates a person, a brand or an organisation;',
      'QR codes that mislead people about where they lead, or that lead to phishing, malware',
      'When you upload a logo or a reference image, you promise that it is yours or that you have the right to use it',
      'A QR code that passed our check is not guaranteed to scan on every device',
      'We may refuse to make an image, remove an image or a QR code made with the service, and suspend or close an account that breaks these rules.',
      'Anyone can report an AI image or a QR code made with the service',
      // Draft 9, approved for deploy 3 (2026-11-30: "Drafts 8 and 9 approved."), after the QR caveat.
      'test it before you print it. A background drawn by the model may look like pictures it draws for other people, and we do not promise that it can be protected by copyright. We may refuse to make an image',
    ]) expect(terms, phrase).toContain(phrase);
    // The "no AI" sentence of the other builds is replaced, not contradicted.
    expect(terms).not.toContain('and no AI or face generation');
    expect(text(mainOf(page(beforeDeploy3, 'terms.html')))).toContain('no video or GIF output, and no AI or face generation.');
    // Production since deploy 3 prints section 4b as staging does, draft 9 once.
    const productionTerms = text(mainOf(page(production, 'terms.html')));
    expect(productionTerms).not.toContain('and no AI or face generation');
    expect(productionTerms.split('we do not promise that it can be protected by copyright').length - 1).toBe(1);
    expect(productionTerms).toBe(terms);
  });

  it('say in the privacy policy what goes to Cloudflare Workers AI and what is kept, and name Google only with SITE_WEB_RISK', () => {
    for (const phrase of [
      'the image prompt that our server writes from your choices (our own words and the colours you picked) and, if you use them, your reference images. It never sends the text you set on the image, the page you make it for or the link of a QR code.',
      'Cloudflare lists that model as zero data retention.',
      'FLUX.2 [klein] 4B',
      'stored in Cloudflare R2',
      "our server asks Cloudflare's security DNS resolver about its domain name; only the domain name is sent",
      'Refused QR links and abuse reports',
      `AI previews, and the full-size background behind each: ${hours(AI.freePreviewTtlMs)} hours, then deleted.`,
      `Backgrounds drawn for your account and not used in a full-size image: ${hours(AI.backgroundTtlMs)} hours.`,
      `Logos and reference images: ${hours(AI.uploadTtlMs)} hours`,
      `Refused QR links and abuse reports: ${AI.abuse.retentionDays} days.`,
      'We use three outside companies.',
      // Draft 8, approved for deploy 3 (2026-11-30: "Drafts 8 and 9 approved."): AI batches, and the charge record of a signed cover URL.
      'AI batches: a batch and its items (the titles, descriptions and links, and the address of its feed) are kept until your account is deleted.',
      `Signed cover URLs: for each one we count, a record that it was counted (your account id and a one-way hash, no text from the cover), kept for ${AI.signedCover.chargeMemoryDays} days from that count so it is not counted again, and deleted with your account.`,
    ]) expect(privacy, phrase).toContain(phrase);
    expect(privacy).not.toContain('the items of a batch are kept with the batch');
    expect(privacy).toContain('kept for 400 days from that count so it is not counted again');
    // Production since deploy 3 prints the privacy policy as staging does (no Web Risk text: SITE_WEB_RISK=off).
    expect(text(mainOf(page(production, 'privacy.html')))).toBe(privacy);
    expect(privacy).not.toMatch(/Google|Web Risk/);
    const withWebRisk = text(mainOf(page(webRisk, 'privacy.html')));
    expect(withWebRisk).toContain('We use four outside companies.');
    expect(withWebRisk).toContain('The whole link of each QR code is also sent to Google Web Risk');
    expect(withWebRisk).toContain('Google Web Risk, a list of unsafe web addresses that the AI QR code tool checks links against');
    // Only the privacy policy changes with SITE_WEB_RISK.
    const others = (site: RenderedSite): Array<[string, string]> => site.pages.filter((entry) => entry.outPath !== 'privacy.html').map((entry) => [entry.outPath, entry.html]);
    expect(others(webRisk)).toEqual(others(staging));
    for (const site of [beforeDeploy3, plain]) expect(text(mainOf(page(site, 'privacy.html'))), 'no AI text').not.toMatch(/Workers AI|Web Risk|AI image|AI preview/);
  });

  it('date the AI text with updated.ai, 2026-12-04 for drafts 20 and 21 (2026-12-01 for deploy 3); the Web Risk text has no date until it is switched on', () => {
    // Drafts 8 and 9 changed the AI text on 2026-11-30, the day of deploy 3's approval, and drafts 16 to 19 on
    // 2026-12-01 (deploy 3's day). Drafts 20 and 21 (the unpaid AI image clean-up) go out with the one release of
    // GO-LIVE.md sections 14 to 17: 2026-12-04, the provisional ship day, to be raised to the production day (UTC) if
    // it is later (GO-LIVE.md section 18; tests/node/legal-pages.test.ts).
    for (const file of ['site/content/terms.md', 'site/content/privacy.md']) {
      const front = read(file).split(/^---$/m)[1] ?? '';
      expect(front, file).toMatch(/^updated\.ai: 2026-12-04$/m);
      expect(front, file).not.toMatch(/^updated\.webrisk:/m);
    }
    // Every AI sentence sits in an ai block (or a webrisk or ai-free-previews one): the build without them prints none of it.
    for (const file of ['site/content/terms.md', 'site/content/privacy.md', 'site/content/docs.md', 'site/content/docs/api.md', 'site/content/compare/bannerbear.md', 'site/pages/index.html', 'site/pages/tools/share-card-builder.html', 'site/pages/tools.html']) {
      const blocks = [...read(file).matchAll(/<!-- feature:(ai|no-ai|webrisk|no-webrisk|ai-free-previews|no-ai-free-previews) -->/g)].length;
      expect(blocks, file).toBeGreaterThan(0);
    }
  });
});

describe('the home page and /tools', () => {
  const AI_TILES = ['og-image-generator', 'bulk-blog-covers', 'ai-qr-code-art'];

  it('list the three tools in the AI images column as "Free + credits" with free previews, "Credits" without, only with the feature', () => {
    for (const id of AI_TILES) {
      const tool = TOOLS.find((entry) => entry.id === id);
      expect(tool, id).toBeDefined();
      expect(tool?.features, id).toEqual(['ai']);
      // Their own group since the home page became a neutral hub (owner's spec of 2026-11-30).
      expect(tool?.category, id).toBe('ai');
      expect(TOOL_LABELS[tool!.label].text, id).toBe('Free + credits');
      expect(tool?.href, id).toBe(`/tools/${id}`);
    }
    const home = page(staging, 'index.html');
    const images = home.slice(home.indexOf('<section class="tool-col" data-col="ai"'), home.indexOf('</section>', home.indexOf('data-col="ai"')));
    for (const id of AI_TILES) {
      const tile = new RegExp(`<a [^>]*data-tool="${id}"[\\s\\S]*?</a>`).exec(images)?.[0] ?? '';
      expect(tile, id).toContain(`href="/tools/${id}"`);
      expect(text(tile), id).toContain('Free + credits');
      expect(page(beforeDeploy3, 'index.html'), id).not.toContain(`data-tool="${id}"`);
      expect(page(production, 'index.html'), id).toContain(`data-tool="${id}"`);
      // Without free previews (production) the tool has no free page: "Credits", and not under "Free only".
      expect(TOOLS.find((entry) => entry.id === id)?.freeNeeds, id).toBe('ai-free-previews');
      const productionTile = new RegExp(`<a [^>]*data-tool="${id}"[\\s\\S]*?</a>`).exec(page(production, 'index.html'))?.[0] ?? '';
      expect(text(productionTile).trim().endsWith('Credits C'), id).toBe(true);
      expect(productionTile, id).not.toContain('data-free');
      expect(tile, id).toContain('data-free');
    }
  });

  it('give /tools an "AI images" block with the three pages, only with the feature and free previews', () => {
    const hub = page(staging, 'tools.html');
    const block = hub.slice(hub.indexOf('<h2>AI images</h2>'), hub.indexOf('</dl>', hub.indexOf('<h2>AI images</h2>')));
    expect([...block.matchAll(/<dt><a href="([^"]+)"/g)].map((match) => match[1])).toEqual(AI_TILES.map((id) => `/tools/${id}`));
    expect(text(block)).toContain('the model never sees your text');
    expect(text(block)).toContain('Free previews; full-size images use credits.');
    expect(page(beforeDeploy3, 'tools.html')).not.toContain('AI images');
    // /tools lists the free tools ("No account needed."): without free previews the AI tools are not among them.
    for (const site of [production, stagingWithoutFreePreviews]) {
      expect(page(site, 'tools.html')).not.toContain('AI images');
      for (const id of AI_TILES) expect(page(site, 'tools.html'), id).not.toContain(`/tools/${id}`);
    }
  });

  it('replace the "no AI" sentences of the share card builder (the home page before 2026-11-30) and the Bannerbear comparison with true ones', () => {
    const builder = (site: RenderedSite): string => text(mainOf(page(site, 'tools/share-card-builder.html')));
    expect(builder(staging)).not.toContain('it does not generate images with AI');
    expect(builder(staging)).toContain('Its AI image tools are the one place where AI is used');
    expect(builder(beforeDeploy3)).toContain('it does not make video or GIFs, and it does not generate images with AI.');
    expect(builder(production)).toContain('Its AI image tools are the one place where AI is used');
    // The home page makes neither claim since that answer moved.
    for (const site of [staging, beforeDeploy3, production]) expect(text(mainOf(page(site, 'index.html')))).not.toMatch(/generate images with AI|the one place where AI is used/);
    const compare = text(mainOf(page(staging, 'compare/bannerbear.html')));
    expect(compare).not.toContain('We have no AI features.');
    expect(compare).toContain('our AI image tools only draw background pictures for covers and QR codes');
    expect(compare).toContain('no video or GIF and no AI other than the background pictures of the AI image tools.');
    expect(text(mainOf(page(beforeDeploy3, 'compare/bannerbear.html')))).toContain('We have no AI features.');
    expect(text(mainOf(page(production, 'compare/bannerbear.html')))).toBe(compare);
  });
});

describe('openapi.yaml', () => {
  const raw = read('openapi.yaml');
  const AI_PATHS = [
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
  ];
  const pathsOf = (yaml: string): string[] => [...yaml.matchAll(/^ {2}(\/\S+):$/gm)].map((match) => match[1]!);
  const schema = (name: string): string => {
    const start = raw.indexOf(`\n    ${name}:\n`);
    if (start < 0) throw new Error(`no schema ${name}`);
    const next = /\n {4}\S/.exec(raw.slice(start + 1));
    return raw.slice(start, next ? start + 1 + next.index : undefined);
  };
  const keys = (block: string): string[] => [...block.matchAll(/^ {8}([a-z_]+):$/gm)].map((match) => match[1]!);
  const required = (block: string): string[] => /^ {6}required: \[([^\]]*)\]$/m.exec(block)?.[1]?.split(',').map((name) => name.trim()) ?? [];

  it('publishes the AI paths only with the feature', () => {
    expect(pathsOf(staging.openapi).filter((path) => path.startsWith('/v1/ai/'))).toEqual(AI_PATHS);
    expect(pathsOf(aiOnly.openapi).filter((path) => path.startsWith('/v1/ai/'))).toEqual(AI_PATHS);
    expect(pathsOf(production.openapi).filter((path) => path.startsWith('/v1/ai/'))).toEqual(AI_PATHS);
    for (const site of [beforeDeploy3, plain]) {
      expect(site.openapi).not.toMatch(/\/v1\/ai\/|Ai[A-Z][a-zA-Z]+:|AI images/);
      for (const code of AI_ERROR_CODES) expect(site.openapi, code).not.toMatch(new RegExp(`^ {8}- ${code}$`, 'm'));
    }
    for (const code of AI_ERROR_CODES) expect(aiOnly.openapi, code).toMatch(new RegExp(`^ {8}- ${code}$`, 'm'));
  });

  it('matches the interface contract and the numbers of AI', () => {
    expect(keys(schema('AiCoverRequest')).sort()).toEqual(['background_id', 'description', 'layout', 'logo_id', 'motif', 'palette', 'preset_id', 'site_name', 'size', 'style', 'title'].sort());
    expect(required(schema('AiCover'))).toEqual(['id', 'url', 'width', 'height', 'credits_used', 'meta_tags', 'usage']);
    expect(keys(schema('AiQrRequest')).sort()).toEqual(['background_id', 'motif', 'palette', 'style', 'url']);
    // Every documented path is a route of src/routes/ai.ts (the /v1 surface is aiApiRouter, mounted at /v1/ai).
    const routes = read('src/routes/ai.ts');
    for (const path of AI_PATHS) {
      const route = path.slice('/v1/ai'.length).replace(/\{[a-z_]+\}/g, ':id').replace(/:id\.png$/, '*');
      const found = routes.includes(`'${route}'`) || (route === '/cover/*' && routes.includes("get('/cover/*'"));
      expect(found, path).toBe(true);
    }
    expect(required(schema('AiQrRequest'))).toEqual(['url', 'style']);
    expect(required(schema('AiQr'))).toEqual(['id', 'png_url', 'svg_url', 'verified', 'credits_used']);
    expect(required(schema('AiBatchRequest'))).toEqual(['preset_id', 'source']);
    expect(schema('AiStyle')).toContain(`enum: [${AI_STYLES.join(', ')}]`);
    expect(schema('AiPalette')).toContain(`maxItems: ${AI.maxPaletteColours}`);
    expect(schema('AiQrRequest')).toContain(`maxLength: ${AI.qr.maxUrlChars}`);
    const qr = raw.slice(raw.indexOf('\n  /v1/ai/qr:\n'), raw.indexOf('\n  /v1/ai/presets:\n'));
    expect(qr).toContain(`(error correction ${AI.qr.ecc})`);
    expect(qr).toContain(`a quiet zone of ${AI.qr.quietZoneModules} modules`);
    expect(qr).toContain(`at least ${AI.qr.minContrast}:1`);
    expect(qr).toContain(`at least ${Math.round(AI.qr.minWidthFraction * 100)}% of the image width`);
    expect(AI.creditsPerImage).toBe(1);
    expect(schema('AiCover')).toMatch(/credits_used:\n {10}type: integer\n {10}enum: \[1\]/);
  });
});

// The page scripts are browser ES modules; they are loaded through a computed path so that the Node
// tsconfig does not type-check them (as in tests/node/charts-site.test.ts).
type Problem = { code: string | null; title: string; message: string; reason?: string | null; action?: { text: string; href: string } };
interface AiToolsModule {
  API: Record<string, string>;
  URL_REASONS: Record<string, string>;
  paletteOf(values: unknown[], max: number): string[];
  coverPreviewRequest(values: Record<string, unknown>, token: string, maxPalette: number): Record<string, unknown>;
  qrPreviewRequest(values: Record<string, unknown>, token: string, maxPalette: number): Record<string, unknown>;
  coverRequest(values: Record<string, unknown>, maxPalette: number): Record<string, unknown>;
  qrRequest(values: Record<string, unknown>, maxPalette: number): Record<string, unknown>;
  presetRequest(values: Record<string, unknown>, maxPalette: number): Record<string, unknown>;
  batchRequest(presetId: string, values: Record<string, unknown>): Record<string, unknown>;
  reportRequest(values: Record<string, unknown>): Record<string, unknown>;
  describeAiError(status: number, body: unknown): Problem & { heldUntil?: string };
  BUSY_REASONS: Record<string, [string, string]>;
  heldUntilText(heldUntil: unknown): string;
  localTime(iso: string): string;
  FREE_PREVIEWS_OFF_REASON: string;
  freePreviewsOn(ai: unknown): boolean;
  aiCreditsLeft(me: unknown, ai: unknown): number;
  cutText(text: string, max: number): string;
  firstCsvTitle(text: string): string;
}
const JS = join(ROOT, 'site/public/assets/js');
const script = (await import(join(JS, 'ai-tools.js'))) as AiToolsModule;
const qrScript = (await import(join(JS, 'ai-qr.js'))) as { urlProblem(value: string, max: number): string | null };
const bulkScript = (await import(join(JS, 'ai-bulk.js'))) as { batchStatusText(batch: Record<string, unknown>): string; BATCH_ENDED: string[] };
const checker = (await import(join(JS, 'og-checker.js'))) as {
  coverPaidText(creditsPerImage: unknown): string;
  matchCoverCta(box: unknown, load: () => Promise<unknown>): Promise<void>;
  COVER_CHECKS: string[];
  COVER_CHECK_KEY: string;
  needsCover(checks: unknown): boolean;
  coverHref(base: string, result: unknown): string | null;
  coverText(result: unknown): Record<string, string>;
};
const dashHelpers = (await import(join(JS, 'dashboard/helpers.js'))) as { dashboardTabs(config: unknown, me?: unknown, published?: string[]): Array<{ id: string; label: string }> };
const AI_SCRIPTS = ['ai-tools.js', 'ai-cover.js', 'ai-qr.js', 'ai-bulk.js', 'dashboard/ai.js'];
/** The error codes the contract (AI-SPEC section 9) asks the pages to explain. */
const CONTRACT_CODES = ['content_flagged', 'unclean_output', 'url_refused', 'ai_busy', 'rate_limited', 'turnstile_failed', 'ai_credits_required', 'quota_exceeded'];

describe('the page scripts', () => {
  it('name the routes the Worker serves', () => {
    expect(script.API).toEqual({
      coverPreview: '/api/tools/ai/cover-preview',
      covers: '/api/ai/covers',
      gameImages: '/api/ai/game-images',
      clothing: '/api/ai/clothing',
      qrPreview: '/api/tools/ai/qr-preview',
      qr: '/api/ai/qr',
      uploads: '/api/ai/uploads',
      assets: '/api/ai/assets',
      presets: '/api/ai/presets',
      batches: '/api/ai/batches',
      report: '/api/tools/ai/report',
      config: '/api/config',
      me: '/api/me',
    });
    const routes = read('src/routes/ai.ts');
    for (const path of ["'/ai/cover-preview'", "'/ai/qr-preview'", "'/ai/report'", "'/covers'", "'/qr'", "'/game-images'", "'/clothing'", "'/uploads'", "'/assets'"]) expect(routes, path).toContain(path);
  });

  it('build request bodies with the fields of the routes only, and the palette as #rrggbb', () => {
    const max = AI.maxPaletteColours;
    const service = read('src/ai/service.ts');
    const fieldsOf = (name: string): string[] => (new RegExp(`const ${name} = \\[([^\\]]*)\\]`).exec(service)?.[1] ?? '').split(',').map((field) => field.trim().replace(/'/g, '')).filter(Boolean);
    expect(script.paletteOf(['#ABCDEF', '#abcdef', 'red', ' #123456 ', '#000000', '#ffffff'], max)).toEqual(['#abcdef', '#123456', '#000000'].slice(0, max));
    const preview = script.coverPreviewRequest({ title: ' Hello ', description: '', site_name: 'example.com', url: '', check_id: '', style: 'geometric', palette: ['#112233'], motif: 'auto', layout: 'center' }, 'token', max);
    expect(preview).toEqual({ title: 'Hello', site_name: 'example.com', style: 'geometric', palette: ['#112233'], motif: 'auto', layout: 'center', turnstile_token: 'token' });
    // From a check, an empty title is left out: the server takes the check's own.
    expect(script.coverPreviewRequest({ title: ' ', check_id: 'chk_abc', style: 'geometric' }, 't', max)).toEqual({ check_id: 'chk_abc', style: 'geometric', layout: 'left', turnstile_token: 't' });
    const full = script.coverPreviewRequest({ title: 'T', description: 'D', site_name: 'S', url: 'https://example.com/', check_id: 'chk_1', style: 'watercolor', palette: [], motif: 'waves', layout: 'left' }, 't', max);
    expect(Object.keys(full).filter((key) => !fieldsOf('COVER_PREVIEW_FIELDS').includes(key))).toEqual([]);
    expect(full).not.toHaveProperty('palette');
    expect(script.coverPreviewRequest({ title: 'T', style: 'geometric', layout: 'anything' }, 't', max).layout).toBe('left');
    const cover = script.coverRequest({ title: 'T', style: 'geometric', background_id: 'bg_1', size: 'header', logo_id: '', preset_id: '' }, max);
    expect(cover).toEqual({ background_id: 'bg_1', title: 'T', style: 'geometric', layout: 'left', size: 'header' });
    expect(Object.keys(script.coverRequest({ title: 'T', description: 'D', site_name: 'S', style: 's', palette: ['#000000'], motif: 'm', preset_id: 'p', logo_id: 'l', size: 'cover' }, max)).filter((key) => !fieldsOf('COVER_FIELDS').includes(key))).toEqual([]);
    expect(script.qrPreviewRequest({ url: ' https://example.com/menu ', style: 'neon-night', palette: ['#00ff00'] }, 'tok', max)).toEqual({ url: 'https://example.com/menu', style: 'neon-night', palette: ['#00ff00'], turnstile_token: 'tok' });
    expect(Object.keys(script.qrPreviewRequest({ url: 'u', style: 's', palette: ['#000000'], motif: 'waves' }, 't', max)).filter((key) => !fieldsOf('QR_PREVIEW_FIELDS').includes(key))).toEqual([]);
    expect(script.qrRequest({ url: 'https://example.com/', style: 'bold-flat', background_id: '' }, max)).toEqual({ url: 'https://example.com/', style: 'bold-flat' });
    expect(Object.keys(script.qrRequest({ url: 'u', style: 's', palette: ['#000000'], motif: 'waves', background_id: 'b' }, max)).filter((key) => !fieldsOf('QR_FIELDS').includes(key))).toEqual([]);
    expect(script.presetRequest({ name: ' Blog ', style: 'geometric', palette: ['#ABCDEF', 'x'], motif: '', layout: 'center', size: 'header', logo_id: '' }, max)).toEqual({ name: 'Blog', style: 'geometric', palette: ['#abcdef'], motif: 'auto', layout: 'center', size: 'header' });
    expect(script.presetRequest({ name: 'B', style: 'geometric', logo_id: null }, max)).toMatchObject({ logo_id: null, size: 'cover', layout: 'left' });
    expect(script.batchRequest('aip_1', { rss_url: 'https://example.com/feed.xml', csv: 'title\nA' })).toEqual({ preset_id: 'aip_1', source: { rss_url: 'https://example.com/feed.xml' } });
    expect(script.batchRequest('aip_1', { rss_url: ' ', csv: 'title\nA' })).toEqual({ preset_id: 'aip_1', source: { csv: 'title\nA' } });
    expect(script.batchRequest('aip_1', { items: [{ title: 'A' }] })).toEqual({ preset_id: 'aip_1', source: { items: [{ title: 'A' }] } });
    expect(script.reportRequest({ url_or_id: ' https://example.com ', reason: ' Phishing ', email: '' })).toEqual({ url_or_id: 'https://example.com', reason: 'Phishing' });
    expect(Object.keys(script.reportRequest({ url_or_id: 'a', reason: 'b', email: 'c@example.com' }))).toEqual(fieldsOf('REPORT_FIELDS'));
  });

  it('explain every error code of the contract in their own words, with the next step', () => {
    for (const code of CONTRACT_CODES) {
      const problem = script.describeAiError(ERROR_STATUS[code as keyof typeof ERROR_STATUS], { error: { code, message: 'Server text.' } });
      expect(problem.code, code).toBe(code);
      expect(problem.title, code).not.toMatch(/HTTP|did not work/);
      expect(problem.message.length, code).toBeGreaterThan(5);
    }
    for (const code of ['ai_credits_required', 'quota_exceeded']) expect(script.describeAiError(402, { error: { code, message: 'm' } }).action?.href, code).toBe('/pricing');
    // Every code an AI route answers has a title of its own.
    for (const code of [...AI_ERROR_CODES, 'invalid_request', 'not_configured', 'not_found', 'payload_too_large']) {
      expect(script.describeAiError(ERROR_STATUS[code as keyof typeof ERROR_STATUS] ?? 400, { error: { code, message: 'm' } }).title, code).not.toBe('That did not work.');
    }
    expect(script.describeAiError(0, null).title).toBe('The server could not be reached.');
    expect(script.describeAiError(502, '<html>').title).toContain('HTTP 502');
  });

  it('a 2xx answer whose body this page cannot read (WORD-1): the approved sentence, never "The request failed (HTTP 200)."', () => {
    // GET /api/config answering 200 with a page that is not JSON (request() gives body null), or JSON that is not ours.
    for (const [status, body] of [
      [200, null],
      [200, '<html>'],
      [204, null],
      [299, 42],
    ] as const) {
      const problem = script.describeAiError(status, body);
      expect(problem, `${status} ${String(body)}`).toMatchObject({ code: null, title: 'The server sent a reply this page could not read.', message: 'Reload the page and try again.' });
    }
    // Error answers keep their words.
    expect(script.describeAiError(404, null)).toMatchObject({ title: 'The request failed (HTTP 404).', message: 'Reload the page and try again.' });
    expect(script.describeAiError(503, null).title).toBe('The server had a problem (HTTP 503).');
  });

  it('the daily limit (503 ai_busy with no reason) says its title once: the page\'s own message under it, not the server\'s, which starts with the same sentence', () => {
    const server = 'AI images have reached their limit for today. Try again after 00:00 UTC. Nothing was charged.';
    expect(read('src/ai/budget.ts')).toContain(`'${server}'`);
    const problem = script.describeAiError(503, { error: { code: 'ai_busy', message: server } });
    expect(problem).toMatchObject({ code: 'ai_busy', title: 'AI images have reached their limit for today.', message: 'Try again after 00:00 UTC. Nothing was charged.' });
    expect(`${problem.title} ${problem.message}`).toBe(server);
    // Without the server's message too.
    expect(script.describeAiError(503, { error: { code: 'ai_busy' } })).toMatchObject({ title: 'AI images have reached their limit for today.', message: 'Try again after 00:00 UTC. Nothing was charged.' });
  });

  it('say why a QR link was refused, for every reason the Worker gives', () => {
    const union = /export type UrlRefusalReason = ([^;]+);/.exec(read('src/ai/url-safety.ts'))?.[1] ?? '';
    const reasons = [...union.matchAll(/'([a-z_]+)'/g)].map((match) => match[1]!);
    expect(reasons.length).toBeGreaterThan(5);
    expect(Object.keys(script.URL_REASONS).sort()).toEqual([...reasons].sort());
    for (const reason of reasons) {
      const problem = script.describeAiError(422, { error: { code: 'url_refused', message: 'Server text.', details: { reason } } });
      expect(problem.reason).toBe(reason);
      expect(problem.message).toBe(script.URL_REASONS[reason]);
    }
    expect(script.describeAiError(422, { error: { code: 'url_refused', message: 'Server text.', details: { reason: 'new_reason' } } }).message).toBe('Server text.');
    // The page catches a typing mistake before it spends a preview; the server decides the rest.
    const max = AI.qr.maxUrlChars;
    expect(qrScript.urlProblem('https://example.com/menu', max)).toBeNull();
    expect(qrScript.urlProblem('example.com/menu', max)).toBe('no_scheme');
    expect(qrScript.urlProblem('ftp://example.com/', max)).toBe('not_http');
    expect(qrScript.urlProblem('https://user:pw@example.com/', max)).toBe('credentials');
    expect(qrScript.urlProblem('https://192.168.1.1/', max)).toBe('ip_address');
    expect(qrScript.urlProblem(`https://example.com/${'a'.repeat(max)}`, max)).toBe('too_long');
    expect(qrScript.urlProblem('https://bit.ly/x', max)).toBeNull();
  });

  it('count only the credits that pay for AI images, and cut check text like the server', () => {
    const usage = { remaining: 90, topup_remaining: 5 };
    expect(script.aiCreditsLeft({ user: { plan: 'free' }, usage }, { free_plan_allowance: AI.freePlanAllowance })).toBe(AI.freePlanAllowance ? 95 : 5);
    expect(script.aiCreditsLeft({ user: { plan: 'starter' }, usage }, { free_plan_allowance: false })).toBe(95);
    expect(script.cutText('  a\u0007 b  ', 10)).toBe('a b');
    expect(script.cutText('x'.repeat(AI.maxChars.title + 5), AI.maxChars.title)).toBe(`${'x'.repeat(AI.maxChars.title - 3)}...`);
    expect(script.firstCsvTitle('url,title\nhttps://a.example/,"Hello, ""world"""\n')).toBe('Hello, "world"');
    expect(script.firstCsvTitle('﻿title\r\nFirst\r\nSecond')).toBe('First');
    expect(script.firstCsvTitle('name\nNo title column')).toBe('');
  });

  it('describe every batch state of the database in words', () => {
    const states = (/status\s+TEXT NOT NULL CHECK \(status IN \(([^)]*)\)\),\n\s+paused_reason/.exec(read('src/db/migrations/0009_ai.sql'))?.[1] ?? '').match(/'([a-z_]+)'/g)!.map((value) => value.slice(1, -1));
    expect(states).toContain('done');
    for (const status of states) {
      const words = bulkScript.batchStatusText({ status, total: 3, done: 1, failed: 1, paused_reason: 'ai_credits_required' });
      expect(words, status).toMatch(/1 of 3 covers made/);
      expect(words, status).toMatch(/^[A-Z]/);
    }
    expect(bulkScript.BATCH_ENDED.every((status) => states.includes(status))).toBe(true);
  });

  it('never set what a visitor typed, or what the server sent, as HTML', () => {
    for (const file of AI_SCRIPTS) {
      const source = read(`site/public/assets/js/${file}`);
      expect(source, file).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|DOMParser|\beval\(|new Function/);
      // Only our own API: the one outside address is Cloudflare's Turnstile script (example.com is placeholder text).
      const code = source.replace(/^\s*\/\/.*$/gm, '');
      const origins = [...new Set(code.match(/https:\/\/[a-z0-9.-]+/g) ?? [])].filter((origin) => origin !== 'https://example.com');
      expect(origins, file).toEqual(file === 'ai-tools.js' ? ['https://challenges.cloudflare.com'] : []);
    }
    for (const file of ['ai-cover.js', 'ai-qr.js', 'ai-bulk.js']) expect(read(`site/public/assets/js/${file}`), file).toContain("typeof document === 'undefined'");
  });

  it('give the dashboard an AI images tab only while /api/config switches AI on', () => {
    const ids = (config: unknown): string[] => dashHelpers.dashboardTabs(config).map((tab) => tab.id);
    expect(ids({ ai: { enabled: true } })).toEqual(['overview', 'sites', 'templates', 'ai', 'keys', 'fonts', 'renders']);
    expect(ids({ ai: { enabled: true }, batch: { enabled: true } })).toEqual(['overview', 'sites', 'templates', 'bulk', 'ai', 'keys', 'fonts', 'renders']);
    expect(ids({ ai: { enabled: false } })).not.toContain('ai');
    expect(dashHelpers.dashboardTabs({ ai: { enabled: true } }).find((tab) => tab.id === 'ai')?.label).toBe('AI images');
    expect(read('site/public/assets/js/dashboard.js')).toContain("import('./dashboard/ai.js').then((module) => module.mount(...args))");
    const dashboard = (site: RenderedSite): string => page(site, 'dashboard.html');
    expect(dashboard(staging)).toContain('<link rel="stylesheet" href="/assets/css/dashboard-ai.css">');
    expect(dashboard(production)).toContain('<link rel="stylesheet" href="/assets/css/dashboard-ai.css">');
    expect(dashboard(beforeDeploy3)).not.toContain('dashboard-ai.css');
  });

  it('give the dashboard a read-only AI images tab while AI is off, for an account with AI images, in a build with "ai"', () => {
    const ids = (config: unknown, me: unknown, published: string[]): string[] => dashHelpers.dashboardTabs(config, me, published).map((tab) => tab.id);
    const off = { ai: { enabled: false } };
    expect(ids(off, { ai_read_only: true }, ['ai'])).toEqual(['overview', 'sites', 'templates', 'ai', 'keys', 'fonts', 'renders']);
    // No AI images, no module in this build, or a value that is not exactly true: no tab.
    expect(ids(off, { ai_read_only: false }, ['ai'])).not.toContain('ai');
    expect(ids(off, { ai_read_only: true }, [])).not.toContain('ai');
    expect(ids(off, { ai_read_only: 'true' }, ['ai'])).not.toContain('ai');
    expect(ids(off, null, ['ai'])).not.toContain('ai');
    // Bulk documents has no read-only mode.
    expect(ids({ batch: { enabled: false } }, { ai_read_only: true, batch_read_only: true }, ['ai', 'bulk'])).toEqual(['overview', 'sites', 'templates', 'ai', 'keys', 'fonts', 'renders']);
    // Only a build with "ai" marks the tab as published.
    const dashboard = (site: RenderedSite): string => page(site, 'dashboard.html');
    expect(dashboard(staging)).toContain('<template data-dashboard-tab="ai"></template>');
    expect(dashboard(production)).toContain('<template data-dashboard-tab="ai"></template>');
    expect(dashboard(beforeDeploy3)).not.toContain('data-dashboard-tab="ai"');
    expect(read('site/public/assets/js/dashboard.js')).toContain('dashboardTabs(config, me, publishedTabs())');

    // The read-only mode: the sentence, the images with Copy link and Delete, the finished batches with their ZIP; no other control.
    const source = read('site/public/assets/js/dashboard/ai.js');
    expect(source).toContain("if (ctx.config.ai?.enabled !== true) return mountReadOnly();");
    const readOnly = source.slice(source.indexOf('async function mountReadOnly()'), source.indexOf('export async function mount(ctx)'));
    expect(readOnly).toContain("h('p', {}, 'New AI images are paused.')");
    expect(readOnly).toContain("loadImagesInto(imagesBox, { readOnly: true, alive: () => alive })");
    expect(readOnly).toContain("BATCH_ENDED.includes(batch.status) && batchCounts(batch).done > 0");
    expect(readOnly).toContain("'Download the ZIP'");
    expect([...readOnly.matchAll(/button\(/g)]).toHaveLength(0);
    for (const control of ['New preset', 'Resume', 'Cancel', 'openEditor', 'credits']) expect(readOnly, control).not.toContain(control);
    const card = source.slice(source.indexOf('function imageCard('), source.indexOf('async function loadImagesInto('));
    expect(card).toContain("copyButton('Copy link'");
    expect(card).toContain("!readOnly && svg?.url");
    expect([...card.matchAll(/button\('/g)].map((match) => card.slice(match.index! + 8, card.indexOf("'", match.index! + 8)))).toEqual(['Delete']);
  });
});

describe('what counts and what is kept, outside the tool pages\' own FAQ (review SITE-2, SITE-3)', () => {
  it('give the counting rules an AI rule, from the ai tokens, only in a build with "ai"', () => {
    const tokens = aiSiteTokens();
    // Since round 1 of 2026-12-10 a game thumbnail counts AI_GAME_SIZES.thumbnail.credits (not approved yet).
    const rule = `An AI image counts ${tokens['ai.creditsPerImageImages']}, a game thumbnail ${tokens['ai.thumbnailCreditsImages']} counts ${tokens['ai.creditsPerImage']} or ${tokens['ai.raw.thumbnailCredits']} A cover, a newsletter header or a QR code made by the AI image tools counts ${tokens['ai.creditsPerImageImages']}, and so does a new background for the same text. A game icon counts ${tokens['ai.iconCreditsImages']} and a ${tokens['ai.thumbnailWidth']} × ${tokens['ai.thumbnailHeight']} game thumbnail ${tokens['ai.thumbnailCreditsImages']}, taken together from the monthly images or from one top-up. ${tokens['ai.paidByText']} Refused and failed images count nothing. How AI images are counted`;
    // The partial is on the pricing page ("What counts as an image?"), the home page, /docs/api and /docs/limits.
    for (const outPath of ['pricing.html', 'index.html', 'docs/api.html', 'docs/limits.html']) {
      for (const site of [staging, production, stagingWithoutFreePreviews]) {
        const rules = [...page(site, outPath).matchAll(/<dl class="rules">[\s\S]*?<\/dl>/g)].map((match) => match[0]).find((list) => list.includes('id="ai-counting"')) ?? '';
        expect(text(rules).replace(/ ([.,])/g, '$1'), outPath).toContain(rule);
        expect(rules, outPath).toContain('<div class="rule-wide" id="ai-counting">');
        expect(rules, outPath).toContain('<a href="/docs/ai-images#what-counts">');
      }
      expect(page(beforeDeploy3, outPath), outPath).not.toContain('id="ai-counting"');
    }
    expect(tokens['ai.paidByText']).toContain('The monthly images of the Free plan do not pay for AI images.');
    expect(page(production, 'docs/ai-images.html')).toContain('<h2 id="what-counts">');
    // No number typed into the partial: they come from the tokens.
    const partial = read('site/partials/counting-rules.html');
    const block = partial.slice(partial.indexOf('<!-- feature:ai -->'), partial.indexOf('<!-- /feature:ai -->'));
    expect(block).toContain('[[ai.creditsPerImage]]');
    expect(block).toContain('[[ai.paidByText]]');
    expect(block.replace(/\[\[[^\]]+\]\]/g, '')).not.toMatch(/\d/);
  });

  it('say on the bulk page what /docs/ai-images and the privacy policy say is kept of a job', () => {
    for (const site of [staging, production]) {
      const kept = text(page(site, 'tools/bulk-blog-covers.html'));
      expect(kept).toContain('A job and its items (the titles, descriptions and links, and the address of its feed) are kept until your account is deleted. The feed is read once.');
      expect(kept).not.toContain('The titles and descriptions of a job are kept with the job.');
    }
    // A batch is deleted only with its account (ON DELETE CASCADE); the daily clean-up does not touch it.
    const migration = read('src/db/migrations/0009_ai.sql');
    expect(migration).toContain('source_url    TEXT,');
    expect(migration).toMatch(/CREATE TABLE ai_batches \([\s\S]*?user_id\s+TEXT NOT NULL REFERENCES users \(id\) ON DELETE CASCADE/);
    expect(read('src/lib/cleanup.ts')).not.toMatch(/DELETE FROM ai_batch/);
  });
});

describe('"Generate a cover" in the six link preview checkers', () => {
  const CHECKERS = ['tools/og-checker.html', 'tools/x-card-validator.html', 'tools/linkedin-post-preview.html', 'tools/slack-link-preview.html', 'tools/discord-embed-preview.html', 'tools/whatsapp-link-preview.html'];

  it('is in the page only in a build with "ai", hidden until a check needs it, and links the cover generator', () => {
    for (const outPath of CHECKERS) {
      const html = page(staging, outPath);
      expect(html.match(/data-cover-cta hidden/g), outPath).toHaveLength(1);
      expect(html, outPath).toContain('<a class="btn btn-primary" href="/tools/og-image-generator" data-cover-link>Generate a cover</a>');
      // With free previews it says the preview is free; without them (production) that the cover needs an account and a credit.
      const words = (site: RenderedSite): string => text(/<div class="cluster verdict-cover" data-cover-cta hidden>[\s\S]*?<\/div>/.exec(page(site, outPath))?.[0] ?? '').trim();
      expect(words(staging), outPath).toBe('Generate a cover The page has no image that works as a preview. Make one: a background drawn by an AI model, with the page’s title set on top as real text. The preview is free.');
      expect(words(production), outPath).toBe(`Generate a cover ${checker.coverPaidText(AI.creditsPerImage)}`);
      expect(page(production, outPath), outPath).toBe(page(stagingWithoutFreePreviews, outPath));
      expect(page(beforeDeploy3, outPath), outPath).not.toContain('data-cover');
      expect(page(build({ SITE_FEATURES: 'previews' }), outPath), outPath).not.toContain('data-cover');
    }
  });

  it('shows only for a missing, broken or too small og:image, with the check id', () => {
    const fail = (id: string) => ({ id, status: 'fail' });
    expect(checker.COVER_CHECKS).toEqual(['og_image', 'og_image_reachable', 'og_image_dimensions']);
    const ids = read('src/inspect/types.ts');
    for (const id of checker.COVER_CHECKS) expect(ids, id).toContain(`'${id}'`);
    for (const id of checker.COVER_CHECKS) expect(checker.needsCover([{ id: 'og_title', status: 'pass' }, fail(id)]), id).toBe(true);
    expect(checker.needsCover([fail('og_title'), fail('og_image_ratio'), { id: 'og_image', status: 'warn' }])).toBe(false);
    expect(checker.needsCover(null)).toBe(false);
    expect(checker.coverHref('/tools/og-image-generator', { id: 'chk_0123456789abcdef' })).toBe('/tools/og-image-generator?check_id=chk_0123456789abcdef');
    expect(checker.coverHref('/tools/og-image-generator?check_id=old', { id: 'chk_0123456789abcdef' })).toBe('/tools/og-image-generator?check_id=chk_0123456789abcdef');
    expect(checker.coverHref('/tools/og-image-generator', { id: 'not an id' })).toBeNull();
    // The text the cover page fills in follows the server's own order (src/ai/service.ts textFromCheck).
    expect(checker.coverText({ id: 'chk_1', url: 'https://a.example/', final_url: 'https://a.example/post', preview: { title: 'P', description: null }, og: { title: 'O', description: 'OD', site_name: 'S' }, page: { title: 'T', description: 'TD' } })).toEqual({ id: 'chk_1', url: 'https://a.example/post', title: 'P', description: 'OD', site_name: 'S' });
    expect(read('site/public/assets/js/ai-cover.js')).toContain(`export const CHECK_KEY = '${checker.COVER_CHECK_KEY}';`);
  });

  it('follows GET /api/config: no free preview, the words of a build without free previews; AI switched off, no link', async () => {
    const box = (): { hidden: boolean; words: { textContent: string }; querySelector(selector: string): unknown } => {
      const words = { textContent: 'The preview is free.' };
      return { hidden: false, words, querySelector: (selector: string) => (selector === '.muted' ? words : null) };
    };
    const noFree = box();
    await checker.matchCoverCta(noFree, async () => ({ enabled: true, free_previews: false, credits_per_image: AI.creditsPerImage }));
    expect(noFree.words.textContent).toBe(checker.coverPaidText(AI.creditsPerImage));
    expect(noFree.hidden).toBe(false);
    const free = box();
    await checker.matchCoverCta(free, async () => ({ enabled: true, free_previews: true, credits_per_image: AI.creditsPerImage }));
    expect(free.words.textContent).toBe('The preview is free.');
    const switchedOff = box();
    await checker.matchCoverCta(switchedOff, async () => ({ enabled: false }));
    expect(switchedOff.hidden).toBe(true);
    const unknown = box();
    await checker.matchCoverCta(unknown, async () => null);
    expect(unknown).toMatchObject({ hidden: false, words: { textContent: 'The preview is free.' } });
    expect(checker.coverPaidText(2)).toContain('It needs an account and costs 2 credits.');
    expect(checker.coverPaidText(undefined)).toContain('It needs an account and costs 1 credit.');
    // showCoverCta asks for it whenever it shows the link, in og-checker.js and so on the five one-app pages.
    const source = read('site/public/assets/js/og-checker.js');
    expect(source).toContain('if (href !== null) void matchCoverCta(box);');
    expect(read('site/public/assets/js/og-platform.js')).toContain("} from './og-checker.js';");
  });
});

describe('GO-LIVE-AI.md', () => {
  const golive = read('GO-LIVE-AI.md');
  const known = [read('GO-LIVE.md'), read('GO-LIVE-PAID.md'), read('README.md'), read('src/db/migrations/0009_ai.sql')].join('\n');

  it('is short, and linked from GO-LIVE.md and README.md', () => {
    expect(golive.split('\n').length).toBeLessThanOrEqual(80);
    expect(read('GO-LIVE.md')).toContain('[GO-LIVE-AI.md](GO-LIVE-AI.md)');
    expect(read('README.md')).toContain('[GO-LIVE-AI.md](GO-LIVE-AI.md)');
    for (const words of ['Paddle approved the account', 'AI image generation', 'in writing', 'Turnstile', 'WEB_RISK_API_KEY', 'SITE_AI_INDEX', 'SITE_WEB_RISK', '0009_ai.sql', '[env.production.ai]', 'no hard spending cap for Workers AI', 'CHECKOUT_ENABLED']) {
      expect(golive, words).toContain(words);
    }
  });

  it('names only commands, files, variables and fields that exist', () => {
    const quoted = [...golive.matchAll(/`([^`\n]+)`/g)].map((match) => match[1]!);
    for (const command of quoted.filter((value) => value.startsWith('npm run '))) {
      expect(pkg.scripts, command).toHaveProperty(command.slice('npm run '.length).split(' ')[0]!);
    }
    for (const command of quoted.filter((value) => value.startsWith('npx wrangler '))) {
      // Placeholders (<...>) aside, the same command is written in GO-LIVE.md, GO-LIVE-PAID.md or README.md.
      const stem = command.split(' <')[0]!.replace(/ (staging|production)$/, '');
      expect(known.includes(stem) || (stem.startsWith('npx wrangler secret put ') && known.includes('npx wrangler secret put')), command).toBe(true);
    }
    for (const path of quoted.filter((value) => /^(src|tests|site|scripts)\/[\w./-]+$/.test(value))) expect(existsSync(join(ROOT, path)), path).toBe(true);
    for (const file of quoted.filter((value) => /^\d{4}_[a-z_]+\.sql$/.test(value))) expect(existsSync(join(ROOT, 'src/db/migrations', file)), file).toBe(true);
    const types = read('src/types.ts');
    const toml = read('wrangler.toml');
    const config = read('src/config.ts');
    for (const name of quoted.filter((value) => /^[A-Z][A-Z0-9_]+$/.test(value))) {
      // A Worker variable or secret, a build setting, or an export of src/config.ts.
      const exists = types.includes(`${name}?:`) || types.includes(`${name}:`) || toml.includes(name) || read('scripts/build-site.ts').includes(name) || config.includes(`export const ${name} `);
      expect(exists, name).toBe(true);
    }
    const ai = AI as unknown as Record<string, unknown>;
    for (const field of quoted.filter((value) => value.startsWith('AI.'))) {
      const path = field.replace(/ = .*$/, '').split('.').slice(1);
      let value: unknown = ai;
      for (const part of path) value = (value as Record<string, unknown> | undefined)?.[part];
      expect(value, field).toBeDefined();
    }
    for (const table of ['ai_url_blocklist', 'ai_abuse_log']) if (golive.includes(table)) expect(read('src/db/migrations/0009_ai.sql'), table).toContain(`CREATE TABLE ${table} (`);
  });

  it('has the owner decisions of 2026-11-28: the real-phone scans, "Fast off", and how to read the check log', () => {
    const before = golive.slice(golive.indexOf('## Before you start'), golive.indexOf('## Switch on'));
    const phones = before.split('\n').find((line) => line.startsWith('| Real phones |'))!;
    for (const words of ['two real phones, an iPhone and an Android phone', 'printed on paper and shown on a screen', 'the three example codes on `/tools/ai-qr-code-art`', 'one fresh paid QR code of a long URL', 'Pass: every code opens exactly its URL, on both phones, printed and on screen']) expect(phones, words).toContain(words);
    const examples = [...page(staging, 'tools/ai-qr-code-art.html').matchAll(/<figcaption>Opens linktocard\.com(\/[a-z]+)\./g)].map((match) => match[1]);
    expect(examples).toEqual(['/tools', '/pricing', '/docs']);
    expect(phones).toContain('(they open linktocard.com/tools, /pricing and /docs)');

    const fastOff = golive.split('\n').find((line) => line.startsWith('- Fast off:'))!;
    for (const words of ['Only new generations stop', 'stored and paid for', 'served from R2 as when on, to GET and HEAD', 'any other signed cover URL answers 503 `not_configured`', '"New AI images are paused."', '`tests/ai-switch-off.test.ts`', 'the "Report this QR code" form (`POST /api/tools/ai/report`, it makes no image)', 'after a change of plan in the mark it was made with']) expect(fastOff, words).toContain(words);
    expect(fastOff).not.toContain('the free previews and the report form');
    expect(fastOff).not.toContain('customers cannot delete');

    const log = golive.slice(golive.indexOf('## How often the safety check refuses'), golive.indexOf('## Not part of this'));
    expect(log).toContain('bucket `ai-check:{YYYY-MM-DD}:{kind}:{event}`');
    for (const name of ['`cover`', '`header`', '`qr`', '`generated`', '`first_refused`', '`retry_passed`', '`retry_refused`', '`AI.retryLogDays`', '"ai_check_refused"']) expect(log, name).toContain(name);
    const sql = /```sh\n(npx wrangler d1 execute DB --env staging --remote --command "(SELECT [^"]+)")\n```/.exec(log);
    expect(sql, 'a read-only query in a code block').not.toBeNull();
    expect(sql![2]).toBe("SELECT bucket, count FROM tool_usage WHERE bucket LIKE 'ai-check:%' ORDER BY bucket");
    expect(read('src/ai/budget.ts')).toContain('`ai-check:${new Date(utcDay(now) * DAY_MS).toISOString().slice(0, 10)}:${kind}:${event}`');
  });
});

describe('README.md', () => {
  const readme = read('README.md');

  it('documents the three build settings and the feature, and has a changelog entry for the static side', () => {
    const settings = readme.slice(readme.indexOf('### Build-time settings for the site'), readme.indexOf('## Deploying'));
    for (const words of ['`SITE_AI_INDEX=on`', '`SITE_WEB_RISK=on`', '`SITE_AI_FREE_PREVIEWS=on`', '<!-- feature:no-ai-free-previews -->', '<meta name="robots" content="noindex">', '`noindex: no-ai-index`', '`ai` publishes the three AI image tool pages']) expect(settings, words).toContain(words);
    const changelog = readme.slice(readme.indexOf('## Changelog'));
    const entry = changelog.slice(changelog.indexOf('- **2026-11-28: AI image tools on the site'), changelog.indexOf('\n- **', changelog.indexOf('- **2026-11-28: AI image tools on the site') + 1));
    expect(entry).toContain('not deployed to production');
    expect(entry).toContain('**Where AI was used:**');
    expect(readme).toContain('| `AI_ENABLED` |');
  });

  it('says plainly where the decisions of 2026-11-28 stand', () => {
    const status = readme.slice(readme.indexOf('## Status, stated plainly'), readme.indexOf('\n## ', readme.indexOf('## Status, stated plainly') + 1));
    for (const words of ['three tool pages and `/docs/ai-images` carry `noindex` until `SITE_AI_INDEX=on`', '`AI.maxUploadsPerAccountPerDay`', 'only after the output check refuses an image', 'no staging counts read yet', 'only new generations stop']) expect(status, words).toContain(words);
  });
});

describe('free previews without Turnstile (deploy 3 goes out before the Turnstile keys)', () => {
  // Production has no TURNSTILE_SITE_KEY and no TURNSTILE_SECRET_KEY yet: every free preview answers 503 not_configured
  // (src/ai/limits.ts, tests/ai-turnstile-off.test.ts) and /api/config says ai.free_previews: false. The pages must say
  // so, and offer what works (credits, signed in); with both keys they work as on staging.
  const NOTICE = 'Free previews are not available here yet: each one needs the check that you are a person, which is not set up on this site yet.';

  it('give each tool page a hidden notice that says so, with what still works', () => {
    const endings: Record<ToolPage, string> = {
      'tools/og-image-generator.html': `Signed in, you can still make the full-size cover, for ${credits}.`,
      'tools/bulk-blog-covers.html': `Signed in, you can still make the covers: each finished cover costs ${credits}.`,
      'tools/ai-qr-code-art.html': `Signed in, you can still make the full-size QR code, for ${credits}.`,
    };
    for (const outPath of TOOL_PATHS) {
      const notice = /<p class="alert alert-info" id="ai-no-free" hidden>([^<]*)<\/p>/.exec(page(staging, outPath))?.[1];
      expect(notice, outPath).toBe(`${NOTICE} ${endings[outPath]}`);
      // A build without free previews never offers one, so it needs no notice (showFreePreviewsOff skips a missing one).
      expect(page(production, outPath), outPath).not.toContain('id="ai-no-free"');
    }
    expect(read('site/public/assets/js/ai-tools.js')).toContain("if (notice) notice.hidden = false;");
  });

  it('read ai.free_previews, and word the 503 of a free preview without Turnstile as what it is', () => {
    // The reason the Worker sends (src/ai/limits.ts is Workers code, so it is read here, not imported).
    const FREE_PREVIEWS_OFF_REASON = 'turnstile_not_configured';
    expect(read('src/ai/limits.ts')).toContain(`export const FREE_PREVIEWS_OFF_REASON = '${FREE_PREVIEWS_OFF_REASON}';`);
    expect(script.FREE_PREVIEWS_OFF_REASON).toBe(FREE_PREVIEWS_OFF_REASON);
    expect(script.freePreviewsOn({ free_previews: false })).toBe(false);
    expect(script.freePreviewsOn({ free_previews: true })).toBe(true);
    expect(script.freePreviewsOn({})).toBe(true);
    const server = 'Free AI previews are not available on this site yet: each one needs the check that you are a person, which is not set up here yet. Signed in, you can still make full-size AI images with credits.';
    const off = script.describeAiError(503, { error: { code: 'not_configured', message: server, details: { reason: FREE_PREVIEWS_OFF_REASON } } });
    expect(off).toMatchObject({ code: 'not_configured', title: 'Free previews are not available here yet.', message: server });
    expect(read('src/ai/limits.ts')).toContain(server);
    // The switch's own 503 keeps its words.
    expect(script.describeAiError(503, { error: { code: 'not_configured', message: 'AI images are not enabled.' } }).title).toBe('The AI image tools are not switched on here yet.');
    // Each page script shows the notice, loads no widget and offers the paid path (or the sign-in) instead.
    for (const file of ['ai-cover.js', 'ai-qr.js', 'ai-bulk.js']) {
      const source = read(`site/public/assets/js/${file}`);
      expect(source, file).toContain('const freePreviews = freePreviewsOn(ai);');
      expect(source, file).toMatch(/const widget = freePreviews\s*\? turnstileWidget\(/);
      expect(source, file).toContain('showFreePreviewsOff(main);');
    }
    // signedIn(): the account, or one not known yet with a record of a paid request in the history entry (P2).
    expect(read('site/public/assets/js/ai-cover.js')).toContain('if (signedIn()) await makeCover(submit, { fresh: true });');
    expect(read('site/public/assets/js/ai-qr.js')).toContain('if (signedIn()) await makeCode(submit);');
    expect(read('site/public/assets/js/ai-bulk.js')).toContain('tryButton.hidden = true;');
    // /docs/ai-images says it too, with the reason, in a build with free previews (production's has no free preview to explain).
    expect(text(mainOf(page(staging, 'docs/ai-images.html'))).replace(/ ([.,)])/g, '$1')).toContain('it makes no free preview: the pages say so, and a free preview answers 503 not_configured with details.reason turnstile_not_configured. Full-size images made with credits, on the pages, in the dashboard or through the API, never need the check.');
    const docs = text(mainOf(page(production, 'docs/ai-images.html'))).replace(/ ([.,)])/g, '$1');
    expect(docs).not.toContain('free preview');
    // What /docs/ai-images says is kept matches the privacy policy since draft 8.
    expect(docs).toContain('Batches: a batch and its items (the titles, descriptions and links, and the address of its feed) are kept until your account is deleted.');
    expect(docs).toContain(`Signed cover URLs: the record that a signed cover was counted (no text from the cover) is kept for ${AI.signedCover.chargeMemoryDays} days from that count, so the cover is not counted again.`);
  });

  it('a page built without free previews prints no preview control or check: hidden, and the submit button in the paid words (SITE-R6)', () => {
    // The paid button's words with its price, from the one number in src/config.ts (production test of 2026-12-05, E).
    const price = `${formatCount(AI.creditsPerImage)} credit${AI.creditsPerImage === 1 ? '' : 's'}`;
    const labels: Record<ToolPage, string | null> = {
      'tools/og-image-generator.html': `Make the cover (${price})`,
      'tools/ai-qr-code-art.html': `Make the code (${price})`,
      'tools/bulk-blog-covers.html': null,
    };
    for (const outPath of TOOL_PATHS) {
      const off = page(production, outPath);
      const on = page(staging, outPath);
      // The box of the check that you are a person: hidden in production's build, shown on staging's.
      expect(off, outPath).toContain('<div class="alert alert-info tool-verify" id="ai-verify" hidden>');
      expect(on, outPath).toContain('<div class="alert alert-info tool-verify" id="ai-verify">');
      expect(on, outPath).not.toContain('id="ai-verify" hidden');
      const label = labels[outPath];
      if (label) {
        // Printed disabled in both (tests/node/ai-prelock.test.ts): the script enables it once it handles the form.
        expect(off, outPath).toContain(`<button class="btn btn-primary" id="ai-submit" type="submit" data-preview-label="Make a preview" disabled autocomplete="off">${label}</button>`);
        expect(on, outPath).toContain('<button class="btn btn-primary" id="ai-submit" type="submit" disabled autocomplete="off">Make a free preview</button>');
      }
    }
    expect(page(production, 'tools/bulk-blog-covers.html')).toContain('<button class="btn btn-secondary" id="ai-try" type="button" hidden>Preview the first title</button>');
    expect(page(staging, 'tools/bulk-blog-covers.html')).toContain('<button class="btn btn-secondary" id="ai-try" type="button">Preview the first title</button>');
    // What is kept: production names the background drawn for the account, not a preview.
    const coverFaq = text(mainOf(page(production, 'tools/og-image-generator.html')));
    // Round 3 (SITE-N2): the page itself cannot reuse it; the API can, with background_id, which the docs document.
    // Round 4 (nit-2): only a picture made through the API, whose answer carries the id; the page shows no id.
    expect(coverFaq.replace(/ ([.,)])/g, '$1')).toContain(`A background drawn for your account is kept for ${AI.backgroundTtlMs / 3_600_000} hours and then deleted. This page does not show the background’s id, so a background drawn here is not used again.`);
    expect(page(production, 'tools/og-image-generator.html')).toContain('A cover made through the <a href="/docs/ai-images#covers">cover API</a> comes with the id of its background, its <code>background_id</code>, with which the API can make another cover on that background until it is deleted.');
    expect(coverFaq).not.toContain('so that you can make another cover on it');
    expect(coverFaq).not.toContain('A preview and the background behind it');
    const qrFaq = text(mainOf(page(production, 'tools/ai-qr-code-art.html')));
    expect(qrFaq.replace(/ ([.,)])/g, '$1')).toContain(`A picture drawn for your account is kept for ${AI.backgroundTtlMs / 3_600_000} hours and then deleted. This page does not show the picture’s id, so a picture drawn here is not used again.`);
    expect(page(production, 'tools/ai-qr-code-art.html')).toContain('A code made through the <a href="/docs/ai-images#qr-codes">QR code API</a> comes with the id of its picture, its <code>background_id</code>, with which the API can set another code on that picture until it is deleted.');
    expect(qrFaq).not.toContain('so that you can make another code on it');
    expect(qrFaq).not.toContain('A preview and the picture behind it');
    const docs = text(mainOf(page(production, 'docs/ai-images.html'))).replace(/ ([.,)])/g, '$1');
    expect(docs).not.toContain('Previews, and the full-size background behind each');
    expect(docs).toContain(`Backgrounds drawn for your account (reusable with background_id): ${AI.backgroundTtlMs / 3_600_000} hours, then deleted.`);
    // The scripts bring the controls back where the deployment makes free previews after all.
    const tools = read('site/public/assets/js/ai-tools.js');
    expect(tools).toContain('export function showFreePreviewsOn(main) {');
    for (const file of ['ai-cover.js', 'ai-qr.js', 'ai-bulk.js']) expect(read(`site/public/assets/js/${file}`), file).toContain('showFreePreviewsOn(main);');
  });

  it('the scripts word a signed-out visitor\'s sign-in, and a cover from a check, without a preview when there is none (SITE-R1, SITE-R2)', async () => {
    const bulk = (await import(join(JS, 'ai-bulk.js'))) as { signInProblem(freePreviews: boolean, href: string): { title: string; message: string; action: { href: string } } };
    const offBulk = bulk.signInProblem(false, '/login?next=x');
    expect(offBulk).toEqual({ title: 'Making the covers needs an account.', message: 'Sign in with your email address.', action: { text: 'Sign in', href: '/login?next=x' } });
    expect(`${offBulk.title} ${offBulk.message}`).not.toMatch(/preview/i);
    expect(bulk.signInProblem(true, '/login').message).toBe('Sign in with your email address; the preview needs none.');
    expect(read('site/public/assets/js/ai-bulk.js')).toContain('showProblem(errorBox, signInProblem(freePreviews, signInHref(PAGE)));');

    const cover = (await import(join(JS, 'ai-cover.js'))) as { checkNote(freePreviews: boolean): string; coverTitleProblem(freePreviews: boolean): { title: string; message: string } };
    const offNote = cover.checkNote(false);
    expect(offNote).toBe('The text comes from your link preview check. Type the page’s title: the cover needs it.');
    expect(offNote).not.toContain('Leave the title empty');
    expect(cover.checkNote(true)).toContain('Leave the title empty to use the page’s own title.');
    const offProblem = cover.coverTitleProblem(false);
    expect(`${offProblem.title} ${offProblem.message}`).not.toMatch(/preview/i);
    expect(cover.coverTitleProblem(true).message).toContain('The free preview took it from the check');
  });

  it('a 503 ai_busy that is not the daily limit gets its own words: credits held by images being made, or a cover being made (SITE-R3, SITE-R5)', () => {
    const held = script.describeAiError(503, { error: { code: 'ai_busy', message: 'Server text.', details: { reason: 'credits_held', usage: {} } } });
    // Round 3 (SITE-H1): a hold can also be left by a request that stopped, so the title no longer says "being made right now".
    expect(held).toMatchObject({ code: 'ai_busy', reason: 'credits_held', title: 'Your credits are held by your other AI image requests.', message: 'Server text.' });
    expect(held).not.toHaveProperty('heldUntil');
    expect(held.action).toBeUndefined();
    expect(script.describeAiError(503, { error: { code: 'ai_busy', details: { reason: 'cover_in_progress' } } })).toMatchObject({ title: 'This cover is being made by another request.' });
    // The daily limit keeps its words.
    expect(script.describeAiError(503, { error: { code: 'ai_busy', message: 'Limit.' } }).title).toBe('AI images have reached their limit for today.');
    // The server's own words for both (src/ai/service.ts is Workers code, so it is read here, not imported).
    const service = read('src/ai/service.ts');
    expect(service).toContain("'Your remaining credits are held by AI images that are still being made. Nothing was charged; try again when they are finished.'");
    expect(service).toContain("'Another request is making this cover, or has just failed to. Try again in a few seconds. Nothing was charged.'");
  });
});

describe('held credits, a client that goes away, a reused QR background and a signed cover whose maker failed (review round 3: SITE-H1, SITE-H2, SITE-N1, SITE-N2)', () => {
  // What src/ai/service.ts and src/ai/batches.ts do since round 3 (the money lane): a credit hold lasts at most
  // AI.modelCreditHoldMs from its request's start; a 503 credits_held tells a request that may still be running (Retry-After
  // of a few seconds) from one that stopped (held until details.held_until); a bulk item never fails for credits_held, it
  // waits and is sent again, and its job pauses (paused.reason credits_held) after AI.bulkHeldCreditsWaitMs; a signed
  // cover's waiting views no longer make the cover themselves; and the paid work runs in waitUntil, so a client that goes
  // away does not stop it. Production (no free previews) and staging must both say so.
  const tokens = aiSiteTokens();
  const flat = (html: string): string => text(html).replace(/ ([.,:;)])/g, '$1').replace(/\( /g, '(').trim();
  const section = (html: string, id: string): string => {
    const start = html.indexOf(`<h2 id="${id}">`);
    if (start < 0) throw new Error(`no section ${id}`);
    const next = html.indexOf('<h2 ', start + 1);
    return flat(html.slice(start, next < 0 ? html.indexOf('</main>') : next));
  };
  const requestMax = minutes(Math.ceil(AI.modelRequestMs / 60_000));
  const holdMax = minutes(Math.max(AI.modelCreditHoldMs, AI.creditHoldMs) / 60_000);
  const bulkWait = minutes(AI.bulkHeldCreditsWaitMs / 60_000);
  const seconds = AI.timeoutMs / 1000;
  const backgroundHours = hours(AI.backgroundTtlMs);
  const service = read('src/ai/service.ts');
  const batches = read('src/ai/batches.ts');
  const BUILDS: Array<[string, RenderedSite]> = [
    ['staging', staging],
    ['production', production],
  ];

  it('print the new durations from src/config.ts through tokens', () => {
    expect(tokens['ai.requestMaxText']).toBe(requestMax);
    expect(tokens['ai.creditHoldText']).toBe(holdMax);
    expect(tokens['ai.bulkHeldWaitText']).toBe(bulkWait);
    expect(tokens['ai.batchRetrySeconds']).toBe(String(BATCH.retryDelaySeconds));
    // The derivation the docs rely on: a hold outlasts every request that may still run, and the bulk wait outlasts a hold.
    expect(AI.modelCreditHoldMs).toBeGreaterThanOrEqual(AI.modelRequestMs);
    expect(AI.bulkHeldCreditsWaitMs).toBeGreaterThan(AI.modelCreditHoldMs);
    // The server's own words use the same numbers and names.
    expect(batches).toContain('held credits are free again at the latest ${AI.modelCreditHoldMs / 60_000} minutes after the request that holds them started.');
    expect(batches).toContain("const HELD_CREDITS = 'credits_held';");
    expect(service).toContain("'an AI image request that stopped before it finished' : 'AI image requests that stopped before they finished'}. Nothing was charged.`");
    expect(service).toContain('held_until: iso(heldUntil)');
    expect(service).toContain('retry_after_seconds: retryAfter');
  });

  it('/docs/ai-images: an answer can take up to AI.modelRequestMs, and a request whose client disconnects or times out is still made and charged', () => {
    // The code that makes it so: the paid work of both POST endpoints runs in waitUntil, on /v1 and on the tool pages'
    // session routes (where it runs under the one-use reference and the run row, src/ai/service.ts onePaidImagePerRef).
    expect(service).toContain('if (!options.toolPage) return untilSettled(background, paidCover(env, background, user, body, now, {}));');
    expect(service).toContain('if (!options.toolPage) return untilSettled(background, paidQr(env, background, user, body, now, {}));');
    expect(service).toContain("return untilSettled(background, onePaidImagePerRef(env, user, 'cover', options.requestRef, now, (work) => paidCover(env, background, user, body, now, work)));");
    expect(service).toContain("return untilSettled(background, onePaidImagePerRef(env, user, 'qr', options.requestRef, now, (work) => paidQr(env, background, user, body, now, work)));");
    // Since the next change (GO-LIVE.md section 20) the session routes answer a request sent again while the first runs
    // with 409 request_in_progress (src/ai/runs.ts), and one with the same request_ref with the image it made: "makes and
    // charges another" holds for an API key only, so the docs say so.
    for (const [name, site] of BUILDS) {
      const docs = page(site, 'docs/ai-images.html');
      expect(flat(docs), name).not.toMatch(/Sending the request again makes and charges another (cover|code)\./);
      const covers = section(docs, 'covers');
      expect(covers, name).toContain(`An answer can take up to ${requestMax}: a background that fails the check is drawn once more, and each drawing and each check may take up to ${seconds} seconds. Let your HTTP client wait that long.`);
      expect(covers, name).toContain(`A request does not stop when its client disconnects or times out: it goes on working on our side, and if the cover is made, it is stored and charged ${credits}, although the answer never reached you. You find it in the AI images tab of your dashboard (an API key cannot list AI images). Sending the request again with an API key makes and charges another cover.`);
      expect(covers, name).toContain(`nothing is charged, but its credit stays held until at most ${holdMax} after the request started (credits_held, see Errors).`);
      const qr = section(docs, 'qr-codes');
      expect(qr, name).toContain(`As for a cover, an answer can take up to ${requestMax}, and a request does not stop when its client disconnects or times out: if the code is made, it is stored and charged ${credits}, and you find it in the AI images tab of your dashboard. Sending the request again with an API key makes and charges another code.`);
      const counts = section(docs, 'what-counts');
      // Without the number since round 1 of 2026-12-10: a game thumbnail costs more than one credit (not approved yet).
      expect(counts, name).toContain(`A request whose client disconnects or times out before the answer is not one of these: it goes on working, and if its image is made, it is charged and listed in the AI images tab of your dashboard. A request can take up to ${requestMax}; let your client wait that long rather than send it again.`);
      expect(counts, name).toContain('one that answers 504 because the model took too long');
      // Terms draft 17b (approved 2026-12-01): a request that answers with an error after its image was counted (a lost
      // answer to a committed take, src/lib/quota.ts chargeRender) counts, so "failed ... never charged" has this exception.
      expect(counts, name).toContain('A request that answers with an error from our side after its image was counted is not one of these either: the image counts and is listed in the AI images tab of your dashboard.');
      const limits = section(docs, 'limits');
      expect(limits, name).toContain(`One request, until its answer Up to ${requestMax}`);
      expect(limits, name).not.toMatch(/Time to draw one background/);
      // The tool pages' "What costs a credit?" says it for a visitor who leaves the page.
      for (const outPath of TOOL_PATHS) {
        expect(flat(page(site, outPath)), `${name} ${outPath}`).toContain('Leaving the page while an image is being made does not stop it: if it is made, it is charged, and you find it in the AI images tab of your dashboard.');
      }
    }
  });

  it('/docs/ai-images: credits_held is usually images being made, or a request that stopped, which holds the credit until a time the answer gives (SITE-H1)', () => {
    for (const [name, site] of BUILDS) {
      const docs = page(site, 'docs/ai-images.html');
      const errors = section(docs, 'errors');
      expect(errors, name).toContain('503 ai_busy Not charged; try again after the Retry-After header (in seconds). Without details.reason: the daily spending limit for AI images is reached, until 00:00 UTC.');
      // Round 4: Retry-After is printed from AI.busyRetryAfterSeconds (it said "a few seconds").
      expect(errors, name).toContain(`details.reason credits_held: your account has the credits, but they are held by your other AI image requests (not a 402, as a held credit can come back). Usually those are images being made right now, and Retry-After is ${AI.busyRetryAfterSeconds} seconds.`);
      // Round 5 (MONEY-R4R-2): a cover stored before a charge that failed on our side keeps its credit held.
      expect(errors, name).toContain(`A request that stopped before it finished (its client went away and it could not finish in time, or it stored a cover whose charge then failed on our side, for example) holds its credit until at most ${holdMax} after it started; the message then names that time, and Retry-After lasts until it. details.held_until is when the first of the holds ends at the latest, and details.retry_after_seconds repeats Retry-After.`);
      expect(errors, name).toContain(`details.reason cover_in_progress: another request is making the same cover (a signed cover URL or a batch), or has just failed to; Retry-After is ${AI.busyRetryAfterSeconds} seconds.`);
      expect(errors, name).toContain(`504 ai_timeout A call to the model (a drawing or a check) took longer than ${seconds} seconds. Not charged.`);
      expect(flat(docs), name).not.toMatch(/being made at that moment|try again when those are finished/);

      const bulk = section(docs, 'batches');
      expect(bulk, name).toContain('(paused.reason quota_exceeded or ai_credits_required)');
      expect(bulk, name).toContain(`When your account has the credits but they are held by its other AI image requests (credits_held, see Errors), the batch does not pause at once, and no cover fails for it. The cover waits without using one of its attempts: it is tried again after the answer’s Retry-After, at least ${BATCH.retryDelaySeconds} seconds later, and when those tries run out it is queued again for the time the hold ends at the latest.`);
      expect(bulk, name).toContain(`A cover that has waited this way for longer than about ${bulkWait} pauses the batch instead: paused_no_credits with paused.reason credits_held, and nothing charged for the covers not made yet. Resume it then: a held credit is free again at the latest ${holdMax} after the request that holds it started.`);
      expect(bulk, name).not.toContain('tried again a little later');
    }
  });

  it('/docs/ai-images: a signed cover whose maker ended without it is not made by the views that waited; the next view makes it (money lane item 4)', () => {
    // The code: a view passes takeOver false, only the bulk consumer takes a claim over after waiting.
    expect(read('src/ai/signed-cover.ts')).toContain('{ takeOver: false },');
    expect(batches).toContain('{ takeOver: true },');
    expect(service).toContain("'Another request is making this cover, or has just failed to. Try again in a few seconds. Nothing was charged.'");
    for (const [name, site] of BUILDS) {
      const signed = section(page(site, 'docs/ai-images.html'), 'signed-cover-urls');
      // Round 4: Retry-After from AI.busyRetryAfterSeconds; "A cover is never served without its charge." is replaced by
      // what src/ai/storage.ts servedSql does (tested in the round 4 block below).
      expect(signed, name).toContain(`If the request that makes it ends without a cover, the waiting views do not make it themselves: a refused cover is answered with the same refusal (422, without a new try), an account that cannot pay gets 402, and any other view gets 503 ai_busy with details.reason cover_in_progress and a Retry-After header of ${AI.busyRetryAfterSeconds} seconds, all uncharged.`);
      expect(signed, name).toContain('The next view after that makes the cover, and it is charged once.');
      // Round 4 (integrator): a charge that failed on our side (a D1 error in the take batch) leaves the same pending claim.
      // Round 5 (MONEY-R4R-2): its credit stays held until then.
      expect(signed, name).toContain(`if it was stopped while charging it, or its charge failed on our side, views get that 503 for up to ${holdMax} after that request started, and the credit it held stays held until then; the next view then charges the cover once.`);
      expect(signed, name).not.toContain('one of the waiting views makes it instead');
    }
  });

  it('/docs/ai-images documents background_id in the QR request and answer, also in production, where the FAQ points to it (SITE-N2)', () => {
    // The code: POST /v1/ai/qr takes background_id (a QR background of the account) and answers it.
    expect(service).toContain("const QR_FIELDS = ['url', 'style', 'palette', 'motif', 'background_id'] as const;");
    const paidQr = service.slice(service.indexOf('async function paidQr('), service.indexOf('/* Uploads'));
    expect(paidQr).toContain("await reusableBackground(env, user, body.background_id, 'qr', now)");
    expect(paidQr).toContain('background_id: bg.row.id,');
    const reuse = `a QR background drawn for your account in the last ${backgroundHours} hours (the background_id of an earlier QR code’s answer): the code is then set on exactly that picture, which is not drawn again. It costs ${credits}, like any QR code.`;
    // Round 4 (nit-3): the answer's background_id is reusable until the picture's own expiry (tested in the round 4 block below).
    const answer = `background_id (the picture the code is set on; you can send it again until ${backgroundHours} hours after that picture was first drawn`;
    const prod = section(page(production, 'docs/ai-images.html'), 'qr-codes');
    expect(prod).toContain(`background_id (optional) names ${reuse}`);
    expect(prod).toContain(answer);
    const stage = section(page(staging, 'docs/ai-images.html'), 'qr-codes');
    expect(stage).toContain(`background_id (optional) names the background of a free QR preview, or ${reuse}`);
    expect(stage).toContain(answer);
  });

  it('/docs/api: the 503 ai_busy row covers the daily limit, credits_held and cover_in_progress, each with its Retry-After (SITE-N1)', () => {
    for (const [name, site] of BUILDS) {
      const api = page(site, 'docs/api.html');
      const row = flat(/<tr>\s*<td>503<\/td>\s*<td><code>ai_busy<\/code><\/td>[\s\S]*?<\/tr>/.exec(api)?.[0] ?? '');
      expect(row, name).toContain('No AI image could be made just now. Nothing was charged; try again after the Retry-After header (in seconds). Without details.reason, the daily spending limit for AI images is reached, until 00:00 UTC.');
      // Round 4: Retry-After from AI.busyRetryAfterSeconds (it said "a few seconds").
      expect(row, name).toContain(`With details.reason credits_held, your credits are held by your other AI image requests: usually images being made right now (Retry-After is ${AI.busyRetryAfterSeconds} seconds), or a request that stopped before it finished, which holds its credit until details.held_until, at most ${holdMax} after it started.`);
      expect(row, name).toContain(`With details.reason cover_in_progress, another request is making the same cover, or has just failed to (Retry-After is ${AI.busyRetryAfterSeconds} seconds).`);
      expect(row, name).toContain('See AI images.');
      expect(api, name).toContain('<a href="/docs/ai-images#errors">AI images</a>');
      expect(flat(api), name).toContain(`A call to the AI model took longer than ${seconds} seconds. Nothing was charged.`);
    }
  });

  it('openapi.yaml says the same, with the numbers of src/config.ts', () => {
    const yaml = production.openapi;
    expect(yaml).toBe(staging.openapi);
    const one = (block: string): string => block.replace(/\n\s+/g, ' ');
    const pathBlock = (path: string): string => {
      const start = yaml.indexOf(`\n  ${path}:\n`);
      if (start < 0) throw new Error(`no path ${path}`);
      const next = /\n {2}\S/.exec(yaml.slice(start + 1));
      return one(yaml.slice(start, next ? start + 1 + next.index : undefined));
    };
    const block = (name: string): string => {
      const start = yaml.indexOf(`\n    ${name}:\n`);
      if (start < 0) throw new Error(`no component ${name}`);
      const next = /\n {4}\S/.exec(yaml.slice(start + 1));
      return one(yaml.slice(start, next ? start + 1 + next.index : undefined));
    };
    const tag = one(yaml.slice(yaml.indexOf('  - name: AI images'), yaml.indexOf('paths:')));
    expect(tag).toContain(`A request does not stop when its client disconnects or times out: if its image is made, it is stored and charged. Allow up to ${requestMax} for an answer.`);

    const covers = pathBlock('/v1/ai/covers');
    expect(covers).toContain(`An answer can take up to ${requestMax}: a background that fails the check is drawn once more, and each drawing and each check may take up to ${seconds} seconds (a longer call answers 504 ai_timeout, not charged).`);
    expect(covers).toContain('A request does not stop when its client disconnects or times out: if the cover is made, it is stored and charged although the answer never arrived. It is then listed in the AI images tab of the dashboard (no endpoint with an API key lists AI images), and sending the request again makes and charges another cover.');
    expect(covers).toContain(`holds its credit until at most ${holdMax} after it started (503 ai_busy, details.reason credits_held).`);

    const qr = pathBlock('/v1/ai/qr');
    expect(qr).toContain(`With background_id (a QR background of the account from the last ${backgroundHours} hours, named by the background_id of an earlier answer), the code is set on exactly that picture, which is not drawn again; it costs ${credits} all the same.`);
    expect(qr).toContain(`As for a cover, an answer can take up to ${requestMax}, and a request does not stop when its client disconnects or times out: if the code is made, it is stored and charged, and listed in the AI images tab of the dashboard.`);
    expect(block('AiQrRequest')).toContain(`description: A QR background of the account from the last ${backgroundHours} hours, named by the background_id of an earlier answer of this endpoint.`);
    // Round 4 (nit-3): until the picture's own expiry, not 24 hours from the answer.
    expect(block('AiQr')).toContain(`background_id: type: string description: The picture the code is set on. Send it as background_id until ${backgroundHours} hours after that picture was first drawn to set another code on it; a picture that is reused keeps the expiry it was drawn with.`);

    const batch = pathBlock('/v1/ai/batches');
    expect(batch).toContain(`is tried again after Retry-After (at least ${BATCH.retryDelaySeconds} seconds later), and when those tries run out is queued again for the time the hold ends at the latest.`);
    expect(batch).toContain(`A cover that has waited this way for longer than about ${bulkWait} pauses the batch instead (paused_no_credits, paused.reason credits_held, resumable; a held credit is free again at the latest ${holdMax} after the request that holds it started).`);
    // The item limits of the code (they said 500, a number the code never had since the owner's cap of 28 Nov 2026).
    expect(batch).toContain(`A feed is fetched once by the server (first ${AI.maxFeedItems} items); a CSV text or a list takes up to ${AI.maxBulkItems} items.`);
    const request = block('AiBatchRequest');
    expect(request).toContain(`Up to ${AI.maxBulkItems} rows.`);
    expect(request).toContain(`maxItems: ${AI.maxBulkItems}`);
    expect(request).not.toContain('500');
    // Integration stage 2 (ai-unpaid TEXT-1-2): an uncharged stored cover is charged by the next try only within AI.unpaidImageKeepDays.
    expect(batch).toContain(`at most ${holdMax} after that try started. Unless a try charges it first, the daily clean-up deletes it after it is ${AI.unpaidImageKeepDays} days old (a batch left paused that long, for example), and it is never charged; a later try of that item then makes a new cover and charges it once.`);
    // Round 4: cover_in_progress joins them (src/ai/batches.ts COVER_IN_PROGRESS).
    expect(block('AiBatch')).toContain('enum: [quota_exceeded, ai_credits_required, credits_held, cover_in_progress]');

    const busy = block('AiNotAvailable');
    expect(busy).toContain('Without details.reason, the daily spending limit for AI images is reached, until 00:00 UTC.');
    expect(busy).toContain('details.reason credits_held: the account has the credits, but they are held by its other AI image requests (details.usage, details.retry_after_seconds equal to Retry-After, and details.held_until, when the first of those holds ends at the latest)');
    expect(busy).toContain(`or a request that stopped before it finished, which holds its credit until at most ${holdMax} after it started (the message names the time, and Retry-After lasts until it).`);
    expect(busy).toContain(`details.reason cover_in_progress: another request is making the same cover (a signed cover URL or a batch item), or has just failed to; Retry-After of ${AI.busyRetryAfterSeconds} seconds.`);
    expect(busy).not.toMatch(/being made at that moment|try again when they are finished/);
    expect(block('AiTimeout')).toContain(`A call to the model (a drawing or a check) took longer than ${seconds} seconds. Never charged.`);

    const signed = pathBlock('/v1/ai/cover/{site_id}.png');
    // Round 4: Retry-After from AI.busyRetryAfterSeconds; the served-once-paid rule replaces "never served without its charge".
    expect(signed).toContain(`If the request that makes it ends without a cover, the waiting ones do not make it themselves: a refused cover is answered with the same 422, an account that cannot pay gets 402, and any other gets 503 ai_busy (details.reason cover_in_progress, Retry-After of ${AI.busyRetryAfterSeconds} seconds), all uncharged`);
    // Round 4 (integrator): a charge that failed on our side leaves the same pending claim.
    // Round 5 (MONEY-R4R-2): its credit stays held until then.
    expect(signed).toContain(`if it was stopped while charging it, or its charge failed on our side, requests get that 503 for up to ${holdMax} after it started, and the credit it held stays held until then; then the next one charges the cover once.`);
  });

  it('the page script shows when held credits are free at the latest, in the visitor\'s own time (BUSY_REASONS)', () => {
    const iso = '2026-11-30T14:05:00.000Z';
    expect(script.localTime(iso)).not.toBe('');
    expect(script.heldUntilText(iso)).toBe(`Held until ${script.localTime(iso)} (your time) at the latest.`);
    for (const value of [undefined, null, 42, '', 'not a time']) expect(script.heldUntilText(value), String(value)).toBe('');
    const held = script.describeAiError(503, { error: { code: 'ai_busy', message: 'Server text.', details: { reason: 'credits_held', retry_after_seconds: 10, held_until: iso } } });
    expect(held).toMatchObject({ code: 'ai_busy', reason: 'credits_held', title: script.BUSY_REASONS.credits_held![0], heldUntil: iso });
    expect(held.message).toBe(`Server text. ${script.heldUntilText(iso)}`);
    // Without the server's words: the fallback says what is usual, not that images are being made for sure.
    const bare = script.describeAiError(503, { error: { code: 'ai_busy', details: { reason: 'credits_held' } } });
    expect(bare.message).toBe(script.BUSY_REASONS.credits_held![1]);
    expect(bare.message).toMatch(/^Usually /);
    expect(bare).not.toHaveProperty('heldUntil');
    // Only credits_held reads held_until.
    const cover = script.describeAiError(503, { error: { code: 'ai_busy', details: { reason: 'cover_in_progress', held_until: iso } } });
    expect(cover.message).toBe('Nothing was charged. Try again in a few seconds.');
    expect(cover).not.toHaveProperty('heldUntil');
  });

  it('the bulk page and the dashboard say why a job paused for held credits, not that no credits are left', () => {
    const paused = { status: 'paused_no_credits', total: 3, done: 1, failed: 0 };
    const held = bulkScript.batchStatusText({ ...paused, paused: { reason: 'credits_held' } });
    expect(held).toBe('Paused: your credits stayed held by your other AI image requests for longer than the batch waits for them. 1 of 3 covers made. Nothing was charged for the covers not made yet. Resume the batch in a few minutes; the covers already made are kept.');
    // The dashboard's rows carry paused_reason.
    expect(bulkScript.batchStatusText({ ...paused, paused_reason: 'credits_held' })).toBe(held);
    // The other reasons keep their words.
    expect(bulkScript.batchStatusText({ ...paused, paused: { reason: 'quota_exceeded' } })).toContain('Paused: no credits are left for AI images.');
    expect(bulkScript.batchStatusText({ ...paused, paused: { reason: 'ai_credits_required' } })).toContain('Paused: the Free plan’s monthly images do not pay for AI images.');
    expect(read('site/public/assets/js/dashboard/ai.js')).toMatch(/import \{[^}]*batchStatusText[^}]*\} from '\.\.\/ai-bulk\.js'/);
  });
});

describe('unpaid images, a stopped cover maker, reused backgrounds, held-until times and a batch waiting for a cover (review round 4: MONEY-R4-2, nit-1 to nit-4)', () => {
  // What src/ai/service.ts, src/ai/storage.ts, src/ai/signed-cover.ts and src/ai/batches.ts do since round 4 (the money
  // lane): a cover or QR code is served from /i/ai/ and listed only once it is paid (servedSql); a bulk item whose cover
  // an earlier try stored but could not charge is charged by the next try (takeOverPendingBefore), and one whose cover
  // is still in progress waits, then pauses its job (paused.reason cover_in_progress); Retry-After, the claim wait and the
  // waitUntil grace come from src/config.ts. Production (no free previews) and staging must both say so.
  const tokens = aiSiteTokens();
  const flat = (html: string): string => text(html).replace(/ ([.,:;)])/g, '$1').replace(/\( /g, '(').trim();
  const section = (html: string, id: string): string => {
    const start = html.indexOf(`<h2 id="${id}">`);
    if (start < 0) throw new Error(`no section ${id}`);
    const next = html.indexOf('<h2 ', start + 1);
    return flat(html.slice(start, next < 0 ? html.indexOf('</main>') : next));
  };
  const holdMax = minutes(Math.max(AI.modelCreditHoldMs, AI.creditHoldMs) / 60_000);
  const bulkWait = minutes(AI.bulkHeldCreditsWaitMs / 60_000);
  const busy = AI.busyRetryAfterSeconds;
  const claimWait = AI.claimWaitMs / 1000;
  const grace = AI.waitUntilGraceMs / 1000;
  const backgroundHours = hours(AI.backgroundTtlMs);
  const service = read('src/ai/service.ts');
  const storage = read('src/ai/storage.ts');
  const signedCover = read('src/ai/signed-cover.ts');
  const batches = read('src/ai/batches.ts');
  const BUILDS: Array<[string, RenderedSite]> = [
    ['staging', staging],
    ['production', production],
  ];
  const yaml = production.openapi;
  const one = (block: string): string => block.replace(/\n\s+/g, ' ');
  const pathBlock = (path: string): string => {
    const start = yaml.indexOf(`\n  ${path}:\n`);
    if (start < 0) throw new Error(`no path ${path}`);
    const next = /\n {2}\S/.exec(yaml.slice(start + 1));
    return one(yaml.slice(start, next ? start + 1 + next.index : undefined));
  };
  const block = (name: string): string => {
    const start = yaml.indexOf(`\n    ${name}:\n`);
    if (start < 0) throw new Error(`no component ${name}`);
    const next = /\n {4}\S/.exec(yaml.slice(start + 1));
    return one(yaml.slice(start, next ? start + 1 + next.index : undefined));
  };

  it('print Retry-After, the claim wait and the waitUntil grace from src/config.ts through tokens, the numbers the code uses', () => {
    expect(tokens['ai.busyRetrySeconds']).toBe(String(AI.busyRetryAfterSeconds));
    expect(tokens['ai.claimWaitSeconds']).toBe(String(AI.claimWaitMs / 1000));
    expect(tokens['ai.waitUntilGraceSeconds']).toBe(String(AI.waitUntilGraceMs / 1000));
    // The code reads the same config values (src/ai/service.ts is Workers code, so it is read here, not imported).
    expect(service).toContain('const CREDITS_HELD_RETRY_SECONDS = AI.busyRetryAfterSeconds;');
    expect(service).toContain('const CLAIM_RETRY_SECONDS = AI.busyRetryAfterSeconds;');
    expect(service).toContain('export const CLAIM_WAIT_MS = AI.claimWaitMs;');
    expect(service).toContain("headers: { 'retry-after': String(CLAIM_RETRY_SECONDS) },");
    expect(read('src/config.ts')).toContain('waitUntilGraceMs: WAIT_UNTIL_GRACE_MS,');
    // A view waits for the maker no longer than the maker may run, and the grace is part of the longest request.
    expect(AI.claimWaitMs).toBeLessThan(AI.modelRequestMs);
    expect(AI.modelRequestMs).toBeGreaterThan(AI.waitUntilGraceMs);
    for (const [name, site] of BUILDS) {
      const docs = page(site, 'docs/ai-images.html');
      const errors = section(docs, 'errors');
      expect(errors, name).toContain(`Usually those are images being made right now, and Retry-After is ${busy} seconds.`);
      expect(errors, name).toContain(`or has just failed to; Retry-After is ${busy} seconds.`);
      expect(errors, name).not.toContain('a few seconds');
      const signed = section(docs, 'signed-cover-urls');
      expect(signed, name).toContain(`they wait for it, for as long as making it may take (up to ${claimWait} seconds), and get the same cover at no charge.`);
      expect(signed, name).toContain(`a Retry-After header of ${busy} seconds`);
      expect(signed, name).toContain(`the cover goes on being made for up to ${grace} seconds after that view has gone; if it is ready by then, it is stored and charged, and the next view is served it.`);
      expect(signed, name).not.toMatch(/a few seconds|for a while after that view/);
      expect(section(docs, 'covers'), name).toContain(`If the request cannot finish in the ${grace} seconds Cloudflare gives it after its client has gone, nothing is charged`);
      const api = flat(page(site, 'docs/api.html'));
      expect(api, name).toContain(`usually images being made right now (Retry-After is ${busy} seconds)`);
      expect(api, name).toContain(`another request is making the same cover, or has just failed to (Retry-After is ${busy} seconds).`);
    }
    expect(block('AiNotAvailable')).toContain(`usually images being made right now, with a Retry-After of ${busy} seconds`);
    expect(block('AiNotAvailable')).not.toContain('a few seconds');
    const signedPath = pathBlock('/v1/ai/cover/{site_id}.png');
    expect(signedPath).toContain(`they wait for it (up to ${claimWait} seconds) and get it at no charge.`);
    expect(signedPath).toContain(`making it goes on for up to ${grace} seconds after that request has gone, and a cover ready by then is stored and charged, and served to the next request.`);
    expect(signedPath).not.toContain('a few seconds');
    expect(pathBlock('/v1/ai/covers')).toContain(`A request that could not finish in the ${grace} seconds after its client left charges nothing`);
  });

  it('say that a cover or QR code is served and listed only once it is paid, not that a cover is never served without its charge (MONEY-R4-2)', () => {
    // The code: /i/ai/ (GET and HEAD, AI on or off), the dashboard's list and the ZIP read servedSql; a signed HEAD serves only a paid cover.
    expect(storage).toContain("WHERE a.id = ?1 AND (a.expires_at IS NULL OR a.expires_at > ?2) AND ${servedSql('a', '?2')}`,");
    expect(storage).toContain("AND (a.kind IN ('logo', 'reference') OR (a.kind IN ('cover', 'qr', 'qr_svg') AND ${servedSql('a', '?2')}))");
    expect(storage).toContain("OR (${a}.kind = 'qr_svg' AND EXISTS (SELECT 1 FROM ai_assets p");
    expect(storage).toContain("r.charged_to IN ('plan', 'topup')");
    expect(signedCover).toContain("stored.kind === 'cover' && (paidBefore || (await isServedAsset(env.DB, stored.id, now)))");
    expect(batches).toContain("WHERE i.batch_id = ?1 AND i.status = 'done' AND ${servedSql('a', '?3')} ORDER BY i.idx");
    for (const [name, site] of BUILDS) {
      const docs = page(site, 'docs/ai-images.html');
      expect(flat(docs), name).not.toContain('A cover is never served without its charge.');
      const signed = section(docs, 'signed-cover-urls');
      expect(signed, name).toContain('A cover is served, from this URL and from its /i/ai/ address, only once it is paid for: until then its /i/ai/ address answers 404 and the AI images tab of your dashboard does not list it.');
      expect(signed, name).toContain('A HEAD request never makes or charges a cover; for a cover that is stored but not paid for yet, it answers as for one not made yet (x-ltc-cache: miss).');
      const counts = section(docs, 'what-counts');
      expect(counts, name).toContain('A cover or QR code is served from its /i/ai/ address, and listed in the AI images tab of your dashboard, only once it is paid for. One whose charge did not complete (its request stopped, or failed on our side, after storing it) costs nothing: its address, and the SVG of a QR code, answer 404, and it is not listed. A signed cover is charged once by a later view (see Signed cover URLs), and a cover of a batch by the batch’s next try at it; it is served from then on.');
      // Round 4 (integrator): not "by its next view": a view within the hold of a pending claim gets 503 cover_in_progress first.
      expect(counts, name).not.toContain('charged once by its next view');
      // While new AI images are paused, an unpaid cover or QR code stays offline too (servedSql applies whatever AI_ENABLED says).
      const paused = section(docs, 'when-new-ai-images-are-paused');
      expect(paused, name).toContain('Every image that is already online keeps its link under /i/ai/ and stays online for as long as it is kept (see What is kept); a cover or QR code whose charge did not complete stays offline (see What counts).');
      expect(paused, name).not.toContain('Every image already made keeps its link');
      // Since the unpaid cleanup (2026-12-01): deleted after AI.unpaidImageKeepDays instead of kept until the account goes.
      expect(section(docs, 'what-is-kept'), name).toContain(`One whose charge did not complete is not listed there (see What counts); unless a later view or try charges it, our daily clean-up deletes it once it is ${AI.unpaidImageKeepDays} days old.`);
      expect(section(docs, 'what-is-kept'), name).not.toContain('it is kept until your account is deleted');
    }
    const signedPath = pathBlock('/v1/ai/cover/{site_id}.png');
    expect(signedPath).not.toContain('A cover is never served without its charge.');
    expect(signedPath).toContain('A cover is served, here and at its /i/ai/ address, only once it is paid for: until then its /i/ai/ address answers 404 and the dashboard does not list it.');
    expect(signedPath).toContain('HEAD answers the headers and never makes or charges a cover; for a cover that is stored but not paid for yet, it answers as for one not made yet (X-LTC-Cache miss).');
  });

  it('say that an image still unpaid after AI.unpaidImageKeepDays is deleted and never charged, and that a later view or try makes a new cover, charged once (owner decision of 2026-12-01)', () => {
    // The code: the daily cleanup deletes unpaid covers and QR codes once AI.unpaidImageKeepDays old (COALESCE: a cover
    // without paid_before is selected too), and an AI charge takes a credit only while the row it read is stored.
    expect(tokens['ai.unpaidKeepDays']).toBe(String(AI.unpaidImageKeepDays));
    expect(AI.unpaidImageKeepDays).toBe(7);
    expect(storage).toContain('const cutoff = now - AI.unpaidImageKeepDays * DAY_MS;');
    expect(storage).toContain("(${a}.kind IN ('cover', 'qr') AND COALESCE(${paidSql(a, now)}, 0) = 0)");
    expect(read('src/lib/cleanup.ts')).toContain('const deleted = await deleteUnpaidAiImages(env, now, step);');
    expect(read('src/lib/quota.ts')).toContain('const AI_ASSET_STORED = (id: string, r2Key: string): string => `EXISTS (SELECT 1 FROM ai_assets WHERE id = ${id} AND owner_id = ?1 AND r2_key = ${r2Key})`;');
    const days = AI.unpaidImageKeepDays;
    for (const [name, site] of BUILDS) {
      const docs = page(site, 'docs/ai-images.html');
      expect(section(docs, 'signed-cover-urls'), name).toContain(
        `the next view then charges the cover once. A cover that is still not paid for is deleted by our daily clean-up after it is ${days} days old, and is never charged; the next view then makes a new cover, as for a first view, and it is charged once. A cover is served,`,
      );
      // Integration stage 2 (ai-unpaid TEXT-1-2): the bulk paragraph's "charged by the next try" names the clean-up too.
      expect(section(docs, 'batches'), name).toContain(
        `at most ${holdMax} after that try started. Unless a try charges it first, our daily clean-up deletes it after it is ${days} days old (a batch left paused that long, for example), and it is never charged; a later try of that item then makes a new cover and charges it once.`,
      );
      expect(section(docs, 'what-counts'), name).toContain(
        `it is served from then on. One that is still not paid for is deleted by our daily clean-up after it is ${days} days old, with its files, and is never charged; a later view of that signed cover URL, or a later try of that batch item, then makes a new cover (a new picture, made under the same limits and checks as a first one) and charges it once.`,
      );
    }
    const source = read('site/content/docs/ai-images.md');
    expect(source.split('[[ai.unpaidKeepDays]]')).toHaveLength(5);
    expect(source).not.toMatch(/\b7 days old\b/);
    // GO-LIVE.md section 15 (its read-only count is pinned to the cleanup's own rule in tests/ai-unpaid-cleanup.test.ts):
    // the owner's words, and the way back is option B's version, which brings no deleted image back.
    const golive = read('GO-LIVE.md');
    const fifteen = golive.slice(golive.indexOf('## 15. Unpaid AI images: 7-day clean-up'));
    expect(fifteen.length).toBeGreaterThan(1000);
    expect(fifteen).toContain('"5. Unpaid AI images: approved. Delete them after 7 days, with the\ncharge-code guard so a deleted image can never be charged, plus drafts 20 and 21 as written."');
    expect(fifteen).toContain('`npx wrangler rollback a1d5479d-152a-4ebb-a910-f9864a3e1cad --env production -m "<why>"`');
    expect(fifteen).toContain('A rollback does not bring deleted images back');
    expect(golive.indexOf('## 15. ')).toBeGreaterThan(golive.indexOf('## 13. '));
  });

  it('say what views of a signed cover get when its maker was stopped while drawing it: the 503 until at most the hold, then the next view makes it, charged once (nit-4)', () => {
    // The code: the maker's claim on the cover id lasts AI.creditHoldMs from its start and is never released when its Worker
    // is stopped; a view that does not get the claim waits CLAIM_WAIT_MS, then answers 503 cover_in_progress (takeOver false).
    expect(service).toContain('return (await run(db, CLAIM_COVER_SQL, claimBucket(id), token, now + AI.creditHoldMs, now)) === 1 ? token : null;');
    expect(service).toContain('if (claim === null) return waitForClaimedCover(env, background, job, now, takeOver);');
    expect(signedCover).toContain('{ takeOver: false },');
    // ... and the maker's credit hold (a model hold) lasts AI.modelCreditHoldMs from that same start; creditHoldText is the longer of the two.
    expect(service).toContain('const HOLD_KINDS = { model: AI.modelCreditHoldMs, reuse: AI.creditHoldMs } as const;');
    expect(service).toContain('const expiresAt = now + HOLD_KINDS[kind];');
    expect(service).toContain('const hold = job.paidBefore ? null : await holdAiCredit(env, job.user, now, { callsModel: true });');
    expect(tokens['ai.creditHoldText']).toBe(holdMax);
    for (const [name, site] of BUILDS) {
      const signed = section(page(site, 'docs/ai-images.html'), 'signed-cover-urls');
      expect(signed, name).toContain(`If the request that makes it is stopped all the same, before it has stored the cover (while it draws or checks the background, for example), views get that 503 until at most ${holdMax} after that request started, and the credit it held stays held until then; the next view after that makes the cover, and it is charged once.`);
    }
    expect(pathBlock('/v1/ai/cover/{site_id}.png')).toContain(`If the request that makes it is stopped before it has stored the cover (while it draws or checks the background, for example), requests get that 503 until at most ${holdMax} after it started, and the credit it held stays held until then; the next one after that makes the cover, charged once.`);
  });

  it('say that a background_id can be sent again until the picture\'s own expiry, which reusing it does not extend (nit-3)', () => {
    // The code: a background is stored with its expiry when it is drawn, and reusing one only reads it (liveAsset).
    expect(service).toContain('expiresAt: now + spec.ttlMs,');
    const reusable = service.slice(service.indexOf('async function reusableBackground('), service.indexOf('type BackgroundLook ='));
    expect(reusable).toContain('const row = await liveAsset(env.DB, id, now);');
    expect(reusable).not.toMatch(/UPDATE|expires_at|storeAsset/);
    // The answer names the reused background's id (src/ai/service.ts paidCover and paidQr).
    expect(service.slice(service.indexOf('async function paidQr('), service.indexOf('/* Uploads'))).toContain('background_id: bg.row.id,');
    const cover = `background_id (the background it shows; you can send it again until ${backgroundHours} hours after that background was first drawn`;
    const qr = `background_id (the picture the code is set on; you can send it again until ${backgroundHours} hours after that picture was first drawn`;
    const prod = page(production, 'docs/ai-images.html');
    expect(section(prod, 'covers')).toContain(`${cover}: a background that is reused keeps the expiry it was drawn with)`);
    expect(section(prod, 'qr-codes')).toContain(`${qr}: a picture that is reused keeps the expiry it was drawn with)`);
    const stage = page(staging, 'docs/ai-images.html');
    expect(section(stage, 'covers')).toContain(`${cover}, or ${hours(AI.freePreviewTtlMs)} hours after the free preview it came from: a background that is reused keeps the expiry it was drawn with)`);
    expect(section(stage, 'qr-codes')).toContain(`${qr}, or ${hours(AI.freePreviewTtlMs)} hours after the free QR preview it came from: a picture that is reused keeps the expiry it was drawn with)`);
    for (const [name, site] of BUILDS) expect(flat(page(site, 'docs/ai-images.html')), name).not.toMatch(/reusable for \d+ hours/);
    // openapi.yaml (one file for both builds, no free previews) names one expiry for both kinds of background.
    expect(AI.freePreviewTtlMs).toBe(AI.backgroundTtlMs);
    expect(block('AiCover')).toContain(`description: The background the cover shows. Send it as background_id until ${backgroundHours} hours after that background was first drawn; a background that is reused keeps the expiry it was drawn with.`);
    expect(block('AiQr')).not.toMatch(/within \d+ hours/);
    expect(block('AiCover')).not.toMatch(/reusable for \d+ hours/);
  });

  it('do not promise on the production cover and QR pages that a picture drawn there can be reused: only one made through the API, whose answer carries its id (nit-2)', () => {
    // The page scripts send a background_id only from a free preview, and show none (src: site/public/assets/js).
    for (const file of ['ai-cover.js', 'ai-qr.js']) expect(read(`site/public/assets/js/${file}`), file).not.toMatch(/textContent = [^;\n]*background_id/);
    const coverFaq = flat(mainOf(page(production, 'tools/og-image-generator.html')));
    expect(coverFaq).toContain(`A background drawn for your account is kept for ${backgroundHours} hours and then deleted. This page does not show the background’s id, so a background drawn here is not used again. A cover made through the cover API comes with the id of its background, its background_id, with which the API can make another cover on that background until it is deleted.`);
    expect(coverFaq).not.toContain('In that time, the cover API can make another cover on it');
    const qrFaq = flat(mainOf(page(production, 'tools/ai-qr-code-art.html')));
    expect(qrFaq).toContain(`A picture drawn for your account is kept for ${backgroundHours} hours and then deleted. This page does not show the picture’s id, so a picture drawn here is not used again. A code made through the QR code API comes with the id of its picture, its background_id, with which the API can set another code on that picture until it is deleted.`);
    expect(qrFaq).not.toContain('In that time, the QR code API can set another code on it');
    // Staging's pages, with free previews, keep their own words (the preview's background is reused by the page itself).
    expect(flat(mainOf(page(staging, 'tools/og-image-generator.html')))).toContain(`A preview and the background behind it are kept for ${hours(AI.freePreviewTtlMs)} hours and then deleted.`);
    expect(flat(mainOf(page(staging, 'tools/ai-qr-code-art.html')))).toContain(`A preview and the picture behind it are kept for ${hours(AI.freePreviewTtlMs)} hours and then deleted.`);
  });

  it('show the held-until time rounded up to the minute, as the server\'s message does, so it is never before the hold ends (nit-1)', async () => {
    // The server rounds up (utcMinute in src/ai/service.ts); the page must not show an earlier time.
    expect(service).toContain('return new Date(Math.ceil(at / 60_000) * 60_000).toISOString().slice(11, 16);');
    expect(script.heldUntilText('2026-11-30T16:22:40.000Z')).toBe(`Held until ${script.localTime('2026-11-30T16:23:00.000Z')} (your time) at the latest.`);
    expect(script.heldUntilText('2026-11-30T16:22:00.000Z')).toBe(`Held until ${script.localTime('2026-11-30T16:22:00.000Z')} (your time) at the latest.`);
    expect(script.heldUntilText('2026-11-30T16:22:00.001Z')).toBe(script.heldUntilText('2026-11-30T16:23:00.000Z'));
    for (const value of [undefined, null, 42, '', 'not a time', 'NaN']) expect(script.heldUntilText(value), String(value)).toBe('');
    // describeAiError in fixed time zones, in a Node process of its own (the zone is read when the process starts).
    const { execFileSync } = await import('node:child_process');
    const { pathToFileURL } = await import('node:url');
    const server = 'Your remaining credits are held until 16:23 UTC by an AI image request that stopped before it finished. Nothing was charged; try again then.';
    const body = { error: { code: 'ai_busy', message: server, details: { reason: 'credits_held', retry_after_seconds: 50, held_until: '2026-11-30T16:22:40.000Z' } } };
    const program = `const m = await import(${JSON.stringify(pathToFileURL(join(JS, 'ai-tools.js')).href)}); process.stdout.write(m.describeAiError(503, ${JSON.stringify(body)}).message);`;
    const inZone = (tz: string): string => execFileSync(process.execPath, ['--input-type=module', '-e', program], { env: { ...process.env, TZ: tz }, encoding: 'utf8' });
    // In the dashboard's style since the owner's review of 2026-12-04 (localTime, helpers.js formatDateTime).
    const held = (time: string): RegExp => new RegExp(`^${server.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} Held until Nov 30, 2026, ${time}\\s(AM|PM) \\(your time\\) at the latest\\.$`);
    expect(inZone('Europe/London')).toMatch(held('4:23'));
    expect(inZone('UTC')).toMatch(held('4:23'));
    expect(inZone('Asia/Kolkata')).toMatch(held('9:53'));
    expect(inZone('America/New_York')).toMatch(held('11:23'));
    expect(inZone('UTC')).toContain(' PM (your time)');
    expect(inZone('America/New_York')).toContain(' AM (your time)');
  });

  it('credits held only by requests that stopped: the owner\'s sentence with no title and the time in the visitor\'s own time only, never UTC (decision of 2026-12-05)', async () => {
    // The server keeps its UTC time for API users, and gives the counts the page words it from (src/ai/service.ts).
    expect(service).toContain("`Your remaining credits are held until ${utcMinute(heldUntil)} UTC by ${holds.length === 1 ? 'an AI image request that stopped before it finished' : 'AI image requests that stopped before they finished'}. Nothing was charged.`");
    expect(service).toContain('stopped_requests: stopped,');
    const { execFileSync } = await import('node:child_process');
    const { pathToFileURL } = await import('node:url');
    const server = 'Your remaining credits are held until 16:23 UTC by an AI image request that stopped before it finished. Nothing was charged.';
    const body = { error: { code: 'ai_busy', message: server, details: { reason: 'credits_held', retry_after_seconds: 50, held_until: '2026-11-30T16:22:40.000Z', holds: 1, stopped_requests: 1, running: [] } } };
    const program = `const m = await import(${JSON.stringify(pathToFileURL(join(JS, 'ai-tools.js')).href)}); const p = m.describeAiError(503, ${JSON.stringify(body)}); process.stdout.write(JSON.stringify([p.title, p.message]));`;
    const inZone = (tz: string): [string, string] => JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', program], { env: { ...process.env, TZ: tz }, encoding: 'utf8' })) as [string, string];
    const words = 'Your remaining credits are held by an AI image request that stopped before it finished. Nothing was charged.';
    for (const [tz, time] of [['UTC', '4:23 PM'], ['Asia/Kolkata', '9:53 PM'], ['America/New_York', '11:23 AM']] as const) {
      const [title, message] = inZone(tz);
      expect(title, tz).toBe('');
      expect(message, tz).toMatch(new RegExp(`^${words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} Held until Nov 30, 2026, ${time.replace(' ', '\\s')} \\(your time\\) at the latest\\.$`));
      expect(message, tz).not.toContain('UTC');
    }
  });

  it('say that a batch waits for a cover still in progress, then pauses with cover_in_progress, and that a cover a try stored but could not charge is charged by the next try', () => {
    // The code: on a message's last delivery, cover_in_progress is sent again like credits_held, and the job pauses with its own reason.
    expect(batches).toContain("const COVER_IN_PROGRESS = 'cover_in_progress';");
    expect(batches).toContain('if (lastDelivery && (isCreditsHeld(thrown) || isCoverInProgress(thrown))) return sendAgainLater(ctx, message, key, error, thrown);');
    expect(batches).toContain('await pauseForCredits(env.DB, key, error, now, reason);');
    expect(batches).toContain('takeOverPendingBefore: claimedAt,');
    expect(batches).toContain("'Paused: one of this job\\'s covers was still being made by an earlier attempt, or that attempt had just failed, for longer than this job waits for it.");
    for (const [name, site] of BUILDS) {
      const bulk = section(page(site, 'docs/ai-images.html'), 'batches');
      // Round 5 (MONEY-R4R-2): the credit that try held stays held for the cover. Round 6 (integrator) updated this pin
      // on purpose: the hold lasts at most AI.modelCreditHoldMs from that try's start, so "until then" alone was too much.
      expect(bulk, name).toContain(`A cover that an earlier try stored but could not charge (an error on our side) is charged by the next try, once, without being drawn again; the credit that try held stays held for that cover until then, at most ${holdMax} after that try started.`);
      expect(bulk, name).toContain(`A cover that another try is still making, or has just failed to (cover_in_progress, see Errors), does not fail either: it waits in the same way, without using one of its attempts, and when those tries run out it is queued again. A cover that has waited this way for longer than about ${bulkWait} pauses the batch: paused_no_credits with paused.reason cover_in_progress, and nothing charged for the covers not made yet. Resume it: that cover is then made, or charged once if it was made already.`);
    }
    const batchPath = pathBlock('/v1/ai/batches');
    expect(batchPath).toContain(`A cover that an earlier try stored but could not charge (an error on our side) is charged by the next try, once, without being drawn again; the credit that try held stays held for that cover until then, at most ${holdMax} after that try started.`);
    expect(batchPath).toContain(`does not fail either: it waits in the same way, and after about ${bulkWait} pauses the batch (paused_no_credits, paused.reason cover_in_progress, resumable: that cover is then made, or charged once if it was made already).`);
    expect(block('AiBatch')).toContain('enum: [quota_exceeded, ai_credits_required, credits_held, cover_in_progress]');
    expect(block('AiBatch')).toContain('or cover_in_progress (one of its covers was still being made by an earlier try, or that try had just failed, for longer than the batch waits for it; resume it, and that cover is made, or charged once if it was made already).');
    // The bulk page and the dashboard (which imports batchStatusText) say why, not that no credits are left.
    const paused = { status: 'paused_no_credits', total: 3, done: 1, failed: 0 };
    const words = bulkScript.batchStatusText({ ...paused, paused: { reason: 'cover_in_progress' } });
    expect(words).toBe('Paused: one of the batch’s covers was still being made by an earlier try, or that try had just failed, for longer than the batch waits for it. 1 of 3 covers made. Nothing was charged for the covers not made yet. Resume the batch: that cover is then made, or charged once if it was made already; the covers already made are kept.');
    expect(bulkScript.batchStatusText({ ...paused, paused_reason: 'cover_in_progress' })).toBe(words);
    expect(words).not.toContain('no credits are left');
  });

  // Round 5 (MONEY-R4R-1, MONEY-R4R-2): an item about to fail whose cover was charged all the same (a take batch that
  // committed and lost its answer) is done; a cover stored before a charge that failed on our side keeps its credit held.
  it('say that a batch cover that was charged does not fail, and that a cover whose charge failed on our side keeps its credit held until it is charged (MONEY-R4R-1, MONEY-R4R-2)', () => {
    // The code: itemFailed reads the cover before it fails the item, and newPresetCover keeps the hold on a take that failed without an answer.
    expect(batches).toContain('const paid = cover ? await paidPresetCover(env, cover.userId, cover.id, ctx.now()) : null;');
    expect(batches.indexOf('const paid = cover ? await paidPresetCover(')).toBeLessThan(batches.indexOf('  await failItem(env.DB, key, error, ctx.now());\n  return finished();\n}'));
    expect(service).toContain('if (!isApiError(error)) hold?.keep();');
    for (const [name, site] of BUILDS) {
      const bulk = section(page(site, 'docs/ai-images.html'), 'batches');
      // Round 6 updated this pin on purpose: "ends done" (a cover whose try also failed to write it is settled by its next delivery, a resume, a cancel or the daily sweep).
      expect(bulk, name).toContain('A cover that fails is not charged, and a cover that was charged does not fail: if a try took its credit and then failed on our side, that cover ends done, charged once.');
      expect(bulk, name).not.toContain('A cover that fails is not charged. ');
    }
    expect(pathBlock('/v1/ai/batches')).toContain('A cover that a try charged does not fail, also when that try then failed on our side: it ends done, charged once.');
  });

  // Round 6 (the recheck of MONEY-R4R-1): the paid-cover rule is kept where items are written (src/ai/batches.ts
  // bookkeeping and SETTLE_PAID_SQL), so a charged cover is never failed or cancelled on any path: the kill switch, an
  // account that is gone, a pause, a resume, a cancel, the daily sweep; and the sweep goes by a job's last activity.
  it('say that a charged batch cover is never failed or cancelled, whatever happens to the batch, and that a failed or cancelled one was not charged (round 6)', () => {
    // The code: every bookkeeping() starts with the rule, it reads the rule that serves and zips AI images, and every
    // writer passes the items it wrote; the daily sweep selects by the items' last write.
    expect(batches).toContain('...(covers.length > 0 ? [db.prepare(SETTLE_PAID_SQL).bind(batchId, JSON.stringify(covers), now, AI.creditsPerImage)] : []),');
    expect(batches).toContain("AND (a.expires_at IS NULL OR a.expires_at > ?3) AND ${servedSql('a', '?3')})");
    expect(batches).toContain("WHERE batch_id = ?1 AND status IN ('queued', 'running', 'failed', 'cancelled') AND idx IN (SELECT idx FROM paid)");
    expect(batches).toContain('...bookkeeping(db, key.batchId, now, key.cover === null ? [] : [[key.index, key.cover]]),');
    expect(batches.match(/\.\.\.bookkeeping\(env\.DB, id, now, covers\),/g)).toHaveLength(2);
    expect(batches).toContain('AND NOT EXISTS (SELECT 1 FROM ai_batch_items i WHERE i.batch_id = b.id AND i.updated_at > ?1)');
    expect(batches).not.toContain('function bookkeeping(db: D1Database, batchId: string, now: number): D1PreparedStatement[]');
    expect(read('src/lib/cleanup.ts')).toContain('staleItems = await failStaleAiItems(env, now - AI_BATCH_STALE_MS, now, CLEANUP_LIMITS.staleBatchesPerRun);');
    for (const [name, site] of BUILDS) {
      const docs = page(site, 'docs/ai-images.html');
      const bulk = section(docs, 'batches');
      expect(bulk, name).toContain('POST /v1/ai/batches/{id}/cancel cancels the items that have not started. The covers already made are kept, and a cover that was already charged is done, not cancelled.');
      expect(bulk, name).toContain('The same holds when the batch is then paused, resumed or cancelled, or new AI images are paused (see When new AI images are paused): a cover that was charged is never failed or cancelled, and once done it is counted in the batch’s credits_used and included in its ZIP. A cover that failed or was cancelled was not charged.');
      expect(bulk, name).not.toContain('that cover is done, charged once.');
      const paused = section(docs, 'when-new-ai-images-are-paused');
      expect(paused, name).toContain('The covers of a running batch that were not made yet fail, uncharged, and a cover that a try already charged is done, charged once; a batch paused for credits stays paused.');
      expect(paused, name).not.toContain('were not made yet fail, uncharged;');
    }
    const batchPath = pathBlock('/v1/ai/batches');
    expect(batchPath).toContain('The same holds when the batch is then paused, resumed or cancelled, or new AI images are paused: a cover that was charged is never failed or cancelled, and once done it is counted in credits_used and included in the ZIP; a cover that failed or was cancelled was not charged.');
    expect(pathBlock('/v1/ai/batches/{batch_id}/cancel')).toContain('Items still queued are cancelled and nothing is charged for them. The covers already made are kept, and a cover that was already charged is done, not cancelled. A cover being made at that moment is charged and kept if it is made.');
    expect(block('AiBatch')).toContain("description: The credits of the batch's done items, the only ones charged. A cover that was charged is never a failed or cancelled item, also in a paused or cancelled batch.");
    // The runbooks say the same.
    expect(read('GO-LIVE-AI.md')).toContain('queued batch items fail uncharged (one whose cover a try already charged is done, charged once: the paid-cover rule of `src/ai/batches.ts`), a batch paused for credits stays paused.');
    expect(read('GO-LIVE.md')).toContain('a bulk item whose cover was charged is never failed or cancelled and ends done, counted in the job\'s `credits_used`: every batch that writes an item\'s status runs the paid-cover rule in the same transaction (`SETTLE_PAID_SQL` in `bookkeeping`, `src/ai/batches.ts`');
    expect(read('GO-LIVE.md')).not.toContain('a bulk item whose cover was charged is never failed (`paidPresetCover`');
  });

  // Round 6, the integrator (the census of item writers at 3490947): a delivery that finds the claim held settles the
  // item too; a try that fails in a cancelled job cancels its item, so the job finishes; every job that finishes on
  // its own, also at its creation or by the daily sweep, gets the "finished" email; and a kept credit hold lasts at most
  // AI.modelCreditHoldMs from its try's start.
  it('say when the "finished" email comes, what a cancel does to a cover being made, and how long a kept credit hold lasts (round 6, integrator)', () => {
    expect(batches).toContain("if (await settleItem(ctx, message.batchId, message.item, claimedAt)) return { kind: 'ack' };");
    expect(batches).toContain("SET status = CASE WHEN EXISTS (SELECT 1 FROM ai_batches WHERE id = ?1 AND status = 'cancelled') THEN 'cancelled' ELSE 'queued' END, claimed_at = NULL, attempts = attempts - ?6");
    expect(batches).toContain('  await enqueueItems(env, id, items.map((_, index) => index), now);\n  await notifyIfFinished(env, background, id, now);');
    expect(batches).toContain('if (mailable) await notifyIfFinished(env, (work) => emails.push(work), job.id, now);');
    expect(batches).toContain("`UPDATE ai_batches SET notified_at = ?2 WHERE id = ?1 AND notified_at IS NULL AND finished_at IS NOT NULL AND status IN ('done', 'partial', 'failed') RETURNING *`");
    expect(read('src/routes/ai.ts')).toContain('const batch = await createAiBatch(c.env, backgroundFor(c), c.var.user, body, Date.now());');
    expect(read('src/index.ts')).toContain('runCleanup(env, now)');
    expect(AI.modelCreditHoldMs).toBeGreaterThanOrEqual(AI.creditHoldMs);
    for (const [name, site] of BUILDS) {
      const bulk = section(page(site, 'docs/ai-images.html'), 'batches');
      expect(bulk, name).toContain('The dashboard’s AI images tab shows the same, and we email you when a batch has finished, unless you cancelled it.');
      expect(bulk, name).not.toContain('we email you when a batch has finished.');
      expect(bulk, name).toContain('A cover that is being made when you cancel is finished: charged if it is made, and cancelled or failed, uncharged, if not.');
      expect(bulk, name).toContain(`the credit that try held stays held for that cover until then, at most ${holdMax} after that try started.`);
      expect(bulk, name).not.toContain('stays held for that cover until then.');
    }
    expect(pathBlock('/v1/ai/batches')).toContain(`the credit that try held stays held for that cover until then, at most ${holdMax} after that try started.`);
    expect(pathBlock('/v1/ai/batches')).not.toContain('stays held for that cover until then.');
    expect(pathBlock('/v1/ai/batches/{batch_id}/cancel')).toContain('A cover being made at that moment is charged and kept if it is made. If it is not, it is cancelled or failed, uncharged, and the batch then finishes.');
  });

  // The round 6 review: a try that stops without writing its item (a D1 failure outside its try, a Worker that stopped)
  // in a cancelled or paused job left it running with no message; its next delivery now waits for the claim to time
  // out and then ends it (cancelled, or queued again for the resume). The release that settles a paid item and so
  // finishes the job sends the "finished" email, and a later delivery that finds the item done sends it too. The tool
  // page says, as the docs do, that a cancelled job gets no email (R6-DOCS-3).
  it('say when a cancelled batch finishes whose cover being made stopped without an answer, and that a cancelled job gets no email (round 6 review)', () => {
    expect(tokens['ai.batchClaimTimeoutText']).toBe(minutes(BATCH.claimTimeoutMinutes));
    expect(batches).toContain("else await notifyIfFinished(env, ctx.background, claim.batch.id, ctx.now());");
    expect(batches).toContain('env.DB.prepare(UNCLAIMED_ITEM_SQL).bind(claim.batch.id, claim.item.idx, claimedAt, claimedAt - timeoutMs),');
    expect(batches).toContain('return waitForClaim(ctx, message, claim.item, claimedAt);');
    expect(batches).toContain('if (item.attempts >= settings.maxRowAttempts) {');
    expect(batches).toContain("    await notifyIfFinished(env, ctx.background, key.batchId, ctx.now());\n    return { kind: 'retry', delaySeconds };");
    for (const [name, site] of BUILDS) {
      const bulk = section(page(site, 'docs/ai-images.html'), 'batches');
      expect(bulk, name).toContain(
        `A cover that is being made when you cancel is finished: charged if it is made, and cancelled or failed, uncharged, if not. The batch then finishes: at once, or, when that try stopped on our side without an answer, once the try has timed out, ${minutes(BATCH.claimTimeoutMinutes)} after it started. In the rare case that no try of that cover is left by then, cancel the batch again after that time, through the API, or the daily clean-up ends it once the batch has had no activity for ${BATCH.staleAfterDays} days.`,
      );
      const tool = text(mainOf(page(site, 'tools/bulk-blog-covers.html')));
      expect(tool, name).toContain('the dashboard shows the progress, and we email you when the job has finished, unless you cancelled it.');
      expect(tool, name).not.toContain('we email you when the job has finished.');
    }
    expect(pathBlock('/v1/ai/batches/{batch_id}/cancel')).toContain(
      'If it is not, it is cancelled or failed, uncharged, and the batch then finishes. When that try stopped on our side without an answer, that is once the try has timed out; in the rare case that no try of that cover is left by then, cancelling the batch again after that time ends it, or the daily clean-up does after some days without activity. Cancelling a finished batch changes nothing.',
    );
    // R6-MONEY-2: credits_used counts done items; one whose charge was not recorded at once shows running until settled.
    expect(block('AiBatch')).toContain(
      "A cover that was charged is never a failed or cancelled item, also in a paused or cancelled batch. Rarely, when our side could not record a charge at once, its item shows running and is not counted here until it is settled, by a later try, a resume, a cancel, the deletion of its cover or the daily clean-up.",
    );
    expect(read('src/routes/ai.ts')).toContain('  await settleBeforeDelete(c.env, backgroundFor(c), row, Date.now());\n  await deleteAsset(c.env, row);');
  });
});

describe('the print sizes of a QR code (owner approval of 2026-12-01: the 0.5 mm line)', () => {
  // "Print-size line: ship it with the 0.5 mm numbers per your rule." The widths are computed, not typed: from the code
  // uqr makes (src/ai/qr-layout.ts qrMatrix), the placement of its modules on the pixel grid the scan check reads, and
  // AI.qr.printModuleMm and AI.qr.printLongLinkChars. Recomputed here with the full encoder, independently of
  // scripts/ai-site-tokens.ts (which skips uqr's mask choice for speed).
  const tokens = aiSiteTokens();
  const grid = checkGrid(AI.qrPaidSide);
  const lengths = Array.from({ length: AI.qr.maxUrlChars }, (_, index) => index + 1);
  const sizes = new Map(lengths.map((chars) => [chars, qrMatrix(qrLinkOfLength(chars)).size]));
  /** Each ladder step's share of the PNG's width for one module. */
  const stepFractions = (chars: number): number[] => {
    const size = sizes.get(chars)!;
    return QR_LADDER.map((step) => placement({ size }, plateModules(size), step, grid).scale / CANVAS);
  };
  const isLong = (chars: number): boolean => chars > AI.qr.printLongLinkChars;
  const cm = (name: string): number => Number(tokens[name]);

  it('computes each token from the code, and today they are the approved numbers', () => {
    expect(qrLinkOfLength(AI.qr.maxUrlChars)).toHaveLength(AI.qr.maxUrlChars);
    expect(new URL(qrLinkOfLength(AI.qr.maxUrlChars)).href).toBe(qrLinkOfLength(AI.qr.maxUrlChars));
    for (const chars of lengths) {
      const fractions = stepFractions(chars);
      // The palette step (the first) is the print worst case: no later step draws smaller modules.
      expect(Math.min(...fractions), `${chars}`).toBe(fractions[0]);
      // The modules sit on whole pixels of the grid (and of the 2048 px PNG, three times it).
      expect(Math.abs(fractions[0]! * grid - Math.round(fractions[0]! * grid)), `${chars}`).toBeLessThan(1e-9);
      expect(qrPngModuleFraction(chars), `${chars}`).toBe(fractions[0]);
      expect(qrSvgModuleFraction(chars), `${chars}`).toBe(1 / (sizes.get(chars)! + 2 * AI.qr.quietZoneModules + 2));
    }
    const widest = (long: boolean, fraction: (chars: number) => number): number =>
      Math.max(...lengths.filter((chars) => isLong(chars) === long).map((chars) => AI.qr.printModuleMm / fraction(chars) / 10));
    const up = (value: number, step: number): number => Math.round(Math.ceil(value / step - 1e-9) * step * 1000) / 1000;
    const png = (chars: number): number => stepFractions(chars)[0]!;
    const svg = (chars: number): number => 1 / (sizes.get(chars)! + 2 * AI.qr.quietZoneModules + 2);
    expect(cm('ai.qrPrintPngCm')).toBe(up(widest(false, png), 0.5));
    expect(cm('ai.qrPrintPngLongCm')).toBe(up(widest(true, png), 0.5));
    expect(cm('ai.qrPrintSvgCm')).toBe(up(widest(false, svg), 0.1));
    expect(cm('ai.qrPrintSvgLongCm')).toBe(up(widest(true, svg), 0.1));
    expect(Number(tokens['ai.qrMaxUrlModules'])).toBe(sizes.get(AI.qr.maxUrlChars));
    expect(Number(tokens['ai.qrPrintModuleMm'])).toBe(AI.qr.printModuleMm);
    expect(Number(tokens['ai.qrPrintLongLinkChars'])).toBe(AI.qr.printLongLinkChars);
    expect(qrPrintFloors()).toEqual({
      moduleMm: AI.qr.printModuleMm,
      longLinkChars: AI.qr.printLongLinkChars,
      pngCm: cm('ai.qrPrintPngCm'),
      pngLongCm: cm('ai.qrPrintPngLongCm'),
      svgCm: cm('ai.qrPrintSvgCm'),
      svgLongCm: cm('ai.qrPrintSvgLongCm'),
      maxUrlModules: sizes.get(AI.qr.maxUrlChars),
    });
    // The numbers the owner approved (computed at 0c13c40): a change of the code, the grid or AI.qr moves them, and
    // the page text with them; this pin says so in the test run.
    const printed = ['ai.qrPrintModuleMm', 'ai.qrPrintLongLinkChars', 'ai.qrPrintPngCm', 'ai.qrPrintPngLongCm', 'ai.qrPrintSvgCm', 'ai.qrPrintSvgLongCm', 'ai.qrMaxUrlModules'];
    expect(printed.map((name) => tokens[name])).toEqual(['0.5', '240', '7', '11.5', '4', '5.8', '105']);
  }, 60_000);

  it('keeps every module of every link length at least AI.qr.printModuleMm at the published widths, PNG and SVG', () => {
    for (const chars of lengths) {
      const pngMm = cm(isLong(chars) ? 'ai.qrPrintPngLongCm' : 'ai.qrPrintPngCm') * 10;
      const svgMm = cm(isLong(chars) ? 'ai.qrPrintSvgLongCm' : 'ai.qrPrintSvgCm') * 10;
      for (const fraction of stepFractions(chars)) expect(pngMm * fraction, `PNG, ${chars} characters`).toBeGreaterThanOrEqual(AI.qr.printModuleMm - 1e-9);
      expect(svgMm / (sizes.get(chars)! + 2 * AI.qr.quietZoneModules + 2), `SVG, ${chars} characters`).toBeGreaterThanOrEqual(AI.qr.printModuleMm - 1e-9);
    }
    // And the published width is no wider than needed: some link of each band needs it (rounding up aside).
    for (const [name, long, step] of [['ai.qrPrintPngCm', false, 0.5], ['ai.qrPrintPngLongCm', true, 0.5]] as const) {
      const needed = Math.max(...lengths.filter((chars) => isLong(chars) === long).map((chars) => AI.qr.printModuleMm / stepFractions(chars)[0]! / 10));
      expect(cm(name) - needed, name).toBeLessThan(step);
    }
  }, 60_000);

  it('prints the approved wording on the tool page and in the docs, with the numbers of today', () => {
    const t = (name: string): string => tokens[name]!;
    // The owner's print-size line, with the approved wording 3 of 2026-12-01 (evening: "the print-size wording on the tool
    // page and /docs/ai-images (wording fix, no per-code size display for now)"): the bands count the link as the code
    // holds it, the encoded_url, which the tool page shows after "the code opens".
    const tool = `Long links make denser codes with smaller squares. So that every square is at least ${t('ai.qrPrintModuleMm')} mm, print the PNG at least ${t('ai.qrPrintPngCm')} cm wide, or ${t('ai.qrPrintPngLongCm')} cm if the link the code holds is longer than ${t('ai.qrPrintLongLinkChars')} characters. That is the link shown after "the code opens" under your code; spaces and accented or non-Latin letters make it longer than you typed it. Print the SVG at least ${t('ai.qrPrintSvgCm')} cm wide, or ${t('ai.qrPrintSvgLongCm')} cm for a longer link. Then scan a printed copy with your phones.`;
    const docs = `A longer link makes a code with more, smaller squares: a ${t('ai.maxUrlChars')}-character link needs ${t('ai.qrMaxUrlModules')} across. To keep every square at least ${t('ai.qrPrintModuleMm')} mm in print, print the PNG at least ${t('ai.qrPrintPngCm')} cm wide for a link of up to ${t('ai.qrPrintLongLinkChars')} characters as the code holds it (the encoded_url of the answer; spaces and accented or non-Latin letters make it longer than the link you sent), and at least ${t('ai.qrPrintPngLongCm')} cm for a longer one. For the SVG, print the whole file at least ${t('ai.qrPrintSvgCm')} cm and ${t('ai.qrPrintSvgLongCm')} cm wide.`;
    // The owner's words, character for character, with the values of 0c13c40 (still today's).
    expect(tool).toBe('Long links make denser codes with smaller squares. So that every square is at least 0.5 mm, print the PNG at least 7 cm wide, or 11.5 cm if the link the code holds is longer than 240 characters. That is the link shown after "the code opens" under your code; spaces and accented or non-Latin letters make it longer than you typed it. Print the SVG at least 4 cm wide, or 5.8 cm for a longer link. Then scan a printed copy with your phones.');
    expect(docs).toBe('A longer link makes a code with more, smaller squares: a 512-character link needs 105 across. To keep every square at least 0.5 mm in print, print the PNG at least 7 cm wide for a link of up to 240 characters as the code holds it (the encoded_url of the answer; spaces and accented or non-Latin letters make it longer than the link you sent), and at least 11.5 cm for a longer one. For the SVG, print the whole file at least 4 cm and 5.8 cm wide.');
    for (const [name, site] of [['staging', staging], ['production', production], ['ai only', aiOnly]] as const) {
      const toolPage = page(site, 'tools/ai-qr-code-art.html');
      expect(toolPage, name).toContain(`<li>No check covers every phone camera, printer and screen. Scan the code with the phones you have before you print many copies.</li>\n<li>${tool}</li>`);
      const docsText = text(mainOf(page(site, 'docs/ai-images.html')));
      expect(docsText, name).toContain(`No check covers every phone camera, printer and screen, so scan it with your own phones before you print. ${docs}`);
      expect(docsText.split(docs), name).toHaveLength(2);
    }
    expect(read('site/pages/tools/ai-qr-code-art.html')).toContain('[[ai.qrPrintPngCm]] cm wide, or [[ai.qrPrintPngLongCm]] cm if the link the code holds is longer than [[ai.qrPrintLongLinkChars]] characters.');
    expect(read('site/content/docs/ai-images.md')).toContain('for a link of up to [[ai.qrPrintLongLinkChars]] characters as the code holds it (the `encoded_url` of the answer; spaces and accented or non-Latin letters make it longer than the link you sent), and at least');
    for (const [name, site] of [['staging', staging], ['production', production], ['ai only', aiOnly]] as const) {
      expect(page(site, 'docs/ai-images.html'), name).toContain('as the code holds it (the <code>encoded_url</code> of the answer;');
      expect(page(site, 'tools/ai-qr-code-art.html'), name).not.toContain('if your link is longer than');
    }
  });

  it('counts the link of the print bands as the code holds it, which the tool page shows and the API answers (approved wording 3 of 2026-12-01, evening)', () => {
    // The bands are measured on the normalised link (src/ai/url-safety.ts parseQrUrl: url.href), which is longer than the
    // typed one for spaces, accented letters in the path and non-Latin letters in the host.
    expect(read('src/ai/url-safety.ts')).toContain('const text = url.href;');
    expect(new URL('https://example.com/a b').href).toBe('https://example.com/a%20b');
    expect(new URL('https://example.com/caf\u00e9').href).toBe('https://example.com/caf%C3%A9');
    expect(new URL('https://\u043f\u0440\u0438\u043c\u0435\u0440.com/').href).toBe('https://xn--e1afmkfd.com/');
    // The API answers it as encoded_url, and the tool page prints it after "the code opens".
    expect(read('src/ai/service.ts').split('encoded_url: text,').length).toBeGreaterThan(1);
    const script = read('site/public/assets/js/ai-qr.js');
    expect(script).toContain("'Read back by our server: the code opens '");
    expect(script).toContain('verifiedLine($(\'ai-verified\'), code.encoded_url,');
  });
});
