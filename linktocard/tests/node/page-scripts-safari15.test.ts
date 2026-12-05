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
// methods, so the methods Safari added after 15.0 are looked for by name (LATER_METHODS): Array.prototype.at, which
// Safari has from 15.4, stopped the bulk covers page's newest cover on iOS 15.0 to 15.3 (ai-bulk.js, D2-PAGE-4).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';
import { describe, expect, it } from 'vitest';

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
 * TypeError (or a ReferenceError) on the browsers this file is for, which no syntax check sees.
 */
const LATER_METHODS: Array<[RegExp, string]> = [
  [/\.at\(/, 'Array.prototype.at, String.prototype.at (15.4)'],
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

/** The calls of LATER_METHODS in a script, as "line: what"; comments are left out (a minifier-free file, read as it is). */
function laterCalls(source: string): string[] {
  const code = transformSync(source, { loader: 'js', format: 'esm', target: 'esnext', logLevel: 'silent', legalComments: 'none' }).code;
  return LATER_METHODS.filter(([pattern]) => pattern.test(code)).map(([, what]) => what);
}

describe('page scripts parse and run on Safari 15 and iOS 15 (D1-PAID-2, D2-PAGE-4)', () => {
  const scripts = pageScripts(JS);

  it('finds the scripts of the paid tools and of the link preview pages among them', () => {
    for (const file of ['ai-tools.js', 'ai-cover.js', 'ai-qr.js', 'ai-bulk.js', 'site.js', 'dashboard.js', 'dashboard/ai.js', 'og-checker.js', 'og-platform.js']) expect(scripts, file).toContain(file);
  });

  for (const target of ['safari15', 'ios15']) {
    it(`no script uses syntax ${target} lacks`, () => {
      const failing = scripts.filter((file) => lowered(readFileSync(join(JS, file), 'utf8'), target)).sort();
      expect(failing).toEqual([]);
    });
  }

  it('no script calls a built-in method Safari added after 15.0', () => {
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
});
