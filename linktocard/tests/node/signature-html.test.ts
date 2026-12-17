// The HTML engine of the email signature tool (spec section 5, lane 2a): site/src-browser/signature-html.ts, bundled
// by scripts/build-browser-bundles.mts into assets/js/vendor/signature-html.js. As in client-pdf.test.ts, the bundle
// is built here and every test runs on it exactly as a browser gets it.
//
// Fixtures (tests/node/fixtures/signature/html/) are all written by hand for these tests: five signatures in the style
// of the measured generator outputs, a Word-style file, and the spec's hostile sample. Spec 8.3 lists what is checked:
// the bundle, Safari 15, the caps, the sanitiser on malicious input (three assertions per case: no forbidden string,
// only allow-listed names, a fixed point), the loss invariant, the preview form, weigh, inspect, the six tree steps,
// decodeHtmlBytes and looksLikeHtmlSource.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { ChildNode, Element } from 'domhandler';
import { parseDocument } from 'htmlparser2';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SIGNATURE } from '../../src/config';
import { BROWSER_BUNDLES, bundleBrowserCode, type BundleResult } from '../../scripts/build-browser-bundles.mts';
import type * as EngineModule from '../../site/src-browser/signature-html';

type Engine = typeof EngineModule;
type Sanitized = EngineModule.Sanitized;
type SNode = EngineModule.SNode;

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const FIXTURES = join(ROOT, 'tests/node/fixtures/signature/html');
const FIXTURE_NAMES = readdirSync(FIXTURES).filter((name) => /\.html?$/.test(name)).sort();
const fixture = (name: string): string => readFileSync(join(FIXTURES, name), 'utf8');
const LIMITS = SIGNATURE;
/** W-B41, passed in by the page (the bundle holds no wording). */
const MARKER = '[Put your picture here]';

const BUNDLE = BROWSER_BUNDLES.find((bundle) => bundle.out.endsWith('/signature-html.js'))!;
const scratch = mkdtempSync(join(tmpdir(), 'ltc-signature-html-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

let built: BundleResult;
let engine: Engine;
beforeAll(async () => {
  built = await bundleBrowserCode(BUNDLE);
  const out = join(scratch, 'signature-html.js');
  writeFileSync(out, built.code);
  engine = (await import(pathToFileURL(out).href)) as Engine;
});

const clean = (html: string, marker = MARKER): Sanitized => engine.sanitize(html, LIMITS, { pictureMarker: marker });
const cleaned = (html: string): string => engine.serialize(clean(html));

/* ------------------------------------------------------------------ allow-lists, written out again for the checks */

const KEPT_TAGS = new Set('table thead tbody tfoot tr td th caption colgroup col div p span a img br hr b strong i em u s strike sub sup small big font center h1 h2 h3 h4 h5 h6 ul ol li blockquote pre'.split(' '));
const GLOBAL_ATTRS = new Set('style width height border cellpadding cellspacing colspan rowspan align valign dir nowrap bgcolor role class lang title'.split(' '));
const OWN_ATTRS: Record<string, string[]> = { a: ['href', 'target', 'rel'], img: ['src', 'alt'], font: ['color', 'face', 'size'] };
const PREVIEW_ATTRS = new Set(['tabindex']);

/** Every tag and attribute name of `html` (parsed again) is on the allow-list; returns the elements for more checks. */
function allowListed(html: string, preview = false): Element[] {
  const elements: Element[] = [];
  const doc = parseDocument(html, { decodeEntities: true, lowerCaseTags: true, lowerCaseAttributeNames: true });
  const walk = (nodes: ChildNode[], top: boolean): void => {
    nodes.forEach((node, index) => {
      const type = node.type as string;
      if (type === 'comment' || type === 'directive' || type === 'cdata') throw new Error(`a ${type} was written`);
      if (type !== 'tag' && type !== 'script' && type !== 'style') return;
      const element = node as Element;
      if (element.name === 'style') {
        expect(top && index === 0, 'the one <style> comes first').toBe(true);
        expect(Object.keys(element.attribs)).toEqual([]);
        return;
      }
      expect(KEPT_TAGS.has(element.name), element.name).toBe(true);
      for (const key of Object.keys(element.attribs)) {
        const ok = GLOBAL_ATTRS.has(key) || (OWN_ATTRS[element.name] ?? []).includes(key) || (preview && element.name === 'a' && PREVIEW_ATTRS.has(key));
        expect(ok, `${element.name} ${key}`).toBe(true);
      }
      elements.push(element);
      walk(element.children, false);
    });
  };
  walk(doc.children, true);
  return elements;
}

const FORBIDDEN = ['<script', '<iframe', '<object', '<embed', '<form', '<input', '<button', '<textarea', '<svg', '<math', '<meta', '<base', '<link', '<!--', 'srcdoc', 'javascript:', 'vbscript:', 'file:', 'url(', 'expression(', '@import'];

/** The three assertions of 8.3 on serialize(sanitize(input)), then the loss invariant. */
function checkSafe(input: string): { s: Sanitized; out: string } {
  const s = clean(input);
  const out = engine.serialize(s);
  const lower = out.toLowerCase();
  for (const needle of FORBIDDEN) expect(lower, `${needle} in ${out}`).not.toContain(needle);
  expect(out).not.toMatch(/\son[a-z]+=/i);
  const styles = [s.css, ...allowListed(out).map((element) => element.attribs.style ?? '')];
  for (const style of styles) expect(style, 'a backslash inside a style').not.toContain('\\');
  expect(engine.serialize(clean(out)), 'sanitising the output again gives the same string').toBe(out);
  checkLoss(input, s);
  return { s, out };
}

/** Words of a text, as a multiset (U+FFFC, the mark of a picture, is not a word). */
function wordCounts(...texts: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const text of texts) for (const word of text.replace(/\uFFFC/g, '').split(/\s+/)) if (word !== '') counts.set(word, (counts.get(word) ?? 0) + 1);
  return counts;
}

/** 5.2: words(readableText(input)) = words(textOf(cleaned)) - words(inserted) + words(lostText). */
function checkLoss(input: string, s: Sanitized): void {
  if (s.report.lostTextTotal > 50) return;
  const expected = wordCounts(engine.textOf(s.tree), ...s.report.lostText);
  for (const [word, count] of wordCounts(...s.report.inserted)) {
    const left = (expected.get(word) ?? 0) - count;
    if (left === 0) expected.delete(word);
    else expected.set(word, left);
  }
  const sorted = (map: Map<string, number>): Array<[string, number]> => [...map].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  expect(sorted(wordCounts(engine.readableText(input)))).toEqual(sorted(expected));
}

/* ------------------------------------------------------------------ the bundle */

/** The patterns of LATER_METHODS in tests/node/page-scripts-safari15.test.ts (checked below to still be there). */
const LATER_METHODS: RegExp[] = [
  /\.at\(/, /\.showModal\(/, /\bcrypto\.randomUUID\(/, /\bBroadcastChannel\b/, /\.requestSubmit\(/, /\bAbortSignal\.timeout\(/, /\.with\(/,
  /\b(?:Compression|Decompression)Stream\b/, /\bURL\.canParse\(/, /\bAbortSignal\.any\(/, /\bstructuredClone\(/, /\bObject\.hasOwn\(/,
  /\.findLast(?:Index)?\(/, /\.to(?:Sorted|Reversed|Spliced)\(/, /\.(?:isWellFormed|toWellFormed)\(/, /\bArray\.fromAsync\(/,
  /\b(?:Object|Map)\.groupBy\(/, /\bPromise\.withResolvers\(/,
];

describe('the bundle (assets/js/vendor/signature-html.js)', () => {
  it('is htmlparser2 12.0.0 and its dependencies, each with its licence text in the banner', () => {
    expect(built.packages.map((pkg) => `${pkg.name}@${pkg.version}`)).toEqual(['domelementtype@3.0.0', 'domhandler@6.0.1', 'entities@8.1.0', 'htmlparser2@12.0.0']);
    const banner = built.code.slice(0, built.code.indexOf('*/') + 2);
    expect(banner.startsWith("/*! assets/js/vendor/signature-html.js: Link To Card's email signature tool: ")).toBe(true);
    for (const pkg of built.packages) {
      expect(banner).toContain(`${pkg.name} ${pkg.version}: ${pkg.license}`);
      const lines = pkg.licenseText.split(/\r?\n/).filter((line) => line.trim() !== '');
      expect(banner).toContain(lines[0]!.trim());
      expect(banner).toContain(lines[lines.length - 1]!.trim().replace(/\*\//g, '* /'));
    }
  });

  it('has no way to send data anywhere, no eval, no WebAssembly and no lookbehind', () => {
    const forbidden = /\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|importScripts|\beval\s*\(|new Function\s*\(|\bimport\s*\(|WebAssembly|\(\?<[=!]/;
    expect(built.code.match(forbidden)?.[0] ?? null).toBeNull();
    expect(built.code).not.toMatch(/(^|[;}\s])import\s*[{*"'\w]/m);
  });

  it('is under 96 KB (90 KB until round 2 added linkedTextOf, rel and the Word clean-up, spec-round2.md 3.5) and the same bytes on every build', async () => {
    expect(Buffer.byteLength(built.code)).toBeLessThan(96 * 1024);
    expect((await bundleBrowserCode(BUNDLE)).code).toBe(built.code);
  });

  it('carries no wording of the page and nothing of src/config.ts (only a type comes from there)', () => {
    expect(built.code).not.toContain(MARKER);
    expect(built.code).not.toContain('maxAttrTextChars:');
  });
});

describe('Safari 15', () => {
  it('works without Object.hasOwn: the guard of 5.2 is installed before htmlparser2 needs it', () => {
    // A fresh Node process with Object.hasOwn deleted imports a fresh copy of the bundle (the test runner itself
    // needs the method, so it cannot be deleted here). The same run with the guard switched off shows the fault.
    const run = (code: string, name: string): string => {
      const copy = join(scratch, name);
      writeFileSync(copy, code);
      const script = [
        'delete Object.hasOwn;',
        `const engine = await import(${JSON.stringify(pathToFileURL(copy).href)});`,
        'const guarded = typeof Object.hasOwn === "function";',
        'try {',
        `  const out = engine.serialize(engine.sanitize('<p class="x">a</p>', ${JSON.stringify(LIMITS)}));`,
        '  console.log(JSON.stringify({ guarded, out }));',
        '} catch (error) { console.log(JSON.stringify({ guarded, error: String(error.message) })); }',
      ].join('\n');
      const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' });
      expect(result.status, result.stderr).toBe(0);
      return result.stdout.trim();
    };
    expect(run(built.code, 'signature-html-safari15.js')).toBe(JSON.stringify({ guarded: true, out: '<p class="x">a</p>' }));
    const unguarded = built.code.replace('typeof Object.hasOwn!="function"', 'false');
    expect(unguarded).not.toBe(built.code);
    expect(run(unguarded, 'signature-html-unguarded.js')).toBe(JSON.stringify({ guarded: false, error: 'Object.hasOwn is not a function' }));
  });

  it('calls nothing newer than Safari 15.0 but the guarded Object.hasOwn', () => {
    const scan = readFileSync(join(ROOT, 'tests/node/page-scripts-safari15.test.ts'), 'utf8');
    for (const pattern of LATER_METHODS) expect(scan, pattern.source).toContain(pattern.source);
    const hits = LATER_METHODS.filter((pattern) => pattern.test(built.code)).map((pattern) => pattern.source);
    expect(hits).toEqual(['\\bObject\\.hasOwn\\(']);
    expect(built.code.match(/\bObject\.hasOwn\(/g)).toHaveLength(1);
    expect(built.code).toContain('typeof Object.hasOwn');
  });
});

/* ------------------------------------------------------------------ shape and limits */

const tooComplex = (html: string): string | null => {
  try {
    engine.sanitize(html, LIMITS);
    return null;
  } catch (error) {
    return (error as { code?: string }).code ?? String(error);
  }
};
const timed = <T>(run: () => T): { value: T; ms: number } => {
  const started = performance.now();
  const value = run();
  return { value, ms: performance.now() - started };
};

describe('shape and limits', () => {
  it('refuses 5 MB of nested <div> within 2 seconds', () => {
    const html = '<div>'.repeat(1_048_576);
    expect(html.length).toBe(5 * 1024 * 1024);
    const { value, ms } = timed(() => tooComplex(html));
    expect(value).toBe('too-complex');
    expect(ms).toBeLessThan(2000);
    console.log(`shape: 5 MB of nested <div> refused in ${Math.round(ms)} ms`);
  });

  it('refuses <div> nested 201 deep and passes 200; refuses 50,001 elements', () => {
    expect(engine.shape('<div>'.repeat(200))).toEqual({ maxDepth: 200, elements: 200 });
    expect(tooComplex('<div>'.repeat(200) + 'x')).toBeNull();
    expect(tooComplex('<div>'.repeat(201) + 'x')).toBe('too-complex');
    expect(engine.shape('<br>'.repeat(50_001))).toEqual({ maxDepth: 0, elements: 50_001 });
    expect(tooComplex('<br>'.repeat(50_000))).toBeNull();
    expect(tooComplex('<br>'.repeat(50_001))).toBe('too-complex');
  });

  it('measures as the parser nests: implied closes, void elements, closing tags', () => {
    expect(engine.shape('<p>a<p>b<p>c')).toEqual({ maxDepth: 1, elements: 3 });
    expect(engine.shape('<ul><li>a<li>b</ul><table><tr><td>x<td>y</table>')).toEqual({ maxDepth: 3, elements: 7 });
    expect(engine.shape('<span>'.repeat(300) + '</span>'.repeat(300)).maxDepth).toBe(300);
    expect(engine.shape('<div><span><b>x</div><i>y</i>')).toEqual({ maxDepth: 3, elements: 4 });
    expect(engine.shape('<svg><g/><g/></svg>')).toEqual({ maxDepth: 2, elements: 3 });
  });

  it('passes a 5 MB attribute, and cuts title and alt to maxAttrTextChars', () => {
    const big = 'a'.repeat(5_000_000);
    const out = cleaned(`<p title="${big}">x</p><img src="a.png" alt="${'b'.repeat(900)}">`);
    expect(out).toBe(`<p title="${'a'.repeat(LIMITS.maxAttrTextChars)}">x</p><img src="a.png" alt="${'b'.repeat(LIMITS.maxAttrTextChars)}">`);
    // A cut never splits a character made of two UTF-16 units.
    const emoji = cleaned(`<p title="${'a'.repeat(LIMITS.maxAttrTextChars - 1)}\u{1F600}">x</p>`);
    expect(emoji).toBe(`<p title="${'a'.repeat(LIMITS.maxAttrTextChars - 1)}">x</p>`);
  });

  it('finishes within 5 seconds on 1 MB of "/*", 300,000 declarations and 200,000 attributes', () => {
    const cases = [
      `<style>${'/*'.repeat(524_288)}</style><p>x</p>`,
      `<p style="${'color:red;'.repeat(300_000)}">x</p>`,
      `<p ${Array.from({ length: 200_000 }, (_, i) => `a${i}="1"`).join(' ')}>x</p>`,
    ];
    for (const html of cases) {
      const { value, ms } = timed(() => clean(html));
      expect(ms).toBeLessThan(5000);
      expect(engine.textOf(value.tree)).toBe('x');
    }
  });
});

/* ------------------------------------------------------------------ the sanitiser on malicious input */

describe('the sanitiser, on malicious input', () => {
  it('1. scripts, wherever they are', () => {
    expect(checkSafe('<script>alert(1)</script><p>after</p>').out).toBe('<p>after</p>');
    expect(checkSafe('<script src="https://evil.example/x.js"></script><p>x</p>').out).toBe('<p>x</p>');
    expect(checkSafe('<svg><script>alert(1)</script></svg><p>y</p>').out).toBe('<p>y</p>');
    expect(checkSafe('<p><b>unclosed <script>alert(1)</script> tail</p>').out).toBe('<p><b>unclosed  tail</b></p>');
    const split = checkSafe('<scr<script>ipt>alert(1)</scr</script>ipt>');
    expect(split.out).not.toContain('<scr');
  });

  it('2. event handlers, on kept and unknown elements, with odd spacing and case', () => {
    expect(checkSafe('<img src="logo.png" onerror="alert(1)">').out).toBe('<img src="logo.png">');
    expect(checkSafe('<body onload="alert(1)"><p>x</p></body>').out).toBe('<p>x</p>');
    expect(checkSafe('<a href="https://example.com/" onclick="alert(1)">x</a>').out).toBe('<a href="https://example.com/">x</a>');
    expect(checkSafe('<div onmouseover="alert(1)">x</div>').out).toBe('<div>x</div>');
    expect(checkSafe('<input onfocus="alert(1)" autofocus><p>y</p>').out).toBe('<p>y</p>');
    expect(checkSafe('<p ONERROR ="alert(1)">x</p>').out).toBe('<p>x</p>');
    expect(checkSafe('<p onerror\n="alert(1)">x</p>').out).toBe('<p>x</p>');
    expect(checkSafe('<div/onclick=1>x</div>').out).toBe('<div>x</div>');
    expect(checkSafe('<blink onclick="alert(1)" onfocus="x">x</blink>').out).toBe('x');
  });

  it('3. link addresses: only http, https, mailto and tel; url.href is written; the words of a refused link stay', () => {
    const refused: Array<[string, string]> = [
      ['javascript:alert(1)', 'javascript'],
      ['JaVaScRiPt:alert(1)', 'javascript'],
      ['&#106;avascript:alert(1)', 'javascript'],
      ['java&#x09;script:alert(1)', 'javascript'],
      ['java\nscript:alert(1)', 'javascript'],
      ['\u0001javascript:alert(1)', 'javascript'],
      ['vbscript:msgbox(1)', 'vbscript'],
      ['data:text/html,&lt;script&gt;alert(1)&lt;/script&gt;', 'data'],
      ['http://ok.example\\@evil.example/', 'http'],
      ['https://user:pass@example.com/', 'https'],
      ['mailto:a b', 'mailto'],
      ['tel:abc', 'tel'],
      ['sip:alex@example.com', 'sip'],
      ['skype:alex.example?call', 'skype'],
      ['callto:+15550100', 'callto'],
      ['sms:+15550100', 'sms'],
      ['#top', ''],
    ];
    for (const [href, scheme] of refused) {
      const { s, out } = checkSafe(`<a href="${href}">some words</a>`);
      expect(out, href).toBe('<a>some words</a>');
      expect(s.report.linksDropped, href).toEqual([{ text: 'some words', scheme }]);
    }
    const kept: Array<[string, string]> = [
      ['https:evil.example', 'https://evil.example/'],
      ['https://example.com/#a\u202Eb', 'https://example.com/#a%E2%80%AEb'],
      ['HTTPS://Example.COM/Path?q=1', 'https://example.com/Path?q=1'],
      ['mailto:a@b.co', 'mailto:a@b.co'],
      ['tel:+1 555 0100', 'tel:+1 555 0100'],
    ];
    for (const [href, written] of kept) {
      const { s, out } = checkSafe(`<a href="${href}" target="_BLANK">x</a>`);
      expect(out, href).toBe(`<a href="${written.replace(/&/g, '&amp;')}" target="_blank" rel="noopener">x</a>`);
      expect(s.report.linksDropped).toEqual([]);
    }
  });

  it('3. picture addresses: refused ones leave their alt text, a file: one leaves the marker', () => {
    const removed: Array<[string, string]> = [
      ['javascript:alert(1)', 'scheme'],
      ['data:text/html;base64,PHNjcmlwdD4=', 'bad-data'],
      ['data:image/svg+xml;base64,PHN2Zy8+', 'unsafe-type'],
      ['blob:https://example.com/0c1d', 'blob'],
      ['//evil.example/x.png', 'scheme'],
      ['/x.png', 'scheme'],
      ['..\\..\\x.png', 'scheme'],
      ['a\\..\\\\server\\share\\x.png', 'scheme'],
      ['../../x.png', 'scheme'],
      ['x.png?y', 'scheme'],
      ['x.png#y', 'scheme'],
      ['http://ok.example\\@evil.example/x.png', 'scheme'],
      ['', 'no-src'],
    ];
    for (const [src, reason] of removed) {
      const { s, out } = checkSafe(`<p><img src="${src}" alt="Company logo" width="64" height="32"></p>`);
      expect(out, src).toBe('<p>Company logo</p>');
      expect(s.report.inserted, src).toEqual(['Company logo']);
      expect(s.report.imagesRemoved, src).toEqual([{ reason, alt: 'Company logo', name: '', type: reason === 'unsafe-type' ? 'svg' : '', width: 64, height: 32 }]);
    }
    const file = checkSafe('<p><img src="file:///C:/Users/alex/logo.png" alt="Logo" width="80"></p>');
    expect(file.out).toBe(`<p>${MARKER}</p>`);
    expect(file.s.report.imagesRemoved).toEqual([{ reason: 'file', alt: 'Logo', name: 'logo.png', type: '', width: 80, height: null }]);
    expect(file.s.report.inserted).toEqual([MARKER]);
    // Without the marker a file: picture is treated like any other removed one.
    expect(engine.serialize(engine.sanitize('<p><img src="file:///C:/x/logo.png" alt="Logo"></p>', LIMITS))).toBe('<p>Logo</p>');

    expect(checkSafe('<img src="sig_files/image001.png" width="64" height="64">').out).toBe('<img src="sig_files/image001.png" width="64" height="64">');
    expect(checkSafe('<img src="cid:image001.png@01D0">').out).toBe('<img src="cid:image001.png@01D0">');
    const data = checkSafe('<img src="Data:Image/PNG;Base64,iVBORw0KGgo\r\n  AAAANSUhEUg==" alt="x">');
    expect(data.out).toBe('<img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==" alt="x">');
  });

  it('4. CSS: nothing can load, escapes cannot hide a keyword, no value can close a <style>', () => {
    const inline: string[] = [
      'background:url(https://evil.example/x.png)', 'list-style:url(x.png) inside', 'content:url(x.png)', 'cursor:url(x.cur),auto',
      'border-image:url(x.png) 30', 'width:expression(alert(1))', 'behavior:url(#default#VML)', '-moz-binding:url(x.xml#xss)',
      'background:\\75rl(x.png)', 'background:u\\rl(x.png)', 'background-image:image-set("x.png" 1x)', 'background:u/**/rl(x.png)',
      "font-family:'</style><script>alert(1)</script>'", 'src:url(x)', 'BEHAVIOR:x', 'color:red\u0001',
    ];
    for (const decl of inline) {
      const { s, out } = checkSafe(`<p style="${decl.replace(/"/g, '&quot;')};color:blue">x</p>`);
      expect(out, decl).toBe('<p style="color:blue">x</p>');
      expect(s.report.styleDropped, decl).toBeGreaterThan(0);
    }
    expect(clean('<p style="background:url(x.png);color:blue">x</p>').report.backgroundsDropped).toBe(1);
    expect(checkSafe('<p style="background:\'x;font-size:12px">x</p>').out).toBe('<p>x</p>');
    expect(checkSafe('<p style="width:calc(1px;color:blue">x</p>').out).toBe('<p>x</p>');

    const block = checkSafe(
      '<style>@import url(https://evil.example/a.css); @import "https://evil.example/b.css"; @font-face{font-family:x;src:url(https://evil.example/f.woff)}' +
        '@media screen{p{color:red}} p{color:green;background:url(x.png)} td { width : expression(alert(1)) ; color:#333 }</style><p>x</p>',
    );
    expect(block.s.css).toBe('p{color:green}td{color:#333}');
    expect({ ...block.s.report.atRules }).toEqual({ import: 2, 'font-face': 1, media: 1 });
    expect(checkSafe('<style><!-- p{color:red} --></style><p>x</p>').s.css).toBe('p{color:red}');
    expect(checkSafe('<style>b{x:"}i{color:green}</style><i>t</i>').s.css).toBe('');
    expect(checkSafe('<style>p{font-family:"</style><script>alert(1)</script>"}</style><p>x</p>').s.css).toBe('');
    expect(checkSafe('<style>p{color:red}</style><style>a\\:b{color:red} p::before{content:"x"} .a, .b{color:blue}</style><p>x</p>').s.css).toBe('p{color:red}p::before{content:"x"}.a, .b{color:blue}');
    expect(checkSafe(`<style>p{color:red}/* ${'x'.repeat(100)}</style><p>x</p>`).s.css).toBe('p{color:red}');
  });

  it('5. SVG, MathML and the known mutation shapes', () => {
    expect(checkSafe('<svg><a xlink:href="javascript:alert(1)"><text>svg link</text></a></svg><p>t</p>').out).toBe('<p>t</p>');
    checkSafe('<math><mtext><table><mglyph><style><!--</style><img title="--&gt;&lt;img src=1 onerror=alert(1)&gt;"></mglyph></table></mtext></math>');
    expect(checkSafe('<noscript><p title="</noscript><img src=x onerror=alert(1)>"></noscript><p>t</p>').out).toBe('<p>t</p>');
    expect(checkSafe('<xmp><img src=x onerror=alert(1)></xmp><p>t</p>').out).toBe('<p>t</p>');
    expect(checkSafe('<template><img src=x onerror=alert(1)></template><p>t</p>').out).toBe('<p>t</p>');
    expect(checkSafe('<title><img src=x onerror=alert(1)></title><p>t</p>').out).toBe('<p>t</p>');
    expect(checkSafe('<textarea></textarea><img src=x onerror=alert(1)></textarea><p>t</p>').out).toBe('<img src="x"><p>t</p>');
    expect(checkSafe('<form><form action="https://evil.example/"><input name="x"></form></form><p>t</p>').out).toBe('<div></div><p>t</p>');
  });

  it('6. refresh, base, stylesheets and imports in the head', () => {
    const { s, out } = checkSafe(
      '<meta http-equiv="refresh" content="0;url=https://evil.example/"><base href="https://evil.example/"><link rel="stylesheet" href="https://evil.example/a.css"><link rel="import" href="https://evil.example/a.html"><p>x</p>',
    );
    expect(out).toBe('<p>x</p>');
    expect({ ...s.report.dropped }).toEqual({ meta: 1, base: 1, link: 2 });
  });

  it('7. forms, frames, objects and embeds', () => {
    const cases = [
      '<form action="https://evil.example/"><button formaction="https://evil.example/">go</button></form>',
      '<iframe src="https://evil.example/"></iframe>', '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
      '<object data="https://evil.example/x.swf"></object>', '<embed src="https://evil.example/x.swf">',
      '<frameset><frame src="https://evil.example/"></frameset>', '<applet code="x.class"></applet>', '<portal src="https://evil.example/"></portal>',
    ];
    for (const html of cases) expect(checkSafe(`${html}<p>t</p>`).out, html).toMatch(/^(<div><\/div>)?<p>t<\/p>$/);
    expect(clean('<form action="x"><button>go</button></form>').report.lostText).toEqual(['go']);
  });

  it('8. DOM clobbering and prototype names', () => {
    const before = Object.keys(Object.prototype);
    const { s, out } = checkSafe(
      '<img src="a.png" id="location" name="cookie"><form id="forms" name="attributes"><p id="innerHTML" name="body">x</p></form>' +
        '<div id="documentElement" name="createElement">y</div><span id="querySelectorAll" name="__proto__">z</span>' +
        '<p constructor="1" __proto__="2" prototype="3" tostring="4" valueof="5" hasownproperty="6" style="constructor:1;color:red">a</p>' +
        '<constructor>b</constructor><prototype>d</prototype><tostring>e</tostring><valueof>f</valueof><hasownproperty>g</hasownproperty>' +
        '<__proto__>c</__proto__><div tostring="x"><unknown constructor="1" __proto__="1">h</unknown></div><p style="tostring:1;valueof:2;hasownproperty:3">i</p>',
    );
    expect(out).not.toMatch(/\s(id|name|constructor|__proto__|prototype|tostring|valueof|hasownproperty)=/i);
    expect(out).toContain('<p style="color:red">a</p>');
    expect(out).toContain('<p>i</p>');
    const counters = [s.report.dropped, s.report.unwrapped, s.report.renamed, s.report.atRules];
    for (const counter of counters) {
      expect(Object.getPrototypeOf(counter)).toBeNull();
      for (const value of Object.values(counter)) expect(typeof value).toBe('number');
    }
    expect(s.report.unwrapped.constructor).toBe(1);
    expect(s.report.unwrapped.tostring).toBe(1);
    expect(Object.keys(Object.prototype)).toEqual(before);
    expect(before).toEqual([]);
  });

  it('9. writing back: attribute values and text are escaped, U+00A0 is &nbsp;, the result is a fixed point', () => {
    const { out } = checkSafe('<p title="a &quot; b \' c ` d &lt; e &gt; f &amp; g &#x22; h\ni\u0000j\u00a0k">&lt;/td&gt; &lt;![CDATA[ x ]]&gt;&nbsp;y</p>');
    expect(out).toBe('<p title="a &quot; b \' c ` d &lt; e &gt; f &amp; g &quot; h\ni\u0000j&nbsp;k">&lt;/td&gt; &lt;![CDATA[ x ]]&gt;&nbsp;y</p>');
    // A div that the parser would not nest in a p once the wrapper between them is gone.
    expect(checkSafe('<p><font2><div>x</div></font2></p>').out).toBe('<p></p><div>x</div><p></p>');
    for (const name of FIXTURE_NAMES) {
      const out2 = cleaned(fixture(name));
      expect(engine.serialize(clean(out2)), name).toBe(out2);
    }
  });

  it('10. Office: conditional comments, VML and XML go; downlevel-revealed content, plain pictures and smart-tag words stay', () => {
    expect(checkSafe('<!--[if gte mso 9]><xml><o:OfficeDocumentSettings><o:AllowPNG/></o:OfficeDocumentSettings></xml><![endif]--><p>x</p>').out).toBe('<p>x</p>');
    expect(checkSafe('<!--[if mso]><!--[if gte mso 9]><p>inner</p><![endif]--><![endif]--><p>after</p>').out).toBe('<p>after</p>');
    expect(checkSafe('<!--[if mso]><table><tr><td><![if !vml]><img src=x onerror=alert(1)><![endif]></td></tr></table><![endif]--><p>x</p>').out).toBe('<p>x</p>');
    const revealed = checkSafe('<!--[if !mso]><!--><p>shown</p><!--<![endif]-->');
    expect(revealed.out).toBe('<p>shown</p>');
    expect(revealed.s.report.officeComments).toBe(2);
    expect(checkSafe('<![if !vml]><img src="logo.png" width="64" height="64" alt="logo"><![endif]>').out).toBe('<img src="logo.png" width="64" height="64" alt="logo">');
    const vml = checkSafe('<v:shape style="width:48pt"><v:imagedata src="https://evil.example/x.png"/></v:shape><p>t</p>');
    expect(vml.out).toBe('<p>t</p>');
    expect({ ...vml.s.report.dropped }).toEqual({ 'v:shape': 1, 'v:imagedata': 1 });
    expect(checkSafe('<p>a<o:p>&nbsp;</o:p></p>').out).toBe('<p>a&nbsp;</p>');
    expect(checkSafe('<p>before</p><!-- the rest <p>gone</p>').out).toBe('<p>before</p>');
    const words = checkSafe('<p><st1:city>Springfield</st1:city> and <w:sdt id="1">Alex Example</w:sdt></p>');
    expect(words.out).toBe('<p>Springfield and Alex Example</p>');
  });

  it('11. documents: an unclosed head, an unclosed select, a picture map, elements turned into div', () => {
    expect(checkSafe('<head><meta charset=utf-8><style>p{color:red}</style><table><tr><td>my signature</td></tr></table>').out).toBe(
      '<style>p{color:red}</style><table><tr><td>my signature</td></tr></table>',
    );
    const select = checkSafe('<p>before</p><select><option>a<p>after select</p>');
    expect(select.out).toBe('<p>before</p>');
    expect(select.s.report.lostText).toEqual(['a', 'after select']);
    const map = checkSafe('<map name="m"><area href="https://example.com/a"><area href="https://example.com/b"></map><img src="map.png" usemap="#m" alt="Map">');
    expect(map.s.report.dropped.area).toBe(2);
    expect(map.out).toBe('<img src="map.png" alt="Map">');
    const renamed = checkSafe('<address>Street 1</address><section>Part</section>');
    expect(renamed.out).toBe('<div>Street 1</div><div>Part</div>');
    expect({ ...renamed.s.report.renamed }).toEqual({ address: 1, section: 1 });
  });

  it('every fixture passes the three checks and the loss invariant', () => {
    for (const name of FIXTURE_NAMES) checkSafe(fixture(name));
  });

  it('records what it lost: words in removed parts, links, pictures', () => {
    const s = clean(fixture('hostile.html'));
    expect(s.report.lostText).toEqual(['svg', 'go', "<img src=x onerror=window.__pwned='xmp'>"]);
    expect(s.report.linksDropped.map((link) => link.scheme)).toEqual(['javascript', 'javascript', 'data', 'vbscript']);
    expect(s.report.imagesRemoved.map((image) => image.reason)).toEqual(['scheme', 'scheme', 'bad-data', 'file']);
    expect(s.report.inserted).toEqual([MARKER]);
    expect(s.report.backgroundsDropped).toBe(3);
    expect(s.report.officeComments).toBe(5);
    const many = clean(`<select>${Array.from({ length: 60 }, (_, i) => `<option>w${i}</option>`).join('')}</select><p>${'x'.repeat(300)}</p><object>${'y'.repeat(300)}</object>`);
    expect(many.report.lostTextTotal).toBe(61);
    expect(many.report.lostText).toHaveLength(50);
    expect(clean(`<object>${'y'.repeat(300)}</object>`).report.lostText).toEqual(['y'.repeat(200)]);
  });
});

/* ------------------------------------------------------------------ the preview form */

describe('rel on links (spec-round2.md 1.13)', () => {
  it('keeps only noopener, noreferrer and nofollow, each once, in written order, and gives every new-tab link noopener', () => {
    const cases: Array<[string, string]> = [
      ['<a href="https://x.example/" target="_blank" rel="NOFOLLOW ugc noopener">x</a>', '<a href="https://x.example/" target="_blank" rel="nofollow noopener">x</a>'],
      ['<a href="https://x.example/" target="_blank">x</a>', '<a href="https://x.example/" target="_blank" rel="noopener">x</a>'],
      ['<a href="https://x.example/" target="_blank" rel="noreferrer">x</a>', '<a href="https://x.example/" target="_blank" rel="noreferrer noopener">x</a>'],
      ['<a href="https://x.example/" rel="ugc">x</a>', '<a href="https://x.example/">x</a>'],
      ['<a href="https://x.example/" rel="nofollow  nofollow\tNoReferrer">x</a>', '<a href="https://x.example/" rel="nofollow noreferrer">x</a>'],
      ['<a rel="noopener" href="https://x.example/" target="_blank" style="color:red">x</a>', '<a rel="noopener" href="https://x.example/" target="_blank" style="color:red">x</a>'],
      ['<a href="https://x.example/" target="_self" rel="opener">x</a>', '<a href="https://x.example/">x</a>'],
      ['<a href="https://x.example/" target="_blank" rel="noopener noopener">x</a>', '<a href="https://x.example/" target="_blank" rel="noopener">x</a>'],
      ['<span rel="noopener">x</span>', '<span>x</span>'],
    ];
    for (const [input, written] of cases) expect(checkSafe(input).out, input).toBe(written);
    // weigh counts a kept rel as markup, not as a removed attribute.
    expect(engine.weigh('<a href="https://x.example/" rel="noopener">x</a>', LIMITS).find((row) => row.id === 'attributes')!.bytes).toBe(0);
  });
});

describe('the preview form', () => {
  it('makes no request and cannot navigate: href "#", no target, tabindex="-1", only data: sources', () => {
    for (const name of FIXTURE_NAMES) {
      const preview = engine.serialize(clean(fixture(name)), { preview: true });
      for (const element of allowListed(preview, true)) {
        if (element.name === 'a') {
          expect(element.attribs.tabindex, name).toBe('-1');
          expect(element.attribs.target, name).toBeUndefined();
          expect(element.attribs.rel, name).toBeUndefined();
          if (element.attribs.href !== undefined) expect(element.attribs.href, name).toBe('#');
        }
        if (element.name === 'img') expect(element.attribs.src, name).toMatch(/^data:image\//);
      }
    }
  });

  it('shows the placeholder for the data: pictures it is told to', () => {
    const s = clean(fixture('base64-photo.html'));
    const sources = (html: string): string[] => [...html.matchAll(/src="([^"]*)"/g)].map((found) => found[1]!);
    const all = sources(engine.serialize(s, { preview: true }));
    expect(all[0]).toMatch(/^data:image\/png;base64,iVBOR/);
    const one = sources(engine.serialize(s, { preview: true, placeholderImages: [0] }));
    expect(one[0]).toBe(all[1]);
    expect(one[1]).toBe(all[1]);
    expect(sources(engine.serialize(clean('<img src="https://cdn.example.com/a.png">'), { preview: true }))).toEqual([all[1]]);
  });
});

/* ------------------------------------------------------------------ weigh */

const utf8 = (text: string): number => Buffer.byteLength(text, 'utf8');
const ROW_IDS = ['office', 'comments', 'style-blocks', 'inline-styles', 'data-images', 'attributes', 'removed-elements', 'whitespace', 'text', 'markup'];

describe('weigh', () => {
  it('gives the ten rows, which sum to the UTF-8 bytes of the input', () => {
    const inputs = [...FIXTURE_NAMES.map(fixture), '<p>é ü \u{1F600}</p>', '<!--x--><p a="1">t</p>', '', '<svg><style>x</style></svg><div style="a:b">  x  </div>'];
    for (const html of inputs) {
      const rows = engine.weigh(html, LIMITS);
      expect(rows.map((row) => row.id)).toEqual(ROW_IDS);
      for (const row of rows) expect(row.bytes, row.id).toBeGreaterThanOrEqual(0);
      expect(rows.reduce((sum, row) => sum + row.bytes, 0)).toBe(utf8(html));
    }
  });

  it('on the Word-style file, the office row is the bytes of its conditional comments', () => {
    const html = fixture('word-signature.htm');
    const conditional = html.match(/<!--\[if[\s\S]*?<!\[endif\]-->|<!\[if [^\]]*\]>|<!\[endif\]>/g)!;
    expect(conditional).toHaveLength(6);
    const office = engine.weigh(html, LIMITS).find((row) => row.id === 'office')!.bytes;
    expect(office).toBe(conditional.reduce((sum, part) => sum + utf8(part), 0));
    expect(office).toBe(687);
  });

  it('puts each kind of byte in its row', () => {
    const row = (html: string, id: string): number => engine.weigh(html, LIMITS).find((r) => r.id === id)!.bytes;
    expect(row('<!--note--><p>x</p>', 'comments')).toBe(11);
    expect(row('<!doctype html><p>x</p>', 'comments')).toBe(15);
    expect(row('<style>p{}</style><p>x</p>', 'style-blocks')).toBe(18);
    expect(row('<p style="color:red">x</p>', 'inline-styles')).toBe(17);
    expect(row('<img src="data:image/gif;base64,R0lG">', 'data-images')).toBe(26);
    expect(row('<p class="a" id="b" onclick="c">x</p>', 'attributes')).toBe(9 + 6 + 11);
    expect(row('<script>alert(1)</script><p>x</p>', 'removed-elements')).toBe(25);
    expect(row('<p>a   b</p>', 'whitespace')).toBe(2);
    expect(row('<p>a   b</p>', 'text')).toBe(3);
    expect(row('<v:shape><v:imagedata src="x"/></v:shape><p>x</p>', 'office')).toBe(41);
    expect(row('<p>x<meta charset="utf-8"></p>', 'removed-elements')).toBe(22);
  });
});

/* ------------------------------------------------------------------ inspect */

describe('inspect', () => {
  const model = (name: string): EngineModule.SigModel => engine.inspect(clean(fixture(name)), LIMITS);

  it('reads the pictures: kinds, counts and data: URIs; the fields analyse() fills are null', () => {
    const expected: Record<string, string[]> = {
      'base64-photo.html': ['data', 'data'],
      'classes-style-block.html': [],
      'hostile.html': ['relative', 'cid', 'data', 'relative', 'relative'],
      'icons-hotlinked.html': ['remote', 'remote', 'remote', 'remote'],
      'svg-icons.html': [],
      'tracking-copy.html': ['remote'],
      'word-signature.htm': ['relative'],
    };
    expect(Object.keys(expected).sort()).toEqual(FIXTURE_NAMES);
    for (const name of FIXTURE_NAMES) {
      const m = model(name);
      expect(m.images.map((image) => image.kind), name).toEqual(expected[name]);
      expect(m.dataUris, name).toEqual(m.images.filter((image) => image.kind === 'data').map((image) => image.src));
      for (const image of m.images) {
        expect([image.bytes, image.pixelWidth, image.pixelHeight, image.frames], name).toEqual([null, null, null, null]);
        expect(m.elements[image.el]!.tag).toBe('img');
      }
    }
    const icons = model('icons-hotlinked.html').images;
    expect(icons.map((image) => [image.host, image.extension, image.widthAttr, image.heightAttr, image.alt, image.linked])).toEqual([
      ['cdn.example.com', 'png', 80, 80, 'Alex Example', true],
      ['cdn.example.com', 'png', 20, 20, 'Profile', true],
      ['cdn.example.com', 'png', 20, 20, 'Videos', true],
      ['cdn.example.com', 'png', 20, 20, 'Website', true],
    ]);
    const photo = model('base64-photo.html').images[0]!;
    expect([photo.mime, photo.dataChars, photo.alt, photo.linked]).toEqual(['image/png', photo.src.length, 'Photo of Robin Sample', false]);
    const pixel = model('tracking-copy.html').images[0]!;
    expect([pixel.host, pixel.extension, pixel.widthAttr, pixel.heightAttr, pixel.alt, pixel.hiddenByStyle]).toEqual(['track.example.com', 'gif', 1, 1, '', false]);
    const styled = engine.inspect(clean('<img src="cid:logo.png@x" style="width:64px;height:32.0px;display:none" width="50%">'), LIMITS).images[0]!;
    expect([styled.kind, styled.extension, styled.widthAttr, styled.styleWidth, styled.styleHeight, styled.hiddenByStyle]).toEqual(['cid', 'png', null, 64, 32, true]);
  });

  it('counts what the steps would save', () => {
    const tracking = model('tracking-copy.html');
    expect(tracking.savings.copyResidueChars).toBe(198);
    expect(tracking.savings.emptyWrappers).toBe(3);
    expect(tracking.savings.rgbColours).toBe(3);
    expect(tracking.savings.whitespaceChars).toBeGreaterThan(0);
    const word = model('word-signature.htm');
    expect(word.savings.editorCssChars).toBeGreaterThan(300);
    expect(word.savings.copyResidueChars).toBe(0);
    expect([word.hasStyleBlock, word.styleRules]).toEqual([true, 4]);
    expect(model('svg-icons.html').savings.rgbColours).toBe(1);
    const photo = model('base64-photo.html');
    expect([photo.savings.copyResidueChars, photo.savings.editorCssChars, photo.savings.emptyWrappers, photo.savings.rgbColours]).toEqual([0, 0, 0, 0]);
  });

  it('lists the elements with their parent, attributes and style; links, text and size', () => {
    const m = engine.inspect(clean('<table><tr><td style="color:red;padding:0">a<a href="https://example.com/">b</a></td></tr></table>'), LIMITS);
    expect(m.elements.map((element) => [element.i, element.parent, element.tag, element.hasText])).toEqual([
      [0, -1, 'table', false], [1, 0, 'tr', false], [2, 1, 'td', true], [3, 2, 'a', true],
    ]);
    expect(m.elements[2]!.style).toEqual([['color', 'red'], ['padding', '0']]);
    expect(m.elements[3]!.attrs.href).toBe('https://example.com/');
    expect(m.links).toEqual(['https://example.com/']);
    expect(m.text).toBe('ab');
    expect(m.chars).toBe(engine.serialize(clean('<table><tr><td style="color:red;padding:0">a<a href="https://example.com/">b</a></td></tr></table>')).length);
  });
});

/* ------------------------------------------------------------------ the six tree steps */

/** The deliberately wrong minifier of 8.3: every white-space-only text node between tags removed. */
function dropAllSpaces(s: Sanitized): Sanitized {
  const strip = (nodes: SNode[]): SNode[] => nodes.filter((node) => node.t !== 'text' || node.data.trim() !== '').map((node) => (node.t === 'el' ? { ...node, children: strip(node.children) } : node));
  return { ...s, tree: strip(s.tree) };
}

describe('the six tree steps', () => {
  const step = (html: string, option: EngineModule.ReduceOption) => {
    const s = clean(html);
    const before = engine.serialize(s);
    const reduced = engine.reduce(s, option);
    expect(engine.serialize(s), 'reduce never changes its input').toBe(before);
    expect(engine.textOf(reduced.result.tree), option).toBe(engine.textOf(s.tree));
    expect(engine.sameContent(s, reduced.result), option).toEqual([]);
    return { ...reduced, html: engine.serialize(reduced.result) };
  };

  it('editor-css: drops the editor-only Office settings and tidies units; keeps tab-stops; keeps the language when the text is not Latin', () => {
    const word = step(fixture('word-signature.htm'), 'editor-css');
    expect(word.changed).toBeGreaterThan(10);
    expect(word.html).not.toMatch(/mso-style|mso-themecolor|mso-pagination|mso-default-props|mso-no-proof|mso-ansi-language|mso-fareast-language|lang="EN-GB"/);
    expect(word.html).toContain('tab-stops:72pt');
    expect(word.html).toContain('font-size:11pt');
    expect(word.html).toContain('margin:0;margin-bottom:0');
    expect(word.html).toContain('mso-spacerun:yes');
    const chinese = step('<p lang="zh-CN" style="mso-fareast-language:ZH-CN;mso-ascii-theme-font:minor-latin;mso-no-proof:yes">王小明</p>', 'editor-css');
    expect(chinese.html).toBe('<p lang="zh-CN" style="mso-fareast-language:ZH-CN;mso-ascii-theme-font:minor-latin">王小明</p>');
    const cyrillic = step('<p><span lang="EN-US" style="mso-ansi-language:EN-US">Alex</span> <span>Алекс</span></p>', 'editor-css');
    expect(cyrillic.changed).toBe(0);
    expect(cyrillic.html).toContain('lang="EN-US" style="mso-ansi-language:EN-US"');
    const latin = step('<p><span lang="EN-US" style="mso-ansi-language:EN-US;color:red">Alex</span></p>', 'editor-css');
    expect(latin.html).toBe('<p><span style="color:red">Alex</span></p>');
  });

  it('editor-css (spec-round2.md 1.14): the Word fixture after the clean-up and every step keeps only what gives it its look', () => {
    // Before: what the clean-up and every step left in round 1 (the string of 1.14 "Still there, fixture").
    const before = '<style>p.MsoNormal, li.MsoNormal, div.MsoNormal{margin:0;margin-bottom:0;font-size:11pt;font-family:"Calibri",sans-serif}a:link, span.MsoHyperlink{color:#0563C1;text-decoration:underline;text-underline:single}.MsoChpDefault{font-family:"Calibri",sans-serif}div.WordSection1{page:WordSection1}</style><div class="WordSection1"><p class="MsoNormal"><b><span style="font-size:12pt;color:#1F3864">Alex Example</span></b></p><p class="MsoNormal"><span style="font-size:10pt;mso-bidi-font-family:Calibri">Sales Manager<span style="mso-spacerun:yes">&nbsp;&nbsp; </span>|<span style="mso-spacerun:yes">&nbsp; </span>Example Ltd</span></p><p class="MsoNormal" style="tab-stops:72pt"><span style="font-size:10pt">Phone:<span style="mso-tab-count:1"> </span>+1 555 0100</span></p><p class="MsoNormal"><span style="font-size:10pt"><a href="mailto:alex@example.com"><span style="color:#0563C1">alex@example.com</span></a></span></p><p class="MsoNormal"><img width="64" height="64" src="Example_files/image001.png"></p><p class="MsoNormal">&nbsp;</p></div>';
    const after = '<style>p.MsoNormal{margin:0;margin-bottom:0;font-size:11pt;font-family:"Calibri",sans-serif}a:link{color:#0563C1;text-decoration:underline;text-underline:single}</style><div><p class="MsoNormal"><b><span style="font-size:12pt;color:#1F3864">Alex Example</span></b></p><p class="MsoNormal"><span style="font-size:10pt">Sales Manager<span style="mso-spacerun:yes">&nbsp;&nbsp; </span>|<span style="mso-spacerun:yes">&nbsp; </span>Example Ltd</span></p><p class="MsoNormal" style="tab-stops:72pt"><span style="font-size:10pt">Phone:<span style="mso-tab-count:1"> </span>+1 555 0100</span></p><p class="MsoNormal"><span style="font-size:10pt"><a href="mailto:alex@example.com"><span style="color:#0563C1">alex@example.com</span></a></span></p><p class="MsoNormal"><img width="64" height="64" src="Example_files/image001.png"></p><p class="MsoNormal">&nbsp;</p></div>';
    const run = (steps: readonly string[]): string => {
      let s = clean(fixture('word-signature.htm'));
      for (const option of steps) {
        const reduced = engine.reduce(s, option as EngineModule.ReduceOption);
        if (!reduced.applicable || reduced.changed === 0) continue;
        expect(engine.sameContent(s, reduced.result), option).toEqual([]);
        s = reduced.result;
      }
      return engine.serialize(s);
    };
    const others = ['copy-residue', 'colours', 'whitespace', 'spans', 'classes'];
    expect(run(['editor-css', ...others])).toBe(after);
    // Without the editor-css step the style block keeps every rule and the div its class.
    expect(run(others)).toMatch(/^<style>p\.MsoNormal, li\.MsoNormal, div\.MsoNormal\{[^]*div\.WordSection1\{page:WordSection1\}<\/style><div class="WordSection1">/);
    // What went: dead selectors (li and div MsoNormal, span.MsoHyperlink, .MsoChpDefault), the page rule, mso-bidi-font-family, the class.
    for (const gone of ['li.MsoNormal', 'div.MsoNormal', 'span.MsoHyperlink', '.MsoChpDefault', 'div.WordSection1', 'page:', 'mso-bidi-font-family', 'class="WordSection1"']) {
      expect(before, gone).toContain(gone);
      expect(after, gone).not.toContain(gone);
    }
    // What stays: rules that style kept parts, the spaces Word holds, tab stops, the blank line.
    for (const kept of ['p.MsoNormal{margin:0', 'a:link{color:#0563C1', 'text-underline:single', 'mso-spacerun:yes', 'tab-stops:72pt', 'mso-tab-count:1', '<p class="MsoNormal">&nbsp;</p>']) expect(after, kept).toContain(kept);
  });

  it('editor-css: spelling and grammar marks and page always go; the fonts of other scripts only from Latin text; Word\'s font alias when font-family names it', () => {
    const marks = step('<style>span.SpellE{mso-spl-e:yes}span.GramE{mso-gram-e:yes}</style><p><span class="SpellE" style="mso-spl-e:yes">Alx</span> <span class="GramE">is</span></p><div style="page:WordSection1;color:red">x</div>', 'editor-css');
    expect(marks.html).toBe('<p><span class="SpellE">Alx</span> <span class="GramE">is</span></p><div style="color:red">x</div>');
    const latin = step('<p style="mso-bidi-font-family:Arial;mso-fareast-font-family:Calibri;mso-bidi-font-size:11pt;mso-bidi-font-weight:bold;mso-bidi-font-style:italic;color:red">Alex Example</p>', 'editor-css');
    expect(latin.html).toBe('<p style="color:red">Alex Example</p>');
    expect(latin.changed).toBe(5);
    const arabic = '<p style="mso-bidi-font-family:Arial;mso-fareast-font-family:Calibri;color:red">\u0623\u0644\u064a\u0643\u0633</p>';
    expect(step(arabic, 'editor-css').html).toBe(arabic);
    const alias = step('<p style="font-family:&quot;Calibri&quot;,sans-serif;mso-ascii-font-family:Calibri;mso-hansi-font-family:&quot;calibri&quot;">a</p><p style="font-family:Arial;mso-ascii-font-family:Calibri;mso-hansi-font-family:Calibri">b</p>', 'editor-css');
    expect(alias.html).toBe('<p style="font-family:&quot;Calibri&quot;,sans-serif">a</p><p style="font-family:Arial;mso-ascii-font-family:Calibri;mso-hansi-font-family:Calibri">b</p>');
    expect(alias.changed).toBe(2);
  });

  it('editor-css: removes the selectors that match no element; keeps other selector forms and rules that match', () => {
    const dead = step('<style>p.MsoNormal, li.MsoNormal, div.MsoNormal{margin:0}td.x:hover{color:red}.Unused{color:blue}table td{color:green}a[href]{color:red}h1{color:red}</style><p class="msonormal">a</p>', 'editor-css');
    expect(dead.html).toBe('<style>p.MsoNormal{margin:0}table td{color:green}a[href]{color:red}h1{color:red}</style><p class="msonormal">a</p>');
    expect(dead.changed).toBe(4);
    // A rule whose every selector is alive is written as it was; a class that two classes need on one element.
    const alive = step('<style>p.a.b{color:red}p.a.c{color:blue}</style><p class="b a">x</p>', 'editor-css');
    expect(alive.html).toBe('<style>p.a.b{color:red}</style><p class="b a">x</p>');
    expect(step('<style>.a, .b{color:red}</style><p class="a">x</p>', 'editor-css').html).toBe('<style>.a{color:red}</style><p class="a">x</p>');
    expect(step('<style>[title="a,b"], .gone{color:red}</style><p title="a,b">x</p>', 'editor-css').changed).toBe(0);
  });

  it('copy-residue: drops exactly the declarations a browser adds to a copy', () => {
    const tracking = step(fixture('tracking-copy.html'), 'copy-residue');
    expect(tracking.changed).toBe(8);
    expect(tracking.html).toContain('<div style="font-family:Helvetica,Arial,sans-serif;color:rgb(34, 34, 34)">');
    const other = step('<p style="font-variant-caps:small-caps;orphans:3;widows:2">x</p>', 'copy-residue');
    expect(other.html).toBe('<p style="font-variant-caps:small-caps;orphans:3">x</p>');
  });

  it('colours: rgb() in the comma and the space form, and rgba() with alpha 1, become #rrggbb', () => {
    const tracking = step(fixture('tracking-copy.html'), 'colours');
    expect(tracking.changed).toBe(3);
    expect(tracking.html).toContain('color:#222222');
    expect(tracking.html).toContain('color:#1155cc');
    expect(tracking.html).not.toContain('rgb');
    const kept = step('<p style="color:rgba(1, 2, 3, 0.5);background-color:rgb(300, 0, 0);border-color:RGB(0,128,255)">x</p><style>p{color:rgb(255 255 255)}</style>', 'colours');
    expect(kept.html).toBe('<style>p{color:#ffffff}</style><p style="color:rgba(1, 2, 3, 0.5);background-color:rgb(300, 0, 0);border-color:#0080ff">x</p>');
  });

  it('whitespace: never glues two words together; leaves pre-wrap and mso-spacerun alone', () => {
    const glued = step('<table><tr><td><span>Alex</span> <span>Example</span></td></tr></table>', 'whitespace');
    expect(glued.html).toBe('<table><tr><td><span>Alex</span> <span>Example</span></td></tr></table>');
    const wrong = dropAllSpaces(clean('<table><tr><td><span>Alex</span> <span>Example</span></td></tr></table>'));
    expect(engine.sameContent(clean('<table><tr><td><span>Alex</span> <span>Example</span></td></tr></table>'), wrong).map((diff) => diff.kind)).toEqual(['text']);
    const blocks = step('<div>\n  <p>  Alex   Example  </p>\n  <p>a</p>\n</div>', 'whitespace');
    expect(blocks.html).toBe('<div><p> Alex Example </p><p>a</p></div>');
    expect(blocks.changed).toBeGreaterThan(0);
    const pre = step('<div style="white-space:pre-wrap">a   b</div><span style="mso-spacerun:yes">   </span><pre>  x  </pre>', 'whitespace');
    expect(pre.html).toBe('<div style="white-space:pre-wrap">a   b</div><span style="mso-spacerun:yes">   </span><pre>  x  </pre>');
    const rule = engine.reduce(clean('<style>div{white-space:pre}</style><div>a   b</div>'), 'whitespace');
    expect([rule.applicable, rule.changed]).toEqual([false, 0]);
    expect(engine.reduce(clean('<style>div{white-space:nowrap}</style><div>a   b</div>'), 'whitespace').applicable).toBe(true);
    expect(step(fixture('word-signature.htm'), 'whitespace').html).toContain('<span style="mso-spacerun:yes">&nbsp;&nbsp; </span>');
  });

  it('spans: unwraps bare span and font, merges neighbours with the same attributes', () => {
    const tracking = step(fixture('tracking-copy.html'), 'spans');
    expect(tracking.changed).toBe(3);
    expect(tracking.html).toContain('Product Lead');
    expect(tracking.html).not.toMatch(/<span>/);
    const merged = step('<p><span style="color:red">a</span><span style="color:red">b</span> <span style="color:red">c</span><font>d</font></p>', 'spans');
    expect(merged.html).toBe('<p><span style="color:red">ab</span> <span style="color:red">c</span>d</p>');
    // A span that can have a box of its own keeps its neighbour: joining them would close the gap between the two.
    for (const style of ['padding:0 10px', 'margin-right:20px', 'display:inline-block;width:150px', 'border:1px solid #000000', 'background-color:#eeeeee', 'letter-spacing:2px', 'color:red;mso-padding-alt:0 4px']) {
      const kept = `<table><tr><td width="400"><span style="${style}">Phone</span><span style="${style}">Email</span></td></tr></table>`;
      expect(step(kept, 'spans').html, style).toBe(cleaned(kept));
    }
    const classed = '<style>.c{padding:0 10px}</style><p><span class="c">a</span><span class="c">b</span></p>';
    expect(step(classed, 'spans').html).toBe(cleaned(classed));
    expect(step('<p><span style="font-family:Arial;mso-ansi-language:EN-US" lang="EN-US">a</span><span style="font-family:Arial;mso-ansi-language:EN-US" lang="EN-US">b</span></p>', 'spans').html).toBe('<p><span style="font-family:Arial;mso-ansi-language:EN-US" lang="EN-US">ab</span></p>');
  });

  it('classes: removes a class no kept rule selects, all of them without a style block', () => {
    const classes = step(fixture('classes-style-block.html'), 'classes');
    expect(classes.changed).toBe(3);
    expect(classes.html).toContain('<span class="sig-name">');
    expect(classes.html).toContain('<span class="sig-title hs-legacy">');
    expect(classes.html).not.toMatch(/sig-table|sig-cell|hs-meta/);
    expect(step('<p class="MsoNormal">x</p>', 'classes').html).toBe('<p>x</p>');
    expect(engine.reduce(clean('<style>[class~=x]{color:red}</style><p class="x">x</p>'), 'classes').applicable).toBe(false);
  });

  it('every step on every fixture keeps the text, the links and the pictures', () => {
    for (const name of FIXTURE_NAMES) for (const option of ['editor-css', 'copy-residue', 'colours', 'whitespace', 'spans', 'classes'] as const) step(fixture(name), option);
  });

  it('linkedTextOf writes each link with its address, as BUILD does (spec-round2.md 1.12)', () => {
    const text = (html: string): string => engine.linkedTextOf(clean(html).tree);
    // The owner's case: three word links joined by separators give three lines.
    const sep = '<span style="color:#767676">&nbsp;|&nbsp;</span>';
    expect(text(`<p>Alex Example</p><p><a href="https://www.linkedin.com/in/alex">LinkedIn</a>${sep}<a href="https://x.com/alex">X</a>${sep}<a href="https://instagram.com/alex">Instagram</a></p>`))
      .toBe('Alex Example\nLinkedIn: https://www.linkedin.com/in/alex\nX: https://x.com/alex\nInstagram: https://instagram.com/alex');
    // A link whose text is its address is written once; mailto: and tel: give the address and the number.
    expect(text('<p><a href="https://www.example.com/">example.com</a></p>')).toBe('https://www.example.com/');
    expect(text('<p><a href="https://example.com/team/">HTTPS://Example.com/team</a></p>')).toBe('https://example.com/team/');
    expect(text('<p><a href="mailto:alex%2Bsig@example.com?subject=Hi">alex+sig@example.com</a></p>')).toBe('alex+sig@example.com');
    expect(text('<p><a href="mailto:alex@example.com">Email me</a></p>')).toBe('Email me: alex@example.com');
    expect(text('<p>T <a href="tel:+15550100">+1 555 0100</a> | <a href="tel:+15550101">Call my mobile</a></p>')).toBe('T +1 555 0100\nCall my mobile: +15550101');
    // A picture link gives the alt texts of its pictures; one without words and alt text gives the address in place.
    expect(text('<p><a href="https://x.com/alex"><img src="https://linktocard.com/i/s1/x-000000-36.png" width="36" height="36" alt="X"></a> <a href="https://example.com/"><img src="https://example.com/a.png" width="9" height="9"></a></p>'))
      .toBe('X: https://x.com/alex\nhttps://example.com/');
    // Separators at the edge of a line are trimmed, lines of separators dropped; a URL's own final "/" stays.
    expect(text('<p>Alex \u2014 <a href="https://x.com/alex">X</a> \u00b7 </p><p>|</p><p>see https://example.com/</p>')).toBe('Alex\nX: https://x.com/alex\nsee https://example.com/');
    // A picture link whose address a text link also gives is left out (a flag never gives its country); a word
    // picture gives its word before the text of its row; one-line cells of a row share a line; a "label: address" line
    // is left out when the same address is written in place; a wa.me link written as its number counts as a number.
    const flag = '<img src="https://linktocard.com/assets/signature-flags/v1/lb-16.png" width="16" height="12" alt="Lebanon">';
    const phone = '<img src="https://linktocard.com/i/s1/phone-767676-16.png" width="16" height="16" alt="Phone">';
    const row = (mark: string): string => `<table><tr><td>${mark}</td><td><a href="tel:+9611234567">${flag}</a></td><td><a href="tel:+9611234567">+961 1 234 567</a></td></tr></table>`;
    const words = (html: string): string => engine.linkedTextOf(clean(html).tree, { wordPicture: (src) => src.includes('/i/s1/phone-') });
    expect(text(row(''))).toBe('+961 1 234 567');
    expect(text(row('T:'))).toBe('T: +961 1 234 567');
    expect(text(row(`<a href="tel:+9611234567">${phone}</a>`))).toBe('+961 1 234 567');
    expect(words(row(`<a href="tel:+9611234567">${phone}</a>`))).toBe('Phone: +961 1 234 567');
    expect(words(`<table><tr><td>${phone}</td><td>+1 555 0102</td></tr></table>`)).toBe('Phone: +1 555 0102');
    expect(words(`<table><tr><td><a href="https://maps.example/x">${phone}</a></td><td><a href="https://maps.example/x">1 Main St</a></td></tr></table>`)).toBe('1 Main St: https://maps.example/x');
    expect(text('<table><tr><td>Ada<br>Sales</td><td>Phone</td></tr></table>')).toBe('Ada\nSales\nPhone');
    expect(text('<p><a href="https://example.com/">example.com</a> | <a href="https://example.com/">Website</a> | <a href="https://example.com/"><img src="https://linktocard.com/i/s1/link-767676-36.png" alt="Website"></a></p>')).toBe('https://example.com/');
    expect(text('<p><a href="https://wa.me/15550103">+1 555 0103</a></p><p><a href="https://wa.me/15550103">Chat</a></p>')).toBe('+1 555 0103');
    // The look check's text is not changed.
    expect(engine.textOf(clean(`<p><a href="https://x.com/alex">X</a>${sep}<a href="https://y.example/">Y</a></p>`).tree)).toBe('X\u00a0|\u00a0Y');
  });

  it('sameContent reports a collapsed run of U+00A0, a changed link and a lost picture', () => {
    expect(engine.sameContent(clean('<p>a&nbsp;&nbsp;&nbsp;b</p>'), clean('<p>a b</p>')).map((diff) => diff.kind)).toEqual(['text']);
    expect(engine.sameContent(clean('<a href="https://a.example/">x</a>'), clean('<a href="https://b.example/">x</a>')).map((diff) => diff.kind)).toEqual(['links']);
    expect(engine.sameContent(clean('<img src="a.png" width="10">'), clean('<img src="a.png" width="20">')).map((diff) => diff.kind)).toEqual(['images']);
    expect(engine.textOf(clean('<p>a</p><p>b<br>c</p><img src="x.png">').tree)).toBe('a\nb\nc\n\uFFFC');
    expect(engine.linksOf(clean('<a href="mailto:a@b.co">x</a><a>y</a>').tree)).toEqual(['mailto:a@b.co']);
    expect(engine.imageRefs(clean('<img src="data:image/png;base64,iVBO" width="8"><img src="https://x.example/a.png">').tree)).toEqual([
      { kind: 'data', width: '8', height: null }, { kind: 'remote', width: null, height: null },
    ]);
  });

  it('replaceImage writes a new source into one picture of a copy', () => {
    const s = clean(fixture('base64-photo.html'));
    const gif = 'data:image/gif;base64,R0lGODlhAQABAIAAAMzMzAAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==';
    const replaced = engine.replaceImage(s, 0, { src: gif });
    expect(engine.inspect(replaced, LIMITS).images.map((image) => image.src)).toEqual([gif, gif]);
    expect(engine.inspect(s, LIMITS).images[0]!.mime).toBe('image/png');
    expect(() => engine.replaceImage(s, 0, { src: 'javascript:alert(1)' })).toThrow();
    expect(() => engine.replaceImage(s, 5, { src: gif })).toThrow();
  });
});

/* ------------------------------------------------------------------ inputs */

describe('decodeHtmlBytes and looksLikeHtmlSource', () => {
  it('reads UTF-8, UTF-16 with a byte-order mark, a charset= label; refuses a file with a NUL byte', () => {
    const encoder = new TextEncoder();
    expect(engine.decodeHtmlBytes(encoder.encode('<p>é</p>'))).toBe('<p>é</p>');
    expect(engine.decodeHtmlBytes(new Uint8Array([0xef, 0xbb, 0xbf, ...encoder.encode('<p>é</p>')]))).toBe('<p>é</p>');
    const utf16le = new Uint8Array([0xff, 0xfe, ...Array.from('<p>é</p>').flatMap((c) => [c.charCodeAt(0) & 0xff, c.charCodeAt(0) >> 8])]);
    expect(engine.decodeHtmlBytes(utf16le)).toBe('<p>é</p>');
    const utf16be = new Uint8Array([0xfe, 0xff, ...Array.from('<p>é</p>').flatMap((c) => [c.charCodeAt(0) >> 8, c.charCodeAt(0) & 0xff])]);
    expect(engine.decodeHtmlBytes(utf16be)).toBe('<p>é</p>');
    const word = new Uint8Array([...encoder.encode('<meta http-equiv=Content-Type content="text/html; charset=windows-1252"><p>'), 0x93, 0x41, 0x94, 0xe9, ...encoder.encode('</p>')]);
    expect(engine.decodeHtmlBytes(word)).toBe('<meta http-equiv=Content-Type content="text/html; charset=windows-1252"><p>\u201CA\u201D\u00e9</p>');
    expect(engine.decodeHtmlBytes(new Uint8Array([...encoder.encode('<meta charset="no-such-charset">'), 0xc3, 0xa9]))).toBe('<meta charset="no-such-charset">é');
    expect(engine.decodeHtmlBytes(new Uint8Array([0x3c, 0x70, 0x00, 0x3e]))).toBeNull();
    expect(engine.decodeHtmlBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]))).toBeNull();
    expect(engine.decodeHtmlBytes(fixtureBytes('word-signature.htm'))).toBe(fixture('word-signature.htm'));
  });

  it('tells HTML source from plain text', () => {
    for (const source of ['<table>', '  <p class=x>', '<P>', '<!-- x -->', '<a href="x">', '<!DOCTYPE html>', '\n<div>', '<img src=x>', '<meta charset=utf-8>', '<span>', '<html>']) expect(engine.looksLikeHtmlSource(source), source).toBe(true);
    for (const text of ['Alex Example', '<pre>x</pre>', '<abbr>', 'Call <a>', '<b>bold</b>', '']) expect(engine.looksLikeHtmlSource(text), text).toBe(false);
  });
});

function fixtureBytes(name: string): Uint8Array {
  return new Uint8Array(readFileSync(join(FIXTURES, name)));
}
