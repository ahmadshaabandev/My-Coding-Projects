// The scan check of Tool 3 (src/ai/qr.ts): a real QR code on a mock AI background, rendered by
// resvg and decoded by jsQR at full size and at one third of it. Every URL must decode exactly;
// a composition that fails falls down the ladder and still decodes; nothing unverified is returned.
import { describe, expect, it } from 'vitest';
import { AI } from '../src/config';
import { mockPixels } from '../src/ai/mock';
import { QR_LADDER, composeVerifiedQr, contrast, decodeQr, qrColours, qrLayerSvg, qrMatrix, type QrStep } from '../src/ai/qr';
import type { PixelImage } from '../src/ai/compose';
import { encodeRasterJpeg, rasterize } from '../src/render/engine';

async function background(seed: number, side = AI.qrBackground.width): Promise<PixelImage> {
  const bytes = await encodeRasterJpeg({ width: side, height: side, pixels: mockPixels(side, side, seed) });
  return { bytes, mime: 'image/jpeg', width: side, height: side };
}

/** 20 different URLs from 19 to 512 characters. */
function urls(): string[] {
  const out = [
    'https://example.com/',
    'http://shop.example.org/a',
    'https://example.com/blog/ten-ways-to-plan-a-garden',
    'https://www.example.net/products?id=12345&colour=blue',
    'https://sub.domain.example.co.uk/path/to/page.html#section-2',
    'https://example.com/%E2%9C%93/check?q=caf%C3%A9',
    'https://events.example.com/2026/11/28/launch-party?ref=qr&utm_source=flyer',
  ];
  for (let length = 90; out.length < 20; length += 32) {
    const base = `https://example.com/p/${out.length}/`;
    let path = '';
    for (let i = 0; base.length + path.length < Math.min(length, AI.qr.maxUrlChars); i++) path += 'abcdefghijklmnopqrstuvwxyz0123456789-_'[(i * 7 + out.length) % 38];
    out.push(base + path);
  }
  out[out.length - 1] = `https://example.com/${'x'.repeat(AI.qr.maxUrlChars - 'https://example.com/'.length)}`;
  return out;
}

describe('QR scan check', () => {
  it('20 URLs of different lengths on mock backgrounds all decode exactly at full size and one third', async () => {
    const list = urls();
    expect(new Set(list).size).toBe(20);
    expect(Math.max(...list.map((url) => url.length))).toBe(AI.qr.maxUrlChars);
    const attempts: number[] = [];
    for (const [index, url] of list.entries()) {
      const bg = await background(1000 + index);
      const verified = await composeVerifiedQr(url, bg, { side: AI.qrPreviewSide, palette: index % 2 === 0 ? ['#1d4ed8', '#f59e0b'] : [], mark: index % 3 === 0 ? 'preview' : 'none' });
      attempts.push(verified.attempt);
      expect(verified.composition.moduleFraction, url).toBeGreaterThanOrEqual(AI.qr.minWidthFraction);
      expect(contrast(verified.composition.colours.dark, verified.composition.colours.light)).toBeGreaterThanOrEqual(AI.qr.minContrast);
      // Decoded again here, independently of the function's own check.
      expect(decodeQr(await rasterize(verified.composition.svg, AI.qrPreviewSide)), url).toBe(url);
      expect(decodeQr(await rasterize(verified.composition.svg, Math.round(AI.qrPreviewSide * AI.qr.verifyScale))), url).toBe(url);
    }
    expect(attempts.every((attempt) => attempt >= 1 && attempt <= QR_LADDER.length)).toBe(true);
    // The longest URL at the paid size too (2048 px and 683 px).
    const longest = list[list.length - 1]!;
    const paid = await composeVerifiedQr(longest, await background(2000), { side: AI.qrPaidSide, palette: ['#14532d'], mark: 'free' });
    expect(decodeQr(await rasterize(paid.composition.svg, Math.round(AI.qrPaidSide * AI.qr.verifyScale)))).toBe(longest);
  }, 180_000);

  it('a composition that fails the scan falls back down the ladder and still decodes', async () => {
    const url = 'https://example.com/fallback/check?id=42';
    // A first step drawn too faint to scan (forced; the real ladder never draws below 7:1).
    const faint: QrStep = { name: 'palette', moduleFraction: 0.46, colours: { dark: '#f2f2f2', light: '#ffffff' } };
    const ladder = [faint, ...QR_LADDER.slice(1)];
    const verified = await composeVerifiedQr(url, await background(77), { side: AI.qrPreviewSide, palette: [], mark: 'none', ladder });
    expect(verified.attempt).toBe(2);
    expect(verified.composition.step.name).toBe('larger');
    expect(decodeQr(await rasterize(verified.composition.svg, AI.qrPreviewSide))).toBe(url);
    // Every step failing: nothing is returned, the URL is refused.
    await expect(composeVerifiedQr(url, await background(78), { side: AI.qrPreviewSide, palette: [], mark: 'none', ladder: [faint, { ...faint, name: 'plain' }] })).rejects.toMatchObject({
      code: 'url_refused',
      details: { reason: 'too_long_to_scan' },
    });
  });

  it('draws the palette steps at 7:1 contrast or more, and the last step pure black on white', () => {
    for (const palette of [[], ['#ffffff'], ['#777777', '#888888'], ['#fde68a', '#f59e0b', '#ffffff'], ['#1d4ed8']]) {
      const colours = qrColours(palette);
      expect(contrast(colours.dark, colours.light), palette.join(',')).toBeGreaterThanOrEqual(AI.qr.minContrast);
    }
    expect(QR_LADDER.map((step) => step.name)).toEqual(['palette', 'larger', 'plain']);
    expect(QR_LADDER[2]!.colours).toEqual({ dark: '#000000', light: '#ffffff' });
    for (const step of QR_LADDER) expect(step.moduleFraction).toBeGreaterThanOrEqual(AI.qr.minWidthFraction);
  });

  it('uses error correction Q, and the SVG layer is the code alone with its quiet zone', () => {
    const matrix = qrMatrix('https://example.com/');
    const svg = qrLayerSvg(matrix, { dark: '#000000', light: '#ffffff' });
    const side = matrix.size + 2 * AI.qr.quietZoneModules + 2;
    expect(svg).toContain(`viewBox="0 0 ${side} ${side}"`);
    expect(svg).not.toContain('<image');
    expect(AI.qr.ecc).toBe('Q');
    // A longer text needs a larger code; one too long for any QR code is refused.
    expect(qrMatrix('https://example.com/' + 'a'.repeat(100)).version).toBeGreaterThan(matrix.version);
    expect(() => qrMatrix('x'.repeat(3000))).toThrow(expect.objectContaining({ code: 'url_refused' }));
  });
});
