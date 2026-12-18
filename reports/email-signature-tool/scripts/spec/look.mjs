// Prototype of the look check (reference for lane 2). snapshot() needs a rendered document; compare() is pure.
const LEAF = 'td,th,p,li,div,h1,h2,h3,h4,h5,h6,blockquote,pre';
const rect = (el) => { const r = el.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; };
export function snapshot(doc) {
  const body = doc.body; const win = doc.defaultView;
  const text = body.innerText.replace(/\s+/g, ' ').trim();
  const blocks = Array.from(body.querySelectorAll(LEAF)).filter((el) => !el.querySelector(LEAF)).map((el) => [el.tagName.toLowerCase()].concat(rect(el)));
  const images = Array.from(body.querySelectorAll('img')).map(rect);
  const runs = [];
  const walker = doc.createTreeWalker(body, 4);   // NodeFilter.SHOW_TEXT
  let node;
  while ((node = walker.nextNode())) {
    const t = node.data.replace(/\s+/g, '');
    if (t === '') continue;
    const cs = win.getComputedStyle(node.parentElement);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const key = [cs.color, cs.fontFamily, cs.fontSize, cs.fontWeight, cs.fontStyle, cs.textDecorationLine, cs.backgroundColor].join('|');
    const last = runs[runs.length - 1];
    if (last && last[0] === key) last[1] += t; else runs.push([key, t]);
  }
  return { text, runs, blocks, images, size: [body.scrollWidth, body.scrollHeight] };
}
export function compare(a, b, tol = 1) {
  const diffs = [];
  if (a.text !== b.text) { let i = 0; while (i < a.text.length && a.text[i] === b.text[i]) i++; diffs.push({ kind: 'text', at: i, before: a.text.slice(Math.max(0, i - 12), i + 12), after: b.text.slice(Math.max(0, i - 12), i + 12) }); }
  if (JSON.stringify(a.runs) !== JSON.stringify(b.runs)) diffs.push({ kind: 'style', before: a.runs.length, after: b.runs.length });
  const near = (p, q) => p.length === q.length && p.every((v, i) => (typeof v === 'number' ? Math.abs(v - q[i]) <= tol : v === q[i]));
  if (a.images.length !== b.images.length) diffs.push({ kind: 'image-count', before: a.images.length, after: b.images.length });
  else a.images.forEach((r, i) => { if (!near(r, b.images[i])) diffs.push({ kind: 'image-box', index: i, before: r, after: b.images[i] }); });
  if (a.blocks.length !== b.blocks.length) diffs.push({ kind: 'block-count', before: a.blocks.length, after: b.blocks.length });
  else { let moved = 0; let worst = 0; a.blocks.forEach((r, i) => { if (!near(r, b.blocks[i])) { moved++; worst = Math.max(worst, ...r.slice(1).map((v, j) => Math.abs(v - b.blocks[i][j + 1]))); } }); if (moved) diffs.push({ kind: 'block-box', moved, worstPx: worst }); }
  if (!near(a.size, b.size)) diffs.push({ kind: 'size', before: a.size, after: b.size });
  return diffs;
}
