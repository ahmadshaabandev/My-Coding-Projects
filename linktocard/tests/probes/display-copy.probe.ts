// The extra Worker CPU of the display copy (docs/proposals/2026-12-next-change-plan.md Part 1 B), measured locally in
// workerd (npm run probes, or PROBES=1 npx vitest run tests/probes/display-copy.probe.ts). Each image is made warm,
// with and without its copy, several times; the probe logs the median of each and the difference. performance.now()
// advances locally on CPU work; on Cloudflare's network it advances only on I/O, so these are local numbers, not
// production CPU ms (research/spike-render.md section 5).
import { describe, it } from 'vitest'
import { composeCover, type PixelImage } from '../../src/ai/compose'
import { mockPixels } from '../../src/ai/mock'
import { composeVerifiedQr } from '../../src/ai/qr'
import { AI } from '../../src/config'
import { encodeRasterJpeg, warmUp } from '../../src/render/engine'

const log = (label: string, value: unknown) => console.log(`PROBE ${label}: ${typeof value === 'string' ? value : JSON.stringify(value)}`)
const RUNS = 7

const median = (values: number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!

async function background(width: number, height: number, seed: number): Promise<PixelImage> {
  return { bytes: await encodeRasterJpeg({ width, height, pixels: mockPixels(width, height, seed) }), mime: 'image/jpeg', width, height }
}

async function timed(work: () => Promise<unknown>): Promise<number> {
  const started = performance.now()
  await work()
  return performance.now() - started
}

async function compare(label: string, without: () => Promise<unknown>, withCopy: () => Promise<unknown>): Promise<void> {
  await without()
  await withCopy()
  const a: number[] = []
  const b: number[] = []
  for (let run = 0; run < RUNS; run++) {
    a.push(await timed(without))
    b.push(await timed(withCopy))
  }
  const plain = median(a)
  const copy = median(b)
  log(label, { withoutMs: Math.round(plain), withCopyMs: Math.round(copy), extraMs: Math.round(copy - plain), runs: RUNS })
}

describe('display copy CPU', () => {
  it('covers (1200 x 630 and 1200 x 400) and a QR code (2048 PNG, 1024 copy)', async () => {
    await warmUp()
    const text = { title: 'Shipping a zero-downtime Postgres migration', description: 'What we learnt moving 4 TB.', siteName: 'The Engineering Letter' }
    for (const size of ['cover', 'header'] as const) {
      const bg = await background(AI.coverSizes[size].generate.width, AI.coverSizes[size].generate.height, 7)
      const input = { size, layout: 'left' as const, text, background: bg, mark: 'free' as const }
      await compare(`cover ${size}`, () => composeCover(input), () => composeCover({ ...input, displayCopy: true }))
    }
    const qrBg = await background(1024, 1024, 9)
    for (const url of ['https://example.com/menu/today?table=12', `https://example.com/${'x'.repeat(AI.qr.maxUrlChars - 'https://example.com/'.length)}`]) {
      const options = { side: AI.qrPaidSide, palette: ['#1d4ed8'], mark: 'free' as const }
      await compare(`qr ${url.length} chars`, () => composeVerifiedQr(url, qrBg, options), () => composeVerifiedQr(url, qrBg, { ...options, displaySide: AI.displayCopy.qrSide }))
    }
  }, 600_000)
})
