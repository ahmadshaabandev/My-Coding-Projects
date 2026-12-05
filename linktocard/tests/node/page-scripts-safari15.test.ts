// Every page script parses and runs on Safari 15 (all of iOS 15, the last iOS of the iPhone 6s, 7 and SE (1st gen))
// and on Safari 16.0 to 16.3. The site serves site/public/assets/js as it is (scripts/build-site.ts only applies feature
// blocks and ?v= hashes), so syntax those browsers lack is an early SyntaxError: the module fails, and every module that
// imports it fails with it. ai-tools.js had a regular expression with a lookbehind (linkParts, D1-PAID-2 of the review
// of a725d25), which stopped the paid cover and QR tools, the bulk covers page and the dashboard's AI tab there;
// og-checker.js had one too (LONE_SURROGATE, D2-PAGE-4 of the review of c5ed42e), which stopped the link preview checker
// and, through og-platform.js, which imports it, the Discord, LinkedIn, Slack, WhatsApp and X preview pages.
//
// esbuild (a devDependency) lowers, for a target, exactly the syntax that target lacks; a regular expression it cannot
// lower becomes new RegExp(...), which turns a parse error into a run-time one. So a script whose output for safari15
// (or ios15) differs from its output for esnext uses syntax Safari 15 cannot parse. esbuild does not touch built-in
// methods, so the built-ins Safari added after 15.0 that are listed here are looked for by name (LATER_METHODS), and a
// call of one is allowed only in a script that tests for it first (its guard): Array.prototype.at, which Safari has from
// 15.4, stopped the bulk covers page's newest cover on iOS 15.0 to 15.3 (ai-bulk.js, D2-PAGE-4), and
// HTMLDialogElement's showModal, also from 15.4, stopped every confirmation of the dashboard there (dashboard/dom.js
// confirmDialog, R1-PAGE-2: deletes, plan changes, leaving unsaved changes), which this list did not name at first. A
// built-in that is not listed is not checked: the list names what the page scripts could reach for, not every one.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakePage } from './helpers/fake-dom';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const JS = join(ROOT, 'site/public/assets/js');

/** The page scripts in the repository: vendor/ is built by scripts/build-browser-bundles.mts and is not committed. */
function pageScripts(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'vendor' ? [] : pageScripts(path);
    return name.endsWith('.js') ? [relative(JS, path)] : [];
  });
}

/**
 * Built-in methods and functions Safari added after 15.0, each with the Safari version that has it: a call to one is a
 * TypeError (or a ReferenceError) on the browsers this file is for, which no syntax check sees. The third item, when
 * there is one, is the guard that makes a call allowed: a test for the built-in in the same script (rule 8: nothing newer
 * than Safari 15.0 without a guard), as esbuild prints it (double quotes).
 */
const LATER_METHODS: Array<[RegExp, string, RegExp?]> = [
  [/\.at\(/, 'Array.prototype.at, String.prototype.at (15.4)'],
  [/\.showModal\(/, 'HTMLDialogElement showModal (15.4)', /typeof [\w.$]+\.showModal !== "function"/],
  [/\bcrypto\.randomUUID\(/, 'crypto.randomUUID (15.4)'],
  [/\bBroadcastChannel\b/, 'BroadcastChannel (15.4)'],
  [/\.requestSubmit\(/, 'HTMLFormElement requestSubmit (16.0)'],
  [/\bAbortSignal\.timeout\(/, 'AbortSignal.timeout (16.0)'],
  [/\.with\(/, 'Array.prototype.with (16.0)'],
  [/\b(?:Compression|Decompression)Stream\b/, 'CompressionStream, DecompressionStream (16.4)'],
  [/\bURL\.canParse\(/, 'URL.canParse (17.0)'],
  [/\bAbortSignal\.any\(/, 'AbortSignal.any (17.4)'],
  [/\bstructuredClone\(/, 'structuredClone (15.4)'],
  [/\bObject\.hasOwn\(/, 'Object.hasOwn (15.4)'],
  [/\.findLast(?:Index)?\(/, 'Array.prototype.findLast, findLastIndex (15.4)'],
  [/\.to(?:Sorted|Reversed|Spliced)\(/, 'Array.prototype.toSorted, toReversed, toSpliced (16.0)'],
  [/\.(?:isWellFormed|toWellFormed)\(/, 'String.prototype.isWellFormed, toWellFormed (16.4)'],
  [/\bArray\.fromAsync\(/, 'Array.fromAsync (16.4)'],
  [/\b(?:Object|Map)\.groupBy\(/, 'Object.groupBy, Map.groupBy (17.4)'],
  [/\bPromise\.withResolvers\(/, 'Promise.withResolvers (17.4)'],
];

const lowered = (source: string, target: string): boolean =>
  transformSync(source, { loader: 'js', format: 'esm', target: 'esnext', logLevel: 'silent' }).code !== transformSync(source, { loader: 'js', format: 'esm', target, logLevel: 'silent' }).code;

/** The calls of LATER_METHODS in a script that has no guard for them; comments are left out (the file read as it is). */
function laterCalls(source: string): string[] {
  const code = transformSync(source, { loader: 'js', format: 'esm', target: 'esnext', logLevel: 'silent', legalComments: 'none' }).code;
  return LATER_METHODS.filter(([pattern, , guard]) => pattern.test(code) && !(guard && guard.test(code))).map(([, what]) => what);
}

describe('page scripts parse and run on Safari 15 and iOS 15 (D1-PAID-2, D2-PAGE-4, R1-PAGE-2)', () => {
  const scripts = pageScripts(JS);

  it('finds the scripts of the paid tools and of the link preview pages among them', () => {
    for (const file of ['ai-tools.js', 'ai-cover.js', 'ai-qr.js', 'ai-bulk.js', 'site.js', 'dashboard.js', 'dashboard/ai.js', 'dashboard/dom.js', 'og-checker.js', 'og-platform.js']) expect(scripts, file).toContain(file);
  });

  for (const target of ['safari15', 'ios15']) {
    it(`no script uses syntax ${target} lacks`, () => {
      const failing = scripts.filter((file) => lowered(readFileSync(join(JS, file), 'utf8'), target)).sort();
      expect(failing).toEqual([]);
    });
  }

  it('no script calls a built-in of LATER_METHODS without its guard', () => {
    const found = scripts.flatMap((file) => laterCalls(readFileSync(join(JS, file), 'utf8')).map((what) => `${file}: ${what}`));
    expect(found).toEqual([]);
  });

  it('the checks see a lookbehind, the syntax linkParts and LONE_SURROGATE had, and .at(-1), the method ai-bulk.js called', () => {
    expect(lowered("export const parts = (text) => text.split(/(?<=[/-])(?![/-])|(?=[.?#&=_~%+,;])/);", 'safari15')).toBe(true);
    expect(lowered('export const lone = /[\\uD800-\\uDBFF](?![\\uDC00-\\uDFFF])|(?<![\\uD800-\\uDBFF])[\\uDC00-\\uDFFF]/g;', 'safari15')).toBe(true);
    expect(lowered("export const parts = (text) => text.split('/');", 'safari15')).toBe(false);
    expect(laterCalls('export const last = (items) => items.filter(Boolean).at(-1);')).toEqual(['Array.prototype.at, String.prototype.at (15.4)']);
    // In a comment it is not a call.
    expect(laterCalls('// Not .at(-1): Safari has it only from 15.4.\nexport const last = (items) => items[items.length - 1];')).toEqual([]);
  });

  it('the check sees showModal, the call confirmDialog made with no guard, and allows it after a test for it (R1-PAGE-2)', () => {
    expect(laterCalls("export const ask = (dialog) => { document.body.append(dialog); dialog.showModal(); };")).toEqual(['HTMLDialogElement showModal (15.4)']);
    expect(laterCalls("export const ask = (dialog) => { if (typeof dialog.showModal !== 'function') return false; dialog.showModal(); return true; };")).toEqual([]);
    // A test for another built-in is not a guard for it.
    expect(laterCalls("export const ask = (dialog) => { if (typeof dialog.close !== 'function') return; dialog.showModal(); };")).toEqual(['HTMLDialogElement showModal (15.4)']);
    expect(laterCalls('export const id = () => crypto.randomUUID();')).toEqual(['crypto.randomUUID (15.4)']);
    expect(laterCalls('export const send = (form) => form.requestSubmit();')).toEqual(['HTMLFormElement requestSubmit (16.0)']);
    expect(laterCalls("export const late = () => fetch('/', { signal: AbortSignal.timeout(5000) });")).toEqual(['AbortSignal.timeout (16.0)']);
    expect(laterCalls('export const swap = (items) => items.with(0, 1);')).toEqual(['Array.prototype.with (16.0)']);
    expect(laterCalls("export const starts = (text) => text.startsWith('a') || text.endsWith('b');")).toEqual([]);
  });
});

describe('the dashboard\'s confirmation on Safari before 15.4, which has no HTMLDialogElement (R1-PAGE-2)', () => {
  interface Dom {
    confirmDialog(options: { title: string; body: string; confirmLabel: string; danger?: boolean }): Promise<boolean>;
  }
  const dom = async (): Promise<Dom> => (await import(join(JS, 'dashboard/dom.js'))) as Dom;
  const ASK = { title: 'Delete this cover?', body: 'Pages whose meta tags name it will show no image. This cannot be undone.', confirmLabel: 'Delete' };

  /** A page whose <dialog> is a plain element (fake-dom has no showModal, as iOS 15.0 to 15.3), and window.confirm answering `answer`. */
  function page(answer: boolean) {
    const fake = new FakePage('<!doctype html><html><body><main id="app"></main></body></html>', 'https://linktocard.com/dashboard#ai');
    const body = fake.document.querySelector('body')!;
    const confirm = vi.fn((_text: string) => answer);
    vi.stubGlobal('document', Object.assign(fake.document, { body }));
    vi.stubGlobal('window', Object.assign(fake.window, { confirm }));
    return { fake, body, confirm };
  }
  afterEach(() => vi.unstubAllGlobals());

  it('asks with the browser\'s own confirm, the same title and body, and puts no element in the page; OK goes ahead, Cancel does not', async () => {
    const { confirmDialog } = await dom();
    for (const answer of [true, false]) {
      const { body, confirm } = page(answer);
      await expect(confirmDialog(ASK)).resolves.toBe(answer);
      expect(confirm.mock.calls).toEqual([[`${ASK.title}\n\n${ASK.body}`]]);
      expect(body.querySelectorAll('dialog')).toEqual([]);
    }
  });

  it('a browser with showModal gets the dialog, as before, and no window.confirm', async () => {
    const { confirmDialog } = await dom();
    const { fake, body, confirm } = page(true);
    const shown: unknown[] = [];
    const create = fake.document.createElement;
    fake.document.createElement = (tag: string) => {
      const made = create(tag);
      if (tag === 'dialog') Object.assign(made, { showModal: () => shown.push(made), returnValue: '' });
      return made;
    };
    const asked = confirmDialog(ASK);
    const dialog = body.querySelector('dialog')!;
    expect(shown).toEqual([dialog]);
    expect(dialog.textContent).toContain(ASK.body);
    Object.assign(dialog, { returnValue: 'confirm' });
    await dialog.fire('close');
    await expect(asked).resolves.toBe(true);
    expect(body.querySelectorAll('dialog')).toEqual([]);
    expect(confirm).not.toHaveBeenCalled();
  });
});
