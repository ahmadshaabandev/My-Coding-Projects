/**
 * The tool catalogue: every tool the home page lists, one entry each.
 *
 * scripts/tools-site.ts turns this file into the static grid of the home page at build time
 * (the [[> tool-grid]], [[> tool-chips]] and [[> tool-itemlist]] partials of site/pages/index.html).
 * Nothing here is rendered in the browser; site/public/assets/js/tool-finder.js only hides and
 * shows tiles. The grid's "Featured" slot shows the tool named by "featuredTool" in
 * site/site.config.json (default "card-builder"); a deploy build fails unless that is the id of a
 * tool it lists, and any other build shows the default instead (scripts/tools-site.ts featuredToolFor()).
 *
 * TO ADD A TOOL: add one entry to TOOLS. Its place in the list is its place in its column.
 *
 *   id          Unique, lower case with dashes. Printed as data-tool on the tile.
 *   name        The name on the tile. Keep it under about 22 characters.
 *   short       Optional shorter name for phones (two tiles share the width there, under the
 *               column's heading). Leave it out when the name has about 12 characters or fewer.
 *   description One line, no full stop. It must fit one line of a column on a 1366 px wide
 *               screen: stay under about 28 characters. Say what the tool does today, in every
 *               build that publishes it. No numbers about plans, prices or limits.
 *   href        Where the tile goes: the tool's own page ("/tools/merge-pdf"), its docs page when
 *               it has no page ("/docs/api"), optionally with an anchor of that page
 *               ("/tools/share-card-builder#playground").
 *   category    The column: one of TOOL_CATEGORIES' ids.
 *   label       What it costs, from TOOL_LABELS. It must be true:
 *                 "free"    works at no cost without an account;
 *                 "credits" needs an account and uses the images of its plan (the Free plan
 *                           includes a monthly allowance, which does not pay for AI images: the
 *                           home page's legend says so in a build with "ai" and without free previews);
 *                 "both"    a free page without an account, plus an API or automated version
 *                           that uses credits.
 *   freeNeeds   Optional. A build setting (scripts/build-site.ts SETTINGS) without which the tool has
 *               no free page: in a build where it is off, the tile is labelled "credits" instead of
 *               its label, so the "Free only" chip leaves it out. The three AI image tools name
 *               "ai-free-previews": their free preview exists only with SITE_AI_FREE_PREVIEWS=on.
 *   features    The site features (scripts/build-site.ts FEATURES) that must ALL be published
 *               for the tile to appear; [] for a tool every build has. Use the feature of the
 *               page the tile links to.
 *   keywords    Extra words the search box should find, lower case, space separated. The name,
 *               the short name, the description, the label and the column title are searched
 *               already.
 *   icon        A key of TOOL_ICONS (site/tool-icons.ts). Draw a new pictogram there when none
 *               fits: neutral shapes only, never another company's logo or mark. One pictogram per
 *               tool; only the tiles of one tool opened on different file types share one (the
 *               Word, Excel and PowerPoint to PDF tiles share "convert"), and the two tiles of the
 *               free Roblox template page (shirt and pants) share "shirt-template". One more
 *               exception: the two email tools (Email images, Email signature maker) share
 *               "envelope".
 *   pages       Optional. Other pages under /tools/ that are the same tool opened on another
 *               setting (the pie, bar and line pages of the chart maker). They get no tile of
 *               their own: the tool's tile stands for them.
 *
 * What the build does with it:
 *   - A tile is printed only when every feature of its entry is on AND the page behind its href
 *     is published as launched in that build. A docs page that the build publishes only with its
 *     "not switched on yet" notice ("apidocs") gets no tile, and neither does a page that is not
 *     built, so a tile can never lead to a missing page or promise a tool that is switched off.
 *   - A column without tiles is not printed, and neither is its filter chip. The counts on the
 *     column headings and the chips are counted from the tiles that were printed.
 *   - The "Featured" column, first in the grid, repeats one printed tile (site.config.json
 *     "featuredTool"); that tile also stays in its own column. It is not counted on any chip, and
 *     tool-finder.js hides it while a search or a chip filter is active.
 *   - The ItemList structured data of the home page ([[> tool-itemlist]]) lists the printed tiles
 *     in the order of the grid, each page once (the featured one is not listed twice, and a second
 *     tile of a page, the Roblox pants tile's, is not listed).
 *   - tests/node/home-tools.test.ts checks every entry: each page under /tools/ has exactly one
 *     tile (its href, or one of its `pages`), except /tools/roblox-shirt-template, which has two
 *     (shirt, and pants at #pants: the owner's choice of 2026-12-12), each href resolves (an
 *     anchor to an id of its page), the labels come from TOOL_LABELS.
 */
import type { Feature, Setting } from '../scripts/build-site';
import type { ToolIconId } from './tool-icons';

/** The filter chips above the grid, in order: one per group (column), with the group's title. */
export const TOOL_CHIPS = [
  { id: 'images', title: 'Images & previews' },
  { id: 'pdf', title: 'PDF & documents' },
  { id: 'ai', title: 'AI images' },
  { id: 'automation', title: 'Automation' },
] as const;
export type ToolChipId = (typeof TOOL_CHIPS)[number]['id'];

/**
 * The groups of the grid, one column each, in order (owner's spec of 2026-11-30). `chip` is the filter
 * chip that shows the column. "AI images" holds only tools of the "ai" feature, so it is printed only
 * in a build with "ai".
 */
export const TOOL_CATEGORIES = [
  { id: 'images', title: 'Images & previews', chip: 'images' },
  { id: 'pdf', title: 'PDF & documents', chip: 'pdf' },
  { id: 'ai', title: 'AI images', chip: 'ai' },
  { id: 'automation', title: 'Automation', chip: 'automation' },
] as const satisfies ReadonlyArray<{ id: string; title: string; chip: ToolChipId }>;
export type ToolCategoryId = (typeof TOOL_CATEGORIES)[number]['id'];

/**
 * The only labels a tile may carry. `text` is printed on wide screens, `short` on phones, where
 * the legend above the grid explains the letters. `free` says whether the "Free only" chip keeps
 * the tile: true when the tool has a page that works at no cost without an account.
 */
export const TOOL_LABELS = {
  free: { text: 'Free', short: 'F', free: true },
  credits: { text: 'Credits', short: 'C', free: false },
  both: { text: 'Free + credits', short: 'F+C', free: true },
} as const;
export type ToolLabelId = keyof typeof TOOL_LABELS;

export interface Tool {
  id: string;
  name: string;
  short?: string;
  description: string;
  href: string;
  category: ToolCategoryId;
  label: ToolLabelId;
  features: readonly Feature[];
  freeNeeds?: Setting;
  keywords: string;
  icon: ToolIconId;
  pages?: readonly string[];
}

export const TOOLS: readonly Tool[] = [
  // ------------------------------------------------------------ Images & previews: link previews
  {
    id: 'og-checker',
    name: 'Open Graph checker',
    short: 'OG checker',
    description: 'Check a link for every app',
    href: '/tools/og-checker',
    category: 'images',
    label: 'free',
    features: [],
    keywords: 'og meta tags og:image facebook imessage twitter share debugger validator unfurl',
    icon: 'inspect',
  },
  {
    id: 'x-card-validator',
    name: 'X card validator',
    description: 'Check your X card tags',
    href: '/tools/x-card-validator',
    category: 'images',
    label: 'free',
    features: ['previews'],
    keywords: 'twitter card summary_large_image tweet og checker',
    icon: 'card-top',
  },
  {
    id: 'linkedin-post-preview',
    name: 'LinkedIn post preview',
    short: 'LinkedIn post',
    description: 'A link’s look on LinkedIn',
    href: '/tools/linkedin-post-preview',
    category: 'images',
    label: 'free',
    features: ['previews'],
    keywords: 'link share og checker post inspector',
    icon: 'post',
  },
  {
    id: 'slack-link-preview',
    name: 'Slack link preview',
    short: 'Slack link',
    description: 'A link’s unfurl in Slack',
    href: '/tools/slack-link-preview',
    category: 'images',
    label: 'free',
    features: ['previews'],
    keywords: 'unfurl message og checker',
    icon: 'unfurl',
  },
  {
    id: 'discord-embed-preview',
    name: 'Discord embed preview',
    short: 'Discord embed',
    description: 'A link’s embed in Discord',
    href: '/tools/discord-embed-preview',
    category: 'images',
    label: 'free',
    features: ['previews'],
    keywords: 'theme-color link og checker',
    icon: 'embed',
  },
  {
    id: 'whatsapp-link-preview',
    name: 'WhatsApp link preview',
    short: 'WhatsApp link',
    description: 'A link’s look in WhatsApp',
    href: '/tools/whatsapp-link-preview',
    category: 'images',
    label: 'free',
    features: ['previews'],
    keywords: 'chat message og checker',
    icon: 'bubble',
  },

  // ------------------------------------------------------------ Images & previews: images
  {
    id: 'card-builder',
    name: 'Share card builder',
    short: 'Card builder',
    description: 'Type a title, see the card',
    href: '/tools/share-card-builder#playground',
    category: 'images',
    label: 'both',
    features: [],
    keywords: 'og image open graph social card playground template html css generator maker twitter',
    icon: 'card-type',
  },
  {
    id: 'link-cards',
    name: 'Cards from links',
    short: 'Link cards',
    description: 'A card from a page’s tags',
    href: '/docs/link-cards',
    category: 'images',
    label: 'credits',
    features: ['linkcards'],
    keywords: 'url og image automatic title description icon api',
    icon: 'link',
  },
  {
    id: 'email-images',
    name: 'Email images',
    description: 'A reader’s name in an image',
    href: '/docs/email-images',
    category: 'images',
    label: 'credits',
    features: ['email'],
    keywords: 'personalized personalised newsletter banner merge tag open field',
    icon: 'envelope',
  },
  {
    id: 'chart-images',
    name: 'Chart images',
    description: 'Bar, line and pie as PNG',
    href: '/tools/chart-maker',
    category: 'images',
    label: 'both',
    features: ['charts'],
    keywords: 'chart maker graph maker bar graph line graph pie chart doughnut area png email report',
    icon: 'chart',
    pages: ['/tools/pie-chart-maker', '/tools/bar-graph-maker', '/tools/line-graph-maker'],
  },
  // Round 2 of 2026-12-10: the free blank templates beside the Roblox clothing maker (its page belongs to "ai").
  {
    id: 'roblox-shirt-template',
    name: 'Roblox shirt template',
    short: 'Roblox shirt',
    description: 'Blank shirt and pants PNGs',
    href: '/tools/roblox-shirt-template',
    category: 'images',
    label: 'free',
    features: ['ai'],
    keywords: 'roblox template shirt pants clothing 585x559 png blank download avatar classic',
    icon: 'shirt-template',
  },
  // The owner's choice of 2026-12-12: "make separate tab for roblox pants, and keep powerpoint pdf", then "let both tabs
  // point to same page that have shirts and pants". A second tile of the same free page, opened at its pants template;
  // it shares the shirt tile's description (the page has both) and pictogram ("no new icons").
  {
    id: 'roblox-pants-template',
    name: 'Roblox pants',
    description: 'Blank shirt and pants PNGs',
    href: '/tools/roblox-shirt-template#pants',
    category: 'images',
    label: 'free',
    features: ['ai'],
    keywords: 'roblox pants template trousers legs clothing 585x559 png blank download avatar classic',
    icon: 'shirt-template',
  },

  // ------------------------------------------------------------ PDF & documents: files
  {
    id: 'merge-pdf',
    name: 'Merge PDF',
    description: 'Join PDFs in your browser',
    href: '/tools/merge-pdf',
    category: 'pdf',
    label: 'free',
    features: ['localpdf'],
    keywords: 'combine join files order no upload',
    icon: 'merge',
  },
  // Office files to PDF: a tile per file type since the owner's report of 2026-12-12 ("office to pdf includes only word
  // and not excel"); one "Office to PDF" tile before, which linked to the Word page only. One converter, so the three
  // share its pictogram.
  {
    id: 'word-to-pdf',
    name: 'Word to PDF',
    description: '.docx file to PDF',
    href: '/tools/word-to-pdf',
    category: 'pdf',
    label: 'credits',
    features: ['office'],
    keywords: 'office word docx convert document',
    icon: 'convert',
  },
  {
    id: 'excel-to-pdf',
    name: 'Excel to PDF',
    description: '.xlsx workbook to PDF',
    href: '/tools/excel-to-pdf',
    category: 'pdf',
    label: 'credits',
    features: ['office'],
    keywords: 'office excel xlsx convert spreadsheet',
    icon: 'convert',
  },
  {
    id: 'powerpoint-to-pdf',
    name: 'PowerPoint to PDF',
    short: 'PowerPoint PDF',
    description: '.pptx slides to PDF',
    href: '/tools/powerpoint-to-pdf',
    category: 'pdf',
    label: 'credits',
    features: ['office'],
    keywords: 'office powerpoint pptx convert presentation',
    icon: 'convert',
  },
  {
    id: 'image-to-pdf',
    name: 'Image to PDF',
    description: 'Images into one PDF',
    href: '/tools/image-to-pdf',
    category: 'pdf',
    label: 'free',
    features: ['localpdf'],
    keywords: 'jpg jpeg png webp gif photo picture convert no upload browser',
    icon: 'picture',
  },
  {
    id: 'pdf-toolkit',
    name: 'PDF toolkit API',
    description: 'Merge, split, stamp, fill',
    href: '/docs/pdf-tools',
    category: 'pdf',
    label: 'credits',
    features: ['toolkit'],
    keywords: 'form fields protect password images pages watermark',
    icon: 'split',
  },

  // ------------------------------------------------------------ PDF & documents: documents
  {
    id: 'html-to-pdf',
    name: 'HTML to PDF',
    description: 'Paste HTML, get a PDF',
    href: '/tools/html-to-pdf',
    category: 'pdf',
    label: 'both',
    features: ['pdf'],
    keywords: 'css convert converter print chrome api',
    icon: 'code',
  },
  {
    id: 'invoice-generator',
    name: 'Invoice generator',
    short: 'Invoices',
    description: 'A PDF invoice from a form',
    href: '/tools/invoice-generator',
    category: 'pdf',
    label: 'both',
    features: ['pdf'],
    keywords: 'bill receipt tax total maker api',
    icon: 'invoice',
  },
  {
    id: 'certificate-generator',
    name: 'Certificate generator',
    short: 'Certificates',
    description: 'A certificate of completion',
    href: '/tools/certificate-generator',
    category: 'pdf',
    label: 'both',
    features: ['pdf'],
    keywords: 'course workshop award diploma maker api',
    icon: 'certificate',
  },
  {
    id: 'bulk-documents',
    name: 'Bulk documents',
    short: 'Bulk PDFs',
    description: 'A PDF per spreadsheet row',
    href: '/docs/bulk',
    category: 'pdf',
    label: 'credits',
    features: ['batch'],
    keywords: 'batch csv sheet rows zip certificates mail merge',
    icon: 'rows',
  },
  // The free email signature tool (feature "signature"): it runs in the browser. Last in its column.
  {
    id: 'email-signature',
    name: 'Email signature maker',
    short: 'Email signature',
    description: 'Build, measure and shrink',
    href: '/tools/email-signature-generator',
    category: 'pdf',
    label: 'free',
    features: ['signature'],
    keywords: 'email signature generator html gmail outlook apple mail thunderbird size checker smaller optimise optimize compress logo photo',
    icon: 'envelope',
  },

  // ------------------------------------------------------------ AI images (feature "ai")
  {
    id: 'og-image-generator',
    name: 'AI OG image generator',
    short: 'AI OG images',
    description: 'AI background, your title',
    href: '/tools/og-image-generator',
    category: 'ai',
    label: 'both',
    features: ['ai'],
    freeNeeds: 'ai-free-previews',
    keywords: 'ai og image generator open graph image cover social card background fix my preview flux',
    icon: 'ai-card',
  },
  {
    id: 'bulk-blog-covers',
    name: 'Bulk blog covers',
    short: 'Bulk covers',
    description: 'A cover for every post',
    href: '/tools/bulk-blog-covers',
    category: 'ai',
    label: 'both',
    features: ['ai'],
    freeNeeds: 'ai-free-previews',
    keywords: 'ai blog cover banner newsletter header rss atom feed csv batch preset brand',
    icon: 'covers',
  },
  {
    id: 'ai-qr-code-art',
    name: 'AI QR code art',
    short: 'QR art',
    description: 'A QR code that still scans',
    href: '/tools/ai-qr-code-art',
    category: 'ai',
    label: 'both',
    features: ['ai'],
    freeNeeds: 'ai-free-previews',
    keywords: 'ai qr code generator artistic qr code art custom background scan',
    icon: 'qr',
  },
  // The game pages (round 1 of 2026-12-10): no free preview, so "credits" in every build.
  {
    id: 'roblox-thumbnail-maker',
    name: 'Roblox thumbnail maker',
    short: 'Roblox thumbs',
    description: 'AI game icon or thumbnail',
    href: '/tools/roblox-thumbnail-maker',
    category: 'ai',
    label: 'credits',
    features: ['ai'],
    keywords: 'ai roblox game icon thumbnail maker generator experience',
    icon: 'game-icon',
  },
  {
    id: 'fortnite-thumbnail-maker',
    name: 'Fortnite thumbnails',
    short: 'Fortnite thumbs',
    description: 'AI art for an island',
    href: '/tools/fortnite-thumbnail-maker',
    category: 'ai',
    label: 'credits',
    features: ['ai'],
    keywords: 'ai fortnite island thumbnail maker generator creative uefn',
    icon: 'island',
  },
  // Round 2 of 2026-12-10: the Roblox clothing maker, no free preview, so "credits" in every build.
  {
    id: 'roblox-clothing-maker',
    name: 'Roblox clothing maker',
    short: 'Roblox clothes',
    description: 'AI shirt or pants design',
    href: '/tools/roblox-clothing-maker',
    category: 'ai',
    label: 'credits',
    features: ['ai'],
    keywords: 'ai roblox shirt pants clothing maker generator template design pattern avatar',
    icon: 'shirt',
  },

  // ------------------------------------------------------------ Automation
  {
    id: 'api',
    name: 'API',
    description: 'Render with one request',
    href: '/docs/api',
    category: 'automation',
    label: 'credits',
    features: [],
    keywords: 'rest http post key curl reference developer',
    icon: 'terminal',
  },
  {
    id: 'signed-urls',
    name: 'Signed URLs',
    description: 'One og:image URL per page',
    href: '/docs/signed-urls',
    category: 'automation',
    label: 'credits',
    features: [],
    keywords: 'hmac signature meta tag link secret',
    icon: 'key',
  },
  {
    id: 'workflows',
    name: 'Zapier, Make and n8n',
    short: 'Workflows',
    description: 'The API in a workflow step',
    href: '/docs/integrations',
    category: 'automation',
    label: 'credits',
    features: ['integrations'],
    keywords: 'automation zap scenario node webhook http request connector no-code',
    icon: 'plug',
  },
];
