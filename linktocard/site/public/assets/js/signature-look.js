// /tools/email-signature-generator: the preview document and the rendered look check (draw two versions of a
// signature in this browser and compare where everything is and how it looks).
//
// Build spec 5.2 (the preview) and 5.5 (layer 2 of the look check), 7.3 (reports/email-signature-tool/spec.md);
// carried over from the prototype SIG/scripts/final/look2.mjs. previewDocument and compare are pure and run in Node
// tests. snapshot, lastRowCell, cellAboveMadeWith and wideTextBlocks need a rendered document; mountPreview,
// frameContentSize, signatureWidth, naturalWidth, innerWidth and renderSnapshot need a page; fitScale is pure
// (spec-round3.md 1.4: a preview wider than its box is scaled down to fit it). naturalWidth is the width the meter
// reports and a preview frame needs (spec-round6.md 1.2: the signature's width when nothing forces it narrower, its
// paragraphs held).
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
 * Measured with the root's overflow hidden for the moment (put back before it returns): in a frame shorter than its
 * content, a scrollbar that takes room (desktop Chrome and Edge on Windows, Chrome on Linux, Safari with a mouse) would
 * lay the signature out narrower, and so taller, than the frame shows it once it is as tall as its content (review
 * finding R6-W1, spec-round6.md 1.2).
 */
export function frameContentSize(frame) {
  const doc = frame && frame.contentDocument;
  const root = doc && doc.documentElement;
  if (!root) return { width: 0, height: 0 };
  const style = root.style && typeof root.style.setProperty === 'function' ? root.style : null;
  const overflow = style ? savedProperty(style, 'overflow') : null;
  try {
    if (style) style.setProperty('overflow', 'hidden', 'important');
    return { width: Math.ceil(root.scrollWidth), height: Math.ceil(root.getBoundingClientRect().height) };
  } finally {
    if (style) restoreProperty(style, 'overflow', overflow);
  }
}

/** Block-level boxes: as wide as their container whatever they hold, so their own edge says nothing of the content. */
const STRETCHED = /^(?:block|list-item|flex|grid|flow-root|table-caption)$/;
/** Elements with a size of their own (a picture) even when they are laid out as a block. */
const REPLACED = /^(?:img|svg|video|canvas|object|embed|iframe|input|button|select|textarea)$/i;

/**
 * The signature's own width in a loaded frame, as laid out there (spec-round3.md 1.4): from the body's left content edge
 * to the right edge of what it shows, rounded up. Unlike frameContentSize's width (the root's scrollWidth, never less
 * than the frame), it does not grow with the frame; in a frame narrower than the signature it is the squeezed width
 * (text cells wrap), so naturalWidth lays the signature out first (spec-round6.md 1.2). 0 before load or without
 * content.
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

/** A style property's own value and priority, to put back later. */
function savedProperty(style, name) {
  return { value: style.getPropertyValue(name), priority: style.getPropertyPriority(name) };
}
function restoreProperty(style, name, saved) {
  if (saved.value) style.setProperty(name, saved.value, saved.priority);
  else style.removeProperty(name);
}

/**
 * The widths of the lines of `el` as laid out now: its text between line breaks (<br>), each from its leftmost to its
 * rightmost text. Inside naturalWidth the body is at max-content, so each is the line's width on one line.
 */
function lineWidths(doc, el) {
  const range = doc.createRange();
  const widths = [];
  let left = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  const endLine = () => {
    if (right > left) widths.push(right - left);
    left = Number.POSITIVE_INFINITY;
    right = Number.NEGATIVE_INFINITY;
  };
  const walk = (parent) => {
    for (const node of Array.from(parent.childNodes || [])) {
      if (node.nodeType === 3) {
        if (!/\S/.test(node.nodeValue || '')) continue;
        range.selectNodeContents(node);
        for (const r of Array.from(range.getClientRects())) {
          if (r.width <= 0) continue;
          left = Math.min(left, r.left);
          right = Math.max(right, r.right);
        }
      } else if (node.nodeType === 1) {
        if (/^br$/i.test(String(node.tagName || ''))) endLine();
        else walk(node);
      }
    }
  };
  walk(el);
  endLine();
  return widths;
}

/**
 * The signature's natural width in a loaded frame (spec-round6.md 1.2): its width when nothing forces it narrower, as
 * in a mail window wider than the signature, with its paragraphs (text made to wrap: what `paragraphsOf(doc)` returns)
 * held to the width of the rest. It does not depend on the frame's own width or height, the window or the device.
 * `keepLinesPx` (SHRINK: maxWidthPx; BUILD: 0, its disclaimer is held whole): the lines of a held paragraph (its text
 * between line breaks) that are not wider than this on one line are not paragraphs: they count with the rest.
 *
 * 0. The root's overflow is hidden while it measures: no scrollbar takes room from the layout (review finding R6-W1).
 * 1. The body is laid out at max-content (every line on one line) and the frame made as wide as that body and its
 *    margins: `all` = signatureWidth.
 * 2. Without paragraphs the width is `all`. Otherwise each paragraph's widest kept line is measured (on one line), the
 *    paragraphs are hidden (display none, important) and `rest` = signatureWidth. A paragraph with a kept line is then
 *    shown again as wide as that line (width and content-box sizing, important; its other lines wrap there) and `rest`
 *    = the larger of that and signatureWidth then (review findings R6-W2 and R6-W3).
 * 3. The paragraphs are put back as they were and the body laid out `rest` wide (the frame stays wider): the width is
 *    signatureWidth there (`rest`, or more when a paragraph holds a word longer than `rest`). When `rest` is 0 (the
 *    paragraphs are all there is) that is their longest word: text made to wrap never sets the width on one line.
 *
 * Returns { width, held }: `held` says a paragraph is wider than the signature on one line. Only CSSOM changes, each
 * undone before it returns (also when it throws): the root's overflow, the body's width, each paragraph's display, width
 * and box-sizing (their own value and priority) and the frame's style.width are what they were. { width: 0, held: false }
 * before load or without a frame.
 */
export function naturalWidth(frame, paragraphsOf, keepLinesPx = 0) {
  const doc = frame && frame.contentDocument;
  const body = doc && doc.body;
  if (!body) return { width: 0, held: false };
  const root = doc.documentElement;
  const rootStyle = root && root.style && typeof root.style.setProperty === 'function' ? root.style : null;
  const rootOverflow = rootStyle ? savedProperty(rootStyle, 'overflow') : null;
  const frameWidth = frame.style.width;
  const bodyWidth = savedProperty(body.style, 'width');
  /** Each paragraph's own properties that are changed, to put back: { el, saved: { name: { value, priority } } }. */
  let changed = [];
  const putBack = () => {
    for (const item of changed) for (const name of Object.keys(item.saved)) restoreProperty(item.el.style, name, item.saved[name]);
    changed = [];
  };
  const set = (item, name, value) => {
    if (!item.saved[name]) item.saved[name] = savedProperty(item.el.style, name);
    item.el.style.setProperty(name, value, 'important');
  };
  try {
    if (rootStyle) rootStyle.setProperty('overflow', 'hidden', 'important');
    body.style.setProperty('width', 'max-content');
    const wide = Math.ceil(body.getBoundingClientRect().width) + 2 * PREVIEW_MARGIN_PX;
    frame.style.width = `${wide}px`;
    const all = signatureWidth(frame);
    const paragraphs = paragraphsOf ? Array.from(paragraphsOf(doc) || []) : [];
    if (paragraphs.length === 0) return { width: all, held: false };
    const keep = keepLinesPx > 0 && typeof doc.createRange === 'function' ? keepLinesPx : 0;
    const items = paragraphs.map((el) => ({
      el,
      saved: {},
      kept: keep ? Math.max(0, ...lineWidths(doc, el).filter((width) => width <= keep)) : 0,
    }));
    changed = items;
    for (const item of items) set(item, 'display', 'none');
    let rest = signatureWidth(frame);
    const keeping = items.filter((item) => item.kept > 0);
    if (keeping.length > 0) {
      for (const item of keeping) {
        restoreProperty(item.el.style, 'display', item.saved.display);
        set(item, 'box-sizing', 'content-box');
        set(item, 'width', `${Math.ceil(item.kept)}px`);
      }
      rest = Math.max(rest, signatureWidth(frame));
    }
    putBack();
    body.style.setProperty('width', `${rest}px`);
    if (rest + 2 * PREVIEW_MARGIN_PX > wide) frame.style.width = `${rest + 2 * PREVIEW_MARGIN_PX}px`;
    const width = signatureWidth(frame);
    return { width, held: all > width };
  } finally {
    putBack();
    restoreProperty(body.style, 'width', bodyWidth);
    frame.style.width = frameWidth;
    if (rootStyle) restoreProperty(rootStyle, 'overflow', rootOverflow);
  }
}

/**
 * BUILD's paragraph (spec-round6.md 1.2): the only cell of the last row of the first table in the body, which is the
 * disclaimer's when the signature has one (spec-round4.md 2.1, polish 3), as an array of one; [] when there is no
 * table or that row has more than one cell.
 */
export function lastRowCell(doc) {
  return onlyCellOfRow(doc, 0);
}

/**
 * BUILD's paragraph when the "Made with Link To Card" line follows the disclaimer (spec-round6.md 2.14): the line is then
 * the last row of that table and its spacer the row before it, so the disclaimer is the only cell of the third row from
 * the end, as an array of one; [] when there is no such row or it has more than one cell. The line itself is not held:
 * it is short, and counts with the rest of the signature.
 */
export function cellAboveMadeWith(doc) {
  return onlyCellOfRow(doc, 2);
}

/** The only cell of the row `back` rows above the last of the first table in the body, as an array of one, or []. */
function onlyCellOfRow(doc, back) {
  const body = doc && doc.body;
  const table = body && body.querySelector('table');
  const rows = table && table.rows;
  if (!rows || rows.length <= back) return [];
  const cells = rows[rows.length - 1 - back].cells;
  return cells && cells.length === 1 ? [cells[0]] : [];
}

/** Whether `el` or an element around it is a cell that shares its row with another cell. */
function inSharedRow(el, body) {
  for (let node = el; node && node !== body; node = node.parentElement) {
    if (!/^t[dh]$/i.test(String(node.tagName || ''))) continue;
    const row = node.parentElement;
    const cells = row ? Array.from(row.children || []).filter((child) => /^t[dh]$/i.test(String(child.tagName || ''))) : [];
    if (cells.length > 1) return true;
  }
  return false;
}

/**
 * SHRINK's paragraphs (spec-round6.md 1.2), for a pasted signature that does not say which text is a disclaimer: every
 * leaf block (LEAF, holding no other one and no picture), not in a cell that shares its row with another cell, whose
 * text reaches more than `minPx` right of its own left edge (as laid out: at max-content inside naturalWidth, so the
 * text on one line). Such a block can also hold ordinary lines (a name and a phone line before the disclaimer, split by
 * <br>): SHRINK passes the same `minPx` to naturalWidth as `keepLinesPx`, so those lines count with the rest and only
 * the lines wider than `minPx` are held (review findings R6-W2, R6-W3).
 */
export function wideTextBlocks(doc, minPx) {
  const body = doc && doc.body;
  if (!body || typeof doc.createRange !== 'function') return [];
  const range = doc.createRange();
  const found = [];
  for (const el of Array.from(body.querySelectorAll(LEAF))) {
    if (el.querySelector(LEAF) || el.querySelector('img') || inSharedRow(el, body)) continue;
    range.selectNodeContents(el);
    let right = -Infinity;
    for (const r of Array.from(range.getClientRects())) if (r.width > 0) right = Math.max(right, r.right);
    if (right - el.getBoundingClientRect().left > minPx) found.push(el);
  }
  return found;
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
