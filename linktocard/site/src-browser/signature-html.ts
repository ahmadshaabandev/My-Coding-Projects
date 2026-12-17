// htmlparser2 12.0.0 calls Object.hasOwn for every attribute; Safari has it only from 15.4 and this site supports
// Safari 15.0 (spec section 5.2). This guard is the first statement of the module, so it runs before any parse.
if (typeof Object.hasOwn !== 'function') {
  Object.defineProperty(Object, 'hasOwn', {
    value: (object: object, key: PropertyKey) => Object.prototype.hasOwnProperty.call(object, key),
    writable: true, configurable: true,
  });
}

/**
 * The HTML engine of the email signature tool (/tools/email-signature-generator), bundled by
 * scripts/build-browser-bundles.mts into site/public/assets/js/vendor/signature-html.js and loaded by the page with
 * import() on the first use of "Shrink a signature you have". The same code runs in the Node tests.
 *
 * It reads the HTML of an existing signature without ever putting it into a live DOM (htmlparser2 builds a plain
 * tree: nothing is fetched, no script runs), keeps an allow-list of elements, attributes, style declarations and
 * style rules, records what the clean-up lost, weighs the input, inspects the result for the findings, applies the
 * six tree steps of SHRINK and writes the result back with its own serialiser: only tag and attribute names from
 * fixed lists, every value escaped. No DOM, no network, no wording (the page passes in the one sentence it needs).
 *
 * Rules that keep it safe on hostile input (spec 5.2):
 * - a Tokenizer pre-pass (shape) and an iterative walk after parsing refuse inputs above limits.maxDepth or
 *   limits.maxElements before anything recurses;
 * - names that come from the input never index a plain object: Sets, Maps and Object.create(null) only;
 * - no regular expression with lookbehind (Safari 15), no method newer than Safari 15.0.
 */
import { parseDocument, Tokenizer } from 'htmlparser2';
import type { ChildNode, Comment, Element, Text } from 'domhandler';
import type { SIGNATURE } from '../../src/config';

/** Node kinds of the parsed tree (domhandler's `type`: 'tag', 'script' and 'style' are all elements). */
const nodeType = (node: ChildNode): string => node.type as string;
const isElement = (node: ChildNode): node is Element => {
  const type = nodeType(node);
  return type === 'tag' || type === 'script' || type === 'style';
};
const isTextNode = (node: ChildNode): node is Text => nodeType(node) === 'text';
const isCommentNode = (node: ChildNode): node is Comment => nodeType(node) === 'comment';

export type SigLimits = typeof SIGNATURE;

export type SNode = { t: 'text'; data: string } | { t: 'el'; name: string; attrs: Array<[string, string]>; children: SNode[] };
type ElNode = Extract<SNode, { t: 'el' }>;

/** What the clean-up removed. `dropped`, `unwrapped`, `renamed` and `atRules` are made with Object.create(null). */
export interface SanitizeReport {
  comments: number;
  officeComments: number;
  dropped: Record<string, number>;
  unwrapped: Record<string, number>;
  renamed: Record<string, number>;
  attrsDropped: number;
  styleDropped: number;
  backgroundsDropped: number;
  styleBlocks: number;
  atRules: Record<string, number>;
  rulesDropped: number;
  linksDropped: Array<{ text: string; scheme: string }>;
  /** `type`: 'svg', 'webp', ... or ''. */
  imagesRemoved: Array<{
    reason: 'file' | 'blob' | 'scheme' | 'bad-data' | 'unsafe-type' | 'no-src';
    alt: string;
    name: string;
    type: string;
    width: number | null;
    height: number | null;
  }>;
  lostText: string[];
  lostTextTotal: number;
  inserted: string[];
}

export interface Sanitized {
  tree: SNode[];
  css: string;
  report: SanitizeReport;
}

export interface SigImage {
  el: number;
  kind: 'data' | 'remote' | 'cid' | 'relative';
  src: string;
  host: string | null;
  extension: string | null;
  /** `mime` and `dataChars`: from the URI, data: pictures only (`dataChars` is the length of the whole URI). */
  mime: string | null;
  dataChars: number;
  /** Integer pixel attributes, else null. */
  widthAttr: number | null;
  heightAttr: number | null;
  /** Integer px in the inline style, else null. */
  styleWidth: number | null;
  styleHeight: number | null;
  alt: string | null;
  linked: boolean;
  hiddenByStyle: boolean;
  /** Null from inspect(); analyse() of signature-shrink.js fills them. */
  bytes: number | null;
  pixelWidth: number | null;
  pixelHeight: number | null;
  frames: number | null;
  /** Set by analyse() for our own icon, logo and flag pictures (spec-round2.md 1.15), whose bytes it knows. */
  ours?: 'icon' | 'flag';
}

export interface SigModel {
  /** Every element in document order. `hasText`: a child text node that is not only white space. */
  elements: Array<{ i: number; parent: number; tag: string; attrs: Record<string, string>; style: Array<[string, string]>; hasText: boolean }>;
  images: SigImage[];
  links: string[];
  /** textOf(tree), and `chars`: the characters of the cleaned HTML (serialize). */
  text: string;
  chars: number;
  dataUris: string[];
  hasStyleBlock: boolean;
  styleRules: number;
  /** `*Chars`: characters that step would save now; `emptyWrappers`, `rgbColours`: how many there are. */
  savings: { copyResidueChars: number; editorCssChars: number; whitespaceChars: number; emptyWrappers: number; rgbColours: number };
  report: SanitizeReport;
}

export type WeightId =
  | 'office'
  | 'comments'
  | 'style-blocks'
  | 'inline-styles'
  | 'data-images'
  | 'attributes'
  | 'removed-elements'
  | 'whitespace'
  | 'text'
  | 'markup';

export type ReduceOption = 'editor-css' | 'copy-residue' | 'colours' | 'whitespace' | 'spans' | 'classes';

export const REDUCE_ORDER: readonly ['editor-css', 'copy-residue', 'colours', 'whitespace', 'spans', 'classes', 'images'] = [
  'editor-css',
  'copy-residue',
  'colours',
  'whitespace',
  'spans',
  'classes',
  'images',
];

/* ------------------------------------------------------------------------------------------------ lists */

const words = (list: string): Set<string> => new Set(list.split(' '));

/** Kept with filtered attributes. */
const KEEP = words('table thead tbody tfoot tr td th caption colgroup col div p span a img br hr b strong i em u s strike sub sup small big font center h1 h2 h3 h4 h5 h6 ul ol li blockquote pre');
/** Kept as a div, so that lines stay apart. */
const RENAME = words('address article aside section header footer nav main figure figcaption dl dt dd details summary fieldset legend form menu dir hgroup');
/** Dropped with everything inside (plus the Office names of isOfficeName). */
const DROP = words('script style noscript template iframe frame frameset object embed applet param base meta link title portal fencedframe xmp noembed noframes plaintext source track video audio canvas svg math input button select option optgroup textarea datalist dialog map area xml');
/** Written without a closing tag. */
const VOID = words('br hr img col');
/** Text inside these is not recorded as lost (nobody reads it), and is not part of readableText. */
const SILENT = words('script style title xml template noscript');
/** Block elements for textOf: a line break at their start and end. */
const TEXT_BLOCK = words('table thead tbody tfoot tr td th caption div p h1 h2 h3 h4 h5 h6 ul ol li blockquote pre center hr br');
/** Block elements for the whitespace step (spec 5.5): the same without pre. */
const WS_BLOCK = new Set([...TEXT_BLOCK].filter((name) => name !== 'pre'));

/** Office elements dropped with their content: v: m: x:, every o: but o:p, every w: but w:sdt. */
function isOfficeName(name: string): boolean {
  if (name.startsWith('v:') || name.startsWith('m:') || name.startsWith('x:')) return true;
  if (name.startsWith('o:')) return name !== 'o:p';
  if (name.startsWith('w:')) return name !== 'w:sdt';
  return false;
}

type ElementClass = 'keep' | 'rename' | 'unwrap' | 'drop';

function classOf(name: string): ElementClass {
  if (KEEP.has(name)) return 'keep';
  if (RENAME.has(name)) return 'rename';
  if (DROP.has(name) || isOfficeName(name)) return 'drop';
  // html head body label picture o:p w:sdt, every st1: smart tag, every unknown name
  return 'unwrap';
}

/** Attributes allowed on every kept element. */
const ATTR_GLOBAL = words('style width height border cellpadding cellspacing colspan rowspan align valign dir nowrap bgcolor role class lang title');
/** Attributes allowed on one element only. */
const ATTR_ON = new Map<string, Set<string>>([
  ['a', words('href target rel')],
  ['img', words('src alt')],
  ['font', words('color face size')],
]);
/** Every allowed attribute name except `class` (the 'attributes' row of weigh). */
const ATTR_NAMES = new Set<string>([...ATTR_GLOBAL, 'href', 'target', 'rel', 'src', 'alt', 'color', 'face', 'size']);
ATTR_NAMES.delete('class');

function attrAllowed(name: string, element: string): boolean {
  if (ATTR_GLOBAL.has(name)) return true;
  const own = ATTR_ON.get(element);
  return own !== undefined && own.has(name);
}

/** Simple attribute values: the value must match; a rule that ignores case writes the value in lower case. */
const DIGITS = /^\d{1,3}$/;
const SIZE = /^\d{1,4}(%|px)?$/;
const COLOUR = /^(#[0-9a-f]{3,8}|[a-z]{3,20})$/i;
const VALUE_RULES = new Map<string, RegExp>([
  ['width', SIZE], ['height', SIZE],
  ['border', DIGITS], ['cellpadding', DIGITS], ['cellspacing', DIGITS], ['colspan', DIGITS], ['rowspan', DIGITS],
  ['align', /^(left|right|center|justify|middle|top|bottom|absmiddle|absbottom|baseline|texttop|char)$/i],
  ['valign', /^(top|middle|bottom|baseline)$/i],
  ['dir', /^(ltr|rtl|auto)$/i],
  ['nowrap', /^(nowrap)?$/i],
  ['bgcolor', COLOUR], ['color', COLOUR],
  ['role', /^(presentation|none)$/i],
  ['class', /^[\w -]{1,200}$/],
  ['lang', /^[A-Za-z0-9-]{1,35}$/],
  ['face', /^[\p{L}\p{N} ,'"._-]{1,200}$/u],
  ['size', /^[+-]?\d$/],
  ['target', /^_blank$/i],
]);

/** A 1 x 1 grey GIF: what the preview shows in place of every picture it must not load. */
const PLACEHOLDER = 'data:image/gif;base64,R0lGODlhAQABAIAAAMzMzAAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==';

const PARSE_OPTIONS = { decodeEntities: true, lowerCaseTags: true, lowerCaseAttributeNames: true } as const;
const CONTROL = /[\u0000-\u001f\u007f]/g;
const ASCII_SPACE_RUN = /[ \t\r\n\f]+/g;

/* ------------------------------------------------------------------------------------------------ small helpers */

const own = (object: object, key: string): boolean => Object.prototype.hasOwnProperty.call(object, key);

function bump(counter: Record<string, number>, key: string): void {
  counter[key] = (counter[key] ?? 0) + 1;
}

/** At most `max` UTF-16 units, never ending inside a surrogate pair. */
function cut(text: string, max: number): string {
  if (text.length <= max) return text;
  let end = max;
  const last = text.charCodeAt(end - 1);
  if (last >= 0xd800 && last <= 0xdbff) end -= 1;
  return text.slice(0, end);
}

const collapse = (text: string): string => text.replace(ASCII_SPACE_RUN, ' ');

/** UTF-8 bytes of html[from, to); a surrogate pair counts 4 however the slices cut it, a lone surrogate 3. */
function utf8Length(text: string, from = 0, to = text.length): number {
  let bytes = 0;
  for (let i = from; i < to; i++) {
    const c = text.charCodeAt(i);
    // A surrogate is 2 bytes as half of a pair (however the slices cut it), 3 alone (written as U+FFFD).
    const paired = c < 0xdc00 ? (text.charCodeAt(i + 1) & 0xfc00) === 0xdc00 : (text.charCodeAt(i - 1) & 0xfc00) === 0xd800;
    bytes += c < 0x80 ? 1 : c < 0x800 ? 2 : (c & 0xf800) === 0xd800 && paired ? 2 : 3;
  }
  return bytes;
}

/** A counter keyed by names from the input: no prototype, so no name can reach Object.prototype. */
const counter = (): Record<string, number> => Object.create(null) as Record<string, number>;

function emptyReport(): SanitizeReport {
  return {
    comments: 0,
    officeComments: 0,
    dropped: counter(),
    unwrapped: counter(),
    renamed: counter(),
    attrsDropped: 0,
    styleDropped: 0,
    backgroundsDropped: 0,
    styleBlocks: 0,
    atRules: counter(),
    rulesDropped: 0,
    linksDropped: [],
    imagesRemoved: [],
    lostText: [],
    lostTextTotal: 0,
    inserted: [],
  };
}

/** An Error whose `code` the page reads ('too-complex', 'bad-src'). */
function codedError(code: string): Error {
  const error = new Error(code) as Error & { code: string };
  error.code = code;
  return error;
}

/** A comment that belongs to Office's conditional content: `[if ...]`, `[endif]`, `<![endif]`. */
const isOfficeComment = (data: string): boolean => /^\s*(\[if\b|\[endif\]|<!\[endif\])/i.test(data);

/* ------------------------------------------------------------------------------------------------ inputs (5.1) */

/** The charset rule of 5.1: a byte-order mark, else the first `charset=` in the first 2,048 bytes, else UTF-8. Null when the file is not text. */
export function decodeHtmlBytes(bytes: Uint8Array): string | null {
  const decode = (label: string): string => new TextDecoder(label).decode(bytes);
  const b0 = bytes[0];
  const b1 = bytes[1];
  if (b0 === 0xff && b1 === 0xfe) return decode('utf-16le');
  if (b0 === 0xfe && b1 === 0xff) return decode('utf-16be');
  if (bytes.subarray(0, 1024).includes(0)) return null;
  if (b0 === 0xef && b1 === 0xbb && bytes[2] === 0xbf) return decode('utf-8');
  const found = /charset\s*=\s*["']?\s*([A-Za-z0-9_:.-]+)/i.exec(String.fromCharCode(...bytes.subarray(0, 2048)));
  const label = found ? found[1]!.toLowerCase() : 'utf-8';
  try {
    // A page that says UTF-16 without a byte-order mark is read as UTF-8 (the HTML standard's rule).
    return decode(/^(utf-16|unicode)/.test(label) ? 'utf-8' : label);
  } catch {
    return decode('utf-8');
  }
}

/** The pasted plain text is itself HTML source (code editors put a coloured copy in text/html). */
export function looksLikeHtmlSource(plain: string): boolean {
  return /^\s*(<!doctype|<html|<table|<div|<p[\s>]|<span|<img|<a[\s>]|<meta|<!--)/i.test(plain);
}

/* ------------------------------------------------------------------------------------------------ the open-element stack */

/**
 * htmlparser2's Parser closes these open elements when the key opens (its openImpliesClose), written as
 * "openers:closed elements" groups.
 */
const IMPLIES_CLOSE = new Map<string, Set<string>>();
for (const group of [
  'tr:tr th td', 'th:th', 'td:thead th td', 'body:head link script', 'a:a', 'li:li', 'option:option', 'optgroup:optgroup option',
  'h1 h2 h3 h4 h5 h6:h1 h2 h3 h4 h5 h6 p', 'select input output button datalist textarea:input option optgroup select button datalist textarea',
  'dd dt:dd dt', 'rt rp:rt rp', 'tbody tfoot:thead tbody',
  'p address article aside blockquote details div dl fieldset figcaption figure footer form header hr main nav ol pre section table ul:p',
]) {
  const [openers, closed] = group.split(':') as [string, string];
  const set = words(closed);
  for (const opener of openers.split(' ')) IMPLIES_CLOSE.set(opener, set);
}
/** htmlparser2's void elements: never pushed. */
const PARSER_VOID = words('area base basefont br col command embed frame hr img input isindex keygen link meta param source track wbr');
const INTEGRATION = words('mi mo mn ms mtext annotation-xml desc title');

interface OpenElements {
  readonly names: string[];
  /** The name of the tag being opened, or '' for an ignored one. */
  current: string;
  inForeign(): boolean;
  /** A tag name as the parser reads it (lower case, image is img outside foreign content). */
  name(raw: string): string;
  /** Returns the lowest stack length reached (implied closes happen before the push) and whether it was pushed. */
  open(name: string): { lowest: number; pushed: boolean; ignored: boolean };
  /** `<x/>`: closes the element just opened only in foreign content. Returns the stack length after. */
  selfClosing(): number;
  /** `</x>`: pops up to the nearest open x. Returns the stack length after. */
  close(name: string): number;
}

/**
 * The open elements as htmlparser2's Parser keeps them (implied closes, void elements, a nested form ignored, the
 * foreign context of svg and math), driven by Tokenizer events. Used by shape() and weigh(), which read the
 * input without building a tree.
 */
function openElements(): OpenElements {
  const names: string[] = [];
  const pushedContext: boolean[] = [];
  /** 0 HTML, 1 SVG, 2 MathML; the last entry is the current one. */
  const context = [0];
  const top = (): number => context[context.length - 1]!;
  const pop = (): void => {
    names.pop();
    if (pushedContext.pop()) context.pop();
  };
  const stack: OpenElements = {
    names,
    current: '',
    inForeign: () => top() !== 0,
    name(raw) {
      const name = raw.toLowerCase();
      return name === 'image' && top() === 0 ? 'img' : name;
    },
    open(name) {
      if (name === 'form' && names.includes('form')) {
        stack.current = '';
        return { lowest: names.length, pushed: false, ignored: true };
      }
      stack.current = name;
      const closes = IMPLIES_CLOSE.get(name);
      if (closes) while (names.length > 0 && closes.has(names[names.length - 1]!)) pop();
      const lowest = names.length;
      if (PARSER_VOID.has(name)) return { lowest, pushed: false, ignored: false };
      const kind = name === 'svg' ? 1 : name === 'math' ? 2 : INTEGRATION.has(name) || (name === 'foreignobject' && top() === 1) ? 0 : -1;
      names.push(name);
      pushedContext.push(kind >= 0);
      if (kind >= 0) context.push(kind);
      return { lowest, pushed: true, ignored: false };
    },
    selfClosing() {
      if (top() !== 0 && stack.current !== '' && names[names.length - 1] === stack.current) pop();
      stack.current = '';
      return names.length;
    },
    close(name) {
      if (!PARSER_VOID.has(name)) {
        const at = names.lastIndexOf(name);
        if (at !== -1) while (names.length > at) pop();
      }
      return names.length;
    },
  };
  return stack;
}

/** The Tokenizer callbacks none of our passes needs. */
const NO_OP = (): void => undefined;

/** One Tokenizer pass, no tree: depth and element count. Pauses as soon as a cap is passed, when caps are given. */
function measureShape(html: string, maxDepth: number, maxElements: number): { maxDepth: number; elements: number } {
  const open = openElements();
  let depth = 0;
  let elements = 0;
  const tokenizer: Tokenizer = new Tokenizer({ xmlMode: false, decodeEntities: false }, {
    onopentagname(start, end) {
      const result = open.open(open.name(html.slice(start, end)));
      if (result.ignored) return;
      elements += 1;
      if (open.names.length > depth) depth = open.names.length;
      if (depth > maxDepth || elements > maxElements) tokenizer.pause();
    },
    onselfclosingtag() {
      open.selfClosing();
    },
    onclosetag(start, end) {
      open.close(open.name(html.slice(start, end)));
    },
    isInForeignContext: () => open.inForeign(),
    onopentagend: NO_OP, onattribname: NO_OP, onattribdata: NO_OP, onattribentity: NO_OP, onattribend: NO_OP,
    ontext: NO_OP, ontextentity: NO_OP, oncomment: NO_OP, oncdata: NO_OP, ondeclaration: NO_OP,
    onprocessinginstruction: NO_OP, onend: NO_OP,
  });
  tokenizer.write(html);
  if (tokenizer.running) tokenizer.end();
  return { maxDepth: depth, elements };
}

/** The Tokenizer pre-pass of 5.2: how deep the elements nest and how many there are, without building a tree. */
export function shape(html: string): { maxDepth: number; elements: number } {
  return measureShape(String(html), Infinity, Infinity);
}

/* ------------------------------------------------------------------------------------------------ addresses */

/** http and https: no backslash, a URL with a host and no user or password; what is written is url.href. */
function safeHttp(value: string): string | null {
  if (value.includes('\\')) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.username !== '' || url.password !== '' || url.hostname === '') return null;
  return url.href;
}

function cleanHref(raw: string): { value: string } | { scheme: string } {
  const value = raw.replace(CONTROL, '').trim();
  if (/^https?:/i.test(value)) {
    const href = safeHttp(value);
    if (href !== null) return { value: href };
  } else if (/^mailto:/i.test(value)) {
    if (/^mailto:[^\s<>"\\]+$/i.test(value)) return { value };
  } else if (/^tel:/.test(value)) {
    if (/^tel:\+?[0-9().\- ]{3,40}$/.test(value)) return { value };
  }
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(value);
  return { scheme: scheme ? scheme[1]!.toLowerCase() : '' };
}

type SrcKind = 'data' | 'remote' | 'cid' | 'relative';
type RemovedReason = SanitizeReport['imagesRemoved'][number]['reason'];
type SrcResult = { kind: SrcKind; value: string } | { kind: 'removed'; reason: RemovedReason; type: string; name: string };

const DATA_IMAGE = /^data:image\/(png|jpeg|jpg|gif|bmp);base64,([A-Za-z0-9+/]+={0,2})$/i;
const CID = /^cid:[A-Za-z0-9!#$%&'*+\-/=?^_`{|}~.@]{1,200}$/;
const RELATIVE = /^[A-Za-z0-9_.~%()\- ]+(\/[A-Za-z0-9_.~%()\- ]+)*$/;

/** 'svg', 'webp', ... for a data: picture of a type the tool cannot use. */
function typeName(subtype: string): string {
  const name = subtype.replace(/^(x-|vnd\.microsoft\.)/, '').replace(/\+xml$|[^a-z0-9.+-]/g, '');
  return name === 'icon' ? 'ico' : name === 'tif' ? 'tiff' : cut(name, 20);
}

/** The file name at the end of a file: address. */
function fileName(value: string): string {
  let name = value.replace(/^file:|[?#].*$|[/\\]+$/gs, '').split(/[/\\]/).pop()!;
  try {
    name = decodeURIComponent(name);
  } catch {
    // keep the undecoded name
  }
  return cut(name.replace(CONTROL, ''), 200);
}

/** Classifies an img src (5.1, 5.2). Kept sources come back in the form that is written. */
function classifySrc(raw: string | null): SrcResult {
  const removed = (reason: RemovedReason, type = '', name = ''): SrcResult => ({ kind: 'removed', reason, type, name });
  if (raw === null) return removed('no-src');
  const value = raw.replace(CONTROL, '').trim();
  if (value === '') return removed('no-src');
  if (/^data:/i.test(value)) {
    const compact = value.replace(/ /g, '');
    const data = DATA_IMAGE.exec(compact);
    if (data) return { kind: 'data', value: `data:image/${data[1]!.toLowerCase()};base64,${data[2]!}` };
    const mime = (/^data:([^;,]*)/i.exec(compact)?.[1] ?? '').toLowerCase();
    if (mime.startsWith('image/') && !/^image\/(png|jpeg|jpg|gif|bmp)$/.test(mime)) return removed('unsafe-type', typeName(mime.slice(6)));
    return removed('bad-data');
  }
  if (/^https?:/i.test(value)) {
    const href = safeHttp(value);
    return href === null ? removed('scheme') : { kind: 'remote', value: href };
  }
  if (CID.test(value)) return { kind: 'cid', value };
  if (/^file:/i.test(value)) return removed('file', '', fileName(value));
  if (/^blob:/i.test(value)) return removed('blob');
  if (RELATIVE.test(value) && !value.split('/').some((segment) => segment === '..')) return { kind: 'relative', value };
  return removed('scheme');
}

/** The kind of a source that is already in the tree. */
function srcKind(src: string): SrcKind {
  if (/^data:/i.test(src)) return 'data';
  if (/^https?:/i.test(src)) return 'remote';
  if (/^cid:/i.test(src)) return 'cid';
  return 'relative';
}

/** An integer pixel attribute ("64" or "64px"), else null. */
function intAttr(value: string | undefined): number | null {
  if (value === undefined) return null;
  const found = /^\s*(\d{1,5})(px)?\s*$/i.exec(value);
  return found ? Number(found[1]) : null;
}

/* ------------------------------------------------------------------------------------------------ style (5.2) */

const BAD_STYLE = /url\s*\(|expression\s*\(|javascript:|vbscript:|@import|behavior|behaviour|-moz-binding|image-set\s*\(|image\s*\(|cross-fade\s*\(|element\s*\(|paint\s*\(|[\\<>{}@\u0000-\u001f\u007f-\u009f]/i;
const BACKGROUND_PICTURE = /(url|image-set|image|cross-fade|element|paint)\s*\(/i;
/** Names that collide with Object.prototype: never kept as a property, whatever reads the model later. */
const PROTOTYPE_NAMES = words('constructor prototype hasownproperty isprototypeof propertyisenumerable tolocalestring tostring valueof');
const FORBIDDEN_PROPERTIES = words('behavior -moz-binding src');

/** Splits declarations on `;` outside quotes and round brackets. */
function splitDecls(text: string): string[] {
  const parts: string[] = [];
  let start = 0;
  let quote = 0;
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (quote !== 0) {
      if (c === quote) quote = 0;
      continue;
    }
    if (c === 34 || c === 39) quote = c;
    else if (c === 40) depth += 1;
    else if (c === 41) depth = Math.max(0, depth - 1);
    else if (c === 59 && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
}

/** Quotes closed and round brackets balanced (in a style block an open one swallows the rules after it). */
function balanced(value: string): boolean {
  let quote = 0;
  let depth = 0;
  for (let i = 0; i < value.length; i++) {
    const c = value.charCodeAt(i);
    if (quote !== 0) {
      if (c === quote) quote = 0;
      continue;
    }
    if (c === 34 || c === 39) quote = c;
    else if (c === 40) depth += 1;
    else if (c === 41) {
      depth -= 1;
      if (depth < 0) return false;
    }
  }
  return quote === 0 && depth === 0;
}

/** The filtered declarations of a style attribute (inline) or a style rule. */
function safeDecls(text: string, report: SanitizeReport, inline: boolean): Array<[string, string]> {
  const kept: Array<[string, string]> = [];
  for (const part of splitDecls(text)) {
    const colon = part.indexOf(':');
    if (colon < 0) {
      if (part.trim() !== '') report.styleDropped += 1;
      continue;
    }
    const property = part.slice(0, colon).trim().toLowerCase();
    const value = collapse(part.slice(colon + 1)).trim();
    const refused =
      !/^-?[a-z][a-z0-9-]*$/.test(property) ||
      FORBIDDEN_PROPERTIES.has(property) ||
      PROTOTYPE_NAMES.has(property) ||
      value === '' ||
      BAD_STYLE.test(property) ||
      BAD_STYLE.test(value) ||
      !balanced(value) ||
      (inline && (part.includes('/*') || part.includes('*/')));
    if (refused) {
      report.styleDropped += 1;
      if (property.startsWith('background') && BACKGROUND_PICTURE.test(value)) report.backgroundsDropped += 1;
      continue;
    }
    kept.push([property, value]);
  }
  return kept;
}

const declText = (decls: ReadonlyArray<readonly [string, string]>): string => decls.map(([p, v]) => `${p}:${v}`).join(';');

/** Declarations of a style that is already clean (from the tree or from Sanitized.css). */
function declsOf(text: string): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (const part of splitDecls(text)) {
    const colon = part.indexOf(':');
    if (colon > 0) out.push([part.slice(0, colon).trim().toLowerCase(), part.slice(colon + 1).trim()]);
  }
  return out;
}

/** Removes comments, `<!--` and `-->` outside strings (one linear pass). */
function stripCssComments(css: string): string {
  let out = '';
  let from = 0;
  let quote = 0;
  let i = 0;
  while (i < css.length) {
    const c = css.charCodeAt(i);
    if (quote !== 0) {
      if (c === 92) i += 2;
      else {
        if (c === quote || c === 10) quote = 0;
        i += 1;
      }
      continue;
    }
    if (c === 34 || c === 39) {
      quote = c;
      i += 1;
    } else if (c === 92) i += 2;
    else if (c === 47 && css.charCodeAt(i + 1) === 42) {
      out += `${css.slice(from, i)} `;
      const end = css.indexOf('*/', i + 2);
      i = end < 0 ? css.length : end + 2;
      from = i;
    } else if (c === 60 && css.startsWith('<!--', i)) {
      out += `${css.slice(from, i)} `;
      i += 4;
      from = i;
    } else if (c === 45 && css.startsWith('-->', i)) {
      out += `${css.slice(from, i)} `;
      i += 3;
      from = i;
    } else i += 1;
  }
  return out + css.slice(from, Math.min(i, css.length));
}

/** The index of the first of `stops` at or after `from`, outside strings; css.length when none. */
function scanTo(css: string, from: number, stops: string): number {
  let quote = 0;
  for (let i = from; i < css.length; i++) {
    const c = css.charCodeAt(i);
    if (quote !== 0) {
      if (c === 92) i += 1;
      else if (c === quote || c === 10) quote = 0;
      continue;
    }
    if (c === 34 || c === 39) quote = c;
    else if (c === 92) i += 1;
    else if (stops.includes(css[i]!)) return i;
  }
  return css.length;
}

/** `open` is at a `{`: the index after its matching `}` (strings respected), or css.length when it never closes. */
function blockEnd(css: string, open: number): number {
  let depth = 0;
  let i = open;
  while (i < css.length) {
    const at = scanTo(css, i, '{}');
    if (at >= css.length) return css.length;
    depth += css[at] === '{' ? 1 : -1;
    if (depth === 0) return at + 1;
    i = at + 1;
  }
  return css.length;
}

const SELECTOR = /^[\w\s.,:#>*+~\-[\]="']{1,500}$/;

/** safeCss of 5.2: no at-rule, plain selectors only, filtered declarations, written as `selector{prop:value;...}`. */
function safeCss(css: string, report: SanitizeReport): string {
  const text = stripCssComments(css);
  let out = '';
  let i = 0;
  while (i < text.length) {
    if (/\s/.test(text[i]!)) {
      i += 1;
      continue;
    }
    if (text[i] === '@') {
      const name = (/^@([a-zA-Z0-9-]*)/.exec(text.slice(i, i + 64))?.[1] ?? '').toLowerCase();
      bump(report.atRules, name === '' ? '?' : name);
      const stop = scanTo(text, i + 1, ';{');
      i = stop >= text.length ? text.length : text[stop] === ';' ? stop + 1 : blockEnd(text, stop);
      continue;
    }
    const open = scanTo(text, i, '{');
    if (open >= text.length) {
      report.rulesDropped += 1;
      break;
    }
    const end = blockEnd(text, open);
    const selector = collapse(text.slice(i, open)).trim();
    const body = text.slice(open + 1, end === text.length && text[end - 1] !== '}' ? end : end - 1);
    i = end;
    if (!SELECTOR.test(selector) || /[<\\]/.test(selector) || body.includes('{')) {
      report.rulesDropped += 1;
      continue;
    }
    const decls = safeDecls(body, report, false);
    if (decls.length === 0) {
      report.rulesDropped += 1;
      continue;
    }
    out += `${selector}{${declText(decls)}}`;
  }
  return /[<\\]/.test(out) ? '' : out;
}

interface Rule {
  selector: string;
  decls: Array<[string, string]>;
}

/** The rules of a clean Sanitized.css (selectors and values hold no braces). */
function rulesOf(css: string): Rule[] {
  const rules: Rule[] = [];
  let i = 0;
  while (i < css.length) {
    const open = css.indexOf('{', i);
    if (open < 0) break;
    const close = css.indexOf('}', open);
    if (close < 0) break;
    rules.push({ selector: css.slice(i, open), decls: declsOf(css.slice(open + 1, close)) });
    i = close + 1;
  }
  return rules;
}

const rulesText = (rules: readonly Rule[]): string => rules.filter((rule) => rule.decls.length > 0).map((rule) => `${rule.selector}{${declText(rule.decls)}}`).join('');

/* ------------------------------------------------------------------------------------------------ sanitize (5.2) */

interface Context {
  report: SanitizeReport;
  maxAttrText: number;
  marker: string;
}

/** The text of a parsed subtree (for the words of a link whose address was removed). */
function parsedText(nodes: ChildNode[]): string {
  let text = '';
  const go = (list: ChildNode[]): void => {
    for (const node of list) {
      if (text.length > 1000) return;
      if (isTextNode(node)) text += node.data;
      else if (isElement(node)) go(node.children);
    }
  };
  go(nodes);
  return cut(collapse(text).trim(), 200);
}

function recordLost(data: string, report: SanitizeReport): void {
  const run = collapse(data).trim();
  if (run === '') return;
  report.lostTextTotal += 1;
  if (report.lostText.length < 50) report.lostText.push(cut(run, 200));
}

/** An element dropped with everything inside: counted by name (and its dropped descendants), its readable words recorded. */
function dropElement(element: Element, ctx: Context): void {
  bump(ctx.report.dropped, element.name);
  const walk = (nodes: ChildNode[], silent: boolean): void => {
    for (const node of nodes) {
      if (isTextNode(node)) {
        if (!silent) recordLost(node.data, ctx.report);
      } else if (isElement(node)) {
        const name = node.name;
        if (classOf(name) === 'drop') bump(ctx.report.dropped, name);
        walk(node.children, silent || SILENT.has(name) || isOfficeName(name));
      }
    }
  };
  walk(element.children, SILENT.has(element.name) || isOfficeName(element.name));
}

/** The link types kept in a rel attribute (spec-round2.md 1.13); every other one is dropped. */
const REL_KEPT = words('noopener noreferrer nofollow');

/** A rel value filtered: tokens in lower case, only those of REL_KEPT, each once, in written order. */
function relValue(raw: string): string {
  const kept: string[] = [];
  for (const token of raw.toLowerCase().split(/[ \t\r\n\f]+/)) if (REL_KEPT.has(token) && !kept.includes(token)) kept.push(token);
  return kept.join(' ');
}

/** A link kept with target="_blank" gets rel="noopener": appended to its rel, or as a new rel right after target. */
function withNoopener(attrs: Array<[string, string]>): void {
  const target = attrs.findIndex(([key]) => key === 'target');
  if (target < 0) return;
  const rel = attrs.findIndex(([key]) => key === 'rel');
  if (rel < 0) attrs.splice(target + 1, 0, ['rel', 'noopener']);
  else if (!attrs[rel]![1].split(' ').includes('noopener')) attrs[rel] = ['rel', `${attrs[rel]![1]} noopener`];
}

function cleanAttrs(element: Element, name: string, ctx: Context, src: string | null): Array<[string, string]> {
  const report = ctx.report;
  const attrs: Array<[string, string]> = [];
  const attribs = element.attribs;
  for (const key of Object.keys(attribs)) {
    const raw = attribs[key]!;
    if (key === 'rel' && name === 'a') {
      const value = relValue(raw);
      if (value !== '') attrs.push(['rel', value]);
      else report.attrsDropped += 1;
      continue;
    }
    if (key === 'style') {
      const kept = declText(safeDecls(raw, report, true));
      if (kept !== '') attrs.push(['style', kept]);
      continue;
    }
    if (key === 'href' && name === 'a') {
      const href = cleanHref(raw);
      if ('value' in href) attrs.push(['href', href.value]);
      else {
        report.attrsDropped += 1;
        report.linksDropped.push({ text: parsedText(element.children), scheme: href.scheme });
      }
      continue;
    }
    if (key === 'src' && name === 'img' && src !== null) {
      attrs.push(['src', src]);
      continue;
    }
    if (key === 'title' || (key === 'alt' && name === 'img')) {
      attrs.push([key, cut(raw, ctx.maxAttrText)]);
      continue;
    }
    const rule = attrAllowed(key, name) ? VALUE_RULES.get(key) : undefined;
    const value = raw.trim();
    if (rule === undefined || !rule.test(value)) {
      report.attrsDropped += 1;
      if (key === 'background') report.backgroundsDropped += 1;
      continue;
    }
    attrs.push([key, rule.ignoreCase ? value.toLowerCase() : value]);
  }
  if (name === 'a') withNoopener(attrs);
  return attrs;
}

function cleanImage(element: Element, ctx: Context, out: SNode[]): void {
  const attribs = element.attribs;
  const found = classifySrc(own(attribs, 'src') ? attribs.src! : null);
  if (found.kind === 'removed') {
    const alt = own(attribs, 'alt') ? cut(attribs.alt!, ctx.maxAttrText) : '';
    ctx.report.imagesRemoved.push({
      reason: found.reason, alt, name: found.name, type: found.type,
      width: intAttr(attribs.width), height: intAttr(attribs.height),
    });
    const text = found.reason === 'file' && ctx.marker !== '' ? ctx.marker : alt;
    if (text.trim() !== '') {
      out.push({ t: 'text', data: text });
      ctx.report.inserted.push(text);
    }
    return;
  }
  out.push({ t: 'el', name: 'img', attrs: cleanAttrs(element, 'img', ctx, found.value), children: [] });
}

function cleanNodes(nodes: ChildNode[], ctx: Context, out: SNode[]): void {
  for (const node of nodes) {
    if (isTextNode(node)) {
      out.push({ t: 'text', data: node.data });
    } else if (isCommentNode(node)) {
      if (isOfficeComment(node.data)) ctx.report.officeComments += 1;
      else ctx.report.comments += 1;
    } else if (nodeType(node) === 'directive' || nodeType(node) === 'cdata') {
      ctx.report.comments += 1;
    } else if (isElement(node)) {
      const name = node.name;
      const kind = classOf(name);
      if (kind === 'drop') dropElement(node, ctx);
      else if (kind === 'unwrap') {
        bump(ctx.report.unwrapped, name);
        ctx.report.attrsDropped += Object.keys(node.attribs).length;
        cleanNodes(node.children, ctx, out);
      } else if (name === 'img') cleanImage(node, ctx, out);
      else {
        const outName = kind === 'rename' ? 'div' : name;
        if (kind === 'rename') bump(ctx.report.renamed, name);
        const children: SNode[] = [];
        if (!VOID.has(outName)) cleanNodes(node.children, ctx, children);
        out.push({ t: 'el', name: outName, attrs: cleanAttrs(node, outName, ctx, null), children });
      }
    }
  }
}

/** Real depth and element count of a parsed document (iterative), and the text of every <style> in document order. */
function measureTree(children: ChildNode[]): { depth: number; elements: number; css: string[] } {
  let depth = 0;
  let elements = 0;
  const css: string[] = [];
  const stack: Array<[ChildNode, number]> = [];
  for (let i = children.length - 1; i >= 0; i--) stack.push([children[i]!, 1]);
  while (stack.length > 0) {
    const [node, level] = stack.pop()!;
    if (!isElement(node)) continue;
    elements += 1;
    if (level > depth) depth = level;
    if (node.name === 'style') {
      let text = '';
      for (const child of node.children) if (isTextNode(child)) text += child.data;
      css.push(text);
    }
    for (let i = node.children.length - 1; i >= 0; i--) stack.push([node.children[i]!, level + 1]);
  }
  return { depth, elements, css };
}

/**
 * Cleans signature HTML against the allow-lists of 5.2. Throws an Error whose `code` is 'too-complex' above
 * limits.maxDepth or limits.maxElements (before and after parsing). `options.pictureMarker` is written in place of
 * a `file:` picture; without it such a picture is treated like any other removed one (its alt text is written).
 */
export function sanitize(html: string, limits: SigLimits, options: { pictureMarker?: string } = {}): Sanitized {
  const input = String(html);
  const pre = measureShape(input, limits.maxDepth, limits.maxElements);
  if (pre.maxDepth > limits.maxDepth || pre.elements > limits.maxElements) throw codedError('too-complex');
  const doc = parseDocument(input, PARSE_OPTIONS);
  const measured = measureTree(doc.children);
  if (measured.depth > limits.maxDepth || measured.elements > limits.maxElements) throw codedError('too-complex');
  const report = emptyReport();
  report.styleBlocks = measured.css.length;
  const ctx: Context = { report, maxAttrText: limits.maxAttrTextChars, marker: options.pictureMarker ?? '' };
  const first: SNode[] = [];
  cleanNodes(doc.children, ctx, first);
  const css = measured.css.length > 0 ? safeCss(measured.css.join('\n'), report) : '';
  // Removing and unwrapping elements can put two elements next to each other that the parser would not nest
  // when it reads the output again (a div straight inside a p). Reading our own output once more gives the tree
  // that the output really stands for, so serialize(sanitize(serialize(sanitize(x)))) is the same string.
  const again = parseDocument(serializeNodes(first, false, new Set(), { image: 0 }), PARSE_OPTIONS);
  const tree: SNode[] = [];
  cleanNodes(again.children, { report: emptyReport(), maxAttrText: limits.maxAttrTextChars, marker: '' }, tree);
  return { tree, css, report };
}

/* ------------------------------------------------------------------------------------------------ serialize */

const TEXT_ESCAPES = new Map([['&', '&amp;'], ['<', '&lt;'], ['>', '&gt;'], ['\u00a0', '&nbsp;'], ['"', '&quot;']]);
const escText = (text: string): string => text.replace(/[&<>\u00a0]/g, (c) => TEXT_ESCAPES.get(c)!);
const escAttr = (text: string): string => text.replace(/[&<>"\u00a0]/g, (c) => TEXT_ESCAPES.get(c)!);

function serializeNodes(nodes: readonly SNode[], preview: boolean, placeholders: ReadonlySet<number>, counter: { image: number }): string {
  const parts: string[] = [];
  const write = (list: readonly SNode[]): void => {
    for (const node of list) {
      if (node.t === 'text') {
        parts.push(escText(node.data));
        continue;
      }
      const name = node.name;
      if (!KEEP.has(name)) {
        // Only names from the fixed list are ever written.
        write(node.children);
        continue;
      }
      const imageIndex = name === 'img' ? counter.image++ : -1;
      parts.push('<', name);
      for (const [key, value] of node.attrs) {
        if (!attrAllowed(key, name)) continue;
        let written = value;
        if (preview) {
          if (key === 'target' || key === 'rel') continue;
          if (key === 'href') written = '#';
          else if (key === 'src' && (!/^data:/i.test(value) || placeholders.has(imageIndex))) written = PLACEHOLDER;
        }
        parts.push(' ', key, '="', escAttr(written), '"');
      }
      if (preview && name === 'a') parts.push(' tabindex="-1"');
      parts.push('>');
      if (!VOID.has(name)) {
        write(node.children);
        parts.push('</', name, '>');
      }
    }
  };
  write(nodes);
  return parts.join('');
}

/**
 * Writes a Sanitized value: one <style> first while rules remain, then the tree. The preview form (5.2) changes
 * every href to "#", drops target and rel, gives every <a> tabindex="-1", and shows the grey placeholder for every src that
 * is not data: and for the data: pictures listed in placeholderImages (positions in SigModel.images).
 */
export function serialize(s: Sanitized, options: { preview?: boolean; placeholderImages?: number[] } = {}): string {
  const style = s.css !== '' && !/[<\\]/.test(s.css) ? `<style>${s.css}</style>` : '';
  return style + serializeNodes(s.tree, options.preview === true, new Set(options.placeholderImages ?? []), { image: 0 });
}

/* ------------------------------------------------------------------------------------------------ text, links, pictures */

/** Lines trimmed of ASCII spaces (U+00A0 stays), inner space runs made one space, empty lines dropped. */
function finishLines(text: string): string {
  return text
    .split('\n')
    .map((line) => line.replace(/ +/g, ' ').replace(/^ | $/g, ''))
    .filter((line) => line !== '')
    .join('\n');
}

/** The text the look check compares (5.5 layer 1). */
export function textOf(tree: SNode[]): string {
  const parts: string[] = [];
  const go = (nodes: readonly SNode[]): void => {
    for (const node of nodes) {
      if (node.t === 'text') {
        parts.push(collapse(node.data));
        continue;
      }
      const block = TEXT_BLOCK.has(node.name);
      if (block) parts.push('\n');
      if (node.name === 'img') parts.push('\uFFFC');
      go(node.children);
      if (block) parts.push('\n');
    }
  };
  go(tree);
  return finishLines(parts.join(''));
}

/**
 * The raw input's readable text, for the loss invariant of 5.2: every text node of the untouched input except
 * those inside script, style, title, xml, template, noscript and the dropped Office elements; line breaks as in
 * textOf (elements turned into a div count as blocks); no mark for pictures. Iterative: the input is not checked.
 */
export function readableText(html: string): string {
  const doc = parseDocument(String(html), PARSE_OPTIONS);
  const parts: string[] = [];
  const stack: Array<ChildNode | '\n'> = [];
  for (let i = doc.children.length - 1; i >= 0; i--) stack.push(doc.children[i]!);
  while (stack.length > 0) {
    const item = stack.pop()!;
    if (item === '\n') {
      parts.push(item);
      continue;
    }
    if (isTextNode(item)) parts.push(collapse(item.data));
    else if (isElement(item)) {
      if (SILENT.has(item.name) || isOfficeName(item.name)) continue;
      if (TEXT_BLOCK.has(item.name) || RENAME.has(item.name)) {
        parts.push('\n');
        stack.push('\n');
      }
      for (let i = item.children.length - 1; i >= 0; i--) stack.push(item.children[i]!);
    }
  }
  return finishLines(parts.join(''));
}

const attrOf = (node: ElNode, key: string): string | null => {
  for (const [name, value] of node.attrs) if (name === key) return value;
  return null;
};

/** The href values in order. */
export function linksOf(tree: SNode[]): string[] {
  const links: string[] = [];
  const go = (nodes: readonly SNode[]): void => {
    for (const node of nodes) {
      if (node.t !== 'el') continue;
      if (node.name === 'a') {
        const href = attrOf(node, 'href');
        if (href !== null) links.push(href);
      }
      go(node.children);
    }
  };
  go(tree);
  return links;
}

/** The address a link stands for in plain text: the http or https address, the address of a mailto: link (decoded,
 * without its ?query), the number of a tel: link. */
function linkAddress(href: string): string {
  if (/^mailto:/i.test(href)) {
    const value = href.slice(7).split('?')[0]!;
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  if (/^tel:/i.test(href)) return href.slice(4);
  return href;
}

/** A label or address compared as the reader sees it: lower case, without a leading `scheme:` or `scheme://`, a
 * leading `www.` and a final `/`; a phone number also without spaces and ( ) . - /. */
function sameAddress(label: string, address: string, tel: boolean): boolean {
  const plain = (text: string): string => {
    const value = text.trim().toLowerCase().replace(/^[a-z][a-z0-9+.-]*:(\/\/)?/, '').replace(/^www\./, '').replace(/\/$/, '');
    return tel ? value.replace(/[\s().\-/]/g, '') : value;
  };
  return plain(label) === plain(address);
}

/** Whether a label is the number of a tel: or wa.me link: the same digits (a leading "+" or "00" and any spaces,
 * brackets, dots, dashes and slashes aside). */
function sameNumber(label: string, href: string): boolean {
  const digits = (text: string): string => text.replace(/^[a-z][a-z0-9+.-]*:(\/\/)?(wa\.me\/)?/i, '').replace(/[\s().\-/+]/g, '').replace(/^00/, '');
  const value = digits(label);
  return /^\d+$/.test(value) && value === digits(href);
}

const HTTP_HREF = /^https?:/i;
const SEPARATORS = '|\u00b7\u2022\\-\u2013\u2014/,';
const SEPARATOR_LINE = new RegExp(`^[\\s\u00a0${SEPARATORS}]*$`);
const LEADING_SEPARATOR = new RegExp(`^[\\s\u00a0]*[${SEPARATORS}]+(?:[\\s\u00a0]+|$)`);
const TRAILING_SEPARATOR = new RegExp(`(?:^|[\\s\u00a0]+)[${SEPARATORS}]+[\\s\u00a0]*$`);

/** linkedTextOf's options. */
export interface LinkedTextOptions {
  /**
   * True for a picture that stands for a word, such as one of our contact icons (alt "Phone", "Email" ...): its alt
   * text is written before the text that follows it in its table row, "Phone: +1 555 0100", the way BUILD's plain text
   * writes the word. Without it, or when it is false, a picture outside a written link gives no text.
   */
  wordPicture?: (src: string) => boolean;
}

/**
 * The plain text of SHRINK's "Copy as plain text" (spec-round2.md 1.12): textOf, with each link's address written the
 * way BUILD writes it. A link's label is its text, or the alt texts of its pictures when it has none; a label that is
 * its address stays in place, written once (an http or https link as its address, an email address or a phone number
 * as written); an empty
 * label is replaced by the address; any other link becomes a line "label: address". Lines made only of separators
 * (| · • - – — / , and spaces) are then dropped, and such separators at the start or end of a line are trimmed.
 *
 * A picture link (no text of its own) whose address is also the address of a link with text, anywhere in the
 * signature, is not written: the text link already gives it. So BUILD's contact rows (an icon, a flag and the text,
 * each in its own link to the same address) give the address once, a flag never gives its country as a label, and
 * the website's logo or photo link is not written again. A word picture (options.wordPicture) gives its alt text as
 * "word: " before the next text in its table row that is written in place; a link that becomes its own
 * "label: address" line drops the word.
 */
export function linkedTextOf(tree: SNode[], options: LinkedTextOptions = {}): string {
  const isWord = options.wordPicture ?? ((): boolean => false);
  const parts: string[] = [];
  const blank = (value: string): boolean => value.replace(/\u00a0/g, ' ').trim() === '';
  const labelOf = (node: ElNode): { text: string; alts: string[]; word: string | null } => {
    const words: string[] = [];
    const alts: string[] = [];
    let word: string | null = null;
    const go = (nodes: readonly SNode[]): void => {
      for (const child of nodes) {
        if (child.t === 'text') words.push(collapse(child.data));
        else {
          if (child.name === 'img') {
            const alt = collapse(attrOf(child, 'alt') ?? '').trim();
            if (alt !== '') {
              alts.push(alt);
              if (word === null && isWord(attrOf(child, 'src') ?? '')) word = alt;
            }
          } else if (TEXT_BLOCK.has(child.name)) words.push(' ');
          go(child.children);
        }
      }
    };
    go(node.children);
    return { text: words.join('').replace(/ +/g, ' ').trim(), alts, word };
  };
  /** How a link is written: its text (or alt texts), and whether that is its address (written in place). */
  const WA_NUMBER = /^https:\/\/wa\.me\/\d+\/?$/i;
  const classify = (node: ElNode, href: string): { found: ReturnType<typeof labelOf>; text: string; address: string; inPlace: string | null } => {
    // A WhatsApp link (https://wa.me/<digits>) written as its own number counts as a phone number, as tel: does.
    const tel = /^tel:/i.test(href) || WA_NUMBER.test(href);
    const address = linkAddress(href);
    const found = labelOf(node);
    const text = blank(found.text) ? found.alts.join(' ') : found.text;
    let inPlace: string | null = null;
    if (blank(text)) inPlace = address;
    // An http or https label that is its address becomes the full address; a mailto, tel or wa.me one stays as written.
    else if (sameAddress(text, address, tel) || (tel && sameNumber(text, href))) inPlace = HTTP_HREF.test(href) && !WA_NUMBER.test(href) ? address : text;
    return { found, text, address, inPlace };
  };
  // The addresses of the links that have text of their own, and of those written in place.
  const texted = new Set<string>();
  const inPlace = new Set<string>();
  const collect = (nodes: readonly SNode[]): void => {
    for (const node of nodes) {
      if (node.t !== 'el') continue;
      const href = node.name === 'a' ? attrOf(node, 'href') : null;
      if (href !== null) {
        const link = classify(node, href);
        if (!blank(link.found.text)) texted.add(href);
        if (link.inPlace !== null) inPlace.add(href);
      }
      collect(node.children);
    }
  };
  collect(tree);
  let word: string | null = null;
  // A table cell with no block inside is one line; cells like that next to each other in a row share it, as they do
  // on screen ("T:", a flag and "+1 555 0100" in a contact row). A cell with blocks inside starts and ends its lines.
  const hasBlock = (nodes: readonly SNode[]): boolean => nodes.some((child) => child.t === 'el' && (TEXT_BLOCK.has(child.name) || hasBlock(child.children)));
  let rowLine = false;
  const go = (nodes: readonly SNode[]): void => {
    for (const node of nodes) {
      if (node.t === 'text') {
        const data = collapse(node.data);
        if (word !== null && !blank(data)) {
          parts.push(`${word}: `);
          word = null;
        }
        parts.push(data);
        continue;
      }
      const cell = (node.name === 'td' || node.name === 'th') && !hasBlock(node.children);
      const block = !cell && TEXT_BLOCK.has(node.name);
      if (cell) parts.push(rowLine ? ' ' : '\n');
      if (block) {
        parts.push('\n');
        rowLine = false;
      }
      const href = node.name === 'a' ? attrOf(node, 'href') : null;
      if (href !== null) {
        const link = classify(node, href);
        if (blank(link.found.text) && texted.has(href)) {
          // A picture link next to (or elsewhere than) the text link with its address: only its word, if any.
          if (link.found.word !== null) word = link.found.word;
        } else if (link.inPlace !== null) {
          parts.push((word !== null ? `${word}: ` : '') + link.inPlace);
          word = null;
        } else {
          word = null;
          // A "label: address" line is left out when another link gives the same address in place (BUILD's Website entry).
          if (!inPlace.has(href)) parts.push(`\n${link.text}: ${link.address}\n`);
        }
      } else if (node.name === 'img') {
        const alt = collapse(attrOf(node, 'alt') ?? '').trim();
        if (alt !== '' && isWord(attrOf(node, 'src') ?? '')) word = alt;
      } else go(node.children);
      // The end of a table row, or of a block that is not a cell, drops a word nothing followed.
      if (block && node.name !== 'td' && node.name !== 'th') word = null;
      if (cell) rowLine = true;
      if (block) {
        parts.push('\n');
        rowLine = false;
      }
    }
  };
  go(tree);
  return finishLines(parts.join(''))
    .split('\n')
    .filter((line) => !SEPARATOR_LINE.test(line))
    .map((line) => {
      let out = line;
      for (let before = ''; before !== out; ) {
        before = out;
        out = out.replace(LEADING_SEPARATOR, '').replace(TRAILING_SEPARATOR, '');
      }
      return out.replace(/^ +| +$/g, '');
    })
    .filter((line) => line !== '')
    .join('\n');
}

/** For each img: its source kind and its width and height attributes. */
export function imageRefs(tree: SNode[]): Array<{ kind: string; width: string | null; height: string | null }> {
  const refs: Array<{ kind: string; width: string | null; height: string | null }> = [];
  const go = (nodes: readonly SNode[]): void => {
    for (const node of nodes) {
      if (node.t !== 'el') continue;
      if (node.name === 'img') refs.push({ kind: srcKind(attrOf(node, 'src') ?? ''), width: attrOf(node, 'width'), height: attrOf(node, 'height') });
      go(node.children);
    }
  };
  go(tree);
  return refs;
}

/** Layer 1 of the look check (5.5): text, links and picture references compared. An empty list means no difference found. */
export function sameContent(a: Sanitized, b: Sanitized): Array<{ kind: 'text' | 'links' | 'images'; detail: string }> {
  const diffs: Array<{ kind: 'text' | 'links' | 'images'; detail: string }> = [];
  const compare = (kind: 'text' | 'links' | 'images', x: string, y: string): void => {
    if (x === y) return;
    let at = 0;
    while (x[at] === y[at]) at += 1;
    diffs.push({ kind, detail: `${x.slice(at, at + 40)} / ${y.slice(at, at + 40)}` });
  };
  compare('text', textOf(a.tree), textOf(b.tree));
  compare('links', JSON.stringify(linksOf(a.tree)), JSON.stringify(linksOf(b.tree)));
  compare('images', JSON.stringify(imageRefs(a.tree)), JSON.stringify(imageRefs(b.tree)));
  return diffs;
}

/* ------------------------------------------------------------------------------------------------ inspect */

const HIDDEN = /^(display:none|visibility:hidden|opacity:0(\.0+)?%?)$/;

/** An integer px value of the last declaration of `property`, else null. */
function styleInt(style: ReadonlyArray<[string, string]>, property: string): number | null {
  let value: number | null = null;
  for (const [p, v] of style) {
    if (p !== property) continue;
    const found = /^(\d{1,5})(\.0+)?px$/i.exec(v.trim());
    value = found ? Number(found[1]) : null;
  }
  return value;
}

function imageOf(el: number, attrs: Record<string, string>, style: Array<[string, string]>, linked: boolean): SigImage {
  const src = attrs.src ?? '';
  const kind = srcKind(src);
  let url: URL | null = null;
  if (kind === 'remote') {
    try {
      url = new URL(src);
    } catch {
      url = null;
    }
  }
  // The path whose last segment names the file: the URL's path, a relative path, or a cid: before its "@".
  const path = url ? url.pathname : kind === 'cid' ? src.slice(4).split('@')[0]! : kind === 'relative' ? src : '';
  const extension = /\.([A-Za-z0-9]{1,5})$/.exec(path.split('/').pop()!)?.[1]!.toLowerCase() ?? null;
  const sub = kind === 'data' ? (/^data:image\/([a-z]+)/i.exec(src)?.[1] ?? '').toLowerCase() : '';
  return {
    el,
    kind,
    src,
    host: url ? url.hostname : null,
    extension,
    mime: kind === 'data' ? `image/${sub === 'jpg' ? 'jpeg' : sub}` : null,
    dataChars: kind === 'data' ? src.length : 0,
    widthAttr: intAttr(attrs.width),
    heightAttr: intAttr(attrs.height),
    styleWidth: styleInt(style, 'width'),
    styleHeight: styleInt(style, 'height'),
    alt: attrs.alt ?? null,
    linked,
    hiddenByStyle: style.some(([p, v]) => HIDDEN.test(`${p}:${v.replace(/\s*!important$/i, '').trim().toLowerCase()}`)),
    bytes: null,
    pixelWidth: null,
    pixelHeight: null,
    frames: null,
  };
}

/** The plain model the findings read (7.3). The picture fields that need the bytes stay null: analyse() fills them. */
export function inspect(s: Sanitized, limits: SigLimits): SigModel {
  void limits;
  const elements: SigModel['elements'] = [];
  const images: SigImage[] = [];
  const walk = (nodes: readonly SNode[], parent: number, linked: boolean): void => {
    for (const node of nodes) {
      if (node.t !== 'el') continue;
      const i = elements.length;
      const attrs = Object.create(null) as Record<string, string>;
      for (const [key, value] of node.attrs) if (!(key in attrs)) attrs[key] = value;
      const style = attrs.style !== undefined ? declsOf(attrs.style) : [];
      elements.push({ i, parent, tag: node.name, attrs, style, hasText: node.children.some((child) => child.t === 'text' && /[^ \t\r\n\f]/.test(child.data)) });
      if (node.name === 'img') images.push(imageOf(i, attrs, style, linked));
      walk(node.children, i, linked || (node.name === 'a' && attrs.href !== undefined));
    }
  };
  walk(s.tree, -1, false);
  const html = serialize(s);
  const saved = (option: ReduceOption): number => {
    const reduced = reduce(s, option);
    return reduced.applicable && reduced.changed > 0 ? Math.max(0, html.length - serialize(reduced.result).length) : 0;
  };
  return {
    elements,
    images,
    links: linksOf(s.tree),
    text: textOf(s.tree),
    chars: html.length,
    dataUris: images.filter((image) => image.kind === 'data').map((image) => image.src),
    hasStyleBlock: s.css !== '',
    styleRules: rulesOf(s.css).length,
    savings: {
      copyResidueChars: saved('copy-residue'),
      editorCssChars: saved('editor-css'),
      whitespaceChars: saved('whitespace'),
      emptyWrappers: elements.filter((element) => (element.tag === 'span' || element.tag === 'font') && Object.keys(element.attrs).length === 0).length,
      rgbColours: reduce(s, 'colours').changed,
    },
    report: s.report,
  };
}

/* ------------------------------------------------------------------------------------------------ weigh (5.3 block 1) */

/**
 * Where the bytes of the input are (5.3 block 1): one Tokenizer pass whose callbacks give exact source offsets.
 * Every byte is counted once; `markup` is the rest, so the ten rows always sum to the UTF-8 bytes of the input.
 * `office` is the meter's hiddenBytes.
 */
export function weigh(html: string, limits: SigLimits): Array<{ id: WeightId; bytes: number }> {
  void limits;
  const input = String(html);
  const rows = new Map<WeightId, number>();
  const add = (id: WeightId, from: number, to: number): void => {
    if (to > from) rows.set(id, (rows.get(id) ?? 0) + utf8Length(input, from, to));
  };
  const open = openElements();
  /** Bytes before `pos` are accounted for (or are markup). */
  let pos = 0;
  /** An element dropped with its content: everything from its tag to its end goes to one row. */
  let container: { id: WeightId; start: number; index: number } | null = null;
  let tagStart = 0;
  let voidContainer: WeightId | null = null;
  let attrStart = 0;
  let attrNameEnd = 0;
  let attrName = '';
  let attrValue = '';

  const containerRow = (name: string): WeightId | null => {
    if (name === 'style') return 'style-blocks';
    if (name === 'xml' || isOfficeName(name)) return 'office';
    if (DROP.has(name)) return 'removed-elements';
    return null;
  };
  const endContainerIfPopped = (length: number, end: number): void => {
    if (container !== null && length <= container.index) {
      add(container.id, container.start, end);
      pos = Math.max(pos, end);
      container = null;
    }
  };
  const text = (from: number, to: number): void => {
    let spaces = 0;
    for (const run of input.slice(from, to).match(/[ \t\r\n\f]{2,}/g) ?? []) spaces += run.length - 1;
    rows.set('whitespace', (rows.get('whitespace') ?? 0) + spaces);
    rows.set('text', (rows.get('text') ?? 0) + utf8Length(input, from, to) - spaces);
  };
  const token = (id: WeightId, end: number): void => {
    const to = Math.min(end, input.length);
    if (container === null) add(id, pos, to);
    pos = Math.max(pos, to);
  };

  const tokenizer = new Tokenizer({ xmlMode: false, decodeEntities: true }, {
    ontext(_start, end) {
      if (container === null) text(pos, end);
      pos = Math.max(pos, end);
    },
    ontextentity(_cp, end) {
      if (container === null) add('text', pos, end);
      pos = Math.max(pos, end);
    },
    oncomment(start, end, offset) {
      token(isOfficeComment(input.slice(start, Math.max(start, end - offset))) ? 'office' : 'comments', end + 1);
    },
    oncdata(_start, end) {
      token('comments', end + 1);
    },
    ondeclaration(_start, end) {
      token('comments', end + 1);
    },
    onprocessinginstruction(_start, end) {
      token('comments', end + 1);
    },
    onopentagname(start, end) {
      tagStart = Math.max(pos, start - 1);
      const name = open.name(input.slice(start, end));
      const result = open.open(name);
      endContainerIfPopped(result.lowest, tagStart);
      voidContainer = null;
      if (container !== null || result.ignored) {
        if (container === null && result.ignored) voidContainer = 'removed-elements';
        return;
      }
      const id = containerRow(name);
      if (id === null) return;
      if (result.pushed) container = { id, start: tagStart, index: open.names.length - 1 };
      else voidContainer = id;
    },
    onattribname(start, end) {
      attrStart = start;
      attrNameEnd = end;
      attrName = input.slice(start, end).toLowerCase();
      attrValue = '';
    },
    onattribdata(start, end) {
      attrValue += input.slice(start, end);
    },
    onattribentity(cp) {
      attrValue += String.fromCodePoint(cp);
    },
    onattribend(quote, end) {
      if (container !== null || voidContainer !== null) return;
      if (attrName === 'style') add('inline-styles', attrStart, end);
      else if (attrName === 'src' && /^\s*data:/i.test(attrValue)) {
        let from = input.indexOf('=', attrNameEnd) + 1;
        while (from < end && /\s/.test(input[from]!)) from += 1;
        const quoted = quote === 2 || quote === 3;
        add('data-images', quoted ? from + 1 : from, quoted ? end - 1 : end);
      } else if (attrName === 'class' || !ATTR_NAMES.has(attrName)) add('attributes', attrStart, end);
    },
    onopentagend(end) {
      if (voidContainer !== null && container === null) add(voidContainer, tagStart, end + 1);
      voidContainer = null;
      open.current = '';
      pos = Math.max(pos, end + 1);
    },
    onselfclosingtag(end) {
      if (voidContainer !== null && container === null) add(voidContainer, tagStart, end + 1);
      voidContainer = null;
      const length = open.selfClosing();
      endContainerIfPopped(length, end + 1);
      pos = Math.max(pos, end + 1);
    },
    onclosetag(start, end) {
      const gt = input.indexOf('>', end);
      const tokenEnd = gt < 0 ? input.length : gt + 1;
      const length = open.close(open.name(input.slice(start, end)));
      endContainerIfPopped(length, tokenEnd);
      pos = Math.max(pos, tokenEnd);
    },
    isInForeignContext: () => open.inForeign(),
    onend: NO_OP,
  });
  tokenizer.write(input);
  tokenizer.end();
  if (container !== null) {
    const still: { id: WeightId; start: number } = container;
    add(still.id, still.start, input.length);
  }
  const total = utf8Length(input);
  const ids: WeightId[] = ['office', 'comments', 'style-blocks', 'inline-styles', 'data-images', 'attributes', 'removed-elements', 'whitespace', 'text'];
  let counted = 0;
  const out = ids.map((id) => {
    const bytes = rows.get(id) ?? 0;
    counted += bytes;
    return { id, bytes };
  });
  out.push({ id: 'markup', bytes: total - counted });
  return out;
}

/* ------------------------------------------------------------------------------------------------ the six tree steps (5.5) */

function cloneNodes(nodes: readonly SNode[]): SNode[] {
  return nodes.map((node): SNode => (node.t === 'text' ? { t: 'text', data: node.data } : { t: 'el', name: node.name, attrs: node.attrs.map(([k, v]): [string, string] => [k, v]), children: cloneNodes(node.children) }));
}

function eachElement(nodes: readonly SNode[], visit: (node: ElNode) => void): void {
  for (const node of nodes) {
    if (node.t !== 'el') continue;
    visit(node);
    eachElement(node.children, visit);
  }
}

/** Rewrites every inline style and every rule's declarations; returns how many declarations changed or went. */
function mapDeclarations(tree: SNode[], css: string, map: (decls: Array<[string, string]>) => { decls: Array<[string, string]>; changed: number }): { css: string; changed: number } {
  let changed = 0;
  eachElement(tree, (node) => {
    const at = node.attrs.findIndex(([key]) => key === 'style');
    if (at < 0) return;
    const result = map(declsOf(node.attrs[at]![1]));
    if (result.changed === 0) return;
    changed += result.changed;
    if (result.decls.length === 0) node.attrs.splice(at, 1);
    else node.attrs[at] = ['style', declText(result.decls)];
  });
  const rules = rulesOf(css);
  let rulesChanged = 0;
  for (const rule of rules) {
    const result = map(rule.decls);
    rulesChanged += result.changed;
    rule.decls = result.decls;
  }
  changed += rulesChanged;
  return { css: rulesChanged > 0 ? rulesText(rules) : css, changed };
}

const COPY_RESIDUE = words('font-variant-ligatures:normal font-variant-caps:normal orphans:2 widows:2 -webkit-text-stroke-width:0px text-decoration-thickness:initial text-decoration-style:initial text-decoration-color:initial');

/** The editor-only Office declarations of size-and-storage.md 6.4 (tab-stops is kept: Word's engine uses it). */
const EDITOR_ONLY = /^(mso-no-proof|mso-style-[a-z-]+|mso-theme(color|shade|tint)|mso-yfti-[a-z-]+|mso-pagination|mso-ligatures|mso-font-(charset|pitch|signature|alt|kerning)|mso-generic-font-family|mso-outline-level|mso-layout-grid-align|mso-header-margin|mso-footer-margin|mso-paper-source|mso-default-props|mso-bookmark|panose-1)$/;
/** Removed always (spec-round2.md 1.14): Word's spelling and grammar marks, and `page`, which names an @page rule the
 * clean-up has always removed. */
const EDITOR_MARKS = /^(mso-spl-e|mso-gram-e|page)$/;
/** Removed only when the text is Latin script only: the languages, theme fonts and fonts Word keeps for East Asian
 * and right-to-left scripts. */
const LANGUAGE_ONLY = /^(mso-(fareast|ansi|bidi)-language|mso-(ascii|hansi|bidi|fareast)-theme-font|mso-(fareast|bidi)-font-family|mso-bidi-font-(size|weight|style))$/;
/** Word's own name for the font of Latin letters: removed when the same declarations' font-family starts with it. */
const FONT_ALIAS = /^mso-(ascii|hansi)-font-family$/;

const unquoted = (value: string): string => value.trim().replace(/^(["'])(.*)\1$/, '$2').trim().toLowerCase();

/** The first family of the last font-family declaration, without quotes, in lower case ('' without one). */
function firstFamily(decls: ReadonlyArray<readonly [string, string]>): string {
  let family = '';
  for (const [p, v] of decls) if (p === 'font-family') family = unquoted(v.split(',')[0] ?? '');
  return family;
}

/** A selector the dead-rule test can read: an optional tag, one or more classes, an optional pseudo-class. */
const CLASS_SELECTOR = /^([a-z][a-z0-9]*)?((?:\.[\w-]+)+)(?::[\w-]+)?$/i;

/**
 * Removes from the style block the selectors that match no element of the tree (spec-round2.md 1.14 item 4): a
 * selector `tag.class` (tag optional, one or more classes, an optional pseudo-class) is dead when no element has that
 * tag and all those classes. A rule left with no selector goes. A selector list with quotes or brackets, and every
 * selector of another form, is kept. Returns the new style block and how many selectors went.
 */
function withoutDeadSelectors(tree: readonly SNode[], css: string): { css: string; removed: number } {
  const elements: Array<{ tag: string; classes: Set<string> }> = [];
  eachElement(tree, (node) => {
    const names = (attrOf(node, 'class') ?? '').toLowerCase().split(/\s+/).filter((part) => part !== '');
    elements.push({ tag: node.name, classes: new Set(names) });
  });
  const alive = (selector: string): boolean => {
    const found = CLASS_SELECTOR.exec(selector);
    if (!found) return true;
    const tag = found[1]?.toLowerCase();
    const classes = found[2]!.slice(1).toLowerCase().split('.');
    return elements.some((element) => (tag === undefined || element.tag === tag) && classes.every((name) => element.classes.has(name)));
  };
  let removed = 0;
  const rules = rulesOf(css).filter((rule) => {
    if (/["'[\]]/.test(rule.selector)) return true;
    const parts = rule.selector.split(',').map((part) => part.trim());
    const kept = parts.filter(alive);
    removed += parts.length - kept.length;
    if (kept.length === parts.length) return true;
    rule.selector = kept.join(', ');
    return kept.length > 0;
  });
  return removed > 0 ? { css: rulesText(rules), removed } : { css, removed: 0 };
}
const LATIN_LANG = /^(en|fr|de|es|it|pt|nl|sv|da|nb|nn|no|fi|pl|cs|sk|sl|hr|hu|ro|ca|et|lv|lt|ga|cy|is|mt|tr|id|ms|sq|eu|gl|af|sw)(-|$)/i;

/** Left as written by the unit tidy: Outlook (Word's engine) reads them, and the tool's own layouts hold them on purpose. */
const TIDY_KEPT = /^mso-(table-lspace|table-rspace|line-height-rule)$/;
/** Word's units only: 11.0pt to 11pt, 0cm to 0, .0001pt to 0 (px is left alone: copy-residue matches 0px exactly). */
function tidyValue(value: string): string {
  return value
    .replace(/(^|[\s,(])(-?\d+)\.0+(pt|cm|mm|in)(?![\w.%])/g, '$1$2$3')
    .replace(/(^|[\s,(])-?0+(\.0+)?(cm|mm|pt|in)(?![\w.%])/g, '$10')
    .replace(/(^|[\s,(])0?\.0001pt(?![\w.%])/g, '$10');
}

/** Every character of every text node is in U+0000 to U+024F or U+2000 to U+206F. */
function latinOnly(tree: readonly SNode[]): boolean {
  let latin = true;
  const go = (nodes: readonly SNode[]): void => {
    for (const node of nodes) {
      if (!latin) return;
      if (node.t === 'text') {
        if (/[^\u0000-\u024f\u2000-\u206f]/.test(node.data)) latin = false;
      } else go(node.children);
    }
  };
  go(tree);
  return latin;
}

const RGB = /\b(rgba?)\(\s*(\d{1,3})\s*(,|\s)\s*(\d{1,3})\s*\3\s*(\d{1,3})\s*(?:,\s*(1|1\.0+|100%)\s*)?\)/gi;

function hexColours(value: string): { value: string; count: number } {
  let count = 0;
  const out = value.replace(RGB, (match: string, fn: string, r: string, sep: string, g: string, b: string, alpha: string | undefined) => {
    const parts = [Number(r), Number(g), Number(b)];
    if (parts.some((part) => part > 255)) return match;
    if (fn.toLowerCase() === 'rgba' && alpha === undefined) return match;
    if (alpha !== undefined && sep !== ',') return match;
    count += 1;
    return `#${parts.map((part) => part.toString(16).padStart(2, '0')).join('')}`;
  });
  return { value: out, count };
}

/** A kept rule sets white-space to something other than normal or nowrap (Apple Mail and Gmail pastes carry pre-wrap). */
const keepsSpaces = (value: string): boolean => !/^(normal|nowrap)$/i.test(value.replace(/\s*!important$/i, '').trim());

function holdsSpaces(node: ElNode): boolean {
  const style = attrOf(node, 'style');
  if (style === null) return false;
  return declsOf(style).some(([p, v]) => (p === 'white-space' && keepsSpaces(v)) || p === 'mso-spacerun');
}

const isWsBlock = (node: SNode | undefined): boolean => node !== undefined && node.t === 'el' && WS_BLOCK.has(node.name);

function whitespaceStep(tree: SNode[]): number {
  let changed = 0;
  const process = (nodes: SNode[], parentIsBlock: boolean, skip: boolean): void => {
    if (!skip) {
      for (const node of nodes) {
        if (node.t !== 'text') continue;
        const collapsed = collapse(node.data);
        if (collapsed !== node.data) {
          node.data = collapsed;
          changed += 1;
        }
      }
      const kept: SNode[] = [];
      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i]!;
        if (node.t === 'text' && node.data === ' ') {
          const edge = parentIsBlock && (i === 0 || i === nodes.length - 1);
          if (edge || isWsBlock(nodes[i - 1]) || isWsBlock(nodes[i + 1])) {
            changed += 1;
            continue;
          }
        }
        kept.push(node);
      }
      if (kept.length !== nodes.length) {
        nodes.length = 0;
        for (const node of kept) nodes.push(node);
      }
    }
    for (const node of nodes) {
      if (node.t !== 'el' || node.name === 'pre') continue;
      process(node.children, WS_BLOCK.has(node.name), skip || holdsSpaces(node));
    }
  };
  process(tree, true, false);
  return changed;
}

function sameAttrs(a: ReadonlyArray<[string, string]>, b: ReadonlyArray<[string, string]>): boolean {
  if (a.length !== b.length) return false;
  const key = (list: ReadonlyArray<[string, string]>): string => JSON.stringify([...list].sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0)));
  return key(a) === key(b);
}

/** Properties that style only the letters: two neighbour spans that set nothing else draw as one span. */
const TEXT_ONLY = words('color font font-family font-size font-style font-variant font-weight line-height text-decoration text-decoration-color text-decoration-line text-decoration-style');
const MSO_BOX = /padding|margin|border|width|height|highlight|shading|pattern|position|element|tab/;

/**
 * Two neighbour spans with the same attributes are joined only when the span can have no box of its own (padding,
 * margin, border, inline-block width, background, letter spacing...): a class could bring one from the style block,
 * so only style, lang and dir are allowed, with text-only properties.
 */
function mergeableSpan(attrs: ReadonlyArray<[string, string]>): boolean {
  return attrs.every(([name, value]) => {
    if (name === 'lang' || name === 'dir') return true;
    if (name !== 'style') return false;
    return declsOf(value).every(([property]) => TEXT_ONLY.has(property) || (property.startsWith('mso-') && !MSO_BOX.test(property)));
  });
}

function spansStep(tree: SNode[]): { tree: SNode[]; changed: number } {
  let changed = 0;
  let again = true;
  const pass = (nodes: SNode[]): SNode[] => {
    const out: SNode[] = [];
    for (const node of nodes) {
      if (node.t === 'el') {
        node.children = pass(node.children);
        if ((node.name === 'span' || node.name === 'font') && node.attrs.length === 0) {
          for (const child of node.children) appendNode(out, child);
          changed += 1;
          again = true;
          continue;
        }
        const prev = out[out.length - 1];
        if (node.name === 'span' && prev !== undefined && prev.t === 'el' && prev.name === 'span' && sameAttrs(prev.attrs, node.attrs) && mergeableSpan(node.attrs)) {
          for (const child of node.children) appendNode(prev.children, child);
          changed += 1;
          again = true;
          continue;
        }
      }
      appendNode(out, node);
    }
    return out;
  };
  let current = tree;
  while (again) {
    again = false;
    current = pass(current);
  }
  return { tree: current, changed };
}

/** Appends a node, joining it to a text node just before it. */
function appendNode(list: SNode[], node: SNode): void {
  const prev = list[list.length - 1];
  if (node.t === 'text' && prev !== undefined && prev.t === 'text') prev.data += node.data;
  else list.push(node);
}

/**
 * One of the six tree steps of 5.5 on a copy (s is never changed). `changed`: how many things it changed (0 =
 * nothing to do); `applicable` false: the step cannot run on this signature (whitespace with a kept rule that keeps
 * spaces, classes with an attribute selector on class).
 */
export function reduce(s: Sanitized, option: ReduceOption): { result: Sanitized; changed: number; applicable: boolean } {
  let tree = cloneNodes(s.tree);
  let css = s.css;
  let changed = 0;
  let applicable = true;
  if (option === 'copy-residue') {
    const result = mapDeclarations(tree, css, (decls) => {
      const kept = decls.filter(([p, v]) => !COPY_RESIDUE.has(`${p}:${v.toLowerCase()}`));
      return { decls: kept, changed: decls.length - kept.length };
    });
    css = result.css;
    changed = result.changed;
  } else if (option === 'editor-css') {
    const latin = latinOnly(tree);
    const result = mapDeclarations(tree, css, (decls) => {
      let count = 0;
      const kept: Array<[string, string]> = [];
      const family = firstFamily(decls);
      for (const [p, v] of decls) {
        if (EDITOR_ONLY.test(p) || EDITOR_MARKS.test(p) || (latin && LANGUAGE_ONLY.test(p)) || (FONT_ALIAS.test(p) && family !== '' && unquoted(v) === family)) {
          count += 1;
          continue;
        }
        const tidy = TIDY_KEPT.test(p) ? v : tidyValue(v);
        if (tidy !== v) count += 1;
        kept.push([p, tidy]);
      }
      return { decls: kept, changed: count };
    });
    const dead = withoutDeadSelectors(tree, result.css);
    css = dead.css;
    changed = result.changed + dead.removed;
    if (latin) {
      eachElement(tree, (node) => {
        const at = node.attrs.findIndex(([key, value]) => key === 'lang' && LATIN_LANG.test(value));
        if (at >= 0) {
          node.attrs.splice(at, 1);
          changed += 1;
        }
      });
    }
  } else if (option === 'colours') {
    const result = mapDeclarations(tree, css, (decls) => {
      let count = 0;
      const out = decls.map(([p, v]): [string, string] => {
        const hex = hexColours(v);
        count += hex.count;
        return [p, hex.value];
      });
      return { decls: out, changed: count };
    });
    css = result.css;
    changed = result.changed;
  } else if (option === 'whitespace') {
    if (rulesOf(css).some((rule) => rule.decls.some(([p, v]) => p === 'white-space' && keepsSpaces(v)))) applicable = false;
    else changed = whitespaceStep(tree);
  } else if (option === 'spans') {
    const result = spansStep(tree);
    tree = result.tree;
    changed = result.changed;
  } else if (option === 'classes') {
    const rules = rulesOf(css);
    if (rules.some((rule) => /\[\s*class/i.test(rule.selector))) applicable = false;
    else {
      const used = new Set<string>();
      const name = /\.([\w-]+)/g;
      for (const rule of rules) {
        name.lastIndex = 0;
        let found: RegExpExecArray | null;
        while ((found = name.exec(rule.selector)) !== null) used.add(found[1]!.toLowerCase());
      }
      eachElement(tree, (node) => {
        const at = node.attrs.findIndex(([key]) => key === 'class');
        if (at < 0) return;
        const names = node.attrs[at]![1].split(/\s+/).filter((part) => part !== '');
        if (!names.some((part) => used.has(part.toLowerCase()))) {
          node.attrs.splice(at, 1);
          changed += 1;
        }
      });
    }
  } else {
    throw new Error(`unknown step: ${String(option)}`);
  }
  return { result: { tree, css, report: s.report }, changed, applicable };
}

/**
 * Writes a new source into the picture at `imageIndex` (its position in SigModel.images) on a copy. The source must
 * be one the clean-up keeps (in practice the data: URI of the smaller picture); anything else throws.
 */
export function replaceImage(s: Sanitized, imageIndex: number, change: { src: string }): Sanitized {
  const found = classifySrc(String(change.src));
  if (found.kind === 'removed') throw codedError('bad-src');
  const tree = cloneNodes(s.tree);
  let index = 0;
  let done = false;
  eachElement(tree, (node) => {
    if (node.name !== 'img' || done) return;
    if (index === imageIndex) {
      const at = node.attrs.findIndex(([key]) => key === 'src');
      if (at >= 0) node.attrs[at] = ['src', found.value];
      else node.attrs.unshift(['src', found.value]);
      done = true;
    }
    index += 1;
  });
  if (!done) throw new RangeError(`no picture ${imageIndex}`);
  return { tree, css: s.css, report: s.report };
}
