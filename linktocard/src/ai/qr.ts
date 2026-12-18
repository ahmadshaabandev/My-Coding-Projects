/**
 * Scan-safe QR codes on an AI background (AI-SPEC.md section 6).
 *
 * The code is a real QR code from uqr (the library of src/lib/qr.ts), error correction Q, drawn as
 * SVG on a solid light plate that holds the quiet zone of 4 modules, with dark modules of at least
 * 7:1 contrast against the plate, centred on the square background; its modules take at least 42%
 * of the image width. The model never draws any part of the code.
 *
 * Every image is verified before anyone sees it: resvg draws it to pixels and jsQR (Apache-2.0)
 * must decode exactly the encoded URL at full size and at one third of it. When an attempt fails,
 * the next step of the ladder is tried: the palette's colours, then a larger code, then pure black
 * on white at the largest size. An image no step verified is never shown or charged (422
 * url_refused, reason too_long_to_scan). The step that passed is recorded.
 */
import jsQR from 'jsqr';
import { AI } from '../config';
import { ApiError } from '../lib/errors';
import { qrPathData } from '../lib/qr';
import { rasterize, sampleRaster } from '../render/engine';
import { encodePng } from '../render/png-writer';
import { stampWatermark, watermarkMarkup } from '../render/watermark';
import { dataUri, displayCopyOf, type DisplayCopy, type PixelImage } from './compose';
import { CANVAS, PAD_MODULES, QR_LADDER, checkGrid, placement, plateModules, qrMatrix, type QrMatrix, type QrStep, type QrStepName } from './qr-layout';

// The code, the ladder and the placement live in ./qr-layout (no renderer there, so the site build reads them too).
export { QR_LADDER, qrMatrix, type QrMatrix, type QrStep, type QrStepName };

/* ------------------------------------------------------------------ */
/* Colours                                                             */
/* ------------------------------------------------------------------ */

function channels(hex: string): [number, number, number] {
  return [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)) as [number, number, number];
}

function toHex(rgb: readonly number[]): string {
  return `#${rgb.map((value) => Math.round(Math.min(255, Math.max(0, value))).toString(16).padStart(2, '0')).join('')}`;
}

/** WCAG 2 relative luminance of #rrggbb. */
export function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((value) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

function mix(hex: string, towards: [number, number, number], amount: number): string {
  const rgb = channels(hex);
  return toHex(rgb.map((value, index) => value + (towards[index]! - value) * amount));
}

/**
 * Plate and module colours from the palette: the lightest colour tinted almost to white for the
 * plate, the darkest darkened until it has AI.qr.minContrast against the plate (else black).
 */
export function qrColours(palette: readonly string[]): { dark: string; light: string } {
  if (palette.length === 0) return { dark: '#111111', light: '#ffffff' };
  const sorted = [...palette].sort((a, b) => luminance(a) - luminance(b));
  const light = mix(sorted[sorted.length - 1]!, [255, 255, 255], 0.88);
  let dark = sorted[0]!;
  for (let step = 0; step <= 10 && contrast(dark, light) < AI.qr.minContrast; step++) dark = mix(sorted[0]!, [0, 0, 0], step / 10);
  if (contrast(dark, light) < AI.qr.minContrast) dark = '#000000';
  return { dark, light };
}

/* ------------------------------------------------------------------ */
/* The code                                                            */
/* ------------------------------------------------------------------ */

/** The plate and modules in module units (side = size + 2 quiet + 2 pad), as SVG markup. */
function qrMarkup(matrix: QrMatrix, colours: { dark: string; light: string }): { markup: string; side: number } {
  const quiet = AI.qr.quietZoneModules;
  const side = plateModules(matrix.size);
  // Rows of qrPathData are 1-unit strokes centred on y: shifting by half a module puts row y at [y, y + 1].
  const markup =
    `<rect x="0" y="0" width="${side}" height="${side}" rx="${PAD_MODULES}" fill="${colours.light}"/>` +
    `<path transform="translate(0 0.5)" stroke="${colours.dark}" stroke-width="1" shape-rendering="crispEdges" fill="none" d="${qrPathData(matrix.rows, quiet + PAD_MODULES)}"/>`;
  return { markup, side };
}

/** The QR layer alone as an SVG file (the paid download): plate, quiet zone and modules. */
export function qrLayerSvg(matrix: QrMatrix, colours: { dark: string; light: string }, pixelsPerModule = 16): string {
  const { markup, side } = qrMarkup(matrix, colours);
  const px = side * pixelsPerModule;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${side} ${side}">${markup}</svg>`;
}

export interface QrComposition {
  svg: string;
  step: QrStep;
  colours: { dark: string; light: string };
  /** The modules' share of the width, as drawn. */
  moduleFraction: number;
}

/** The background, the plate and the code in one square SVG (CANVAS units). */
export async function composeQrSvg(
  matrix: QrMatrix,
  background: PixelImage,
  step: QrStep,
  palette: readonly string[],
  mark: 'none' | 'free' | 'preview',
  grid?: number,
): Promise<QrComposition> {
  const colours = step.colours ?? qrColours(palette);
  const { markup, side } = qrMarkup(matrix, colours);
  const { scale, offset } = placement(matrix, side, step, grid);
  let svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${CANVAS}" height="${CANVAS}" viewBox="0 0 ${CANVAS} ${CANVAS}">` +
    `<image x="0" y="0" width="${CANVAS}" height="${CANVAS}" preserveAspectRatio="xMidYMid slice" href="${dataUri(background)}"/>` +
    `<g transform="translate(${offset.toFixed(4)} ${offset.toFixed(4)}) scale(${scale.toFixed(6)})">${markup}</g></svg>`;
  if (mark !== 'none') svg = stampWatermark(svg, await watermarkMarkup(CANVAS, CANVAS, mark));
  return { svg, step, colours, moduleFraction: (matrix.size * scale) / CANVAS };
}

/* ------------------------------------------------------------------ */
/* Verification                                                        */
/* ------------------------------------------------------------------ */

export interface Raster {
  width: number;
  height: number;
  pixels: Uint8Array;
}

/** jsQR's reading of the pixels, or null. */
export function decodeQr(raster: Raster): string | null {
  const data = new Uint8ClampedArray(raster.pixels.buffer, raster.pixels.byteOffset, raster.pixels.byteLength);
  return jsQR(data, raster.width, raster.height, { inversionAttempts: 'dontInvert' })?.data ?? null;
}

export interface VerifiedQr {
  /** The PNG at `side` pixels. */
  png: Uint8Array;
  side: number;
  composition: QrComposition;
  /** 1-based position on the ladder of the step that verified. */
  attempt: number;
  /** With options.displaySide: the JPEG display copy at that side, or null when it could not be made. */
  display?: DisplayCopy | null;
}

/**
 * The display copy of a verified QR code (a paid one: AI.displayCopy.qrSide): the full-size pixels the PNG was made of,
 * sampled down by a whole factor (side / displaySide; src/render/engine.ts sampleRaster keeps the modules sharp) and
 * encoded as JPEG, kept only when those pixels still decode to exactly `text`, as the PNG's did. Null, logged, when it
 * cannot be made: the PNG is delivered and charged all the same, and the pages show it instead.
 */
async function qrDisplayCopy(full: Raster, displaySide: number, text: string): Promise<DisplayCopy | null> {
  let small: Raster;
  try {
    small = sampleRaster(full, full.width / displaySide);
  } catch (error) {
    console.error('[ai] the QR display copy could not be drawn; the image is stored without one:', error);
    return null;
  }
  if (decodeQr(small) !== text) {
    console.error(`[ai] the QR display copy at ${displaySide} px does not decode; the image is stored without one`);
    return null;
  }
  return displayCopyOf(small);
}

/**
 * Draws the ladder's steps until one decodes to exactly `text` at `side` pixels and at one third
 * of that; returns its PNG, and with `displaySide` its display copy from the same pixels. Throws 422 url_refused
 * (too_long_to_scan) when none does.
 */
export async function composeVerifiedQr(
  text: string,
  background: PixelImage,
  options: { side: number; palette: readonly string[]; mark: 'none' | 'free' | 'preview'; ladder?: readonly QrStep[]; displaySide?: number },
): Promise<VerifiedQr> {
  const matrix = qrMatrix(text);
  const ladder = options.ladder ?? QR_LADDER;
  const smallSide = checkGrid(options.side);
  for (const [index, step] of ladder.entries()) {
    // Modules on whole pixels at the small size (and so at three times it): no blurred modules.
    const composition = await composeQrSvg(matrix, background, step, options.palette, options.mark, smallSide);
    const small = await rasterize(composition.svg, smallSide);
    if (decodeQr(small) !== text) continue;
    const full = await rasterize(composition.svg, options.side);
    if (decodeQr(full) !== text) continue;
    const png = await encodePng({ data: full.pixels, width: full.width, height: full.height });
    if (options.displaySide === undefined) return { png, side: options.side, composition, attempt: index + 1 };
    return { png, side: options.side, composition, attempt: index + 1, display: await qrDisplayCopy(full, options.displaySide, text) };
  }
  throw new ApiError('url_refused', 'A QR code for this URL could not be verified to scan at small sizes. Use a shorter URL.', { details: { reason: 'too_long_to_scan' } });
}
