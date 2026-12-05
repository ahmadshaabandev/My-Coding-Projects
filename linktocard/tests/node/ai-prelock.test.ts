// Before an AI tool page's script runs, nothing sends its form natively. Found on staging in production mode
// (2026-12-05, rollout/r821/staging-prod/prelock.json): after a reload during a pending paid request, before the page
// module had run, the static "Make the cover" was enabled; a tap sent the form as a GET to
// /tools/og-image-generator?title=&..., a new history entry with no record of the request, and that page offered
// "Make the cover (1 credit)" while the first request could still be running (rule 2). The CSP has no 'unsafe-inline',
// so no inline guard can run before the module.
//   - the built pages: on every page whose form can lead to a paid AI request (the cover, QR and bulk tools), every
//     submit-capable control of every form is printed disabled, in the builds of deploy:production and deploy:staging
//     (package.json) and with every feature on, both with and without free previews. A disabled default button also
//     stops implicit submission (Enter in a field). autocomplete="off" keeps Firefox from bringing back, on a reload,
//     the enabled state the script left the button in (it persists a button's dynamic disabled state otherwise).
//   - the page scripts (fake-dom): the form's button stays disabled while the script waits for GET /api/config and
//     GET /api/me, is enabled once it has looked for the record with none found, and stays locked with a pending record
//     (never enabled in between) until the lookup ends; "Send the report" is enabled only once its handler is in place;
//     "Make the covers" only once the bulk page's submit handler is.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type ChildNode, type Element, isTag } from 'domhandler';
import { textContent } from 'domutils';
import { parseDocument } from 'htmlparser2';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FEATURES, renderSite, type RenderedSite } from '../../scripts/build-site';
import { type FakeElement, type FakeHistory, type FakeStorage, type FetchAnswer, FakePage, settle } from './helpers/fake-dom';
import { PRODUCTION_BUILD_ENV } from './helpers/production-switches';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const JS = join(ROOT, 'site/public/assets/js');
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8');
const NOW = new Date('2026-12-05T12:00:00Z');

/* ------------------------------------------------------------------ the built pages */

const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string> };

/** The variables a deploy script sets in front of `npm run build:site`. */
function deployEnv(script: 'deploy:staging' | 'deploy:production'): Record<string, string> {
  const step = (pkg.scripts[script] ?? '').split('&&').map((part) => part.trim()).find((part) => part.endsWith('npm run build:site'));
  if (!step) throw new Error(`${script} does not run npm run build:site`);
  return Object.fromEntries(step.slice(0, -'npm run build:site'.length).trim().split(/\s+/).filter(Boolean).map((assignment) => assignment.split('=') as [string, string]));
}

const ALL_FEATURES = FEATURES.join(',');
const BUILDS: Record<string, Record<string, string>> = {
  'deploy:production': deployEnv('deploy:production'),
  'deploy:staging': deployEnv('deploy:staging'),
  'every feature, free previews on': { SITE_FEATURES: ALL_FEATURES, SITE_PDF: 'on', SITE_AI_INDEX: 'on', SITE_WEB_RISK: 'on', SITE_AI_FREE_PREVIEWS: 'on' },
  'every feature, free previews off': { SITE_FEATURES: ALL_FEATURES, SITE_PDF: 'on', SITE_AI_INDEX: 'on', SITE_WEB_RISK: 'off', SITE_AI_FREE_PREVIEWS: 'off' },
  'ai only': { SITE_FEATURES: 'ai' },
};
const sites: Record<string, RenderedSite> = Object.fromEntries(Object.entries(BUILDS).map(([name, env]) => [name, renderSite({ env, now: NOW })]));

/** The pages whose form can lead to a paid AI request, and the submit-capable controls each one prints. */
const AI_PAGES: Record<string, string[]> = {
  'tools/og-image-generator.html': ['ai-form #ai-submit'],
  'tools/ai-qr-code-art.html': ['ai-form #ai-submit', 'ai-report "Send the report"'],
  'tools/bulk-blog-covers.html': ['ai-form #ai-submit'],
};

/** Every element under `node`, in document order. */
function elements(node: { children: ChildNode[] }): Element[] {
  const found: Element[] = [];
  for (const child of node.children) {
    if (!isTag(child)) continue;
    found.push(child, ...elements(child));
  }
  return found;
}
const tag = (node: Element): string => node.name.toLowerCase();

/** A form-associated control's form owner: the form its form attribute names, else the nearest form around it. */
function formOwner(node: Element, byId: Map<string, Element>): Element | null {
  if (node.attribs.form !== undefined) {
    const named = byId.get(node.attribs.form);
    return named && tag(named) === 'form' ? named : null;
  }
  for (let parent = node.parent; parent && 'name' in parent; parent = parent.parent) if (isTag(parent) && tag(parent) === 'form') return parent;
  return null;
}

/** A submit button (HTML: a button whose type is missing, submit or invalid; an input of type submit or image). */
function submitCapable(node: Element): boolean {
  const type = (node.attribs.type ?? '').trim().toLowerCase();
  if (tag(node) === 'button') return type !== 'button' && type !== 'reset';
  return tag(node) === 'input' && (type === 'submit' || type === 'image');
}

/** Inputs whose Enter submits a form that has no submit button, when it is the form's only such field (HTML "implicit submission"). */
const BLOCKS_IMPLICIT_SUBMISSION = new Set(['text', 'search', 'url', 'tel', 'email', 'password', 'date', 'month', 'week', 'time', 'datetime-local', 'number']);

interface FormReport {
  form: string;
  controls: Array<{ label: string; disabled: boolean; autocompleteOff: boolean }>;
  /** With no submit button: the fields whose Enter would submit it (one is enough). */
  implicitFields: number;
}

/** Each form of a page, with its submit-capable controls (wherever they are, by form owner). */
function forms(html: string): FormReport[] {
  const doc = parseDocument(html);
  const all = elements(doc);
  const byId = new Map(all.filter((node) => node.attribs.id).map((node) => [node.attribs.id!, node]));
  return all
    .filter((node) => tag(node) === 'form')
    .map((form) => {
      const owned = all.filter((node) => ['button', 'input', 'select', 'textarea'].includes(tag(node)) && formOwner(node, byId) === form);
      const controls = owned.filter(submitCapable).map((node) => ({
        label: node.attribs.id ? `#${node.attribs.id}` : `"${textContent(node).trim()}"`,
        disabled: node.attribs.disabled !== undefined,
        autocompleteOff: (node.attribs.autocomplete ?? '').trim().toLowerCase() === 'off',
      }));
      const implicitFields = owned.filter((node) => tag(node) === 'input' && BLOCKS_IMPLICIT_SUBMISSION.has((node.attribs.type ?? 'text').trim().toLowerCase() || 'text')).length;
      return { form: form.attribs.id ?? '(no id)', controls, implicitFields };
    });
}

/** The pages of a build that run an AI tool's script or carry its main element. */
const aiToolPages = (site: RenderedSite): string[] =>
  site.pages.filter((entry) => /data-ai-tool=|\/assets\/js\/ai-(?:cover|qr|bulk)\.js/.test(entry.html)).map((entry) => entry.outPath).sort();

describe('the built AI tool pages print every submit-capable control disabled (gate B prelock)', () => {
  it('builds the AI tool pages in every build checked here', () => {
    for (const [name, site] of Object.entries(sites)) expect(aiToolPages(site), name).toEqual(Object.keys(AI_PAGES).sort());
    // deploy:production builds without free previews and deploy:staging with them: both modes are covered.
    expect(BUILDS['deploy:production']!.SITE_AI_FREE_PREVIEWS).toBe('off');
    expect(BUILDS['deploy:staging']!.SITE_AI_FREE_PREVIEWS).toBe('on');
    expect(PRODUCTION_BUILD_ENV.SITE_AI_FREE_PREVIEWS).toBe('off');
  });

  it('every submit-capable control of every form on them is disabled (and autocomplete="off"), so no tap or Enter sends a form before the script runs', () => {
    for (const [name, site] of Object.entries(sites)) {
      for (const [outPath, expected] of Object.entries(AI_PAGES)) {
        const html = site.pages.find((entry) => entry.outPath === outPath)?.html;
        if (!html) throw new Error(`${name}: ${outPath} is not built`);
        const reports = forms(html);
        const where = `${name} ${outPath}`;
        // What the page prints, so that a new submit button (hidden or not) is checked here too.
        expect(reports.flatMap((report) => report.controls.map((control) => `${report.form} ${control.label}`)), where).toEqual(expected);
        for (const report of reports) {
          for (const control of report.controls) {
            expect(control.disabled, `${where} ${report.form} ${control.label} disabled`).toBe(true);
            expect(control.autocompleteOff, `${where} ${report.form} ${control.label} autocomplete="off"`).toBe(true);
          }
          // A form with no submit button is sent by Enter in its only text field: none may be like that.
          if (report.controls.length === 0) expect(report.implicitFields, `${where} ${report.form}: Enter in its only field would send it`).not.toBe(1);
        }
      }
    }
  });

  it('the check finds an enabled submit button, one outside its form, an untyped button and implicit submission', () => {
    const page = (body: string): FormReport[] => forms(`<!doctype html><html><body>${body}</body></html>`);
    expect(page('<form id="f"><button>Go</button></form>')[0]!.controls).toEqual([{ label: '"Go"', disabled: false, autocompleteOff: false }]);
    expect(page('<form id="f"><button type="bogus" disabled autocomplete="off">Go</button><button type="button">No</button><button type="reset">No</button></form>')[0]!.controls).toEqual([
      { label: '"Go"', disabled: true, autocompleteOff: true },
    ]);
    expect(page('<form id="f"></form><input type="image" id="i" form="f">')[0]!.controls).toEqual([{ label: '#i', disabled: false, autocompleteOff: false }]);
    expect(page('<form id="f"><input name="q"></form>')[0]).toEqual({ form: 'f', controls: [], implicitFields: 1 });
    expect(page('<form id="f"><input name="q"><input type="email" name="e"></form>')[0]!.implicitFields).toBe(2);
  });
});

/* ------------------------------------------------------------------ the page scripts */

interface Started {
  start(main: FakeElement): Promise<void>;
}
interface Tools {
  LOOKUP_LIMIT: number;
}
// Imported before any test puts a document in place, so no script starts on its own (typeof document).
const tools = (await import(join(JS, 'ai-tools.js'))) as Tools;
const scripts = {
  cover: (await import(join(JS, 'ai-cover.js'))) as Started & { submitLabel(count: number, signedIn: boolean, made: boolean): string; LOOKING: { label: string } },
  qr: (await import(join(JS, 'ai-qr.js'))) as Started & { submitLabel(count: number, signedIn: boolean, made: boolean): string; LOOKING: { label: string } },
  bulk: (await import(join(JS, 'ai-bulk.js'))) as Started,
};

// Production's build (no free previews), and the same build with them (what staging runs while it has Turnstile keys).
const paidOnly = renderSite({ env: { ...PRODUCTION_BUILD_ENV }, now: NOW });
const withPreviews = renderSite({ env: { ...PRODUCTION_BUILD_ENV, SITE_AI_FREE_PREVIEWS: 'on' }, now: NOW });

type Tool = keyof typeof scripts;
const OUT: Record<Tool, string> = { cover: 'tools/og-image-generator.html', qr: 'tools/ai-qr-code-art.html', bulk: 'tools/bulk-blog-covers.html' };
const ASSETS = `/api/ai/assets?limit=${tools.LOOKUP_LIMIT}`;
const ME = { user: { plan: 'free', email: 'someone@example.com' }, usage: { remaining: 100, topup_remaining: 5 } };

function aiConfig(freePreviews: boolean, enabled = true): Record<string, unknown> {
  return {
    enabled,
    turnstile_site_key: null,
    free_previews: freePreviews,
    sizes: [{ id: 'cover', width: 1200, height: 630 }],
    credits_per_image: 1,
    free_plan_allowance: false,
    qr: { max_url_chars: 512, preview_side: 600, paid_side: 2048 },
    uploads: { types: ['image/png', 'image/jpeg'], logo: { max_bytes: 200_000, max_side: 1024 }, reference: null },
  };
}

const later = <T>(): { promise: Promise<T>; resolve: (value: T) => void } => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
};

/** The history entry and sessionStorage a reload brings back: a record of a paid request of `tool`, tapped at `at`. */
function entryWithRecord(tool: Tool, at: number): { history: FakeHistory; sessionStorage: FakeStorage } {
  const items = new Map<string, string>();
  return {
    history: { state: { ltcPaidRequest: { tool, ref: 'a'.repeat(32), at, title: 'A post' } }, replaceState() {}, replaced: 0, length: 1 },
    sessionStorage: { items, getItem: (key) => items.get(key) ?? null, setItem: (key, value) => void items.set(key, value), removeItem: (key) => void items.delete(key) },
  };
}

/** Every value a script writes to `control.disabled`, in order. */
function disabledWrites(control: FakeElement): boolean[] {
  const writes: boolean[] = [];
  const own = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(control), 'disabled')!;
  Object.defineProperty(control, 'disabled', {
    configurable: true,
    get(this: FakeElement) {
      return own.get!.call(this) as boolean;
    },
    set(this: FakeElement, value: boolean) {
      writes.push(Boolean(value));
      own.set!.call(this, value);
    },
  });
  return writes;
}

interface Opened {
  page: FakePage;
  $: (id: string) => FakeElement;
  main: FakeElement;
}

/** The built page in a fake document, its globals in place, nothing started yet. */
function load(tool: Tool, { freePreviews = false, from }: { freePreviews?: boolean; from?: { history: FakeHistory; sessionStorage: FakeStorage } } = {}): Opened {
  const html = (freePreviews ? withPreviews : paidOnly).pages.find((entry) => entry.outPath === OUT[tool])?.html;
  if (!html) throw new Error(`${OUT[tool]} is not built`);
  const page = new FakePage(html, `https://linktocard.com/${OUT[tool].replace(/\.html$/, '')}`, from);
  page.answers.set(ASSETS, { status: 200, body: { assets: [] } });
  Object.assign(globalThis, { document: page.document, location: page.location, fetch: page.fetch, window: page.window, history: page.history, sessionStorage: page.sessionStorage });
  const $ = (id: string): FakeElement => {
    const found = page.document.getElementById(id);
    if (!found) throw new Error(`no #${id}`);
    return found;
  };
  const main = page.document.querySelector(`main[data-ai-tool="${tool}"]`);
  if (!main) throw new Error('no tool main');
  return { page, $, main };
}

const signedIn = (): FetchAnswer => ({ status: 200, body: ME });
const signedOut = (): FetchAnswer => ({ status: 401, body: { error: { code: 'unauthorized', message: 'Sign in.' } } });
const held = (control: FakeElement): boolean => control.disabled || control.getAttribute('aria-disabled') === 'true';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.setSystemTime(NOW);
});
afterEach(async () => {
  await settle();
  vi.clearAllTimers();
  vi.useRealTimers();
  for (const name of ['document', 'location', 'fetch', 'window', 'history', 'sessionStorage']) Reflect.deleteProperty(globalThis, name);
});

describe('the cover and QR scripts enable the form\'s button only once they have looked for a pending record', () => {
  for (const tool of ['cover', 'qr'] as const) {
    for (const freePreviews of [false, true]) {
      const mode = freePreviews ? 'free previews' : 'production mode';
      it(`${tool}, ${mode}: disabled while it waits for the config and the account, then enabled with no record`, async () => {
        const opened = load(tool, { freePreviews });
        const submit = opened.$('ai-submit');
        expect(submit.disabled).toBe(true);
        const writes = disabledWrites(submit);
        const config = later<FetchAnswer>();
        const me = later<FetchAnswer>();
        opened.page.answers.set('/api/config', () => config.promise);
        opened.page.answers.set('/api/me', () => me.promise);
        const started = scripts[tool].start(opened.main);
        await settle();
        // The module runs, but nothing is known yet: a tap or Enter can send nothing.
        expect(submit.disabled).toBe(true);
        config.resolve({ status: 200, body: { ai: aiConfig(freePreviews) } });
        await settle();
        expect(submit.disabled).toBe(true);
        me.resolve(signedIn());
        await started;
        expect(submit.disabled).toBe(false);
        expect(submit.getAttribute('aria-disabled')).toBe(null);
        expect(writes).toEqual([false]);
        expect(submit.textContent).toBe(freePreviews ? 'Make a free preview' : scripts[tool].submitLabel(1, true, false));
      });

      it(`${tool}, ${mode}: with a pending record it stays locked from the static page to the end of the lookup, never enabled in between`, async () => {
        const opened = load(tool, { freePreviews, from: entryWithRecord(tool, NOW.getTime()) });
        const submit = opened.$('ai-submit');
        expect(submit.disabled).toBe(true);
        const writes = disabledWrites(submit);
        opened.page.answers.set('/api/config', { status: 200, body: { ai: aiConfig(freePreviews) } });
        opened.page.answers.set('/api/me', signedIn);
        await scripts[tool].start(opened.main);
        await settle();
        expect(held(submit)).toBe(true);
        expect(submit.textContent).toBe(scripts[tool].LOOKING.label);
        expect(writes).not.toContain(false);
        expect((opened.page.history.state as { ltcPaidRequest?: unknown }).ltcPaidRequest).toBeTruthy();
        // Minutes later, still locked while the request may run, and still never enabled.
        vi.advanceTimersByTime(60_000);
        await settle();
        await settle();
        expect(held(submit)).toBe(true);
        expect(writes).not.toContain(false);
        // Nothing found by the time the request cannot be running any more: the lock lifts, and only then.
        for (let step = 0; step < 100 && held(submit); step += 1) {
          vi.advanceTimersToNextTimer();
          await settle();
          await settle();
          await settle();
        }
        expect(held(submit)).toBe(false);
        expect(writes.at(-1)).toBe(false);
        expect(writes.indexOf(false)).toBe(writes.length - 1);
        expect(opened.page.fetchCalls.filter((call) => call.url === ASSETS).length).toBeGreaterThan(1);
        expect(opened.$('ai-error').textContent).toContain('We could not tell whether your');
      });
    }

    it(`${tool}: stays disabled when the AI tools are switched off`, async () => {
      const opened = load(tool);
      opened.page.answers.set('/api/config', { status: 200, body: { ai: aiConfig(false, false) } });
      opened.page.answers.set('/api/me', signedIn);
      await scripts[tool].start(opened.main);
      expect(opened.$('ai-submit').disabled).toBe(true);
      expect(opened.$('ai-off').hidden).toBe(false);
    });

    it(`${tool}: signed out, enabled at once (it leads to the sign-in; there is no account to look in)`, async () => {
      const opened = load(tool);
      opened.page.answers.set('/api/config', { status: 200, body: { ai: aiConfig(false) } });
      opened.page.answers.set('/api/me', signedOut);
      await scripts[tool].start(opened.main);
      expect(opened.$('ai-submit').disabled).toBe(false);
      expect(opened.$('ai-submit').textContent).toBe(scripts[tool].submitLabel(1, false, false));
    });
  }

  it('qr: "Send the report" is enabled as soon as its handler is in place, before the config answers', async () => {
    const opened = load('qr');
    const report = opened.page.document.getElementById('ai-report')!;
    const send = report.querySelector('button[type="submit"]')!;
    expect(send.disabled).toBe(true);
    let handlersWhenEnabled = -1;
    const own = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(send), 'disabled')!;
    Object.defineProperty(send, 'disabled', {
      configurable: true,
      get(this: FakeElement) {
        return own.get!.call(this) as boolean;
      },
      set(this: FakeElement, value: boolean) {
        if (!value && handlersWhenEnabled < 0) handlersWhenEnabled = report.listeners.get('submit')?.length ?? 0;
        own.set!.call(this, value);
      },
    });
    const config = later<FetchAnswer>();
    opened.page.answers.set('/api/config', () => config.promise);
    opened.page.answers.set('/api/me', signedIn);
    const started = scripts.qr.start(opened.main);
    await settle();
    expect(send.disabled).toBe(false);
    expect(handlersWhenEnabled).toBe(1);
    config.resolve({ status: 200, body: { ai: aiConfig(false) } });
    await started;
    expect(send.disabled).toBe(false);
  });
});

describe('the bulk script enables "Make the covers" only once its submit handler is in place', () => {
  for (const freePreviews of [false, true]) {
    const mode = freePreviews ? 'free previews' : 'production mode';
    it(`${mode}, signed in: disabled while the saved presets load, then enabled, and a tap reaches the handler`, async () => {
      const opened = load('bulk', { freePreviews });
      const submit = opened.$('ai-submit');
      expect(submit.disabled).toBe(true);
      const presets = later<FetchAnswer>();
      opened.page.answers.set('/api/config', { status: 200, body: { ai: aiConfig(freePreviews) } });
      opened.page.answers.set('/api/me', signedIn);
      opened.page.answers.set('/api/ai/presets', () => presets.promise);
      const started = scripts.bulk.start(opened.main);
      await settle();
      await settle();
      expect(opened.page.fetchCalls.some((call) => call.url === '/api/ai/presets')).toBe(true);
      expect(submit.disabled).toBe(true);
      presets.resolve({ status: 200, body: { presets: [] } });
      await started;
      expect(submit.disabled).toBe(false);
      await submit.click();
      expect(opened.$('ai-error').hidden).toBe(false);
      expect(opened.$('ai-error').textContent).toContain('Add your posts.');
    });
  }

  it('signed out: enabled once started, and a tap says the covers need an account', async () => {
    const opened = load('bulk');
    const submit = opened.$('ai-submit');
    expect(submit.disabled).toBe(true);
    const config = later<FetchAnswer>();
    opened.page.answers.set('/api/config', () => config.promise);
    opened.page.answers.set('/api/me', signedOut);
    const started = scripts.bulk.start(opened.main);
    await settle();
    expect(submit.disabled).toBe(true);
    config.resolve({ status: 200, body: { ai: aiConfig(false) } });
    await started;
    expect(submit.disabled).toBe(false);
    await submit.click();
    expect(opened.$('ai-error').textContent).toContain('Making the covers needs an account.');
  });

  it('stays disabled when the AI tools are switched off', async () => {
    const opened = load('bulk');
    opened.page.answers.set('/api/config', { status: 200, body: { ai: aiConfig(false, false) } });
    opened.page.answers.set('/api/me', signedIn);
    await scripts.bulk.start(opened.main);
    expect(opened.$('ai-submit').disabled).toBe(true);
  });
});
