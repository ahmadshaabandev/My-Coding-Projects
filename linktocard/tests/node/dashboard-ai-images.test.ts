// The dashboard's AI tab (site/public/assets/js/dashboard/ai.js), run in plain Node on the small fake document of
// helpers/fake-dom.ts with fetch stubbed. The owner's production test of 2026-12-04 (finding 4): each card in Recent
// AI images says when the image was made and the credit it used, and the tab links clearly to the cover and QR tools.
//   - the credit line comes from the listed row's credits_used and charged_to (GET /api/ai/assets; the rows the real
//     route lists for the owner's case: tests/ai-assets-listing.test.ts): 'topup' and 'plan' say what paid; a QR code
//     says its PNG and SVG came for that one credit; a cover or QR code with charged_to null (paid in a way the
//     listing does not say) gets no credit line; an upload says it cost nothing
//   - the same lines in the read-only mode used while AI is paused, which has no link to make a new image
//   - "Make a cover" and "Make a QR code" beside the "Recent AI images" heading, above an empty list too; the intro
//     sentence keeps its links
//   - the owner's review of 2026-12-04: every date in the style of the dashboard's other tabs (helpers.js
//     formatDateTime, "Dec 4, 2026, 12:05 PM", not "4 Dec 2026, 12:05"); a 429 rate_limited of GET /api/ai/assets
//     (RL_AI_LIST) shown in the tab's own problem box; a feed's host in the batches table breaks at its dots and hyphens
//   - the review of a725d25 (D1-PAGE-3): a finished batch's "Download the ZIP" is in an action cell, so at 320 px it has
//     the row's whole width instead of sticking out of the value column (checked at 320 px in Chromium too)
//   - the review of c5ed42e (D2-PAID-2): Recent AI images reads as many rows as a look of the cover and QR pages
//     (GET /api/ai/assets?limit=100), not the server's default of 50, as those pages' problems send the visitor here
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { renderSite } from '../../scripts/build-site';
import { type FakeElement, type FetchAnswer, FakePage, settle } from './helpers/fake-dom';
import { PRODUCTION_BUILD_ENV } from './helpers/production-switches';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const JS = join(ROOT, 'site/public/assets/js');

type Asset = Record<string, unknown>;
interface Mounted {
  node: FakeElement;
  destroy(): void;
}
interface AiTab {
  mount(ctx: unknown): Promise<Mounted>;
  creditLine(asset: Asset | null | undefined): string | null;
}
// Imported before a test puts a document in place, so ai-bulk.js (imported by the tab) does not start on its own.
const tab = (await import(join(JS, 'dashboard/ai.js'))) as AiTab & { when(iso: string): string; batchPosts(batch: Record<string, unknown>): Array<FakeElement | string> };
const helpers = (await import(join(JS, 'dashboard/helpers.js'))) as { formatDateTime(iso: string, timeZone?: string): string };

const APP = 'https://linktocard.com';
/** What Recent AI images reads: the rows a look of the cover and QR pages reads (ai-tools.js LOOKUP_LIMIT). */
const ASSETS = '/api/ai/assets?limit=100';
/** Made-up ids (64 hex, as the server's): no real image. */
const hexId = (char: string): string => char.repeat(64);
const COVER_ID = hexId('c');
const QR_ID = hexId('a');

function asset(id: string, kind: string, extra: Asset = {}): Asset {
  const svg = kind === 'qr_svg';
  const upload = kind === 'logo' || kind === 'reference';
  return {
    id,
    kind,
    url: upload ? null : `${APP}/i/ai/${id}.${svg ? 'svg' : 'png'}`,
    mime: svg ? 'image/svg+xml' : 'image/png',
    width: kind === 'cover' ? 1200 : svg ? 41 : upload ? 120 : 2048,
    height: kind === 'cover' ? 630 : svg ? 41 : upload ? 40 : 2048,
    bytes: 365_000,
    parent_id: svg ? QR_ID : null,
    tool: kind === 'cover' ? 'cover' : kind === 'qr' || svg ? 'qr' : null,
    credits_used: 0,
    charged_to: null,
    created_at: '2026-12-04T12:00:00.000Z',
    expires_at: null,
    ...extra,
  };
}

/** The owner's production test as GET /api/ai/assets lists it: newest first, the QR code and its SVG, then the cover. */
const OWNER_ROWS: Asset[] = [
  asset(QR_ID, 'qr', { credits_used: 1, charged_to: 'topup', created_at: '2026-12-04T12:05:00.000Z' }),
  asset(hexId('d'), 'qr_svg', { credits_used: 0, charged_to: null, created_at: '2026-12-04T12:05:00.000Z' }),
  asset(COVER_ID, 'cover', { credits_used: 1, charged_to: 'topup', created_at: '2026-12-04T12:01:00.000Z' }),
];

const AI_ON = {
  enabled: true,
  credits_per_image: 1,
  free_plan_allowance: false,
  sizes: [{ id: 'cover', width: 1200, height: 630 }],
  styles: ['geometric'],
  motifs: ['auto'],
  max_palette_colours: 3,
  uploads: { types: ['image/png', 'image/jpeg'], logo: { max_bytes: 200_000, max_side: 1024 }, reference: null },
};
const ME = { user: { plan: 'free' }, usage: { remaining: 100, topup_remaining: 3 } };

const saved = new Map<string, unknown>();
afterEach(() => {
  for (const [key, value] of saved) (globalThis as Record<string, unknown>)[key] = value;
  saved.clear();
});

async function mountTab(assets: Asset[] | FetchAnswer, { aiOn = true, batches = [] as Asset[] } = {}): Promise<{ page: FakePage; tab: Mounted }> {
  const page = new FakePage('<!doctype html><html><body><main id="dash"></main></body></html>', `${APP}/dashboard#ai`);
  page.answers.set(ASSETS, Array.isArray(assets) ? { status: 200, body: { assets } } : assets);
  page.answers.set('/api/ai/presets', { status: 200, body: { presets: [] } });
  page.answers.set('/api/ai/batches', { status: 200, body: { batches } });
  for (const key of ['document', 'location', 'fetch', 'window']) if (!saved.has(key)) saved.set(key, (globalThis as Record<string, unknown>)[key]);
  Object.assign(globalThis, { document: page.document, location: page.location, fetch: page.fetch, window: page.window });
  const mounted = await tab.mount({ config: { ai: aiOn ? AI_ON : { enabled: false } }, me: ME });
  await settle();
  return { page, tab: mounted };
}

const cards = (root: FakeElement): FakeElement[] => root.querySelectorAll('li.ai-dash-image');
const lines = (card: FakeElement): string[] => card.querySelectorAll('p').map((p) => p.textContent);
const heading = (root: FakeElement, text: string): FakeElement => {
  const found = root.querySelectorAll('h3').find((h3) => h3.textContent === text);
  if (!found) throw new Error(`no heading ${text}`);
  return found;
};

describe('Recent AI images: the credit each image used (finding 4)', () => {
  it('words the credit from credits_used and charged_to, and only when the listing says what paid', () => {
    const { creditLine } = tab;
    // The owner's case.
    expect(creditLine(OWNER_ROWS[2])).toBe('1 credit used, from top-up images.');
    expect(creditLine(OWNER_ROWS[0])).toBe('1 credit used for the PNG and the SVG, from top-up images.');
    expect(creditLine(OWNER_ROWS[1])).toBeNull();
    // The plan's monthly images (the period's allowance), and more than one credit.
    expect(creditLine(asset(COVER_ID, 'cover', { credits_used: 1, charged_to: 'plan' }))).toBe('1 credit used, from the plan’s monthly images.');
    expect(creditLine(asset(QR_ID, 'qr', { credits_used: 1, charged_to: 'plan' }))).toBe('1 credit used for the PNG and the SVG, from the plan’s monthly images.');
    expect(creditLine(asset(COVER_ID, 'cover', { credits_used: 2, charged_to: 'topup' }))).toBe('2 credits used, from top-up images.');
    // Paid in a way the listing does not say (charged_to null: a signed cover drawn again in a new mark, a ledger row
    // written before the mark): no line, never a guess. Nor for a value that is not one of ours.
    expect(creditLine(asset(COVER_ID, 'cover', { credits_used: 0, charged_to: null }))).toBeNull();
    expect(creditLine(asset(QR_ID, 'qr', { credits_used: 1, charged_to: null }))).toBeNull();
    expect(creditLine(asset(COVER_ID, 'cover', { credits_used: 1, charged_to: 'pending' }))).toBeNull();
    expect(creditLine(asset(COVER_ID, 'cover', { credits_used: 0, charged_to: 'topup' }))).toBeNull();
    expect(creditLine(asset(COVER_ID, 'cover', { credits_used: '1', charged_to: 'topup' }))).toBeNull();
    // Uploads take no credit; other kinds are never cards.
    expect(creditLine(asset(hexId('e'), 'logo'))).toBe('No credit used: uploads cost nothing.');
    expect(creditLine(asset(hexId('e'), 'reference'))).toBe('No credit used: uploads cost nothing.');
    for (const kind of ['preview', 'background']) expect(creditLine(asset(hexId('f'), kind))).toBeNull();
    expect(creditLine(null)).toBeNull();
  });

  it("the owner's case: two cards, each with its date and credit; the SVG is the QR card's link, not a card", async () => {
    const { tab: mounted } = await mountTab(OWNER_ROWS);
    const list = cards(mounted.node);
    expect(list).toHaveLength(2);
    const [qr, cover] = list as [FakeElement, FakeElement];
    expect(lines(qr)).toEqual(['QR code 2048 × 2048', helpers.formatDateTime('2026-12-04T12:05:00.000Z'), '1 credit used for the PNG and the SVG, from top-up images.']);
    expect(lines(cover)).toEqual(['Cover 1200 × 630', helpers.formatDateTime('2026-12-04T12:01:00.000Z'), '1 credit used, from top-up images.']);
    expect(lines(cover)[1]).toMatch(/^Dec [45], 2026, \d{1,2}:\d\d\s[AP]M$/);
    const svgLink = qr.querySelectorAll('a.btn').find((link) => link.textContent === 'SVG');
    expect(svgLink?.getAttribute('href')).toBe(`${APP}/i/ai/${hexId('d')}.svg`);
    expect(cover.querySelectorAll('a.btn').map((link) => link.textContent)).toEqual([]);
    mounted.destroy();
  });

  it('a cover with charged_to null shows its date and no credit line; an upload says it cost nothing', async () => {
    const rows = [asset(hexId('b'), 'cover', { credits_used: 0, charged_to: null }), asset(hexId('e'), 'logo', { expires_at: '2026-12-11T12:00:00.000Z' })];
    const { tab: mounted } = await mountTab(rows);
    const [cover, logo] = cards(mounted.node) as [FakeElement, FakeElement];
    expect(lines(cover)).toEqual(['Cover 1200 × 630', helpers.formatDateTime('2026-12-04T12:00:00.000Z')]);
    expect(cover.textContent).not.toMatch(/credit/i);
    expect(lines(logo)).toEqual(['Logo 120 × 40', `${helpers.formatDateTime('2026-12-04T12:00:00.000Z')}. Kept until ${helpers.formatDateTime('2026-12-11T12:00:00.000Z')}`, 'No credit used: uploads cost nothing.']);
  });

  it('read-only mode (AI paused): the same date and credit lines, no SVG link, no upload, no link to make a new image', async () => {
    const rows = [...OWNER_ROWS, asset(hexId('e'), 'logo', { expires_at: '2026-12-11T12:00:00.000Z' })];
    const { tab: mounted } = await mountTab(rows, { aiOn: false });
    expect(mounted.node.textContent).toContain('New AI images are paused.');
    const [qr, cover] = cards(mounted.node) as [FakeElement, FakeElement];
    expect(cards(mounted.node)).toHaveLength(2);
    expect(lines(qr).at(-1)).toBe('1 credit used for the PNG and the SVG, from top-up images.');
    expect(lines(cover).at(-1)).toBe('1 credit used, from top-up images.');
    const hrefs = mounted.node.querySelectorAll('a').map((link) => link.getAttribute('href'));
    expect(hrefs).not.toContain(`${APP}/i/ai/${hexId('d')}.svg`);
    for (const text of ['Make a cover', 'Make a QR code']) expect(mounted.node.textContent).not.toContain(text);
    for (const href of ['/tools/og-image-generator', '/tools/ai-qr-code-art']) expect(hrefs).not.toContain(href);
  });
});

describe('the AI tab links to the two tools (finding 4)', () => {
  const TOOL_LINKS = [
    ['Make a cover', '/tools/og-image-generator'],
    ['Make a QR code', '/tools/ai-qr-code-art'],
  ];

  it('"Make a cover" and "Make a QR code" sit beside the Recent AI images heading as buttons, with images listed', async () => {
    const { tab: mounted } = await mountTab(OWNER_ROWS);
    const head = heading(mounted.node, 'Recent AI images').parentElement!;
    expect(head.className).toBe('ai-dash-head');
    expect(head.querySelectorAll('a').map((link) => [link.textContent, link.getAttribute('href'), link.className])).toEqual(TOOL_LINKS.map(([text, href]) => [text, href, 'btn btn-secondary btn-sm']));
    // Right above the list.
    const block = mounted.node.querySelector('.ai-dash-images')!.parentElement!;
    const children = mounted.node.children;
    expect(children.indexOf(block)).toBe(children.indexOf(head) + 1);
  });

  it('with no AI images yet, the empty list says so and the two buttons are right above it', async () => {
    const { tab: mounted } = await mountTab([]);
    const head = heading(mounted.node, 'Recent AI images').parentElement!;
    const children = mounted.node.children;
    const empty = children[children.indexOf(head) + 1]!;
    expect(empty.textContent).toBe('No AI images yet.');
    expect(head.querySelectorAll('a.btn').map((link) => link.getAttribute('href'))).toEqual(TOOL_LINKS.map(([, href]) => href));
  });

  it('the intro sentence keeps its links, and the two tool pages are published where the tab is', async () => {
    const { tab: mounted } = await mountTab([]);
    const intro = mounted.node.querySelector('p.muted')!;
    expect(intro.textContent).toBe('Covers, newsletter headers and QR codes on backgrounds drawn by an AI model. Make them on the OG image generator, bulk blog covers and AI QR code art pages, or with the API.');
    expect(intro.querySelectorAll('a').map((link) => link.getAttribute('href'))).toEqual(['/tools/og-image-generator', '/tools/bulk-blog-covers', '/tools/ai-qr-code-art', '/docs/ai-images']);
    // Production's build has the tab and both tool pages.
    const production = renderSite({ env: { ...PRODUCTION_BUILD_ENV }, now: new Date('2026-12-04T12:00:00Z') });
    const outPaths = production.pages.map((entry) => entry.outPath);
    expect(outPaths).toEqual(expect.arrayContaining(['dashboard.html', 'tools/og-image-generator.html', 'tools/ai-qr-code-art.html']));
    expect(production.pages.find((entry) => entry.outPath === 'dashboard.html')!.html).toContain('<template data-dashboard-tab="ai"></template>');
  });
});

describe("the owner's review of 2026-12-04: dates, a refused list, a feed's host", () => {
  it('every date of the tab in the style of the other tabs (helpers.js formatDateTime), in the visitor\'s time zone; none for a date that is not one', () => {
    for (const iso of ['2026-12-04T19:27:00.000Z', '2027-01-31T09:14:00.000Z']) expect(tab.when(iso), iso).toBe(helpers.formatDateTime(iso));
    expect(tab.when('2026-12-04T19:27:00.000Z')).toMatch(/^Dec [45], 2026, \d{1,2}:\d\d\s[AP]M$/);
    for (const bad of ['', 'not a time', null, undefined]) expect(tab.when(bad as string), String(bad)).toBe('');
  });

  it('the batches table: the date in that style, and a feed\'s host with a <wbr> before each dot and after each hyphen, its text unchanged', async () => {
    const batch = {
      id: 'aib_1',
      status: 'done',
      source: 'rss',
      source_url: 'https://engineering-blog.example-company.co.uk/feed.xml',
      preset: { id: 'aip_1', name: 'Blog' },
      created_at: '2026-12-04T12:00:00.000Z',
      counts: { total: 2, done: 2, failed: 0, cancelled: 0, queued: 0, running: 0, paused: 0 },
      items: [],
    };
    const { page, tab: mounted } = await mountTab([], { batches: [batch] });
    Object.assign(globalThis, { document: page.document });
    const parts = tab.batchPosts(batch).map((node) => (typeof node === 'string' ? node : `<${node.tagName.toLowerCase()}>`));
    expect(parts.join('|')).toBe('Blog: Feed |engineering-|<wbr>|blog|<wbr>|.example-|<wbr>|company|<wbr>|.co|<wbr>|.uk');
    const row = mounted.node.querySelectorAll('tbody tr')[0]!;
    const cells = row.children;
    expect(cells[0]!.textContent).toBe(helpers.formatDateTime('2026-12-04T12:00:00.000Z'));
    expect(cells[1]!.textContent).toBe('Blog: Feed engineering-blog.example-company.co.uk');
    expect(cells[1]!.querySelectorAll('wbr')).toHaveLength(5);
    // A CSV or a list has no address: the words alone.
    expect(tab.batchPosts({ source: 'csv', preset: { name: 'Blog' } })).toEqual(['Blog: CSV file']);
    expect(tab.batchPosts({ source: 'rss', source_url: 'not a url' })).toEqual(['Feed']);
  });

  it('GET /api/ai/assets refused with 429 rate_limited (30 a minute per account): the tab\'s own problem box in Recent AI images; the rest of the tab is there', async () => {
    const refused: FetchAnswer = { status: 429, headers: { 'retry-after': '60' }, body: { error: { code: 'rate_limited', message: 'Too many requests. Limit: 30 per 60 seconds. Retry shortly.', details: { limit: 30, period_seconds: 60 } } } };
    for (const aiOn of [true, false]) {
      const { tab: mounted } = await mountTab(refused, { aiOn });
      const box = heading(mounted.node, 'Recent AI images');
      const block = aiOn ? mounted.node.children[mounted.node.children.indexOf(box.parentElement!) + 1]! : mounted.node.children[mounted.node.children.indexOf(box) + 1]!;
      const alert = block.querySelector('.alert')!;
      expect(alert.getAttribute('role'), String(aiOn)).toBe('alert');
      expect(alert.textContent, String(aiOn)).toBe('Limit reached. Too many requests. Limit: 30 per 60 seconds. Retry shortly.');
      expect(cards(mounted.node), String(aiOn)).toHaveLength(0);
      expect(heading(mounted.node, 'Batches'), String(aiOn)).toBeTruthy();
      mounted.destroy();
    }
  });
});

describe('the batches table fits a 320 px phone (delta round 1: D1-PAGE-3)', () => {
  // The finished batch whose "Download the ZIP" stuck out 9 px at 320 px, a CSV one as much as one with a long feed host.
  const finished = {
    id: 'aib_2',
    status: 'done',
    source: 'csv',
    preset: { id: 'aip_1', name: 'Blog' },
    created_at: '2026-12-04T12:00:00.000Z',
    counts: { total: 2, done: 2, failed: 0, cancelled: 0, queued: 0, running: 0, paused: 0 },
    items: [],
  };

  it('the download is in an action cell in both tables (AI on, and read-only while AI is paused), as the other tabs\' Revoke and Delete buttons are', async () => {
    for (const aiOn of [true, false]) {
      const { tab: mounted } = await mountTab([], { aiOn, batches: [finished] });
      const cells = mounted.node.querySelectorAll('tbody tr')[0]!.children;
      const action = cells.at(-1)!;
      expect(action.getAttribute('class'), String(aiOn)).toBe('cell-action');
      expect(action.querySelector('a')?.textContent, String(aiOn)).toBe('Download the ZIP');
      expect(action.querySelector('a')?.getAttribute('href'), String(aiOn)).toBe('/api/ai/batches/aib_2/zip');
      expect(action.hasAttribute('data-label'), String(aiOn)).toBe(false);
      mounted.destroy();
    }
  });

  it('dashboard.css gives an action cell the whole row on a narrow screen, with no label column beside it', () => {
    const css = readFileSync(join(ROOT, 'site/public/assets/css/dashboard.css'), 'utf8');
    const narrow = css.slice(css.indexOf('@media (max-width: 40rem)'));
    // A labelled cell is a grid with an 8.5rem label column: the value column of a 320 px phone is about 120 px wide.
    expect(narrow).toContain('.dash .table-wrap td { display: grid; grid-template-columns: 8.5rem minmax(0, 1fr);');
    expect(narrow).toContain('.dash .table-wrap td.cell-action { display: block;');
    expect(narrow).toContain('.dash .table-wrap td.cell-action::before { content: none; }');
  });
});

describe('Recent AI images reads the rows the cover and QR pages look at (delta round 2: D2-PAID-2)', () => {
  it('GET /api/ai/assets?limit=100, the LOOKUP_LIMIT of a look, in both modes: not the 50 the server gives when asked for no number', async () => {
    const tools = (await import(join(JS, 'ai-tools.js'))) as { LOOKUP_LIMIT: number; API: { assets: string } };
    expect(ASSETS).toBe(`${tools.API.assets}?limit=${tools.LOOKUP_LIMIT}`);
    // The server's default and its most (src/routes/ai.ts GET /assets, src/ai/storage.ts listAccountAssets).
    expect(readFileSync(join(ROOT, 'src/routes/ai.ts'), 'utf8')).toContain("const limit = Number(c.req.query('limit') ?? '50');");
    expect(readFileSync(join(ROOT, 'src/ai/storage.ts'), 'utf8')).toContain('Math.min(Math.max(1, Math.trunc(limit) || 1), 100)');
    // The 60 newest images of an account with a bulk job of 60 covers: the cover of a paid request that a page found at
    // row 61 or said is listed (severalProblem, lostProblem) is listed here too.
    const rows = Array.from({ length: 61 }, (_, n) => asset(n.toString(16).padStart(64, '0'), 'cover', { credits_used: 1, charged_to: 'topup', created_at: `2026-12-04T12:${String(n % 60).padStart(2, '0')}:00.000Z` }));
    for (const aiOn of [true, false]) {
      const { page, tab: mounted } = await mountTab(rows, { aiOn });
      expect(page.fetchCalls.filter((call) => call.url.startsWith('/api/ai/assets')).map((call) => call.url), String(aiOn)).toEqual([ASSETS]);
      expect(cards(mounted.node), String(aiOn)).toHaveLength(61);
      mounted.destroy();
    }
  });
});
