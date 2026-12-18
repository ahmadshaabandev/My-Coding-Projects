// A Roblox clothing design as Roblox expects it (round 2 of 2026-12-10; src/ai/compose.ts composeClothing): a PNG of
// exactly 585 x 559 with an alpha channel, every pixel of the template's 18 regions (src/ai/clothing-template.ts) filled
// with the print, every other pixel fully transparent; no mark on any plan (the owner's decision 1 of 2026-12-10: "No
// mark on clothing"), so nothing is drawn over the print; and a JPEG display copy of the same pixels on a light grey. The
// regions are the layout Roblox documents.
import { describe, expect, it } from 'vitest';
import { TEMPLATE_REGIONS, TEMPLATE_SIZE, inTemplate } from '../src/ai/clothing-template';
import { CLOTHING_DISPLAY_BACKGROUND, clothingSvg, composeClothing, type PixelImage } from '../src/ai/compose';
import { AI_CLOTHING } from '../src/config';
import { rasterize, type Raster } from '../src/render/engine';
import { encodePng } from '../src/render/png-writer';
import { pngSize, toBase64 } from './helpers';

/** A print of the model's size: opaque, with a colour that changes across it (so a misplaced crop would show). */
async function print(): Promise<PixelImage> {
  const { width, height } = AI_CLOTHING.generate;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) data.set([Math.round((x / width) * 255), Math.round((y / height) * 255), 160, 255], (y * width + x) * 4);
  }
  return { bytes: await encodePng({ data, width, height }), mime: 'image/png', width, height };
}

/** The PNG's pixels with their alpha (premultiplied, resvg's), on no background. */
async function pixels(png: Uint8Array): Promise<Raster> {
  const { width, height } = pngSize(png);
  return rasterize(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><image width="${width}" height="${height}" href="data:image/png;base64,${toBase64(png)}"/></svg>`, width, 'transparent');
}

const alpha = (raster: Raster, x: number, y: number): number => raster.pixels[(y * raster.width + x) * 4 + 3]!;

/** The PNG's colour type (IHDR byte 25): 6 is RGBA. */
const colourType = (png: Uint8Array): number => png[25]!;

describe('the template\'s regions are the layout Roblox documents', () => {
  it('585 x 559, 18 regions: the torso\'s front and back 128 x 128, its sides 64 x 128, top and bottom 128 x 64; each limb face 64 x 128, its top and bottom 64 x 64', () => {
    expect(TEMPLATE_SIZE).toEqual({ width: 585, height: 559 });
    expect(TEMPLATE_REGIONS).toHaveLength(18);
    for (const region of TEMPLATE_REGIONS) {
      const expected =
        region.part === 'torso'
          ? region.face === 'front' || region.face === 'back'
            ? [128, 128]
            : region.face === 'up' || region.face === 'down'
              ? [128, 64]
              : [64, 128]
          : region.face === 'up' || region.face === 'down'
            ? [64, 64]
            : [64, 128];
      expect([region.width, region.height], `${region.part} ${region.face}`).toEqual(expected);
      expect(region.x + region.width, `${region.part} ${region.face}`).toBeLessThanOrEqual(585);
      expect(region.y + region.height, `${region.part} ${region.face}`).toBeLessThanOrEqual(559);
    }
    // Each part has each face once.
    for (const part of ['torso', 'right', 'left'] as const) {
      expect(TEMPLATE_REGIONS.filter((r) => r.part === part).map((r) => r.face).sort()).toEqual(['back', 'down', 'front', 'left', 'right', 'up']);
    }
  });

  it('the positions of the published template: the torso front at 231, 74, the limbs\' fronts at 217 and 308, 355, their tops at 289 and bottoms at 485', () => {
    const at = (part: string, face: string) => TEMPLATE_REGIONS.find((r) => r.part === part && r.face === face)!;
    expect([at('torso', 'front').x, at('torso', 'front').y]).toEqual([231, 74]);
    expect([at('torso', 'back').x, at('torso', 'back').y]).toEqual([427, 74]);
    expect([at('right', 'front').x, at('right', 'front').y]).toEqual([217, 355]);
    expect([at('left', 'front').x, at('left', 'front').y]).toEqual([308, 355]);
    for (const part of ['right', 'left']) {
      expect(at(part, 'up').y).toBe(289);
      expect(at(part, 'down').y).toBe(485);
      expect(at(part, 'up').x).toBe(at(part, 'front').x);
      expect(at(part, 'down').x).toBe(at(part, 'front').x);
    }
  });

  it('no two regions overlap', () => {
    for (const [index, a] of TEMPLATE_REGIONS.entries()) {
      for (const b of TEMPLATE_REGIONS.slice(index + 1)) {
        const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
        expect(apart, `${a.part} ${a.face} / ${b.part} ${b.face}`).toBe(true);
      }
    }
  });
});

describe('a composed design: exactly 585 x 559, the regions filled and the rest transparent', () => {
  for (const type of Object.keys(AI_CLOTHING.types) as (keyof typeof AI_CLOTHING.types)[]) {
    it(`${type}: an RGBA PNG; every region pixel opaque, every other pixel alpha 0`, async () => {
      const design = await composeClothing({ type, background: await print(), displayCopy: true });
      expect([design.width, design.height]).toEqual([585, 559]);
      expect(pngSize(design.bytes)).toEqual({ width: 585, height: 559 });
      expect(colourType(design.bytes)).toBe(6);
      const raster = await pixels(design.bytes);
      let inside = 0;
      for (let y = 0; y < 559; y++) {
        for (let x = 0; x < 585; x++) {
          if (inTemplate(x, y)) {
            expect(alpha(raster, x, y), `${x},${y}`).toBe(255);
            inside++;
          } else if (alpha(raster, x, y) !== 0) {
            expect.fail(`pixel ${x},${y} outside the regions has alpha ${alpha(raster, x, y)}`);
          }
        }
      }
      expect(inside).toBe(TEMPLATE_REGIONS.reduce((sum, r) => sum + r.width * r.height, 0));
      // The display copy: the same size, the empty pixels on the light grey.
      expect(design.display).toMatchObject({ width: 585, height: 559 });
      expect(design.display!.bytes.slice(0, 3)).toEqual(Uint8Array.of(0xff, 0xd8, 0xff));
    });
  }

  it('the print is one picture laid over the whole canvas: a region shows the part of it at its own place', async () => {
    const design = await composeClothing({ type: 'shirt', background: await print() });
    const raster = await pixels(design.bytes);
    // The test print's red grows from left to right: the torso's right side (x 165..228) is less red than its back (x 427..554).
    const red = (x: number, y: number) => raster.pixels[(y * raster.width + x) * 4]!;
    expect(red(200, 140)).toBeLessThan(red(500, 140));
    // Green grows downwards: a limb's bottom (y 485..548) is greener than the torso's top (y 8..71).
    const green = (x: number, y: number) => raster.pixels[(y * raster.width + x) * 4 + 1]!;
    expect(green(240, 520)).toBeGreaterThan(green(290, 40));
  });

  it('the SVG holds the print once, clipped to the 18 regions on whole pixels', async () => {
    const svg = clothingSvg(await print());
    expect(svg.match(/<image /g)).toHaveLength(1);
    expect(svg.match(/<rect /g)).toHaveLength(18);
    expect(svg).not.toMatch(/<rect [^>]*\d\.\d/);
  });
});

describe('no mark on any plan: nothing is drawn over the print', () => {
  it('every region pixel, the back of the torso included, is the print\'s own colour (its blue is 160 everywhere)', async () => {
    // The test print's blue channel is 160 at every pixel, so any badge, text or shade laid over it would show there.
    const design = await composeClothing({ type: 'pants', background: await print(), displayCopy: true });
    const raster = await pixels(design.bytes);
    const back = TEMPLATE_REGIONS.find((r) => r.part === 'torso' && r.face === 'back')!;
    let checked = 0;
    let inBack = 0;
    for (let y = 0; y < 559; y++) {
      for (let x = 0; x < 585; x++) {
        if (!inTemplate(x, y)) continue;
        const blue = raster.pixels[(y * 585 + x) * 4 + 2]!;
        if (Math.abs(blue - 160) > 2) expect.fail(`pixel ${x},${y}: blue ${blue}, not the print's 160`);
        checked++;
        if (x >= back.x && x < back.x + back.width && y >= back.y && y < back.y + back.height) inBack++;
      }
    }
    expect(checked).toBe(TEMPLATE_REGIONS.reduce((sum, r) => sum + r.width * r.height, 0));
    expect(inBack).toBe(128 * 128);
  });

  it('the display background is a light grey', () => {
    expect(CLOTHING_DISPLAY_BACKGROUND).toEqual({ r: 0xe5, g: 0xe7, b: 0xeb });
  });
});
