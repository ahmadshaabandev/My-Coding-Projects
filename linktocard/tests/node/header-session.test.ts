// The signed-in header (owner's request of 2026-12-04: "Make the header on the homepage, /pricing and /docs show
// the signed-in state ... when a valid session exists", without hurting caching). Every page stays one static HTML
// for everyone: the header ships both link sets, the signed-in one hidden, and site.js swaps them after asking
// GET /auth/session (tests/auth-session.test.ts). Checked here on the build "deploy:production" makes: the markup of
// every page, the published site.js (no cookie, no storage, the dashboard's sign-out), the dashboard's own switch,
// and that the verification pages (/v/..., no script) keep their signed-out header and footer.
// The swap itself runs in a real browser against `wrangler dev` (README "Tests").
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FOOTER_ASSET, buildSite } from '../../scripts/build-site';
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
  it('shows the same hidden controls at once (it knows the account), and no longer adds a "Sign out" button of its own', () => {
    const source = readFileSync(join(ROOT, 'site/public/assets/js/dashboard.js'), 'utf8');
    expect(source).toContain("for (const control of document.querySelectorAll('.site-header [data-signed-in]')) control.hidden = false;");
    expect(source).toContain("(link.closest('li') ?? link).hidden = true;");
    expect(source).not.toContain("button('Sign out'");
    expect(source).not.toContain('/auth/logout');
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
