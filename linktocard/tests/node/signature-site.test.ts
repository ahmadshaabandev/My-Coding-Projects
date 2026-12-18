// The email signature tool on the site (site feature "signature", 2026-12-16): one page, /tools/email-signature-generator,
// with its page script, the ten modules that script imports, its stylesheet, its two browser bundles, and since round 2
// the licences of its icons and its flags; one home page tile; in a build that also has "previews", one entry on the tool
// hub; the sitemap; the cache rule of its flags in _headers. All of it is published only with the feature, so a build
// without it has no trace of the tool. Staging's deploy script turns it on, and production's since the ship of 2026-12-18
// (the owner: "Everything looks ok, deploy it"; tests/node/helpers/production-switches.ts). Its icon route has the
// Worker switch SIGNATURE_ICONS_ENABLED, on for development and staging, and in production since that ship.
//
// This is the scaffold's test (step 0 of the build). It holds while the modules are stubs and when the tool is
// finished: it checks where the tool is published, that the page carries the limits of SIGNATURE (src/config.ts) and
// every element the page script looks up, and that each module exports the names the others import. What the tool
// does is tested in the lanes' own files (signature-core, -meter, -lint, -html, -images, -look, -shrink, -page).
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { formatCount } from '../../src/billing/plans';
import { FEATURE_FLAGS, SIGNATURE } from '../../src/config';
import { BROWSER_BUNDLES, buildBrowserBundles } from '../../scripts/build-browser-bundles.mts';
import { FEATURES, SIGNATURE_HTML_BUNDLE, SIGNATURE_PNG_BUNDLE, buildSite, listTokens, renderSite, type RenderedSite } from '../../scripts/build-site';
import { signatureSiteTokens } from '../../scripts/signature-site-tokens';
import { TOOL_ICONS } from '../../site/tool-icons';
import { TOOLS, TOOL_LABELS } from '../../site/tools.catalog';
import { BEFORE_SIGNATURE_BUILD_ENV, PRODUCTION_BUILD_ENV, PRODUCTION_SWITCHES, SIGNATURE_FILES, SIGNATURE_FLAG_FILES, SIGNATURE_PAGES, SIGNATURE_SITE_FEATURES, STAGING_ONLY_PAGES, STAGING_ONLY_SITE_FEATURES, STAGING_ONLY_TOOLS } from './helpers/production-switches';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8');
const NOW = new Date('2026-12-16T12:00:00Z');
const PAGE = 'tools/email-signature-generator.html';
const PATH = '/tools/email-signature-generator';
const TOOL_ID = 'email-signature';

/** The site settings a deploy script in package.json passes to the build. */
function deployEnv(script: 'deploy:staging' | 'deploy:production'): Record<string, string> {
  const command = (JSON.parse(read('package.json')) as { scripts: Record<string, string> }).scripts[script] ?? '';
  const features = /\bSITE_FEATURES=([a-z,]+)/.exec(command)?.[1];
  if (features === undefined) throw new Error(`package.json "${script}" no longer sets SITE_FEATURES`);
  const settings = Object.fromEntries([...command.matchAll(/\b(SITE_PDF|SITE_AI_INDEX|SITE_WEB_RISK|SITE_AI_FREE_PREVIEWS)=(on|off)\b/g)].map((match) => [match[1]!, match[2]!]));
  return { SITE_FEATURES: features, ...settings };
}

const walk = (dir: string, prefix = ''): string[] =>
  readdirSync(dir).flatMap((name) => (statSync(join(dir, name)).isDirectory() ? walk(join(dir, name), `${prefix}${name}/`) : [`${prefix}${name}`]));

interface Built {
  site: RenderedSite;
  files: string[];
  file(path: string): string;
}
const temp = mkdtempSync(join(tmpdir(), 'ltc-signature-'));
afterAll(() => rmSync(temp, { recursive: true, force: true }));
function built(name: string, env: Record<string, string>): Built {
  const outDir = join(temp, name);
  const site = buildSite({ env, now: NOW, outDir });
  return { site, files: walk(outDir).sort(), file: (path) => readFileSync(join(outDir, path), 'utf8') };
}

let on: Built;
let off: Built;
let hub: RenderedSite;
let previewsOnly: RenderedSite;
let staging: RenderedSite;
let production: RenderedSite;
let beforeShip: RenderedSite;
beforeAll(async () => {
  // The two bundles are build outputs (not committed): `npm test` builds them first. A checkout that has not built them
  // yet gets them here, so that this file runs alone too.
  if (![SIGNATURE_HTML_BUNDLE, SIGNATURE_PNG_BUNDLE].every((bundle) => existsSync(join(ROOT, 'site/public', bundle)))) await buildBrowserBundles();
  on = built('on', { SITE_FEATURES: 'signature' });
  off = built('off', {});
  hub = renderSite({ env: { SITE_FEATURES: 'previews,signature' }, now: NOW });
  previewsOnly = renderSite({ env: { SITE_FEATURES: 'previews' }, now: NOW });
  staging = renderSite({ env: deployEnv('deploy:staging'), now: NOW });
  production = renderSite({ env: deployEnv('deploy:production'), now: NOW });
  // Production's build before the ship of 2026-12-18, which added the tool.
  beforeShip = renderSite({ env: BEFORE_SIGNATURE_BUILD_ENV, now: NOW });
});

const page = (site: RenderedSite, outPath: string): string | undefined => site.pages.find((entry) => entry.outPath === outPath)?.html;
const need = (site: RenderedSite, outPath: string): string => {
  const html = page(site, outPath);
  if (html === undefined) throw new Error(`${outPath} is not built`);
  return html;
};

describe('internal links of a build with the tool and without previews', () => {
  it('every internal link of SITE_FEATURES=signature leads to a built page or file (the hub /tools exists only with previews)', () => {
    const exists = (path: string): boolean => path === '/' || on.files.includes(path.slice(1)) || on.files.includes(`${path.slice(1)}.html`) || on.files.includes(`${path.slice(1)}/index.html`);
    const broken: string[] = [];
    for (const built of on.site.pages) {
      for (const match of built.html.matchAll(/\s(?:href|src)="(\/[^"#?]*)[^"]*"/g)) {
        const path = match[1] ?? '';
        if (/^\/(v1|api|auth|playground|webhooks|i)\//.test(path)) continue;
        if (!exists(path)) broken.push(`${built.outPath} -> ${path}`);
      }
    }
    expect(broken).toEqual([]);
    expect(need(on.site, PAGE)).not.toContain('href="/tools"');
    expect(need(hub, PAGE)).toContain('<a class="btn btn-primary" href="/tools">See all tools</a>');
  });
});
const unescape = (text: string): string => text.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
/** The home page's grid without its "Featured" column, which repeats one tile. */
const grid = (home: string): string => home.replace(/<section class="tool-col" data-col="featured"[\s\S]*?<\/section>/, '');
/** The tile of the tool in a home page, with the id of the column it stands in; undefined when the page has none. */
function tile(home: string): { html: string; column: string } | undefined {
  const columns = grid(home).split(/(?=<section class="tool-col" )/);
  for (const column of columns) {
    const found = new RegExp(`<a class="tool-tile"[^>]* data-tool="${TOOL_ID}"[\\s\\S]*?</a>`).exec(column)?.[0];
    if (found) return { html: found, column: /^<section class="tool-col" data-col="([^"]+)"/.exec(column)?.[1] ?? '' };
  }
  return undefined;
}

/** Every key of SIGNATURE the build spec names (section 7.4), by group. */
const KEYS = {
  form: ['maxNameChars', 'maxLineChars', 'maxLabelChars', 'maxPhoneChars', 'maxEmailChars', 'maxUrlChars', 'maxAddressChars', 'maxAddressLines', 'maxCustomLabelChars', 'maxCtaChars', 'maxDisclaimerChars', 'maxAltChars', 'maxSocialLinks', 'telMinDigits', 'telMaxDigits'],
  picture: ['imageMinWidthPx', 'imageMaxWidthPx', 'imageDefaultWidthPx', 'maxImageFileBytes', 'maxImagePixels', 'maxOutputPixels', 'maxOutputSidePx', 'jpegQuality', 'pngColours', 'pngFewColours', 'flatColourLimit'],
  mailApps: ['mailAppPictureApps', 'inlinePictureApps', 'keepsLinkedPictures', 'verifiedGuides'],
  existing: ['maxInputBytes', 'maxDepth', 'maxElements', 'maxAttrTextChars'],
  services: ['gmailSignatureChars', 'exchangeDisclaimerChars'],
  guide: ['htmlGoodChars', 'htmlHeavyChars', 'imageGoodBytes', 'imageHeavyBytes', 'imagesGoodBytes', 'imagesHeavyBytes', 'perEmailGoodBytes', 'perEmailHeavyBytes', 'maxWidthPx', 'contrastLightMin', 'contrastDarkMin'],
  estimates: ['mimeHeaderBytes', 'defaultDaysPerYear', 'maxEmailsPerDay', 'maxDaysPerYear', 'maxMailboxGb'],
  look: ['lookTolerancePx', 'lookFrameWidthPx', 'lookTimeoutMs', 'maxPreviewHeightPx'],
} as const;
/** The mail apps the form offers (MAIL_APPS of signature-core.js, section 7.2). */
const MAIL_APPS = ['any', 'gmail', 'outlook-classic', 'outlook-new', 'outlook-mac', 'apple-mail', 'iphone', 'thunderbird'];

/** The tokens of scripts/signature-site-tokens.ts (section 7.4): unformatted ones for attributes, and the ones for sentences. */
const RAW_TOKENS = ['maxNameChars', 'maxLineChars', 'maxLabelChars', 'maxPhoneChars', 'maxEmailChars', 'maxUrlChars', 'maxAddressChars', 'maxCustomLabelChars', 'maxCtaChars', 'maxDisclaimerChars', 'maxAltChars', 'imageMinWidthPx', 'imageMaxWidthPx', 'imageDefaultWidthPx', 'maxEmailsPerDay', 'maxDaysPerYear', 'maxMailboxGb', 'defaultDaysPerYear', 'logoMinPx', 'logoMaxPx', 'logoDefaultPx'] as const;
const KB = 1024;
const MB = 1024 * 1024;
const SENTENCE_TOKENS: Record<string, number> = {
  maxInputMb: SIGNATURE.maxInputBytes / MB,
  maxImageMb: SIGNATURE.maxImageFileBytes / MB,
  maxImageMegapixels: SIGNATURE.maxImagePixels / 1_000_000,
  gmailChars: SIGNATURE.gmailSignatureChars,
  exchangeChars: SIGNATURE.exchangeDisclaimerChars,
  maxDisclaimerChars: SIGNATURE.maxDisclaimerChars,
  maxSocialLinks: SIGNATURE.maxSocialLinks,
  imageMinWidth: SIGNATURE.imageMinWidthPx,
  imageMaxWidth: SIGNATURE.imageMaxWidthPx,
  htmlGoodChars: SIGNATURE.htmlGoodChars,
  htmlHeavyChars: SIGNATURE.htmlHeavyChars,
  imageGoodKb: SIGNATURE.imageGoodBytes / KB,
  imageHeavyKb: SIGNATURE.imageHeavyBytes / KB,
  imagesGoodKb: SIGNATURE.imagesGoodBytes / KB,
  imagesHeavyKb: SIGNATURE.imagesHeavyBytes / KB,
  perEmailGoodKb: SIGNATURE.perEmailGoodBytes / KB,
  perEmailHeavyKb: SIGNATURE.perEmailHeavyBytes / KB,
  maxWidthPx: SIGNATURE.maxWidthPx,
  daysPerYear: SIGNATURE.defaultDaysPerYear,
  pngColours: SIGNATURE.pngColours,
  pngFewColours: SIGNATURE.pngFewColours,
};

/** The element ids the page script looks up (section 7.5). */
const IDS = {
  shared: ['sig-app', 'sig-tab-build', 'sig-tab-shrink', 'sig-panel-build', 'sig-panel-shrink', 'sig-status', 'sig-copy-anchor'],
  build: [
    'sig-form', 'sig-example', 'sig-clear', 'sig-image-input', 'sig-image-drop', 'sig-image-result', 'sig-image-download', 'sig-image-remove', 'sig-delivery',
    'sig-delivery-note', 'sig-social-total', 'sig-preview', 'sig-preview-empty', 'sig-preview-note', 'sig-meter', 'sig-meter-bar', 'sig-meter-headline',
    'sig-meter-facts', 'sig-meter-year', 'sig-meter-budget', 'sig-meter-limits', 'sig-steps', 'sig-steps-download', 'sig-copy-rendered', 'sig-copy-html',
    'sig-copy-text', 'sig-download-htm', 'sig-action-note', 'sig-error', 'sig-guide', 'sig-guide-title', 'sig-source-code', 'sig-plain-code',
    // round 2 (spec-round2.md 3.6)
    'sig-marks-lines', 'sig-flags-pickers', 'sig-flag-note-phone', 'sig-flag-note-mobile', 'sig-flag-note-whatsapp', 'sig-flag-note-fax',
    'sig-flag-place-country', 'sig-logo-options', 'sig-icon-hex-row', 'sig-icon-colour-note', 'sig-icon-kept-note', 'sig-font-note',
    'sig-name-font-note', 'sig-h-social_whatsapp',
    // round 3 (spec-round3.md 3.6)
    // (round 5, spec-round5.md 1.1: sig-logo-min and sig-logo-min-note are gone with the network minimums)
    'sig-logo-px', 'sig-logo-dark', 'sig-logo-dark-note', 'sig-logo-white-note', 'sig-logo-tile-note',
    'sig-preview-fit-note',
  ],
  shrink: [
    'sig-shrink-form', 'sig-shrink-input', 'sig-shrink-file', 'sig-shrink-drop', 'sig-shrink-error', 'sig-shrink-notice', 'sig-shrink-report',
    'sig-shrink-weights', 'sig-shrink-cleanup', 'sig-shrink-findings', 'sig-shrink-images', 'sig-shrink-options', 'sig-shrink-steps', 'sig-shrink-before',
    'sig-shrink-after', 'sig-shrink-result', 'sig-shrink-meter', 'sig-shrink-copy-rendered', 'sig-shrink-copy-html', 'sig-shrink-copy-text',
    'sig-shrink-download-htm', 'sig-shrink-note',
    // round 3 (spec-round3.md 3.6)
    'sig-shrink-before-fit-note', 'sig-shrink-after-fit-note',
  ],
} as const;

/** What each module exports for the others (sections 7.2, 7.3 and 7.5). */
const PAGE_SCRIPT_EXPORTS: Record<string, readonly string[]> = {
  'signature.js': ['start'],
  'signature-core.js': [
    'TEMPLATES', 'MAIL_APPS', 'FONTS', 'SIZES', 'ACCENTS', 'SOCIAL_NETWORKS', 'BOXES_PER_ROW', 'PICTURE_MARKER', 'DEFAULT_OPTIONS', 'EXAMPLE_FIELDS',
    'cleanText', 'escapeText', 'escapeAttr', 'withScheme', 'safeUrl', 'emailAddress', 'telHref', 'websiteLabel', 'socialHostOk', 'deliveryChoices',
    'pictureKind', 'normalizeFields', 'buildSignature', 'buildPreview', 'buildPlainText', 'htmDocument', 'contrastRatio', 'colourChecks',
    // round 2 (spec-round2.md 3.4)
    'ICONS_PER_ROW', 'ICON_GREY', 'DEFAULT_ICON_BASE', 'CONTACT_LINES', 'CONTACT_GLYPHS', 'CONTACT_WORDS', 'CONTACT_LABELS', 'CONTACT_MARKS',
    'ICON_COLOURS', 'ICON_SIZES', 'iconSrc', 'flagSrc', 'iconBase', 'ourPicture', 'whatsappHref', 'telegramHref', 'detectCountry',
    'flagCountries', 'resolveIconColour', 'officialColourNetworks', 'iconColourCheck', 'signaturePictures',
    // round 3 (spec-round3.md 3.5)
    // (round 5, spec-round5.md 1.1: LOGO_MIN_CHOICES and belowMinimum are gone with the network minimums)
    'socialNetworks', 'LOGO_DARK_CHOICES', 'telegramName', 'resolveLogo', 'whiteVersion', 'darkLogos',
  ],
  'signature-meter.js': ['utf8Bytes', 'qpBytes', 'base64WireBytes', 'dataUriBytes', 'meterKind', 'measure', 'perYear', 'shareOfMailbox', 'band', 'budget', 'formatBytes', 'formatCount', 'formatPercent'],
  'signature-lint.js': ['RULES', 'lint'],
  'signature-images.js': ['PNG_ENGINE_URL', 'sniffImage', 'planImage', 'analysePixels', 'chooseCandidates', 'mayKeepOriginal', 'stripJpegMetadata', 'stripPngMetadata', 'dataUriToBytes', 'bytesToDataUri', 'optimiseImage'],
  'signature-look.js': ['previewDocument', 'compare', 'snapshot', 'mountPreview', 'frameContentSize', 'renderSnapshot', 'PREVIEW_MARGIN_PX', 'signatureWidth', 'fitScale', 'innerWidth'],
  'signature-shrink.js': ['HTML_ENGINE_URL', 'loadEngine', 'analyse', 'shrink'],
  'signature-clipboard.js': ['copyRich', 'copyPlain', 'download'],
  'signature-guides.js': ['GUIDES', 'guideFor'],
  'signature-messages.js': ['MESSAGES', 'CODE_IDS', 'message', 'part', 'pluralForm', 'counted', 'bytesPart'],
  'signature-icon-data.js': ['ICON_DATA'],
};
const BUNDLE_EXPORTS: Record<string, readonly string[]> = {
  'site/src-browser/signature-html.ts': [
    'REDUCE_ORDER', 'decodeHtmlBytes', 'looksLikeHtmlSource', 'shape', 'sanitize', 'serialize', 'inspect', 'weigh', 'readableText', 'reduce', 'replaceImage',
    'textOf', 'linksOf', 'imageRefs', 'sameContent',
  ],
  'site/src-browser/signature-png.ts': ['encodePng'],
};
// Sources are loaded through computed paths, as in charts-site.test.ts: plain browser modules without types.
const load = async (path: string): Promise<Record<string, unknown>> => (await import(join(ROOT, path))) as Record<string, unknown>;

describe('the email signature tool: the site feature', () => {
  it('the switch: the last feature, in staging\'s deploy script and, since the ship of 2026-12-18, in production\'s; the icon route\'s Worker switch is on in development, staging and production', () => {
    expect(FEATURES[FEATURES.length - 1]).toBe('signature');
    expect(deployEnv('deploy:staging').SITE_FEATURES).toBe(FEATURES.join(','));
    // The ship of 2026-12-18 ("Everything looks ok, deploy it", the owner) adds it last to production's list.
    expect(deployEnv('deploy:production').SITE_FEATURES?.split(',').at(-1)).toBe('signature');
    expect(PRODUCTION_BUILD_ENV.SITE_FEATURES.split(',').at(-1)).toBe('signature');
    expect(BEFORE_SIGNATURE_BUILD_ENV.SITE_FEATURES.split(',')).not.toContain('signature');
    expect(BEFORE_SIGNATURE_BUILD_ENV.SITE_FEATURES).toBe(PRODUCTION_BUILD_ENV.SITE_FEATURES.replace(/,signature$/, ''));
    expect(SIGNATURE_SITE_FEATURES).toEqual(['signature']);
    expect(SIGNATURE_PAGES).toEqual([PAGE]);
    expect(STAGING_ONLY_SITE_FEATURES).toEqual([]);
    expect(STAGING_ONLY_TOOLS).toEqual([]);
    expect(STAGING_ONLY_PAGES).toEqual([]);
    // It runs in the browser; since round 2 (spec-round2.md 1.1) the Worker serves its icons, /i/s3/..., behind one
    // switch: "true" in development and staging, and in production since the ship of 2026-12-18, with the page, which
    // always offers icons, logos and flags (one line each; GO-LIVE.md section 22).
    expect(FEATURE_FLAGS.signatureicons).toBe('SIGNATURE_ICONS_ENABLED');
    expect(PRODUCTION_SWITCHES.SIGNATURE_ICONS_ENABLED).toBe('true');
    const toml = read('wrangler.toml');
    const stagingAt = toml.search(/^\[env\.staging\]/m);
    const productionAt = toml.search(/^\[env\.production\]/m);
    const valuesIn = (section: string): string[] => [...section.matchAll(/^SIGNATURE_ICONS_ENABLED = "([^"]*)"$/gm)].map((match) => match[1]!);
    expect(valuesIn(toml.slice(0, stagingAt)), 'development').toEqual(['true']);
    expect(valuesIn(toml.slice(stagingAt, productionAt)), 'staging').toEqual(['true']);
    expect(valuesIn(toml.slice(productionAt)), 'production').toEqual(['true']);
    // No other switch for it: the page itself needs none.
    expect(toml).not.toMatch(/signature[-_ ]?(generator|tool)|SIGNATURE_ENABLED/i);
    expect(read('src/config.ts')).not.toMatch(/SIGNATURE_ENABLED/);
    // The feature depends on no other one: it builds alone.
    expect(on.site.features.signature).toBe(true);
    expect(FEATURES.filter((feature) => on.site.features[feature])).toEqual(['signature']);
  });

  it('with the feature: the page, its fifteen files, its flags, the tile, the sitemap and the flags\' cache rule', () => {
    expect(on.files).toContain(PAGE);
    expect(SIGNATURE_FILES).toHaveLength(15);
    for (const file of SIGNATURE_FILES) expect(on.files, file).toContain(file);
    // 252 flags in two widths (spec-round2.md 1.8), published as they are in site/public.
    expect(SIGNATURE_FLAG_FILES).toHaveLength(504);
    for (const file of SIGNATURE_FLAG_FILES) expect(on.files, file).toContain(file);
    expect(readFileSync(join(temp, 'on', 'assets/signature-flags/v1/lb-16.png')).equals(readFileSync(join(ROOT, 'site/public/assets/signature-flags/v1/lb-16.png')))).toBe(true);
    // Exactly these: the feature adds the page, the fifteen files and the flags to the plain build, and nothing else.
    expect(on.files.filter((file) => !off.files.includes(file)).sort()).toEqual([...SIGNATURE_FILES, ...SIGNATURE_FLAG_FILES, PAGE].sort());
    // _headers keeps the flags for a year (a v1 file never changes); the feature's markers are not published.
    expect(on.file('_headers')).toMatch(/^\/assets\/signature-flags\/\*\n {2}Cache-Control: public, max-age=31536000, immutable$/m);
    expect(on.file('_headers')).not.toContain('feature:');
    expect(off.files.filter((file) => !on.files.includes(file))).toEqual([]);
    expect([...SIGNATURE_FILES]).toEqual(expect.arrayContaining([SIGNATURE_HTML_BUNDLE, SIGNATURE_PNG_BUNDLE]));
    // The two bundles are the ones scripts/build-browser-bundles.mts writes, published as built.
    for (const bundle of [SIGNATURE_HTML_BUNDLE, SIGNATURE_PNG_BUNDLE]) {
      expect(BROWSER_BUNDLES.map((entry) => entry.out), bundle).toContain(`site/public/${bundle}`);
      expect(on.file(bundle), bundle).toBe(read(`site/public/${bundle}`));
      expect(on.file(bundle), bundle).toMatch(/^\/\*! assets\/js\/vendor\/signature-(html|png)\.js: Link To Card's email signature tool: /);
    }
    // The page loads its own script and stylesheet.
    const html = on.file(PAGE);
    expect(html).toMatch(/<script type="module" src="\/assets\/js\/signature\.js\?v=[0-9a-f]+"><\/script>/);
    expect(html).toMatch(/<link rel="stylesheet" href="\/assets\/css\/signature\.css\?v=[0-9a-f]+">/);
    expect(html).toContain(`<link rel="canonical" href="${on.site.config.url}${PATH}">`);
    expect(on.site.sitemap).toContain(`<loc>${on.site.config.url}${PATH}</loc>`);
    expect(on.site.pages.find((entry) => entry.outPath === PAGE)?.indexed).toBe(true);
  });

  it('the tile: "Email signature maker", free, last in the "PDF & documents" column, with the envelope pictogram', () => {
    const tool = TOOLS.find((entry) => entry.id === TOOL_ID);
    expect(tool).toMatchObject({ id: TOOL_ID, name: 'Email signature maker', short: 'Email signature', description: 'Build, measure and shrink', href: PATH, category: 'pdf', label: 'free', features: ['signature'], icon: 'envelope' });
    // Last among the entries of its column.
    const column = TOOLS.filter((entry) => entry.category === 'pdf');
    expect(column[column.length - 1]?.id).toBe(TOOL_ID);
    const found = tile(need(on.site, 'index.html'));
    expect(found?.column).toBe('pdf');
    expect(found?.html).toContain(`href="${PATH}"`);
    expect(found?.html).toContain('data-chip="pdf"');
    expect(found?.html).toContain(' data-free ');
    expect(found?.html).toContain(`<span class="tool-label" data-label="free"><span class="tl-full"><span class="tl-f">${TOOL_LABELS.free.text}</span>`);
    expect(found?.html).toContain(`aria-hidden="true" focusable="false">${TOOL_ICONS.envelope}</svg>`);
    expect(found?.html).toContain('<span class="tn-full">Email signature maker</span>');
    expect(found?.html).toContain('<span class="tool-desc">Build, measure and shrink</span>');
    // One tile for the page (the "Featured" column aside).
    expect(grid(need(on.site, 'index.html')).match(new RegExp(`href="${PATH}"`, 'g'))).toHaveLength(1);
  });

  it('with "previews" too: its block on the tool hub, the last one; the hub of a build without the feature has none', () => {
    const html = need(hub, 'tools.html');
    const block = /<div class="tool-block">\s*<div class="tool-block-head">\s*<h2>Email signatures, in your browser<\/h2>[\s\S]*?<\/dl>\s*<\/div>/.exec(html)?.[0] ?? '';
    expect(block).toContain('<p class="muted">It runs on your device: what you type or paste is not uploaded.</p>');
    expect(block).toContain(`<dt><a href="${PATH}">Email signature generator</a></dt>`);
    expect(block).toContain('<dd>Build an HTML email signature, see how big it is, and make an existing one smaller.</dd>');
    expect(html.match(new RegExp(`href="${PATH}"`, 'g'))).toHaveLength(1);
    // The block is the last one of the hub's list, and its sentences hold no digit.
    expect(block).not.toBe('');
    expect(html.lastIndexOf('<div class="tool-block">')).toBe(html.indexOf(block));
    expect(block.replace(/<[^>]+>/g, ' ')).not.toMatch(/\d/);
    // No feature marker reaches the page.
    expect(html).not.toContain('feature:signature');
    expect(need(previewsOnly, 'tools.html')).not.toMatch(/signature/i);
    // Without "previews" there is no hub, and the tool is published all the same.
    expect(page(on.site, 'tools.html')).toBeUndefined();
  });

  it('without the feature: no trace of the tool, no file, no tile, no text on any page', () => {
    expect(off.site.features.signature).toBe(false);
    expect(off.files).not.toContain(PAGE);
    for (const file of SIGNATURE_FILES) expect(off.files, file).not.toContain(file);
    // No file of the build is named after it (the docs speak of HMAC signatures; no file is named so): no flag, no
    // licence file, no icon data; and _headers has no rule of it.
    expect(off.files.filter((file) => /signature/i.test(file))).toEqual([]);
    expect(off.files.filter((file) => file.startsWith('assets/signature-flags/'))).toEqual([]);
    expect(off.file('_headers')).not.toMatch(/signature/i);
    expect(tile(need(off.site, 'index.html'))).toBeUndefined();
    expect(off.site.sitemap).not.toContain('signature');
    for (const site of [off.site, previewsOnly, beforeShip]) {
      for (const entry of site.pages) {
        expect(entry.html, entry.outPath).not.toMatch(/signature generator|signature maker|email signature/i);
        expect(entry.html, entry.outPath).not.toContain(PATH);
        expect(entry.html, entry.outPath).not.toContain(`data-tool="${TOOL_ID}"`);
        expect(entry.html, entry.outPath).not.toMatch(/assets\/(?:js|css)\/(?:vendor\/)?signature/);
      }
    }
    // The shared stylesheet and the shared scripts name nothing of it.
    expect(off.file('assets/css/site.css')).not.toMatch(/sig-|signature/i);
    for (const file of off.files.filter((name) => /^assets\/js\/[^/]+\.js$/.test(name))) expect(off.file(file), file).not.toMatch(/email-signature|signature-(?:core|meter|lint|images|look|shrink|clipboard|guides|messages)/);
  });

  it('staging has it, and production since the ship of 2026-12-18; production before that ship did not', () => {
    for (const site of [staging, production]) {
      expect(site.features.signature).toBe(true);
      expect(page(site, PAGE)).toBeDefined();
      expect(tile(need(site, 'index.html'))?.column).toBe('pdf');
      expect(site.sitemap).toContain(`<loc>${site.config.url}${PATH}</loc>`);
      expect(need(site, 'tools.html')).toContain(`<dt><a href="${PATH}">Email signature generator</a></dt>`);
      // The featured tool since 2026-12-18 (the owner: "Make the signature the featured tool"): the "Featured" column
      // holds its tile, the same tile as in its own column, and nothing else.
      const featured = /<section class="tool-col" data-col="featured"[\s\S]*?<\/section>/.exec(need(site, 'index.html'))?.[0] ?? '';
      expect([...featured.matchAll(/<a class="tool-tile"[^>]* data-tool="([a-z0-9-]+)"/g)].map((match) => match[1])).toEqual([TOOL_ID]);
      expect(featured).toContain(tile(need(site, 'index.html'))!.html);
    }
    expect(beforeShip.features.signature).toBe(false);
    expect(page(beforeShip, PAGE)).toBeUndefined();
    expect(tile(need(beforeShip, 'index.html'))).toBeUndefined();
    expect(beforeShip.sitemap).not.toContain(PATH);
    expect(need(beforeShip, 'tools.html')).not.toContain(PATH);
    // The two deploy scripts now publish the same features; the ship added this one and nothing else.
    const features = (site: RenderedSite): string[] => FEATURES.filter((feature) => site.features[feature]);
    expect(features(staging)).toEqual(features(production));
    expect(features(production).filter((feature) => !features(beforeShip).includes(feature))).toEqual(['signature']);
    expect(features(beforeShip).filter((feature) => !features(production).includes(feature))).toEqual([]);
  });

  it('GO-LIVE.md section 22: the decisions whose follow-up waited for the owner\'s tests before production (8, 9 and 12) say the release of 2026-12-18 goes without them', () => {
    const golive = read('GO-LIVE.md');
    const start = golive.indexOf('\n## 22. Email signature tool');
    expect(start).toBeGreaterThan(-1);
    const end = golive.indexOf('\n## ', start + 1);
    const section = golive.slice(start, end === -1 ? undefined : end);
    for (const decision of ['8', '9', '12']) {
      const rows = section.split('\n').filter((line) => line.startsWith(`| ${decision} | `));
      expect(rows, decision).toHaveLength(1);
      expect(rows[0], decision).toContain('Not done before the production release of 2026-12-18');
    }
  });

  it('GO-LIVE.md section 22, step 5: the featured tool\'s note of the plain build (check:golive, npm test, build:dry) is named as expected, with what the production build does', () => {
    const golive = read('GO-LIVE.md');
    const start = golive.indexOf('\n## 22. Email signature tool');
    const end = golive.indexOf('\n## ', start + 1);
    const section = golive.slice(start, end === -1 ? undefined : end);
    // Steps 5 and 6 start with "**Done on 2026-12-18**" since the production deploy of that day.
    const step5Start = section.indexOf('\n5. **Done on 2026-12-18**');
    const step6Start = section.indexOf('\n6. **Done on 2026-12-18**');
    expect(step5Start).toBeGreaterThan(-1);
    expect(step6Start).toBeGreaterThan(step5Start);
    const step5 = section.slice(step5Start, step6Start);
    const flat = step5.replace(/\s+/g, ' ');
    expect(flat).toContain('`npm run typecheck`, `npm test`, `npm run check:golive`, `npm run build:dry`; staging first');
    // The note scripts/tools-site.ts prints for the plain build (pinned verbatim in home-tools.test.ts).
    expect(flat).toContain('Note: site/site.config.json: "featuredTool" is "email-signature", a tool this build does not list.');
    for (const command of ['`npm run check:golive`', '`npm test`', '`npm run build:dry`', '`npm run deploy:production`']) expect(flat, command).toContain(command);
    expect(flat).toContain('This note is expected');
    expect(flat).toContain('features `email-signature`');
    expect(flat).toContain('would stop if it did not list it');
  });

  it('the production record of 2026-12-18: GO-LIVE.md section 22, the README status and wording.md say the tool is live in production, with its versions, and none still says it is going to production', () => {
    const flat = (text: string): string => text.replace(/\s+/g, ' ');
    const PRODUCTION = 'c6ad2286-6bd4-45fd-99ce-5bb5d278c6cc';
    const STAGING = 'ec1b8747-edeb-4e34-afb2-47b789946203';
    const BEFORE = 'af044845-434d-428d-bdf9-8329beab335d';
    // GO-LIVE.md section 22: the heading, the state line, steps 5 and 6 done, the record, and the way back.
    const golive = read('GO-LIVE.md');
    const start = golive.indexOf('\n## 22. Email signature tool (in production since 2026-12-18)\n');
    expect(start).toBeGreaterThan(-1);
    const end = golive.indexOf('\n## ', start + 1);
    const section = flat(golive.slice(start, end === -1 ? undefined : end));
    const state = section.slice(section.indexOf('**State:'), section.indexOf('** Before that: going to production.'));
    expect(state).toMatch(/^\*\*State: live in production since 2026-12-18: Worker version `c6ad2286-6bd4-45fd-99ce-5bb5d278c6cc`, created at 16:17:40 UTC, deployed with `npm run deploy:production` from a clean git worktree at commit `22d05f6`/);
    for (const words of [
      `staging ran first (version \`${STAGING}\`, deployed at 16:13:51 UTC from the same commit)`,
      'the container reported no changes and the cron stayed `17 * * * *`',
      'Steps 1 to 3, 5 and 6 done, step 4 left unchanged',
      `The version before it, the one a \`wrangler rollback\` reaches, is \`${BEFORE}\` (2026-12-12 12:08:57 UTC)`,
      'from now on the icons and flags must stay online',
    ]) expect(state, words).toContain(words);
    expect(section).not.toContain('**State: going to production');
    expect(section).not.toContain('None of this is live');
    expect(section).toContain('the owner\'s test of Google Drive and Dropbox share links (check 18)');
    const record = section.slice(section.indexOf('**Done on 2026-12-18** (the owner\'s go-ahead'), section.indexOf('**The way back.**'));
    for (const words of [
      `Staging first: version \`${STAGING}\`, deployed at 16:13:51 UTC from \`22d05f6\``,
      'The development branch `claude/link-to-card-mvp-a5yy3s` was fast-forwarded `54a87c3..22d05f6` and pushed (no force, no rebase)',
      `Worker version \`${PRODUCTION}\`, created at 16:17:40 UTC; the container reported no changes; the cron stayed \`17 * * * *\``,
      `\`${BEFORE}\` (2026-12-12 12:08:57 UTC`,
      '19 files in all, are byte-identical to the worktree\'s `site/dist`; the sitemap lists the tool',
      'An unknown flag (`/assets/signature-flags/v1/zz-20.png`) answers 404 with the flags\' immutable cache rule (harmless in practice: the tool writes only addresses of flags that exist',
      'the only request to another origin is the site-wide cookieless Cloudflare Web Analytics beacon (owner decision of 2026-11-27, README.md)',
      '`npm run check:deploy -- https://linktocard.com --checkout open --office on`: OK',
      'the owner\'s tests in Gmail, Outlook, Apple Mail and on an iPhone, so none of the manual checks below has passed',
      'W-X1 and W-X2 left out of the Terms and the Privacy Policy, NOT APPROVED',
      'the four `SIGNATURE` lists unchanged',
      'LinkedIn\'s clear space not confirmed',
      'From now on the icons and flags must stay online',
    ]) expect(record, words).toContain(words);
    expect(section).toContain('**Since the production release of 2026-12-18 the icons and flags must stay online**');
    // The README's status names the tool live, with both versions and the commit, and no longer as going to production.
    const readme = read('README.md');
    const statusStart = readme.indexOf('## Status, stated plainly');
    const status = flat(readme.slice(statusStart, readme.indexOf('\n## ', statusStart + 1)));
    const bullets = status.split(' - **').filter((bullet) => bullet.includes('the free email signature tool**'));
    expect(bullets).toHaveLength(1);
    expect(bullets[0]).toMatch(/^Live in production since 2026-12-18: the free email signature tool\*\* \(Worker version `c6ad2286-6bd4-45fd-99ce-5bb5d278c6cc`, created 2026-12-18 at 16:17:40 UTC by `npm run deploy:production` from a clean git worktree at commit `22d05f6`, on staging first as `ec1b8747-edeb-4e34-afb2-47b789946203`;/);
    expect(bullets[0]).toContain('W-X1 and W-X2 are NOT APPROVED and not on the site');
    expect(status).not.toContain('Going to production (the owner\'s OK of 2026-12-18)');
    expect(status).not.toContain('not yet deployed');
    expect(flat(readme)).toContain(`- **2026-12-18: The email signature tool live in production** (Worker \`linktocard-production\`, version \`${PRODUCTION}\`, from a clean git worktree at \`22d05f6\`;`);
  });

  const WORDING = join(ROOT, '..', 'reports', 'email-signature-tool', 'wording.md');
  it.runIf(existsSync(WORDING))('the production record of 2026-12-18 in wording.md: live since then, W-X1 and W-X2 still NOT APPROVED and not on the site', () => {
    const top = readFileSync(WORDING, 'utf8').split('\n---\n')[0]!.replace(/\s+/g, ' ');
    expect(top).toContain(
      'Written 2026-12-16. **Live in production since 2026-12-18 (Worker version `c6ad2286`, from commit `22d05f6`; staging `ec1b8747` first; `linktocard/GO-LIVE.md` section 22, "Done on 2026-12-18"): the approved sentences and the sentences added at release are on the production site. W-X1 and W-X2 are still NOT APPROVED and not on the site.**',
    );
    // Like GO-LIVE.md section 22 and the README status, the top no longer says the tool is going to production.
    for (const stale of ['going to production', 'Going to production', 'not yet deployed', 'None of this is live']) expect(top, stale).not.toContain(stale);
  });

  it('the page\'s title and description are its own: no other page of staging has them', () => {
    const head = (html: string): { title: string; description: string } => ({
      title: /<title>(.*?)<\/title>/.exec(html)?.[1] ?? '',
      description: /<meta name="description" content="([^"]*)">/.exec(html)?.[1] ?? '',
    });
    const mine = head(need(staging, PAGE));
    expect(unescape(mine.title)).toBe(`Free email signature generator with a size meter - ${staging.config.name}`);
    expect(unescape(mine.description)).toBe(
      'Make an HTML email signature for free, without an account. See its size in characters and bytes, and shrink a signature you already use. It runs in your browser: your name, numbers and links are not sent to us.',
    );
    const heads = staging.pages.map((entry) => head(entry.html));
    expect(heads.filter((other) => other.title === mine.title)).toHaveLength(1);
    expect(heads.filter((other) => other.description === mine.description)).toHaveLength(1);
    // One h1.
    expect(need(staging, PAGE).match(/<h1[\s>]/g)).toHaveLength(1);
  });
});

describe('the email signature tool: SIGNATURE and its tokens', () => {
  it('SIGNATURE holds every key the build spec names, each a number or a list of mail apps', () => {
    const named = Object.values(KEYS).flat();
    expect(new Set(named).size).toBe(named.length);
    for (const key of named) expect(Object.keys(SIGNATURE), key).toContain(key);
    const config = SIGNATURE as Record<string, unknown>;
    for (const key of named.filter((name) => !(KEYS.mailApps as readonly string[]).includes(name))) {
      expect(typeof config[key], key).toBe('number');
      expect(Number.isFinite(config[key]) && (config[key] as number) > 0, key).toBe(true);
    }
    for (const key of KEYS.mailApps) {
      const list = config[key] as readonly string[];
      expect(Array.isArray(list), key).toBe(true);
      expect(new Set(list).size, key).toBe(list.length);
      for (const app of list) expect(MAIL_APPS, `${key}: ${app}`).toContain(app);
    }
    // The pairs that are a range or a "good, then heavy" step are in order.
    for (const [low, high] of [
      ['imageMinWidthPx', 'imageDefaultWidthPx'], ['imageDefaultWidthPx', 'imageMaxWidthPx'], ['telMinDigits', 'telMaxDigits'], ['pngFewColours', 'pngColours'],
      ['htmlGoodChars', 'htmlHeavyChars'], ['imageGoodBytes', 'imageHeavyBytes'], ['imagesGoodBytes', 'imagesHeavyBytes'], ['perEmailGoodBytes', 'perEmailHeavyBytes'],
      ['contrastDarkMin', 'contrastLightMin'], ['defaultDaysPerYear', 'maxDaysPerYear'],
    ] as const) {
      expect(config[low] as number, `${low} <= ${high}`).toBeLessThanOrEqual(config[high] as number);
    }
  });

  it('every token resolves: the ones section 7.4 names are defined, each from SIGNATURE, and the build knows them', () => {
    const tokens = signatureSiteTokens();
    const names = ['raw.config', ...RAW_TOKENS.map((name) => `raw.${name}`), ...Object.keys(SENTENCE_TOKENS)].map((name) => `signature.${name}`);
    expect(Object.keys(tokens).sort()).toEqual([...names].sort());
    for (const name of RAW_TOKENS) expect(tokens[`signature.raw.${name}`], name).toBe(String(SIGNATURE[name]));
    // Round 5 (spec-round5.md 2.4): no network minimum token, and none in the config the page hands the script.
    expect(Object.keys(tokens).filter((name) => /logoNetworkMinPx/.test(name))).toEqual([]);
    expect(tokens['signature.raw.config']).not.toContain('logoNetworkMinPx');
    for (const [name, value] of Object.entries(SENTENCE_TOKENS)) {
      expect(Number.isInteger(value), name).toBe(true);
      expect(tokens[`signature.${name}`], name).toBe(formatCount(value));
    }
    // The build merges them (a name defined twice would have stopped it), in every build: a token is not behind a feature.
    const all = listTokens({ env: {}, now: NOW }).tokens;
    for (const [name, value] of Object.entries(tokens)) expect(all[name], name).toBe(value);
    // The page file uses only tokens that exist, and the built page has none left unexpanded.
    const used = [...read(`site/pages/${PAGE}`).matchAll(/\[\[([a-zA-Z][\w.]*)\]\]/g)].map((match) => match[1] ?? '');
    expect(used.length).toBeGreaterThan(0);
    for (const name of used) expect(Object.keys(all), name).toContain(name);
    expect(used.filter((name) => name.startsWith('signature.') && name !== 'signature.raw.config').length).toBeGreaterThan(0);
    expect(on.file(PAGE)).not.toContain('[[');
    expect(on.file(PAGE)).not.toContain(']]');
  });

  it('[[signature.raw.config]] is SIGNATURE as JSON, and the page hands it to the script in data-config of #sig-app', () => {
    expect(JSON.parse(signatureSiteTokens()['signature.raw.config'] ?? '')).toEqual(SIGNATURE);
    const root = /<div\b[^>]*\bid="sig-app"[^>]*>/.exec(on.file(PAGE))?.[0] ?? '';
    const attribute = /\sdata-config="([^"]*)"/.exec(root)?.[1];
    expect(attribute).toBeDefined();
    // The build escapes the value: the attribute holds no raw quote, and reads back as the object.
    expect(attribute).toContain('&quot;');
    expect(JSON.parse(unescape(attribute ?? ''))).toEqual(SIGNATURE);
  });
});

describe('the email signature tool: what the page and the modules hand each other', () => {
  it('the built page has every element the page script looks up, each id once', () => {
    const html = on.file(PAGE);
    const ids = Object.values(IDS).flat();
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(html.match(new RegExp(`\\sid="${id}"`, 'g')) ?? [], id).toHaveLength(1);
    // No id of the page is used twice.
    const all = [...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1] ?? '');
    expect(all.filter((id, index) => all.indexOf(id) !== index)).toEqual([]);
    // The page's own source follows the rules every page file does: no inline script, style or handler, no frame, and
    // no feature marker in a comment but the one feature:previews block around the link to the hub (/tools is built
    // only with previews; the build would stop on a stray marker).
    const source = read(`site/pages/${PAGE}`);
    expect(source).not.toMatch(/<script\b|<style\b|<iframe\b|\son[a-z]+\s*=|<[a-z][^>]*\sstyle\s*=/i);
    expect(source.match(/<!--[^>]*feature:[^>]*-->/g)).toEqual(['<!-- feature:previews -->', '<!-- /feature:previews -->']);
    expect(source.split('<!-- feature:previews -->')[1]!.split('<!-- /feature:previews -->')[0]).toContain('href="/tools"');
    expect(source).toMatch(/^---\ntitle: [^\n]+\ndescription: [^\n]+\nscripts: signature\nstyles: signature\nfeature: signature\n---\n/);
  });

  it('each page script exports the names the others import, and loads in Node without touching a page', async () => {
    expect(Object.keys(PAGE_SCRIPT_EXPORTS).map((name) => `assets/js/${name}`).sort()).toEqual(SIGNATURE_FILES.filter((file) => /^assets\/js\/[^/]+\.js$/.test(file)).sort());
    for (const [name, exports] of Object.entries(PAGE_SCRIPT_EXPORTS)) {
      const module = await load(`site/public/assets/js/${name}`);
      for (const exported of exports) expect(Object.keys(module), `${name}: ${exported}`).toContain(exported);
      // A comment line that starts "// feature:" is a build marker (scripts/build-site.ts publishedPublicFile).
      expect(read(`site/public/assets/js/${name}`), name).not.toMatch(/^\s*\/\/\s*\/?feature:/m);
    }
    expect(typeof (await load('site/public/assets/js/signature.js')).start).toBe('function');
  });

  it('each bundle source exports the names of its interface', async () => {
    expect(Object.keys(BUNDLE_EXPORTS).sort()).toEqual(BROWSER_BUNDLES.map((bundle) => bundle.entry).filter((entry) => /signature/.test(entry)).sort());
    for (const [path, exports] of Object.entries(BUNDLE_EXPORTS)) {
      const module = await load(path);
      for (const exported of exports) expect(Object.keys(module), `${path}: ${exported}`).toContain(exported);
    }
    expect((await load('site/src-browser/signature-html.ts')).REDUCE_ORDER).toEqual(['editor-css', 'copy-residue', 'colours', 'whitespace', 'spans', 'classes', 'images']);
  });
});
