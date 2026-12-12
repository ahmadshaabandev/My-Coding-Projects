/**
 * A small fake browser page for running a built page script (site.js) in plain Node: the page's real HTML, parsed
 * with htmlparser2 (already a dependency), behind the few DOM calls the script makes (querySelector(All), closest,
 * matches, hidden, get/set/removeAttribute, href, dataset, textContent, addEventListener), plus a stubbed fetch and
 * location. No headless browser and no new dependency (tests/node/dependencies.test.ts).
 *
 * The selector engine knows what site.js and the AI tool pages use: type, *, #id, .class, [attr], [attr="value"],
 * :not(<compound>), the descendant and child (>) combinators, and selector lists. Anything else throws, so a script
 * change that needs more says so here instead of quietly matching nothing.
 *
 * For the AI tool pages (ai-cover.js, ai-qr.js, imported as modules with this page's globals in place;
 * tests/node/ai-paid-flow.test.ts) the elements also take listeners of their own, click() (nothing while disabled;
 * a submit button then sends its form's submit event), form controls (elements, value, checked, disabled, type,
 * name), writable dataset and textContent, and the few changes the scripts make (append, replaceChildren, remove,
 * createElement, an inline style as plain properties). focus() sets document.activeElement, but not on an element that
 * is hidden or inside a hidden one, and a control that becomes disabled, or hidden (itself or an element around it),
 * loses the focus to the body, as in a browser; click() does not focus (as Safari's taps do not). An img keeps onload
 * and onerror as plain properties (the test fires them), and its src as the attribute (removeAttribute('src') takes it
 * away). The page's history models same-document navigation too: a link to a fragment adds an entry whose state is
 * null (goToFragment), Back and Forward move between this document's entries (go), and the window gets
 * popstate and hashchange, as in a browser. A page opened as a new document on one of another page's entries can keep
 * that page's other entries of the same document (`from.siblings`), as a browser does when it loads such an entry again
 * (Back from another site to an entry whose document is gone): going Back or Forward to them is then same-document.
 * fetch rejects with an AbortError once its signal aborts, as a browser's does; document.visibilityState is 'visible'
 * unless a test sets it.
 */
import { type ChildNode, type Document, Element, Text, isTag } from 'domhandler';
import { appendChild, removeElement, textContent } from 'domutils';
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
    const id = /^#([\w-]+)/.exec(rest);
    if (id) {
      compound.attrs.push({ name: 'id', value: id[1] });
      rest = rest.slice(id[0].length);
      continue;
    }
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

const CONTROLS = new Set(['input', 'select', 'textarea', 'button']);

export class FakeElement {
  /** Set by scripts on a <details> (the docs menu); kept as a plain property. */
  open?: boolean;
  /** The element's inline style as a script sets it through the CSSOM (element.style.wordBreak = ...): plain properties. */
  readonly style: Record<string, string> = {};
  /** Listeners on this element itself (addEventListener), by event type. */
  readonly listeners = new Map<string, Listener[]>();
  /** A form control's value and checked state once a script or a test sets them (the attribute is the default). */
  private typed: { value?: string; checked?: boolean } = {};

  constructor(
    readonly node: Element,
    private readonly page: FakePage,
  ) {}

  get id(): string {
    return this.node.attribs.id ?? '';
  }
  get disabled(): boolean {
    return 'disabled' in this.node.attribs;
  }
  set disabled(value: boolean) {
    if (value) this.node.attribs.disabled = '';
    else delete this.node.attribs.disabled;
    // A control that becomes disabled loses the focus, to the page itself (document.activeElement is the body), as in a
    // browser: a keyboard or screen reader user is then nowhere on the page.
    if (value && this.page.activeElement === this) this.page.activeElement = null;
  }
  set textContent(value: string) {
    for (const child of [...this.node.children]) removeElement(child);
    if (String(value) !== '') appendChild(this.node, new Text(String(value)));
  }
  get className(): string {
    return this.node.attribs.class ?? '';
  }
  set className(value: string) {
    this.node.attribs.class = String(value);
  }
  set href(value: string) {
    this.node.attribs.href = String(value);
  }
  /**
   * An img's src is its attribute, as in a browser: setting it sets the attribute, and removeAttribute('src') takes it
   * away (reads ''), which is how a page cancels a download (ai-tools.js imageFrame).
   */
  get src(): string {
    const value = this.node.attribs.src;
    return value === undefined ? '' : new URL(value, this.page.location.href).href;
  }
  set src(value: string) {
    this.node.attribs.src = String(value);
  }
  get name(): string {
    return this.node.attribs.name ?? '';
  }
  get type(): string {
    const tag = this.node.name.toLowerCase();
    const type = (this.node.attribs.type ?? '').toLowerCase();
    if (tag === 'button') return type || 'submit';
    if (tag === 'select') return 'select-one';
    if (tag === 'textarea') return 'textarea';
    return type || 'text';
  }
  get maxLength(): number {
    const max = Number(this.node.attribs.maxlength);
    return Number.isFinite(max) && this.node.attribs.maxlength !== undefined ? max : -1;
  }
  get options(): FakeElement[] {
    return this.querySelectorAll('option');
  }
  get value(): string {
    if (this.typed.value !== undefined) return this.typed.value;
    const tag = this.node.name.toLowerCase();
    if (tag === 'select') {
      const options = this.options;
      const chosen = options.find((option) => option.hasAttribute('selected')) ?? options[0];
      return chosen ? (chosen.getAttribute('value') ?? chosen.textContent) : '';
    }
    if (tag === 'textarea') return this.textContent;
    return this.node.attribs.value ?? '';
  }
  set value(value: string) {
    this.typed.value = String(value);
  }
  get checked(): boolean {
    return this.typed.checked ?? 'checked' in this.node.attribs;
  }
  set checked(value: boolean) {
    this.typed.checked = Boolean(value);
  }
  /** A form's controls, in document order, also by name (form.elements.title). */
  get elements(): FakeElement[] & Record<string, FakeElement> {
    const controls = descendants(this.node).filter((node) => CONTROLS.has(node.name.toLowerCase())).map((node) => this.page.wrap(node));
    const named = controls as FakeElement[] & Record<string, FakeElement>;
    for (const control of controls) if (control.name && !(control.name in named)) named[control.name] = control;
    return named;
  }
  get children(): FakeElement[] {
    return this.node.children.filter((child): child is Element => isTag(child)).map((child) => this.page.wrap(child));
  }
  get lastElementChild(): FakeElement | null {
    return this.children.at(-1) ?? null;
  }
  get dataset(): Record<string, string | undefined> {
    const attribs = this.node.attribs;
    const attr = (key: string): string => `data-${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;
    return new Proxy({} as Record<string, string | undefined>, {
      get: (_target, key) => (typeof key === 'string' ? attribs[attr(key)] : undefined),
      set: (_target, key, value) => {
        attribs[attr(String(key))] = String(value);
        return true;
      },
      deleteProperty: (_target, key) => {
        delete attribs[attr(String(key))];
        return true;
      },
      has: (_target, key) => typeof key === 'string' && attr(key) in attribs,
      ownKeys: () => Object.keys(attribs).filter((name) => name.startsWith('data-')).map((name) => name.slice(5).replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase())),
      getOwnPropertyDescriptor: (_target, key) => (typeof key === 'string' && attr(key) in attribs ? { enumerable: true, configurable: true, value: attribs[attr(key)] } : undefined),
    });
  }
  append(...items: Array<FakeElement | string>): void {
    for (const item of items) appendChild(this.node, typeof item === 'string' ? new Text(item) : item.node);
  }
  replaceChildren(...items: Array<FakeElement | string>): void {
    for (const child of [...this.node.children]) removeElement(child);
    this.append(...items);
  }
  remove(): void {
    removeElement(this.node);
  }
  /** focus() does nothing on an element that is hidden or inside a hidden one: it is not rendered, as in a browser. */
  focus(): void {
    for (let node: Element | null = this.node; node; node = parentElementOf(node)) if ('hidden' in node.attribs) return;
    this.page.activeElement = this;
  }
  /** In the page's document (false for an element made by a script and not put in, or one taken out). */
  get isConnected(): boolean {
    let node: { parent: unknown; type?: string } = this.node;
    while (node.parent) node = node.parent as { parent: unknown; type?: string };
    return node.type === 'root';
  }
  addEventListener(type: string, listener: Listener): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  /** Calls this element's listeners of `type` at once (no bubbling) and returns what they started. */
  fire(type: string, event: Record<string, unknown> = {}): Promise<unknown[]> {
    const full = { target: this, preventDefault: () => undefined, ...event };
    return Promise.all((this.listeners.get(type) ?? []).map((listener) => listener(full)));
  }
  /**
   * A tap, as a browser makes it: nothing at all on a disabled control; else its click listeners, and a submit
   * button's form gets its submit event. Synchronous up to the listeners' first await, like a real tap.
   */
  click(): Promise<unknown[]> {
    if (this.disabled) return Promise.resolve([]);
    const started = [this.fire('click')];
    const form = this.node.name.toLowerCase() === 'button' && this.type === 'submit' ? this.closest('form') : null;
    if (form) started.push(form.fire('submit'));
    return Promise.all(started).then((all) => all.flat());
  }

  get tagName(): string {
    return this.node.name.toUpperCase();
  }
  get hidden(): boolean {
    return 'hidden' in this.node.attribs;
  }
  set hidden(value: boolean) {
    if (value) this.node.attribs.hidden = '';
    else delete this.node.attribs.hidden;
    // The focus in an element that becomes hidden goes to the page itself, as in a browser (D2-PAGE-3).
    const focused = this.page.activeElement;
    if (value && focused) {
      for (let node: Element | null = focused.node; node; node = parentElementOf(node)) {
        if (node === this.node) this.page.activeElement = null;
      }
    }
  }
  get href(): string {
    return new URL(this.node.attribs.href ?? '', this.page.location.href).href;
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

/**
 * What the stubbed fetch answers: a status and a JSON body, or an Error to reject with (a network failure). `text`
 * gives the body as the bytes on the wire instead (an HTML page, a line of plain text): json() parses it as a browser
 * does, so a body that is not JSON rejects with a SyntaxError.
 */
export type FetchAnswer = { status: number; body?: unknown; text?: string; badJson?: boolean; headers?: Record<string, string> } | Error;
/** An answer decided per call, or one that comes later (a promise the test settles): a request still running. */
export type FetchResponder = (call: FetchCall) => FetchAnswer | Promise<FetchAnswer>;

/**
 * The page's history: its entries in this tab, as far as this document owns them (one, plus one per same-document
 * fragment navigation: FakePage.goToFragment), and the state of the current one, as history.replaceState keeps it: a
 * copy (the browser's structured clone), not the object.
 */
export interface FakeHistory {
  readonly state: unknown;
  replaceState(state: unknown, title: string, url?: string): void;
  replaced: number;
  readonly length: number;
  /** A copy of this document's entries and the current one's index (for a new document opened on one: `from.siblings`). */
  entries?(): { list: Array<{ url: string; state: unknown }>; index: number };
}

/** A tab's sessionStorage: strings by key. */
export interface FakeStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  readonly items: Map<string, string>;
}

export class FakePage {
  readonly location: { href: string; pathname: string; search: string; hash: string; assign: (url: string) => void; assigned: string[] };
  /**
   * This page's history entry and its tab's sessionStorage. A test that reloads the page, or goes Back to it, makes a new
   * FakePage with the same entry state and storage (`from`): the browser keeps both, and nothing else, across the two.
   */
  readonly history: FakeHistory;
  readonly sessionStorage: FakeStorage;
  readonly fetchCalls: FetchCall[] = [];
  readonly documentListeners = new Map<string, Listener[]>();
  readonly windowListeners = new Map<string, Listener[]>();
  /** Answers by path (with its query); a path without one answers 404. */
  answers = new Map<string, FetchAnswer | FetchResponder>();
  /** The element a script last focused (document.activeElement too); null for the page itself (the body). */
  activeElement: FakeElement | null = null;
  private readonly root: Document;
  private readonly wrapped = new WeakMap<Element, FakeElement>();
  /** This document's history entries and the current one (a reload of an entry, or Back or Forward to it, opens its state). */
  private readonly entries: Array<{ url: string; state: unknown }>;
  private index = 0;

  constructor(html: string, url: string, from?: { history: FakeHistory; sessionStorage: FakeStorage; siblings?: boolean }) {
    this.root = parseDocument(html);
    const kept = from?.siblings ? from.history.entries?.() : undefined;
    const entries = kept ? kept.list.map((entry) => ({ ...entry })) : [{ url: new URL(url).href, state: from ? from.history.state : null }];
    if (kept) {
      this.index = kept.index;
      entries[kept.index] = { url: new URL(url).href, state: kept.list[kept.index]!.state };
    }
    this.entries = entries;
    const page = this;
    const history: FakeHistory = {
      get state() {
        return entries[page.index]!.state;
      },
      get length() {
        return entries.length;
      },
      replaced: 0,
      replaceState(state: unknown) {
        entries[page.index]!.state = state === undefined ? null : JSON.parse(JSON.stringify(state));
        history.replaced += 1;
      },
      entries: () => ({ list: entries.map((entry) => ({ url: entry.url, state: entry.state === null ? null : JSON.parse(JSON.stringify(entry.state)) })), index: page.index }),
    };
    this.history = history;
    const items = new Map(from?.sessionStorage.items ?? []);
    this.sessionStorage = {
      items,
      getItem: (key) => items.get(key) ?? null,
      setItem: (key, value) => void items.set(key, String(value)),
      removeItem: (key) => void items.delete(key),
    };
    // document.activeElement: the element this page's activeElement holds (null stands for the body).
    Object.defineProperty(this.document, 'activeElement', { get: () => this.activeElement, enumerable: true });
    // document.documentElement: the page's <html> element.
    Object.defineProperty(this.document, 'documentElement', {
      get: () => {
        const html = descendants(this.root).find((node) => node.name.toLowerCase() === 'html');
        if (!html) throw new Error('fake-dom: the page has no <html> element');
        return this.wrap(html);
      },
      enumerable: true,
    });
    const assigned: string[] = [];
    const parsedUrl = new URL(url);
    this.location = { href: parsedUrl.href, pathname: parsedUrl.pathname, search: parsedUrl.search, hash: parsedUrl.hash, assign: (to: string) => void assigned.push(to), assigned };
  }

  /**
   * A tap on a same-page link (<a href="#report">, the skip link to #content): a same-document navigation to a new
   * history entry whose state is null, as a browser makes it; the window then gets popstate and hashchange.
   */
  async goToFragment(hash: string): Promise<void> {
    const url = new URL(this.location.href);
    url.hash = hash;
    this.entries.splice(this.index + 1);
    this.entries.push({ url: url.href, state: null });
    this.index += 1;
    await this.traversed();
  }

  /** Back (-1) or Forward (+1) to an entry of this document: no page load; the window gets popstate (and hashchange). */
  async go(delta: -1 | 1): Promise<void> {
    const to = this.index + delta;
    if (to < 0 || to >= this.entries.length) throw new Error('fake-dom: no such history entry');
    this.index = to;
    await this.traversed();
  }

  private async traversed(): Promise<void> {
    const url = new URL(this.entries[this.index]!.url);
    const hashChanged = url.hash !== this.location.hash;
    Object.assign(this.location, { href: url.href, hash: url.hash });
    await this.dispatch('window', 'popstate', { state: this.history.state });
    if (hashChanged) await this.dispatch('window', 'hashchange', {});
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
    /** 'hidden' while a test puts the page in the background; a script reads it on visibilitychange. */
    visibilityState: 'visible' as 'visible' | 'hidden',
    /**
     * 'complete' unless a test sets it: 'loading' while it keeps the parser running (session.js, in <head>, can run
     * before <body> is parsed); the test then dispatches the document's readystatechange itself.
     */
    readyState: 'complete' as 'loading' | 'interactive' | 'complete',
    /** The page's <html> element: a getter put in place by the constructor (this stands in for its type). */
    documentElement: null as unknown as FakeElement,
    querySelectorAll: (selector: string): FakeElement[] => descendants(this.root).filter((node) => matches(node, selector)).map((node) => this.wrap(node)),
    querySelector: (selector: string): FakeElement | null => this.document.querySelectorAll(selector)[0] ?? null,
    addEventListener: (type: string, listener: Listener) => this.listen(this.documentListeners, type, listener),
    createRange: () => ({ selectNodeContents: () => undefined }),
    getElementById: (id: string): FakeElement | null => descendants(this.root).filter((node) => node.attribs.id === id).map((node) => this.wrap(node))[0] ?? null,
    createElement: (tag: string): FakeElement => this.wrap(new Element(tag.toLowerCase(), {})),
  };

  readonly window = {
    addEventListener: (type: string, listener: Listener) => this.listen(this.windowListeners, type, listener),
    matchMedia: () => ({ matches: false, addEventListener: () => undefined }),
    getSelection: () => ({ removeAllRanges: () => undefined, addRange: () => undefined }),
  };

  readonly navigator = { clipboard: { writeText: async () => undefined } };

  readonly fetch = (url: string, init?: Record<string, unknown>): Promise<unknown> => {
    const call = { url, init };
    this.fetchCalls.push(call);
    const given = this.answers.get(url) ?? { status: 404, body: { error: { code: 'not_found' } } };
    const answered = Promise.resolve(typeof given === 'function' ? given(call) : given);
    // A request whose signal aborts (a time limit of the script) rejects with an AbortError, answered or not yet.
    const signal = init?.signal as AbortSignal | undefined;
    const aborted = signal
      ? new Promise<never>((_resolve, reject) => {
          const fail = (): void => reject(new DOMException('The operation was aborted.', 'AbortError'));
          if (signal.aborted) fail();
          else signal.addEventListener('abort', fail, { once: true });
        })
      : null;
    return (aborted ? Promise.race([answered, aborted]) : answered).then((answer) => {
      if (answer instanceof Error) throw answer;
      return {
        ok: answer.status >= 200 && answer.status < 300,
        status: answer.status,
        headers: new Headers(answer.headers ?? {}),
        json: () => {
          if (answer.badJson) return Promise.reject(new SyntaxError('Unexpected token < in JSON'));
          const text = answer.text;
          return text === undefined ? Promise.resolve(answer.body) : new Promise((resolve) => resolve(JSON.parse(text)));
        },
        text: () => Promise.resolve(answer.text ?? JSON.stringify(answer.body ?? null)),
      };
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
