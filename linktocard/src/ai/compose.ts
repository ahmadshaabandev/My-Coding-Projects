/**
 * A cover from an AI background (AI-SPEC.md section 4), on the cards' Satori/resvg pipeline:
 *
 *   background   the model's image, scaled to cover the canvas and centred (never stretched)
 *   scrim        a dark gradient (layout "left") or overlay ("center"), so white text always reads; a game icon has none:
 *                its text carries a soft shadow of its own (ICON_TEXT_SHADOW) over the whole, untouched picture
 *   text         site name, title and description, drawn by Satori with the bundled fonts
 *   logo         the account's uploaded logo, drawn on top; it is never sent to the model
 *   mark         the Free corner mark (Free accounts) or the preview mark (free previews)
 *
 * Text is never drawn by the model. The canvas is 1200 x 630 (size "cover") or 1200 x 400 (size
 * "header"), or a game image's size (AI_GAME_SIZES: "icon", "thumbnail"), whose text is the cover's scaled to its
 * height and may be left out (no title: the picture alone, with no shade); a preview is the same picture rasterised at a
 * smaller width. Every failure is an ApiError (504 render_timeout, 500 render_failed); nothing is stored or charged for it.
 *
 * A Roblox clothing design (composeClothing) is not a cover: the model's print is cut into the regions of the classic
 * clothing template (src/ai/clothing-template.ts) on a transparent 585 x 559 canvas, with no text.
 */
import { AI, AI_CLOTHING, AI_COVER_SIZES, AI_GAME_SIZES, LIMITS, type AiClothingType, type AiCoverSize, type AiGameSize, type AiLayout } from '../config';
import { base64Encode } from '../lib/crypto';
import { ApiError } from '../lib/errors';
import { assetLoader, startBudget } from '../render';
import { encodeRasterJpeg, encodeSvg, renderSvg, svgToPngAndRaster, type Raster, type VNode } from '../render/engine';
import { fontStack } from '../render/fonts';
import { assertSvgWithinLimits } from '../render/svg-check';
import { stampWatermark, watermarkMarkup, watermarkMarkupIn } from '../render/watermark';
import type { RenderDeps } from '../types';
import { MARK_REGION, TEMPLATE_REGIONS } from './clothing-template';

export interface PixelImage {
  bytes: Uint8Array;
  mime: 'image/png' | 'image/jpeg';
  width: number;
  height: number;
}

export interface CoverText {
  title: string;
  description: string | null;
  siteName: string | null;
}

export type CoverMark = 'none' | 'free' | 'preview';

export interface CoverInput {
  size: AiCoverSize | AiGameSize;
  layout: AiLayout;
  /** null: a game image without a title (only a game size may have none). */
  text: CoverText | null;
  background: PixelImage;
  logo?: PixelImage | null;
  mark: CoverMark;
  /** Rasterised at this width (the free preview); the canvas width by default. */
  outputWidth?: number;
  /**
   * Also a JPEG display copy at the canvas size (a paid cover: AI.displayCopy), from the pixels of the same render as
   * the PNG, which stays byte for byte what it is without it. Not with outputWidth.
   */
  displayCopy?: boolean;
}

/** The JPEG display copy of a paid cover or QR code (src/ai/storage.ts stores it beside the PNG). */
export interface DisplayCopy {
  bytes: Uint8Array;
  width: number;
  height: number;
}

export interface ComposedImage {
  bytes: Uint8Array;
  width: number;
  height: number;
  /** With CoverInput.displayCopy: the display copy, or null when its encoding failed (the cover is delivered without one). */
  display?: DisplayCopy | null;
}

/**
 * The display copy of pixels already drawn, at their size (AI.displayCopy: its quality, then once at the fallback
 * quality when the first is over the size target): null, logged, when the encoder fails. A display copy is a
 * convenience for our pages, so its failure never fails or uncharges the paid image.
 */
export async function displayCopyOf(raster: { width: number; height: number; pixels: Uint8Array }): Promise<DisplayCopy | null> {
  try {
    let bytes = await encodeRasterJpeg(raster, AI.displayCopy.quality);
    if (bytes.byteLength > AI.displayCopy.targetBytes) bytes = await encodeRasterJpeg(raster, AI.displayCopy.fallbackQuality);
    return { bytes, width: raster.width, height: raster.height };
  } catch (error) {
    console.error('[ai] the display copy could not be encoded; the image is stored without one:', error);
    return null;
  }
}

export function dataUri(image: Pick<PixelImage, 'bytes' | 'mime'>): string {
  return `data:${image.mime};base64,${base64Encode(image.bytes)}`;
}

/** The background as an absolutely placed <img> that covers a width x height canvas, centred. */
export function coverImageNode(image: PixelImage, width: number, height: number): VNode {
  const scale = Math.max(width / image.width, height / image.height);
  const w = Math.ceil(image.width * scale);
  const h = Math.ceil(image.height * scale);
  return {
    type: 'img',
    props: {
      src: dataUri(image),
      width: w,
      height: h,
      style: { position: 'absolute', left: Math.floor((width - w) / 2), top: Math.floor((height - h) / 2), width: w, height: h },
    },
  };
}

/** The canvas of a size: a cover size, or a game size. */
export function canvasOf(size: AiCoverSize | AiGameSize): { width: number; height: number } {
  return size in AI_GAME_SIZES ? AI_GAME_SIZES[size as AiGameSize] : AI_COVER_SIZES[size as AiCoverSize];
}

/** How much larger than a cover's (630 high) a game image's text is drawn: by its height. 1 for a cover or header. */
function textScale(size: AiCoverSize | AiGameSize): number {
  return size in AI_GAME_SIZES ? AI_GAME_SIZES[size as AiGameSize].height / AI_COVER_SIZES.cover.height : 1;
}

/**
 * The shadow of a game icon's text (owner's fix of 2026-12-10: "Icons: remove the hard left seam. Use a soft, even
 * shadow behind the text, or none on icons."). An icon has no scrim: the left-layout gradient made a dark left half
 * that met the bright scene at a seam. Its white text reads by this shadow instead, the same all round each letter (no
 * offset to one side): a tight one for the letters' edges and a wide, soft one behind the words. Icon pixels.
 * Slightly stronger since the owner's change of 2026-12-10 ("slightly stronger soft shadow behind the title so it reads
 * over busy scenes"): each layer a little darker and the middle one a little wider (was 3px 0.75, 10px 0.7, 24px 0.5);
 * the widest stays at the renderer's text-shadow limit (LIMITS.maxBlurRadiusPx) and there are still three layers.
 */
export const ICON_TEXT_SHADOW = '0 0 4px rgba(8,10,18,0.85), 0 0 12px rgba(8,10,18,0.8), 0 0 24px rgba(8,10,18,0.7)';

/** Whether a size draws the scrim behind its text: every size but a game icon (ICON_TEXT_SHADOW). */
export function hasScrim(size: AiCoverSize | AiGameSize): boolean {
  return size !== 'icon';
}

function titleSize(title: string, header: boolean): number {
  const length = [...title].length;
  if (header) return length <= 40 ? 52 : length <= 70 ? 44 : 38;
  return length <= 40 ? 66 : length <= 70 ? 56 : 46;
}

function textBlock(input: CoverInput & { text: CoverText }, width: number, height: number): VNode {
  const header = input.size === 'header';
  const centred = input.layout === 'center';
  const { title, description, siteName } = input.text;
  // A game image's text is the cover's at its own scale; a cover's and a header's are as they always were.
  const scale = textScale(input.size);
  const px = (value: number): number => (scale === 1 ? value : Math.round(value * scale));
  // A game icon's text has its own soft shadow (it has no scrim); every other size's text is as it always was.
  const shadow: Record<string, string> = hasScrim(input.size) ? {} : { textShadow: ICON_TEXT_SHADOW };
  const children: VNode[] = [];
  if (input.logo) {
    const logoHeight = header ? 48 : 64;
    const logoWidth = Math.min(header ? 200 : 260, Math.round((input.logo.width / input.logo.height) * logoHeight));
    const fitted = Math.min(logoHeight, Math.round((logoWidth / input.logo.width) * input.logo.height));
    children.push({
      type: 'img',
      props: { src: dataUri(input.logo), width: logoWidth, height: fitted, style: { width: logoWidth, height: fitted, marginBottom: header ? 14 : 22, objectFit: 'contain' } },
    });
  }
  if (siteName) {
    children.push({
      type: 'div',
      props: { style: { display: 'block', fontSize: header ? 22 : 28, fontWeight: 600, color: 'rgba(255,255,255,0.86)', marginBottom: header ? 10 : 16, lineClamp: 1, ...shadow }, children: siteName },
    });
  }
  children.push({
    type: 'div',
    props: { style: { display: 'block', fontSize: px(titleSize(title, header)), fontWeight: 700, lineHeight: 1.12, color: '#ffffff', lineClamp: header ? 2 : 3, ...shadow }, children: title },
  });
  if (description) {
    children.push({
      type: 'div',
      props: { style: { display: 'block', fontSize: header ? 22 : 28, lineHeight: 1.35, color: 'rgba(255,255,255,0.88)', marginTop: header ? 12 : 20, lineClamp: header ? 1 : 2, ...shadow }, children: description },
    });
  }
  const padding = px(header ? 56 : 72);
  return {
    type: 'div',
    props: {
      style: {
        position: 'absolute',
        top: 0,
        left: centred ? Math.round(width * 0.1) : padding,
        width: centred ? Math.round(width * 0.8) : Math.round(width * 0.6),
        height,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        alignItems: centred ? 'center' : 'flex-start',
        textAlign: centred ? 'center' : 'left',
        fontFamily: fontStack('Inter'),
      },
      children,
    },
  };
}

function scrim(layout: AiLayout, width: number, height: number): VNode {
  return {
    type: 'div',
    props: {
      style: {
        position: 'absolute',
        left: 0,
        top: 0,
        width,
        height,
        ...(layout === 'center'
          ? { backgroundColor: 'rgba(8,10,18,0.56)' }
          : { backgroundImage: 'linear-gradient(90deg, rgba(8,10,18,0.84) 0%, rgba(8,10,18,0.64) 52%, rgba(8,10,18,0.12) 100%)' }),
      },
    },
  };
}

export async function composeCover(input: CoverInput, deps: Pick<RenderDeps, 'loadEmoji'> = {}): Promise<ComposedImage> {
  const { width, height } = canvasOf(input.size);
  if (input.text === null && !(input.size in AI_GAME_SIZES)) throw new Error('a cover needs its text');
  const outputWidth = input.outputWidth ?? width;
  const budget = startBudget(LIMITS.renderTimeoutMs);
  try {
    const root: VNode = {
      type: 'div',
      props: {
        style: { display: 'flex', position: 'relative', width, height, backgroundColor: '#111827', overflow: 'hidden' },
        // Without a title (a game image), the picture alone: no shade and no text. A game icon's text has no scrim.
        children:
          input.text === null
            ? [coverImageNode(input.background, width, height)]
            : [
                coverImageNode(input.background, width, height),
                ...(hasScrim(input.size) ? [scrim(input.layout, width, height)] : []),
                textBlock({ ...input, text: input.text }, width, height),
              ],
      },
    };
    let svg = await budget.race(renderSvg(root, { width, height, loadAdditionalAsset: assetLoader(deps, () => undefined) }));
    if (svg.length > LIMITS.maxSvgBytes + 4 * 1024 * 1024) throw new ApiError('render_failed', 'The cover is too large to draw.');
    assertSvgWithinLimits(svg, { ...LIMITS, maxSvgBytes: LIMITS.maxSvgBytes + 4 * 1024 * 1024 });
    if (input.mark !== 'none') svg = stampWatermark(svg, await budget.race(watermarkMarkup(width, height, input.mark)));
    budget.check();
    if (input.displayCopy && outputWidth === width) {
      // One render for both: the PNG as encodeSvg makes it, and its pixels for the JPEG, encoded after the budget's
      // last check so that the copy can never turn a drawn cover into a render_timeout.
      const { png, raster } = await svgToPngAndRaster(svg, width);
      budget.check();
      return { bytes: png, width, height, display: await displayCopyOf(raster) };
    }
    const image = await encodeSvg(svg, outputWidth, 'png');
    budget.check();
    return { bytes: image.bytes, width: outputWidth, height: Math.round((height * outputWidth) / width) };
  } catch (error) {
    if (error instanceof ApiError) throw error;
    console.error('[ai] cover composition failed:', error);
    throw new ApiError('render_failed', 'The cover could not be drawn. Nothing was charged.');
  } finally {
    budget.stop();
  }
}

/* ------------------------------------------------------------------ */
/* Roblox clothing: the print cut into the classic template's regions  */
/* ------------------------------------------------------------------ */

export interface ClothingInput {
  type: AiClothingType;
  /** The model's print (AI_CLOTHING.generate), scaled to cover the whole template and centred. */
  background: PixelImage;
  /** 'free' on the Free plan (src/ai/service.ts planMark), drawn on the back of the torso; never 'preview'. */
  mark: Exclude<CoverMark, 'preview'>;
  /** Also a JPEG display copy (AI.displayCopy), from the pixels of the same render, on CLOTHING_DISPLAY_BACKGROUND. */
  displayCopy?: boolean;
}

/**
 * What the display copy of a clothing design is laid on: a JPEG has no transparency, and the template's empty pixels
 * would otherwise come out black. A light grey, so that a white region still shows its edge. Only the display copy has
 * it: the PNG stays transparent outside the regions.
 */
export const CLOTHING_DISPLAY_BACKGROUND = { r: 0xe5, g: 0xe7, b: 0xeb } as const;

/**
 * The width the Free plan's badge is drawn for on a clothing design (watermarkMarkupIn): the badge of a 900-pixel-wide
 * card, so that its words stay readable on a template only 585 pixels wide, and it fits the 128 x 128 back of the torso.
 */
export const CLOTHING_MARK_SCALE_WIDTH = 900;

/** RGBA pixels with premultiplied alpha (resvg's), laid on an opaque colour: what a JPEG can hold. */
export function flattenOn(raster: Raster, colour: { r: number; g: number; b: number }): Raster {
  const pixels = new Uint8Array(raster.pixels.length);
  const source = raster.pixels;
  for (let at = 0; at < source.length; at += 4) {
    const rest = 255 - source[at + 3]!;
    pixels[at] = source[at]! + Math.round((colour.r * rest) / 255);
    pixels[at + 1] = source[at + 1]! + Math.round((colour.g * rest) / 255);
    pixels[at + 2] = source[at + 2]! + Math.round((colour.b * rest) / 255);
    pixels[at + 3] = 255;
  }
  return { width: raster.width, height: raster.height, pixels };
}

/**
 * The SVG of a clothing design: the print laid once over the whole canvas (scaled to cover it and centred, as a cover's
 * background), clipped to the template's regions, so that neighbouring faces continue each other. Written by hand, not
 * by Satori: one <image> and one clip path of 18 rectangles on whole pixels, so the region edges are sharp and the
 * print's bytes are in the SVG once.
 */
export function clothingSvg(background: PixelImage): string {
  const { width, height } = AI_CLOTHING.template;
  const scale = Math.max(width / background.width, height / background.height);
  const w = Math.ceil(background.width * scale);
  const h = Math.ceil(background.height * scale);
  const x = Math.floor((width - w) / 2);
  const y = Math.floor((height - h) / 2);
  const rects = TEMPLATE_REGIONS.map((r) => `<rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}"/>`).join('');
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
    `<defs><clipPath id="regions">${rects}</clipPath></defs>` +
    `<image x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="none" clip-path="url(#regions)" href="${dataUri(background)}"/>` +
    '</svg>'
  );
}

/**
 * A Roblox shirt or pants template (AI_CLOTHING): a 585 x 559 PNG, transparent everywhere but the template's 18
 * regions, each filled with the part of the print that lies under it (clothingSvg). On the Free plan the plan's badge is
 * drawn on the back of the torso, inside its region, as every other image of that plan carries the mark: a mark in the
 * template's corner would never show on the avatar and would leave pixels there that Roblox does not expect. The same
 * layout for both types: `type` only names the design. Every failure is an ApiError (504 render_timeout, 500
 * render_failed); nothing is stored or charged for it.
 */
export async function composeClothing(input: ClothingInput): Promise<ComposedImage> {
  const { width, height } = AI_CLOTHING.template;
  if (!(input.type in AI_CLOTHING.types)) throw new Error(`unknown clothing type ${String(input.type)}`);
  const budget = startBudget(LIMITS.renderTimeoutMs);
  try {
    let svg = clothingSvg(input.background);
    if (input.mark !== 'none') svg = stampWatermark(svg, await budget.race(watermarkMarkupIn(CLOTHING_MARK_SCALE_WIDTH, height, input.mark, MARK_REGION)));
    budget.check();
    // Transparent: resvg paints no background, so every pixel outside the regions keeps alpha 0.
    const { png, raster } = await svgToPngAndRaster(svg, width, 'transparent');
    budget.check();
    if (!input.displayCopy) return { bytes: png, width, height };
    return { bytes: png, width, height, display: await displayCopyOf(flattenOn(raster, CLOTHING_DISPLAY_BACKGROUND)) };
  } catch (error) {
    if (error instanceof ApiError) throw error;
    console.error('[ai] clothing composition failed:', error);
    throw new ApiError('render_failed', 'The design could not be drawn. Nothing was charged.');
  } finally {
    budget.stop();
  }
}
