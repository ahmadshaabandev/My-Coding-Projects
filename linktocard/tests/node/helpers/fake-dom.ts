/**
 * A small fake browser page for running a built page script (site.js) in plain Node: the page's real HTML, parsed
 * with htmlparser2 (already a dependency), behind the few DOM calls the script makes (querySelector(All), closest,
 * matches, hidden, get/set/removeAttribute, href, dataset, textContent, addEventListener), plus a stubbed fetch and
 * location. No headless browser and no new dependency (tests/node/dependencies.test.ts).
 *
 * The selector engine knows what site.js uses: type, *, .class, [attr], [attr="value"], :not(<compound>), the
 * descendant and child (>) combinators, and selector lists. Anything else throws, so a script change that needs
 * more says so here instead of quietly matching nothing.
 */
import { type ChildNode, type Document, type Element, isTag } from 'domhandler';
import { textContent } from 'domutils';
import { parseDocument } from 'htmlparser2';

interface Compound {
  tag: string | null;
  classes: string[];
  attrs: Array<{ name: string; value: string | null }>;
  not: Compound[];
}
interface Step {
  compound: Compound;
  /** How this step relates to the one before it: ' ' (descendant) or '>' (child); null for the first. */
  combinator: ' ' | '>' | null;
}

/** Splits at `separator` outside brackets, parentheses and quotes. */
function splitTop(text: string, isSeparator: (char: string) => boolean): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let current = '';
  for (const char of text) {
    if (quote) {
      if (char === quote) quote = null;
    } else if (char === '"' || char === "'") quote = char;
    else if (char === '[' || char === '(') depth += 1;
    else if (char === ']' || char === ')') depth -= 1;
    else if (depth === 0 && isSeparator(char)) {
      parts.push(current);
      current = '';
      continue;
    }
    current += char;
  }
  parts.push(current);
  return parts;
}

function parseCompound(text: string, whole: string): Compound {
  const compound: Compound = { tag: null, classes: [], attrs: [], not: [] };
  let rest = text;
  const tag = /^(\*|[a-z][a-z0-9-]*)/i.exec(rest);
  if (tag) {
    compound.tag = tag[0] === '*' ? null : tag[0].toLowerCase();
    rest = rest.slice(tag[0].length);
  }
  while (rest.length > 0) {
    const cls = /^\.([\w-]+)/.exec(rest);
    const attr = /^\[([\w-]+)(?:=(?:"([^"]*)"|'([^']*)'|([\w-]+)))?\]/.exec(rest);
    if (cls) {
      compound.classes.push(cls[1]);
      rest = rest.slice(cls[0].length);
    } else if (attr) {
      compound.attrs.push({ name: attr[1].toLowerCase(), value: attr[2] ?? attr[3] ?? attr[4] ?? null });
      rest = rest.slice(attr[0].length);
    } else if (rest.startsWith(':not(')) {
      let depth = 0;
      let end = -1;
      for (let index = 4; index < rest.length; index += 1) {
        if (rest[index] === '(') depth += 1;
        if (rest[index] === ')' && --depth === 0) {
          end = index;
          break;
        }
      }
      if (end < 0) throw new Error(`fake-dom: unbalanced :not() in "${whole}"`);
      compound.not.push(parseCompound(rest.slice(5, end).trim(), whole));
      rest = rest.slice(end + 1);
    } else {
      throw new Error(`fake-dom: unsupported selector "${whole}" (at "${rest}")`);
    }
  }
  return compound;
}

function parseComplex(text: string): Step[] {
  const steps: Step[] = [];
  // Space out ">" so that every token is a compound or a combinator.
  const tokens = splitTop(text.replace(/>/g, ' > '), (char) => /\s/.test(char)).filter(Boolean);
  let combinator: Step['combinator'] = null;
  for (const token of tokens) {
    if (token === '>') {
      combinator = '>';
      continue;
    }
    steps.push({ compound: parseCompound(token, text), combinator: steps.length === 0 ? null : (combinator ?? ' ') });
    combinator = null;
  }
  if (steps.length === 0) throw new Error(`fake-dom: empty selector "${text}"`);
  return steps;
}

const parsed = new Map<string, Step[][]>();
function parseSelector(selector: string): Step[][] {
  let list = parsed.get(selector);
  if (!list) {
    list = splitTop(selector, (char) => char === ',').map((part) => parseComplex(part.trim()));
    parsed.set(selector, list);
  }
  return list;
}

function parentElementOf(node: Element): Element | null {
  return node.parent && isTag(node.parent as ChildNode) ? (node.parent as Element) : null;
}

function matchesCompound(node: Element, compound: Compound): boolean {
  if (compound.tag && node.name.toLowerCase() !== compound.tag) return false;
  const classes = (node.attribs.class ?? '').split(/\s+/);
  if (!compound.classes.every((name) => classes.includes(name))) return false;
  if (!compound.attrs.every(({ name, value }) => name in node.attribs && (value === null || node.attribs[name] === value))) return false;
  return !compound.not.some((inner) => matchesCompound(node, inner));
}

function matchesSteps(node: Element, steps: Step[], index: number): boolean {
  const step = steps[index];
  if (!matchesCompound(node, step.compound)) return false;
  if (index === 0) return true;
  if (step.combinator === '>') {
    const parent = parentElementOf(node);
    return parent !== null && matchesSteps(parent, steps, index - 1);
  }
  for (let ancestor = parentElementOf(node); ancestor; ancestor = parentElementOf(ancestor)) {
    if (matchesSteps(ancestor, steps, index - 1)) return true;
  }
  return false;
}

function matches(node: Element, selector: string): boolean {
  return parseSelector(selector).some((steps) => matchesSteps(node, steps, steps.length - 1));
}

function descendants(root: { children: ChildNode[] }): Element[] {
  const found: Element[] = [];
  const walk = (children: ChildNode[]) => {
    for (const child of children) {
      if (isTag(child)) {
        found.push(child);
        walk(child.children);
      }
    }
  };
  walk(root.children);
  return found;
}

export type Listener = (event: Record<string, unknown>) => unknown;

export class FakeElement {
  /** Set by scripts on a <details> (the docs menu); kept as a plain property. */
  open?: boolean;

  constructor(
    readonly node: Element,
    private readonly page: FakePage,
  ) {}

  get tagName(): string {
    return this.node.name.toUpperCase();
  }
  get hidden(): boolean {
    return 'hidden' in this.node.attribs;
  }
  set hidden(value: boolean) {
    if (value) this.node.attribs.hidden = '';
    else delete this.node.attribs.hidden;
  }
  get href(): string {
    return new URL(this.node.attribs.href ?? '', this.page.location.href).href;
  }
  get dataset(): Record<string, string> {
    const data: Record<string, string> = {};
    for (const [name, value] of Object.entries(this.node.attribs)) {
      if (name.startsWith('data-')) data[name.slice(5).replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase())] = value;
    }
    return data;
  }
  get textContent(): string {
    return textContent(this.node);
  }
  get parentElement(): FakeElement | null {
    const parent = parentElementOf(this.node);
    return parent ? this.page.wrap(parent) : null;
  }
  getAttribute(name: string): string | null {
    return name in this.node.attribs ? this.node.attribs[name] : null;
  }
  hasAttribute(name: string): boolean {
    return name in this.node.attribs;
  }
  setAttribute(name: string, value: unknown): void {
    this.node.attribs[name] = String(value);
  }
  removeAttribute(name: string): void {
    delete this.node.attribs[name];
  }
  matches(selector: string): boolean {
    return matches(this.node, selector);
  }
  closest(selector: string): FakeElement | null {
    for (let node: Element | null = this.node; node; node = parentElementOf(node)) {
      if (matches(node, selector)) return this.page.wrap(node);
    }
    return null;
  }
  querySelectorAll(selector: string): FakeElement[] {
    return descendants(this.node).filter((node) => matches(node, selector)).map((node) => this.page.wrap(node));
  }
  querySelector(selector: string): FakeElement | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }
}

export interface FetchCall {
  url: string;
  init: Record<string, unknown> | undefined;
}

/** What the stubbed fetch answers: a status and a JSON body, or an Error to reject with (a network failure). */
export type FetchAnswer = { status: number; body?: unknown; badJson?: boolean } | Error;

export class FakePage {
  readonly location: { href: string; pathname: string; assign: (url: string) => void; assigned: string[] };
  readonly fetchCalls: FetchCall[] = [];
  readonly documentListeners = new Map<string, Listener[]>();
  readonly windowListeners = new Map<string, Listener[]>();
  /** Answers by path; a path without one answers 404. */
  answers = new Map<string, FetchAnswer>();
  private readonly root: Document;
  private readonly wrapped = new WeakMap<Element, FakeElement>();

  constructor(html: string, url: string) {
    this.root = parseDocument(html);
    const assigned: string[] = [];
    const parsedUrl = new URL(url);
    this.location = { href: parsedUrl.href, pathname: parsedUrl.pathname, assign: (to: string) => void assigned.push(to), assigned };
  }

  wrap(node: Element): FakeElement {
    let element = this.wrapped.get(node);
    if (!element) {
      element = new FakeElement(node, this);
      this.wrapped.set(node, element);
    }
    return element;
  }

  readonly document = {
    querySelectorAll: (selector: string): FakeElement[] => descendants(this.root).filter((node) => matches(node, selector)).map((node) => this.wrap(node)),
    querySelector: (selector: string): FakeElement | null => this.document.querySelectorAll(selector)[0] ?? null,
    addEventListener: (type: string, listener: Listener) => this.listen(this.documentListeners, type, listener),
    createRange: () => ({ selectNodeContents: () => undefined }),
  };

  readonly window = {
    addEventListener: (type: string, listener: Listener) => this.listen(this.windowListeners, type, listener),
    matchMedia: () => ({ matches: false, addEventListener: () => undefined }),
    getSelection: () => ({ removeAllRanges: () => undefined, addRange: () => undefined }),
  };

  readonly navigator = { clipboard: { writeText: async () => undefined } };

  readonly fetch = (url: string, init?: Record<string, unknown>): Promise<unknown> => {
    this.fetchCalls.push({ url, init });
    const answer = this.answers.get(url) ?? { status: 404, body: { error: { code: 'not_found' } } };
    if (answer instanceof Error) return Promise.reject(answer);
    return Promise.resolve({
      ok: answer.status >= 200 && answer.status < 300,
      status: answer.status,
      json: () => (answer.badJson ? Promise.reject(new SyntaxError('Unexpected token < in JSON')) : Promise.resolve(answer.body)),
    });
  };

  private listen(map: Map<string, Listener[]>, type: string, listener: Listener): void {
    map.set(type, [...(map.get(type) ?? []), listener]);
  }

  /** Runs a classic or module page script that imports nothing, with this page's globals in place of the browser's. */
  run(source: string): void {
    if (/^\s*(import|export)\s/m.test(source)) throw new Error('fake-dom: the script imports or exports; run it in a browser instead');
    const script = new Function('document', 'window', 'location', 'fetch', 'navigator', `'use strict';\n${source}`);
    script(this.document, this.window, this.location, this.fetch, this.navigator);
  }

  /** Dispatches an event to the document's (or window's) listeners and waits for what they started. */
  async dispatch(target: 'document' | 'window', type: string, event: Record<string, unknown>): Promise<void> {
    const map = target === 'document' ? this.documentListeners : this.windowListeners;
    await Promise.all((map.get(type) ?? []).map((listener) => listener(event)));
    await settle();
  }

  click(element: FakeElement): Promise<void> {
    return this.dispatch('document', 'click', { target: element });
  }
}

/** Lets every pending promise callback run (the stubbed fetch answers at once). */
export function settle(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}
