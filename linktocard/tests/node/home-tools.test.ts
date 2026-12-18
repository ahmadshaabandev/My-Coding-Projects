// The home page's tool grid (site/tools.catalog.ts -> scripts/tools-site.ts -> site/pages/index.html).
// The grid is static HTML made at build time, so these tests read the rendered pages: which tools a
// build lists, where each tile goes, what it is labelled, the "Featured" slot, the ItemList structured
// data, and that the page under the grid is intact. Since 2026-11-30 the home page is a neutral hub and
// the share card builder (the playground and its sections) is /tools/share-card-builder.
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { PLANS, formatCount } from '../../src/billing/plans';
import { FEATURES, isDeployBuild, renderSite, type Feature, type RenderedSite } from '../../scripts/build-site';
import { DEFAULT_FEATURED_TOOL, featuredTool, featuredToolFor, publishedTools, scriptSafeJson, toolItemListHtml, toolPagePath } from '../../scripts/tools-site';
import { TOOL_ICONS } from '../../site/tool-icons';
import { TOOLS, TOOL_CATEGORIES, TOOL_CHIPS, TOOL_LABELS, type Tool } from '../../site/tools.catalog';
import { OFFICE_PAGES, OFFICE_SITE_FEATURES, SIGNATURE_SITE_FEATURES, STAGING_ONLY_TOOLS } from './helpers/production-switches';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const NOW = new Date('2026-11-28T12:00:00Z');
const read = (file: string): string => readFileSync(join(ROOT, file), 'utf8');

/** The site settings of a deploy script in package.json, exactly as that script passes them to the build. */
function deployEnv(script: 'deploy:staging' | 'deploy:production'): Record<string, string> {
  const command = (JSON.parse(read('package.json')) as { scripts: Record<string, string> }).scripts[script] ?? '';
  const features = /\bSITE_FEATURES=([a-z,]+)/.exec(command)?.[1];
  const pdf = /\bSITE_PDF=(on|off)\b/.exec(command)?.[1];
  if (features === undefined || pdf === undefined) throw new Error(`package.json "${script}" no longer sets SITE_FEATURES and SITE_PDF`);
  // The build settings of "ai" (SITE_AI_INDEX, SITE_WEB_RISK, SITE_AI_FREE_PREVIEWS), where the script sets them:
  // deploy:production since deploy 3, and SITE_AI_FREE_PREVIEWS=on in deploy:staging.
  const settings = Object.fromEntries([...command.matchAll(/\b(SITE_AI_INDEX|SITE_WEB_RISK|SITE_AI_FREE_PREVIEWS)=(on|off)\b/g)].map((match) => [match[1]!, match[2]!]));
  return { SITE_FEATURES: features, SITE_PDF: pdf, ...settings };
}

const build = (env: Record<string, string>): RenderedSite => renderSite({ env, now: NOW });
const staging = build(deployEnv('deploy:staging'));
const production = build(deployEnv('deploy:production'));
/**
 * Production as deploy 2 of the rollout left it (Worker 269d8f7f): deploy:production without "ai" and its setting, and
 * without office files to PDF (in production since the ship of 2026-12-12) and the email signature tool (since the ship
 * of 2026-12-18).
 */
const beforeDeploy3Features = (): string =>
  deployEnv('deploy:production')
    .SITE_FEATURES!.split(',')
    .filter((feature) => feature !== 'ai' && ![...OFFICE_SITE_FEATURES, ...SIGNATURE_SITE_FEATURES].includes(feature as never))
    .join(',');
const beforeDeploy3 = build({ SITE_FEATURES: beforeDeploy3Features(), SITE_PDF: deployEnv('deploy:production').SITE_PDF! });
const plain = build({});
/** The four builds of the owner's spec of 2026-11-30, by the names of the before/after build folders. */
const VARIANTS: Array<[string, RenderedSite]> = [
  ['default', plain],
  ['staging', staging],
  ['prod-now', beforeDeploy3],
  ['prod-d3', production],
];

/**
 * Launched: indexed, or kept out of search engines only by the build setting SITE_AI_INDEX (the three
 * AI tool pages carry noindex until Ahmad approves indexing, but they work and get their tiles).
 */
const AI_TOOL_PAGES = [
  '/tools/og-image-generator',
  '/tools/bulk-blog-covers',
  '/tools/ai-qr-code-art',
  '/tools/roblox-thumbnail-maker',
  '/tools/fortnite-thumbnail-maker',
  '/tools/roblox-clothing-maker',
  '/tools/roblox-shirt-template',
];
/** The game pages of round 1 (2026-12-10): AI tools with no free preview, "Credits" in every build. */
const GAME_TOOLS = ['roblox-thumbnail-maker', 'fortnite-thumbnail-maker'];
/**
 * The Roblox clothing pages of round 2 (2026-12-10), both of "ai": the maker ("Credits") in the AI images column, after
 * the game pages, and the free page of blank templates ("Free") at the end of the Images & previews column.
 */
const CLOTHING_TOOL = 'roblox-clothing-maker';
const TEMPLATE_TOOL = 'roblox-shirt-template';
/**
 * The Roblox pants template tile (the owner, 2026-12-12: "make separate tab for roblox pants, and keep powerpoint pdf",
 * then "let both tabs point to same page that have shirts and pants"): a second tile of the free template page, right
 * after the shirt template's, opening that page at its pants template (#pants).
 */
const PANTS_TOOL = 'roblox-pants-template';
/** The one page under /tools/ with two tiles: the free template page, which has the shirt and the pants templates. */
const TWO_TILE_PAGE = '/tools/roblox-shirt-template';
/** The tiles a page under /tools/ must have: exactly one, its own, except the free template page (shirt and pants). */
const expectTilesOfPage = (printed: Tile[], url: string, message: string): void => {
  const found = printed.filter((tile) => tilePages(tile).includes(url)).map((tile) => tile.id);
  if (url === TWO_TILE_PAGE) expect(found, message).toEqual([TEMPLATE_TOOL, PANTS_TOOL]);
  else expect(found, message).toHaveLength(1);
};
/** Office files to PDF: one tile per file type since the owner's report of 2026-12-12 (one "Office to PDF" tile before). */
const OFFICE_TOOL_IDS = ['word-to-pdf', 'excel-to-pdf', 'powerpoint-to-pdf'];
const OFFICE_TOOLS = OFFICE_TOOL_IDS.map((id) => TOOLS.find((tool) => tool.id === id)).filter((tool): tool is Tool => tool !== undefined);
const launchedPage = (site: RenderedSite, entry: RenderedSite['pages'][number]): boolean => entry.indexed || (AI_TOOL_PAGES.includes(entry.url) && !site.settings['ai-index']);

const page = (site: RenderedSite, outPath: string): string => {
  const found = site.pages.find((entry) => entry.outPath === outPath);
  if (!found) throw new Error(`${outPath} is not built`);
  return found.html;
};
const home = (site: RenderedSite): string => page(site, 'index.html');
const stripTags = (html: string): string => html.replace(/<[^>]+>/g, '');

interface Tile {
  id: string;
  href: string;
  chip: string;
  free: boolean;
  search: string;
  name: string;
  description: string;
  label: string;
  shortLabel: string;
  html: string;
}

/** The "Featured" column of the grid, or '' when the page has none. */
const featuredColumn = (html: string): string => /<section class="tool-col" data-col="featured"[^>]*>[\s\S]*?<\/section>/.exec(html)?.[0] ?? '';

/** The tiles of the grid's groups, in order. The "Featured" column repeats one of them and is left out (featuredTiles()). */
function tiles(html: string): Tile[] {
  return parseTiles(html.replace(featuredColumn(html), ''));
}

/** The tile of the "Featured" column. */
const featuredTiles = (html: string): Tile[] => parseTiles(featuredColumn(html));

function parseTiles(html: string): Tile[] {
  return [...html.matchAll(/<a class="tool-tile" href="([^"]+)" data-tool="([^"]+)" data-chip="([^"]+)"( data-free)? data-search="([^"]*)">([\s\S]*?)<\/a>/g)].map((match) => {
    const inner = match[6] ?? '';
    const part = (pattern: RegExp): string => stripTags(pattern.exec(inner)?.[1] ?? '');
    return {
      href: match[1] ?? '',
      id: match[2] ?? '',
      chip: match[3] ?? '',
      free: match[4] !== undefined,
      search: match[5] ?? '',
      name: part(/<span class="tool-name">(?:<span class="tn-full">)?([^<]*)/),
      description: part(/<span class="tool-desc">([^<]*)<\/span>/),
      label: part(/<span class="tl-full">(.*?)<\/span><span class="tl-short"/),
      shortLabel: part(/<span class="tl-short" aria-hidden="true">(.*?)<\/span><\/span>$/),
      html: match[0],
    };
  });
}

const ids = (site: RenderedSite): string[] => tiles(home(site)).map((tile) => tile.id);
/** The pages a tile stands for: the page it links to and the other pages of the same tool (Tool.pages). */
const tilePages = (tile: Tile): string[] => [toolPagePath(tile.href), ...(TOOLS.find((tool) => tool.id === tile.id)?.pages ?? [])];
const featuresOf = (site: RenderedSite): Feature[] => FEATURES.filter((feature) => site.features[feature]);
/** Whether the home page prints a tile of the PDF & documents group ("pdf", or "localpdf" alone). */
const printsPdf = (site: RenderedSite): boolean => tiles(home(site)).some((tile) => tile.chip === 'pdf');
const LABEL_TEXTS = Object.values(TOOL_LABELS).map((label) => label.text);

describe('the tool catalogue', () => {
  it('has well-formed entries: unique ids, known columns, labels and icons, short names and one-line descriptions', () => {
    expect(new Set(TOOLS.map((tool) => tool.id)).size).toBe(TOOLS.length);
    for (const tool of TOOLS) {
      expect(tool.id, tool.id).toMatch(/^[a-z][a-z0-9-]*$/);
      expect(TOOL_CATEGORIES.map((category) => category.id), tool.id).toContain(tool.category);
      expect(Object.keys(TOOL_LABELS), tool.id).toContain(tool.label);
      expect(Object.keys(TOOL_ICONS), tool.id).toContain(tool.icon);
      expect(tool.name.length, tool.id).toBeLessThanOrEqual(22);
      // One line of a column at 1366 px, measured in a browser for the entries of today; 28 characters is the rule of the file's header.
      expect(tool.description.length, tool.id).toBeLessThanOrEqual(28);
      expect(tool.description, tool.id).not.toMatch(/[.!]$|\d/);
      if (tool.short !== undefined) expect(tool.short.length, tool.id).toBeLessThan(tool.name.length);
      expect((tool.short ?? tool.name).length, `${tool.id}: the name on phones`).toBeLessThanOrEqual(16);
      expect(tool.href, tool.id).toMatch(/^\/(tools|docs)\/[a-z0-9-]+(#[a-z-]+)?$/);
      for (const feature of tool.features) expect(FEATURES, tool.id).toContain(feature);
      expect(tool.keywords, tool.id).toBe(tool.keywords.toLowerCase().trim());
    }
    for (const category of TOOL_CATEGORIES) expect(TOOL_CHIPS.map((chip) => chip.id), category.id).toContain(category.chip);
  });

  it('draws every icon from plain shapes: no image, no text, nothing loaded, nothing that is a logo file', () => {
    for (const [id, svg] of Object.entries(TOOL_ICONS)) {
      expect(svg, id).toMatch(/^(<(rect|path|circle)\b[^>]*\/>)+$/);
      expect(svg, id).not.toMatch(/href|url\(|<image|<text|<use|style=/);
      for (const name of svg.matchAll(/class="([^"]+)"/g)) expect((name[1] ?? '').split(' ').every((part) => ['a', 'af', 'k'].includes(part)), id).toBe(true);
    }
    // One pictogram per tool: no two tools share one, except the three office tiles (one converter, a tile per file
    // type since the owner's report of 2026-12-12), which keep the pictogram of the one tile they replace, and the two
    // tiles of the free Roblox template page (shirt and pants, the owner's choice of 2026-12-12: "let both tabs point to
    // same page that have shirts and pants"; "no new icons"), and the two email tools (Email images, and the free
    // Email signature maker of 2026-12-16), which share "envelope": both are about email, and no new pictogram is drawn
    // for the signature tool (the named exception in the header of site/tools.catalog.ts).
    const SHARED: Record<string, string[]> = { convert: OFFICE_TOOLS.map((tool) => tool.id), 'shirt-template': [TEMPLATE_TOOL, PANTS_TOOL], envelope: ['email-images', 'email-signature'] };
    const users = (icon: string): string[] => TOOLS.filter((tool) => tool.icon === icon).map((tool) => tool.id);
    for (const icon of new Set(TOOLS.map((tool) => tool.icon))) {
      expect(users(icon), icon).toEqual(SHARED[icon] ?? [users(icon)[0]]);
    }
    for (const [icon, tools] of Object.entries(SHARED)) expect(users(icon), icon).toEqual(tools);
  });

  it('says "Roblox" in the name of every Roblox tool, on phones too (the owner\'s report of 2026-12-12: "I care that roblox name shows")', () => {
    const roblox = TOOLS.filter((tool) => /roblox/i.test(tool.name));
    expect(roblox.map((tool) => tool.id)).toEqual([TEMPLATE_TOOL, PANTS_TOOL, 'roblox-thumbnail-maker', CLOTHING_TOOL]);
    for (const tool of roblox) expect(tool.short ?? tool.name, tool.id).toMatch(/^Roblox /);
    expect(TOOLS.find((tool) => tool.id === TEMPLATE_TOOL)).toMatchObject({ name: 'Roblox shirt template', short: 'Roblox shirt' });
    expect(TOOLS.find((tool) => tool.id === PANTS_TOOL)).toMatchObject({ name: 'Roblox pants' });
    expect(TOOLS.find((tool) => tool.id === PANTS_TOOL)?.short).toBeUndefined();
    for (const site of [staging, production]) {
      const tile = tiles(home(site)).find((entry) => entry.id === TEMPLATE_TOOL);
      expect(tile?.html).toContain('<span class="tool-name"><span class="tn-full">Roblox shirt template</span><span class="tn-short" aria-hidden="true">Roblox shirt</span></span>');
      expect(tile?.html).not.toContain('Shirt template');
      const pants = tiles(home(site)).find((entry) => entry.id === PANTS_TOOL);
      expect(pants?.html).toContain('<span class="tool-name">Roblox pants</span>');
      expect(pants?.html).not.toContain('Pants template');
    }
  });

  it('has a Roblox pants template tile that opens the shirt template\'s page at its pants (the owner, 2026-12-12: "make separate tab for roblox pants, and keep powerpoint pdf", then "let both tabs point to same page that have shirts and pants")', () => {
    const shirt = TOOLS.find((tool) => tool.id === TEMPLATE_TOOL);
    const pants = TOOLS.find((tool) => tool.id === PANTS_TOOL);
    // The shirt tile and "PowerPoint PDF" as the owner approved them on 2026-12-12, unchanged.
    expect(shirt).toEqual({
      id: TEMPLATE_TOOL,
      name: 'Roblox shirt template',
      short: 'Roblox shirt',
      description: 'Blank shirt and pants PNGs',
      href: TWO_TILE_PAGE,
      category: 'images',
      label: 'free',
      features: ['ai'],
      keywords: 'roblox template shirt pants clothing 585x559 png blank download avatar classic',
      icon: 'shirt-template',
    });
    expect(TOOLS.find((tool) => tool.id === 'powerpoint-to-pdf')).toMatchObject({ name: 'PowerPoint to PDF', short: 'PowerPoint PDF' });
    // Same page, same column, label, feature, pictogram and description as the shirt tile (the page has both
    // templates); its own name, phone name, anchor and search words.
    expect(pants).toEqual({
      id: PANTS_TOOL,
      name: 'Roblox pants',
      description: shirt?.description,
      href: `${TWO_TILE_PAGE}#pants`,
      category: 'images',
      label: 'free',
      features: ['ai'],
      keywords: 'roblox pants template trousers legs clothing 585x559 png blank download avatar classic',
      icon: 'shirt-template',
    });
    // Right after the shirt tile, at the end of Images & previews.
    const images = TOOLS.filter((tool) => tool.category === 'images').map((tool) => tool.id);
    expect(images.slice(-2)).toEqual([TEMPLATE_TOOL, PANTS_TOOL]);
    for (const [name, site] of [['staging', staging], ['production', production]] as Array<[string, RenderedSite]>) {
      const printed = tiles(home(site));
      expect(printed.map((tile) => tile.id).indexOf(PANTS_TOOL), name).toBe(printed.map((tile) => tile.id).indexOf(TEMPLATE_TOOL) + 1);
      const tile = printed.find((entry) => entry.id === PANTS_TOOL);
      expect(tile?.html, name).toMatch(
        /^<a class="tool-tile" href="\/tools\/roblox-shirt-template#pants" data-tool="roblox-pants-template" data-chip="images" data-free data-search="[^"]*">/,
      );
      expect(tile?.html, name).toContain('<span class="tool-name">Roblox pants</span>');
      expect(tile?.html, name).toContain('<span class="tool-desc">Blank shirt and pants PNGs</span>');
      expect(tile, name).toMatchObject({ label: TOOL_LABELS.free.text, free: true });
      // The same pictogram as the shirt tile: no new icon.
      const icon = (html: string | undefined): string => /<svg class="tool-ico"[^>]*>([\s\S]*?)<\/svg>/.exec(html ?? '')?.[1] ?? '';
      expect(icon(tile?.html), name).toBe(TOOL_ICONS['shirt-template']);
      expect(icon(tile?.html), name).toBe(icon(printed.find((entry) => entry.id === TEMPLATE_TOOL)?.html));
      // The anchor is the pants template's figure on the page.
      expect(page(site, 'tools/roblox-shirt-template.html'), name).toMatch(/<figure class="ai-example" id="pants">\n<img src="\/assets\/img\/roblox\/pants-template\.png" /);
      expect(page(site, 'tools/roblox-shirt-template.html').match(/ id="pants"/g), name).toHaveLength(1);
    }
  });

  it('has one tile per office file type, where the one "Office to PDF" tile was (the owner\'s report of 2026-12-12: "office to pdf includes only word and not excel")', () => {
    expect(OFFICE_TOOLS.map(({ id, name, href }) => ({ id, name, href }))).toEqual([
      { id: 'word-to-pdf', name: 'Word to PDF', href: '/tools/word-to-pdf' },
      { id: 'excel-to-pdf', name: 'Excel to PDF', href: '/tools/excel-to-pdf' },
      { id: 'powerpoint-to-pdf', name: 'PowerPoint to PDF', href: '/tools/powerpoint-to-pdf' },
    ]);
    for (const tool of OFFICE_TOOLS) {
      expect(tool, tool.id).toMatchObject({ category: 'pdf', label: 'credits', features: ['office'], icon: 'convert' });
      expect(tool.pages, tool.id).toBeUndefined();
      expect(tool.keywords.split(' '), tool.id).toContain('office');
      // Each page is its own tile now, so each office page under /tools/ is the href of exactly one tool.
      expect(TOOLS.filter((entry) => [entry.href, ...(entry.pages ?? [])].includes(tool.href)).map((entry) => entry.id), tool.id).toEqual([tool.id]);
    }
    expect(TOOLS.map((tool) => tool.id)).not.toContain('office-to-pdf');
    expect(TOOLS.map((tool) => tool.name)).not.toContain('Office to PDF');
    // In the PDF & documents column, right after Merge PDF, where the old tile stood.
    const pdfColumn = TOOLS.filter((tool) => tool.category === 'pdf').map((tool) => tool.id);
    expect(pdfColumn.slice(pdfColumn.indexOf('merge-pdf'), pdfColumn.indexOf('merge-pdf') + 5)).toEqual(['merge-pdf', ...OFFICE_TOOLS.map((tool) => tool.id), 'image-to-pdf']);
    for (const [name, site] of [['staging', staging], ['production', production]] as Array<[string, RenderedSite]>) {
      const html = home(site);
      // Every tile that leads to an office page: one per page, in the PDF & documents column, in this order.
      const printed = tiles(html).filter((tile) => (OFFICE_PAGES as readonly string[]).includes(`${toolPagePath(tile.href).slice(1)}.html`));
      expect(printed.map(({ id, name: tileName, href, chip, label }) => ({ id, name: tileName, href, chip, label })), name).toEqual(
        OFFICE_TOOLS.map((tool) => ({ id: tool.id, name: tool.name, href: tool.href, chip: 'pdf', label: TOOL_LABELS.credits.text })),
      );
      expect(stripTags(html), name).not.toContain('Office to PDF');
      expect(html, name).not.toContain('office-to-pdf');
      const items = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)?.[1] ?? '';
      const listed = (JSON.parse(items) as { itemListElement: Array<{ name: string; url: string }> }).itemListElement;
      for (const tool of OFFICE_TOOLS) expect(listed.filter((item) => item.url === `${site.config.url}${tool.href}`).map((item) => item.name), `${name}: ${tool.id}`).toEqual([tool.name]);
    }
  });
});

describe('the home page with every feature of the staging build', () => {
  const html = home(staging);
  const all = tiles(html);

  it('lists every tool of the catalogue once, in the catalogue order of each column', () => {
    expect(featuresOf(staging)).toEqual([...FEATURES]);
    expect(all.map((tile) => tile.id).sort()).toEqual(TOOLS.map((tool) => tool.id).sort());
    for (const category of TOOL_CATEGORIES) {
      const column = new RegExp(`<section class="tool-col" data-col="${category.id}"[^>]*>([\\s\\S]*?)</section>`).exec(html)?.[1] ?? '';
      expect(tiles(column).map((tile) => tile.id), category.id).toEqual(TOOLS.filter((tool) => tool.category === category.id).map((tool) => tool.id));
    }
  });

  it('has exactly one tile for every built page under /tools/, and two for the free Roblox template page (shirt and pants)', () => {
    const toolPages = staging.pages.filter((entry) => entry.url.startsWith('/tools/')).map((entry) => entry.url);
    expect(toolPages.length).toBeGreaterThanOrEqual(11);
    expect(toolPages).toContain(TWO_TILE_PAGE);
    for (const url of toolPages) expectTilesOfPage(all, url, url);
  });

  it('prints each tile as one link with an icon, a name, a one-line description and a label from the allowed set', () => {
    for (const tile of all) {
      const tool = TOOLS.find((entry) => entry.id === tile.id) as Tool;
      expect(tile.name, tile.id).toBe(tool.name);
      expect(tile.description, tile.id).toBe(tool.description);
      expect(LABEL_TEXTS, tile.id).toContain(tile.label);
      expect(tile.label, tile.id).toBe(TOOL_LABELS[tool.label].text);
      expect(tile.shortLabel, tile.id).toBe(TOOL_LABELS[tool.label].short);
      expect(tile.free, tile.id).toBe(TOOL_LABELS[tool.label].free);
      expect(tile.html.match(/<svg class="tool-ico" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">/g), tile.id).toHaveLength(1);
      expect(tile.html, tile.id).not.toMatch(/<img|<a [\s\S]*<a /);
      if (tool.short !== undefined) expect(tile.html, tile.id).toContain(`<span class="tn-short" aria-hidden="true">${tool.short}</span>`);
    }
    // The three labels are all in use, so the legend explains nothing that is not on the page.
    expect(new Set(all.map((tile) => tile.label))).toEqual(new Set(LABEL_TEXTS));
  });

  it('counts the tiles on the column headings and the chips', () => {
    const headings = [...html.matchAll(/<h2 class="tool-col-head" id="tools-([a-z-]+)"><span class="tool-col-name">([^<]+)<\/span> <span class="tool-col-count">(\d+)</g)];
    expect(headings.map((match) => match[1])).toEqual(TOOL_CATEGORIES.map((category) => category.id));
    for (const [, id, , count] of headings) expect(Number(count), id).toBe(TOOLS.filter((tool) => tool.category === id).length);
    const chips = Object.fromEntries([...html.matchAll(/<button class="tool-chip" type="button" data-filter="([a-z]+)" aria-pressed="(true|false)" disabled>([^<]+) <span class="tool-chip-n">(\d+)</g)].map((match) => [match[1], { pressed: match[2], title: match[3], count: Number(match[4]) }]));
    expect(Object.keys(chips)).toEqual(['all', ...TOOL_CHIPS.map((chip) => chip.id), 'free']);
    expect(chips.all).toEqual({ pressed: 'true', title: 'All', count: all.length });
    for (const chip of TOOL_CHIPS) expect(chips[chip.id], chip.id).toEqual({ pressed: 'false', title: chip.title.replace(/&/g, '&amp;'), count: all.filter((tile) => tile.chip === chip.id).length });
    expect(chips.free).toEqual({ pressed: 'false', title: 'Free only', count: all.filter((tile) => tile.free).length });
    expect(TOOL_CHIPS.reduce((sum, chip) => sum + (chips[chip.id]?.count ?? 0), 0)).toBe(all.length);
  });

  it('agrees with the /tools hub: everything listed there as free has a tile that says it has a free page', () => {
    const hub = page(staging, 'tools.html');
    const main = hub.slice(hub.indexOf('<main'), hub.indexOf('</main>'));
    const listed = [...main.matchAll(/<dt><a href="([^"]+)">/g)].map((match) => match[1] ?? '');
    expect(listed.length).toBeGreaterThanOrEqual(12);
    for (const href of listed) {
      const tile = all.find((entry) => entry.href === href || tilePages(entry).includes(href));
      expect(tile, href).toBeDefined();
      expect(tile?.free, href).toBe(true);
    }
  });
});

describe("the home page's social image (owner's approval of 2026-12-01)", () => {
  // "Homepage social image: make a new hub image in the same style as the current one (no restyling), and keep the old
  // share-card image on /tools/share-card-builder." site/pages/index.html names og-home.png in its front matter
  // (`image:`); every other page keeps og.png, the image the site had before.
  const socialImages = (html: string): string[] => [...html.matchAll(/<meta (?:property="og:image"|name="twitter:image") content="([^"]*)">/g)].map((match) => match[1]!);

  it('is og-home.png on the home page and og.png on every other page, in the four builds', () => {
    for (const [name, site] of VARIANTS) {
      const origin = site.config.url;
      expect(socialImages(home(site)), name).toEqual([`${origin}/assets/img/og-home.png`, `${origin}/assets/img/og-home.png`]);
      expect(socialImages(page(site, 'tools/share-card-builder.html')), name).toEqual([`${origin}/assets/img/og.png`, `${origin}/assets/img/og.png`]);
      for (const entry of site.pages) {
        if (entry.outPath === 'index.html') continue;
        expect(socialImages(entry.html), `${name}: ${entry.outPath}`).toEqual([`${origin}/assets/img/og.png`, `${origin}/assets/img/og.png`]);
      }
    }
  });

  // What this test checks: both files are 1200x630 PNGs, og-home.png is not og.png's bytes, and the script holds
  // HOME_CARD's words. It does not re-render: comparing the committed PNGs with `render-samples.mjs --social <dir>` is a
  // manual step (README), as rendering needs wrangler.
  it('is a 1200x630 PNG in site/public other than og.png, and scripts/render-samples.mjs holds its words (the render compare is manual)', () => {
    const pngs = new Map<string, Buffer>();
    for (const file of ['og.png', 'og-home.png']) {
      const png = readFileSync(join(ROOT, 'site/public/assets/img', file));
      expect(png.subarray(0, 8).toString('hex'), file).toBe('89504e470d0a1a0a');
      expect(png.subarray(12, 16).toString('latin1'), file).toBe('IHDR');
      expect([png.readUInt32BE(16), png.readUInt32BE(20)], file).toEqual([1200, 630]);
      pngs.set(file, png);
    }
    // The owner kept the old share-card image for /tools/share-card-builder and asked for a new one for the hub.
    expect(pngs.get('og-home.png')!.equals(pngs.get('og.png')!)).toBe(false);
    const script = read('scripts/render-samples.mjs');
    expect(script).toContain("const SOCIAL_CARDS = { 'og.png': OG_CARD, 'og-home.png': HOME_CARD }");
    expect(script).toContain("title: 'Free and paid tools for images, PDFs and automation',");
    expect(script).toContain("description: 'Share cards, link previews, PDF tools, AI images and an API.',");
    expect(read('site/pages/index.html').split(/^---$/m)[1]).toMatch(/^image: \/assets\/img\/og-home\.png$/m);
  });
});

describe('every build', () => {
  const builds: Array<[string, RenderedSite]> = [
    ['staging', staging],
    ['production', production],
    ['no feature', plain],
    ...['pdf', 'pdf,batch', 'pdf,toolkit', 'linkcards', 'email', 'previews', 'integrations', 'apidocs', 'localpdf,apidocs', 'localpdf,toolkit,pdf', 'charts', 'ai'].map(
      (features): [string, RenderedSite] => [features, build({ SITE_FEATURES: features })],
    ),
  ];

  it('links each tile to a page the build publishes as launched, or to an anchor the home page has', () => {
    for (const [name, site] of builds) {
      const html = home(site);
      for (const tile of tiles(html)) {
        const [path, anchor] = tile.href.split('#') as [string, string | undefined];
        const target = site.pages.find((entry) => entry.url === path);
        expect(target, `${name}: ${tile.href}`).toBeDefined();
        // Indexed means launched: a docs page published only with its "not switched on yet" notice is noindex.
        // The AI tool pages are the exception: noindex while SITE_AI_INDEX is off, launched all the same.
        expect(target !== undefined && launchedPage(site, target), `${name}: ${tile.href}`).toBe(true);
        expect(target?.html, `${name}: ${tile.href}`).not.toContain('Not switched on yet');
        if (anchor !== undefined) expect(target?.html, `${name}: ${tile.href}`).toContain(` id="${anchor}"`);
      }
    }
  });

  it('has a tile for a tool exactly when its features are on, and one tile for every built /tools/ page (two for the free Roblox template page)', () => {
    for (const [name, site] of builds) {
      const expected = TOOLS.filter((tool) => tool.features.every((feature) => site.features[feature])).map((tool) => tool.id);
      expect(ids(site).sort(), name).toEqual(expected.sort());
      for (const entry of site.pages.filter((built) => built.url.startsWith('/tools/'))) expectTilesOfPage(tiles(home(site)), entry.url, `${name}: ${entry.url}`);
    }
  });

  it('prints no empty column and no chip without tiles, and counts what it prints', () => {
    for (const [name, site] of builds) {
      const html = home(site);
      const all = tiles(html);
      const columns = [...html.matchAll(/<section class="tool-col" data-col="([a-z-]+)" data-chip="([a-z]+)"[^>]*>([\s\S]*?)<\/section>/g)];
      // One more column than the groups: the "Featured" slot.
      expect(html, name).toContain(`<div class="tool-grid tool-grid-${columns.length + 1}" id="tool-grid">`);
      let seen = 0;
      for (const [, id, , inner] of columns) {
        const count = tiles(inner ?? '').length;
        expect(count, `${name}: ${id}`).toBeGreaterThan(0);
        expect(inner, `${name}: ${id}`).toContain(`<span class="tool-col-count">${count}<span class="visually-hidden"> ${count === 1 ? 'tool' : 'tools'}</span></span>`);
        seen += count;
      }
      expect(seen, name).toBe(all.length);
      expect(html, name).toContain(`data-filter="all" aria-pressed="true" disabled>All <span class="tool-chip-n">${all.length}<`);
      for (const [, , count] of html.matchAll(/data-filter="([a-z]+)"[^>]*>[^<]+<span class="tool-chip-n">(\d+)/g)) expect(Number(count), name).toBeGreaterThan(0);
    }
  });

  it('keeps one plain h1 that names no product, an h2 for each column, and the general sections with their ids, in order', () => {
    for (const [name, site] of builds) {
      const html = home(site);
      const h1 = [...html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g)].map((match) => match[1] ?? '');
      // PDFs are named only where a PDF tile is printed (the owner's line, in the builds that have them; SEO-0-5).
      expect(h1, name).toEqual([printsPdf(site) ? 'Free and paid tools for images, PDFs and automation' : 'Free and paid tools for images and automation']);
      expect(html.match(/<h2 class="tool-col-head"/g)?.length, name).toBe(html.match(/<section class="tool-col"/g)?.length);
      // The share card builder's sections moved to their own page; the home page keeps the general ones.
      expect(html.slice(html.indexOf('<main'), html.indexOf('</main>')), name).not.toContain('Turn every link into');
      const sectionIds = [...html.slice(html.indexOf('<main'), html.indexOf('</main>')).matchAll(/<(?:section|div)[^>]* id="([a-z-]+)"/g)].map((match) => match[1]);
      const kept = ['tools', 'pricing', 'counting', 'faq', 'contact'];
      expect(sectionIds.filter((id) => kept.includes(id ?? '')), name).toEqual(kept);
      for (const moved of ['playground', 'meta-tag', 'how-it-works', 'templates']) {
        expect(sectionIds, `${name}: ${moved}`).not.toContain(moved);
        expect(page(site, 'tools/share-card-builder.html'), `${name}: ${moved}`).toContain(` id="${moved}"`);
      }
      expect(html.indexOf('id="tool-grid"'), name).toBeLessThan(html.indexOf('id="pricing"'));
    }
  });
});

describe('the home page of the production build', () => {
  const html = home(production);

  it('is built with the features of package.json "deploy:production"', () => {
    // "whop" (GO-LIVE-WHOP.md step 4) changes the pricing cards' billing lines, not the tool grid. Deploy 1 of the
    // rollout (2026-11-30) adds linkcards, charts and integrations; deploy 2 (2026-11-30) pdf, batch, toolkit and email;
    // deploy 3 (2026-12-01) ai, with SITE_AI_INDEX=on and SITE_AI_FREE_PREVIEWS=off; the ship of 2026-12-12 office; the
    // ship of 2026-12-18 signature (the free email signature tool): every feature.
    expect(featuresOf(production)).toEqual(['pdf', 'batch', 'toolkit', 'linkcards', 'email', 'previews', 'integrations', 'localpdf', 'apidocs', 'charts', 'ai', 'whop', 'office', 'signature']);
    expect(featuresOf(beforeDeploy3)).toEqual(['pdf', 'batch', 'toolkit', 'linkcards', 'email', 'previews', 'integrations', 'localpdf', 'apidocs', 'charts', 'whop']);
    expect(production.settings).toEqual({ 'ai-index': true, webrisk: false, 'ai-free-previews': false });
    expect(staging.settings['ai-free-previews']).toBe(true);
  });

  it('labels the AI image tools "Credits" and leaves them out of "Free only" while it makes no free preview', () => {
    // Deploy 3 goes out without the Turnstile keys (SITE_AI_FREE_PREVIEWS=off): the AI image tools have no free page.
    const AI_TOOLS = ['og-image-generator', 'bulk-blog-covers', 'ai-qr-code-art'];
    const label = (site: RenderedSite, id: string): Tile | undefined => tiles(home(site)).find((tile) => tile.id === id);
    for (const id of AI_TOOLS) {
      expect(TOOLS.find((tool) => tool.id === id)?.freeNeeds, id).toBe('ai-free-previews');
      expect(label(production, id), id).toMatchObject({ label: TOOL_LABELS.credits.text, shortLabel: TOOL_LABELS.credits.short, free: false });
      expect(label(production, id)?.search, id).not.toContain('free');
      expect(label(staging, id), id).toMatchObject({ label: TOOL_LABELS.both.text, shortLabel: TOOL_LABELS.both.short, free: true });
    }
    // Every other tile is labelled as on staging, so "Free only" counts three tools fewer, and one fewer for each tile
    // only staging publishes (STAGING_ONLY_TOOLS: none since the ship of 2026-12-18, which put the free email signature
    // tool, staging's only from 2026-12-16, in production), which is left out of the comparison.
    const others = (site: RenderedSite): Tile[] => tiles(home(site)).filter((tile) => !AI_TOOLS.includes(tile.id) && !STAGING_ONLY_TOOLS.includes(tile.id));
    expect(others(production).map((tile) => [tile.id, tile.label, tile.free])).toEqual(others(staging).map((tile) => [tile.id, tile.label, tile.free]));
    const freeCount = (site: RenderedSite): number => Number(/data-filter="free"[^>]*>Free only <span class="tool-chip-n">(\d+)/.exec(home(site))?.[1]);
    expect(freeCount(production)).toBe(tiles(home(production)).filter((tile) => tile.free).length);
    for (const id of STAGING_ONLY_TOOLS) expect(label(staging, id), id).toMatchObject({ label: TOOL_LABELS.free.text, free: true });
    expect(freeCount(staging) - freeCount(production)).toBe(AI_TOOLS.length + STAGING_ONLY_TOOLS.length);
    // The legend says that the Free plan's monthly images do not pay for AI images; staging's legend is as before.
    const legend = stripTags(/<p class="tools-legend tools-legend-wide">(.*?)<\/p>/.exec(home(production))?.[1] ?? '').replace(/\s+/g, ' ');
    expect(legend).toContain(`Needs an account and uses the images of your plan: ${PLANS.free.name} includes ${formatCount(PLANS.free.monthlyImages)} a month, not for AI images.`);
    const narrow = stripTags(/<p class="tools-legend tools-legend-narrow">(.*?)<\/p>/.exec(home(production))?.[1] ?? '').replace(/\s+/g, ' ');
    expect(narrow).toContain(`credits, ${formatCount(PLANS.free.monthlyImages)} a month on ${PLANS.free.name}, not for AI images`);
    expect(home(staging)).not.toContain('not for AI images');
    expect(home(beforeDeploy3)).not.toContain('not for AI images');
  });

  it('lists every tool of staging since deploy 3, the three AI image tools in the AI images column, office files to PDF since the ship of 2026-12-12 and the email signature tool since the ship of 2026-12-18', () => {
    // Every tool staging lists: none is staging's only since the free email signature tool (site feature "signature",
    // staging's only from 2026-12-16) went to production on 2026-12-18 (STAGING_ONLY_TOOLS).
    expect(STAGING_ONLY_TOOLS).toEqual([]);
    expect(ids(production)).toEqual(ids(staging));
    expect(ids(production)).toEqual([
      'og-checker',
      'x-card-validator',
      'linkedin-post-preview',
      'slack-link-preview',
      'discord-embed-preview',
      'whatsapp-link-preview',
      'card-builder',
      'link-cards',
      'email-images',
      'chart-images',
      TEMPLATE_TOOL,
      PANTS_TOOL,
      'merge-pdf',
      ...OFFICE_TOOL_IDS,
      'image-to-pdf',
      'pdf-toolkit',
      'html-to-pdf',
      'invoice-generator',
      'certificate-generator',
      'bulk-documents',
      'email-signature',
      'og-image-generator',
      'bulk-blog-covers',
      'ai-qr-code-art',
      ...GAME_TOOLS,
      CLOTHING_TOOL,
      'api',
      'signed-urls',
      'workflows',
    ]);
    expect([...html.matchAll(/<section class="tool-col" data-col="([a-z-]+)"/g)].map((match) => match[1])).toEqual(['featured', 'images', 'pdf', 'ai', 'automation']);
  });

  it('listed, as deploy 2 left it, every tool of staging but the AI image tools', () => {
    expect(ids(beforeDeploy3)).toEqual([
      'og-checker',
      'x-card-validator',
      'linkedin-post-preview',
      'slack-link-preview',
      'discord-embed-preview',
      'whatsapp-link-preview',
      'card-builder',
      'link-cards',
      'email-images',
      'chart-images',
      'merge-pdf',
      'image-to-pdf',
      'pdf-toolkit',
      'html-to-pdf',
      'invoice-generator',
      'certificate-generator',
      'bulk-documents',
      'api',
      'signed-urls',
      'workflows',
    ]);
    // Without "ai" there is no AI images column and no AI images chip.
    const before = home(beforeDeploy3);
    expect([...before.matchAll(/<section class="tool-col" data-col="([a-z-]+)"/g)].map((match) => match[1])).toEqual(['featured', 'images', 'pdf', 'automation']);
    expect(before).not.toContain('data-filter="ai"');
    expect(before.slice(before.indexOf('<main'), before.indexOf('</main>'))).not.toMatch(/\bAI\b/);
  });

  it('has no tile for a tool whose feature is off: none since the ship of 2026-12-18 (the email signature tool was staging\'s only from 2026-12-16; office files to PDF were off before 2026-12-12); as deploy 2 left it, the AI image tools, office files to PDF and the email signature tool', () => {
    const offNow = TOOLS.filter((tool) => !tool.features.every((feature) => production.features[feature]));
    expect(offNow.map((tool) => tool.id)).toEqual([]);
    for (const tool of offNow) {
      expect(home(production), tool.id).not.toContain(`data-tool="${tool.id}"`);
      for (const href of [tool.href, ...(tool.pages ?? [])]) expect(home(production), tool.id).not.toContain(`href="${href}"`);
    }
    const off = TOOLS.filter((tool) => !tool.features.every((feature) => beforeDeploy3.features[feature]));
    // Deploy 1 turned on link-cards, chart-images and workflows; deploy 2 the PDF tools (HTML to PDF, the invoice and
    // certificate generators, behind "pdf" and PDF_ENABLED), bulk documents, the PDF toolkit and email images; deploy 3
    // the AI image tools; the ship of 2026-12-12 office files to PDF; the ship of 2026-12-18 the email signature tool.
    expect(off.map((tool) => tool.id).sort()).toEqual(['ai-qr-code-art', 'bulk-blog-covers', 'email-signature', 'fortnite-thumbnail-maker', ...OFFICE_TOOL_IDS, 'og-image-generator', CLOTHING_TOOL, TEMPLATE_TOOL, PANTS_TOOL, 'roblox-thumbnail-maker'].sort());
    const before = home(beforeDeploy3);
    for (const tool of off) {
      expect(before, tool.id).not.toContain(`data-tool="${tool.id}"`);
      expect(before.slice(before.indexOf('id="tool-grid"'), before.indexOf('id="tool-status"')), tool.id).not.toContain(`href="${tool.href}"`);
      // Production has every tool of deploy 3, office files to PDF since the ship of 2026-12-12 and the email signature
      // tool since the ship of 2026-12-18; not the tools that are staging's only (none now).
      if (!STAGING_ONLY_TOOLS.includes(tool.id)) expect(html, tool.id).toContain(`data-tool="${tool.id}"`);
    }
    // Since deploy 2, no docs page of production carries the "not switched on yet" notice: every docs page it builds
    // is launched (indexed, no notice), deploy 1's, deploy 2's and deploy 3's alike (/docs/ai-images: SITE_AI_INDEX=on).
    for (const path of ['/docs/bulk', '/docs/pdf-tools', '/docs/email-images', '/docs/pdf', '/docs/link-cards', '/docs/charts', '/docs/integrations', '/docs/ai-images']) {
      const docs = production.pages.find((entry) => entry.url === path);
      expect(docs?.html, path).not.toContain('Not switched on yet');
      expect(docs?.indexed, path).toBe(true);
    }
    expect(production.pages.filter((entry) => entry.html.includes('id="not-switched-on"')).map((entry) => entry.url)).toEqual([]);
  });

  it('would drop a tile whose page is missing, even with its feature on', () => {
    const everything = Object.fromEntries(FEATURES.map((feature) => [feature, true]));
    const launched = new Set(staging.pages.filter((entry) => launchedPage(staging, entry)).map((entry) => entry.url));
    expect(publishedTools(everything, launched).length).toBe(TOOLS.length);
    launched.delete('/docs/bulk');
    expect(publishedTools(everything, launched).map((tool) => tool.id)).not.toContain('bulk-documents');
    expect(publishedTools(everything, new Set()).length).toBe(0);
  });
});

describe('the top of the home page', () => {
  const source = read('site/pages/index.html');
  const html = home(staging);

  it('explains the labels in a legend with the plan numbers as tokens, never typed', () => {
    const top = source.slice(source.indexOf('<section class="tools"'), source.indexOf('<section class="section section-alt" id="pricing">'));
    // No typed number anywhere in the visible text above the grid.
    expect(stripTags(top)).not.toMatch(/\d/);
    const legends = [...top.matchAll(/<p class="tools-legend [a-z-]+">(.*)<\/p>/g)].map((match) => match[1] ?? '');
    expect(legends).toHaveLength(2);
    for (const legend of legends) {
      for (const id of Object.keys(TOOL_LABELS)) expect(legend).toContain(`[[> tool-label-${id}]]`);
      expect(legend).toContain('[[plan.free.images]]');
      expect(legend).toContain('[[plan.free.name]]');
    }
    const built = stripTags(/<p class="tools-legend tools-legend-wide">(.*?)<\/p>/.exec(html)?.[1] ?? '').replace(/\s+/g, ' ');
    expect(built).toBe(
      `FreeF No account, no cost. CreditsC Needs an account and uses the images of your plan: ${PLANS.free.name} includes ${formatCount(PLANS.free.monthlyImages)} a month. Free + creditsF+C A free page, plus an API that uses credits.`,
    );
  });

  it('prints the search box and the chips switched off, for the script to switch on, and hides them where scripts cannot run', () => {
    expect(html).toMatch(/<input class="input" id="tool-q" type="text"[^>]* aria-controls="tool-grid"[^>]* disabled>/);
    expect(html).toContain('<label class="visually-hidden" for="tool-q">Search the tools</label>');
    const chips = html.match(/<button class="tool-chip"[^>]*>/g) ?? [];
    expect(chips.length).toBeGreaterThan(2);
    for (const chip of chips) expect(chip).toMatch(/ aria-pressed="(true|false)" disabled>$/);
    expect(html).toContain('<p class="visually-hidden" id="tool-status" role="status"></p>');
    expect(html).toMatch(/<div class="tools-empty" id="tool-empty" hidden>/);
    const css = read('site/public/assets/css/site.css');
    expect(css).toMatch(/@media \(scripting: none\) \{\s*\.tools-search, \.tool-chips \{ display: none; \}/);
    expect(css).toContain('13 Home tools');
  });

  it('loads its script as a small file of its own and has no inline script, as the Content-Security-Policy requires', () => {
    expect(source).toMatch(/^scripts: pricing, tool-finder$/m);
    expect(html).toContain('<script type="module" src="/assets/js/tool-finder.js"></script>');
    // The one script element without src is the ItemList, a JSON-LD data block that is never executed.
    expect(html).not.toMatch(/<script(?![^>]*\ssrc=)(?![^>]*\stype="application\/ld\+json")[^>]*>/);
    expect(html.match(/<script(?![^>]*\ssrc=)[^>]*>/g)).toEqual(['<script type="application/ld+json">']);
    expect(read('site/public/_headers')).toMatch(/script-src 'self' /);
    // About 4 KB since the "Featured" slot and the forwarding of the share card builder's old anchors (2026-11-30).
    expect(statSync(join(ROOT, 'site/public/assets/js/tool-finder.js')).size).toBeLessThan(4608);
    expect(html.slice(html.indexOf('<section class="tools"'), html.indexOf('id="pricing"'))).not.toMatch(/ style="|<img/);
  });

  it('says in its title and description that the site is a set of tools, true for every build', () => {
    const localPdf = build({ SITE_FEATURES: 'localpdf,apidocs' });
    const deploy1Style = build({ SITE_FEATURES: 'previews,localpdf,apidocs,charts' });
    const builds = [staging, production, beforeDeploy3, plain, build({ SITE_FEATURES: 'ai' }), localPdf, deploy1Style];
    for (const site of builds) {
      const built = home(site);
      const name = featuresOf(site).join(',') || 'no feature';
      // The owner's title; "PDF" only where a PDF tile is printed: "pdf", or "localpdf" alone (SEO-0-5).
      const title = printsPdf(site) ? 'Link To Card - Share cards, image, PDF and automation tools' : 'Link To Card - Share cards, image and automation tools';
      expect(built, name).toContain(`<title>${title}</title>`);
      expect(built, name).toContain(`<meta property="og:title" content="${title}">`);
      const description = /<meta name="description" content="([^"]*)">/.exec(built)?.[1] ?? '';
      expect(built, name).toContain(`<meta property="og:description" content="${description}">`);
      expect(description, name).toMatch(/^Free and paid tools for share cards, link previews/);
      expect(description, name).toContain('and use the API.');
      // AI images only with "ai", PDFs only where a PDF tool prints; never a count, a rating or a user number.
      expect(description.includes('AI images'), name).toBe(site.features.ai);
      expect(description.includes('PDF'), name).toBe(printsPdf(site));
      // "make images and PDFs from HTML and CSS" is HTML to PDF, so only with "pdf".
      expect(description.includes('and PDFs from HTML and CSS'), name).toBe(site.features.pdf);
      if (description.includes('PDF')) expect(ids(site).some((id) => ['html-to-pdf', 'merge-pdf', 'image-to-pdf'].includes(id)), name).toBe(true);
      expect(description, name).not.toMatch(/\d|\brating|\breviews?\b|\busers\b|\bcustomers\b|\btrusted\b|\btestimonial/i);
      expect(description.length, name).toBeLessThanOrEqual(180);
    }
    expect(/<meta name="description" content="([^"]*)">/.exec(home(staging))?.[1]).toBe(
      'Free and paid tools for share cards, link previews, PDFs, AI images and automation: check how a link looks when shared, make images and PDFs from HTML and CSS, and use the API.',
    );
    // A build with Merge PDF and Image to PDF but not "pdf" names PDFs in its title, h1 and description (SEO-0-5).
    for (const site of [localPdf, deploy1Style]) {
      expect(printsPdf(site)).toBe(true);
      expect(home(site)).toContain('<title>Link To Card - Share cards, image, PDF and automation tools</title>');
      expect(home(site)).toContain('<h1>Free and paid tools for images, PDFs and automation</h1>');
    }
    expect(/<meta name="description" content="([^"]*)">/.exec(home(deploy1Style))?.[1]).toBe(
      'Free and paid tools for share cards, link previews, PDFs and automation: check how a link looks when shared, make images from HTML and CSS, and use the API.',
    );
    expect(/<meta name="description" content="([^"]*)">/.exec(home(beforeDeploy3))?.[1]).toBe(
      'Free and paid tools for share cards, link previews, PDFs and automation: check how a link looks when shared, make images and PDFs from HTML and CSS, and use the API.',
    );
  });
});

describe('tool-finder.js', () => {
  type Finder = {
    searchWords(text: string): string[];
    matches(tile: { chip: string; free: boolean; search: string }, state: { chip: string; free: boolean; words: string[] }): boolean;
    statusText(shown: number, total: number): string;
  };
  const load = async (): Promise<Finder> => (await import(pathToFileURL(join(ROOT, 'site/public/assets/js/tool-finder.js')).href)) as Finder;
  const all = tiles(home(staging));
  const found = (finder: Finder, query: string, chip = 'all', free = false): string[] =>
    all.filter((tile) => finder.matches(tile, { chip, free, words: finder.searchWords(query) })).map((tile) => tile.id);

  it('finds a tool by its name, its short name, its description and its keywords', async () => {
    const finder = await load();
    for (const tool of TOOLS) {
      expect(found(finder, tool.name), tool.name).toContain(tool.id);
      expect(found(finder, tool.description), tool.description).toContain(tool.id);
      if (tool.short !== undefined) expect(found(finder, tool.short), tool.short).toContain(tool.id);
      expect(found(finder, tool.keywords.split(' ')[0] ?? ''), tool.id).toContain(tool.id);
    }
    expect(found(finder, '  JOIN   pdfs ')).toEqual(['merge-pdf']);
    expect(found(finder, 'merge pdf')).toEqual(['merge-pdf', 'pdf-toolkit', 'bulk-documents']);
    expect(found(finder, 'twitter')).toEqual(['og-checker', 'x-card-validator', 'card-builder']);
    expect(found(finder, 'a link’s look')).toEqual(found(finder, "a link's look"));
    expect(found(finder, 'zapier, make')).toEqual(['workflows']);
    // Office files to PDF, a tile per file type (the owner's report of 2026-12-12): each finds its own.
    expect(found(finder, 'office')).toEqual(OFFICE_TOOL_IDS);
    expect(found(finder, 'office pdf', 'pdf')).toEqual(OFFICE_TOOL_IDS);
    expect(found(finder, 'docx')).toEqual(['word-to-pdf']);
    expect(found(finder, 'excel')).toEqual(['excel-to-pdf']);
    expect(found(finder, 'xlsx')).toEqual(['excel-to-pdf']);
    expect(found(finder, 'excel spreadsheet')).toEqual(['excel-to-pdf']);
    expect(found(finder, 'pptx')).toEqual(['powerpoint-to-pdf']);
    expect(found(finder, 'powerpoint presentation')).toEqual(['powerpoint-to-pdf']);
    expect(found(finder, 'slides')).toEqual(['powerpoint-to-pdf']);
    // The Roblox pants template (the owner's choice of 2026-12-12): "pants" finds it, beside the shirt template (whose
    // page has both) and the clothing maker; its own words find it alone.
    expect(found(finder, 'pants')).toEqual([TEMPLATE_TOOL, PANTS_TOOL, CLOTHING_TOOL]);
    expect(found(finder, 'roblox pants')).toEqual([TEMPLATE_TOOL, PANTS_TOOL, CLOTHING_TOOL]);
    expect(found(finder, 'pants template', 'images')).toEqual([TEMPLATE_TOOL, PANTS_TOOL]);
    expect(found(finder, 'roblox pants template')).toEqual([TEMPLATE_TOOL, PANTS_TOOL, CLOTHING_TOOL]);
    expect(found(finder, 'trousers')).toEqual([PANTS_TOOL]);
    expect(found(finder, 'pants', 'all', true)).toEqual([TEMPLATE_TOOL, PANTS_TOOL]);
    expect(found(finder, 'no such tool')).toEqual([]);
    expect(found(finder, '')).toHaveLength(all.length);
  });

  it('filters by chip and by "Free only", together with the words', async () => {
    const finder = await load();
    expect(found(finder, '', 'pdf')).toEqual(TOOLS.filter((tool) => tool.category === 'pdf').map((tool) => tool.id));
    expect(found(finder, '', 'ai')).toEqual(['og-image-generator', 'bulk-blog-covers', 'ai-qr-code-art', ...GAME_TOOLS, CLOTHING_TOOL]);
    expect(found(finder, '', 'images')).toEqual(TOOLS.filter((tool) => tool.category === 'images').map((tool) => tool.id));
    expect(found(finder, '', 'all', true)).toEqual(TOOLS.filter((tool) => TOOL_LABELS[tool.label].free).map((tool) => tool.id));
    expect(found(finder, '', 'automation', true)).toEqual([]);
    expect(found(finder, 'invoice', 'pdf', true)).toEqual(['invoice-generator']);
  });

  it('words the live region for all, some and none', async () => {
    const { statusText } = await load();
    expect(statusText(19, 19)).toBe('All 19 tools shown.');
    expect(statusText(7, 19)).toBe('7 of 19 tools shown.');
    expect(statusText(0, 19)).toBe('No tool matches.');
  });

  it('hides the "Featured" column while a search or a chip is active and counts each tool once, on the built staging page (BEHAVIOUR-0-2)', async () => {
    // A small stand-in for the DOM: the grid, its columns and tiles, and the chips, parsed from the built page. Its
    // selectors know classes, [attr] and :not([attr]) joined by spaces, and throw on anything else.
    const decode = (text: string): string => text.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
    class Node {
      hidden = false;
      value = '';
      textContent = '';
      disabled = true;
      children: Node[] = [];
      parent: Node | undefined;
      listeners: Record<string, Array<(event?: unknown) => void>> = {};
      constructor(readonly classes: string[], readonly attrs: Record<string, string>) {}
      get dataset(): Record<string, string> {
        return Object.fromEntries(Object.entries(this.attrs).filter(([name]) => name.startsWith('data-')).map(([name, value]) => [name.slice(5), value]));
      }
      hasAttribute(name: string): boolean {
        return name === 'hidden' ? this.hidden : name in this.attrs;
      }
      setAttribute(name: string, value: string): void {
        this.attrs[name] = value;
      }
      addEventListener(type: string, listener: (event?: unknown) => void): void {
        (this.listeners[type] ??= []).push(listener);
      }
      fire(type: string): void {
        for (const listener of this.listeners[type] ?? []) listener({ key: '', target: this });
      }
      add(child: Node): Node {
        child.parent = this;
        this.children.push(child);
        return child;
      }
      all(): Node[] {
        return this.children.flatMap((child) => [child, ...child.all()]);
      }
      is(compound: string): boolean {
        let rest = compound;
        let ok = true;
        while (rest !== '') {
          const part = /^(?:\.([a-z-]+)|\[([a-z-]+)\]|:not\(\[([a-z-]+)\]\))/.exec(rest);
          if (!part) throw new Error(`the stand-in DOM does not know the selector "${compound}"`);
          if (part[1] !== undefined) ok &&= this.classes.includes(part[1]);
          if (part[2] !== undefined) ok &&= this.hasAttribute(part[2]);
          if (part[3] !== undefined) ok &&= !this.hasAttribute(part[3]);
          rest = rest.slice(part[0].length);
        }
        return ok;
      }
      matches(selector: string): boolean {
        const parts = selector.trim().split(/\s+/);
        if (!this.is(parts.pop() ?? '')) return false;
        let at = this.parent;
        while (parts.length > 0 && at) {
          if (at.is(parts[parts.length - 1] ?? '')) parts.pop();
          at = at.parent;
        }
        return parts.length === 0;
      }
      querySelectorAll(selector: string): Node[] {
        return this.all().filter((node) => node.matches(selector));
      }
      querySelector(selector: string): Node | null {
        return this.querySelectorAll(selector)[0] ?? null;
      }
    }
    const attrsOf = (tag: string): Record<string, string> =>
      Object.fromEntries([...tag.matchAll(/\s([a-z-]+)(?:="([^"]*)")?/g)].map((match) => [match[1]!, decode(match[2] ?? '')]));
    const html = home(staging);
    const grid = new Node(['tool-grid'], { id: 'tool-grid' });
    for (const [section, open] of html.matchAll(/(<section class="tool-col"[^>]*>)[\s\S]*?<\/section>/g)) {
      const column = grid.add(new Node(['tool-col'], attrsOf(open!)));
      for (const [tag] of section.matchAll(/<a class="tool-tile"[^>]*>/g)) column.add(new Node(['tool-tile'], attrsOf(tag)));
    }
    const chipNodes = [...html.matchAll(/<button class="tool-chip"[^>]*>/g)].map(([tag]) => new Node(['tool-chip'], attrsOf(tag)));
    const input = new Node([], { id: 'tool-q' });
    const status = new Node([], { id: 'tool-status' });
    const empty = new Node([], { id: 'tool-empty' });
    const byId: Record<string, Node> = { 'tool-grid': grid, 'tool-q': input, 'tool-status': status, 'tool-empty': empty };
    const doc = {
      getElementById: (id: string) => byId[id] ?? null,
      querySelectorAll: (selector: string) => (selector === '.tool-chip' ? chipNodes : (() => { throw new Error(selector); })()),
      addEventListener: () => undefined,
    };
    const { start } = (await load()) as Finder & { start(doc: unknown): void };
    start(doc);
    expect(input.disabled).toBe(false);

    const featured = grid.querySelector('[data-featured]')!;
    const featuredIds = featured.querySelectorAll('.tool-tile').map((tile) => tile.attrs['data-tool']);
    expect(featuredIds).toHaveLength(1);
    expect(all.map((tile) => tile.id)).toContain(featuredIds[0]);
    const visible = (): string[] =>
      grid.querySelectorAll('.tool-tile').filter((tile) => !tile.hidden && !tile.parent!.hidden).map((tile) => tile.attrs['data-tool']!);
    const type = (text: string): void => {
      input.value = text;
      input.fire('input');
    };
    const click = (filter: string): void => chipNodes.find((chip) => chip.attrs['data-filter'] === filter)!.fire('click');
    const total = all.length;
    expect(total).toBe(TOOLS.length);

    type('card');
    expect(featured.hidden).toBe(true);
    expect(visible()).toEqual(found(await load(), 'card'));
    expect(new Set(visible()).size).toBe(visible().length);
    expect(visible()).toContain('card-builder');
    expect(status.textContent).toBe(`${visible().length} of ${total} tools shown.`);

    type('zz-no-such-tool');
    expect(featured.hidden).toBe(true);
    expect(visible()).toEqual([]);
    expect(empty.hidden).toBe(false);
    expect(status.textContent).toBe('No tool matches.');

    // No filter: the "Featured" column is back, and the live region counts each tool once.
    type('');
    expect(featured.hidden).toBe(false);
    expect(visible()).toHaveLength(total + 1);
    expect(status.textContent).toBe(`All ${total} tools shown.`);

    for (const filter of ['images', 'pdf', 'ai', 'automation', 'free']) {
      click(filter);
      expect(featured.hidden, filter).toBe(true);
      expect(new Set(visible()).size, filter).toBe(visible().length);
      click(filter); // pressed again: back to every tool
      expect(featured.hidden, filter).toBe(false);
    }
  });
});

describe('the home page as a neutral hub (owner spec of 2026-11-30)', () => {
  const temp = mkdtempSync(join(tmpdir(), 'ltc-home-'));
  afterAll(() => rmSync(temp, { recursive: true, force: true }));
  /** The repository's site with "featuredTool" set to `featured` in site.config.json (undefined: the key left out). */
  const withFeatured = (featured: string | undefined, env: Record<string, string>): RenderedSite => {
    const siteDir = join(temp, `site-${featured ?? 'none'}-${Math.random().toString(36).slice(2, 8)}`);
    mkdirSync(siteDir, { recursive: true });
    for (const part of ['layouts', 'partials', 'pages']) cpSync(join(ROOT, 'site', part), join(siteDir, part), { recursive: true });
    symlinkSync(join(ROOT, 'site/public'), join(siteDir, 'public'));
    const { featuredTool: _repository, ...config } = JSON.parse(read('site/site.config.json')) as Record<string, string>;
    writeFileSync(join(siteDir, 'site.config.json'), JSON.stringify(featured === undefined ? config : { ...config, featuredTool: featured }));
    return renderSite({ siteDir, contentDir: join(ROOT, 'site/content'), env, now: NOW });
  };
  const itemList = (html: string): { '@context': string; '@type': string; name: string; itemListElement: Array<{ '@type': string; position: number; name: string; url: string }> } => {
    const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    expect(blocks).toHaveLength(1);
    return JSON.parse(blocks[0]?.[1] ?? '');
  };

  describe('the "Featured" slot', () => {
    it('features the tool of site.config.json (the Share card builder by default), as the first column, with the same tile and a column heading of the same style', () => {
      expect(DEFAULT_FEATURED_TOOL).toBe('card-builder');
      // The owner's value, whatever it is: switching it is an edit of site.config.json alone, which keeps this green.
      const configured = (JSON.parse(read('site/site.config.json')) as { featuredTool?: string }).featuredTool ?? DEFAULT_FEATURED_TOOL;
      for (const [name, site] of VARIANTS) {
        // A build that does not list it (only a build that is not a deploy build gets this far) shows the default.
        const expected = ids(site).includes(configured) ? configured : DEFAULT_FEATURED_TOOL;
        const html = home(site);
        const column = featuredColumn(html);
        expect(column, name).toMatch(/^<section class="tool-col" data-col="featured" data-featured aria-labelledby="tools-featured">\n<h2 class="tool-col-head" id="tools-featured"><span class="tool-col-name">Featured<\/span><\/h2>\n<a class="tool-tile" /);
        // The first column of the grid, right after the grid opens.
        expect(html.indexOf(column), name).toBe(html.indexOf('<div class="tool-grid') + /<div class="tool-grid[^>]*>\n/.exec(html)![0].length);
        const [featured, ...more] = featuredTiles(html);
        expect(more, name).toEqual([]);
        expect(featured?.id, name).toBe(expected);
        // Byte for byte the tile of its own column, which keeps it: same markup, same classes, same size.
        const own = tiles(html).filter((tile) => tile.id === expected);
        expect(own, name).toHaveLength(1);
        expect(featured?.html, name).toBe(own[0]?.html);
        if (expected === 'card-builder') expect(featured?.href, name).toBe('/tools/share-card-builder#playground');
        // Not counted on any chip or column: "All" counts each tool once.
        expect(html, name).toContain(`data-filter="all" aria-pressed="true" disabled>All <span class="tool-chip-n">${tiles(html).length}<`);
      }
    });

    it('features the email signature maker in both deploy builds (the owner, 2026-12-18: "Make the signature the featured tool"); the plain build, which does not list it, shows card-builder and says so', () => {
      expect((JSON.parse(read('site/site.config.json')) as { featuredTool?: string }).featuredTool).toBe('email-signature');
      // The default of a site.config.json without the key, and the fallback of a build that does not list the tool.
      expect(DEFAULT_FEATURED_TOOL).toBe('card-builder');
      for (const [name, site] of [['deploy:staging', staging], ['deploy:production', production]] as const) {
        const html = home(site);
        const [featured, ...more] = featuredTiles(html);
        expect(more, name).toEqual([]);
        expect(featured?.id, name).toBe('email-signature');
        expect(featured?.href, name).toBe('/tools/email-signature-generator');
        expect(featuredColumn(html), name).toContain('<span class="tn-full">Email signature maker</span>');
        // Nothing else in the grid changes: with card-builder featured instead, the page differs only in that column.
        const before = home(withFeatured('card-builder', deployEnv(name)));
        expect(featuredTiles(before).map((tile) => tile.id), name).toEqual(['card-builder']);
        expect(html.replace(featuredColumn(html), ''), name).toBe(before.replace(featuredColumn(before), ''));
        expect(tiles(html), name).toEqual(tiles(before));
      }
      // The plain build (npm run build:site, npm test, npm run dev): no "signature" feature, so card-builder, with the note.
      expect(plain.features.signature).toBe(false);
      expect(featuredTiles(home(plain)).map((tile) => tile.id)).toEqual(['card-builder']);
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      try {
        expect(featuredTiles(home(build({}))).map((tile) => tile.id)).toEqual(['card-builder']);
        expect(warn.mock.calls.map((call) => String(call[0]))).toEqual([
          'Note: site/site.config.json: "featuredTool" is "email-signature", a tool this build does not list. This is not a deploy build (its features are not those of deploy:staging or deploy:production in package.json), so its "Featured" slot shows "card-builder". A deploy build that does not list "email-signature" stops.',
        ]);
      } finally {
        warn.mockRestore();
      }
    });

    it('can feature any tool the build lists, chosen by site.config.json alone', () => {
      const site = withFeatured('merge-pdf', deployEnv('deploy:staging'));
      const html = home(site);
      expect(featuredTiles(html).map((tile) => tile.id)).toEqual(['merge-pdf']);
      expect(tiles(html).map((tile) => tile.id)).toEqual(ids(staging));
      expect(itemList(html)).toEqual(itemList(home(staging)));
      // Left out of site.config.json, the default.
      expect(featuredTiles(home(withFeatured(undefined, {}))).map((tile) => tile.id)).toEqual(['card-builder']);
      // An AI tool in a build with "ai".
      expect(featuredTiles(home(withFeatured('ai-qr-code-art', deployEnv('deploy:staging')))).map((tile) => tile.id)).toEqual(['ai-qr-code-art']);
    });

    it('stops every build for an id that is no tool, and a deploy build for a tool it does not list', () => {
      expect(() => withFeatured('no-such-tool', deployEnv('deploy:staging'))).toThrow(/"featuredTool" is "no-such-tool", which is not the id of any tool in site\/tools\.catalog\.ts/);
      expect(() => withFeatured('no-such-tool', {})).toThrow(/"featuredTool" is "no-such-tool", which is not the id of any tool in site\/tools\.catalog\.ts/);
      expect(() => withFeatured('', deployEnv('deploy:staging'))).toThrow(/"featuredTool" must be the id of a tool/);
      // The same rule as a function.
      const listed = publishedTools({ previews: true }, new Set(['/tools/og-checker', '/tools/x-card-validator']));
      expect(featuredTool(listed, 'og-checker').id).toBe('og-checker');
      expect(() => featuredTool(listed, 'card-builder')).toThrow(/a tool this build does not list/);
      expect(() => featuredTool(listed, 'nope')).toThrow(/not the id of any tool/);
      // A deploy build stops on a tool it does not list: an AI tool in production as deploy 2 left it, had
      // deploy:production still built that (isDeployBuild() reads the feature set from package.json).
      const prodNowFeatures = { previews: true, localpdf: true, apidocs: true, whop: true, linkcards: true, charts: true, integrations: true, pdf: true, batch: true, toolkit: true, email: true };
      const deploy2Scripts = { 'deploy:production': 'tsx scripts/deploy3-guard.ts && npm run check:golive && SITE_FEATURES=previews,localpdf,apidocs,whop,linkcards,charts,integrations,pdf,batch,toolkit,email SITE_PDF=on npm run build:site && wrangler deploy --env production' };
      expect(isDeployBuild(prodNowFeatures, deploy2Scripts)).toBe(true);
      const prodNowTools = publishedTools(prodNowFeatures, new Set(TOOLS.map((tool) => toolPagePath(tool.href))));
      const notes: string[] = [];
      expect(() => featuredToolFor(prodNowTools, 'og-image-generator', true, (note) => notes.push(note))).toThrow(/"featuredTool" is "og-image-generator", a tool this build does not list/);
      expect(featuredToolFor(prodNowTools, 'slack-link-preview', true, (note) => notes.push(note)).id).toBe('slack-link-preview');
      expect(notes).toEqual([]);
    });

    it('in a build that is not a deploy build, shows the default for a tool that build does not list, and says so (BEHAVIOUR-0-1)', () => {
      const scripts = (JSON.parse(read('package.json')) as { scripts: Record<string, string> }).scripts;
      // The deploy builds are the feature sets of deploy:staging and deploy:production; the plain build of npm run dev,
      // npm test, npm run smoke and check:golive, and production as deploy 2 left it, are not.
      expect(isDeployBuild(staging.features, scripts)).toBe(true);
      expect(isDeployBuild(production.features, scripts)).toBe(true);
      expect(isDeployBuild(plain.features, scripts)).toBe(false);
      expect(isDeployBuild(beforeDeploy3.features, scripts)).toBe(false);
      expect(isDeployBuild({ ...staging.features, ai: false }, scripts)).toBe(false);
      expect(isDeployBuild(staging.features, {})).toBe(false);
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      try {
        // The plain build does not list the Slack link preview, which every deploy build lists.
        expect(ids(plain)).not.toContain('slack-link-preview');
        expect(featuredTiles(home(withFeatured('slack-link-preview', {}))).map((tile) => tile.id)).toEqual(['card-builder']);
        expect(featuredTiles(home(withFeatured('og-image-generator', { SITE_FEATURES: beforeDeploy3Features(), SITE_PDF: 'on' }))).map((tile) => tile.id)).toEqual(['card-builder']);
        expect(warn.mock.calls.map((call) => String(call[0]))).toEqual([
          'Note: site/site.config.json: "featuredTool" is "slack-link-preview", a tool this build does not list. This is not a deploy build (its features are not those of deploy:staging or deploy:production in package.json), so its "Featured" slot shows "card-builder". A deploy build that does not list "slack-link-preview" stops.',
          'Note: site/site.config.json: "featuredTool" is "og-image-generator", a tool this build does not list. This is not a deploy build (its features are not those of deploy:staging or deploy:production in package.json), so its "Featured" slot shows "card-builder". A deploy build that does not list "og-image-generator" stops.',
        ]);
        warn.mockClear();
        // Both deploy builds feature it, and say nothing.
        for (const script of ['deploy:staging', 'deploy:production'] as const) {
          expect(featuredTiles(home(withFeatured('slack-link-preview', deployEnv(script)))).map((tile) => tile.id), script).toEqual(['slack-link-preview']);
        }
        expect(warn).not.toHaveBeenCalled();
      } finally {
        warn.mockRestore();
      }
    });

    it("leaves npm run build:site and check:golive green when site.config.json features a tool only the deploy builds list, and the deploy builds feature it (BEHAVIOUR-0-1)", () => {
      // A copy of the project whose site.config.json features the Slack link preview: scripts/ copied (build-site.ts finds
      // the project from its own path), site/ with every entry linked but site.config.json and dist, the rest linked.
      const project = join(temp, `project-${Math.random().toString(36).slice(2, 8)}`);
      mkdirSync(join(project, 'scripts'), { recursive: true });
      mkdirSync(join(project, 'site'));
      for (const entry of readdirSync(ROOT)) if (!['scripts', 'site'].includes(entry)) symlinkSync(join(ROOT, entry), join(project, entry));
      for (const entry of readdirSync(join(ROOT, 'scripts'), { withFileTypes: true })) if (entry.isFile()) cpSync(join(ROOT, 'scripts', entry.name), join(project, 'scripts', entry.name));
      for (const entry of readdirSync(join(ROOT, 'site'))) if (!['site.config.json', 'dist'].includes(entry)) symlinkSync(join(ROOT, 'site', entry), join(project, 'site', entry));
      const config = (featured: string): void =>
        writeFileSync(join(project, 'site/site.config.json'), JSON.stringify({ ...JSON.parse(read('site/site.config.json')), featuredTool: featured }, null, 2));
      const run = (args: string[], env: Record<string, string>): { status: number | null; output: string } => {
        const result = spawnSync(process.execPath, [join(ROOT, 'node_modules/tsx/dist/cli.mjs'), 'scripts/build-site.ts', ...args], {
          cwd: project,
          encoding: 'utf8',
          env: { ...process.env, SITE_LEGAL_NAME: '', SITE_LEGAL_ADDRESS: '', SITE_LEGAL_LOCALITY: '', SITE_URL: '', SITE_PDF: '', SITE_FEATURES: '', SITE_AI_INDEX: '', SITE_WEB_RISK: '', SITE_AI_FREE_PREVIEWS: '', ...env },
        });
        return { status: result.status, output: `${result.stdout}${result.stderr}` };
      };
      const featuredOf = (): string | undefined => /data-col="featured"[^>]*>\n<h2[^\n]*\n<a class="tool-tile" href="[^"]*" data-tool="([a-z0-9-]+)"/.exec(readFileSync(join(project, 'site/dist/index.html'), 'utf8'))?.[1];
      config('slack-link-preview');
      // The plain build (npm run build:site, the first step of npm test, npm run dev and npm run smoke).
      const plainBuild = run([], {});
      expect(plainBuild.status, plainBuild.output).toBe(0);
      expect(plainBuild.output).toContain('"featuredTool" is "slack-link-preview", a tool this build does not list. This is not a deploy build');
      expect(featuredOf()).toBe('card-builder');
      // check:golive, as deploy:production runs it (no SITE_FEATURES), with no deploy 3 variable (the hold is out since deploy 3).
      const golive = run(['--check-golive'], {});
      expect(golive.status, golive.output).toBe(0);
      expect(golive.output).toContain('Go-live check passed');
      // The deploy builds feature it.
      for (const script of ['deploy:staging', 'deploy:production'] as const) {
        const deployed = run([], deployEnv(script));
        expect(deployed.status, `${script}: ${deployed.output}`).toBe(0);
        expect(deployed.output, script).not.toContain('featuredTool');
        expect(featuredOf(), script).toBe('slack-link-preview');
      }
      // A typo still stops every build.
      config('slack-link-previw');
      const typo = run([], {});
      expect(typo.status).toBe(1);
      expect(typo.output).toContain('"featuredTool" is "slack-link-previw", which is not the id of any tool in site/tools.catalog.ts');
    });
  });

  describe('the ItemList structured data', () => {
    it('lists exactly the tiles of the grid, in order, each page once, with absolute URLs', () => {
      for (const [name, site] of [...VARIANTS, ['ai', build({ SITE_FEATURES: 'ai' })] as [string, RenderedSite]]) {
        const html = home(site);
        const list = itemList(html);
        expect(list['@context'], name).toBe('https://schema.org');
        expect(list['@type'], name).toBe('ItemList');
        expect(list.name, name).toBe('Link To Card tools');
        const grid = tiles(html);
        // Each page once (a ListItem's url names the page: no two the same). The one page with two tiles is the free
        // Roblox template page, listed by the first of them (the shirt template); the pants tile's #pants is the same page.
        const firstOfPage = grid.filter((tile, index) => grid.findIndex((other) => toolPagePath(other.href) === toolPagePath(tile.href)) === index);
        expect(grid.filter((tile) => !firstOfPage.includes(tile)).map((tile) => tile.id), name).toEqual(site.features.ai ? [PANTS_TOOL] : []);
        expect(list.itemListElement, name).toEqual(
          firstOfPage.map((tile, index) => ({ '@type': 'ListItem', position: index + 1, name: TOOLS.find((tool) => tool.id === tile.id)?.name, url: `${site.config.url}${toolPagePath(tile.href)}` })),
        );
        expect(new Set(list.itemListElement.map((item) => item.url)).size, name).toBe(list.itemListElement.length);
        expect(list.itemListElement.length, name).toBe(grid.length - (site.features.ai ? 1 : 0));
        for (const item of list.itemListElement) {
          expect(new URL(item.url).origin, name).toBe(site.config.url);
          // Each url is the canonical address of the page it names: no fragment, no query.
          expect(item.url, name).not.toMatch(/[#?]/);
          const path = new URL(item.url).pathname;
          expect(page(site, `${path.slice(1)}.html`), `${name}: ${path}`).toContain(`<link rel="canonical" href="${item.url}">`);
        }
      }
      // Every tool of the catalogue but the Roblox pants template, whose page the shirt template's ListItem names.
      expect(itemList(home(staging)).itemListElement).toHaveLength(TOOLS.length - 1);
      const catalogueNames = TOOL_CATEGORIES.flatMap((category) => TOOLS.filter((tool) => tool.category === category.id)).map((tool) => tool.name);
      expect(itemList(home(staging)).itemListElement.map((item) => item.name)).toEqual(catalogueNames.filter((toolName) => toolName !== 'Roblox pants'));
      expect(itemList(home(staging)).itemListElement.filter((item) => item.url.endsWith(TWO_TILE_PAGE)).map((item) => item.name)).toEqual(['Roblox shirt template']);
    });

    it('names the share card builder by its page address, while its tile still opens the playground', () => {
      for (const [name, site] of VARIANTS) {
        const html = home(site);
        const item = itemList(html).itemListElement.find((entry) => entry.name === TOOLS.find((tool) => tool.id === 'card-builder')?.name);
        expect(item?.url, name).toBe(`${site.config.url}/tools/share-card-builder`);
        expect(tiles(html).find((tile) => tile.id === 'card-builder')?.href, name).toBe('/tools/share-card-builder#playground');
      }
      expect(itemList(home(beforeDeploy3)).itemListElement.find((entry) => entry.url.endsWith('/tools/share-card-builder'))?.url).toBe('https://linktocard.com/tools/share-card-builder');
    });

    it('lists a page with two tiles once, by the first of them in the grid (the Roblox shirt and pants templates)', () => {
      const of = (ids: string[]): Array<{ position: number; name: string; url: string }> =>
        (JSON.parse(toolItemListHtml(ids.map((id) => TOOLS.find((tool) => tool.id === id)!), 'https://linktocard.com', 'Link To Card').slice('<script type="application/ld+json">'.length, -'</script>'.length)) as {
          itemListElement: Array<{ position: number; name: string; url: string }>;
        }).itemListElement.map(({ position, name, url }) => ({ position, name, url }));
      const shirt = { name: 'Roblox shirt template', url: `https://linktocard.com${TWO_TILE_PAGE}` };
      expect(of([TEMPLATE_TOOL, PANTS_TOOL, CLOTHING_TOOL])).toEqual([
        { position: 1, ...shirt },
        { position: 2, name: 'Roblox clothing maker', url: 'https://linktocard.com/tools/roblox-clothing-maker' },
      ]);
      // The pants tile alone names its page by its own name.
      expect(of([PANTS_TOOL])).toEqual([{ position: 1, name: 'Roblox pants', url: shirt.url }]);
    });

    it('escapes "<", ">" and "&", so no value can close the script element', () => {
      expect(scriptSafeJson({ name: '</script><script>alert(1)</script> & <!--' })).toBe('{"name":"\\u003c/script\\u003e\\u003cscript\\u003ealert(1)\\u003c/script\\u003e \\u0026 \\u003c!--"}');
      expect(JSON.parse(scriptSafeJson({ name: '</script> & \u2028' }))).toEqual({ name: '</script> & \u2028' });
      const tool = { ...TOOLS[0]!, name: 'Evil </script><img src=x onerror=alert(1)>' };
      const html = toolItemListHtml([tool], 'https://linktocard.com', 'Link To Card');
      expect(html.match(/<\/script>/g)).toEqual(['</script>']);
      expect(html.endsWith('</script>')).toBe(true);
      expect(html.slice('<script type="application/ld+json">'.length, -'</script>'.length)).not.toMatch(/[<>&]/);
      expect(JSON.parse(html.slice('<script type="application/ld+json">'.length, -'</script>'.length)).itemListElement[0].name).toBe(tool.name);
    });
  });

  describe('the forwarding of the share card builder\'s old anchors', () => {
    type Finder = { FORWARDED: string[]; forwardTo(hash: string, search?: string): string | null };
    const url = pathToFileURL(join(ROOT, 'site/public/assets/js/tool-finder.js')).href;

    it('sends /#playground, /#meta-tag, /#how-it-works and /#templates to /tools/share-card-builder with the same hash and query, and nothing else', async () => {
      const { FORWARDED, forwardTo } = (await import(url)) as Finder;
      expect(FORWARDED).toEqual(['#playground', '#meta-tag', '#how-it-works', '#templates']);
      for (const hash of FORWARDED) expect(forwardTo(hash), hash).toBe(`/tools/share-card-builder${hash}`);
      // The query string (a ?ref= or utm_ tag of an old link) is kept, in front of the hash.
      for (const hash of FORWARDED) {
        expect(forwardTo(hash, ''), hash).toBe(`/tools/share-card-builder${hash}`);
        expect(forwardTo(hash, '?ref=newsletter'), hash).toBe(`/tools/share-card-builder?ref=newsletter${hash}`);
        expect(forwardTo(hash, '?utm_source=x&utm_campaign=y'), hash).toBe(`/tools/share-card-builder?utm_source=x&utm_campaign=y${hash}`);
      }
      for (const hash of ['', '#pricing', '#Playground']) expect(forwardTo(hash, '?ref=newsletter'), hash).toBeNull();
      for (const hash of ['', '#', '#pricing', '#faq', '#counting', '#contact', '#tools', '#tool-grid', '#content', '#Playground', '#playground-x', '#templates/t_1', '#pricing#playground']) {
        expect(forwardTo(hash), hash).toBeNull();
      }
      // Each forwarded anchor is an id of the new page, in every build.
      for (const [name, site] of VARIANTS) for (const hash of FORWARDED) expect(page(site, 'tools/share-card-builder.html'), `${name}: ${hash}`).toContain(` id="${hash.slice(1)}"`);
    });

    it('replaces the location on load (and on a later hash change) for those anchors only, keeping the query string, and leaves the grid alone then', async () => {
      const run = async (hash: string, search = ''): Promise<{ replaced: string[]; started: boolean; listeners: string[] }> => {
        const replaced: string[] = [];
        let started = false;
        const listeners: string[] = [];
        let onHash: (() => void) | undefined;
        const location = { hash, search, replace: (to: string) => replaced.push(to) };
        vi.stubGlobal('location', location);
        vi.stubGlobal('document', { getElementById: () => ((started = true), null), querySelectorAll: () => [] });
        vi.stubGlobal('addEventListener', (type: string, listener: () => void) => {
          listeners.push(type);
          if (type === 'hashchange') onHash = listener;
        });
        try {
          await import(`${url}?hash=${encodeURIComponent(hash)}&search=${encodeURIComponent(search)}&n=${Math.random()}`);
          if (onHash) {
            location.hash = '#templates';
            onHash();
          }
        } finally {
          vi.unstubAllGlobals();
        }
        return { replaced, started, listeners };
      };
      for (const hash of ['#playground', '#meta-tag', '#how-it-works', '#templates']) {
        expect(await run(hash), hash).toEqual({ replaced: [`/tools/share-card-builder${hash}`], started: false, listeners: [] });
      }
      for (const hash of ['', '#pricing', '#faq', '#counting', '#contact', '#tools']) {
        // Not forwarded: the grid starts, and a later change to one of the four anchors still forwards.
        expect(await run(hash), hash).toEqual({ replaced: ['/tools/share-card-builder#templates'], started: true, listeners: ['hashchange'] });
      }
      // An old campaign link keeps its query string when it is forwarded, on load and on a hash change.
      expect(await run('#playground', '?ref=newsletter')).toEqual({ replaced: ['/tools/share-card-builder?ref=newsletter#playground'], started: false, listeners: [] });
      expect(await run('#pricing', '?utm_source=x&utm_campaign=y')).toEqual({
        replaced: ['/tools/share-card-builder?utm_source=x&utm_campaign=y#templates'],
        started: true,
        listeners: ['hashchange'],
      });
    });
  });

  describe('/tools/share-card-builder', () => {
    it('is in every build, with its own title, description, canonical URL, one h1, a sitemap entry and its scripts', () => {
      for (const [name, site] of VARIANTS) {
        const builder = site.pages.find((entry) => entry.outPath === 'tools/share-card-builder.html');
        expect(builder?.url, name).toBe('/tools/share-card-builder');
        expect(builder?.indexed, name).toBe(true);
        const html = builder?.html ?? '';
        expect(html, name).toContain('<title>Link To Card - Turn every link into a beautiful share card</title>');
        const description = 'Open Graph and social card images rendered from your own HTML and CSS templates, served from one signed og:image URL. For sites that are not on Vercel.';
        expect(html, name).toContain(`<meta name="description" content="${description}">`);
        expect(html, name).toContain(`<meta property="og:description" content="${description}">`);
        expect(html, name).toContain(`<link rel="canonical" href="${site.config.url}/tools/share-card-builder">`);
        expect(html.match(/<h1[\s>][\s\S]*?<\/h1>/g), name).toEqual(['<h1>Turn every link into a <em>beautiful</em> share card.</h1>']);
        expect(site.sitemap, name).toContain(`<loc>${site.config.url}/tools/share-card-builder</loc>`);
        expect(html, name).toContain('<script type="module" src="/assets/js/site.js"></script>\n<script type="module" src="/assets/js/playground.js"></script>');
        expect(html, name).toContain('id="pg-form"');
        expect(html, name).toContain('data-copy-target="#pg-snippet"');
        // The PDF line of "How does it work?" follows its feature, as on the home page before.
        expect(html.includes('<code>POST /v1/pdf</code> turns an HTML template into a PDF'), name).toBe(site.features.pdf);
        // The tile and the /tools hub link to it; nothing links to the old anchors of the home page.
        expect(home(site), name).toContain('href="/tools/share-card-builder#playground" data-tool="card-builder"');
        for (const entry of site.pages) expect(entry.html, `${name}: ${entry.outPath}`).not.toMatch(/href="\/#(?:playground|meta-tag|how-it-works|templates)"/);
      }
      expect(page(staging, 'tools.html')).toContain('<dt><a href="/tools/share-card-builder#playground">Card playground</a></dt>');
    });

    it('is where /docs/limits, /docs/api and /privacy place the playground (CONTENT-0-1, SEO-0-3; /privacy approved on 2026-12-01)', () => {
      for (const [name, site] of VARIANTS) {
        const limits = page(site, 'docs/limits.html');
        expect(limits, name).toContain('<li>Previews in the dashboard and the playground of the <a href="/tools/share-card-builder">share card builder</a> are never counted.</li>');
        // RL_PLAYGROUND's label in the rate-limit tables; its limit and window are unchanged.
        for (const docs of [limits, page(site, 'docs/api.html')]) {
          expect(docs, name).toMatch(/<tr><th scope="row">Per IP address \(IPv6: per \/64 network\), share card builder playground(?:<\/th>|;)/);
          expect(docs, name).toMatch(/share card builder playground[^<]*<\/th><td>30 requests per minute<\/td>/);
        }
        // No published page puts the playground on the home page. /privacy names the share card builder since the
        // owner approved its line on 2026-12-01.
        for (const entry of site.pages) {
          expect(entry.html, `${name}: ${entry.outPath}`).not.toMatch(/homepage playground|playground on the home page|home page&rsquo;s playground/i);
        }
        expect(page(site, 'privacy.html'), name).toContain('<li><strong>Previews from the playground of the share card builder:</strong> about one day.</li>');
      }
    });
  });

  describe('only live tools', () => {
    const AI_TOOLS = ['og-image-generator', 'bulk-blog-covers', 'ai-qr-code-art'];

    it('prints no AI tile, no AI images group and no AI images chip in production as deploy 2 left it, and all three on staging', () => {
      for (const [name, site] of [['prod-now', beforeDeploy3], ['default', plain]] as Array<[string, RenderedSite]>) {
        const html = home(site);
        for (const id of [...AI_TOOLS, ...GAME_TOOLS, CLOTHING_TOOL, TEMPLATE_TOOL, PANTS_TOOL]) expect(html, `${name}: ${id}`).not.toContain(`data-tool="${id}"`);
        expect(html, name).not.toContain('data-col="ai"');
        expect(html, name).not.toContain('data-filter="ai"');
        expect(itemList(html).itemListElement.map((item) => item.url).filter((link) => AI_TOOLS.some((id) => link.endsWith(`/tools/${id}`))), name).toEqual([]);
      }
      for (const [name, site] of [['staging', staging], ['prod-d3', production]] as Array<[string, RenderedSite]>) {
        const html = home(site);
        const column = /<section class="tool-col" data-col="ai"[^>]*>([\s\S]*?)<\/section>/.exec(html)?.[1] ?? '';
        expect(tiles(column).map((tile) => tile.id), name).toEqual([...AI_TOOLS, ...GAME_TOOLS, CLOTHING_TOOL]);
        expect(html, name).toContain('data-filter="ai" aria-pressed="false" disabled>AI images <span class="tool-chip-n">6<');
      }
      // Nothing unbuilt: no labels or name badges tool, no "Plan" label.
      for (const [name, site] of VARIANTS) {
        expect(home(site), name).not.toMatch(/name badge|badges from|data-label="plan"/i);
        for (const tile of tiles(home(site))) expect(LABEL_TEXTS as readonly string[], `${name}: ${tile.id}`).toContain(tile.label);
      }
      expect(Object.keys(TOOL_LABELS)).toEqual(['free', 'credits', 'both']);
    });

    it('groups the tiles in the four groups of the spec, in this order, and prints a chip only for a group with tiles', () => {
      expect(TOOL_CATEGORIES.map((category) => category.title)).toEqual(['Images & previews', 'PDF & documents', 'AI images', 'Automation']);
      expect(TOOL_CHIPS.map((chip) => chip.title)).toEqual(TOOL_CATEGORIES.map((category) => category.title));
      const group = (id: string): string => TOOLS.find((tool) => tool.id === id)?.category ?? '';
      const previews = ['og-checker', 'x-card-validator', 'linkedin-post-preview', 'slack-link-preview', 'discord-embed-preview', 'whatsapp-link-preview'];
      for (const id of [...previews, 'card-builder', 'link-cards', 'email-images', 'chart-images']) expect(group(id), id).toBe('images');
      for (const id of ['merge-pdf', 'image-to-pdf', 'pdf-toolkit', 'html-to-pdf', 'invoice-generator', 'certificate-generator', 'bulk-documents']) expect(group(id), id).toBe('pdf');
      for (const id of AI_TOOLS) expect(group(id), id).toBe('ai');
      for (const id of ['api', 'signed-urls', 'workflows']) expect(group(id), id).toBe('automation');
      for (const [name, site] of VARIANTS) {
        const html = home(site);
        const columns = [...html.matchAll(/<section class="tool-col" data-col="([a-z-]+)" data-chip="([a-z]+)"/g)].map((match) => match[2]);
        const chips = [...html.matchAll(/data-filter="([a-z]+)"/g)].map((match) => match[1]).filter((filter) => filter !== 'all' && filter !== 'free');
        expect(chips, name).toEqual(columns);
      }
    });
  });

  describe('the tool pages', () => {
    // As the builds of bd248a0 printed them, before the hub: tests/node/fixtures/tool-pages-before-hub.json.
    const before = JSON.parse(read('tests/node/fixtures/tool-pages-before-hub.json')) as Record<string, Record<string, { title: string; description: string; canonical: string; ogTitle: string; ogDescription: string; h1: string[] }>>;
    const meta = (html: string): { title: string; description: string; canonical: string; ogTitle: string; ogDescription: string; h1: string[] } => {
      const get = (pattern: RegExp): string => pattern.exec(html)?.[1] ?? '';
      return {
        title: get(/<title>(.*?)<\/title>/),
        description: get(/<meta name="description" content="([^"]*)">/),
        canonical: get(/<link rel="canonical" href="([^"]*)">/),
        ogTitle: get(/<meta property="og:title" content="([^"]*)">/),
        ogDescription: get(/<meta property="og:description" content="([^"]*)">/),
        h1: [...html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g)].map((match) => match[1] ?? ''),
      };
    };

    it('keep their URL, title, meta description, canonical URL, og: tags and h1 in every build; the only new pages are the share card builder and, with "ai", the game pages of round 1, with "office", its three pages and, with "signature", the email signature tool', () => {
      for (const [name, site] of VARIANTS) {
        const pins = before[name] ?? {};
        expect(Object.keys(pins).length, name).toBeGreaterThan(0);
        for (const [outPath, pinned] of Object.entries(pins)) expect(meta(page(site, outPath)), `${name}: ${outPath}`).toEqual(pinned);
        const now = site.pages.filter((entry) => entry.outPath.startsWith('tools/') || entry.outPath === 'tools.html').map((entry) => entry.outPath);
        const games = site.features.ai ? [...GAME_TOOLS, CLOTHING_TOOL, TEMPLATE_TOOL].map((id) => `tools/${id}.html`) : [];
        const office = site.features.office ? [...OFFICE_PAGES] : [];
        const signature = site.features.signature ? ['tools/email-signature-generator.html'] : [];
        expect(now.filter((outPath) => !(outPath in pins)).sort(), name).toEqual(['tools/share-card-builder.html', ...games, ...office, ...signature].sort());
      }
    });
  });
});
