// Reference clean-up for Word/Outlook-generated signature HTML. Runs in a browser (needs DOMParser).
// Research prototype used for the measurements in research/size-and-storage.md; not production code.
//
// level 'A' = remove only what no mail client uses for display, Outlook classic (Word engine) included.
// level 'B' = also remove everything only the Word engine reads (VML, conditional comments, all mso-*,
//             classes, the <style> block after inlining it). For signatures used outside Outlook classic.
function cleanWordHtml(html, level) {
  const B = level === 'B';
  const removed = { condComments: 0, vml: 0, styleRules: 0, op: 0, msoDecls: 0, lang: 0, comments: 0, spansUnwrapped: 0 };
  let s = html;

  // ---- 1. conditional comments (string pass: the HTML parser sees them as plain comments) ----
  // downlevel-hidden form: <!--[if COND]> ... <![endif]-->
  s = s.replace(/<!--\[if\s+([^\]]*)\]>([\s\S]*?)<!\[endif\]-->/gi, (m, cond, inner) => {
    const c = cond.trim().toLowerCase();
    const isXmlIsland = /^gte mso \d+$/.test(c) && /^\s*<xml[\s>]/i.test(inner);   // LatentStyles, DocumentProperties, shapedefaults ...
    const isNotMso = c === '!mso';                                                  // "behavior:url(#default#VML)" block for old IE
    if (isXmlIsland || isNotMso) { removed.condComments++; return ''; }
    if (B) { if (/vml/.test(c)) removed.vml++; removed.condComments++; return ''; }
    return m;
  });
  if (B) s = s.replace(/<!\[if\s+[^\]]*\]>|<!\[endif\]>/gi, '');   // downlevel-revealed markers: keep the content, drop the markers

  const doc = new DOMParser().parseFromString(s, 'text/html');

  // ---- 2. head leftovers that point at files which never travel with an email ----
  doc.querySelectorAll('meta[name=ProgId],meta[name=Generator],meta[name=Originator],link[rel=File-List],link[rel=Edit-Time-Data],link[rel=themeData],link[rel=colorSchemeMapping],link[rel=OLE-Object-Data],link[rel=Preview]').forEach(n => n.remove());

  // ---- 3. <style> blocks ----
  const META_ONLY = /^(mso-(fareast|ansi|bidi)-language|mso-no-proof|mso-style-[a-z-]+|mso-(ascii|hansi|bidi|fareast)-theme-font|mso-theme(color|shade|tint)|mso-yfti-[a-z-]+|mso-pagination|mso-ligatures|mso-font-(charset|pitch|signature|alt|format|kerning)|mso-generic-font-family|mso-outline-level|mso-layout-grid-align|mso-(header|footer)-margin|mso-paper-source|mso-default-props|mso-bookmark|mso-ascii-font-family|mso-hansi-font-family|mso-fareast-font-family|mso-bidi-font-family|mso-bidi-font-size|mso-ansi-font-size|mso-(header|footer)|mso-page-[a-z-]+|mso-themecolor|mso-style-textfill-[a-z-]+|panose-1|tab-stops|mso-add-space|mso-data-placement)$/;
  const parseDecls = (text) => text.split(';').map(d => d.trim()).filter(Boolean).map(d => { const i = d.indexOf(':'); return i < 0 ? null : [d.slice(0, i).trim().toLowerCase(), d.slice(i + 1).trim().replace(/\s+/g, ' ')]; }).filter(Boolean);
  const tidyValue = (v) => v.replace(/(^|[\s,(])(-?)(\d*)\.0+(pt|px|cm|in|em|%)\b/g, '$1$2$3$4').replace(/(^|[\s,(])0(cm|pt|in|mm|px)\b/g, '$10').replace(/(^|\s)\.0001pt\b/g, '$10');
  const keepDecl = ([p]) => { if (B) return !/^mso-|^panose-1$|^tab-stops$/.test(p); return !META_ONLY.test(p); };
  const sheetRules = [];   // [selectorText, [[prop, value], ...]]
  doc.querySelectorAll('style').forEach(st => {
    let css = st.textContent.replace(/<!--|-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
    // strip @font-face descriptors without a src (Word writes only panose/charset), and @page rules
    css = css.replace(/@font-face\s*\{[^}]*\}/gi, m => /src\s*:/i.test(m) ? m : (removed.styleRules++, ''));
    css = css.replace(/@page[^{]*\{[^}]*\}/gi, () => (removed.styleRules++, ''));
    let out = '';
    css.replace(/([^{}]+)\{([^}]*)\}/g, (m, sel, body) => {
      sel = sel.trim().replace(/\s+/g, ' ');
      const all = parseDecls(body); const decls = all.filter(keepDecl).filter(([p]) => p !== 'page');
      removed.msoDecls += all.length - decls.length;
      if (!decls.length) { removed.styleRules++; return ''; }
      sheetRules.push([sel, decls]);
      out += sel.replace(/\s*,\s*/g, ',') + '{' + decls.map(([p, v]) => p + ':' + tidyValue(v)).join(';') + '}';
      return '';
    });
    if (B || !out) st.remove(); else st.textContent = out;
  });

  // ---- 4. inline the stylesheet (level B only) so the look survives without the <style> block ----
  const inlineOf = new Map();
  if (B) {
    for (const [sel, decls] of sheetRules) {
      for (let one of sel.split(',')) {
        one = one.trim(); if (/:(visited|hover|active|focus)/.test(one) || one.startsWith('@')) continue;
        one = one.replace(/^a:link$/, 'a[href]');
        let els = []; try { els = doc.querySelectorAll(one); } catch (e) { continue; }
        els.forEach(el => { const m = inlineOf.get(el) || new Map(); decls.forEach(([p, v]) => m.set(p, v)); inlineOf.set(el, m); });
      }
    }
  }

  // ---- 5. elements ----
  doc.querySelectorAll('*').forEach(el => {
    const tag = el.tagName.toLowerCase();
    if (tag === 'o:p') {
      const txt = el.textContent; const parentP = el.closest('p,div,td,li');
      const onlyNbsp = txt.replace(/ /g, '').trim() === '' && / /.test(txt);
      const parentOtherwiseEmpty = parentP && parentP.textContent.replace(/ /g, '').trim() === '' && !parentP.querySelector('img');
      if (onlyNbsp && parentOtherwiseEmpty) el.replaceWith(doc.createTextNode(' ')); else if (txt.trim() === '' || onlyNbsp) el.remove(); else el.replaceWith(...el.childNodes);
      removed.op++; return;
    }
    // lang picks the font for Han/Kana/Arabic text, so drop it only on plain Latin-script runs
    if (el.hasAttribute('lang') && tag !== 'html' && /^(en|fr|de|es|it|pt|nl|sv|da|nb|no|fi|pl|cs)\b/i.test(el.getAttribute('lang')) && !/[^\u0000-\u024f\u2000-\u206f\u20a0-\u20bf]/.test(el.textContent)) { el.removeAttribute('lang'); removed.lang++; }
    if (B) { ['v:shapes', 'o:spid', 'o:title'].forEach(a => el.removeAttribute(a)); }
    const original = el.hasAttribute('style') ? parseDecls(el.getAttribute('style')) : [];
    const kept = original.filter(keepDecl); removed.msoDecls += original.length - kept.length;
    let decls = kept;
    if (B) {
      const fromSheet = inlineOf.get(el);
      if (fromSheet) { const have = new Set(kept.map(([p]) => p)); decls = [...[...fromSheet].filter(([p]) => !have.has(p)), ...kept]; }
      el.removeAttribute('class');
    }
    if (decls.length) el.setAttribute('style', decls.map(([p, v]) => p + ':' + tidyValue(v)).join(';')); else el.removeAttribute('style');
  });
  if (B) {
    // unwrap spans/fonts that no longer carry anything
    let again = true;
    while (again) { again = false; doc.querySelectorAll('span').forEach(sp => { if (!sp.attributes.length) { sp.replaceWith(...sp.childNodes); removed.spansUnwrapped++; again = true; } }); }
    [...doc.documentElement.attributes].forEach(a => { if (/^xmlns/.test(a.name)) doc.documentElement.removeAttribute(a.name); });
  }

  // ---- 6. comments and whitespace ----
  const walker = doc.createTreeWalker(doc, NodeFilter.SHOW_COMMENT | NodeFilter.SHOW_TEXT); const kill = []; let n;
  const BLOCK = /^(HTML|HEAD|BODY|TABLE|TBODY|THEAD|TFOOT|TR|TD|TH|DIV|P|UL|OL|LI|H[1-6]|BR|META|TITLE|STYLE|LINK)$/;
  while ((n = walker.nextNode())) {
    if (n.nodeType === 8) { if (B || !/^\[(if|endif)/i.test(n.data)) { kill.push(n); removed.comments++; } continue; }
    const p = n.parentNode; if (!p || /^(STYLE|PRE|TEXTAREA|SCRIPT)$/.test(p.nodeName)) continue;
    let t = n.data.replace(/[ \t\r\n\f]+/g, ' ');
    if (t === ' ' && BLOCK.test(p.nodeName)) { const prev = n.previousSibling, next = n.nextSibling; const edge = (x) => !x || (x.nodeType === 1 && BLOCK.test(x.nodeName)); if (edge(prev) || edge(next)) t = ''; }   // only at block edges: a space between two inline runs is visible
    n.data = t;
  }
  kill.forEach(k => k.remove());

  const isFullDoc = /<html[\s>]/i.test(html);
  const out = isFullDoc ? doc.documentElement.outerHTML : doc.body.innerHTML;
  return { html: out, removed };
}
if (typeof module !== 'undefined') module.exports = { cleanWordHtml };
