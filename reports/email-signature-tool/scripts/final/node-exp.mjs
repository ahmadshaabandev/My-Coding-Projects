import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { buildSignature, buildPreview, SMALL, FULL, OPTIONS } from './proto-core2.mjs';
const SIG = new URL('../../', import.meta.url).pathname;
const require = createRequire('/home/user/My-Coding-Projects/linktocard/package.json');
const out = {};
// 1. builder sizes
mkdirSync(new URL('./out/templates/', import.meta.url), { recursive: true });
const sizes = {};
for (const template of ['side', 'stacked', 'divider', 'bar', 'compact']) {
  const small = buildSignature(SMALL, { ...OPTIONS, template });
  const full = buildSignature(FULL, { ...OPTIONS, template, socialStyle: 'badge' });
  const boxes = buildSignature(FULL, { ...OPTIONS, template, socialStyle: 'boxes' });
  writeFileSync(new URL(`./out/templates/${template}.small.html`, import.meta.url), small);
  writeFileSync(new URL(`./out/templates/${template}.full.html`, import.meta.url), full);
  writeFileSync(new URL(`./out/templates/${template}.boxes.html`, import.meta.url), boxes);
  sizes[template] = { small: small.length, fullBadge: full.length, fullBoxes: boxes.length };
}
const one = (n, style) => buildSignature({ ...FULL, social: Array.from({ length: n }, (_, i) => FULL.social[i % 3]) }, { ...OPTIONS, socialStyle: style }).length;
const none = buildSignature({ ...FULL, social: [] }, OPTIONS).length;
sizes.cost = {
  badgeFirst: one(1, 'badge') - none, badgeNext: one(2, 'badge') - one(1, 'badge'), badge9: one(9, 'badge') - none,
  boxFirst: one(1, 'boxes') - none, boxNext: one(2, 'boxes') - one(1, 'boxes'), box5th: one(5, 'boxes') - one(4, 'boxes'), box9: one(9, 'boxes') - none,
  textFirst: one(1, 'text') - none, textNext: one(2, 'text') - one(1, 'text'), text9: one(9, 'text') - none,
};
const skeleton = buildSignature({ ...SMALL, social: [] }, OPTIONS).length;
const labelled = buildSignature({ ...SMALL, phone: { ...SMALL.phone, label: 'T' }, mobile: { label: 'M', text: '+1 555 0101', href: 'tel:+15550101' }, extra: 'Mon to Fri, 9 to 5' }, OPTIONS);
sizes.skeletonOnly = skeleton; sizes.withLabelsExtraMobile = labelled.length;
sizes.marker = buildSignature({ ...SMALL, image: { ...SMALL.image, src: null } }, OPTIONS).length;
const prev = buildPreview(SMALL, OPTIONS, 'blob:http://x/1');
sizes.previewHrefs = [...new Set([...prev.matchAll(/href="([^"]*)"/g)].map((m) => m[1]))]; sizes.previewHasTarget = /target=/.test(prev); sizes.previewTabindex = (prev.match(/tabindex="-1"/g) || []).length; sizes.previewLinks = (prev.match(/<a /g) || []).length;
out.builder = sizes;
// 2. qpBytes (spec 4.1) against Python's quopri on the same strings is done in qp.py; here the function itself
export function qpBytes(text) {
  const bytes = new TextEncoder().encode(text);
  let total = 0; let line = 0;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b === 10) { total += 2; line = 0; continue; }           // a line break is sent as CR LF
    if (b === 13) continue;
    const next = bytes[i + 1];
    const endOfLine = next === undefined || next === 10 || next === 13;
    const w = (b === 61 || b < 32 && b !== 9 || b > 126 || ((b === 32 || b === 9) && endOfLine)) ? 3 : 1;
    if (line + w > 75) { total += 3; line = 0; }                 // soft line break "=" CR LF
    total += w; line += w;
  }
  return total;
}
const qp = {};
for (const f of readdirSync(new URL('./out/templates/', import.meta.url)).sort()) { const s = readFileSync(new URL(`./out/templates/${f}`, import.meta.url), 'utf8'); qp[f] = [new TextEncoder().encode(s).length, qpBytes(s)]; }
const arabic = buildSignature({ ...SMALL, name: 'أليكس مثال', title: 'مدير المبيعات' }, OPTIONS); writeFileSync(new URL('./out/arabic.html', import.meta.url), arabic);
const cyr = buildSignature({ ...SMALL, name: 'Алекс Пример', title: 'Менеджер по продажам' }, OPTIONS); writeFileSync(new URL('./out/cyrillic.html', import.meta.url), cyr);
qp['arabic.html'] = [new TextEncoder().encode(arabic).length, qpBytes(arabic)]; qp['cyrillic.html'] = [new TextEncoder().encode(cyr).length, qpBytes(cyr)];
qp.small = { 'a=b': qpBytes('a=b'), a76: qpBytes('a'.repeat(76)), a75: qpBytes('a'.repeat(75)), eacute: qpBytes('é'), twoLines: qpBytes('ab \ncd') };
out.qp = qp;
// 3. Object.hasOwn: the measured bundle with and without a guard
const bundle = join(SIG, 'scripts/spec/out/signature-html.js');
const saved = Object.hasOwn;
delete Object.hasOwn;
const mod = await import(bundle);
const names = Object.keys(mod);
let without; try { without = JSON.stringify(mod.sanitize('<p class="x">a</p>').tree).slice(0, 80); } catch (e) { without = 'throws: ' + e.message; }
Object.defineProperty(Object, 'hasOwn', { value: (object, key) => Object.prototype.hasOwnProperty.call(object, key), writable: true, configurable: true });
let withGuard; try { withGuard = JSON.stringify(mod.sanitize('<p class="x">a</p>').tree).slice(0, 80); } catch (e) { withGuard = 'throws: ' + e.message; }
Object.hasOwn = saved;
out.hasOwn = { exports: names, without, withGuard, callsInBundle: (readFileSync(bundle, 'utf8').match(/Object\.hasOwn\(/g) || []).length };
// 4. htmlparser2: node positions, and a Tokenizer pre-pass that needs no stack of its own
const { parseDocument, Tokenizer } = require('htmlparser2');
const src = '<!--[if mso]><xml>x</xml><![endif]--><p style="a:b">t&amp;é</p><style>p{}</style>';
const doc = parseDocument(src, { withStartIndices: true, withEndIndices: true });
out.indices = doc.children.map((n) => [n.type, n.startIndex, n.endIndex, src.slice(n.startIndex, n.endIndex + 1)]);
const VOID = new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));
const IMPLIED = new Set('p li td th tr option dd dt tbody thead tfoot'.split(' '));
export function shape(html) {
  let depth = 0; let max = 0; let elements = 0; const stack = []; let name = '';
  const lower = (a, b) => html.slice(a, b).toLowerCase();
  const t = new Tokenizer({ xmlMode: false, decodeEntities: false }, {
    onopentagname(a, b) { name = lower(a, b); elements++; if (IMPLIED.has(name) && stack[stack.length - 1] === name) stack.pop(); },
    onopentagend() { if (!VOID.has(name)) { stack.push(name); if (stack.length > max) max = stack.length; } },
    onselfclosingtag() {},
    onclosetag(a, b) { const n = lower(a, b); const at = stack.lastIndexOf(n); if (at !== -1 && stack.length - at <= 64) stack.length = at; },
    onattribname() {}, onattribdata() {}, onattribentity() {}, onattribend() {}, ontext() {}, ontextentity() {}, oncomment() {}, oncdata() {}, ondeclaration() {}, onprocessinginstruction() {}, onend() {},
  });
  t.write(html); t.end();
  return { maxDepth: max, elements };
}
const timed = (label, html) => { const t0 = performance.now(); const r = shape(html); return { label, bytes: html.length, ...r, ms: Math.round(performance.now() - t0) }; };
const shapes = [];
shapes.push(timed('5 MB of nested <div>', '<div>'.repeat(1_000_000)));
shapes.push(timed('200,000 nested <span> with closings', '<span>'.repeat(200_000) + '</span>'.repeat(200_000)));
shapes.push(timed('300 unclosed <p>', '<p>a'.repeat(300)));
shapes.push(timed('5 MB attribute', '<p title="' + 'a'.repeat(5_000_000) + '">x</p>'));
shapes.push(timed('200,000 attributes', '<p ' + Array.from({ length: 200_000 }, (_, i) => `a${i}="1"`).join(' ') + '>x</p>'));
for (const f of readdirSync(join(SIG, 'dl/size-wordsig')).filter((f) => /\.html?$/.test(f))) shapes.push(timed('word ' + f, readFileSync(join(SIG, 'dl/size-wordsig', f), 'latin1')));
let worst = { maxDepth: 0, elements: 0 };
for (const f of readdirSync(join(SIG, 'competitor-outputs')).filter((f) => f.endsWith('.html'))) { const r = shape(readFileSync(join(SIG, 'competitor-outputs', f), 'utf8')); if (r.maxDepth > worst.maxDepth) worst = { ...worst, maxDepth: r.maxDepth, deepest: f }; if (r.elements > worst.elements) worst = { ...worst, elements: r.elements, most: f }; }
let worstReal = { maxDepth: 0, elements: 0, files: 0 };
try { for (const f of readdirSync(join(SIG, 'dl/size-outlook-html'))) { const r = shape(readFileSync(join(SIG, 'dl/size-outlook-html', f), 'latin1')); worstReal.files++; worstReal.maxDepth = Math.max(worstReal.maxDepth, r.maxDepth); worstReal.elements = Math.max(worstReal.elements, r.elements); } } catch (e) { worstReal.error = e.message; }
out.shape = { cases: shapes, competitorOutputs: worst, realOutlookBodies: worstReal };
// parser time at the caps
const t0 = performance.now(); parseDocument('<div>'.repeat(200) + '<span>a</span>'.repeat(49_000)); out.parseAtCapsMs = Math.round(performance.now() - t0);
writeFileSync(new URL('./out/node-results.json', import.meta.url), JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
