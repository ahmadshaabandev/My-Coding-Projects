// The preview document and the rendered look check of the email signature tool (spec 5.2, 5.5, 8.4, lane 2b):
// site/public/assets/js/signature-look.js, imported as Node imports it.
//
// compare and previewDocument are pure and tested on hand-made snapshots. snapshot needs a rendered document, so it and
// the drawing part of renderSnapshot run only in a browser and are not executed here; mountPreview and the frame
// handling of renderSnapshot (sandbox first, removal, the time limit) are tested with a small fake document that records
// what is done to the frame.
import { afterEach, describe, expect, it } from 'vitest';
import { SIGNATURE } from '../../src/config';
// @ts-expect-error - a plain browser module without types
import * as look from '../../site/public/assets/js/signature-look.js';

type Snapshot = {
  text: string;
  runs: Array<[string, string]>;
  starts: Array<[number, number]>;
  blocks: Array<[string, number, number, number, number]>;
  images: Array<[number, number, number, number]>;
  boxes: Array<[string, [number, number, number, number], string, string]>;
  size: [number, number];
};
type Diff = { kind: string; [key: string]: unknown };

const TOL = SIGNATURE.lookTolerancePx;

/** A snapshot of a small two-cell signature, as snapshot() returns it. */
function baseSnapshot(): Snapshot {
  return {
    text: 'Alex Example Sales Manager, Example Co',
    runs: [
      ['1|rgb(17, 17, 17)|Arial, sans-serif|13px|700|normal|normal|none|none|start', 'Alex'],
      ['1|rgb(37, 99, 235)|Arial, sans-serif|13px|400|normal|normal|none|none|start', 'Example'],
      ['1|rgb(51, 51, 51)|Arial, sans-serif|13px|400|normal|normal|none|none|start', 'SalesManager,ExampleCo'],
    ],
    starts: [[88, 12], [121, 12], [88, 27]],
    blocks: [['td', 12, 12, 76, 64], ['td', 88, 12, 150, 64]],
    images: [[12, 12, 64, 64]],
    boxes: [['td', [88, 12, 150, 64], 'none', '0px 0px 0px 2px/none none none solid/rgb(0, 0, 0) rgb(0, 0, 0) rgb(0, 0, 0) rgb(37, 99, 235)']],
    size: [576, 88],
  };
}
const copy = (s: Snapshot): Snapshot => JSON.parse(JSON.stringify(s)) as Snapshot;
const kinds = (diffs: Diff[]): string[] => diffs.map((diff) => diff.kind);

describe('compare (5.5)', () => {
  it('finds no difference between a snapshot and its copy', () => {
    expect(look.compare(baseSnapshot(), copy(baseSnapshot()), TOL)).toEqual([]);
  });

  it('text: says where the text first differs', () => {
    const b = copy(baseSnapshot());
    b.text = 'AlexExample Sales Manager, Example Co';
    const diffs = look.compare(baseSnapshot(), b, TOL) as Diff[];
    expect(diffs).toEqual([{ kind: 'text', at: 4, before: 'Alex Example Sal', after: 'AlexExample Sale' }]);
  });

  it('style: a run with another colour, font, weight, decoration or background', () => {
    const b = copy(baseSnapshot());
    b.runs[1]![0] = b.runs[1]![0].replace('rgb(37, 99, 235)', 'rgb(37, 99, 234)');
    expect(kinds(look.compare(baseSnapshot(), b, TOL))).toEqual(['style']);
    const merged = copy(baseSnapshot());
    merged.runs.splice(1, 1);
    merged.starts.splice(1, 1);
    expect(look.compare(baseSnapshot(), merged, TOL)).toEqual([{ kind: 'style', before: 3, after: 2 }]);
  });

  it('style: two outputs that differ only in their font stack (spec-round2.md 1.15) differ in the families Chromium reports', () => {
    // The run keys of a font change: Chromium reports the computed font-family list of each stack.
    const arial = copy(baseSnapshot());
    const georgia = copy(baseSnapshot());
    georgia.runs = georgia.runs.map(([key, text]) => [key.replace('Arial, sans-serif', 'Georgia, "Times New Roman", serif'), text]);
    expect(kinds(look.compare(arial, georgia, TOL))).toEqual(['style']);
    // Only the name's font or weight changes: still a style difference.
    const name = copy(baseSnapshot());
    name.runs[0]![0] = name.runs[0]![0].replace('Arial, sans-serif', '"Segoe UI", system-ui, -apple-system, Roboto, Arial, sans-serif');
    expect(kinds(look.compare(arial, name, TOL))).toEqual(['style']);
    const regular = copy(baseSnapshot());
    regular.runs[0]![0] = regular.runs[0]![0].replace('|700|', '|400|');
    expect(kinds(look.compare(arial, regular, TOL))).toEqual(['style']);
  });

  it('text-position: how many runs moved and by how much at most (checked only when the runs are the same)', () => {
    const b = copy(baseSnapshot());
    b.starts[1] = [125, 12];
    b.starts[2] = [88, 30];
    expect(look.compare(baseSnapshot(), b, TOL)).toEqual([{ kind: 'text-position', moved: 2, worstPx: 4 }]);
    b.runs[0]![0] = b.runs[0]![0].replace('700', '400');
    expect(kinds(look.compare(baseSnapshot(), b, TOL))).toEqual(['style']);
  });

  it('image-count and image-box', () => {
    const fewer = copy(baseSnapshot());
    fewer.images = [];
    expect(look.compare(baseSnapshot(), fewer, TOL)).toEqual([{ kind: 'image-count', before: 1, after: 0 }]);
    const larger = copy(baseSnapshot());
    larger.images[0] = [12, 12, 128, 128];
    expect(look.compare(baseSnapshot(), larger, TOL)).toEqual([{ kind: 'image-box', index: 0, before: [12, 12, 64, 64], after: [12, 12, 128, 128] }]);
  });

  it('block-count and block-box', () => {
    const fewer = copy(baseSnapshot());
    fewer.blocks.pop();
    expect(look.compare(baseSnapshot(), fewer, TOL)).toEqual([{ kind: 'block-count', before: 2, after: 1 }]);
    const wider = copy(baseSnapshot());
    wider.blocks[1] = ['td', 88, 12, 165, 64];
    expect(look.compare(baseSnapshot(), wider, TOL)).toEqual([{ kind: 'block-box', moved: 1, worstPx: 15 }]);
    const otherTag = copy(baseSnapshot());
    otherTag.blocks[0] = ['div', 12, 12, 76, 64];
    expect(kinds(look.compare(baseSnapshot(), otherTag, TOL))).toEqual(['block-box']);
  });

  it('box-count and box: a lost fill, another border colour', () => {
    const lost = copy(baseSnapshot());
    lost.boxes = [];
    expect(look.compare(baseSnapshot(), lost, TOL)).toEqual([{ kind: 'box-count', before: 1, after: 0 }]);
    const recoloured = copy(baseSnapshot());
    recoloured.boxes[0]![3] = recoloured.boxes[0]![3].replace('rgb(37, 99, 235)', 'rgb(220, 38, 38)');
    expect(look.compare(baseSnapshot(), recoloured, TOL)).toEqual([{ kind: 'box', changed: 1 }]);
    const filled = copy(baseSnapshot());
    filled.boxes[0]![2] = 'rgb(255, 255, 255)';
    expect(kinds(look.compare(baseSnapshot(), filled, TOL))).toEqual(['box']);
  });

  it('size', () => {
    const b = copy(baseSnapshot());
    b.size = [576, 103];
    expect(look.compare(baseSnapshot(), b, TOL)).toEqual([{ kind: 'size', before: [576, 88], after: [576, 103] }]);
  });

  it('the tolerance edge: 1 px passes, 2 px fails, for every position and size', () => {
    const moved = (px: number): Snapshot => {
      const b = copy(baseSnapshot());
      b.starts = b.starts.map(([x, y]) => [x + px, y]);
      b.blocks = b.blocks.map(([tag, x, y, w, h]) => [tag, x, y, w + px, h]);
      b.images = b.images.map(([x, y, w, h]) => [x, y + px, w, h]);
      b.boxes = b.boxes.map(([tag, [x, y, w, h], bg, border]) => [tag, [x, y, w, h + px], bg, border]);
      b.size = [b.size[0], b.size[1] + px];
      return b;
    };
    expect(look.compare(baseSnapshot(), moved(1), TOL)).toEqual([]);
    expect(look.compare(baseSnapshot(), moved(-1), TOL)).toEqual([]);
    expect(kinds(look.compare(baseSnapshot(), moved(2), TOL))).toEqual(['text-position', 'image-box', 'block-box', 'box', 'size']);
    expect(TOL).toBe(1);
  });

  it('reports every kind at once when everything differs', () => {
    const b: Snapshot = { text: 'x', runs: [], starts: [], blocks: [], images: [], boxes: [], size: [10, 10] };
    expect(kinds(look.compare(baseSnapshot(), b, TOL))).toEqual(['text', 'style', 'image-count', 'block-count', 'box-count', 'size']);
  });
});

describe('previewDocument (5.2)', () => {
  it('is the fixed document around the preview string; overflow:hidden on the root only in the snapshot form', () => {
    const visible = look.previewDocument('<p>Hi</p>', '#ffffff') as string;
    expect(visible).toBe('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:12px;background:#ffffff;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#222222"><p>Hi</p></body></html>');
    const snap = look.previewDocument('<p>Hi</p>', '#ffffff', true) as string;
    expect(snap.startsWith('<!doctype html><html style="overflow:hidden"><head>')).toBe(true);
    expect(visible).not.toContain('overflow');
  });

  it('the background is one of the two colours, whatever is passed', () => {
    expect(look.previewDocument('', '#121212')).toContain('background:#121212;');
    for (const other of ['#ffffff', 'red', 'url(https://example.com/x.png)', undefined, '#121212;color:red']) {
      const doc = look.previewDocument('', other) as string;
      expect(doc, String(other)).toContain('background:#ffffff;');
      expect(doc).not.toContain('example.com');
    }
  });
});

/* ------------------------------------------------------------------ frames, with a fake document */

type Call = [string, ...unknown[]];
/** A frame element that records attribute and property changes in `calls`. */
function fakeFrame(calls: Call[]) {
  const attributes: Record<string, string> = {};
  const listeners: Record<string, Array<() => void>> = {};
  const style: Record<string, string> = {};
  const frame = {
    tagName: 'IFRAME',
    style,
    contentDocument: null as unknown,
    setAttribute(name: string, value: string) {
      calls.push(['setAttribute', name, value]);
      attributes[name] = value;
    },
    getAttribute: (name: string) => attributes[name] ?? null,
    set srcdoc(value: string) {
      calls.push(['srcdoc', value]);
      attributes.srcdoc = value;
    },
    get srcdoc() {
      return attributes.srcdoc ?? '';
    },
    addEventListener(type: string, fn: () => void) {
      (listeners[type] ??= []).push(fn);
    },
    fire(type: string) {
      for (const fn of listeners[type] ?? []) fn();
    },
    remove() {
      calls.push(['remove']);
    },
  };
  return frame;
}
function fakeDocument(calls: Call[]) {
  const frames: Array<ReturnType<typeof fakeFrame>> = [];
  const doc = {
    frames,
    createElement(tag: string) {
      calls.push(['createElement', tag]);
      const frame = fakeFrame(calls);
      frames.push(frame);
      return frame;
    },
    body: { append: (node: unknown) => calls.push(['append', node === frames[frames.length - 1]]) },
  };
  return doc;
}
const order = (calls: Call[]) => calls.map((call) => (call[0] === 'setAttribute' ? `${call[0]}:${String(call[1])}` : call[0]));

describe('mountPreview (5.2)', () => {
  it('sets sandbox to allow-same-origin before srcdoc and before the frame is attached; title and tabindex too', () => {
    const calls: Call[] = [];
    const doc = fakeDocument(calls);
    const container = {
      ownerDocument: doc,
      replaceChildren: (...nodes: unknown[]) => calls.push(['replaceChildren', nodes.length === 1 && nodes[0] === doc.frames[0]]),
    };
    const frame = look.mountPreview(container, '<!doctype html><p>x</p>', 'Preview of your signature');
    expect(frame).toBe(doc.frames[0]);
    const steps = order(calls);
    expect(steps[0]).toBe('createElement');
    expect(steps[1]).toBe('setAttribute:sandbox');
    expect(calls[1]).toEqual(['setAttribute', 'sandbox', 'allow-same-origin']);
    expect(steps.indexOf('setAttribute:sandbox')).toBeLessThan(steps.indexOf('srcdoc'));
    expect(steps.indexOf('srcdoc')).toBeLessThan(steps.indexOf('replaceChildren'));
    expect(calls[calls.length - 1]).toEqual(['replaceChildren', true]);
    expect(frame.getAttribute('title')).toBe('Preview of your signature');
    expect(frame.getAttribute('tabindex')).toBe('-1');
    expect(frame.srcdoc).toBe('<!doctype html><p>x</p>');
  });
});

describe('frameContentSize', () => {
  it('reads the scroll width and the height of the root element; 0 x 0 before the frame has a document', () => {
    expect(look.frameContentSize({ contentDocument: null })).toEqual({ width: 0, height: 0 });
    expect(look.frameContentSize(null)).toEqual({ width: 0, height: 0 });
    const root = { scrollWidth: 412.2, getBoundingClientRect: () => ({ height: 96.4 }) };
    expect(look.frameContentSize({ contentDocument: { documentElement: root } })).toEqual({ width: 413, height: 97 });
  });

  it('measures with the root\'s overflow hidden (no scrollbar narrows the layout it measures), then puts the root\'s own value back (R6-W1)', () => {
    const props = new Map<string, [string, string]>([['overflow', ['scroll', 'important']]]);
    const style = {
      getPropertyValue: (name: string) => props.get(name)?.[0] ?? '',
      getPropertyPriority: (name: string) => props.get(name)?.[1] ?? '',
      setProperty: (name: string, value: string, priority = '') => void props.set(name, [value, priority]),
      removeProperty: (name: string) => void props.delete(name),
    };
    // A frame 150 px high showing a taller signature: with a scrollbar the layout is 15 px narrower and wraps a line more.
    const root = { style, get scrollWidth() { return 400; }, getBoundingClientRect: () => ({ height: props.get('overflow')?.[0] === 'hidden' ? 180 : 198 }) };
    expect(look.frameContentSize({ contentDocument: { documentElement: root } })).toEqual({ width: 400, height: 180 });
    expect(props.get('overflow')).toEqual(['scroll', 'important']);
    props.delete('overflow');
    expect(look.frameContentSize({ contentDocument: { documentElement: root } }).height).toBe(180);
    expect(props.has('overflow')).toBe(false);
  });
});

describe('renderSnapshot: the frame handling (the snapshot itself needs a browser)', () => {
  const saved = (globalThis as { document?: unknown }).document;
  afterEach(() => {
    (globalThis as { document?: unknown }).document = saved;
  });

  it('a hidden sandboxed frame, sandbox before srcdoc before attaching; rejects with look-timeout and removes the frame', async () => {
    const calls: Call[] = [];
    const doc = fakeDocument(calls);
    (globalThis as { document?: unknown }).document = doc;
    const error = await look.renderSnapshot('<p>x</p>', SIGNATURE.lookFrameWidthPx, 20).then(
      () => null,
      (e: { code?: string }) => e,
    );
    expect(error?.code).toBe('look-timeout');
    const steps = order(calls);
    expect(calls[1]).toEqual(['setAttribute', 'sandbox', 'allow-same-origin']);
    expect(steps.indexOf('setAttribute:sandbox')).toBeLessThan(steps.indexOf('srcdoc'));
    expect(steps.indexOf('srcdoc')).toBeLessThan(steps.indexOf('append'));
    expect(steps[steps.length - 1]).toBe('remove');
    const frame = doc.frames[0]!;
    expect(frame.getAttribute('width')).toBe('600');
    expect(frame.style.visibility).toBe('hidden');
    expect(frame.style.position).toBe('absolute');
    expect(frame.style.left).toBe('-10000px');
    expect(frame.srcdoc).toBe(look.previewDocument('<p>x</p>', '#ffffff', true));
  });

  it('rejects and removes the frame when the loaded frame has no document', async () => {
    const calls: Call[] = [];
    const doc = fakeDocument(calls);
    (globalThis as { document?: unknown }).document = doc;
    const pending = look.renderSnapshot('<p>x</p>', 600, 5000);
    doc.frames[0]!.fire('load');
    await expect(pending).rejects.toThrow(/no document/);
    expect(order(calls).filter((step) => step === 'remove')).toHaveLength(1);
  });
});

/* ------------------------------------------------------------------ round 3 (spec-round3.md 1.4, test B5) */

describe('fitScale and signatureWidth: a preview never cuts the signature (spec-round3.md 1.4)', () => {
  it('fitScale: 1 and 100 when it fits or nothing is measured; else available / need, the percent rounded down', () => {
    expect(look.fitScale(300, 351)).toEqual({ scale: 1, percent: 100 });
    expect(look.fitScale(351, 351)).toEqual({ scale: 1, percent: 100 });
    expect(look.fitScale(400, 340)).toEqual({ scale: 0.85, percent: 85 });
    // Rounded down, never up: 340 / 373 = 0.9115... is 91 %, and 339 / 340 = 0.997 is 99 %, not 100 %.
    expect(look.fitScale(373, 340)).toEqual({ scale: 340 / 373, percent: 91 });
    expect(look.fitScale(340, 339).percent).toBe(99);
    // The same answer whatever the box: only the two numbers count (the lead checks a 375 px page in Chromium).
    expect(look.fitScale(800, 400)).toEqual({ scale: 0.5, percent: 50 });
    // A box of no width (not laid out, hidden) or numbers that are not numbers: no scaling.
    for (const [need, available] of [[400, 0], [400, -5], [Number.NaN, 300], [400, Number.POSITIVE_INFINITY], [undefined, 300], ['400', 300]]) {
      expect(look.fitScale(need, available), `${need} ${available}`).toEqual({ scale: 1, percent: 100 });
    }
  });

  /** A loaded frame whose body (margin 12, content edge at 12) holds children with these right edges. */
  const frameWith = (rights: number[], body: { left?: number; paddingLeft?: string; borderLeftWidth?: string } = {}) => {
    const children = rights.map((right) => ({ getBoundingClientRect: () => ({ right }) }));
    const element = { children, getBoundingClientRect: () => ({ left: body.left ?? 12 }) };
    const style = { paddingLeft: body.paddingLeft ?? '0px', borderLeftWidth: body.borderLeftWidth ?? '0px' };
    return { contentDocument: { body: element, defaultView: { getComputedStyle: () => style } } };
  };

  it('signatureWidth: from the body\'s left content edge to its widest child\'s right edge, rounded up; 0 before load', () => {
    expect(look.signatureWidth(frameWith([355]))).toBe(343);
    expect(look.signatureWidth(frameWith([200.2, 412.5, 90]))).toBe(401);
    // A child wider than the frame counts in full (getBoundingClientRect is not clipped by the frame).
    expect(look.signatureWidth(frameWith([1012]))).toBe(1000);
    // Padding and border of the body move its content edge.
    expect(look.signatureWidth(frameWith([355], { paddingLeft: '4px', borderLeftWidth: '1px' }))).toBe(338);
    expect(look.signatureWidth(frameWith([]))).toBe(0);
    expect(look.signatureWidth({ contentDocument: null })).toBe(0);
    expect(look.signatureWidth(null)).toBe(0);
  });

  /**
   * A loaded frame with a real tree (OUT-1, PAG-1): each node { tag, display, right, width?, style?, overflow?, text?,
   * children? }; a text node's runs end at `right`. The body's content edge is at 12; the root's scroll and client widths
   * are given.
   */
  type FakeNode = { tag?: string; display?: string; right: number; width?: string; style?: Record<string, string>; overflow?: string; text?: string; children?: FakeNode[] };
  const frameTree = (children: FakeNode[], root: { scrollWidth: number; clientWidth: number } = { scrollWidth: 520, clientWidth: 520 }) => {
    const styles = new Map<unknown, Record<string, string>>();
    const make = (node: FakeNode): unknown => {
      if (node.text !== undefined) return { nodeType: 3, nodeValue: node.text, right: node.right };
      const element = {
        nodeType: 1, tagName: (node.tag ?? 'div').toUpperCase(), style: node.style ?? {}, childNodes: (node.children ?? []).map(make),
        getAttribute: (name: string) => (name === 'width' ? node.width ?? null : null), getBoundingClientRect: () => ({ right: node.right }),
      };
      styles.set(element, { display: node.display ?? 'block', overflowX: node.overflow ?? 'visible', paddingLeft: '0px', borderLeftWidth: '0px' });
      return element;
    };
    const body = { nodeType: 1, tagName: 'BODY', childNodes: children.map(make), getBoundingClientRect: () => ({ left: 12, right: 508 }) };
    styles.set(body, { display: 'block', overflowX: 'visible', paddingLeft: '0px', borderLeftWidth: '0px' });
    let selected: { right: number } | null = null;
    const range = { selectNodeContents: (node: { right: number }) => { selected = node; }, getClientRects: () => [{ width: 10, right: selected!.right }] };
    return { contentDocument: { body, documentElement: root, createRange: () => range, defaultView: { scrollX: 0, getComputedStyle: (el: unknown) => styles.get(el) } } };
  };

  it('signatureWidth measures what a block wrapper holds, not the wrapper (a pasted Gmail or Outlook signature; OUT-1, PAG-1)', () => {
    // <div dir="ltr"><table width="720">: the div ends at the body's edge (508), the table at 732 (and the root scrolls to it).
    expect(look.signatureWidth(frameTree([{ right: 508, children: [{ tag: 'table', display: 'table', right: 732 }] }], { scrollWidth: 732, clientWidth: 520 }))).toBe(720);
    // The same table, 400 wide, in a div of a wide frame: 400, not the div's 496.
    expect(look.signatureWidth(frameTree([{ right: 508, children: [{ tag: 'table', display: 'table', right: 412 }] }]))).toBe(400);
    // <p><img width="700" style="display:block">: a picture counts even laid out as a block.
    expect(look.signatureWidth(frameTree([{ tag: 'p', right: 508, children: [{ tag: 'img', display: 'block', width: '700', right: 712 }] }]))).toBe(700);
    // Text that runs past its block counts by its own rects; a block with a width in its style counts as a whole.
    expect(look.signatureWidth(frameTree([{ right: 508, children: [{ text: 'Alex Example', right: 112 }] }]))).toBe(100);
    expect(look.signatureWidth(frameTree([{ right: 612, style: { width: '600px' }, children: [{ text: 'Alex', right: 52 }] }]))).toBe(600);
    // What a clipping box hides does not count; what display:none hides does not count; white space does not count.
    expect(look.signatureWidth(frameTree([{ tag: 'span', display: 'inline-block', right: 212, overflow: 'hidden', children: [{ tag: 'img', right: 900 }] }]))).toBe(200);
    expect(look.signatureWidth(frameTree([{ right: 508, children: [{ tag: 'span', display: 'none', right: 900 }, { text: '  ', right: 700 }, { tag: 'table', display: 'table', right: 312 }] }]))).toBe(300);
    // Content that sticks out of a box without being an element of its own: the root's scroll width is a lower bound.
    expect(look.signatureWidth(frameTree([{ right: 508 }], { scrollWidth: 652, clientWidth: 520 }))).toBe(640);
  });

  it('innerWidth: the box\'s clientWidth less its left and right padding; 0 when it is not laid out', () => {
    const box = (clientWidth: unknown, padding: string) => ({ clientWidth, ownerDocument: { defaultView: { getComputedStyle: () => ({ paddingLeft: padding, paddingRight: padding }) } } });
    expect(look.innerWidth(box(351, '12px'))).toBe(327);
    expect(look.innerWidth(box(351.6, '12px'))).toBe(327);
    expect(look.innerWidth(box(0, '12px'))).toBe(0);
    expect(look.innerWidth(box(undefined, '12px'))).toBe(0);
    expect(look.innerWidth({ clientWidth: 300, ownerDocument: null })).toBe(300);
    expect(look.innerWidth(null)).toBe(0);
  });

  it('the preview document\'s margin is PREVIEW_MARGIN_PX on each side, the 24 px a fitted frame adds to the signature\'s width', () => {
    expect(look.PREVIEW_MARGIN_PX).toBe(12);
    expect(look.previewDocument('<b>x</b>', 'light')).toContain(`<body style="margin:${look.PREVIEW_MARGIN_PX}px;`);
  });
});

describe('round 6: the natural width (spec-round6.md 1.2)', () => {
  /** A style object with the CSSOM methods naturalWidth uses; `width` also reads as a property, as on a real one. */
  class FakeStyle {
    private readonly props = new Map<string, { value: string; priority: string }>();
    constructor(initial: Record<string, [string, string]> = {}) {
      for (const [name, [value, priority]] of Object.entries(initial)) this.props.set(name, { value, priority });
    }
    getPropertyValue(name: string): string {
      return this.props.get(name)?.value ?? '';
    }
    getPropertyPriority(name: string): string {
      return this.props.get(name)?.priority ?? '';
    }
    setProperty(name: string, value: string, priority = ''): void {
      if (value === '') this.props.delete(name);
      else this.props.set(name, { value, priority });
    }
    removeProperty(name: string): string {
      const old = this.getPropertyValue(name);
      this.props.delete(name);
      return old;
    }
    get width(): string {
      return this.getPropertyValue('width');
    }
  }
  type Part = { lines: number[]; word: number; style: FakeStyle; paragraph: boolean };
  /**
   * A loaded frame whose layout follows its state: the body's content edge at 12; its room is unlimited when its width is
   * max-content, else the body's own width in px, else the frame's style.width (or 324) less 24 and less `scrollbar`
   * while the root's overflow is not hidden (a frame shorter than its content, in a browser whose scrollbars take room).
   * The signature is one table as wide as its widest shown part, within the room but never below a part's longest word;
   * a part (the rest, a paragraph) is as wide as its widest line on one line, or as its own style width in px, and its
   * lines (text split by <br>) wrap at the table's width; a part whose display is none drops out.
   */
  const fakeFrame = (opts: { rest: number; paragraph?: { pref: number; word: number; display?: [string, string]; lines?: number[]; own?: Record<string, [string, string]> }; frameWidth?: string; scrollbar?: number; rootOverflow?: [string, string] }) => {
    const frame = { style: { width: opts.frameWidth ?? '' }, contentDocument: null as unknown };
    const bodyStyle = new FakeStyle();
    const rootStyle = new FakeStyle(opts.rootOverflow ? { overflow: opts.rootOverflow } : {});
    const parts: Part[] = [];
    if (opts.rest > 0) parts.push({ lines: [opts.rest], word: 80, style: new FakeStyle(), paragraph: false });
    if (opts.paragraph) {
      const own = { ...(opts.paragraph.own ?? {}), ...(opts.paragraph.display ? { display: opts.paragraph.display } : {}) };
      parts.push({ lines: opts.paragraph.lines ?? [opts.paragraph.pref], word: opts.paragraph.word, style: new FakeStyle(own), paragraph: true });
    }
    const maxContent = (): boolean => bodyStyle.getPropertyValue('width') === 'max-content';
    const bodyPx = (): number | null => (/^[\d.]+px$/.test(bodyStyle.getPropertyValue('width')) ? parseFloat(bodyStyle.getPropertyValue('width')) : null);
    const frameWidth = (): number => parseFloat(frame.style.width) || 324;
    const bar = (): number => (rootStyle.getPropertyValue('overflow') === 'hidden' ? 0 : opts.scrollbar ?? 0);
    const room = (): number => (maxContent() ? Number.POSITIVE_INFINITY : bodyPx() ?? frameWidth() - 24 - bar());
    const shown = (): Part[] => parts.filter((part) => part.style.getPropertyValue('display') !== 'none');
    const own = (part: Part): number => (/^[\d.]+px$/.test(part.style.getPropertyValue('width')) ? parseFloat(part.style.getPropertyValue('width')) : Math.max(...part.lines));
    const tableWidth = (): number => {
      const list = shown();
      if (list.length === 0) return 0;
      return Math.max(Math.min(Math.max(...list.map(own)), room()), Math.max(...list.map((part) => part.word)));
    };
    const styles = new Map<unknown, Record<string, string>>();
    const plain = { overflowX: 'visible', paddingLeft: '0px', borderLeftWidth: '0px' };
    type Text = { nodeType: 3; nodeValue: string; right: () => number };
    const cells = parts.map((part) => {
      const childNodes: Array<Text | { nodeType: 1; tagName: string; style: Record<string, never>; childNodes: never[]; getAttribute: () => null; getBoundingClientRect: () => { right: number } }> = [];
      part.lines.forEach((width, index) => {
        if (index > 0) childNodes.push({ nodeType: 1, tagName: 'BR', style: {}, childNodes: [], getAttribute: () => null, getBoundingClientRect: () => ({ right: 12 }) });
        childNodes.push({ nodeType: 3, nodeValue: 'words', right: () => 12 + Math.min(width, tableWidth()) });
      });
      const cell = { nodeType: 1, tagName: 'TD', style: part.style, childNodes, getAttribute: () => null, getBoundingClientRect: () => ({ right: 12 + tableWidth() }) };
      styles.set(cell, plain);
      return { part, cell };
    });
    const table = { nodeType: 1, tagName: 'TABLE', style: {}, childNodes: cells.map((c) => c.cell), getAttribute: () => null, getBoundingClientRect: () => ({ left: 12, right: 12 + tableWidth() }) };
    const body = { nodeType: 1, tagName: 'BODY', style: bodyStyle, childNodes: [table], getBoundingClientRect: () => ({ left: 12, width: maxContent() ? tableWidth() : room() }) };
    let selected: { right: () => number } | null = null;
    const range = { selectNodeContents: (node: { right: () => number }) => { selected = node; }, getClientRects: () => [{ width: 10, left: 12, right: selected!.right() }] };
    const computed = (el: unknown): Record<string, string> => {
      if (el === body) return { ...plain, display: 'block' };
      if (el === table) return { ...plain, display: 'table' };
      const found = cells.find((c) => c.cell === el);
      if (!found) return { ...plain, display: 'inline' };
      return { ...plain, display: found.part.style.getPropertyValue('display') || 'table-cell' };
    };
    const doc = {
      body, createRange: () => range,
      documentElement: { style: rootStyle, get scrollWidth() { return Math.max(frameWidth(), Math.ceil(12 + tableWidth())); }, get clientWidth() { return frameWidth(); } },
      defaultView: { scrollX: 0, getComputedStyle: computed },
    };
    frame.contentDocument = doc;
    const paragraphs = cells.filter((c) => c.part.paragraph).map((c) => c.cell);
    return { frame, doc, body, bodyStyle, rootStyle, paragraphs, paragraphStyle: parts.find((part) => part.paragraph)?.style };
  };

  it('without paragraphs: the width the signature takes when nothing forces it narrower, not the squeezed one', () => {
    const f = fakeFrame({ rest: 500 });
    // The bug: laid out in a box that leaves 300, the signature is squeezed to 300 and measured so.
    expect(look.signatureWidth(f.frame)).toBe(300);
    expect(look.naturalWidth(f.frame, null)).toEqual({ width: 500, held: false });
    expect(look.naturalWidth(f.frame, () => [])).toEqual({ width: 500, held: false });
  });

  it('a paragraph is held to the width of the rest, or to its longest word when that is wider', () => {
    const wide = fakeFrame({ rest: 500, paragraph: { pref: 1500, word: 120 } });
    expect(look.naturalWidth(wide.frame, () => wide.paragraphs)).toEqual({ width: 500, held: true });
    const word = fakeFrame({ rest: 200, paragraph: { pref: 900, word: 260 } });
    expect(look.naturalWidth(word.frame, () => word.paragraphs)).toEqual({ width: 260, held: true });
    const short = fakeFrame({ rest: 500, paragraph: { pref: 400, word: 60 } });
    expect(look.naturalWidth(short.frame, () => short.paragraphs)).toEqual({ width: 500, held: false });
    // The paragraph is all there is: held to the rest, which is nothing, so its longest word (review finding R6-W3: text
    // made to wrap never sets the width on one line; it was { width: 700, held: false }).
    const only = fakeFrame({ rest: 0, paragraph: { pref: 700, word: 90 } });
    expect(look.naturalWidth(only.frame, () => only.paragraphs)).toEqual({ width: 90, held: true });
  });

  it('a scrollbar that takes room in a frame shorter than its content changes nothing: the root\'s overflow is hidden while it measures (R6-W1)', () => {
    for (const [label, make] of [
      ['no paragraph', () => fakeFrame({ rest: 500, scrollbar: 15 })],
      ['a paragraph', () => fakeFrame({ rest: 500, paragraph: { pref: 1500, word: 120 }, scrollbar: 15 })],
      ['a paragraph, the frame as wide as the box', () => fakeFrame({ rest: 191, paragraph: { pref: 1500, word: 120 }, scrollbar: 15, frameWidth: '482px' })],
    ] as const) {
      const f = make();
      const want = label === 'no paragraph' ? { width: 500, held: false } : label === 'a paragraph' ? { width: 500, held: true } : { width: 191, held: true };
      const seen: string[] = [];
      expect(look.naturalWidth(f.frame, (doc: unknown) => {
        expect(doc).toBe(f.doc);
        seen.push(`${f.rootStyle.getPropertyValue('overflow')} ${f.rootStyle.getPropertyPriority('overflow')}`);
        return f.paragraphs;
      }), label).toEqual(want);
      expect(seen, label).toEqual(['hidden important']);
      // Measured again (a resize), the same.
      expect(look.naturalWidth(f.frame, () => f.paragraphs), label).toEqual(want);
      expect(f.rootStyle.getPropertyValue('overflow'), label).toBe('');
    }
    // The root's own overflow is put back, also when paragraphsOf throws.
    const g = fakeFrame({ rest: 500, paragraph: { pref: 1500, word: 120 }, scrollbar: 15, rootOverflow: ['auto', 'important'] });
    expect(look.naturalWidth(g.frame, () => g.paragraphs)).toEqual({ width: 500, held: true });
    expect([g.rootStyle.getPropertyValue('overflow'), g.rootStyle.getPropertyPriority('overflow')]).toEqual(['auto', 'important']);
    expect(() => look.naturalWidth(g.frame, () => {
      throw new Error('no');
    })).toThrow('no');
    expect([g.rootStyle.getPropertyValue('overflow'), g.rootStyle.getPropertyPriority('overflow')]).toEqual(['auto', 'important']);
  });

  it('keepLinesPx: the lines of a held paragraph no wider than it on one line count with the rest; only the wider ones are held (R6-W2, R6-W3)', () => {
    // A cell with a name line (378), a contact line (375) and a disclaimer (1,483) split by <br>, below a logo (150).
    const mixed = fakeFrame({ rest: 150, paragraph: { pref: 0, word: 90, lines: [378, 375, 1483] } });
    expect(look.naturalWidth(mixed.frame, () => mixed.paragraphs, 600)).toEqual({ width: 378, held: true });
    // Without keepLinesPx (BUILD's disclaimer) the block is held whole, as before.
    expect(look.naturalWidth(mixed.frame, () => mixed.paragraphs)).toEqual({ width: 150, held: true });
    expect(look.naturalWidth(mixed.frame, () => mixed.paragraphs, 0)).toEqual({ width: 150, held: true });
    // One div with <br> lines and the disclaimer, nothing else: the widest ordinary line, not the disclaimer on one line.
    const oneDiv = fakeFrame({ rest: 0, paragraph: { pref: 0, word: 90, lines: [128, 297, 109, 1483] } });
    expect(look.naturalWidth(oneDiv.frame, () => oneDiv.paragraphs, 600)).toEqual({ width: 297, held: true });
    // A line exactly keepLinesPx wide is kept; one a pixel wider is held.
    const edge = fakeFrame({ rest: 100, paragraph: { pref: 0, word: 90, lines: [600, 1483] } });
    expect(look.naturalWidth(edge.frame, () => edge.paragraphs, 600)).toEqual({ width: 600, held: true });
    const over = fakeFrame({ rest: 100, paragraph: { pref: 0, word: 90, lines: [601, 1483] } });
    expect(look.naturalWidth(over.frame, () => over.paragraphs, 600)).toEqual({ width: 100, held: true });
    // The rest wider than the kept lines: the rest.
    const wideRest = fakeFrame({ rest: 450, paragraph: { pref: 0, word: 90, lines: [300, 1483] } });
    expect(look.naturalWidth(wideRest.frame, () => wideRest.paragraphs, 600)).toEqual({ width: 450, held: true });
    // The paragraph's own width and box-sizing (value and priority) are put back.
    const ownStyle = fakeFrame({ rest: 150, paragraph: { pref: 0, word: 90, lines: [378, 1483], own: { width: ['50%', 'important'], 'box-sizing': ['border-box', ''] } } });
    look.naturalWidth(ownStyle.frame, () => ownStyle.paragraphs, 600);
    const ps = ownStyle.paragraphStyle!;
    expect([ps.getPropertyValue('width'), ps.getPropertyPriority('width'), ps.getPropertyValue('box-sizing'), ps.getPropertyPriority('box-sizing'), ps.getPropertyValue('display')]).toEqual(['50%', 'important', 'border-box', '', '']);
    expect([ownStyle.bodyStyle.getPropertyValue('width'), ownStyle.frame.style.width]).toEqual(['', '']);
  });

  it('puts back the body\'s width, the frame\'s style.width and each paragraph\'s display (its own value and priority), also when paragraphsOf throws', () => {
    const f = fakeFrame({ rest: 500, paragraph: { pref: 1500, word: 120, display: ['block', 'important'] }, frameWidth: '330px' });
    const seen: string[] = [];
    expect(look.naturalWidth(f.frame, (doc: unknown) => {
      expect(doc).toBe(f.doc);
      seen.push(f.bodyStyle.getPropertyValue('width'));
      return f.paragraphs;
    })).toEqual({ width: 500, held: true });
    expect(seen).toEqual(['max-content']);
    expect([f.bodyStyle.getPropertyValue('width'), f.bodyStyle.getPropertyPriority('width')]).toEqual(['', '']);
    expect(f.frame.style.width).toBe('330px');
    expect([f.paragraphStyle!.getPropertyValue('display'), f.paragraphStyle!.getPropertyPriority('display')]).toEqual(['block', 'important']);
    // A body width of its own is put back too.
    f.bodyStyle.setProperty('width', '90%', 'important');
    look.naturalWidth(f.frame, () => f.paragraphs);
    expect([f.bodyStyle.getPropertyValue('width'), f.bodyStyle.getPropertyPriority('width')]).toEqual(['90%', 'important']);
    f.bodyStyle.removeProperty('width');
    // paragraphsOf throws: nothing is left changed.
    expect(() => look.naturalWidth(f.frame, () => {
      throw new Error('no');
    })).toThrow('no');
    expect(f.bodyStyle.getPropertyValue('width')).toBe('');
    expect(f.frame.style.width).toBe('330px');
    expect([f.paragraphStyle!.getPropertyValue('display'), f.paragraphStyle!.getPropertyPriority('display')]).toEqual(['block', 'important']);
    // A paragraph without a display of its own has none afterwards.
    const g = fakeFrame({ rest: 0, paragraph: { pref: 700, word: 90 } });
    look.naturalWidth(g.frame, () => g.paragraphs);
    expect([g.paragraphStyle!.getPropertyValue('display'), g.bodyStyle.getPropertyValue('width'), g.frame.style.width]).toEqual(['', '', '']);
  });

  it('0 and not held before load or without a frame', () => {
    expect(look.naturalWidth(null, null)).toEqual({ width: 0, held: false });
    expect(look.naturalWidth({ contentDocument: null, style: { width: '' } }, null)).toEqual({ width: 0, held: false });
    expect(look.naturalWidth({ contentDocument: { body: null }, style: { width: '' } }, null)).toEqual({ width: 0, held: false });
  });

  it('lastRowCell: the only cell of the first table\'s last row, else nothing', () => {
    const docWith = (table: unknown) => ({ body: { querySelector: (selector: string) => (selector === 'table' ? table : null) } });
    const one = { tag: 'td' };
    expect(look.lastRowCell(docWith({ rows: [{ cells: [{}, {}] }, { cells: [one] }] }))).toEqual([one]);
    expect(look.lastRowCell(docWith({ rows: [{ cells: [one] }, { cells: [{}, {}] }] }))).toEqual([]);
    expect(look.lastRowCell(docWith({ rows: [] }))).toEqual([]);
    expect(look.lastRowCell(docWith(null))).toEqual([]);
    expect(look.lastRowCell(null)).toEqual([]);
  });

  it('cellAboveMadeWith: the only cell of the third row from the end (the disclaimer above the "Made with" line\'s spacer and row, spec-round6.md 2.14), else nothing', () => {
    const docWith = (table: unknown) => ({ body: { querySelector: (selector: string) => (selector === 'table' ? table : null) } });
    const disclaimer = { tag: 'td' };
    const spacer = { cells: [{}] };
    const line = { cells: [{}] };
    expect(look.cellAboveMadeWith(docWith({ rows: [{ cells: [{}, {}] }, spacer, { cells: [disclaimer] }, spacer, line] }))).toEqual([disclaimer]);
    expect(look.cellAboveMadeWith(docWith({ rows: [{ cells: [disclaimer] }, spacer, line] }))).toEqual([disclaimer]);
    expect(look.cellAboveMadeWith(docWith({ rows: [{ cells: [{}, {}] }, spacer, line] }))).toEqual([]);
    expect(look.cellAboveMadeWith(docWith({ rows: [spacer, line] }))).toEqual([]);
    expect(look.cellAboveMadeWith(docWith({ rows: [] }))).toEqual([]);
    expect(look.cellAboveMadeWith(docWith(null))).toEqual([]);
    expect(look.cellAboveMadeWith(null)).toEqual([]);
    // lastRowCell is unchanged by it.
    expect(look.lastRowCell(docWith({ rows: [{ cells: [disclaimer] }, spacer, line] }))).toEqual([line.cells[0]]);
  });

  it('wideTextBlocks: leaf blocks whose text alone is wider than minPx, outside a row of several cells', () => {
    type El = { tagName: string; parentElement: El | null; children: El[]; hasLeaf?: boolean; hasImg?: boolean; textRight?: number; querySelector: (s: string) => unknown; getBoundingClientRect: () => { left: number } };
    const leaves: El[] = [];
    const body: El & { querySelectorAll: () => El[] } = { tagName: 'BODY', parentElement: null, children: [], querySelector: () => null, querySelectorAll: () => leaves, getBoundingClientRect: () => ({ left: 12 }) };
    const make = (tagName: string, parent: El, opts: { textRight?: number; hasLeaf?: boolean; hasImg?: boolean } = {}): El => {
      const el: El = {
        tagName, parentElement: parent, children: [], ...opts,
        querySelector: (selector: string) => (selector === 'img' ? (el.hasImg ? {} : null) : el.hasLeaf ? {} : null),
        getBoundingClientRect: () => ({ left: 12 }),
      };
      parent.children.push(el);
      return el;
    };
    const leafDiv = make('DIV', body, { textRight: 12 + 900 });
    const row = make('TR', body);
    const sharedCell = make('TD', row, { textRight: 12 + 900 });
    const otherCell = make('TD', row, { hasLeaf: true });
    const divInShared = make('DIV', otherCell, { textRight: 12 + 900 });
    const leafP = make('P', body, { textRight: 12 + 500 });
    const withImg = make('DIV', body, { textRight: 12 + 900, hasImg: true });
    const outer = make('DIV', body, { textRight: 12 + 900, hasLeaf: true });
    const inner = make('DIV', outer, { textRight: 12 + 900 });
    leaves.push(leafDiv, sharedCell, otherCell, divInShared, leafP, withImg, outer, inner);
    let selected: El | null = null;
    // A client rect of no width does not count (the 5000 below).
    const doc = { body, createRange: () => ({ selectNodeContents: (el: El) => { selected = el; }, getClientRects: () => [{ width: 0, right: 5000 }, { width: 8, right: selected!.textRight ?? 12 }] }) };
    expect(look.wideTextBlocks(doc, 600)).toEqual([leafDiv, inner]);
    expect(look.wideTextBlocks(doc, 900)).toEqual([]);
    expect(look.wideTextBlocks({ body: null }, 600)).toEqual([]);
  });
});
