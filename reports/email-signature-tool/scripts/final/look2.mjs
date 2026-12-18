// Final-spec prototype of the rendered look check (reference for lane 2B). snapshot() needs a rendered document; compare() is pure.
const LEAF = 'td,th,p,li,div,h1,h2,h3,h4,h5,h6,blockquote,pre';
const rect = (r) => [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)];
const clear = (c) => c === 'transparent' || /^rgba\(\s*\d+,\s*\d+,\s*\d+,\s*0\s*\)$/.test(c);
const SPACE = /[ \t\r\n\f]+/g;                       // U+00A0 is not folded: it is a visible, non-collapsing space
export function snapshot(doc) {
  const body = doc.body; const win = doc.defaultView;
  const text = body.innerText.replace(SPACE, ' ').trim();
  const leaves = Array.from(body.querySelectorAll(LEAF));
  const blocks = leaves.filter((el) => !el.querySelector(LEAF)).map((el) => [el.tagName.toLowerCase()].concat(rect(el.getBoundingClientRect())));
  const images = Array.from(body.querySelectorAll('img')).map((el) => rect(el.getBoundingClientRect()));
  const boxes = [];
  for (const el of body.querySelectorAll('*')) {
    const cs = win.getComputedStyle(el);
    const widths = [cs.borderTopWidth, cs.borderRightWidth, cs.borderBottomWidth, cs.borderLeftWidth];
    const bordered = widths.some((w) => parseFloat(w) > 0);
    if (clear(cs.backgroundColor) && !bordered) continue;
    boxes.push([el.tagName.toLowerCase(), rect(el.getBoundingClientRect()), clear(cs.backgroundColor) ? 'none' : cs.backgroundColor,
      bordered ? [widths.join(' '), [cs.borderTopStyle, cs.borderRightStyle, cs.borderBottomStyle, cs.borderLeftStyle].join(' '), [cs.borderTopColor, cs.borderRightColor, cs.borderBottomColor, cs.borderLeftColor].join(' ')].join('/') : 'none']);
  }
  const runs = []; const starts = [];
  const walker = doc.createTreeWalker(body, 4);   // NodeFilter.SHOW_TEXT
  let node;
  while ((node = walker.nextNode())) {
    const t = node.data.replace(SPACE, '');
    if (t === '') continue;
    const parent = node.parentElement; const cs = win.getComputedStyle(parent);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const block = parent.closest(LEAF) || body; const bcs = win.getComputedStyle(block);
    let background = 'none'; const lines = new Set();
    for (let el = parent; el; el = el.parentElement) { const c = win.getComputedStyle(el).backgroundColor; if (!clear(c)) { background = c; break; } if (el === body) break; }
    for (let el = parent; el; el = el.parentElement) { for (const l of win.getComputedStyle(el).textDecorationLine.split(' ')) if (l !== 'none') lines.add(l); if (el === block || el === body) break; }
    const key = [leaves.indexOf(block), cs.color, cs.fontFamily, cs.fontSize, cs.fontWeight, cs.fontStyle, cs.fontVariantCaps, Array.from(lines).sort().join(' ') || 'none', background, bcs.textAlign].join('|');
    const last = runs[runs.length - 1];
    if (last && last[0] === key) { last[1] += t; continue; }
    const range = doc.createRange(); range.selectNodeContents(node);
    const first = Array.from(range.getClientRects()).find((r) => r.width > 0) || range.getBoundingClientRect();
    runs.push([key, t]); starts.push([Math.round(first.left), Math.round(first.top)]);
  }
  return { text, runs, starts, blocks, images, boxes, size: [body.scrollWidth, body.scrollHeight] };
}
export function compare(a, b, tol = 1) {
  const diffs = [];
  const near = (p, q) => p.length === q.length && p.every((v, i) => (typeof v === 'number' ? Math.abs(v - q[i]) <= tol : v === q[i]));
  if (a.text !== b.text) { let i = 0; while (i < a.text.length && a.text[i] === b.text[i]) i++; diffs.push({ kind: 'text', at: i, before: a.text.slice(Math.max(0, i - 12), i + 12), after: b.text.slice(Math.max(0, i - 12), i + 12) }); }
  if (JSON.stringify(a.runs) !== JSON.stringify(b.runs)) diffs.push({ kind: 'style', before: a.runs.length, after: b.runs.length });
  else { let moved = 0; let worst = 0; a.starts.forEach((p, i) => { if (!near(p, b.starts[i])) { moved++; worst = Math.max(worst, Math.abs(p[0] - b.starts[i][0]), Math.abs(p[1] - b.starts[i][1])); } }); if (moved) diffs.push({ kind: 'text-position', moved, worstPx: worst }); }
  if (a.images.length !== b.images.length) diffs.push({ kind: 'image-count', before: a.images.length, after: b.images.length });
  else a.images.forEach((r, i) => { if (!near(r, b.images[i])) diffs.push({ kind: 'image-box', index: i, before: r, after: b.images[i] }); });
  if (a.blocks.length !== b.blocks.length) diffs.push({ kind: 'block-count', before: a.blocks.length, after: b.blocks.length });
  else { let moved = 0; let worst = 0; a.blocks.forEach((r, i) => { if (!near(r, b.blocks[i])) { moved++; worst = Math.max(worst, ...r.slice(1).map((v, j) => Math.abs(v - b.blocks[i][j + 1]))); } }); if (moved) diffs.push({ kind: 'block-box', moved, worstPx: worst }); }
  if (a.boxes.length !== b.boxes.length) diffs.push({ kind: 'box-count', before: a.boxes.length, after: b.boxes.length });
  else { let changed = 0; a.boxes.forEach((x, i) => { const y = b.boxes[i]; if (x[0] !== y[0] || !near(x[1], y[1]) || x[2] !== y[2] || x[3] !== y[3]) changed++; }); if (changed) diffs.push({ kind: 'box', changed }); }
  if (!near(a.size, b.size)) diffs.push({ kind: 'size', before: a.size, after: b.size });
  return diffs;
}
