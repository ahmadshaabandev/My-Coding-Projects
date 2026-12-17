// /tools/email-signature-generator: the preview document and the rendered look check (draw two versions of a
// signature in this browser and compare where everything is and how it looks).
//
// Build spec 5.2 (the preview) and 5.5 (layer 2 of the look check), 7.3 (reports/email-signature-tool/spec.md);
// carried over from the prototype SIG/scripts/final/look2.mjs. previewDocument and compare are pure and run in Node
// tests. snapshot needs a rendered document; mountPreview, frameContentSize, signatureWidth, innerWidth and renderSnapshot
// need a page; fitScale is pure (spec-round3.md 1.4: a preview wider than its box is scaled down to fit it).
//
// Every frame made here is sandboxed with "allow-same-origin" and nothing else, set before srcdoc and before the frame
// is attached: no script can run in it, and this page can still measure it. The HTML put into a frame is always the
// preview form of the sanitiser or the builder (every href "#", no address on another site), so a frame makes no
// request to another origin; the BUILD preview loads the icons and flags the visitor shows from this site
// (root-relative addresses, spec-round2.md 1.1).

const LIGHT = '#ffffff';
const DARK = '#121212';
/** The body margin of a preview document, on each side: a frame shows the signature uncut when it is the signature's
 * width plus twice this (spec-round3.md 1.4). */
export const PREVIEW_MARGIN_PX = 12;

/**
 * The srcdoc of a preview frame (5.2): a fixed document around the preview string. `background` is one of the two
 * preview backgrounds ('#121212' or 'dark' gives the dark one, anything else the light one). `snapshotMode` puts
 * overflow:hidden on the root, for the look check's frames only, so a scrollbar in one frame cannot shift widths.
 */
export function previewDocument(previewHtml, background, snapshotMode = false) {
  const colour = background === DARK || background === 'dark' ? DARK : LIGHT;
  const root = snapshotMode ? '<html style="overflow:hidden">' : '<html>';
  const body = `<body style="margin:${PREVIEW_MARGIN_PX}px;background:${colour};font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#222222">`;
  return `<!doctype html>${root}<head><meta charset="utf-8"></head>${body}${previewHtml == null ? '' : String(previewHtml)}</body></html>`;
}

/* ------------------------------------------------------------------ snapshot (needs a rendered document) */

const LEAF = 'td,th,p,li,div,h1,h2,h3,h4,h5,h6,blockquote,pre';
/** Runs of these are one space; U+00A0 is not folded: it is a visible space that does not collapse. */
const SPACE = /[ \t\r\n\f]+/g;
const rect = (r) => [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)];
const clear = (colour) => colour === 'transparent' || /^rgba\(\s*\d+,\s*\d+,\s*\d+,\s*0\s*\)$/.test(colour);

/**
 * What the look check compares (5.5, layer 2), read from a rendered document: the visible text; the text runs with
 * their styles; where each run starts; the box of every leaf block, picture and filled or bordered element; the size
 * of the body. Snapshot: { text, runs, starts, blocks, images, boxes, size }.
 */
export function snapshot(doc) {
  const body = doc.body;
  const win = doc.defaultView;
  const text = body.innerText.replace(SPACE, ' ').trim();
  const leaves = Array.from(body.querySelectorAll(LEAF));
  const blocks = leaves.filter((el) => !el.querySelector(LEAF)).map((el) => [el.tagName.toLowerCase()].concat(rect(el.getBoundingClientRect())));
  const images = Array.from(body.querySelectorAll('img')).map((el) => rect(el.getBoundingClientRect()));
  const boxes = [];
  for (const el of Array.from(body.querySelectorAll('*'))) {
    const cs = win.getComputedStyle(el);
    const widths = [cs.borderTopWidth, cs.borderRightWidth, cs.borderBottomWidth, cs.borderLeftWidth];
    const bordered = widths.some((width) => parseFloat(width) > 0);
    if (clear(cs.backgroundColor) && !bordered) continue;
    const border = bordered
      ? [widths.join(' '), [cs.borderTopStyle, cs.borderRightStyle, cs.borderBottomStyle, cs.borderLeftStyle].join(' '), [cs.borderTopColor, cs.borderRightColor, cs.borderBottomColor, cs.borderLeftColor].join(' ')].join('/')
      : 'none';
    boxes.push([el.tagName.toLowerCase(), rect(el.getBoundingClientRect()), clear(cs.backgroundColor) ? 'none' : cs.backgroundColor, border]);
  }
  const runs = [];
  const starts = [];
  const walker = doc.createTreeWalker(body, 4); // NodeFilter.SHOW_TEXT
  let node;
  while ((node = walker.nextNode())) {
    const words = node.data.replace(SPACE, '');
    if (words === '') continue;
    const parent = node.parentElement;
    if (!parent) continue;
    const cs = win.getComputedStyle(parent);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const block = parent.closest(LEAF) || body;
    const blockStyle = win.getComputedStyle(block);
    let background = 'none';
    for (let el = parent; el; el = el.parentElement) {
      const colour = win.getComputedStyle(el).backgroundColor;
      if (!clear(colour)) {
        background = colour;
        break;
      }
      if (el === body) break;
    }
    const lines = new Set();
    for (let el = parent; el; el = el.parentElement) {
      for (const line of win.getComputedStyle(el).textDecorationLine.split(' ')) if (line !== 'none') lines.add(line);
      if (el === block || el === body) break;
    }
    const key = [leaves.indexOf(block), cs.color, cs.fontFamily, cs.fontSize, cs.fontWeight, cs.fontStyle, cs.fontVariantCaps, Array.from(lines).sort().join(' ') || 'none', background, blockStyle.textAlign].join('|');
    const last = runs[runs.length - 1];
    if (last && last[0] === key) {
      last[1] += words;
      continue;
    }
    const range = doc.createRange();
    range.selectNodeContents(node);
    const first = Array.from(range.getClientRects()).find((r) => r.width > 0) || range.getBoundingClientRect();
    runs.push([key, words]);
    starts.push([Math.round(first.left), Math.round(first.top)]);
  }
  return { text, runs, starts, blocks, images, boxes, size: [body.scrollWidth, body.scrollHeight] };
}

/* ------------------------------------------------------------------ compare (pure) */

/**
 * The differences between two snapshots (5.5): text (with the first place that differs), style, text-position,
 * image-count, image-box, block-count, block-box, box-count, box, size. Positions and sizes may differ by up to
 * `tolerancePx` (lookTolerancePx, 1). An empty list: no difference found.
 */
export function compare(a, b, tolerancePx = 1) {
  const tol = typeof tolerancePx === 'number' && tolerancePx >= 0 ? tolerancePx : 1;
  const diffs = [];
  const near = (p, q) => Array.isArray(p) && Array.isArray(q) && p.length === q.length && p.every((v, i) => (typeof v === 'number' ? Math.abs(v - q[i]) <= tol : v === q[i]));
  if (a.text !== b.text) {
    let at = 0;
    while (at < a.text.length && a.text[at] === b.text[at]) at += 1;
    diffs.push({ kind: 'text', at, before: a.text.slice(Math.max(0, at - 12), at + 12), after: b.text.slice(Math.max(0, at - 12), at + 12) });
  }
  if (JSON.stringify(a.runs) !== JSON.stringify(b.runs)) diffs.push({ kind: 'style', before: a.runs.length, after: b.runs.length });
  else {
    let moved = 0;
    let worstPx = 0;
    a.starts.forEach((p, i) => {
      const q = b.starts[i];
      if (!near(p, q)) {
        moved += 1;
        worstPx = Math.max(worstPx, q ? Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1])) : 0);
      }
    });
    if (moved) diffs.push({ kind: 'text-position', moved, worstPx });
  }
  if (a.images.length !== b.images.length) diffs.push({ kind: 'image-count', before: a.images.length, after: b.images.length });
  else a.images.forEach((r, i) => {
    if (!near(r, b.images[i])) diffs.push({ kind: 'image-box', index: i, before: r, after: b.images[i] });
  });
  if (a.blocks.length !== b.blocks.length) diffs.push({ kind: 'block-count', before: a.blocks.length, after: b.blocks.length });
  else {
    let moved = 0;
    let worstPx = 0;
    a.blocks.forEach((r, i) => {
      const q = b.blocks[i];
      if (!near(r, q)) {
        moved += 1;
        worstPx = Math.max(worstPx, ...r.slice(1).map((v, j) => Math.abs(v - q[j + 1])));
      }
    });
    if (moved) diffs.push({ kind: 'block-box', moved, worstPx });
  }
  if (a.boxes.length !== b.boxes.length) diffs.push({ kind: 'box-count', before: a.boxes.length, after: b.boxes.length });
  else {
    let changed = 0;
    a.boxes.forEach((x, i) => {
      const y = b.boxes[i];
      if (x[0] !== y[0] || !near(x[1], y[1]) || x[2] !== y[2] || x[3] !== y[3]) changed += 1;
    });
    if (changed) diffs.push({ kind: 'box', changed });
  }
  if (!near(a.size, b.size)) diffs.push({ kind: 'size', before: a.size, after: b.size });
  return diffs;
}

/* ------------------------------------------------------------------ frames (need a page) */

/** A frame element, sandboxed before anything else is set on it. */
function sandboxedFrame(doc) {
  const frame = doc.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-same-origin');
  return frame;
}

/**
 * The visible preview (5.2): a sandboxed frame with a title and tabindex="-1", srcdoc set after the sandbox and before
 * the frame is attached; it replaces the container's children. Returns the frame.
 */
export function mountPreview(container, srcdoc, title) {
  const doc = container.ownerDocument || document;
  const frame = sandboxedFrame(doc);
  frame.setAttribute('title', String(title == null ? '' : title));
  frame.setAttribute('tabindex', '-1');
  frame.srcdoc = String(srcdoc == null ? '' : srcdoc);
  container.replaceChildren(frame);
  return frame;
}

/**
 * The size of what a frame shows: the width the document scrolls to and the height of its root element (the body
 * with its margins), which, unlike scrollHeight, does not grow with the frame. { width: 0, height: 0 } before load.
 */
export function frameContentSize(frame) {
  const doc = frame && frame.contentDocument;
  const root = doc && doc.documentElement;
  if (!root) return { width: 0, height: 0 };
  return { width: Math.ceil(root.scrollWidth), height: Math.ceil(root.getBoundingClientRect().height) };
}

/** Block-level boxes: as wide as their container whatever they hold, so their own edge says nothing of the content. */
const STRETCHED = /^(?:block|list-item|flex|grid|flow-root|table-caption)$/;
/** Elements with a size of their own (a picture) even when they are laid out as a block. */
const REPLACED = /^(?:img|svg|video|canvas|object|embed|iframe|input|button|select|textarea)$/i;

/**
 * The signature's own width in a loaded frame (spec-round3.md 1.4): from the body's left content edge to the right edge
 * of what it shows, rounded up. Unlike frameContentSize's width (the root's scrollWidth, never less than the frame),
 * it does not grow with the frame. 0 before load or without content.
 *
 * What it shows (OUT-1, PAG-1): every element and every run of text inside the body, at any depth. A block element
 * without a width of its own (Gmail's <div dir="ltr">, Outlook's <div class=WordSection1>, a <p>) is only as wide as the
 * body, so its own edge is not counted, only what it holds; a picture, and an element with a width in its style or its
 * width attribute, count. What an element with overflow other than visible hides is not counted. When the document is
 * wider than the frame, its scroll width is a lower bound (content that sticks out of a box it is in).
 */
export function signatureWidth(frame) {
  const doc = frame && frame.contentDocument;
  const body = doc && doc.body;
  if (!body) return 0;
  const box = body.getBoundingClientRect();
  const view = doc.defaultView;
  const styleOf = (element) => (view && typeof view.getComputedStyle === 'function' ? view.getComputedStyle(element) : null);
  const cs = styleOf(body);
  const left = box.left + (cs ? (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.paddingLeft) || 0) : 0);
  let right = left;
  const range = typeof doc.createRange === 'function' ? doc.createRange() : null;
  const walk = (parent) => {
    for (const node of Array.from(parent.childNodes || parent.children || [])) {
      if (node.nodeType === 3) {
        if (!range || !/\S/.test(node.nodeValue || '')) continue;
        range.selectNodeContents(node);
        for (const rect of Array.from(range.getClientRects())) if (rect.width > 0) right = Math.max(right, rect.right);
        continue;
      }
      if (node.nodeType !== undefined && node.nodeType !== 1) continue;
      const style = styleOf(node);
      if (style && style.display === 'none') continue;
      const ownWidth = REPLACED.test(String(node.tagName || '')) || Boolean(node.style && (node.style.width || node.style.minWidth))
        || Boolean(typeof node.getAttribute === 'function' && node.getAttribute('width'));
      if (!style || !STRETCHED.test(style.display) || ownWidth) right = Math.max(right, node.getBoundingClientRect().right);
      if (!style || !style.overflowX || style.overflowX === 'visible') walk(node);
    }
  };
  walk(body);
  const root = doc.documentElement;
  if (root && root.scrollWidth > root.clientWidth) right = Math.max(right, root.scrollWidth - ((view && view.scrollX) || 0));
  return Math.max(0, Math.ceil(right - left - 0.001));
}

/**
 * How much a preview is scaled down to fit its box (spec-round3.md 1.4): scale 1 and percent 100 when `need` fits
 * `available` (or either is not a positive number); otherwise available / need and that share in whole percent, rounded
 * down ("Shown at 85% to fit").
 */
export function fitScale(need, available) {
  const fits = !(typeof need === 'number' && typeof available === 'number' && Number.isFinite(need) && Number.isFinite(available)) || need <= available || available <= 0;
  if (fits) return { scale: 1, percent: 100 };
  const scale = available / need;
  return { scale, percent: Math.floor(scale * 100) };
}

/** The inner width of a preview box: its clientWidth less its left and right padding (spec-round3.md 1.4); 0 when it
 * is not laid out. */
export function innerWidth(element) {
  if (!element || typeof element.clientWidth !== 'number') return 0;
  const view = element.ownerDocument && element.ownerDocument.defaultView;
  const cs = view && typeof view.getComputedStyle === 'function' ? view.getComputedStyle(element) : null;
  const padding = cs ? (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0) : 0;
  return Math.max(0, Math.floor(element.clientWidth - padding));
}

/**
 * Layer 2 of the look check for one version (5.5): a hidden sandboxed frame `widthPx` wide, off screen with
 * visibility:hidden (display:none has no layout), the snapshot form of the preview document, a snapshot after load,
 * then the frame is removed. Rejects when the frame does not load or the snapshot throws within `timeoutMs`.
 */
export function renderSnapshot(previewHtml, widthPx, timeoutMs) {
  return new Promise((resolve, reject) => {
    const doc = document;
    const frame = sandboxedFrame(doc);
    frame.setAttribute('aria-hidden', 'true');
    frame.setAttribute('tabindex', '-1');
    frame.setAttribute('width', String(widthPx));
    frame.setAttribute('height', '100');
    frame.style.position = 'absolute';
    frame.style.left = '-10000px';
    frame.style.top = '0';
    frame.style.border = '0';
    frame.style.visibility = 'hidden';
    let settled = false;
    let timer = 0;
    const finish = (settle, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      frame.remove();
      settle(value);
    };
    timer = setTimeout(() => {
      const error = new Error('signature look check: the frame did not load in time');
      error.code = 'look-timeout';
      finish(reject, error);
    }, timeoutMs);
    frame.addEventListener('load', () => {
      try {
        const inner = frame.contentDocument;
        if (!inner || !inner.body) throw new Error('signature look check: the frame has no document');
        finish(resolve, snapshot(inner));
      } catch (error) {
        finish(reject, error);
      }
    }, { once: true });
    frame.srcdoc = previewDocument(previewHtml, LIGHT, true);
    doc.body.append(frame);
  });
}
