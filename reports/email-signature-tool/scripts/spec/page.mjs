import { buildSignature, SAMPLE, OPTIONS } from './proto-core.mjs';
import { snapshot, compare } from './look.mjs';
const R = (window.__results = {});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const frame = (id, html, { width = 600, bg = '#ffffff', hidden = false } = {}) => new Promise((resolve) => {
  const f = document.createElement('iframe');
  f.id = id; f.setAttribute('sandbox', 'allow-same-origin'); f.width = String(width); f.height = '10';
  f.style.cssText = hidden ? 'position:absolute;left:-10000px;top:0;visibility:hidden;border:0' : 'display:block;border:1px solid #999;margin:4px 0';
  f.addEventListener('load', () => { f.height = String(f.contentDocument.documentElement.scrollHeight); resolve(f); }, { once: true });
  f.srcdoc = `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:12px;background:${bg};font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#222222">${html}</body></html>`;
  document.body.append(f);
});
// A local picture as a data: URL, the way the page will show the visitor's own file.
const c0 = document.createElement('canvas'); c0.width = 128; c0.height = 128; const g0 = c0.getContext('2d'); g0.fillStyle = '#2563eb'; g0.fillRect(0, 0, 128, 128); g0.fillStyle = '#ffffff'; g0.font = 'bold 60px Arial'; g0.fillText('EC', 22, 86);
const localPic = c0.toDataURL('image/png');

// ---------- 1. templates and badges
{
  const out = {};
  const variants = [];
  for (const t of ['side', 'stacked', 'divider', 'bar', 'compact']) for (const s of ['text', 'badge']) {
    if (t === 'compact' && s === 'badge') continue;
    const d = { ...SAMPLE, image: { ...SAMPLE.image, src: localPic }, cta: t === 'bar' ? { ...SAMPLE.cta, style: 'button' } : SAMPLE.cta };
    variants.push([`${t}-${s}`, buildSignature(d, { ...OPTIONS, template: t, socialStyle: s })]);
  }
  const html = variants.map(([id, h]) => `<div id="${id}" style="padding:0 0 14px 0">${h}</div>`).join('');
  for (const [fid, width, bg] of [['t-light', 600, '#ffffff'], ['t-dark', 600, '#121212'], ['t-phone', 375, '#ffffff']]) {
    const f = await frame(fid, html, { width, bg }); await wait(100); f.height = String(f.contentDocument.documentElement.scrollHeight);
    const doc = f.contentDocument; const o = (out[fid] = {});
    for (const [id] of variants) { const r = doc.querySelector(`#${id} > table`).getBoundingClientRect(); o[id] = [Math.round(r.width), Math.round(r.height)]; }
    o.frameScrollWidth = doc.documentElement.scrollWidth;
    if (fid === 't-light') {
      const cells = Array.from(doc.querySelectorAll('#side-badge td[bgcolor][width="22"]'));
      o.badges = cells.map((td) => { const r = td.getBoundingClientRect(); const cs = doc.defaultView.getComputedStyle(td); const a = td.querySelector('a'); return { w: r.width, h: r.height, bg: cs.backgroundColor, label: td.textContent, linkColor: doc.defaultView.getComputedStyle(a).color, deco: doc.defaultView.getComputedStyle(a).textDecorationLine, sameRow: Math.round(r.top) }; });
      const img = doc.querySelector('#side-badge img'); o.img = { nw: img.naturalWidth, w: img.getBoundingClientRect().width, h: img.getBoundingClientRect().height };
      const btn = doc.querySelector('#bar-text td[bgcolor]:not([width])'); const br = btn.getBoundingClientRect(); o.button = { w: Math.round(br.width), h: Math.round(br.height), bg: doc.defaultView.getComputedStyle(btn).backgroundColor };
      const bar = doc.querySelector('#bar-text td[width="4"]').getBoundingClientRect(); o.bar = { w: bar.width, h: Math.round(bar.height) };
    }
  }
  R.exp1 = out;
}

// ---------- 2. clipboard: our own exact string
const EXACT = buildSignature(SAMPLE, OPTIONS); const PLAIN = 'Alex Example\nSales Manager, Example Co';
R.exp2 = { exactLength: EXACT.length };
const mk = (id, fn) => { const b = document.createElement('button'); b.id = id; b.textContent = id; b.addEventListener('click', fn); document.body.append(b); };
mk('copy-event', () => {
  const onCopy = (e) => { e.clipboardData.setData('text/html', EXACT); e.clipboardData.setData('text/plain', PLAIN); e.preventDefault(); };
  document.addEventListener('copy', onCopy, { once: true });
  window.getSelection().removeAllRanges();
  R.exp2.execReturned = document.execCommand('copy');
  document.removeEventListener('copy', onCopy);
});
mk('copy-item', async () => {
  try { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([EXACT], { type: 'text/html' }), 'text/plain': new Blob([PLAIN], { type: 'text/plain' }) })]); R.exp2.itemWrote = true; } catch (e) { R.exp2.itemWrote = String(e); }
});
window.__readClip = async () => {
  const out = {};
  for (const [name, opt] of [['unsanitized', { unsanitized: ['text/html'] }], ['default', undefined]]) {
    try { const items = await navigator.clipboard.read(opt); for (const it of items) for (const t of it.types) { const s = await (await it.getType(t)).text(); out[`${name}:${t}`] = { length: s.length, exact: s === (t === 'text/html' ? EXACT : PLAIN), head: s.slice(0, 90) }; } } catch (e) { out[name] = String(e); }
  }
  return out;
};
window.__EXACT = EXACT;

// ---------- 3. hostile input
{
  const out = {};
  const hostile = await (await fetch('/hostile.html')).text();
  const hits = async () => (await (await fetch('/hits')).json());
  await fetch('/reset');
  const parsed = new DOMParser().parseFromString(hostile, 'text/html'); await wait(400);
  out.domparser = { pwned: window.__pwned ?? null, hits: await hits(), elements: parsed.querySelectorAll('*').length, scripts: parsed.querySelectorAll('script').length };
  await fetch('/reset');
  const tpl = document.createElement('template'); tpl.innerHTML = hostile; await wait(400);
  out.template = { pwned: window.__pwned ?? null, hits: await hits(), elements: tpl.content.querySelectorAll('*').length };
  await fetch('/reset');
  const raw = await frame('raw', hostile.replace(/<\/?(html|head|body)[^>]*>/gi, '')); await wait(600);
  out.rawInSandbox = { pwned: window.__pwned ?? null, hits: await hits() };
  raw.remove(); await fetch('/reset');
  const eng = await import('./out/signature-html.js');
  const t0 = performance.now(); const r = eng.sanitize(hostile); const ms = performance.now() - t0;
  const outHtml = eng.output(r); const prevHtml = eng.output(r, { preview: true });
  const f = await frame('clean', prevHtml); await wait(600);
  const d = f.contentDocument;
  out.sanitized = { ms: Math.round(ms * 10) / 10, pwned: window.__pwned ?? null, hits: await hits(), outputChars: outHtml.length, previewText: d.body.innerText.replace(/\s+/g, ' ').trim().slice(0, 160), imgs: d.querySelectorAll('img').length, imgsLoaded: Array.from(d.querySelectorAll('img')).filter((i) => i.naturalWidth > 0).length, scriptsInFrame: d.querySelectorAll('script,iframe,object,embed,form,svg,math,meta,base,link').length, handlers: Array.from(d.querySelectorAll('*')).filter((e) => Array.from(e.attributes).some((a) => /^on/i.test(a.name))).length, hrefs: Array.from(d.querySelectorAll('a[href]')).map((a) => a.getAttribute('href')), reserialisedSame: (() => { const again = eng.output(eng.sanitize(outHtml)); return again === outHtml; })() };
  R.exp3 = out;
}

// ---------- 4. PNG quantiser under the policy
{
  const out = {};
  const png = await import('./out/signature-png.js');
  const blob = await (await fetch('/logo.png')).blob(); out.sourceBytes = blob.size;
  const url = URL.createObjectURL(blob); const img = new Image(); img.src = url; await img.decode(); out.source = [img.naturalWidth, img.naturalHeight];
  const draw = (w, h, flatten) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; if (flatten) { g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); } g.drawImage(img, 0, 0, w, h); return c; };
  const toBlob = (c, type, q) => new Promise((res) => c.toBlob(res, type, q));
  for (const [w, h] of [[240, 80], [120, 40], [600, 200]]) {
    const c = draw(w, h, false); const data = c.getContext('2d').getImageData(0, 0, w, h).data;
    const colours = new Set(); let alpha = false; const u32 = new Uint32Array(data.buffer); for (let i = 0; i < u32.length; i++) { colours.add(u32[i]); if (data[i * 4 + 3] < 255) alpha = true; }
    const o = (out[`${w}x${h}`] = { distinctColours: colours.size, hasAlpha: alpha });
    o.canvasPng = (await toBlob(c, 'image/png')).size;
    for (const n of [0, 256, 64]) { const t = performance.now(); const bytes = png.encodePng(data.buffer, w, h, n); o[`upng${n}`] = bytes.byteLength; o[`upng${n}ms`] = Math.round(performance.now() - t); if (n === 256 && w === 240) { const b = new Blob([bytes], { type: 'image/png' }); const im = new Image(); im.src = URL.createObjectURL(b); await im.decode(); o.decodesBack = [im.naturalWidth, im.naturalHeight]; window.__png256 = b; } }
    const j = await toBlob(draw(w, h, true), 'image/jpeg', 0.8); o.jpeg80 = j.size; o.jpegType = j.type;
  }
  R.exp4 = out;
}

// ---------- 5. look check: the glued-words failure
{
  const out = {};
  const eng = await import('./out/signature-html.js');
  const base = `<table cellpadding="0" cellspacing="0" border="0">\n <tr>\n  <td style="padding:0 12px 0 0"><img src="sig_files/image001.png" width="64" height="64" alt="logo"></td>\n  <td style="font-family:Arial,sans-serif;font-size:13px;color:#333333">\n   <span style="font-weight:bold;color:#111111">Alex</span> <span style="color:#2563eb">Example</span><br>\n   <span>Sales Manager,</span>\n   <span>Example Co</span>\n  </td>\n </tr>\n</table>\n<p style="margin:0;font-family:Arial,sans-serif;font-size:11px;color:#767676">This  message   is confidential.</p>`;
  const naive = base.replace(/>\s+</g, '><').replace(/\s+/g, ' ');                       // glues "Alex" and "Example"
  const careful = (() => { const r = eng.sanitize(base); const BL = new Set(['table', 'tbody', 'tr', 'td', 'p', 'div', 'br']); const fix = (nodes, parentBlock) => { for (let i = 0; i < nodes.length; i++) { const n = nodes[i]; if (n.t === 'text') { n.data = n.data.replace(/[ \t\r\n\f]+/g, ' '); const edge = (x) => !x || (x.t === 'el' && BL.has(x.name)); if (n.data === ' ' && parentBlock && (edge(nodes[i - 1]) || edge(nodes[i + 1]))) n.data = ''; } else fix(n.children, BL.has(n.name)); } }; fix(r.tree, true); return eng.output(r); })();
  const colour = base.replace('color:#2563eb', 'color:#2563ea');
  const snap = async (id, html) => { const f = await frame(id, eng.output(eng.sanitize(html), { preview: true }), { hidden: true }); await wait(50); const s = snapshot(f.contentDocument); f.remove(); return s; };
  const b = await snap('lk-b', base);
  out.baseline = { text: b.text, runs: b.runs.length, blocks: b.blocks.length, images: b.images.length, size: b.size };
  out.naiveMinify = { bytes: [base.length, naive.length], diffs: compare(b, await snap('lk-n', naive)), pureTextEqual: eng.textOf(eng.sanitize(base).tree) === eng.textOf(eng.sanitize(naive).tree) };
  out.carefulMinify = { bytes: [base.length, careful.length], diffs: compare(b, await snap('lk-c', careful)), pureTextEqual: eng.textOf(eng.sanitize(base).tree) === eng.textOf(eng.sanitize(careful).tree) };
  out.colourChange = { diffs: compare(b, await snap('lk-k', colour)) };
  out.paddingChange = { diffs: compare(b, await snap('lk-p', base.replace('padding:0 12px 0 0', 'padding:0 16px 0 0'))) };
  // real Word-made files: the original against the research clean-up (level A), both through the sanitiser
  for (const name of ['w1', 'fixture']) {
    const orig = await (await fetch(`/word/${name}.orig`)).text(); const clean = await (await fetch(`/word/${name}.clean`)).text();
    const t0 = performance.now(); const so = eng.sanitize(orig); const sc = eng.sanitize(clean); const ms = performance.now() - t0;
    const a = await snap('lk-wo', orig); const c = await snap('lk-wc', clean);
    out[name] = { origChars: orig.length, sanitizedChars: eng.output(so).length, cleanedSanitizedChars: eng.output(sc).length, sanitizeMs: Math.round(ms), blocks: a.blocks.length, runs: a.runs.length, textChars: a.text.length, diffs: compare(a, c), pureTextEqual: eng.textOf(so.tree) === eng.textOf(sc.tree), dropped: so.report.dropped, comments: so.report.comments, images: so.report.images };
  }
  R.exp5 = out;
}
document.title = 'done';
