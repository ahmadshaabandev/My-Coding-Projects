// How a game image's text sits on its picture (src/ai/compose.ts), after the owner's fix of 2026-12-10: "Icons: remove
// the hard left seam. Use a soft, even shadow behind the text, or none on icons." A game icon has no scrim: its picture
// is untouched outside the text's own soft shadow (ICON_TEXT_SHADOW), the same all round the letters, so no dark half
// meets the bright scene. A thumbnail, a cover and a header keep their scrim, as before. The shadow is slightly
// stronger since the owner's change of 2026-12-10 ("so it reads over busy scenes"): still soft and even, no hard edge.
import { describe, expect, it } from 'vitest';
import { ICON_TEXT_SHADOW, composeCover, hasScrim, type CoverInput, type PixelImage } from '../src/ai/compose';
import { AI_GAME_SIZES, AI_LAYOUTS, LIMITS } from '../src/config';
import { encodePng } from '../src/render/png-writer';
import { decodePng } from './helpers';
import type { Raster } from '../src/render/engine';

/** The flat grey of the test pictures: any shade over the picture shows as a change of it. */
const GREY = 128;

async function flat(width: number, height: number): Promise<PixelImage> {
  const data = new Uint8Array(width * height * 4);
  for (let at = 0; at < data.length; at += 4) data.set([GREY, GREY, GREY, 255], at);
  return { bytes: await encodePng({ data, width, height }), mime: 'image/png', width, height };
}

const luma = (raster: Raster, x: number, y: number): number => {
  const at = (y * raster.width + x) * 4;
  return (raster.pixels[at]! + raster.pixels[at + 1]! + raster.pixels[at + 2]!) / 3;
};

/** The box of the white letters (every channel above 230). */
function letters(raster: Raster): { left: number; top: number; right: number; bottom: number; count: number } {
  const box = { left: raster.width, top: raster.height, right: -1, bottom: -1, count: 0 };
  for (let y = 0; y < raster.height; y++) {
    for (let x = 0; x < raster.width; x++) {
      const at = (y * raster.width + x) * 4;
      if (raster.pixels[at]! > 230 && raster.pixels[at + 1]! > 230 && raster.pixels[at + 2]! > 230) {
        box.left = Math.min(box.left, x);
        box.top = Math.min(box.top, y);
        box.right = Math.max(box.right, x);
        box.bottom = Math.max(box.bottom, y);
        box.count++;
      }
    }
  }
  return box;
}

async function compose(size: 'icon' | 'thumbnail', layout: CoverInput['layout'], title: string, mark: CoverInput['mark'] = 'none'): Promise<Raster> {
  const { width, height } = AI_GAME_SIZES[size].generate;
  const image = await composeCover({ size, layout, text: { title, description: null, siteName: null }, background: await flat(width, height), mark });
  return decodePng(image.bytes);
}

describe('a game icon: no scrim, a soft and even shadow behind its text only (no hard seam)', () => {
  it('the sizes: every one has its scrim but the icon; the shadow is centred and within the SVG blur limit', () => {
    expect(hasScrim('icon')).toBe(false);
    for (const size of ['thumbnail', 'cover', 'header'] as const) expect(hasScrim(size), size).toBe(true);
    const shadows = ICON_TEXT_SHADOW.split(/,\s*(?![^(]*\))/);
    // Three layers, as before the owner's "slightly stronger" change (each layer counts as a renderer effect).
    expect(shadows.length).toBe(3);
    const blurs: number[] = [];
    for (const shadow of shadows) {
      // "0 0 <blur>px <colour>": no offset to one side, a blur the renderer allows.
      const match = /^0 0 (\d+)px rgba\(8,10,18,0\.\d+\)$/.exec(shadow.trim());
      expect(match, shadow).not.toBeNull();
      expect(Number(match![1])).toBeLessThanOrEqual(LIMITS.maxBlurRadiusPx);
      blurs.push(Number(match![1]));
    }
    // The widest, soft one behind the words is as wide as the renderer allows.
    expect(Math.max(...blurs)).toBe(LIMITS.maxBlurRadiusPx);
  });

  for (const layout of AI_LAYOUTS) {
    it(`layout ${layout}: the picture is untouched outside the text's shadow, with no edge across it; the text is white with a dark halo`, async () => {
      const raster = await compose('icon', layout, 'Pet Simulator Tycoon');
      const text = letters(raster);
      expect(text.count).toBeGreaterThan(500);
      // The shadow reaches about its widest blur from the letters; past that, every pixel is the picture's own grey.
      const reach = 40;
      let touched = 0;
      let darkest = 255;
      for (let y = 0; y < raster.height; y++) {
        for (let x = 0; x < raster.width; x++) {
          const near = x >= text.left - reach && x <= text.right + reach && y >= text.top - reach && y <= text.bottom + reach;
          const value = luma(raster, x, y);
          if (!near && Math.abs(value - GREY) > 1) touched++;
          if (near) darkest = Math.min(darkest, value);
        }
      }
      expect(touched, 'pixels shaded away from the text').toBe(0);
      // The halo: darker than the picture next to the letters.
      expect(darkest).toBeLessThan(GREY - 40);
      // Strong enough to read over a busy scene (owner's change of 2026-12-10: "slightly stronger soft shadow behind the
      // title"): inside the letters' box, the pixels that are not letters are on average at least 20 levels darker than
      // the picture (about 22 to 24 now; the earlier, lighter shadow gave about 17 to 19).
      let shade = 0;
      let shaded = 0;
      for (let y = text.top; y <= text.bottom; y++) {
        for (let x = text.left; x <= text.right; x++) {
          const value = luma(raster, x, y);
          if (value > 200) continue;
          shade += GREY - value;
          shaded++;
        }
      }
      expect(shade / shaded, 'mean shade around the letters').toBeGreaterThanOrEqual(20);
      // Even: the left and right edges of the image, and its top and bottom rows, are the same grey (no dark half).
      for (const y of [0, Math.floor(raster.height / 2), raster.height - 1]) {
        expect(Math.abs(luma(raster, 0, y) - luma(raster, raster.width - 1, y)), `row ${y}`).toBeLessThanOrEqual(1);
      }
      // No hard edge: next to each other, two pixels of a row differ only where the letters are.
      for (const y of [Math.max(0, text.top - reach - 1), Math.min(raster.height - 1, text.bottom + reach + 1)]) {
        for (let x = 1; x < raster.width; x++) expect(Math.abs(luma(raster, x, y) - luma(raster, x - 1, y)), `row ${y} at ${x}`).toBeLessThanOrEqual(1);
      }
    });
  }

  it('a long title with the preview mark stays within the renderer\'s limits (shadow effects counted)', async () => {
    const raster = await compose('icon', 'left', 'Mega Ultra Lava Leap Obby Tycoon Simulator With Pets And Swords 2', 'preview');
    expect(letters(raster).count).toBeGreaterThan(500);
  });
});

describe('a game thumbnail keeps its scrim, as before', () => {
  it('layout left: the left edge is shaded much darker than the right; layout center: an even overlay', async () => {
    const left = await compose('thumbnail', 'left', 'Zombie Escape');
    expect(luma(left, 0, 4)).toBeLessThan(GREY * 0.3);
    expect(luma(left, left.width - 1, 4)).toBeGreaterThan(GREY * 0.8);
    const center = await compose('thumbnail', 'center', 'Zombie Escape');
    expect(luma(center, 0, 4)).toBeLessThan(GREY * 0.55);
    expect(Math.abs(luma(center, 0, 4) - luma(center, center.width - 1, 4))).toBeLessThanOrEqual(1);
  });
});
