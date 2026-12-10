// Office files to PDF on the site (site feature "office", the owner's scope of round 3, 2026-12-10): the three tool
// pages, their one page script, the home page tile, the sitemap and the privacy text are published only with the
// feature, which no deploy script turns on yet, so production's and staging's builds have no trace of it. The numbers
// on the pages come from OFFICE (src/config.ts); the page script's helpers are checked here as Node imports them.
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { OFFICE } from '../../src/config';
import { buildSite } from '../../scripts/build-site';
// @ts-expect-error - a plain browser module without types
import { errorMessage, fileProblem, pdfName } from '../../site/public/assets/js/office-pdf.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8');
const NOW = new Date('2026-12-10T12:00:00Z');
const PAGES = ['tools/word-to-pdf.html', 'tools/excel-to-pdf.html', 'tools/powerpoint-to-pdf.html'];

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

describe('office files to PDF: the site feature', () => {
  it('no deploy script publishes it yet (production and staging unaffected until approved)', () => {
    expect(deployFeatures('deploy:production').split(',')).not.toContain('office');
    expect(deployFeatures('deploy:staging').split(',')).not.toContain('office');
  });

  it('with the feature: three pages, one shared script, the tile, the sitemap and the privacy text', () => {
    for (const page of PAGES) {
      const html = on.file(page);
      expect(html, page).toBeDefined();
      expect(html).toContain('/assets/js/office-pdf.js');
      expect(html).toContain(`data-max-bytes="${OFFICE.maxInputBytes}"`);
      expect(html).toContain(`data-credits="${OFFICE.creditsPerFile}"`);
      expect(html).toContain(`Up to ${OFFICE.maxInputBytes / (1024 * 1024)} MB and ${OFFICE.maxPages} pages in the PDF.`);
    }
    expect(on.file('tools/word-to-pdf.html')).toContain('data-type="docx"');
    expect(on.file('tools/excel-to-pdf.html')).toContain('data-type="xlsx"');
    expect(on.file('tools/powerpoint-to-pdf.html')).toContain('data-type="pptx"');
    expect(on.has('assets/js/office-pdf.js')).toBe(true);
    expect(on.file('index.html')).toContain('data-tool="office-to-pdf"');
    const sitemap = on.file('sitemap.xml') ?? '';
    for (const path of ['/tools/word-to-pdf', '/tools/excel-to-pdf', '/tools/powerpoint-to-pdf']) expect(sitemap).toContain(path);
    expect(on.file('privacy.html')).toContain('Office files converted to PDF:');
  });

  it('without the feature: no trace', () => {
    for (const page of PAGES) expect(off.has(page)).toBe(false);
    expect(off.has('assets/js/office-pdf.js')).toBe(false);
    expect(off.file('index.html')).not.toContain('office-to-pdf');
    expect(off.file('sitemap.xml') ?? '').not.toContain('to-pdf"');
    expect(off.file('privacy.html')).not.toMatch(/Office files/);
  });
});

describe('office files to PDF: the page script', () => {
  const file = (name: string, size: number) => ({ name, size });
  it('checks the file before sending it', () => {
    expect(fileProblem(null, 'docx', OFFICE.maxInputBytes)).toBe('Choose a file first.');
    expect(fileProblem(file('a.doc', 10), 'docx', OFFICE.maxInputBytes)).toBe('This page converts Word (.docx) files. Choose a .docx file.');
    expect(fileProblem(file('a.xlsx', 0), 'xlsx', OFFICE.maxInputBytes)).toBe('The file is empty.');
    expect(fileProblem(file('a.pptx', OFFICE.maxInputBytes + 1), 'pptx', OFFICE.maxInputBytes)).toBe('The file is 25 MB; files up to 25 MB can be converted.');
    expect(fileProblem(file('Deck.PPTX', OFFICE.maxInputBytes), 'pptx', OFFICE.maxInputBytes)).toBeNull();
  });
  it('words the answers', () => {
    expect(errorMessage(401, null, 1)).toBe('Sign in to convert files. Each file uses 1 credit of your plan.');
    expect(errorMessage(422, { error: { message: 'From the server.' } }, 1)).toBe('From the server.');
    expect(errorMessage(500, null, 1)).toBe('The conversion failed. Nothing was charged; try again in a minute.');
    expect(pdfName('attachment; filename="Report.pdf"', 'x.docx')).toBe('Report.pdf');
    expect(pdfName(null, 'Plan.xlsx')).toBe('Plan.pdf');
  });
});
