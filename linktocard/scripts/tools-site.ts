/**
 * The home page's tool grid as static HTML, made from site/tools.catalog.ts at build time.
 * scripts/build-site.ts publishes the results as generated partials:
 *
 *   [[> tool-chips]]          the filter chips, with the number of tiles each one keeps
 *   [[> tool-grid]]           the "Featured" column (one tile, chosen by "featuredTool" in
 *                             site/site.config.json), then one column per group that has a tile,
 *                             one tile per tool
 *   [[> tool-itemlist]]       schema.org ItemList structured data (JSON-LD) of the printed tiles,
 *                             in the order of the grid, each page once
 *   [[> tool-label-<id>]]     a label exactly as a tile prints it, for the legend (free, credits, both)
 *   [[> tool-pdf-word]]       ", PDF" when the build prints a tile of the PDF & documents group, else
 *                             nothing (the home page's title)
 *   [[> tool-pdfs-word]]      ", PDFs" on the same condition (the home page's h1 and description)
 *
 * A tile is printed only for a tool this build publishes (publishedTools()); columns, chips and
 * counts follow from the tiles. The browser script (site/public/assets/js/tool-finder.js) only
 * hides and shows what is printed here, so without JavaScript every tile is on the page.
 */
import { TOOL_ICONS } from '../site/tool-icons';
import { TOOLS, TOOL_CATEGORIES, TOOL_CHIPS, TOOL_LABELS, type Tool, type ToolLabelId } from '../site/tools.catalog';

const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The page behind a tile's href: "/docs/api" for "/docs/api#errors", "/tools/share-card-builder" for "/tools/share-card-builder#playground". */
export const toolPagePath = (href: string): string => href.replace(/[?#].*$/, '') || '/';

/**
 * The tools this build lists: every site feature of the entry is on, and the page its tile goes to
 * is published as launched. `launched` holds the URL of each page whose own feature is on; a docs
 * page built only through "apidocs", under its "not switched on yet" notice, is not in it. `features`
 * also holds the build settings: a tool whose `freeNeeds` setting is off comes back labelled "credits".
 */
export function publishedTools(features: Readonly<Record<string, boolean>>, launched: ReadonlySet<string>): Tool[] {
  return TOOLS.filter((tool) => tool.features.every((feature) => features[feature] === true) && launched.has(toolPagePath(tool.href))).map((tool) =>
    tool.freeNeeds !== undefined && features[tool.freeNeeds] !== true ? { ...tool, label: 'credits' } : tool,
  );
}

const categoryOf = (tool: Tool): (typeof TOOL_CATEGORIES)[number] => {
  const category = TOOL_CATEGORIES.find((entry) => entry.id === tool.category);
  if (!category) throw new Error(`site/tools.catalog.ts: tool "${tool.id}" names the unknown category "${tool.category}"`);
  return category;
};

/** The tools in the order the grid prints them: group by group (TOOL_CATEGORIES), catalogue order inside a group. */
export function gridOrder(tools: readonly Tool[]): Tool[] {
  for (const tool of tools) categoryOf(tool);
  return TOOL_CATEGORIES.flatMap((category) => tools.filter((tool) => tool.category === category.id));
}

/** One spelling of a label. "Free + credits" is drawn in two halves: free on marker yellow, credits on ink. */
function labelParts(id: ToolLabelId, text: string): string {
  if (id !== 'both') return `<span class="tl-${id === 'free' ? 'f' : 'c'}">${escapeHtml(text)}</span>`;
  const plus = text.indexOf('+');
  const cut = text[plus - 1] === ' ' ? plus - 1 : plus;
  return `<span class="tl-f">${escapeHtml(text.slice(0, cut))}</span><span class="tl-c">${escapeHtml(text.slice(cut))}</span>`;
}

/** A label with both spellings: the words for wide screens and screen readers, the letters for phones. */
export function toolLabelHtml(id: ToolLabelId): string {
  const label = TOOL_LABELS[id];
  return `<span class="tool-label" data-label="${id}"><span class="tl-full">${labelParts(id, label.text)}</span><span class="tl-short" aria-hidden="true">${labelParts(id, label.short)}</span></span>`;
}

/** What the search box looks through: lower case, one space between words, straight apostrophes. */
function searchText(tool: Tool): string {
  return [tool.name, tool.short ?? '', tool.description, tool.keywords, TOOL_LABELS[tool.label].text, categoryOf(tool).title]
    .join(' ')
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/[^\p{L}\p{N}'+:_-]+/gu, ' ')
    .trim();
}

function tileHtml(tool: Tool): string {
  const icon = TOOL_ICONS[tool.icon];
  if (icon === undefined) throw new Error(`site/tools.catalog.ts: tool "${tool.id}" names the unknown icon "${tool.icon}"`);
  if (!/^[a-z][a-z0-9-]*$/.test(tool.id)) throw new Error(`site/tools.catalog.ts: tool id "${tool.id}" must be lower case letters, digits and dashes`);
  const name =
    tool.short === undefined
      ? escapeHtml(tool.name)
      : `<span class="tn-full">${escapeHtml(tool.name)}</span><span class="tn-short" aria-hidden="true">${escapeHtml(tool.short)}</span>`;
  const attributes = [
    'class="tool-tile"',
    `href="${escapeHtml(tool.href)}"`,
    `data-tool="${tool.id}"`,
    `data-chip="${categoryOf(tool).chip}"`,
    ...(TOOL_LABELS[tool.label].free ? ['data-free'] : []),
    `data-search="${escapeHtml(searchText(tool))}"`,
  ];
  return (
    `<a ${attributes.join(' ')}>` +
    `<svg class="tool-ico" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">${icon}</svg> ` +
    `<span class="tool-name">${name}</span> <span class="tool-desc">${escapeHtml(tool.description)}</span> ${toolLabelHtml(tool.label)}</a>`
  );
}

const countHtml = (count: number): string => `${count}<span class="visually-hidden"> ${count === 1 ? 'tool' : 'tools'}</span>`;

/** The id of the grid's "Featured" tile when site/site.config.json has no "featuredTool". */
export const DEFAULT_FEATURED_TOOL = 'card-builder';

/**
 * The tool of the "Featured" slot: the printed tool whose id is `id`. Throws, so the build stops, when
 * `id` is no tool of the catalogue or a tool this build does not print (its feature is off, or its page
 * is not launched): a build can never feature a tool it lacks.
 */
export function featuredTool(tools: readonly Tool[], id: string): Tool {
  const found = tools.find((tool) => tool.id === id);
  if (found) return found;
  const where = 'site/site.config.json: "featuredTool"';
  if (!TOOLS.some((tool) => tool.id === id)) {
    throw new Error(`${where} is "${id}", which is not the id of any tool in site/tools.catalog.ts. Use the id of a tool this build lists: ${tools.map((tool) => tool.id).join(', ')}`);
  }
  throw new Error(`${where} is "${id}", a tool this build does not list (its feature is off or its page is not built). Use the id of a tool this build lists: ${tools.map((tool) => tool.id).join(', ')}`);
}

/**
 * The tool of the "Featured" slot for a build. A deploy build (`strict`: the feature set of deploy:staging or
 * deploy:production in package.json) stops on a value it does not list, through featuredTool(). Any other build
 * (the plain build of npm run dev, npm test and npm run smoke, check:golive, a test's feature set), which is never
 * deployed, shows DEFAULT_FEATURED_TOOL instead and says so through `note`, so featuring a tool that production
 * lists but the plain build does not leaves those gates green. An id that is no tool of the catalogue stops every
 * build, so a typo is still caught by npm test.
 */
export function featuredToolFor(tools: readonly Tool[], id: string, strict: boolean, note: (message: string) => void = console.warn): Tool {
  if (strict || id === DEFAULT_FEATURED_TOOL || tools.some((tool) => tool.id === id) || !TOOLS.some((tool) => tool.id === id)) return featuredTool(tools, id);
  const fallback = featuredTool(tools, DEFAULT_FEATURED_TOOL);
  note(
    `Note: site/site.config.json: "featuredTool" is "${id}", a tool this build does not list. This is not a deploy build (its features are not those of deploy:staging or deploy:production in package.json), so its "Featured" slot shows "${DEFAULT_FEATURED_TOOL}". A deploy build that does not list "${id}" stops.`,
  );
  return fallback;
}

/**
 * The grid: the "Featured" column with one tile (the same tile as in the tool's own column), then a
 * column for each group with at least one tile. The class says how many columns there are; the
 * featured column has a heading in the same style and no count, and is marked data-featured so
 * tool-finder.js can hide it while a filter is active.
 */
export function toolGridHtml(tools: readonly Tool[], featured?: Tool): string {
  const ids = new Set<string>();
  for (const tool of tools) {
    if (ids.has(tool.id)) throw new Error(`site/tools.catalog.ts: two tools share the id "${tool.id}"`);
    ids.add(tool.id);
  }
  if (featured !== undefined && !tools.includes(featured)) throw new Error(`the featured tool "${featured.id}" is not one of the tools this grid prints`);
  const columns = TOOL_CATEGORIES.map((category) => ({ category, tiles: tools.filter((tool) => categoryOf(tool).id === category.id) })).filter(
    (column) => column.tiles.length > 0,
  );
  const html = columns.map(({ category, tiles }) =>
    [
      `<section class="tool-col" data-col="${category.id}" data-chip="${category.chip}" aria-labelledby="tools-${category.id}">`,
      `<h2 class="tool-col-head" id="tools-${category.id}"><span class="tool-col-name">${escapeHtml(category.title)}</span> <span class="tool-col-count">${countHtml(tiles.length)}</span></h2>`,
      ...tiles.map(tileHtml),
      '</section>',
    ].join('\n'),
  );
  if (featured !== undefined) {
    html.unshift(
      [
        '<section class="tool-col" data-col="featured" data-featured aria-labelledby="tools-featured">',
        '<h2 class="tool-col-head" id="tools-featured"><span class="tool-col-name">Featured</span></h2>',
        tileHtml(featured),
        '</section>',
      ].join('\n'),
    );
  }
  return `<div class="tool-grid tool-grid-${html.length}" id="tool-grid">\n${html.join('\n')}\n</div>`;
}

/**
 * The filter chips: All, one per chip of TOOL_CHIPS that has a tile, and "Free only" when a listed
 * tool has a free page. They are printed disabled; tool-finder.js switches them on.
 */
export function toolChipsHtml(tools: readonly Tool[]): string {
  const chip = (filter: string, title: string, count: number, pressed: boolean): string =>
    `<button class="tool-chip" type="button" data-filter="${filter}" aria-pressed="${pressed}" disabled>${escapeHtml(title)} <span class="tool-chip-n">${countHtml(count)}</span></button>`;
  const chips = [chip('all', 'All', tools.length, true)];
  for (const entry of TOOL_CHIPS) {
    const count = tools.filter((tool) => categoryOf(tool).chip === entry.id).length;
    if (count > 0) chips.push(chip(entry.id, entry.title, count, false));
  }
  const free = tools.filter((tool) => TOOL_LABELS[tool.label].free).length;
  if (free > 0) chips.push(chip('free', 'Free only', free, false));
  return `<div class="tool-chips" role="group" aria-label="Filter the tools">\n${chips.join('\n')}\n</div>`;
}

/**
 * JSON for an HTML <script> data block: "<", ">" and "&" (and the line separators U+2028 and U+2029) are
 * written as \u escapes, which JSON reads as the same characters, so no value can close the element
 * ("</script>") or open a comment. They can only occur inside strings, where the escape is valid JSON.
 */
export const scriptSafeJson = (value: unknown): string =>
  JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`);

/**
 * The schema.org ItemList of the home page, as a JSON-LD data block: one ListItem per printed tile, in
 * the order of the grid, each page once, with the absolute URL of its page (site URL + the tile's href
 * without its fragment or query, so the canonical address of the page: the share card builder's tile goes
 * to /tools/share-card-builder#playground, its ListItem to /tools/share-card-builder). A page with two
 * tiles is listed once, by the first of them in the grid: the Roblox pants template's tile goes to
 * /tools/roblox-shirt-template#pants, the page the shirt template's ListItem already names, so no two
 * ListItems share a url. A data block (type application/ld+json) is not executed, so the
 * Content-Security-Policy's script-src does not apply.
 */
export function toolItemListHtml(tools: readonly Tool[], siteUrl: string, siteName: string): string {
  const origin = new URL(siteUrl).origin;
  const listed = new Set<string>();
  const items: Array<{ name: string; url: string }> = [];
  for (const tool of gridOrder(tools)) {
    const url = new URL(toolPagePath(tool.href), `${origin}/`).href;
    if (listed.has(url)) continue;
    listed.add(url);
    items.push({ name: tool.name, url });
  }
  const data = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: `${siteName} tools`,
    itemListElement: items.map((item, index) => ({ '@type': 'ListItem', position: index + 1, name: item.name, url: item.url })),
  };
  const json = scriptSafeJson(data);
  // The partial is expanded like any other: a "[[" would read as a token.
  if (json.includes('[[')) throw new Error('scripts/tools-site.ts: the ItemList JSON contains "[[", which the build would read as a token');
  return `<script type="application/ld+json">${json}</script>`;
}

export interface ToolGridOptions {
  /** site.url of site.config.json (origin), for the ItemList's absolute URLs. */
  siteUrl: string;
  /** site.name of site.config.json. */
  siteName: string;
  /** "featuredTool" of site.config.json: the id of the tool in the "Featured" slot. */
  featuredTool: string;
  /** True for a deploy build, which stops on a featuredTool it does not list (featuredToolFor()). */
  strictFeatured: boolean;
  /** Where a build that is not a deploy build says it shows the default featured tool instead. Default: console.warn. */
  note?: (message: string) => void;
}

/** The generated partials of the home page's tool grid, for this build's published tools. */
export function toolPartials(features: Readonly<Record<string, boolean>>, launched: ReadonlySet<string>, options: ToolGridOptions): Record<string, string> {
  const tools = publishedTools(features, launched);
  // The home page names PDFs when it prints a PDF tile: "pdf", or "localpdf" alone (Merge PDF, Image to PDF).
  const pdf = tools.some((tool) => categoryOf(tool).id === 'pdf');
  return {
    'tool-grid': toolGridHtml(tools, featuredToolFor(tools, options.featuredTool, options.strictFeatured, options.note)),
    'tool-chips': toolChipsHtml(tools),
    'tool-itemlist': toolItemListHtml(tools, options.siteUrl, options.siteName),
    'tool-pdf-word': pdf ? ', PDF' : '',
    'tool-pdfs-word': pdf ? ', PDFs' : '',
    ...Object.fromEntries((Object.keys(TOOL_LABELS) as ToolLabelId[]).map((id) => [`tool-label-${id}`, toolLabelHtml(id)])),
  };
}
