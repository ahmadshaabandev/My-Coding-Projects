/**
 * The blank Roblox shirt and pants templates of the free page /tools/roblox-shirt-template (round 2 of 2026-12-10):
 * drawn here from the layout in src/ai/clothing-template.ts (Roblox's documented classic clothing template, 585 x 559),
 * not copied from Roblox's files. Each region is filled with a light colour of its body part, outlined, and labelled
 * with its part and face; every pixel outside the regions is transparent, as on the template Roblox expects.
 *
 *   npm run draw:roblox-templates     writes site/public/assets/img/roblox/{shirt,pants}-template.png
 *
 * The PNGs are committed; tests/node/roblox-clothing-site.test.ts draws them again and holds the committed files to
 * the same pixels, so a change of the layout or of this drawing shows there until they are drawn again.
 *
 * Satori lays out the boxes and turns the labels into paths (Inter 700, the renderer's own font file), and resvg makes
 * the PNG with no background: the same two libraries the Worker draws cards with, run here in Node.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg, initWasm } from '@resvg/resvg-wasm';
import satori from 'satori';
import { TEMPLATE_REGIONS, TEMPLATE_SIZE, type TemplateFace, type TemplatePart, type TemplateRegion } from '../src/ai/clothing-template';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const TEMPLATE_TYPES = ['shirt', 'pants'] as const;
export type TemplateType = (typeof TEMPLATE_TYPES)[number];

/** Where the free page's files are, under site/public. */
export const TEMPLATE_FILES: Readonly<Record<TemplateType, string>> = {
  shirt: 'assets/img/roblox/shirt-template.png',
  pants: 'assets/img/roblox/pants-template.png',
};

/** A light fill and a darker outline and label colour per body part. */
const PART_COLOURS: Readonly<Record<TemplatePart, { fill: string; line: string }>> = {
  torso: { fill: '#dbeafe', line: '#1e40af' },
  right: { fill: '#dcfce7', line: '#166534' },
  left: { fill: '#fef3c7', line: '#92400e' },
};

const FACE_WORDS: Readonly<Record<TemplateFace, string>> = { front: 'FRONT', back: 'BACK', left: 'LEFT', right: 'RIGHT', up: 'UP', down: 'DOWN' };

/** The name of a part on a template of a type: the torso, or the avatar's right or left arm (shirt) or leg (pants). */
function partWords(part: TemplatePart, type: TemplateType): string {
  if (part === 'torso') return 'TORSO';
  return `${part === 'right' ? 'RIGHT' : 'LEFT'} ${type === 'shirt' ? 'ARM' : 'LEG'}`;
}

type Node = { type: string; props: Record<string, unknown> };

function regionBox(region: TemplateRegion, type: TemplateType): Node {
  const colours = PART_COLOURS[region.part];
  const big = region.part === 'torso' && region.width === 128 && region.height === 128;
  return {
    type: 'div',
    props: {
      style: {
        position: 'absolute',
        left: region.x,
        top: region.y,
        width: region.width,
        height: region.height,
        boxSizing: 'border-box',
        border: `1px solid ${colours.line}`,
        backgroundColor: colours.fill,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        color: colours.line,
        fontFamily: 'Inter',
        fontWeight: 700,
        lineHeight: 1.15,
        textAlign: 'center',
      },
      children: [
        { type: 'div', props: { style: { fontSize: big ? 15 : 9 }, children: FACE_WORDS[region.face] } },
        { type: 'div', props: { style: { fontSize: big ? 10 : 7, marginTop: 2, opacity: 0.8 }, children: partWords(region.part, type) } },
      ],
    },
  };
}

let ready: Promise<void> | null = null;
function resvgReady(): Promise<void> {
  if (!ready) {
    const require = createRequire(import.meta.url);
    const wasm = readFileSync(join(dirname(require.resolve('@resvg/resvg-wasm')), 'index_bg.wasm'));
    ready = initWasm(wasm);
  }
  return ready;
}

/** The PNG of one blank template: exactly TEMPLATE_SIZE, transparent outside the regions. */
export async function drawTemplate(type: TemplateType): Promise<Uint8Array> {
  const { width, height } = TEMPLATE_SIZE;
  const font = readFileSync(join(ROOT, 'src/render/fonts/inter-latin-700-normal.woff'));
  const root: Node = {
    type: 'div',
    props: { style: { display: 'flex', position: 'relative', width, height }, children: TEMPLATE_REGIONS.map((region) => regionBox(region, type)) },
  };
  const svg = await satori(root as Parameters<typeof satori>[0], { width, height, fonts: [{ name: 'Inter', data: font, weight: 700, style: 'normal' }] });
  await resvgReady();
  const resvg = new Resvg(svg, { background: 'transparent', fitTo: { mode: 'width', value: width }, font: { loadSystemFonts: false } });
  try {
    const image = resvg.render();
    try {
      return image.asPng().slice();
    } finally {
      image.free();
    }
  } finally {
    resvg.free();
  }
}

async function main(): Promise<void> {
  for (const type of TEMPLATE_TYPES) {
    const file = join(ROOT, 'site/public', TEMPLATE_FILES[type]);
    mkdirSync(dirname(file), { recursive: true });
    const png = await drawTemplate(type);
    writeFileSync(file, png);
    console.log(`${TEMPLATE_FILES[type]}: ${png.byteLength} bytes`);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
