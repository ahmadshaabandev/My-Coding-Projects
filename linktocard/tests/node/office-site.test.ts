// Office files to PDF on the site (site feature "office", the owner's scope of round 3, 2026-12-10): the three tool
// pages, their one page script, the home page tiles (one per page since the owner's report of 2026-12-12), the
// sitemap and the privacy text are published only with the
// feature. Staging's deploy script turns it on, and since the ship of 2026-12-12 ("Approved for production, Office ON",
// the owner) production's does too, with OFFICE_ENABLED "true" and the container declared for production as for staging
// (GO-LIVE.md section 21), so production's build has all of it. The numbers on the pages come from OFFICE
// (src/config.ts); the page script's helpers are checked here as Node imports them.
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { OFFICE } from '../../src/config';
import { GOTENBERG_ENV, GOTENBERG_HARD_TIMEOUT_EXTRA_MS } from '../../src/office/gotenberg';
import { buildSite } from '../../scripts/build-site';
// @ts-expect-error - a plain browser module without types
import { downloadFailedMessage, errorMessage, fileProblem, otherPage, pdfName, sendFailedMessage, setup } from '../../site/public/assets/js/office-pdf.js';
import { FakePage, settle, type FakeElement } from './helpers/fake-dom';
import { PRODUCTION_BUILD_ENV, PRODUCTION_SWITCHES } from './helpers/production-switches';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8');
const NOW = new Date('2026-12-10T12:00:00Z');
const PAGES = ['tools/word-to-pdf.html', 'tools/excel-to-pdf.html', 'tools/powerpoint-to-pdf.html'];
/**
 * The home page tiles of the feature: one per page, named as the page, since the owner's report of 2026-12-12 ("office to
 * pdf includes only word and not excel"); before it, one tile "Office to PDF" that linked to the Word page only.
 */
const TILES = [
  { id: 'word-to-pdf', href: '/tools/word-to-pdf', name: 'Word to PDF' },
  { id: 'excel-to-pdf', href: '/tools/excel-to-pdf', name: 'Excel to PDF' },
  { id: 'powerpoint-to-pdf', href: '/tools/powerpoint-to-pdf', name: 'PowerPoint to PDF' },
];
/** The home page's office tiles, as [id, href, name] in grid order (the "Featured" column left out). */
const officeTiles = (home: string): Array<{ id: string; href: string; name: string }> =>
  [...home.replace(/<section class="tool-col" data-col="featured"[\s\S]*?<\/section>/, '').matchAll(/<a class="tool-tile" href="([^"]+)" data-tool="([^"]+)"[^>]*>[\s\S]*?<span class="tool-name">(?:<span class="tn-full">)?([^<]*)/g)]
    .map((match) => ({ id: match[2] ?? '', href: match[1] ?? '', name: match[3] ?? '' }))
    .filter((tile) => TILES.some((office) => office.href === tile.href || office.id === tile.id));

function deployFeatures(script: 'deploy:staging' | 'deploy:production'): string {
  const command = (JSON.parse(read('package.json')) as { scripts: Record<string, string> }).scripts[script] ?? '';
  return /\bSITE_FEATURES=([a-z,]+)/.exec(command)?.[1] ?? '';
}

const temp = mkdtempSync(join(tmpdir(), 'ltc-office-'));
afterAll(() => rmSync(temp, { recursive: true, force: true }));
function built(name: string, env: Record<string, string>) {
  const outDir = join(temp, name);
  buildSite({ env, now: NOW, outDir });
  const file = (path: string): string | undefined => (existsSync(join(outDir, path)) ? readFileSync(join(outDir, path), 'utf8') : undefined);
  return { file, has: (path: string) => existsSync(join(outDir, path)) };
}
const on = built('on', { SITE_FEATURES: 'office' });
const off = built('off', {});
const production = built('production', { ...PRODUCTION_BUILD_ENV });

/** The text of wrangler.toml from `[env.{name}]` to the first header of another environment, or to the end. */
function environmentOf(toml: string, name: 'staging' | 'production'): string {
  const start = toml.search(new RegExp(`^\\[env\\.${name}\\]$`, 'm'));
  if (start < 0) throw new Error(`wrangler.toml has no [env.${name}]`);
  const rest = toml.slice(start);
  const next = rest.search(new RegExp(`^\\[\\[?env\\.(?!${name}[.\\]])`, 'm'));
  return next < 0 ? rest : rest.slice(0, next);
}

describe('office files to PDF: the site feature', () => {
  it('the switch: production\'s and staging\'s deploy scripts publish it and both Worker switches are on (the owner, 2026-12-12)', () => {
    expect(deployFeatures('deploy:production').split(',')).toContain('office');
    expect(deployFeatures('deploy:staging').split(',')).toContain('office');
    expect(PRODUCTION_SWITCHES.OFFICE_ENABLED).toBe('true');
    const toml = read('wrangler.toml');
    expect(environmentOf(toml, 'production')).toMatch(/^OFFICE_ENABLED = "true"$/m);
    expect(environmentOf(toml, 'staging')).toMatch(/^OFFICE_ENABLED = "true"$/m);
  });

  it('the container and its Durable Object: the same three tables in staging and in production, with each one\'s names; never at the top level, and no [[migrations]]', () => {
    const toml = read('wrangler.toml');
    const top = toml.slice(0, toml.search(/^\[env\./m));
    for (const pattern of [/^\[\[containers\]\]/m, /^\[\[durable_objects/m, /^\[exports/m, /^\[\[migrations\]\]/m]) expect(top, String(pattern)).not.toMatch(pattern);
    for (const name of ['staging', 'production'] as const) {
      const section = environmentOf(toml, name);
      // Gotenberg's LibreOffice-only image (no Chromium, no headless browser), pulled with a pinned version; the same
      // image, instance type and number of instances (OFFICE.instances) in both.
      expect(section, name).toContain(
        `[[env.${name}.containers]]\nclass_name = "OfficeConverter"\nimage = "docker.io/gotenberg/gotenberg:9.13.0-libreoffice"\ninstance_type = "standard-1"\nmax_instances = ${OFFICE.instances}\n`,
      );
      expect(section, name).toMatch(/^image = "docker\.io\/gotenberg\/gotenberg:\d+\.\d+\.\d+-libreoffice"$/m);
      expect(section, name).toContain(`[[env.${name}.durable_objects.bindings]]\nname = "OFFICE"\nclass_name = "OfficeConverter"\n`);
      // The class through `exports` (SQLite storage): no [[migrations]] entry, as the two cannot be mixed.
      expect(section, name).toContain(`[env.${name}.exports.OfficeConverter]\ntype = "durable-object"\nstorage = "sqlite"\n`);
      // Nothing else of it in the environment's tables (its comments aside), and no [[migrations]] table.
      const tables = section.split('\n').filter((line) => !line.startsWith('#')).join('\n');
      expect(tables, name).not.toMatch(/migrations\]/);
      expect(tables.match(/OfficeConverter/g), name).toHaveLength(3);
    }
    // GO-LIVE.md says how production would get it, and that its way back is the off switch and a redeploy.
    const goLive = read('GO-LIVE.md');
    const section = goLive.slice(goLive.search(/^## \d+[a-z]?\. Office files to PDF/m));
    expect(section.startsWith('## ')).toBe(true);
    expect(section).toContain('**How production would get it later**');
    expect(section).toContain('**The way back once it is in production: the off switch and a redeploy, not a rollback.**');
    // It no longer says that production has none of it.
    expect(section).not.toContain('**Production gets none of it:**');
    // Its production check runs check:deploy with `--office on` (without it the script only prints the switch, so it
    // would pass with Office off) and reads the cron from the deploy's output, which check:deploy cannot see.
    const steps = section.slice(section.indexOf('**How production would get it later**'), section.indexOf('**The way back once it is in production')).replace(/\s+/g, ' ');
    expect(steps).toContain('`NODE_USE_ENV_PROXY=1 npm run check:deploy -- https://linktocard.com --checkout open --office on`');
    expect(steps).toContain('`schedule: 17 * * * *`');
  });

  it('GO-LIVE.md section 21: once staging has the class, every staging deploy keeps it or deletes it, round 2 included', () => {
    // office-pdf and roblox-clothing (round 2) do not contain each other, and Cloudflare normally refuses an upload
    // that leaves out the class of a live Durable Object namespace: a staging deploy from a commit without the class
    // (round 2 alone, a production commit in production mode) would fail or take round 2 off staging.
    const goLive = read('GO-LIVE.md');
    const start = goLive.search(/^## \d+[a-z]?\. Office files to PDF/m);
    const rest = goLive.slice(start + 3);
    const next = rest.search(/^## /m);
    const section = next < 0 ? rest : rest.slice(0, next);
    // The paragraph as one line (GO-LIVE.md wraps its lines).
    const rule = section.slice(section.indexOf('**Every staging deploy once staging has the class.**')).replace(/\s+/g, ' ');
    expect(rule.startsWith('**Every staging deploy once staging has the class.**')).toBe(true);
    // The tables the rule names are the ones in wrangler.toml, and the class is exported by the Worker.
    const staging = environmentOf(read('wrangler.toml'), 'staging');
    for (const table of ['[env.staging.exports.OfficeConverter]', '[[env.staging.durable_objects.bindings]]', '[[env.staging.containers]]']) {
      expect(staging, table).toContain(`${table}\n`);
      expect(rule, table).toContain(`\`${table}\``);
    }
    expect(read('src/index.ts')).toMatch(/^export \{ OfficeConverter \} from '\.\/office\/container';$/m);
    expect(rule).toContain('`state = "deleted"`');
    expect(rule).toContain('one integration branch that merges `roblox-clothing` and `office-pdf`');
    expect(rule).toContain('production-mode check on staging');
    expect(rule).toContain('not tried on this account');
  });

  it('starts Gotenberg on OFFICE.port, with its own timeout OFFICE.gotenbergTimeoutMs and LibreOffice started with it', () => {
    expect(GOTENBERG_ENV.API_PORT).toBe(String(OFFICE.port));
    const seconds = Number(/^(\d+)s$/.exec(GOTENBERG_ENV.API_TIMEOUT ?? '')?.[1]);
    expect(seconds * 1000).toBe(OFFICE.gotenbergTimeoutMs);
    expect(GOTENBERG_ENV.LIBREOFFICE_AUTO_START).toBe('true');
  });

  it('OFFICE.creditsPerFile is a whole number from 1 to MAX_IMAGE_BLOCK, the largest block one charge takes', () => {
    // chargeRender takes the file's credits as one block (src/lib/quota.ts takeSqlFor), which throws above
    // MAX_IMAGE_BLOCK after the ledger row is claimed. src/lib/quota.ts does not load outside the Worker; its value is
    // read from the file.
    const max = Number(/^export const MAX_IMAGE_BLOCK = (\d+);$/m.exec(read('src/lib/quota.ts'))?.[1]);
    expect(max).toBeGreaterThanOrEqual(1);
    expect(Number.isInteger(OFFICE.creditsPerFile)).toBe(true);
    expect(OFFICE.creditsPerFile).toBeGreaterThanOrEqual(1);
    expect(OFFICE.creditsPerFile).toBeLessThanOrEqual(max);
  });

  it('the time budgets add up: the Worker outwaits a cold start plus Gotenberg\'s whole timeout, and the run hold outlasts the Worker', () => {
    // Gotenberg's timeout starts when it begins to handle the form the Durable Object forwards, before the upload is
    // read, after at most OFFICE.startTimeoutMs of waiting for the start. On its normal path it kills LibreOffice at that
    // timeout and answers within GOTENBERG_HARD_TIMEOUT_EXTRA_MS more (its wait for LibreOffice to exit; its hard
    // timeout starts only after the upload is read, so it is not what bounds this). The Worker must not stop waiting
    // before that, or it would release the account's run hold while the container still converts. 10 s are left for
    // the answer and the PDF to arrive.
    const longestContainerWork = OFFICE.startTimeoutMs + OFFICE.gotenbergTimeoutMs + GOTENBERG_HARD_TIMEOUT_EXTRA_MS;
    expect(OFFICE.convertTimeoutMs).toBeGreaterThanOrEqual(longestContainerWork + 10_000);
    // A Worker stopped mid-request leaves the run row: it must not stop counting while the container may still convert,
    // nor while the Worker itself may still wait (with 30 s for the D1 statements before and after the conversion).
    expect(OFFICE.runHoldMs).toBeGreaterThanOrEqual(OFFICE.convertTimeoutMs + 30_000);
    expect(OFFICE.runHoldMs).toBeGreaterThan(longestContainerWork);
    // The page's line "When the converter has to start first, a conversion takes up to a minute longer."
    expect(OFFICE.startTimeoutMs).toBeLessThanOrEqual(60_000);
  });

  it('the production build: all of it since the ship of 2026-12-12, the pages, the script, the stylesheet, the tile, the sitemap and the feature\'s text', () => {
    for (const page of PAGES) {
      const html = production.file(page);
      expect(html, page).toBeDefined();
      expect(html, page).toContain('/assets/js/office-pdf.js');
      expect(html, page).toContain(`data-credits="${OFFICE.creditsPerFile}"`);
    }
    expect(production.file('assets/js/office-pdf.js')).toBe(on.file('assets/js/office-pdf.js'));
    expect(production.file('assets/css/office-pdf.css')).toBe(on.file('assets/css/office-pdf.css'));
    // The shared stylesheet still names nothing of it.
    expect(production.file('assets/css/site.css')).not.toMatch(/office/i);
    expect(officeTiles(production.file('index.html') ?? '')).toEqual(TILES);
    expect(production.file('index.html')).not.toMatch(/office-to-pdf|Office to PDF/);
    for (const path of ['/tools/word-to-pdf', '/tools/excel-to-pdf', '/tools/powerpoint-to-pdf']) expect(production.file('sitemap.xml') ?? '', path).toContain(path);
    expect(production.file('privacy.html')).toContain('Office files converted to PDF:');
    expect(production.file('terms.html')).toContain('<strong>Office files converted to PDF:</strong>');
    for (const path of ['pricing.html', 'docs/limits.html']) expect(production.file(path) ?? '', path).toContain(`An office file converted to PDF counts ${OFFICE.creditsPerFile} image`);
  });

  it('with the feature: three pages, one shared script, the tile, the sitemap and the privacy text', () => {
    for (const page of PAGES) {
      const html = on.file(page);
      expect(html, page).toBeDefined();
      expect(html).toContain('/assets/js/office-pdf.js');
      expect(html).toContain('<link rel="stylesheet" href="/assets/css/office-pdf.css?v=');
      expect(html).toContain(`data-max-bytes="${OFFICE.maxInputBytes}"`);
      expect(html).toContain(`data-credits="${OFFICE.creditsPerFile}"`);
      expect(html).toContain(`Up to ${OFFICE.maxInputBytes / (1024 * 1024)} MB and ${OFFICE.maxPages} pages in the PDF.`);
    }
    expect(on.file('tools/word-to-pdf.html')).toContain('data-type="docx"');
    expect(on.file('tools/excel-to-pdf.html')).toContain('data-type="xlsx"');
    expect(on.file('tools/powerpoint-to-pdf.html')).toContain('data-type="pptx"');
    expect(on.has('assets/js/office-pdf.js')).toBe(true);
    // The chosen file's long name wraps instead of widening the form: in the pages' own stylesheet, not in site.css.
    expect(on.file('assets/css/office-pdf.css')).toMatch(/#office-chosen \{[^}]*overflow-wrap: anywhere;/);
    expect(on.file('assets/css/site.css')).not.toMatch(/office/i);
    expect(officeTiles(on.file('index.html') ?? '')).toEqual(TILES);
    expect(on.file('index.html')).not.toMatch(/office-to-pdf|Office to PDF/);
    const sitemap = on.file('sitemap.xml') ?? '';
    for (const path of ['/tools/word-to-pdf', '/tools/excel-to-pdf', '/tools/powerpoint-to-pdf']) expect(sitemap).toContain(path);
    expect(on.file('privacy.html')).toContain('Office files converted to PDF:');
  });

  it('without the feature: no trace', () => {
    for (const page of PAGES) expect(off.has(page)).toBe(false);
    expect(off.has('assets/js/office-pdf.js')).toBe(false);
    expect(off.has('assets/css/office-pdf.css')).toBe(false);
    expect(off.file('assets/css/site.css')).not.toMatch(/office/i);
    expect(officeTiles(off.file('index.html') ?? '')).toEqual([]);
    for (const tile of TILES) expect(off.file('index.html'), tile.id).not.toContain(tile.href);
    expect(off.file('sitemap.xml') ?? '').not.toContain('to-pdf"');
    expect(off.file('privacy.html')).not.toMatch(/Office files/);
  });
});

describe('office files to PDF: the page script', () => {
  it('parses on Safari 15 and iOS 15 as it is (tests/node/page-scripts-safari15.test.ts reads every page script too)', () => {
    const source = read('site/public/assets/js/office-pdf.js');
    const code = (target: string): string => transformSync(source, { loader: 'js', format: 'esm', target, logLevel: 'silent' }).code;
    for (const target of ['safari15', 'ios15']) expect(code(target), target).toBe(code('esnext'));
    for (const later of [/\.at\(/, /\bstructuredClone\(/, /\bObject\.hasOwn\(/, /\bAbortSignal\.(?:timeout|any)\(/, /\.findLast(?:Index)?\(/, /\.requestSubmit\(/, /\.showModal\(/]) {
      expect(source, String(later)).not.toMatch(later);
    }
  });

  const file = (name: string, size: number) => ({ name, size });
  it('checks the file before sending it', () => {
    expect(fileProblem(null, 'docx', OFFICE.maxInputBytes)).toBe('Choose a file first.');
    expect(fileProblem(file('a.doc', 10), 'docx', OFFICE.maxInputBytes)).toBe('This page converts Word (.docx) files. Choose a .docx file.');
    expect(fileProblem(file('a.xlsx', 0), 'xlsx', OFFICE.maxInputBytes)).toBe('The file is empty.');
    // Over the limit by a few bytes still reads as over it (the server's own wording).
    for (const size of [OFFICE.maxInputBytes + 1, OFFICE.maxInputBytes + 40 * 1024]) {
      expect(fileProblem(file('a.pptx', size), 'pptx', OFFICE.maxInputBytes)).toBe('The file is larger than 25 MB. Files up to 25 MB can be converted.');
    }
    expect(fileProblem(file('Deck.PPTX', OFFICE.maxInputBytes), 'pptx', OFFICE.maxInputBytes)).toBeNull();
  });
  it('words the answers', () => {
    // Top-ups pay too (D3 of the owner's decisions of 2026-12-10).
    expect(errorMessage(401, null, 1)).toBe("Sign in to convert files. Each file uses 1 credit from your plan's monthly images or a top-up.");
    expect(errorMessage(422, { error: { message: 'From the server.' } }, 1)).toBe('From the server.');
    // Without the server's own message the page cannot know whether anything was charged, so it does not say.
    expect(errorMessage(500, null, 1)).toBe('No PDF came back (error 500). Try again in a minute.');
    expect(errorMessage(502, null, 1)).not.toMatch(/charged/i);
    expect(pdfName('attachment; filename="Report.pdf"', 'x.docx')).toBe('Report.pdf');
    expect(pdfName(null, 'Plan.xlsx')).toBe('Plan.pdf');
  });
});

describe('office files to PDF: the page, driven as a browser runs it', () => {
  type Answer = (url: string) => Promise<Response> | Response;
  afterEach(() => vi.unstubAllGlobals());

  /** The built Word page with office-pdf.js set up on it, the page's fetch answered by `answer`. */
  function openPage(answer: Answer, path = 'tools/word-to-pdf.html'): { el: (id: string) => FakeElement; choose: (name: string, size?: number) => Promise<void>; submit: () => Promise<unknown> } {
    const page = new FakePage(on.file(path) ?? '', `https://linktocard.com/${path.replace(/\.html$/, '')}`);
    vi.stubGlobal('document', page.document);
    vi.stubGlobal('fetch', async (url: string) => answer(url));
    setup();
    const el = (id: string): FakeElement => {
      const found = page.document.getElementById(id);
      if (!found) throw new Error(`#${id} is missing`);
      return found;
    };
    return {
      el,
      choose: async (name, size = 4096) => {
        (el('office-file') as unknown as { files: File[] }).files = [new File([new Uint8Array(size)], name)];
        await el('office-file').fire('change');
      },
      submit: async () => {
        const done = el('office-form').fire('submit');
        await settle();
        return done;
      },
    };
  }

  const pdfHeaders = { 'content-type': 'application/pdf', 'content-disposition': 'attachment; filename="Report.pdf"', 'x-ltc-pages': '3', 'x-ltc-credits-used': '1', 'x-ltc-credits-left': '9' };

  it('a 200 whose PDF does not download whole says the credit was used, and never "Nothing was charged" or a free try again', async () => {
    // 200 is sent only after the server charged the credit (src/office/service.ts), and the PDF is stored nowhere.
    const brokenBody = (): Response =>
      new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new TextEncoder().encode('%PDF-1.7'));
            controller.error(new TypeError('network error'));
          },
        }),
        { status: 200, headers: pdfHeaders },
      );
    const page = openPage(brokenBody);
    await page.choose('Report.docx');
    await page.submit();
    const error = page.el('office-error');
    expect(error.hidden).toBe(false);
    expect(error.textContent).toBe(downloadFailedMessage(OFFICE.creditsPerFile));
    expect(error.textContent).toBe(
      'Your PDF was made and 1 credit was used, but the download did not finish. The PDF is not stored, so it cannot be downloaded again; converting the file again uses another credit.',
    );
    expect(error.textContent).not.toMatch(/nothing was charged|try again/i);
    expect(page.el('office-result').hidden).toBe(true);
    expect(page.el('office-submit').disabled).toBe(false);
  });

  it('a send that fails before any answer makes no claim about a charge it cannot know', async () => {
    const page = openPage(() => {
      throw new TypeError('Failed to fetch');
    });
    await page.choose('Report.docx');
    await page.submit();
    expect(page.el('office-error').textContent).toBe(sendFailedMessage(OFFICE.creditsPerFile));
    expect(page.el('office-error').textContent).toBe(
      'The file could not be sent, or the answer did not arrive. Check your connection. If the PDF was made before the connection broke, it used 1 credit.',
    );
    expect(page.el('office-error').textContent).not.toMatch(/nothing was charged/i);
  });

  it('an error answer shows the server\'s message, and without one claims nothing about a charge', async () => {
    const server = openPage(() => new Response(JSON.stringify({ error: { message: 'The conversion took too long and was stopped. Nothing was charged.' } }), { status: 504 }));
    await server.choose('Report.docx');
    await server.submit();
    expect(server.el('office-error').textContent).toBe('The conversion took too long and was stopped. Nothing was charged.');
    vi.unstubAllGlobals();
    const gateway = openPage(() => new Response('<html>Bad gateway</html>', { status: 502 }));
    await gateway.choose('Report.docx');
    await gateway.submit();
    expect(gateway.el('office-error').textContent).toBe('No PDF came back (error 502). Try again in a minute.');
  });

  it('offers the PDF, with its pages and the credits left', async () => {
    const page = openPage(() => new Response(new TextEncoder().encode('%PDF-1.7 ...'), { status: 200, headers: pdfHeaders }));
    await page.choose('Report.docx');
    await page.submit();
    expect(page.el('office-error').hidden).toBe(true);
    expect(page.el('office-result').hidden).toBe(false);
    expect(page.el('office-result-text').textContent).toBe('Your PDF is ready: 3 pages. 1 credit used, 9 left.');
    expect(page.el('office-download').getAttribute('href')).toMatch(/^blob:/);
  });

  it('shows a visible line while it converts: a cold converter can add up to a minute', async () => {
    // OFFICE.startTimeoutMs is how long a cold container may take to start; the line says "up to a minute".
    expect(OFFICE.startTimeoutMs).toBeLessThanOrEqual(60_000);
    let answer: (response: Response) => void = () => undefined;
    const page = openPage(() => new Promise<Response>((resolve) => (answer = resolve)));
    const wait = page.el('office-wait');
    expect(wait.hidden).toBe(true);
    expect(wait.getAttribute('class')).toBe('hint');
    expect(wait.textContent).toBe('When the converter has to start first, a conversion takes up to a minute longer. A large file also takes time to upload.');
    await page.choose('Report.docx');
    const running = page.submit();
    await settle();
    expect(wait.hidden).toBe(false);
    expect(page.el('office-submit').textContent).toBe('Converting…');
    expect(page.el('office-status').textContent).toBe(`Converting… ${wait.textContent}`);
    answer(new Response(new TextEncoder().encode('%PDF-1.7'), { status: 200, headers: pdfHeaders }));
    await running;
    await settle();
    expect(wait.hidden).toBe(true);
  });

  it('names and links the right page for a file of another office type', async () => {
    expect(fileProblem({ name: 'Budget.xlsx', size: 10 }, 'docx', OFFICE.maxInputBytes)).toBe(
      'This page converts Word (.docx) files. This is an Excel (.xlsx) file: convert it on the Excel to PDF page.',
    );
    expect(fileProblem({ name: 'Deck.pptx', size: 10 }, 'xlsx', OFFICE.maxInputBytes)).toBe(
      'This page converts Excel (.xlsx) files. This is a PowerPoint (.pptx) file: convert it on the PowerPoint to PDF page.',
    );
    expect(otherPage({ name: 'Letter.DOCX', size: 10 }, 'pptx')).toEqual({ name: 'Word to PDF', href: '/tools/word-to-pdf' });
    expect(otherPage({ name: 'Letter.docx', size: 10 }, 'docx')).toBeNull();
    expect(otherPage({ name: 'Letter.doc', size: 10 }, 'docx')).toBeNull();
    const page = openPage(() => new Response(null, { status: 500 }));
    await page.choose('Budget.xlsx');
    const error = page.el('office-error');
    expect(error.hidden).toBe(false);
    expect(error.textContent).toBe('This page converts Word (.docx) files. This is an Excel (.xlsx) file: convert it on the Excel to PDF page.');
    const link = error.querySelector('a');
    expect(link?.getAttribute('href')).toBe('/tools/excel-to-pdf');
    expect(link?.textContent).toBe('Excel to PDF');
    expect(page.el('office-submit').disabled).toBe(true);
  });
});

describe('office files to PDF: the pages link each other, and say "an Excel"', () => {
  const links: Record<string, string[]> = {
    'tools/word-to-pdf.html': ['/tools/excel-to-pdf', '/tools/powerpoint-to-pdf'],
    'tools/excel-to-pdf.html': ['/tools/word-to-pdf', '/tools/powerpoint-to-pdf'],
    'tools/powerpoint-to-pdf.html': ['/tools/word-to-pdf', '/tools/excel-to-pdf'],
  };
  it('each page links the other two', () => {
    for (const [page, targets] of Object.entries(links)) for (const target of targets) expect(on.file(page), `${page} -> ${target}`).toContain(`href="${target}"`);
  });
  it('has no "a Excel"', () => {
    for (const page of PAGES) expect(on.file(page), page).not.toMatch(/\ba Excel\b/);
    expect(on.file('tools/excel-to-pdf.html')).toContain('<p>Choose an Excel workbook (.xlsx) and download it as a PDF.');
    expect(on.file('tools/excel-to-pdf.html')).toContain('<span class="drop-title">Choose an Excel file</span>');
  });
});

describe('office files to PDF: the Terms and the counting rules', () => {
  const termsText =
    `<strong>Office files converted to PDF:</strong> each Word, Excel or PowerPoint file converted to PDF on our tool pages counts as ${OFFICE.creditsPerFile} image, whatever its number of pages, from your monthly allowance or a top-up, and only once its PDF is made. ` +
    `A file that cannot be converted, or whose PDF would have more than ${OFFICE.maxPages} pages, counts nothing; after ${OFFICE.maxUnchargedPerDay} such files in one day (UTC), your account can convert no more files until the day ends. ` +
    'The PDF is not stored: it is sent to you once, and a PDF whose download does not reach you, for example because the connection broke, still counts.';
  const ruleText =
    `A Word, Excel or PowerPoint file converted to PDF on our tool pages counts ${OFFICE.creditsPerFile} image, whatever its number of pages, from the monthly allowance or a top-up, and only once its PDF is made. ` +
    `Files that cannot be converted, or whose PDF would have more than ${OFFICE.maxPages} pages, count nothing. The PDF is not stored, so one whose download does not reach you still counts.`;

  it('with the feature, Terms section 6 and the counting rules of /pricing and /docs/limits say how a converted file counts', () => {
    expect(on.file('terms.html')).toContain(termsText);
    for (const path of ['pricing.html', 'docs/limits.html']) {
      const html = on.file(path) ?? '';
      expect(html, path).toContain(`<dt>An office file converted to PDF counts ${OFFICE.creditsPerFile} image <span class="rule-tag">counts ${OFFICE.creditsPerFile}</span></dt>`);
      expect(html, path).toContain(ruleText);
    }
  });

  it('without it, none of that text', () => {
    expect(off.file('terms.html')).not.toMatch(/Office files converted to PDF|PowerPoint/);
    for (const path of ['pricing.html', 'docs/limits.html']) expect(off.file(path) ?? '', path).not.toMatch(/office file|PowerPoint/i);
  });

  it('the privacy policy names everything the kept record holds, and the daily count', () => {
    const privacy = (on.file('privacy.html') ?? '').replace(/&#39;/g, "'");
    expect(privacy).toContain(
      `We keep a record that one file was converted and charged (when, which account, whether the credit came from your plan's monthly images or a top-up and in which billing period, the file type and the PDF's size; not the file, its name or its content) for ${OFFICE.ledgerTtlMs / 86_400_000} days, and a count of your account's files that were not converted or whose PDF was refused on the current day (UTC) until the end of that day.`,
    );
    // The daily count holds the files whose PDF was refused too (over the pages or the size), as the 429 says (D4).
    expect(privacy).toContain(
      "<strong>Office files you convert to PDF</strong>: the Word, Excel or PowerPoint file you upload, the PDF made from it, a record of each file converted and charged, and a count per day of your account's files that were not converted or whose PDF was refused</td>",
    );
  });
});

describe('office files to PDF: what the pages say about the credit and the daily count', () => {
  const lead: Record<string, string> = {
    'tools/word-to-pdf.html': 'Choose a Word document (.docx) and download it as a PDF.',
    'tools/excel-to-pdf.html': 'Choose an Excel workbook (.xlsx) and download it as a PDF.',
    'tools/powerpoint-to-pdf.html': 'Choose a PowerPoint presentation (.pptx) and download it as a PDF.',
  };
  it("each page's lead says the credit comes from the plan's monthly images or a top-up (D3)", () => {
    for (const page of PAGES) {
      const html = (on.file(page) ?? '').replace(/&#39;/g, "'");
      expect(html, page).toContain(
        `<p>${lead[page]} Each file uses ${OFFICE.creditsPerFile} credit from your plan's monthly images or a top-up, the Free plan included, and only when the PDF is made. <strong>Nothing is stored:</strong>`,
      );
      expect(html, page).not.toContain('credit of your plan');
    }
  });
  it('each page counts the files whose PDF was refused with those not converted, as the 429 does (D4)', () => {
    for (const page of PAGES) {
      expect(on.file(page), page).toContain(
        "<li>Keeps nothing: the file and the PDF are deleted when the conversion ends. We keep only a record that one file was converted and charged, and a count of the day's files that were not converted or whose PDF was refused.</li>",
      );
    }
  });
});
