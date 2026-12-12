// The Roblox clothing pages (round 2 of 2026-12-10, owner-approved: "Roblox clothing maker (shirt/pants on the 585x559
// template), same credit rules, brand-name blocking on"; "Free template page: blank 585x559 shirt + pants download, no
// sign-in, linking to the maker"). What this file holds them to:
//   - both are built only with the site feature "ai", indexed and in sitemap.xml where the AI pages are (production);
//     the maker is in the home page's AI images column, the free page in its Images & previews column and on /tools;
//   - the free page makes no paid call: no form, no page script, nothing that reaches /api; its two PNGs are exactly
//     585 x 559, RGBA, every region of the documented layout filled and every other pixel transparent, and they are the
//     pixels scripts/draw-roblox-templates.ts draws from src/ai/clothing-template.ts (drawn by us, not copied);
//   - both say "Not affiliated with Roblox." and carry the short note on Roblox's ID rule with the link to Roblox's own
//     marketplace policy; the free page links to the maker;
//   - every number they print comes from src/config.ts (AI_CLOTHING, AI.creditsPerImage) through the ai tokens;
//   - the maker says nothing of a mark: a design carries none on any plan (the owner's decision 1 of 2026-12-10, "No mark
//     on clothing"), and the line over a made design is the same on the Free plan;
//   - the Terms carry the minimum age of 13 and the rule for buying under 18 in every build, the privacy policy's
//     section 10 matches them, and the AI paragraph names the clothing templates in a build with "ai"; /docs/ai-images
//     names them (each such sentence approved by the owner on 2026-12-12; the "What counts" line in the owner's words);
//   - the maker's script drives the form on the fake DOM: the labels, the body it sends to POST /api/ai/clothing with a
//     request_ref, the made design in its frame, the same line on the Free plan, and a refused theme;
//   - the dashboard names a design by its type.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TEMPLATE_REGIONS, inTemplate } from '../../src/ai/clothing-template';
import { AI, AI_CLOTHING } from '../../src/config';
import { drawTemplate, TEMPLATE_FILES, TEMPLATE_TYPES } from '../../scripts/draw-roblox-templates';
import { renderSite, type RenderedSite } from '../../scripts/build-site';
import { aiSiteTokens } from '../../scripts/ai-site-tokens';
import { type FakeElement, type FetchAnswer, FakePage, settle } from './helpers/fake-dom';
import { DEPLOY_2_BUILD_ENV, PRODUCTION_BUILD_ENV } from './helpers/production-switches';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const JS = join(ROOT, 'site/public/assets/js');
const NOW = new Date('2026-12-10T12:00:00Z');
const APP = 'https://linktocard.com';

const MAKER = 'tools/roblox-clothing-maker.html';
const TEMPLATE = 'tools/roblox-shirt-template.html';
const POLICY = 'https://create.roblox.com/docs/marketplace/marketplace-policy';
/** The owner's wording of 2026-12-10 (decision 5: Roblox's own words, no "verified"), with the link on "Roblox’s marketplace policy". */
const ID_NOTE = 'Since July 2026, Roblox requires ID verification or a linked parent account to upload and sell clothing. Roblox’s marketplace policy has the current rules.';
/** The owner's wording of 2026-12-10 (decision 4). */
const AGE_RULE = 'If you are under 18, you need the permission of a parent or guardian to buy a plan or a top-up.';
/**
 * The owner's decision 1 of 2026-12-10 ("No mark on clothing. Remove the sentence and the result line."): the maker's
 * sentence of the review of round 2, and the result line's sentence on the Free plan, are gone.
 */
const FREE_MARK_NOTE = 'On the Free plan a design carries a small linktocard.com mark on the back of the torso.';
const FREE_MARK_LINE = 'On the Free plan it carries the plan’s mark on the back of the torso.';
/**
 * Review of round 2 (finding 2): section 3 of the Terms sets a minimum age, and section 10 of the privacy policy no longer
 * says the service is made for developers and businesses and not directed at children. Both approved as written by the
 * owner on 2026-12-10 (decisions 2 and 3), the age of 13 included.
 */
/**
 * The Free plan's mark rule where the site states it, with the clothing templates left out (decision 1 of 2026-12-10:
 * "Update the Terms so the Free-plan mark rule excludes clothing templates"). Approved by the owner on 2026-12-12: the two
 * Terms sentences as written, and the /docs/ai-images line (sentence #3 of the wording file) in the owner's own words.
 */
const MARK_RULES = {
  termsFree: 'Free-plan images carry a small mark in one corner, except Roblox shirt and pants templates.',
  termsAi: 'AI images made on the Free plan carry its small mark, except Roblox shirt and pants templates.',
  // Sentence #3 of the wording file, replaced by the owner's own words on 2026-12-12.
  docs: 'On the Free plan, a full-size AI image carries the corner mark. A clothing template carries no mark.',
} as const;
/**
 * Review fix D6: "The model draws only the background." (Terms) and "In each, an AI model draws only the background."
 * (/docs/ai-images) were not true of a clothing template, whose whole pattern the model draws (src/ai/compose.ts
 * composeClothing cuts it into the regions and adds nothing). Approved by the owner on 2026-12-12.
 */
const DRAWS = {
  terms: 'The model draws only the background, or the pattern of a Roblox shirt or pants template.',
  docs: 'In each, an AI model draws only the background, or the pattern of a clothing template.',
} as const;
/**
 * The owner's hint of 2026-12-12 under the maker's theme field ("Theme limit OK. Add one hint under the theme field: "Up to
 * 1 fabric and 2 patterns are taken from your theme.""): what resolveClothingTheme (src/ai/prompt.ts) keeps of a theme,
 * one material and at most AI.clothingPrompt.maxPatterns patterns.
 */
const THEME_TAKES = 'Up to 1 fabric and 2 patterns are taken from your theme.';
const MINIMUM_AGE = 'You must be at least 13 years old to use the service, or older if the law of your country requires it.';
const CHILDREN = 'The service is not meant for children under 13, and we do not knowingly collect personal data from them. If you believe a child under 13 has given us personal data, email us and we will delete it.';

const production = renderSite({ env: { ...PRODUCTION_BUILD_ENV }, now: NOW });
const stagingNoIndex = renderSite({ env: { ...PRODUCTION_BUILD_ENV, SITE_AI_INDEX: 'off' }, now: NOW });
const beforeDeploy3 = renderSite({ env: { ...DEPLOY_2_BUILD_ENV }, now: NOW });
const plain = renderSite({ env: {}, now: NOW });

const htmlOf = (site: RenderedSite, outPath: string): string => {
  const found = site.pages.find((entry) => entry.outPath === outPath);
  if (!found) throw new Error(`${outPath} is not built`);
  return found.html;
};
const ENTITIES: Record<string, string> = { times: '×', nbsp: ' ', rsquo: '’', hellip: '…' };
const text = (html: string): string =>
  html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(times|nbsp|rsquo|hellip);/g, (_match, name: string) => ENTITIES[name] ?? '')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .replace(/ ([.,;:])/g, '$1');
const mainOf = (html: string): string => html.slice(html.indexOf('<main'), html.indexOf('</main>'));
const credits = (count: number): string => `${count} ${count === 1 ? 'credit' : 'credits'}`;

/* ------------------------------------------------------------------ a PNG decoder (zlib and the five filters) */

interface Decoded {
  width: number;
  height: number;
  bitDepth: number;
  colourType: number;
  /** Straight RGBA, 4 bytes per pixel. */
  rgba: Uint8Array;
}

function decodePng(bytes: Uint8Array): Decoded {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  expect([...bytes.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  let at = 8;
  let header: { width: number; height: number; bitDepth: number; colourType: number; interlace: number } | null = null;
  const idat: Uint8Array[] = [];
  while (at < bytes.length) {
    const length = view.getUint32(at);
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    const data = bytes.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') header = { width: view.getUint32(at + 8), height: view.getUint32(at + 12), bitDepth: data[8]!, colourType: data[9]!, interlace: data[12]! };
    if (type === 'IDAT') idat.push(data);
    at += 12 + length;
  }
  if (!header) throw new Error('no IHDR');
  expect(header.interlace).toBe(0);
  const channels = header.colourType === 6 ? 4 : header.colourType === 2 ? 3 : 0;
  if (header.bitDepth !== 8 || channels === 0) throw new Error(`unexpected PNG format ${header.bitDepth}/${header.colourType}`);
  const raw = inflateSync(Buffer.concat(idat));
  const stride = header.width * channels;
  const out = new Uint8Array(header.height * stride);
  for (let y = 0; y < header.height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? out[y * stride + x - channels]! : 0;
      const up = y > 0 ? out[(y - 1) * stride + x]! : 0;
      const upLeft = y > 0 && x >= channels ? out[(y - 1) * stride + x - channels]! : 0;
      let value = line[x]!;
      if (filter === 1) value += left;
      else if (filter === 2) value += up;
      else if (filter === 3) value += Math.floor((left + up) / 2);
      else if (filter === 4) {
        const p = left + up - upLeft;
        const [pa, pb, pc] = [Math.abs(p - left), Math.abs(p - up), Math.abs(p - upLeft)];
        value += pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
      } else if (filter !== 0) throw new Error(`filter ${filter}`);
      out[y * stride + x] = value & 0xff;
    }
  }
  const rgba = channels === 4 ? out : new Uint8Array(header.width * header.height * 4).map((_v, index) => (index % 4 === 3 ? 255 : out[Math.floor(index / 4) * 3 + (index % 4)]!));
  return { width: header.width, height: header.height, bitDepth: header.bitDepth, colourType: header.colourType, rgba };
}

/* ------------------------------------------------------------------ builds, hub and indexing */

describe('the clothing pages are AI pages, built only with "ai"', () => {
  it('are built in production (indexed, in sitemap.xml), noindex and out of the sitemap without SITE_AI_INDEX, and absent without "ai"', () => {
    for (const outPath of [MAKER, TEMPLATE]) {
      const url = `/${outPath.replace(/\.html$/, '')}`;
      expect(htmlOf(production, outPath), outPath).not.toContain('noindex');
      expect(production.sitemap, outPath).toContain(`${url}</loc>`);
      expect(htmlOf(stagingNoIndex, outPath), outPath).toContain('noindex');
      expect(stagingNoIndex.sitemap, outPath).not.toContain(`${url}</loc>`);
      for (const site of [beforeDeploy3, plain]) {
        expect(site.pages.some((entry) => entry.outPath === outPath), outPath).toBe(false);
        expect(site.sitemap, outPath).not.toContain(url);
      }
    }
    for (const site of [beforeDeploy3, plain]) expect(site.pages.some((entry) => entry.html.includes('ai-clothing.js') || entry.html.includes('/assets/img/roblox/'))).toBe(false);
  });

  it('the hub: the maker in the AI images column ("Credits"), the free page in Images & previews ("Free") and on /tools', () => {
    const home = htmlOf(production, 'index.html');
    const column = (id: string): string => new RegExp(`<section class="tool-col" data-col="${id}"[^>]*>([\\s\\S]*?)</section>`).exec(home)?.[1] ?? '';
    expect(column('ai')).toContain('href="/tools/roblox-clothing-maker" data-tool="roblox-clothing-maker" data-chip="ai"');
    expect(column('images')).toContain('href="/tools/roblox-shirt-template" data-tool="roblox-shirt-template" data-chip="images"');
    const tile = (id: string): string => new RegExp(`<a class="tool-tile"[^>]*data-tool="${id}"[^>]*>[\\s\\S]*?</a>`).exec(home)?.[0] ?? '';
    expect(tile('roblox-clothing-maker')).toContain('data-label="credits"');
    expect(tile('roblox-clothing-maker')).not.toContain('data-free');
    expect(tile('roblox-shirt-template')).toContain('data-label="free"');
    expect(tile('roblox-shirt-template')).toContain('data-free');
    // "Roblox" in the name on phones too (the owner's report of 2026-12-12: "I care that roblox name shows").
    expect(tile('roblox-shirt-template')).toContain('<span class="tn-full">Roblox shirt template</span><span class="tn-short" aria-hidden="true">Roblox shirt</span>');
    expect(tile('roblox-clothing-maker')).toContain('<span class="tn-short" aria-hidden="true">Roblox clothes</span>');
    // A second tile of the free page, right after the shirt template's, opening it at the pants template (the owner,
    // 2026-12-12: "make separate tab for roblox pants, and keep powerpoint pdf", then "let both tabs point to same page
    // that have shirts and pants").
    expect(column('images')).toContain('href="/tools/roblox-shirt-template#pants" data-tool="roblox-pants-template" data-chip="images"');
    expect(column('images').indexOf('data-tool="roblox-pants-template"')).toBeGreaterThan(column('images').indexOf('data-tool="roblox-shirt-template"'));
    expect(tile('roblox-pants-template')).toContain('data-label="free"');
    expect(tile('roblox-pants-template')).toContain('data-free');
    expect(tile('roblox-pants-template')).toContain('<span class="tn-full">Roblox pants template</span><span class="tn-short" aria-hidden="true">Roblox pants</span>');
    expect(htmlOf(production, TEMPLATE)).toMatch(/<figure class="ai-example" id="pants">\n<img src="\/assets\/img\/roblox\/pants-template\.png" /);
    const hub = text(mainOf(htmlOf(production, 'tools.html')));
    expect(hub).toContain(`Roblox templates Roblox shirt template Blank shirt and pants templates, ${AI_CLOTHING.template.width} × ${AI_CLOTHING.template.height} PNG, with each region labelled.`);
    expect(htmlOf(production, 'tools.html')).toContain('href="/tools/roblox-shirt-template"');
    expect(htmlOf(production, 'tools.html')).not.toContain('roblox-clothing-maker');
  });
});

/* ------------------------------------------------------------------ the free page */

describe('the free template page makes no paid call', () => {
  const html = htmlOf(production, TEMPLATE);
  const main = mainOf(html);

  it('no form, no page script of its own, no request to /api, no AI tool; only the site-wide scripts every page has', () => {
    expect(main).not.toMatch(/<form\b|<input\b|<button\b|data-ai-tool/);
    expect(html).not.toContain('/api/');
    const scripts = [...html.matchAll(/<script\b[^>]*src="([^"?]+)/g)].map((match) => match[1]);
    const site = [...htmlOf(production, 'tools/og-checker.html').matchAll(/<script\b[^>]*src="([^"?]+)/g)].map((match) => match[1]).filter((src) => !src!.includes('og-'));
    for (const src of scripts) expect(site, src).toContain(src);
    expect(scripts.some((src) => /ai-/.test(src!))).toBe(false);
  });

  it('offers both PNGs for download, says it needs no account, is not affiliated, links to the maker and carries the ID note', () => {
    for (const type of TEMPLATE_TYPES) {
      expect(main).toContain(`<img src="/${TEMPLATE_FILES[type]}" width="585" height="559" alt="`);
      expect(main).toContain(`href="/${TEMPLATE_FILES[type]}" download="roblox-${type}-template.png">Download the ${type} template</a>`);
    }
    const visible = text(main);
    expect(visible).toContain('Free tool Roblox shirt template.');
    expect(visible).toContain(
      `Blank shirt and pants templates at ${AI_CLOTHING.template.width} × ${AI_CLOTHING.template.height} pixels, drawn by us from the layout Roblox documents. Each region is labelled with its body part and side, and everything outside the regions is transparent. No account is needed.`,
    );
    expect(visible).toContain('Not affiliated with Roblox.');
    expect(visible).toContain(`To fill a template with an original AI pattern, use the Roblox clothing maker: ${credits(AI.creditsPerImage)} per design, with an account.`);
    expect(main).toContain('href="/tools/roblox-clothing-maker"');
    expect(visible).toContain(ID_NOTE);
    expect(main).toContain(`<a href="${POLICY}" rel="noopener">`);
    expect(html).toMatch(/<meta name="description" content="[^"]*Not affiliated with Roblox\."/);
  });

  it('the sizes it lists are the layout\'s', () => {
    const visible = text(main);
    const size = (part: string, face: string): string => {
      const region = TEMPLATE_REGIONS.find((r) => r.part === part && r.face === face)!;
      return `${region.width} × ${region.height}`;
    };
    expect(visible).toContain(`its front and back are ${size('torso', 'front')}, its sides ${size('torso', 'left')}, and its top and bottom ${size('torso', 'up')}.`);
    expect(size('torso', 'back')).toBe(size('torso', 'front'));
    expect(size('torso', 'right')).toBe(size('torso', 'left'));
    expect(size('torso', 'down')).toBe(size('torso', 'up'));
    expect(visible).toContain(`each side is ${size('right', 'front')}, and each top and bottom ${size('left', 'up')}.`);
    for (const part of ['right', 'left']) for (const face of ['front', 'back', 'left', 'right']) expect(size(part, face)).toBe(size('right', 'front'));
    // The avatar's right limb is on the left of the template.
    expect(Math.max(...TEMPLATE_REGIONS.filter((r) => r.part === 'right').map((r) => r.x))).toBeLessThan(Math.min(...TEMPLATE_REGIONS.filter((r) => r.part === 'left').map((r) => r.x)));
    expect(visible).toContain('The avatar’s right arm or leg is on the left of the template, because the avatar faces you.');
  });
});

describe('the blank templates are exactly 585 x 559, the regions filled and the rest transparent, and drawn by our script', () => {
  for (const type of TEMPLATE_TYPES) {
    it(`${type}: an 8-bit RGBA PNG; every region pixel opaque, every other pixel alpha 0; the pixels the script draws`, async () => {
      const committed = new Uint8Array(readFileSync(join(ROOT, 'site/public', TEMPLATE_FILES[type])));
      const png = decodePng(committed);
      expect([png.width, png.height, png.bitDepth, png.colourType]).toEqual([585, 559, 8, 6]);
      for (let y = 0; y < 559; y++) {
        for (let x = 0; x < 585; x++) {
          const alpha = png.rgba[(y * 585 + x) * 4 + 3]!;
          if (alpha !== (inTemplate(x, y) ? 255 : 0)) expect.fail(`${type} ${x},${y}: alpha ${alpha}`);
        }
      }
      // Drawn again from src/ai/clothing-template.ts: the same pixels (run `npm run draw:roblox-templates` after a change).
      const drawn = decodePng(await drawTemplate(type));
      expect(Buffer.from(drawn.rgba).equals(Buffer.from(png.rgba))).toBe(true);
    });
  }

  it('the shirt names arms and the pants legs (the labels differ only there)', async () => {
    const shirt = decodePng(new Uint8Array(readFileSync(join(ROOT, 'site/public', TEMPLATE_FILES.shirt))));
    const pants = decodePng(new Uint8Array(readFileSync(join(ROOT, 'site/public', TEMPLATE_FILES.pants))));
    const differs = (x: number, y: number) => [0, 1, 2, 3].some((c) => shirt.rgba[(y * 585 + x) * 4 + c] !== pants.rgba[(y * 585 + x) * 4 + c]);
    let torso = 0;
    let limbs = 0;
    for (const region of TEMPLATE_REGIONS) {
      for (let y = region.y; y < region.y + region.height; y++) {
        for (let x = region.x; x < region.x + region.width; x++) {
          if (!differs(x, y)) continue;
          if (region.part === 'torso') torso++;
          else limbs++;
        }
      }
    }
    expect(torso).toBe(0);
    expect(limbs).toBeGreaterThan(100);
    expect(readFileSync(join(ROOT, 'scripts/draw-roblox-templates.ts'), 'utf8')).toContain("type === 'shirt' ? 'ARM' : 'LEG'");
  });
});

/* ------------------------------------------------------------------ the maker page */

describe('the maker page', () => {
  const html = htmlOf(production, MAKER);
  const main = mainOf(html);

  it('its words come from src/config.ts: one image\'s credits per design, the 585 x 559 template', () => {
    const visible = text(main);
    expect(visible).toContain(`${credits(AI.creditsPerImage)} per design Roblox clothing maker.`);
    expect(visible).toContain(
      `Choose a shirt or pants, a few theme words and up to ${AI.maxPaletteColours} colours. An AI model draws an original pattern, and we fit it into the ${AI_CLOTHING.template.width} × ${AI_CLOTHING.template.height} classic clothing template, with the rest left transparent. Making a design needs an account and costs ${credits(AI.creditsPerImage)}.`,
    );
    expect(visible).toContain('Not affiliated with Roblox.');
    expect(visible).toContain(ID_NOTE);
    expect(main).toContain(`<a href="${POLICY}" rel="noopener">`);
    expect(visible).toContain('Optional. Words like camo, galaxy or flames choose the pattern. Some names of games, brands and characters are refused.');
    expect(main).toContain(`name="theme" maxlength="${AI.maxThemeChars}"`);
    expect(main).toContain(`data-credits="${AI.creditsPerImage}"`);
    expect(html).toContain('/assets/js/ai-clothing.js');
    expect([...main.matchAll(/<img\b[^>]*>/g)].map((tag) => tag[0])).toEqual(['<img id="ai-image" alt="" hidden>']);
  });

  it('says nothing of a mark: a design carries none on any plan (decision 1 of 2026-12-10)', () => {
    for (const page of [MAKER, TEMPLATE]) {
      const visible = text(mainOf(htmlOf(production, page)));
      expect(visible, page).not.toContain(FREE_MARK_NOTE);
      expect(visible, page).not.toMatch(/\bmarks?\b|watermark/i);
    }
    // The intro ends with who pays for AI images, as before the review of round 2 added the sentence.
    expect(text(main)).toContain('The monthly images of the Free plan do not pay for AI images. Not affiliated with Roblox.');
    // The script has no line for the Free plan's mark either.
    expect(readFileSync(join(JS, 'ai-clothing.js'), 'utf8')).not.toContain(FREE_MARK_LINE);
  });

  it('the theme words it names choose patterns of the table (camo, galaxy, flames)', async () => {
    const { resolveClothingTheme } = await import('../../src/ai/prompt');
    expect(resolveClothingTheme('camo galaxy flames')).toEqual({ material: null, patterns: ['camo', 'galaxy'] });
    for (const word of ['camo', 'galaxy', 'flames']) expect(resolveClothingTheme(word).patterns, word).toHaveLength(1);
  });

  it("has the owner's hint of 2026-12-12 under the theme, with the numbers of the code: one fabric and AI.clothingPrompt.maxPatterns patterns", async () => {
    expect(main).toContain(`<span class="hint" id="ai-theme-hint">Optional. Words like camo, galaxy or flames choose the pattern. Some names of games, brands and characters are refused.</span><span class="hint" id="ai-theme-takes">${THEME_TAKES}</span></label>`);
    expect(main).toMatch(/<input class="input" name="theme"[^>]* aria-describedby="ai-theme-hint ai-theme-takes"[^>]*>/);
    expect(text(main).split(THEME_TAKES)).toHaveLength(2);
    // The number of patterns is a token of AI.clothingPrompt.maxPatterns; the sentence is the owner's, so a change of
    // that number fails here first.
    expect(aiSiteTokens()['ai.clothingMaxPatternsText']).toBe(`${AI.clothingPrompt.maxPatterns} patterns`);
    expect(THEME_TAKES).toBe(`Up to 1 fabric and ${AI.clothingPrompt.maxPatterns} patterns are taken from your theme.`);
    // One fabric: a theme keeps its first material word only (ClothingTheme.material is one value or none).
    const { resolveClothingTheme } = await import('../../src/ai/prompt');
    expect(resolveClothingTheme('denim leather knit camo galaxy flames')).toEqual({ material: 'denim', patterns: ['camo', 'galaxy', 'flames'].slice(0, AI.clothingPrompt.maxPatterns) });
    expect(resolveClothingTheme('velvet silk')).toEqual({ material: 'velvet', patterns: [] });
  });

  it('prints its button and its theme disabled (the script enables them), with the type as radios', () => {
    expect(main).toMatch(/<button class="btn btn-primary" id="ai-submit" type="submit" disabled autocomplete="off">Make one \(1 credit\)<\/button>/);
    expect(main).toMatch(/<input class="input" name="theme"[^>]* disabled>/);
    expect(main).toContain('<input type="radio" name="clothing" value="shirt" checked autocomplete="off"> Shirt');
    expect(main).toContain('<input type="radio" name="clothing" value="pants" autocomplete="off"> Pants');
  });
});

/* ------------------------------------------------------------------ legal and docs */

describe('the Terms and /docs/ai-images (their new sentences approved by the owner on 2026-12-10 and 2026-12-12)', () => {
  it('section 3 has the rule for buying under 18 in every build, once, after "old enough to enter into a contract"', () => {
    for (const [name, site] of [['production', production], ['before deploy 3', beforeDeploy3], ['plain', plain]] as const) {
      const terms = text(mainOf(htmlOf(site, 'terms.html')));
      expect(terms.split(AGE_RULE), name).toHaveLength(2);
      expect(terms, name).toContain(`You must be old enough to enter into a contract where you live. ${AGE_RULE} If you use the service for a company`);
    }
  });

  it('section 3 sets a minimum age of 13 in every build, before the contract and under-18 rules', () => {
    for (const [name, site] of [['production', production], ['before deploy 3', beforeDeploy3], ['plain', plain]] as const) {
      const terms = text(mainOf(htmlOf(site, 'terms.html')));
      expect(terms.split(MINIMUM_AGE), name).toHaveLength(2);
      expect(terms, name).toContain(`${MINIMUM_AGE} You must be old enough to enter into a contract where you live. ${AGE_RULE}`);
    }
  });

  it('section 10 of the privacy policy matches it in every build: not for children under 13, and no longer "made for developers and businesses" or "not directed at children"', () => {
    for (const [name, site] of [['production', production], ['before deploy 3', beforeDeploy3], ['plain', plain]] as const) {
      const privacy = text(mainOf(htmlOf(site, 'privacy.html')));
      expect(privacy.split(CHILDREN), name).toHaveLength(2);
      expect(privacy, name).toContain(`10. Children # ${CHILDREN} 11. Changes to this policy`);
      expect(privacy, name).not.toContain('made for developers and businesses');
      expect(privacy, name).not.toContain('not directed at children');
    }
  });

  it('the AI paragraph names the clothing templates where the AI tools are built', () => {
    expect(text(mainOf(htmlOf(production, 'terms.html')))).toContain('a cover, a newsletter header, a QR code, a game icon, a Roblox shirt or pants template, each finished cover of a batch');
    expect(text(mainOf(htmlOf(plain, 'terms.html')))).not.toContain('Roblox');
  });

  it('what the model draws: the background, or the whole pattern of a clothing template (review fix D6; approved by the owner on 2026-12-12)', () => {
    const terms = text(mainOf(htmlOf(production, 'terms.html')));
    expect(terms).toContain(`(section 4b). ${DRAWS.terms} Your text, your logo and the QR code are drawn by the service`);
    expect(terms).not.toContain('The model draws only the background.');
    const docs = text(mainOf(htmlOf(production, 'docs/ai-images.html')));
    expect(docs).toContain(`and Roblox shirt and pants templates. ${DRAWS.docs} Your text, your logo and the QR code are drawn by the same renderer`);
    expect(docs).not.toContain('In each, an AI model draws only the background.');
    expect(docs).toContain('It draws only the background, or the pattern of a clothing template. It is asked for a calm, empty area');
    expect(docs).not.toContain('It draws the background only.');
    const overview = text(mainOf(htmlOf(production, 'docs.html')));
    expect(overview).toContain('a model draws a background picture, and your text is set on it by the card renderer (for a Roblox shirt or pants template, the model draws the pattern and there is no text).');
  });

  it('/docs/ai-images names the clothing templates, the maker among the ways, what it costs, that they carry no mark, and what is kept', () => {
    const docs = text(mainOf(htmlOf(production, 'docs/ai-images.html')));
    expect(docs).toContain('game icons and thumbnails, and Roblox shirt and pants templates.');
    expect(docs).toContain('There are six ways to use them:');
    expect(docs).toContain('the Roblox clothing maker, signed in, for shirt and pants templates (only on this page);');
    expect(docs).toContain('for a clothing template, a fabric and patterns from fixed lists of keywords found in its theme, with no layout');
    expect(docs).toContain(`A Roblox shirt or pants template costs ${credits(AI.creditsPerImage)}.`);
    expect(docs).toContain(MARK_RULES.docs);
    expect(docs).not.toContain('torso');
    expect(docs).toContain('Full-size covers, headers, QR codes, game icons, game thumbnails and clothing templates: until you delete them');
  });
});

describe('the Free plan\'s mark, wherever the site states it, leaves out the clothing templates (decision 1 of 2026-12-10; each changed sentence approved by the owner on 2026-12-12)', () => {
  it('the Terms: section 6\'s Free line and the AI paragraph name the exception where the AI tools are built, and only there', () => {
    const terms = text(mainOf(htmlOf(production, 'terms.html')));
    expect(terms.split(MARK_RULES.termsFree)).toHaveLength(2);
    expect(terms).toContain(`${MARK_RULES.termsFree} When the monthly allowance`);
    expect(terms.split(MARK_RULES.termsAi)).toHaveLength(2);
    for (const site of [beforeDeploy3, plain]) {
      const without = text(mainOf(htmlOf(site, 'terms.html')));
      expect(without).toContain('Free-plan images carry a small mark in one corner. When the monthly allowance');
      expect(without).not.toContain('Roblox');
    }
  });

  it('no page says that every Free-plan image carries the mark, in a build with or without the AI tools', () => {
    const everyImage = /like every (?:image made on (?:that|the \w+) plan|\w+-plan image)/;
    for (const [name, site] of [['production', production], ['before deploy 3', beforeDeploy3], ['plain', plain]] as const) {
      for (const page of site.pages) expect(text(page.html), `${name} ${page.outPath}`).not.toMatch(everyImage);
    }
    const page = (outPath: string): string => text(mainOf(htmlOf(production, outPath)));
    expect(page('tools/og-image-generator.html')).toContain('On the Free plan the full-size image carries the corner mark. Starter and Pro images have no mark.');
    expect(page('tools/chart-maker.html')).toContain('The image carries a small linktocard.com mark in one corner.');
    expect(page('docs/charts.html')).toContain('On the Free plan, charts carry the small linktocard.com mark in one corner. The layout keeps a strip free for it');
    expect(page('docs/email-images.html')).toContain('On the Free plan, personalized images carry the small linktocard.com mark in one corner, defaults included.');
    expect(page('guides/personalized-email-images.html')).toContain('The Free plan works; its email images carry a small linktocard.com mark in one corner.');
  });
});

/* ------------------------------------------------------------------ the script, on the fake DOM */

interface ClothingScript {
  PAGE: string;
  NOUNS: Record<string, string>;
  finalLine(image: { width: number; height: number }, found: string | null): string;
  start(main: FakeElement): Promise<void>;
}
const clothingScript = (await import(join(JS, 'ai-clothing.js'))) as ClothingScript;
const dashboard = (await import(join(JS, 'dashboard/ai.js'))) as { kindLabel(asset: unknown): string };
const tools = (await import(join(JS, 'ai-tools.js'))) as { clothingRequest(values: Record<string, unknown>, max: number): Record<string, unknown>; API: Record<string, string> };

const config = (): Record<string, unknown> => ({ enabled: true, turnstile_site_key: null, free_previews: false, credits_per_image: AI.creditsPerImage, free_plan_allowance: false, clothing: { width: 585, height: 559, types: ['shirt', 'pants'] } });
const hexId = (char: string): string => char.repeat(64);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

async function open({ plan = 'starter', signedIn = true, answer }: { plan?: string; signedIn?: boolean; answer?: FetchAnswer } = {}) {
  await settle();
  vi.clearAllTimers();
  const page = new FakePage(htmlOf(production, MAKER), `${APP}/tools/roblox-clothing-maker`);
  page.answers.set('/api/config', { status: 200, body: { ai: config() } });
  page.answers.set('/api/me', signedIn ? { status: 200, body: { user: { plan }, usage: { remaining: plan === 'free' ? 0 : 100, topup_remaining: plan === 'free' ? 5 : 0 } } } : { status: 401, body: { error: { code: 'unauthorized', message: 'Sign in.' } } });
  page.answers.set('/api/ai/assets?limit=100', { status: 200, body: { assets: [] } });
  if (answer) page.answers.set('/api/ai/clothing', answer);
  Object.assign(globalThis, { document: page.document, location: page.location, fetch: page.fetch, window: page.window, history: page.history, sessionStorage: page.sessionStorage });
  const main = page.document.querySelector('main[data-ai-tool="clothing"]');
  if (!main) throw new Error('no clothing main');
  await clothingScript.start(main);
  const $ = (id: string): FakeElement => {
    const found = page.document.getElementById(id);
    if (!found) throw new Error(`no #${id}`);
    return found;
  };
  return { page, $, posts: () => page.fetchCalls.filter((call) => call.url === '/api/ai/clothing') };
}

const made = (clothing: 'shirt' | 'pants'): FetchAnswer => {
  const id = hexId(clothing === 'shirt' ? 'c' : 'd');
  return { status: 200, body: { id, url: `${APP}/i/ai/${id}.png`, preview_url: `${APP}/i/ai/${id}-display.jpg`, width: 585, height: 559, clothing, credits_used: 1, created_at: NOW.toISOString(), usage: { remaining: 99, topup_remaining: 0 } } };
};

describe('the maker on the fake DOM', () => {
  it('the request body: the type, the theme and the colours only, and the route', () => {
    expect(tools.API.clothing).toBe('/api/ai/clothing');
    expect(tools.clothingRequest({ clothing: 'pants', theme: '  lava camo ', palette: ['#ABCDEF'] }, 3)).toEqual({ clothing: 'pants', theme: 'lava camo', palette: ['#abcdef'] });
    expect(tools.clothingRequest({ clothing: 'hat', theme: '' }, 3)).toEqual({ clothing: 'shirt' });
    expect(clothingScript.PAGE).toBe('/tools/roblox-clothing-maker');
    expect(clothingScript.NOUNS).toEqual({ shirt: 'shirt template', pants: 'pants template' });
  });

  it('signed in: the note follows the type; pants are made and shown in the template\'s frame', async () => {
    const { page, $, posts } = await open({ answer: made('pants') });
    expect($('ai-form').elements.theme.disabled).toBe(false);
    expect($('ai-submit').disabled).toBe(false);
    expect($('ai-submit').textContent).toBe('Make one (1 credit)');
    expect($('ai-charge-note').textContent).toBe('1 credit is used once the shirt template is made. Opening or downloading it is free.');
    const radios = page.document.querySelectorAll('input[name="clothing"]');
    for (const radio of radios) radio.checked = radio.value === 'pants';
    await radios.find((radio) => radio.value === 'pants')!.fire('change');
    expect($('ai-charge-note').textContent).toBe('1 credit is used once the pants template is made. Opening or downloading it is free.');
    $('ai-form').elements.theme.value = 'lava camo';
    void $('ai-submit').click();
    for (let step = 0; step < 6; step++) await settle();
    expect(posts()).toHaveLength(1);
    const body = JSON.parse(String(posts()[0]!.init?.body)) as Record<string, unknown>;
    expect(body).toMatchObject({ clothing: 'pants', theme: 'lava camo' });
    expect(Object.keys(body).sort()).toEqual(['clothing', 'request_ref', 'theme']);
    expect(body.request_ref).toMatch(/^[0-9a-f]{32}$/);
    expect($('ai-result').hidden).toBe(false);
    expect($('ai-result-title').textContent).toBe('Your pants template');
    expect($('ai-frame').className).toBe('ai-frame ai-frame-clothing');
    expect($('ai-status').textContent).toBe('The pants template is ready. 1 credit was used.');
    expect($('ai-expires').textContent).toBe('585 × 559 PNG. It is kept until you delete it in the dashboard.');
    expect($('ai-open').href).toBe(`${APP}/i/ai/${hexId('d')}.png`);
    expect($('ai-submit').textContent).toBe('Make another (1 credit)');
    expect($('ai-charge-note').textContent).toBe('Your pants template is made and 1 credit was used. Opening or downloading it is free. Each new pants template uses 1 more credit.');
  });

  it('on the Free plan the line is the one of every plan: no mark (decision 1 of 2026-12-10)', async () => {
    const { $ } = await open({ plan: 'free', answer: made('shirt') });
    void $('ai-submit').click();
    for (let step = 0; step < 6; step++) await settle();
    expect($('ai-expires').textContent).toBe('585 × 559 PNG. It is kept until you delete it in the dashboard.');
    expect(clothingScript.finalLine({ width: 585, height: 559 }, null)).toBe('585 × 559 PNG. It is kept until you delete it in the dashboard.');
  });

  it('signed out, the button leads to the sign-in', async () => {
    const { $ } = await open({ signedIn: false });
    expect($('ai-submit').textContent).toBe('Sign in to make one');
    expect($('ai-charge-note').hidden).toBe(true);
  });

  it('a refused theme: the server\'s sentence, nothing shown as made', async () => {
    const sentence = 'The theme contains a game, brand or character name that is not allowed here (Roblox), so nothing was made or charged.';
    const { $ } = await open({ answer: { status: 400, body: { error: { code: 'invalid_request', message: sentence, details: { field: 'theme', reason: 'blocked_name', name: 'Roblox' } } } } });
    $('ai-form').elements.theme.value = 'roblox camo';
    void $('ai-submit').click();
    for (let step = 0; step < 6; step++) await settle();
    expect($('ai-error').hidden).toBe(false);
    expect($('ai-error').textContent).toBe(`Check the form. ${sentence}`);
    expect($('ai-result').hidden).toBe(true);
  });
});

describe('the dashboard names a clothing design by its type', () => {
  it('kindLabel', () => {
    expect(dashboard.kindLabel({ kind: 'cover', tool: 'shirt' })).toBe('Roblox shirt');
    expect(dashboard.kindLabel({ kind: 'cover', tool: 'pants' })).toBe('Roblox pants');
    expect(dashboard.kindLabel({ kind: 'cover', tool: 'icon' })).toBe('Icon');
    expect(dashboard.kindLabel({ kind: 'cover', tool: 'cover' })).toBe('Cover');
  });
});
