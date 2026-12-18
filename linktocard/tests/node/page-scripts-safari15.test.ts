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
//
// A guard covers a call only when it keeps that call from running where the built-in is missing (R2-FIX-2): at first
// one `typeof X.showModal !== "function"` anywhere in a script allowed every `.showModal(` in it, so a second dialog
// with no test of its own passed in dashboard/dom.js. Each call is now checked with esbuild itself (unguardedCalls).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';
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
 * there is one, names the method a guard may test (rule 8: nothing newer than Safari 15.0 without a guard): a call
 * `X.name(` is allowed only where `typeof X.name !== "function"` (or `=== "function"`), for the same X, keeps it from
 * running when the method is missing (unguardedCalls).
 */
const LATER_METHODS: Array<[RegExp, string, string?]> = [
  [/\.at\(/, 'Array.prototype.at, String.prototype.at (15.4)'],
  [/\.showModal\(/, 'HTMLDialogElement showModal (15.4)', 'showModal'],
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

const PRINT = { loader: 'js', format: 'esm', target: 'esnext', logLevel: 'silent', legalComments: 'none' } as const;
const literal = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The calls `X.name(` in `code` (esbuild's output) that can run when the method is missing, as `X.name(`; a call on an
 * expression no guard can name (`h('dialog').showModal()`, `items[0].showModal()`) is always one (R2-FIX-2).
 *
 * For each object X that is called, every test `typeof X.name !== "function"` is replaced with what it gives when the
 * method is missing (true; `=== "function"` gives false), each call on X is renamed to a mark, and esbuild's syntax
 * minifier drops the code that can then no longer run: what follows a return, a throw or a continue in the same block,
 * and the branch of an if or a ?: that is not taken. A mark that is still there is a call that no test of its own keeps
 * back: one before the test, in another function, past a test whose branch goes on, inside a branch the test does not
 * cover, or behind a test of another object. The mark is on the method, so it stays when esbuild puts a variable used
 * once in its place.
 */
function unguardedCalls(code: string, name: string): string[] {
  const call = new RegExp(`\\??\\.${name}\\(`, 'g');
  const receivers = [...code.matchAll(call)].map((found) => /(?<![\w$.#\])?])[\w$]+(?:\.[\w$]+)*$/.exec(code.slice(0, found.index))?.[0] ?? '');
  const mark = `${name}__unguarded(`;
  return [...new Set(receivers)].filter((receiver) => {
    if (!receiver) return true;
    const object = literal(receiver);
    const tested = code
      .replace(new RegExp(`typeof ${object}\\.${name} (!==?|===?) "function"`, 'g'), (_test, operator: string) => (operator.startsWith('!') ? 'true' : 'false'))
      .replace(new RegExp(`(?<![\\w$.#])${object}(\\??\\.)${name}\\(`, 'g'), (_call, dot: string) => `${receiver}${dot}${mark}`);
    return transformSync(tested, { ...PRINT, minifySyntax: true, treeShaking: false }).code.includes(`.${mark}`);
  }).map((receiver) => `${receiver || '…'}.${name}(`);
}

/** The `.showModal(` calls of a script that no guard keeps back, by the object they are called on. */
const unguardedDialogs = (source: string): string[] => unguardedCalls(transformSync(source, PRINT).code, 'showModal');

/** The calls of LATER_METHODS in a script that no guard keeps back; comments are left out (the file read as it is). */
function laterCalls(source: string): string[] {
  const code = transformSync(source, PRINT).code;
  return LATER_METHODS.filter(([pattern, , guarded]) => pattern.test(code) && (!guarded || unguardedCalls(code, guarded).length > 0)).map(([, what]) => what);
}

/** The index just past the string or template literal that starts at `index` (a template's `${…}` skipped whole). */
function pastLiteral(code: string, index: number): number {
  const quote = code[index];
  for (let at = index + 1; at < code.length; at += 1) {
    if (code[at] === '\\') at += 1;
    else if (quote === '`' && code[at] === '$' && code[at + 1] === '{') at = pastBracket(code, at + 1) - 1;
    else if (code[at] === quote) return at + 1;
  }
  throw new Error(`an unclosed ${quote} at ${index}`);
}

/** The index just past the bracket that closes the one at `index`, strings and template literals skipped. */
function pastBracket(code: string, index: number): number {
  let depth = 0;
  for (let at = index; at < code.length; ) {
    const char = code[at]!;
    if (char === '"' || char === "'" || char === '`') {
      at = pastLiteral(code, at);
      continue;
    }
    if ('([{'.includes(char)) depth += 1;
    else if (')]}'.includes(char) && (depth -= 1) === 0) return at + 1;
    at += 1;
  }
  throw new Error(`an unclosed bracket at ${index}`);
}

/** The top-level properties of the object literal whose `{` is at `index`, as their source text. */
function properties(code: string, index: number): string[] {
  const end = pastBracket(code, index) - 1;
  const parts: string[] = [];
  let from = index + 1;
  for (let at = index + 1; at < end; ) {
    const char = code[at]!;
    if (char === '"' || char === "'" || char === '`') at = pastLiteral(code, at);
    else if ('([{'.includes(char)) at = pastBracket(code, at);
    else {
      if (char === ',') {
        parts.push(code.slice(from, at).trim());
        from = at + 1;
      }
      at += 1;
    }
  }
  parts.push(code.slice(from, end).trim());
  return parts.filter(Boolean);
}

/**
 * Each `confirmDialog({ … })` call of a script (comments left out, esbuild's print): where it is, and the words of its
 * own top-level confirmLabel, a string or template literal, without the template's `${…}` parts; '' when the call has
 * none, an empty one, or one that is not a literal. The <dialog>'s confirm button shows that label (dashboard/dom.js).
 */
function confirmations(source: string): Array<{ at: number; label: string }> {
  const code = transformSync(source, PRINT).code;
  return [...code.matchAll(/\bconfirmDialog\(\{/g)].map((found) => {
    const value = properties(code, found.index + 'confirmDialog('.length).find((part) => /^confirmLabel\s*:/.test(part))?.replace(/^confirmLabel\s*:\s*/, '') ?? '';
    if (/^"(?:[^"\\]|\\.)*"$/.test(value)) return { at: found.index, label: JSON.parse(value) as string };
    if (/^`[\s\S]*`$/.test(value)) return { at: found.index, label: value.slice(1, -1).replace(/\$\{[^}]*\}/g, '') };
    return { at: found.index, label: '' };
  });
}

describe('page scripts parse and run on Safari 15 and iOS 15 (D1-PAID-2, D2-PAGE-4, R1-PAGE-2)', () => {
  const scripts = pageScripts(JS);

  it('finds the scripts of the paid tools and of the link preview pages among them', () => {
    for (const file of ['ai-tools.js', 'ai-cover.js', 'ai-qr.js', 'ai-bulk.js', 'ai-game.js', 'ai-clothing.js', 'site.js', 'session.js', 'dashboard.js', 'dashboard/ai.js', 'dashboard/dom.js', 'og-checker.js', 'og-platform.js']) expect(scripts, file).toContain(file);
  });

  it('session.js, the one classic script (every page loads it in <head> without type="module"), parses as a script, and its 10-second limit is a timer, not AbortSignal.timeout (16.0)', () => {
    const source = readFileSync(join(JS, 'session.js'), 'utf8');
    expect(() => new Script(source)).not.toThrow();
    expect(lowered(source, 'safari15')).toBe(false);
    expect(source).toContain('new AbortController()');
    expect(laterCalls(source)).toEqual([]);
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

  it('a guard covers only the calls it keeps from running: a second dialog with no test of its own is seen (R2-FIX-2)', () => {
    const domSource = readFileSync(join(JS, 'dashboard/dom.js'), 'utf8');
    // The review's mutant: a later dialog in dashboard/dom.js with no test of its own, beside confirmDialog's guarded call.
    const notice = "\nexport function noticeDialog(text) {\n  const dialog = h('dialog', { class: 'modal' }, h('p', {}, text));\n  document.body.append(dialog);\n  dialog.showModal();\n}\n";
    expect(laterCalls(domSource)).toEqual([]);
    expect(laterCalls(domSource + notice)).toEqual(['HTMLDialogElement showModal (15.4)']);
    expect(unguardedDialogs(domSource + notice)).toEqual(['dialog.showModal(']);
    const seen: Record<string, [string, string[]]> = {
      'before its test': ["export const ask = (dialog) => { dialog.showModal(); if (typeof dialog.showModal !== 'function') return false; return true; };", ['dialog.showModal(']],
      'in another function than its test': ["export const has = (dialog) => { if (typeof dialog.showModal !== 'function') return false; return true; };\nexport const ask = (dialog) => { dialog.showModal(); };", ['dialog.showModal(']],
      'past a test whose branch goes on': ["export const ask = (dialog) => { if (typeof dialog.showModal !== 'function') { console.warn('no dialog'); } dialog.showModal(); };", ['dialog.showModal(']],
      'outside the branch that holds its test': ["export const ask = (dialog, ready) => { if (ready) { if (typeof dialog.showModal !== 'function') return; } dialog.showModal(); };", ['dialog.showModal(']],
      'behind a test of another object': ["export const ask = (dialog, other) => { if (typeof other.showModal !== 'function') return; dialog.showModal(); };", ['dialog.showModal(']],
      'of a variable used once, which esbuild puts in its place': ["export const ask = (dialog) => { if (typeof dialog.showModal !== 'function') return; dialog.showModal(); };\nexport const notice = (text) => { const dialog = make(text); dialog.showModal(); };", ['dialog.showModal(']],
      'on an expression no test can name': ["export const ask = (dialog) => { if (typeof dialog.showModal !== 'function') return; make().showModal(); };", ['….showModal(']],
    };
    for (const [where, [source, calls]] of Object.entries(seen)) {
      expect(unguardedDialogs(source), where).toEqual(calls);
      expect(laterCalls(source), where).toEqual(['HTMLDialogElement showModal (15.4)']);
    }
    const allowed: Record<string, string> = {
      'after a test that returns': "export const ask = (dialog) => { if (typeof dialog.showModal !== 'function') return false; dialog.showModal(); return true; };",
      'after a test that throws': "export const ask = (box) => { if (typeof box.showModal !== 'function') throw new Error('no dialog'); box.showModal(); };",
      'in the else branch of its test': "export const ask = (dialog) => { if (typeof dialog.showModal !== 'function') { console.warn('no dialog'); } else { dialog.showModal(); } };",
      'inside a test that it is a function': "export const ask = (dialog) => { if (typeof dialog.showModal === 'function') dialog.showModal(); };",
      'after a test that goes on with the next item': "export const ask = (dialogs) => { for (const dialog of dialogs) { if (typeof dialog.showModal !== 'function') continue; dialog.showModal(); } };",
      'in the other arm of a ?:': "export const ask = (dialog) => (typeof dialog.showModal !== 'function' ? false : (dialog.showModal(), true));",
      'on a property path, with ?.': "export const ask = (els) => { if (typeof els.dialog.showModal !== 'function') return; els.dialog?.showModal(); };",
      'two dialogs, each behind its own test': "export const a = (dialog) => { if (typeof dialog.showModal !== 'function') return; dialog.showModal(); };\nexport const b = (dialog) => { if (typeof dialog.showModal !== 'function') return; document.body.append(dialog); dialog.showModal(); };",
    };
    for (const [where, source] of Object.entries(allowed)) {
      expect(unguardedDialogs(source), where).toEqual([]);
      expect(laterCalls(source), where).toEqual([]);
    }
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

  it('asks with the browser\'s own confirm, the title and the body and nothing else (W2), and puts no element in the page; OK goes ahead, Cancel does not', async () => {
    const { confirmDialog } = await dom();
    for (const answer of [true, false]) {
      const { body, confirm } = page(answer);
      await expect(confirmDialog(ASK)).resolves.toBe(answer);
      expect(confirm.mock.calls).toEqual([[`${ASK.title}\n\n${ASK.body}`]]);
      expect(body.querySelectorAll('dialog')).toEqual([]);
    }
    // The text is the title and the body only: the confirm button's label is not in it (the owner's decision, W2).
    const { confirm } = page(true);
    await confirmDialog({ ...ASK, confirmLabel: 'Delete preset' });
    expect(confirm.mock.calls[0]![0]).not.toContain('Delete preset');
    expect(confirm.mock.calls[0]![0].split('\n\n')).toEqual([ASK.title, ASK.body]);
  });

  it('the batch question, the same in every browser: "Stop the documents still waiting in this batch?" (W1), and under the browser\'s confirm its title and body only (W2); OK stops them, Cancel lets the batch go on', async () => {
    // The arguments bulk.js's cancelBatch passes, read from the script, so the test follows the question it asks.
    const bulk = readFileSync(join(JS, 'dashboard/bulk.js'), 'utf8');
    const asked = /async function cancelBatch\([\s\S]*?confirmDialog\(\{\s*title: '([^']+)',\s*body: '([^']+)',\s*confirmLabel: '([^']+)',?\s*\}\)/.exec(bulk);
    expect(asked, 'cancelBatch asks with three literal strings').not.toBeNull();
    const [, title, body, confirmLabel] = asked!;
    expect(title).toBe('Stop the documents still waiting in this batch?');
    expect(body).toBe('The documents still waiting are not made and not counted. The ones already made stay, and stay counted.');
    expect(confirmLabel).toBe('Cancel the rest');
    // Its toast is unchanged.
    expect(bulk).toContain("toast('The rest of the batch is cancelled.');");
    const { confirmDialog } = await dom();
    for (const answer of [true, false]) {
      const { confirm } = page(answer);
      // OK resolves true, so cancelBatch posts the cancel; the browser's Cancel resolves false and the batch goes on.
      await expect(confirmDialog({ title, body, confirmLabel })).resolves.toBe(answer);
      expect(confirm.mock.calls).toEqual([[`${title}\n\n${body}`]]);
      expect(confirm.mock.calls[0]![0]).toBe('Stop the documents still waiting in this batch?\n\nThe documents still waiting are not made and not counted. The ones already made stay, and stay counted.');
    }
  });

  it('every confirmation in the page scripts passes its own non-empty confirm label, which the <dialog>\'s confirm button shows', () => {
    const scripts = pageScripts(JS).filter((file) => file !== 'dashboard/dom.js');
    const asks = scripts.flatMap((file) => confirmations(readFileSync(join(JS, file), 'utf8')).map((ask) => ({ file, ...ask })));
    expect(asks.length).toBeGreaterThanOrEqual(13);
    for (const { file, at, label } of asks) expect(label, `${file}, the confirmation at character ${at}`).toMatch(/\S/);
    // The check reads each call's own top-level confirmLabel: one missing, empty, or only inside another object is seen.
    const seen: Record<string, string> = {
      'with its label': "await confirmDialog({ title: 'Delete it?', body: 'Gone for good.', confirmLabel: 'Delete' });",
      'with a template label': 'await confirmDialog({ title: `Switch to ${plan.name}?`, body: x, confirmLabel: `Switch to ${plan.name}` });',
      'with no label': "await confirmDialog({ title: 'Delete it?', body: 'Gone for good.' });",
      'with an empty label': "await confirmDialog({ title: 'Delete it?', body: 'Gone for good.', confirmLabel: '' });",
      'with a label only inside another object': "await confirmDialog({ title: 'Delete it?', body: words({ confirmLabel: 'Delete' }) });",
      'with a label that is not a literal': "await confirmDialog({ title: 'Delete it?', body: 'Gone for good.', confirmLabel: label });",
    };
    expect(Object.fromEntries(Object.entries(seen).map(([what, source]) => [what, confirmations(source)[0]?.label ?? null]))).toEqual({
      'with its label': 'Delete',
      'with a template label': 'Switch to ',
      'with no label': '',
      'with an empty label': '',
      'with a label only inside another object': '',
      'with a label that is not a literal': '',
    });
    // Two calls in one script, the first with no label and a label elsewhere in the file: the first is still seen.
    expect(confirmations("await confirmDialog({ title: 'A?', body: 'a' });\nconst x = { confirmLabel: 'B' };\nawait confirmDialog({ title: 'C?', body: 'c', confirmLabel: 'C' });").map((ask) => ask.label)).toEqual(['', 'C']);
  });

  it('a browser with showModal gets the dialog, as before: its title, body, Cancel and the confirm button\'s label, and no window.confirm', async () => {
    const { confirmDialog } = await dom();
    for (const [ask, answer, confirmed] of [
      [ASK, 'confirm', true],
      [ASK, 'cancel', false],
      [{ title: 'Stop the documents still waiting in this batch?', body: 'The documents still waiting are not made and not counted. The ones already made stay, and stay counted.', confirmLabel: 'Cancel the rest' }, 'confirm', true],
      [{ ...ASK, danger: false, confirmLabel: 'Continue to checkout' }, '', false],
    ] as const) {
      const { fake, body, confirm } = page(true);
      const shown: unknown[] = [];
      const create = fake.document.createElement;
      fake.document.createElement = (tag: string) => {
        const made = create(tag);
        if (tag === 'dialog') Object.assign(made, { showModal: () => shown.push(made), returnValue: '' });
        return made;
      };
      const asked = confirmDialog(ask);
      const dialog = body.querySelector('dialog')!;
      expect(shown).toEqual([dialog]);
      expect(dialog.className).toBe('modal');
      expect(dialog.getAttribute('aria-labelledby')).toBe('confirm-title');
      expect(dialog.querySelector('form')!.getAttribute('method')).toBe('dialog');
      expect(dialog.querySelector('.modal-header h2#confirm-title')!.textContent).toBe(ask.title);
      expect(dialog.querySelector('.modal-body p')!.textContent).toBe(ask.body);
      const buttons = dialog.querySelectorAll('.modal-footer button');
      expect(buttons.map((each) => [each.textContent, each.className, each.getAttribute('type'), each.value, each.hasAttribute('autofocus')])).toEqual([
        ['Cancel', 'btn btn-secondary', 'submit', 'cancel', true],
        [ask.confirmLabel, 'danger' in ask && ask.danger === false ? 'btn btn-primary' : 'btn btn-danger', 'submit', 'confirm', false],
      ]);
      // Nothing else is in it: the title, the body and the two buttons.
      expect(dialog.textContent).toBe(`${ask.title}${ask.body}Cancel${ask.confirmLabel}`);
      Object.assign(dialog, { returnValue: answer });
      await dialog.fire('close');
      await expect(asked).resolves.toBe(confirmed);
      expect(body.querySelectorAll('dialog')).toEqual([]);
      expect(confirm).not.toHaveBeenCalled();
      vi.unstubAllGlobals();
    }
  });
});
