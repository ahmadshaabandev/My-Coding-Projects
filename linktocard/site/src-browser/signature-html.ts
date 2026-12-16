/**
 * The HTML engine of the email signature tool (/tools/email-signature-generator), bundled by
 * scripts/build-browser-bundles.mts into site/public/assets/js/vendor/signature-html.js and loaded by the
 * page with import() on the first use of "Shrink a signature you have". It reads the HTML of an existing
 * signature without ever putting it into a live DOM, cleans it against an allow-list, measures it and
 * writes it back with its own serialiser. No DOM, no network: the same code runs in the Node tests.
 *
 * STUB written by the scaffold (step 0 of the build): it carries every name and type of the engine's
 * interface, so that the bundle builds, the type check passes and the other modules can be written against
 * these names before lane 2a has written the engine. Every function throws. Lane 2a overwrites this file.
 */
import type { SIGNATURE } from '../../src/config';

const NOT_BUILT = 'signature: not built yet';

export type SigLimits = typeof SIGNATURE;

export type SNode = { t: 'text'; data: string } | { t: 'el'; name: string; attrs: Array<[string, string]>; children: SNode[] };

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
  /** `mime` and `dataChars`: from the URI, data: pictures only. */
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
}

export interface SigModel {
  elements: Array<{ i: number; parent: number; tag: string; attrs: Record<string, string>; style: Array<[string, string]>; hasText: boolean }>;
  images: SigImage[];
  links: string[];
  text: string;
  chars: number;
  dataUris: string[];
  hasStyleBlock: boolean;
  styleRules: number;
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

/** The charset rule of the spec; null when the file is not text. */
export function decodeHtmlBytes(bytes: Uint8Array): string | null {
  void bytes;
  throw new Error(NOT_BUILT);
}

export function looksLikeHtmlSource(plain: string): boolean {
  void plain;
  throw new Error(NOT_BUILT);
}

export function shape(html: string): { maxDepth: number; elements: number } {
  void html;
  throw new Error(NOT_BUILT);
}

/** Throws an Error whose `code` is 'too-complex' above limits.maxDepth or limits.maxElements. */
export function sanitize(html: string, limits: SigLimits, options?: { pictureMarker?: string }): Sanitized {
  void html;
  void limits;
  void options;
  throw new Error(NOT_BUILT);
}

export function serialize(s: Sanitized, options?: { preview?: boolean; placeholderImages?: number[] }): string {
  void s;
  void options;
  throw new Error(NOT_BUILT);
}

export function inspect(s: Sanitized, limits: SigLimits): SigModel {
  void s;
  void limits;
  throw new Error(NOT_BUILT);
}

/** All ten rows; they sum to the UTF-8 bytes of `html`. */
export function weigh(html: string, limits: SigLimits): Array<{ id: WeightId; bytes: number }> {
  void html;
  void limits;
  throw new Error(NOT_BUILT);
}

/** The raw input's readable text. */
export function readableText(html: string): string {
  void html;
  throw new Error(NOT_BUILT);
}

/** Never mutates `s`. */
export function reduce(s: Sanitized, option: ReduceOption): { result: Sanitized; changed: number; applicable: boolean } {
  void s;
  void option;
  throw new Error(NOT_BUILT);
}

/** `imageIndex`: the position in SigModel.images. */
export function replaceImage(s: Sanitized, imageIndex: number, change: { src: string }): Sanitized {
  void s;
  void imageIndex;
  void change;
  throw new Error(NOT_BUILT);
}

export function textOf(tree: SNode[]): string {
  void tree;
  throw new Error(NOT_BUILT);
}

export function linksOf(tree: SNode[]): string[] {
  void tree;
  throw new Error(NOT_BUILT);
}

export function imageRefs(tree: SNode[]): Array<{ kind: string; width: string | null; height: string | null }> {
  void tree;
  throw new Error(NOT_BUILT);
}

export function sameContent(a: Sanitized, b: Sanitized): Array<{ kind: 'text' | 'links' | 'images'; detail: string }> {
  void a;
  void b;
  throw new Error(NOT_BUILT);
}
