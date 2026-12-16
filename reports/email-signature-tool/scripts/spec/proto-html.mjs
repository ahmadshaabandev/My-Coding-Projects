// Prototype sanitiser for the spec's experiments (reference for lane 2; not production code).
// Parses with htmlparser2 (never a live DOM), keeps an allow-list, writes its own string.
import { parseDocument } from 'htmlparser2';
const KEEP = new Set('table thead tbody tfoot tr td th caption colgroup col div p span a img br hr b strong i em u s strike sub sup small big font center h1 h2 h3 h4 h5 h6 ul ol li blockquote pre'.split(' '));
const DROP = new Set('script style noscript template iframe frame frameset object embed applet param base meta link title head portal fencedframe xmp noembed noframes plaintext source track video audio canvas svg math input button select option optgroup textarea datalist dialog map area xml'.split(' '));
const VOID = new Set(['br', 'hr', 'img', 'col']);
const GLOBAL = new Set('style align valign width height bgcolor border cellpadding cellspacing colspan rowspan nowrap dir lang title role class'.split(' '));
const PER = { a: new Set(['href', 'target']), img: new Set(['src', 'alt']), font: new Set(['color', 'face', 'size']) };
export const PLACEHOLDER = 'data:image/gif;base64,R0lGODlhAQABAIAAAMzMzAAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==';
const escText = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\u00a0/g, '&nbsp;');
const escAttr = (s) => escText(s).replace(/"/g, '&quot;');
const SIMPLE = { width: /^\d{1,4}(%|px)?$/, height: /^\d{1,4}(%|px)?$/, border: /^\d{1,2}$/, cellpadding: /^\d{1,3}$/, cellspacing: /^\d{1,3}$/, colspan: /^\d{1,3}$/, rowspan: /^\d{1,3}$/, align: /^(left|right|center|justify|middle|top|bottom|absmiddle|baseline)$/i, valign: /^(top|middle|bottom|baseline)$/i, bgcolor: /^(#[0-9a-f]{3,8}|[a-z]{3,20})$/i, color: /^(#[0-9a-f]{3,8}|[a-z]{3,20})$/i, dir: /^(ltr|rtl)$/i, role: /^(presentation|none)$/i, class: /^[\w -]{1,200}$/, lang: /^[A-Za-z0-9-]{1,20}$/, face: /^[\w ,'"-]{1,200}$/, size: /^[+-]?\d$/, target: /^_blank$/i, nowrap: /^(nowrap)?$/i };
export function safeHref(value) {
  const v = String(value).replace(/[\u0000-\u0020\u007f]+/g, '');
  let u; try { u = new URL(v); } catch { return null; }
  if (!['http:', 'https:', 'mailto:', 'tel:'].includes(u.protocol)) return null;
  if ((u.protocol === 'http:' || u.protocol === 'https:') && (u.username || u.password || !u.hostname)) return null;
  return v;
}
export function classifySrc(value) {
  const v = String(value).trim();
  if (/^data:/i.test(v)) return /^data:image\/(png|jpeg|jpg|gif|bmp);base64,[A-Za-z0-9+/=\s]+$/i.test(v) ? { kind: 'data', value: v.replace(/\s+/g, '') } : { kind: 'refused', value: '' };
  if (/^https?:/i.test(v)) { const ok = safeHref(v); return ok ? { kind: 'remote', value: ok } : { kind: 'refused', value: '' }; }
  if (/^cid:[\w.@$%!&*+=~-]{1,200}$/i.test(v)) return { kind: 'cid', value: v };
  if (/^[a-z][a-z0-9+.-]*:/i.test(v) || v.startsWith('//') || v.startsWith('/') || v.startsWith('\\')) return { kind: 'refused', value: '' };   // file:, blob:, javascript:, ...
  return /^[^<>"'`\\\u0000-\u001f]{1,300}$/.test(v) ? { kind: 'relative', value: v } : { kind: 'refused', value: '' };
}
const BAD_VALUE = /url\s*\(|expression\s*\(|javascript:|vbscript:|@import|behaviou?r|-moz-binding|image-set\s*\(|image\s*\(|cross-fade\s*\(|element\s*\(|paint\s*\(|[\\<>\u0000-\u001f]/i;
export function parseDecls(text) {
  const out = []; let cur = ''; let q = ''; let depth = 0;
  for (const ch of String(text)) {
    if (q) { cur += ch; if (ch === q) q = ''; continue; }
    if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; }
    if (ch === '(') depth++; if (ch === ')') depth = Math.max(0, depth - 1);
    if (ch === ';' && depth === 0) { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  out.push(cur);
  return out.map((d) => { const i = d.indexOf(':'); return i < 0 ? null : [d.slice(0, i).trim().toLowerCase(), d.slice(i + 1).trim().replace(/\s+/g, ' ')]; }).filter(Boolean);
}
export function safeDecls(text, report) {
  const kept = [];
  for (const [p, v] of parseDecls(text)) {
    if (!/^-?[a-z][a-z0-9-]*$/.test(p) || v === '' || BAD_VALUE.test(v) || BAD_VALUE.test(p) || /^(behavior|-moz-binding|src)$/.test(p)) { report.styleDropped++; continue; }
    kept.push([p, v]);
  }
  return kept;
}
export const declText = (decls) => decls.map(([p, v]) => `${p}:${v}`).join(';');
export function safeCss(css, report) {
  let s = String(css).replace(/<!--|-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  // at-rules with a block (possibly nested one level) and at-rules without one are dropped
  s = s.replace(/@[a-z-]+[^{};]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/gi, () => { report.atRules++; return ''; }).replace(/@[a-z-]+[^{};]*;/gi, () => { report.atRules++; return ''; });
  let out = '';
  s.replace(/([^{}]+)\{([^{}]*)\}/g, (m, sel, body) => {
    sel = sel.trim().replace(/\s+/g, ' ');
    if (!/^[\w\s.,:#>*+~\-\[\]="']{1,500}$/.test(sel) || /[<\\]/.test(sel)) { report.rulesDropped++; return ''; }
    const decls = safeDecls(body, report);
    if (decls.length) out += `${sel}{${declText(decls)}}`;
    return '';
  });
  return /[<\\]/.test(out) ? '' : out;
}
export function sanitize(html) {
  const report = { comments: 0, dropped: {}, unwrapped: {}, attrsDropped: 0, styleDropped: 0, atRules: 0, rulesDropped: 0, hrefDropped: 0, images: [] };
  const doc = parseDocument(String(html), { decodeEntities: true, lowerCaseTags: true, lowerCaseAttributeNames: true });
  let css = '';
  const collect = (nodes) => { for (const n of nodes) { if (n.type === 'style') css += n.children.map((c) => c.data || '').join('') + '\n'; else if (n.children) collect(n.children); } };
  collect(doc.children);
  const walk = (nodes) => {
    const out = [];
    for (const n of nodes) {
      if (n.type === 'text') { out.push({ t: 'text', data: n.data }); continue; }
      if (n.type === 'comment' || n.type === 'directive' || n.type === 'cdata') { report.comments++; continue; }
      if (n.type !== 'tag' && n.type !== 'script' && n.type !== 'style') continue;
      const name = n.name;
      if (KEEP.has(name)) {
        const attrs = [];
        for (const [k, raw] of Object.entries(n.attribs)) {
          const allowed = GLOBAL.has(k) || (PER[name] && PER[name].has(k));
          if (!allowed) { report.attrsDropped++; continue; }
          if (k === 'style') { const d = safeDecls(raw, report); if (d.length) attrs.push(['style', declText(d)]); continue; }
          if (k === 'href') { const h = safeHref(raw); if (h) attrs.push(['href', h]); else report.hrefDropped++; continue; }
          if (k === 'src') { const c = classifySrc(raw); report.images.push(c.kind); if (c.kind !== 'refused') attrs.push(['src', c.value]); continue; }
          if (k === 'alt' || k === 'title') { attrs.push([k, raw.slice(0, 500)]); continue; }
          if (SIMPLE[k] && SIMPLE[k].test(raw.trim())) attrs.push([k, raw.trim()]); else report.attrsDropped++;
        }
        out.push({ t: 'el', name, attrs, children: VOID.has(name) ? [] : walk(n.children) });
      } else if (DROP.has(name) || /^(v|w|m|x|st1):/.test(name) || (name.startsWith('o:') && name !== 'o:p')) {
        report.dropped[name] = (report.dropped[name] || 0) + 1;
      } else {
        report.unwrapped[name] = (report.unwrapped[name] || 0) + 1;
        out.push(...walk(n.children));
      }
    }
    return out;
  };
  const tree = walk(doc.children);
  return { tree, css: safeCss(css, report), report };
}
export function serialize(tree, opts = {}) {
  let s = '';
  for (const n of tree) {
    if (n.t === 'text') { s += escText(n.data); continue; }
    s += `<${n.name}`;
    for (const [k, v] of n.attrs) {
      let val = v;
      if (opts.preview && k === 'href') val = '#';
      if (opts.preview && k === 'src' && !/^data:/i.test(v)) val = PLACEHOLDER;
      s += ` ${k}="${escAttr(val)}"`;
    }
    s += '>';
    if (!VOID.has(n.name)) s += `${serialize(n.children, opts)}</${n.name}>`;
  }
  return s;
}
export const output = (r, opts = {}) => (r.css ? `<style>${r.css}</style>` : '') + serialize(r.tree, opts);
// Pure text of a tree, for the look check: block boundaries become "\n", whitespace runs one space.
const BLOCK = new Set('table thead tbody tfoot tr td th caption div p h1 h2 h3 h4 h5 h6 ul ol li blockquote pre center hr br'.split(' '));
export function textOf(tree) {
  let s = '';
  const go = (nodes) => { for (const n of nodes) { if (n.t === 'text') s += n.data; else { if (BLOCK.has(n.name)) s += '\n'; if (n.name === 'img') s += '\uFFFC'; go(n.children); if (BLOCK.has(n.name)) s += '\n'; } } };
  go(tree);
  return s.replace(/[ \t\r\f\u00a0]+/g, ' ').replace(/ ?\n[ \n]*/g, '\n').trim();
}
export const linksOf = (tree) => { const out = []; const go = (nodes) => { for (const n of nodes) if (n.t === 'el') { if (n.name === 'a') { const h = n.attrs.find(([k]) => k === 'href'); if (h) out.push(h[1]); } go(n.children); } }; go(tree); return out; };
