// Review of the AI image tools (2026-11-28), what the site says after the review's fixes.
//
// R-AI-4: what the privacy policy says about the per-IP
// counts of the AI tools matches what the code keeps. src/ai/limits.ts reserveFreePreview and
// src/ai/service.ts reportAbuse keep one tool_usage row per client (IPv4 address or IPv6 /64) and
// UTC day, "ai-free:{client}:{day}", "ai-free-page:{client}:{day}:{hash}" and
// "ai-report:{client}:{day}", each expiring at the end of the NEXT UTC day; the daily clean-up of
// expired tool_usage rows then deletes them. tests/review-ai.test.ts checks those rows in the Worker.
// The page said "until the end of that day", and did not name the count of reports at all.
//
// R-AI-1: /docs/ai-images says that a deleted signed cover is made and charged again on its next view
// (tests/review-ai.test.ts proves the code does so).
//
// The sentences are in the ai blocks of site/content/privacy.md and in /docs/ai-images (feature ai):
// staging only, never production.
import { describe, expect, it } from 'vitest';
import { renderSite, type RenderedSite } from '../../scripts/build-site';

const NOW = new Date('2026-11-28T12:00:00Z');

const text = (html: string): string =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');

function privacyOf(site: RenderedSite): string {
  const page = site.pages.find((candidate) => candidate.outPath === 'privacy.html');
  if (!page) throw new Error('no privacy.html');
  return text(page.html);
}

const COLLECTED = 'Free AI previews and reports : a count of free previews per IP address (IPv6: per /64 network) and per page or QR link, and a count of abuse reports per IP address or network, for the current day (UTC)';
const KEPT = 'Counts of free AI previews and of abuse reports per IP address or network: until the end of the next day (UTC); the daily clean-up then deletes them.';

describe('the privacy policy on the per-IP counts of the AI tools (R-AI-4)', () => {
  it('says what the code keeps, and for how long', () => {
    const privacy = privacyOf(renderSite({ env: { SITE_FEATURES: 'ai' }, now: NOW }));
    expect(privacy).toContain(COLLECTED);
    expect(privacy).toContain(KEPT);
    expect(privacy).not.toContain('Counts of free AI previews per IP address or network: until the end of that day (UTC).');
  });

  it('is not published without the ai feature', () => {
    const privacy = privacyOf(renderSite({ env: { SITE_FEATURES: 'previews,localpdf,apidocs', SITE_PDF: 'off' }, now: NOW }));
    expect(privacy).not.toContain('AI previews');
  });
});

describe('/docs/ai-images on a deleted signed cover (R-AI-1)', () => {
  it('says that the next view makes and charges a new one', () => {
    const site = renderSite({ env: { SITE_FEATURES: 'ai' }, now: NOW });
    const docs = site.pages.find((candidate) => candidate.outPath === 'docs/ai-images.html');
    expect(docs, 'docs/ai-images.html').toBeDefined();
    expect(text(docs!.html)).toContain('A signed cover is made and charged once; later views are served from storage and cost nothing. If you delete the cover, the next view makes a new one and charges it.');
  });
});
