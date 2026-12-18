/**
 * Where a QR code of Tool 3 sits in the image, without drawing anything (src/ai/qr.ts draws and
 * checks it). The code itself (uqr, error correction AI.qr.ecc, never boosted), the ladder of steps
 * the scan check tries, the plate around the modules and the placement of the plate on the canvas,
 * in whole pixels of the small size the check reads. Nothing here imports the renderer, so the site
 * build (scripts/ai-site-tokens.ts: the print sizes of /tools/ai-qr-code-art and /docs/ai-images)
 * reads the same numbers as the Worker.
 */
import { encode } from 'uqr';
import { AI } from '../config';
import { ApiError } from '../lib/errors';

export type QrStepName = 'palette' | 'larger' | 'plain';

export interface QrStep {
  name: QrStepName;
  /** Share of the image width the code's modules take (at least AI.qr.minWidthFraction). */
  moduleFraction: number;
  /** Fixed colours; otherwise derived from the palette (qrColours). */
  colours?: { dark: string; light: string };
}

export const QR_LADDER: readonly QrStep[] = [
  { name: 'palette', moduleFraction: 0.46 },
  { name: 'larger', moduleFraction: 0.6 },
  { name: 'plain', moduleFraction: 0.72, colours: { dark: '#000000', light: '#ffffff' } },
];

/** The composition's own coordinate space; it is rasterised at any width. */
export const CANVAS = 1024;
/** Plate padding beyond the quiet zone, in modules (the rounded corners stay inside it). */
export const PAD_MODULES = 1;
/** The plate never takes more than this share of the width, so the corner mark (3.7% of the width) stays off it. */
const MAX_PLATE_FRACTION = 0.92;

export interface QrMatrix {
  rows: boolean[][];
  /** Modules per side, without the quiet zone. */
  size: number;
  version: number;
}

/** uqr's options for every code: error correction AI.qr.ecc, never boosted, no border (the plate holds the quiet zone). */
const ENCODE = { ecc: AI.qr.ecc, boostEcc: false, border: 0 } as const;

/** The smallest code that holds the text at error correction Q (uqr; Q is never boosted down). */
export function qrMatrix(text: string): QrMatrix {
  try {
    const qr = encode(text, ENCODE);
    return { rows: qr.data, size: qr.size, version: qr.version };
  } catch (error) {
    if (error instanceof RangeError) throw new ApiError('url_refused', 'This URL is too long for a QR code.', { details: { reason: 'too_long' } });
    throw error;
  }
}

/**
 * Modules per side of the code that qrMatrix makes for `text` (its version does not depend on the mask, so a fixed
 * mask skips uqr's choice of one: the same size, much faster). Throws RangeError for a text no version holds.
 */
export function qrModules(text: string): number {
  return encode(text, { ...ENCODE, maskPattern: 0 }).size;
}

/** Modules per side of the plate: the code, its quiet zone and the padding (the SVG file's width in modules). */
export function plateModules(size: number): number {
  return size + 2 * (AI.qr.quietZoneModules + PAD_MODULES);
}

/**
 * Canvas units per module and the plate's offset. With `grid` (a raster width), every module is a
 * whole number of pixels at that width and starts on a pixel edge, so the smallest size checked
 * has no blurred or uneven modules; three times that width is then whole pixels too.
 */
export function placement(matrix: Pick<QrMatrix, 'size'>, side: number, step: QrStep, grid?: number): { scale: number; offset: number } {
  if (grid !== undefined && grid > 0) {
    const unit = CANVAS / grid;
    const most = Math.floor((MAX_PLATE_FRACTION * grid) / side);
    const least = Math.max(1, Math.ceil((AI.qr.minWidthFraction * grid) / matrix.size));
    const wanted = Math.round((Math.max(step.moduleFraction, AI.qr.minWidthFraction) * grid) / matrix.size);
    if (least <= most) {
      const pixels = Math.min(Math.max(wanted, least), most);
      return { scale: pixels * unit, offset: Math.floor((grid - side * pixels) / 2) * unit };
    }
  }
  const wanted = (Math.max(step.moduleFraction, AI.qr.minWidthFraction) * CANVAS) / matrix.size;
  const scale = Math.min(wanted, (MAX_PLATE_FRACTION * CANVAS) / side);
  return { scale, offset: (CANVAS - side * scale) / 2 };
}

/** The raster width the scan check reads at (and so the pixel grid of the modules) for an image `side` pixels wide. */
export function checkGrid(side: number): number {
  return Math.round(side * AI.qr.verifyScale);
}
