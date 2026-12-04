// The signed-in header (owner's request of 2026-12-04: "Make the header on the homepage, /pricing and /docs show
// the signed-in state ... when a valid session exists", without hurting caching). Every page stays one static HTML
// for everyone: the header ships both link sets, the signed-in one hidden, and site.js swaps them after asking
// GET /auth/session (tests/auth-session.test.ts). Checked here on the build "deploy:production" makes: the markup of
// every page, the published site.js (no cookie, no storage, the dashboard's sign-out), the dashboard's own switch,
// and that the verification pages (/v/..., no script) keep their signed-out header and footer. The swap itself is
// run here too: the built site.js against the built pages' own header and footer in a small fake document
// (helpers/fake-dom.ts) with a stubbed fetch and location.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FEATURES, FOOTER_ASSET, buildSite, renderSite } from '../../scripts/build-site';
import { type FakeElement, type FetchAnswer, FakePage, settle } from './helpers/fake-dom';
import { PRODUCTION_BUILD_ENV } from './helpers/production-switches';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const NOW = new Date('2026-12-04T12:00:00Z');
const temp = mkdtempSync(join(tmpdir(), 'ltc-header-'));
afterAll(() => rmSync(temp, { recursive: true, force: true }));

const SIGNED_OUT = ['<a href="/login">Sign in</a>', '<a class="btn btn-primary btn-sm" href="/login">Start free</a>'];
const SIGNED_IN = [
  '<a href="/dashboard" data-signed-in hidden>Dashboard</a>',
  '<button class="btn btn-secondary btn-sm" type="button" data-signed-in data-sign-out hidden>Sign out</button>',
];

let outDir: string;
let pages: Array<{ outPath: string; html: string }>;
let footer: string | null;
beforeAll(() => {
  outDir = join(temp, 'production');
  const site = buildSite({ outDir, env: { ...PRODUCTION_BUILD_ENV }, now: NOW });
  pages = site.pages.map((page) => ({ outPath: page.outPath, html: readFileSync(join(outDir, page.outPath), 'utf8') }));
  footer = site.footer;
});

const headerOf = (html: string): string => html.slice(html.indexOf('<header class="site-header"'), html.indexOf('</header>') + '</header>'.length);
const pageHtml = (outPath: string): string => {
  const page = pages.find((entry) => entry.outPath === outPath);
  if (!page) throw new Error(`no page ${outPath}`);
  return page.html;
};

describe('the header of the production build', () => {
  it.each(['index.html', 'pricing.html', 'docs.html'])('%s: "Sign in" and "Start free" shown, "Dashboard" and "Sign out" shipped hidden, and site.js loaded', (outPath) => {
    const html = pageHtml(outPath);
    const nav = headerOf(html).slice(headerOf(html).indexOf('<nav'));
    expect(nav).toBe(['<nav class="site-nav" aria-label="Main">', '<a href="/docs">Docs</a>', '<a href="/pricing">Pricing</a>', ...SIGNED_OUT, ...SIGNED_IN, '</nav>', '</div>', '</header>'].join('\n'));
    expect(html).toMatch(/<script type="module" src="\/assets\/js\/site\.js\?v=[0-9a-f]{10}"><\/script>/);
  });

  it('is the same on every page of the build, so the cached HTML is one copy for everyone', () => {
    const header = headerOf(pageHtml('index.html'));
    expect(pages.length).toBeGreaterThan(40);
    for (const page of pages) {
      expect(headerOf(page.html), page.outPath).toBe(header);
      expect(page.html, page.outPath).toContain('/assets/js/site.js?v=');
    }
  });

  it('shows the signed-in controls only through the hidden attribute, which site.css keeps hidden whatever the class', () => {
    const css = readFileSync(join(outDir, 'assets/css/site.css'), 'utf8');
    expect(css).toContain('[hidden] { display: none !important; }');
  });

  it('fits the narrowest phones signed in: below 340px the header hides "Pricing" (the footer keeps it) while "Dashboard" shows', () => {
    // Docs, Pricing, Dashboard and Sign out end 16px past a 320px screen (measured in Chromium); the signed-out
    // header, and the dashboard's Docs, Pricing, Sign out, fit. A hide rule only: no size, gap or colour changes.
    const css = readFileSync(join(outDir, 'assets/css/site.css'), 'utf8');
    expect(css).toMatch(/@media \(max-width: 21\.24rem\) \{\s*\.site-nav:has\(> a\[data-signed-in\]:not\(\[hidden\]\)\) > a\[href="\/pricing"\] \{ display: none; \}\s*\}/);
    expect(pageHtml('index.html').match(/<a href="\/pricing">Pricing<\/a>/g)?.length).toBeGreaterThanOrEqual(2);
  });
});

describe('site.js as the production build publishes it', () => {
  const script = (): string => readFileSync(join(outDir, 'assets/js/site.js'), 'utf8');

  it('parses, asks GET /auth/session without caching, and changes nothing unless the answer is a clear true or false', () => {
    const source = script();
    expect(() => transformSync(source, { format: 'esm', loader: 'js' })).not.toThrow();
    expect(source).toContain("fetch('/auth/session', { credentials: 'same-origin', cache: 'no-store' })");
    expect(source).toContain("if (typeof answer?.signed_in === 'boolean') showSignedIn(answer.signed_in);");
    // A failed request (offline, 5xx) leaves the page as built.
    expect(source).toContain('.then((response) => (response.ok ? response.json() : null))');
    expect(source).toMatch(/\.catch\(\(\) => \{\s*\/\/ A network error leaves the header as it is\.\s*\}\);/);
  });

  it('signs out as the dashboard did: POST /auth/logout, then the home page whatever happened', () => {
    const source = script();
    expect(source).toContain("const control = event.target.closest('[data-sign-out]');");
    expect(source).toContain("await fetch('/auth/logout', { method: 'POST', credentials: 'same-origin' });");
    expect(source).toMatch(/finally \{\s*location\.assign\('\/'\);\s*\}/);
  });

  it('sets no cookie and stores nothing in the browser (the privacy policy names one cookie, the session)', () => {
    for (const file of ['assets/js/site.js', 'assets/js/dashboard.js']) {
      const source = readFileSync(join(outDir, file), 'utf8');
      expect(source, file).not.toMatch(/document\.cookie|localStorage|sessionStorage|indexedDB/);
    }
  });
});

describe('the dashboard', () => {
  it('shows the header\'s "Sign out" at once (it knows the account) and keeps "Dashboard", this page, hidden; no "Sign out" button of its own', () => {
    const source = readFileSync(join(ROOT, 'site/public/assets/js/dashboard.js'), 'utf8');
    expect(source).toContain("for (const control of document.querySelectorAll('.site-header [data-sign-out]')) control.hidden = false;");
    expect(source).not.toContain("document.querySelectorAll('.site-header [data-signed-in]')");
    expect(source).toContain("(link.closest('li') ?? link).hidden = true;");
    expect(source).not.toContain("button('Sign out'");
    expect(source).not.toContain('/auth/logout');
  });
});

describe('site.js run against the built pages (fake document, stubbed fetch and location)', () => {
  const script = (): string => readFileSync(join(outDir, 'assets/js/site.js'), 'utf8');
  const URLS: Record<string, string> = {
    'index.html': 'https://linktocard.com/',
    'pricing.html': 'https://linktocard.com/pricing',
    'docs.html': 'https://linktocard.com/docs',
    'dashboard.html': 'https://linktocard.com/dashboard',
  };
  const SIGNED_OUT_NAV = ['Docs', 'Pricing', 'Sign in', 'Start free'];
  const SIGNED_IN_NAV = ['Docs', 'Pricing', 'Dashboard', 'Sign out'];

  /** The page as site.js leaves it once the answer to GET /auth/session (or its failure) has been handled. */
  async function load(outPath: string, answer: FetchAnswer, html = pageHtml(outPath)): Promise<FakePage> {
    const page = new FakePage(html, URLS[outPath]);
    page.answers.set('/auth/session', answer);
    page.run(script());
    await settle();
    return page;
  }
  const visibleNav = (page: FakePage): string[] => page.document.querySelectorAll('.site-nav > *').filter((node) => !node.hidden).map((node) => node.textContent.trim());
  const footerLoginShown = (page: FakePage): boolean[] => page.document.querySelectorAll('.site-footer a[href="/login"]').map((link) => !(link.closest('li') ?? link).hidden);
  const signOut = (page: FakePage): FakeElement => {
    const control = page.document.querySelector('.site-header [data-sign-out]');
    if (!control) throw new Error('no sign-out control');
    return control;
  };
  const sessionCalls = (page: FakePage) => page.fetchCalls.filter((call) => call.url === '/auth/session');

  it.each(['index.html', 'pricing.html', 'docs.html'])('%s signed in: Dashboard and Sign out instead of Sign in and Start free; the footer\'s /login links hidden', async (outPath) => {
    const page = await load(outPath, { status: 200, body: { signed_in: true } });
    expect(sessionCalls(page)).toEqual([{ url: '/auth/session', init: { credentials: 'same-origin', cache: 'no-store' } }]);
    expect(visibleNav(page)).toEqual(SIGNED_IN_NAV);
    expect(footerLoginShown(page)).toEqual([false, false]);
  });

  it.each(['index.html', 'pricing.html', 'docs.html'])('%s signed out, or without a clear answer: the page stays as built', async (outPath) => {
    const answers = [
      { status: 200, body: { signed_in: false } },
      { status: 500, body: { error: { code: 'internal' } } },
      { status: 200, badJson: true },
      { status: 200, body: { signed_in: 'yes' } },
      { status: 200, body: null },
      new TypeError('Failed to fetch'),
    ];
    for (const answer of answers) {
      const page = await load(outPath, answer);
      expect(sessionCalls(page), JSON.stringify(answer)).toHaveLength(1);
      expect(visibleNav(page), JSON.stringify(answer)).toEqual(SIGNED_OUT_NAV);
      expect(footerLoginShown(page), JSON.stringify(answer)).toEqual([true, true]);
    }
  });

  it('asks again when the page comes back from the back/forward cache, and shows the new answer either way', async () => {
    const page = await load('pricing.html', { status: 200, body: { signed_in: true } });
    expect(visibleNav(page)).toEqual(SIGNED_IN_NAV);
    page.answers.set('/auth/session', { status: 200, body: { signed_in: false } });
    await page.dispatch('window', 'pageshow', { persisted: false });
    expect(sessionCalls(page)).toHaveLength(1);
    await page.dispatch('window', 'pageshow', { persisted: true });
    expect(sessionCalls(page)).toHaveLength(2);
    expect(visibleNav(page)).toEqual(SIGNED_OUT_NAV);
    expect(footerLoginShown(page)).toEqual([true, true]);
    page.answers.set('/auth/session', { status: 200, body: { signed_in: true } });
    await page.dispatch('window', 'pageshow', { persisted: true });
    expect(visibleNav(page)).toEqual(SIGNED_IN_NAV);
  });

  it('keeps "Dashboard" hidden on the dashboard itself (the current page), so its header stays Docs, Pricing, Sign out', async () => {
    const page = await load('dashboard.html', { status: 200, body: { signed_in: true } });
    expect(page.document.querySelector('.site-header a[href="/dashboard"]')?.getAttribute('aria-current')).toBe('page');
    expect(visibleNav(page)).toEqual(['Docs', 'Pricing', 'Sign out']);
  });

  it('"Sign out" ends the session with POST /auth/logout, once however often it is pressed, then goes to the home page', async () => {
    const page = await load('index.html', { status: 200, body: { signed_in: true } });
    page.answers.set('/auth/logout', { status: 200, body: { ok: true } });
    const control = signOut(page);
    await Promise.all([page.click(control), page.click(control)]);
    expect(page.fetchCalls.filter((call) => call.url === '/auth/logout')).toEqual([{ url: '/auth/logout', init: { method: 'POST', credentials: 'same-origin' } }]);
    expect(control.getAttribute('aria-busy')).toBe('true');
    expect(page.location.assigned).toEqual(['/']);
    // A click elsewhere signs nobody out.
    const other = await load('index.html', { status: 200, body: { signed_in: true } });
    await other.click(other.document.querySelector('.site-header a[href="/docs"]') as FakeElement);
    expect(other.fetchCalls.some((call) => call.url === '/auth/logout')).toBe(false);
    expect(other.location.assigned).toEqual([]);
  });

  it('"Sign out" still goes to the home page when the request fails (that page asks again and shows the truth)', async () => {
    const page = await load('docs.html', { status: 200, body: { signed_in: true } });
    page.answers.set('/auth/logout', new TypeError('Failed to fetch'));
    await page.click(signOut(page));
    expect(page.location.assigned).toEqual(['/']);
  });

  it('asks nothing on a page whose header has no signed-in controls', async () => {
    const html = pageHtml('index.html').replace(SIGNED_IN.map((line) => `\n${line}`).join(''), '');
    expect(html).not.toContain('data-signed-in');
    const page = await load('index.html', { status: 200, body: { signed_in: true } }, html);
    expect(sessionCalls(page)).toEqual([]);
    expect(visibleNav(page)).toEqual(SIGNED_OUT_NAV);
  });
});

describe('the verification pages (/v/..., no script)', () => {
  it('keep the signed-out header: the signed-in controls need site.js, which they do not load', () => {
    // src/batch/verify-page.ts siteHeader(), read as text (it is Worker code); tests/verify-page.test.ts renders it.
    const source = readFileSync(join(ROOT, 'src/batch/verify-page.ts'), 'utf8');
    const header = source.slice(source.indexOf('export function siteHeader(): string {'), source.indexOf("].join('\\n');", source.indexOf('export function siteHeader(): string {')));
    expect(header).toContain("'<nav class=\"site-nav\" aria-label=\"Main\">',");
    for (const link of SIGNED_OUT) expect(header).toContain(`'${link}',`);
    expect(header).not.toMatch(/data-signed-in|data-sign-out|<button|\/dashboard|<script/);
  });

  it('print the footer asset of the build, which is the pages\' footer as before: no signed-in markup, no script', () => {
    const asset = readFileSync(join(outDir, FOOTER_ASSET), 'utf8');
    expect(asset).toBe(footer);
    const home = pageHtml('index.html');
    expect(home).toContain(asset);
    expect(asset).not.toMatch(/data-signed-in|data-sign-out|<script|<button/);
    // Its two links to /login stay: on the static pages site.js hides them once signed in.
    expect(asset.match(/href="\/login"/g)).toHaveLength(2);
  });
});

describe('"Pricing" stays in the footer of every page (the condition of hiding it from the header below 340px, owner\'s review of 2026-12-04)', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { scripts: Record<string, string> };
  /** The variables "deploy:production" sets in front of `npm run build:site`, read from package.json itself. */
  const deployEnv = (script: string): Record<string, string> => {
    const step = pkg.scripts[script]!.split('&&').map((part) => part.trim()).find((part) => part.endsWith('npm run build:site'))!;
    return Object.fromEntries(step.slice(0, -'npm run build:site'.length).trim().split(/\s+/).map((assignment) => assignment.split('=') as [string, string]));
  };
  const BUILDS: Record<string, Record<string, string>> = {
    'deploy:production': deployEnv('deploy:production'),
    'every feature on': { SITE_FEATURES: FEATURES.join(','), SITE_PDF: 'on', SITE_AI_FREE_PREVIEWS: 'on' },
    // What `npm test` and `npm run build:site` write to site/dist without SITE_FEATURES.
    'npm run build:site': {},
  };
  const footerOf = (html: string): string => html.slice(html.indexOf('<footer class="site-footer">'), html.indexOf('</footer>') + '</footer>'.length);

  it('the production build is the one package.json deploys', () => {
    expect(BUILDS['deploy:production']).toEqual({ ...PRODUCTION_BUILD_ENV });
  });

  it.each(Object.keys(BUILDS))('%s: every page prints the build\'s one footer, and it links to /pricing, visibly (no hidden attribute)', (name) => {
    const site = renderSite({ env: BUILDS[name], now: NOW });
    expect(site.pages.length, name).toBeGreaterThan(20);
    expect(site.footer, name).not.toBeNull();
    const links = [...site.footer!.matchAll(/<a\b[^>]*href="\/pricing"[^>]*>([^<]*)<\/a>/g)];
    expect(links.map((link) => link[1]), name).toEqual(['Pricing', 'Pricing']);
    for (const link of links) expect(link[0], name).not.toMatch(/\shidden|data-signed-in/);
    for (const page of site.pages) {
      expect(page.html.match(/<footer class="site-footer">/g), `${name}: ${page.outPath}`).toHaveLength(1);
      expect(footerOf(page.html), `${name}: ${page.outPath}`).toBe(site.footer);
    }
    // The pages the Worker renders (/v/...) print the same footer, published as FOOTER_ASSET (src/batch/verify-page.ts).
    expect(FOOTER_ASSET).toBe('assets/partials/footer.html');
  });
});
