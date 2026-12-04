// Every page script parses on Safari 15 (all of iOS 15, the last iOS of the iPhone 6s, 7 and SE (1st gen)) and on
// Safari 16.0 to 16.3. The site serves site/public/assets/js as it is (scripts/build-site.ts only applies feature blocks
// and ?v= hashes), so syntax those browsers lack is an early SyntaxError: the module fails, and every module that
// imports it fails with it. ai-tools.js had a regular expression with a lookbehind (linkParts, D1-PAID-2 of the review
// of a725d25), which stopped the paid cover and QR tools, the bulk covers page and the dashboard's AI tab there.
//
// esbuild (a devDependency) lowers, for a target, exactly the syntax that target lacks; a regular expression it cannot
// lower becomes new RegExp(...), which turns a parse error into a run-time one. So a script whose output for safari15
// (or ios15) differs from its output for esnext uses syntax Safari 15 cannot parse.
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
 * Scripts known to need more than Safari 15, each with why it is not fixed here. og-checker.js (the free link preview
 * checker) has had a lookbehind in LONE_SURROGATE since e5a8c34, before this branch; it loads on its own page only, not
 * on any page that sells an image. Once it is fixed, this test fails until it leaves this list.
 */
const KNOWN: Record<string, string> = { 'og-checker.js': 'LONE_SURROGATE uses a lookbehind (free page, outside the paid tools)' };

const lowered = (source: string, target: string): boolean =>
  transformSync(source, { loader: 'js', format: 'esm', target: 'esnext', logLevel: 'silent' }).code !== transformSync(source, { loader: 'js', format: 'esm', target, logLevel: 'silent' }).code;

describe('page scripts parse on Safari 15 and iOS 15 (D1-PAID-2)', () => {
  const scripts = pageScripts(JS);

  it('finds the scripts of the paid tools among them', () => {
    for (const file of ['ai-tools.js', 'ai-cover.js', 'ai-qr.js', 'ai-bulk.js', 'site.js', 'dashboard.js', 'dashboard/ai.js']) expect(scripts, file).toContain(file);
  });

  for (const target of ['safari15', 'ios15']) {
    it(`no script uses syntax ${target} lacks, but the ones listed with a reason`, () => {
      const failing = scripts.filter((file) => lowered(readFileSync(join(JS, file), 'utf8'), target)).sort();
      expect(failing).toEqual(Object.keys(KNOWN).sort());
    });
  }

  it('the check sees a lookbehind, the syntax linkParts had', () => {
    expect(lowered("export const parts = (text) => text.split(/(?<=[/-])(?![/-])|(?=[.?#&=_~%+,;])/);", 'safari15')).toBe(true);
    expect(lowered("export const parts = (text) => text.split('/');", 'safari15')).toBe(false);
  });
});
