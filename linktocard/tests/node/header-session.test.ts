// The signed-in header (owner's request of 2026-12-04: "Make the header on the homepage, /pricing and /docs show
// the signed-in state ... when a valid session exists", without hurting caching). Every page stays one static HTML
// for everyone: the header ships both link sets, the signed-in one hidden, and a script swaps them after asking
// GET /auth/session (tests/auth-session.test.ts).
//
// Since the next change (part 1 C of docs/proposals/2026-12-next-change-plan.md, the owner's answers 14 to 16 of
// 2026-12-05) that script is session.js: a small classic script loaded early in <head> (async, next to a preload of
// /auth/session) instead of site.js at the end of <body>, which no longer asks. While the answer is pending,
// <html data-session="pending"> keeps the header's "Sign in" and "Start free" invisible (their space kept) for at most
// 3 seconds, by a CSS timer that also runs under reduced motion; then they show as built. The request is aborted
// after 10 seconds. Without JavaScript noscript.css shows the links at once. The footer's links are never hidden while
// waiting.
//
// Checked here on the build "deploy:production" makes: the markup of every page, the published scripts and
// stylesheets, the dashboard's own switch, and that the verification pages (/v/..., no script) keep their signed-out
// header and footer. The swap itself is run here too: the built session.js and site.js against the built pages' own
// header and footer in a small fake document (helpers/fake-dom.ts) with a stubbed fetch and location. Chromium checks
// of the same build (timing, layout, 320 and 1280 px) are not part of this suite.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';
import { transformSync } from 'esbuild';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { FEATURES, FOOTER_ASSET, buildSite, renderSite } from '../../scripts/build-site';
import { type FakeElement, type FetchAnswer, type FetchCall, FakePage, settle } from './helpers/fake-dom';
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
/** The one rule of site.css that hides anything while the answer is pending: the header's two links to /login. */
const PENDING_SELECTOR = 'html[data-session="pending"] .site-header a[href="/login"]';
/** session.js gives up on GET /auth/session after this long (and aborts the request). */
const TIME_LIMIT_MS = 10_000;
/** The preload of that request in every page's <head>. */
const PRELOAD = 'link[rel="preload"][href="/auth/session"]';

let outDir: string;
let pages: Array<{ outPath: string; html: string }>;
let footer: string | null;
beforeAll(() => {
  outDir = join(temp, 'production');
  const site = buildSite({ outDir, env: { ...PRODUCTION_BUILD_ENV }, now: NOW });
  pages = site.pages.map((page) => ({ outPath: page.outPath, html: readFileSync(join(outDir, page.outPath), 'utf8') }));
  footer = site.footer;
});

const built = (file: string): string => readFileSync(join(outDir, file), 'utf8');
const headerOf = (html: string): string => html.slice(html.indexOf('<header class="site-header"'), html.indexOf('</header>') + '</header>'.length);
const headOf = (html: string): string => html.slice(html.indexOf('<head>'), html.indexOf('</head>') + '</head>'.length);
const pageHtml = (outPath: string): string => {
  const page = pages.find((entry) => entry.outPath === outPath);
  if (!page) throw new Error(`no page ${outPath}`);
  return page.html;
};

/** The CSS rules of a stylesheet as [prelude, body] pairs, comments dropped, one level of @media unwrapped (with its prelude kept). */
function cssRules(css: string): Array<{ media: string | null; selector: string; body: string }> {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules: Array<{ media: string | null; selector: string; body: string }> = [];
  const walk = (source: string, media: string | null): void => {
    let at = 0;
    while (at < source.length) {
      const open = source.indexOf('{', at);
      if (open < 0) break;
      const prelude = source.slice(at, open).trim();
      let depth = 1;
      let close = open + 1;
      for (; close < source.length && depth > 0; close += 1) {
        if (source[close] === '{') depth += 1;
        if (source[close] === '}') depth -= 1;
      }
      const body = source.slice(open + 1, close - 1);
      if (prelude.startsWith('@media')) walk(body, prelude);
      else rules.push({ media, selector: prelude, body: body.trim() });
      at = close;
    }
  };
  walk(text, null);
  return rules;
}
const declarations = (body: string): string[] => body.split(';').map((part) => part.trim().replace(/\s+/g, ' ')).filter(Boolean);
/** Specificity (ids, classes and attributes, types) of a simple selector made of types, classes, attributes and *. */
function specificity(selector: string): [number, number, number] {
  if (/[:#]/.test(selector.replace(/::?(before|after)/g, ''))) throw new Error(`specificity: unsupported selector ${selector}`);
  const attributes = selector.match(/\[[^\]]*\]/g)?.length ?? 0;
  const bare = selector.replace(/\[[^\]]*\]/g, '');
  const classes = bare.match(/\.[\w-]+/g)?.length ?? 0;
  const types = bare.replace(/\.[\w-]+/g, '').match(/(?:^|[\s>+~])[a-z][\w-]*/gi)?.length ?? 0;
  const pseudoElements = selector.match(/::(before|after)/g)?.length ?? 0;
  return [0, attributes + classes, types + pseudoElements];
}
const beats = (a: [number, number, number], b: [number, number, number]): boolean => a[0] !== b[0] ? a[0] > b[0] : a[1] !== b[1] ? a[1] > b[1] : a[2] > b[2];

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

  it('every page starts pending, preloads GET /auth/session and loads session.js early in <head>, and noscript.css without JavaScript', () => {
    const session = /<script src="\/assets\/js\/session\.js\?v=[0-9a-f]{10}" async fetchpriority="high"><\/script>/;
    const noscript = /<noscript><link rel="stylesheet" href="\/assets\/css\/noscript\.css\?v=[0-9a-f]{10}"><\/noscript>/;
    for (const page of pages) {
      const where = page.outPath;
      expect(page.html.startsWith('<!doctype html>\n<html lang="en" data-session="pending">\n<head>\n'), where).toBe(true);
      const head = headOf(page.html);
      const lines = head.split('\n');
      // Right after the charset and the viewport: the preload, then the script, before the title and every other tag.
      expect(lines.slice(0, 5), where).toEqual(['<head>', '<meta charset="utf-8">', '<meta name="viewport" content="width=device-width, initial-scale=1">', '<link rel="preload" href="/auth/session" as="fetch" crossorigin>', expect.stringMatching(session)]);
      expect(lines[5], where).toMatch(/^<title>/);
      // The no-JavaScript stylesheet comes right after site.css, so its rule of the same weight wins by order.
      expect(lines.slice(-3), where).toEqual([expect.stringMatching(/^<link rel="stylesheet" href="\/assets\/css\/site\.css\?v=[0-9a-f]{10}">$/), expect.stringMatching(noscript), '</head>']);
      // Once each, and no other copy of the script anywhere (site.js asks nothing now).
      expect(page.html.match(/session\.js/g), where).toHaveLength(1);
      expect(page.html.match(/\/auth\/session/g), where).toHaveLength(1);
      expect(page.html.match(/noscript\.css/g), where).toHaveLength(1);
    }
    // The ?v= of each file is the hash of the bytes this build publishes, as for every other script and stylesheet.
    expect(built('assets/js/session.js')).toContain("fetch('/auth/session'");
    expect(built('assets/css/noscript.css')).toContain(PENDING_SELECTOR);
  });

  it('ships the /login links without the hidden attribute in header and footer, so without any script they are there as built', () => {
    for (const page of pages) {
      for (const link of page.html.match(/<a\b[^>]*href="\/login"[^>]*>/g) ?? []) expect(link, page.outPath).not.toMatch(/\shidden\b/);
    }
  });

  it('shows the signed-in controls only through the hidden attribute, which site.css keeps hidden whatever the class', () => {
    expect(built('assets/css/site.css')).toContain('[hidden] { display: none !important; }');
  });

  it('fits the narrowest phones signed in: below 340px the header hides "Pricing" (the footer keeps it) while "Dashboard" shows', () => {
    // Docs, Pricing, Dashboard and Sign out end 16px past a 320px screen (measured in Chromium); the signed-out
    // header, and the dashboard's Docs, Pricing, Sign out, fit. A hide rule only: no size, gap or colour changes.
    expect(built('assets/css/site.css')).toMatch(/@media \(max-width: 21\.24rem\) \{\s*\.site-nav:has\(> a\[data-signed-in\]:not\(\[hidden\]\)\) > a\[href="\/pricing"\] \{ display: none; \}\s*\}/);
    expect(pageHtml('index.html').match(/<a href="\/pricing">Pricing<\/a>/g)?.length).toBeGreaterThanOrEqual(2);
  });
});

describe('the wait in site.css and noscript.css', () => {
  const siteRules = (): ReturnType<typeof cssRules> => cssRules(built('assets/css/site.css'));

  it('hides only the header\'s two /login links while pending, invisible with their space kept, and shows them after 3 seconds whatever happens', () => {
    const pending = siteRules().filter((rule) => rule.selector.includes('data-session'));
    expect(pending.map((rule) => [rule.media, rule.selector])).toEqual([[null, PENDING_SELECTOR]]);
    // visibility, not display: the links keep their place, so nothing in the header moves when they show.
    expect(declarations(pending[0]!.body)).toEqual(['visibility: hidden', 'animation: session-wait 1ms 3s forwards !important']);
    // The timer's one keyframe makes them visible; during the 3-second delay the rule's own "hidden" holds (no backwards fill).
    const keyframes = /@keyframes session-wait \{([\s\S]*?)\}\s*\}/.exec(built('assets/css/site.css'));
    expect(keyframes?.[1]?.replace(/\s+/g, ' ').trim()).toBe('from, to { visibility: visible;');
    // Nothing else of the page waits: not the footer's links, not the signed-in controls.
    expect(siteRules().filter((rule) => /site-footer/.test(rule.selector) && /visibility|session/.test(rule.body + rule.selector))).toEqual([]);
    expect(PENDING_SELECTOR).not.toMatch(/footer|data-signed-in|\.btn/);
  });

  it('keeps the timer under prefers-reduced-motion: it is a wait, not motion, and its !important rule outweighs the reduced-motion rule', () => {
    const reduced = siteRules().filter((rule) => rule.media === '@media (prefers-reduced-motion: reduce)');
    expect(reduced.map((rule) => rule.selector)).toEqual(['*, *::before, *::after']);
    expect(declarations(reduced[0]!.body)).toContain('animation: none !important');
    // Both declarations are !important, so the more specific selector wins, wherever the rules stand in the file.
    expect(siteRules().find((rule) => rule.selector === PENDING_SELECTOR)?.body).toMatch(/animation: session-wait [^;]*!important/);
    for (const selector of reduced[0]!.selector.split(',').map((part) => part.trim())) expect(beats(specificity(PENDING_SELECTOR), specificity(selector)), selector).toBe(true);
    // ...and no rule with an !important animation of its own but more weight stops the timer.
    for (const rule of siteRules()) {
      if (rule.selector === PENDING_SELECTOR) continue;
      if (/animation[^;]*!important/.test(rule.body)) expect(rule.selector, rule.selector).toBe('*, *::before, *::after');
    }
  });

  it('noscript.css shows the links at once (no JavaScript, so no answer will come), and does nothing else', () => {
    const rules = cssRules(built('assets/css/noscript.css'));
    expect(rules.map((rule) => [rule.media, rule.selector, declarations(rule.body)])).toEqual([[null, PENDING_SELECTOR, ['visibility: visible']]]);
  });
});

describe('session.js and site.js as the production build publishes them', () => {
  it('session.js: a classic script (no import or export) of its own scope, that asks GET /auth/session without caching and with a time limit', () => {
    const source = built('assets/js/session.js');
    // Parsed as a classic script, as <script src> without type="module" runs it; an import would be a SyntaxError.
    expect(() => new Script(source)).not.toThrow();
    expect(source).not.toMatch(/^\s*(import|export)\b/m);
    expect(() => transformSync(source, { loader: 'js', target: 'safari15' })).not.toThrow();
    // Everything inside one function, so nothing is added to the page's global scope.
    const code = source.replace(/^\s*\/\/.*$/gm, '').trim();
    expect(code.startsWith('(() => {')).toBe(true);
    expect(code.endsWith('})();')).toBe(true);
    expect(source).toContain("fetch('/auth/session', { credentials: 'same-origin', cache: 'no-store', signal: controller.signal })");
    expect(source).toContain(`const TIME_LIMIT_MS = ${TIME_LIMIT_MS};`);
  });

  it('site.js no longer asks GET /auth/session (session.js does), and keeps "Sign out" as the dashboard did: POST /auth/logout, then the home page', () => {
    const source = built('assets/js/site.js');
    expect(() => transformSync(source, { format: 'esm', loader: 'js' })).not.toThrow();
    expect(source).not.toContain('/auth/session');
    expect(source).not.toContain('pageshow');
    expect(source).toContain("const control = event.target.closest('[data-sign-out]');");
    expect(source).toContain("await fetch('/auth/logout', { method: 'POST', credentials: 'same-origin' });");
    expect(source).toMatch(/finally \{\s*location\.assign\('\/'\);\s*\}/);
  });

  it('sets no cookie and stores nothing in the browser (the privacy policy names one cookie, the session)', () => {
    for (const file of ['assets/js/session.js', 'assets/js/site.js', 'assets/js/dashboard.js']) {
      expect(built(file), file).not.toMatch(/document\.cookie|localStorage|sessionStorage|indexedDB/);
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

describe('session.js run against the built pages (fake document, stubbed fetch and location)', () => {
  const URLS: Record<string, string> = {
    'index.html': 'https://linktocard.com/',
    'pricing.html': 'https://linktocard.com/pricing',
    'docs.html': 'https://linktocard.com/docs',
    'dashboard.html': 'https://linktocard.com/dashboard',
  };
  const SIGNED_OUT_NAV = ['Docs', 'Pricing', 'Sign in', 'Start free'];
  const SIGNED_IN_NAV = ['Docs', 'Pricing', 'Dashboard', 'Sign out'];

  afterEach(() => {
    vi.useRealTimers();
  });

  /** A fresh page of the build with session.js run on it (and nothing else), before or after the answer is handled. */
  function open(outPath: string, answer: FetchAnswer | ((call: FetchCall) => FetchAnswer | Promise<FetchAnswer>), prepare?: (page: FakePage) => void): FakePage {
    const page = new FakePage(pageHtml(outPath), URLS[outPath]!);
    page.answers.set('/auth/session', answer);
    prepare?.(page);
    page.run(built('assets/js/session.js'));
    return page;
  }
  async function load(outPath: string, answer: FetchAnswer): Promise<FakePage> {
    const page = open(outPath, answer);
    await settle();
    return page;
  }
  /** A request that answers when the test says so. */
  function later(): { responder: (call: FetchCall) => Promise<FetchAnswer>; answer: (value: FetchAnswer) => void; calls: FetchCall[] } {
    const waiting: Array<(value: FetchAnswer) => void> = [];
    const calls: FetchCall[] = [];
    return {
      calls,
      responder: (call) => {
        calls.push(call);
        return new Promise((resolve) => waiting.push(resolve));
      },
      answer: (value) => waiting.shift()?.(value),
    };
  }
  const state = (page: FakePage): string | null => page.document.documentElement.getAttribute('data-session');
  const visibleNav = (page: FakePage): string[] => page.document.querySelectorAll('.site-nav > *').filter((node) => !node.hidden).map((node) => node.textContent.trim());
  const footerLoginShown = (page: FakePage): boolean[] => page.document.querySelectorAll('.site-footer a[href="/login"]').map((link) => !(link.closest('li') ?? link).hidden);
  const sessionCalls = (page: FakePage) => page.fetchCalls.filter((call) => call.url === '/auth/session');

  it('starts pending, as the HTML is built, and changes nothing while the request runs', async () => {
    const request = later();
    const page = open('index.html', request.responder);
    await settle();
    expect(state(page)).toBe('pending');
    expect(visibleNav(page)).toEqual(SIGNED_OUT_NAV);
    expect(footerLoginShown(page)).toEqual([true, true]);
    request.answer({ status: 200, body: { signed_in: true } });
    await settle();
    expect(state(page)).toBe('in');
  });

  it.each(['index.html', 'pricing.html', 'docs.html'])('%s signed in (true): Dashboard and Sign out instead of Sign in and Start free, the footer\'s /login links hidden, data-session "in"', async (outPath) => {
    const page = await load(outPath, { status: 200, body: { signed_in: true } });
    const calls = sessionCalls(page);
    expect(calls).toHaveLength(1);
    // The preload's request: same URL, same-origin credentials (crossorigin="anonymous"), so the browser can reuse it.
    expect(calls[0]!.init).toEqual({ credentials: 'same-origin', cache: 'no-store', signal: expect.any(AbortSignal) });
    expect(visibleNav(page)).toEqual(SIGNED_IN_NAV);
    expect(footerLoginShown(page)).toEqual([false, false]);
    expect(state(page)).toBe('in');
  });

  it.each(['index.html', 'pricing.html', 'docs.html'])('%s signed out (false): the page stays as built, data-session "out"', async (outPath) => {
    const page = await load(outPath, { status: 200, body: { signed_in: false } });
    expect(sessionCalls(page)).toHaveLength(1);
    expect(visibleNav(page)).toEqual(SIGNED_OUT_NAV);
    expect(footerLoginShown(page)).toEqual([true, true]);
    expect(state(page)).toBe('out');
  });

  it('an error (a 5xx, a 4xx, a network failure) or a bad body (not JSON, no clear true or false): the page stays as built, data-session "unknown"', async () => {
    const answers: FetchAnswer[] = [
      { status: 500, body: { error: { code: 'internal' } } },
      { status: 503, text: '<html><body>Service unavailable</body></html>' },
      { status: 404, body: { signed_in: true } },
      new TypeError('Failed to fetch'),
      { status: 200, badJson: true },
      { status: 200, text: '<!doctype html><title>Just a moment...</title>' },
      { status: 200, body: { signed_in: 'yes' } },
      { status: 200, body: { signed_in: 1 } },
      { status: 200, body: null },
      { status: 200, body: {} },
      { status: 200, body: [true] },
    ];
    for (const answer of answers) {
      const where = answer instanceof Error ? answer.message : JSON.stringify(answer);
      for (const outPath of ['index.html', 'pricing.html', 'docs.html']) {
        const page = await load(outPath, answer);
        expect(sessionCalls(page), where).toHaveLength(1);
        expect(visibleNav(page), where).toEqual(SIGNED_OUT_NAV);
        expect(footerLoginShown(page), where).toEqual([true, true]);
        expect(state(page), where).toBe('unknown');
      }
    }
  });

  it('gives up after 10 seconds without an answer: the request is aborted and its preload taken out (so it holds no connection), and the page stays as built, "unknown"', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const request = later();
    const page = open('pricing.html', request.responder);
    await settle();
    const signal = request.calls[0]!.init!.signal as AbortSignal;
    vi.advanceTimersByTime(TIME_LIMIT_MS - 1);
    await settle();
    expect(signal.aborted).toBe(false);
    expect(state(page)).toBe('pending');
    expect(page.document.querySelector(PRELOAD)).not.toBeNull();
    vi.advanceTimersByTime(1);
    await settle();
    expect(signal.aborted).toBe(true);
    expect(state(page)).toBe('unknown');
    // The preload's <link> is taken out too: Chromium keeps the preloaded request open while it is in the document,
    // even after the abort (measured), and lets it go once it is not.
    expect(page.document.querySelector(PRELOAD)).toBeNull();
    expect(page.document.querySelector('link[rel="stylesheet"]')).not.toBeNull();
    expect(visibleNav(page)).toEqual(SIGNED_OUT_NAV);
    // An answer that comes after that changes nothing: the request was given up.
    request.answer({ status: 200, body: { signed_in: true } });
    await settle();
    expect(state(page)).toBe('unknown');
    expect(visibleNav(page)).toEqual(SIGNED_OUT_NAV);
  });

  it('an answer in time stops the 10-second timer: nothing is aborted afterwards', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const page = open('docs.html', { status: 200, body: { signed_in: true } });
    await settle();
    const signal = sessionCalls(page)[0]!.init!.signal as AbortSignal;
    expect(state(page)).toBe('in');
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(TIME_LIMIT_MS * 2);
    expect(signal.aborted).toBe(false);
    expect(page.document.querySelector(PRELOAD)).not.toBeNull();
    expect(visibleNav(page)).toEqual(SIGNED_IN_NAV);
  });

  it('an answer that comes before the header is parsed waits for it: still pending until then, and never the signed-out links without the wait', async () => {
    // The script runs in <head>; here the parser has not reached <body> yet when the answer comes.
    let header: FakeElement | null = null;
    let siteFooter: FakeElement | null = null;
    const page = open('index.html', { status: 200, body: { signed_in: true } }, (fake) => {
      fake.document.readyState = 'loading';
      header = fake.document.querySelector('.site-header');
      siteFooter = fake.document.querySelector('.site-footer');
      header!.remove();
      siteFooter!.remove();
    });
    await settle();
    expect(state(page)).toBe('pending');
    // The parser reaches the end of the document: the header and the footer are there, and the answer is applied.
    const body = page.document.querySelector('body')!;
    body.append(header!, siteFooter!);
    page.document.readyState = 'interactive';
    await page.dispatch('document', 'readystatechange', {});
    expect(state(page)).toBe('in');
    expect(visibleNav(page)).toEqual(SIGNED_IN_NAV);
    expect(footerLoginShown(page)).toEqual([false, false]);
  });

  it('an answer that comes once the header is parsed but before the footer is applied to the header at once, and to the footer when it is parsed', async () => {
    let siteFooter: FakeElement | null = null;
    const page = open('pricing.html', { status: 200, body: { signed_in: true } }, (fake) => {
      fake.document.readyState = 'loading';
      siteFooter = fake.document.querySelector('.site-footer');
      siteFooter!.remove();
    });
    await settle();
    expect(state(page)).toBe('in');
    expect(visibleNav(page)).toEqual(SIGNED_IN_NAV);
    page.document.querySelector('body')!.append(siteFooter!);
    expect(footerLoginShown(page)).toEqual([true, true]);
    page.document.readyState = 'interactive';
    await page.dispatch('document', 'readystatechange', {});
    expect(footerLoginShown(page)).toEqual([false, false]);
    expect(visibleNav(page)).toEqual(SIGNED_IN_NAV);
  });

  it('a failure before the header is parsed ends the wait at once ("unknown"): the links then show as built', async () => {
    const page = open('index.html', new TypeError('Failed to fetch'), (fake) => {
      fake.document.readyState = 'loading';
      fake.document.querySelector('.site-header')!.remove();
    });
    await settle();
    expect(state(page)).toBe('unknown');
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
    expect(state(page)).toBe('out');
    page.answers.set('/auth/session', { status: 200, body: { signed_in: true } });
    await page.dispatch('window', 'pageshow', { persisted: true });
    expect(visibleNav(page)).toEqual(SIGNED_IN_NAV);
    expect(state(page)).toBe('in');
  });

  it('after a back/forward-cache restore, a failed question leaves the header as the last answer showed it', async () => {
    const page = await load('docs.html', { status: 200, body: { signed_in: true } });
    for (const answer of [new TypeError('Failed to fetch'), { status: 502, body: null }, { status: 200, badJson: true }] as FetchAnswer[]) {
      page.answers.set('/auth/session', answer);
      await page.dispatch('window', 'pageshow', { persisted: true });
      expect(visibleNav(page)).toEqual(SIGNED_IN_NAV);
      expect(state(page)).toBe('in');
    }
    expect(sessionCalls(page)).toHaveLength(4);
  });

  it('a question answered after a later one changes nothing: the later answer stands', async () => {
    const request = later();
    const page = open('index.html', request.responder);
    await settle();
    page.answers.set('/auth/session', { status: 200, body: { signed_in: false } });
    await page.dispatch('window', 'pageshow', { persisted: true });
    expect(state(page)).toBe('out');
    request.answer({ status: 200, body: { signed_in: true } });
    await settle();
    expect(state(page)).toBe('out');
    expect(visibleNav(page)).toEqual(SIGNED_OUT_NAV);
  });

  it('keeps "Dashboard" hidden on the dashboard itself (the current page) even before site.js marks it, so its header stays Docs, Pricing, Sign out', async () => {
    const page = await load('dashboard.html', { status: 200, body: { signed_in: true } });
    // site.js has not run: session.js knows the current page from the address, not from aria-current.
    expect(page.document.querySelector('.site-header a[href="/dashboard"]')?.getAttribute('aria-current')).toBeNull();
    expect(visibleNav(page)).toEqual(['Docs', 'Pricing', 'Sign out']);
    expect(state(page)).toBe('in');
    // A page under it counts as the dashboard too, as for site.js's current link.
    const nested = new FakePage(pageHtml('dashboard.html'), 'https://linktocard.com/dashboard/anything');
    nested.answers.set('/auth/session', { status: 200, body: { signed_in: true } });
    nested.run(built('assets/js/session.js'));
    await settle();
    expect(visibleNav(nested)).toEqual(['Docs', 'Pricing', 'Sign out']);
  });

  it('on every other page "Dashboard" shows once signed in, including /dashboards-like addresses that are not the dashboard', async () => {
    const page = new FakePage(pageHtml('index.html'), 'https://linktocard.com/dashboardx');
    page.answers.set('/auth/session', { status: 200, body: { signed_in: true } });
    page.run(built('assets/js/session.js'));
    await settle();
    expect(visibleNav(page)).toEqual(SIGNED_IN_NAV);
  });
});

describe('site.js run against the built pages (fake document, stubbed fetch and location)', () => {
  /** The page as site.js leaves it, after session.js signed it in. */
  async function signedIn(outPath: string, url: string): Promise<FakePage> {
    const page = new FakePage(pageHtml(outPath), url);
    page.answers.set('/auth/session', { status: 200, body: { signed_in: true } });
    page.run(built('assets/js/session.js'));
    page.run(built('assets/js/site.js'));
    await settle();
    return page;
  }
  const signOut = (page: FakePage): FakeElement => {
    const control = page.document.querySelector('.site-header [data-sign-out]');
    if (!control) throw new Error('no sign-out control');
    return control;
  };

  it('asks nothing about the session itself: session.js\'s one question is the only one', async () => {
    const alone = new FakePage(pageHtml('index.html'), 'https://linktocard.com/');
    alone.run(built('assets/js/site.js'));
    await settle();
    expect(alone.fetchCalls.filter((call) => call.url === '/auth/session')).toEqual([]);
    await alone.dispatch('window', 'pageshow', { persisted: true });
    expect(alone.fetchCalls.filter((call) => call.url === '/auth/session')).toEqual([]);
    const page = await signedIn('pricing.html', 'https://linktocard.com/pricing');
    expect(page.fetchCalls.filter((call) => call.url === '/auth/session')).toHaveLength(1);
  });

  it('still marks the current page\'s header link (aria-current), the dashboard\'s hidden "Dashboard" included', async () => {
    const page = await signedIn('dashboard.html', 'https://linktocard.com/dashboard');
    expect(page.document.querySelector('.site-header a[href="/dashboard"]')?.getAttribute('aria-current')).toBe('page');
    expect(page.document.querySelectorAll('.site-nav > *').filter((node) => !node.hidden).map((node) => node.textContent.trim())).toEqual(['Docs', 'Pricing', 'Sign out']);
  });

  it('"Sign out" ends the session with POST /auth/logout, once however often it is pressed, then goes to the home page', async () => {
    const page = await signedIn('index.html', 'https://linktocard.com/');
    page.answers.set('/auth/logout', { status: 200, body: { ok: true } });
    const control = signOut(page);
    await Promise.all([page.click(control), page.click(control)]);
    expect(page.fetchCalls.filter((call) => call.url === '/auth/logout')).toEqual([{ url: '/auth/logout', init: { method: 'POST', credentials: 'same-origin' } }]);
    expect(control.getAttribute('aria-busy')).toBe('true');
    expect(page.location.assigned).toEqual(['/']);
    // A click elsewhere signs nobody out.
    const other = await signedIn('index.html', 'https://linktocard.com/');
    await other.click(other.document.querySelector('.site-header a[href="/docs"]') as FakeElement);
    expect(other.fetchCalls.some((call) => call.url === '/auth/logout')).toBe(false);
    expect(other.location.assigned).toEqual([]);
  });

  it('"Sign out" still goes to the home page when the request fails (that page asks again and shows the truth)', async () => {
    const page = await signedIn('docs.html', 'https://linktocard.com/docs');
    page.answers.set('/auth/logout', new TypeError('Failed to fetch'));
    await page.click(signOut(page));
    expect(page.location.assigned).toEqual(['/']);
  });
});

describe('the verification pages (/v/..., no script)', () => {
  it('keep the signed-out header: the signed-in controls need session.js, which they do not load', () => {
    // src/batch/verify-page.ts siteHeader(), read as text (it is Worker code); tests/verify-page.test.ts renders it.
    const source = readFileSync(join(ROOT, 'src/batch/verify-page.ts'), 'utf8');
    const header = source.slice(source.indexOf('export function siteHeader(): string {'), source.indexOf("].join('\\n');", source.indexOf('export function siteHeader(): string {')));
    expect(header).toContain("'<nav class=\"site-nav\" aria-label=\"Main\">',");
    for (const link of SIGNED_OUT) expect(header).toContain(`'${link}',`);
    expect(header).not.toMatch(/data-signed-in|data-sign-out|<button|\/dashboard|<script/);
  });

  it('never wait: no data-session on <html>, no preload, no session.js and no noscript.css, so site.css\'s wait never applies there', () => {
    const source = readFileSync(join(ROOT, 'src/batch/verify-page.ts'), 'utf8');
    const document = source.slice(source.indexOf('function documentHtml('), source.indexOf("].join('\\n');", source.indexOf('function documentHtml(')));
    expect(document).toContain("'<html lang=\"en\">',");
    expect(document).not.toMatch(/data-session|\/auth\/session|session\.js|noscript|<script/);
  });

  it('print the footer asset of the build, which is the pages\' footer as before: no signed-in markup, no script', () => {
    const asset = built(FOOTER_ASSET);
    expect(asset).toBe(footer);
    const home = pageHtml('index.html');
    expect(home).toContain(asset);
    expect(asset).not.toMatch(/data-signed-in|data-sign-out|<script|<button/);
    // Its two links to /login stay: on the static pages session.js hides them once signed in.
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
      // Every build starts every page pending, with the script that ends the wait.
      expect(page.html, `${name}: ${page.outPath}`).toContain('<html lang="en" data-session="pending">');
      expect(page.html, `${name}: ${page.outPath}`).toContain('<script src="/assets/js/session.js" async fetchpriority="high"></script>');
    }
    // The pages the Worker renders (/v/...) print the same footer, published as FOOTER_ASSET (src/batch/verify-page.ts).
    expect(FOOTER_ASSET).toBe('assets/partials/footer.html');
  });
});
