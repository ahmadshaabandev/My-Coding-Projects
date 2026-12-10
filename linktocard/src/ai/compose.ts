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
 */
import { AI, AI_COVER_SIZES, AI_GAME_SIZES, LIMITS, type AiCoverSize, type AiGameSize, type AiLayout } from '../config';
import { base64Encode } from '../lib/crypto';
import { ApiError } from '../lib/errors';
import { assetLoader, startBudget } from '../render';
import { encodeRasterJpeg, encodeSvg, renderSvg, svgToPngAndRaster, type VNode } from '../render/engine';
import { fontStack } from '../render/fonts';
import { assertSvgWithinLimits } from '../render/svg-check';
import { stampWatermark, watermarkMarkup } from '../render/watermark';
import type { RenderDeps } from '../types';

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
